'use strict';
// The comments of an older place of a live video, shown from the memory of the page: which ones, how often, and that nothing is owed for them afterwards.
const test = require('node:test');
const assert = require('node:assert/strict');
const { live } = require('./fixtures/made-up-live.js');
const { open, message } = require('./fixtures/watch-page.js');
const { createLiveView } = require('../src/live-sync.js');
const { em, av, parse, page: imagePage, settle } = require('./fixtures/image-page.js');
const { createRuntimeSourceRegistry } = require('../src/runtime-source-registry.js');

const numbers = list => list.map(one => one.n);
const once = list => assert.equal(new Set(numbers(list)).size, list.length, 'twice');
// Seen as late after they were sent as at the head: up to two seconds and one answer.
const inTime = list => { assert.ok(list.length > 5, String(list.length)); for (const one of list) assert.ok(one.late >= -0.5 && one.late <= 8.5, `late ${one.late}`); once(list); };

test('a rewind shows the comments of that place, and back at the head the present ones, none of those between', () => {
    const v = live().go(200); v.take(); v.seek(v.place - 100); v.go(40);
    const past = v.take(); inTime(past); assert.ok(Math.max(...numbers(past)) < (v.t - 50) * 4);
    v.seek(v.head() - 1); v.go(20);
    const now = v.take(); once(now); assert.ok(now.length > 20 && Math.min(...numbers(now)) > (v.t - 32) * 4);
});

test('a jump inside what is kept catches up with nothing', () => {
    const v = live().go(300); v.seek(v.place - 200); v.go(5); v.take(); v.seek(v.place + 100); v.go(10);
    const seen = numbers(v.take()); assert.ok(seen.length > 20 && Math.max(...seen) - Math.min(...seen) < 60);
});

test('falling behind by itself: nothing twice and nothing left out', () => {
    const v = live().go(60); v.run = false; v.go(20); v.run = true; v.go(60); assert.equal(v.state(), 'SYNC');
    const seen = numbers(v.take()).sort((a, b) => a - b); assert.equal(new Set(seen).size, seen.length);
    for (let i = 1; i < seen.length; i++) assert.equal(seen[i], seen[i - 1] + 1);
});

test('playing faster up to the head loses and doubles nothing', () => {
    const v = live().go(120); v.take(); v.seek(v.place - 30); v.speed = 2; v.go(60); assert.equal(v.state(), 'HEAD');
    const seen = numbers(v.take()).sort((a, b) => a - b); assert.equal(new Set(seen).size, seen.length);
    for (let i = 1; i < seen.length; i++) assert.equal(seen[i], seen[i - 1] + 1);
});

test('what still waited at the head when the picture fell behind comes at its place, and what had started does not', () => {
    let at = 0, place = 0, run = true; const shown = [], waits = [];
    const post = id => ({ id, timestampUsec: String(at * 1e6), message: id });
    const view = createLiveView({ wall: () => at, active: () => true, picture: () => run ? { place, atHead: false } : null, later: () => 1, cancel() {},
        show: list => shown.push(...list.map(one => one.id)), withdraw: note => { for (const one of waits.splice(0)) note?.(one); } });
    const pass = seconds => { for (let i = 0; i < seconds * 4; i++) { at += 0.25; if (run) place += 0.25; view.look(); } };
    const told = list => view.came({ mode: 'live', first: at < 1, due: 5000, events: [] }, list, null, () => false);
    told([]); pass(20);
    const ran = post('ran'), waited = post('waited'); told([ran, waited]); view.drawn(ran); view.drawn(waited); waits.push(waited);
    run = false; pass(12); run = true; pass(20);
    assert.deepEqual(shown, ['waited']);
});

test('no picture is asked for because of an older place; one that is here already is shown', async () => {
    const w = imagePage(); await settle(); w.launch(parse([90])); await w.go(3000);
    const known = w.requests.length, still = parse(['x ', 1], { author: av(1) }), again = parse(['y ', 90]);
    w.images.still([still, again]);
    w.ahead([still]); const x = w.launch(still), y = w.launch(again); await w.go(3000);
    assert.equal(w.requests.length, known);
    assert.deepEqual([x.images(), y.images()], [0, 1]);
    const z = w.launch(parse(['x ', 1], { author: av(1) })); await w.go(3000);
    assert.ok(w.requests.length > known && z.images() > 0, 'another comment still asks');
});

test('removed posts and authors do not come, a later post of the author does', () => {
    const v = live().go(100); v.events.push({ type: 'DELETE', item: 'c200' }, { type: 'DELETE_AUTHOR', author: 'a3', stamp: 97e6 }); v.go(5); v.take(); v.seek(v.place - 70); v.go(90);
    const seen = v.take(); assert.ok(!numbers(seen).includes(200) && numbers(seen).includes(201));
    const by = seen.filter(one => one.author === 'a3'); assert.ok(by.length && by.every(one => one.n > 97 * 4));
});

test('nothing is shown in an advertisement, with the display off, or after a gap', () => {
    const v = live().go(200); v.seek(v.place - 100); v.go(5); v.take(); v.ad = true; v.go(10); assert.equal(v.take().length, 0); v.ad = false; v.go(5); inTime(v.take());
    v.on = false; v.view.refresh(); v.go(5); assert.equal(v.take().length, 0);
    const w = live().go(200); w.seek(w.place - 100); w.go(5); w.late = true; w.go(5); w.take(); w.go(10); assert.equal(w.take().length, 0); assert.equal(w.state(), 'HOLD');
});

// The page itself.
async function page(options) {
    const w = await open(options); let first = true, n = 0, sent = 0;
    w.answer = (more = {}) => { const list = more.messages ?? Array.from({ length: 3 }, () => message('m' + n++, { timestampUsec: String((sent = w.now()) * 1000) }));
        w.hooks().onPins({ source: 's', target: 'SYNTHETIC_A', mode: 'live', first, late: false, due: 5000, events: more.events ?? [], latest: sent * 1000, messages: list }); first = false; w.feed(list); return list; };
    w.play = async s => { for (let i = 0; i < s * 4; i++) { const at = w.film.currentTime; await w.pass(250); w.film.currentTime = at + 0.25; w.dispatch(w.film, { type: 'timeupdate' }); if ((i + 1) % 20 === 0) w.answer(); } };
    w.jump = place => { w.film.seeking = true; w.dispatch(w.film, { type: 'seeking' }); w.film.currentTime = place; w.film.seeking = false; w.dispatch(w.film, { type: 'seeked' }); };
    return w;
}
const started = (w, from = 0) => w.calls.launches.slice(from).filter(one => one[4] === 'rendered').map(one => Number(one[0].slice(1)));

test('on the page: the comments of the older place run, each once, by the usual rules, and then the present ones', async () => {
    const w = await page(); await w.play(60);
    const head = w.film.currentTime, at = w.calls.launches.length, newest = Math.max(...started(w));
    w.jump(head - 40); await w.play(20);
    const past = started(w, at); assert.ok(past.length >= 6, String(past.length)); assert.equal(new Set(past).size, past.length);
    assert.ok(Math.max(...past) < newest);
    const again = w.calls.launches.length; w.jump(head + 20); await w.play(15);
    const now = started(w, again); assert.ok(now.length > 0 && Math.min(...now) > newest);
    assert.equal(w.calls.network, 0);
});

test('on the page: what ran at the head does not run again when the picture falls behind by itself', async () => {
    const w = await page(); await w.play(60); const before = new Set(started(w)), at = w.calls.launches.length;
    // The picture stands still for twelve seconds and nobody touched it.
    await (async () => { const place = w.film.currentTime; await w.pass(12000); w.film.currentTime = place; })();
    await w.play(20);
    const seen = started(w, at); assert.ok(seen.length > 0); assert.equal(new Set(seen).size, seen.length); assert.ok(seen.every(n => !before.has(n)));
});

test('on the page: a deletion takes what waits for its place, and a pause or a new rewind leaves nothing of before', async () => {
    const w = await page(); await w.play(60); const at = w.calls.launches.length;
    w.jump(w.film.currentTime - 40); await w.play(2);
    const gone = Array.from({ length: 200 }, (_, i) => ({ type: 'DELETE', item: 'm' + i }));
    w.answer({ events: gone, messages: [message('z1', { timestampUsec: String(w.now() * 1000) })] });
    const before = w.calls.launches.length; await w.play(4); assert.deepEqual(started(w, before), []); assert.ok(before >= at);
});

// The records of the owner. A runtime of its own stands behind it, and the collector answers as the real one does.
test('comments from the memory owe no proof, and the others still do', () => {
    const kept = new WeakSet(), seen = [];
    const registry = createRuntimeSourceRegistry({ owner: {}, kept: payload => kept.has(payload), onProof: kind => seen.push(kind) });
    const rectangle = { x: 100, y: 0, width: 50, height: 20, velocity: 100 }, timers = [];
    const { runtime, identity } = registry.create({ clock: () => 1000, scheduleOneShot: run => timers.push(run), cancelOneShot: handle => { timers[handle - 1] = null; }, generation: () => 0, launch: () => true,
        geometryAdapter: { refresh: () => ({ geometry: { state: 'INACTIVE', exclusionRegions: [] }, revision: 0 }), markDirty() {}, status: () => ({ revision: 0 }) },
        candidateProof: () => ({ candidates: [{ rectangle, lane: 0, laneSpan: 1 }], activeComments: [] }),
        config: { maxPendingAge: 9000, maxPendingCount: 100, pendingPressureCapacity: 100, scanDepth: 3, cohortMaximumItems: 3, cohortMaximumSpan: 50,
            pacing: { userBaseInterval: 400, minimumInterval: 100, maximumRescueFraction: 0.75 }, density: { attackThresholds: [0.5, 0.7, 0.9], releaseThresholds: [0.2, 0.3, 0.4], minimumAttackResidence: 1, releaseDwell: 3 },
            collisionAllowances: Object.fromEntries(['CONSERVATIVE', 'LIMITED_CATCH_UP', 'BOUNDED_OVERLAP', 'MAXIMUM_READABLE_RESCUE'].map(name => [name, { nominalGap: 20, hardMinimumSeparation: -10, maxCatchUpRatio: 0.5, maxOverlapDuration: 1, maxOverlapDepthRatio: 0.2, minimumVisibleFraction: 0.8 }])) } });
    const put = (id, mark) => { const payload = { message: { id } }; if (mark) kept.add(payload); runtime.enqueue(payload, { id, enqueuedAt: 1000, rendererType: 'liveChatTextMessageRenderer', footprint: { width: 1, height: 1 } }); };
    put('k', true); timers.shift()();
    assert.deepEqual(seen, []);
    assert.deepEqual([registry.itemSource.coverage(), registry.evaluationSource.coverage(), registry.status().state], [0, 0, 'OBSERVING']);
    put('n', false); while (timers.length) timers.shift()?.();
    assert.ok(seen.includes('item') && seen.includes('evaluation'));
    assert.equal(registry.itemSource.coverage(), seen.filter(kind => kind === 'item').length);
    assert.equal(registry.evaluationSource.coverage(), seen.filter(kind => kind === 'evaluation').length);
    assert.equal(registry.generation(identity).phase, 'ACTIVE');
});

test('a display that is made anew for the same picture knows that it is behind, and shows nothing until the head', () => {
    const before = live().go(60); before.run = false; before.go(45);
    const known = before.view.known(); assert.ok(known);
    const look = (known, place) => {
        let at = before.t; const states = [], from = place;
        const view = createLiveView({ wall: () => at, active: () => true, picture: () => ({ place, atHead: false }), changed: state => states.push(state), later: () => 1, cancel() {}, known });
        view.came({ mode: 'live', first: true, late: false, due: 5000, events: [] }, [before.post(1e6)], null, () => false);
        for (let i = 0; i < 40; i++) { at += 0.25; place += 0.25; view.look(); }
        assert.ok(place > from);
        return { state: view.state(), states, back() { place += before.head() - from; for (let i = 0; i < 40; i++) { at += 0.25; place += 0.25; view.look(); } return view.state(); } };
    };
    // As it was found: without what was learned, the late picture was taken for the head.
    assert.equal(look(null, before.place).state, 'HEAD');
    const late = look(known, before.place); assert.equal(late.state, 'HOLD'); assert.equal(late.back(), 'HEAD');
    assert.equal(look(known, before.place - 20).state, 'HOLD');
    // At the head nothing changes.
    const there = live().go(60), same = there.view.known(); before.t = there.t; assert.equal(look(same, there.place).state, 'HEAD');
});

test('nothing is known of another video, or when the numbers may have begun anew', () => {
    const v = live().go(60); assert.ok(v.view.known());
    v.view.cut(); assert.equal(v.view.known(), null);
    const w = live().go(60); w.view.end(); assert.equal(w.view.known(), null);
    assert.equal(live().view.known(), null);
});
