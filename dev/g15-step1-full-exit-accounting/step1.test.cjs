'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('../../test/fixtures/acquisition-harness');
const flush = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const { createEpochExitController } = require('../../src/epoch-exit-controller');
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
function setup(mode, configure) {
    const f = load(mode === 'live' ? 'acquisition-owner.test.js' : 'acquisition-owner-replay.test.js');
    let port;
    const h = f.harness({ configure(config) {
        config.provenance = { connect(p) { port = p; } };
        configure?.(config, () => h, () => port);
    } });
    return { h, f, get port() { return port; }, async start() { await h.bootstrap(); if (mode === 'live') h.clock.fire(); },
        payload: () => mode === 'live' ? f.payload('next') : f.payload([0], 'next', 'seek') };
}

for (const mode of ['live', 'replay']) test(`T1/T6 ${mode}: actual Content holds deferred drains and timer tails until retired`, async () => {
    let owner;
    const filename = path.resolve('src/production-content.js'), m = new Module(filename, module);
    m.filename = filename; m.paths = Module._nodeModulePaths(path.dirname(filename));
    const requireOrdinary = m.require.bind(m), actual = require('../../src/acquisition-owner');
    m.require = id => id === './acquisition-owner.js' ? { createLiveAcquisitionOwner(config) {
        owner = actual.createLiveAcquisitionOwner(config); return owner;
    } } : requireOrdinary(id);
    m._compile(fs.readFileSync(filename, 'utf8'), filename);
    const fixtureFile = path.resolve('test/fixtures/production-integration.js'), fixtureModule = new Module(fixtureFile, module);
    fixtureModule.filename = fixtureFile; fixtureModule.paths = Module._nodeModulePaths(path.dirname(fixtureFile));
    const ordinary = fixtureModule.require.bind(fixtureModule);
    fixtureModule.require = id => id === '../../src/production-content' ? m.exports : ordinary(id);
    fixtureModule._compile(fs.readFileSync(fixtureFile, 'utf8'), fixtureFile);
    const manifest = JSON.parse(fs.readFileSync('build/g15-green-product-candidate-20261110/manifest.json'));
    const h = fixtureModule.exports.fixture(manifest, { mode });
    const jobs = []; h.realm.queueMicrotask = fn => jobs.push(fn);
    await h.start(); assert.equal(h.requests.length, 1);
    const payload = mode === 'live' ? h.livePayload() : load('acquisition-owner-replay.test.js').payload([0], 'next', 'seek');
    h.requests[0].resolve({ status: 200, json: async () => payload }); await h.flush();
    h.bridge.retire();
    assert.equal(owner.localReadExit.takeReceipt(), null);
    assert.ok(owner.localReadExit.status().counts.DEFERRED_DRAIN > 0);
    let steps = 0;
    while (jobs.length) { assert.ok(++steps < 50); jobs.shift()(); }
    assert.equal(owner.localReadExit.status().state, 'QUIESCENT');
    assert.ok(owner.localReadExit.takeReceipt());
    assert.equal(h.requests.length, 1); assert.equal(h.connections, 1);
});

for (const mode of ['live', 'replay']) test(`T5 regression ${mode}: original GREEN and accounted source preserve dispatch/commit/cancel observations`, async () => {
    async function run(original) {
        const fixtureFile = path.resolve('test/' + (mode === 'live' ? 'acquisition-owner.test.js' : 'acquisition-owner-replay.test.js'));
        const fixture = new Module(fixtureFile, module); fixture.filename = fixtureFile;
        fixture.paths = Module._nodeModulePaths(path.dirname(fixtureFile));
        if (original) {
            const ownerFile = path.resolve('src/acquisition-owner.js'), baseline = new Module(ownerFile, module);
            baseline.filename = ownerFile; baseline.paths = Module._nodeModulePaths(path.dirname(ownerFile));
            baseline._compile(fs.readFileSync(path.join(__dirname, 'acquisition-owner.before.txt'), 'utf8'), ownerFile);
            const ordinary = fixture.require.bind(fixture);
            fixture.require = id => id === '../src/acquisition-owner.js' ? baseline.exports : ordinary(id);
        }
        fixture._compile(fs.readFileSync(fixtureFile, 'utf8').split('\ntest(')[0] + '\nmodule.exports={harness,payload};', fixtureFile);
        const f = fixture.exports, h = f.harness(); await h.bootstrap(); if (mode === 'live') h.clock.fire();
        const payload = mode === 'live' ? f.payload('next') : f.payload([0], 'next', 'seek');
        h.requests[0].resolve({ status: 200, json: async () => payload }); await flush();
        const beforeCancel = h.owner.status(); h.owner.cancel();
        return { beforeCancel, afterCancel: h.owner.status(), batches: h.batches,
            requests: h.requests.map(r => ({ url: r.url, method: (r.request || r.init).method,
                body: (r.request || r.init).body, credentials: (r.request || r.init).credentials })),
            timers: [...(h.clock || h.time).jobs.values()].map(x => x.due) };
    }
    assert.deepEqual(await run(false), await run(true));
});
for (const mode of ['live', 'replay']) {
    test(`T5 ${mode}: pending body remains owned after abort and flight is not exit`, async () => {
        const s = setup(mode); await s.start();
        const exit = s.h.owner.localReadExit;
        assert.ok(exit, 'private local READ exit port required');
        const body = deferred();
        s.h.requests[0].resolve({ status: 200, json: () => body.promise }); await flush();
        s.h.owner.cancel();
        assert.equal(exit.status().counts.READ_ROOT, 1);
        assert.equal(exit.status().counts.BODY_PARSE, 1);
        assert.equal(exit.takeReceipt(), null);
        body.resolve(s.payload()); await flush();
        assert.equal(exit.status().state, 'QUIESCENT');
        assert.equal(s.h.requests.length, 1);
    });
    test(`T1 ${mode}: owned after-finally callback prevents receipt and sealed source cannot acquire`, async () => {
        let pending;
        const s = setup(mode, (config, getH, getPort) => {
            config.provenance.onParserAudit = () => {
                pending = getPort().localReadActivities.registerDrain();
                assert.equal(getH().owner.status().inFlight, false);
                assert.equal(getH().owner.localReadExit.takeReceipt(), null);
            };
        });
        await s.start();
        s.h.requests[0].resolve({ status: 200, json: async () => s.payload() }); await flush();
        const exit = s.h.owner.localReadExit; assert.ok(exit);
        s.h.owner.cancel(); assert.equal(exit.takeReceipt(), null);
        assert.equal(exit.status().counts.DEFERRED_DRAIN, 1);
        s.port.localReadActivities.runDrain(pending, () => { s.h.owner.synchronize(); assert.equal(exit.takeReceipt(), null); });
        assert.equal(exit.status().state, 'QUIESCENT');
        assert.equal(s.h.requests.length, 1);
    });
    test(`T6 ${mode}: finite exit yields one opaque LOCAL_READ_EXIT_ONLY receipt`, async () => {
        const s = setup(mode); await s.start();
        s.h.requests[0].resolve({ status: 200, json: async () => s.payload() }); await flush();
        s.h.owner.cancel(); const exit = s.h.owner.localReadExit; assert.ok(exit);
        assert.equal(exit.status().state, 'QUIESCENT');
        const receipt = exit.takeReceipt(); assert.ok(Object.isFrozen(receipt));
        assert.deepEqual(Object.keys(receipt), []);
        assert.equal(exit.status().kind, 'LOCAL_READ_EXIT_ONLY');
        assert.equal(exit.takeReceipt(), null);
        assert.equal(exit.consumeReceipt({}), false);
        assert.equal(exit.consumeReceipt(receipt), true);
        assert.equal(exit.consumeReceipt(receipt), false);
        assert.equal(exit.status().state, 'RECEIPT_CONSUMED');
    });
}

test('T6 controller: closed producers, membership, no foreign receipt or duplicate complete', () => {
    const make = () => createEpochExitController({ source: {}, document: {} });
    const a = make(), b = make();
    assert.equal(a.consumer.takeReceipt(), null);
    const root = a.producers.READ_ROOT.begin();
    assert.equal(a.seal(), true); assert.equal(a.seal(), false);
    assert.equal(a.producers.READ_ROOT.begin(root), null);
    assert.equal(a.producers.SOURCE_CALLBACK.begin(), null);
    const child = a.producers.AUDIT_FINALIZER.begin(root);
    assert.ok(child); assert.equal(a.consumer.takeReceipt(), null);
    a.producers.READ_ROOT.complete(root); assert.equal(a.consumer.status().state, 'EXITING');
    a.producers.AUDIT_FINALIZER.complete(child);
    assert.equal(a.consumer.status().state, 'QUIESCENT');
    const receipt = a.consumer.takeReceipt(); b.seal(); b.consumer.takeReceipt();
    assert.equal(b.consumer.consumeReceipt(receipt), false);
    assert.equal(a.consumer.consumeReceipt(receipt), true);
    assert.equal(a.producers.AUDIT_FINALIZER.complete(child), false);
    assert.equal(a.consumer.status().state, 'FAULTED');
    assert.equal(a.consumer.takeReceipt(), null);
    assert.equal(a.producers.READ_ROOT.begin(), null);
});

test('T6 controller: wrong producer and reentrant/unknown async completion fail closed without reading then', () => {
    const a = createEpochExitController({ source: {}, document: {} });
    const root = a.producers.READ_ROOT.begin();
    assert.equal(a.producers.BODY_PARSE.complete(root), false);
    assert.equal(a.consumer.status().counts.READ_ROOT, 1);
    a.producers.READ_ROOT.complete(root); a.seal();
    assert.equal(a.consumer.status().state, 'FAULTED');
    const b = createEpochExitController({ source: {}, document: {} });
    const callback = b.producers.SOURCE_CALLBACK.begin(); b.seal();
    let getter = 0;
    const unknown = Object.defineProperty({}, 'then', { get() { getter++; throw Error('never read'); } });
    assert.equal(b.run(callback, () => {
        assert.equal(b.consumer.takeReceipt(), null);
        return unknown;
    }), unknown);
    assert.equal(getter, 0); assert.equal(b.consumer.status().state, 'FAULTED');
    assert.equal(b.consumer.takeReceipt(), null);
});

test('T5 controller: indefinitely pending owned callback stays pending and primary exception survives', () => {
    const a = createEpochExitController({ source: {}, document: {} });
    const pending = a.producers.DEFERRED_DRAIN.begin(); a.seal();
    assert.equal(a.consumer.status().counts.DEFERRED_DRAIN, 1);
    assert.equal(a.consumer.takeReceipt(), null);
    const sentinel = Object.freeze({});
    assert.throws(() => a.run(pending, () => { throw sentinel; }), e => e === sentinel);
    assert.equal(a.consumer.status().state, 'QUIESCENT');
});

test('T6 controller: same token cannot reenter or complete while executing', () => {
    const c = createEpochExitController({ source: {}, document: {} });
    const token = c.producers.SOURCE_CALLBACK.begin(); c.seal();
    let effects = 0;
    c.run(token, () => {
        effects++;
        c.run(token, () => effects++);
        assert.equal(c.producers.SOURCE_CALLBACK.complete(token), false);
        assert.equal(c.consumer.takeReceipt(), null);
    });
    assert.equal(effects, 1);
    assert.equal(c.consumer.status().state, 'FAULTED');
    assert.equal(c.consumer.status().counts.SOURCE_CALLBACK, 0);
    assert.equal(c.consumer.takeReceipt(), null);
});

test('T6 overflow guard: unsafe count cannot create an activity or receipt', () => {
    const vm = require('node:vm'), module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(path.resolve('src/epoch-exit-controller.js'), 'utf8'),
        { module, Number: { isSafeInteger: () => false } });
    const c = module.exports.createEpochExitController({ source: {}, document: {} });
    assert.equal(c.producers.READ_ROOT.begin(), null);
    assert.equal(c.consumer.status().state, 'FAULTED'); c.seal();
    assert.equal(c.consumer.takeReceipt(), null);
});

test('T5 Replay flush: root remains owned through final diagnostic callback', async () => {
    let flushed = 0;
    const s = setup('replay', (config, getH) => { config.diagnostic = {
        record() {}, block() {}, complete() {},
        flush() {
            flushed++;
            const h = getH();
            assert.equal(h.owner.localReadExit.status().counts.READ_ROOT, 1);
            h.owner.cancel();
            assert.equal(h.owner.localReadExit.takeReceipt(), null);
        }
    }; });
    await s.start(); s.h.requests[0].resolve({ status: 200, json: async () => s.payload() }); await flush();
    assert.equal(flushed, 1);
    assert.equal(s.h.owner.localReadExit.status().state, 'QUIESCENT');
    assert.ok(s.h.owner.localReadExit.takeReceipt());
});

for (const mode of ['live', 'replay']) {
    test(`T5 ${mode}: audit sees flight clear but READ_ROOT/finalizer active; reentry denied`, async () => {
        const s = setup(mode, (config, getH) => {
            config.provenance.onParserAudit = () => {
                const h = getH(), exit = h.owner.localReadExit;
                assert.equal(h.owner.status().inFlight, false);
                assert.equal(exit.status().counts.READ_ROOT, 1);
                assert.equal(exit.status().counts.AUDIT_FINALIZER, 1);
                assert.equal(exit.takeReceipt(), null);
                assert.equal(h.owner.cancel(), false, 'preserve original observation reentry fence');
            };
        });
        await s.start(); s.h.requests[0].resolve({ status: 200, json: async () => s.payload() }); await flush();
        s.h.owner.cancel(); assert.ok(s.h.owner.localReadExit.takeReceipt());
    });
    test(`T1 ${mode}: unknown async audit poisons receipt, preserves ordinary continuation`, async () => {
        const s = setup(mode, config => { config.provenance.onParserAudit = () => new Promise(() => {}); });
        await s.start(); s.h.requests[0].resolve({ status: 200, json: async () => s.payload() }); await flush();
        assert.equal(s.h.owner.localReadExit.status().state, 'FAULTED');
        assert.equal(s.h.owner.status().accepted, 1);
        const clock = s.h.clock || s.h.time; clock.set(1000); s.h.owner.synchronize(); clock.fire(); await flush();
        assert.equal(s.h.requests.length, 2, 'accounting fault does not suppress original legal READ');
        s.h.owner.cancel(); assert.equal(s.h.owner.localReadExit.takeReceipt(), null);
    });
    test(`T5 ${mode}: body rejection exits accounting without extra request`, async () => {
        const s = setup(mode); await s.start();
        s.h.requests[0].resolve({ status: 200, json: async () => { throw Object.freeze({}); } }); await flush();
        assert.equal(s.h.owner.status().phase, 'TERMINAL');
        assert.equal(s.h.requests.length, 1);
        assert.equal(s.h.owner.localReadExit.status().counts.READ_ROOT, 0);
        assert.equal(s.h.owner.localReadExit.status().counts.BODY_PARSE, 0);
        assert.ok(s.h.owner.localReadExit.takeReceipt());
    });
}
