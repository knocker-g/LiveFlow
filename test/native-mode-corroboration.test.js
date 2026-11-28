'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const extract = require('../src/bootstrap-extractor');
const { validateMainResult, validateEnvelope } = require('../src/bootstrap-contract');
const { createLiveAcquisitionOwner } = require('../src/acquisition-owner');
const { fixture: nativeFixture } = require('./fixtures/native-facts-dom');
const { fixture: productionFixture } = require('./fixtures/production-integration');
const { load } = require('./fixtures/acquisition-harness');
const manifest = JSON.parse(fs.readFileSync('build/replay-z-production-20261029-final/manifest.json'));

function page() {
    const renderer = { continuations: [{ reloadContinuationData: { continuation: 'fixture' } }] };
    const root = { isConnected: true, data: { currentVideoEndpoint: { watchEndpoint: { videoId: 'target' } },
        contents: { twoColumnWatchNextResults: { conversationBar: { liveChatRenderer: renderer } } } } };
    const document = { querySelector: () => root }; root.ownerDocument = document;
    return { renderer, root, document, window: { INNERTUBE_CONTEXT: { hl: 'en' } } };
}
function run(p, mode) {
    return vm.runInNewContext(`(${extract.toString()})(hint)`, { ...p, hint: mode });
}
const plain = x => JSON.parse(JSON.stringify(x));
function error(p, mode, code) { assert.deepEqual(plain(run(p, mode)), { status: 'ERROR', code }); }

for (const hint of ['live', 'replay']) test(`genuine absence corroborated ${hint}, exact success schema`, () => {
    const p = page(), r = run(p, hint);
    assert.equal(r.mode, hint); assert.equal(validateMainResult(r).valid, true);
    assert.deepEqual(Object.keys(r), ['status','source','targetId','mode','continuation','context']);
});
for (const value of [true, false]) for (const inherited of [false, true]) test(`Boolean precedence ${value} inherited=${inherited}`, () => {
    const p = page();
    if (inherited) Object.setPrototypeOf(p.renderer, { isReplay: value }); else p.renderer.isReplay = value;
    assert.equal(run(p, value ? 'live' : 'replay').mode, value ? 'replay' : 'live');
});
test('present invalid values, missing/unknown/object corroboration do not become Live', () => {
    for (const value of [undefined, null, 0, 'live', {}]) {
        const p = page(); p.renderer.isReplay = value; error(p, 'live', 'INVALID_MODE');
    }
    for (const hint of [undefined, null, '', 'LIVE', {}, false]) error(page(), hint, 'INVALID_SOURCE');
});
test('accessor, Proxy, same-string exception and prototype exhaustion never use hint', () => {
    const p = page(); let getters = 0;
    Object.defineProperty(p.renderer, 'isReplay', { get() { getters++; return false; } });
    error(p, 'live', 'ACCESSOR_FORBIDDEN'); assert.equal(getters, 0);
    for (const thrown of ['INVALID_SOURCE', {}, 'ACCESSOR_FORBIDDEN']) {
        const q = page(); q.root.data.contents.twoColumnWatchNextResults.conversationBar.liveChatRenderer =
            new Proxy(q.renderer, { getOwnPropertyDescriptor() { throw thrown; } });
        error(q, 'live', typeof thrown === 'string' ? thrown : 'EXTRACTION_EXCEPTION');
    }
    const q = page(); Object.setPrototypeOf(q.renderer, Object.create(Object.create({})));
    error(q, 'live', 'PROTOTYPE_EXHAUSTED');
});
test('single bounded mode walk preserves unrelated descriptor order and final IS08', () => {
    const p = page(), trace = [];
    const proxy = new Proxy(p.renderer, {
        getOwnPropertyDescriptor(t, k) { trace.push(String(k)); return Reflect.getOwnPropertyDescriptor(t, k); },
        getPrototypeOf(t) { trace.push('prototype'); return Reflect.getPrototypeOf(t); },
        get() { throw Error('no page get'); }
    });
    p.root.data.contents.twoColumnWatchNextResults.conversationBar.liveChatRenderer = proxy;
    assert.equal(run(p, 'live').status, 'OK');
    assert.deepEqual(trace, ['isReplay','prototype','continuations']);
    const q = page(); let queries = 0;
    q.document.querySelector = () => ++queries === 1 ? q.root : {};
    error(q, 'live', 'INVALID_SOURCE'); assert.equal(queries, 2);
});

function ownerFixture(mode = 'live') {
    const f = nativeFixture(); f.options.mode = mode;
    f.value(f.child).url = `https://www.youtube.com/${mode === 'live' ? 'live_chat' : 'live_chat_replay'}?v=target`;
    const clock = load('acquisition-owner.test.js', ['fakeClock']).fakeClock();
    const config = { document: f.document, route: f.options.route, nativeFacts: { ...f.options },
        clock, timers: clock, core: require('../src/chat-read-core'), control: require('../src/replay-control-plane-core'),
        entropy: bytes => bytes.fill(1), AbortController, transport() { throw Error('no READ in fixture'); }, onBatch() {} };
    const owner = createLiveAcquisitionOwner(config); assert.ok(owner);
    const channel = {}, handle = owner.openBootstrap(channel); assert.ok(handle);
    const consume = () => handle.consumePermit({ operationId: handle.operationId, route: config.route });
    return { f, config, clock, owner, channel, handle, consume };
}
for (const mode of ['live', 'replay']) test(`original branded Native handle one-shot ${mode}`, () => {
    const h = ownerFixture(mode); assert.equal(h.consume(), true);
    assert.equal(h.handle.takeModeCorroboration(), mode); assert.equal(h.handle.takeModeCorroboration(), null);
    assert.equal(h.consume(), null); h.owner.cancel();
});
test('pre-permit take denies without spending; synthetic readFacts is not Native authority', () => {
    const h = ownerFixture(); assert.equal(h.handle.takeModeCorroboration(), null);
    assert.equal(h.consume(), true); assert.equal(h.handle.takeModeCorroboration(), 'live');
    assert.equal(h.handle.takeModeCorroboration(), null); h.owner.cancel();
    const s = load('acquisition-owner.test.js').harness(); s.courier();
    assert.equal(s.bridge.consumePermit({ operationId: s.bridge.operationId, route: s.config.route }), true);
    assert.equal(s.bridge.takeModeCorroboration(), null); s.owner.cancel();
});
for (const change of ['child','document','target','mode','deadline','cancel']) test(`Native take rejects ${change}`, () => {
    const h = ownerFixture(); assert.equal(h.consume(), true);
    if (change === 'child') h.f.value(h.f.frame).child = new h.f.realm.Document({ url: 'https://www.youtube.com/live_chat?v=target' });
    if (change === 'document') h.f.setDocument({});
    if (change === 'target') h.f.value(h.f.document).url = 'https://www.youtube.com/watch?v=other';
    if (change === 'mode') h.f.value(h.f.child).url = 'https://www.youtube.com/live_chat_replay?v=target';
    if (change === 'deadline') h.clock.set(5000);
    if (change === 'cancel') h.owner.cancel();
    assert.equal(h.handle.takeModeCorroboration(), null); h.owner.cancel();
});
test('take claims before reentrant clock callback and rechecks terminal state', () => {
    const h = ownerFixture(); assert.equal(h.consume(), true);
    const original = h.clock.now; let nested, calls = 0;
    h.clock.now = () => { if (!calls++) { nested = h.handle.takeModeCorroboration(); h.owner.cancel(); } return original(); };
    assert.equal(h.handle.takeModeCorroboration(), null); assert.equal(nested, null);
});

function production(mode = 'live', mutate = () => {}) {
    const h = productionFixture(manifest, { mode });
    const injections = [];
    h.api.scripting.executeScript = async args => {
        injections.push(args); const p = page(); mutate(p, h);
        assert.equal(args.world, 'MAIN'); assert.deepEqual(args.target.documentIds, [h.f.options.route.documentId]);
        assert.deepEqual(args.args, [mode]);
        const result = vm.runInNewContext(`(${args.func.toString()})(...args)`, { ...p, args: args.args });
        return [{ frameId: 0, documentId: h.f.options.route.documentId, result }];
    };
    return { h, injections };
}
for (const mode of ['live','replay']) test(`real Content -> Worker -> MAIN absent mode -> Owner ${mode}`, async () => {
    const { h, injections } = production(mode); await h.start();
    assert.equal(injections.length, 1); assert.equal(h.requests.length, 1);
    await h.tick(0); h.bridge.start(); await h.flush();
    assert.equal(injections.length, 1); assert.equal(h.requests.length, 1); h.bridge.retire();
});
test('source Boolean mismatch remains canonical Owner rejection with no READ', async () => {
    const { h, injections } = production('live', p => { p.renderer.isReplay = true; });
    await h.start(); assert.equal(injections.length, 1); assert.equal(h.requests.length, 0);
    assert.equal(h.bridge.inspect().owner, 'TERMINAL'); h.bridge.retire();
});
test('post-injection child replacement prevents Owner acceptance', async () => {
    const { h } = production('live', (_, h) => { h.f.value(h.f.frame).child = new h.f.realm.Document({ url: 'https://www.youtube.com/live_chat?v=target' }); });
    await h.start(); assert.equal(h.requests.length, 0); assert.equal(h.bridge.inspect().owner, 'TERMINAL'); h.bridge.retire();
});

async function workerRequest(message, sender = {}, portName) {
    const h = productionFixture(manifest, { install: false, mode: 'live', sender });
    let connect; h.api.runtime.onConnect.addListener = fn => { connect = fn; };
    if (portName !== undefined) h.workerPort.name = portName;
    require('../src/production-worker').installWorker(h.api); connect(h.workerPort);
    // Original Port's actual message listeners, without creating another Port.
    h.clientPort.postMessage(typeof message === 'function' ? message(h) : message); await h.flush(); return h;
}
test('EXTRACT_V2 exact descriptors/version/enums; malformed messages consume the one opportunity', async () => {
    const good = { kind: 'EXTRACT_V2', operationId: '1'.repeat(32), nativeMode: 'live' };
    const accessor = { ...good }; Object.defineProperty(accessor, 'nativeMode', { get() { throw Error('must not invoke'); } });
    for (const message of [{ kind: 'EXTRACT', operationId: good.operationId }, { ...good, kind: 'EXTRACT_V3' },
        { ...good, nativeMode: undefined }, { ...good, nativeMode: 'unknown' }, { ...good, extra: 1 },
        { ...good, operationId: 'wrong' }, { ...good, [Symbol('extra')]: 1 }, accessor]) {
        const h = await workerRequest(message); assert.equal(h.injections.length, 0); assert.equal(h.disconnected, true);
        h.clientPort.postMessage(good); await h.flush(); assert.equal(h.injections.length, 0); h.bridge.retire();
    }
    const h = await workerRequest(good); assert.equal(h.injections.length, 1);
    assert.deepEqual(h.injections[0].args, ['live']); h.clientPort.postMessage(good); await h.flush();
    assert.equal(h.injections.length, 1); h.bridge.retire();
});
test('wrong browser sender route is rejected before EXTRACT_V2 injection', async () => {
    for (const sender of [{ id: 'b'.repeat(32) }, { frameId: 1 }, { documentId: '' }, { url: 'https://invalid.example/' }]) {
        const h = await workerRequest({ kind: 'EXTRACT_V2', operationId: '1'.repeat(32), nativeMode: 'live' }, sender);
        assert.equal(h.injections.length, 0); assert.equal(h.disconnected, true); h.bridge.retire();
    }
});
test('wrong Port and disconnect reentry during request validation cannot inject', async () => {
    const good = {kind:'EXTRACT_V2',operationId:'1'.repeat(32),nativeMode:'live'};
    const wrong = await workerRequest(good, {}, 'foreign');
    assert.equal(wrong.injections.length, 0); assert.equal(wrong.disconnected, true); wrong.bridge.retire();
    const h = await workerRequest(h => new Proxy(good, {
        ownKeys(t) { h.workerPort.disconnect(); return Reflect.ownKeys(t); }
    }));
    assert.equal(h.injections.length, 0); assert.equal(h.disconnected, true); h.bridge.retire();
});
test('canonical contract and Product graph retain no debugger or permissions delta', () => {
    const result = run(page(), 'live');
    assert.equal(validateEnvelope({ version: 1, operationId: '1'.repeat(32),
        route: { tabId: 7, frameId: 0, documentId: '01234567-89ab-cdef-0123-456789abcdef' }, result }).valid, true);
    assert.equal(extract.toString().includes('debugger'), false);
    for (const f of ['src/bootstrap-coordinator.js','src/production-worker.js','src/production-content.js'])
        assert.equal(fs.readFileSync(f, 'utf8').includes('dev-main-debugger-source'), false);
});

function baselineExtractor() {
    const bundle = fs.readFileSync('build/replay-z-dev-g13-p6-live-zero-20261105-verified/dist/worker.js', 'utf8');
    const anchor = '"src/bootstrap-extractor.js":function(module,exports,require){\n';
    const start = bundle.indexOf(anchor); assert.ok(start >= 0);
    const source = bundle.slice(start + anchor.length, bundle.indexOf('\n},\n"src/', start));
    assert.equal(require('node:crypto').createHash('sha256').update(source).digest('hex'),
        '665f5ef5c7afd15a2fe309439c89c2a9544f6c1643d76b47b481e5524d39f9fa');
    const context = { module: { exports: {} } }; vm.runInNewContext(source, context);
    return context.module.exports;
}
test('actual P6 baseline vs new: hostile Object.create return/then/Proxy sentinel identity preserved', async () => {
    const before = baselineExtractor();
    for (const attack of ['then','status','code','create']) {
        async function observe(fn) {
            const p = page(), sentinel = {}, trace = [], target = Object.create(null);
            // Present undefined deliberately stays ERROR INVALID_MODE in both.
            p.renderer.isReplay = undefined;
            const returned = new Proxy(target, {
                set(t,k,v) { trace.push(['set',k,v]); if (k === attack) throw sentinel; return Reflect.set(t,k,v); },
                get(t,k) { trace.push(['get',String(k)]); if (k === 'then') throw sentinel; return Reflect.get(t,k); }
            });
            const ctx = vm.createContext({ ...p, returned, sentinel, trace, attack });
            let result, thrown;
            try {
                result = vm.runInContext(`Object.create = () => { trace.push(['create']); if (attack === 'create') throw sentinel; return returned; }; (${fn.toString()})('live')`, ctx);
            } catch (e) { thrown = e; }
            if (thrown) assert.equal(thrown, sentinel);
            else { assert.equal(result, returned); await assert.rejects(Promise.resolve(result), e => e === sentinel); }
            return { trace: plain(trace), synchronousThrow: thrown === sentinel };
        }
        assert.deepEqual(await observe(extract), await observe(before), attack);
    }
});
test('actual P6 baseline vs new: permitted Boolean property access sequence and success unchanged', () => {
    const before = baselineExtractor();
    function observe(fn, present) {
        const p = page(), trace = []; if (present) p.renderer.isReplay = false;
        const tracked = new Proxy(p.renderer, {
            getOwnPropertyDescriptor(t,k) { trace.push('descriptor:'+String(k)); return Reflect.getOwnPropertyDescriptor(t,k); },
            getPrototypeOf(t) { trace.push('prototype'); return Reflect.getPrototypeOf(t); }
        });
        p.root.data.contents.twoColumnWatchNextResults.conversationBar.liveChatRenderer = tracked;
        const output = vm.runInNewContext(`(${fn.toString()})()`, p);
        return { trace, output: plain(output) };
    }
    for (const present of [true,false]) assert.deepEqual(observe(extract,present), observe(before,present));
});
test('wrong operation/route/Port and changed lifecycle binding cannot authorize acceptance', () => {
    for (const key of ['operationId','route','mode','targetId']) {
        const h = ownerFixture(); assert.equal(h.consume(), true); assert.equal(h.handle.takeModeCorroboration(), 'live');
        const packet = { version:1, operationId:h.handle.operationId, route:{...h.config.route}, result:plain(run(page(),'live')) };
        if (key === 'operationId') packet.operationId = '2'.repeat(32);
        if (key === 'route') packet.route.documentId = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
        if (key === 'mode') packet.result.mode = 'replay';
        if (key === 'targetId') packet.result.targetId = 'foreign';
        assert.equal(h.handle.receive(packet), false); assert.equal(h.owner.status().phase, 'TERMINAL'); h.owner.cancel();
    }
    const h = ownerFixture(); assert.equal(h.owner.openBootstrap({}), null);
    assert.equal(h.handle.consumePermit({operationId:h.handle.operationId,route:{...h.config.route,tabId:999}}),null);
    assert.equal(h.handle.takeModeCorroboration(),null); h.owner.cancel();
    // Native epochs are immutable closure values, never supplied by the page.
    // Independently exercise existing synthetic-binding guards for every epoch.
    for (const key of ['lifecycle','revision','generation']) {
        const s = load('acquisition-owner.test.js').harness(); s.courier();
        assert.equal(s.bridge.consumePermit({operationId:s.bridge.operationId,route:s.config.route}),true);
        s.facts[key]++;
        const packet={version:1,operationId:s.bridge.operationId,route:s.config.route,result:plain(run(page(),'live'))};
        assert.equal(s.bridge.receive(packet),false); assert.equal(s.requests.length,0); s.owner.cancel();
    }
});
