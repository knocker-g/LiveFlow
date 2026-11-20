'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { load } = require('../../test/fixtures/acquisition-harness');
const { createRenderer } = require('../../src/youtube-chat');
const rf = load('renderer-lifecycle-seam.test.js', ['fixture', 'settle']);
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
function capsule(epoch = Object.freeze({}), document) {
    let dependencies;
    const f = rf.fixture({ rendererFactory(d) {
        dependencies = { ...d, epochIdentity: epoch, ...(document ? { document } : {}) };
        return createRenderer(dependencies);
    } });
    return { ...f, epoch, ownedDependencies: dependencies };
}
test('T2: one Renderer state cannot be assigned to a second Epoch', () => {
    const a = capsule();
    assert.throws(() => createRenderer({ ...a.ownedDependencies, epochIdentity: Object.freeze({}) }), /OWNERSHIP/);
    assert.equal(a.renderer.ownsEpoch(a.epoch), true);
});
test('T3: actual animation cancel reentry cannot activate B during A cleanup', () => {
    const a = capsule(), b = capsule(Object.freeze({}), a.ownedDependencies.document);
    assert.equal(a.render().status, 'rendered');
    let activated, calls = 0;
    const cancel = a.animations[0].cancel.bind(a.animations[0]);
    a.animations[0].cancel = () => { calls++; if (calls === 1) { activated = b.renderer.attachOverlay(b.player); a.renderer.cleanupOverlay(); } cancel(); };
    a.renderer.cleanupOverlay();
    assert.equal(activated, false);
    assert.equal(calls, 1);
    assert.equal(b.state.overlayRoot, null);
    assert.equal(b.renderer.attachOverlay(b.player), true);
});
test('T4: same target and generation do not replace private Epoch identity', () => {
    const oldA = capsule(Object.freeze({ target: 'fixture', generation: 0 }));
    const newA = capsule(Object.freeze({ target: 'fixture', generation: 0 }));
    assert.equal(oldA.renderer.ownsEpoch(newA.epoch), false);
    assert.equal(newA.renderer.ownsEpoch(oldA.epoch), false);
});

test('T2: late A cleanup and finished callback preserve active B resources', async () => {
    const a = capsule(), b = capsule(Object.freeze({}), a.ownedDependencies.document);
    assert.equal(a.render().status, 'rendered'); assert.equal(b.render().status, 'rendered');
    const root = b.state.overlayRoot, runtime = b.state.phase3Runtime, lanes = b.state.laneStates;
    const entries = [...b.state.activeDanmaku], laneValues = [...lanes], generation = b.state.rendererGeneration;
    // Shared Document double creates both capsules' native nodes. Observe the
    // actual B record, not the fixture-local animation allocation array.
    const animationB = entries[0][1].animation, cancelB = animationB.cancel.bind(animationB);
    let bCancels = 0; animationB.cancel = () => { bCancels++; return cancelB(); };
    a.renderer.cleanupOverlay(); await rf.settle(); a.animations[0].resolve(); await rf.settle();
    assert.equal(b.state.overlayRoot, root); assert.equal(root.isConnected, true);
    assert.equal(b.state.phase3Runtime, runtime); assert.equal(b.counts().clears, 0);
    assert.equal(b.state.laneStates, lanes); assert.deepEqual([...lanes], laneValues);
    assert.deepEqual([...b.state.activeDanmaku], entries); assert.equal(b.counts().cancelCalls, 0);
    assert.equal(bCancels, 0);
    assert.equal(b.state.rendererGeneration, generation);
    animationB.resolve(); await rf.settle(); assert.equal(b.state.activeDanmaku.size, 0);
});

test('T2: foreign root/runtime/map cannot be borrowed by another capsule', () => {
    const a = capsule(), b = capsule(); b.render();
    a.state.overlayRoot = b.state.overlayRoot;
    assert.throws(() => a.renderer.cleanupOverlay(), /OWNERSHIP/);
    assert.equal(b.state.overlayRoot.isConnected, true); assert.equal(b.counts().cancelCalls, 0);
    const fresh = rf.fixture({ rendererFactory: d => {
        d.state.activeDanmaku = b.state.activeDanmaku;
        assert.throws(() => createRenderer({ ...d, epochIdentity: Object.freeze({}) }), /OWNERSHIP/);
        return { registerAttempt() { return null; } };
    } });
    assert.equal(fresh.state.activeDanmaku, b.state.activeDanmaku);
});

test('T3: root removal reentry cannot create or attach a new capsule in same Document', () => {
    const a = capsule(), b = capsule(Object.freeze({}), a.ownedDependencies.document); a.render();
    const root = a.state.overlayRoot, remove = root.remove.bind(root);
    let callbacks = 0;
    root.remove = () => {
        callbacks++;
        assert.equal(b.renderer.attachOverlay(b.player), false);
        assert.throws(() => createRenderer({ ...b.ownedDependencies, state: { ...b.state }, epochIdentity: {} }), /OWNERSHIP/);
        remove();
    };
    a.renderer.cleanupOverlay();
    assert.equal(callbacks, 1); assert.equal(b.state.overlayRoot, null);
    assert.equal(b.renderer.attachOverlay(b.player), true);
});

test('T4: old A scope/token and receipt cannot be used by new A with equal target', async () => {
    const oldA = capsule(Object.freeze({ target: 'same' }));
    const b = capsule(Object.freeze({}), oldA.ownedDependencies.document);
    const newA = capsule(Object.freeze({ target: 'same' }), oldA.ownedDependencies.document);
    const binding = oldA.lease(); oldA.render({ binding }); b.render(); newA.render();
    assert.equal(newA.lease(binding.scope).value, null);
    assert.equal(newA.renderer.proofForAttempt(binding.attempt), null);
    const root = newA.state.overlayRoot, lanes = [...newA.state.laneStates];
    const animation = [...newA.state.activeDanmaku.values()][0].animation, cancel = animation.cancel.bind(animation);
    let cancels = 0; animation.cancel = () => { cancels++; return cancel(); };
    oldA.renderer.cleanupOverlay(); await rf.settle();
    assert.equal(newA.state.overlayRoot, root); assert.equal(root.isConnected, true);
    assert.deepEqual([...newA.state.laneStates], lanes); assert.equal(newA.counts().cancelCalls, 0);
    assert.equal(cancels, 0);
    const { createEpochExitController } = require('../../src/epoch-exit-controller');
    const cA = createEpochExitController({ source: oldA.epoch, document: oldA.ownedDependencies.document });
    const cNew = createEpochExitController({ source: newA.epoch, document: oldA.ownedDependencies.document });
    cA.seal(); cNew.seal(); const receipt = cA.consumer.takeReceipt(); cNew.consumer.takeReceipt();
    assert.equal(cNew.consumer.consumeReceipt(receipt), false);
});

test('T2: aliased foreign Runtime is rejected before its clear operation', () => {
    const a = capsule(), b = capsule();
    a.state.phase3Runtime = b.state.phase3Runtime;
    assert.throws(() => a.renderer.cleanupOverlay(), /OWNERSHIP/);
    assert.equal(b.counts().clears, 0);
});

function productCapsule(document) {
    const epoch = Object.freeze({}), lease = Object.freeze({}); let association;
    const f = rf.fixture({ observed: false, rendererFactory(d) {
        association = Object.freeze({ document: document || d.document, scope: Object.freeze({}), pendingOwner: Object.freeze({}) });
        return createRenderer({ ...d, epochIdentity: epoch, ...(document ? { document } : {}),
            resolveProductLease: value => value === lease ? association : null,
            isProductCurrent: value => value === lease,
            ownsRendererLease: (e, value, a) => e === epoch && value === lease && a === association,
            withPresentationCleanup(value, cleanup) {
                if (value !== lease) return { status: 'NOT_APPLIED_UNKNOWN' };
                cleanup(); return { status: 'APPLIED' };
            } });
    } });
    function start() {
        const attempt = f.renderer.prepareDanmaku(f.message, f.state.rendererGeneration, f.video, f.proof(), f.state.runtimeSettings, null, lease);
        assert.ok(attempt); assert.equal(attempt.start(), true); return attempt;
    }
    return { ...f, epoch, lease, association, start };
}
test('T2: Product lease routes cleanup only to its exact Epoch capsule', async () => {
    // Scope lookup double supplies renderer-only object membership, no acquisition grant.
    const a = productCapsule(), b = productCapsule(a.association.document); a.start(); b.start();
    const bRoot = b.state.overlayRoot, lanes = [...b.state.laneStates], entry = [...b.state.activeDanmaku.values()][0];
    assert.equal(a.renderer.cleanupPresentation(b.lease).status, 'NOT_APPLIED_UNKNOWN');
    assert.equal(b.renderer.cleanupPresentation(a.lease).status, 'NOT_APPLIED_UNKNOWN');
    assert.equal(a.renderer.cleanupPresentation(a.lease).status, 'APPLIED'); await rf.settle();
    assert.equal(a.state.overlayRoot, null); assert.equal(b.state.overlayRoot, bRoot);
    assert.equal(bRoot.isConnected, true); assert.deepEqual([...b.state.laneStates], lanes);
    assert.equal([...b.state.activeDanmaku.values()][0], entry);
    assert.equal(entry.productAttempt.aborted, false);
});
test('T3: cleanup primary exception survives and Document transaction is released', () => {
    const a = capsule(), b = capsule(Object.freeze({}), a.ownedDependencies.document); a.render();
    const sentinel = Object.freeze({}); a.state.phase3Runtime = { clear() { throw sentinel; } };
    assert.throws(() => a.renderer.cleanupOverlay(), error => error === sentinel);
    assert.equal(b.renderer.attachOverlay(b.player), true);
});

function observerFixture() {
    const source = fs.readFileSync(path.resolve('src/youtube-chat.js'), 'utf8');
    const extract = name => {
        const text = source.match(new RegExp('^    function ' + name + '\\([^]*?^    \\}', 'm'))?.[0];
        assert.ok(text); return text;
    };
    const observers = [], dirty = [];
    class NativeObserver {
        constructor(callback) { this.callback = callback; observers.push(this); }
        observe() {} disconnect() { this.disconnected = true; }
    }
    const geometryCore = require('../../src/geometry-adapter');
    const make = new Function('MutationObserver', 'ResizeObserver', 'geometryCore', 'getCurrentMainMedia', `
        let subtitleMutationObserver=null,subtitleResizeObserver=null,subtitleObservedPlayer=null,subtitleGeometryAdapter,renderer;
        ${extract('disconnectSubtitleGeometryObservers')}
        ${extract('ensureSubtitleGeometryObservers')}
        return { disconnect:disconnectSubtitleGeometryObservers,ensure:ensureSubtitleGeometryObservers,
            install(m,r,p){subtitleMutationObserver=m;subtitleResizeObserver=r;subtitleObservedPlayer=p;},
            adapter(a){subtitleGeometryAdapter=a;},
            renderer(r){renderer=r;},
            snapshot(){return [subtitleMutationObserver,subtitleResizeObserver,subtitleObservedPlayer];} };
    `);
    const control = make(NativeObserver, NativeObserver, geometryCore, () => ({ video: {} }));
    return { control, observers, dirty };
}
test('T2: actual observer callbacks capture original capsule, not later selected capsule', () => {
    const f = observerFixture(), a = [], b = [];
    f.control.renderer({ markSubtitleGeometryDirty: value => a.push(value) }); f.control.ensure({});
    f.control.renderer({ markSubtitleGeometryDirty: value => b.push(value) });
    f.observers.forEach(o => o.callback());
    assert.equal(a.length, 2); assert.equal(b.length, 0);
});
test('T12: observer-before-adapter initialization still marks same-capsule late adapter', () => {
    const a = capsule(), f = observerFixture(), dirty = [];
    a.state.subtitleGeometryAdapter = null; f.control.renderer(a.renderer); f.control.ensure({});
    a.state.subtitleGeometryAdapter = { markDirty: value => dirty.push(value) };
    f.observers.forEach(o => o.callback()); assert.equal(dirty.length, 2);
});
test('T3: actual observer disconnect preserves replacement handles and primary failure', () => {
    const f = observerFixture(), nextMutation = {}, nextResize = {}, nextPlayer = {};
    let oldResize = 0;
    f.control.install({ disconnect() { f.control.install(nextMutation, nextResize, nextPlayer); } },
        { disconnect() { oldResize++; } }, {});
    f.control.disconnect(); assert.equal(oldResize, 1);
    assert.deepEqual(f.control.snapshot(), [nextMutation, nextResize, nextPlayer]);
    const sentinel = Object.freeze({}), failed = { disconnect() { throw sentinel; } };
    f.control.install(failed, null, nextPlayer);
    assert.throws(() => f.control.disconnect(), error => error === sentinel);
    assert.equal(f.control.snapshot()[0], failed);
});

function baselineRenderer() {
    const filename = path.resolve('src/youtube-chat.js'), m = new Module(filename, module);
    m.filename = filename; m.paths = Module._nodeModulePaths(path.dirname(filename));
    m._compile(fs.readFileSync(path.join(__dirname, 'youtube-chat.before.txt'), 'utf8'), filename);
    return m.exports.createRenderer;
}
for (const messageType of ['text', 'superChat', 'superSticker']) for (const density of ['NORMAL', 'COMPACT', 'DENSE', 'MAX_READABLE']) {
    test(`T12 ${messageType}/${density}: exact pre-Step2 movement/geometry/style/cleanup equivalence`, async () => {
        async function run(factory) {
            const f = rf.fixture({ rendererFactory: factory });
            const msg = { ...f.message, messageType, authorName: 'fixture', purchaseAmountText: 'fixture' };
            const proof = { ...f.proof(msg), density };
            const result = f.render({ msg, launchProof: proof }); assert.equal(result.status, 'rendered');
            const record = [...f.state.activeDanmaku.values()][0];
            const before = { result, trajectory: record.trajectory, footprint: record.visualFootprint,
                style: record.node.style, className: record.node.className,
                keyframes: f.animations[0].keyframes, options: f.animations[0].options,
                lanes: f.state.laneStates.map(l => l && { ...l, token: 'OPAQUE' }), generation: f.state.rendererGeneration };
            f.animations[0].resolve(); await rf.settle();
            f.renderer.cleanupOverlay();
            return { before, after: { active: f.state.activeDanmaku.size, lanes: f.state.laneStates,
                root: f.state.overlayRoot, generation: f.state.rendererGeneration, counts: f.counts() } };
        }
        assert.deepEqual(await run(createRenderer), await run(baselineRenderer()));
    });
}
