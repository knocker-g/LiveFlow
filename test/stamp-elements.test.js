const test = require('node:test');
const assert = require('node:assert/strict');
const { em, settle, page, core } = require('./fixtures/image-page.js');
const { png } = require('./fixtures/images.js');

// A picture that is ready is drawn as one element: the place itself. The nodes are those of the real renderer.
const NAME = ':_channel_a:', SIGN = '\u22A0';
const read = (type, parts) => core.ChatMessage.fromRenderer({ id: 'id', authorName: { simpleText: 'fixture' },
    message: { runs: parts.map(p => typeof p === 'string' ? { text: p } : { emoji: { isCustomEmoji: true, shortcuts: [NAME], image: { thumbnails: [{ url: em(p) }] } } }) },
    purchaseAmountText: { simpleText: '¥1,000' }, bodyBackgroundColor: 0xFFE62117, headerBackgroundColor: 0xFFD00000 }, type);
const stamps = count => Array.from({ length: count }, (_, i) => 1 + i % 5);
async function start(options) { const w = page({ latency: 20, mode: 'live', ...options }); await settle(); return w; }
// All five pictures are here.
async function warm(options) { const w = await start(options), x = w.launch(read('text', ['x ', ...stamps(5)])); await w.go(3000); assert.equal(x.images(), 5); x.end(); return w; }
const letters = x => x.node.all('img').concat(x.node.all('span')).filter(n => /width:1\.2em/.test(n.style.cssText ?? ''));
const KINDS = [['text', ['x ', 1, 2]], ['superChat', ['x ', 1, 2]], ['text', stamps(100)], ['superChat', stamps(100)]];

test('a stamp that is ready is one element, in a usual comment, a card and the longest comment', async () => {
    const w = await warm();
    for (const [type, parts] of KINDS) {
        const count = parts.filter(Number.isInteger).length, x = w.launch(read(type, parts), { built: true }), pictures = x.node.all('img');
        assert.equal(pictures.length, count);
        for (const picture of pictures) {
            assert.equal(picture.childNodes.length, 0);
            assert.match(picture.parentNode.className, /liveflow-danmaku-message/, 'no box around it');
            assert.match(picture.style.cssText, /box-sizing:border-box;width:1\.2em;/);
            assert.ok(w.blobs.has(picture.src)); assert.equal(picture.alt, NAME); assert.equal(picture.decoding, 'sync');
        }
        assert.equal(letters(x).length, count);
        x.end();
        assert.equal(x.images(), 0);
    }
    assert.equal(w.requests.length, 5);
    w.images.dispose(); assert.equal(w.blobs.size, w.revoked.length);
});

test('the card in one row on a small replay has them too', () => {
    const { cardPage } = require('./fixtures/card-page.js');
    const url = em(1), offered = [];
    const images = { plan: () => ({ avatar: false, compact: () => true, framed: () => true, ready: run => run.url === url }), offer: (_n, _m, slots) => offered.push(slots), measured() {}, launched() {} };
    const w = cardPage({ width: 411.43, height: 231.43, mode: 'replay', images, settings: { showUsernames: false } });
    const run = w.launch(read('superChat', ['x ', 1, 2]), 'NORMAL', true);
    assert.match(run.node.className, /one-row/);
    assert.equal(offered[0].filter(slot => slot.whole).length, 1);
    assert.equal(offered[0].filter(slot => slot.box && !slot.whole).length, 1);
});

test('a picture that is not ready has the usual place, and comes into it', async () => {
    const w = await start(), x = w.launch(read('text', ['x ', 1, 2]), { built: true });
    assert.equal(x.images(), 0);
    assert.deepEqual(letters(x).map(n => [n.tag, n.attrs.role, n.attrs['aria-label'], n.childNodes.length]), [['span', 'img', NAME, 0], ['span', 'img', NAME, 0]]);
    await w.go(3000);
    assert.equal(x.images(), 2);
    assert.ok(x.node.all('img').every(n => n.parentNode.attrs.role === 'img' && n.alt === NAME));
    x.end(); w.images.dispose(); assert.equal(w.blobs.size, w.revoked.length);
});

test('a launch that is not confirmed or not current never gets an address, and keeps its places with their names', async () => {
    for (const how of [{ confirm: false }, { current: false }]) for (const parts of [['x ', 1, 2], stamps(60)]) {
        const w = await warm(), count = parts.filter(Number.isInteger).length, x = w.launch(read('text', parts), { built: true, ...how });
        assert.equal(x.images(), 0, JSON.stringify(how));
        const places = letters(x);
        assert.equal(places.length, count);
        assert.ok(places.every(n => n.tag === 'span' && n.attrs.role === 'img' && n.attrs['aria-label'] === NAME));
        w.images.dispose();
    }
});

test('a picture that is gone at the launch or fails at its first use leaves a place with the sign', async () => {
    let w = await warm(), x = w.launch(read('text', stamps(30)), { built: true }); assert.equal(x.images(), 30); x.end();
    w.images.lost('AD'); w.images.lost('NAVIGATION');
    x = w.launch(read('text', stamps(30)), { built: true });
    assert.deepEqual([x.images(), letters(x).length], [0, 30]);
    x.end(); w.images.dispose();
    // The picture is drawn anew after a rest, and the browser can not decode it again.
    w = await warm(); w.images.lost('AD');
    w.decode = async () => { throw Error('x'); };
    x = w.launch(read('text', stamps(30)), { built: true });
    assert.equal(x.images(), 30);
    await w.go(100);
    assert.equal(x.images(), 0);
    assert.equal(x.read().split(SIGN).length - 1, 30);
    assert.ok(letters(x).every(n => n.tag === 'span' && n.attrs['aria-label'] === NAME));
    x.end(); w.images.dispose(); assert.equal(w.blobs.size, w.revoked.length);
});

test('a picture that goes between the plan and the launch: the place is the usual one at once, and the picture comes into it', async () => {
    const w = await warm(), create = w.doc.createElement;
    w.doc.createElement = tag => { w.doc.createElement = create; w.images.lost('NAVIGATION'); return create(tag); };
    const x = w.launch(read('text', ['x ', 1, 2]), { built: true });
    assert.deepEqual(letters(x).map(n => [n.tag, n.attrs['aria-label']]), [['span', NAME], ['span', NAME]]);
    await w.go(3000);
    assert.equal(x.images(), 2);
    assert.ok(x.node.all('img').every(n => n.parentNode.attrs.role === 'img'));
    x.end(); w.images.dispose(); assert.equal(w.blobs.size, w.revoked.length);
});

test('while it is on the screen and after: the same as with the usual two elements', async () => {
    for (const [end, stay] of [[w => w.images.lost('NAVIGATION'), 40], [w => w.images.lost('OWNER'), 40], [w => w.images.dispose(), 0]]) {
        const seen = [];
        for (const built of [false, true]) {
            const w = await warm(), x = w.launch(read('text', stamps(40)), { built });
            assert.equal(x.images(), 40);
            end(w);
            const now = [x.images(), x.read(), w.blobs.size - w.revoked.length];
            assert.equal(now[0], stay);
            if (!stay) { assert.equal(x.read().split(SIGN).length - 1, 40); assert.equal(now[2], 0); }
            if (built && !stay) assert.equal(letters(x).length, 40);
            x.end(); w.images.dispose();
            assert.equal(w.blobs.size, w.revoked.length, 'every address is given back');
            seen.push(now);
        }
        assert.deepEqual(seen[1], seen[0]);
    }
});

test('the end of a comment builds nothing', async () => {
    const w = await warm(), x = w.launch(read('text', stamps(100)), { built: true }), create = w.doc.createElement, cloned = w.cloned;
    let made = 0;
    w.doc.createElement = tag => { made++; return create(tag); };
    x.end();
    assert.deepEqual([made, w.cloned - cloned], [0, 0]);
    w.images.dispose();
});

test('a picture that is not square keeps the usual two elements', async () => {
    const w = await start({ file: () => png(24, 12) }), x = w.launch(read('text', ['x ', 1])); await w.go(3000); const came = x.images(); x.end();
    const y = w.launch(read('text', ['x ', 1]), { built: true });
    assert.equal(y.images(), came);
    assert.ok(y.node.all('img').every(n => n.parentNode.attrs.role === 'img'));
    y.end(); w.images.dispose();
});
