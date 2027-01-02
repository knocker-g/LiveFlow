'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { cardPage, superChat, textOf, widthOf } = require('./fixtures/card-page.js');
const { getDensityVisualPolicy } = require('../src/scheduler-foundations.js');
const { LONG_CARD_ROOM, soonestRoom, SUPER_CHAT_MAXIMUM_WIDTH_PX } = require('../src/phase5-tuning.js');

const AUTO = { fontSizeMode: 'auto', showUsernames: false };
const page = (more = {}) => cardPage({ width: 411.43, height: 240, mode: 'replay', settings: AUTO, ...more });
const oneRow = run => run.node.classList.contains('liveflow-danmaku-one-row');
const headerOf = run => run.node.querySelector('.liveflow-danmaku-special-header').content;

test('a Super Chat stands in one row of a small replay, with the letters it always had', () => {
    for (const height of [216, 224, 240, 252, 385]) for (const showUsernames of [false, true]) {
        const text = textOf('japanese', 40), run = page({ height, settings: { ...AUTO, showUsernames } }).launch(superChat(text));
        assert.equal(oneRow(run), true); assert.equal(run.node.own.height, 38);
        assert.ok(Math.abs(run.node.own.width - (16 + headerOf(run) + 8 + widthOf(text, 25))) < 0.05);
        assert.equal(run.node.querySelector('.liveflow-danmaku-message').fontSize, 25);
        assert.equal(run.node.querySelector('.liveflow-danmaku-amount').style.fontSize, '0.8em');
        assert.equal(run.node.querySelector('.liveflow-danmaku-author')?.text, showUsernames ? 'fixture' : undefined);
        // The speed comes from the text alone, as before.
        assert.equal(run.place.specialFit.maximumSpeed, 340);
    }
});

test('it does so on a small live picture too, with the letters and the speed that it has there', () => {
    // From 224 to 256 a live picture keeps the usual letters and rows.
    for (const [height, size] of [[216, 25], [224, 28], [240, 28], [255, 28], [270, 25], [385, 25]]) {
        const text = textOf('japanese', 40), run = page({ mode: 'live', height }).launch(superChat(text));
        assert.equal(oneRow(run), true, String(height)); assert.equal(run.node.own.height, size === 25 ? 38 : 42);
        assert.ok(Math.abs(run.node.own.width - (16 + headerOf(run) + 8 + widthOf(text, size))) < 0.05);
        assert.equal(run.node.querySelector('.liveflow-danmaku-message').fontSize, size); assert.equal(run.place.specialFit.maximumSpeed, 340);
    }
    for (const height of [464, 720]) assert.equal(oneRow(page({ mode: 'live', height }).launch(superChat(textOf('japanese', 40)))), false);
});

test('everywhere else a card keeps its rows', () => {
    const text = superChat(textOf('japanese', 40));
    for (const more of [{ mode: 'unknown' }, { mode: 'unknown', height: 385 }, { width: 1280, height: 720 }, { mode: 'live', width: 1280, height: 720 }, { mode: 'live', settings: { fontSizeMode: 'manual', fontScalePercent: 100 } }, { settings: { fontSizeMode: 'manual', fontScalePercent: 100 } }]) {
        const run = page(more).launch(text); assert.equal(oneRow(run), false, JSON.stringify(more)); assert.equal(run.node.own.height, 68);
    }
    const sticker = page().launch(superChat('', { messageType: 'superSticker', messageRuns: [], sticker: { alt: 'label' } }));
    assert.equal(oneRow(sticker), false); assert.equal(sticker.node.own.height, 68);
    assert.equal(oneRow(page().launch(superChat('', { messageRuns: [] }))), false);
    assert.equal(oneRow(page().launch(superChat('text', { purchaseAmountText: '' }))), false);
    assert.equal(oneRow(page({ settings: { ...AUTO, specialPresentationMode: 'NORMAL_APPEARANCE' } }).launch(text)), false);
});

test('no text is refused because it would be too long beside its header', () => {
    let below = 0;
    for (let count = 215; count <= 232; count++) {
        const text = textOf('japanese', count), run = page().launch(superChat(text)), alone = 16 + count * 25;
        if (alone > SUPER_CHAT_MAXIMUM_WIDTH_PX) { assert.equal(run.refused, 'UNREPRESENTABLE_SPECIAL'); continue; }
        assert.equal(run.refused, undefined, String(count));
        const beside = alone + headerOf(run) + 8 <= SUPER_CHAT_MAXIMUM_WIDTH_PX;
        assert.equal(oneRow(run), beside); assert.equal(run.node.own.height, beside ? 38 : 68); assert.ok(run.node.own.width <= SUPER_CHAT_MAXIMUM_WIDTH_PX);
        if (!beside) below++;
    }
    assert.ok(below >= 3);
});

test('a waiting card is measured again when the mode becomes known', () => {
    const w = page({ height: 385, mode: 'unknown' }), entry = entryOf(superChat(textOf('japanese', 40)));
    assert.equal(look(w, entry).candidates[0].rectangle.height, 68);
    w.state.currentChatMode = 'replay';
    assert.equal(look(w, entry).candidates[0].rectangle.height, 38);
});

test('the place that is free first has as many rows as the card needs, and lies outside of every exclusion', () => {
    const surface = { left: 0, top: 10, right: 400, width: 400, height: 224 }, card = { width: 1600, height: 38, velocity: 360 };
    const run = (lane, width, velocity = 200) => ({ x: 400, y: 10 + lane * 28, width, height: 28, velocity });
    assert.deepEqual(soonestRoom(card, surface, 28, [], []), { y: 10, height: 38, waitMs: 0 });
    // Every row is taken, the last two of them for the shortest time.
    const active = [0, 1, 2, 3, 4].map(lane => run(lane, 900)).concat(run(5, 500), run(6, 100), run(7, 200));
    const place = soonestRoom(card, surface, 28, active, []);
    assert.equal(place.y, 10 + 6 * 28); assert.ok(Math.abs(place.waitMs - ((400 + 200) / 200 - 400 / 360) * 1000) < 1e-6);
    // A higher card needs three rows, and the third one is not free so soon.
    assert.equal(soonestRoom({ ...card, height: 68 }, surface, 28, active, []).y, 10 + 5 * 28);
    // The rows of captions, and an area that the user keeps free.
    const captions = { x: 0, y: 10 + 6 * 28, width: 400, height: 56 };
    assert.equal(soonestRoom(card, surface, 28, active, [captions]).y, 10);
    assert.equal(soonestRoom(card, surface, 28, [], [{ x: 0, y: 0, width: 400, height: 240 }]), null);
    // A card on the last row alone would not fit.
    assert.equal(soonestRoom({ ...card, height: 38 }, { ...surface, height: 28 }, 28, [], []), null);
});

let next = 0;
// The last color, unless another one is given: only the length counts then.
const PAIRS = [[0xFFE62117, 0xFFD00000], [0xFFE91E63, 0xFFC2185B], [0xFFF57C00, 0xFFE65100], [0xFFFFCA28, 0xFFFFB300], [0xFF1DE9B6, 0xFF00BFA5], [0xFF00E5FF, 0xFF00B8D4], [0xFF1E88E5, 0xFF1565C0]];
const paint = place => ({ bodyBackgroundColor: PAIRS[place][0], headerBackgroundColor: PAIRS[place][1] });
const blueChat = (text, more) => superChat(text, { colors: paint(6), ...more });
const inColor = (place, at, text = 'short') => entryOf(blueChat(text, { colors: typeof place === 'number' ? paint(place) : place }), at);
const RENDERERS = { superChat: 'liveChatPaidMessageRenderer', superSticker: 'liveChatPaidStickerRenderer', text: 'liveChatTextMessageRenderer' };
const entryOf = (message, at = 0, more = {}) => ({ id: `q${next += 1}`, rendererType: RENDERERS[message.messageType], semanticClass: message.messageType === 'text' ? 'NORMAL' : 'SPECIAL', enqueuedAt: at, footprint: {}, payload: { message: { ...message, id: `q${next}` } }, ...more });
const usual = () => entryOf(blueChat('fixture', { messageType: 'text' }));
const look = (w, entry, exclusionRegions = []) => w.renderer.getCandidateProof(entry, { exclusionRegions }, getDensityVisualPolicy('MAX_READABLE'));
// The rows that a usual comment, or the one that is given, is offered now.
const rowsOf = (w, entry = usual(), exclusions) => (look(w, entry, exclusions).candidates ?? []).map(one => Math.round((one.rectangle.y - one.surfaceBounds.top) / 14) / 2);
const ALL = 15;
// A page whose queue holds the given comments, each of which was looked at once.
function waitingPage(entries, more) {
    const w = page(more), queue = [...entries]; w.state.phase3Runtime = { queue: { snapshot: () => queue }, clear() {} };
    for (const entry of entries) look(w, entry);
    return { w, queue };
}
const long = (at, more) => entryOf(blueChat(textOf('japanese', 60)), at, more);

// A long one may have a place of its own as well (long-card-own-room.test.js), so the times of this one are seen with a short red one.
const red = at => inColor(0, at);

test('two rows are kept for a red Super Chat that has waited for a second, for three seconds at most, and then none for three', () => {
    const { w } = waitingPage([red(1000)]);
    w.after(999); assert.equal(rowsOf(w).length, ALL);
    w.after(1);
    // The first two rows, and the places between them and the third one: the card is 38 high.
    assert.deepEqual(rowsOf(w).sort((a, b) => a - b), [1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7]);
    w.after(2999); assert.equal(rowsOf(w).length, ALL - 3);
    w.after(1); assert.equal(rowsOf(w).length, ALL);
    w.after(2999); assert.equal(rowsOf(w).length, ALL);
    w.after(1); assert.equal(rowsOf(w).length, ALL - 3);
});

test('the rest is three seconds from the end, also when the end is seen late', () => {
    const first = long(1000), { w, queue } = waitingPage([first]);
    w.after(1000); assert.equal(rowsOf(w).length, ALL - 3);
    // Nothing looks for seven seconds, as during a pause. Three of them were kept rows and three the rest.
    w.after(7000); queue.splice(0, 1, long(w.now() - 1000)); look(w, queue[0]);
    assert.equal(rowsOf(w).length, ALL - 3);
});

test('the rows are free again at once when the comment has started or is gone', () => {
    const { w, queue } = waitingPage([red(1000)]);
    w.after(1000); assert.equal(rowsOf(w).length, ALL - 3);
    queue.length = 0; assert.equal(rowsOf(w).length, ALL);
    queue.push(red(w.now() - 2000)); look(w, queue[0]);
    w.after(2999); assert.equal(rowsOf(w).length, ALL);
    w.after(1); queue[0] = red(w.now() - 2000); look(w, queue[0]); assert.equal(rowsOf(w).length, ALL - 3);
});

test('the second counts from the moment the comment may start', () => {
    const { w } = waitingPage([long(1000, { releaseAt: 3000 })]);
    w.after(2999); assert.equal(rowsOf(w).length, ALL);
    w.after(1); assert.equal(rowsOf(w).length, ALL - 3);
});

test('no rows are kept for a short card of another color, a sticker, a usual comment, one that is nearly too old, in an unknown mode and with too few rows', () => {
    const others = [entryOf(blueChat('short')), entryOf(blueChat(textOf('japanese', 60), { messageType: 'text' })),
        entryOf(superChat('', { messageType: 'superSticker', messageRuns: [], sticker: { alt: textOf('japanese', 60) } }))];
    for (const entry of others) { const { w } = waitingPage([entry]); w.after(3000); assert.equal(rowsOf(w).length, ALL); }
    const old = waitingPage([long(1000)]); old.w.after(7700); assert.equal(rowsOf(old.w).length, ALL);
    for (const more of [{ mode: 'unknown', height: 385 }, { height: 195 }, { settings: { fontSizeMode: 'manual', fontScalePercent: 70 } }]) {
        const { w } = waitingPage([long(1000)], more), before = rowsOf(w).length; w.after(3000); assert.equal(rowsOf(w).length, before, JSON.stringify(more));
    }
    // The width counts and not the number of letters: 1.5 times the picture is the limit.
    for (const [count, kept] of [[19, false], [22, true]]) { const { w } = waitingPage([entryOf(blueChat(textOf('japanese', count)), 1000)]); w.after(1000); assert.equal(rowsOf(w).length, kept ? ALL - 3 : ALL, String(count)); }
});

test('red, pink and orange have rows kept whatever their length, the other colors and one that is not known only when they are long', () => {
    // Seen by a later paid comment, which may not start in the kept rows, in every mode.
    for (const mode of ['live', 'replay']) for (const [width, height, letters] of [[480, 270, 60], [1280, 720, 75]]) {
        const kept = entry => { const { w } = waitingPage([entry], { mode, width, height }), later = inColor(6, 1500), first = () => Math.min(...rowsOf(w, later)); w.after(999); assert.equal(first(), 0); w.after(1); return first() > 0; };
        PAIRS.forEach((_, place) => assert.equal(kept(inColor(place, 1000)), place < 3, mode + width + place));
        for (const odd of [{}, { bodyBackgroundColor: PAIRS[0][0], headerBackgroundColor: PAIRS[6][1] }, { bodyBackgroundColor: PAIRS[0][0] + 1, headerBackgroundColor: PAIRS[0][1] }, { bodyBackgroundColor: String(PAIRS[0][0]), headerBackgroundColor: PAIRS[0][1] }]) {
            assert.equal(kept(inColor(odd, 1000)), false); assert.equal(kept(inColor(odd, 1000, textOf('japanese', letters))), true);
        }
        assert.equal(kept(entryOf(superChat('', { messageType: 'superSticker', messageRuns: [], sticker: { alt: 'label' } }), 1000)), false);
        assert.equal(kept(entryOf(superChat('short', { messageType: 'text' }), 1000)), false);
    }
});

test('of several, the first color has the rows, then the oldest, and one that is not known is the last', () => {
    for (const mode of ['live', 'replay']) {
        const owner = list => { const { w } = waitingPage(list, { mode, width: 1280, height: 720 }); w.after(1500); rowsOf(w); return list.filter(entry => rowsOf(w, entry).includes(0)); };
        const text = textOf('japanese', 75), blue = inColor(6, 1000, text), orange = inColor(2, 1100), red = inColor(0, 1200), late = inColor(0, 1300), odd = inColor({}, 1000, text);
        // Who came before the one that has the rows may start there too, who came later may not.
        assert.deepEqual(owner([blue, orange, red, late]), [blue, orange, red]);
        assert.deepEqual(owner([orange, inColor(2, 1150), late]).length, 3); assert.deepEqual(owner([inColor(2, 1100), inColor(2, 1150)]).length, 1);
        assert.deepEqual(owner([odd, inColor(6, 1100, text)]).length, 2);
    }
});

test('a long one that has waited for three seconds comes before the colors, the oldest first', () => {
    const text = textOf('japanese', 75);
    for (const mode of ['live', 'replay']) for (const color of [6, {}]) {
        const first = (wait, more = []) => { const { w } = waitingPage([], { mode, width: 1280, height: 720 }), { queue } = w.state.phase3Runtime; w.after(9000);
            // The red one came last.
            const waits = [wait, ...more, 1500], list = waits.map((_, i) => i === waits.length - 1 ? inColor(0, w.now()) : inColor(color, w.now(), text));
            // All of them are measured before any of them has waited for long enough.
            queue.snapshot().push(...list); for (const one of list) look(w, one);
            list.forEach((one, i) => { one.enqueuedAt = w.now() - waits[i]; });
            // Which of them may start in the first rows: the one that they are kept for, and who came before it.
            return list.map(one => Math.min(...rowsOf(w, one)) === 0); };
        assert.equal(first(2900).at(-1), true, 'kept for the red one'); assert.deepEqual(first(3000), [true, false], 'kept for the long one');
        // Of two long ones the older one has them, and the other one has the second place.
        assert.deepEqual(first(3100, [3000]), [true, false, false]); assert.deepEqual(first(4000, [2000]), [true, false, false]);
    }
});

test('three seconds before the last moment to start, one of any color and length may have the rows, but no sticker and no usual comment', () => {
    const sticker = at => entryOf(superChat('', { messageType: 'superSticker', messageRuns: [], sticker: { alt: 'label' } }), at), text = at => entryOf(superChat('short', { messageType: 'text' }), at);
    for (const [mode, last] of [['live', 9600], ['replay', 7600]]) {
        // Seen by a later paid comment.
        const kept = (make, wait) => { const { w } = waitingPage([], { mode, width: 1280, height: 720 }), { queue } = w.state.phase3Runtime; w.after(12000); const entry = make(w.now() - wait); queue.snapshot().push(entry); look(w, entry); return Math.min(...rowsOf(w, inColor(6, w.now()))) > 0; };
        for (const make of [at => inColor(6, at), at => inColor(3, at), at => inColor({}, at), at => inColor(6, at, textOf('japanese', 19))]) {
            assert.equal(kept(make, last - 3001), false, mode); assert.equal(kept(make, last - 3000), true, mode); assert.equal(kept(make, last), true, mode); assert.equal(kept(make, last + 1), false, mode);
        }
        for (const make of [sticker, text]) assert.equal(kept(make, last - 2000), false, mode);
    }
});

test('one with little time left comes after a long one that has waited, and before the colors', () => {
    for (const [mode, last] of [['live', 9600], ['replay', 7600]]) {
        const first = (...makes) => { const { w } = waitingPage([], { mode, width: 1280, height: 720 }), { queue } = w.state.phase3Runtime; w.after(12000);
            // One that came before the one that has the first rows may start there too, one that came later may not.
            const list = makes.map(make => make(w.now())); for (const one of list) look(w, one); queue.snapshot().push(...list); rowsOf(w); return list.map(one => Math.min(...rowsOf(w, one)) === 0); };
        const due = now => inColor(6, now - last + 2500), red = now => inColor(0, now - 1500), long = now => inColor(6, now - 3500, textOf('japanese', 75));
        assert.deepEqual(first(red, due), [false, true]); assert.deepEqual(first(long, due), [true, true]); assert.deepEqual(first(red, long), [false, true]);
        assert.deepEqual(first(red, long, due), [false, true, true]);
    }
});

test('one row at least is left to the others, or none is kept', () => {
    const free = (more, exclusions) => { const { w } = waitingPage([long(1000, {}, 300)], more); w.after(1500); return rowsOf(w, usual(), exclusions?.(w)); };
    for (let height = 196; height <= 720; height += 4) for (const mode of ['live', 'replay']) for (const captions of [false, true]) {
        const { w } = waitingPage([long(1000)], { mode, height, width: 411.43 }); w.captions.on = captions; w.after(1500);
        assert.ok(rowsOf(w).some(row => Number.isInteger(row)), [mode, height, captions].join());
    }
    // Three rows are open: two for the card and one for the others. With two open ones nothing is kept.
    const area = rows => w => { const { surfaceBounds } = look(w, usual()).candidates[0]; return [{ x: surfaceBounds.left, y: surfaceBounds.top, width: surfaceBounds.width, height: (8 - rows) * 28 }]; };
    assert.deepEqual(free({}, area(3)).filter(Number.isInteger), [7]); assert.deepEqual(free({}, area(2)).filter(Number.isInteger).sort(), [6, 7]);
    // Captions that come later take rows from the card and not from the others.
    const { w } = waitingPage([long(1000)]), four = area(4)(w); w.after(1500); assert.deepEqual(rowsOf(w, usual(), four).filter(Number.isInteger).sort(), [6, 7]);
    w.captions.on = true; assert.deepEqual(rowsOf(w, usual(), four).filter(Number.isInteger).sort(), [4, 5]);
});

test('the comment itself and a paid one from before may start in the kept rows, a later one may not', () => {
    const before = entryOf(blueChat('before'), 900), first = long(1000), after = entryOf(blueChat('after'), 1100), { w } = waitingPage([before, first, after]);
    w.after(1000); assert.equal(rowsOf(w).length, ALL - 3);
    assert.ok(rowsOf(w, first).includes(0)); assert.ok(rowsOf(w, before).includes(0));
    assert.equal(Math.min(...rowsOf(w, after)), 2);
});

test('captions and an area that is kept free win over kept rows', () => {
    const { w } = waitingPage([long(1000)]);
    w.after(1000); assert.equal(rowsOf(w).length, ALL - 3);
    // They come over the kept rows: these are given up, and others are looked for outside of them.
    const surface = look(w, usual()).candidates[0].surfaceBounds, area = [{ x: surface.left, y: surface.top, width: surface.width, height: 56 }];
    assert.equal(Math.min(...rowsOf(w, usual(), area)), 3.5);
    w.captions.on = true;
    const left = rowsOf(w, usual(), area); assert.ok(Math.max(...left) <= 5); assert.equal(Math.min(...left), 3.5);
    assert.equal(rowsOf(w, usual(), [{ x: surface.left, y: surface.top, width: surface.width, height: 240 }]).length, 0);
});

test('a surface that is placed anew, and the end of the drawing, forget the kept rows and the rest', () => {
    for (const end of ['renew', 'cleanup']) {
        const { w } = waitingPage([red(1000)]);
        w.after(1000); assert.equal(rowsOf(w).length, ALL - 3);
        w.after(3000); assert.equal(rowsOf(w).length, ALL);
        if (end === 'cleanup') { const { phase3Runtime } = w.state; w.renderer.cleanupOverlay(); w.state.phase3Runtime = { queue: phase3Runtime.queue }; assert.equal(rowsOf(w).length, ALL - 3); continue; }
        // Another size at which nothing is kept, and back.
        w.size({ width: 1280, height: 720 }); rowsOf(w); w.size({ width: 411.43, height: 240 });
        for (const entry of w.state.phase3Runtime.queue.snapshot()) look(w, entry);
        assert.equal(rowsOf(w).length, ALL - 3);
    }
});

test('the limits are the ones that were agreed', () => {
    assert.deepEqual({ ...LONG_CARD_ROOM }, { widthRatio: 1.5, afterMs: 1000, longestMs: 3000, restMs: 3000, leastLanes: 8, leastOneRowLanes: 7,
        leftLanes: 1, firstColors: 3, agedMs: 3000, dueMs: 3000, surestMs: 2550, lastMs: 7600, liveLastMs: 9600 });
});
