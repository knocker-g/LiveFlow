'use strict';
// How long the ledger keeps what it wrote, and that nothing it lets go could ever be used again.
const test = require('node:test'), assert = require('node:assert/strict');
const { op, world, visit, turn } = require('./fixtures/authority-world.js');
const { createPersistentStore } = require('../src/read-ledger-store.js');
const settled = async () => { for (let i = 0; i < 200; i++) await turn(); };
const rows = (w, kind) => [...w.db.rows()].filter(([, row]) => row.kind === kind);
const cover = w => rows(w, 'D26_COVERAGE')[0][1];
const size = w => [...w.db.rows()].reduce((sum, [key, row]) => sum + key.length + JSON.stringify(row).length, 0);
async function read(w, v, i, end = 'settle') {
    const key = v.read(i);
    assert.equal(await v.ledger.claim({ key }), 'COMMITTED', 'read ' + i);
    if (end === 'none') { assert.equal(await v.ledger.noEmission({ key }), 'COMMITTED'); return; }
    assert.equal(await v.ledger.beforeDispatch({ key }), 'COMMITTED');
    v.ledger.markInvocation(key);
    if (end === 'open') return;
    assert.equal(await v.ledger.settle({ key, delay: 1000 }), 'COMMITTED');
    await w.go(1000);
}
const reads = async (w, v, from, to) => { for (let i = from; i <= to; i++) await read(w, v, i, i % 7 ? 'settle' : 'none'); };
// The end of a generation as the Worker asks for it, on the same database.
function close(w, change = {}) {
    const [, binding] = rows(w, 'R6_TRANSPORT')[0], row = cover(w), store = createPersistentStore({ indexedDB: w.db.indexedDB, now: () => w.now, incarnation: 'another' });
    return store.sealAuthenticatedClosure(row.route, row.generation, { epoch: binding.epoch, binding: binding.binding, verifier: row.closureVerifier, dataBinding: binding.binding.replace(/^./, c => c === 'a' ? 'b' : 'a'), current: () => true, ...change });
}

test('the ledger of one page does not grow with its reads', async () => {
    const w = world(), v = await visit(w, 1, 1);
    await reads(w, v, 1, 10);
    const count = w.db.rows().size, letters = size(w);
    await reads(w, v, 11, 400);
    assert.equal(w.db.rows().size, count);
    assert.ok(size(w) - letters < 60, 'only the digits of the numbers');
    assert.deepEqual(rows(w, 'READ').map(([, row]) => row.coverageIndex).sort((a, b) => a - b), [399, 400]);
    assert.equal(cover(w).writes, 400); assert.equal(cover(w).closed, 400);
    assert.deepEqual(cover(w).folded, { through: 398, last: v.read(398) });
});

test('a read whose record is folded stays used, for every action and in a new Worker', async () => {
    const w = world(), v = await visit(w, 1, 1);
    await reads(w, v, 1, 20);
    for (const i of [1, 7, 17, 18, 19, 20]) {
        assert.equal(await v.say({ action: 'CLAIM', operation: v.read(i), mode: 'live' }), 'ALREADY_SPENT', String(i));
        for (const message of [{ action: 'BEGIN', mode: 'live' }, { action: 'NO_EMISSION' }, { action: 'SETTLE', delay: 0 }])
            assert.notEqual(await v.say({ operation: v.read(i), ...message }), 'COMMITTED', message.action + i);
    }
    for (const odd of ['0', '01', '-1', '1e9', ' 21', '']) assert.notEqual(await v.say({ action: 'CLAIM', operation: op(1) + ':READ:' + odd, mode: 'live' }), 'COMMITTED', odd);
    const { route, generation } = cover(w), [, binding] = rows(w, 'R6_TRANSPORT')[0];
    const store = createPersistentStore({ indexedDB: w.db.indexedDB, now: () => w.now, incarnation: binding.incarnation });
    const late = store.bound(route, generation, { policy: binding.policy, epoch: binding.epoch, id: binding.binding, incarnation: binding.incarnation });
    assert.equal(await late.claim({ key: v.read(3), current: () => true }), 'ALREADY_SPENT');
    assert.equal(cover(w).writes, 20);
    await read(w, v, 21);
});

test('a generation with folded reads can be closed, and only when the chain fits', async () => {
    for (const [name, spoil, want] of [
        ['whole', () => {}, 'COMMITTED'],
        ['another last read', w => { cover(w).folded.last = op(1) + ':READ:4'; }, 'UNKNOWN_DENY'],
        ['a gap', w => { cover(w).folded.through = 7; }, 'UNKNOWN_DENY'],
        ['a lost record', w => { w.db.rows().delete(rows(w, 'READ').find(([, r]) => r.coverageIndex === 9)[0]); }, 'UNKNOWN_DENY'],
        ['a read of an unknown end', w => { rows(w, 'READ')[0][1].classification = 'EMISSION_UNKNOWN'; }, 'UNKNOWN_DENY'],
        ['no trace of the folding', w => { delete cover(w).folded; }, 'UNKNOWN_DENY']]) {
        const w = world(), v = await visit(w, 1, 1);
        await reads(w, v, 1, 10);
        spoil(w);
        assert.equal(await close(w), want, name);
        assert.equal(cover(w).sealed === true, want === 'COMMITTED', name);
    }
});

test('a record that does not fit is kept, with all after it, and the reads go on', async () => {
    for (const change of [{ classification: 'LOCAL_COMPLETE_TIME_HELD' }, { stage: 'UNKNOWN', classification: 'EMISSION_UNKNOWN' }, { transportBinding: 'x' }, { coveragePrevious: 'x' }]) {
        const w = world(), v = await visit(w, 1, 1);
        await reads(w, v, 1, 5);
        Object.assign(rows(w, 'READ').find(([, r]) => r.coverageIndex === 4)[1], change);
        await reads(w, v, 6, 12);
        assert.equal(cover(w).folded.through, 3);
        assert.deepEqual(rows(w, 'READ').map(([, r]) => r.coverageIndex).sort((a, b) => a - b), [4, 5, 6, 7, 8, 9, 10, 11, 12]);
        assert.equal(await close(w), 'UNKNOWN_DENY');
    }
});

test('a folding that is cut off leaves the ledger as it was', async () => {
    const w = world(), v = await visit(w, 1, 1);
    await reads(w, v, 1, 5);
    const before = structuredClone(w.db.rows());
    w.db.broken = written => [...written.values()].includes(undefined);
    assert.equal(await v.ledger.claim({ key: v.read(6) }), 'UNKNOWN_DENY');
    assert.deepEqual(w.db.rows(), before);
    w.db.broken = null;
    assert.equal(await close(w), 'COMMITTED');
});

const doc = tab => String(tab).padStart(32, 'd');
const restart = (w, gone = [1, 2, 3]) => { for (const pair of w.ports) pair.lose(); for (const tab of gone) w.gone.add(doc(tab)); w.session = {}; w.start(); };
test('a new browser session drops the settled documents of the former ones, a new Worker does not', async () => {
    const w = world(), v = await visit(w, 1, 1);
    await reads(w, v, 1, 5);
    await w.go(200);
    await reads(w, await visit(w, 2, 2), 1, 1);
    const kept = w.db.rows().size;
    v.pair.lose(); w.start(); await settled();
    assert.equal(w.db.rows().size, kept, 'the same session');
    restart(w); await settled();
    assert.deepEqual([...w.db.rows().keys()].sort(), ['@d9r-data-budget', '@global']);
    assert.notEqual(w.db.rows().get('@global').schedule, null, 'the shared delay stays');
    const next = await visit(w, 3, 3);
    assert.equal(next.confirmed, true);
    assert.equal(await next.ledger.claim({ key: next.read(1) }), 'NO_DEBIT', 'and counts in full');
    await w.go(1000);
    await reads(w, next, 1, 3);
});

test('the records of a page stay as long as the browser does not say that it is gone, whatever the session says', async () => {
    const w = world(), v = await visit(w, 1, 1);
    await reads(w, v, 1, 5);
    const before = structuredClone(w.db.rows());
    restart(w, []); await settled();
    assert.deepEqual(w.db.rows(), before);
    assert.equal(w.session.liveFlowSession.tidy, false);
    w.gone.add(doc(1)); w.start(); await settled();
    assert.equal(rows(w, 'D26_COVERAGE').length, 0);
    assert.equal(w.session.liveFlowSession.tidy, true);
});

test('a document with anything unsettled stays whole, and so does the place of its read', async () => {
    for (const spoil of [
        async (w, v) => { await read(w, v, 6, 'open'); },
        async (w, v) => { await read(w, v, 6, 'open'); await v.ledger.unknown(v.read(6)); },
        async w => { rows(w, 'READ')[0][1].classification = 'LOCAL_COMPLETE_TIME_HELD'; },
        async w => { rows(w, 'DATA')[0][1].result = 'RESERVED'; },
        async w => { cover(w).session = null; }]) {
        const w = world(), v = await visit(w, 1, 1);
        await reads(w, v, 1, 5);
        await spoil(w, v);
        const before = structuredClone(w.db.rows());
        restart(w); await settled();
        assert.deepEqual(w.db.rows(), before);
        restart(w); await settled();
        assert.deepEqual(w.db.rows(), before);
    }
});

test('tidying that is cut off goes on at the next start of a Worker', async () => {
    const w = world();
    for (const n of [1, 2, 3]) { await reads(w, await visit(w, n, n), 1, 3); await w.go(200); }
    let times = 0;
    w.db.broken = written => [...written.values()].includes(undefined) && ++times === 2;
    restart(w); await settled();
    assert.equal(rows(w, 'D26_COVERAGE').length, 2);
    for (const [, row] of rows(w, 'D26_COVERAGE')) assert.equal(rows(w, 'READ').filter(([, r]) => r.generation === row.generation).length, 2, 'whole');
    assert.equal(w.session.liveFlowSession.tidy, false);
    w.start(); await settled();
    assert.equal(rows(w, 'D26_COVERAGE').length, 0);
    assert.equal(w.session.liveFlowSession.tidy, true);
});

test('without an identifier of the session nothing is dropped', async () => {
    const w = world(), v = await visit(w, 1, 1);
    await reads(w, v, 1, 5);
    const before = w.db.rows().size;
    v.pair.lose();
    w.session = new Proxy({}, { get() { throw Error('no storage'); } });
    w.start(); await settled();
    assert.equal(w.db.rows().size, before);
    const two = await visit(w, 2, 2);
    await two.ledger.claim({ key: two.read(1) }); await w.go(1000);
    await reads(w, two, 1, 1);
    assert.equal(rows(w, 'D26_COVERAGE').find(([, row]) => row.route.tabId === 2)[1].session, null);
});
