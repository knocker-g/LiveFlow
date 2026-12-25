const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
function sourceFunction(source, name) {
    const found = source.match(new RegExp(`function ${name}\\([^]*?\\n    \\}`))?.[0];
    assert.ok(found, name); return found;
}
function rejectedPresentation({ enabled = true, paused = false, readyState = 4 }, script) {
    const accounting = [], live = []; let clears = 0;
    const video = { paused, ended: false, readyState };
    const c = vm.createContext({ currentChatMode: 'replay', isEffectiveDisplayActive: () => enabled,
        getCurrentMainMedia: () => ({ player: { classList: { contains: () => false } }, video }), phase3RuntimeVideo: video,
        overlayCore: { isMainContentPlaybackEligible }, phase3Runtime: { clear() { clears++; } },
        observeLivePresentationBatch: value => live.push(value), publishReplayBatchAccounting: value => accounting.push(value),
        ensurePhase3Runtime() { throw Error('UNEXPECTED_ADMISSION'); },
        fetch() { throw Error('UNAUTHORIZED_NETWORK'); }, setTimeout() { throw Error('UNAUTHORIZED_TIMER'); } });
    vm.runInContext(script, c); c.scheduleDanmakuBatch([{}, {}]);
    return { accounting: JSON.parse(JSON.stringify(accounting)), live: JSON.parse(JSON.stringify(live)), clears };
}
const {
    DANMAKU_MAX_ACTIVE_COMMENTS,
    DANMAKU_MAX_MESSAGE_LENGTH,
    calculateLaneCount,
    selectAvailableLane,
    calculateDanmakuMotion,
    canRenderDanmaku,
    normalizeDanmakuMessage,
    segmentGraphemes,
    createRenderedTextMetrics,
    getDanmakuLaneSpan,
    normalizeImageUrl,
    isMessageVisibleForSettings,
    shouldRenderAvatar,
    getRenderableMessageRuns,
    normalizeYouTubeColor,
    withCssColorAlpha,
    isPlaybackEligible,
    isMainContentPlaybackEligible,
    classifyLiveEdgeProximity,
    reduceLivePresentationResumeGate,
    computeLivePresentationAccounting,
    calculateVideoSurfaceRect,
    MIN_PLAYABLE_READY_STATE,
    calculateDanmakuSpeed,
    calculateCompensatedDanmakuDuration,
    calculateReplayPlaybackRateFactor,
    isLaneCollisionSafe,
    selectCollisionSafeLane,
    planDanmakuBatch,
    planContinuousDanmakuLaunch,
    calculateDanmakuLaunchCadence,
    calculateTimestampVisualGap,
    DANMAKU_DEFAULT_LAUNCH_CADENCE_MS,
    DANMAKU_MIN_LAUNCH_CADENCE_MS,
    DANMAKU_MAX_BATCH_SPREAD_MS,
    DANMAKU_BATCH_STAGGER_MS,
    DANMAKU_MAX_PENDING_COMMENTS,
    DANMAKU_MAX_RENDER_QUEUE,
    DANMAKU_ENTRY_CLEAR_FRACTION,
    calculateLaneSafeAtMs,
    findNextLaneAvailability,
    findNextLaneSpanAvailability,
    reserveLaneSpan,
    releaseLaneReservation,
    isRendererTargetCurrent,
    isEffectiveDisplayActive,
    getDisplayStateTransition,
    reduceDisplayState,
    getLocalizedMessage,
    getManagementBarViewModel,
    isChatStackedBelowPlayer,
    isNativeChatOpenButtonUsable,
    selectFirstUsableNativeChatButton,
    isChatOwnedZeroGeometryReopenCandidate,
    getNativeChatOpenCandidateRejectionReason,
    isNativeChatFrameVisible
} = require('../src/overlay-core.js');

const runtimeSource = fs.readFileSync(path.join(__dirname, '../src/youtube-chat.js'), 'utf8');
const pageStateSource = '';
const schedulerRuntimeSource = fs.readFileSync(path.join(__dirname, '../src/scheduler-runtime.js'), 'utf8');
const schedulerStateSource = fs.readFileSync(path.join(__dirname, '../src/scheduler-state-machine.js'), 'utf8');

test('lane count follows overlay height and remains bounded', () => {
    assert.equal(calculateLaneCount(360, 32, 4, 20), 10);
    assert.equal(calculateLaneCount(5000, 32, 4, 20), 20);
    assert.equal(calculateLaneCount(35, 32, 4, 20), 0);
});

test('invalid overlay geometry provides no lane', () => {
    for (const height of [0, -1, Number.NaN, Infinity, '360']) {
        assert.equal(calculateLaneCount(height), 0);
    }
});

test('lane assignment selects only a lane whose safe-entry time has passed', () => {
    assert.equal(selectAvailableLane([1200, 900, 1500], 3, 1000), 1);
    assert.equal(selectAvailableLane([1200, 1300], 2, 1000), -1);
    assert.equal(selectAvailableLane([], 0, 1000), -1);
});

test('constant-speed motion prevents a following comment from catching its predecessor', () => {
    const motion = calculateDanmakuMotion({ overlayWidth: 800, commentWidth: 240, speed: 120, horizontalGap: 24, startTimeMs: 1000 });
    assert.deepEqual(motion, {
        durationMs: 8667,
        laneAvailableAtMs: 3200,
        startX: 800,
        endX: -240
    });
    assert.equal(selectAvailableLane([motion.laneAvailableAtMs], 1, 3199), -1);
    assert.equal(selectAvailableLane([motion.laneAvailableAtMs], 1, 3200), 0);
});

test('relative batch timing preserves small timestamp differences and order', () => {
    const plan = planDanmakuBatch([
        { id: 'a', timestampUsec: '1000000' },
        { id: 'b', timestampUsec: '1200000' },
        { id: 'c', timestampUsec: '1500000' }
    ]);
    assert.deepEqual(plan.map((item) => item.delayMs), [0, 200, 500]);
    assert.deepEqual(plan.map((item) => item.message.id), ['a', 'b', 'c']);
});

test('large timestamp spread is proportionally compressed to the maximum display spread', () => {
    const plan = planDanmakuBatch([
        { timestampUsec: '1000000' },
        { timestampUsec: '3000000' },
        { timestampUsec: '6000000' }
    ]);
    assert.deepEqual(plan.map((item) => item.delayMs), [0, 320, DANMAKU_MAX_BATCH_SPREAD_MS]);
    assert.equal(plan.every((item) => item.delayMs <= DANMAKU_MAX_BATCH_SPREAD_MS), true);
});

test('invalid and equal timestamps use deterministic fallback stagger', () => {
    assert.deepEqual(planDanmakuBatch([
        { timestampUsec: 'invalid' },
        { timestampUsec: '' }
    ]).map((item) => item.delayMs), [0, DANMAKU_BATCH_STAGGER_MS]);
    assert.deepEqual(planDanmakuBatch([
        { timestampUsec: '1000000' },
        { timestampUsec: '1000000' }
    ]).map((item) => item.delayMs), [0, DANMAKU_BATCH_STAGGER_MS]);
});

test('long invalid-timestamp batches remain ordered and proportionally bounded', () => {
    const plan = planDanmakuBatch(Array.from({ length: 40 }, (_, index) => ({ id: String(index) })));
    assert.equal(plan.at(-1).delayMs, DANMAKU_MAX_BATCH_SPREAD_MS);
    assert.equal(plan.every((item, index) => index === 0 || item.delayMs >= plan[index - 1].delayMs), true);
});

test('initial large batches are bounded without reversing input order', () => {
    const messages = Array.from({ length: 100 }, (_, index) => ({ id: String(index), timestampUsec: String(2000000 - index * 1000) }));
    const plan = planDanmakuBatch(messages);
    assert.equal(plan.length, DANMAKU_MAX_PENDING_COMMENTS);
    assert.deepEqual(plan.map((item) => item.message.id), messages.slice(-DANMAKU_MAX_PENDING_COMMENTS).map((item) => item.id));
    assert.equal(plan.every((item, index) => index === 0 || item.delayMs >= plan[index - 1].delayMs), true);
    assert.equal(plan.every((item) => item.delayMs <= DANMAKU_MAX_BATCH_SPREAD_MS), true);
});

test('variable speed keeps short comments near baseline and moderately accelerates longer comments', () => {
    const short = calculateDanmakuSpeed({ overlayWidth: 800, commentWidth: 50 });
    const medium = calculateDanmakuSpeed({ overlayWidth: 800, commentWidth: 400 });
    const long = calculateDanmakuSpeed({ overlayWidth: 800, commentWidth: 1000 });
    assert.equal(short, 120);
    assert.equal(medium, 150);
    assert.equal(long, 225);
    assert.ok(short < medium && medium < long);
});

test('variable speed clamps extremes and rejects invalid geometry', () => {
    assert.equal(calculateDanmakuSpeed({ overlayWidth: 100, commentWidth: 10 }), 120);
    assert.equal(calculateDanmakuSpeed({ overlayWidth: 800, commentWidth: 5000 }), 240);
    assert.equal(calculateDanmakuSpeed({ overlayWidth: 0, commentWidth: 100 }), null);
    assert.equal(calculateDanmakuSpeed({ overlayWidth: 800, commentWidth: Number.NaN }), null);
});

function previousLaneState(overrides = {}) {
    return {
        startTimeMs: 0,
        startX: 800,
        commentWidth: 200,
        speed: 120,
        endTimeMs: 8334,
        ...overrides
    };
}

test('collision model accepts same or slower trailing comments only after minimum gap', () => {
    const previous = previousLaneState();
    assert.equal(isLaneCollisionSafe(previous, { startX: 800, speed: 120 }, 2000, 24), true);
    assert.equal(isLaneCollisionSafe(previous, { startX: 800, speed: 100 }, 2000, 24), true);
    assert.equal(isLaneCollisionSafe(previous, { startX: 800, speed: 120 }, 1000, 24), false);
});

test('collision model rejects faster trailing comments that would catch the predecessor', () => {
    const previous = previousLaneState();
    assert.equal(isLaneCollisionSafe(previous, { startX: 800, speed: 200 }, 2000, 24), false);
    assert.equal(isLaneCollisionSafe(previous, { startX: 800, speed: 200 }, 8000, 24), true);
});

test('collision model handles long-to-short and short-to-long transitions safely', () => {
    const longPrevious = previousLaneState({ commentWidth: 600, speed: 200, endTimeMs: 7000 });
    const shortPrevious = previousLaneState({ commentWidth: 100, speed: 120, endTimeMs: 7500 });
    assert.equal(isLaneCollisionSafe(longPrevious, { startX: 800, speed: 120 }, 4000, 24), true);
    assert.equal(isLaneCollisionSafe(shortPrevious, { startX: 800, speed: 220 }, 2000, 24), false);
    assert.equal(selectCollisionSafeLane([shortPrevious, longPrevious], 2, { startX: 800, speed: 220 }, 2000, 24), -1);
});

test('motion rejects zero and invalid dimensions', () => {
    assert.equal(calculateDanmakuMotion({ overlayWidth: 0, commentWidth: 100, startTimeMs: 0 }), null);
    assert.equal(calculateDanmakuMotion({ overlayWidth: 100, commentWidth: -1, startTimeMs: 0 }), null);
    assert.equal(calculateDanmakuMotion({ overlayWidth: 100, commentWidth: 20, speed: Number.NaN, startTimeMs: 0 }), null);
});

test('normalization preserves source text and applies a grapheme-safe safety bound', () => {
    assert.equal(normalizeDanmakuMessage({ messageType: 'text', message: '   ' }), null);
    assert.equal(normalizeDanmakuMessage({ messageType: 'unknown', message: 'hello' }), null);
    assert.equal(normalizeDanmakuMessage({ messageType: 'text', message: 'x'.repeat(DANMAKU_MAX_MESSAGE_LENGTH + 1) }), null);
    assert.notEqual(normalizeDanmakuMessage({ messageType: 'text', message: '👩‍💻'.repeat(200) }), null);
    assert.deepEqual(normalizeDanmakuMessage({ id: 'a', authorName: 'Alice', messageType: 'text', message: ' hello ' }), {
        id: 'a', text: ' hello ', authorName: 'Alice', authorPhoto: '', authorRole: 'guest', timestampUsec: '', laneSpan: 1, messageRuns: [{ type: 'text', text: ' hello ' }]
    });
});

test('Unicode-safe metrics preserve text and use rendered width as horizontal authority', () => {
    const samples = [
        ['ASCII', 5], ['日本語', 3], ['ＡB１', 3], ['👩‍💻', 1], ['e\u0301', 1], ['✈️', 1]
    ];
    for (const [text, count] of samples) assert.equal(segmentGraphemes(text).length, count);
    const text = '  日本語👩‍💻e\u0301  ';
    const metrics = createRenderedTextMetrics(text, 812.5);
    assert.deepEqual(metrics, { text, graphemeCount: 9, renderedWidth: 812.5 });
    assert.equal(Object.isFrozen(metrics), true);
    assert.equal(createRenderedTextMetrics(text, 0), null);
});

test('continuous launch planning preserves order and state across response batches', () => {
    const first = planContinuousDanmakuLaunch([{ id: 'a', timestampUsec: '1000000' }, { id: 'b', timestampUsec: '1150000' }], 1000, 0);
    assert.deepEqual(first.plan.map((entry) => [entry.message.id, entry.notBeforeMs]), [['a', 1000], ['b', 1150]]);
    const second = planContinuousDanmakuLaunch([{ id: 'c', timestampUsec: '1300000' }, { id: 'd', timestampUsec: '1600000' }], 1020, first.nextLaunchAtMs, 40, 120, first.lastTimestampUsec);
    assert.deepEqual(second.plan.map((entry) => [entry.message.id, entry.notBeforeMs]), [['c', 1300], ['d', 1600]]);
});

test('continuous launch planning gives low-density arrivals immediate deterministic launch', () => {
    const plan = planContinuousDanmakuLaunch([{ id: 'one' }], 5000, 1100);
    assert.equal(plan.plan[0].notBeforeMs, 5000);
    assert.equal(plan.nextLaunchAtMs, 5000);
    assert.deepEqual(planContinuousDanmakuLaunch(null, 10), { plan: [], nextLaunchAtMs: 10 });
});

test('high-density launch planning remains bounded and evenly cadenced', () => {
    const messages = Array.from({ length: 100 }, (_, index) => ({ id: String(index) }));
    const cadence = calculateDanmakuLaunchCadence(DANMAKU_MAX_PENDING_COMMENTS);
    const result = planContinuousDanmakuLaunch(messages, 2000, 0, DANMAKU_MAX_PENDING_COMMENTS, cadence);
    assert.equal(result.plan.length, DANMAKU_MAX_PENDING_COMMENTS);
    assert.equal(result.plan.every((entry, index) => index === 0 || entry.notBeforeMs - result.plan[index - 1].notBeforeMs === 100), true);
    assert.equal(new Set(result.plan.map((entry) => entry.notBeforeMs)).size, result.plan.length);
    assert.equal(result.plan.at(-1).notBeforeMs - result.plan[0].notBeforeMs <= DANMAKU_MAX_BATCH_SPREAD_MS * 6, true);
    assert.equal(calculateDanmakuLaunchCadence(2), DANMAKU_DEFAULT_LAUNCH_CADENCE_MS);
    assert.equal(calculateDanmakuLaunchCadence(150), DANMAKU_MIN_LAUNCH_CADENCE_MS);
});

test('timestamp visual gaps are deterministic and bounded', () => {
    assert.equal(calculateTimestampVisualGap('1000000', '1250000'), 250);
    assert.equal(calculateTimestampVisualGap('1000000', '1001000'), 100);
    assert.equal(calculateTimestampVisualGap('1000000', '9000000'), 450);
    for (const current of ['', 'invalid', '999999', '1000000']) {
        assert.equal(calculateTimestampVisualGap('1000000', current), DANMAKU_DEFAULT_LAUNCH_CADENCE_MS);
    }
});

test('long comment duration compensation is bounded by rendered width and video width', () => {
    assert.equal(calculateCompensatedDanmakuDuration(800, 100), 8000);
    assert.equal(calculateCompensatedDanmakuDuration(800, 500), 7520);
    assert.equal(calculateCompensatedDanmakuDuration(800, 1000), 6720);
    assert.equal(calculateCompensatedDanmakuDuration(800, 5000), 6400);
    assert.equal(calculateCompensatedDanmakuDuration(0, 100), null);
    const duration = calculateCompensatedDanmakuDuration(800, 1000);
    const speed = calculateDanmakuSpeed({ overlayWidth: 800, commentWidth: 1000, targetDurationMs: duration });
    assert.equal(speed, Math.min(240, 1800 / (duration / 1000)));
});

test('Replay playback-rate factor scales wall-clock duration while Live baseline stays unchanged', () => {
    assert.equal(calculateReplayPlaybackRateFactor(0.5), 2);
    assert.equal(calculateReplayPlaybackRateFactor(1), 1);
    assert.equal(calculateReplayPlaybackRateFactor(2), 0.5);
    assert.equal(calculateReplayPlaybackRateFactor(1.25), 0.8);
    assert.equal(calculateReplayPlaybackRateFactor(0), null);
    assert.equal(calculateReplayPlaybackRateFactor(Number.NaN), null);
    assert.equal(calculateCompensatedDanmakuDuration(800, 100), 8000);
});

test('special card color alpha is bounded and invalid colors fail closed', () => {
    assert.equal(withCssColorAlpha('rgba(17, 34, 51, 1)', 0.8), 'rgba(17, 34, 51, 0.8)');
    assert.equal(withCssColorAlpha('rgb(1, 2, 3)', 0.75), 'rgba(1, 2, 3, 0.75)');
    assert.equal(withCssColorAlpha('rgba(999, 2, 3, 1)', 0.8), '');
    assert.equal(withCssColorAlpha('red', 0.8), '');
});

test('rich text uses sharp strokes and special cards keep opaque white flexible headers', () => {
    assert.doesNotMatch(runtimeSource, /text-shadow\s*:/);
    assert.match(runtimeSource, /liveflow-danmaku\[data-author-role="guest"\][^}]*-webkit-text-stroke:\s*1\.4px #101010;[^}]*paint-order:\s*stroke fill/);
    assert.match(runtimeSource, /liveflow-danmaku\.liveflow-danmaku-special[^}]*-webkit-text-stroke:\s*\.8px rgba\(0,0,0,\.85\);[^}]*paint-order:\s*stroke fill/);
    assert.match(runtimeSource, /liveflow-danmaku\[data-author-role="member"\][^}]*-webkit-text-stroke:\s*1\.1px #0b2011/);
    assert.match(runtimeSource, /liveflow-danmaku\[data-author-role="moderator"\][^}]*-webkit-text-stroke:\s*1\.1px #0e2338/);
    assert.match(runtimeSource, /liveflow-danmaku\[data-author-role="owner"\][^}]*-webkit-text-stroke:\s*1\.1px #302709/);
    assert.match(runtimeSource, /\.liveflow-danmaku img \{ -webkit-text-stroke: 0/);
    assert.match(runtimeSource, /withCssColorAlpha\(backgroundColor, 0\.8\)/);
    assert.match(runtimeSource, /node\.style\.color = '#FFFFFF'/);
    assert.match(runtimeSource, /liveflow-danmaku-amount \{ flex: 0 0 auto; white-space: nowrap/);
    assert.doesNotMatch(runtimeSource, /liveflow-danmaku-amount[^}]*text-overflow:\s*ellipsis/);
    assert.match(runtimeSource, /liveflow-danmaku-special \.liveflow-danmaku-author[^}]*overflow: visible[^}]*text-overflow: clip[^}]*white-space: nowrap/);
    assert.match(runtimeSource, /const renderedRect = space\.toLocal\(node\.getBoundingClientRect\(\)\)[^]*?createRenderedTextMetrics\(normalized\.text, renderedRect\.width\)[^]*?const commentWidth = metrics\?\.renderedWidth[^]*?calculateCompensatedDanmakuDuration\(surfaceRect\.width, commentWidth\)/);
});

test('runtime smoothing uses one-shot Phase 3 pacing without response-boundary reset or burst credit', () => {
    assert.match(runtimeSource, /runtime\.enqueue\(/);
    assert.doesNotMatch(runtimeSource, /rendererNextLaunchAtMs|planContinuousDanmakuLaunch\s*\(|drainRendererQueue/);
    assert.match(schedulerStateSource, /if \(wasEmpty && state === STATES\.IDLE\) arm\(0\)/);
    assert.match(schedulerStateSource, /launched: 1/);
    assert.doesNotMatch(schedulerStateSource, /credit\s*\+=|launchAllowance/);
});

test('rich text normalization validates avatar URLs and role fallback', () => {
    const normalized = normalizeDanmakuMessage({
        id: 'rich', authorName: 'Alice', authorPhoto: 'https://example.com/avatar.png', authorRole: 'unknown',
        messageType: 'text', message: 'hello', messageRuns: [{ type: 'text', text: 'he' }, { type: 'image', url: 'javascript:bad' }, { type: 'text', text: 'llo' }]
    });
    assert.equal(normalized.authorPhoto, 'https://example.com/avatar.png');
    assert.equal(normalized.authorRole, 'guest');
    assert.deepEqual(normalized.messageRuns, [{ type: 'text', text: 'he' }, { type: 'text', text: 'llo' }]);
    assert.equal(normalizeImageUrl('javascript:alert(1)'), '');
    assert.equal(normalizeImageUrl('not a url'), '');
});

test('v1 semantic classes remain displayable regardless of legacy visibility flags', () => {
    assert.equal(isMessageVisibleForSettings({ messageType: 'text', authorRole: 'guest' }, { showGuest: true }), true);
    assert.equal(isMessageVisibleForSettings({ messageType: 'text', authorRole: 'guest' }, { showGuest: false }), true);
    assert.equal(isMessageVisibleForSettings({ messageType: 'text', authorRole: 'unknown' }, { showGuest: false }), true);
    assert.equal(isMessageVisibleForSettings({ messageType: 'unknown' }, {}), false);
});

test('avatar preference controls validated avatar rendering', () => {
    const message = { authorPhoto: 'https://example.com/avatar.png' };
    assert.equal(shouldRenderAvatar(message, { showAvatars: true }), true);
    assert.equal(shouldRenderAvatar(message, { showAvatars: false }), false);
    assert.equal(shouldRenderAvatar({ authorPhoto: 'javascript:bad' }, { showAvatars: true }), false);
    assert.equal(shouldRenderAvatar({}, { showAvatars: true }), false);
});

test('emoji image setting switches validated image runs to safe alt text immediately', () => {
    const message = { messageRuns: [
        { type: 'text', text: 'a' },
        { type: 'image', url: 'https://example.com/emoji.png', alt: ':wave:', isCustomEmoji: true },
        { type: 'image', url: 'javascript:bad', alt: 'bad' }
    ] };
    assert.deepEqual(getRenderableMessageRuns(message, { emojiImages: true }), [
        { type: 'text', text: 'a' },
        { type: 'image', url: 'https://example.com/emoji.png', alt: ':wave:', isCustomEmoji: true }
    ]);
    assert.deepEqual(getRenderableMessageRuns(message, { emojiImages: false }), [
        { type: 'text', text: 'a' }, { type: 'text', text: ':wave:' }
    ]);
    assert.notEqual(normalizeDanmakuMessage({ messageType: 'text', message: '', messageRuns: [{ type: 'image', url: 'https://example.com/only.png', alt: '' }] }), null);
});

test('SPECIAL remains displayable regardless of legacy visibility flags', () => {
    assert.equal(isMessageVisibleForSettings({ messageType: 'superChat' }, { showSuperChat: true }), true);
    assert.equal(isMessageVisibleForSettings({ messageType: 'superChat' }, { showSuperChat: false }), true);
    assert.equal(isMessageVisibleForSettings({ messageType: 'superSticker' }, { showSuperSticker: true }), true);
    assert.equal(isMessageVisibleForSettings({ messageType: 'superSticker' }, { showSuperSticker: false }), true);
});

test('legacy false values do not change the displayable activity shape', () => {
    const messages = [
        { messageType: 'text', authorRole: 'guest' },
        { messageType: 'text', authorRole: 'member' },
        { messageType: 'superChat' },
        { messageType: 'superSticker' }
    ];
    const legacyFalse = { showGuest: false, showMember: false, showSuperChat: false, showSuperSticker: false };
    assert.equal(messages.filter((message) => isMessageVisibleForSettings(message, legacyFalse)).length, messages.length);
});

test('special messages normalize observed fields and malformed colors fall back safely', () => {
    const normalized = normalizeDanmakuMessage({
        id: 'paid', messageType: 'superChat', message: 'hello', authorName: 'Alice', purchaseAmountText: '$5',
        colors: { bodyBackgroundColor: 0xff112233, bodyTextColor: 'unsafe' },
        messageRuns: [{ type: 'text', text: 'hello' }]
    });
    assert.equal(normalized.messageType, 'superChat');
    assert.equal(normalized.purchaseAmountText, '$5');
    assert.deepEqual(normalized.colors, { bodyBackgroundColor: 'rgba(17, 34, 51, 1)' });
    assert.equal(normalizeYouTubeColor(Number.NaN), '');
    assert.equal(normalizeYouTubeColor('4278190080'), '');
    assert.equal(normalizeYouTubeColor(0x00112233), '');
    assert.equal(normalizeDanmakuMessage({ messageType: 'superSticker', message: '', purchaseAmountText: '', sticker: { url: 'javascript:bad' } }), null);
});

test('active hard limit drops new comments without disturbing existing comments', () => {
    const message = { messageType: 'text', message: 'hello' };
    assert.equal(canRenderDanmaku(message, DANMAKU_MAX_ACTIVE_COMMENTS - 1), true);
    assert.equal(canRenderDanmaku(message, DANMAKU_MAX_ACTIVE_COMMENTS), false);
});

test('playback gating accepts only a playing and ready video', () => {
    assert.equal(isPlaybackEligible({ paused: false, ended: false, readyState: MIN_PLAYABLE_READY_STATE }), true);
    assert.equal(isPlaybackEligible({ paused: true, ended: false, readyState: 4 }), false);
    assert.equal(isPlaybackEligible({ paused: false, ended: true, readyState: 4 }), false);
    assert.equal(isPlaybackEligible(null), false);
    assert.equal(isPlaybackEligible({ paused: false, ended: false, readyState: 1 }), false);
    assert.equal(isPlaybackEligible({ paused: false, ended: false, readyState: Number.NaN }), false);
});

test('video surface matches video when player and video have equal rects', () => {
    const rect = { left: 10, top: 20, width: 800, height: 450 };
    assert.deepEqual(calculateVideoSurfaceRect(rect, rect), { left: 0, top: 0, width: 800, height: 450 });
});

test('video surface excludes landscape pillarbox regions', () => {
    assert.deepEqual(calculateVideoSurfaceRect(
        { left: 0, top: 0, width: 1000, height: 500 },
        { left: 100, top: 0, width: 800, height: 500 }
    ), { left: 100, top: 0, width: 800, height: 500 });
});

test('video surface excludes letterbox regions and preserves offsets', () => {
    assert.deepEqual(calculateVideoSurfaceRect(
        { left: 20, top: 30, width: 800, height: 600 },
        { left: 20, top: 105, width: 800, height: 450 }
    ), { left: 0, top: 75, width: 800, height: 450 });
    assert.deepEqual(calculateVideoSurfaceRect(
        { left: 50, top: 60, width: 900, height: 600 },
        { left: 150, top: 110, width: 700, height: 400 }
    ), { left: 100, top: 50, width: 700, height: 400 });
});

test('video surface rejects missing, invalid, zero, and non-overlapping rects', () => {
    const player = { left: 0, top: 0, width: 800, height: 450 };
    assert.equal(calculateVideoSurfaceRect(player, null), null);
    assert.equal(calculateVideoSurfaceRect(player, { left: 0, top: 0, width: 0, height: 450 }), null);
    assert.equal(calculateVideoSurfaceRect(player, { left: 0, top: 0, width: Number.NaN, height: 450 }), null);
    assert.equal(calculateVideoSurfaceRect(player, { left: 900, top: 0, width: 100, height: 100 }), null);
});

test('new geometry can be calculated independently after resize', () => {
    const wide = calculateDanmakuMotion({ overlayWidth: 1000, commentWidth: 100, startTimeMs: 0 });
    const narrow = calculateDanmakuMotion({ overlayWidth: 400, commentWidth: 100, startTimeMs: 0 });
    assert.ok(wide.durationMs > narrow.durationMs);
    assert.equal(wide.laneAvailableAtMs, narrow.laneAvailableAtMs);
});

test('renderer generation rejects stale timers across repeated transitions', () => {
    const firstVideo = {};
    const secondVideo = {};
    assert.equal(isRendererTargetCurrent({
        scheduledGeneration: 1,
        currentGeneration: 2,
        scheduledVideo: firstVideo,
        currentVideo: secondVideo,
        currentPlayerOwnsVideo: true
    }), false);
    assert.equal(isRendererTargetCurrent({
        scheduledGeneration: 1,
        currentGeneration: 3,
        scheduledVideo: firstVideo,
        currentVideo: secondVideo,
        currentPlayerOwnsVideo: true
    }), false);
});

test('renderer target accepts only the same current main video', () => {
    const currentVideo = {};
    assert.equal(isRendererTargetCurrent({
        scheduledGeneration: 4,
        currentGeneration: 4,
        scheduledVideo: currentVideo,
        currentVideo,
        currentPlayerOwnsVideo: true
    }), true);
    assert.equal(isRendererTargetCurrent({
        scheduledGeneration: 4,
        currentGeneration: 4,
        scheduledVideo: {},
        currentVideo,
        currentPlayerOwnsVideo: true
    }), false);
    assert.equal(isRendererTargetCurrent({
        scheduledGeneration: 4,
        currentGeneration: 4,
        scheduledVideo: currentVideo,
        currentVideo,
        currentPlayerOwnsVideo: false
    }), false);
});

test('main-player lookup is scoped to the current watch root and rejects MiniPlayer', () => {
    assert.match(runtimeSource, /watchRoot\?\.querySelector\(PLAYER_SELECTORS\.player\)/);
    assert.match(runtimeSource, /player\.closest\(PLAYER_SELECTORS\.miniPlayerAncestor\)/);
    assert.match(runtimeSource, /player\.classList\.contains\('ytp-player-minimized'\)/);
    assert.doesNotMatch(runtimeSource, /document\.querySelector\('#movie_player'\)/);
});

test('renderer queue is bounded with one timer and cancelled during teardown and SPA cleanup', () => {
    assert.equal(DANMAKU_MAX_RENDER_QUEUE, 150);
    assert.match(runtimeSource, /maxPendingCount: overlayCore\.DANMAKU_MAX_RENDER_QUEUE/);
    assert.match(schedulerRuntimeSource, /queue\.enforceHardCount\(config\.maxPendingCount\)/);
    assert.match(schedulerStateSource, /let timerHandle = null/);
    assert.match(schedulerStateSource, /cancelOneShot\(timerHandle\)/);
    assert.match(schedulerRuntimeSource, /queue\.enforceHardCount\(0\)/);
    assert.match(runtimeSource, /function resetPageState\(\)[^]*?cleanupOverlay\(\)/);
});

test('quarter-width rule and variable-speed collision safety determine lane release', () => {
    assert.equal(DANMAKU_ENTRY_CLEAR_FRACTION, 0.25);
    const previous = previousLaneState();
    const sameSpeed = { startX: 800, speed: 120 };
    assert.equal(calculateLaneSafeAtMs(previous, sameSpeed, 800, 3000), 3334);
    assert.deepEqual(findNextLaneAvailability([previous], 1, sameSpeed, 800, 3333), { lane: -1, nextSafeAtMs: 3334 });
    assert.equal(findNextLaneAvailability([previous], 1, sameSpeed, 800, 3334).lane, 0);
    const faster = { startX: 800, speed: 200 };
    const waiting = findNextLaneAvailability([previous], 1, faster, 800, 4000);
    assert.equal(waiting.lane, -1);
    assert.ok(waiting.nextSafeAtMs > 4000);
    assert.equal(findNextLaneAvailability([previous], 1, faster, 800, waiting.nextSafeAtMs).lane, 0);
});

test('empty lane is immediately available and invalid lane data fails closed', () => {
    assert.deepEqual(findNextLaneAvailability([null], 1, { startX: 800, speed: 120 }, 800, 1000), { lane: 0, nextSafeAtMs: 1000 });
    assert.equal(calculateLaneSafeAtMs({ startTimeMs: 0 }, { startX: 800, speed: 120 }, 800, 1000), null);
});

test('repeated bounded launch-exit cycles release every lane reservation without growth', () => {
    const laneStates = Array.from({ length: 9 }, () => null);
    const active = new Set();
    for (let sequence = 0; sequence < 500; sequence += 1) {
        const token = Object.freeze({ sequence });
        assert.equal(reserveLaneSpan(laneStates, sequence % laneStates.length, 1, { token }), true);
        active.add(token);
        assert.equal(releaseLaneReservation(laneStates, token), 1);
        active.delete(token);
    }
    assert.equal(active.size, 0);
    assert.equal(laneStates.every((lane) => lane === null), true);
});

test('launch freezes measured footprint and velocity without per-frame remeasurement', () => {
    assert.match(runtimeSource, /visualFootprint: Object\.freeze\(\{ width: commentWidth, height: renderedRect\.height/);
    assert.match(runtimeSource, /trajectory: Object\.freeze\([^]*?width: commentWidth[^]*?velocity: speed/);
    assert.match(runtimeSource, /duration: motion\.durationMs/);
    assert.doesNotMatch(runtimeSource, /requestAnimationFrame[^]*getBoundingClientRect/);
});

test('Native Chat visibility transitions do not disable or clean an enabled renderer', () => {
    const chatOpened = getDisplayStateTransition(
        { userEnabled: true, nativeChatVisible: false },
        { nativeChatVisible: true }
    );
    assert.deepEqual(chatOpened, { userEnabled: true, nativeChatVisible: true, effectiveActive: true, cleanupRequired: false });

    const chatClosed = getDisplayStateTransition(chatOpened, { nativeChatVisible: false });
    assert.deepEqual(chatClosed, { userEnabled: true, nativeChatVisible: false, effectiveActive: true, cleanupRequired: false });

    const userDisabled = getDisplayStateTransition(chatClosed, { userEnabled: false });
    assert.deepEqual(userDisabled, { userEnabled: false, nativeChatVisible: false, effectiveActive: false, cleanupRequired: true });

    const userEnabled = getDisplayStateTransition(userDisabled, { userEnabled: true });
    assert.deepEqual(userEnabled, { userEnabled: true, nativeChatVisible: false, effectiveActive: true, cleanupRequired: false });
});

test('Native Chat linkage remains presentation-only and never starts or stops acquisition', () => {
    const action = runtimeSource.match(/function applyDisplayAction\(action\) \{[^]*?\n    \}/)?.[0] || '';
    assert.doesNotMatch(action, /requestReadOnce|STOP_READ_LOOP_TYPE|RESUME_READ_LOOP_TYPE|acceptingReadResults|currentPageRevision/);
});

test('closing Native Chat auto-enables LiveFlow only on a known open-to-closed edge', () => {
    const settings = { autoEnableLiveFlowWhenNativeChatClosed: true, autoOpenNativeChatWhenLiveFlowDisabled: true };
    const closed = reduceDisplayState(
        { userEnabled: false, nativeChatVisible: true, nativeChatKnown: true },
        { type: 'native-chat-visibility', value: false },
        settings
    );
    assert.equal(closed.userEnabled, true);
    assert.equal(closed.effectiveActive, true);

    const alreadyEnabled = reduceDisplayState(
        { userEnabled: true, nativeChatVisible: true, nativeChatKnown: true },
        { type: 'native-chat-visibility', value: false },
        settings
    );
    assert.equal(alreadyEnabled.userEnabled, true);
    assert.equal(alreadyEnabled.cleanupRequired, false);

    const initialClosed = reduceDisplayState(
        { userEnabled: false, nativeChatVisible: true, nativeChatKnown: false },
        { type: 'native-chat-visibility', value: false },
        settings
    );
    assert.equal(initialClosed.userEnabled, false);
});

test('disabling LiveFlow requests Native Chat open only for a known closed Chat', () => {
    const settings = { autoEnableLiveFlowWhenNativeChatClosed: true, autoOpenNativeChatWhenLiveFlowDisabled: true };
    const closed = reduceDisplayState(
        { userEnabled: true, nativeChatVisible: false, nativeChatKnown: true },
        { type: 'set-user-enabled', value: false },
        settings
    );
    assert.equal(closed.requestNativeChatOpen, true);
    assert.equal(closed.cleanupRequired, true);

    const open = reduceDisplayState(
        { userEnabled: true, nativeChatVisible: true, nativeChatKnown: true },
        { type: 'set-user-enabled', value: false },
        settings
    );
    assert.equal(open.requestNativeChatOpen, false);

    const repeated = reduceDisplayState(closed, { type: 'set-user-enabled', value: false }, settings);
    assert.equal(repeated.requestNativeChatOpen, false);
    assert.equal(repeated.changed, false);
});

test('disabled linkage settings never change the opposite state', () => {
    const disabled = { autoEnableLiveFlowWhenNativeChatClosed: false, autoOpenNativeChatWhenLiveFlowDisabled: false };
    const closed = reduceDisplayState(
        { userEnabled: false, nativeChatVisible: true, nativeChatKnown: true },
        { type: 'native-chat-visibility', value: false },
        disabled
    );
    assert.equal(closed.userEnabled, false);
    const turnedOff = reduceDisplayState(
        { userEnabled: true, nativeChatVisible: false, nativeChatKnown: true },
        { type: 'set-user-enabled', value: false },
        disabled
    );
    assert.equal(turnedOff.requestNativeChatOpen, false);
});

test('Native Chat visibility handles visible, hidden, collapsed, and missing ownership states', () => {
    const visible = { belongsToCurrentWatchRoot: true, hiddenAttribute: false, collapsed: false, display: 'block', visibility: 'visible', width: 400, height: 300 };
    assert.equal(isNativeChatFrameVisible(visible), true);
    assert.equal(isNativeChatFrameVisible({ ...visible, hiddenAttribute: true }), false);
    assert.equal(isNativeChatFrameVisible({ ...visible, display: 'none' }), false);
    assert.equal(isNativeChatFrameVisible({ ...visible, visibility: 'hidden' }), false);
    assert.equal(isNativeChatFrameVisible({ ...visible, collapsed: true }), false);
    assert.equal(isNativeChatFrameVisible({ ...visible, width: 0 }), false);
    assert.equal(isNativeChatFrameVisible({ ...visible, height: 0 }), false);
    assert.equal(isNativeChatFrameVisible({ ...visible, belongsToCurrentWatchRoot: false }), false);
});

test('unknown frame geometry fails safe while a missing frame is treated as not visible', () => {
    assert.equal(isNativeChatFrameVisible({
        belongsToCurrentWatchRoot: true,
        hiddenAttribute: false,
        collapsed: false,
        display: 'block',
        visibility: 'visible'
    }), true);
    assert.match(runtimeSource, /if \(!frame\) return false;/);
    assert.match(runtimeSource, /catch \(error\) \{\s*return true;/);
});

test('Native Chat open button is usable only when visible, enabled, and owned by current watch root', () => {
    const usable = { belongsToCurrentWatchRoot: true, associatedWithNativeChat: true, disabled: false, ariaDisabled: 'false', display: 'block', visibility: 'visible', width: 100, height: 32 };
    assert.equal(isNativeChatOpenButtonUsable(usable), true);
    assert.equal(isNativeChatOpenButtonUsable({ ...usable, belongsToCurrentWatchRoot: false }), false);
    assert.equal(isNativeChatOpenButtonUsable({ ...usable, disabled: true }), false);
    assert.equal(isNativeChatOpenButtonUsable({ ...usable, display: 'none' }), false);
    assert.equal(isNativeChatOpenButtonUsable({ ...usable, width: 0 }), false);
    const first = {};
    const second = {};
    assert.equal(selectFirstUsableNativeChatButton([
        { element: first, ...usable, disabled: true },
        { element: second, ...usable }
    ]), second);
    assert.equal(selectFirstUsableNativeChatButton([{ element: first, ...usable, width: 0 }]), null);
    assert.equal(getNativeChatOpenCandidateRejectionReason(usable), 'none');
    assert.equal(getNativeChatOpenCandidateRejectionReason({ ...usable, associatedWithNativeChat: false }), 'not-chat-associated');
    assert.equal(getNativeChatOpenCandidateRejectionReason({ ...usable, belongsToCurrentWatchRoot: false }), 'wrong-watch-ownership');
    assert.equal(getNativeChatOpenCandidateRejectionReason({ ...usable, disabled: true }), 'disabled');
    assert.equal(getNativeChatOpenCandidateRejectionReason({ ...usable, width: 0 }), 'zero-or-invalid-geometry');
});

test('unique Chat-owned zero-geometry reopen button is accepted without weakening general geometry safety', () => {
    const element = {};
    const qualified = {
        element,
        belongsToCurrentWatchRoot: true,
        associatedWithNativeChat: true,
        nativeChatClosed: true,
        insideChatContainer: true,
        insideLiveChatFrame: true,
        descendantOfShowHideButton: true,
        actualButton: true,
        hiddenAttribute: false,
        disabled: false,
        ariaDisabled: 'false',
        display: 'block',
        visibility: 'visible',
        width: 0,
        height: 0
    };
    assert.equal(isChatOwnedZeroGeometryReopenCandidate(qualified), true);
    assert.equal(getNativeChatOpenCandidateRejectionReason(qualified), 'none');
    assert.equal(selectFirstUsableNativeChatButton([qualified]), element);
    assert.equal(selectFirstUsableNativeChatButton([qualified, { ...qualified, element: {} }]), null);
    assert.equal(getNativeChatOpenCandidateRejectionReason({ ...qualified, hiddenAttribute: true }), 'hidden');
    assert.equal(getNativeChatOpenCandidateRejectionReason({ ...qualified, disabled: true }), 'disabled');
    assert.equal(getNativeChatOpenCandidateRejectionReason({ ...qualified, ariaDisabled: 'true' }), 'disabled');
    for (const field of ['nativeChatClosed', 'insideChatContainer', 'insideLiveChatFrame', 'descendantOfShowHideButton', 'actualButton']) {
        assert.equal(getNativeChatOpenCandidateRejectionReason({ ...qualified, [field]: false }), 'zero-or-invalid-geometry');
    }
});

test('positive-geometry Native Chat candidate remains preferred over zero-geometry exception', () => {
    const zeroElement = {};
    const positiveElement = {};
    const zero = {
        element: zeroElement,
        belongsToCurrentWatchRoot: true,
        associatedWithNativeChat: true,
        nativeChatClosed: true,
        insideChatContainer: true,
        insideLiveChatFrame: true,
        descendantOfShowHideButton: true,
        actualButton: true,
        hiddenAttribute: false,
        disabled: false,
        ariaDisabled: 'false',
        display: 'block',
        visibility: 'visible',
        width: 0,
        height: 0
    };
    const positive = { ...zero, element: positiveElement, width: 100, height: 32 };
    assert.equal(selectFirstUsableNativeChatButton([zero, positive]), positiveElement);
});

test('Native Chat reopen can use an existing scoped container control when the frame is absent', () => {
    assert.match(runtimeSource, /const frame = watchRoot\?\.querySelector\(PLAYER_SELECTORS\.nativeChat\) \|\| null;/);
    assert.match(runtimeSource, /const chatContainer = watchRoot\.querySelector\(PLAYER_SELECTORS\.nativeChatContainer\);/);
    assert.match(runtimeSource, /frame\?\.contains\(element\) \|\| chatContainer\?\.contains\(element\)/);
    assert.match(runtimeSource, /belongsToCurrentWatchRoot: watchRoot\.contains\(element\)/);
    assert.match(runtimeSource, /button\.click\(\)/);
    assert.equal((runtimeSource.match(/button\.click\(\)/g) || []).length, 1);
});

test('Native Chat open attempt is single-shot, observer-confirmed, and never retries', () => {
    assert.match(runtimeSource, /nativeChatVisible \|\| nativeChatOpenAttempt/);
    assert.match(runtimeSource, /nativeChatOpenAttempt = \{ generation: attemptGeneration, timerId \}/);
    assert.match(runtimeSource, /if \(nativeChatVisible && nativeChatOpenAttempt\) \{/);
    assert.doesNotMatch(runtimeSource, /tryOpenNativeChat\(\)[^]*?setTimeout[^]*?tryOpenNativeChat\(\)/);
});

test('management bar view reflects enabled state without controlling READ timing', () => {
    assert.deepEqual(getManagementBarViewModel({ userEnabled: true, readState: 'active' }), {
        enabled: true,
        statusShape: 'playing',
        toggleLabel: 'LiveFlow ON',
        togglePressed: true,
        readState: 'active'
    });
    assert.deepEqual(getManagementBarViewModel({ userEnabled: false, readState: 'active' }), {
        enabled: false,
        statusShape: 'stopped',
        toggleLabel: 'LiveFlow OFF',
        togglePressed: false,
        readState: 'active'
    });
    assert.equal(getManagementBarViewModel({ userEnabled: true, enabledLabel: '有効' }).toggleLabel, '有効');
    assert.equal(getManagementBarViewModel({ userEnabled: false, disabledLabel: 'Disabled' }).toggleLabel, 'Disabled');
});

test('ads are not eligible for main-content rendering and class transitions clear the runtime', () => {
    const playable = { paused: false, ended: false, readyState: MIN_PLAYABLE_READY_STATE };
    const player = { classList: { contains: (name) => name === 'ad-showing' } };
    assert.equal(isMainContentPlaybackEligible(player, playable), false);
    assert.equal(isMainContentPlaybackEligible({ classList: { contains: () => false } }, playable), true);
    assert.match(runtimeSource, /playbackContextObserver\.observe\(player, \{ attributes: true, attributeFilter: \['class'\] \}\)/);
    assert.match(runtimeSource, /if \(adActive === playbackContextWasAd\) return;[^]*?cleanupOverlay\(\)/);
});

test('SPECIAL body preserves full one-line text and measured two-line footprint', () => {
    assert.match(runtimeSource, /liveflow-danmaku-special \.liveflow-danmaku-message \{[^}]*overflow: visible;[^}]*text-overflow: clip;[^}]*white-space: nowrap/);
    assert.match(runtimeSource, /function applySpecialFit\([^]*computeSpecialSingleLineFit/);
    assert.match(runtimeSource, /message\.style\.fontSize = `\$\{fit\.bodyFontSize\}px`/);
    assert.match(runtimeSource, /commentHeight: renderedRect\.height/);
    assert.match(runtimeSource, /height: rect\.height/);
    assert.match(runtimeSource, /const laneSpan = 1;/);
    assert.match(runtimeSource, /commentHeight: renderedRect\.height/);
    assert.match(runtimeSource, /visualFootprint: Object\.freeze\(\{ width: commentWidth, height: renderedRect\.height, anchorLane: launchProof\.lane, logicalLaneSpan: 1 \}\)/);
    assert.match(runtimeSource, /trajectory: Object\.freeze\([^]*height: renderedRect\.height/);
    assert.match(runtimeSource, /liveflow-danmaku-special \.liveflow-danmaku-author \{[^}]*overflow: visible;[^}]*text-overflow: clip;[^}]*white-space: nowrap/);
    assert.doesNotMatch(runtimeSource, /liveflow-danmaku-special \.liveflow-danmaku-author \{[^}]*text-overflow: ellipsis/);
});

test('Normal comments preserve full natural-width one-line text without ellipsis', () => {
    assert.match(runtimeSource, /\.liveflow-danmaku \{[^}]*max-width: none;[^}]*white-space: nowrap/);
    assert.match(runtimeSource, /\.liveflow-danmaku-message \{[^}]*overflow: visible;[^}]*text-overflow: clip;[^}]*white-space: nowrap/);
    assert.doesNotMatch(runtimeSource, /\.liveflow-danmaku-message \{[^}]*text-overflow: ellipsis/);
});

test('DENSE and MAX_READABLE add bounded half-pitch anchors without changing displayed comments', () => {
    assert.match(runtimeSource, /generateDensityLaneCandidates\(\{/);
    assert.match(runtimeSource, /interleavedAnchorStride: phase5Tuning\.interleavedAnchorStride/);
    assert.match(runtimeSource, /rankDensityRescuePlacements\(/);
    assert.doesNotMatch(runtimeSource, /Math\.random/);
});

test('candidate generation is Geometry-owned and ranked after hard exclusions', () => {
    assert.match(runtimeSource, /const generated = geometryCore\.generateDensityLaneCandidates\(\{/);
    assert.match(runtimeSource, /const secondaryCandidates = decorate\(generated\.interleavedCandidates\)/);
    assert.match(runtimeSource, /rankDensityRescuePlacements\(\s*primaryCandidates, secondaryCandidates, expansionCandidates, activeComments, entry\.id, densityPolicy\.density/);
    assert.match(runtimeSource, /exclusionRegions: hardExclusions/);
});

test('captions enabled reserves the bottom two logical lanes before Density band selection', () => {
    assert.match(runtimeSource, /\.ytp-subtitles-button\[aria-pressed="true"\]/);
    assert.match(runtimeSource, /attributeFilter: \['class', 'style', 'hidden', 'aria-pressed'\]/);
    assert.match(runtimeSource, /reservedBottomLaneStart = captionsEnabled \? Math\.max\(0, laneCount - 2\) : laneCount/);
    assert.match(runtimeSource, /if \(reservedBottomLaneStart < laneCount\) hardExclusions\.push/);
});

test('lane availability deterministically selects the earliest currently safe lane', () => {
    const busy = previousLaneState();
    const next = { startX: 800, speed: 120 };
    assert.deepEqual(findNextLaneAvailability([busy, null, null], 3, next, 800, 1000), { lane: 1, nextSafeAtMs: 1000 });
    assert.deepEqual(findNextLaneAvailability([busy, busy], 2, next, 800, 1000), { lane: -1, nextSafeAtMs: 3334 });
});

test('message metadata keeps every renderer on one logical lane anchor', () => {
    assert.equal(getDanmakuLaneSpan({ messageType: 'text' }), 1);
    assert.equal(getDanmakuLaneSpan({ messageType: 'superChat' }), 1);
    assert.equal(getDanmakuLaneSpan({ messageType: 'superSticker' }), 1);
    assert.equal(getDanmakuLaneSpan({ messageType: 'futureSpecial', laneSpan: 2 }), 1);
    assert.equal(getDanmakuLaneSpan({ messageType: 'futureUnknown' }), 1);
});

test('two-lane selection requires a consecutive safe pair and handles narrow surfaces safely', () => {
    const next = { startX: 800, speed: 120 };
    const busy = previousLaneState();
    assert.deepEqual(findNextLaneSpanAvailability([null, null, busy], 3, next, 800, 1000, 2), { lane: 0, nextSafeAtMs: 1000 });
    assert.deepEqual(findNextLaneSpanAvailability([busy, null, null], 3, next, 800, 1000, 2), { lane: 1, nextSafeAtMs: 1000 });
    assert.deepEqual(findNextLaneSpanAvailability([null, busy, null], 3, next, 800, 1000, 2), { lane: -1, nextSafeAtMs: 3334 });
    assert.deepEqual(findNextLaneSpanAvailability([null], 1, next, 800, 1000, 2), { lane: -1, nextSafeAtMs: null });
});

test('two-lane reservation shares one token and releases only matching reservations', () => {
    const token = Symbol('special');
    const replacement = Symbol('replacement');
    const lanes = [null, null, null];
    const reservation = { token, speed: 120 };
    assert.equal(reserveLaneSpan(lanes, 1, 2, reservation), true);
    assert.equal(lanes[1], reservation);
    assert.equal(lanes[2], reservation);
    assert.equal(findNextLaneSpanAvailability(lanes, 3, { startX: 800, speed: 120 }, 800, 1000, 2).lane, -1);
    lanes[2] = { token: replacement };
    assert.equal(releaseLaneReservation(lanes, token), 1);
    assert.equal(lanes[1], null);
    assert.equal(lanes[2].token, replacement);
    assert.equal(reserveLaneSpan(lanes, 2, 2, reservation), false);
});

test('management placement identifies narrow stacked Chat without viewport classification', () => {
    const player = { left: 0, top: 0, width: 400, height: 225 };
    assert.equal(isChatStackedBelowPlayer(player, { left: 0, top: 225, width: 400, height: 300 }), true);
    assert.equal(isChatStackedBelowPlayer(player, { left: 400, top: 0, width: 300, height: 400 }), false);
    assert.equal(isChatStackedBelowPlayer(player, { left: 0, top: 225, width: 0, height: 300 }), false);
});

test('LiveFlow-owned bar and danmaku mutations are not management placement signals', () => {
    const classifierStart = runtimeSource.indexOf('function nodeAffectsManagementPlacement');
    const classifierEnd = runtimeSource.indexOf('function observeNativeChat', classifierStart);
    const classifierSource = runtimeSource.slice(classifierStart, classifierEnd);
    const observerStart = runtimeSource.indexOf('function observeNativeChat');
    const observerEnd = runtimeSource.indexOf('function disconnectNativeChatObserver', observerStart);
    const observerSource = runtimeSource.slice(observerStart, observerEnd);
    assert.match(classifierSource, /PLAYER_SELECTORS\.player/);
    assert.match(classifierSource, /PLAYER_SELECTORS\.video/);
    assert.match(classifierSource, /PLAYER_SELECTORS\.nativeChat/);
    assert.match(classifierSource, /PLAYER_SELECTORS\.belowPlayer/);
    assert.doesNotMatch(classifierSource, /MANAGEMENT_BAR_ID|liveflow-overlay-root|liveflow-danmaku/);
    assert.doesNotMatch(observerSource, /if \(nativeChatChanged\) scheduleManagementBarAttachment/);
    assert.doesNotMatch(observerSource, /cleanupOverlay|rendererGeneration|requestReadOnce/);
});
