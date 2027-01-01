'use strict';
// A way on that only waits for its turn can be handed on again, by proof, as long as nothing was reserved under it. Everything else is refused.
const test = require('node:test'), assert = require('node:assert/strict');
const { op, world, visit } = require('./fixtures/authority-world.js');
const { createPersistentStore } = require('../src/read-ledger-store.js');
const route = { tabId: 1, frameId: 0, documentId: '1'.padStart(32, 'd') }, current = () => true;
const store = (w, incarnation = 'one') => createPersistentStore({ indexedDB: w.db.indexedDB, now: () => w.now, incarnation, session: () => 'first' });
const CADENCE = '@d26-clean-cadence';
const link = n => String(n).repeat(32).slice(0, 32);
const row = (w, kind) => [...w.db.rows()].find(([, r]) => r.kind === kind)[1];
const count = (w, kind) => [...w.db.rows()].filter(([, r]) => r.kind === kind).length;

// An archive whose reading ended cleanly and was sealed over the new connection 1. Nothing was asked for yet.
async function sealed(paused) {
    const w = world(), answer = w.answer; w.answer = target => ({ ...answer(target), mode: 'replay' });
    const v = await visit(w, 1, 1), key = v.read(1), s = store(w);
    await v.ledger.claim({ key }); await v.ledger.beforeDispatch({ key }); v.ledger.markInvocation(key); await v.ledger.settle({ key, delay: 1000 });
    const old = row(w, 'R6_TRANSPORT'), epoch = old.epoch, verifier = row(w, 'D26_COVERAGE').handoffVerifier;
    assert.equal(await s.sealAuthenticatedClosure(route, op(1), { epoch, binding: old.binding, verifier: row(w, 'D26_COVERAGE').closureVerifier, dataBinding: link(1), current }), 'COMMITTED');
    const admit = (s, binding, operation) => s.successorIntake(route, op(1), { kind: 'ADMIT', binding, operation: op(operation), current });
    const pass = (s, binding, newBinding, more = {}) => s.successorIntake(route, op(1), { kind: 'TRANSFER', binding, newBinding, epoch, verifier, current, ...more });
    const look = (s, binding) => s.successorIntake(route, op(1), { kind: 'LOOKUP', binding, current });
    const ask = (s, binding, n) => s.data({ route, operationId: op(n), sourceId: op(n), targetId: 'made-up', current, cleanFrom: op(1), cleanAdmission: binding });
    // What a former way on of this kind left: the next one comes a full second later, and another Worker counts it anew.
    if (paused) w.db.rows().set(CADENCE, { version: 1, key: op(40), incarnation: 'gone', at: w.now });
    return { w, s, admit, pass, look, ask };
}

test('one that waits goes on from Worker to Worker, and one request comes out of it', async () => {
    const { w, s, admit, pass, look, ask } = await sealed(true), data = count(w, 'DATA');
    let last = s;
    for (let n = 1; n <= 8; n++) {
        assert.equal(await admit(last, link(n), 10 + n), 'COMMITTED');
        assert.equal(await ask(last, link(n), 10 + n), 'DATA_CADENCE_WAIT', 'every Worker counts the pause in full');
        last = store(w, 'later' + n); w.now += 400;
        assert.equal((await look(last, link(n))).binding, link(n));
        assert.equal(await pass(last, link(n), link(n + 1)), 'COMMITTED');
    }
    assert.equal(count(w, 'DATA'), data, 'nothing was reserved meanwhile');
    assert.equal(await admit(last, link(9), 30), 'COMMITTED');
    assert.equal(await ask(last, link(9), 30), 'DATA_CADENCE_WAIT');
    for (const step of [500, 499]) { w.now += step; assert.equal(await ask(last, link(9), 30), 'DATA_CADENCE_WAIT'); }
    // Then the short pause between two checks of any kind, which the same Worker counts from here.
    w.now += 1; assert.equal(await ask(last, link(9), 30), 'DATA_CADENCE_WAIT');
    w.now += 100; assert.equal(await ask(last, link(9), 30), 'COMMITTED');
    assert.equal(count(w, 'DATA'), data + 1);
});

test('the former connection can reserve nothing more, neither before nor after the next one did', async () => {
    const { w, s, admit, pass, ask } = await sealed();
    await admit(s, link(1), 11); await ask(s, link(1), 11); w.now += 5000;
    assert.equal(await pass(s, link(1), link(2)), 'COMMITTED');
    for (const step of ['handed on', 'admitted', 'reserved']) {
        assert.equal(await ask(s, link(1), 11), 'UNKNOWN_DENY', step);
        assert.equal(await admit(s, link(1), 11), 'UNKNOWN_DENY', step);
        assert.equal(await pass(s, link(1), link(3)), 'UNKNOWN_DENY', step);
        if (step === 'handed on') assert.equal(await admit(s, link(2), 12), 'COMMITTED');
        if (step === 'admitted') assert.equal(await ask(s, link(2), 12), 'COMMITTED');
    }
});

test('after the reservation nothing is handed on, whatever became of it', async () => {
    for (const result of [null, 'READY', 'DENIED', 'SOURCE_NOT_READY']) {
        const { w, s, admit, pass, look, ask } = await sealed();
        await admit(s, link(1), 11); await ask(s, link(1), 11); w.now += 1000;
        assert.equal(await ask(s, link(1), 11), 'COMMITTED');
        assert.equal(Object.hasOwn([...w.db.rows()].find(([, r]) => r.kind === 'D26_COVERAGE' && r.followed === true)[1], 'handoffVerifier'), false, 'the key goes with it');
        if (result) assert.equal(await s.finishData({ route, operationId: op(11), result, completedAt: w.now }), 'COMMITTED');
        for (const s2 of [s, store(w, 'two')]) {
            assert.equal(await look(s2, link(1)), 'UNKNOWN_DENY', String(result));
            assert.equal(await pass(s2, link(1), link(2)), 'UNKNOWN_DENY', String(result));
        }
    }
});

test('a reservation and a hand-over at the same moment: exactly one of them counts', async () => {
    for (const order of [[0, 1], [1, 0]]) {
        const { w, s, admit, pass, ask } = await sealed(), data = count(w, 'DATA');
        await admit(s, link(1), 11); await ask(s, link(1), 11); w.now += 1000;
        const jobs = [() => ask(s, link(1), 11), () => pass(s, link(1), link(2))], out = [];
        await Promise.all(order.map(async i => { out[i] = await jobs[i](); }));
        assert.equal(out.filter(x => x === 'COMMITTED').length, 1, order + ' ' + out);
        assert.equal(count(w, 'DATA'), data + (out[0] === 'COMMITTED' ? 1 : 0));
    }
});

test('a wrong key, epoch, connection, page or a context that ended hands nothing on', async () => {
    const { s, admit, pass } = await sealed(), before = ['UNUSED', 'ADMITTED'];
    for (const state of before) {
        if (state === 'ADMITTED') await admit(s, link(1), 11);
        for (const more of [{ verifier: 'B'.repeat(122) + '==' }, { epoch: 7 }, { current: () => false }]) assert.equal(await pass(s, link(1), link(2), more), 'UNKNOWN_DENY', state);
        assert.equal(await pass(s, link(5), link(2)), 'UNKNOWN_DENY', state);
        assert.equal(await pass(s, link(1), link(1)), 'UNKNOWN_DENY', state);
        assert.equal(await s.successorIntake({ ...route, documentId: 'e'.repeat(32) }, op(1), { kind: 'LOOKUP', binding: link(1), current }), 'UNKNOWN_DENY', state);
    }
    assert.equal(await pass(s, link(1), link(2)), 'COMMITTED');
});

const cover = w => [...w.db.rows()].find(([, r]) => r.kind === 'D26_COVERAGE');
const change = (w, more) => { const [at, kept] = cover(w); w.db.rows().set(at, { ...kept, ...more }); };

test('that nothing was reserved is written down by itself, and ends with the reservation in one transaction', async () => {
    const { w, s, admit, ask } = await sealed();
    assert.equal(cover(w)[1].initialAdmission.state, 'UNUSED');
    await admit(s, link(1), 11); await ask(s, link(1), 11); w.now += 1000;
    assert.deepEqual(cover(w)[1].initialAdmission, { state: 'WAITING', binding: link(1), operation: op(11) });
    // A reservation that could not be written leaves all of it as it was.
    w.db.broken = written => [...written.values()].some(r => r?.followed === true);
    assert.equal(await ask(s, link(1), 11), 'UNKNOWN_DENY');
    w.db.broken = null;
    assert.equal(cover(w)[1].initialAdmission.state, 'WAITING');
    assert.equal(cover(w)[1].followed, undefined);
    assert.equal(await ask(s, link(1), 11), 'COMMITTED');
    assert.equal(cover(w)[1].initialAdmission.state, 'ADMITTED');
    assert.equal(cover(w)[1].followed, true);
});

test('a record of the version before is not taken for one without a reservation', async () => {
    // It wrote ADMITTED for both. With `followed`, without it, or with one that says nothing: none of them is handed on or used.
    for (const followed of [{}, { followed: false }, { followed: true }]) {
        const { w, s, admit, pass, look, ask } = await sealed(), data = count(w, 'DATA');
        change(w, { initialAdmission: { state: 'ADMITTED', binding: link(1), operation: op(11) }, ...followed }); w.now += 5000;
        assert.equal(await look(s, link(1)), 'UNKNOWN_DENY');
        assert.equal(await pass(s, link(1), link(2)), 'UNKNOWN_DENY');
        assert.equal(await admit(s, link(1), 11), 'UNKNOWN_DENY');
        assert.equal(await ask(s, link(1), 11), 'UNKNOWN_DENY');
        assert.equal(count(w, 'DATA'), data);
    }
    // One that it had handed on has no key any more.
    const { w, s, pass, look } = await sealed(), [at, { handoffVerifier, ...kept }] = cover(w);
    w.db.rows().set(at, { ...kept, initialAdmission: { state: 'TRANSFERRED', binding: link(1) } });
    assert.equal(await look(s, link(1)), 'UNKNOWN_DENY');
    assert.equal(await pass(s, link(1), link(2)), 'UNKNOWN_DENY');
});

test('an incomplete or contradictory record is not taken for one without a reservation', async () => {
    const waiting = { state: 'WAITING', binding: link(1), operation: op(11) };
    for (const broken of [{ initialAdmission: undefined }, { initialAdmission: { binding: link(1) } }, { initialAdmission: { ...waiting, state: 'waiting' } },
        { initialAdmission: { ...waiting, operation: undefined } }, { initialAdmission: waiting, followed: true }, { initialAdmission: waiting, followed: 'no' },
        { initialAdmission: waiting, handoffVerifier: undefined }, { initialAdmission: waiting, sealed: undefined }]) {
        const { w, s, pass, look } = await sealed(); change(w, broken);
        assert.equal(await look(s, link(1)), 'UNKNOWN_DENY', JSON.stringify(broken));
        assert.equal(await pass(s, link(1), link(2)), 'UNKNOWN_DENY', JSON.stringify(broken));
    }
});

test('the operation of a former connection is not taken up by another one', async () => {
    const { w, s, admit, pass, ask } = await sealed();
    await admit(s, link(1), 11); await pass(s, link(1), link(2)); await admit(s, link(2), 12); w.now += 5000;
    await ask(s, link(2), 12); w.now += 1000;
    assert.equal(await admit(s, link(2), 13), 'UNKNOWN_DENY');
    assert.equal(await ask(s, link(2), 11), 'UNKNOWN_DENY');
    assert.equal(await ask(s, link(1), 12), 'UNKNOWN_DENY', 'the same operation over the former connection');
    assert.equal(await ask(s, link(2), 12), 'COMMITTED');
});
