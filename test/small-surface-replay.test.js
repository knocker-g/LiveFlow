'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { cardPage, superChat } = require('./fixtures/card-page.js');
const tuning = require('../src/phase5-tuning.js');
const { getDensityVisualPolicy } = require('../src/scheduler-foundations.js');

const SMALL = '25px/28px', USUAL = '28px/32px', AUTO = { fontSizeMode: 'auto' };
let next = 0;
const text = (value = 'fixture') => ({ id: `c${next += 1}`, messageType: 'text', message: value, authorRole: 'guest', authorName: '', messageRuns: [{ type: 'text', text: value }] });
const fontOf = run => /font:([\d.]+px\/[\d.]+px)/.exec(run.node.style.cssText)[1];
const downOf = place => place.rectangle.y - place.surfaceBounds.top;
const page = (height, more = {}) => cardPage({ width: 411.43, height, mode: 'replay', settings: AUTO, ...more });
// Every place that is offered with the widest band of rows, as the number of its row.
const rowsOf = (w, row, message = text()) => w.propose(message, 'MAX_READABLE').candidates.map(item => downOf(item) / row);
// One comment on a surface without any other, which is then taken away.
function look(w) {
    const run = w.launch(text());
    assert.equal(run.refused, undefined);
    w.state.activeDanmaku.clear(); w.state.laneStates = []; run.node.remove();
    return fontOf(run);
}

test('a replay has the small rows on every height below 432, whatever the size was before', () => {
    const size = tuning.nextSurfaceSize;
    for (const before of ['USUAL', 'SMALL', 'KEPT']) for (let height = 100; height < 432; height += .25) assert.equal(size(height, before, true), 'SMALL', `${before} ${height}`);
    // From 432 nothing depends on the mode.
    for (const before of ['USUAL', 'SMALL', 'KEPT']) for (const height of [432, 440, 463.9, 464, 720]) assert.equal(size(height, before, true), size(height, before));
    // Only a clear yes counts.
    for (const unclear of [undefined, false, null, 'replay', 1]) assert.equal(size(240, 'USUAL', unclear), 'KEPT');
    for (const bad of [NaN, 0, -1, undefined]) assert.equal(size(bad, 'KEPT', true), 'KEPT');
});

test('the rows of a replay come from the real height, and none of them ends below it', () => {
    for (const [height, lanes] of [[216, 7], [223, 7], [223.9, 7], [224, 8], [232, 8], [240, 8], [251, 8], [251.9, 8], [252, 9], [255, 9], [255.9, 9], [256, 9], [263, 9], [264, 9], [385, 13]]) {
        const w = page(height), rows = rowsOf(w, 28);
        assert.equal(look(w), SMALL, String(height));
        assert.equal(Math.max(...rows), lanes - 1, String(height));
        assert.equal(rows.filter(Number.isInteger).length, lanes);
        assert.ok(lanes * 28 <= height);
    }
});

test('a live stream, a premiere that is running and an unknown mode keep the usual rows from 224 to 256', () => {
    for (const mode of ['live', 'unknown']) {
        for (const height of [224, 232, 240, 251, 252, 255]) { const w = page(height, { mode }); assert.equal(look(w), USUAL); assert.equal(Math.max(...rowsOf(w, 32)), 6); }
        for (const height of [216, 223, 256, 264]) assert.equal(look(page(height, { mode })), SMALL);
        // And the delay of eight pixels at both of its ends.
        const w = page(240, { mode }), seen = [];
        for (const height of [240, 256, 263, 223, 216, 215, 223, 224, 264, 263]) { w.size({ height }); seen.push(look(w) === SMALL ? 's' : 'u'); }
        assert.equal(seen.join(''), 'uuuuussuss');
    }
});

test('a replay whose size goes up and down between 200 and 431 never changes its letters', () => {
    const w = page(240);
    for (const height of [240, 256, 223, 263, 264, 215, 216, 224, 251, 252, 255, 256, 431, 200, 240]) { w.size({ height }); assert.equal(look(w), SMALL); }
    w.size({ width: 915, height: 412 }); assert.equal(look(w), SMALL);
    w.size({ width: 1520, height: 684 }); assert.equal(look(w), USUAL);
    w.size({ width: 411.43, height: 240 }); assert.equal(look(w), SMALL);
});

test('a size chosen by hand stays, and a scale around the player counts once', () => {
    for (const fontScalePercent of [70, 100, 150]) {
        const w = page(240, { settings: { fontSizeMode: 'manual', fontScalePercent } });
        assert.deepEqual(look(w).split('/').map(value => Math.round(Number.parseFloat(value) * 100)), [28 * fontScalePercent, 32 * fontScalePercent]);
        assert.equal(Math.max(...rowsOf(w, 32)), 6);
    }
    for (const scale of [.532, 1, 2]) { const w = page(240, { scale }); assert.equal(look(w), SMALL); assert.ok(Math.abs(Math.max(...rowsOf(w, 28)) - 7) < 1e-6); }
});

test('the comment starts in the row that was looked for, and the rows for captions stay free', () => {
    const w = page(240), seen = [];
    for (let i = 0; i < 12; i++) { const run = w.launch(text(), 'MAX_READABLE'); if (run.refused) continue; seen.push(downOf(run.place)); assert.equal(Number.parseFloat(run.node.style.top), downOf(run.place)); }
    assert.ok(seen.length >= 8); assert.equal(Math.max(...seen), 7 * 28); assert.equal(w.state.laneStates.length, 15);
    for (const [height, last] of [[224, 5], [240, 5], [251, 5], [252, 6], [255, 6]]) {
        const kept = page(height); kept.captions.on = true;
        assert.equal(Math.max(...rowsOf(kept, 28)), last);
        assert.equal(Math.max(...rowsOf(kept, 28, superChat('あ'.repeat(60)))), last - 1);
    }
});

const BLUE = { bodyBackgroundColor: 0xFF1E88E5, headerBackgroundColor: 0xFF1565C0 };
test('a paid comment that waits, is not long and has none of the first colors takes no rows from the others of a replay until it has little time left', () => {
    for (const height of [224, 240, 252, 255]) {
        const w = page(height), item = { semanticClass: 'SPECIAL', enqueuedAt: w.now() - 4500, footprint: {}, payload: { message: superChat('ありがとう', { colors: BLUE }) } };
        w.state.phase3Runtime = { queue: { snapshot: () => [item] } };
        w.renderer.getCandidateProof(item, { exclusionRegions: [] }, getDensityVisualPolicy('NORMAL'));
        assert.equal(Math.min(...rowsOf(w, 28)), 0);
        w.after(99); assert.equal(Math.min(...rowsOf(w, 28)), 0); w.after(1); assert.ok(Math.min(...rowsOf(w, 28)) > 0, String(height));
    }
    // The same on a live picture with eight rows, which is why that one keeps its usual rows from 224 to 256.
    const live = page(256, { mode: 'live' });
    live.state.phase3Runtime = { queue: { snapshot: () => [{ semanticClass: 'SPECIAL', enqueuedAt: live.now() - 5000, payload: { message: superChat('ありがとう') } }] } };
    assert.equal(Math.min(...rowsOf(live, 28)), 3);
});

test('another mode counts when the surface is placed again, not under running comments', () => {
    const w = page(240, { mode: 'live' }), first = w.launch(text());
    assert.equal(fontOf(first), USUAL);
    w.state.currentChatMode = 'replay'; w.after(3000);
    assert.equal(fontOf(w.launch(text())), USUAL);
    w.state.activeDanmaku.clear(); w.state.laneStates = [];
    assert.equal(look(w), SMALL);
    w.state.currentChatMode = 'live'; assert.equal(look(w), USUAL); assert.equal(Math.max(...rowsOf(w, 32)), 6);
    w.state.currentChatMode = 'unknown'; assert.equal(look(w), USUAL);
});
