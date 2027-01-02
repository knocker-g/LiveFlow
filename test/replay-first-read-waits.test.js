'use strict';
// The first read of a replay waits for the shared limit, as after another video or beside another tab. Whatever happens to the video meanwhile, it must still start.
const test = require('node:test'), assert = require('node:assert/strict');
const { replay, service } = require('./fixtures/replay-world.js');
const rows = tag => Array.from({ length: 400 }, (_, i) => [i / 4, tag + i]);

// Another tab has just read, so the first read of this one is prepared and waits.
async function waiting({ position = 0 } = {}) {
    const other = await replay({ position: 0, reply: service(rows('other'), { stretch: 20 }) });
    await other.play(1);
    assert.equal(other.reads.length, 1);
    const s = await replay({ position, w: other.w, tab: 2, exact: true, reply: service(rows('c'), { stretch: 20 }) });
    await s.play(2);
    assert.ok(s.status().inFlight && s.reads.length === 0, 'the first read is prepared and not sent');
    return s;
}
// Everything that was shown belongs to its place, and nothing was asked for twice.
function sound(s, from) {
    const list = s.shown.slice(from);
    assert.ok(list.length > 5, 'comments are shown: ' + list.length);
    assert.ok(list.every(([, sec, now]) => Math.abs(sec - now) <= 1.5), 'each at its place');
    assert.equal(new Set(s.ids()).size, s.shown.length);
    assert.equal(s.reads.filter(r => r.asked === null && r.token === s.reads[0].token).length, 1, 'the first request goes out once');
    assert.equal(s.status().reason, 'NONE');
    assert.deepEqual(s.evidence().faults ?? [], []);
}
const acts = {
    'a seek forward': s => s.seek(50),
    'a seek back to the start': async s => { await s.play(1); await s.seek(0); },
    'seeks one after the other': async s => { await s.seek(30); await s.play(0.5); await s.seek(70); await s.play(0.5); await s.seek(50); },
    'a pause': async s => { s.film.paused = true; await s.play(4); s.film.paused = false; },
    'a seek during a pause': async s => { s.film.paused = true; await s.play(1); await s.seek(50); await s.play(1); s.film.paused = false; },
    'an advertisement': async s => { const at = s.film.position; s.film.ad = true; s.film.position = 0; await s.play(5); s.film.ad = false; s.film.position = at; },
    'a hidden tab': async s => { s.film.hidden = true; await s.play(4); s.film.hidden = false; }
};
for (const [name, act] of Object.entries(acts)) test(name + ' while the first read waits', async () => {
    const s = await waiting();
    await act(s);
    const from = s.shown.length;
    await s.play(45);
    sound(s, from);
});
test('an interruption that outlasts the wait sends nothing before it ends', async () => {
    for (const key of ['paused', 'ad', 'hidden']) {
        const s = await waiting();
        s.film[key] = true;
        await s.play(30);
        assert.equal(s.reads.length, 0, key);
        s.film[key] = false;
        await s.play(25);
        sound(s, 0);
    }
});
test('without an interruption the first read goes out when its turn comes, and covers the time from the beginning of the wait, as before', async () => {
    const s = await waiting();
    await s.play(28);
    assert.equal(s.reads[0]?.asked, null);
    assert.equal(s.shown[0][0], 'c0');
    assert.equal(new Set(s.ids()).size, s.shown.length);
    assert.equal(s.status().reason, 'NONE');
});
test('the next video of the same page waits with its first request unused', async () => {
    const first = await replay({ position: 0, reply: service(rows('a'), { stretch: 20 }) });
    await first.play(1);
    first.owner.cancel(); await first.settle();
    const s = await replay({ position: 0, w: first.w, page: first.page, n: 3, exact: true, reply: service(rows('c'), { stretch: 20 }) });
    await s.play(2);
    assert.ok(!s.status().inFlight && s.status().attempts === 0, 'nothing is prepared before the time that this page knows');
    await s.seek(50);
    await s.play(45);
    sound(s, 0);
});
