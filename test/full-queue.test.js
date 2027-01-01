'use strict';
// More comments at once than may wait: each that is taken in is accounted for, also when an older one leaves for it.
const test = require('node:test');
const assert = require('node:assert/strict');
const pending = require('../src/pending-selection.js');
const geometry = require('../src/geometry-adapter.js');
const overlayCore = require('../src/overlay-core.js');
const { createSchedulerRuntime } = require('../src/scheduler-runtime.js');
const { createContentHandoff } = require('../src/youtube-chat.js');
const { normalizeSettings } = require('../src/settings-core.js');

function page(mode, limit) {
    const performance = { now: () => 5000 }, faults = [], outcomes = [], dropped = [], document = {}, batches = new Map();
    const owner = pending.clonePendingOwner({ document: 'made-up', stream: 1, target: 'made-up', lifecycle: 0, revision: 0 });
    const adapter = geometry.createSubtitleGeometryAdapter({ authority: geometry.createGeometryAuthority({ epsilon: 1 }),
        readGeometry: () => ({ state: 'KNOWN_EMPTY', exclusionRegions: [], capabilityAvailable: true }) });
    const runtime = createSchedulerRuntime({ clock: performance.now, generation: () => 1, scheduleOneShot: () => ({}), cancelOneShot() {},
        sourceActivityBinding: () => ({ target: 'made-up', timeline: 'fixed', generation: 1 }), sourceActivityTime: performance.now, geometryAdapter: adapter,
        observe(event) { if (event.type === 'EMERGENCY_PENDING_DROPPED') dropped.push(event.reason); }, candidateProof: () => ({ blockedReason: 'OTHER' }), launch: () => false,
        config: { maxPendingAge: 8000, maxPendingCount: limit, pendingPressureCapacity: limit, scanDepth: 5, cohortMaximumItems: 5, cohortMaximumSpan: 800,
            pacing: { userBaseInterval: 120, minimumInterval: 80, maximumRescueFraction: .75 },
            density: { attackThresholds: [.5, .75, .9], releaseThresholds: [.2, .35, .5], minimumAttackResidence: 2, releaseDwell: 4 },
            sourceActivity: { bandThresholdsPerSecond: [1, 2, 4], promotionResidence: 2, releaseDwell: 2 },
            collisionAllowances: require('../src/phase5-tuning.js').CURRENT.collisionAllowances } });
    const video = { currentTime: 1, seeking: false };
    const handoff = createContentHandoff({ performance, pending, phase5Tuning: { lineHeight: 32 }, PHASE3_UNTUNED_RUNTIME: { sourceActivityWindowMsec: 10000 },
        overlayCore: { ...overlayCore, isMainContentPlaybackEligible: () => true }, isEffectiveDisplayActive: () => true, getCurrentMainMedia: () => ({ player: {}, video }),
        cleanupOverlay() {}, ensurePhase3Runtime: () => runtime, ensureSubtitleGeometryObservers() {}, ensurePlaybackContextObserver() {},
        state: { currentMessages: [], currentChatMode: mode, currentPageKey: 'made-up', currentPageRevision: 0, currentPageLifecycleGeneration: 0,
            rendererGeneration: 1, runtimeSettings: normalizeSettings({}), phase3Runtime: runtime, phase3RuntimeVideo: video },
        privateEntry: { recognizeBatch: handle => batches.get(handle), claimBatch: () => true, isCurrent: () => true,
            recognizeOccurrence: one => one.original, onDisposition(_identity, event) { outcomes.push(event.disposition); }, onFault: reason => faults.push(reason) } });
    return { faults, outcomes, dropped, handoff, waiting: () => runtime.queue.snapshot().map(item => item.payload.message.id),
        give(list) {
            const scope = {}, messages = Object.freeze(list), association = { scope, pendingOwner: owner };
            const occurrences = Object.freeze(messages.map(message => ({ original: { message, origin: { document }, association } })));
            const handle = {};
            batches.set(handle, Object.freeze({ document, scope, targetId: 'made-up', lifecycle: 0, revision: 0, pendingOwner: owner, messages, occurrences }));
            assert.equal(handoff.registerBatch(handle), true); handoff.processRegisteredBatch(handle);
        } };
}
const comments = (name, count, more = {}) => Array.from({ length: count }, (_, i) => ({ id: name + i, message: 'hello', authorRole: 'guest', messageType: 'text', ...more }));

for (const mode of ['replay', 'live']) test(`${mode}: a full queue takes the next ones in, the oldest leave, and nothing is unknown`, () => {
    const p = page(mode, 30); p.give(comments('a', 20)); p.give(comments('b', 25));
    assert.deepEqual(p.faults, []); assert.equal(p.handoff.observationStatus().state, 'OBSERVING');
    assert.deepEqual(p.outcomes, Array(45).fill('ADMITTED'));
    assert.deepEqual(p.waiting(), [...comments('a', 20).slice(15), ...comments('b', 25)].map(one => one.id));
    assert.deepEqual(p.dropped, Array(15).fill('MAX_PENDING_COUNT'));
});

test('the streamer and the paid ones still leave last', () => {
    const p = page('replay', 10); p.give(comments('owner', 3, { authorRole: 'owner' })); p.give(comments('paid', 3, { messageType: 'superChat' })); p.give(comments('x', 12));
    assert.deepEqual(p.faults, []);
    assert.deepEqual(p.waiting(), ['owner0', 'owner1', 'owner2', 'paid0', 'paid1', 'paid2', 'x8', 'x9', 'x10', 'x11']);
});
