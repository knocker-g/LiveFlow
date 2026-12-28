const test = require('node:test');
const assert = require('node:assert/strict');
const { em, av, settle, parse, page } = require('./fixtures/image-page.js');

const DETAIL = { kind: 'liveflow-image-detail-v1' }, plain = value => JSON.parse(JSON.stringify(value));
async function start(options) { const w = page({ stored: { showAvatars: true }, latency: 50, ...options }); await settle(); return w; }
const total = d => d.ready + d.stopped + Object.values(d.faults).reduce((a, b) => a + b, 0);

test('the numbers follow the requests, and a question changes nothing', async () => {
    const w = await start();
    assert.deepEqual(plain(w.send(DETAIL)), { state: 'OK', wait: 0, icons: 'ON', stamps: 0, photos: 0, granted: 0, unused: 0, started: 0, ready: 0, stopped: 0, bytes: 0, unsized: 0,
        faults: { TIMEOUT: 0, NETWORK: 0, BUSY: 0, REFUSED: 0, ANSWER: 0, FORMAT: 0, OTHER: 0 }, last: '', ago: 0 });
    w.launch(parse(['x ', 1, 2], { author: av(1) })); await w.go(6000);
    const d = plain(w.send(DETAIL)), size = w.requests.reduce((sum, one) => sum + w.file(one.url).length, 0);
    assert.deepEqual([d.started, d.ready, d.stamps, d.photos, d.bytes, d.unsized], [w.requests.length, 3, 2, 1, size, 0]);
    assert.equal(d.granted, d.started + d.unused);
    const before = [w.requests.length, w.claimPorts, w.ext.writes, w.timers.size];
    for (let i = 0; i < 50; i++) w.send(DETAIL);
    assert.deepEqual([w.requests.length, w.claimPorts, w.ext.writes, w.timers.size], before);
    w.images.dispose();
});

test('failures are told by class, and a request that this page ended is not one', async () => {
    const w = await start({ latency: 5000 });
    w.launch(parse(['x ', 1])); await w.go(4000);
    let d = plain(w.send(DETAIL));
    assert.equal(d.last, 'TIMEOUT'); assert.ok(d.faults.TIMEOUT >= 1 && d.unsized >= 1);
    w.images.dispose();
    const net = await start({ latency: 0, fail: true });
    net.launch(parse(['x ', 1])); await net.go(4000);
    d = plain(net.send(DETAIL)); assert.equal(d.last, 'NETWORK'); assert.equal(total(d), d.started);
    net.images.dispose();
    const gone = await start({ latency: 800 });
    gone.launch(parse(['x ', 1])); await gone.go(400);
    assert.equal(gone.requests.length, 1);
    gone.images.lost('NAVIGATION'); await gone.go(2000);
    d = plain(gone.send(DETAIL));
    assert.deepEqual([d.started, d.stopped, d.last], [1, 1, '']);
    gone.images.dispose();
});

test('grants that are given back or lost with the Worker count as unused', async () => {
    const w = await start();
    const x = w.launch(parse(['x ', 1, 2, 3, 4], { author: av(1) }));
    await w.go(100); x.end(); w.images.lost('OWNER'); w.ext.worker(); await w.go(8000);
    const d = plain(w.send(DETAIL));
    assert.equal(d.granted, d.started + d.unused);
    w.images.dispose();
});

test('only the popup is answered, with numbers and fixed words', async () => {
    const w = await start();
    w.launch(parse(['words ', 1], { author: av(1) })); await w.go(3000);
    const popup = { id: 'x', url: 'chrome-extension://x/popup/popup.html' }, ask = (message, sender) => { let out; for (const f of w.listeners) f(message, sender, value => { out = value; }); return out; };
    assert.ok(ask(DETAIL, popup));
    for (const [message, sender] of [[DETAIL, { ...popup, id: 'y' }], [DETAIL, { ...popup, tab: { id: 1 } }], [DETAIL, { ...popup, url: 'https://www.youtube.com/' }], [DETAIL, undefined],
        [{ ...DETAIL, more: 1 }, popup], [{ kind: 'liveflow-image-detail-v2' }, popup]]) assert.equal(ask(message, sender), undefined);
    const text = JSON.stringify(ask(DETAIL, popup));
    assert.doesNotMatch(text, /http|ggpht|SYNTHETIC|words|blob/);
    for (const value of Object.values(ask(DETAIL, popup))) assert.ok(typeof value === 'number' || typeof value === 'object' || /^[A-Z_]*$/.test(value));
    w.images.dispose();
});
