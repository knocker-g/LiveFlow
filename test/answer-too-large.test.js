'use strict';
// The accounting of a page follows at most 1,024 comments. An answer that holds more loses what would be dropped anyway, and reading goes on.
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/chat-read-core.js');
const { replay, service, answer, row, comment } = require('./fixtures/replay-world.js');

// Small numbers are easier to read: a room of less than half is tried on its own.
const fitReplayAnswer = (whole, room, now) => core.fitReplayAnswer(whole, room, now, { least: 1 });
const ids = response => response.continuationContents.liveChatContinuation.actions.flatMap(entry => entry.replayChatItemAction.actions)
    .map(action => Object.values(action.addChatItemAction?.item ?? {})[0]?.id ?? Object.keys(action)[0]);
const list = (count, step = 100) => Array.from({ length: count }, (_, i) => row(i * step, comment('c' + i)));
const taken = { markChatItemAsDeletedAction: { targetItemId: 'x' } };

test('an answer that fits is handed back as it is', () => {
    for (const count of [0, 1, 99, 100]) { const whole = answer(list(count)); assert.equal(fitReplayAnswer(whole, 100, 0).response, whole); assert.equal(fitReplayAnswer(whole, 100, 0).left, 0); }
    for (const broken of [null, {}, { continuationContents: {} }]) assert.equal(fitReplayAnswer(broken, 1, 0).response, broken);
    const whole = answer(list(200)); assert.equal(fitReplayAnswer(whole, 100, NaN).response, whole); assert.equal(fitReplayAnswer(whole, NaN, 0).response, whole);
});

test('the farthest of those to come are left out first, and the place of the gap is told', () => {
    const whole = answer(list(300)), copy = JSON.stringify(whole), fitted = fitReplayAnswer(whole, 200, 0);
    assert.deepEqual(ids(fitted.response), Array.from({ length: 200 }, (_, i) => 'c' + i));
    assert.deepEqual([fitted.left, fitted.gap, fitted.end], [100, 19900, 29900]); assert.equal(JSON.stringify(whole), copy, 'the answer itself is not changed');
});

test('the nearest hundred to come are kept before the oldest', () => {
    // 200 are due at 20 s less the tolerance, 100 are to come: the oldest go.
    const fitted = fitReplayAnswer(answer(list(310)), 200, 20); const got = ids(fitted.response);
    assert.equal(got.length, 200); assert.equal(got[0], 'c103'); assert.equal(got.at(-1), 'c302'); assert.equal(fitted.gap, 30200);
    const past = fitReplayAnswer(answer(list(300)), 200, 1000); assert.equal(ids(past.response)[0], 'c100'); assert.equal(past.gap, null, 'nothing that is to come is missing');
});

test('deletions, pins and entries that are not understood stay', () => {
    const rows = [...list(150), row(5000, [taken, comment('pair')]), row(undefined, comment('no time')), row(14000, taken)], fitted = fitReplayAnswer(answer(rows), 100, 0);
    const got = ids(fitted.response); assert.equal(got.filter(id => id === 'markChatItemAsDeletedAction').length, 2); assert.ok(got.includes('no time')); assert.ok(got.includes('pair'));
    assert.equal(got.length, 101, 'an entry without a time takes no place'); assert.equal(fitted.left, 53);
    const only = answer(Array.from({ length: 5 }, () => row(0, taken))); assert.equal(fitReplayAnswer(only, 3, 0).response, only, 'what may not be left out is never cut');
});

test('while something else holds more than half of the places, nothing is left out: the accounting ends as ever', () => {
    const whole = answer(list(1000)); assert.equal(core.fitReplayAnswer(whole, 511, 0).response, whole); assert.equal(core.fitReplayAnswer(whole, 512, 0).left, 488);
});

const owner = id => { const action = comment(id); action.addChatItemAction.item.liveChatTextMessageRenderer.authorBadges = [{ liveChatAuthorBadgeRenderer: { icon: { iconType: 'OWNER' } } }]; return action; };
test('the streamer and moderators are left out last', () => {
    const rows = list(300); rows[3] = row(300, owner('boss')); const got = ids(fitReplayAnswer(answer(rows), 200, 1000).response);
    assert.equal(got.length, 200); assert.equal(got[0], 'boss'); assert.equal(got[1], 'c101');
});

test('a live answer: the oldest are left out, deletions and the streamer stay', () => {
    const live = actions => ({ continuationContents: { liveChatContinuation: { actions, continuations: [1] } } }), names = whole => whole.continuationContents.liveChatContinuation.actions
        .map(action => action.addChatItemAction?.item.liveChatTextMessageRenderer.id ?? Object.keys(action)[0]);
    const many = live([owner('boss'), taken, ...Array.from({ length: 1000 }, (_, i) => comment('c' + i))]), fits = core.fitLiveAnswer(many, 900);
    assert.equal(names(fits).length, 900); assert.deepEqual(names(fits).slice(0, 3), ['boss', 'markChatItemAsDeletedAction', 'c102']); assert.deepEqual(fits.continuationContents.liveChatContinuation.continuations, [1]);
    for (const room of [1002, 1024, 511, NaN]) assert.equal(core.fitLiveAnswer(many, room), many); for (const broken of [null, {}, live(null)]) assert.equal(core.fitLiveAnswer(broken, 900), broken);
});

const crowd = (from, to, each) => Array.from({ length: (to - from) * each }, (_, i) => [from + i / each, 'c' + i]);
const longest = (s, from, to) => { const at = [from, ...s.shown.map(one => one[2]).filter(now => now > from && now <= to), to]; return Math.max(...at.slice(1).map((now, i) => now - at[i])); };
for (const each of [50, 51, 60, 100]) test(`${each} comments a second in answers of 20 s: every comment stays accounted for`, async () => {
    const s = await replay({ position: 0, reply: service(crowd(0, 95, each), { stretch: 20 }) }); await s.play(30); await s.seek(50); await s.play(25);
    const end = s.status(); assert.notEqual(end.phase, 'TERMINAL'); assert.deepEqual([s.evidence().state, s.evidence().exhausted], ['OBSERVING', false]); assert.equal(end.pendingScopeFault, false);
    assert.ok(longest(s, 3, 30) < 21 && longest(s, 53, 75) < 21, `${longest(s, 3, 30)} ${longest(s, 53, 75)}`);
    assert.equal(new Set(s.reads.map(read => read.token)).size, s.reads.length, 'no token is sent twice'); for (const [id, sec, now] of s.shown) assert.ok(sec <= now + 0.25, `${id} at ${now} is early`);
});
