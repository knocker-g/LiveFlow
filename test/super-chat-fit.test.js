'use strict';
// The letters of a Super Chat become smaller until its text fits the card, down to 10.5 px. The widths here are made up from a table of letters.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cardPage, superChat, textOf, widthOf } = require('./fixtures/card-page.js');

const sizeOf = run => run.node.querySelector('.liveflow-danmaku-message').style.fontSize;
const limitOf = width => Math.min(width * .98, 1400);

test('a text that needs smaller letters is shown, although the header of its card is stretched', () => {
    for (const [width, height] of [[1280, 720], [684, 385], [480, 270], [1920, 1080]]) for (const mode of ['live', 'replay']) {
        const w = cardPage({ width, height, mode }), usual = Math.floor(limitOf(width) / 28), counts = [usual + 2, Math.floor(usual * 1.6), Math.floor(usual * 2.2)];
        for (const count of counts) {
            const run = w.launch(superChat(textOf('japanese', count), { id: `c${count}` }));
            assert.equal(run.refused, undefined, `${width} ${count}`);
            const size = Number.parseFloat(sizeOf(run));
            assert.ok(size >= 10.5 && size < 28, String(size));
            assert.ok(widthOf(textOf('japanese', count), size) <= limitOf(width) + 0.5, 'the whole text is on the card');
            assert.ok(Math.abs(run.node.own.width - 16 - widthOf(textOf('japanese', count), size)) < 0.5, 'and inside of its edges');
            for (const one of w.animations) w.after(one.duration);
            w.state.activeDanmaku.clear(); w.state.overlaySurface.children.length = 0;
        }
    }
});

test('a text that fits keeps its letters, and one that would need still smaller ones is refused as before', () => {
    for (const width of [1280, 480]) {
        const short = cardPage({ width, height: width * 9 / 16 }).launch(superChat(textOf('japanese', 10)));
        assert.equal(sizeOf(short), ''); assert.equal(short.node.querySelector('.liveflow-danmaku-special-header').style.alignSelf, undefined);
        const long = cardPage({ width, height: width * 9 / 16 }), edge = Math.floor(limitOf(width) / 10.5);
        assert.equal(long.launch(superChat(textOf('japanese', edge - 2))).refused, undefined);
        assert.equal(cardPage({ width, height: width * 9 / 16 }).launch(superChat(textOf('japanese', edge + 2))).refused, 'UNREPRESENTABLE_SPECIAL');
    }
});

test('a header that is too long itself, a sticker and the ordinary look are handled as before', () => {
    const name = textOf('japanese', 200);
    assert.equal(cardPage({ width: 480, height: 270 }).launch(superChat(textOf('japanese', 30), { authorName: name })).refused, 'UNREPRESENTABLE_SPECIAL');
    const sticker = superChat('', { messageType: 'superSticker', messageRuns: [], sticker: { alt: textOf('japanese', 40) } });
    const drawn = cardPage({ width: 480, height: 270 }).launch(sticker);
    assert.equal(drawn.node?.querySelector('.liveflow-danmaku-special-header')?.style.alignSelf, undefined);
    const plain = cardPage({ width: 480, height: 270, settings: { specialPresentationMode: 'NORMAL_APPEARANCE' } }).launch(superChat(textOf('japanese', 40)));
    assert.equal(plain.refused, undefined); assert.equal(sizeOf(plain), undefined);
});
