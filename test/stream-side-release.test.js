// When a comment may start at the earliest, from the answer to the queue. The comments and the clock are made up.
const test = require('node:test');
const assert = require('node:assert/strict');
const pending = require('../src/pending-selection.js');
const overlayCore = require('../src/overlay-core.js');
const geometry = require('../src/geometry-adapter.js');
const { createSchedulerRuntime } = require('../src/scheduler-runtime.js');
const { createContentHandoff } = require('../src/youtube-chat.js');
const { normalizeSettings } = require('../src/settings-core.js');

function queued(messages, mode) {
    const performance = { now: () => 5000 }, queue = [];
    const adapter = geometry.createSubtitleGeometryAdapter({ authority: geometry.createGeometryAuthority({ epsilon: 1 }),
        readGeometry: () => ({ state: 'KNOWN_EMPTY', exclusionRegions: [], capabilityAvailable: true }) });
    const runtime = createSchedulerRuntime({ clock: performance.now, generation: () => 1, scheduleOneShot: () => ({}), cancelOneShot() {},
        sourceActivityBinding: () => ({ target: 'made-up', timeline: 'fixed', generation: 1 }), sourceActivityTime: performance.now, geometryAdapter: adapter,
        observe() {}, candidateProof: () => ({ blockedReason: 'OTHER' }), launch: () => false,
        config: { maxPendingAge: 8000, maxPendingCount: 150, pendingPressureCapacity: 150, scanDepth: 5, cohortMaximumItems: 5, cohortMaximumSpan: 800,
            pacing: { userBaseInterval: 120, minimumInterval: 80, maximumRescueFraction: .75 },
            density: { attackThresholds: [.5, .75, .9], releaseThresholds: [.2, .35, .5], minimumAttackResidence: 2, releaseDwell: 4 },
            sourceActivity: { bandThresholdsPerSecond: [1, 2, 4], promotionResidence: 2, releaseDwell: 2 },
            collisionAllowances: require('../src/phase5-tuning.js').CURRENT.collisionAllowances } });
    const video = { currentTime: 1, seeking: false };
    const handoff = createContentHandoff({ performance, pending, phase5Tuning: { lineHeight: 32 }, PHASE3_UNTUNED_RUNTIME: { sourceActivityWindowMsec: 10000 },
        overlayCore: { ...overlayCore, isMainContentPlaybackEligible: () => true }, isEffectiveDisplayActive: () => true, getCurrentMainMedia: () => ({ player: {}, video }),
        cleanupOverlay() {}, ensurePhase3Runtime: () => runtime, ensureSubtitleGeometryObservers() {}, ensurePlaybackContextObserver() {},
        state: { currentMessages: [], currentChatMode: mode, currentPageKey: 'made-up', currentPageRevision: 0, currentPageLifecycleGeneration: 0,
            rendererGeneration: 1, runtimeSettings: normalizeSettings({}), phase3Runtime: runtime, phase3RuntimeVideo: video } });
    handoff.processLegacySuccess(messages, null, null, null);
    for (const item of runtime.queue.snapshot()) queue.push([item.payload.message.authorRole + (item.semanticClass === 'SPECIAL' ? ' paid' : ''), item.releaseAt ?? null]);
    return queue;
}
const message = (authorRole, messageType = 'text') => ({ message: 'hello', authorRole, messageType });
const answer = () => [message('guest'), message('owner'), message('member'), message('guest', 'superChat'), message('moderator'), message('guest'), message('verified'), message('owner')];

test('in a live chat, only the others are spread over time, and they keep their order', () => {
    const got = queued(answer(), 'live');
    assert.deepEqual(got.map(([who]) => who), ['guest', 'owner', 'member', 'guest paid', 'moderator', 'guest', 'verified', 'owner'], 'nobody changes the place in the queue');
    for (const [who, at] of got) if (/owner|moderator|paid/.test(who)) assert.equal(at, null, who);
    const held = got.filter(([who]) => !/owner|moderator|paid/.test(who)).map(([, at]) => at ?? 5000);
    assert.ok(held.at(-1) > 5000); assert.deepEqual(held, [...held].sort((a, b) => a - b));
    // The spread is the one of an answer that has only the others.
    const alone = queued(answer().filter(one => !['owner', 'moderator'].includes(one.authorRole)), 'live').filter(([who]) => who !== 'guest paid').map(([, at]) => at ?? 5000);
    assert.deepEqual(held, alone);
});

test('an answer without a streamer or moderator, and one of only them', () => {
    const plain = queued([message('guest'), message('member'), message('guest')], 'live').map(([, at]) => at ?? 5000);
    assert.ok(plain.at(-1) > 5000);
    assert.deepEqual(queued([message('owner'), message('moderator'), message('owner')], 'live').map(([, at]) => at), [null, null, null]);
});

test('a replay gives no comment a time of its own: each one comes when the video has reached it, whoever wrote it', () => {
    assert.deepEqual(queued(answer(), 'replay').map(([, at]) => at), Array(8).fill(null));
});
