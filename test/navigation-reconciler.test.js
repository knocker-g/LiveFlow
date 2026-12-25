'use strict';
// The first video after the home page: when the page is asked for its data, with and without the hints of the page.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createReconciler, createNavigationReadiness } = require('../src/navigation-reconciler.js');

function fromHome(opened = null, answer = 'POLICY_DENIED') {
    const document = {}, video = {}, connection = { closed: false }, asked = [], timers = new Map();
    let now = 0, target = opened, state = 'READY', serial = 0, chat, slate, changes = 0;
    const realm = {
        document,
        performance: { now: () => now },
        crypto: { getRandomValues(bytes) { bytes.fill(++serial); return bytes; } },
        setTimeout(run, delay) { timers.set(++serial, { run, at: now + delay }); return serial; },
        clearTimeout(id) { timers.delete(id); }
    };
    const authority = {
        observeTarget(_, initial) { if (initial && !opened) initial.home = true; return target; },
        observe(_, route, snapshot) {
            if (snapshot) { snapshot.target = target; snapshot.chatPlace = chat; snapshot.slate = slate; }
            return { state, value: { document, watch: document, player: document, video, targetId: target, visible: true, ready: true } };
        }
    };
    const navigation = createNavigationReadiness(authority, realm);
    let wakes = 0, during = null; const told = [];
    const reconciler = createReconciler({
        authority, realm, navigation, notice: (_, key) => told.push([now, key]), wake() { wakes++; }, sourceOpportunity: () => changes, dataOpportunity: () => null,
        dataChannel: {
            route: { tabId: 1, frameId: 0, documentId: 'd' }, connection: () => connection, available: () => true, cancelData() {},
            async request(operation, scope, source, ...rest) { asked.push({ operation, source, waitedFrom: rest[6], leftover: rest[7], at: now }); during?.(); return { kind: typeof answer === 'function' ? answer(asked.length) : answer }; }
        }
    });
    return {
        asked, video, reconciler, told, timers,
        during(run) { during = run; },
        open(next) { target = next; },
        chat(place) { chat = place; },
        slate(on) { slate = on; },
        change() { changes++; },
        waiting(on) { state = on ? 'WAIT' : 'READY'; },
        hint: type => navigation.hint(type),
        step: () => reconciler.step(),
        // Goes to a moment as the page does: a step is made only when a timer asks for it.
        async until(end) {
            for (;;) {
                const [id, next] = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0] ?? [];
                if (!next) break;
                timers.delete(id); now = next.at;
                const before = wakes; next.run();
                if (wakes !== before) await reconciler.step();
            }
            now = end;
        }
    };
}

for (const [name, hints, at] of [
    ['both hints', ['yt-navigate-finish', 'yt-page-data-updated'], 0],
    ['the update of the page alone', ['yt-page-data-updated'], 2000],
    ['the end of the navigation alone', ['yt-navigate-finish'], 10000]
]) test(`from the home page, with ${name}, the data is asked for once, after ${at} ms`, async () => {
    const page = fromHome();
    page.open('AAAAAAAAAAA');
    for (const hint of hints) page.hint(hint);
    const first = await page.step();
    if (at) {
        assert.equal(first.state, 'WAIT_SOURCE');
        await page.until(at - 1);
        assert.deepEqual(page.asked, []);
    }
    await page.until(at);
    assert.deepEqual(page.asked.map(row => row.at), [at]);
    await page.until(60000); await page.step();
    assert.equal(page.asked.length, 1);
});

test('from the home page, a hint that came before the address changed counts for nothing, and the wait still ends', async () => {
    const page = fromHome();
    page.hint('yt-page-data-updated');
    page.open('AAAAAAAAAAA');
    page.hint('yt-navigate-finish');
    assert.equal((await page.step()).state, 'WAIT_SOURCE');
    await page.until(9999);
    assert.equal(page.asked.length, 0);
    await page.until(10000);
    assert.equal(page.asked.length, 1);
});

test('from the home page without any hint, the video that became ready is enough at the end of the wait', async () => {
    const page = fromHome();
    page.open('AAAAAAAAAAA'); page.waiting(true);
    assert.equal((await page.step()).state, 'WAIT');
    page.waiting(false);
    assert.equal((await page.step()).state, 'WAIT_SOURCE');
    await page.until(10000);
    assert.equal(page.asked.length, 1);
});

// The video of a page can play before the rest of the page is there. The data asked for at that moment is not whole, and it is asked for once.
test('from the home page, a video that plays before the update of the page only makes the wait shorter', async () => {
    const page = fromHome();
    page.open('AAAAAAAAAAA'); page.hint('yt-navigate-finish');
    await page.step();
    page.reconciler.modeHint('playing', page.video);
    await page.step();
    await page.until(1200);
    assert.deepEqual(page.asked, []);
    page.hint('yt-page-data-updated'); await page.step();
    assert.deepEqual(page.asked.map(row => row.at), [1200]);
    const other = fromHome();
    other.open('AAAAAAAAAAA'); other.hint('yt-navigate-finish');
    other.reconciler.modeHint('playing', other.video);
    await other.step(); await other.until(4999);
    assert.deepEqual(other.asked, []);
    await other.until(60000);
    assert.deepEqual(other.asked.map(row => row.at), [5000]);
});

test('from the home page, both hints and a playing video are not enough while the page has no place for its chat', async () => {
    const page = fromHome();
    page.chat('ZERO');
    page.open('AAAAAAAAAAA'); page.hint('yt-navigate-finish'); page.hint('yt-page-data-updated');
    page.reconciler.modeHint('playing', page.video);
    assert.equal((await page.step()).state, 'WAIT_SOURCE');
    await page.until(4000);
    assert.deepEqual(page.asked, []);
    page.chat('PRESENT'); await page.step();
    assert.deepEqual(page.asked.map(row => row.at), [4000]);
    await page.until(60000); await page.step();
    assert.equal(page.asked.length, 1);
});

for (const [name, hints, at] of [['after the update', ['yt-navigate-finish', 'yt-page-data-updated'], 10000], ['without the update', ['yt-navigate-finish'], 30000]])
    test(`from the home page, a chat place that never comes ends the wait ${name} at ${at} ms, with one request`, async () => {
        const page = fromHome();
        page.chat('ZERO');
        page.open('AAAAAAAAAAA'); for (const hint of hints) page.hint(hint);
        await page.step(); await page.until(at - 1);
        assert.deepEqual(page.asked, []);
        await page.until(120000); await page.step();
        assert.deepEqual(page.asked.map(row => row.at), [at]);
    });

test('a page opened directly waits for the place of its chat, at most 5 seconds, and not at all when it is there', async () => {
    for (const [comes, at] of [[0, 0], [1500, 1500], [null, 5000]]) {
        const page = fromHome('AAAAAAAAAAA');
        if (comes !== 0) page.chat('ZERO');
        await page.step();
        if (comes) { await page.until(comes); page.chat('PRESENT'); await page.step(); }
        await page.until(60000); await page.step();
        assert.deepEqual(page.asked.map(row => row.at), [at]);
    }
});

test('the one second request after a page without data waits for the page, and there is no third one', async () => {
    for (const [comes, at] of [[0, 2000], [4000, 5000], [null, 10000]]) {
        const page = fromHome('AAAAAAAAAAA', 'WAIT_SOURCE');
        await page.step();
        assert.deepEqual(page.asked.map(row => row.at), [0]);
        if (comes !== 0) page.chat('ZERO');
        for (let i = 0; i < 5; i++) { page.change(); await page.step(); }
        assert.equal(page.asked.length, 1, 'small changes of the page do not spend it');
        if (comes) { await page.until(comes); page.chat('PRESENT'); page.change(); await page.step(); }
        await page.until(60000); page.change(); await page.step(); await page.until(120000);
        assert.deepEqual(page.asked.map(row => row.at), [0, at]);
        assert.notEqual(page.asked[0].operation, page.asked[1].operation);
    }
});

test('an answer that refuses the page is not asked again, whatever the page does later', async () => {
    const page = fromHome('AAAAAAAAAAA');
    await page.step();
    for (let i = 0; i < 5; i++) { page.change(); page.hint('yt-page-data-updated'); await page.step(); }
    await page.until(120000);
    assert.equal(page.asked.length, 1);
    assert.equal((await page.step()).state, 'ATTEMPT_SPENT_DENY');
});

test('another video during the wait starts a wait of its own, and the first one is never asked for', async () => {
    const page = fromHome();
    page.open('AAAAAAAAAAA'); page.hint('yt-navigate-finish');
    await page.step();
    await page.until(6000);
    page.open('BBBBBBBBBBB'); page.hint('yt-navigate-finish'); page.hint('yt-page-data-updated');
    await page.step();
    await page.until(60000);
    assert.equal(page.asked.length, 1);
});

// A broadcast that has not started: the page says so itself. Later looks are single requests in a chain, and they come to an end.
const LOOKS = [0, 2, 5, 10, 20, 35, 55, 75, ...Array.from({ length: 13 }, (_, i) => 120 + 45 * i)].map(s => s * 1000);
test('while a broadcast has not started, each look follows the one before, and after twenty there is no other', async () => {
    const page = fromHome('AAAAAAAAAAA', 'WAIT_BROADCAST');
    await page.step(); await page.until(7200000);
    for (let i = 0; i < 5; i++) { page.change(); page.reconciler.modeHint('yt-page-data-updated'); await page.step(); }
    await page.until(14400000);
    assert.deepEqual(page.asked.map(row => row.at), LOOKS);
    assert.equal(new Set(page.asked.map(row => row.operation)).size, 21, 'no request is used again');
    assert.deepEqual(page.asked.map(row => row.waitedFrom), [undefined, ...page.asked.slice(0, -1).map(row => row.operation)]);
    assert.equal(new Set(page.asked.map(row => row.source)).size, 1, 'one attempt, never begun anew');
    assert.equal(page.told.at(-1)[1], 'movingUnknown');
    assert.equal((await page.step()).state, 'ATTEMPT_SPENT_DENY');
});
test('no look falls on the moment when the browser ends an idle Worker', () => {
    for (let i = 1; i < LOOKS.length; i++) { const gap = (LOOKS[i] - LOOKS[i - 1]) / 1000; assert.ok(gap <= 20 || Math.abs(gap % 30 - 15) < 1, String(gap)); }
});
test('the bar tells of the wait after ten seconds, while the looks go on', async () => {
    const page = fromHome('AAAAAAAAAAA', 'WAIT_BROADCAST'), said = () => page.told.filter(([, key]) => key.startsWith('moving'));
    await page.step(); await page.until(9999);
    assert.deepEqual(said(), []);
    await page.until(10000);
    assert.deepEqual(said()[0], [10000, 'movingStarting']);
    await page.until(60000);
    assert.equal(said().some(([, key]) => key === 'movingUnknown'), false);
});
test('any other answer ends the looks at once', async () => {
    for (const kind of ['POLICY_DENIED', 'TRANSPORT_UNKNOWN', 'WAIT_SOURCE']) {
        const page = fromHome('AAAAAAAAAAA', n => n < 3 ? 'WAIT_BROADCAST' : kind);
        await page.step(); await page.until(3600000); page.change(); await page.step(); await page.until(7200000);
        assert.equal(page.asked.length, 3, kind);
    }
});
test('no look is made while the video is paused or out of view, and none is lost by it', async () => {
    const page = fromHome('AAAAAAAAAAA', 'WAIT_BROADCAST');
    await page.step(); page.waiting(true); await page.step(); await page.until(600000); await page.step();
    assert.equal(page.asked.length, 1);
    page.waiting(false); await page.step();
    assert.deepEqual(page.asked.map(row => row.at), [0, 600000]);
});
test('a video that stops at the moment of the answer does not end the wait', async () => {
    const page = fromHome('AAAAAAAAAAA', 'WAIT_BROADCAST');
    page.during(() => page.waiting(true)); await page.step(); page.during(null);
    await page.until(60000); page.waiting(false); await page.step();
    assert.equal(page.asked.length, 2);
});
for (const hint of ['yt-page-data-updated', 'loadeddata']) test(`after ${hint} the look is made one second later, and the hints cannot add looks`, async () => {
    const page = fromHome('AAAAAAAAAAA', 'WAIT_BROADCAST');
    await page.step(); await page.until(11000);
    for (let i = 0; i < 50; i++) page.reconciler.modeHint(hint);
    for (const other of ['playing', 'canplay', 'pause', 'seeked']) page.reconciler.modeHint(other, page.video);
    await page.until(11999); assert.equal(page.asked.length, 4);
    await page.until(12000); assert.equal(page.asked.length, 5);
    for (let t = 12100; t < 40 * 60000; t += 700) { page.reconciler.modeHint(hint); await page.until(t); }
    assert.equal(page.asked.length, 21);
});
test('while the player shows its slate, as over a trailer, no look is spent and nothing is told; afterwards the looks go on', async () => {
    const page = fromHome('AAAAAAAAAAA', 'WAIT_BROADCAST'), said = () => page.told.filter(([, key]) => key.startsWith('moving'));
    page.slate(true); await page.step(); await page.until(3600000);
    assert.equal(page.asked.length, 1); assert.deepEqual(said(), []);
    page.slate(false); page.reconciler.modeHint('loadeddata'); await page.until(3601000);
    assert.equal(page.asked.length, 2); assert.equal(page.asked[1].waitedFrom, page.asked[0].operation);
    await page.until(3604000); assert.equal(page.asked.length, 3); assert.deepEqual(said(), []);
    await page.until(3616000); assert.equal(said()[0][1], 'movingStarting');
    await page.until(7200000); assert.equal(page.asked.length, 21, 'the same limit');
});
test('another video ends the looks at the first one, and so does the end of the page', async () => {
    const page = fromHome('AAAAAAAAAAA', 'WAIT_BROADCAST');
    await page.step(); page.open('BBBBBBBBBBB'); page.hint('yt-navigate-finish'); page.hint('yt-page-data-updated'); await page.step(); await page.until(15000);
    const own = page.asked.slice(1); assert.ok(own.length > 1); assert.equal(own[0].waitedFrom, undefined); assert.notEqual(own[0].source, page.asked[0].source);
    page.reconciler.dispose(); const n = page.asked.length;
    assert.equal(page.timers.size, 0); await page.until(3600000); assert.equal(page.asked.length, n);
});
// The picture of the video before can still be in the player. The look is told so, until the player showed something of its own.
async function moved(before = () => {}) {
    const page = fromHome('AAAAAAAAAAA', 'WAIT_BROADCAST');
    await page.step(); page.open('BBBBBBBBBBB'); page.hint('yt-navigate-finish'); page.hint('yt-page-data-updated'); before(page); await page.step(); await page.until(30000);
    return page;
}
const last = page => page.asked.at(-1).leftover;
test('a page that was opened directly, or from the home page, never doubts its picture', async () => {
    const direct = fromHome('AAAAAAAAAAA', 'WAIT_BROADCAST'); await direct.step(); await direct.until(60000);
    const home = fromHome(null, 'WAIT_BROADCAST'); home.open('AAAAAAAAAAA'); home.hint('yt-navigate-finish'); home.hint('yt-page-data-updated'); await home.step(); await home.until(60000);
    for (const page of [direct, home]) { assert.ok(page.asked.length > 1); assert.ok(page.asked.every(row => row.leftover === false)); }
});
test('after another video the picture is in doubt, however long it takes, and no hint of the page or of another video changes that', async () => {
    const page = await moved(), n = page.asked.length;
    assert.equal(page.asked[0].leftover, false); assert.ok(n > 2); assert.ok(page.asked.slice(1).every(row => row.leftover === true));
    for (const hint of ['yt-page-data-updated', 'loadeddata', 'playing', 'canplay', 'seeked']) page.reconciler.modeHint(hint, page.video);
    page.reconciler.loadHint({}); page.reconciler.loadHint(null); page.reconciler.loadHint(undefined);
    await page.until(3600000); assert.ok(page.asked.length > n); assert.equal(last(page), true); assert.equal(page.asked.length, 22, 'the same limit');
});
test('the slate, or a new load in the player, ends the doubt for this video alone', async () => {
    for (const shown of [async page => { page.slate(true); await page.step(); page.slate(false); }, async page => page.reconciler.loadHint(page.video)]) {
        const page = await moved(); assert.equal(last(page), true);
        await shown(page); await page.until(120000); assert.equal(last(page), false);
        page.open('AAAAAAAAAAA'); page.hint('yt-navigate-finish'); page.hint('yt-page-data-updated'); await page.step(); await page.until(150000);
        assert.equal(last(page), true, 'the next video is in doubt again');
    }
});
test('a load before the address changed says nothing about the next video', async () => {
    const page = fromHome('AAAAAAAAAAA', 'WAIT_BROADCAST');
    await page.step(); page.reconciler.loadHint(page.video); page.open('BBBBBBBBBBB'); page.hint('yt-navigate-finish'); page.hint('yt-page-data-updated'); await page.step(); await page.until(30000);
    assert.equal(last(page), true);
    page.reconciler.dispose(); page.reconciler.loadHint(page.video);
});
