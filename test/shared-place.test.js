'use strict';
// The one place that all tabs share, after a READ without an answer: what gives it back, what does not, and what never comes back.
const test = require('node:test'), assert = require('node:assert/strict');
const { op, world, visit, turn, until } = require('./fixtures/authority-world.js');
const { documentGone } = require('../src/read-authority-worker.js');
const { createPersistentStore } = require('../src/read-ledger-store.js');
const settled = async () => { for (let i = 0; i < 200; i++) await turn(); };
const doc = tab => String(tab).padStart(32, 'd'), shared = w => w.db.rows().get('@global');
const record = w => [...w.db.rows().values()].find(row => row.kind === 'READ');
async function open(v, i = 1) {
    const key = v.read(i);
    assert.equal(await v.ledger.claim({ key }), 'COMMITTED');
    assert.equal(await v.ledger.beforeDispatch({ key }), 'COMMITTED');
    v.ledger.markInvocation(key); await settled();
    return key;
}
const taken = async (v, i = 1) => { assert.equal(await v.ledger.claim({ key: v.read(i) }), 'NO_DEBIT'); await settled(); };
const pair = async () => { const w = world(), one = await visit(w, 1, 1); await w.go(200); const two = await visit(w, 2, 2), key = await open(one); return { w, one, two, key }; };
const spent = w => assert.deepEqual([record(w).state, record(w).stage, record(w).classification], ['SPENT', 'UNKNOWN', 'EMISSION_UNKNOWN']);

test('a page that is gone gives the place back a minute after the browser said so, and its read stays used', async () => {
    const { w, one, two, key } = await pair();
    one.pair.lose(); w.gone.add(doc(1));
    await taken(two); // Finds it taken: the browser is asked.
    assert.equal(shared(w).active, null); assert.equal(record(w).released, 'DOCUMENT_GONE'); spent(w);
    await w.go(59999); await taken(two);
    await w.go(1); await open(two);
    // The former read stays what it is, and nothing can use it or end it any more.
    const store = createPersistentStore({ indexedDB: w.db.indexedDB, now: () => w.now, incarnation: 'another' });
    assert.equal(await store.releaseGone(JSON.stringify([1, 0, doc(1), op(1), key])), 'CLEAR');
    assert.notEqual(shared(w).active, null);
});

test('no other word of the browser is an end', async () => {
    for (const words of ['Cannot access contents of the page.', 'Frame with ID 0 is showing error page', 'The tab was closed.', 'No tab with id: 2.', 'No document with id ' + doc(2) + ' in tab with id 1.', '']) {
        const { w, one, two } = await pair();
        one.pair.lose(); w.words = () => words;
        await taken(two); await w.go(3600e3); await taken(two);
        assert.ok(w.probes > 0); assert.notEqual(shared(w).active, null, words);
    }
    for (const [error, gone] of [[Error('No tab with id: 7.'), true], [Error('No document with id abc in tab with id 7'), true], [Error('x No tab with id: 7.'), false], [undefined, false], ['No tab with id: 7.', false]])
        assert.equal(await documentGone({ scripting: { executeScript: async () => { throw error; } } }, { tabId: 7, documentId: 'abc' }), gone);
    assert.equal(await documentGone({ scripting: { executeScript: async () => [] } }, { tabId: 7, documentId: 'abc' }), false);
});

test('a lost connection, a new Worker, a new session or time do not give the place back while the page exists', async () => {
    const { w, one, two } = await pair();
    one.pair.lose(); await taken(two);
    two.pair.lose(); w.session = {}; w.start(); await w.go(3600e3);
    const three = await visit(w, 3, 3);
    await taken(three); await w.go(3600e3); await taken(three);
    assert.notEqual(shared(w).active, null);
    w.gone.add(doc(1)); await w.go(2000); await taken(three);
    await w.go(60000); await open(three);
});

test('a page that is still connected is not asked about', async () => {
    const { w, two } = await pair();
    await taken(two); await w.go(3600e3); await taken(two);
    assert.equal(w.probes, 0);
});

test('a page says that its generation ended: only after it was revoked, with its own binding, and for itself', async () => {
    const { w, one, two } = await pair();
    const say = async (v, change = {}) => { v.pair.page.postMessage({ kind: 'D_READ_ENDED', generation: op(1), ...one.own, ...change }); await settled(); return shared(w).active === null; };
    assert.equal(await say(one), false, 'not revoked');
    one.pair.page.postMessage({ kind: 'D_SOURCE_REVOKED', generation: op(1) }); await settled();
    assert.equal(await say(two), false, 'another page');
    assert.equal(await say(one, { binding: 'a'.repeat(32) }), false, 'another binding');
    assert.equal(await say(one, { epoch: 2 }), false, 'another epoch');
    assert.equal(await say(one, { generation: op(2) }), false, 'another generation');
    assert.equal(await say(one, { extra: 1 }), false, 'another shape');
    for (const delay of [59999, 2 ** 31, 6e4 + .5, '90000', null]) assert.equal(await say(one, { delay }), false, 'another wait');
    assert.equal(await say(one), true);
    assert.equal(record(w).released, 'LOCAL_END'); spent(w);
    assert.deepEqual(one.pair.toPage.filter(m => m.kind === 'D_READ_ENDED_ACK').at(-1), { kind: 'D_READ_ENDED_ACK', generation: op(1), status: 'RELEASED' });
    await w.go(59000); await taken(two); await w.go(1000); await open(two);
    assert.equal(await say(one), false, 'the place of another page');
});

test('the last word of a page that goes into the memory of the browser counts once its connection is closed', async () => {
    const { w, one, two } = await pair();
    await two.page.api.runtime.sendMessage({ kind: 'D_PAGE_KEPT', generation: op(1), ...one.own }); two.pair.lose(); await settled();
    assert.notEqual(shared(w).active, null, 'another page');
    one.ledger.ended(); await settled();
    assert.notEqual(shared(w).active, null, 'still connected');
    one.pair.lose(); await settled();
    assert.equal(shared(w).active, null); spent(w);
    const three = await visit(w, 3, 3);
    assert.equal(three.data.kind, 'WAIT_DATA_BUDGET');
    await w.go(60000);
    await open(await visit(w, 3, 4));
});

test('the quarantine goes on in a new Worker from what was observed, and is never shorter', async () => {
    const { w, one, two } = await pair();
    one.pair.lose(); w.gone.add(doc(1)); await taken(two);
    await w.go(30000); two.pair.lose();
    // Time without a Worker does not count.
    w.timers = []; w.now += 1e6; w.start();
    const three = await visit(w, 3, 3);
    assert.equal(three.data.kind, 'WAIT_DATA_BUDGET');
    await w.go(29000); assert.equal((await visit(w, 3, 4)).data.kind, 'WAIT_DATA_BUDGET');
    await w.go(6000); await open(await visit(w, 3, 5));
});

test('a page that ended can only make the wait longer, also from the memory of the browser, and a new Worker goes on with what is left', async () => {
    const { w, one, two } = await pair();
    one.ledger.noteWait(600000); one.ledger.noteWait(90000); one.ledger.ended(); await settled(); one.pair.lose(); await settled();
    assert.equal(shared(w).active, null); assert.equal(shared(w).hold.delay, 600000);
    for (let i = 0; i < 5; i++) { await w.go(60000); w.timers = []; w.now += 1e6; w.start(); await visit(w, 4 + i, 4 + i); }
    const left = shared(w).hold.delay; assert.ok(left >= 299000 && left <= 330000, String(left));
    assert.equal((await visit(w, 3, 3)).data.kind, 'WAIT_DATA_BUDGET');
    await w.go(left + 5000); assert.equal(shared(w).hold, undefined);
    await open(await visit(w, 3, 13));
});

test('the delay of the last answer runs beside the quarantine in a new Worker, in full', async () => {
    const w = world(), one = await visit(w, 1, 1);
    let key = await open(one); assert.equal(await one.ledger.settle({ key, delay: 20000 }), 'COMMITTED');
    await w.go(20000); await open(one, 2);
    one.pair.lose(); w.gone.add(doc(1)); w.timers = []; w.start(); await w.go(100);
    const two = await visit(w, 2, 2), from = w.now;
    await taken(two);
    await w.go(59900); await taken(two);
    await w.go(300); await open(two);
    assert.ok(w.now - from >= 60000);
});

test('a READ is reported as failed only by the page that has it on its way, and once', async () => {
    const { w, one, two, key } = await pair(), fail = { action: 'FAIL', operation: key, delay: 60000, failure: 'SERVER_ERROR' };
    for (const bad of [{ ...fail, failure: 'x' }, { ...fail, delay: 59999 }, { ...fail, delay: 2 ** 31 }, { ...fail, delay: 6e4 + .5 }, { ...fail, operation: one.read(2) }, { ...fail, binding: 'a'.repeat(32) }])
        assert.equal(await one.say(bad).catch(() => 'nothing'), 'UNKNOWN_DENY', JSON.stringify(bad)), assert.notEqual(shared(w).active, null);
    assert.equal(await two.say(fail), 'UNKNOWN_DENY');
});

test('a replay read makes other videos wait five seconds at most, its own video in full, a live read all of them', async () => {
    const { w, one, two, key } = await pair(), three = { tabId: 3, frameId: 0, documentId: doc(3) };
    assert.equal(await one.ledger.settle({ key, delay: 10000 }), 'COMMITTED');
    assert.deepEqual((await two.ledger.claim({ key: two.read(1) })), 'NO_DEBIT');
    // The same record as a replay read leaves it.
    const g = shared(w); g.gate = { id: g.schedule.id, incarnation: g.schedule.incarnation, at: g.schedule.at, delay: 5000 };
    const s = createPersistentStore({ indexedDB: w.db.indexedDB, now: () => w.now, incarnation: g.schedule.incarnation });
    assert.deepEqual(await s.waits([one.channel.route, two.channel.route, three]), [10000, 5000, 5000]);
    await w.go(5000); await open(two);
    assert.equal(await two.ledger.settle({ key: two.read(1), delay: 1000 }), 'COMMITTED');
    assert.deepEqual(await s.waits([one.channel.route, two.channel.route]), [5000, 1000]);
});
