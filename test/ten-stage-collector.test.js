'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { setup } = require('./fixtures/retirement-harness');
const stages = ['parser', 'classification', 'temporal', 'dueBridge', 'future', 'bridge', 'pending', 'scheduler', 'launch', 'renderer'];
function conserved(result) {
    assert.equal(result.status, 'CONSERVED', JSON.stringify(result));
    assert.deepEqual(Object.keys(result.stages), stages);
    for (const stage of Object.values(result.stages)) {
        assert.equal(stage.coverage, 'COMPLETE');
        assert.equal(stage.equation.input, stage.equation.forwarded + stage.equation.explicitRemoval + stage.equation.retained);
    }
    assert.equal(result.ledger.lostUnaccounted, 0); assert.equal(result.ledger.overflowUnaccounted, 0);
    assert.equal(result.scopeClosure, 'NOT_IMPLEMENTED');
}
for (const mode of ['live', 'replay']) test(mode + ' actual accepted batch through native settlement conserves all ten stages', async () => {
    const s = setup({ mode, collector: true });
    try {
        assert.equal(s.collector.snapshot().status, 'INCOMPLETE');
        await s.start(); await s.answer(s.payload());
        conserved(s.collector.snapshot()); s.tick();
        const active = s.collector.snapshot(); conserved(active);
        assert.equal(active.observedCounts.displayed, 1); assert.equal(active.activeNative, 1);
        assert.equal(s.collector.retireComplete(), 0);
        await s.settle(); conserved(s.collector.snapshot());
        assert.equal(s.collector.retireComplete(), 1); conserved(s.collector.snapshot());
        const projected = s.collector.snapshot(s.batches[0].scope);
        assert.equal(projected.status, 'PARTIAL'); assert.equal(projected.observedCounts.displayed, 1);
        assert.equal(projected.scopeClosure, 'NOT_IMPLEMENTED');
    } finally { s.h.owner.cancel(); }
});
for (const mode of ['live', 'replay']) test(mode + ' accepted empty response proves zero input rather than absent collectors', async () => {
    const s = setup({ mode, collector: true });
    try { await s.start(); await s.answer(s.payload([])); const result = s.collector.snapshot(); conserved(result);
        assert.equal(result.acceptedResponses, 1); assert.equal(result.observedCounts.parsed, 0); }
    finally { s.h.owner.cancel(); }
});
test('actual Replay leaf fanout and no-output retain separate outer audit units', async () => {
    const s = setup({ mode: 'replay', collector: true, display: false });
    try {
        await s.start(); const p = s.payload(['one']);
        const actions = p.continuationContents.liveChatContinuation.actions;
        actions[0].replayChatItemAction.actions.push(actions[0].replayChatItemAction.actions[0], {});
        await s.answer(p); const r = s.collector.snapshot(); conserved(r);
        assert.equal(r.outerActions, 1); assert.equal(r.observedCounts.receivedActions, 3);
        assert.equal(r.observedCounts.parsed, 2); assert.equal(r.observedCounts.parseFailed, 1);
        assert.equal(r.observedCounts.exactIdDeduped, 1); assert.equal(r.observedCounts.bridgeFiltered, 1);
    } finally { s.h.owner.cancel(); }
});
test('two future-only tickets promote in one ordered batch with truthful Scope partial projection', async () => {
    const s = setup({ mode: 'replay', collector: true });
    try {
        await s.start(); await s.answer(s.payload(['a'], 'first', [5000]));
        conserved(s.collector.snapshot()); assert.equal(s.collector.snapshot().unassigned, 1);
        await s.h.advance(1000); await s.answer(s.payload(['b'], 'second', [6000]), 1);
        const future = s.collector.snapshot(); conserved(future); assert.equal(future.observedCounts.futureQueued, 2);
        assert.equal(future.unassigned, 2); assert.equal(s.view.status().scopes.length, 0);
        s.h.facts.currentTime = 6; await s.h.advance(2000);
        const due = s.collector.snapshot(); conserved(due); assert.equal(due.observedFuturePromotions, 2);
        assert.equal(due.observedCounts.futureQueued, 0); assert.equal(due.observedCounts.dueClassified, 2);
        assert.equal(s.batches.length, 1); assert.equal(s.collector.snapshot(s.batches[0].scope).status, 'PARTIAL');
    } finally { s.h.owner.cancel(); }
});
test('Display and exact-ID dispositions never become Pending drops', async () => {
    const s = setup({ collector: true, display: false });
    try {
        await s.start(); await s.answer(s.payload(['same', 'same', 'other']));
        const r = s.collector.snapshot(); conserved(r);
        assert.equal(r.observedCounts.bridgeDeduped, 1); assert.equal(r.observedCounts.bridgeFiltered, 2);
        assert.equal(r.observedCounts.pendingExplicitDrop, 0); assert.equal(r.observedCounts.enqueued, 0);
        assert.equal(s.collector.retireComplete(), 3); conserved(s.collector.snapshot());
    } finally { s.h.owner.cancel(); }
});
test('actual collision retained versus actual Pending owner removal', async () => {
    const s = setup({ collector: true, blocked: true });
    try {
        await s.start(); await s.answer(s.payload()); s.tick();
        const blocked = s.collector.snapshot(); conserved(blocked); assert.equal(blocked.observedCounts.schedulerRetained, 1);
        assert.equal(blocked.observedCounts.schedulerExplicitDrop, 0); s.runtime.clear();
        const removed = s.collector.snapshot(); conserved(removed); assert.equal(removed.observedCounts.schedulerExplicitDrop, 1);
        assert.equal(s.collector.retireComplete(), 1); conserved(s.collector.snapshot());
    } finally { s.h.owner.cancel(); }
});
test('launch rejected while pending is retained, cancel-only native obligation is unresolved', async () => {
    const s = setup({ collector: true, animationMode: 'never' });
    try {
        await s.start(); await s.answer(s.payload()); s.collector.snapshot();
        s.r.video.paused = true; s.tick();
        const rejected = s.collector.snapshot(); conserved(rejected);
        assert.equal(rejected.observedCounts.schedulerRetained, 1); assert.equal(rejected.observedCounts.selected, 0);
        assert.equal(s.collector.retireComplete(), 0);
    } finally { s.h.owner.cancel(); }
    const n = setup({ collector: true, animationMode: 'never' });
    try {
        await n.start(); await n.answer(n.payload()); n.tick(); conserved(n.collector.snapshot());
        n.r.renderer.cleanupOverlay(); const r = n.collector.snapshot(); conserved(r);
        assert.equal(r.activeNative, 1); assert.equal(n.collector.retireComplete(), 0);
    } finally { n.h.owner.cancel(); }
});
for (const partial of [false, true]) test('actual enqueue throw partial=' + partial + ' stays incomplete', async () => {
    const s = setup({ collector: true, enqueueError: {}, partialEnqueue: partial });
    try { await s.start(); await s.answer(s.payload()); assert.equal(s.collector.snapshot().status, 'INCOMPLETE');
        assert.equal(s.collector.retireComplete(), 0); }
    finally { s.h.owner.cancel(); }
});
test('missing source cannot pass balanced empty Ledger; copied and duplicate proofs remain sticky', async () => {
    const s = setup({ collector: true, omitCollectorSource: 'renderer' });
    try { await s.start(); await s.answer(s.payload([])); const r = s.collector.snapshot();
        assert.equal(r.status, 'INCOMPLETE'); assert.equal(r.ledger, null); assert.ok(r.missingSources.includes('renderer')); }
    finally { s.h.owner.cancel(); }
    for (const copied of [false, true]) {
        const f = setup({ collector: true });
        try { await f.start(); await f.answer(f.payload([]));
            const proof = f.log.find(e => e.kind === 'audit').proof;
            f.collector.observe('audit', copied ? { ...proof } : proof);
            assert.equal(f.collector.snapshot().status, 'INCOMPLETE');
            assert.equal(f.collector.snapshot().status, 'INCOMPLETE');
        } finally { f.h.owner.cancel(); }
    }
});
test('actual old Scope terminal under newer Scope preserves original projection', async () => {
    const s = setup({ native: true, collector: true });
    try {
        await s.start(); await s.answer(s.payload(['a', 'future'], 'first', [0, 5000]));
        s.collector.snapshot(); const a = s.batches[0].scope; s.tick(); s.collector.snapshot();
        s.h.seeking(true, 30); s.h.seeking(false, 30); await s.h.tick();
        await s.answer(s.payload(['b'], 'fresh', [30000]), 1); const b = s.batches.at(-1).scope;
        assert.notEqual(a, b); conserved(s.collector.snapshot());
        assert.equal(s.collector.snapshot(a).activeNative, 1); assert.equal(s.collector.snapshot(b).activeNative, 0);
        await s.settle(); conserved(s.collector.snapshot());
        assert.equal(s.collector.snapshot(a).activeNative, 0); assert.equal(s.collector.snapshot(b).activeNative, 0);
    } finally { s.h.owner.cancel(); }
});

for (const kind of ['audit', 'transition', 'content', 'item', 'evaluation', 'renderer']) test('missing actual ' + kind + ' notification is never balanced-zero success', async () => {
    const s = setup({ collector: true, dropCollectorKind: kind });
    try {
        await s.start(); await s.answer(s.payload()); s.tick(); await s.settle();
        const r = s.collector.snapshot(); assert.equal(r.status, 'INCOMPLETE'); assert.equal(r.ledger, null);
        assert.ok(r.faults.some(code => code.includes('MISSING') || code.includes('RETIREMENT') || code.includes('IDENTITY')));
    } finally { s.h.owner.cancel(); }
});

for (const missingRuntime of [true, false]) test('verified admission rejection has only bridge D; missingRuntime=' + missingRuntime, async () => {
    const s = setup({ collector: true, missingRuntime, rejectEnqueue: !missingRuntime });
    try {
        await s.start(); await s.answer(s.payload()); const r = s.collector.snapshot(); conserved(r);
        assert.equal(r.observedCounts.bridgeAdmissionRejected, 1); assert.equal(r.observedCounts.enqueued, 0);
        assert.equal(r.observedCounts.pendingExplicitDrop, 0); assert.equal(r.observedCounts.schedulerExplicitDrop, 0);
        assert.equal(s.collector.retireComplete(), 1);
    } finally { s.h.owner.cancel(); }
});

test('pre-proof GEOMETRY_UNKNOWN carries original item and remains retained, not dropped', async () => {
    const s = setup({ collector: true, unknownGeometry: true });
    try {
        await s.start(); await s.answer(s.payload(['a','b','c','d','e','f'])); s.tick();
        const events = s.log.filter(e => e.kind === 'evaluation').map(e => s.scheduler.recognizeEvaluationProof(e.proof));
        assert.equal(events.length, 5); assert.ok(events.every(e => e.state === 'FINAL_DELIVERED' && e.event.outcome === 'GEOMETRY_UNKNOWN'));
        for (const e of events) assert.ok(s.originals.get(e.event.item));
        const r = s.collector.snapshot(); conserved(r); assert.equal(r.observedCounts.schedulerRetained, 6);
        assert.equal(r.observedCounts.schedulerExplicitDrop, 0); assert.equal(s.r.animations.length, 0);
    } finally { s.h.owner.cancel(); }
});

for (const mode of ['live','replay']) test(mode + ' parser exception leaves unknown tail and no accepted origin', async () => {
    const s = setup({ mode, collector: true }); let tail = 0;
    try {
        await s.start(); const p = s.payload(['first']);
        const actions = p.continuationContents.liveChatContinuation.actions;
        const leaves = mode === 'replay' ? actions[0].replayChatItemAction.actions : actions;
        leaves.push({ addChatItemAction: { item: { liveChatTextMessageRenderer: { get authorName() { throw {}; } } } } },
            { get addChatItemAction() { tail++; return {}; } });
        await s.answer(p); assert.equal(tail, 0); assert.equal(s.h.owner.status().accepted, 0);
        assert.equal(s.collector.snapshot().status, 'INCOMPLETE'); assert.equal(s.collector.retireComplete(), 0);
    } finally { s.h.owner.cancel(); }
});

for (const reason of ['abort', 'stale']) test('unaccepted ' + reason + ' READ is not an empty accepted response', async () => {
    const s = setup({ collector: true });
    try {
        await s.start(); if (reason === 'abort') s.h.owner.cancel(); else s.h.facts.targetId = 'different';
        await s.answer(s.payload()); const r = s.collector.snapshot(); assert.equal(r.status, 'INCOMPLETE');
        assert.equal(r.acceptedResponses, 0); assert.equal(s.ownerPort.observationStatus().origins, 0);
    } finally { s.h.owner.cancel(); }
});

test('actual temporal capacity discard preserves stock equation and retires only proven discarded identities', async () => {
    const s = setup({ mode: 'replay', collector: true });
    try {
        await s.start(); const ids = Array.from({ length: 101 }, (_, i) => 'f-' + i);
        await s.answer(s.payload(ids, 'first', ids.map((_, i) => 5000 + i)));
        const r = s.collector.snapshot(); conserved(r);
        assert.equal(r.observedCounts.futureClassified, 101); assert.equal(r.observedCounts.futureQueued, 100);
        assert.equal(r.observedCounts.capacityDropped, 1); assert.equal(r.unassigned, 101);
        assert.equal(s.collector.retireComplete(), 1); conserved(s.collector.snapshot());
    } finally { s.h.owner.cancel(); }
});

test('actual COVERAGE_HOLE retained original future remains an unresolved Owner obligation', async () => {
    const s = setup({ native: true, collector: true });
    try {
        await s.start(); await s.answer(s.payload(['a','future'], 'first', [0,60000]));
        conserved(s.collector.snapshot()); s.tick(); s.collector.snapshot(); await s.h.tick();
        await s.answer(s.payload(['repair','later'], 'repair', [0,500]), 1);
        const r = s.collector.snapshot(); conserved(r); assert.equal(r.observedCounts.futureQueued, 2);
        assert.equal(r.unassigned, 2); assert.equal(s.collector.retireComplete(), 0);
    } finally { s.h.owner.cancel(); }
});

for (const receiver of ['audit','content','item','renderer','transition']) test(receiver + ' receiver throw cannot certify collector despite actual Product effects', async () => {
    const s = setup({ collector: true, [receiver]() { throw Error('private receiver'); } });
    try {
        await s.start(); await s.answer(s.payload()); s.tick(); if (s.r.animations.length) await s.settle();
        assert.equal(s.h.owner.status().accepted, 1); assert.equal(s.h.requests.length, 1);
        assert.equal(s.collector.snapshot().status, 'INCOMPLETE');
    } finally { s.h.owner.cancel(); }
});

test('snapshot from pending notification is reentrant/incomplete without Product control', async () => {
    let pending;
    const s = setup({ collector: true, content(event, proof, api) { pending = api.collector.snapshot(); } });
    try {
        await s.start(); await s.answer(s.payload()); assert.equal(pending.status, 'INCOMPLETE');
        assert.equal(s.h.owner.status().accepted, 1); assert.equal(s.runtime.queue.snapshot().length, 1);
        assert.equal(s.collector.snapshot().status, 'INCOMPLETE');
    } finally { s.h.owner.cancel(); }
});

for (const count of [1024, 1025]) test('original occurrence bound ' + count + ' preserves Product and truthful coverage', async () => {
    const s = setup({ collector: true, display: false });
    try {
        await s.start(); await s.answer(s.payload(Array.from({ length: count }, (_, i) => 'id-' + i)));
        assert.equal(s.h.owner.status().accepted, 1); assert.equal(s.batches[0].messages.length, count);
        assert.equal(s.ownerPort.observationStatus().exhausted, count > 1024);
        if (count === 1024) { conserved(s.collector.snapshot()); assert.equal(s.collector.retireComplete(), 1024); conserved(s.collector.snapshot()); }
        else { assert.equal(s.collector.snapshot().status, 'INCOMPLETE'); assert.equal(s.collector.retireComplete(), 0); }
    } finally { s.h.owner.cancel(); }
});

test('original 64-origin overflow stays UNKNOWN after finalized empty audits release records', async () => {
    const s = setup({ collector: true });
    try {
        await s.start();
        for (let i = 0; i < 65; i++) {
            if (i) { s.h.clock.set(i * 1000); s.h.owner.synchronize(); s.h.clock.fire(); }
            await s.answer(s.payload([], 'next-' + i), i);
        }
        assert.equal(s.h.owner.status().accepted, 65); assert.equal(s.ownerPort.observationStatus().origins, 64);
        assert.equal(s.collector.snapshot().status, 'INCOMPLETE');
        assert.equal(s.ownerPort.observationStatus().origins, 0); assert.equal(s.ownerPort.observationStatus().exhausted, true);
        assert.equal(s.collector.snapshot().status, 'INCOMPLETE');
    } finally { s.h.owner.cancel(); }
});

test('actual native rejection plus cleanup settles original obligation; cleanup fault never does', async () => {
    const s = setup({ collector: true });
    try {
        await s.start(); await s.answer(s.payload()); s.tick(); conserved(s.collector.snapshot());
        await s.settle(0, true); conserved(s.collector.snapshot()); assert.equal(s.collector.retireComplete(), 1);
    } finally { s.h.owner.cancel(); }
    const f = setup({ collector: true });
    try {
        await f.start(); await f.answer(f.payload()); f.tick(); f.collector.snapshot();
        f.r.setRemoveFailure(true); assert.throws(() => f.r.renderer.cleanupOverlay(), /remove failed/);
        f.r.setRemoveFailure(false); await f.settle();
        assert.equal(f.collector.snapshot().status, 'INCOMPLETE'); assert.equal(f.collector.retireComplete(), 0);
    } finally { f.h.owner.cancel(); }
});

test('Collector construction/import is inert and snapshots contain no payload or opaque identities', async () => {
    const fs = require('node:fs'), vm = require('node:vm');
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(require.resolve('../src/ten-stage-collector'), 'utf8'), { module, Object, Map, WeakMap, Set, WeakSet, Number, Error });
    assert.equal(typeof module.exports.createTenStageCollector, 'function');
    const s = setup({ collector: true });
    try {
        await s.start(); await s.answer(s.payload(['private-content-id'])); const json = JSON.stringify(s.collector.snapshot());
        for (const text of ['private-content-id', 'fixture', 'continuation', 'visitorData', 'ticket', 'pendingOwner']) assert.equal(json.includes(text), false);
    } finally { s.h.owner.cancel(); }
});

for (const mode of ['copied','duplicate','foreign']) test('Temporal ' + mode + ' proof cannot be reused as a genuine transition', async () => {
    const s = setup({ collector: true });
    let other;
    try {
        await s.start(); await s.answer(s.payload()); conserved(s.collector.snapshot());
        let proof = s.log.find(e => e.kind === 'transition').proof;
        if (mode === 'copied') proof = { ...proof };
        if (mode === 'foreign') {
            other = setup({ collector: true }); await other.start(); await other.answer(other.payload());
            proof = other.log.find(e => e.kind === 'transition').proof;
        }
        s.collector.observe('transition', proof);
        assert.equal(s.collector.snapshot().status, 'INCOMPLETE');
        assert.equal(s.collector.snapshot().status, 'INCOMPLETE');
    } finally { s.h.owner.cancel(); other?.h.owner.cancel(); }
});

test('actual M3a delayed selective removal preserves exact interleaved Scope A30/B1 provenance', async () => {
    const s = setup({ native: true, collector: true, unknownGeometry: true, delayPendingRemoval: true });
    try {
        await s.start(); const ids = Array.from({ length: 30 }, (_, i) => 'a-' + i);
        await s.answer(s.payload(ids, 'first', ids.map(() => 0))); const a = s.batches[0].scope;
        conserved(s.collector.snapshot());
        s.h.seeking(true, 30); s.h.seeking(false, 30); await s.h.tick();
        await s.answer(s.payload(['b'], 'fresh', [30000]), 1);
        const b = s.batches.at(-1).scope; assert.notEqual(a, b);
        assert.equal(s.runtime.queue.snapshot().length, 31); conserved(s.collector.snapshot());
        assert.equal(s.collector.snapshot(a).observedCounts.schedulerRetained, 30);
        assert.equal(s.collector.snapshot(b).observedCounts.schedulerRetained, 1);
        s.tick(); conserved(s.collector.snapshot());
        const evaluations = s.log.filter(e => e.kind === 'evaluation').map(e => s.scheduler.recognizeEvaluationProof(e.proof));
        assert.equal(evaluations.length, 5);
        assert.ok(evaluations.every(e => e.event.outcome === 'GEOMETRY_UNKNOWN' && s.originals.get(e.event.item).association.scope === a));
        const proof = s.view.remove(s.pendingOperations[0]);
        assert.equal(proof.status, 'APPLIED'); assert.equal(proof.proof, 'VERIFIED'); assert.equal(proof.count, 30);
        const r = s.collector.snapshot(); conserved(r); assert.equal(r.observedCounts.schedulerExplicitDrop, 30);
        assert.equal(r.observedCounts.schedulerRetained, 1);
        assert.equal(s.collector.snapshot(a).observedCounts.schedulerExplicitDrop, 30);
        assert.equal(s.collector.snapshot(b).observedCounts.schedulerExplicitDrop, 0);
        assert.equal(s.runtime.queue.snapshot().length, 1); assert.equal(s.r.animations.length, 0);
    } finally { s.h.owner.cancel(); }
});
