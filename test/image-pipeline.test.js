const test = require('node:test');
const assert = require('node:assert/strict');
const { E, A, em, av, settle, parse, page, extension, emojiFile, color } = require('./fixtures/image-page.js');
const { png } = require('./fixtures/images.js');

async function start(options) { const w = page(options); await settle(); return w; }
// A Worker that has just started grants nothing for a second: it cannot know what was granted right before.
async function warm(options) { const w = await start(options); const x = w.launch(parse([90])); await w.go(3000); x.end(); w.requests.length = 0; return w; }

test('OFF, OFF of the earlier version, and an unreadable switch ask for nothing at all', async () => {
    for (const options of [{ stored: { showImages: false } }, { earlierOff: true }, { stored: { showImages: false }, earlierOff: false }, { unreadable: true }]) {
        const w = await start(options);
        w.ahead([parse([3])]);
        const x = w.launch(parse(['x ', 1], { author: av(1) }));
        await w.go(5000);
        assert.deepEqual([w.requests.length, w.claimPorts, w.timers.size, x.images(), x.avatar, x.compact], [0, 0, 0, 0, false, 0]);
        assert.equal(x.read(), 'x :e1:');
    }
});

test('images are on by default; a choice of ON wins over OFF of the earlier version', async () => {
    for (const options of [{}, { stored: { opacityPercent: 50 } }, { stored: { showImages: true }, earlierOff: true }]) {
        const w = await warm(options), x = w.launch(parse(['x ', 1], { author: av(1) }));
        await w.go(500);
        assert.equal(x.images(), 2);
        assert.equal(w.requests.length, 2);
    }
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

test('turning images off ends requests and pictures now; turning them on again gives no budget back', async () => {
    let open;
    const w = await warm(); w.hold = new Promise(resolve => { open = resolve; });
    const x = w.launch(parse([1]));
    await w.go(200);
    assert.equal(w.requests.length, 1);
    w.switch(false);
    assert.equal(w.requests[0].init.signal.aborted, true);
    open(); w.hold = null; await settle();
    assert.equal(x.images(), 0);
    w.launch(parse([2])); w.ahead([parse([3])]); await w.go(4000);
    assert.equal(w.requests.length, 1);
    const spent = () => w.ext.local.get('cq44ImageBudget').m.reduce((n, row) => n + row[1], 0);
    await w.go(6000);
    assert.ok(spent() >= 1);
    w.switch(true); await settle();
    const y = w.launch(parse([4])); await w.go(500);
    assert.equal(y.images(), 1);
    await w.go(6000);
    assert.ok(spent() >= 2);
});

test('a change of another setting, or of the old switch once a choice is stored, does not touch running images', async () => {
    const w = await start({ direct: true, stored: { showImages: true } }), x = w.launch(parse([1]));
    await settle();
    w.earlier(true);
    assert.equal(x.images(), 1);
    const v = await start({ direct: true }), y = v.launch(parse([1]));
    await settle();
    v.earlier(true);
    v.launch(parse([2])); await settle();
    assert.equal(v.requests.length, 1);
    y.end();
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
    const url = 'chrome-extension://x/popup/popup.html';
    for (const sender of [undefined, { id: 'y', url }, { id: 'x', url: 'https://www.youtube.com/watch' }, { id: 'x', url, tab: { id: 1 } }]) assert.equal(from(sender), undefined);
    assert.equal(w.send({ ...ask, more: 1 }), undefined);
    assert.ok(from({ id: 'x', url }));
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
