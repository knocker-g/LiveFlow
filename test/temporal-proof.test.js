'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/chat-read-core');
const { createOccurrenceProvenance } = require('../src/occurrence-provenance');
const { setup } = require('./fixtures/retirement-harness');

test('precise optional reasons preserve FILTERED, original references and one offset read', () => {
    let reads = 0;
    const invalid = { id: 'a', get replayOffsetMsec() { reads++; return reads === 1 ? NaN : 12000; } };
    const before = { id: 'b', replayOffsetMsec: 0 };
    const trace = core.createReplayTemporalTrace({ reasons: true });
    const result = core.selectReplayTemporalWithTrace([invalid, before], 10, 10, 100, trace);
    assert.equal(reads, 1); assert.deepEqual(trace.snapshot().slots, ['FILTERED', 'FILTERED']);
    assert.deepEqual(trace.snapshot().reasons, ['INVALID', 'BEFORE_START']);
    assert.equal(result.filtered[0], invalid); assert.equal(result.filtered[1], before);
});

test('optional trace preserves legacy property reads, tie order and original exception', () => {
    function input() {
        const reads = [];
        const m = id => ({ get id() { reads.push('id' + id); return id; },
            get replayOffsetMsec() { reads.push('offset' + id); return 5000; } });
        return { messages: [m('a'), m('b')], reads };
    }
    const a = input(), b = input(), trace = core.createReplayTemporalTrace({ reasons: true });
    const x = core.selectBoundedReplayDueMessages(a.messages, 0, 0, 1);
    const y = core.selectReplayTemporalWithTrace(b.messages, 0, 0, 1, trace);
    assert.deepEqual(a.reads, b.reads); assert.equal(x.pending[0], a.messages[0]); assert.equal(y.pending[0], b.messages[0]);
    const marker = {}, bad = [{ id: 'x', get replayOffsetMsec() { throw marker; } }];
    const t = core.createReplayTemporalTrace({ reasons: true });
    assert.throws(() => core.selectReplayTemporalWithTrace(bad, 0, 0, 1, t), e => e === marker);
    assert.equal(t.snapshot().state, 'UNKNOWN');
});

test('actual two-ticket future stock becomes one ordered due batch with source-finalized proofs', async () => {
    const pending = [];
    const s = setup({ mode: 'replay', temporal: true, transition(event, proof, api) {
        assert.equal(api.ownerPort.recognizeTemporalTransitionProof(proof).state, 'PENDING'); pending.push(proof);
    } });
    try {
        await s.start(); await s.answer(s.payload(['a'], 'first', [5000]));
        await s.h.advance(1000); await s.answer(s.payload(['b'], 'second', [6000]), 1);
        const audits = s.log.filter(e => e.kind === 'audit').map(e => s.ownerPort.recognizeAuditProof(e.proof).event);
        const [a, b] = audits.map(e => e.occurrences[0]);
        assert.notEqual(audits[0].ticket, audits[1].ticket); assert.equal(s.batches.length, 0);
        assert.equal(s.ownerPort.recognizeOccurrence(a).association, 'KNOWN_UNASSIGNED');
        s.h.facts.currentTime = 6; await s.h.advance(2000);
        assert.equal(s.batches.length, 1); assert.deepEqual(s.batches[0].identity.occurrences, [a, b]);
        const receipts = pending.map(s.ownerPort.recognizeTemporalTransitionProof);
        assert.ok(receipts.every(r => r.state === 'FINAL_DELIVERED'));
        assert.ok(receipts.some(r => r.event.changes.some(c => c.occurrence === a && c.from === 'FUTURE' && c.to === 'FUTURE')));
        assert.ok(receipts.some(r => r.event.changes.some(c => c.occurrence === a && c.from === 'FUTURE' && c.to === 'DUE')));
        assert.equal(s.ownerPort.recognizeTemporalTransitionProof({ ...pending[0] }), null);
        const other = setup({ mode: 'replay', temporal: true });
        assert.equal(other.ownerPort.recognizeTemporalTransitionProof(pending[0]), null); other.h.owner.cancel();
    } finally { s.h.owner.cancel(); }
});

for (const failure of ['throw', 'reentry', 'async']) test('actual transition receiver ' + failure + ' cannot finalize or change accepted Product', async () => {
    let proof;
    const s = setup({ mode: 'replay', temporal: true, transition(event, value, api) {
        proof = value;
        if (failure === 'throw') throw Error('observer');
        if (failure === 'reentry') api.h.owner.cancel();
        if (failure === 'async') return Promise.resolve();
    } });
    try {
        await s.start(); await s.answer(s.payload(['a'], 'next', [5000]));
        assert.equal(s.h.owner.status().accepted, 1); assert.equal(s.h.owner.status().phase === 'TERMINAL', false);
        assert.notEqual(s.ownerPort.recognizeTemporalTransitionProof(proof).state, 'FINAL_DELIVERED');
        assert.equal(s.ownerPort.observationStatus().state, 'UNKNOWN');
        assert.equal(s.h.requests.length, 1);
    } finally { s.h.owner.cancel(); }
});

test('partial source observation and reentry remain unknown without changing selector output', () => {
    let port, proof;
    port = createOccurrenceProvenance({ owner: {}, document: {}, binding: {}, observeTransition(event, p) {
        proof = p; port.temporal([], { state: 'COMPLETE', slots: [], due: [], pending: [], reasons: [] });
    } });
    const occurrences = port.accept({}, {}, [{ id: 'a' }]);
    assert.deepEqual(port.temporal(occurrences, { state: 'COMPLETE', slots: ['FUTURE'], reasons: ['NONE'], due: [], pending: [0] }).pending, occurrences);
    assert.equal(port.recognizeTransitionProof(proof).state, 'UNKNOWN');
    assert.equal(port.temporal(occurrences, { state: 'UNKNOWN', slots: [], due: [], pending: [] }), null);
});

for (const reason of ['SEEK', 'COVERAGE_HOLE']) test('actual ' + reason + ' observes disposal versus retained original future stock', async () => {
    const s = setup({ native: true, temporal: true });
    try {
        await s.start(); await s.answer(s.payload(['a', 'future'], 'first', [0, reason === 'SEEK' ? 5000 : 60000]));
        const audit = s.ownerPort.recognizeAuditProof(s.log.find(e => e.kind === 'audit').proof).event;
        const future = audit.occurrences[1];
        if (reason === 'SEEK') { s.h.seeking(true, 30); s.h.seeking(false, 30); await s.h.tick(); await s.answer(s.payload(['b'], 'fresh', [30000]), 1); }
        else { s.tick(); await s.h.tick(); await s.answer(s.payload(['repair', 'later'], 'repair', [0, 500]), 1); }
        const changes = s.log.filter(e => e.kind === 'transition').flatMap(e => s.ownerPort.recognizeTemporalTransitionProof(e.proof).event.changes).filter(c => c.occurrence === future);
        assert.ok(changes.length > 0);
        if (reason === 'SEEK') assert.ok(changes.some(c => c.to === 'TEMPORAL_REPLACED'));
        else { assert.ok(changes.some(c => c.from === 'FUTURE' && c.to === 'FUTURE')); assert.equal(changes.some(c => c.to === 'TEMPORAL_REPLACED'), false); }
    } finally { s.h.owner.cancel(); }
});
