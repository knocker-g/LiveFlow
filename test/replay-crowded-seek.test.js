'use strict';
// The answer for a new place may hold more comments than may be kept. Reading goes on when they have been shown, by the one permission that came with that answer.
const test = require('node:test');
const assert = require('node:assert/strict');
const { replay, service } = require('./fixtures/replay-world.js');

const crowd = (from, to, each) => Array.from({ length: (to - from) * each }, (_, i) => [from + i / each, 'c' + i]);
const watch = position => replay({ position, reply: service(crowd(0, 400, 8), { stretch: 20 }) });
// How long nothing was shown, at most, from one place of the video to another.
function longest(s, from, to) {
    const at = [from, ...s.shown.map(one => one[2]).filter(now => now > from && now <= to), to];
    return Math.max(...at.slice(1).map((now, i) => now - at[i]));
}
function right(s) {
    assert.notEqual(s.status().phase, 'TERMINAL'); assert.equal(s.status().pendingScopeFault, false);
    assert.equal(new Set(s.reads.map(read => read.token)).size, s.reads.length, 'no token is sent twice');
    for (const [id, sec, now] of s.shown) assert.ok(sec <= now + 0.25, `${id} at ${now} is early`);
}

test('a seek into a crowded part: reading goes on after it', async () => {
    const s = await watch(0); await s.play(5); await s.seek(30); await s.play(4); const before = s.reads.length, asked = s.reads.at(-1);
    assert.equal(asked.asked, asked.at); assert.ok(asked.at >= 30000); assert.ok(s.status().pending > 50, 'much is kept'); assert.ok(s.status().pending <= 100);
    await s.play(2); assert.equal(s.reads.length, before, 'nothing is read while much is kept');
    await s.play(60); right(s); assert.ok(longest(s, 34, 95) < 20.5, 'longest silence ' + longest(s, 34, 95)); assert.ok(s.reads.length >= before + 2);
});

test('a video that begins in the middle of a crowded part', async () => {
    const s = await watch(40); await s.play(55); right(s); assert.ok(longest(s, 45, 95) < 20.5, 'longest silence ' + longest(s, 45, 95));
});

test('an advertisement in a crowded part', async () => {
    const s = await watch(0); await s.play(5); s.film.ad = true; await s.play(5); s.film.ad = false; await s.play(60); right(s);
    assert.ok(longest(s, 30, 65) < 20.5, 'longest silence ' + longest(s, 30, 65));
});

test('a new seek while much is kept asks for the new place only, once', async () => {
    const s = await watch(0); await s.play(5); await s.seek(20); await s.play(4); const before = s.reads.length;
    await s.seek(50); await s.play(45); right(s); const after = s.reads.slice(before);
    assert.ok(after[0].asked >= 50000); assert.equal(after.filter(read => read.asked !== null).length, 1); assert.ok(longest(s, 53, 94) < 20.5, 'longest silence ' + longest(s, 53, 94));
});
