// The colors here are made up from a fixed list. Whether YouTube answers with these pairs today is not shown by any of these tests.
const test = require('node:test');
const assert = require('node:assert/strict');
const pending = require('../src/pending-selection.js');
const core = require('../src/chat-read-core.js');
const overlayCore = require('../src/overlay-core.js');
const geometry = require('../src/geometry-adapter.js');
const { createSchedulerRuntime } = require('../src/scheduler-runtime.js');
const { createContentHandoff } = require('../src/youtube-chat.js');
const { COLORS, colorsOf, makeComments, run } = require('./fixtures/role-launch-order.js');

const OPTIONS = { scanDepth: 5, cohortMaximumItems: 5, cohortMaximumSpan: 800 };
const TEXT = 'liveChatTextMessageRenderer', PAID = 'liveChatPaidMessageRenderer', STICKER = 'liveChatPaidStickerRenderer';
const RED = 0, PINK = 1, YELLOW = 3, BLUE = 6;
const item = (id, colors, { at = 100, type = PAID, role = 'guest', pendingOwner } = {}) => pending.createPendingItem({ id, enqueuedAt: at, rendererType: type,
    payload: { message: { authorRole: role, colors }, pendingOwner }, footprint: { width: 520, height: 68 } });
const paid = (id, color, more) => item(id, colorsOf(color), more);
const text = (id, role = 'guest') => item(id, {}, { type: TEXT, role });
function queueOf(...items) {
    const queue = pending.createPendingQueue();
    for (const one of items) assert.equal(queue.enqueue(one), true);
    return queue;
}
const choose = (queue, isSafe = () => true, more = {}) => queue.evaluate({ ...OPTIONS, policy: pending.createSpecialPreferencePolicy(), isSafe, ...more });
function launch(queue, ...rest) {
    const chosen = choose(queue, ...rest);
    assert.equal(queue.confirmSuccessfulLaunch(chosen.token), true);
    return chosen.item.id;
}

test('all 49 pairs of the seven colors: only the higher one behind the lower one goes ahead', () => {
    let ahead = 0;
    COLORS.forEach(([first], a) => COLORS.forEach(([second], b) => {
        const chosen = choose(queueOf(paid('first', a), paid('second', b))).item.id;
        assert.equal(chosen, b < a ? 'second' : 'first', `${first}, then ${second}`);
        if (chosen === 'second') ahead++;
    }));
    assert.equal(ahead, 21);
});

test('unknown, missing, odd and mixed colors keep the usual order, in both places', () => {
    const [, body, header] = COLORS[RED], low = COLORS[BLUE];
    const odd = { 'no colors': undefined, 'null': null, empty: {}, 'body only': { bodyBackgroundColor: body }, 'header only': { headerBackgroundColor: header },
        'two known colors that do not belong together': { bodyBackgroundColor: body, headerBackgroundColor: low[2] },
        'swapped': { bodyBackgroundColor: header, headerBackgroundColor: body }, 'one step beside': { bodyBackgroundColor: body + 1, headerBackgroundColor: header },
        'half transparent': { bodyBackgroundColor: body - 0x7F000000, headerBackgroundColor: header - 0x7F000000 },
        'without alpha': { bodyBackgroundColor: body - 0xFF000000, headerBackgroundColor: header - 0xFF000000 },
        'signed': { bodyBackgroundColor: body | 0, headerBackgroundColor: header | 0 }, 'above 32 bit': { bodyBackgroundColor: body + 2 ** 32, headerBackgroundColor: header + 2 ** 32 },
        'body as text': { bodyBackgroundColor: String(body), headerBackgroundColor: header }, 'header as text': { bodyBackgroundColor: body, headerBackgroundColor: String(header) },
        'text': { bodyBackgroundColor: String(body), headerBackgroundColor: String(header) }, 'css': { bodyBackgroundColor: '#e62117', headerBackgroundColor: '#d00000' },
        'fraction': { bodyBackgroundColor: body + .25, headerBackgroundColor: header }, 'not a number': { bodyBackgroundColor: NaN, headerBackgroundColor: NaN },
        'objects': { bodyBackgroundColor: { valueOf: () => body }, headerBackgroundColor: { valueOf: () => header } },
        'other fields': { backgroundColor: body, moneyChipBackgroundColor: header } };
    for (const [name, colors] of Object.entries(odd)) {
        assert.equal(choose(queueOf(paid('blue', BLUE), item('odd', colors))).item.id, 'blue', `${name}, second`);
        assert.equal(choose(queueOf(item('odd', colors), paid('red', RED))).item.id, 'odd', `${name}, first`);
    }
    assert.equal(choose(queueOf(pending.createPendingItem({ id: 'bare', enqueuedAt: 100, rendererType: PAID, footprint: {} }), paid('red', RED))).item.id, 'bare');
});

test('a Super Sticker is never compared, and nobody looks past it', () => {
    const sticker = paid('sticker', RED, { type: STICKER });
    assert.equal(choose(queueOf(paid('blue', BLUE), sticker)).item.id, 'blue');
    assert.equal(choose(queueOf(paid('sticker', BLUE, { type: STICKER }), paid('red', RED))).item.id, 'sticker');
    assert.equal(choose(queueOf(paid('blue', BLUE), paid('sticker', BLUE, { type: STICKER }), paid('red', RED))).item.id, 'blue', 'not the third one');
});

test('only the first two safe paid ones of the usual scan are compared', () => {
    assert.equal(choose(queueOf(paid('blue', BLUE), paid('blue-2', BLUE), paid('red', RED))).item.id, 'blue');
    assert.equal(choose(queueOf(paid('blue', BLUE), paid('yellow', YELLOW), paid('red', RED))).item.id, 'yellow', 'the second, not the highest');
    const queue = () => queueOf(paid('blocked', BLUE), paid('yellow', YELLOW), paid('red', RED));
    assert.equal(choose(queue(), one => one.id !== 'blocked').item.id, 'red');
    assert.equal(choose(queue(), one => one.id !== 'yellow').item.id, 'red', 'the unsafe one between them does not count');
    assert.equal(choose(queueOf(text('a'), paid('blue', BLUE), text('b', 'member'), paid('red', RED))).item.id, 'red', 'ordinary comments between them do not count');
    assert.equal(choose(queueOf(text('a'), text('b', 'member'), paid('blue', BLUE))).item.id, 'blue', 'any paid one still goes before ordinary ones');
    assert.equal(choose(queueOf(paid('blue', BLUE), text('owner', 'owner'), paid('red', RED))).item.id, 'owner', 'the stream side goes before both');
});

test('the scan, its calls and what stays waiting are the same with and without colors', () => {
    for (let count = 1; count <= 31; count++) for (const every of [1, 2, 6]) for (const blocked of [0, 3]) {
        const seen = colored => {
            const calls = [], queue = queueOf(...Array.from({ length: count }, (_, i) => i % every ? text(i) : item(i, colored ? colorsOf(6 - i % 7) : {})));
            const chosen = choose(queue, one => { calls.push(one.id); return !blocked || one.id % blocked !== 0; });
            return { calls, inspected: chosen?.inspectedCount, kind: chosen?.item.semanticClass, left: queue.snapshot().map(one => one.id) };
        };
        assert.deepEqual(seen(true), seen(false), `${count} waiting`);
        assert.ok(seen(true).calls.length <= 10);
    }
});

test('the period of 800 ms and of five comments stays the limit', () => {
    assert.equal(choose(queueOf(paid('blue', BLUE), paid('red', RED, { at: 900 }))).item.id, 'red');
    assert.equal(choose(queueOf(paid('blue', BLUE), paid('red', RED, { at: 901 }))).item.id, 'blue');
    // Six waiting comments are scanned as 0, 5, 4, 3, 2.
    const six = place => queueOf(...Array.from({ length: 6 }, (_, i) => i === 0 ? paid(0, BLUE) : i === place ? paid(i, RED) : text(i)));
    assert.equal(choose(six(5)).item.id, 0, 'the sixth is outside the period although it is seen second');
    assert.equal(choose(six(4)).item.id, 4);
    const outside = queueOf(text('blocked'), paid('blue', BLUE, { at: 5000 }), paid('red', RED, { at: 5001 }));
    assert.equal(choose(outside, one => one.id !== 'blocked').item.id, 'blue', 'outside the period the oldest one goes, as before');
    // Beyond the scan, the first safe paid one that is added ends the look. There is nothing to compare it with.
    const many = queueOf(...Array.from({ length: 31 }, (_, i) => i === 1 ? paid(i, BLUE) : i === 2 ? paid(i, RED) : text(i)));
    assert.equal(choose(many).item.id, 1);
});

test('after one went ahead, the next paid launch takes the usual order, whatever ordinary ones do between', () => {
    const queue = queueOf(paid('blue', BLUE), paid('red', RED));
    assert.equal(launch(queue), 'red');
    const onlyText = one => one.semanticClass === 'NORMAL';
    queue.enqueue(text('a')); queue.enqueue(text('b')); queue.enqueue(paid('pink', PINK));
    assert.match(launch(queue, onlyText), /^[ab]$/); assert.match(launch(queue, onlyText), /^[ab]$/);
    const turns = [], policy = pending.createSpecialPreferencePolicy();
    const look = () => queue.evaluate({ ...OPTIONS, isSafe: () => true, policy: { select(list, role, color) { turns.push(color); return policy.select(list, role, color); } } });
    const usual = look();
    assert.deepEqual(turns, [false]);
    assert.equal(queue.confirmSuccessfulLaunch(usual.token), true);
    queue.enqueue(paid('late', RED)); look();
    assert.deepEqual(turns, [false, true], 'one paid launch in the usual order gives the turn back');
});

test('a launch of the stream side does not touch the turn of the colors', () => {
    const turnsAfter = steps => {
        const queue = pending.createPendingQueue();
        for (const [items, expected] of steps) { items.forEach(one => queue.enqueue(one)); assert.equal(launch(queue), expected); }
        let turns;
        queue.enqueue(text('last'));
        queue.evaluate({ ...OPTIONS, isSafe: () => true, policy: { select(list, role, color) { turns = [role, color]; return list[0]; } } });
        return turns;
    };
    const authors = [[text('a'), text('owner', 'owner')], 'owner'], colors = [[paid('blue', BLUE), paid('red', RED)], 'red'];
    assert.deepEqual(turnsAfter([]), [false, true]);
    assert.deepEqual(turnsAfter([authors]), [false, true]);
    assert.deepEqual(turnsAfter([colors]), [false, false]);
    assert.deepEqual(turnsAfter([authors, colors]), [false, false]);
    assert.deepEqual(turnsAfter([colors, [[text('owner-2', 'owner')], 'owner-2']]), [false, false]);
    assert.equal(choose(queueOf(paid('blue', BLUE, { role: 'guest' }), paid('blue-member', BLUE, { role: 'member' }))).item.id, 'blue', 'a member does not go ahead with a paid comment');
    assert.equal(choose(queueOf(text('a'), item('b', colorsOf(RED), { type: TEXT }))).item.id, 'a', 'colors of an ordinary comment do not count');
});

test('a launch that did not happen and an old token change nothing', () => {
    const queue = queueOf(paid('blue', BLUE), paid('red', RED), paid('blue-2', BLUE));
    const old = choose(queue), again = choose(queue);
    assert.equal(old.item.id, 'red'); assert.equal(again.item.id, 'red', 'a refused launch leaves the turn');
    assert.equal(queue.confirmSuccessfulLaunch(old.token), false);
    for (let i = 0; i < 3; i++) assert.equal(choose(queue, () => false), null);
    const latest = choose(queue);
    assert.equal(latest.item.id, 'red');
    assert.equal(queue.confirmSuccessfulLaunch(latest.token), true);
    assert.equal(queue.confirmSuccessfulLaunch(latest.token), false);
    const turns = [], note = { select(list, role, color) { turns.push(color); return list[0]; } };
    const look = () => queue.evaluate({ ...OPTIONS, isSafe: () => true, policy: note });
    look(); const refused = look();
    assert.deepEqual(turns, [false, false], 'a paid launch that did not happen does not give the turn back');
    queue.confirmSuccessfulLaunch(refused.token); look();
    assert.equal(turns[2], true);
});

test('the paid comments of a page that is left take their choice with them, and each queue has its own turn', () => {
    const pendingOwner = { document: 'd', stream: 1, target: 'made-up', lifecycle: 0, revision: 0 };
    const queue = queueOf(paid('blue', BLUE, { pendingOwner }), paid('red', RED, { pendingOwner }));
    const chosen = choose(queue);
    assert.equal(queue.removePendingOwner(pendingOwner).removed.length, 2);
    assert.equal(queue.confirmSuccessfulLaunch(chosen.token), false);
    const next = { ...pendingOwner, stream: 2 };
    queue.enqueue(paid('blue-2', BLUE, { pendingOwner: next })); queue.enqueue(paid('red-2', RED, { pendingOwner: next }));
    assert.equal(launch(queue), 'red-2');
    assert.equal(launch(queueOf(paid('blue', BLUE), paid('red', RED))), 'red');
});

// The real parser, the real hand-over to the Scheduler and the real queue. The answer, the page and the clock are made up.
const renderer = (id, color) => ({ [PAID]: { id, authorName: { simpleText: 'A' }, message: { runs: [{ text: id }] }, purchaseAmountText: { simpleText: '¥1' }, ...colorsOf(color) } });
const sticker = (id, color) => ({ [STICKER]: { id, authorName: { simpleText: 'A' }, purchaseAmountText: { simpleText: '¥9' }, ...colorsOf(color) } });
function show(items, mode) {
    const actions = items.map(one => ({ addChatItemAction: { item: one } }));
    const answer = list => ({ continuationContents: { liveChatContinuation: { actions: list } } });
    const messages = mode === 'live' ? core.extractChatMessagesFromResponse(answer(actions))
        : core.extractReplayChatMessagesFromResponse(answer([{ replayChatItemAction: { videoOffsetTimeMsec: '1000', actions } }]));
    const launched = [], timers = [], binding = { target: 'made-up', timeline: `${mode}:0`, generation: 0 };
    const runtime = createSchedulerRuntime({ clock: () => performance.now(), generation: () => 1, cancelOneShot() {},
        scheduleOneShot(callback) { timers.push(callback); return callback; }, sourceActivityBinding: () => binding, sourceActivityTime: () => 1000,
        geometryAdapter: geometry.createSubtitleGeometryAdapter({ authority: geometry.createGeometryAuthority({ epsilon: 1 }),
            readGeometry: () => ({ state: 'KNOWN_EMPTY', exclusionRegions: [], capabilityAvailable: true }) }),
        candidateProof: () => ({ candidates: [{ rectangle: { x: 100, y: 0, width: 50, height: 20, velocity: 100 }, lane: 0, laneSpan: 1 }], activeComments: [] }),
        launch(payload) { launched.push(payload.message.id); return true; },
        config: { maxPendingAge: 10000, maxPendingCount: 150, pendingPressureCapacity: 150, ...OPTIONS,
            pacing: { userBaseInterval: 120, minimumInterval: 80, maximumRescueFraction: .75 },
            density: { attackThresholds: [.5, .75, .9], releaseThresholds: [.2, .35, .5], minimumAttackResidence: 2, releaseDwell: 4 },
            sourceActivity: { bandThresholdsPerSecond: [1, 2, 4], promotionResidence: 2, releaseDwell: 2 },
            collisionAllowances: require('../src/phase5-tuning.js').CURRENT.collisionAllowances } });
    const video = { currentTime: 1, seeking: false }, media = { player: {}, video };
    const handoff = createContentHandoff({ performance, pending, phase5Tuning: { lineHeight: 32 }, PHASE3_UNTUNED_RUNTIME: { sourceActivityWindowMsec: 10000 },
        overlayCore: { ...overlayCore, isMainContentPlaybackEligible: () => true }, isEffectiveDisplayActive: () => true, getCurrentMainMedia: () => media,
        cleanupOverlay() {}, ensurePhase3Runtime: () => runtime, ensureSubtitleGeometryObservers() {}, ensurePlaybackContextObserver() {},
        state: { currentMessages: [], currentChatMode: mode, currentPageKey: 'made-up', currentPageRevision: 0, currentPageLifecycleGeneration: 0,
            rendererGeneration: 1, runtimeSettings: require('../src/settings-core.js').normalizeSettings({}), phase3Runtime: runtime, phase3RuntimeVideo: video } });
    handoff.processLegacySuccess(messages, null, null, null);
    while (timers.length) timers.shift()();
    return launched;
}
for (const mode of ['live', 'replay']) test(`${mode}: from the answer to the launch, the colors keep their exact numbers`, () => {
    COLORS.forEach((_, a) => COLORS.forEach((_, b) =>
        assert.deepEqual(show([renderer('first', a), renderer('second', b)], mode), b < a ? ['second', 'first'] : ['first', 'second'])));
    assert.deepEqual(show([renderer('blue', BLUE), sticker('sticker', RED)], mode), ['blue', 'sticker']);
    const bare = { [PAID]: { id: 'bare', message: { runs: [{ text: 'x' }] }, purchaseAmountText: { simpleText: '¥50,000' } } };
    assert.deepEqual(show([bare, renderer('red', RED)], mode), ['bare', 'red'], 'the amount as text gives no place');
    assert.deepEqual(show([renderer('blue', BLUE), bare], mode), ['blue', 'bare']);
});

// The whole Scheduler with the settings of the product. Without colors it launches as it did before they counted.
function checkCounts(result, comments) {
    assert.equal(result.unaccounted, 0); assert.equal(result.waiting, 0);
    assert.ok(result.mostEvaluations <= 10);
    const dropped = Object.values(result.groups).reduce((sum, group) => sum + group.dropped, 0);
    assert.equal(dropped, Object.values(result.drops).reduce((a, b) => a + b, 0));
    assert.equal(result.launches.length + dropped, comments.length);
    let turn = true;
    for (const one of result.order.filter(entry => entry.special)) {
        if (one.colorAhead) assert.ok(turn && !one.sticker && one.color !== null, 'never two in a row, and only a known color');
        turn = !one.colorAhead;
    }
}
for (const [mode, options] of [['live', { rate: 8 }], ['replay', { rate: 6, every: 1000 }]]) test(`${mode} with many paid comments: higher colors wait less, nobody loses a comment`, () => {
    const wait = { with: [0, 0], without: [0, 0] };
    let ahead = 0;
    for (let seed = 1; seed <= 3; seed++) {
        const comments = makeComments({ seconds: 40, paid: .3, stickers: .1, unknownColors: .1, seed, ...options });
        const shown = [];
        for (const key of ['with', 'without']) {
            const result = run(comments, { mode, showColors: key === 'with' });
            checkCounts(result, comments);
            if (key === 'with') ahead += result.colorAhead; else assert.equal(result.colorAhead, 0);
            for (const name of ['red', 'pink', 'orange']) { const color = result.colors[name]; wait[key][0] += (color.meanWait ?? 0) * color.shown; wait[key][1] += color.shown; }
            shown.push(result.launches.length);
        }
        assert.ok(Math.abs(shown[0] - shown[1]) <= shown[1] * .02);
    }
    assert.ok(ahead > 0);
    assert.ok(wait.with[0] / wait.with[1] < wait.without[0] / wait.without[1]);
});

test('without a known color, the launches are the same to the millisecond and the lane', () => {
    for (const options of [{ unknownColors: 1 }, { stickers: 1 }]) {
        const comments = makeComments({ rate: 8, seconds: 40, paid: .3, seed: 4, ...options });
        assert.deepEqual(run(comments).launches, run(comments, { showColors: false }).launches);
    }
});

test('refused launches and more comments than fit lose no count and no turn', () => {
    const comments = makeComments({ rate: 20, seconds: 40, paid: .3, seed: 5, stickers: .1 });
    let attempt = 0;
    const result = run(comments, { launchFails: () => ++attempt % 3 === 0 });
    assert.ok(result.refused > 50 && result.drops.overflow > 0);
    checkCounts(result, comments);
});
