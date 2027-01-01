'use strict';
// A replay that recovers after a seek, or after its tab was hidden, may have to wait for the shared limit. Whatever happens meanwhile, it must go on.
const test = require('node:test'), assert = require('node:assert/strict');
const { replay, service } = require('./fixtures/replay-world.js');
const rows = (tag, to, each = 4) => Array.from({ length: to * each }, (_, i) => [i / each, tag + i]);

// One answer has been read, so there is one way to recover. Another tab has read after it, so the recovery of a seek is prepared and waits.
async function waiting() {
    const other = await replay({ position: 0, reply: service(rows('other', 100, 1), { stretch: 20 }) });
    await other.play(1);
    const s = await replay({ position: 0, w: other.w, tab: 2, exact: true, reply: service(rows('c', 100, 2), { stretch: 20 }) });
    const both = async sec => { for (let i = 0; i < sec * 2; i++) { await s.play(0.25); await other.play(0.25); } };
    for (let i = 0; i < 120 && !s.reads.length; i++) await both(0.5);
    await both(1);
    assert.equal(s.reads.length, 1);
    const before = other.reads.length;
    for (let i = 0; i < 120 && other.reads.length === before && s.reads.length === 1; i++) await other.play(0.5);
    assert.equal(s.reads.length, 1); assert.equal(other.reads.length, before + 1);
    other.film.paused = true;
    await s.seek(20); await s.play(4);
    assert.ok(s.status().inFlight && s.reads.length === 1, 'the recovery is prepared and not sent');
    return s;
}
function sound(s, from, position) {
    assert.equal(s.status().reason, 'NONE');
    const list = s.shown.slice(from), read = s.reads[1];
    assert.ok(list.length > 5, 'comments are shown: ' + list.length);
    assert.ok(list.every(([, sec, now]) => now - sec <= 1.5 && sec <= now + 0.3), 'each at its place');
    assert.equal(new Set(s.ids()).size, s.shown.length);
    assert.ok(Math.abs(read.asked - read.at) <= 300, 'it asks for the place of the picture: ' + read.asked + ' ' + read.at);
    if (position !== undefined) assert.ok(read.asked >= position * 1000);
    assert.equal(s.reads.filter(r => r.token === read.token).length, 1, 'the request goes out once');
    assert.deepEqual(s.evidence().faults ?? [], []);
}
const acts = {
    'a seek back': [s => s.seek(5), 5],
    'a seek forward': [s => s.seek(50), 50],
    'seeks one after the other': [async s => { await s.seek(30); await s.play(0.5); await s.seek(10); await s.play(0.5); await s.seek(48); }, 48],
    'a pause': [async s => { s.film.paused = true; await s.play(4); s.film.paused = false; }, 20],
    'a seek during a pause': [async s => { s.film.paused = true; await s.play(1); await s.seek(8); await s.play(1); s.film.paused = false; }, 8],
    'an advertisement': [async s => { const at = s.film.position; s.film.ad = true; s.film.position = 0; await s.play(5); s.film.ad = false; s.film.position = at; }, 20],
    'an advertisement with a seek': [async s => { const at = s.film.position; s.film.ad = true; s.film.seeking = true; s.film.position = 0; await s.play(1); s.film.seeking = false; await s.play(3); s.film.ad = false; s.film.seeking = true; s.film.position = at; await s.play(0.5); s.film.seeking = false; }, 20],
    'a hidden tab': [async s => { s.film.hidden = true; await s.play(4); s.film.hidden = false; }, 20],
    'a hidden tab and then a seek': [async s => { s.film.hidden = true; await s.play(3); s.film.hidden = false; await s.play(1); await s.seek(40); }, 40]
};
for (const [name, [act, position]] of Object.entries(acts)) test(name + ' while a recovery waits', async () => {
    const s = await waiting();
    await act(s);
    const from = s.shown.length;
    await s.play(45);
    sound(s, from, position);
});
test('an interruption that outlasts the wait sends nothing before it ends', async () => {
    for (const key of ['paused', 'ad', 'hidden']) {
        const s = await waiting();
        s.film[key] = true;
        await s.play(25);
        assert.equal(s.reads.length, 1, key);
        s.film[key] = false;
        const from = s.shown.length;
        await s.play(30);
        sound(s, from);
    }
});
test('without an interruption the recovery asks for the place where it was prepared, as before', async () => {
    const s = await waiting();
    await s.play(30);
    assert.ok(s.reads[1].asked >= 20000 && s.reads[1].asked <= 22500, String(s.reads[1].asked));
    assert.equal(s.status().reason, 'NONE');
});
