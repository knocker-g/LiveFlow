const test = require('node:test');
const assert = require('node:assert/strict');
const { em, av, settle, parse, page } = require('./fixtures/image-page.js');

// 70 emoji with names of six letters are over 300 letters: a comment that is only shown because its emoji are places.
const many = (from, count = 70) => parse(Array.from({ length: count }, (_, i) => from + i), { id: 'long' + from });
const start = async (options = {}) => { const w = page({ stored: { showAvatars: true }, latency: 60, ...options }); await settle(); return w; };
const order = w => w.urls().map(url => +/SYNTHETIC_(\d+)/.exec(url)[1]);

test('the emoji and the icon of a usual comment go before the emoji that only a comment with places waits for', async () => {
    const w = await start(), long = w.launch(many(100)); await w.go(150);
    assert.ok(w.requests.length > 0 && order(w).every(n => n >= 100), 'alone it has its pictures at once');
    const before = w.requests.length, usual = w.launch(parse([1, 2], { author: av(3) })); await w.go(1100);
    const after = order(w).slice(before), at = [1, 2, 3].map(n => after.indexOf(n));
    assert.ok(at.every(i => i >= 0), String(after));
    // At most the two that were on their way or granted by then come between.
    assert.ok(Math.max(...at) <= 4, String(after));
    assert.equal(usual.images(), 3);
    await w.go(1500);
    assert.ok(long.images() > 0);
});

test('an emoji that a usual comment waits for too keeps its turn, and what is there is not asked for again', async () => {
    const w = await start();
    w.launch(many(100)); await w.go(100);
    const before = w.requests.length, usual = w.launch(parse([169])); await w.go(400);
    assert.ok(order(w).slice(before).indexOf(169) <= 2 && order(w).includes(169), String(order(w)));
    assert.equal(usual.images(), 1);
    await w.go(6000);
    const seen = w.requests.length, first = order(w)[0], again = w.launch(parse([first, 169]));
    assert.equal(again.images(), 2, 'at once');
    await w.go(500);
    assert.equal(w.requests.length, seen);
    assert.equal(new Set(w.urls()).size, w.urls().length, 'one request for one image');
});

test('the same holds for comments that still wait to start', async () => {
    const w = await start();
    w.launch(parse(['first'], { author: av(9) })); await w.go(1500);
    w.requests.length = 0;
    w.ahead([many(100), parse([1], { author: av(2) })]); await w.go(900);
    const got = order(w);
    assert.ok(got.indexOf(1) >= 0 && got.indexOf(2) >= 0 && Math.max(got.indexOf(1), got.indexOf(2)) <= 3, String(got));
});

test('no emoji waits without end behind a stream of usual comments: its place gets the sign and the queue gets empty', async () => {
    const w = await start(), long = w.launch(many(100));
    for (let t = 0, n = 1; t < 3000; t += 150) { w.launch(parse([n++], { author: av(n) })); await w.go(150); }
    assert.equal((long.read().match(/\u22A0/g) ?? []).length + long.images(), 70, 'each place has its picture or the sign');
    await w.go(12000);
    const asked = w.requests.length;
    await w.go(12000);
    assert.equal(w.requests.length, asked);
    assert.equal([...w.timers.values()].length, 0, 'nothing is left waiting');
});

test('each grant is for one request at most, in its time, and has one end', async () => {
    const w = await start({ direct: true });
    for (let t = 0, n = 1; t < 20000; t += 250) { if (t % 2000 === 0) w.launch(many(1000 + t)); w.launch(parse([n++], { author: av(n) })); await w.go(250); }
    await w.go(12000);
    const asks = w.told.filter(m => m.kind === 'ASK').length, ends = w.told.filter(m => m.kind === 'DONE');
    assert.equal(new Set(ends.map(m => m.lease)).size, ends.length, 'no grant ends twice');
    assert.equal(ends.length, asks, 'and none is forgotten');
    assert.equal(ends.filter(m => m.end !== 'UNUSED').length, w.requests.length, 'a request has a grant of its own');
    assert.ok(ends.filter(m => m.end === 'UNUSED').length <= asks * .02, `${ends.filter(m => m.end === 'UNUSED').length} of ${asks}`);
    const at = w.requests.map(r => r.at), most = span => Math.max(...at.map((t, i) => at.filter((u, j) => j <= i && t - u <= span).length));
    assert.ok(most(1000) <= 6 && most(60000) <= 240);
});

test('with the budget of the Worker an icon has only a grant for icons, and a late grant is not used', async () => {
    const w = await start();
    let open; w.holdReply = new Promise(resolve => { open = resolve; });
    w.launch(many(100)); w.launch(parse([1], { author: av(2) })); await w.go(700);
    assert.equal(w.requests.length, 0);
    open(); w.holdReply = null; await w.go(1500);
    assert.ok(w.requests.length > 0);
    // The two grants of that time were over when they came. Requests began only with later ones, which were counted too.
    const spent = w.ext.local.get('cq44ImageBudget').m.reduce((n, row) => n + row[1], 0);
    assert.ok(spent >= w.requests.length + 2, `${spent} counted, ${w.requests.length} sent`);
});

test('when all places of the queue are taken, the last ones give way to a usual comment, and the queue is not longer', async () => {
    const w = await start(), crowd = [100, 200, 300, 400].map(n => w.launch(many(n)));
    await w.go(150);
    const usual = w.launch(parse([1], { author: av(2) }));
    assert.equal(usual.avatar, true, 'it has a place for its icon');
    await w.go(1200);
    assert.equal(usual.images(), 2);
    await w.go(4000);
    for (const long of crowd) assert.equal((long.read().match(/\u22A0/g) ?? []).length + long.images(), 70);
    // Usual comments do not push each other out.
    const v = await start({ hold: new Promise(() => {}) }), list = Array.from({ length: 80 }, (_, i) => v.launch(parse([500 + i])));
    await settle();
    assert.ok(list.slice(66).every(one => one.compact === 0), 'the ones after the end of the queue are not taken in');
    assert.ok(list.slice(0, 60).every(one => one.compact === 1));
});
