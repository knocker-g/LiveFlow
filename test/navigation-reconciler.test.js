'use strict';
// The first video after the home page: when the page is asked for its data, with and without the hints of the page.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createReconciler, createNavigationReadiness } = require('../src/navigation-reconciler.js');

function fromHome() {
    const document = {}, video = {}, connection = { closed: false }, asked = [], timers = new Map();
    let now = 0, target = null, state = 'READY', serial = 0;
    const realm = {
        document,
        performance: { now: () => now },
        crypto: { getRandomValues(bytes) { bytes.fill(++serial); return bytes; } },
        setTimeout(run, delay) { timers.set(++serial, { run, at: now + delay }); return serial; },
        clearTimeout(id) { timers.delete(id); }
    };
    const authority = {
        observeTarget(_, initial) { if (initial) initial.home = true; return target; },
        observe(_, route, snapshot) {
            if (snapshot) snapshot.target = target;
            return { state, value: { document, watch: document, player: document, video, targetId: target, visible: true, ready: true } };
        }
    };
    const navigation = createNavigationReadiness(authority, realm);
    let wakes = 0;
    const reconciler = createReconciler({
        authority, realm, navigation, wake() { wakes++; }, sourceOpportunity: () => 0, dataOpportunity: () => null,
        dataChannel: {
            route: { tabId: 1, frameId: 0, documentId: 'd' }, connection: () => connection, available: () => true, cancelData() {},
            async request(operation) { asked.push({ operation, at: now }); return { kind: 'POLICY_DENIED' }; }
        }
    });
    return {
        asked, video, reconciler,
        open(next) { target = next; },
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

test('from the home page, the video that starts after the navigation ended needs no wait', async () => {
    const page = fromHome();
    page.open('AAAAAAAAAAA'); page.hint('yt-navigate-finish');
    await page.step();
    page.reconciler.modeHint('playing', page.video);
    await page.step();
    assert.deepEqual(page.asked.map(row => row.at), [0]);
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
