const test = require('node:test');
const assert = require('node:assert/strict');
const { E, A, em, av, settle, parse, page, extension, emojiFile, color } = require('./fixtures/image-page.js');
const { png } = require('./fixtures/images.js');

async function start(options) { const w = page(options); await settle(); return w; }
// A Worker that has just started grants nothing for a second: it cannot know what was granted right before.
async function warm(options) { const w = await start(options); const x = w.launch(parse([90])); await w.go(3000); x.end(); w.requests.length = 0; return w; }

const kinds = w => w.requests.map(r => r.url.includes('yt4') ? 'icon' : 'emoji');

test('emoji and icons come as pictures by default, and switches of earlier versions change nothing', async () => {
    for (const stored of [undefined, { opacityPercent: 50 }, { showImages: false }, { showAvatars: true, showImages: false }]) {
        const w = await warm({ stored }), x = w.launch(parse(['x ', 1], { author: av(1) }));
        await w.go(500);
        assert.equal(x.images(), 2);
        assert.deepEqual(kinds(w).sort(), ['emoji', 'icon']);
    }
});

test('with icons off, emoji still come and an icon is neither asked for nor given a place', async () => {
    const off = { showAvatars: false };
    const w = await warm({ stored: off, settings: { showAvatars: false, emojiImages: true } });
    w.ahead([parse([3], { author: av(3) })]); await w.go(500);
    const x = w.launch(parse(['x ', 1], { author: av(1) }));
    await w.go(3000);
    assert.deepEqual([x.avatar, x.images(), x.node.childNodes.length], [false, 1, 1]);
    assert.deepEqual(kinds(w), ['emoji', 'emoji']);
});

test('a switch that is not read, or not read yet, holds icons back and lets emoji come', async () => {
    // The renderer falls back to its defaults then. The switch of the user still counts here.
    const w = await warm({ unreadable: true }), x = w.launch(parse(['x ', 1], { author: av(1) }));
    await w.go(3000);
    assert.deepEqual([x.avatar, x.images()], [false, 1]);
    assert.deepEqual(kinds(w), ['emoji']);
    w.unreadable = false; w.icons(true);
    const y = w.launch(parse(['y'], { author: av(2) })); await w.go(3000);
    assert.equal(y.images(), 1);
    const early = page({ direct: true, stored: { showAvatars: false } });
    early.launch(parse(['x ', 1], { author: av(1) })); await settle();
    assert.deepEqual(kinds(early), ['emoji']);
});

test('a request carries no credentials, no referrer, no redirect and only an exact known address', async () => {
    const w = await start({ direct: true });
    w.launch(parse([1], { author: av(1) }));
    await settle();
    for (const { init } of w.requests) {
        const { signal, ...rest } = init;
        assert.deepEqual(rest, { method: 'GET', mode: 'cors', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' });
        assert.ok(signal instanceof AbortSignal);
    }
    const before = w.requests.length;
    for (const url of [av(1).replace('yt4', 'yt3'), av(1) + '?a=1', av(1).replace('s32', 's88'), 'https://example.com/a']) w.launch(parse(['x'], { author: url }));
    await settle();
    assert.equal(w.requests.length, before);
});

test('turning icons off takes back waiting icons and ends one on its way; emoji go on and no budget comes back', async () => {
    let open;
    const w = await warm(); w.hold = new Promise(resolve => { open = resolve; });
    const x = w.launch(parse([1], { author: av(1) }));
    w.ahead([parse(['later'], { author: av(2) }), parse(['later'], { author: av(3) })]);
    await w.go(200);
    assert.deepEqual(kinds(w).sort(), ['emoji', 'icon']);
    w.icons(false);
    const by = kind => w.requests.filter((r, i) => kinds(w)[i] === kind);
    assert.equal(by('icon')[0].init.signal.aborted, true);
    assert.equal(by('emoji')[0].init.signal.aborted, false);
    open(); w.hold = null; await settle(); await w.go(500);
    assert.equal(x.images(), 1, 'the emoji of the same comment is there');
    const y = w.launch(parse([4], { author: av(4) })); await w.go(8000);
    assert.deepEqual([y.avatar, y.images()], [false, 1]);
    assert.equal(by('icon').length, 1);
    const spent = () => w.ext.local.get('cq44ImageBudget').m.reduce((n, row) => n + row[1], 0), before = spent();
    assert.ok(before >= 4);
    w.icons(true); await settle();
    const z = w.launch(parse(['z'], { author: av(5) })); await w.go(8000);
    assert.equal(z.images(), 1);
    assert.equal(by('icon').length, 2, 'only comments from now on ask again');
    assert.ok(spent() > before);
});

test('another setting does not touch running images, and the switch reaches every tab', async () => {
    const w = page({ latency: 50 }), v = page({ ext: w.ext, latency: 50, tab: 2 }); await settle();
    const both = async ms => { for (let t = 0; t < ms; t += 10) { await w.go(10); await v.go(10); } };
    await both(1500);
    const x = w.launch(parse([1], { author: av(1) })), y = v.launch(parse([2], { author: av(2) })); await both(1500);
    assert.deepEqual([x.images(), y.images()], [2, 2]);
    for (const one of [w, v]) one.icons(false);
    assert.deepEqual([x.images(), y.images()], [2, 2], 'what is drawn stays');
    w.requests.length = v.requests.length = 0;
    w.launch(parse([3], { author: av(3) })); v.launch(parse([4], { author: av(4) })); await both(1500);
    assert.deepEqual([kinds(w), kinds(v)], [['emoji'], ['emoji']]);
});

test('one request serves every use of the same image, and its address is released once', async () => {
    const w = await start({ direct: true }), x = w.launch(parse([1, 1, 1, 1]));
    await settle();
    assert.equal(x.read(), '[1][1][1][1]');
    const y = w.launch(parse([1]));
    assert.equal(y.images(), 1);
    assert.equal(w.requests.length, 1);
    x.end(); y.end();
    assert.deepEqual(w.revoked, []);
    w.images.dispose();
    assert.deepEqual(w.revoked, ['blob:1']);
});

test('no comment, no request: a comment that ended, is not confirmed or is not current gets none', async () => {
    const w = await start({ direct: true });
    w.launch(parse([1]), { confirm: false }); w.launch(parse([2]), { current: false });
    await settle();
    assert.equal(w.requests.length, 0);
    let open;
    const v = await start({ direct: true, hold: new Promise(resolve => { open = resolve; }) }), x = v.launch(parse([1]));
    x.end();
    assert.equal(v.requests[0].init.signal.aborted, true);
    open(); await settle();
    assert.equal(v.shown(), 0);
});

test('ads and the background stop loading; the same images then need no second request', async () => {
    const w = await start({ direct: true }), x = w.launch(parse([1]));
    await settle(); x.end();
    for (const leave of [() => w.images.lost('AD'), () => { w.doc.hidden = true; w.on.visibilitychange(); w.doc.hidden = false; }]) {
        const before = w.revoked.length;
        leave();
        assert.equal(w.revoked.length, before + 1);
        const y = w.launch(parse([1])); await settle();
        assert.equal(y.images(), 1); y.end();
    }
    assert.equal(w.requests.length, 1);
    w.doc.hidden = true; w.launch(parse([5])); await settle();
    assert.equal(w.requests.length, 1);
});

test('another video starts without the images of the one before', async () => {
    const w = await start({ direct: true }), x = w.launch(parse([1]));
    await settle(); x.end();
    w.target = 'B'; w.scope = {};
    w.launch(parse([1])); await settle();
    assert.equal(w.requests.length, 2);
    assert.deepEqual(w.revoked, ['blob:1']);
});

test('a wrong type, a damaged or an oversized file is never shown and is not asked for again', async () => {
    for (const [file, mime] of [[color, 'image/png'], [emojiFile, 'image/webp'], [Buffer.from('nothing'), 'image/png'], [png(200, 200), 'image/png'],
        [Buffer.concat([emojiFile, Buffer.alloc(70000)]), 'image/png'], [png(24, 24, [['tEXt', [1]]]), 'image/png']]) {
        const w = await start({ direct: true, file: () => file, mime: () => mime });
        for (let i = 0; i < 4; i++) { const x = w.launch(parse(['a', 1])); await w.go(1500); assert.equal(x.images(), 0); }
        assert.equal(w.requests.length, 1);
        assert.equal(w.shown(), 0);
        assert.equal(w.blobs.size, w.revoked.length);
    }
});

test('a picture that would change the size of a running comment is taken back', async () => {
    const w = await start({ direct: true, grow: 1 }), x = w.launch(parse(['t ', 1]));
    await settle();
    assert.equal(x.images(), 0);
    assert.equal(w.requests.length, 1);
});

test('a picture that comes after the player was scaled stays, and one that changes the comment still goes', async () => {
    for (const [grow, shown] of [[0, 1], [1, 0]]) {
        const w = await start({ direct: true, latency: 80, grow }), x = w.launch(parse(['t ', 1]));
        assert.equal(x.images(), 0);
        w.scale = 0.533; await w.go(400);
        assert.equal(w.requests.length, 1); assert.equal(x.images(), shown);
    }
});

test('a failing network is tried three times at most, with long rests', async () => {
    const w = await start({ direct: true, fail: true });
    for (let t = 0; t < 1500000; t += 5000) { w.launch(parse([1])).end; await w.go(5000); }
    assert.equal(w.requests.length, 3);
    const gaps = w.requests.slice(1).map((r, i) => r.at - w.requests[i].at);
    assert.ok(gaps[0] >= 60000 && gaps[1] >= 600000, String(gaps));
});

test('one page never goes beyond two at once, six a second, 240 a minute', async () => {
    const w = await start({ direct: true, latency: 80 });
    let flying = 0;
    for (let t = 0, n = 10; t < 90000; t += 150) { w.launch(parse([n++], { author: av(n) })); await w.go(150);
        flying = Math.max(flying, w.requests.filter(r => w.now() - r.at < 80).length); }
    const at = w.requests.map(r => r.at), most = span => Math.max(...at.map((t, i) => at.filter((u, j) => j <= i && t - u <= span).length));
    assert.ok(at.length > 200);
    assert.ok(flying <= 2 && most(1000) <= 6 && most(60000) <= 240, `${flying} ${most(1000)} ${most(60000)}`);
});

test('failures of the Worker leave the text alone, are told once in fixed words, and end by themselves', async () => {
    const w = await start({ noWorker: true });
    for (let i = 0; i < 40; i++) { const x = w.launch(parse(['a', i])); await w.go(1000); assert.equal(x.images(), 0); }
    assert.equal(w.requests.length, 0);
    assert.deepEqual([...new Set(w.status)], ['BLOCKED']);
    assert.deepEqual(JSON.parse(JSON.stringify(w.send({ kind: 'liveflow-image-state-v1' }))), { state: 'FAILING' });
    w.noWorker = false; await w.go(61000);
    w.launch(parse([98])); await w.go(3000);
    const y = w.launch(parse([99])); await w.go(1000);
    assert.equal(y.images(), 1);
    assert.equal(w.send({ kind: 'liveflow-image-state-v1' }).state, 'OK');
});

test('only the popup of this extension may ask for the state', async () => {
    const w = await start({ direct: true }), ask = { kind: 'liveflow-image-state-v1' };
    const from = sender => { let out; for (const run of w.listeners) run(ask, sender, value => { out = value; }); return out; };
    // What Chrome really gives is the id and the origin.
    const url = 'chrome-extension://x/popup/popup.html', origin = 'chrome-extension://x';
    for (const sender of [undefined, { id: 'y', url }, { id: 'x', url: 'https://www.youtube.com/watch' }, { id: 'x', url, tab: { id: 1 } },
        { id: 'x' }, { id: 'y', origin }, { id: 'x', origin: 'https://www.youtube.com' }, { id: 'x', origin, tab: { id: 1 } }, { id: 'x', origin, url: origin + '/other.html' }]) assert.equal(from(sender), undefined);
    assert.equal(w.send({ ...ask, more: 1 }), undefined);
    assert.ok(from({ id: 'x', url }));
    assert.ok(from({ id: 'x', origin }));
});

test('two tabs share one budget, and a page of another site gets nothing', async () => {
    const w = page({ latency: 50 }), v = page({ ext: w.ext, latency: 50, tab: 2 }); await settle();
    // The Worker lives on the clock of the first page. Both are moved together.
    for (let i = 0; i < 40; i++) { w.launch(parse([i])); v.launch(parse([100 + i])); for (let t = 0; t < 10; t++) { await w.go(10); await v.go(10); } }
    const at = [...w.requests, ...v.requests].map(r => r.at).sort((a, b) => a - b);
    assert.ok(w.requests.length && v.requests.length);
    at.forEach((t, i) => assert.ok(i < 6 || t - at[i - 6] > 1000, 'six a second for both together'));
    const bad = await start({ senderUrl: 'https://example.com/watch' });
    bad.launch(parse([1])); await bad.go(3000);
    assert.equal(bad.requests.length, 0);
});
