import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { createReader, replacements, PIN } from '../tools/dev-d1-source.mjs';
import { compile } from '../tools/build-d1-diagnostic.mjs';
import { hash } from '../tools/dev-b2-source.mjs';
const require = createRequire(import.meta.url);
const { createJournal } = require('../src/dev-d1-journal.js');
const { createReceiver, KEY } = require('../src/dev-d1-worker.js');
const source = createReader();
const ID = 'a'.repeat(32);
const A = { tabId: 7, frameId: 0, documentId: '12345678-1234-1234-1234-123456789abc' };
const B = { ...A, documentId: '22345678-1234-1234-1234-123456789abc' };
const plain = x => JSON.parse(JSON.stringify(x));
const flush = () => new Promise(resolve => setImmediate(resolve));
function backend() {
    const data = {}, calls = [], options = { fail: false, hold: false }, gates = [];
    const session = {
        async setAccessLevel(value) { calls.push(['trust', value.accessLevel]); },
        async get(key) { calls.push(['get']); return structuredClone({ [key]: data[key] }); },
        async set(value) {
            calls.push(['set']);
            if (options.fail) throw {};
            if (options.hold) await new Promise(resolve => gates.push(resolve));
            Object.assign(data, structuredClone(value));
        }
    };
    return { data, calls, options, gates, session };
}
function environment(dev, { diagnostic = false, storage = backend(), connectThrow = null } = {}) {
    const trace = [], listeners = [], messageListeners = [], injections = [];
    const manifest = JSON.parse(fs.readFileSync('build/g14-ap-first-watch-candidate-20261108/manifest.json'));
    manifest.name = 'LiveFlow D1 ISOLATED DEV — OBSERVER_AFFECTED';
    const api = { runtime: { id: ID, getManifest: () => manifest,
        onConnect: { addListener(fn) { if (connectThrow) throw connectThrow; listeners.push(fn); } },
        onMessage: { addListener(fn) { messageListeners.push(fn); } } },
        storage: { session: storage.session },
        scripting: { async executeScript(args) { injections.push(args); return [{ frameId: 0,
            documentId: A.documentId, result: { status: 'ERROR', code: 'INVALID_SOURCE' } }]; } } };
    const context = vm.createContext({ chrome: api, TextEncoder, URL, queueMicrotask,
        location: { protocol: 'chrome-extension:', pathname: '/dist/worker.js', hostname: ID },
        console: { log() { throw Error('NO_RAW_LOG'); } } });
    const cache = new Map();
    function load(file) {
        file = path.resolve(file);
        if (cache.has(file)) return cache.get(file).exports;
        const m = { exports: {} }; cache.set(file, m);
        const relative = path.relative(process.cwd(), file).replaceAll('\\', '/');
        const code = dev && relative === 'src/production-worker.js' ? source.worker : fs.readFileSync(file, 'utf8');
        const req = name => {
            const resolved = createRequire(file).resolve(name);
            return resolved.startsWith(process.cwd() + path.sep) && resolved.endsWith('.js') ? load(resolved) : createRequire(file)(name);
        };
        vm.runInContext(`(function(module,exports,require){\n${code}\n})`, context, { filename: file })(m, m.exports, req);
        return m.exports;
    }
    const journal = dev ? load('src/dev-d1-journal.js').internal() : null;
    if (diagnostic) load('src/dev-d1-worker.js').install(api);
    else if (journal) journal.setReader(async () => undefined);
    const worker = load('src/production-worker.js');
    return { api, context, load, journal, storage, trace, listeners, messageListeners, injections,
        install: () => worker.installWorker(api), connect(port) { assert.equal(listeners.length, 1); return listeners[0](port); } };
}
function port(h, options = {}) {
    const route = { ...A, ...options.route }, messages = [], inbound = [], disconnected = [];
    const trace = h.trace, sentinel = options.sentinel || {};
    const data = { id: options.foreign ? 'foreign' : ID, frameId: route.frameId,
        documentId: route.documentId, url: options.url ?? 'https://www.youtube.com/watch?v=synthetic' };
    const tab = new Proxy({ id: route.tabId }, { get(t, k) { trace.push('tab.' + String(k));
        if (options.throwAt === 'tab.' + String(k)) throw sentinel; return t[k]; } });
    const sender = new Proxy({ ...data, tab }, { get(t, k) { trace.push('sender.' + String(k));
        if (options.throwAt === 'sender.' + String(k)) throw sentinel; return t[k]; } });
    const values = {
        sender, name: options.name ?? 'liveflow-bootstrap-private-v1',
        onDisconnect: { addListener(fn) { trace.push('disconnect.add'); disconnected.push(fn); options.onAddDisconnect?.(fn); },
            removeListener(fn) { trace.push('disconnect.remove'); const at = disconnected.indexOf(fn); if (at >= 0) disconnected.splice(at, 1); } },
        onMessage: { addListener(fn) { trace.push('message.add'); inbound.push(fn); } },
        disconnect() { trace.push('disconnect.call'); options.onDisconnect?.(); if (options.disconnectThrow) throw sentinel; },
        postMessage(value) { trace.push('post.call'); messages.push(plain(value)); options.onPost?.(inbound); if (options.postThrow) throw sentinel; }
    };
    const p = new Proxy(values, { get(t, k) { trace.push('port.' + String(k));
        if (options.throwAt === 'port.' + String(k)) throw sentinel; return t[k]; } });
    return { p, messages, inbound, disconnected, route };
}
async function routed(dev, options = {}) {
    const h = environment(dev); if (dev) assert.equal(JSON.parse(await h.journal.control('ARM_A')).status, 'ARMED_A');
    assert.equal(h.install(), true); const p = port(h, options); const returned = h.connect(p.p);
    await flush(); return { h, p, result: { returned, trace: h.trace, messages: p.messages, listenerCount: h.listeners.length } };
}
async function ready(storage = backend()) {
    const h = environment(true, { diagnostic: true, storage }); h.install();
    assert.equal(JSON.parse(await h.journal.control('ARM_A')).status, 'ARMED_A');
    return h;
}
function read(text) { assert.ok(Buffer.byteLength(text) <= 2048); return JSON.parse(text); }

test('pins, exact reversible Worker insertions and unchanged original Product/B2/AP graphs', () => {
    assert.equal(hash(source.original), PIN);
    let reversed = source.worker;
    for (const [before, after] of [...replacements()].reverse()) reversed = reversed.replace(after, before);
    assert.equal(reversed, source.original);
    const compiled = compile();
    new vm.Script(compiled.worker.code);
    assert.equal(compiled.worker.code.split('api.runtime.onConnect.addListener(port => {').length, 2);
    assert.equal(compiled.files['dist/content.js'].toString(), fs.readFileSync('build/g14-b2-private-diagnostic-20261109/dist/content.js', 'utf8'));
    for (const graph of ['content', 'worker'])
        assert.equal(compiled.baseline.normal[graph].code, fs.readFileSync('build/g14-ap-first-watch-candidate-20261108/dist/' + graph + '.js', 'utf8'));
    const d1 = JSON.parse(compiled.files['manifest.json']), b2 = JSON.parse(compiled.baseline.files['manifest.json']);
    assert.deepEqual({ ...d1, name: b2.name }, b2);
    assert.ok(!Object.keys(compiled.baseline.normal.worker.sources).some(f => /dev-d1/.test(f)));
    assert.equal(Object.keys(compiled.worker.sources).length, 9);
});
test('source/hash mismatch blocks before output writes', () => {
    assert.throws(() => createReader(file => fs.readFileSync(file, 'utf8') + (file === 'src/production-worker.js' ? ' ' : '')));
});
for (const [name, options, category] of [
    ['port name', { name: 'other' }, 'PORT_NAME_MISMATCH'],
    ['extension', { foreign: true }, 'EXTENSION_ID_MISMATCH'],
    ['target', { url: 'https://www.youtube.com/' }, 'TARGET_INVALID'],
    ['document', { route: { documentId: undefined } }, 'ENVELOPE_INVALID_UNCLASSIFIED'],
    ['frame', { route: { frameId: 1 } }, 'ENVELOPE_INVALID_UNCLASSIFIED']])
test('actual original guard rejection and trace equivalence: ' + name, async () => {
    const a = await routed(false, options), b = await routed(true, options);
    assert.deepEqual(b.result, a.result);
    const receipt = b.h.journal.state.A; assert.equal(receipt.routeGate, 'REJECTED');
    const out = read(await b.h.journal.control('SEAL_A_START_B'));
    assert.equal(out.A.rejectCategory, category); assert.equal(out.A.registration, 'UNKNOWN');
    assert.equal(b.p.messages.length, 0);
});
test('actual accepted gate retains original reads/order/post and one listener', async () => {
    const a = await routed(false), b = await routed(true);
    assert.deepEqual(b.result, a.result); assert.equal(b.h.journal.state.A.routeGate, 'ACCEPTED');
    assert.equal(b.h.journal.state.A.postReturned, true); assert.equal(b.p.messages.length, 1);
});
test('all sender/property Proxy exceptions preserve original short-circuit and outcome', async () => {
    for (const throwAt of ['port.sender', 'sender.tab', 'tab.id', 'sender.frameId', 'sender.documentId',
        'sender.url', 'port.name', 'sender.id', 'port.onDisconnect', 'port.onMessage', 'port.postMessage']) {
        const sentinel = {};
        const a = await routed(false, { throwAt, sentinel }), b = await routed(true, { throwAt, sentinel });
        assert.deepEqual(b.result, a.result, throwAt);
        assert.equal(b.h.journal.state.A.setupThrow, true);
    }
});
test('rejected disconnect throw preserves reached rejection, original double-disconnect behavior', async () => {
    const a = await routed(false, { name: 'bad', disconnectThrow: true });
    const b = await routed(true, { name: 'bad', disconnectThrow: true });
    assert.deepEqual(b.result, a.result); assert.equal(b.h.journal.state.A.routeGate, 'REJECTED');
    assert.equal(b.h.trace.filter(x => x === 'disconnect.call').length, 2);
});
test('postMessage throw and disconnect/listener reentrancy do not change routing', async () => {
    for (const options of [{ postThrow: true }, { onAddDisconnect: fn => fn() },
        { name: 'bad', onDisconnect() {} }, { onPost: inbound => { for (const fn of inbound) fn({ kind: 'bad' }); } }]) {
        const a = await routed(false, options), b = await routed(true, options);
        assert.deepEqual(b.result, a.result);
    }
});
test('original primary install exception identity and post-guard freeze failure preserved', async () => {
    const sentinel = {};
    for (const dev of [false, true]) {
        const h = environment(dev, { connectThrow: sentinel });
        assert.throws(h.install, error => error === sentinel);
    }
    async function run(dev) {
        const h = environment(dev); if (dev) await h.journal.control('ARM_A'); h.install();
        const object = vm.runInContext('Object', h.context), freeze = object.freeze;
        object.freeze = value => { if (value && Object.hasOwn(value, 'tabId')) throw sentinel; return freeze(value); };
        const p = port(h); h.connect(p.p); await flush();
        return { trace: h.trace, messages: p.messages, verdict: h.journal?.state.A.routeGate };
    }
    const a = await run(false), b = await run(true);
    assert.deepEqual(b.trace, a.trace); assert.deepEqual(b.messages, a.messages);
    assert.equal(b.verdict, 'ACCEPTED');
});
test('actual original callbacks + successful storage ACK bind distinct A/B and qualify continuity', async () => {
    const h = await ready(); h.connect(port(h).p); await flush();
    const a = read(await h.journal.control('SEAL_A_START_B'));
    assert.equal(a.A.registration, 'COMMITTED'); assert.equal(a.status, 'ARMED_B');
    h.connect(port(h, { route: B }).p); await flush();
    const out = read(await h.journal.control('FINISH'));
    assert.equal(out.status, 'FINISHED'); assert.equal(out.B.registration, 'COMMITTED');
    assert.equal(out.correlation.newDocument, true); assert.equal(out.correlation.sameTarget, true);
    assert.equal(out.correlation.continuity, 'CONTINUITY_QUALIFIED');
    assert.deepEqual(out.correlation.slots, [{ matchesA: true, matchesB: false }, { matchesA: false, matchesB: true }]);
    assert.equal(h.listeners.length, 1); assert.equal(h.messageListeners.length, 1);
    assert.equal(h.injections.length, 0);
});
test('actual registration write rejection -> FAILED in independent memory; no retry', async () => {
    const h = await ready(); h.storage.options.fail = true;
    h.connect(port(h).p); await flush();
    const out = read(await h.journal.control('SEAL_A_START_B'));
    assert.equal(out.A.routeGate, 'ACCEPTED'); assert.equal(out.A.registration, 'FAILED');
    assert.equal(out.A.reason, 'WRITE_FAILED'); assert.equal(h.storage.data[KEY], undefined);
    assert.equal(h.storage.calls.filter(x => x[0] === 'set').length, 1);
});
test('pending registration stays UNKNOWN; late completion remains captured A after B phase', async () => {
    const h = await ready(); h.storage.options.hold = true;
    h.connect(port(h).p); await flush(); assert.equal(h.storage.gates.length, 1);
    const sealed = read(await h.journal.control('SEAL_A_START_B'));
    assert.equal(sealed.A.registration, 'UNKNOWN'); assert.equal(sealed.status, 'ARMED_B');
    h.connect(port(h, { route: B }).p);
    h.storage.options.hold = false; h.storage.gates.shift()(); await flush();
    const out = read(await h.journal.control('FINISH'));
    assert.equal(out.A.registration, 'COMMITTED'); assert.equal(out.A.registrationAtSeal, 'UNKNOWN');
    assert.equal(out.B.registration, 'COMMITTED'); assert.equal(h.storage.data[KEY].cases.length, 2);
});
test('A missing, later first stored B cannot silently become human A', async () => {
    const h = await ready(); const before = read(await h.journal.control('SEAL_A_START_B'));
    assert.equal(before.status, 'NOT_ATTRIBUTABLE'); assert.equal(before.A.routeGate, 'NOT_OBSERVED');
    h.connect(port(h, { route: B }).p); await flush();
    const out = read(await h.journal.control('FINISH'));
    assert.equal(out.status, 'PHASE_REJECTED'); assert.equal(out.A.routeGate, 'NOT_OBSERVED');
    assert.equal(out.B.routeGate, 'NOT_OBSERVED'); assert.equal(h.storage.data[KEY].cases.length, 1);
});
test('A committed then history lost/recreated by B is positively detected', async () => {
    const h = await ready(); h.connect(port(h).p); await flush(); await h.journal.control('SEAL_A_START_B');
    delete h.storage.data[KEY]; // synthetic external loss, never a diagnostic implementation action
    h.connect(port(h, { route: B }).p); await flush();
    const out = read(await h.journal.control('FINISH'));
    assert.equal(out.A.registration, 'COMMITTED'); assert.equal(out.status, 'NOT_ATTRIBUTABLE');
    assert.equal(out.correlation.continuity, 'CONTINUITY_LOST');
    assert.deepEqual(out.correlation.slots, [{ matchesA: false, matchesB: true }]);
});
test('same binding late callback cannot be labelled distinct B', async () => {
    const h = await ready(); h.connect(port(h).p); await flush(); await h.journal.control('SEAL_A_START_B');
    h.connect(port(h).p); await flush(); const out = read(await h.journal.control('FINISH'));
    assert.equal(out.status, 'NOT_ATTRIBUTABLE'); assert.equal(out.correlation.newDocument, false);
    assert.equal(out.B.registration, 'UNKNOWN'); assert.equal(out.B.reason, 'DUPLICATE_BINDING');
});
test('extra original callbacks invalidate attribution without blocking original callbacks', async () => {
    const h = await ready(); const p = port(h), q = port(h, { route: B });
    h.connect(p.p); h.connect(q.p); await flush();
    const out = read(await h.journal.control('SEAL_A_START_B'));
    assert.equal(out.status, 'NOT_ATTRIBUTABLE'); assert.equal(out.invalid, 'EXTRA_ATTEMPT');
    assert.equal(out.correlation.aQualified, false); assert.equal(p.messages.length + q.messages.length, 2);
});
test('cross-tab/target B and invalid document binding fail closed', async () => {
    for (const options of [{ route: { ...B, tabId: 8 } }, { route: B, url: 'https://www.youtube.com/watch?v=other' },
        { route: { ...B, documentId: undefined } }]) {
        const h = await ready(); h.connect(port(h).p); await flush(); await h.journal.control('SEAL_A_START_B');
        h.connect(port(h, options).p); await flush(); const out = read(await h.journal.control('FINISH'));
        assert.equal(out.status, 'NOT_ATTRIBUTABLE'); assert.equal(out.correlation.bQualified, false);
        assert.ok(out.correlation.slots.every(s => s.matchesB === 'UNKNOWN'));
    }
});
test('fresh Worker cannot continue old run or auto-rearm from retained store', async () => {
    const old = await ready(); old.connect(port(old).p); await flush(); await old.journal.control('SEAL_A_START_B');
    const fresh = environment(true, { diagnostic: true, storage: old.storage }); fresh.install();
    assert.equal(read(await fresh.journal.control('FINISH')).status, 'RUN_LOST');
    assert.equal(read(await fresh.journal.control('SEAL_A_START_B')).status, 'RUN_LOST');
    assert.equal(read(await fresh.journal.control('ARM_A')).status, 'OCCUPIED_OR_AMBIGUOUS_HISTORY');
    assert.equal(read(await old.journal.control('ARM_A')).status, 'REARM_DENIED');
});
test('Console interface is immutable Worker-only and exposes no writable Product references', async () => {
    const h = await ready(); const capability = h.context.LF_DEV_D1_V1;
    assert.deepEqual(Object.keys(capability), ['control']); assert.equal(Object.isFrozen(capability), true);
    const d = Object.getOwnPropertyDescriptor(h.context, 'LF_DEV_D1_V1'); assert.equal(d.writable, false);
    const module = h.load('src/dev-d1-journal.js');
    assert.equal(module.installConsole({ document: {}, chrome: h.api, location: h.context.location }), false);
    assert.equal(module.installConsole({ chrome: h.api, location: { protocol: 'https:', pathname: '/dist/worker.js', hostname: ID } }), false);
    assert.equal(module.installConsole({ chrome: h.api, location: { protocol: 'chrome-extension:', pathname: '/dist/worker.js', hostname: 'foreign' } }), false);
});
test('fixed output never includes private binding, target, exception or injected strings', async () => {
    const h = await ready(); h.connect(port(h).p); await flush(); await h.journal.control('SEAL_A_START_B');
    h.connect(port(h, { route: B }).p); await flush();
    const text = await h.journal.control('FINISH'); read(text);
    for (const value of [A.documentId, B.documentId, 'synthetic', 'documentId', 'https:', 'tabId', 'stack', 'continuation'])
        assert.ok(!text.includes(value), value);
    const no = read(await h.journal.control({ toString() { throw {}; } })); assert.equal(no.status, 'COMMAND_REJECTED');
});
test('controls cannot trigger extra Product injection/Port/READ; original Worker request remains one-shot', async () => {
    const h = await ready(), p = port(h); h.connect(p.p); await flush();
    const before = h.injections.length;
    await h.journal.control('SEAL_A_START_B'); await h.journal.control('FINISH');
    assert.equal(h.injections.length, before); assert.equal(h.listeners.length, 1);
    const request = { kind: 'EXTRACT_V2', operationId: '7'.repeat(32), nativeMode: 'live' };
    for (const fn of p.inbound) { fn(request); fn(request); } await flush();
    assert.equal(h.injections.length, 1); assert.equal(h.injections[0].world, 'MAIN');
    assert.deepEqual(plain(h.injections[0].target.documentIds), [A.documentId]);
});
test('event sender metadata rejection never changes registration receipt or erases store', async () => {
    const b = backend(), j = createJournal(), api = { runtime: { id: ID }, storage: { session: b.session } };
    const r = createReceiver(api, j); await j.control('ARM_A');
    const receipt = { route: A, target: 'synthetic', routeGate: 'ACCEPTED', reject: 0,
        registration: 'UNKNOWN', reason: 'UNFINISHED', writeStarted: false };
    j.state.A = receipt; await r.register(A, receipt);
    const event = { dev: 'LF_B2_EVENT_V1', seq: 1, code: 'ROUTE_ACCEPTED' };
    assert.equal((await r.receive(event, { id: ID, tab: { id: 7 }, frameId: 0, documentLifecycle: 'active' })).status, 'NOT_ATTRIBUTABLE');
    assert.equal(receipt.registration, 'COMMITTED'); assert.equal(b.data[KEY].cases[0].events.length, 0);
});
test('unarmed activity and reentrant controls never authorize a run', async () => {
    const h = environment(true, { diagnostic: true }); h.install(); h.connect(port(h).p); await flush();
    assert.equal(read(await h.journal.control('ARM_A')).status, 'NOT_ATTRIBUTABLE');
    const j = createJournal(); let release; j.setReader(() => new Promise(resolve => { release = resolve; }));
    const pending = j.control('ARM_A');
    assert.equal(read(await j.control('ARM_A')).status, 'BUSY_UNKNOWN'); release(undefined);
    assert.equal(read(await pending).status, 'ARMED_A');
});
