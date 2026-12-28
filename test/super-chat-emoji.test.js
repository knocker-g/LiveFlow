const test = require('node:test');
const assert = require('node:assert/strict');
const { overlay, core, getImageCandidate, E, A, em, av, settle, page } = require('./fixtures/image-page.js');
const { cardPage, widthOf } = require('./fixtures/card-page.js');
const { CURRENT } = require('../src/phase5-tuning.js');

// A message as the reader of the chat makes it. A number is a member emoji, a string is text.
function read(type, parts, { author, custom = true, url = em, alt = p => `:e${p}:`, more = {} } = {}) {
    return core.ChatMessage.fromRenderer({ id: 'id', authorName: { simpleText: 'fixture' }, authorPhoto: { thumbnails: author ? [{ url: author }] : [] },
        message: { runs: parts.map(p => typeof p === 'string' ? { text: p } : { emoji: { isCustomEmoji: custom, shortcuts: [alt(p)], image: { thumbnails: [{ url: url(p) }] } } }) },
        purchaseAmountText: { simpleText: '¥1,000' }, bodyBackgroundColor: 0xFFE62117, headerBackgroundColor: 0xFFD00000, ...more }, type);
}
const paid = (parts, options) => read('superChat', parts, options);
const sticker = (parts, options) => read('superSticker', parts, { more: { sticker: { thumbnails: [{ url: 'https://lh3.googleusercontent.com/SYNTHETIC_S' }], accessibility: { accessibilityData: { label: 'a sticker' } } } }, ...options });
const speedOf = run => (run.from - run.to) / run.duration * 1000;
const near = (actual, expected, limit = 0.05) => assert.ok(Math.abs(actual - expected) <= limit, `${actual} is not ${expected}`);
async function start(options) { const w = page({ direct: true, ...options }); await settle(); return w; }
// A first comment tells which video is watched. Before it nothing is asked for ahead.
async function begun(options) { const w = await start(options); w.launch(read('text', [900], {})).end(); await settle(); w.requests.length = 0; return w; }

test('the reader and both normal forms keep the mark of a member emoji in a Super Chat', () => {
    const message = paid(['x ', 1]), normal = overlay.normalizeDanmakuMessage(message);
    assert.equal(normal.messageType, 'superChat');
    for (const run of [message.messageRuns[1], normal.messageRuns[1], overlay.getRenderableMessageRuns(normal, {})[1]]) assert.equal(getImageCandidate(run, E), em(1));
});

test('a member emoji in a Super Chat comes as a picture, in a place that has its size from the start', async () => {
    const w = await start(), x = w.launch(paid(['thanks ', 1, ' ', 2]));
    assert.equal(x.compact, 2);
    await settle();
    assert.deepEqual(w.urls(), [em(1), em(2)]);
    assert.equal(x.images(), 2);
    assert.match(x.read(), /^thanks \[\d+\] \[\d+\]$/);
    // The same emoji of another comment, paid or not, is no second request.
    w.launch(paid([1])); w.launch(read('text', [2], {})); await settle();
    assert.equal(w.requests.length, 2);
    x.end(); assert.equal(x.images(), 0);
});

test('a waiting Super Chat has its emoji asked for ahead, and it starts with the picture', async () => {
    const w = await begun(), message = paid(['ahead ', 1], { author: av(1) });
    w.ahead([message]); await settle();
    assert.deepEqual(w.urls(), [em(1)]);
    const x = w.launch(message);
    assert.equal(x.images(), 1);
    await settle(); assert.deepEqual(w.urls(), [em(1)]);
});

test('an admitted Super Chat has the head of the waiting comments looked at, a sticker has not', async () => {
    const w = await begun();
    w.ahead([]); const reads = w.aheadReads;
    w.images.admitted(overlay.normalizeDanmakuMessage(sticker([1]))); await w.go(10);
    assert.equal(w.aheadReads, reads);
    w.images.admitted(overlay.normalizeDanmakuMessage(paid(['x', 1]))); await w.go(10);
    assert.equal(w.aheadReads, reads + 1);
});

test('the icon of a paid comment and everything of a sticker stay without a request and without a place', async () => {
    const w = await begun(), list = [paid(['text'], { author: av(1) }), sticker([3], { author: av(3) }), sticker([], { author: av(4) })];
    assert.equal(getImageCandidate(overlay.normalizeDanmakuMessage(list[0]), A), av(1), 'an icon that a usual comment would show');
    w.ahead(list); await settle();
    for (const message of list) { const x = w.launch(message); await settle(); assert.deepEqual([x.avatar, x.compact, x.images()], [false, 0, 0]); }
    assert.equal(w.requests.length, 0);
    const x = w.launch(paid([5], { author: av(5) })); await settle();
    assert.deepEqual([x.avatar, x.images(), w.urls()], [false, 1, [em(5)]]);
});

test('other emoji and addresses that are not known exactly keep their words and are not asked for', async () => {
    const w = await begun();
    for (const message of [paid(['a ', 1], { custom: false }), paid(['a ', 1], { url: () => 'https://example.com/SYNTHETIC=w24-h24-c-k-nd' }), paid(['a ', 1], { url: p => em(p) + '?a=1' }), paid(['a ', 1], { url: p => em(p).replace('yt3', 'yt4') })]) {
        w.ahead([message]); const x = w.launch(message); await settle();
        assert.equal(x.read(), 'a :e1:'); assert.equal(x.images(), 0);
    }
    assert.equal(w.requests.length, 0);
});

test('pictures that can not come leave the words, and the limits count them like any other', async () => {
    const none = await start({ direct: false, noWorker: true });
    let last;
    for (let i = 0; i < 8; i++) { last = none.launch(paid(['a ', i])); await none.go(1000); assert.equal(last.images(), 0); }
    assert.equal(none.requests.length, 0); assert.equal(last.compact, 0); assert.equal(last.read(), 'a :e7:');
    // Many at once: never more than two on their way, six a second, 240 a minute.
    const w = page({ latency: 40 }); await settle(); await w.go(2000);
    let n = 100;
    for (let i = 0; i < 700; i++) { const a = w.launch(paid([n++])), b = w.launch(paid([n++])); await w.go(100); a.end(); b.end(); }
    const at = w.requests.map(r => r.at), most = span => Math.max(...at.map((t, i) => at.slice(i).filter(u => u - t <= span).length));
    assert.ok(at.length > 200); assert.ok(most(1000) <= 6, `${most(1000)}`); assert.ok(most(60000) <= 240, `${most(60000)}`);
});

test('ads, an ended comment, one that is not current and one that is not confirmed ask for nothing', async () => {
    const w = await begun({ playing: false });
    w.ahead([paid([1])]); await settle();
    w.launch(paid([2]), { confirm: false }); w.launch(paid([3]), { current: false }); await settle();
    assert.equal(w.requests.length, 0);
    w.doc.hidden = true; w.launch(paid([4])); await settle(); assert.equal(w.requests.length, 0); w.doc.hidden = false;
    const x = w.launch(paid([5])); await settle(); assert.equal(x.images(), 1);
    x.end(); w.images.lost('AD'); assert.equal(w.revoked.length, w.blobs.size);
});

for (const mode of ['live', 'replay']) for (const [width, height] of [[480, 270], [1280, 720]]) test(`${mode}, ${width} wide: the place, the length and the speed of a card count its emoji, and the launch is as wide as the proof`, async () => {
    for (const look of ['CARD', 'NORMAL_APPEARANCE']) for (const count of [1, 20, 60, 100, 160]) {
        const w = await start(), f = cardPage({ width, height, mode, images: w.images, settings: { emojiImages: true, showAvatars: true, specialPresentationMode: look } });
        const run = f.launch(paid(['応援 ', ...Array.from({ length: count }, (_, i) => i + 1)], { author: av(1), alt: () => 'e' }));
        const text = widthOf('応援 ') + count * 1.2 * 28, limit = Math.min(width * CURRENT.specialMaximumWidthFraction, CURRENT.specialMaximumWidthPx), scale = Math.min(1, limit / text);
        if (look === 'CARD' && scale * 28 < CURRENT.specialMinimumBodyFontSize) { assert.equal(run.refused, 'UNREPRESENTABLE_SPECIAL'); continue; }
        assert.equal(run.refused, undefined, `${look} ${count}`);
        assert.equal(run.place.rectangle.width, run.node.own.width);
        assert.equal(run.place.rectangle.height, run.node.own.height);
        assert.ok(speedOf(run) <= CURRENT.maximumSpeed + 1e-9);
        assert.equal(run.to, -run.node.own.width);
        if (look === 'CARD') near(run.node.own.width, Math.max(Math.min(16 + text * scale, scale < 1 ? Infinity : limit), run.node.querySelector('.liveflow-danmaku-special-header').content + 16, 180), 0.5);
    }
});

test('emoji that can not come count with the width of their words, the choice of the proof holds for the launch', async () => {
    const w = await start({ direct: false, noWorker: true });
    for (let i = 0; i < 8; i++) { w.launch(paid([50 + i])); await w.go(1000); }
    const parts = ['応援 ', 1, 2, 3], f = cardPage({ images: w.images, settings: { emojiImages: true } }), run = f.launch(paid(parts, { alt: p => `:a long name ${p}:` }));
    const expected = widthOf('応援 ') + 3 * widthOf(':a long name 1:');
    near(run.node.querySelector('.liveflow-danmaku-message').content, expected);
    assert.equal(run.node.querySelector('.liveflow-danmaku-message').text, '応援 :a long name 1::a long name 2::a long name 3:');
    // Between proof and launch the picture became possible or impossible: the place keeps the size of the proof.
    const later = await start(), g = cardPage({ images: later.images, settings: { emojiImages: true } }), message = paid(['x ', 1]), proof = g.propose(message);
    later.target = 'B';
    const result = g.renderer.renderDanmaku(message, g.state.rendererGeneration, g.video, { ...proof.candidates[0], density: 'NORMAL', geometryRevision: 1 }, g.state.runtimeSettings);
    assert.equal(result.status, 'rendered'); assert.equal(g.animations.at(-1).node.own.width, proof.candidates[0].rectangle.width);
});

test('cards with emoji keep the distance of the collision rules, one behind the other and beside usual comments', async () => {
    const w = await start(), f = cardPage({ width: 760, height: 428, images: w.images, settings: { emojiImages: true } });
    const allowance = 24; let placed = 0;
    for (let i = 0; i < 60; i++) {
        f.launch(i % 3 ? read('text', ['usual ', 1 + i], {}) : paid(['応援 ', ...Array.from({ length: 1 + (i * 7) % 40 }, (_, k) => 200 + k)]));
        for (let k = 0; k < 4; k++) {
            f.after(100);
            const boxes = f.animations.filter(run => run.node.isConnected && f.now() < run.at + run.duration).map(run => run.node.own); placed = Math.max(placed, boxes.length);
            for (const [n, a] of boxes.entries()) for (const b of boxes.slice(n + 1)) {
                if (a.top + a.height <= b.top + 1 || b.top + b.height <= a.top + 1) continue;
                const x = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
                assert.ok(x <= allowance + 1, `${x}`);
            }
        }
    }
    assert.ok(placed >= 5, `${placed}`);
});
