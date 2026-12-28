'use strict';
// A pause and a seek take what is on the picture and what waits, every time and not only the first. The page and the reading of the video are the real ones.
const test = require('node:test');
const assert = require('node:assert/strict');
const { open, message } = require('./fixtures/watch-page.js');
const { world, visit } = require('./fixtures/authority-world.js');
const { createProductionBridge } = require('../src/production-content.js');

let next = 0;
async function watch(mode, tab = 1) {
    const w = world(), answer = w.answer;
    w.answer = target => ({ ...answer(target), mode });
    const v = await visit(w, tab, tab, { live: false });
    assert.ok(v.candidate);
    const bridge = createProductionBridge({ realm: v.page.realm, successor: { candidate: v.candidate, localTicket: {} }, session: {} });
    bridge.bind({});
    // Only the part that reads the video is there; the start stops after it.
    try { bridge.start(); } catch { /* No session. */ }
    const p = await open({ mode, media: held => bridge.mediaChanged(held) }), film = v.page.state;
    const say = async (type, state) => { Object.assign(film, state); Object.assign(p.film, state); p.dispatch(p.film, { type }); await p.flush(2); };
    const s = { p, film, w, say, sent: () => w.sent.length, running: () => p.surface?.childNodes.length ?? 0, waiting: () => p.runtime()?.queue.snapshot().length ?? 0,
        pause: () => say('pause', { paused: true }), play: () => say('play', { paused: false }), seek: () => say('seeking', { seeking: true }), land: () => say('seeked', { seeking: false }), rate: rate => say('ratechange', { rate }),
        // More than there are rows, so that some run and some wait.
        async fill() { p.feed(Array.from({ length: 60 }, () => message(`${mode}-${next += 1}`))); await p.flush(); await p.pass(600); assert.ok(s.running() > 0, 'some run'); assert.ok(s.waiting() > 0, 'some wait'); },
        clean(what) { assert.deepEqual([s.running(), s.waiting()], [0, 0], what); } };
    await s.rate(1);
    return s;
}

for (const mode of ['live', 'replay']) {
    // What waits is dropped by the replay only. The live chat keeps it, as before.
    const after = (s, what) => mode === 'replay' ? s.clean(what) : assert.equal(s.running(), 0, what);
    test(`${mode}: every pause in a row clears the picture`, async () => {
        const s = await watch(mode);
        for (let i = 0; i < 4; i++) { await s.fill(); await s.pause(); after(s, `pause ${i + 1}`); await s.play(); }
        await s.fill();
    });
    test(`${mode}: every seek in a row clears the picture`, async () => {
        const s = await watch(mode);
        for (let i = 0; i < 4; i++) { await s.fill(); await s.seek(); after(s, `seek ${i + 1}`); await s.land(); }
        await s.fill();
    });
    test(`${mode}: pauses and seeks in turn, and seeks inside a pause`, async () => {
        const s = await watch(mode);
        for (let i = 0; i < 3; i++) {
            await s.fill(); await s.pause(); after(s, 'pause'); await s.play();
            await s.fill(); await s.seek(); after(s, 'seek'); await s.land();
        }
        await s.fill(); await s.pause(); after(s, 'a pause before seeks');
        for (let i = 0; i < 3; i++) { await s.seek(); after(s, 'a seek in the pause'); await s.land(); after(s, 'its end'); }
        await s.play(); await s.fill(); await s.pause(); after(s, 'the pause after them');
    });
    test(`${mode}: quick seeks, each before the last has ended, and the same event twice`, async () => {
        const s = await watch(mode); await s.fill();
        for (let i = 0; i < 12; i++) { await s.seek(); after(s, 'a quick seek'); }
        await s.land(); await s.fill(); await s.pause(); await s.pause(); after(s, 'two reports of one pause');
        await s.play(); await s.fill(); await s.seek(); await s.seek(); after(s, 'two reports of one seek'); await s.land(); await s.fill();
    });
    test(`${mode}: an event that is no longer true, and the same speed again, take nothing`, async () => {
        const s = await watch(mode); await s.fill();
        const before = [s.running(), s.waiting()];
        await s.say('pause', { paused: false }); await s.say('seeking', { seeking: false }); await s.rate(1); await s.play(); await s.land();
        assert.deepEqual([s.running(), s.waiting()], before);
    });
    test(`${mode}: an ad between the pauses`, async () => {
        const s = await watch(mode);
        await s.fill(); await s.pause(); await s.play(); await s.fill();
        s.film.ad = true; await s.pause(); after(s, 'a pause in the ad'); await s.play(); await s.pause(); after(s, 'the second one'); await s.play(); s.film.ad = false;
        await s.fill(); await s.pause(); after(s, 'the pause after the ad'); await s.play();
        await s.fill(); await s.pause(); after(s, 'and the one after that');
    });
    test(`${mode}: another video between the pauses`, async () => {
        const s = await watch(mode);
        await s.fill(); await s.pause(); await s.play(); await s.fill();
        // The address is already the next one: what is known of the former video says nothing any more, and the move clears the picture.
        const url = s.film.url; s.film.url = 'https://www.youtube.com/watch?v=video-two';
        const running = s.running(); await s.pause(); assert.equal(s.running(), running); await s.play();
        s.film.url = url;
        const other = await watch(mode, 2);
        for (let i = 0; i < 2; i++) { await other.fill(); await other.pause(); after(other, `pause ${i + 1} of the next video`); await other.play(); }
    });
    test(`${mode}: the pauses and the seeks ask for nothing`, async () => {
        const s = await watch(mode), sent = s.sent(), scripts = s.w.scripts;
        for (let i = 0; i < 5; i++) { await s.fill(); await s.pause(); await s.seek(); await s.land(); await s.play(); }
        assert.deepEqual([s.sent(), s.w.scripts, s.p.calls.network], [sent, scripts, 0]);
    });
}
