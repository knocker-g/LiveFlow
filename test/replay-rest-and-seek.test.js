'use strict';
// A replay that rests until the browser ends the idle Worker. What is kept to go on from there must outlast a seek during the rest.
const test = require('node:test'), assert = require('node:assert/strict');
const { createReconciler, createNavigationReadiness } = require('../src/navigation-reconciler.js');

function resting() {
    const document = {}, video = {}, asked = [], told = [], answers = [], cancelled = [], f = { visible: true, ready: true, adActive: false, seeking: false, paused: false };
    const link = () => ({ closed: false, cancelData(operation) { cancelled.push(operation); } });
    let scope = null, lost = false;
    let connection = link(), target = 'AAAAAAAAAAA', serial = 0, budget = 0, now = 0, ended = false, sealed = false;
    const realm = { document, performance: { now: () => ++now }, crypto: { getRandomValues(bytes) { bytes.fill(++serial); return bytes; } }, setTimeout: () => ++serial, clearTimeout() {} };
    const coordinator = { begin() { ended = true; }, evaluate: () => ({ state: 'READY', receipt: 'receipt' }), recognize: () => null };
    const idle = () => f.seeking || f.adActive || !f.visible; // A paused video is ready, as on the real page.
    const authority = {
        observeTarget: () => target,
        observe(_, route, snapshot) { if (snapshot) snapshot.target = target; return { state: idle() ? 'WAIT' : 'READY', value: { document, watch: document, player: document, video, targetId: target, ...f } }; },
        inspect: () => ({ targetId: target }), current: () => !ended, needsAdmissionAck: () => false, admit: row => { scope = row.replayScope; ended = false; return { n: asked.length }; }, transportLost: () => lost, reportEnded: async () => 'CLEAR',
        revokeAdmission() {}, retire() {}, closeRetiredRead() {}, livePeerClosed: () => false, canHandoffInitial: () => false, consumeLocalInitial: () => null, replayEndedContext: () => false,
        sealRetiredAcquisition: () => sealed ? null : (sealed = true, Promise.resolve(true)) // Once for each ended owner.
    };
    const navigation = createNavigationReadiness(authority, realm);
    const reconciler = createReconciler({ authority, realm, navigation, notice: (_, key) => told.push(key), wake() {}, sourceOpportunity: () => 0, dataOpportunity: () => budget,
        retirement: () => coordinator, readSettled: () => true, readUnsettled: () => false,
        dataChannel: { route: { tabId: 1, frameId: 0, documentId: 'd' }, connection: () => connection, available: () => !connection.closed, cancelData(operation) { cancelled.push(operation); }, receiptTime: () => 0,
            async request(operation) { asked.push(operation); if (answers.length) return answers.shift(); return { kind: 'VALID_DATA', result: { mode: world.mode, targetId: target, continuation: 'c' + asked.length, context: {} } }; } } });
    const world = { mode: 'replay', f, asked, told, answers, cancelled, reconciler, turn() { budget++; }, go: next => { target = next; },
        event(type) { reconciler.checkClean(type); return reconciler.step(); },
        lose() { connection.closed = true; connection = link(); ended = true; },
        // The Worker ended while the first read waited for its turn: that read has no answer.
        cut() { lost = true; scope.failed(undefined); scope.ended('CURRENTNESS_INVALID'); this.lose(); } };
    return world;
}
async function rested() {
    const s = resting();
    assert.equal((await s.reconciler.step()).state, 'ADMITTED');
    s.f.paused = true; s.lose();
    assert.equal((await s.event('pause')).state, 'WAIT');
    assert.equal(s.asked.length, 1);
    return s;
}
test('after a rest without a seek the same video goes on when it plays', async () => {
    const s = await rested();
    s.f.paused = false;
    assert.equal((await s.event('playing')).state, 'ADMITTED');
    assert.equal(s.asked.length, 2);
});
test('a seek during the rest keeps the way on, and nothing is asked for before the video plays', async () => {
    const s = await rested();
    for (let i = 0; i < 3; i++) {
        s.f.seeking = true; assert.equal((await s.event('seeking')).state, 'WAIT');
        s.f.seeking = false; assert.equal((await s.event('seeked')).state, 'WAIT_MEDIA');
    }
    assert.equal(s.asked.length, 1);
    s.f.paused = false;
    assert.equal((await s.event('playing')).state, 'ADMITTED');
    assert.equal(s.asked.length, 2);
    assert.ok(!s.told.includes('movingStop'));
});
test('another video, or the start of a navigation, still ends what was kept', async () => {
    const s = await rested();
    await s.event('yt-navigate-start');
    s.f.paused = false;
    assert.equal((await s.event('playing')).state, 'ATTEMPT_SPENT_DENY');
    assert.equal(s.asked.length, 1);
});
for (const key of ['seeking', 'adActive', 'hidden']) test(key + ' while the way on only waits for its turn does not end it', async () => {
    const s = await rested(), set = on => { if (key === 'hidden') s.f.visible = !on; else s.f[key] = on; };
    s.answers.push({ kind: 'WAIT_DATA_BUDGET' });
    s.f.paused = false;
    assert.equal((await s.event('playing')).state, 'WAIT_DATA_BUDGET');
    set(true); assert.equal((await s.event('seeking')).state, 'WAIT');
    s.turn();
    assert.equal((await s.reconciler.step()).state, 'WAIT');
    assert.equal(s.asked.length, 2, 'nothing is asked for meanwhile');
    assert.deepEqual(s.cancelled, []);
    set(false);
    assert.equal((await s.event('seeked')).state, 'ADMITTED');
    assert.equal(s.asked.length, 3);
    assert.equal(s.asked[1], s.asked[2], 'the same request');
    assert.ok(!s.told.includes('movingStop'));
});
test('another video ends it also while it waits for its turn', async () => {
    const s = await rested();
    s.answers.push({ kind: 'WAIT_DATA_BUDGET' });
    s.f.paused = false;
    await s.event('playing');
    await s.event('yt-navigate-start');
    s.turn();
    assert.equal((await s.reconciler.step()).state, 'STALE_GENERATION');
    assert.equal(s.asked.length, 2);
});
for (const key of ['paused', 'hidden']) test('a first read that was lost while the video was ' + key + ' is made up for when it plays, however often the Worker ends before', async () => {
    const s = resting(), set = on => { if (key === 'hidden') s.f.visible = !on; else s.f.paused = on; };
    assert.equal((await s.reconciler.step()).state, 'ADMITTED');
    set(true); s.cut();
    for (let i = 0; i < 4; i++) {
        assert.match((await s.event(key === 'hidden' ? 'visibilitychange' : 'pause')).state, /^WAIT/);
        assert.equal(s.asked.length, 1, 'nothing is asked for while nothing can use it');
        s.lose();
    }
    set(false);
    assert.equal((await s.event('playing')).state, 'ADMITTED');
    assert.equal(s.asked.length, 2, 'and then once');
    assert.ok(!s.told.includes('movingStop'));
});
test('a live video asks for it at once, as before: it is read in a hidden tab too', async () => {
    const s = resting();
    s.mode = 'live';
    assert.equal((await s.reconciler.step()).state, 'ADMITTED');
    s.f.paused = true; s.cut();
    assert.equal((await s.event('pause')).state, 'ADMITTED');
    assert.equal(s.asked.length, 2);
});
