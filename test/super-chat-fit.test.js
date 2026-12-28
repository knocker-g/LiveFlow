'use strict';
// A card with a header that is too long itself, a sticker and the ordinary look. The text never gets smaller letters: see wide-super-chat.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cardPage, superChat, textOf } = require('./fixtures/card-page.js');

const sizeOf = run => run.node.querySelector('.liveflow-danmaku-message').style.fontSize;

test('a header that is too long itself, a sticker and the ordinary look are handled as before', () => {
    const name = textOf('japanese', 200);
    assert.equal(cardPage({ width: 480, height: 270 }).launch(superChat(textOf('japanese', 30), { authorName: name })).refused, 'UNREPRESENTABLE_SPECIAL');
    const sticker = superChat('', { messageType: 'superSticker', messageRuns: [], sticker: { alt: textOf('japanese', 40) } });
    const drawn = cardPage({ width: 480, height: 270 }).launch(sticker);
    assert.equal(drawn.node?.querySelector('.liveflow-danmaku-special-header')?.style.alignSelf, undefined);
    const plain = cardPage({ width: 480, height: 270, settings: { specialPresentationMode: 'NORMAL_APPEARANCE' } }).launch(superChat(textOf('japanese', 40)));
    assert.equal(plain.refused, undefined); assert.equal(sizeOf(plain), undefined);
});
