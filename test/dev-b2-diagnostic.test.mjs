import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { createReader, edits, hash } from '../tools/dev-b2-source.mjs';
import { compile } from '../tools/build-b2-diagnostic.mjs';
const require = createRequire(import.meta.url);
const { createReceiver, KEY, validStore } = require('../src/dev-b2-worker.js');
const { createWitness, CODES } = require('../src/dev-b2-witness.js');
const { summarize } = require('../dev/g14-b2/popup.js');
const source = createReader();
const r1 = { tabId: 7, frameId: 0, documentId: '12345678-1234-1234-1234-123456789abc' };
const r2 = { ...r1, documentId: '22345678-1234-1234-1234-123456789abc' };
const sender = (r = r1) => ({ id: 'extension', tab: { id: r.tabId }, frameId: r.frameId,
    documentId: r.documentId, documentLifecycle: 'active' });
const event = (seq = 1, code = 'ROUTE_ACCEPTED') => ({ dev: 'LF_B2_EVENT_V1', seq, code });
function backend(options = {}) {
    const state = {}, calls = [], listeners = [];
    const api = { runtime: { id: 'extension', onMessage: { addListener(fn) { listeners.push(fn); } } },
        storage: { session: {
            async setAccessLevel(value) { calls.push(['trust', value.accessLevel]); if (options.trustFail) throw {}; },
            async get(key) { calls.push(['get']); return structuredClone({ [key]: state[key] }); },
            async set(value) { calls.push(['set']); if (options.writeFail) throw {}; await options.writeGate?.();
                Object.assign(state, structuredClone(value)); }
        } } };
    return { api, state, calls, listeners };
}
async function bound(options) {
    const b = backend(options), receiver = createReceiver(b.api);
    assert.equal((await receiver.register(r1)).status, 'PERSISTED');
    return { ...b, receiver };
}

test('AP input fingerprints, original bytes, exact reverse transforms and normal graph exclusion', () => {
    const built = compile();
    const ap = JSON.parse(fs.readFileSync('.playwright-mcp/g14-ap-20261108-evidence.json'));
    for (const input of ap.inputClosure.inputs) assert.equal(hash(fs.readFileSync(input.file)), input.sha256);
    for (const [file, replacements] of Object.entries(edits)) {
        let reversed = source.virtual[file];
        for (const [before, after] of [...replacements].reverse()) reversed = reversed.replace(after, before);
        assert.equal(reversed, source.originals[file]);
        new vm.Script(source.virtual[file]);
    }
    for (const [name, graph] of Object.entries(built.normal)) {
        assert.ok(!Object.keys(graph.sources).some(f => f.includes('dev-b2')));
        assert.equal(graph.code, fs.readFileSync(path.join(ap.build.output, `dist/${name}.js`), 'utf8'));
    }
    for (const file of ['src/bootstrap-extractor.js', 'src/bootstrap-coordinator.js', 'src/native-facts.js',
        'src/private-pending-scope.js', 'src/youtube-chat.js', 'src/production-manifest.js'])
        assert.equal(built.selected.read(file), fs.readFileSync(file, 'utf8'));
    assert.equal(Object.keys(built.content.sources).length, 28);
    assert.equal(Object.keys(built.worker.sources).length, 8);
    const originalManifest = JSON.parse(fs.readFileSync(path.join(ap.build.output, 'manifest.json')));
    const devManifest = JSON.parse(built.files['manifest.json']);
    for (const key of Object.keys(originalManifest).filter(k => !['name', 'action'].includes(k)))
        assert.deepEqual(devManifest[key], originalManifest[key]);
    assert.equal(devManifest.action.default_popup, 'dev-popup/popup.html');
    assert.ok(Object.keys(built.files).every(f => !f.startsWith('test/')));
});
test('hash/anchor mismatch fails closed before output; no alternate reader', () => {
    assert.throws(() => createReader(f => fs.readFileSync(f, 'utf8') + (f === 'src/production-content.js' ? ' ' : '')),
        /B2_SOURCE_MISMATCH/);
    for (const [file, replacements] of Object.entries(edits)) for (const [anchor] of replacements)
        assert.equal(source.originals[file].split(anchor).length, 2);
});
test('browser sender exact original authenticated route; ACK only after storage completion', async () => {
    const b = await bound();
    let release;
    b.api.storage.session.set = async value => { await new Promise(resolve => { release = resolve; }); Object.assign(b.state, structuredClone(value)); };
    let done = false;
    const response = b.receiver.receive(event(), sender()).then(r => { done = true; return r; });
    for (let i = 0; i < 8 && !release; i++) await Promise.resolve();
    assert.equal(done, false); assert.equal(b.state[KEY].cases[0].events.length, 0);
    release(); assert.equal((await response).status, 'PERSISTED');
    assert.equal(b.state[KEY].cases[0].events[0].code, 'ROUTE_ACCEPTED');
});
test('missing documentId, frame, foreign extension and inactive lifecycle reject', async () => {
    const b = await bound();
    for (const s of [{ ...sender(), documentId: undefined }, { ...sender(), documentId: 'invalid' },
        { ...sender(), frameId: 1 }, { ...sender(), id: 'foreign' }, { ...sender(), tab: { id: 8 } },
        { ...sender(), documentLifecycle: undefined }, { ...sender(), documentLifecycle: 'cached' }])
        assert.equal((await b.receiver.receive(event(), s)).status, 'NOT_ATTRIBUTABLE');
    assert.equal(b.state[KEY].cases[0].events.length, 0);
});
test('mismatched/new Document and stale original Document cannot select a case', async () => {
    const b = await bound();
    assert.equal((await b.receiver.receive(event(), sender(r2))).status, 'NOT_ATTRIBUTABLE');
    await b.receiver.register(r2);
    assert.equal((await b.receiver.receive(event(), sender())).status, 'NOT_ATTRIBUTABLE');
    assert.equal((await b.receiver.receive(event(), sender(r2))).status, 'PERSISTED');
    assert.equal(b.state[KEY].cases[0].current, false);
});
test('no payload identifiers, slot selection, sensitive strings or unexpected keys', async () => {
    const b = await bound();
    for (const key of ['documentId', 'tabId', 'frameId', 'slot', 'url', 'token', 'visitorData', 'body', 'continuation', 'chat'])
        assert.equal((await b.receiver.receive({ ...event(), [key]: 'SENSITIVE_SENTINEL' }, sender())).status, 'REJECTED');
    for (const code of ['SENSITIVE_SENTINEL', {}, null, 3])
        assert.equal((await b.receiver.receive(event(1, code), sender())).status, 'REJECTED');
    assert.ok(!JSON.stringify(b.state).includes('SENSITIVE_SENTINEL'));
    assert.equal(b.state[KEY].cases[0].events.length, 0);
});
test('sender URL and other private browser fields never inspected or emitted', async () => {
    const b = await bound(); let reads = 0;
    const s = sender(); for (const key of ['url', 'origin', 'title', 'cookie', 'token']) Object.defineProperty(s, key,
        { get() { reads++; throw Error('sensitive'); } });
    assert.equal((await b.receiver.receive(event(), s)).status, 'PERSISTED');
    assert.equal(reads, 0);
    const text = summarize(b.state[KEY]);
    assert.ok(!text.includes(r1.documentId)); assert.ok(!text.includes('tabId'));
});
test('accessor/Proxy schema faults rejected without arbitrary value serialization', async () => {
    const b = await bound(); let reads = 0;
    const m = { ...event() }; Object.defineProperty(m, 'code', { get() { reads++; throw {}; }, enumerable: true });
    assert.equal((await b.receiver.receive(m, sender())).status, 'REJECTED'); assert.equal(reads, 0);
    const proxy = new Proxy(event(), { ownKeys() { throw {}; } });
    assert.equal((await b.receiver.receive(proxy, sender())).status, 'REJECTED');
    assert.equal((await b.receiver.receive({ ...event(), toJSON() { throw {}; } }, sender())).status, 'REJECTED');
});
test('counter cap, gaps, replay and duplicate are diagnostic only', async () => {
    const b = await bound();
    assert.equal((await b.receiver.receive(event(0), sender())).status, 'REJECTED');
    await b.receiver.receive(event(2), sender());
    assert.equal(b.state[KEY].cases[0].incomplete, true);
    assert.equal((await b.receiver.receive(event(2), sender())).status, 'DUPLICATE');
    for (let seq = 3; seq <= 64; seq++) await b.receiver.receive(event(seq), sender());
    assert.equal((await b.receiver.receive(event(65), sender())).status, 'REJECTED');
    const c = b.state[KEY].cases[0]; assert.equal(c.events.length, 63); assert.equal(c.truncated, true);
    assert.ok(Buffer.byteLength(JSON.stringify(c)) <= 4096);
    assert.ok(Buffer.byteLength(summarize(b.state[KEY])) <= 2048);
});
test('two cases maximum, duplicate route never consumes a second case', async () => {
    const b = await bound();
    assert.equal((await b.receiver.register(r1)).status, 'DUPLICATE_ROUTE');
    await b.receiver.register(r2);
    assert.equal((await b.receiver.register({ ...r1, tabId: 10 })).status, 'TRUNCATED');
    assert.equal(b.state[KEY].cases.length, 2);
});
test('trusted-only storage gate must complete before persistence', async () => {
    const b = await bound();
    assert.deepEqual(b.calls[0], ['trust', 'TRUSTED_CONTEXTS']);
    const bad = backend({ trustFail: true }), r = createReceiver(bad.api);
    assert.equal((await r.register(r1)).status, 'UNOBSERVABLE');
    assert.equal(bad.calls.filter(c => c[0] === 'set').length, 0);
});
test('write failure is UNOBSERVABLE, never persisted; no retries', async () => {
    const b = backend({ writeFail: true }), r = createReceiver(b.api);
    assert.equal((await r.register(r1)).status, 'UNOBSERVABLE');
    assert.equal((await r.receive(event(), sender())).status, 'UNOBSERVABLE');
    assert.equal(b.calls.filter(c => c[0] === 'set').length, 1);
    assert.equal(summarize(b.state[KEY]), 'HISTORY_UNOBSERVABLE');
});
test('persisted terminal history survives new Worker receiver; lost history cannot be reconstructed', async () => {
    const b = await bound(); await b.receiver.receive(event(), sender());
    const fresh = createReceiver(b.api); // old Owner/Port absent; no Product callback exists here
    assert.ok(summarize(b.state[KEY]).includes('ROUTE_ACCEPTED'));
    await fresh.receive(event(2, 'BOOTSTRAP_ACCEPTED'), sender());
    assert.ok(summarize(b.state[KEY]).includes('BOOTSTRAP_ACCEPTED'));
    delete b.state[KEY];
    assert.equal(summarize(b.state[KEY]), 'HISTORY_UNOBSERVABLE');
    assert.equal((await fresh.receive(event(3), sender())).status, 'NOT_ATTRIBUTABLE');
});
test('oversized/malformed retained store fails closed without repair or sensitive output', async () => {
    const b = await bound(); b.state[KEY].cases[0].private = 'SENSITIVE_SENTINEL'.repeat(500);
    assert.equal(validStore(b.state[KEY]), false);
    assert.equal((await b.receiver.receive(event(), sender())).status, 'UNOBSERVABLE');
    assert.ok(!summarize(b.state[KEY]).includes('SENSITIVE_SENTINEL'));
});
test('bounded pending work cannot accumulate an unbounded message queue', async () => {
    const b = backend(); let release;
    b.api.storage.session.setAccessLevel = () => new Promise(resolve => { release = resolve; });
    const r = createReceiver(b.api), jobs = [];
    for (let i = 0; i < 100; i++) jobs.push(r.register(r1));
    await Promise.resolve(); release();
    const statuses = (await Promise.all(jobs)).map(r => r.status);
    assert.equal(statuses.filter(s => s === 'UNOBSERVABLE').length, 68);
    assert.equal(b.state[KEY].cases.length, 1);
});
test('emitter cap, reentry, API throw and callback fault never escape', () => {
    const sent = []; let emitter;
    emitter = createWitness({ sendMessage(value, callback) { sent.push(value); emitter('OWNER_RETURNED'); emitter('OWNER_RETURNED'); callback(); },
        get lastError() { throw {}; } });
    assert.doesNotThrow(() => { for (let i = 0; i < 100; i++) emitter('ROUTE_ACCEPTED'); });
    assert.equal(sent.length, 64); assert.equal(sent.at(-1).code, 'TRUNCATED');
    assert.deepEqual(sent.map(e => e.seq), Array.from({ length: 64 }, (_, i) => i + 1));
    assert.ok(sent.every(e => Object.keys(e).join() === 'dev,seq,code' && CODES.includes(e.code)));
    assert.doesNotThrow(() => createWitness({ sendMessage() { throw {}; } })('ROUTE_ACCEPTED'));
    assert.doesNotThrow(() => emitter({ toString() { throw {}; } }));
});
test('popup has no write, messaging, acquisition, download or automatic read path', () => {
    const text = fs.readFileSync('dev/g14-b2/popup.js', 'utf8');
    assert.doesNotMatch(text, /sendMessage|connect\(|executeScript|fetch\(|\.set\(|localStorage|storage\.(?:local|sync)|download|clipboard/);
    assert.ok(text.includes("addEventListener('click'"));
    assert.equal(summarize(undefined), 'HISTORY_UNOBSERVABLE');
    const c = { events: CODES.map((code, i) => ({ seq: i + 1, code })), incomplete: true, truncated: true };
    Object.defineProperty(c, 'binding', { get() { throw Error('private'); } });
    assert.doesNotThrow(() => summarize({ version: 1, cases: [c, c] }));
    assert.ok(Buffer.byteLength(summarize({ version: 1, cases: [c, c] })) <= 2048);
});

// Isolated VM module loader. Existing fixture declarations are reused, not old tests.
// Real Content receive()/complete()/flush() and original Owner/Worker execute.
function environment(dev, fault = false) {
    const context = vm.createContext({ console: { log() { throw Error('NO_LOG'); } }, TextEncoder, URL,
        AbortController, queueMicrotask, setImmediate, setTimeout, clearTimeout, Buffer });
    const cache = new Map(), sent = [], events = [], backendState = backend();
    const loader = file => {
        file = path.resolve(file);
        if (cache.has(file)) return cache.get(file).exports;
        const m = { exports: {} }; cache.set(file, m);
        const relative = path.relative(process.cwd(), file).replaceAll('\\', '/');
        const code = dev && source.virtual[relative] !== undefined ? source.virtual[relative] : fs.readFileSync(file, 'utf8');
        const req = id => {
            const resolved = createRequire(file).resolve(id);
            if (resolved.startsWith(process.cwd() + path.sep) && resolved.endsWith('.js')) return loader(resolved);
            return createRequire(file)(id);
        };
        vm.runInContext(`(function(module,exports,require,__filename,__dirname){\n${code}\n})`, context, { filename: file })
            (m, m.exports, req, file, path.dirname(file));
        return m.exports;
    };
    const manifest = JSON.parse(fs.readFileSync('build/g14-ap-first-watch-candidate-20261108/manifest.json'));
    const fixture = loader('test/fixtures/production-integration.js').fixture;
    const f = fixture(manifest, { mode: 'live' });
    Object.assign(f.api, { storage: backendState.api.storage });
    f.api.runtime.onMessage = { addListener(fn) { events.push(fn); } };
    f.api.runtime.sendMessage = (message, cb) => {
        if (fault) throw Error('DIAGNOSTIC_ONLY');
        sent.push(structuredClone(message));
        for (const fn of events) fn(message, { ...f.workerPort.sender, documentLifecycle: 'active' }, cb);
    };
    context.chrome = f.api;
    if (dev) loader('src/dev-b2-worker.js').install(f.api);
    return { f, sent, backendState, loader };
}
async function integrated(dev, fault = false) {
    const { f, sent, backendState } = environment(dev, fault);
    await f.start();
    assert.equal(f.injections.length, 1); assert.equal(f.requests.length, 1);
    assert.equal(f.requests[0].init.credentials, 'omit');
    assert.equal(f.injections[0].world, 'MAIN');
    await f.answer(0, f.livePayload()); f.launch(); await f.flush();
    const result = { connections: f.connections, injections: f.injections.length, requests: f.requests.length,
        pending: f.runtime.queue.snapshot().length, animations: f.r.animations.length,
        indicators: [...f.indicators], nativeCounts: { ...f.f.counts() }, owner: f.bridge.inspect().owner };
    f.bridge.retire(); await f.flush();
    return { result, sent, stored: backendState.state[KEY] };
}
test('seven actual original stage witnesses; original receive/complete path, one Owner/Port/READ, renderer queue commit', async () => {
    const baseline = await integrated(false), observed = await integrated(true), failedSink = await integrated(true, true);
    assert.deepEqual(observed.result, baseline.result); assert.deepEqual(failedSink.result, baseline.result);
    assert.equal(observed.result.animations, 1); // one initial launch only; NOT AJ P1 recovery
    for (const code of ['ROUTE_ACCEPTED', 'NATIVE_READY', 'SCOPE_CONNECTED', 'OWNER_RETURNED', 'BOOTSTRAP_ACCEPTED',
        'READ_TRANSPORT_ENTERED', 'RESPONSE_ACCEPTED', 'BATCH_ENTERED', 'BATCH_RETURNED', 'LAUNCH_COMMITTED'])
        assert.ok(observed.sent.some(e => e.code === code), code);
    assert.ok(summarize(observed.stored).includes('LAUNCH_COMMITTED'));
    assert.equal(failedSink.sent.length, 0);
});
test('original transport throw remains original fail-closed Owner outcome; diagnostics cannot retry', async () => {
    async function run(dev) {
        const { f } = environment(dev); const sentinel = {};
        let calls = 0; f.realm.fetch = () => { calls++; throw sentinel; };
        await f.start(); await f.flush();
        const result = { calls, injections: f.injections.length, status: JSON.parse(JSON.stringify(f.bridge.inspect())) };
        f.bridge.synchronize(); await f.flush(); assert.equal(calls, 1);
        return result;
    }
    assert.deepEqual(await run(true), await run(false));
});
test('original MAIN ERROR identity/then-getter/Proxy assignment and assimilation unchanged', async () => {
    const original = fs.readFileSync('src/bootstrap-extractor.js', 'utf8');
    assert.equal(source.read('src/bootstrap-extractor.js'), original);
    const extractor = require('../src/bootstrap-extractor.js');
    const sentinel = {};
    async function run() {
        const trace = [], context = vm.createContext({ document: { querySelector: () => null }, sentinel, trace });
        vm.runInContext(`Object.create = () => new Proxy({}, {
            set(t,k,v){ trace.push([k,v]); t[k]=v; return true; },
            get(t,k){ if(k==='then'){trace.push(['then']); throw sentinel;} return t[k]; }
        });`, context);
        const result = vm.runInContext(`(${extractor.toString()})('live')`, context);
        await assert.rejects(Promise.resolve(result), error => error === sentinel);
        return JSON.parse(JSON.stringify(trace));
    }
    assert.deepEqual(await run(), await run());
});
