const test = require('node:test');
const assert = require('node:assert/strict');
const { cardPage, superChat, textOf, widthOf } = require('./fixtures/card-page.js');
const { makeComments, run: schedule } = require('./fixtures/role-launch-order.js');
const { open, flush } = require('./fixtures/avoid-page.js');
const { acceptWideCard, computeSpecialSingleLineFit } = require('../src/scheduler-foundations.js');
const { CURRENT, SUPER_CHAT_MAXIMUM_WIDTH_PX, superChatMaximumSpeed } = require('../src/phase5-tuning.js');

const SURFACES = [[480, 270], [760, 428], [1280, 720], [1920, 1080]], LENGTHS = [40, 80, 120, 140, 160, 200, 250, 300], KINDS = ['japanese', 'latin', 'emoji', 'mixed'];
// The size of the letters and the height of a row, as the height of the video gives them.
const sizeOf = height => height < 432 ? 25 : 28, rowOf = height => height < 432 ? 28 : 32;
const LIMIT = 5760, near = (actual, expected, limit = 0.05) => assert.ok(Math.abs(actual - expected) <= limit, `${actual} is not ${expected}`);
// What is expected, written here again: the letters of any other comment, one line, and a highest speed by the length of the text in letters.
const fastest = length => length <= 40 ? 340 : length <= 80 ? 360 : length <= 120 ? 400 : length <= 160 ? 440 : 480;
const speedOf = run => (run.from - run.to) / run.duration * 1000;

for (const mode of ['live', 'replay']) for (const [width, height] of SURFACES) test(`${mode}, ${width} wide: each Super Chat up to the limit goes over the video whole, from the right edge until its last letter has left`, () => {
    let long = 0;
    for (const kind of KINDS) for (const count of LENGTHS) {
        const text = textOf(kind, count), f = cardPage({ width, height, mode }), run = f.launch(superChat(text)), name = `${kind} ${count}`, size = sizeOf(height);
        if (widthOf(text, size) + 16 > LIMIT) { assert.equal(run.refused, 'UNREPRESENTABLE_SPECIAL', name); assert.equal(f.animations.length, 0); continue; }
        assert.equal(run.refused, undefined, name);
        const words = run.node.querySelector('.liveflow-danmaku-message'), card = run.node.own;
        assert.equal(words.text, text, name); assert.equal(words.fontSize, size, name);
        // The box that was looked for a place is the box that is drawn.
        assert.equal(run.place.rectangle.width, card.width); assert.equal(run.place.rectangle.height, card.height);
        // A small picture shows who, how much and the text in one row, as long as that is not wider than the limit.
        const beside = widthOf(text, size) + 16 + (height < 432 ? run.node.querySelector('.liveflow-danmaku-special-header').content + 8 : 0);
        near(card.width, beside > LIMIT ? widthOf(text, size) + 16 : beside); assert.equal(run.node.style.maxWidth, 'none'); if (card.width > width) long++;
        assert.equal(run.from, width); assert.equal(run.to, -card.width);
        const limit = fastest(widthOf(text, size) / size); assert.ok(speedOf(run) <= limit + 1e-9, name); if (card.width > 2 * width) near(speedOf(run), limit, 0.1);
        assert.equal(run.place.rectangle.velocity <= limit, true);
        // The last letter is still to come when the card begins, is inside of the video later, and has left it at the end.
        const end = () => run.node.own.left + card.width;
        assert.ok(end() > width); f.after(run.duration * (card.width + width / 2) / (width + card.width)); near(end(), width / 2, 1);
        f.after(run.duration); near(end(), 0);
    }
    assert.ok(long > 10);
});

test('a header that is stretched to a long text is not taken for a long header', () => {
    for (const count of [45, 60, 119]) {
        const run = cardPage().launch(superChat(textOf('japanese', count)));
        assert.equal(run.place.specialFit.result, 'WIDE'); near(run.node.own.width, count * 28 + 16);
    }
});

test('the highest speed follows the length of the text in letters, with its steps at 40, 80, 120 and 160', () => {
    for (const size of [28, 19.6, 42]) for (const [length, speed] of [[1, 340], [40, 340], [40.01, 360], [80, 360], [80.01, 400], [120, 400], [120.01, 440], [160, 440], [160.01, 480], [300, 480]])
        assert.equal(superChatMaximumSpeed(length * size, size), speed, `${length} of ${size}`);
    // One step of a measured box is no letter.
    assert.equal(superChatMaximumSpeed(40 * 28 + 1 / 64, 28), 340); assert.equal(superChatMaximumSpeed(0, 28), 340);
    for (const bad of [[NaN, 28], [-1, 28], [100, 0], [100, NaN], [undefined, 28], ['100', 28]]) assert.equal(superChatMaximumSpeed(...bad), null);
    // The number of letters says nothing: 142 Latin letters are as long as 80 full-width ones.
    for (const [kind, count, speed] of [['japanese', 40, 340], ['japanese', 41, 360], ['japanese', 80, 360], ['japanese', 81, 400], ['japanese', 120, 400], ['japanese', 121, 440], ['japanese', 160, 440], ['japanese', 161, 480],
        ['latin', 71, 340], ['latin', 72, 360], ['latin', 142, 360], ['latin', 143, 400], ['emoji', 29, 340], ['emoji', 30, 360]])
        near(speedOf(cardPage({ width: 480, height: 270 }).launch(superChat(textOf(kind, count)))), speed, 0.1);
    // A long header makes the card longer, and not the text.
    const header = cardPage({ width: 1920, height: 1080 }).launch(superChat('ok', { authorName: textOf('japanese', 45) }));
    assert.equal(header.place.specialFit.maximumSpeed, 340); assert.equal(header.place.specialFit.result, 'FIT');
});

test('the limit counts the whole card: 5760 goes over the video, the next larger one does not', () => {
    const card = { headerNaturalWidth: 150, bodyNaturalWidth: 5744, maximumWidth: 1254, maximumCardWidth: SUPER_CHAT_MAXIMUM_WIDTH_PX };
    assert.equal(SUPER_CHAT_MAXIMUM_WIDTH_PX, LIMIT);
    assert.equal(acceptWideCard({ ...card, cardWidth: 5760, cardHeight: 68 }), true);
    for (const change of [{ cardWidth: 5760.01 }, { cardWidth: 5743 }, { cardWidth: NaN }, { cardWidth: Infinity }, { cardWidth: 0 }, { cardWidth: -1 }, { cardWidth: undefined }, { cardWidth: '5760' },
        { cardHeight: 0 }, { cardHeight: NaN }, { headerNaturalWidth: 1255 }, { headerNaturalWidth: NaN }, { bodyNaturalWidth: NaN }, { bodyNaturalWidth: 0 }, { maximumWidth: 0 }, { maximumCardWidth: NaN }])
        assert.equal(acceptWideCard({ ...card, cardWidth: 5760, cardHeight: 68, ...change }), false, JSON.stringify(change));
    assert.equal(acceptWideCard(), false);
    // 205 full-width letters are 5740 wide; one more is too many. Smaller letters are no way out.
    for (const [width, height] of SURFACES) {
        near(cardPage({ width, height }).launch(superChat(textOf('japanese', height < 432 ? 229 : 205))).node.own.width, height < 432 ? 5741 : 5756);
        assert.equal(cardPage({ width, height }).launch(superChat(textOf('japanese', height < 432 ? 230 : 206))).refused, 'UNREPRESENTABLE_SPECIAL');
    }
});

test('300 letters are read as one text, 301 stay outside as before', () => {
    const family = '👩‍👩‍👧';
    for (const [width, height] of SURFACES) {
        const run = cardPage({ width, height }).launch(superChat(textOf('latin', 300)));
        assert.equal(run.node.querySelector('.liveflow-danmaku-message').text, textOf('latin', 300)); near(run.node.own.width, 300 * 0.56 * sizeOf(height) + 16 + (height < 432 ? run.node.querySelector('.liveflow-danmaku-special-header').content + 8 : 0)); near(speedOf(run), 480, 0.1);
        assert.equal(cardPage({ width, height }).launch(superChat(textOf('latin', 301))).refused, 'CANDIDATE_GEOMETRY_INVALID');
        // One picture of several signs is one letter: 149 of them are 5716 wide.
        assert.equal(cardPage({ width, height }).launch(superChat(family.repeat(149))).place.specialFit.result, 'WIDE');
    }
});

test('images between the words count with the width of their own words', () => {
    const image = alt => ({ type: 'image', url: 'https://example.test/x.png', alt, isCustomEmoji: true }), words = textOf('japanese', 120);
    const run = cardPage().launch(superChat(words + ':cheer:', { messageRuns: [{ type: 'text', text: words }, image(':cheer:'), { type: 'text', text: 'です' }, image(':wave:')] }));
    assert.equal(run.node.querySelector('.liveflow-danmaku-message').text, words + ':cheer:です:wave:');
    near(run.node.own.width, widthOf(words + ':cheer:です:wave:') + 16); near(speedOf(run), 440, 0.1); assert.equal(run.place.specialFit.result, 'WIDE');
});

test('color, amount and author change nothing; a long header is shown; stickers, cards without text and the ordinary look keep their way', () => {
    const long = textOf('japanese', 150), of = (message, options) => cardPage(options).launch(message);
    for (const more of [{ colors: {} }, { colors: { bodyBackgroundColor: 0xFF123456 } }, { colors: { bodyBackgroundColor: 0xFF1E88E5, headerBackgroundColor: 0xFF1565C0 } }, { purchaseAmountText: '' }, { purchaseAmountText: '$500.00', authorRole: 'owner' }])
        assert.equal(of(superChat(long, more)).place.specialFit.result, 'WIDE', JSON.stringify(more));
    assert.equal(of(superChat('', { messageType: 'superSticker', messageRuns: [], sticker: { url: 'https://example.test/s.png', alt: long } })).refused, 'UNREPRESENTABLE_SPECIAL');
    for (const text of ['ok', long, '']) {
        const run = of(superChat(text, { authorName: textOf('japanese', 60), ...!text && { messageRuns: [] } })), header = run.node.querySelector('.liveflow-danmaku-special-header').content;
        assert.ok(header > 60 * 28); near(run.node.own.width, 16 + Math.max(header, text.length * 28 * (text === 'ok' ? 0.56 : 1)));
        // The speed still comes from the text alone.
        assert.equal(run.place.specialFit.maximumSpeed, text ? superChatMaximumSpeed(widthOf(text), 28) : undefined);
    }
    const plain = of(superChat(long, { authorName: '' }), { settings: { specialPresentationMode: 'NORMAL_APPEARANCE' } });
    near(plain.node.own.width, 150 * 28); assert.equal(plain.place.specialFit.result, 'FIT');
    near(of(superChat(long, { messageType: 'text', authorName: '' })).node.own.width, 150 * 28);
});

test('the letters of the card are those of the other comments at each size that can be chosen, and the amount has 80 % of it', () => {
    for (const percent of [70, 80, 100, 120, 150]) for (const count of [10, 100, 120, 121]) {
        const settings = { fontSizeMode: 'manual', fontScalePercent: percent }, size = 28 * percent / 100, text = textOf('japanese', count);
        const run = cardPage({ width: 480, height: 270, settings }).launch(superChat(text)), other = cardPage({ settings }).launch(superChat(text, { messageType: 'text' }));
        const of = name => run.node.querySelector('.liveflow-danmaku-' + name).fontSize;
        near(of('message'), size, 1e-9); assert.equal(of('message'), other.node.fontSize); near(of('author'), size, 1e-9); near(of('amount'), size * 0.8, 1e-9);
        near(run.node.own.width, Math.max(180, 16 + Math.max(count * size, run.node.querySelector('.liveflow-danmaku-special-header').content)));
        // The size of the letters does not change which step a text belongs to.
        assert.equal(run.place.specialFit.maximumSpeed, fastest(count));
    }
    // The limit is one of pixels, so large letters reach it sooner.
    const large = count => cardPage({ settings: { fontSizeMode: 'manual', fontScalePercent: 150 } }).launch(superChat(textOf('japanese', count))).refused;
    assert.deepEqual([136, 137].map(large), [undefined, 'UNREPRESENTABLE_SPECIAL']);
});

test('without a text, for a sticker and in the ordinary look the amount and the speed stay as they were', () => {
    const none = cardPage().launch(superChat('', { messageRuns: [] })), amount = none.node.querySelector('.liveflow-danmaku-amount');
    assert.equal(amount.style.fontSize, undefined); assert.equal(none.place.specialFit.maximumSpeed, undefined);
    const sticker = cardPage({ width: 480, height: 270 }).launch(superChat('', { messageType: 'superSticker', messageRuns: [], sticker: { url: 'https://example.test/s.png', alt: textOf('japanese', 16) } }));
    assert.equal(sticker.node.querySelector('.liveflow-danmaku-amount').style.fontSize, undefined); assert.equal(sticker.place.specialFit.maximumSpeed, undefined);
    for (const [message, settings] of [[superChat(textOf('japanese', 200)), { specialPresentationMode: 'NORMAL_APPEARANCE' }], [superChat(textOf('japanese', 200), { messageType: 'text' }), {}]])
        for (const [width, height] of SURFACES) near(speedOf(cardPage({ width, height, settings }).launch(message)), 340, 0.1);
});

test('a box that cannot be read, or that is smaller than its text, is not used', () => {
    for (const change of [{ width: NaN }, { width: 0 }, { width: 900 }, { width: 5761 }, { height: 0 }, { height: NaN }]) {
        const f = cardPage({ box: (own, node) => node.card ? { ...own, ...change } : own });
        assert.equal(f.launch(superChat(textOf('japanese', 150))).refused, 'UNREPRESENTABLE_SPECIAL', JSON.stringify(change)); assert.equal(f.animations.length, 0);
    }
});

test('a box that changed between the look and the launch is not drawn', () => {
    let more = 0;
    const f = cardPage({ box: (own, node) => node.card ? { ...own, width: own.width + more } : own }), message = superChat(textOf('japanese', 150));
    const proof = f.propose(message); more = 1;
    const result = f.renderer.renderDanmaku(message, f.state.rendererGeneration, f.video, { ...proof.candidates[0], density: 'NORMAL', geometryRevision: 1 }, f.state.runtimeSettings);
    assert.equal(result.status, 'drop'); assert.equal(f.animations.length, 0);
});

for (const [scale, scaleY] of [[0.5, 0.5], [0.533, 0.533], [0.8, 0.6], [1.5, 1.5]]) test(`shown at ${scale} × ${scaleY}: the limit and the way are those of the full size`, () => {
    for (const count of [40, 41, 150, 205, 206]) {
        const whole = cardPage().launch(superChat(textOf('japanese', count))), run = cardPage({ scale, scaleY }).launch(superChat(textOf('japanese', count)));
        assert.equal(run.refused, whole.refused); assert.equal(Boolean(whole.refused), count > 205); if (whole.refused) continue;
        near(run.to, whole.to); near(run.duration, whole.duration, 1); assert.equal(run.place.lane, whole.place.lane);
        assert.equal(run.place.specialFit.maximumSpeed, whole.place.specialFit.maximumSpeed);
    }
});

test('the rate of a replay counts once', () => {
    for (const rate of [0.5, 1, 1.5, 2]) for (const [width, height] of SURFACES) for (const count of [3, 40, 60, 100, 150, 200]) {
        const run = cardPage({ width, height, mode: 'replay', rate }).launch(superChat(textOf('japanese', count))), whole = cardPage({ width, height, mode: 'replay' }).launch(superChat(textOf('japanese', count)));
        near(speedOf(run) / speedOf(whole), rate, 0.002); assert.ok(speedOf(run) <= fastest(count) * rate + 1e-9);
        // The rate of the video says nothing about a live chat.
        near(speedOf(cardPage({ width, height, rate }).launch(superChat(textOf('japanese', count)))), speedOf(cardPage({ width, height }).launch(superChat(textOf('japanese', count)))), 1e-6);
    }
});

test('the whole length of the card keeps its rows: what follows does not run into it', () => {
    for (const [width, height] of SURFACES) for (const kind of ['text', 'superChat']) {
        const f = cardPage({ width, height }), first = f.launch(superChat(textOf('japanese', 100))), others = [];
        for (let i = 0; i < 100; i++) {
            const text = textOf('japanese', kind === 'text' ? 6 : [10, 170, 60, 130][i % 4]), run = f.launch(superChat(text, { id: 'n' + i, messageType: kind }), 'MAX_READABLE');
            if (!run.refused) others.push(run);
            f.after(200);
            const card = first.node.own;
            for (const { node } of others) {
                const b = node.own, high = Math.min(card.top + card.height, b.top + b.height) - Math.max(card.top, b.top);
                // 24 is the overlap that the existing rule allows at most.
                if (high > 0 && card.left + card.width > 0 && b.left < width) assert.ok(Math.min(card.left + card.width, b.left + b.width) - Math.max(card.left, b.left) <= 24.5, `${width} ${kind}`);
            }
        }
        assert.ok(others.length > 0);
    }
});

test('the long card keeps away from the rows of the subtitles', () => {
    for (const [width, height] of SURFACES) {
        const f = cardPage({ width, height }), row = rowOf(height), lines = Math.floor(height / row);
        f.captions.on = true;
        for (let i = 0; i < 12; i++) { const run = f.launch(superChat(textOf('japanese', 200), { id: 's' + i }), 'MAX_READABLE'); if (!run.refused) assert.ok(run.node.own.top + run.node.own.height <= (lines - 2) * row); f.after(1500); }
        assert.ok(f.animations.length > 0);
    }
});

// The real page part, Scheduler and area together.
const layout = node => {
    const size = n => { const own = n.style.fontSize, value = Number.parseFloat(own); return !own ? 28 : own.endsWith('em') ? value * 28 : value; };
    const text = n => n.data ?? n.childNodes.map(text).join('');
    const content = n => n.className.includes('special-header') ? n.childNodes.reduce((sum, x) => sum + content(x), 6 * (n.childNodes.length - 1))
        : n.className.includes('special-body') ? content(n.childNodes[0]) : widthOf(text(n), size(n));
    const isCard = n => n?.className?.split(' ').includes('liveflow-danmaku-special');
    const outer = n => Math.min(Number.parseFloat(n.style.maxWidth) || Infinity, Math.max(180, 16 + Math.max(...n.childNodes.map(content))));
    if (isCard(node)) return outer(node);
    return isCard(node.parentNode) && node.style.alignSelf !== 'flex-start' ? Math.max(content(node), outer(node.parentNode) - 16) : content(node);
};
async function show(messages, { area = null, ...options } = {}) {
    const w = await open({ textWidth: layout, ...options });
    // The mask needs a surface, which comes with the first comment.
    w.feed([{ ...superChat('ok', { id: 'first' }), timestampUsec: '0' }]); await w.pass(1500);
    if (area) await w.choose(...area);
    w.feed(messages); await w.pass(9000); await flush();
    return w;
}

test('an area that is kept free changes what is seen of the long card, and nothing of its launch', async () => {
    const messages = [150, 10, 200, 30, 250].map((count, i) => superChat(textOf('japanese', count), { id: 'm' + i })), area = [.6, .1, .9, .4];
    const plain = await show(messages), cut = await show(messages, { area });
    assert.equal(plain.hole(), null); assert.ok(cut.hole());
    assert.deepEqual(cut.calls.launches, plain.calls.launches); assert.deepEqual(cut.calls.events, plain.calls.events); assert.equal(cut.calls.network, 0);
    assert.deepEqual(plain.calls.launches.filter(x => x[4] === 'rendered').map(x => x[0]).sort(), ['first', 'm0', 'm1', 'm2', 'm3']);
    // 250 full-width letters are longer than the limit. They are counted as before.
    assert.deepEqual(plain.calls.events.filter(x => x[1] === 'STRUCTURAL_DROPPED').map(x => x.slice(2)), [['UNREPRESENTABLE_SPECIAL', 1]]);
});

test('a long red Super Chat is compared and passes a short blue one; an owner passes both of them', async () => {
    const blue = { bodyBackgroundColor: 0xFF1E88E5, headerBackgroundColor: 0xFF1565C0 };
    const w = await show([superChat('ok', { id: 'blue', colors: blue }), superChat(textOf('japanese', 200), { id: 'red' }),
        superChat('hello', { id: 'owner', messageType: 'text', authorRole: 'owner' })]);
    assert.deepEqual(w.calls.launches.filter(x => x[4] === 'rendered').map(x => x[0]), ['first', 'owner', 'red', 'blue']);
});

test('the first rule is not changed', () => {
    const of = bodyNaturalWidth => computeSpecialSingleLineFit({ headerNaturalWidth: 150, bodyNaturalWidth, maximumWidth: 1254.4, baseBodyFontSize: 28, minimumBodyFontSize: 10.5 }).result;
    assert.deepEqual([1254, 1255, 3345, 3346].map(of), ['FIT', 'SCALED', 'SCALED', 'UNREPRESENTABLE_SPECIAL']);
});

for (const mode of ['live', 'replay']) for (const [width, height] of SURFACES) test(`${mode}, ${width} wide: in the real Scheduler each comment has one end, and each card that began goes on to its last letter`, () => {
    const comments = makeComments({ rate: 6, seconds: 20, paid: .3, stickers: .1, seed: 3 }).map((c, i) => c.special && !c.sticker ? { ...c, width: [null, 5760, 1270, 400][i % 4] } : c);
    const r = schedule(comments, { mode, surface: { width, height }, tail: 30000 }), wide = comments.filter(c => c.width === 5760);
    assert.equal(r.unaccounted, 0); assert.equal(r.left.size, 0); assert.ok(r.mostEvaluations <= 10);
    assert.equal(r.launches.length + r.lost.size, comments.length); assert.equal(r.completed.size, r.launches.length);
    for (const c of comments) if (c.width === null) assert.ok(['structural', 'expired'].includes(r.lost.get(c.id))); else assert.notEqual(r.lost.get(c.id), 'structural');
    assert.ok(wide.some(c => r.completed.has(c.id)));
});
