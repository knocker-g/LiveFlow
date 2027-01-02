'use strict';
// Whether the picture of a live video is at its head, behind it where the comments are kept, or behind it where they are not.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { live } = require('./fixtures/made-up-live.js');
const { open, message } = require('./fixtures/watch-page.js');
const { createPinMemory, createPinnedMessage, MOST } = require('../src/pinned-message.js');

test('at the head it stays at the head: standing still for less than ten seconds, small jumps, another quality', () => {
    const v = live().go(60);
    v.run = false; v.go(9); v.run = true; v.go(20);
    assert.equal(v.state(), 'HEAD');
    v.seek(v.head());
    for (let i = 0; i < 20; i++) { v.seek(v.place - 5); v.go(1); v.seek(v.head()); v.go(1); }
    for (const off of [1.5, -1.5]) { v.view.cut(); v.base += off; v.place = v.head(); v.go(10); }
    assert.deepEqual(v.states, []);
    assert.equal(v.withdrawn, 0);
});

test('behind it: the kept stretch, what lies before it, and the way back', () => {
    const v = live({ base: 5000, place: 5000 }).go(100);
    v.seek(v.place - 60); assert.equal(v.state(), 'SYNC');
    v.seek(4990); assert.equal(v.state(), 'HOLD', 'before the page was opened');
    v.go(30); assert.equal(v.state(), 'SYNC', 'the picture came to the kept stretch');
    v.seek(v.head() - 1); assert.equal(v.state(), 'HEAD');
    assert.deepEqual(v.states, ['SYNC', 'HOLD', 'SYNC', 'HEAD']);
    assert.equal(v.withdrawn, 1, 'what waited at the head goes, once');
    const w = live().go(900); w.seek(w.place - 650); assert.equal(w.state(), 'HOLD', 'more than ten minutes');
});

test('the reason makes no difference: a pause, a stall, an advertisement that the picture does not make up for', () => {
    for (const stop of [v => { v.run = false; v.go(40); v.run = true; }, v => { v.view.cut(); v.ad = true; v.go(40); v.ad = false; }]) {
        const v = live().go(100); stop(v); v.go(1);
        assert.equal(v.state(), 'SYNC');
    }
});

test('a gap in the reading ends what was kept, and the ordinary live goes on', () => {
    const v = live().go(100); v.late = true; v.go(5); assert.equal(v.state(), 'HEAD');
    v.seek(v.place - 60); assert.equal(v.state(), 'HOLD');
    const w = live().go(100); w.view.stopped(); assert.equal(w.view.kept().count, 0); assert.equal(w.state(), 'HEAD');
    const x = live().go(100); x.reading = false; x.go(70); x.reading = true; x.go(5); assert.equal(x.state(), 'HEAD'); assert.ok(x.view.kept().count < 400, 'an answer that is a minute late');
});

test('away for longer than the reader goes on: nothing until the head is reached, then all by itself', () => {
    const v = live().go(100); v.run = false; v.reading = false; v.go(90); v.run = true; v.late = true; v.reading = true; v.take(); v.go(20);
    assert.equal(v.state(), 'HOLD'); assert.equal(v.take().length, 0);
    v.seek(v.head()); v.go(10); assert.equal(v.state(), 'HEAD'); assert.ok(v.take().length > 20);
});

test('an advertisement: the numbers go on, the picture goes to the head, or the numbers begin anew', () => {
    for (const how of ['head', 'new']) {
        const v = live().go(100); v.view.cut(); v.ad = true; v.go(20); v.ad = false;
        if (how === 'new') v.base += 7000;
        v.place = v.head(); v.go(5); assert.equal(v.state(), 'HEAD', how);
        v.seek(v.place - 30); assert.equal(v.state(), 'SYNC', how + ': what was kept is still there');
    }
    const w = live().go(200); w.seek(w.place - 60); w.view.cut(); w.base += 7000; w.place += 7000; w.go(30);
    assert.equal(w.state(), 'HOLD', 'who was behind is not taken to the head');
    w.seek(w.head()); w.sign = true; w.go(4); assert.equal(w.state(), 'HEAD');
});

// On a device the end of the seek range was about 3600 s ahead of the place shown, also at the live head.
test('a moment far ahead of the head is not taken as the head', () => {
    const v = live().go(60); v.seek(v.place + 3600); v.go(0.5); v.seek(v.head()); v.go(20); assert.equal(v.state(), 'HEAD');
    v.seek(v.place - 30); assert.equal(v.state(), 'SYNC');
    const w = live(); w.place = 4600; w.view.look(); w.place = 1000; w.go(60); assert.equal(w.state(), 'HEAD'); w.seek(w.place - 30); assert.equal(w.state(), 'SYNC');
});

test('the sign of the player ends a wrong hold after steady playing, and never begins one', () => {
    const v = live({ base: 5000, place: 5000 }).go(60); v.seek(4900); v.sign = true; v.go(1); assert.equal(v.state(), 'HOLD'); v.go(3); assert.equal(v.state(), 'HEAD');
    const w = live().go(200); w.seek(w.place - 60); w.sign = true; w.go(20); assert.equal(w.state(), 'SYNC');
    const x = live(); x.sign = false; x.go(60); assert.equal(x.state(), 'HEAD');
});

// 6.3 s of standing still, a pause of 40.8 s, a jump of 49.1 s that took 0.7 s, then another quality.
test('the numbers seen on a device', () => {
    const v = live().go(120);
    v.run = false; v.go(6.25); v.run = true; v.go(5); assert.equal(v.state(), 'HEAD');
    v.run = false; v.go(40.75); v.run = true; v.go(5); assert.equal(v.state(), 'SYNC');
    const to = v.place + 49.1; v.run = false; v.go(0.75); v.run = true; v.base = to - v.t; v.seek(to); v.go(20); assert.equal(v.state(), 'HEAD');
});

test('another video, the display off, and time alone leave nothing in the memory', () => {
    const v = live().go(100); v.view.end(); assert.equal(v.view.kept().count, 0); assert.equal(v.state(), 'HEAD');
    const w = live().go(100); w.on = false; w.view.refresh(); assert.equal(w.view.kept().count, 0); w.go(20); assert.equal(w.view.kept().count, 0);
    w.on = true; w.seek(w.place - 60); assert.equal(w.state(), 'HOLD', 'the place is still known');
    const x = live().go(100); x.reading = false; x.go(620); assert.equal(x.view.kept().count, 0);
    const y = live().go(100); y.answer({ mode: 'replay' }); assert.equal(y.view.kept().count, 0);
});

// The pinned message. Each answer is told at a second of the clock.
const said = (action, item, more = {}) => ({ type: 'PIN', action, item, author: 'x', stamp: 5, collapse: null, message: { id: item, message: 'text ' + item, messageType: 'text' }, ...more });
function line(...answers) {
    const memory = createPinMemory(), pinned = createPinnedMessage(memory);
    memory.of('v');
    const tell = (wall, events, more = {}) => pinned.answer({ mode: 'live', first: false, late: false, latest: 10, wall, events, ...more });
    answers.forEach(([wall, ...events], i) => tell(wall, events, { first: i === 0 }));
    return { memory, pinned, tell, at: (at, state = 'SYNC') => { const now = pinned.current(NaN, false, state === 'HEAD' ? null : { state, at }); return now.pin ? now.pin.message.message.slice(5) : now.state; } };
}
const usual = () => line([100], [110, said('A', 'a')], [200, said('B', 'b')], [300, { type: 'UNPIN', action: 'B' }], [400, said('C', 'c')], [420]);

test('behind the head the pin of that place is shown and never the present one', () => {
    const v = usual();
    for (const [at, name] of [[99, 'UNKNOWN'], [105, 'UNKNOWN'], [109.9, 'UNKNOWN'], [110, 'a'], [199.9, 'a'], [200, 'b'], [300, 'NONE'], [399.9, 'NONE'], [400, 'c'], [434, 'c'], [436, 'UNKNOWN']]) assert.equal(v.at(at), name, String(at));
    assert.equal(v.at(250, 'HOLD'), 'UNKNOWN');
    assert.equal(v.at(250, 'HEAD'), 'c');
    assert.equal(v.at(null), 'UNKNOWN');
});

test('the end of an older pin ends no other, and one told again changes nothing', () => {
    const v = line([0, said('A', 'a')], [10, said('B', 'b')], [20, { type: 'UNPIN', action: 'A' }], [30, said('B', 'b')]);
    assert.deepEqual([5, 15, 25, 35].map(at => v.at(at)), ['a', 'b', 'b', 'b']);
});

test('a deleted pin is shown at no place, also when its word is forgotten; new words stand at all places', () => {
    const v = usual(); v.tell(430, [{ type: 'DELETE', item: 'a' }, { type: 'REPLACE', item: 'b', version: 'x', message: { id: 'b', message: 'text new', messageType: 'text' } }]);
    assert.deepEqual([v.at(150), v.at(250), v.at(425)], ['NONE', 'new', 'c']);
    v.tell(440, Array.from({ length: MOST.deleted + 1 }, (_, i) => ({ type: 'DELETE', item: 'x' + i })));
    assert.equal(v.at(150), 'NONE');
});

test('a gap, another reader and the display off forget the places; ten minutes and two hundred words are the limit', () => {
    for (const more of [{ first: true }, { late: true }, { wall: undefined }]) { const v = usual(); v.tell(430, [], more); assert.equal(v.at(250), 'UNKNOWN'); }
    const v = line([0, said('A', 'a')], [1000]); assert.equal(v.at(399), 'UNKNOWN'); assert.equal(v.at(401), 'a');
    for (let i = 0; i < 500; i++) v.tell(1000 + i / 10, [said('P' + i, 'p' + i)]);
    assert.equal(v.at(1005), 'UNKNOWN'); assert.equal(v.at(1049.95), 'p499');
});

// The page itself.
const told = (more = {}) => ({ source: 's', target: 'SYNTHETIC_A', mode: 'live', first: false, late: false, due: 5000, events: [], latest: 0, messages: [], ...more });
async function page() {
    const w = await open(); let first = true, n = 0;
    // What the box of the pinned message needs beyond the usual page.
    const make = w.document.createElement;
    w.document.createElement = tag => {
        const node = Object.assign(make(tag), { replaceChildren(...nodes) { this.childNodes = []; this.append(...nodes); } });
        node.style.setProperty = () => {};
        return node;
    };
    w.answer = (more = {}) => { const list = more.messages ?? [message('m' + n++, { timestampUsec: String(w.now() * 1000) })]; w.hooks().onPins(told({ first, messages: list, ...more })); first = false; w.feed(list); return list; };
    w.play = async s => { for (let i = 0; i < s * 4; i++) { const at = w.film.currentTime; await w.pass(250); w.film.currentTime = at + 0.25; w.dispatch(w.film, { type: 'timeupdate' }); if ((i + 1) % 20 === 0) w.answer(); } };
    w.jump = place => { w.film.seeking = true; w.dispatch(w.film, { type: 'seeking' }); w.film.currentTime = place; w.film.seeking = false; w.dispatch(w.film, { type: 'seeked' }); };
    return w;
}

test('on the page: a present comment does not start over an older picture, and it does again at the head without a reload', async () => {
    const w = await page(); await w.play(60); const before = w.calls.launches.length; assert.ok(before >= 8);
    const head = w.film.currentTime; w.jump(head - 200); w.jump(w.film.currentTime);
    await w.play(20); assert.equal(w.calls.launches.length, before);
    w.jump(head + 20); await w.play(20); assert.ok(w.calls.launches.length > before);
    assert.equal(w.calls.network, 0);
});

test('on the page: a new pin is not shown over an older picture', async () => {
    const w = await page(); await w.play(20);
    const boxes = () => w.player.childNodes.filter(n => n.id === 'liveflow-pinned').length;
    w.answer({ events: [said('A', 'a', { message: message('a') })] }); assert.equal(boxes(), 1);
    const head = w.film.currentTime; w.jump(head - 300); await w.play(1); assert.equal(boxes(), 0);
    w.answer({ events: [said('B', 'b', { message: message('b') })] }); assert.equal(boxes(), 0);
    w.jump(head + 1); await w.play(3); assert.equal(boxes(), 1);
});

test('no range of the player and no length is read for the place', () => {
    const code = fs.readFileSync(path.join(__dirname, '../src/live-sync.js'), 'utf8').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /seekable|buffered|duration/);
});

test('on the page: the bar follows the place by itself', async () => {
    const w = await page(); await w.play(60); const state = () => w.bar.dataset.state, head = w.film.currentTime, usual = state();
    w.jump(head - 30); await w.play(1); assert.equal(state(), 'past');
    w.jump(head - 200); await w.play(1); assert.equal(state(), 'behind');
    w.jump(head + 3); await w.play(12); assert.equal(state(), usual);
});

test('both privacy texts tell what is kept for a rewind, how long, and when it goes', () => {
    const read = name => fs.readFileSync(path.join(__dirname, `../docs/release/PRIVACY.${name}.md`), 'utf8');
    for (const word of ['巻き戻した', '最大10分', '20,000件', '約8MB', '端末には保存せず、どこにも送りません', 'OFF', '削除の知らせ']) assert.ok(read('ja').includes(word), word);
    for (const word of ['rewind', 'ten minutes', '20,000', '8 MB', 'not stored on the device and not sent', 'off', 'deletion']) assert.ok(read('en').includes(word), word);
});
