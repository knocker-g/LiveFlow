import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { createReader, CODES, PINS } from '../tools/dev-d4-source.mjs';
import { hash } from '../tools/dev-b2-source.mjs';
const source = createReader();
const id = 'a'.repeat(32), documentId = '12345678-1234-1234-1234-123456789abc';
const eq = (a, b) => assert.ok(JSON.stringify(a) === JSON.stringify(b), 'FIXED_EQUIVALENCE_FAILURE');
function environment(dev, options = {}) {
    const trace = [], connections = [], inbound = [], messages = [], injections = [], ports = [], cache = new Map();
    let constructions = 0, nested = false;
    const sentinel = Object.freeze({});
    const manifest = JSON.parse(fs.readFileSync('build/g14-ap-first-watch-candidate-20261108/manifest.json'));
    const api = { runtime: { id, getManifest: () => manifest, onConnect: { addListener(fn) { connections.push(fn); } } },
        scripting: { async executeScript(args) { injections.push(args); return []; } } };
    const context = vm.createContext({ TextEncoder, URL: new Proxy(URL, { construct(target, args) {
        constructions++; trace.push('URL');
        if (options.reenter && !nested) { nested = true; connect({ url: 'https://www.youtube.com/' }); }
        if (options.constructorThrow) throw sentinel;
        if (options.fakeURL) return options.fakeURL(trace, sentinel);
        return new target(...args);
    } }), chrome: api, decodeURIComponent: value => { trace.push('decode');
        if (options.decodeThrow) throw sentinel; return options.decodeEmpty ? '' : decodeURIComponent(value); } });
    function load(name) {
        name = path.resolve(name);
        if (cache.has(name)) return cache.get(name).exports;
        const m = { exports: {} }; cache.set(name, m);
        const relative = path.relative(process.cwd(), name).replaceAll('\\', '/');
        const code = dev ? (dev === 'd1' ? source.base.read(relative) : source.read(relative)) : fs.readFileSync(name, 'utf8');
        const req = value => load(createRequire(name).resolve(value));
        vm.runInContext('(function(module,exports,require){' + code + '\n})', context)(m, m.exports, req);
        return m.exports;
    }
    const journal = dev ? load('src/dev-d1-journal.js').internal() : null;
    journal?.setReader(async () => undefined);
    const worker = load('src/production-worker.js');
    function connect(p = {}) {
        const listeners = new Set(), added = [], removed = [];
        const onDisconnect = {
            addListener(fn) {
                trace.push('disconnect.add');
                if (!listeners.has(fn)) { listeners.add(fn); added.push(fn); }
                if (p.disconnectOnAdd) fn();
            }
        };
        if (!p.omitRemoveListener) onDisconnect.removeListener = fn => {
            trace.push('disconnect.remove');
            if (listeners.delete(fn)) removed.push(fn);
        };
        const sender = new Proxy({ id: p.foreign ? 'foreign' : id, tab: new Proxy({ id: p.tab ?? 7 }, {
            get(t, k) { trace.push('tab.' + String(k)); return t[k]; } }), frameId: p.frame ?? 0,
            documentId: Object.hasOwn(p, 'documentId') ? p.documentId : documentId,
            url: Object.hasOwn(p, 'url') ? p.url : 'https://www.youtube.com/watch?v=synthetic' }, {
            get(t, k) { trace.push('sender.' + String(k)); if (p.throwAt === 'sender.' + String(k)) throw sentinel; return t[k]; } });
        const port = new Proxy({ sender, name: p.name ?? 'liveflow-bootstrap-private-v1',
            onDisconnect,
            onMessage: { addListener(fn) { trace.push('message.add'); inbound.push(fn); } },
            disconnect() { trace.push('disconnect'); if (p.disconnectThrow) throw sentinel; if (p.reenterDisconnect) connect({}); },
            postMessage(message) { trace.push('post'); messages.push(message); if (p.postThrow) throw sentinel;
                if (p.reenterPost) connect({}); if (p.invalidRequest) inbound.at(-1)({ kind: 'invalid' }); } }, {
            get(t, k) { trace.push('port.' + String(k)); if (p.throwAt === 'port.' + String(k)) throw sentinel; return t[k]; } });
        ports.push({ port, listeners, added, removed,
            fireDisconnect() { for (const fn of [...listeners]) if (listeners.has(fn)) fn(); } });
        return connections[0](port);
    }
    return { trace, worker, journal, context, connect, sentinel, inbound, injections, messages, ports, load,
        count: () => constructions, install: () => worker.installWorker(api), connections };
}
async function pair(options = {}, port = {}) {
    const a = environment(false, options), b = environment(true, options);
    await b.journal.control('ARM_A');
    assert.equal(a.install(), true); assert.equal(b.install(), true);
    const ar = a.connect(port), br = b.connect(port);
    eq(a.trace, b.trace); eq(a.messages, b.messages); assert.equal(ar, br);
    assert.equal(a.count(), b.count()); assert.equal(a.inbound.length, b.inbound.length);
    assert.equal(a.connections.length, 1); assert.equal(b.connections.length, 1);
    assert.equal(a.injections.length, 0); assert.equal(b.injections.length, 0);
    const out = JSON.parse(await b.journal.control('SEAL_A_START_B'));
    return { a, b, out };
}
test('pins and exact reversible virtual-only transformation', () => {
    for (const [p, pin] of Object.entries(PINS)) assert.equal(hash(fs.readFileSync(p)), pin);
    let reversed = source.worker;
    for (const [before, after] of [...source.edits].reverse()) reversed = reversed.replace(after, before);
    assert.equal(reversed, source.base.worker);
    assert.equal(source.worker.split('targetFromURL(sender.url, d4Slot)').length, 2);
    assert.equal(source.worker.split('api.runtime.onConnect.addListener(port => {').length, 2);
    assert.equal(source.read('src/production-content.js'), source.base.read('src/production-content.js'));
    assert.throws(() => createReader(p => fs.readFileSync(p, 'utf8') + (p === 'src/production-worker.js' ? ' ' : '')),
        e => e.message === 'D4_SOURCE_PIN');
});
const cases = [
    ['https://www.youtube.com/watch?v=synthetic', 'WATCH_TARGET_RETURNED'],
    ['https://www.youtube.com/live/synthetic', 'LIVE_TARGET_RETURNED'],
    ['https://www.youtube.com/', 'PATH_REJECT'],
    [undefined, 'URL_CONSTRUCTION_THROW'], ['malformed', 'URL_CONSTRUCTION_THROW'],
    ['https://www.youtube.com/watch', 'WATCH_QUERY_REJECT'],
    ['https://www.youtube.com/watch?v=', 'WATCH_QUERY_REJECT'],
    ['https://www.youtube.com/watch?v=a&v=b', 'WATCH_QUERY_REJECT'],
    ['http://www.youtube.com/watch?v=a', 'AUTHORITY_REJECT'],
    ['https://invalid.example/watch?v=a', 'AUTHORITY_REJECT'],
    ['https://www.youtube.com:444/watch?v=a', 'AUTHORITY_REJECT'],
    ['https://user:secret@www.youtube.com/watch?v=a', 'AUTHORITY_REJECT'],
    ['https://www.youtube.com/live/', 'PATH_REJECT'],
    ['https://www.youtube.com/live/a/extra', 'PATH_REJECT'],
    ['https://www.youtube.com/live/%ZZ', 'LIVE_DECODE_THROW'],
    ['https://www.youtube.com:443/watch?v=a#fragment', 'WATCH_TARGET_RETURNED']
];
for (const [i, [url, code]] of cases.entries()) test('fixed parser case ' + i, async () => {
    const { a, b, out } = await pair({}, { url });
    assert.equal(out.A.parserClass, code); assert.equal(a.count(), 1);
    assert.equal(b.trace.filter(x => x === 'sender.url').length, 1);
    const x = a.worker.targetFromURL(url), slot = {};
    const y = b.worker.targetFromURL(url, slot);
    assert.ok(Object.is(x, y), 'RETURN_IDENTITY'); assert.equal(slot.code, code);
});
for (const [i, options, code] of [
    [0, { constructorThrow: true }, 'URL_CONSTRUCTION_THROW'],
    [1, { decodeThrow: true }, 'LIVE_DECODE_THROW'],
    [2, { decodeEmpty: true }, 'LIVE_TARGET_RETURNED'],
    [3, { fakeURL: (trace, sentinel) => new Proxy({}, { get() { trace.push('hostile.URL'); throw sentinel; } }) }, 'OTHER_PARSER_THROW'],
    [4, { fakeURL: (trace, sentinel) => ({ protocol: 'https:', hostname: 'www.youtube.com', port: '', username: '', password: '', pathname: '/watch',
        get searchParams() { trace.push('searchParams'); throw sentinel; } }) }, 'OTHER_PARSER_THROW']
]) test('hostile parser case ' + i, async () => {
    const { out } = await pair(options, { url: 'https://www.youtube.com/live/synthetic' });
    assert.equal(out.A.parserClass, code);
});
for (const [i, p] of [
    { throwAt: 'sender.url' }, { throwAt: 'port.sender' }, { throwAt: 'sender.documentId' },
    { name: 'invalid' }, { foreign: true }, { documentId: undefined }, { documentId: 'invalid' },
    { frame: 1 }, { tab: -1 }, { postThrow: true }, { disconnectOnAdd: true },
    { name: 'invalid', disconnectThrow: true }, { invalidRequest: true }
].entries()) test('original callback negative case ' + i, async () => { await pair({}, p); });
test('coercion count, thrown identity and diagnostic sink failure', async () => {
    for (const dev of [false, true]) {
        const h = environment(dev); let count = 0;
        const raw = { toString() { count++; throw h.sentinel; } };
        assert.equal(h.worker.targetFromURL(raw), null); assert.equal(count, 1);
        const sink = new Proxy({}, { set() { throw h.sentinel; } });
        assert.equal(h.worker.targetFromURL('https://www.youtube.com/watch?v=a', sink), 'a');
        h.install(); h.connect({ throwAt: 'sender.url' });
        assert.equal(h.trace.filter(x => x === 'disconnect').length, 1);
    }
});
test('constructor reentry keeps original outer classification and D1 EXTRA_ATTEMPT fence', async () => {
    const { b, out } = await pair({ reenter: true });
    assert.equal(out.invalid, 'EXTRA_ATTEMPT'); assert.equal(out.status, 'NOT_ATTRIBUTABLE');
    assert.equal(out.A.parserClass, 'WATCH_TARGET_RETURNED'); assert.equal(b.count(), 2);
});
test('disconnect and post reentry preserve original traces', async () => {
    await pair({}, { name: 'invalid', reenterDisconnect: true });
    await pair({}, { reenterPost: true });
});
test('unavailable journal does not change Product; unarmed and lost phases fail closed', async () => {
    const b = environment(true); b.install(); b.connect({});
    assert.equal(JSON.parse(await b.journal.control('FINISH')).status, 'RUN_LOST');
    assert.equal(JSON.parse(await b.journal.control('ARM_A')).status, 'NOT_ATTRIBUTABLE');
    const no = source.worker.replace("require('./dev-d1-journal.js').internal().state", "(() => { throw {}; })()");
    assert.ok(no !== source.worker);
    const context = vm.createContext({ URL, module: { exports: {} }, require: name => {
        if (name === './dev-d1-journal.js') throw {}; return createRequire(path.resolve('src/production-worker.js'))(name);
    } });
    vm.runInContext(no, context);
    assert.equal(context.module.exports.targetFromURL('https://www.youtube.com/watch?v=a'), 'a');
});
test('readout fixed allowlist, no accessor execution, bounded JSON and unchanged D1 fields', async () => {
    const { b, out } = await pair();
    assert.ok(CODES.includes(out.A.parserClass));
    const originalJournal = fs.readFileSync('src/dev-d1-journal.js', 'utf8');
    for (const marker of ['EXTRA_ATTEMPT', 'RUN_LOST', 'NOT_ATTRIBUTABLE', 'REARM_DENIED'])
        assert.equal(source.journal.split(marker).length, originalJournal.split(marker).length);
    const record = b.journal.state.A;
    record.parserClass = 'private-sensitive-value';
    b.journal.state.phase = 'A';
    assert.equal(JSON.parse(await b.journal.control('SEAL_A_START_B')).A.parserClass, 'UNKNOWN');
    Object.defineProperty(record, 'parserClass', { get() { throw Error('MUST_NOT_READ'); } });
    b.journal.state.phase = 'A';
    const text = await b.journal.control('SEAL_A_START_B');
    assert.equal(JSON.parse(text).A.parserClass, 'UNKNOWN');
    assert.ok(Buffer.byteLength(text) <= 2048);
    for (const forbidden of ['private-sensitive-value', documentId, 'synthetic', 'documentId', 'tabId', 'frameId', 'https:', 'stack'])
        assert.ok(!text.includes(forbidden), 'FIXED_PRIVACY_FAILURE');
    assert.equal(JSON.parse(await b.journal.control({ command: 'FINISH', extra: true })).status, 'COMMAND_REJECTED');
});
test('successful URL/array proxy reads and authority short circuits are identical', async () => {
    for (const stop of ['none', 'protocol', 'hostname', 'port', 'username', 'password']) {
        const fakeURL = trace => {
            const values = new Proxy(['synthetic'], { get(t, k) { trace.push('values.' + String(k)); return t[k]; } });
            const params = new Proxy({ getAll() { trace.push('getAll.call'); return values; } }, {
                get(t, k) { trace.push('params.' + String(k)); return t[k]; } });
            const fields = { protocol: 'https:', hostname: 'www.youtube.com', port: '', username: '', password: '',
                pathname: '/watch', searchParams: params };
            if (stop !== 'none') fields[stop] = stop === 'protocol' ? 'http:' : 'invalid';
            return new Proxy(fields, { get(t, k) { trace.push('url.' + String(k)); return t[k]; } });
        };
        const { out } = await pair({ fakeURL });
        assert.equal(out.A.parserClass, stop === 'none' ? 'WATCH_TARGET_RETURNED' : 'AUTHORITY_REJECT');
    }
});
test('original D1 phase/status projection unchanged except fixed parser field', async () => {
    const a = environment('d1'), b = environment(true);
    for (const h of [a, b]) { await h.journal.control('ARM_A'); h.install(); h.connect({ url: 'https://www.youtube.com/' }); }
    const before = JSON.parse(await a.journal.control('SEAL_A_START_B'));
    const after = JSON.parse(await b.journal.control('SEAL_A_START_B'));
    delete after.A.parserClass; eq(before, after);
    for (const h of [a, b]) { h.connect({}); h.connect({}); }
    const x = JSON.parse(await a.journal.control('FINISH')), y = JSON.parse(await b.journal.control('FINISH'));
    delete y.A.parserClass; delete y.B.parserClass; eq(x, y);
    assert.equal(y.invalid, 'EXTRA_ATTEMPT');
});
test('actual Courier EXTRACT stays single-use with no control-created requests', async () => {
    const runs = [];
    for (const dev of [false, true]) {
        const h = environment(dev); if (dev) await h.journal.control('ARM_A');
        h.install(); h.connect({});
        const lifecycle = h.ports[0];
        assert.equal(h.messages.length, 1); assert.equal(h.messages[0].kind, 'ROUTE');
        assert.equal(lifecycle.listeners.size, 1);
        const workerListener = lifecycle.added[0];
        const request = { kind: 'EXTRACT_V2', operationId: 'b'.repeat(32), nativeMode: 'live' };
        h.inbound[0](request); h.inbound[0](request);
        assert.equal(lifecycle.added.length, 2);
        assert.notEqual(lifecycle.added[1], workerListener);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(h.injections.length, 1);
        const args = h.injections[0];
        assert.equal(args.world, 'MAIN');
        eq(args.target, { tabId: 7, documentIds: [documentId] }); eq(args.args, ['live']);
        assert.equal(lifecycle.removed.length, 1);
        assert.equal(lifecycle.removed[0], lifecycle.added[1]);
        assert.equal(lifecycle.listeners.size, 1); assert.ok(lifecycle.listeners.has(workerListener));
        assert.ok(h.trace.lastIndexOf('disconnect.remove') < h.trace.lastIndexOf('post'));
        if (dev) { await h.journal.control('SEAL_A_START_B'); await h.journal.control('FINISH'); }
        assert.equal(h.injections.length, 1);
        runs.push({ trace: h.trace, messages: h.messages, args: { ...args, func: String(args.func) } });
    }
    eq(runs[0], runs[1]);
});
test('EXTRACT missing removeListener remains DROPPED before permit, no retry', async () => {
    const runs = [];
    for (const dev of [false, true]) {
        const h = environment(dev); if (dev) await h.journal.control('ARM_A');
        h.install(); h.connect({ omitRemoveListener: true });
        const request = { kind: 'EXTRACT_V2', operationId: 'b'.repeat(32), nativeMode: 'live' };
        h.inbound[0](request); h.inbound[0](request);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(h.injections.length, 0); assert.equal(h.ports[0].added.length, 1);
        assert.equal(h.messages.length, 1);
        // Observe the real Courier's returned outcome at its public private-module seam.
        // The Worker intentionally discards this outcome; no Product code is replaced.
        let permitCalls = 0;
        const courier = h.load('src/bootstrap-coordinator.js').createBootstrapCourier({
            scripting: { executeScript() { throw Error('UNREACHABLE'); } }, extensionId: id,
            channel: h.ports[0].port, operationId: 'b'.repeat(32), nativeMode: 'live',
            consumePermit() { permitCalls++; return true; }
        });
        assert.equal((await courier.dispatch()).status, 'DROPPED');
        assert.equal((await courier.dispatch()).status, 'IGNORED');
        assert.equal(permitCalls, 0); assert.equal(h.injections.length, 0);
        runs.push({ trace: h.trace, messages: h.messages });
    }
    eq(runs[0], runs[1]);
});
test('EXTRACT closed Port and malformed request remain fail-closed', async () => {
    for (const scenario of ['closed', 'malformed']) {
        const runs = [];
        for (const dev of [false, true]) {
            const h = environment(dev); if (dev) await h.journal.control('ARM_A');
            h.install(); h.connect({});
            const request = { kind: 'EXTRACT_V2', operationId: 'b'.repeat(32), nativeMode: 'live' };
            if (scenario === 'closed') h.ports[0].fireDisconnect();
            h.inbound[0](scenario === 'malformed' ? { ...request, extra: true } : request);
            h.inbound[0](request);
            await new Promise(resolve => setImmediate(resolve));
            assert.equal(h.injections.length, 0); assert.equal(h.ports[0].added.length, 1);
            assert.equal(h.messages.length, 1);
            runs.push({ trace: h.trace, messages: h.messages });
        }
        eq(runs[0], runs[1]);
    }
});
test('EXTRACT listener removal is identity-specific and cannot revive terminal callback', async () => {
    for (const dev of [false, true]) {
        const h = environment(dev); if (dev) await h.journal.control('ARM_A');
        h.install(); h.connect({});
        const lifecycle = h.ports[0], workerListener = lifecycle.added[0];
        lifecycle.port.onDisconnect.addListener(workerListener);
        assert.equal(lifecycle.listeners.size, 1);
        lifecycle.port.onDisconnect.removeListener(() => {});
        assert.equal(lifecycle.listeners.size, 1); assert.equal(lifecycle.removed.length, 0);
        const request = { kind: 'EXTRACT_V2', operationId: 'b'.repeat(32), nativeMode: 'live' };
        h.inbound[0](request);
        // Simulate browser-owned disconnection while the original permit await is pending.
        lifecycle.fireDisconnect();
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(lifecycle.removed.length, 1); assert.equal(lifecycle.removed[0], lifecycle.added[1]);
        assert.ok(lifecycle.listeners.has(workerListener)); assert.equal(h.injections.length, 0);
        h.inbound[0](request); lifecycle.fireDisconnect();
        assert.equal(h.injections.length, 0); assert.equal(lifecycle.removed.length, 1);
    }
});
test('sink failure, primary exception identity and function-return identity remain truthful', async () => {
    for (const dev of [false, true]) {
        const h = environment(dev); if (dev) await h.journal.control('ARM_A');
        const sentinel = h.sentinel;
        assert.equal(h.worker.targetFromURL(new Proxy({}, { get() { throw sentinel; } })), null);
        h.context.decodeURIComponent = () => sentinel;
        const sink = new Proxy({}, { set() { throw sentinel; } });
        assert.equal(h.worker.targetFromURL('https://www.youtube.com/live/synthetic', sink), sentinel);
        const api = { runtime: { onConnect: { addListener() { throw sentinel; } },
            getManifest: () => JSON.parse(fs.readFileSync('build/g14-ap-first-watch-candidate-20261108/manifest.json')) },
            scripting: { executeScript() {} } };
        assert.throws(() => h.worker.installWorker(api), error => error === sentinel);
    }
});
