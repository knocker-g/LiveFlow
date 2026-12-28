'use strict';
// The rows that are kept free for a moment: for the streamer and the moderators, and for a paid comment that the others would keep out.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cardPage, superChat, textOf } = require('./fixtures/card-page.js');
const { getDensityVisualPolicy } = require('../src/scheduler-foundations.js');
const { STREAM_ROOM, PAID_TURN_ROOM } = require('../src/phase5-tuning.js');

let next = 0;
const entryOf = (message, at, more = {}) => ({ id: `q${next += 1}`, semanticClass: message.messageType === 'text' ? 'NORMAL' : 'SPECIAL', enqueuedAt: at, footprint: {}, payload: { message: { ...message, id: `q${next}` } }, ...more });
const said = (authorRole, at, more) => entryOf(superChat('fixture', { messageType: 'text', authorRole }), at, more);
const paid = (at, text = 'fixture', authorRole = 'guest') => entryOf(superChat(text, { authorRole }), at);
// It has a turn like any paid comment, but never the rows that are kept for a Super Chat with little time left.
const sticker = at => entryOf(superChat('', { messageType: 'superSticker', messageRuns: [], sticker: { alt: 'fixture' } }), at);
const look = (w, entry, exclusionRegions = []) => w.renderer.getCandidateProof(entry, { exclusionRegions }, getDensityVisualPolicy('MAX_READABLE'));
// The rows that are offered now. The page is 720 high and the clock starts at 1000.
const rowsOf = (w, entry = said('guest', 0), exclusions) => (look(w, entry, exclusions).candidates ?? []).map(one => Math.round((one.rectangle.y - one.surfaceBounds.top) / 18) / 2).sort((a, b) => a - b);
function waitingPage(entries, more = {}) {
    const w = cardPage({ mode: 'replay', settings: { fontSizeMode: 'auto', showUsernames: false }, ...more }), queue = [...entries];
    w.state.phase3Runtime = { queue: { snapshot: () => queue }, clear() {} };
    for (const entry of entries) look(w, entry);
    return { w, queue, kept: () => rowsOf(w)[0] !== 0 };
}

for (const mode of ['live', 'replay']) for (const role of ['owner', 'moderator']) test(`${mode}: one row for an ${role} after 0.6 seconds, for three at most, and then none for three`, () => {
    const { w, queue, kept } = waitingPage([said(role, 1000)], { mode });
    w.after(599); assert.equal(kept(), false);
    w.after(1); assert.deepEqual(rowsOf(w).slice(0, 2), [1, 1.5], 'one row, and the place that reaches into it');
    assert.equal(rowsOf(w, queue[0])[0], 0, 'it may start there itself');
    w.after(2999); assert.equal(kept(), true);
    w.after(1); assert.equal(kept(), false);
    w.after(2999); assert.equal(kept(), false);
    w.after(1); assert.equal(kept(), true);
});

test('the time counts from the moment the comment may start, and no row is kept for anybody else', () => {
    const { w, kept } = waitingPage([said('owner', 1000, { releaseAt: 3000 })]);
    w.after(2599); assert.equal(kept(), false); w.after(1); assert.equal(kept(), true);
    for (const role of ['member', 'guest', 'OWNER', 'verified', undefined]) { const page = waitingPage([said(role, 1000)]); page.w.after(4000); assert.equal(page.kept(), false, String(role)); }
});

test('the row is free at once when the comment has started; rooms in a row last six seconds, then nothing is kept for two', () => {
    const { w, queue, kept } = waitingPage([said('owner', 1000)]);
    w.after(600); assert.equal(kept(), true);
    queue.length = 0; assert.equal(kept(), false, 'nobody waits');
    // One after the other, each of them starting after a second.
    let first = null, last = null;
    for (let i = 0; i < 12; i++) {
        queue.splice(0, 1, said('moderator', w.now() - 700)); look(w, queue[0]);
        if (!kept()) { last = w.now(); break; }
        first ??= w.now(); w.after(1000); assert.equal(kept(), true);
    }
    assert.ok(last - first >= STREAM_ROOM.most - 600 && last - first <= STREAM_ROOM.most + 1000, String(last - first));
    w.after(1999); assert.equal(kept(), false); w.after(1); assert.equal(kept(), true);
});

test('there is one such room at a time, for the first that is blocked, and another one of the stream side may not take it', () => {
    const first = said('moderator', 1000), second = said('owner', 1001), { w } = waitingPage([first, second]);
    w.after(700);
    assert.equal(rowsOf(w, first)[0], 0); assert.equal(rowsOf(w, second)[0], 1); assert.equal(rowsOf(w, paid(0))[0], 1, 'nor a paid one from before');
});

test('the rows that a live chat leaves to paid comments, and those for a long card, are open to the stream side', () => {
    const { w } = waitingPage([paid(0)], { mode: 'live' });
    assert.ok(rowsOf(w)[0] >= 2.5); assert.equal(rowsOf(w, said('owner', 999))[0], 0); assert.ok(rowsOf(w, said('member', 999))[0] >= 2.5);
    const small = waitingPage([paid(1000, textOf('japanese', 60))], { width: 411.43, height: 240 });
    small.w.after(1000);
    assert.ok(rowsOf(small.w)[0] > 0); assert.equal(rowsOf(small.w, said('moderator', 1900))[0], 0);
});

test('a paid comment gets its turn when none has started for 15 seconds, and not from the stream side either', () => {
    const { w, queue } = waitingPage([]);
    rowsOf(w); w.after(13000); const card = sticker(w.now()); queue.push(card); look(w, card);
    w.after(1999); assert.equal(rowsOf(w)[0], 0);
    w.after(1); assert.equal(rowsOf(w)[0], 2); assert.equal(rowsOf(w, said('owner', 0))[0], 2); assert.equal(rowsOf(w, card)[0], 0);
    w.after(3999); assert.equal(rowsOf(w)[0], 2);
    w.after(1); assert.equal(rowsOf(w)[0], 0, 'four seconds at most'); w.after(1999); assert.equal(rowsOf(w)[0], 0);
    // A new one: the old one would be too old before it could start.
    queue.splice(0, 1, sticker(w.now())); look(w, queue[0]); w.after(2001); assert.equal(rowsOf(w)[0], 2);
});

test('a paid comment that has started begins the 15 seconds anew, and one that is nearly too old gets no turn', () => {
    const { w, queue } = waitingPage([]);
    rowsOf(w); w.after(14000); assert.ok(w.launch(superChat('started')).place);
    w.after(10000); queue.push(sticker(w.now() - 5000)); look(w, queue[0]);
    const surface = look(w, said('guest', 0)).candidates[0].surfaceBounds, other = said('guest', 0);
    assert.ok(look(w, other).candidates.some(one => one.rectangle.y - surface.top < 40), 'only ten seconds since the last one');
    // Eight seconds are the age at which it is given up.
    for (const [age, row] of [[7750, 0], [7650, 2]]) { w.after(5000); queue.splice(0, 1, sticker(w.now() - age)); look(w, queue[0]); assert.equal(rowsOf(w)[0], row, String(age)); }
});

test('no turn for a paid comment where it would leave fewer than two rows to the others', () => {
    for (const [height, turn] of [[252, true], [108, false]]) {
        const { w, queue } = waitingPage([], { height, mode: 'live' });
        rowsOf(w); w.after(14000); queue.push(paid(w.now())); look(w, queue[0]);
        const before = rowsOf(w).length; w.after(900); assert.equal(rowsOf(w).length, before);
        w.after(1100); assert.equal(rowsOf(w, said('owner', 0)).length < before, turn, String(height));
    }
});

test('captions and an area that is kept free win over every kept row', () => {
    const { w } = waitingPage([said('owner', 1000)]);
    w.after(700); assert.equal(rowsOf(w)[0], 1);
    const surface = look(w, said('guest', 0)).candidates[0].surfaceBounds, area = [{ x: surface.left, y: surface.top, width: surface.width, height: 30 }];
    // The row is covered: it is given up, and none is kept for three seconds.
    assert.deepEqual(rowsOf(w, undefined, area).slice(0, 2), [1, 1.5]);
    w.after(2999); assert.equal(rowsOf(w, undefined, area)[0], 1);
    w.after(1); assert.equal(rowsOf(w, undefined, area)[0], 2, 'another row, outside of the area');
    assert.equal(rowsOf(w, undefined, [{ x: surface.left, y: surface.top, width: surface.width, height: 720 }]).length, 0);
});

test('fewer than four rows: nothing is kept', () => {
    const { w, kept } = waitingPage([said('owner', 1000)], { height: 108 }); w.after(1000); assert.equal(kept(), false);
});

test('the end of the drawing forgets every kept row, its rest and the time since the last paid comment', () => {
    const { w, queue } = waitingPage([said('owner', 1000)]);
    w.after(700); assert.equal(rowsOf(w)[0], 1); w.after(3000); assert.equal(rowsOf(w)[0], 0, 'at rest');
    const { phase3Runtime } = w.state; w.renderer.cleanupOverlay(); w.state.phase3Runtime = phase3Runtime;
    assert.equal(rowsOf(w)[0], 1, 'no rest any more');
    queue.length = 0; w.after(15000); w.renderer.cleanupOverlay(); w.state.phase3Runtime = phase3Runtime;
    queue.push(paid(w.now() - 3000)); look(w, queue[0]); assert.equal(rowsOf(w)[0], 0);
});

test('a running comment is never moved or ended for a kept row', () => {
    const { w, queue } = waitingPage([]), run = w.launch(superChat('running', { messageType: 'text' })), count = w.animations.length;
    queue.push(said('owner', w.now())); look(w, queue[0]); w.after(700);
    const before = run.node.getBoundingClientRect().y; rowsOf(w);
    assert.equal(w.animations.length, count); assert.equal(run.node.isConnected, true); assert.equal(run.node.getBoundingClientRect().y, before);
});

test('the limits are the ones that were agreed', () => {
    assert.deepEqual({ ...STREAM_ROOM }, { afterMs: 600, longestMs: 3000, restMs: 3000, leastLanes: 4, most: 6000, pauseMs: 2000 });
    assert.deepEqual({ ...PAID_TURN_ROOM }, { emptyMs: 15000, afterMs: 2000, longestMs: 4000, restMs: 4000, leftLanes: 2 });
});
