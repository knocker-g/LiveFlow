'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/chat-read-core.js');
const { createPresentationEvidence } = require('../src/presentation-evidence.js');

// The counting of what became of each comment, with made-up proofs. The numbers below were written by hand from the states.
function world() {
    const receipts = new Map(), counted = Object.fromEntries(['audit', 'transition', 'temporal', 'content', 'item', 'evaluation', 'renderer'].map(kind => [kind, 0]));
    const document = {}, owner = {}, occurrences = new Map(), done = new Set(), scopes = { a: {}, b: {} }, status = { state: 'OBSERVING', unauditedOrigins: 0 };
    const recognize = proof => receipts.get(proof), delivering = () => false;
    const source = kind => ({ recognize, isDelivering: delivering, status: () => status, coverage: () => counted[kind] });
    const evidence = createPresentationEvidence({ core, ownerPort: { recognizeAuditProof: recognize, recognizeTemporalTransitionProof: recognize, isProofDelivering: delivering, observationStatus: () => status,
        proofCoverage: () => counted, recognizeOccurrence: handle => occurrences.get(handle), finishRetirementAudit: () => true },
    retirement: { recognizeTemporalProof: recognize, consume: () => true, obligations: handle => ({ complete: done.has(handle) }), retire: () => true } });
    for (const kind of ['content', 'item', 'evaluation', 'renderer']) evidence.bindSource(kind, source(kind));
    const tell = (kind, receipt) => { const proof = {}; receipts.set(proof, { state: 'FINAL_DELIVERED', ...receipt }); counted[kind]++; evidence.observe(kind, proof); };
    // One answer of the chat; each state is [where the comment is in time, reason, what the page did with it, how it went on].
    function answer(states, scope = 'a') {
        const ticket = {}, origin = { ticket, document, owner }, association = { scope: scopes[scope], pendingOwner: {} };
        const handles = states.map((_, position) => { const handle = {}; occurrences.set(handle, { origin, position, residence: 'ACCEPTED', association: 'KNOWN_UNASSIGNED' }); return handle; });
        tell('audit', { kind: 'AUDIT', event: { ticket, outcome: 'ACCEPTED', coverage: 'COMPLETE', document, owner, acceptedOrigin: origin, occurrences: handles,
            parser: { state: 'COMPLETE', projection: { receivedActions: states.length, parsed: states.length, parseFailed: 0, parserRetained: 0 }, normalizedOutputs: states.length, unknownTail: false, outerActionCount: states.length } } });
        states.forEach(([to, reason = null, disposition = null, then = []], i) => {
            const occurrence = handles[i], seen = occurrences.get(occurrence), item = {}, attempt = {}, identity = { attempt, ...association };
            if (to !== 'ACCEPTED') tell('transition', { kind: 'TEMPORAL_TRANSITION', event: { owner, document, changes: [{ occurrence, origin, from: 'ACCEPTED', to, reason }] } });
            seen.residence = to;
            if (!disposition) return;
            seen.association = association;
            tell('content', { kind: 'CONTENT', identity: { ...association, occurrences: handles }, event: { occurrence, disposition, item } });
            for (const step of then) {
                if (step === 'launch') { tell('item', { kind: 'ITEM', event: { type: 'LAUNCH_REQUESTED', item, attempt } }); tell('item', { kind: 'ITEM', event: { type: 'LAUNCH_CONFIRMED', item } }); } else if (step === 'commit') tell('renderer', { kind: 'RENDER_COMMIT', identity });
                else if (step === 'end') { tell('renderer', { kind: 'RENDER_TERMINAL', identity, cleanup: true, settlement: 'FINISHED' }); done.add(occurrence); } else tell('item', { kind: 'ITEM', event: { type: 'ITEM_REMOVED', item, source: step } });
            }
        });
        return handles;
    }
    return { evidence, answer, scopes, done, status, occurrences };
}
const states = [
    ['ACCEPTED'], ['FUTURE'], ['DUE'], ['CAPACITY_DROPPED'], ['FILTERED', 'INVALID'], ['FILTERED', 'BEFORE_START'], ['DEDUPLICATED'], ['TEMPORAL_REPLACED'], ['OWNER_TERMINAL'],
    ['DUE', null, 'EXACT_ID_DUPLICATE'], ['DUE', null, 'ADMISSION_REJECTED'], ['DUE', null, 'DISPLAY_SUPPRESSED'], ['DUE', null, 'VISIBILITY_FILTERED'],
    ['DUE', null, 'ADMITTED'], ['DUE', null, 'ADMITTED', ['PRUNE_STALE']], ['DUE', null, 'ADMITTED', ['CLEAR']],
    ['DUE', null, 'ADMITTED', ['launch']], ['DUE', null, 'ADMITTED', ['launch', 'commit']], ['DUE', null, 'ADMITTED', ['launch', 'commit', 'end']]];
const expected = { receivedActions: 19, parsed: 19, displayable: 19, temporalRetained: 1, futureClassified: 2, futureQueued: 1, capacityDropped: 1, dueClassified: 11, dueRetained: 1, dueBridged: 10,
    temporalInvalid: 1, beforeStartFiltered: 1, exactIdDeduped: 1, temporalDiscarded: 2, bridgeDeduped: 1, bridgeAdmissionRejected: 1, bridgeFiltered: 2, enqueued: 6, schedulerEligible: 6,
    schedulerRetained: 1, staleDropped: 1, schedulerExplicitDrop: 1, selected: 3, launched: 3, rendererRetained: 1, displayed: 2 };
const counts = (shot, times = 1) => {
    assert.equal(Object.keys(shot.observedCounts).length, 41, 'every count is there, also those that are zero');
    assert.deepEqual(Object.fromEntries(Object.entries(shot.observedCounts).filter(([, value]) => value !== 0)), Object.fromEntries(Object.entries(expected).map(([key, value]) => [key, value * times])));
};

test('each state of a comment is counted once, and nothing is missing', () => {
    const w = world();
    w.answer(states);
    const shot = w.evidence.snapshot();
    assert.deepEqual([shot.status, shot.faults.length, shot.retainedRecords, shot.unassigned, shot.activeNative, shot.unresolved], ['CONSERVED', 0, 19, 9, 1, 18]);
    counts(shot);
    w.answer(states);
    counts(w.evidence.snapshot(), 2);
    counts(w.evidence.snapshot(), 2);
});

test('comments that are done keep their counts after they are let go, for all and for their own part', () => {
    const w = world(), handles = w.answer(states);
    w.answer([['DUE', null, 'ADMITTED', ['launch', 'commit', 'end']]], 'b');
    for (const handle of handles.slice(9)) w.done.add(handle);
    const before = w.evidence.snapshot(), part = w.evidence.snapshot(w.scopes.a);
    w.evidence.retireComplete();
    const after = w.evidence.snapshot(), later = w.evidence.snapshot(w.scopes.a);
    assert.equal(after.retired, 11);
    assert.deepEqual(after.observedCounts, before.observedCounts);
    assert.deepEqual(later.observedCounts, part.observedCounts);
    assert.deepEqual([part.observedCounts.displayable, part.observedCounts.displayed, w.evidence.snapshot(w.scopes.b).observedCounts.displayed], [10, 2, 1]);
    assert.deepEqual([part.status, later.status, after.status], ['PARTIAL', 'PARTIAL', 'CONSERVED']);
});

test('what is not known is never a full account', () => {
    const w = world(), [handle] = w.answer(states);
    w.occurrences.get(handle).residence = 'DUE';
    assert.deepEqual([w.evidence.snapshot().status, w.evidence.snapshot().ledger, [...w.evidence.snapshot().faults]], ['INCOMPLETE', null, ['TRANSITION_MISSING']]);
    const v = world(); v.answer(states); v.status.unauditedOrigins = 1;
    const first = v.evidence.snapshot(), second = v.evidence.snapshot();
    assert.deepEqual([...second.faults], ['AUDIT_PROOF_MISSING']);
    assert.equal(second.status, 'INCOMPLETE');
    counts(first);
});

test('one that was taken back has its own reason and is never lost', () => {
    const w = world();
    w.answer([['DUE', null, 'RETRACTED'], ['DUE', null, 'ADMITTED', ['RETRACTED']], ['DUE', null, 'ADMITTED', ['launch', 'commit', 'end']]]);
    const shot = w.evidence.snapshot(), { displayable, bridgeFiltered, enqueued, schedulerExplicitDrop, staleDropped, displayed } = shot.observedCounts;
    assert.deepEqual([shot.status, shot.faults.length], ['CONSERVED', 0]);
    assert.deepEqual([displayable, bridgeFiltered, enqueued, schedulerExplicitDrop, staleDropped, displayed], [3, 1, 2, 1, 0, 1]);
});
