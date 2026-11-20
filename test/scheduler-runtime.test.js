const test = require('node:test');
const assert = require('node:assert/strict');
const { GEOMETRY_STATES, createGeometryAuthority, createSubtitleGeometryAdapter,
    generateDensityLaneCandidates } = require('../src/geometry-adapter.js');
const { createSchedulerRuntime, classifyLaunchGapClass, classifyLaunchGapCause } = require('../src/scheduler-runtime.js');
const { CURRENT, rankDensityRescuePlacements } = require('../src/phase5-tuning.js');

function harness({ geometryState = GEOMETRY_STATES.KNOWN_EMPTY, safe = true, observe, candidateProof, config: configOverride = {} } = {}) {
    let now = 100;
    let mediaTimeMs = 10000;
    let generation = 1;
    let target = 'video-a';
    let timeline = 'replay-a';
    const timers = [];
    const launched = [];
    const launchProofs = [];
    const authority = createGeometryAuthority({ epsilon: 1 });
    let nextGeometry = { state: geometryState, exclusionRegions: [], capabilityAvailable: true };
    const adapter = createSubtitleGeometryAdapter({ authority, readGeometry: () => nextGeometry });
    const runtime = createSchedulerRuntime({
        clock: () => now,
        scheduleOneShot(callback, delay) { const timer = { callback, delay, fired: false, cancelled: false }; timers.push(timer); return timer; },
        cancelOneShot(timer) { timer.cancelled = true; },
        generation: () => generation,
        sourceActivityBinding: () => ({ target, timeline, generation }),
        sourceActivityTime: () => mediaTimeMs,
        geometryAdapter: adapter,
        observe,
        candidateProof: candidateProof || (() => safe ? {
            candidates: [{ rectangle: { x: 100, y: 0, width: 50, height: 20, velocity: 100 }, lane: 0, laneSpan: 1 }],
            activeComments: [], horizontalGap: 20
        } : null),
        launch(payload, proof) { launched.push(payload.id); launchProofs.push(proof); return true; },
        config: {
            maxPendingAge: 1000, maxPendingCount: 10, pendingPressureCapacity: 5,
            scanDepth: 3, cohortMaximumItems: 3, cohortMaximumSpan: 50,
            pacing: { userBaseInterval: 400, minimumInterval: 100, maximumRescueFraction: 0.75 },
            density: { attackThresholds: [0.5, 0.7, 0.9], releaseThresholds: [0.2, 0.3, 0.4], minimumAttackResidence: 1, releaseDwell: 3 },
            sourceActivity: { bandThresholdsPerSecond: [1, 2, 4], promotionResidence: 2, releaseDwell: 2 },
            collisionAllowances: Object.fromEntries(['CONSERVATIVE', 'LIMITED_CATCH_UP', 'BOUNDED_OVERLAP', 'MAXIMUM_READABLE_RESCUE'].map((name) => [name, {
                nominalGap: 20, hardMinimumSeparation: -10, maxCatchUpRatio: 0.5,
                maxOverlapDuration: 1, maxOverlapDepthRatio: 0.2, minimumVisibleFraction: 0.8
            }])),
            ...configOverride
        }
    });
    function fire() { const timer = timers.find((entry) => !entry.fired && !entry.cancelled); if (timer) { timer.fired = true; timer.callback(); } }
    function enqueue(id, rendererType = 'liveChatTextMessageRenderer', enqueuedAt = now, authorRole = 'guest') {
        return runtime.enqueue({ id, message: { authorRole } }, { id, enqueuedAt, rendererType, footprint: { width: 50, height: 20 } });
    }
    return { runtime, timers, launched, launchProofs, adapter, authority, fire, enqueue,
        activityBinding: () => ({ target, timeline, generation }),
        setGeneration(value) { generation = value; },
        setTarget(value) { target = value; },
        setTimeline(value) { timeline = value; },
        setGeometry(value) { nextGeometry = value; adapter.markDirty('RESIZE'); },
        setMediaTime(value) { mediaTimeMs = value; },
        setNow(value) { now = value; } };
}

function activityFacts(count, start = 0, end = 10000) {
    return Array.from({ length: count }, (_, index) => ({
        mediaTimeMs: count <= 1 ? start : start + ((end - start) * index) / (count - 1),
        displayable: true,
        temporalClass: 'CURRENT_WINDOW'
    }));
}

function observeActivity(h, count) {
    const binding = h.activityBinding();
    return h.runtime.observeSourceActivity({ eventBinding: binding,
        mediaTimeMs: 10000, windowStartMs: 0, windowEndMs: 10000, facts: activityFacts(count) });
}

test('arrival flows through pending scheduler to one launch', () => {
    const h = harness();
    h.enqueue('a');
    assert.equal(h.timers[0].delay, 0);
    h.fire();
    assert.deepEqual(h.launched, ['a']);
});

test('Production runtime wires current-window Source Activity into density with orthogonal provenance', () => {
    const source = harness({ config: { pendingPressureCapacity: 100 } });
    source.enqueue('a'); source.enqueue('b'); source.enqueue('c'); source.enqueue('d'); source.enqueue('e'); source.enqueue('f');
    observeActivity(source, 50);
    source.fire(); source.setMediaTime(10001); source.fire();
    assert.equal(source.runtime.status().density, 'COMPACT');
    assert.equal(source.runtime.status().densityProvenance, 'SOURCE_ACTIVITY');
    source.setMediaTime(10002); source.fire(); source.setMediaTime(10003); source.fire();
    assert.equal(source.runtime.status().density, 'DENSE');
    source.setMediaTime(10004); source.fire(); source.setMediaTime(10005); source.fire();
    assert.equal(source.runtime.status().density, 'MAX_READABLE');
    assert.equal(source.launched.length, 6, 'six opportunities launch exactly six items without credit');

    const pressure = harness({ config: { pendingPressureCapacity: 1 } });
    pressure.enqueue('pressure'); pressure.fire();
    assert.equal(pressure.runtime.status().sourceActivityBand, 'LOW');
    assert.equal(pressure.runtime.status().densityProvenance, 'PRESSURE_RESCUE');

    const both = harness({ config: { pendingPressureCapacity: 1,
        sourceActivity: { bandThresholdsPerSecond: [1, 2, 4], promotionResidence: 1, releaseDwell: 2 } } });
    observeActivity(both, 15);
    both.enqueue('both-a'); both.enqueue('both-b');
    both.fire();
    assert.equal(both.runtime.status().densityProvenance, 'BOTH');
    both.fire();
});

test('Production Source Activity currentness resets on binding changes but not geometry-only changes', () => {
    const h = harness({ config: { pendingPressureCapacity: 100 } });
    observeActivity(h, 50);
    h.enqueue('a'); h.enqueue('b'); h.fire(); h.setMediaTime(10001); h.fire();
    assert.equal(h.runtime.status().sourceActivityBand, 'MEDIUM');
    h.setGeometry({ state: GEOMETRY_STATES.KNOWN_EMPTY, exclusionRegions: [], capabilityAvailable: true });
    assert.equal(h.runtime.status().sourceActivityBand, 'MEDIUM');
    h.setGeneration(2);
    observeActivity(h, 2);
    assert.equal(h.runtime.status().sourceActivityBand, 'LOW');
    assert.equal(h.runtime.status().sourceActivityBindingReset, true);
    h.setTarget('video-b');
    observeActivity(h, 2);
    assert.equal(h.runtime.status().sourceActivityBand, 'LOW');
    h.setTimeline('replay-b');
    observeActivity(h, 2);
    assert.equal(h.runtime.status().sourceActivityBand, 'LOW');
});

test('Production Source Activity expires silent facts against authoritative media time', () => {
    const h = harness({ config: { pendingPressureCapacity: 100 } });
    for (let index = 0; index < 10; index += 1) h.enqueue(`item-${index}`);
    observeActivity(h, 50);
    for (let index = 0; index < 6; index += 1) {
        h.setMediaTime(10000 + index);
        h.fire();
    }
    assert.equal(h.runtime.status().sourceActivityBand, 'BURST');

    h.setMediaTime(21000);
    h.fire();
    h.setMediaTime(22000);
    h.fire();
    assert.equal(h.runtime.status().sourceActivityBand, 'HIGH',
        'silent old facts expire and bounded release begins while pending opportunities remain');
    assert.equal(h.runtime.status().pendingCount, 2);

    const frozen = harness({ config: { pendingPressureCapacity: 100 } });
    observeActivity(frozen, 50);
    frozen.enqueue('frozen-a'); frozen.enqueue('frozen-b'); frozen.enqueue('frozen-c');
    frozen.fire(); frozen.fire();
    assert.equal(frozen.runtime.status().sourceActivityBand, 'LOW',
        'the same frozen media-time snapshot cannot satisfy promotion residence twice');
    frozen.setMediaTime(10001);
    frozen.fire();
    assert.equal(frozen.runtime.status().sourceActivityBand, 'MEDIUM');
});

test('launch-gap diagnostic classifies duration and fixed causes without raw timing', () => {
    assert.equal(classifyLaunchGapClass(100), 'SHORT');
    assert.equal(classifyLaunchGapClass(1000), 'NOTICEABLE');
    assert.equal(classifyLaunchGapClass(1600), 'LONG');
    assert.equal(classifyLaunchGapCause({ pendingCount: 0 }), 'NO_DUE_COMMENT');
    assert.equal(classifyLaunchGapCause({ pendingCount: 0, nearestFutureClass: 'SHORT_GAP' }), 'WAITING_FOR_FUTURE');
    assert.equal(classifyLaunchGapCause({ pendingCount: 2 }), 'PACING');
    assert.equal(classifyLaunchGapCause({ pendingCount: 2, collisionBlocked: true }), 'COLLISION_BLOCKED');
    assert.equal(classifyLaunchGapCause({ pendingCount: 2, selectionNone: true }), 'SELECTION_NONE');
    assert.equal(classifyLaunchGapCause({ pendingCount: 2, staleOnly: true }), 'STALE_ONLY');
    assert.equal(classifyLaunchGapCause({ pendingCount: 2, geometryBlocked: true }), 'GEOMETRY');
    assert.equal(JSON.stringify(classifyLaunchGapCause({ pendingCount: 2 })).includes('1000'), false);
});

test('stale diagnostic attributes collision-blocked and already-stale items without changing pruning', () => {
    const collisionEvents = [];
    const blocked = harness({
        observe: (event) => collisionEvents.push(event),
        candidateProof: () => ({
            candidates: [{ rectangle: { x: 100, y: 0, width: 50, height: 20, velocity: 200 }, lane: 0, laneSpan: 1 }],
            activeComments: [{ x: 80, y: 0, width: 50, height: 20, velocity: 100 }]
        })
    });
    blocked.enqueue('blocked');
    blocked.fire();
    blocked.setNow(1200);
    blocked.fire();
    const collisionStale = collisionEvents.find((event) => event.type === 'STALE_PRUNED');
    assert.equal(collisionStale.staleReasons.collisionBlocked, 1);
    assert.equal(blocked.runtime.status().pendingCount, 0);

    const oldEvents = [];
    const old = harness({ observe: (event) => oldEvents.push(event) });
    old.enqueue('old', 'liveChatTextMessageRenderer', -2000);
    old.fire();
    assert.equal(oldEvents.find((event) => event.type === 'STALE_PRUNED').staleReasons.alreadyStaleOnEnqueue, 1);
});

test('source-active collision blank reaches stale without lane expansion and launches through bounded expansion', () => {
    function run(includeExpansion) {
        const events = [];
        const h = harness({
            observe: (event) => events.push(event),
            config: { density: { attackThresholds: [0, 0.7, 0.9], releaseThresholds: [0.2, 0.3, 0.4], minimumAttackResidence: 1, releaseDwell: 3 } },
            candidateProof: (_item, _geometry, policy) => {
                assert.ok(['COMPACT', 'DENSE'].includes(policy.density));
                const candidates = [
                    { rectangle: { x: 100, y: 0, width: 50, height: 20, velocity: 200 }, lane: 0, laneSpan: 1 }
                ];
                if (includeExpansion) candidates.push(
                    { rectangle: { x: 100, y: 40, width: 50, height: 20, velocity: 200 }, lane: 2, laneSpan: 1, expanded: true }
                );
                return { candidates, activeComments: [{ x: 80, y: 0, width: 50, height: 20, velocity: 100 }] };
            }
        });
        h.runtime.clear();
        h.runtime.queue.enforceHardCount(0);
        h.enqueue('source-active');
        h.fire();
        if (!includeExpansion) {
            h.setNow(500); h.fire();
            h.setNow(900); h.fire();
            h.setNow(1200); h.fire();
        }
        return { h, events };
    }

    const baseline = run(false);
    assert.deepEqual(baseline.h.launched, []);
    assert.ok(baseline.events.filter(({ type }) => type === 'COLLISION_BLOCKED').length >= 3);
    assert.ok(baseline.events.filter(({ type }) => type === 'SELECTION_NONE').length >= 3);
    assert.equal(baseline.events.find(({ type }) => type === 'STALE_PRUNED').staleReasons.collisionBlocked, 1);
    assert.equal(baseline.h.runtime.status().pendingCount, 0);
    assert.equal(baseline.h.launched.length + 1 + baseline.h.runtime.status().pendingCount, 1,
        'one input is explicitly stale-dropped with zero unaccounted loss');

    const rescued = run(true);
    assert.deepEqual(rescued.h.launched, ['source-active']);
    assert.equal(rescued.events.filter(({ type }) => type === 'LAUNCH_COMMITTED').length, 1);
    assert.equal(rescued.events.filter(({ type }) => type === 'SELECTION_NONE').length, 0);
    assert.equal(rescued.events.filter(({ type }) => type === 'STALE_PRUNED').length, 0);
    assert.equal(rescued.h.runtime.status().pendingCount, 0);
    assert.equal(rescued.h.launched.length + rescued.h.runtime.status().pendingCount, 1,
        'one input is launched with zero unaccounted loss');
});

test('MAX_READABLE physical saturation emits one explicit NORMAL relief while SPECIAL remains retained', () => {
    const events = [];
    const h = harness({
        observe: (event) => events.push(event),
        config: { density: { attackThresholds: [0, 0, 0], releaseThresholds: [0.2, 0.3, 0.4], minimumAttackResidence: 1, releaseDwell: 3 } },
        candidateProof: () => ({
            candidates: [{ rectangle: { x: 100, y: 0, width: 50, height: 20, velocity: 200 }, lane: 0, laneSpan: 1 }],
            activeComments: [{ x: 80, y: 0, width: 50, height: 20, velocity: 100 }]
        })
    });
    h.enqueue('special', 'liveChatPaidMessageRenderer');
    h.enqueue('normal-oldest');
    h.enqueue('normal-newer');
    h.fire();
    h.fire();
    h.fire();

    const relief = events.filter(({ type }) => type === 'CAPACITY_DROPPED');
    assert.equal(relief.length, 1);
    assert.deepEqual(relief[0], { type: 'CAPACITY_DROPPED', count: 1, semanticClass: 'NORMAL', reason: 'PHYSICAL_SATURATION' });
    assert.deepEqual(h.runtime.queue.snapshot().map(({ id }) => id), ['special', 'normal-newer']);
    assert.equal(1 + h.runtime.status().pendingCount, 3, 'explicit relief plus retained closes accounting');
});

test('MAX_READABLE uses a safe candidate before relief and SPECIAL-only saturation remains temporal', () => {
    const safeEvents = [];
    const safe = harness({
        observe: (event) => safeEvents.push(event),
        config: { density: { attackThresholds: [0, 0, 0], releaseThresholds: [0.2, 0.3, 0.4], minimumAttackResidence: 1, releaseDwell: 3 } },
        candidateProof: (_item, _geometry, policy) => ({
            candidates: [{ rectangle: { x: 100, y: policy.density === 'MAX_READABLE' ? 40 : 0, width: 50, height: 20, velocity: 200 }, lane: 0, laneSpan: 1 }],
            activeComments: [{ x: 80, y: 0, width: 50, height: 20, velocity: 100 }]
        })
    });
    safe.enqueue('normal');
    safe.fire(); safe.fire(); safe.fire();
    assert.deepEqual(safe.launched, ['normal']);
    assert.equal(safeEvents.some(({ type }) => type === 'CAPACITY_DROPPED'), false);

    const specialEvents = [];
    const special = harness({
        observe: (event) => specialEvents.push(event),
        config: { density: { attackThresholds: [0, 0, 0], releaseThresholds: [0.2, 0.3, 0.4], minimumAttackResidence: 1, releaseDwell: 3 } },
        candidateProof: () => ({
            candidates: [{ rectangle: { x: 100, y: 0, width: 50, height: 20, velocity: 200 }, lane: 0, laneSpan: 1 }],
            activeComments: [{ x: 80, y: 0, width: 50, height: 20, velocity: 100 }]
        })
    });
    special.enqueue('special', 'liveChatPaidStickerRenderer');
    special.fire(); special.fire(); special.fire();
    assert.equal(specialEvents.some(({ type }) => type === 'CAPACITY_DROPPED'), false);
    assert.equal(special.runtime.status().pendingCount, 1);
    special.setNow(1200); special.fire();
    assert.equal(special.runtime.status().pendingCount, 0);
    assert.equal(specialEvents.some(({ type }) => type === 'STALE_PRUNED'), true);
});

test('physical saturation protects normalized roles after ordinary NORMAL and closes accounting', () => {
    const events = [];
    let safe = false;
    const h = harness({ observe: (event) => events.push(event),
        config: { scanDepth: 10, cohortMaximumItems: 10,
            density: { attackThresholds: [0, 0, 0], releaseThresholds: [0.2, 0.3, 0.4], minimumAttackResidence: 1, releaseDwell: 3 } },
        candidateProof: () => ({
            candidates: [{ rectangle: { x: 100, y: 0, width: 50, height: 20, velocity: 200 }, lane: 0, laneSpan: 1 }],
            activeComments: safe ? [] : [{ x: 80, y: 0, width: 50, height: 20, velocity: 100 }]
        }) });
    h.enqueue('owner', undefined, 100, 'owner');
    h.enqueue('moderator', undefined, 100, 'moderator');
    h.enqueue('special', 'liveChatPaidMessageRenderer');
    h.enqueue('member', undefined, 100, 'member');
    h.enqueue('guest');
    h.fire(); h.fire(); h.fire();
    assert.deepEqual(h.runtime.queue.snapshot().map(({ id }) => id), ['owner', 'moderator', 'special', 'guest']);
    h.fire();
    assert.deepEqual(h.runtime.queue.snapshot().map(({ id }) => id), ['owner', 'moderator', 'special']);
    safe = true;
    h.fire(); h.fire(); h.fire();
    assert.equal(h.launched[0], 'special');
    assert.deepEqual(h.launched.slice(1).sort(), ['moderator', 'owner']);
    const explicit = events.filter(({ type }) => ['CAPACITY_DROPPED', 'STALE_PRUNED', 'EMERGENCY_PENDING_DROPPED'].includes(type))
        .reduce((count, event) => count + event.count, 0);
    assert.equal(explicit, 2);
    assert.equal(5 - h.launched.length - explicit - h.runtime.status().pendingCount, 0, 'lostUnaccounted=0');
});

test('normalized roles have existing launch parity, shared stale expiry and emergency oldest drop', () => {
    const roles = ['guest', 'member', 'moderator', 'owner'];
    const safe = harness({ config: { scanDepth: 10, cohortMaximumItems: 10 } });
    roles.forEach((role) => safe.enqueue(role, undefined, 100, role));
    roles.forEach(() => safe.fire());
    const ordinary = harness({ config: { scanDepth: 10, cohortMaximumItems: 10 } });
    roles.forEach((role) => ordinary.enqueue(role));
    roles.forEach(() => ordinary.fire());
    assert.deepEqual(safe.launched, ordinary.launched, 'roles do not change existing NORMAL launch order');
    assert.equal(safe.runtime.status().pendingCount, 0);
    const events = [];
    const stale = harness({ safe: false, observe: (event) => events.push(event) });
    roles.forEach((role) => stale.enqueue(role, undefined, 100, role));
    stale.setNow(1100); stale.fire();
    assert.equal(stale.runtime.status().pendingCount, 4, 'same stale boundary for every role');
    stale.setNow(1101); stale.fire();
    assert.equal(stale.runtime.status().pendingCount, 0);
    assert.deepEqual(stale.launched, [], 'stale Owner/Moderator catch-up=0');
    assert.equal(events.find(({ type }) => type === 'STALE_PRUNED').count, 4);
    const emergency = harness({ config: { maxPendingCount: 1 } });
    emergency.enqueue('owner-oldest', undefined, 100, 'owner');
    emergency.enqueue('guest-newest');
    assert.deepEqual(emergency.runtime.queue.snapshot().map(({ id }) => id), ['guest-newest']);
});

test('emergency pending overflow remains distinct from physical saturation relief', () => {
    const events = [];
    const h = harness({ observe: (event) => events.push(event), config: { maxPendingCount: 2 } });
    h.enqueue('special', 'liveChatPaidMessageRenderer');
    h.enqueue('normal-a');
    h.enqueue('normal-b');
    assert.equal(events.some(({ type }) => type === 'CAPACITY_DROPPED'), false);
    const emergency = events.find(({ type }) => type === 'EMERGENCY_PENDING_DROPPED');
    assert.deepEqual(emergency, { type: 'EMERGENCY_PENDING_DROPPED', count: 1, reason: 'MAX_PENDING_COUNT' });
});

test('arrival while armed leaves the one-shot timer unchanged', () => {
    const h = harness();
    h.enqueue('a');
    const timer = h.timers[0];
    h.enqueue('b');
    assert.equal(h.timers.length, 1);
    assert.equal(h.timers[0], timer);
});

test('one opportunity launches at most one and carries no blocked credit', () => {
    const h = harness();
    h.enqueue('a'); h.enqueue('b');
    h.fire();
    assert.deepEqual(h.launched, ['a']);
    assert.equal(h.runtime.status().pendingCount, 1);
});

test('stale entries are pruned before selection', () => {
    const h = harness();
    h.enqueue('old', 'liveChatTextMessageRenderer', 0);
    h.setNow(1500);
    h.enqueue('current');
    h.fire();
    assert.deepEqual(h.launched, ['current']);
    assert.equal(h.runtime.status().pendingCount, 0);
});

test('SPECIAL preference remains bounded by the temporal cohort', () => {
    const h = harness();
    h.enqueue('normal');
    h.enqueue('special', 'liveChatPaidMessageRenderer');
    h.fire();
    assert.deepEqual(h.launched, ['special']);
});

test('current Density policy is injected into bounded candidate proof and committed launch', () => {
    const observedPolicies = [];
    const h = harness({ candidateProof: (_item, _geometry, policy) => {
        observedPolicies.push(policy);
        return {
            candidates: [{ rectangle: { x: 100, y: 0, width: 50, height: 20, velocity: 100 }, lane: 0, laneSpan: 1 }],
            activeComments: []
        };
    } });
    h.enqueue('a'); h.fire();
    assert.equal(observedPolicies[0].laneBandClass, 'UPPER');
    assert.equal(observedPolicies[0].collisionAllowanceClass, 'CONSERVATIVE');
    assert.equal(h.launchProofs[0].laneSpan, 1);
    assert.equal(h.launchProofs[0].density, 'NORMAL');
});

test('Production DENSE launch proof can commit a generated half-step anchor', () => {
    const generated = generateDensityLaneCandidates({
        videoRect: { x: 0, y: 0, width: 320, height: 160 },
        renderedWidth: 120,
        renderedHeight: 32,
        actualVelocity: 180,
        footprint: { width: 120, height: 32, kind: 'NORMAL' },
        lineHeight: 32,
        laneGap: 0,
        densityPolicy: { density: 'DENSE', laneBandClass: 'BROAD' },
        laneBandFractions: CURRENT.laneBandFractions,
        interleavedAnchorStride: CURRENT.interleavedAnchorStride,
        exclusionRegions: []
    });
    const chosenId = Array.from({ length: 64 }, (_, index) => `dense-${index}`).find((id) =>
        rankDensityRescuePlacements(generated.baseCandidates, generated.interleavedCandidates,
            generated.expansionCandidates, [], id, 'DENSE')[0]?.interleaved === true);
    assert.ok(chosenId);

    const h = harness({
        config: { pendingPressureCapacity: 100 },
        candidateProof: (item, _geometry, policy) => {
            const candidates = rankDensityRescuePlacements(generated.baseCandidates, generated.interleavedCandidates,
                generated.expansionCandidates, [], item.payload.id, policy.density);
            return { candidates, activeComments: [] };
        }
    });
    observeActivity(h, 50);
    h.enqueue('warmup-a'); h.enqueue('warmup-b'); h.enqueue('warmup-c'); h.enqueue(chosenId);
    for (let index = 0; index < 4; index += 1) {
        h.setMediaTime(10000 + index);
        h.fire();
    }
    assert.equal(h.runtime.status().density, 'DENSE');
    assert.equal(h.launchProofs[3].interleaved, true);
    assert.equal(h.launchProofs[3].lane % 1, 0.5);
});

test('UNREPRESENTABLE_SPECIAL is structurally removed and cannot permanently block a bounded scan', () => {
    const events = [];
    const h = harness({
        observe: (event) => events.push(event.type),
        candidateProof: (item) => item.payload.id === 'too-wide'
            ? { unrepresentableSpecial: true }
            : {
                candidates: [{ rectangle: { x: 100, y: 0, width: 50, height: 20, velocity: 100 }, lane: 0, laneSpan: 1 }],
                activeComments: []
            }
    });
    h.enqueue('too-wide', 'liveChatPaidMessageRenderer');
    h.enqueue('normal');
    h.fire();
    assert.deepEqual(h.launched, ['normal']);
    assert.equal(h.runtime.status().pendingCount, 0);
    assert.ok(events.includes('UNREPRESENTABLE_SPECIAL'));
});

test('representable long SPECIAL collision remains retained before explicit temporal stale removal', () => {
    const events = [];
    const h = harness({
        observe: (event) => events.push(event),
        candidateProof: () => ({
            candidates: [{ rectangle: { x: 100, y: 0, width: 1200, height: 68, velocity: 180 }, lane: 0, laneSpan: 1 }],
            activeComments: [{ x: 80, y: 0, width: 1200, height: 68, velocity: 100 }]
        })
    });
    h.enqueue('representable-long-special', 'liveChatPaidMessageRenderer');
    h.fire();
    assert.equal(h.runtime.status().pendingCount, 1);
    assert.equal(events.some(({ type }) => type === 'UNREPRESENTABLE_SPECIAL'), false);
    assert.ok(events.some(({ type }) => type === 'COLLISION_ACTIVE_DANMAKU'));
    h.setNow(1200); h.fire();
    assert.equal(h.runtime.status().pendingCount, 0);
    assert.equal(events.find(({ type }) => type === 'STALE_PRUNED').staleReasons.collisionBlocked, 1);
});

test('subtitle exclusion and UNKNOWN geometry block without launch', () => {
    const blocked = harness();
    blocked.setGeometry({ state: GEOMETRY_STATES.KNOWN_PRESENT, exclusionRegions: [{ x: 0, y: 0, width: 200, height: 30 }], capabilityAvailable: true });
    blocked.enqueue('subtitle-blocked'); blocked.fire();
    assert.deepEqual(blocked.launched, []);

    const unknown = harness({ geometryState: GEOMETRY_STATES.UNKNOWN });
    unknown.enqueue('unknown'); unknown.fire();
    assert.deepEqual(unknown.launched, []);
});

test('caption geometry transitions affect only new launches and restore newly safe candidates', () => {
    const h = harness({ candidateProof: () => ({
        candidates: [{ rectangle: { x: 100, y: 0, width: 50, height: 20, velocity: 100 }, lane: 0, laneSpan: 1 }],
        activeComments: []
    }) });
    const active = Object.freeze({ id: 'already-active', rectangle: Object.freeze({ x: 20, y: 0, width: 50, height: 20 }) });

    h.enqueue('before-caption'); h.fire();
    assert.deepEqual(h.launched, ['before-caption']);
    h.setGeometry({ state: GEOMETRY_STATES.KNOWN_PRESENT,
        exclusionRegions: [{ x: 0, y: 0, width: 300, height: 30 }], capabilityAvailable: true });
    h.enqueue('during-caption'); h.fire();
    assert.equal(h.runtime.status().lastResult.outcome, 'INVALIDATED');
    h.fire();
    assert.deepEqual(h.launched, ['before-caption']);
    assert.equal(h.runtime.status().pendingCount, 1);

    h.setGeometry({ state: GEOMETRY_STATES.KNOWN_EMPTY, exclusionRegions: [], capabilityAvailable: true });
    h.fire();
    assert.equal(h.runtime.status().lastResult.outcome, 'INVALIDATED');
    h.fire();
    assert.deepEqual(h.launched, ['before-caption', 'during-caption']);
    assert.deepEqual(active, { id: 'already-active', rectangle: { x: 20, y: 0, width: 50, height: 20 } });
});

test('repeated SPECIAL leaves a geometrically safe NORMAL corridor launchable', () => {
    const activeSpecial = { x: 80, y: 0, width: 120, height: 68, velocity: 100 };
    const h = harness({ candidateProof: (item) => item.payload.id.startsWith('special') ? {
        candidates: [{ rectangle: { x: 100, y: 0, width: 120, height: 68, velocity: 100 }, lane: 0, laneSpan: 1 }],
        activeComments: []
    } : {
        candidates: [
            { rectangle: { x: 100, y: 0, width: 50, height: 20, velocity: 100 }, lane: 0, laneSpan: 1 },
            { rectangle: { x: 100, y: 80, width: 50, height: 20, velocity: 100 }, lane: 2, laneSpan: 1 }
        ],
        activeComments: [activeSpecial]
    } });
    h.enqueue('special-a', 'liveChatPaidMessageRenderer');
    h.enqueue('special-b', 'liveChatPaidStickerRenderer');
    h.enqueue('normal');
    h.fire(); h.fire(); h.fire();
    assert.deepEqual(h.launched, ['special-a', 'special-b', 'normal']);
    assert.equal(h.runtime.status().pendingCount, 0);
    assert.equal(h.launchProofs[2].lane, 2);
});

test('UNKNOWN geometry resumes pending launch only after a current known revision', () => {
    const h = harness({ geometryState: GEOMETRY_STATES.UNKNOWN });
    h.enqueue('pending'); h.fire();
    assert.deepEqual(h.launched, []);
    assert.equal(h.runtime.status().pendingCount, 1);

    h.setGeometry({ state: GEOMETRY_STATES.KNOWN_EMPTY, exclusionRegions: [], capabilityAvailable: true });
    h.fire();
    assert.equal(h.runtime.status().lastResult.outcome, 'INVALIDATED');
    h.fire();
    assert.deepEqual(h.launched, ['pending']);
    assert.equal(h.runtime.status().pendingCount, 0);
});

test('generation and geometry revision changes invalidate before launch', () => {
    const generation = harness();
    generation.enqueue('a');
    generation.setGeneration(2);
    generation.fire();
    assert.deepEqual(generation.launched, []);
    assert.equal(generation.runtime.status().lastResult.outcome, 'INVALIDATED');
    generation.fire();
    assert.deepEqual(generation.launched, ['a']);

    const revision = harness();
    revision.enqueue('b');
    revision.setGeometry({ state: GEOMETRY_STATES.KNOWN_PRESENT, exclusionRegions: [{ x: 500, y: 500, width: 20, height: 20 }], capabilityAvailable: true });
    revision.fire();
    assert.deepEqual(revision.launched, []);
    assert.equal(revision.runtime.status().lastResult.outcome, 'INVALIDATED');
});

test('clear cancels scheduling and removes pending without touching launched objects', () => {
    const h = harness();
    h.enqueue('a');
    const displayed = Object.freeze({ immutable: true });
    h.runtime.clear();
    assert.equal(h.runtime.status().pendingCount, 0);
    assert.equal(h.timers[0].cancelled, true);
    assert.equal(displayed.immutable, true);
});

test('lifecycle clear conserves pending as explicit removal without launching or resurrecting it', () => {
    const { computeReplayAccountingLedger } = require('../src/chat-read-core.js');
    const events = [];
    const h = harness({ observe: (event) => events.push(event) });
    h.enqueue('normal-a');
    h.enqueue('special', 'liveChatPaidMessageRenderer');
    h.enqueue('normal-b');
    assert.deepEqual(h.runtime.queue.snapshot().map((item) => item.id), ['normal-a', 'special', 'normal-b']);
    h.runtime.clear();
    assert.equal(h.runtime.status().pendingCount, 0);
    assert.equal(h.runtime.status().state, 'IDLE');
    assert.equal(h.timers[0].cancelled, true);
    const cleared = events.filter((event) => event.type === 'PENDING_CLEARED');
    const removed = cleared.reduce((count, event) => count + event.count, 0);
    const ledger = computeReplayAccountingLedger({
        receivedActions: 3, parsed: 3, displayable: 3,
        dueClassified: 3, dueBridged: 3, enqueued: 3, schedulerEligible: 3,
        schedulerRetained: h.runtime.status().pendingCount, schedulerExplicitDrop: removed
    });
    assert.equal(ledger.lostUnaccounted, 0, 'all cleared items require explicit lifecycle attribution');
    assert.equal(ledger.stages.scheduler.explicitRemoval, 3);
    assert.deepEqual(cleared.map(({ reason, count }) => ({ reason, count })),
        [{ reason: 'LIFECYCLE_SUPPRESSED', count: 3 }]);
    assert.equal(events.some((event) => ['STALE_PRUNED', 'CAPACITY_DROPPED', 'EMERGENCY_PENDING_DROPPED'].includes(event.type)), false);
    h.runtime.clear();
    assert.equal(events.filter((event) => event.type === 'PENDING_CLEARED').length, 1, 'duplicate clear cannot count removal twice');
    h.timers[0].callback();
    h.fire();
    assert.deepEqual(h.launched, []);
    h.enqueue('fresh');
    h.fire();
    assert.deepEqual(h.launched, ['fresh']);
});

test('a fresh arrival after seek-style clear rearms through the normal empty transition', () => {
    const h = harness();
    h.enqueue('before-seek');
    h.runtime.clear();
    h.enqueue('after-seek');
    assert.equal(h.runtime.status().state, 'ARMED');
    h.fire();
    assert.deepEqual(h.launched, ['after-seek']);
});

test('actual overlay cleanup publishes lifecycle removal to the Replay scheduler ledger', () => {
    const fs = require('node:fs');
    const vm = require('node:vm');
    const core = require('../src/chat-read-core.js');
    const content = fs.readFileSync(require.resolve('../src/youtube-chat.js'), 'utf8');
    const main = fs.readFileSync(require.resolve('../src/page-state-main.js'), 'utf8');
    function functionSource(source, name) {
        const start = source.indexOf(`function ${name}(`);
        const body = source.indexOf('{', start);
        let depth = 1;
        let end = body + 1;
        for (; depth && end < source.length; end += 1) {
            if (source[end] === '{') depth += 1;
            if (source[end] === '}') depth -= 1;
        }
        assert.ok(start >= 0 && depth === 0);
        return source.slice(start, end);
    }
    const messages = [];
    const context = vm.createContext({
        core, cutover:null, privateBridge:null, currentChatMode: 'replay', currentPageLifecycleGeneration: 1,
        replayDiagnosticEpoch: 0, replayDiagnosticLifecycle: 1, replayDiagnosticSequence: 0,
        replayDiagnosticBatch: {}, replayDiagnosticDisplayed: 0, replayDiagnosticIncomplete: false, replayDiagnosticBatchInProgress: false,
        replayContentClearOperations: new Map(),
        REPLAY_PIPELINE_DIAGNOSTIC_TYPE: 'LIVEFLOW_REPLAY_PIPELINE_DIAGNOSTIC',
        window: { location: { origin: 'https://www.youtube.com' }, postMessage: (message) => messages.push(message) },
        updateReplayLaunchGap() {}, disconnectSubtitleGeometryObservers() {},
        rendererGeneration: 1, activeDanmaku: new Map(), laneStates: [],
        overlayRoot: null, overlaySurface: null
    });
    vm.runInContext(['createReplaySchedulerDiagnostic', 'publishReplayScopeSnapshot', 'publishReplaySchedulerDiagnostic',
        'observeReplayScheduler'].map((name) => functionSource(content, name)).join('\n') +
        '\nreplaySchedulerDiagnostic = createReplaySchedulerDiagnostic();', context);
    context.cleanupOverlay = require('../src/youtube-chat.js').createRenderer({
        state: context, overlayCore: require('../src/overlay-core.js'),
        disconnectSubtitleGeometryObservers: context.disconnectSubtitleGeometryObservers
    }).cleanupOverlay;
    const h = harness({ observe: (event) => context.observeReplayScheduler(event) });
    context.phase3Runtime = h.runtime;
    for (const id of ['one', 'two', 'three']) h.enqueue(id);
    vm.runInContext(functionSource(main, 'observeReplayPendingClearProof') + '\n' +
        functionSource(main, 'applyReplayDiagnosticSnapshot'), context);
    vm.runInContext(functionSource(main, 'createReplayPipelineDiagnostic') +
        '\nreplayPipelineDiagnostic = createReplayPipelineDiagnostic();', context);
    Object.assign(context.replayPipelineDiagnostic, { receivedActions: 3, messagesObserved: 3, bridged: 3, enqueued: 3 });
    const ledgerCall = main.match(/core\?\.computeReplayAccountingLedger\?\.\(\{[^]*?\}\)/)[0];
    context.diagnostic = context.replayPipelineDiagnostic;
    const ledger = () => vm.runInContext(`schedulerRetained = diagnostic.pendingCurrent; ${ledgerCall}`, context);
    const receive = () => {
        context.applyReplayDiagnosticSnapshot(context.diagnostic, messages.at(-1));
    };
    receive();
    // Establish the coherent pre-cleanup snapshot; this fixture isolates clear attribution.
    context.replayPipelineDiagnostic.pendingCurrent = h.runtime.status().pendingCount;
    assert.equal(ledger().lostUnaccounted, 0);
    context.cleanupOverlay();
    receive();
    assert.equal(context.phase3Runtime, null);
    assert.equal(context.replayPipelineDiagnostic.pendingCurrent, 0);
    assert.equal(context.replayPipelineDiagnostic.schedulerLifecycleDiscarded, 3);
    assert.equal(ledger().lostUnaccounted, 0);
    assert.equal(ledger().stages.scheduler.explicitRemoval, 3);
    context.cleanupOverlay();
    receive();
    assert.equal(context.replayPipelineDiagnostic.schedulerLifecycleDiscarded, 3);
    h.timers[0].callback();
    assert.deepEqual(h.launched, []);
});

test('runtime source uses no interval or animation-frame pacing loop', () => {
    const source = require('node:fs').readFileSync(require.resolve('../src/scheduler-runtime.js'), 'utf8');
    assert.doesNotMatch(source, /setInterval\s*\(|requestAnimationFrame\s*\(/);
    assert.doesNotMatch(source, /fetch\s*\(|XMLHttpRequest|postMessage\s*\(/);
});

test('compiled Production resolves actual Scheduler modules and removes the legacy spread drain', async () => {
    const fs = require('node:fs');
    const {verify}=await import('./fixtures/production-package.mjs');
    const candidate=verify();
    assert.ok(candidate.provenance.content['src/scheduler-foundations.js']);
    assert.ok(candidate.provenance.content['src/scheduler-runtime.js']);
    const source = fs.readFileSync(require.resolve('../src/youtube-chat.js'), 'utf8');
    assert.doesNotMatch(source, /rendererQueue|drainRendererQueue|scheduleRendererQueueDrain|planContinuousDanmakuLaunch\s*\(/);
    assert.doesNotMatch(source, /setInterval\s*\(|requestAnimationFrame\s*\(/);
    assert.match(source, /runtime\.enqueue\(/);
    assert.match(source, /maxPendingAge: overlayCore\.DANMAKU_TARGET_DURATION_MS/);
    assert.doesNotMatch(source, /maxPendingAge: overlayCore\.DANMAKU_MAX_BATCH_SPREAD_MS/);
    assert.match(source, /state\.phase3Runtime && state\.phase3RuntimeVideo !== media\.video\) cleanupOverlay\(\)/);
});

test('subtitle dirty observation does not mutate already displayed comments', () => {
    const source = require('node:fs').readFileSync(require.resolve('../src/youtube-chat.js'), 'utf8');
    const runtime = require('node:fs').readFileSync(require.resolve('../src/scheduler-runtime.js'), 'utf8');
    const observer = source.match(/subtitleMutationObserver = new MutationObserver\([^;]+;/)?.[0] || '';
    assert.match(observer, /markDirty/);
    assert.doesNotMatch(observer, /cleanupOverlay|activeDanmaku|animation|remove\s*\(/);
    assert.match(source, /generateDensityLaneCandidates/);
    assert.match(runtime, /proveBoundedCollisionSafe/);
});

test('runtime diagnostic distinguishes unknown geometry, collision blocking, and committed launch', () => {
    const unknownEvents = [];
    const unknown = harness({ geometryState: GEOMETRY_STATES.UNKNOWN, observe: (event) => unknownEvents.push(event.type) });
    unknown.enqueue('unknown'); unknown.fire();
    assert.ok(unknownEvents.includes('GEOMETRY_UNKNOWN'));
    assert.ok(unknownEvents.includes('SELECTION_NONE'));

    const blockedEvents = [];
    const blocked = harness({ safe: false, observe: (event) => blockedEvents.push(event.type) });
    blocked.enqueue('blocked'); blocked.fire();
    assert.ok(blockedEvents.includes('COLLISION_OTHER'));
    assert.ok(blockedEvents.includes('COLLISION_BLOCKED'));
    assert.ok(blockedEvents.includes('SELECTION_NONE'));

    const launchedEvents = [];
    const launched = harness({ observe: (event) => launchedEvents.push(event.type) });
    launched.enqueue('launched'); launched.fire();
    assert.ok(launchedEvents.includes('LAUNCH_COMMITTED'));
});

test('runtime diagnostic reports subtitle and active-danmaku rejection without raw geometry', () => {
    const subtitleEvents = [];
    const subtitle = harness({ geometryState: GEOMETRY_STATES.KNOWN_PRESENT, observe: (event) => subtitleEvents.push(event) });
    subtitle.setGeometry({ state: GEOMETRY_STATES.KNOWN_PRESENT, exclusionRegions: [{ x: 90, y: 0, width: 100, height: 30 }], capabilityAvailable: true });
    subtitle.enqueue('subtitle'); subtitle.fire();
    assert.ok(subtitleEvents.some(({ type }) => type === 'COLLISION_SUBTITLE'));

    const activeEvents = [];
    const active = harness({
        observe: (event) => activeEvents.push(event),
        candidateProof: () => ({
            candidates: [{ rectangle: { x: 100, y: 0, width: 50, height: 20, velocity: 200 }, lane: 0, laneSpan: 1 }],
            activeComments: [{ x: 80, y: 0, width: 50, height: 20, velocity: 100 }],
            horizontalGap: 20
        })
    });
    active.enqueue('active'); active.fire();
    assert.ok(activeEvents.some(({ type }) => type === 'COLLISION_ACTIVE_DANMAKU'));
    assert.ok([...subtitleEvents, ...activeEvents].every((event) =>
        !Object.hasOwn(event, 'candidate') && !Object.hasOwn(event, 'activeComments') && !Object.hasOwn(event, 'geometry')));
});
