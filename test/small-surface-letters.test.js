'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { cardPage, superChat, widthOf } = require('./fixtures/card-page.js');
const tuning = require('../src/phase5-tuning.js');
const { open, message } = require('./fixtures/avoid-page.js');

const SMALL = '25px/28px', USUAL = '28px/32px';
const text = (id, more = {}) => ({ id, messageType: 'text', message: 'fixture', authorRole: 'guest', authorName: '', messageRuns: [{ type: 'text', text: 'fixture' }], ...more });
const fontOf = run => /font:([\d.]+px\/[\d.]+px)/.exec(run.node.style.cssText)[1];
let next = 0;
// One comment on a surface without any other, which is then taken away.
function look(w, message = text(`c${next += 1}`)) {
    const run = w.launch(message);
    assert.equal(run.refused, undefined);
    w.state.activeDanmaku.clear(); w.state.laneStates = []; run.node.remove();
    return fontOf(run);
}
// How far below the top of the surface a place is.
const downOf = place => place.rectangle.y - place.surfaceBounds.top;
// Every place that is offered, with the widest band of lanes.
const placesOf = w => w.propose(text(`p${next += 1}`), 'MAX_READABLE').candidates.map(downOf);

test('the height of the picture gives the size, and the part between the limits keeps the one before', () => {
    const { nextSurfaceSize: size } = tuning;
    for (const [height, expected] of [[100, 'SMALL'], [215, 'SMALL'], [223.9, 'SMALL'], [224, 'KEPT'], [255.9, 'KEPT'], [256, 'SMALL'], [385, 'SMALL'], [431.9, 'SMALL'],
        [432, 'USUAL'], [450, 'USUAL'], [463.9, 'USUAL'], [464, 'USUAL'], [1080, 'USUAL']]) assert.equal(size(height), expected, String(height));
    for (const height of [432, 450, 463.9]) { assert.equal(size(height, 'SMALL'), 'SMALL'); assert.equal(size(height, 'USUAL'), 'USUAL'); }
    assert.equal(size(464, 'SMALL'), 'USUAL'); assert.equal(size(431.9, 'USUAL'), 'SMALL');
    // Arithmetic noise of a scale is no other height.
    assert.equal(size(464 - 1e-9, 'SMALL'), 'USUAL'); assert.equal(size(432 - 1e-9), 'USUAL'); assert.equal(size(224 - 1e-9), 'KEPT');
    // The part from 224 to 256 is left by eight more pixels.
    for (const height of [216, 223, 256, 263.9]) assert.equal(size(height, 'KEPT'), 'KEPT');
    for (const height of [215.9, 264]) assert.equal(size(height, 'KEPT'), 'SMALL');
    for (const bad of [NaN, Infinity, 0, -1, undefined, null]) assert.equal(size(bad, 'SMALL'), 'SMALL');
    // Looking twice at one height gives no other answer.
    for (const before of ['USUAL', 'SMALL', 'KEPT']) for (let height = 200; height < 480; height += .5) { const once = size(height, before); assert.equal(size(height, once), once); }
});

test('letters, rows, the proof and the launch have the size of the surface', () => {
    const w = cardPage({ width: 684, height: 384.75 }), proof = w.propose(text('a'));
    const tall = new Set(proof.candidates.map(item => item.rectangle.height));
    assert.deepEqual([...tall], [28]);
    for (const item of proof.candidates) { assert.equal(downOf(item) % 14, 0); }
    const run = w.launch(text('b'));
    assert.equal(fontOf(run), SMALL);
    assert.equal(run.place.rectangle.width, widthOf('fixture', 25));
    assert.equal(Number.parseFloat(run.node.style.top), downOf(run.place));
    const lower = [];
    for (let i = 0; i < 6; i++) { const more = w.launch(text(`d${i}`), 'MAX_READABLE'); if (!more.refused) { lower.push(downOf(more.place)); assert.equal(Number.parseFloat(more.node.style.top), downOf(more.place)); } }
    assert.ok(Math.max(...lower) > 28);
});

test('from 464 pixels everything is as it was, and the initial size is the usual one', () => {
    for (const height of [432, 463, 464, 540, 720, 1080]) assert.equal(look(cardPage({ width: height * 16 / 9, height })), USUAL);
    for (const height of [120, 216, 223, 256, 360, 431]) assert.equal(look(cardPage({ width: height * 16 / 9, height })), SMALL);
    for (const height of [224, 240, 255]) assert.equal(look(cardPage({ width: height * 16 / 9, height })), USUAL);
});

test('a size that goes up and down between the limits does not change the letters', () => {
    const w = cardPage({ width: 700, height: 460 }), seen = [];
    for (const height of [440, 462, 434, 431, 440, 463, 432, 464, 440, 450]) { w.size({ height }); seen.push(look(w) === SMALL ? 's' : 'u'); }
    assert.equal(seen.join(''), 'uuussss' + 'uuu');
    const low = cardPage({ width: 400, height: 240 }), band = [];
    for (const height of [240, 256, 254, 258, 223, 225, 264, 258, 256, 255]) { low.size({ height }); band.push(look(low) === SMALL ? 's' : 'u'); }
    assert.equal(band.join(''), 'uuuuuusssu');
});

test('a scale around the player changes nothing: its own height decides, once', () => {
    for (const scale of [0.5, 0.532, 1, 1.5, 2]) {
        const small = cardPage({ width: 684, height: 384.75, scale }), usual = cardPage({ width: 1280, height: 720, scale });
        const run = small.launch(text('s'));
        assert.equal(fontOf(run), SMALL); assert.ok(Math.abs(run.place.rectangle.height - 28) < 1e-6);
        assert.equal(look(usual), USUAL);
        assert.equal(look(cardPage({ width: 825, height: 464, scale })), USUAL);
        assert.equal(look(cardPage({ width: 768, height: 432, scale })), USUAL);
    }
});

test('running comments keep their size and place, and the new size waits for the surface', () => {
    const w = cardPage({ width: 1280, height: 720 }), first = w.launch(text('first')), before = { ...first.node.style };
    w.size({ width: 684, height: 384 });
    assert.equal(w.launch(text('second')).refused, 'SURFACE_RECT_MISMATCH');
    assert.deepEqual({ ...first.node.style }, before);
    w.renderer.renewSurface?.(); w.state.activeDanmaku.clear();
    assert.equal(look(w), SMALL);
    // A smaller size that is only seen while a comment runs, and is gone again, leaves no trace.
    const back = cardPage({ width: 782, height: 440 }); back.launch(text('b1'));
    back.size({ height: 400 }); assert.equal(back.launch(text('b2')).refused, 'SURFACE_RECT_MISMATCH'); back.size({ height: 440 }); back.after(3000);
    assert.equal(fontOf(back.launch(text('b3'))), USUAL);
    // A change below two pixels does not move the surface under a comment, and so not the size.
    const edge = cardPage({ width: 768, height: 432.5 });
    assert.equal(fontOf(edge.launch(text('e1'))), USUAL); edge.size({ height: 431 }); edge.after(3000);
    assert.equal(fontOf(edge.launch(text('e2'))), USUAL);
    edge.state.activeDanmaku.clear(); assert.equal(look(edge), SMALL);
});

test('a turned device and a full screen have the size of the new surface', () => {
    const w = cardPage({ width: 684, height: 385 }), seen = [];
    for (const [width, height] of [[684, 385], [1520, 684], [684, 385], [915, 412], [1920, 1080], [684, 385]]) { w.size({ width, height }); seen.push(look(w)); }
    assert.deepEqual(seen, [SMALL, USUAL, SMALL, SMALL, USUAL, SMALL]);
});

test('a size chosen by hand is never changed, and a switch counts for new comments only', () => {
    for (const fontScalePercent of [70, 100, 150]) {
        const w = cardPage({ width: 684, height: 385, settings: { fontSizeMode: 'manual', fontScalePercent } }), run = w.launch(text('m'));
        assert.deepEqual(fontOf(run).split('/').map(value => Math.round(Number.parseFloat(value) * 100)), [28 * fontScalePercent, 32 * fontScalePercent]);
        for (const place of w.propose(text('n')).candidates) assert.equal(downOf(place) % 16, 0);
    }
    const w = cardPage({ width: 684, height: 385, settings: { fontSizeMode: 'auto', fontScalePercent: 150 } }), auto = w.launch(text('x'));
    assert.equal(fontOf(auto), SMALL);
    w.state.runtimeSettings = Object.freeze({ ...w.state.runtimeSettings, fontSizeMode: 'manual', fontScalePercent: 100 });
    w.after(2500);
    const manual = w.launch(text('y'));
    assert.equal(fontOf(manual), USUAL); assert.equal(fontOf(auto), SMALL);
    // The rows of the new size are not those of the running comment. The rule reads the real boxes, whatever row they are in.
    const active = w.propose(text('q')).activeComments;
    assert.deepEqual(active.map(item => item.height), [28, 32]);
});

test('a proof is refused at the launch when the size chosen by hand changed between them', () => {
    const w = cardPage({ width: 684, height: 385 }), message = text('z'), place = w.propose(message).candidates[0];
    w.state.runtimeSettings = Object.freeze({ ...w.state.runtimeSettings, fontSizeMode: 'manual', fontScalePercent: 100 });
    assert.equal(w.renderer.renderDanmaku(message, 0, w.video, { ...place, density: 'NORMAL', geometryRevision: 1 }, w.state.runtimeSettings).status, 'drop');
});

test('the places of icons and emoji have the height of the row', () => {
    const plan = { avatar: true, framed: run => run.type === 'image', compact: () => true };
    const images = { plan: () => plan, offer() {}, measured() {} };
    for (const [height, row] of [[385, 28], [720, 32]]) {
        const w = cardPage({ width: height * 16 / 9, height, images });
        const run = w.launch(text('i', { message: 'a :e:', messageRuns: [{ type: 'text', text: 'a ' }, { type: 'image', alt: ':e:', url: 'https://example.invalid/e', emoji: true }] }));
        const boxes = [], walk = node => { if (/inline-block/.test(node.style.cssText ?? '')) boxes.push(/height:([\d.]+)px/.exec(node.style.cssText)[1]); node.children.forEach(walk); };
        walk(run.node); assert.deepEqual(boxes, [String(row), String(row)]);
    }
});

test('paid cards take the letters of the surface, stay in three rows, and keep speed and longest width', () => {
    const w = cardPage({ width: 684, height: 385 }), run = w.launch(superChat('あ'.repeat(60)));
    assert.equal(fontOf(run), SMALL);
    assert.equal(run.place.specialFit.bodyFontSize, 25); assert.equal(run.place.specialFit.maximumSpeed, 360);
    assert.equal(downOf(run.place) % 28, 0); assert.ok(run.place.rectangle.height <= 3 * 28);
    // The width counts, as before: more letters of the smaller size fit into it.
    const usual = cardPage({ width: 1280, height: 720 });
    assert.equal(usual.launch(superChat('あ'.repeat(215))).refused, 'UNREPRESENTABLE_SPECIAL');
    assert.equal(cardPage({ width: 684, height: 385 }).launch(superChat('あ'.repeat(215))).refused, undefined);
    assert.equal(cardPage({ width: 684, height: 385 }).launch(superChat('あ'.repeat(235))).refused, 'UNREPRESENTABLE_SPECIAL');
    const sticker = { ...superChat(''), messageType: 'superSticker', message: '', messageRuns: [], sticker: { alt: 'a sticker' } };
    const s = cardPage({ width: 684, height: 385 }).launch(sticker);
    assert.equal(fontOf(s), SMALL); assert.equal(s.place.specialFit.maximumSpeed, undefined);
});

test('the rows for captions are the two lowest of the surface, and no comment begins in them', () => {
    for (const [height, row] of [[385, 28], [720, 32]]) {
        const w = cardPage({ width: height * 16 / 9, height }), free = placesOf(w), lanes = Math.floor(height / row);
        w.captions.on = true;
        const kept = placesOf(w);
        assert.ok(Math.max(...free) + row > (lanes - 2) * row, `${Math.max(...free)}`);
        assert.ok(Math.max(...kept) + row <= (lanes - 2) * row);
    }
});

test('with an area to keep free, the area is at the same part of the picture and the letters are those of the surface', async () => {
    const w = await open(), list = from => Array.from({ length: 6 }, (_, i) => message(`${from}${i}`));
    const sizes = () => w.surface.childNodes.filter(node => node.className?.includes('liveflow-danmaku')).map(node => /font:([\d.]+px\/[\d.]+px)/.exec(node.style.cssText)[1]);
    w.feed(list('a')); await w.pass(1500); await w.choose(.1, .1, .4, .4); await w.pass(20000);
    w.feed(list('b')); await w.pass(1500);
    const part = w.hole().part;
    assert.ok(sizes().length && sizes().every(size => size === USUAL));
    await w.size({ player: { width: 684, height: 385 }, video: { left: 0, top: 0, width: 684, height: 385 } }); await w.pass(20000);
    w.feed(list('c')); await w.pass(1500);
    assert.ok(sizes().length && sizes().every(size => size === SMALL));
    w.hole().part.forEach((value, i) => assert.ok(Math.abs(value - part[i]) < 0.002));
});

test('the values of the program itself stay, and nothing asks which browser it is', () => {
    assert.deepEqual([tuning.CURRENT.fontSize, tuning.CURRENT.lineHeight, tuning.CURRENT.laneGap], [28, 32, 0]);
    assert.ok(Object.isFrozen(tuning.SMALL_SURFACE_METRICS));
    const source = require('node:fs').readFileSync(require.resolve('../src/youtube-chat.js'), 'utf8') + require('node:fs').readFileSync(require.resolve('../src/phase5-tuning.js'), 'utf8');
    assert.doesNotMatch(source, /userAgent|navigator\.platform|Android|Quetta/);
});
