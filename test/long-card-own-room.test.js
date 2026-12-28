'use strict';
// The second place that may be kept free: for a long Super Chat and one of a middle length in turn, beside the one for the first colors.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cardPage, superChat, textOf } = require('./fixtures/card-page.js');
const { getDensityVisualPolicy } = require('../src/scheduler-foundations.js');
const { LONG_CARD_OWN_ROOM, LONG_CARD_ROOM } = require('../src/phase5-tuning.js');

let next = 0;
const RED = { bodyBackgroundColor: 0xFFE62117, headerBackgroundColor: 0xFFD00000 }, BLUE = { bodyBackgroundColor: 0xFF1E88E5, headerBackgroundColor: 0xFF1565C0 };
const RENDERERS = { superChat: 'liveChatPaidMessageRenderer', superSticker: 'liveChatPaidStickerRenderer', text: 'liveChatTextMessageRenderer' };
const entryOf = (message, at) => ({ id: `q${next += 1}`, rendererType: RENDERERS[message.messageType], semanticClass: message.messageType === 'text' ? 'NORMAL' : 'SPECIAL', enqueuedAt: at, footprint: {}, payload: { message: { ...message, id: `q${next}` } } });
const said = (authorRole, at = 0) => entryOf(superChat('fixture', { messageType: 'text', authorRole }), at);
const red = at => entryOf(superChat('short', { colors: RED }), at), blue = at => entryOf(superChat('short', { colors: BLUE }), at);
const long = (at, colors = BLUE) => entryOf(superChat(textOf('japanese', 75), { colors }), at);
const middle = (at, letters = 45, colors = BLUE) => entryOf(superChat(textOf('japanese', letters), { colors }), at);
const look = (w, entry, exclusionRegions = []) => w.renderer.getCandidateProof(entry, { exclusionRegions }, getDensityVisualPolicy('MAX_READABLE'));
// The whole rows that a usual comment, or the one that is given, is offered now, and how many of them are kept from a usual one.
const rowsOf = (w, entry = said('guest'), exclusions) => { const proof = look(w, entry, exclusions), pitch = w.pitch;
    return [...new Set((proof.candidates ?? []).map(one => (one.rectangle.y - one.surfaceBounds.top) / pitch).filter(row => Math.abs(row - Math.round(row)) < 1e-6).map(Math.round))].sort((a, b) => a - b); };
function waitingPage(entries, more = {}) {
    const w = cardPage({ width: 1280, height: 720, mode: 'replay', settings: { fontSizeMode: 'auto', showUsernames: false }, ...more }), queue = [];
    w.pitch = more.pitch ?? 32;
    w.state.phase3Runtime = { queue: { snapshot: () => queue }, clear() { queue.length = 0; } };
    const add = (...list) => { queue.push(...list); for (const entry of list) look(w, entry); return list[0]; };
    const all = rowsOf(w); add(...entries);
    return { w, queue, add, all, kept: () => all.filter(row => !rowsOf(w).includes(row)) };
}
const waited = (w, ms) => w.now() - ms;

test('a long one has rows of its own while a short red one has the usual ones, in every mode', () => {
    // A card of two rows of text is 68 high, which reaches into a third row.
    for (const mode of ['live', 'replay']) {
        const { w, kept, queue } = waitingPage([red(1000), long(1000)], { mode });
        w.after(999); assert.deepEqual(kept(), []);
        w.after(1); assert.deepEqual(kept(), [0, 1, 2, 3, 4, 5], 'three rows each, and none of them twice');
        assert.equal(rowsOf(w, queue[0])[0], 0); assert.equal(rowsOf(w, queue[1])[0], 3, 'its own rows, not the ones of the red one');
        assert.equal(rowsOf(w, blue(1500))[0], 6, 'a later paid one starts in none of them');
    }
});

test('six seconds at most, then none for three, while the usual one keeps to its three and three', () => {
    for (const mode of ['live', 'replay']) {
        const { w, queue, kept } = waitingPage([], { mode }), seen = [], make = [red, long], entries = make.map(one => one(waited(w, 1500)));
        // One of each always waits. It is another one before it gets too old. After fifteen seconds without a start, another rule keeps rows.
        for (let t = 0; t < 14000; t += 100) {
            for (const i of [0, 1]) if (w.now() - entries[i].enqueuedAt > 7000) { entries[i] = make[i](waited(w, 1500)); }
            queue.splice(0, 2, ...entries); for (const entry of entries) look(w, entry);
            // In a live chat the first three rows are always kept from usual ones here, so the look is that of a later paid one.
            const open = rowsOf(w, blue(w.now())); seen.push([0, 3, 6].filter(row => !open.includes(row)).length); w.after(100);
        }
        let longest = 0, run = 0; for (const n of seen) { run = n >= 2 ? run + 1 : 0; longest = Math.max(longest, run); }
        assert.ok(longest > 0 && longest <= LONG_CARD_ROOM.longestMs / 100, String(longest));
        assert.ok(seen.every(n => n <= 2)); assert.ok(seen.some(n => n === 0));
        assert.ok(seen.filter(n => n > 0).length > seen.length / 2);
    }
});

test('a long one that waits alone never has two places', () => {
    for (const mode of ['live', 'replay']) for (const colors of [RED, BLUE]) {
        const { w, all, kept } = waitingPage([long(1000, colors)], { mode });
        const top = mode === 'live' ? 3 : 0;
        for (let t = 0; t < 9000; t += 100) { w.after(100); assert.ok(kept().filter(row => row >= top).length <= 3, `${mode} ${t}`); assert.ok(all.length - kept().length >= 4); }
    }
});

test('its own place is over after six seconds, also when it had to move, and comes again three seconds later', () => {
    // So old that nothing new is kept for it when the six seconds are over.
    const { w, queue, add, kept } = waitingPage([red(300), long(300)]);
    w.after(1000); assert.equal(kept().length, 6);
    // The red one is gone. Only the own place is left, on the rows that it had.
    queue.shift(); assert.deepEqual(kept(), [3, 4, 5]);
    // An area comes over it: other rows, and no new time.
    w.after(3000); const { surfaceBounds: b } = look(w, said('guest')).candidates[0], area = [{ x: b.left, y: b.top + 96, width: b.width, height: 96 }];
    const free = look(w, said('owner'), area) && rowsOf(w, said('owner'), area), moved = () => free.filter(row => !rowsOf(w, said('guest'), area).includes(row));
    assert.equal(moved().length, 3); assert.ok(moved().every(row => row < 3 || row > 5));
    w.after(2999); assert.equal(moved().length, 3); w.after(1); assert.equal(moved().length, 0, 'six seconds in all');
    queue.length = 0; w.after(1900);
    // With a red one that has the usual place, what a long one has is its own.
    add(red(waited(w, 1000)), long(waited(w, 1000))); assert.equal(kept().length, 3, 'the rest is not over');
    w.after(1099); assert.equal(kept().length, 3); w.after(1); assert.equal(kept().length, 6, 'three seconds later');
});

test('while a long one has its own place, the usual one comes to another comment, in other rows, or not at all', () => {
    for (const [covered, expected] of [[0, [0, 1, 2]], [3, [6, 7, 8]], [13, null]]) {
        const { w, queue, add } = waitingPage([red(1000), long(1000)]), { surfaceBounds: b } = look(w, said('guest')).candidates[0];
        // The rows that are covered are never those of the long one: it has three of the last nine then.
        const area = covered ? [{ x: b.left, y: b.top, width: b.width, height: covered * 32 }] : [], keep = () => { const free = rowsOf(w, said('owner'), area); return free.filter(row => !rowsOf(w, said('guest'), area).includes(row)); };
        w.after(1000); if (covered < 13) rowsOf(w); else { queue.shift(); keep(); w.after(3100); }
        if (covered < 13) queue.shift();
        const own = keep(); assert.equal(own.length, 3);
        // The rest of the usual place goes by: it does not come to the comment that has a place.
        for (let t = 0; t < 3000; t += 100) { w.after(100); assert.deepEqual(keep(), own, `${covered} ${t}`); }
        const later = red(waited(w, 1500)); queue.push(later); look(w, later, area);
        assert.deepEqual(keep(), expected ? [...own, ...expected].sort((x, y) => x - y) : own, String(covered));
        assert.ok(rowsOf(w, queue[0], area).includes(own[0]), 'it still has its rows');
        if (expected) assert.equal(rowsOf(w, later, area)[0], expected[0]);
        // Then the stream side needs a row where the long one has them: that one goes elsewhere.
        if (covered === 3) { const owner = said('owner', waited(w, 700)); queue.push(owner); look(w, owner, area); assert.equal(rowsOf(w, owner, area)[0], 3); assert.equal(rowsOf(w, queue[0], area)[0], 4); assert.deepEqual(rowsOf(w, said('guest'), area)[0], 7); }
    }
});

test('at least four rows that anybody may use are left while there are two places, whatever the picture, captions and areas are', () => {
    let both = 0, refused = 0;
    for (const mode of ['live', 'replay']) for (const [width, from, to] of [[411.43, 196, 430], [1280, 432, 800]]) for (let height = from; height <= to; height += 12) for (const captions of [false, true]) for (const top of [0, 60, 150, 260]) for (const second of [long, middle]) {
        const { w, add } = waitingPage([], { mode, width, height }), first = look(w, said('guest')).candidates;
        if (!first) continue;
        const { surfaceBounds: b } = first[0]; w.captions.on = captions;
        const area = top ? [{ x: b.left, y: b.top, width: b.width, height: top }] : [];
        const lanes = entry => { const at = (look(w, entry, area).candidates ?? []).map(one => one.rectangle.y - b.top), pitch = (first[1] ?? first[0]).rectangle.y - first[0].rectangle.y || 32; return new Set(at.filter(y => Math.abs(y / pitch - Math.round(y / pitch)) < 1e-6)).size; };
        add(red(waited(w, 3500)), second(waited(w, second === long ? 1500 : 3500))); for (const entry of w.state.phase3Runtime.queue.snapshot()) look(w, entry, area);
        // The stream side may pass both, so what it has more than a usual one is what is kept (in a live chat, with the first three rows).
        const free = lanes(said('guest')), kept = lanes(said('owner', w.now())) - free;
        if (kept >= 4 && !(mode === 'live' && kept < 6)) { both++; assert.ok(free >= 4, [mode, width, height, captions, top, kept, free].join()); } else refused++;
    }
    assert.ok(both > 20 && refused > 20, `${both} ${refused}`);
});

test('who may start in the rows of a long one: itself and the stream side, no other paid one, before or after it', () => {
    const first = red(1000), own = long(1000), { w } = waitingPage([first, own]); w.after(1000);
    assert.ok(rowsOf(w, own).includes(3)); assert.ok(rowsOf(w, said('owner')).includes(3)); assert.ok(rowsOf(w, said('moderator', 1900)).includes(3));
    for (const entry of [blue(0), blue(1900), said('member'), said('guest')]) assert.equal(rowsOf(w, entry).some(row => row >= 3 && row <= 5), false);
});

test('a row for the stream side goes first: never on the same rows, and both never leave less than four', () => {
    for (const mode of ['live', 'replay']) {
        const { w, add, kept } = waitingPage([red(1000), long(1000)], { mode }); w.after(1000); assert.equal(kept().length, 6);
        const owner = add(said('owner', w.now() - 700)); look(w, owner);
        assert.equal(rowsOf(w, owner)[0], 0);
        const rows = kept(); assert.ok(rows.includes(0)); assert.ok(rows.length >= 4 && rows.length <= 6, rows.join());
    }
});

test('no own place for a short one, a sticker, a usual comment, one that has waited less than a second or nearly too long, and none in an unknown mode or with less than eight rows', () => {
    const sticker = at => entryOf(superChat('', { messageType: 'superSticker', messageRuns: [], sticker: { alt: textOf('japanese', 75) } }), at);
    const text = at => entryOf(superChat(textOf('japanese', 75), { messageType: 'text' }), at);
    for (const make of [blue, sticker, text]) { const { w, kept } = waitingPage([red(1000), make(1000)]); w.after(1500); assert.equal(kept().length, 3); }
    const young = waitingPage([red(1000), long(1600)]); young.w.after(1500); assert.equal(young.kept().length, 3);
    const old = waitingPage([]); old.w.after(20000); old.add(red(waited(old.w, 1500)), long(waited(old.w, 7601))); assert.equal(old.kept().length, 3);
    for (const more of [{ mode: 'unknown' }, { height: 270 }]) { const { w, all, kept } = waitingPage([red(1000), long(1000)], more); w.after(1500); assert.ok(kept().length <= 3, JSON.stringify(more)); assert.ok(all.length); }
});

test('nothing is left of it after the comments are dropped, as for an ad, a seek, a pause or another video, nor after a cleanup or another size', () => {
    for (const mode of ['live', 'replay']) {
        const top = mode === 'live' ? 3 : 0;
        for (const end of ['clear', 'cleanup', 'size', 'mode']) {
            const { w, queue, add, kept } = waitingPage([red(1000), long(1000)], { mode }); w.after(1000); assert.equal(kept().length, 6);
            const { phase3Runtime } = w.state;
            if (end === 'clear') phase3Runtime.clear();
            if (end === 'cleanup') { w.renderer.cleanupOverlay(); assert.equal(queue.length, 0); w.state.phase3Runtime = phase3Runtime; }
            if (end === 'size') { w.size({ width: 640, height: 360 }); rowsOf(w); w.size({ width: 1280, height: 720 }); queue.length = 0; }
            if (end === 'mode') { w.state.currentChatMode = null; rowsOf(w); w.state.currentChatMode = mode; queue.length = 0; }
            // At once, and at any time after it.
            for (const ms of [0, 100, 2000, 7000]) { w.after(ms); assert.deepEqual(kept(), [], `${mode} ${end} ${ms}`); }
            // What comes later has its places by the same rules, not by what was before.
            add(red(waited(w, 1000)), long(waited(w, 1000))); assert.ok(kept().filter(row => row >= top).length <= 6 - top, `${mode} ${end}`);
        }
        // After a cleanup there is no rest from before.
        const { w, add, kept } = waitingPage([red(1000), long(1000)], { mode }), { phase3Runtime } = w.state; w.after(1000); kept(); w.renderer.cleanupOverlay(); w.state.phase3Runtime = phase3Runtime;
        add(red(waited(w, 1000)), long(waited(w, 1000))); assert.equal(kept().length, 6);
    }
});

// Which of two comments has the second place again and again. An older red one always has the usual place, or its rest, in the first three rows. A replay has no other kept rows.
function turnsOf(make, steps) {
    const { w, queue } = waitingPage([], { mode: 'replay' }), seen = []; w.after(9000);
    for (let i = 0; i < steps; i++) {
        const entries = make(w), all = [red(waited(w, 3500)), ...entries];
        // All are measured before any of them is in the queue.
        for (const entry of all) look(w, entry); queue.push(...all);
        assert.equal(rowsOf(w, all[0])[0], 0);
        const held = entries.map((entry, at) => rowsOf(w, entry)[0] === 3 ? at : null).filter(at => at !== null); seen.push(held.length === 1 ? held[0] : held);
        // It starts, and the rest goes by.
        queue.length = 0; rowsOf(w); w.after(3000);
    }
    return seen;
}

test('after a turn of a long one, one of twenty letters or more that has waited for three seconds goes first, and then a long one again', () => {
    assert.deepEqual(turnsOf(w => [long(waited(w, 1500)), middle(waited(w, 3100))], 5), [0, 1, 0, 1, 0]);
    // Without the other one, each has the place every time.
    assert.deepEqual(turnsOf(w => [middle(waited(w, 3100))], 3), [0, 0, 0]);
    assert.deepEqual(turnsOf(w => [long(waited(w, 1500))], 3), [0, 0, 0]);
    // A middle one that is too young does not take the turn, and does not lose it.
    let step = 0; assert.deepEqual(turnsOf(w => [long(waited(w, 1500)), middle(waited(w, (step += 1) === 2 ? 2900 : 3100))], 4), [0, 0, 1, 0]);
});

test('one of nineteen letters, a younger one, a sticker and a usual comment have no turn', () => {
    const sticker = at => entryOf(superChat('', { messageType: 'superSticker', messageRuns: [], sticker: { alt: textOf('japanese', 45) } }), at);
    const text = at => entryOf(superChat(textOf('japanese', 45), { messageType: 'text' }), at);
    for (const make of [w => middle(waited(w, 4000), 19), w => middle(waited(w, 2999)), w => sticker(waited(w, 4000)), w => text(waited(w, 4000)), w => middle(waited(w, 7601))]) {
        const { w, queue, kept } = waitingPage([]); w.after(9000); const entry = make(w); queue.push(entry); look(w, entry); assert.deepEqual(kept(), []);
    }
    for (const [letters, wait] of [[20, 3000], [45, 3000]]) { const { w, queue, kept } = waitingPage([]); w.after(9000); const entry = middle(waited(w, wait), letters); queue.push(entry); look(w, entry); assert.equal(kept().length, 3, String(letters)); }
    // A picture in the text is one letter, however long the text in its place is.
    const pictures = n => superChat('', { colors: BLUE, messageRuns: [{ type: 'text', text: textOf('japanese', 10) }, ...Array.from({ length: n }, () => ({ type: 'image', url: 'https://example.com/emoji.png', alt: '😀😀', isCustomEmoji: true }))] });
    for (const [n, rows] of [[9, 0], [10, 3]]) { const { w, queue, kept } = waitingPage([]); w.after(9000); const entry = entryOf(pictures(n), waited(w, 3500)); queue.push(entry); look(w, entry); assert.equal(kept().length, rows, String(n)); }
});

test('a middle one has never two places, and with it the rows are apart and four are left as with a long one', () => {
    for (const mode of ['live', 'replay']) {
        const top = mode === 'live' ? 3 : 0;
        // A red one of a middle length is good for both places.
        for (const colors of [RED, BLUE]) { const { w, queue, all, kept } = waitingPage([], { mode }); w.after(9000); const entry = middle(waited(w, 3000), 45, colors); queue.push(entry); look(w, entry);
            for (let t = 0; t < 4500; t += 100) { assert.ok(kept().filter(row => row >= top).length <= 3, `${mode} ${t}`); assert.ok(all.length - kept().length >= 4); w.after(100); } }
        const { w, queue, kept } = waitingPage([], { mode }); w.after(9000); const pair = [red(waited(w, 3100)), middle(waited(w, 3000))]; queue.push(...pair); for (const entry of pair) look(w, entry);
        assert.deepEqual(kept(), [0, 1, 2, 3, 4, 5]); assert.equal(rowsOf(w, pair[0])[0], 0); assert.equal(rowsOf(w, pair[1])[0], 3);
        assert.equal(rowsOf(w, blue(waited(w, 500))).some(row => row <= 5), false); assert.ok(rowsOf(w, said('owner', w.now())).includes(3));
    }
});

test('a place that has to move stays in the turn in which it was made', () => {
    const { w, queue } = waitingPage([], { mode: 'replay' }); w.after(9000);
    const list = [red(waited(w, 3500)), long(waited(w, 1500)), middle(waited(w, 3100))]; for (const entry of list) look(w, entry); queue.push(...list);
    assert.equal(rowsOf(w, list[1])[0], 3);
    // An area comes over its rows. The long one has the new place too, and the middle one the next turn.
    const { surfaceBounds: b } = look(w, said('guest')).candidates[0], area = [{ x: b.left, y: b.top + 96, width: b.width, height: 96 }]; w.after(500);
    const usual = rowsOf(w, said('guest'), area)[0], own = rowsOf(w, list[1], area).filter(row => row > 5)[0], other = rowsOf(w, list[2], area).filter(row => row > 5)[0];
    assert.equal(own, 6); assert.equal(usual, 9); assert.equal(other, 9);
});

test('whose turn is next is forgotten with the comments, as for an ad, a seek, a pause or another video, and with another size', () => {
    for (const end of [null, 'cleanup', 'size']) {
        const { w, queue } = waitingPage([]), { phase3Runtime } = w.state; w.after(9000);
        const second = () => { const list = [red(waited(w, 3500)), long(waited(w, 1500)), middle(waited(w, 3100))]; for (const entry of list) look(w, entry); queue.push(...list);
            const at = list.findIndex((entry, i) => i > 0 && rowsOf(w, entry)[0] === 3); queue.length = 0; rowsOf(w); return at; };
        assert.equal(second(), 1);
        if (end === 'cleanup') { w.renderer.cleanupOverlay(); w.state.phase3Runtime = phase3Runtime; }
        if (end === 'size') { w.size({ width: 640, height: 360 }); rowsOf(w); w.size({ width: 1280, height: 720 }); }
        w.after(3000); assert.equal(second(), end ? 1 : 2, String(end));
    }
});

test('the limits are the ones that were agreed', () => {
    assert.deepEqual({ ...LONG_CARD_OWN_ROOM }, { afterMs: 1000, longestMs: 6000, restMs: 3000, leastLanes: 8, leftLanes: 4, middleLetters: 20, middleAfterMs: 3000, surestMs: 5500, lastMs: 7600, liveLastMs: 9600 });
    assert.equal(LONG_CARD_ROOM.longestMs, 3000);
});
