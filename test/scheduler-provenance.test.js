const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const runtimeCore = require('../src/scheduler-runtime.js');
const pending = require('../src/pending-selection.js');
const geometry = require('../src/geometry-adapter.js');
const tuning = require('../src/phase5-tuning.js');
const foundations = require('../src/scheduler-foundations.js');
const machine = require('../src/scheduler-state-machine.js');
const overlap = require('../src/normal-overlap-policy.js');
const scopes = require('../src/diagnostic-scope-core.js');
const { createPrivatePendingScope } = require('../src/private-pending-scope.js');

function harness({ observed = true, unknown = false, proof = 'safe', launchResult = true,
    onEvaluation, invalidObserver = false, proofError } = {}) {
    const callbacks = new Map(), generic = [], evaluations = [], launches = [], originalItems = new WeakMap();
    let id = 0, runtime, privateRuntime, view, current, proofCalls = 0;
    const document = {}, route = { tabId: 7, frameId: 0, documentId: '12345678-1234-1234-1234-123456789abc' };
    const port = createPrivatePendingScope({ document, route, targetId: 'target', lifecycle: 0, revision: 0,
        pending, scopeCore: scopes, createRuntime(options) {
            if (observed) {
                privateRuntime = runtimeCore.createPrivateSchedulerRuntime(options, invalidObserver ? undefined : (item, outcome) => {
                    const original = originalItems.get(item);
                    assert.ok(original, 'item must originate in real private admission');
                    assert.equal(item.payload.originalScope, original.scope);
                    assert.equal(item.pendingOwner, original.pendingOwner);
                    evaluations.push({ item, outcome, original });
                    onEvaluation?.(item, outcome, original);
                });
                runtime = privateRuntime.runtime;
            } else runtime = runtimeCore.createSchedulerRuntime(options);
            return runtime;
        }, runtimeOptions: {
            clock: () => 1000, generation: () => 0,
            scheduleOneShot(fn, delay) { callbacks.set(++id, { fn, delay }); return id; }, cancelOneShot(key) { callbacks.delete(key); },
            geometryAdapter: geometry.createSubtitleGeometryAdapter({ authority: geometry.createGeometryAuthority({ epsilon: 1 }),
                readGeometry: () => ({ state: unknown ? 'UNKNOWN' : 'KNOWN_EMPTY', exclusionRegions: [], capabilityAvailable: true }) }),
            candidateProof(item) {
                proofCalls++;
                if (proofError) throw proofError;
                if (proof === 'unrepresentable') return { unrepresentableSpecial: true };
                if (proof === 'blocked') return { blockedReason: 'NO_USABLE_LANE' };
                return { candidates: [{ rectangle: { x: 100, y: 0, width: 50, height: 20, velocity: 100 }, lane: 0, laneSpan: 1 }],
                    activeComments: [] };
            },
            launch(payload) { launches.push(payload.id); return launchResult; },
            observe: event => generic.push(event),
            config: { maxPendingAge: 1000, maxPendingCount: 150, pendingPressureCapacity: 150,
                scanDepth: 5, cohortMaximumItems: 5, cohortMaximumSpan: 800,
                pacing: { userBaseInterval: 400, minimumInterval: 100, maximumRescueFraction: .75 },
                density: { attackThresholds: [.5, .7, .9], releaseThresholds: [.2, .3, .4], minimumAttackResidence: 1, releaseDwell: 3 },
                collisionAllowances: tuning.CURRENT.collisionAllowances } } });
    assert.ok(port);
    view = port.connect({ document, targetId: 'target', lifecycle: 0, revision: 0 }, route);
    current = view.open();
    function enqueue(id, scope = current, special = false) {
        const before = runtime.queue.snapshot();
        assert.equal(port.presentation.enqueue(scope, { id, originalScope: scope }, {
            id, enqueuedAt: 1000, rendererType: special ? 'liveChatPaidMessageRenderer' : 'liveChatTextMessageRenderer', footprint: {} }), true);
        const added = runtime.queue.snapshot().filter(item => !before.includes(item));
        assert.equal(added.length, 1);
        // Private registration occurs at real admission, before any evaluation.
        // It uses original object references, not currentScope or reconstructed scan.
        originalItems.set(added[0], Object.freeze({ scope, pendingOwner: added[0].pendingOwner }));
        return added[0];
    }
    function tick() { const [key, job] = callbacks.entries().next().value; callbacks.delete(key); return job.fn(); }
    return { runtime, view, scope: current, enqueue, tick, generic, evaluations, launches, callbacks,
        get proofCalls() { return proofCalls; },
        observationStatus: () => privateRuntime?.observationStatus(),
        nextScope() { const old = current, operation = view.retire(old); current = view.open(); return { old, current, operation }; } };
}
const summary = h => ({ events: h.generic, launches: h.launches,
    pending: h.runtime.queue.snapshot().map(item => item.id), credit: h.runtime.queue.successfulLaunchSequence(),
    runtimeStatus: h.runtime.status(), delays: [...h.callbacks.values()].map(job => job.delay) });

test('A30/B1: five actual pre-proof events retain exact original Item/Scope privately', () => {
    const h = harness({ unknown: true }), a = h.scope;
    const all = [];
    for (let i = 0; i < 30; i++) all.push(h.enqueue('a' + i, a));
    const { current: b } = h.nextScope(); all.push(h.enqueue('b', b));
    const before = h.runtime.queue.snapshot(); h.tick();
    assert.equal(h.evaluations.length, 5); assert.equal(h.proofCalls, 0); assert.equal(h.launches.length, 0);
    assert.equal(new Set(h.evaluations.map(e => e.item)).size, 5);
    assert.ok(h.evaluations.some(e => e.original.scope === a));
    for (const event of h.evaluations) {
        assert.ok(all.includes(event.item)); assert.equal(event.outcome, 'GEOMETRY_UNKNOWN');
        assert.equal(event.original.scope, event.item.payload.originalScope);
        assert.equal(event.original.pendingOwner, event.item.pendingOwner);
    }
    const unknownEvents = h.generic.filter(e => e.type === 'GEOMETRY_UNKNOWN');
    assert.equal(unknownEvents.length, 5);
    for (const event of unknownEvents) assert.deepEqual(Object.keys(event), ['type']);
    assert.deepEqual(h.runtime.queue.snapshot(), before); assert.equal(before.length, 31);
    assert.deepEqual(h.observationStatus(), { state: 'OBSERVING', attempts: 5, faults: [] });
    assert.equal(h.view.remove(h.nextScope().operation).count, 1); // B cleanup, A retained separately.
    assert.equal(h.view.status().scopes.some(s => s.state === 'CLOSED'), false);
});

for (const options of [{ unknown: true }, { proof: 'safe' }, { proof: 'blocked' },
    { proof: 'unrepresentable' }, { launchResult: false }]) {
    test('ordinary/private Scheduler decisions, scan, events and queue agree: ' + JSON.stringify(options), () => {
        const old = harness({ observed: false, ...options }), observed = harness(options);
        for (let i = 0; i < 31; i++) { old.enqueue('n' + i, old.scope, i === 1); observed.enqueue('n' + i, observed.scope, i === 1); }
        old.tick(); observed.tick();
        assert.deepEqual(summary(observed), summary(old));
        assert.ok(observed.evaluations.length <= 10);
        assert.equal(new Set(observed.evaluations.map(e => e.item)).size, observed.evaluations.length);
        assert.equal(observed.observationStatus().attempts, observed.evaluations.length);
        assert.equal(observed.observationStatus().state, 'OBSERVING');
    });
}

test('observer return and exception cannot affect selection/launch or duplicate generic events', () => {
    const old = harness({ observed: false }), bad = harness({ onEvaluation() { throw Error('private fixture'); } });
    const ignored = harness({ onEvaluation() { return false; } });
    for (const h of [old, bad, ignored]) { for (let i = 0; i < 3; i++) h.enqueue('n' + i); h.tick(); }
    assert.deepEqual(summary(bad), summary(old)); assert.deepEqual(summary(ignored), summary(old));
    assert.equal(bad.observationStatus().state, 'UNKNOWN');
    assert.deepEqual(bad.observationStatus().faults, ['OBSERVER_THROWN']);
    assert.equal(bad.observationStatus().attempts, bad.evaluations.length);
    assert.equal(JSON.stringify(bad.observationStatus()).includes('private fixture'), false);
});

test('observer reentrant Runtime/queue mutations are rejected without altering evaluation', () => {
    let h; const blocked = [];
    h = harness({ unknown: true, onEvaluation(item) {
        const operations = [() => h.runtime.enqueue({}, {}), () => h.runtime.clear(),
            () => h.runtime.removePendingOwner(item.pendingOwner), () => h.runtime.markGeometryDirty('RESIZE'),
            () => h.runtime.observeSourceActivity({}), () => h.runtime.queue.enforceHardCount(0),
            () => h.runtime.queue.evaluate({}), () => h.runtime.queue.confirmSuccessfulLaunch({})];
        for (const operation of operations) { assert.throws(operation, /PRIVATE_OBSERVER_REENTRANCY/); blocked.push(true); }
        assert.ok(h.runtime.queue.snapshot().includes(item)); assert.equal(h.runtime.status().state, 'EVALUATING');
    } });
    const ordinary = harness({ observed: false, unknown: true });
    for (let i = 0; i < 31; i++) { h.enqueue('n' + i); ordinary.enqueue('n' + i); }
    const before = h.runtime.queue.snapshot(); h.tick(); ordinary.tick();
    assert.equal(blocked.length, 40); assert.deepEqual(summary(h), summary(ordinary));
    assert.deepEqual(h.runtime.queue.snapshot(), before);
    assert.deepEqual(h.observationStatus().faults, ['OBSERVER_REENTRANT']);
    assert.equal(h.observationStatus().attempts, 5);
});

test('actual predicate exception is preserved; private evaluation observation attempted once', () => {
    const error = new Error('predicate');
    const h = harness({ proofError: error, onEvaluation() { throw Error('observer'); } });
    h.enqueue('n'); assert.throws(() => h.tick(), e => e === error);
    assert.equal(h.evaluations.length, 1); assert.equal(h.evaluations[0].outcome, 'THREW');
    assert.equal(h.runtime.queue.snapshot().length, 1); assert.equal(h.launches.length, 0);
    assert.equal(h.observationStatus().state, 'UNKNOWN');
});

test('missing private receiver never fabricates complete observation', () => {
    const h = harness({ unknown: true, invalidObserver: true }); h.enqueue('n'); h.tick();
    assert.equal(h.evaluations.length, 0); assert.equal(h.observationStatus().attempts, 1);
    assert.deepEqual(h.observationStatus().faults, ['INVALID_OBSERVER']);
    assert.equal(h.runtime.queue.snapshot().length, 1);
});

test('unregistered actual item faults private evidence instead of inferring current Scope', () => {
    const h = harness({ unknown: true });
    h.runtime.enqueue({ id: 'unregistered' }, { id: 'unregistered', enqueuedAt: 1000,
        rendererType: 'liveChatTextMessageRenderer', footprint: {} });
    h.tick();
    assert.equal(h.evaluations.length, 0); assert.equal(h.observationStatus().attempts, 1);
    assert.deepEqual(h.observationStatus().faults, ['OBSERVER_THROWN']);
    assert.equal(h.runtime.queue.snapshot().length, 1);
});

test('module import installs no listener/timer/DOM/network and exposes no private browser API', () => {
    const forbidden = () => { throw Error('side effect'); };
    const window = { LiveFlowSchedulerFoundations: foundations, LiveFlowPendingSelection: pending,
        LiveFlowSchedulerStateMachine: machine, LiveFlowGeometryAdapter: geometry, LiveFlowNormalOverlapPolicy: overlap,
        addEventListener: forbidden };
    const sandbox = { window, setTimeout: forbidden, fetch: forbidden, MutationObserver: forbidden };
    Object.defineProperty(sandbox, 'document', { get: forbidden });
    vm.runInNewContext(fs.readFileSync(require.resolve('../src/scheduler-runtime.js'), 'utf8'), sandbox);
    assert.deepEqual(Object.keys(window.LiveFlowSchedulerRuntime), ['createSchedulerRuntime', 'classifyLaunchGapClass', 'classifyLaunchGapCause']);
    assert.equal(window.LiveFlowSchedulerRuntime.createPrivateSchedulerRuntime, undefined);
});
