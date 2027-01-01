'use strict';
// A replay that rests until the browser ends the idle Worker. What is kept to go on from there must outlast a seek during the rest.
const test = require('node:test'), assert = require('node:assert/strict');
const { createReconciler, createNavigationReadiness } = require('../src/navigation-reconciler.js');

function resting() {
    const document = {}, video = {}, asked = [], told = [], f = { visible: true, ready: true, adActive: false, seeking: false, paused: false };
    let connection = { closed: false }, target = 'AAAAAAAAAAA', serial = 0, now = 0, ended = false, sealed = false;
    const realm = { document, performance: { now: () => ++now }, crypto: { getRandomValues(bytes) { bytes.fill(++serial); return bytes; } }, setTimeout: () => ++serial, clearTimeout() {} };
    const coordinator = { begin() { ended = true; }, evaluate: () => ({ state: 'READY', receipt: 'receipt' }), recognize: () => null };
    const idle = () => f.seeking || f.adActive; // A paused video is ready, as on the real page.
    const authority = {
        observeTarget: () => target,
        observe(_, route, snapshot) { if (snapshot) snapshot.target = target; return { state: idle() ? 'WAIT' : 'READY', value: { document, watch: document, player: document, video, targetId: target, ...f } }; },
        inspect: () => ({ targetId: target }), current: () => !ended, needsAdmissionAck: () => false, admit: () => ({ n: asked.length }), transportLost: () => false,
        revokeAdmission() {}, retire() {}, closeRetiredRead() {}, livePeerClosed: () => false, canHandoffInitial: () => false, consumeLocalInitial: () => null, replayEndedContext: () => false,
        sealRetiredAcquisition: () => sealed ? null : (sealed = true, Promise.resolve(true)) // Once for each ended owner.
    };
    const navigation = createNavigationReadiness(authority, realm);
    const reconciler = createReconciler({ authority, realm, navigation, notice: (_, key) => told.push(key), wake() {}, sourceOpportunity: () => 0, dataOpportunity: () => null,
        retirement: () => coordinator, readSettled: () => true, readUnsettled: () => false,
        dataChannel: { route: { tabId: 1, frameId: 0, documentId: 'd' }, connection: () => connection, available: () => !connection.closed, cancelData() {}, receiptTime: () => 0,
            async request(operation) { asked.push(operation); return { kind: 'VALID_DATA', result: { mode: 'replay', targetId: target, continuation: 'c' + asked.length, context: {} } }; } } });
    return { f, asked, told, reconciler, go: next => { target = next; },
        event(type) { reconciler.checkClean(type); return reconciler.step(); },
        lose() { connection.closed = true; connection = { closed: false }; ended = true; } };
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
