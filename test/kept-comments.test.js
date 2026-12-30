'use strict';
// The comments that a live chat brought in the last ten minutes: the limits, what is taken back, and a post that was deleted before the list was full.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { LIMITS, weigh, createWall, createKept } = require('../src/live-sync.js');
const { MOST, createPinMemory, createPinnedMessage } = require('../src/pinned-message.js');

const post = (id, stamp = 0, more = {}) => ({ id, authorExternalChannelId: 'viewer', timestampUsec: String(stamp * 1e6), message: 'words', messageRuns: [{ type: 'text', text: 'words' }], ...more });
const names = list => list.map(one => one.id);

test('ten minutes at most, by the answers', () => {
    const kept = createKept();
    for (let at = 0; at <= 1500; at += 5) kept.came(at, [post('p' + at, at)]);
    assert.equal(kept.from(1500), 900);
    assert.equal(kept.state().count, 121);
    assert.deepEqual(names(kept.between(0, 906)), ['p900', 'p905']);
    kept.trim(2200);
    assert.deepEqual(kept.state().count, 0);
    assert.ok(kept.from(2200) >= 1600);
});

test('twenty thousand at most, and a chat of heavy comments stops at the weight', () => {
    const kept = createKept();
    for (let i = 0; i < 300; i++) kept.came(i, Array.from({ length: 100 }, (_, j) => post(`${i}-${j}`, i)));
    assert.equal(kept.state().count, 20000);
    assert.ok(kept.from(300) > 99 && kept.from(300) < 100, 'what lies before is not complete');
    const heavy = createKept();
    for (let i = 0; i < 300; i++) heavy.came(i, Array.from({ length: 50 }, (_, j) => post(`${i}-${j}`, i, { message: 'w'.repeat(300), messageRuns: [{ type: 'text', text: 'w'.repeat(300) }] })));
    assert.ok(heavy.state().weight <= 8 * 1048576 && heavy.state().weight > 7.8 * 1048576, String(heavy.state().weight));
    assert.ok(heavy.state().count < 20000);
    const one = createKept({ ...LIMITS, max: 10 });
    one.came(0, Array.from({ length: 25 }, (_, i) => post('i' + i)));
    assert.deepEqual(names(one.between(0, 1)), Array.from({ length: 10 }, (_, i) => 'i' + (i + 15)));
});

test('one answer: the distances they were sent with, eight seconds at most, never before the answer that came first', () => {
    const kept = createKept();
    kept.came(100, [post('old', 1)]);
    kept.came(110, [post('a', 40), post('b', 57), post('c', 60)]);
    assert.deepEqual([names(kept.between(100, 102)), names(kept.between(102, 107)), names(kept.between(107, 110)), names(kept.between(110, 111))], [['old'], ['a'], ['b'], ['c']]);
    kept.came(112, [post('d', 50), post('e', 62)]);
    assert.deepEqual(names(kept.between(110, 112)), ['c', 'd'], 'not before the answer before');
});

test('the same object comes out, equal words are one string and fall away', () => {
    const kept = createKept(), one = post('o');
    kept.came(0, [one]);
    assert.equal(kept.between(0, 1)[0], one);
    for (let at = 5; at < 3600; at += 5) kept.came(at, [post('t' + at, at, { authorName: 'n' + at })]);
    assert.ok(kept.state().words <= 2 * 121 + 4, String(kept.state().words));
    kept.clear();
    assert.deepEqual({ ...kept.state() }, { count: 0, weight: 0, answers: 0, words: 0 });
    assert.equal(kept.from(3600), null);
});

test('what is taken back leaves the memory, and its weight with it', () => {
    const kept = createKept(), list = [post('a'), post('b'), post('c')];
    kept.came(0, list); kept.came(5, [post('d', 5)]);
    kept.drop(one => ['b', 'd'].includes(one.id));
    assert.deepEqual(names(kept.between(0, 9)), ['a', 'c']);
    assert.deepEqual([kept.state().count, kept.state().answers, kept.state().weight], [2, 1, weigh(list[0]) + weigh(list[2])]);
});

test('the clock goes on while the steady one stands still, and small steps of the day do not count', () => {
    let steady = 1000, day = 5e6;
    const wall = createWall({ steady: () => steady, day: () => day }), begin = wall();
    steady += 1000; day += 4000; assert.equal(wall() - begin, 1);
    day += 60000; assert.equal(wall() - begin, 61);
    day -= 3600000; assert.equal(wall() - begin, 61, 'a clock that is set back');
});

// The answers of a live chat: what is taken back first, then the comments that may be shown.
function reader(mode = 'live') {
    const memory = createPinMemory(), pinned = createPinnedMessage(memory);
    memory.of('v');
    let first = true;
    return Object.assign((events, messages) => {
        pinned.answer({ mode, first, events, latest: Math.max(0, ...messages.map(one => Number(one.timestampUsec) || 0)), from: 0, to: 0 });
        first = false;
        return names(messages.filter(one => !memory.refused(one)));
    }, { memory });
}
const removed = item => ({ type: 'DELETE', item });

test('a deleted post does not come back when the list of the deleted is full', () => {
    const read = reader(), bad = post('bad', 10);
    assert.deepEqual(read([], [bad, post('good', 11)]), ['bad', 'good']);
    assert.deepEqual(read([removed('bad')], [post('n1', 20)]), ['n1']);
    for (let i = 0; i < 3; i++) read(Array.from({ length: MOST.deleted / 2 }, (_, j) => removed(`x${i}-${j}`)), [post('m' + i, 30 + i)]);
    assert.equal(read.memory.took(bad), false, 'its own word is forgotten');
    assert.deepEqual(read([], [bad, post('late', 19), post('new', 40)]), ['new']);
});

test('one answer that deletes more than the list holds: none of its own posts is shown, and the others are', () => {
    const read = reader(), many = MOST.deleted + 50, list = Array.from({ length: many }, (_, i) => post('x' + i, 50));
    assert.deepEqual(read(list.map(one => removed(one.id)), [...list, post('other', 50)]), ['other']);
    assert.deepEqual(read([], [list[0], list[many - 1], post('next', 51)]), ['next']);
});

test('an author and an older version are not forgotten either', () => {
    const read = reader(), old = post('v', 10), by = post('w', 10, { authorExternalChannelId: 'gone' });
    read([], [old, by]);
    read([{ type: 'REPLACE', item: 'v', message: null, version: 'other' }, { type: 'DELETE_AUTHOR', author: 'gone' }], [post('n', 12)]);
    for (let i = 0; i <= MOST.deleted; i++) { read.memory.replace('r' + i, null, false); read.memory.removeAuthor('a' + i, 0); }
    assert.deepEqual(read([], [old, by, post('new', 13)]), ['new']);
});

test('an archive is read again from any place, so nothing is refused there by its time', () => {
    const read = reader('replay');
    read(Array.from({ length: MOST.deleted + 5 }, (_, i) => removed('x' + i)), [post('p', 100)]);
    assert.deepEqual(read([], [post('early', 1)]), ['early']);
});

test('another video begins with an empty list', () => {
    const read = reader();
    read(Array.from({ length: MOST.deleted + 5 }, (_, i) => removed('x' + i)), [post('p', 100)]);
    read([], [post('q', 101)]);
    read.memory.of('w');
    assert.equal(read.memory.refused(post('early', 1)), false);
});

test('nothing is stored, sent or asked for by this part', () => {
    const code = fs.readFileSync(path.join(__dirname, '../src/live-sync.js'), 'utf8').replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /fetch|XMLHttp|sendMessage|storage|indexedDB|postMessage|console|seekable|buffered|duration/);
});
