'use strict';
// A seek forward into comments that were already read: they are shown at their times until the answer for the new position. The reads are the same as without it.
const test = require('node:test');
const assert = require('node:assert/strict');
const { replay, service, answer, row, comment } = require('./fixtures/replay-world.js');

const every = (from, to, step = 1) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => [from + i * step, 'c' + (from + i * step)]);
const video = every(1, 99), watch = (options = {}) => replay({ position: 0, reply: service(video, { stretch: 40, ...options.service }), ...options });
const seeks = s => s.reads.filter(r => r.asked !== null);
// Every accepted comment is waiting, was handed to the display once, or was taken away once for one reason.
function counted(s) {
    let due = 0, future = 0, replaced = 0;
    for (const steps of s.went.values()) {
        assert.equal(steps.filter(x => x !== 'FUTURE').length <= 1, true, steps.join()); assert.equal(steps.indexOf('FUTURE') <= 0, true, steps.join());
        const last = steps.at(-1); if (last === 'DUE') due++; else if (last === 'FUTURE') future++; else if (last === 'TEMPORAL_REPLACED') replaced++;
    }
    assert.equal(due, s.shown.length); assert.equal(s.status().pendingScopeFault, false);
    if (s.status().phase !== 'TERMINAL') { assert.equal(future, s.status().pending); assert.equal(replaced, s.status().temporalReplaced); } else assert.equal(future, 0, 'nothing is left behind');
}
// Since a moment: nothing ahead of the video, nothing long after its time, nothing twice.
function right(s, from = 0) {
    const list = s.shown.slice(from);
    for (const [id, sec, now] of list) { assert.ok(sec <= now + 0.25, `${id} at ${now} is early`); assert.ok(sec >= now - 1.5, `${id} at ${now} is late`); }
    assert.equal(new Set(list.map(x => x[0])).size, list.length, 'nothing twice'); counted(s);
}

test('forward into what was read: the comments go on at once, and the one read for the new place is unchanged', async () => {
    const s = await watch(); await s.play(10); const n = s.shown.length, before = s.reads.length;
    await s.seek(20); const landed = s.w.now; await s.play(1); assert.deepEqual(s.shown.slice(n).map(x => x[0]), ['c20', 'c21']);
    await s.play(28); right(s, n); assert.deepEqual(s.shown.slice(n).map(x => x[1]), every(20, 49).map(x => x[0]).slice(0, s.shown.length - n), 'none is missing');
    const after = s.reads.slice(before); assert.equal(after[0].asked !== null, true); assert.ok(after[0].when - landed >= 1450); assert.equal(seeks(s).length, 1);
});

test('the ends of the stretch: the place before the seek counts, its last comment does not', async () => {
    // The answer goes to 39 s.
    for (const [to, yes] of [[38.9, true], [39, false], [39.5, false], [60, false]]) {
        const s = await watch(); await s.play(10); const n = s.shown.length; await s.seek(to); await s.play(1.2);
        assert.equal(s.status().temporalReplaced > 0, true); assert.equal(s.shown.length > n || s.status().pending > 0, yes, String(to)); await s.play(20); right(s, n);
    }
    const s = await watch(); await s.play(10); const n = s.shown.length; await s.seek(s.film.position); await s.play(1.2); assert.ok(s.shown.length > n, 'the same place'); right(s);
});

test('comments of before the new place are never shown, not even those of the last quarter of a second', async () => {
    const s = await replay({ position: 0, reply: service([...every(1, 19), [19.8, 'near'], [20, 'there'], ...every(21, 39)]) });
    await s.play(5); const n = s.shown.length; await s.seek(20); await s.play(1); assert.deepEqual(s.shown.slice(n).map(x => x[0]), ['there', 'c21']); counted(s);
});

test('backward, everything that was read ahead is dropped as before', async () => {
    const s = await watch(); await s.play(20); const n = s.shown.length; await s.seek(5); await s.play(1.2);
    assert.equal(s.shown.length, n); assert.equal(s.status().pending, 0); await s.play(20); right(s, n); assert.ok(s.shown[n][1] >= 6);
});

test('one seek after the other, forward and backward in turn: each is judged anew', async () => {
    const s = await watch(); await s.play(5); let n = s.shown.length;
    await s.seek(10); await s.play(0.5); await s.seek(15); await s.play(0.5); await s.seek(25); await s.play(0.5);
    assert.deepEqual(s.shown.slice(n).map(x => x[0]), ['c10', 'c15', 'c25']); right(s);
    n = s.shown.length; await s.seek(20); await s.play(0.5); assert.equal(s.shown.length, n, 'back: nothing'); assert.equal(s.status().pending, 0);
    await s.seek(30); await s.play(0.5); assert.equal(s.shown.length, n, 'nothing is left to use again');
    await s.play(25); right(s, n); assert.equal(seeks(s).length, 1, 'one read for the last place only'); assert.notEqual(s.status().phase, 'TERMINAL');
    for (const to of [70, 65, 75, 72, 80]) { n = s.shown.length; await s.seek(to); await s.play(0.4); right(s, n); }
    n = s.shown.length; await s.play(15); right(s, n); assert.notEqual(s.status().phase, 'TERMINAL');
});

test('while the pointer is held nothing is shown, whatever places it passes', async () => {
    const s = await watch(); await s.play(5); const n = s.shown.length;
    for (const to of [8, 30, 12, 3, 22]) { s.lift(to); await s.play(0.5); }
    assert.equal(s.shown.length, n); s.land(); await s.play(1); assert.deepEqual(s.shown.slice(n).map(x => x[0]), ['c22', 'c23']);
});

test('an advertisement, a hidden page and the end of the owner drop it, during the seek and after it', async () => {
    for (const [what, on, off] of [['ad', s => { s.film.ad = true; }, s => { s.film.ad = false; }], ['hidden', s => { s.film.hidden = true; }, s => { s.film.hidden = false; }]]) for (const during of [true, false]) {
        const s = await watch(); await s.play(5); const n = s.shown.length;
        if (during) { s.lift(20); await s.play(0.3); on(s); s.owner.synchronize(); await s.play(0.5); s.film.seeking = false; s.owner.synchronize(); } else { await s.seek(20); await s.play(0.4); on(s); s.owner.synchronize(); }
        const shown = s.shown.length; if (during) assert.equal(shown, n); await s.play(2); assert.equal(s.shown.length, shown, what + ': nothing meanwhile'); assert.equal(s.status().pending, 0, what);
        off(s); s.film.position = 21.5; s.owner.synchronize(); await s.play(1); assert.equal(s.shown.length, shown, what + ': only the next answer brings comments'); await s.play(25); right(s, shown); assert.notEqual(s.status().phase, 'TERMINAL', what);
    }
    for (const during of [true, false]) for (const end of [s => s.owner.cancel(), s => { s.film.url = 'https://www.youtube.com/watch?v=video-two'; s.owner.synchronize(); }]) {
        const s = await watch(); await s.play(5); if (during) s.lift(20); else { await s.seek(20); await s.play(0.4); }
        const n = s.shown.length; end(s); s.film.seeking = false; s.owner.synchronize(); await s.play(3); assert.equal(s.shown.length, n); assert.equal(s.status().phase, 'TERMINAL'); counted(s);
    }
});

test('when the read for the new place fails, nothing more is shown and nothing is left behind', async () => {
    const serve = service(video), s = await replay({ position: 0, reply: read => read.asked === null ? serve(read) : new Response('no', { status: 500 }) });
    await s.play(10); await s.seek(20); await s.play(25); assert.equal(s.status().phase, 'TERMINAL'); const n = s.shown.length; await s.play(3); assert.equal(s.shown.length, n); assert.equal(seeks(s).length, 1); right(s);
});

test('the answer for the new place replaces the rest; what was handed on is neither taken again nor taken back', async () => {
    // Comments without an ID can be told apart by their time only. A slow answer lets many of them pass.
    const plain = every(0.5, 99, 0.5).map(([at]) => [at, 'c' + at]), serve = service(plain), bare = a => { for (const entry of a.continuationContents.liveChatContinuation.actions) delete entry.replayChatItemAction.actions[0].addChatItemAction.item.liveChatTextMessageRenderer.id; return a; };
    let give; const s = await replay({ position: 0, reply: read => { const a = bare(serve(read)); return read.asked === null ? a : new Promise(resolve => { give = () => resolve(a); }); } });
    await s.play(21); const n = s.shown.length; await s.seek(25); await s.play(5); const scopes = s.scopes.join(), waiting = s.status().pending; assert.ok(give, 'the read is out');
    give(); await s.play(6); right(s, n); assert.equal(s.scopes.join(), scopes, 'what waits for its launch stays'); assert.ok(s.status().temporalReplaced >= waiting);
    assert.deepEqual(s.shown.slice(n).map(x => x[1]), plain.map(x => x[0]).filter(at => at >= 25 && at <= s.shown.at(-1)[1]), 'none is missing');
});

test('after a gap that the limit has left, only the part before it is used', async () => {
    // 150 comments between 11 s and 26 s: a hundred are kept, up to the one at 20.5 s.
    const many = [[1, 'a'], [2, 'b'], [3, 'c'], [4, 'd'], ...Array.from({ length: 150 }, (_, i) => [11 + i / 10, 'm' + i])];
    for (const [to, yes] of [[15, true], [20.4, true], [20.5, false], [24, false]]) {
        const s = await replay({ position: 0, reply: service(many, { stretch: 60 }) }); await s.play(5); assert.ok(s.status().temporalDropped > 0); const n = s.shown.length;
        await s.seek(to); await s.play(1.2); assert.equal(s.shown.length > n, yes, String(to)); right(s, n);
    }
    const s = await replay({ position: 0, reply: service(many, { stretch: 60 }) }); await s.play(5); await s.seek(12); await s.play(0.4); const n = s.shown.length;
    await s.seek(24); await s.play(0.8); assert.equal(s.shown.length, n, 'also at the second seek'); assert.equal(s.status().pending, 0);
});

test('a first answer that began further on is used from its first comment only', async () => {
    const s = await replay({ position: 1, reply: service(video, { first: 9 }) }); await s.play(0.5); const n = s.shown.length; await s.seek(4); await s.play(1.2);
    assert.equal(s.shown.length, n); assert.equal(s.status().pending, 0); await s.play(20); right(s, n);
    const t = await replay({ position: 1, reply: service(video, { first: 9 }) }); await t.play(0.5); await t.seek(15); await t.play(1); assert.deepEqual(t.ids(), ['c15', 'c16']);
});

test('a video that stands still, or is not ready, keeps to its place', async () => {
    const s = await watch(); await s.play(5); const n = s.shown.length; s.film.readyState = 1; await s.seek(20); await s.play(0.5); assert.equal(s.shown.length, n, 'not ready');
    s.film.readyState = 4; s.film.position = 20; s.owner.synchronize(); await s.play(0.5); assert.ok(s.shown.length > n); right(s, n);
    const t = await watch(); await t.play(5); t.film.paused = true; t.owner.synchronize(); const m = t.shown.length; await t.seek(20); await t.play(3); assert.equal(t.shown.length, m, 'paused');
    t.film.paused = false; t.owner.synchronize(); await t.play(25); right(t, m); assert.notEqual(t.status().phase, 'TERMINAL');
});

test('nothing changes for the reads: number, times and places are those of a video without comments ahead', async () => {
    // The same seeks twice. The second time the comments ahead lie outside of what may be used, since the service begins after them.
    const run = async rows => { const s = await replay({ position: 0, reply: service(rows, { stretch: 40 }) }); await s.play(6); await s.seek(14); await s.play(0.7); await s.seek(18); await s.play(30); return s.reads.map(r => [r.when, r.asked, r.url]); };
    const used = await run(video), unused = await run(every(1, 13).concat(every(13.1, 13.9, 0.2), every(40, 99))); assert.deepEqual(used.slice(0, 2), unused.slice(0, 2)); assert.equal(used.length, unused.length);
});

test('between two calls of the page the comments still come at their times', async () => {
    const s = await watch(); await s.play(5); const n = s.shown.length; await s.seek(20.2);
    for (let i = 0; i < 24; i++) { s.film.position += 0.05; await s.w.go(50); } // The clock runs, but nobody calls.
    assert.deepEqual(s.shown.slice(n).map(x => x[0]), ['c21']); right(s, n);
});

test('a seek while the read of the last one is out waits for its own answer, as before', async () => {
    const serve = service(video); let give; const s = await replay({ position: 0, reply: read => { const a = serve(read); return read.asked === null || give ? a : new Promise(resolve => { give = () => resolve(a); }); } });
    await s.play(20); await s.seek(25); await s.play(3); assert.ok(give, 'the read is out'); const n = s.shown.length;
    await s.seek(30); await s.play(1); assert.equal(s.shown.length, n); assert.equal(s.status().pending, 0); give(); await s.play(25); right(s, n); assert.ok(s.shown.length > n); assert.notEqual(s.status().phase, 'TERMINAL');
});

test('a jump without a seek leaves the place before the next seek unknown, and nothing is used', async () => {
    const s = await watch(); await s.play(5); s.film.position = 12; s.owner.synchronize(); const n = s.shown.length; await s.seek(14); await s.play(1.2); assert.equal(s.shown.length, n); assert.equal(s.status().pending, 0);
});

test('without the means for the read of the new place the reading ends as before, and everything is accounted for', async () => {
    const serve = service(video), s = await replay({ position: 0, reply: read => { const a = serve(read); a.continuationContents.liveChatContinuation.continuations.pop(); return a; } });
    await s.play(5); const n = s.shown.length; await s.seek(20); await s.play(1); assert.equal(s.shown.length, n); assert.equal(s.status().phase, 'TERMINAL'); counted(s);
});

test('a gap is remembered over a seek, also when comments behind it were read since', async () => {
    const many = [...Array.from({ length: 150 }, (_, i) => [11 + i / 10, 'm' + i]), ...every(61, 99)], s = await replay({ position: 0, reply: service(many, { stretch: 60 }) });
    s.film.rate = 0.5; await s.play(37); assert.equal(s.reads.length, 2); assert.ok(s.film.position < 20); const n = s.shown.length;
    await s.seek(19.5); await s.play(0.4); const m = s.shown.length; assert.ok(m > n, 'before the gap'); await s.seek(62); await s.play(1); assert.equal(s.shown.length, m, 'behind it'); assert.equal(s.status().pending, 0); right(s, n);
});

test('a read that still waits for its turn when the seek begins gives way, and the new place is read and shown', async () => {
    // Ten comments a second: the read ahead is asked for early and has to wait for the shared limit.
    const rows = Array.from({ length: 900 }, (_, i) => [i / 10, 'c' + i]), s = await replay({ position: 0, reply: service(rows, { stretch: 20 }) });
    for (let sec = 0; sec < 60 && !(s.status().inFlight && s.reads.at(-1).when < s.w.now - 1000); sec++) await s.play(1);
    const waited = s.reads.length, at = s.film.position;
    assert.ok(s.status().inFlight && s.reads.at(-1).when < s.w.now - 1000, 'a read is prepared and not sent');
    await s.seek(Math.max(0, at - 9));
    const shown = s.shown.length, to = s.film.position;
    await s.play(25);
    assert.ok(s.reads.length > waited, 'the new place is asked for');
    const list = s.shown.slice(shown);
    assert.ok(list.length > 0 && list.every(([, sec, now]) => sec >= to - 0.2501 && sec <= now + 0.2501));
    assert.equal(s.status().reason, 'NONE');
});
