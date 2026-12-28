'use strict';
// Rows that are kept for one paid comment: another comment may start there when that one starts no later for it.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cardPage, superChat, textOf } = require('./fixtures/card-page.js');
const { getDensityVisualPolicy } = require('../src/scheduler-foundations.js');
const { clearIn, soonestRoom, PAID_TURN_ROOM, PASS_KEPT_ROWS_MS } = require('../src/phase5-tuning.js');

let next = 0;
const RED = { bodyBackgroundColor: 0xFFE62117, headerBackgroundColor: 0xFFD00000 }, BLUE = { bodyBackgroundColor: 0xFF1E88E5, headerBackgroundColor: 0xFF1565C0 };
const RENDERERS = { superChat: 'liveChatPaidMessageRenderer', superSticker: 'liveChatPaidStickerRenderer', text: 'liveChatTextMessageRenderer' };
const entryOf = (message, at) => ({ id: `q${next += 1}`, rendererType: RENDERERS[message.messageType], semanticClass: message.messageType === 'text' ? 'NORMAL' : 'SPECIAL', enqueuedAt: at, footprint: {}, payload: { message: { ...message, id: `q${next}` } } });
const said = (text, authorRole = 'guest') => superChat(text, { messageType: 'text', authorRole });
const paid = (letters, colors) => superChat(textOf('japanese', letters), { colors });
const look = (w, entry) => w.renderer.getCandidateProof(entry, { exclusionRegions: [] }, getDensityVisualPolicy('MAX_READABLE'));
const start = (w, entry, place) => w.renderer.renderDanmaku(entry.payload.message, w.state.rendererGeneration, w.video, { ...place, density: 'MAX_READABLE', geometryRevision: 1 }, w.state.runtimeSettings);
const random = seed => () => { seed = (Math.imul(seed ^ (seed >>> 15), 0x2C1B3C6D) + 0x6D2B79F5) >>> 0; return ((seed ^ (seed >>> 13)) >>> 0) / 2 ** 32; };
const meets = (one, other) => one.y < other.y + other.height - 0.01 && other.y + 0.01 < one.y + one.height;

test('the time until a running comment is out of the way is the one that the place is looked for with', () => {
    const surface = { left: 10, top: 0, right: 1010, width: 1000, height: 64 }, card = { width: 900, height: 32, velocity: 300 };
    // Still partly outside on the right; as fast as the card; slower, so that the card would reach it.
    for (const run of [{ x: 900, width: 400, velocity: 200 }, { x: 0, width: 100, velocity: 300 }, { x: 600, width: 200, velocity: 100 }]) {
        const active = [{ ...run, y: 0, height: 32 }], seconds = Math.max(0, clearIn(run, surface, card.velocity));
        assert.equal(soonestRoom({ ...card, height: 64 }, surface, 32, active, []).waitMs, seconds * 1000);
    }
    assert.equal(clearIn({ x: 900, width: 400, velocity: 200 }, surface, 300), Math.max(290 / 200, 1290 / 200 - 1000 / 300));
});

// One paid comment waits, others run, and every place in the kept rows that is offered to somebody else is really used.
function scene(seed, mode, kind, turn = false) {
    const dice = random(seed + 1), w = cardPage({ width: 1280, height: 720, mode, settings: { fontSizeMode: 'auto', showUsernames: false } }), queue = [];
    w.state.phase3Runtime = { queue: { snapshot: () => queue }, clear() {} }; w.after(9000);
    // The time since the last paid comment begins with the first look.
    if (turn) { look(w, entryOf(said('空'), w.now())); w.after(15000); }
    // A slow short one, or a long one, in every second or third row, just begun, so that a card of three rows waits wherever it is, while there is room between them.
    for (let row = Math.floor(dice() * 2); row < 22; row += seed % 2 && dice() < 0.5 ? 3 : 2) {
        const entry = entryOf(said(textOf('japanese', seed % 2 ? 20 + Math.floor(dice() * 60) : 2 + Math.floor(dice() * 3))), w.now()), place = look(w, entry).candidates?.find(one => Math.abs(one.rectangle.y - one.surfaceBounds.top - row * 32) < 1);
        if (place) start(w, entry, place); w.after(Math.floor(dice() * (seed % 2 ? 120 : 20)));
    }
    const kept = turn ? entryOf(superChat('', { messageType: 'superSticker', messageRuns: [], sticker: { alt: 'label' } }), w.now() - 2100) : kind === 'red' ? entryOf(paid(6, RED), w.now() - 1500) : kind === 'middle' ? entryOf(paid(40, BLUE), w.now() - 3200) : entryOf(paid(75, BLUE), w.now() - 1500);
    look(w, kept); queue.push(kept);
    const own = look(w, kept), stream = look(w, entryOf(said('配信', 'owner'), w.now())), others = [entryOf(said(textOf('japanese', 8 + Math.floor(dice() * 16))), w.now()), entryOf(paid(3, BLUE), w.now())];
    return { w, kept, own, stream, others, queue };
}

test('whoever starts in kept rows never makes the paid comment start later there, and it does happen', () => {
    const used = { red: 0, middle: 0, long: 0 };
    for (const mode of ['live', 'replay']) for (const kind of Object.keys(used)) for (let seed = 0; seed < 100; seed++) {
        const { w, kept, own, others } = scene(seed, mode, kind); if (!own.candidates?.length) continue;
        const { surfaceBounds: s, rectangle: { velocity, height } } = own.candidates[0], surface = { ...s, right: s.left + s.width };
        const waitAt = (y, active) => Math.max(0, ...active.filter(run => meets(run, { y, height })).map(run => clearIn(run, surface, velocity)));
        for (const other of others) {
            const before = look(w, other), active = before.activeComments; if (!before.candidates) continue;
            // The same rule as in the product says where the rows are: the ones that are free first.
            const at = soonestRoom({ width: 1, height, velocity }, surface, 32, active, []);
            const place = before.candidates.find(one => meets(one.rectangle, at)); if (!place || at.waitMs <= 0) continue;
            const was = waitAt(at.y, active);
            assert.ok(clearIn(place.rectangle, surface, velocity) <= was, `${mode} ${kind} ${seed}`);
            if (start(w, other, place).status !== 'rendered') continue;
            used[kind]++; w.after(PASS_KEPT_ROWS_MS / 2);
            assert.ok(waitAt(at.y, look(w, kept).activeComments) * 1000 <= was * 1000 + 0.01, `${mode} ${kind} ${seed}`);
            break;
        }
    }
    assert.ok(Object.values(used).every(n => n > 0), JSON.stringify(used));
});

test('nobody passes when nothing runs there or the way is free as soon', () => {
    for (const mode of ['live', 'replay']) {
        const w = cardPage({ width: 1280, height: 720, mode, settings: { fontSizeMode: 'auto', showUsernames: false } }), queue = []; w.state.phase3Runtime = { queue: { snapshot: () => queue }, clear() {} }; w.after(9000);
        const kept = entryOf(paid(6, RED), w.now() - 1500); look(w, kept); queue.push(kept);
        const first = entry => Math.min(...look(w, entry).candidates.map(one => (one.rectangle.y - one.surfaceBounds.top) / 32));
        assert.equal(first(entryOf(paid(3, BLUE), w.now())), 3);
    }
});

test('rows for the stream side and for the turn of a paid comment are passed by nobody', () => {
    const { STREAM_ROOM } = require('../src/phase5-tuning.js'); let seen = 0;
    for (let seed = 0; seed < 40; seed++) {
        const { w, queue } = scene(seed, 'replay', 'red'); queue.length = 0; look(w, entryOf(said('空'), w.now()));
        const owner = entryOf(said(textOf('japanese', 20), 'owner'), w.now() - STREAM_ROOM.afterMs - 50), measured = look(w, owner); if (!measured.candidates) continue;
        const { surfaceBounds: s, rectangle } = measured.candidates[0], surface = { ...s, right: s.left + s.width }; queue.push(owner);
        const at = soonestRoom({ width: rectangle.width, height: rectangle.height, velocity: rectangle.velocity }, surface, 32, measured.activeComments, []);
        for (const other of [entryOf(said('空'), w.now()), entryOf(paid(3, BLUE), w.now())]) { seen++; assert.equal((look(w, other).candidates ?? []).some(one => meets(one.rectangle, at)), false, String(seed)); }
    }
    assert.ok(seen > 20, String(seen)); seen = 0;
    for (let seed = 0; seed < 100; seed++) {
        const { w, own, others } = scene(seed, 'replay', 'red', true); if (!own.candidates) continue;
        const { surfaceBounds: s, rectangle } = own.candidates[0], surface = { ...s, right: s.left + s.width }, at = soonestRoom(rectangle, surface, 32, own.activeComments, []);
        // Otherwise it has no turn: the rows would not be free in time.
        if (at.waitMs > PAID_TURN_ROOM.longestMs) continue;
        for (const other of others) { seen++; assert.equal((look(w, other).candidates ?? []).some(one => meets(one.rectangle, at)), false, String(seed)); }
    }
    assert.ok(seen > 20, String(seen));
});
