'use strict';
// The first answer of a replay that begins in the first seconds of the video: when it is used as it is, and when the one alignment is made as before.
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/chat-read-core.js');
const { replay, service, answer, row, comment } = require('./fixtures/replay-world.js');

const usable = (rows, start, wait = 20000) => { const a = answer(rows, wait); return core.canUseFirstReplayAnswer(a, core.extractReplayChatMessagesFromResponse(a), start, wait); };
const at = (ms, id = 'c' + ms) => row(ms, comment(id));
const notice = { addChatItemAction: { item: { liveChatViewerEngagementMessageRenderer: { id: 'n', timestampUsec: '1000000000000000' } } } };
const gift = kind => ({ addChatItemAction: { item: { [kind]: { id: 'g', timestampUsec: '1000000000000000' } } } });
const bought = 'liveChatSponsorshipsGiftPurchaseAnnouncementRenderer', got = 'liveChatSponsorshipsGiftRedemptionAnnouncementRenderer';

test('the start lies in the first five seconds, and five seconds is outside', () => {
    for (const [start, yes] of [[0, true], [1, true], [4999, true], [5000, false], [5001, false], [-1, false], [1.5, false], [NaN, false], [null, false], [undefined, false]])
        assert.equal(usable([at(6000)], start), yes, String(start));
});

test('the first comment comes within the wait that was stated and within twenty seconds, both ends included', () => {
    for (const [first, wait, yes] of [[8000, 7000, true], [8001, 7000, false], [21000, 20000, true], [21001, 20000, false], [21000, 60000, true], [21001, 60000, false], [1000, 0, true], [1001, 0, false]])
        assert.equal(usable([at(first), at(first + 5000)], 1000, wait), yes, `${first} ${wait}`);
    for (const wait of [NaN, undefined, null, '20000']) { const a = answer([at(3000)]); assert.equal(core.canUseFirstReplayAnswer(a, core.extractReplayChatMessagesFromResponse(a), 1000, wait), false, String(wait)); }
});

test('an answer without a comment, or with one before the start, is not judged here', () => {
    assert.equal(usable([], 1000), false); assert.equal(usable([row(0, gift(bought))], 1000), false); assert.equal(usable([row(500, notice)], 1000), false);
    assert.equal(usable([at(999), at(3000)], 1000), false); assert.equal(usable([at(1000), at(3000)], 1000), true);
    for (const broken of [null, {}, { continuationContents: {} }, { continuationContents: { liveChatContinuation: { actions: {} } } }]) assert.equal(core.canUseFirstReplayAnswer(broken, [{ replayOffsetMsec: 2000 }], 1000, 20000), false);
    for (const messages of [null, [{}], [{ replayOffsetMsec: NaN }], [{ replayOffsetMsec: 2000 }, { replayOffsetMsec: null }], [null]]) assert.equal(core.canUseFirstReplayAnswer(answer([at(2000)]), messages, 1000, 20000), false);
});

test('one time that is missing or wrong anywhere in the answer makes it undecided', () => {
    for (const bad of [undefined, '', 'soon', '1.5', '01', '-0', '+5', ' 5', '1e3', '99999999999999999999', null, 1500]) {
        const broken = row(0, comment('x')); if (bad === undefined) delete broken.replayChatItemAction.videoOffsetTimeMsec; else broken.replayChatItemAction.videoOffsetTimeMsec = bad;
        assert.equal(usable([at(3000), broken], 1000), false, String(bad)); assert.equal(usable([broken, at(3000)], 1000), false, String(bad));
    }
    assert.equal(usable([at(3000), comment('no time at all')], 1000), false);
    assert.equal(usable([at(3000), { replayChatItemAction: { videoOffsetTimeMsec: '3000' } }], 1000), false, 'nothing inside');
    assert.equal(usable([at(3000), row('-5000', comment('before the stream'))], 1000), true, 'known to be before the stream');
    assert.equal(usable([at(3000), { clickTrackingParams: 'x' }], 1000), true, 'no comment');
});

test('only what a viewer wrote, with both of its times, shows that the answer reaches the start', () => {
    const far = at(400000), stamp = '1000000000000000', words = { id: 'x', timestampUsec: stamp };
    for (const kind of [bought, got]) for (const [ms, yes] of [[0, true], [1000, true], [1001, false]]) assert.equal(usable([row(ms, gift(kind)), far], 1000), yes, `${kind} ${ms}`);
    // The same place in the video, but not something that a viewer wrote there.
    for (const [why, action] of [['a notice', notice], ['a pinned message', { addBannerToLiveChatCommand: { bannerRenderer: { liveChatBannerRenderer: { contents: { liveChatTextMessageRenderer: words } } } } }],
        ['its end', { removeBannerForLiveChatCommand: { targetActionId: 'x' } }], ['a ticker', { addLiveChatTickerItemAction: { item: { liveChatTickerPaidMessageItemRenderer: words } } }],
        ['a placeholder', { addChatItemAction: { item: { liveChatPlaceholderItemRenderer: words } } }], ['a deletion', { markChatItemAsDeletedAction: { targetItemId: 'x' } }], ['a deletion of an author', { markChatItemsByAuthorAsDeletedAction: { externalChannelId: 'x' } }],
        ['a replacement', { replaceChatItemAction: { targetItemId: 'x', replacementItem: { liveChatTextMessageRenderer: words } } }], ['a poll', { showLiveChatActionPanelAction: { panelToShow: {} } }], ['an unknown kind', { addChatItemAction: { item: { liveChatSomethingNewRenderer: words } } }],
        ['no action', undefined], ['no item', { addChatItemAction: {} }]]) assert.equal(usable([row(0, action), far], 1000), false, why);
    for (const own of [undefined, '', '0', 'soon', 1e15]) assert.equal(usable([row(0, { addChatItemAction: { item: { [bought]: { id: 'g', timestampUsec: own } } } }), far], 1000), false, 'its own time: ' + own);
    assert.equal(usable([row('-1000', gift(bought)), far], 1000), false, 'before the stream');
});

const every = (from, to, step = 2) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => [from + i * step, 'c' + (from + i * step)]);
const seeks = s => s.reads.filter(r => r.asked !== null);
// Nothing is shown ahead of the video, twice, or long after its time.
const right = s => { for (const [id, sec, now] of s.shown) { assert.ok(sec <= now + 0.25, `${id} at ${now} is early`); assert.ok(sec >= now - 1.5, `${id} at ${now} is late`); } assert.equal(new Set(s.ids()).size, s.shown.length, 'nothing twice'); };

test('the comments of the first answer are shown at their times, with one read fewer', async () => {
    const s = await replay({ position: 1, reply: service(every(3, 90)) });
    await s.play(30); right(s);
    assert.deepEqual(s.ids(), every(3, 31).map(x => x[1])); assert.equal(seeks(s).length, 0); assert.equal(s.status().alignmentUsed, false);
    assert.ok(s.reads.every((r, i) => !i || r.when - s.reads[i - 1].when >= 20000), 'the stated wait is kept');
});

test('from five seconds on, and when the gap is too long, the one alignment is made as before', async () => {
    for (const [position, first, more] of [[5.5, 7, 0], [1, 30, 0], [1, 30, 1]]) {
        const s = await replay({ position, reply: service(every(first, 90), { more: read => more && read.n === 0 ? [row(0, notice)] : [] }) });
        await s.play(19); assert.equal(s.shown.length, 0); assert.equal(s.reads.length, 1);
        await s.play(20); right(s); assert.equal(seeks(s).length, 1); assert.equal(s.reads[1].asked !== null, true); assert.equal(s.status().alignmentUsed, true);
        assert.ok(s.reads[1].when - s.reads[0].when >= 20000);
    }
});

test('a first answer that begins further on is used when no other could come before it, and what it lacks is fetched once', async () => {
    // The service begins its first answer at 12 s, although there are comments from 3 s on.
    const s = await replay({ position: 1, reply: service(every(3, 90), { first: 12 }) });
    await s.play(30); right(s);
    assert.equal(s.status().alignmentUsed, false); assert.equal(seeks(s).length, 1, 'the one repair of the hole');
    assert.ok(s.ids().includes('c5'), 'the comments before 12 s are there'); assert.deepEqual(s.ids().slice(-3), ['c27', 'c29', 'c31']);
    const far = await replay({ position: 1, reply: service(every(3, 90), { first: 60 }) });
    await far.play(19); assert.deepEqual(far.ids(), []); assert.equal(far.reads.length, 1); await far.play(12); right(far); assert.equal(seeks(far).length, 1);
});

test('a hole after the repair was spent is not repaired again, and a later one after a recovery is', async () => {
    // Truly nothing until 16 s: the repair finds nothing nearer and is spent.
    const rows = [...every(16, 20), ...every(60, 90)], s = await replay({ position: 1, reply: service(rows, { stretch: 80 }) });
    await s.play(9); assert.equal(seeks(s).length, 1, 'one repair'); await s.play(4); assert.equal(seeks(s).length, 1, 'no second one for the same hole');
    await s.play(12); assert.deepEqual(s.ids(), ['c16', 'c18', 'c20']); const before = seeks(s).length;
    await s.play(20); assert.ok(seeks(s).length <= before + 1, 'at most one for the next hole'); right(s); assert.notEqual(s.status().phase, 'TERMINAL');
});

test('an answer that comes after a seek is not used', async () => {
    for (const to of [40, 0.2, 3]) {
        const serve = service(every(3, 98)); let give, held = new Promise(resolve => { give = resolve; });
        const s = await replay({ position: 1, reply: async read => { const a = serve(read); if (read.n === 0) await held; return a; } });
        await s.play(0.5); assert.equal(s.reads.length, 1);
        s.lift(to); await s.play(0.3); give(); await s.play(0.3); s.land(); await s.play(30);
        right(s); assert.ok(s.shown.every(([, sec]) => sec >= to - 0.25), 'nothing from before the new place'); assert.equal(s.reads[1].asked >= to * 1000, true, 'the next read asks for the new place'); assert.notEqual(s.status().phase, 'TERMINAL');
    }
});

test('a video that goes to the place of the last visit without a seek is not answered from its start', async () => {
    const serve = service(every(3, 98)); let give, held = new Promise(resolve => { give = resolve; });
    const s = await replay({ position: 0.5, reply: async read => { const a = serve(read); if (read.n === 0) await held; return a; } });
    await s.play(0.5); s.film.position = 50; give(); await s.play(30);
    right(s); assert.ok(s.shown.length > 0); assert.ok(s.shown.every(([, sec]) => sec >= 50)); assert.equal(s.reads[1].asked >= 50000, true);
});

test('a video that begins at an address with a time, or at the place of the last visit, is aligned as before', async () => {
    const s = await replay({ position: 40, reply: service(every(3, 98)) });
    await s.play(30); right(s); assert.equal(seeks(s).length, 1); assert.equal(s.status().alignmentUsed, true); assert.ok(s.shown.every(([, sec]) => sec >= 40));
});

test('an undecided first answer is followed by the one alignment', async () => {
    for (const more of [[row('soon', comment('x'))], [row(undefined, comment('x'))], [comment('x')]]) {
        const s = await replay({ position: 1, reply: service(every(3, 90), { more: read => read.n ? [] : more }) });
        await s.play(19); assert.deepEqual(s.ids(), []); await s.play(12); right(s); assert.equal(seeks(s).length, 1); assert.equal(s.status().alignmentUsed, true);
    }
});
