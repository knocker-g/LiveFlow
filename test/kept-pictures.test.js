const test = require('node:test');
const assert = require('node:assert/strict');
const { em, av, settle, parse, page } = require('./fixtures/image-page.js');

const words = ['x ', 1, 2];
async function start(options) { const w = page({ stored: { showAvatars: true }, latency: 50, ...options }); await settle(); return w; }
// A comment with two stamps and an icon, and the time that its pictures need.
async function seen(w, parts = words, who = 1) { const x = w.launch(parse(parts, { author: av(who) })); await w.go(1500); return x; }
async function begun(options) { const w = await start(options), x = await seen(w); assert.equal(x.images(), 3); return { w, x, sent: w.requests.length }; }
// A new owner of the same page: its comments have another scope.
const leave = (w, reason) => { w.images.lost(reason); w.scope = {}; };
const addresses = w => w.blobs.size - w.revoked.length;

test('the pictures of a video stay while a new owner or the display comes back, and nothing is asked for again', async () => {
    for (const reason of ['OWNER', 'DISPLAY', 'AD']) {
        const { w, x, sent } = await begun();
        x.end(); leave(w, reason);
        // A retired owner is told again and again while the video stands still.
        for (let i = 0; i < 20; i++) w.images.lost(reason);
        assert.equal(addresses(w), 0, 'no address of a picture stays while nothing is shown');
        await w.go(60000);
        assert.equal(w.requests.length, sent, 'nothing is asked for meanwhile');
        const y = w.launch(parse(words, { author: av(1) }));
        assert.equal(y.images(), 3, reason);
        await w.go(1500);
        assert.equal(w.requests.length, sent);
        y.end(); w.images.dispose();
        assert.equal(addresses(w), 0);
    }
});

test('a pause that is longer than the life of the Worker: the pictures are there, and new ones follow the limits', async () => {
    for (const pause of [25000, 29000, 31000, 45000, 600000]) {
        const { w, x, sent } = await begun();
        x.end(); await w.go(pause);
        // From 30 s without a word the browser ends the Worker, and with it the owner.
        if (pause > 30000) { w.ext.worker(); leave(w, 'OWNER'); }
        await w.go(5000);
        const y = w.launch(parse([...words, 3], { author: av(1) }));
        assert.equal(y.images(), 3, String(pause));
        await w.go(3000);
        const z = await seen(w, [3], 1);
        assert.equal(z.images(), 2);
        assert.equal(w.requests.length, sent + 1);
    }
});

test('another video, an unknown one and a navigation leave nothing, whenever that is seen', async () => {
    const other = w => { w.target = 'B'; }, none = w => { w.target = null; };
    for (const change of [other, none]) for (const early of [true, false]) for (const reason of ['OWNER', 'DISPLAY']) {
        const { w, x, sent } = await begun();
        x.end();
        if (early) change(w);
        leave(w, reason);
        if (!early) change(w);
        const y = w.launch(parse(words, { author: av(1) }));
        assert.equal(y.images(), 0, `${reason} ${early}`);
        await w.go(3000);
        assert.equal(w.requests.length > sent, true);
        assert.equal(w.revoked.includes('blob:1'), true);
    }
    const { w, x, sent } = await begun();
    x.end(); leave(w, 'OWNER'); leave(w, 'NAVIGATION');
    // The same video, opened anew.
    await w.go(2000); const y = await seen(w);
    assert.deepEqual([y.images(), w.requests.length], [3, 2 * sent]);
});

test('A, B and A again: the pictures of the first visit do not come back', async () => {
    for (const told of [true, false]) {
        const { w, x, sent } = await begun();
        x.end();
        for (const video of ['B', 'A']) {
            // With the word of the page, and also if that word never came: the owner of the video before ends in any case.
            if (told) w.images.lost('NAVIGATION');
            w.target = video; leave(w, 'OWNER');
            await w.go(2000);
        }
        const y = w.launch(parse(words, { author: av(1) }));
        assert.equal(y.images(), 0);
        await w.go(3000);
        assert.equal(w.requests.length, 2 * sent);
    }
});

test('a request on its way and one that waits end with their owner; neither is taken over', async () => {
    for (const reason of ['OWNER', 'DISPLAY']) {
        const w = await start({ latency: 400 }), x = w.launch(parse([1, 2, 3, 4], { author: av(1) }));
        await w.go(100);
        assert.equal(w.requests.length, 2);
        x.live = false; leave(w, reason);
        assert.ok(w.requests.every(({ init }) => init.signal.aborted));
        x.end(); await w.go(5000);
        assert.equal(w.requests.length, 2);
        assert.equal(w.blobs.size, 0, 'what had not been checked is not kept');
        const y = w.launch(parse([1], {})); assert.equal(y.images(), 0);
        await w.go(3000); assert.equal(y.images(), 1);
    }
});

test('a grant that is here or on its way is given back and not used by the next owner', async () => {
    // The answer of the Worker is held until the owner has changed.
    let free; const held = new Promise(resolve => { free = resolve; });
    const w = await start({ holdReply: held }), x = w.launch(parse([1], {}));
    await w.go(10);
    x.live = false; leave(w, 'OWNER'); x.end();
    const y = w.launch(parse([2], {}));
    w.holdReply = undefined; free(); await w.go(5);
    assert.equal(w.ext.budget.state().n, 2, 'the grant of before stays spent, and the new comment has its own');
    await w.go(1000);
    assert.deepEqual(w.urls(), [em(2)]);
    assert.equal(y.images(), 1);
    assert.equal(w.ext.budget.state().leases, 0);
});

test('without a current owner, for an old attempt and while the page is hidden nothing is drawn', async () => {
    const { w, x, sent } = await begun();
    x.end(); leave(w, 'OWNER');
    w.ahead([parse(words, { author: av(1) })]); await w.go(3000);
    assert.equal(w.launch(parse(words, { author: av(1) }), { current: false }).images(), 0);
    assert.equal(w.launch(parse(words, { author: av(1) }), { confirm: false }).images(), 0);
    w.doc.hidden = true;
    assert.equal(w.launch(parse(words, { author: av(1) })).images(), 0);
    w.doc.hidden = false; w.on.visibilitychange();
    assert.equal(w.requests.length, sent);
    assert.equal(w.launch(parse(words, { author: av(1) })).images(), 3, 'the background does not end them either');
});

test('icons that are turned off meanwhile are not drawn from what was kept', async () => {
    const { w, x, sent } = await begun();
    x.end(); leave(w, 'DISPLAY'); w.icons(false);
    const y = w.launch(parse(words, { author: av(1) })); await w.go(1500);
    assert.deepEqual([y.avatar, y.images(), w.requests.length], [false, 2, sent]);
});

test('in a rest and with a used up hour the kept pictures are shown, and nothing is asked for', async () => {
    const minute = Math.floor(1e12 / 60000);
    for (const row of [{ v: 1, m: [[minute, 5, 5000]], until: 1e12 + 900000, step: 240000, open: false }, { v: 1, m: [[minute, 10800, 5000]], until: 0, step: 0, open: false }]) {
        const { w, x, sent } = await begun();
        x.end(); w.ext.local.set('cq44ImageBudget', row); w.ext.worker(); leave(w, 'OWNER');
        await w.go(5000);
        for (let i = 0; i < 5; i++) { const y = await seen(w, [...words, 50 + i]); assert.equal(y.images(), 3); assert.match(y.read(), i ? /:e5\d:/ : /\u22A0/, 'the first one learns of the rest, the others have the name'); y.end(); }
        assert.equal(w.requests.length, sent);
        assert.deepEqual(w.ext.local.get('cq44ImageBudget').m, row.m, 'no charge');
    }
});

test('what is kept follows the same limits over many owners, and the end of the page frees all', async () => {
    const w = await start({ direct: true, latency: 5 });
    let most = 0;
    for (let owner = 0; owner < 30; owner++) {
        for (let i = 0; i < 30; i++) { const x = w.launch(parse([1000 + owner * 30 + i], {})); await w.go(300); x.end(); }
        most = Math.max(most, addresses(w));
        leave(w, 'OWNER');
        assert.equal(addresses(w), 0);
    }
    assert.ok(most <= 700, String(most));
    // 900 kinds came, 700 may stay: the oldest are gone, the last ones are there.
    const sent = w.requests.length;
    assert.equal(w.launch(parse([1899], {})).images(), 1);
    const old = w.launch(parse([1000], {})); assert.equal(old.images(), 0);
    await w.go(500); assert.equal(w.requests.length, sent + 1);
    w.images.dispose();
    assert.equal(addresses(w), 0);
});
