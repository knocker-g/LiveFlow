'use strict';
// The first video after the home page: when the page is asked for its data, with and without the hints of the page.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createReconciler, createNavigationReadiness } = require('../src/navigation-reconciler.js');

function fromHome(opened = null, answer = 'POLICY_DENIED') {
    const document = {}, video = {}, connection = { closed: false }, asked = [], timers = new Map();
    let now = 0, target = opened, state = 'READY', serial = 0, chat, changes = 0;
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
            if (snapshot) { snapshot.target = target; snapshot.chatPlace = chat; }
            return { state, value: { document, watch: document, player: document, video, targetId: target, visible: true, ready: true } };
        }
    };
    const navigation = createNavigationReadiness(authority, realm);
    let wakes = 0;
    const reconciler = createReconciler({
        authority, realm, navigation, wake() { wakes++; }, sourceOpportunity: () => changes, dataOpportunity: () => null,
        dataChannel: {
            route: { tabId: 1, frameId: 0, documentId: 'd' }, connection: () => connection, available: () => true, cancelData() {},
            async request(operation) { asked.push({ operation, at: now }); return { kind: answer }; }
        }
    });
    return {
        asked, video, reconciler,
        open(next) { target = next; },
        chat(place) { chat = place; },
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
