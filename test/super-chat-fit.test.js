'use strict';
// A card with a header that is longer than the video, a sticker and the ordinary look. The text never gets smaller letters: see wide-super-chat.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cardPage, superChat, textOf } = require('./fixtures/card-page.js');

const sizeOf = run => run.node.querySelector('.liveflow-danmaku-message').style.fontSize;

test('a name that is longer than the video goes over it as a whole, up to the width of the longest card', () => {
    for (const mode of ['live', 'replay']) for (const [width, height] of [[411.43, 240], [480, 270], [1280, 720]]) for (const messageRuns of [undefined, []]) {
        const of = count => cardPage({ width, height, mode }).launch(superChat('ありがとう', { authorName: textOf('japanese', count), ...messageRuns && { messageRuns } }));
        for (const count of [20, 60, 180]) {
            const run = of(count), header = run.node.querySelector('.liveflow-danmaku-special-header');
            assert.equal(run.refused, undefined, `${mode} ${width} ${count}`);
            // Nothing is cut or made shorter, and the box that was looked for a place is the one that is drawn.
            assert.equal(run.node.querySelector('.liveflow-danmaku-author').text, textOf('japanese', count));
            assert.ok(run.node.own.width >= header.content + 16); assert.equal(run.place.rectangle.width, run.node.own.width);
            assert.equal(run.from, width); assert.equal(run.to, -run.node.own.width);
        }
        assert.equal(of(240).refused, 'UNREPRESENTABLE_SPECIAL');
    }
});

test('a sticker and the ordinary look are handled as before', () => {
    const sticker = superChat('', { messageType: 'superSticker', messageRuns: [], sticker: { alt: textOf('japanese', 40) } });
    const drawn = cardPage({ width: 480, height: 270 }).launch(sticker);
    assert.equal(drawn.node?.querySelector('.liveflow-danmaku-special-header')?.style.alignSelf, undefined);
    const plain = cardPage({ width: 480, height: 270, settings: { specialPresentationMode: 'NORMAL_APPEARANCE' } }).launch(superChat(textOf('japanese', 40)));
    assert.equal(plain.refused, undefined); assert.equal(sizeOf(plain), undefined);
});
