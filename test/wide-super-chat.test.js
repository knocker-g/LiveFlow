const test = require('node:test');
const assert = require('node:assert/strict');
const { cardPage, superChat, textOf, widthOf } = require('./fixtures/card-page.js');
const { makeComments, run: schedule } = require('./fixtures/role-launch-order.js');
const { open, flush } = require('./fixtures/avoid-page.js');
const { acceptWideCard, computeSpecialSingleLineFit } = require('../src/scheduler-foundations.js');
const { CURRENT, SUPER_CHAT_MAXIMUM_WIDTH_PX } = require('../src/phase5-tuning.js');

const SURFACES = [[480, 270], [760, 428], [1280, 720], [1920, 1080]], LENGTHS = [40, 80, 120, 140, 160, 200, 250, 300], KINDS = ['japanese', 'latin', 'emoji', 'mixed'];
const LIMIT = 2200, near = (actual, expected, limit = 0.05) => assert.ok(Math.abs(actual - expected) <= limit, `${actual} is not ${expected}`);
// What is expected, written here again: the old rule first, then the longer card at the smallest letters.
function expected(text, width) {
    const old = Math.min(width * 0.98, 1400), natural = Math.round(widthOf(text));
    if (natural <= old) return { kind: 'FIT', font: 28 };
    if (old / natural >= 0.375) return { kind: 'SCALED', font: 28 * old / natural };
    return widthOf(text, 10.5) + 16 <= LIMIT ? { kind: 'WIDE', font: 10.5 } : { kind: 'OUT' };
}

for (const mode of ['live', 'replay']) for (const [width, height] of SURFACES) test(`${mode}, ${width} wide: each Super Chat up to the limit goes over the video whole, from the right edge until its last letter has left`, () => {
    const seen = new Set();
    for (const kind of KINDS) for (const count of LENGTHS) {
        const text = textOf(kind, count), want = expected(text, width), f = cardPage({ width, height, mode }), run = f.launch(superChat(text)), name = `${kind} ${count}`;
        seen.add(want.kind);
        if (want.kind === 'OUT') { assert.equal(run.refused, 'UNREPRESENTABLE_SPECIAL', name); assert.equal(f.animations.length, 0); continue; }
        assert.equal(run.refused, undefined, name); assert.equal(run.place.specialFit.result, want.kind, name);
        const words = run.node.querySelector('.liveflow-danmaku-message'), card = run.node.own;
        assert.equal(words.text, text, name);
        near(Number.parseFloat(words.style.fontSize) || 28, want.font, 1e-9);
        // The box that was looked for a place is the box that is drawn.
        assert.equal(run.place.rectangle.width, card.width); assert.equal(run.place.rectangle.height, card.height);
        assert.ok(card.width <= LIMIT); if (want.kind === 'WIDE') { near(card.width, widthOf(text, 10.5) + 16); assert.equal(run.node.style.maxWidth, 'none'); }
        assert.equal(run.from, width); assert.equal(run.to, -card.width);
        assert.ok((run.from - run.to) / run.duration * 1000 <= CURRENT.maximumSpeed + 1e-9, name);
        // The last letter is still to come when the card begins, is inside of the video later, and has left it at the end.
        const end = () => run.node.own.left + card.width;
        assert.ok(end() > width); f.after(run.duration * (width + card.width - width / 2) / (width + card.width)); near(end(), width / 2, 1);
        f.after(run.duration); near(end(), 0);
    }
    assert.ok(seen.has('WIDE'));
});

test('a header that is stretched to a long text is not taken for a long header', () => {
    for (const count of [45, 60, 119]) {
        const run = cardPage().launch(superChat(textOf('japanese', count))), size = Number.parseFloat(run.node.querySelector('.liveflow-danmaku-message').style.fontSize);
        assert.equal(run.place.specialFit.result, 'SCALED'); near(size, 1254.4 / count, 1e-9); assert.ok(size > 10.5);
        // The card holds its text and both edges.
        near(run.node.own.width, 1254.4 + 16);
    }
});

test('the limit counts the whole card: 2200 goes over the video, the next larger one does not', () => {
    const card = { headerNaturalWidth: 150, bodyNaturalWidth: 2184, maximumWidth: 1254, maximumCardWidth: SUPER_CHAT_MAXIMUM_WIDTH_PX };
    assert.equal(SUPER_CHAT_MAXIMUM_WIDTH_PX, LIMIT);
    assert.equal(acceptWideCard({ ...card, cardWidth: 2200, cardHeight: 68 }), true);
    for (const change of [{ cardWidth: 2200.01 }, { cardWidth: 2183 }, { cardWidth: NaN }, { cardWidth: Infinity }, { cardWidth: 0 }, { cardWidth: -1 }, { cardWidth: undefined }, { cardWidth: '2200' },
        { cardHeight: 0 }, { cardHeight: NaN }, { headerNaturalWidth: 1255 }, { headerNaturalWidth: NaN }, { bodyNaturalWidth: NaN }, { bodyNaturalWidth: 0 }, { maximumWidth: 0 }, { maximumCardWidth: NaN }])
        assert.equal(acceptWideCard({ ...card, cardWidth: 2200, cardHeight: 68, ...change }), false, JSON.stringify(change));
    assert.equal(acceptWideCard(), false);
    // 208 full-width letters are 2184 wide at the smallest size; one more is too many.
    for (const [width, height] of SURFACES) {
        near(cardPage({ width, height }).launch(superChat(textOf('japanese', 208))).node.own.width, 2200);
        assert.equal(cardPage({ width, height }).launch(superChat(textOf('japanese', 209))).refused, 'UNREPRESENTABLE_SPECIAL');
    }
});

test('300 letters are read as one text, 301 stay outside as before', () => {
    const family = '👩‍👩‍👧';
    for (const [width, height] of SURFACES) {
        const run = cardPage({ width, height }).launch(superChat(textOf('latin', 300)));
        assert.equal(run.node.querySelector('.liveflow-danmaku-message').text, textOf('latin', 300)); near(run.node.own.width, 300 * 0.56 * 10.5 + 16);
        assert.equal(cardPage({ width, height }).launch(superChat(textOf('latin', 301))).refused, 'CANDIDATE_GEOMETRY_INVALID');
        // One picture of several signs is one letter: 150 of them are 2173 wide.
        assert.equal(cardPage({ width, height }).launch(superChat(family.repeat(150))).place.specialFit.result, 'WIDE');
    }
});

test('images between the words count with the width of their own words', () => {
    const image = alt => ({ type: 'image', url: 'https://example.test/x.png', alt, isCustomEmoji: true }), words = textOf('japanese', 120);
    const run = cardPage().launch(superChat(words + ':cheer:', { messageRuns: [{ type: 'text', text: words }, image(':cheer:'), { type: 'text', text: 'です' }, image(':wave:')] }));
    assert.equal(run.node.querySelector('.liveflow-danmaku-message').text, words + ':cheer:です:wave:');
    near(run.node.own.width, widthOf(words + ':cheer:です:wave:', 10.5) + 16); assert.equal(run.place.specialFit.result, 'WIDE');
});

test('color, amount and author change nothing; stickers, long headers, cards without text and the ordinary look keep their way', () => {
    const long = textOf('japanese', 150), of = (message, options) => cardPage(options).launch(message);
    for (const more of [{ colors: {} }, { colors: { bodyBackgroundColor: 0xFF123456 } }, { colors: { bodyBackgroundColor: 0xFF1E88E5, headerBackgroundColor: 0xFF1565C0 } }, { purchaseAmountText: '' }, { purchaseAmountText: '$500.00', authorRole: 'owner' }])
        assert.equal(of(superChat(long, more)).place.specialFit.result, 'WIDE', JSON.stringify(more));
    assert.equal(of(superChat('', { messageType: 'superSticker', messageRuns: [], sticker: { url: 'https://example.test/s.png', alt: long } })).refused, 'UNREPRESENTABLE_SPECIAL');
    for (const text of ['ok', long]) assert.equal(of(superChat(text, { authorName: textOf('japanese', 60) })).refused, 'UNREPRESENTABLE_SPECIAL');
    assert.equal(of(superChat('', { messageRuns: [], authorName: textOf('japanese', 60) })).refused, 'UNREPRESENTABLE_SPECIAL');
    const plain = of(superChat(long, { authorName: '' }), { settings: { specialPresentationMode: 'NORMAL_APPEARANCE' } });
    near(plain.node.own.width, 150 * 28); assert.equal(plain.place.specialFit.result, 'FIT');
    near(of(superChat(long, { messageType: 'text', authorName: '' })).node.own.width, 150 * 28);
});

test('a smaller letter that was chosen in the settings stays the smallest letter', () => {
    const run = cardPage({ settings: { fontSizeMode: 'manual', fontScalePercent: 80 } }).launch(superChat(textOf('japanese', 150)));
    assert.equal(run.node.querySelector('.liveflow-danmaku-message').style.fontSize, '10.5px');
});

test('a box that cannot be read, or that is smaller than its text, is not used', () => {
    for (const change of [{ width: NaN }, { width: 0 }, { width: 900 }, { height: 0 }, { height: NaN }]) {
        const f = cardPage({ box: (own, node) => node.card && node.style.maxWidth === 'none' ? { ...own, ...change } : own });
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
    for (const count of [150, 208, 209]) {
        const whole = cardPage().launch(superChat(textOf('japanese', count))), run = cardPage({ scale, scaleY }).launch(superChat(textOf('japanese', count)));
        assert.equal(run.refused, whole.refused); assert.equal(Boolean(whole.refused), count > 208); if (whole.refused) continue;
        near(run.to, whole.to); near(run.duration, whole.duration, 1); assert.equal(run.place.lane, whole.place.lane);
    }
});

test('a replay at another speed moves the long card within the same limits as any comment', () => {
    for (const rate of [0.5, 1, 1.5, 2]) for (const [width, height] of SURFACES) {
        const run = cardPage({ width, height, mode: 'replay', rate }).launch(superChat(textOf('japanese', 200))), speed = (run.from - run.to) / run.duration * 1000;
        assert.ok(speed <= CURRENT.maximumSpeed * rate + 1e-9 && speed >= CURRENT.minimumSpeed * rate - 1); near(run.to, -(200 * 10.5 + 16));
    }
});

test('the whole length of the card keeps its rows: what follows does not run into it', () => {
    for (const [width, height] of SURFACES) for (const kind of ['text', 'superChat']) {
        const f = cardPage({ width, height }), first = f.launch(superChat(textOf('japanese', 200))), others = [];
        for (let i = 0; i < 100; i++) {
            const text = textOf('japanese', kind === 'text' ? 6 : [10, 150][i % 2]), run = f.launch(superChat(text, { id: 'n' + i, messageType: kind }), 'MAX_READABLE');
            if (!run.refused) others.push(run);
            f.after(100);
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
        const f = cardPage({ width, height }), lines = Math.floor(height / 32);
        f.captions.on = true;
        for (let i = 0; i < 12; i++) { const run = f.launch(superChat(textOf('japanese', 200), { id: 's' + i }), 'MAX_READABLE'); if (!run.refused) assert.ok(run.node.own.top + 68 <= (lines - 2) * 32); f.after(1500); }
        assert.ok(f.animations.length > 0);
    }
});

// The real page part, Scheduler and area together.
const layout = node => {
    const text = n => n.data ?? n.childNodes.map(text).join(''), size = n => Number.parseFloat(n.style.fontSize) || 28;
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

test('a long red Super Chat is compared and passes a short blue one; an owner does not pass any of them', async () => {
    const blue = { bodyBackgroundColor: 0xFF1E88E5, headerBackgroundColor: 0xFF1565C0 };
    const w = await show([superChat('ok', { id: 'blue', colors: blue }), superChat(textOf('japanese', 140), { id: 'red' }),
        superChat('hello', { id: 'owner', messageType: 'text', authorRole: 'owner' })]);
    assert.deepEqual(w.calls.launches.filter(x => x[4] === 'rendered').map(x => x[0]), ['first', 'red', 'blue', 'owner']);
});

test('the first rule is not changed', () => {
    const of = bodyNaturalWidth => computeSpecialSingleLineFit({ headerNaturalWidth: 150, bodyNaturalWidth, maximumWidth: 1254.4, baseBodyFontSize: 28, minimumBodyFontSize: 10.5 }).result;
    assert.deepEqual([1254, 1255, 3345, 3346].map(of), ['FIT', 'SCALED', 'SCALED', 'UNREPRESENTABLE_SPECIAL']);
});

for (const mode of ['live', 'replay']) for (const [width, height] of SURFACES) test(`${mode}, ${width} wide: in the real Scheduler each comment has one end, and each card that began goes on to its last letter`, () => {
    const comments = makeComments({ rate: 6, seconds: 20, paid: .3, stickers: .1, seed: 3 }).map((c, i) => c.special && !c.sticker ? { ...c, width: [null, 2200, 1270, 400][i % 4] } : c);
    const r = schedule(comments, { mode, surface: { width, height }, tail: 30000 }), wide = comments.filter(c => c.width === 2200);
    assert.equal(r.unaccounted, 0); assert.equal(r.left.size, 0); assert.ok(r.mostEvaluations <= 10);
    assert.equal(r.launches.length + r.lost.size, comments.length); assert.equal(r.completed.size, r.launches.length);
    for (const c of comments) if (c.width === null) assert.ok(['structural', 'expired'].includes(r.lost.get(c.id))); else assert.notEqual(r.lost.get(c.id), 'structural');
    assert.ok(wide.some(c => r.completed.has(c.id)));
});
