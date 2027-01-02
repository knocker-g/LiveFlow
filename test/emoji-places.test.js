const test = require('node:test');
const assert = require('node:assert/strict');
const { overlay, core, em, settle, page } = require('./fixtures/image-page.js');
const { cardPage } = require('./fixtures/card-page.js');

const NAME = ':_channel_a:'; // 12 letters: 25 of them are 300
const LETTER = '\u3042', SIGN = '\u22A0', FAMILY = '\u{1F469}\u200D\u{1F467}';
// A message as the reader of the chat makes it. A number is a member emoji, a string is text.
function read(type, parts, { name = NAME, custom = true, url = em } = {}) {
    return core.ChatMessage.fromRenderer({ id: 'id', authorName: { simpleText: 'fixture' },
        message: { runs: parts.map(p => typeof p === 'string' ? { text: p } : { emoji: { isCustomEmoji: custom, shortcuts: [name], image: { thumbnails: [{ url: url(p) }] } } }) },
        purchaseAmountText: { simpleText: '¥1,000' }, bodyBackgroundColor: 0xFFE62117, headerBackgroundColor: 0xFFD00000 }, type);
}
const stamps = (count, kinds = 5) => Array.from({ length: count }, (_, i) => 1 + i % kinds), letters = count => LETTER.repeat(count);
const normal = message => overlay.normalizeDanmakuMessage(message);
const all = node => [node, ...node.children.flatMap(all)];
const signs = node => all(node).filter(n => /linear-gradient/.test(n.style.cssText ?? '')).length;
const places = node => all(node).filter(n => n.style.cssText?.includes('width:1.2em')).length;
const settings = { showUsernames: false, emojiImages: true };

test('a comment of up to 300 letters with the names of its emoji is as before', () => {
    for (const type of ['text', 'superChat']) for (const parts of [[letters(300)], stamps(25), [letters(288), 1], [FAMILY.repeat(300)]]) {
        const value = normal(read(type, parts));
        assert.ok(value);
        assert.equal('emojiPlaces' in value, false);
        assert.equal(value.messageRuns.length, parts.length);
    }
});

test('above it each member emoji counts as one letter: 300 together, 100 emoji', () => {
    const cases = [[stamps(26), true], [stamps(99), true], [stamps(100), true], [stamps(101), false],
        [[letters(201), ...stamps(99)], true], [[letters(202), ...stamps(99)], false], [[letters(201), ...stamps(100)], false], [[letters(1), ...stamps(101)], false], [[...stamps(50), letters(20), ...stamps(51)], false],
        [[letters(200), ...stamps(100)], true], [[letters(150), ...stamps(100), letters(51)], false], [[letters(299), 1], true], [[letters(300), 1], false],
        [[FAMILY.repeat(200), ...stamps(100)], true], [[FAMILY.repeat(201), ...stamps(100)], false], [[letters(301)], false]];
    for (const type of ['text', 'superChat']) for (const [i, [parts, fits]] of cases.entries()) assert.equal(normal(read(type, parts))?.emojiPlaces ?? null, fits ? true : null, `${type} ${i}`);
});

test('the limit of 100 is for the second count alone: with short names more emoji are shown as before', () => {
    for (const type of ['text', 'superChat']) for (const [count, name, places] of [[99, ':ab:', true], [100, ':ab:', true], [101, ':ab:', null], [100, ':a:', false], [101, '::', false], [150, '::', false], [151, '::', null]]) {
        const value = normal(read(type, stamps(count), { name }));
        assert.equal(value && value.emojiPlaces === true, places, `${type} ${count} ${name}`);
        if (value) assert.equal(value.messageRuns.length, count);
    }
});

test('99 and 100 emoji are drawn with all their places, 101 are not drawn', () => {
    for (const size of [{}, { width: 684, height: 385 }]) for (const type of ['text', 'superChat']) for (const count of [99, 100, 101]) {
        const run = cardPage({ settings, ...size }).launch(read(type, stamps(count)));
        if (count > 100) assert.equal(run.refused, 'CANDIDATE_GEOMETRY_INVALID'); else assert.equal(places(run.node), count);
    }
});

test('only the emoji of members with a known address are places; any other one counts by its name', () => {
    assert.equal(normal(read('text', stamps(26), { custom: false })), null, 'an emoji of the platform');
    assert.equal(normal(read('text', stamps(26), { url: n => `https://example.invalid/${n}` })), null, 'an unknown address');
    const message = read('text', stamps(26));
    for (const run of message.messageRuns) run.url += '?';
    assert.equal(normal(message), null, 'an address that was changed');
    const mixed = read('text', [letters(270), ...stamps(26)]);
    mixed.messageRuns[1].isCustomEmoji = false;
    assert.equal(normal(mixed), null, '270 + 12 + 25');
    mixed.messageRuns[0].text = letters(263);
    assert.equal(normal(mixed)?.emojiPlaces, true, '263 + 12 + 25');
});

test('a Super Sticker has no such places', () => {
    const message = { ...read('superChat', stamps(26)), messageType: 'superSticker', sticker: { url: 'https://example.invalid/s', alt: 'a' } };
    assert.equal(normal(message), null);
});

test('too large inputs end early', () => {
    const marks = length => 'a' + '\u0301'.repeat(length - 1);
    assert.equal(normal(read('text', [marks(9600), ...stamps(26)]))?.emojiPlaces, true);
    assert.equal(normal(read('text', [marks(9601), ...stamps(26)])), null);
    assert.equal(normal(read('text', [marks(5000), 1, marks(4601), ...stamps(26)])), null, 'all texts together');
    let looked = 0;
    const message = read('text', stamps(5000)), run = message.messageRuns[101];
    Object.defineProperty(run, 'type', { get() { looked++; return 'image'; } });
    assert.equal(normal(message), null);
    assert.equal(looked, 0, 'nothing behind the 101st emoji is read');
});

test('every emoji has a place with a sign when no picture can come, and the names are never drawn', () => {
    const plan = framed => ({ plan: () => ({ avatar: false, compact: () => false, framed: () => framed }), offer() {}, measured() {}, launched() {} });
    for (const images of [null, plan(false)]) for (const emojiImages of [true, false]) for (const type of ['text', 'superChat']) {
        const run = cardPage({ images, settings: { ...settings, emojiImages } }).launch(read(type, [LETTER, ...stamps(100)]));
        assert.equal(places(run.node), 100); assert.equal(signs(run.node), 100);
        assert.equal(Math.round(run.node.own.width), Math.round(28 + 100 * 1.2 * 28) + (type === 'text' ? 0 : 16));
        const boxes = all(run.node).filter(n => n.style.cssText?.includes('width:1.2em'));
        assert.ok(boxes.every(box => box.children.length === 1 && /overflow:hidden/.test(box.style.cssText)), 'nothing but the sign');
    }
});

test('the places keep their size whatever is known of the pictures, and the comment is measured once', () => {
    let known = true;
    const images = { plan: () => ({ avatar: false, compact: () => known, framed: () => true }), offer() {}, measured() {} };
    const w = cardPage({ images, settings }), entry = { id: 'a', footprint: {}, payload: { message: read('text', stamps(60)) } };
    const look = () => w.renderer.getCandidateProof(entry, { exclusionRegions: [] }, require('../src/scheduler-foundations.js').getDensityVisualPolicy('NORMAL'));
    const first = look(), append = w.state.overlaySurface.appendChild; let built = 0;
    w.state.overlaySurface.appendChild = function (node) { built++; return append.call(this, node); };
    known = false;
    assert.equal(look().candidates[0].rectangle.width, first.candidates[0].rectangle.width);
    assert.equal(built, 0);
});

test('the launch hands the places over, and draws the sign itself where nobody will bring a picture', () => {
    const given = [];
    const images = { plan: () => ({ avatar: false, compact: () => false, framed: run => run.url === em(1) }), offer: (_node, _message, slots) => given.push(slots), measured() {}, launched() {} };
    const run = cardPage({ images, settings }).launch(read('text', stamps(30, 2)), 'NORMAL', true);
    assert.equal(given.length, 1);
    assert.equal(given[0].filter(slot => slot.places && slot.compact && slot.box).length, 15);
    assert.equal(given[0].filter(slot => !slot.box).length, 15);
    assert.equal(signs(run.node), 15);
    given.length = 0;
    cardPage({ images, settings }).launch(read('text', stamps(2, 1)), 'NORMAL', true);
    assert.equal(given[0].filter(slot => slot.places).length, 0, 'not for a short comment');
});

test('the longest card of a Super Chat stays 5760 px', () => {
    for (const [size, last] of [[{}, 85], [{ width: 684, height: 385 }, 109]]) for (const [count, fits] of [[last, true], [last + 1, false]]) {
        const run = cardPage({ settings, ...size }).launch(read('superChat', [letters(count), ...stamps(100)]));
        if (fits) assert.ok(run.node.own.width <= 5760 && run.node.own.width > 5700, String(run.node.own.width)); else assert.equal(run.refused, 'UNREPRESENTABLE_SPECIAL');
    }
});

test('pictures come into the places by the usual path, and a sign stays where one does not', async () => {
    const w = page({ direct: true, file: url => url === em(2) ? Buffer.from('no picture') : require('./fixtures/image-page.js').emojiFile }); await settle();
    const x = w.launch(read('text', stamps(30, 3)));
    assert.equal(x.compact, 30);
    await w.go(3000);
    assert.equal(w.requests.length, 3, 'one request for each picture');
    assert.equal(x.images(), 20);
    assert.equal(x.read().split(SIGN).length - 1, 10);
});

test('a place is never left empty: refused, ended early, or not even asked', async () => {
    const seen = x => x.read().split(SIGN).length - 1;
    // The Worker cannot be reached.
    let w = page({ noWorker: true }); await settle();
    let x = w.launch(read('text', stamps(30))); await w.go(5000);
    assert.equal(x.images() + seen(x), 30);
    // More kinds than may wait: the others have their sign at once.
    w = page({ direct: true, latency: 100000 }); await settle();
    x = w.launch(read('text', stamps(100, 100)));
    assert.ok(seen(x) >= 100 - 66, String(seen(x)));
    await w.go(120000);
    assert.equal(x.images() + seen(x), 100);
    // The images end while the comment is still there. A short comment stays quiet, as before.
    w = page({ direct: true, latency: 1000 }); await settle();
    x = w.launch(read('text', stamps(30))); const short = w.launch(read('text', [1]));
    w.images.lost('OTHER'); await w.go(2000);
    assert.equal(seen(x), 30); assert.equal(seen(short), 0);
    // The page is done before the comment is handed over.
    w = page({ direct: true }); await settle();
    w.images.dispose();
    const box = new w.doc.root.constructor('span');
    w.images.offer(new w.doc.root.constructor('div'), {}, [{ box, compact: true, places: true }], null);
    assert.equal(box.childNodes.length, 1);
    // The page is done between the hand-over and the launch.
    w = page({ direct: true }); await settle();
    const node = new w.doc.root.constructor('div'), late = new w.doc.root.constructor('span');
    w.images.offer(node, {}, [{ box: late, compact: true, places: true }], null);
    assert.equal(late.childNodes.length, 0);
    w.images.dispose(); w.images.launched({ node }, () => ({}));
    assert.equal(late.childNodes.length, 1);
});
