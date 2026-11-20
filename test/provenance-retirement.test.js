const test = require('node:test');
const assert = require('node:assert/strict');
const { setup } = require('./fixtures/retirement-harness');
const { createOccurrenceProvenance } = require('../src/occurrence-provenance');

for (const kind of ['audit', 'content', 'item', 'renderer']) test(kind + ' producer proof is pending in callback and failed on receiver throw', async () => {
    let pending;
    const s = setup({ [kind](event, proof, api) {
        const source = kind === 'audit' ? api.ownerPort.recognizeAuditProof : kind === 'content' ? api.content.recognizeProof
            : kind === 'item' ? api.scheduler.recognizeProof : api.r.renderer.recognizeProof;
        pending = source(proof); assert.equal(pending.state, 'PENDING');
        if (kind !== 'renderer' || pending.kind === 'RENDER_TERMINAL') throw Error('receiver');
    } });
    await s.start(); await s.answer(s.payload());
    if (kind === 'item' || kind === 'renderer') s.tick();
    if (kind === 'renderer') await s.settle();
    const source = kind === 'audit' ? s.ownerPort.recognizeAuditProof : kind === 'content' ? s.content.recognizeProof
        : kind === 'item' ? s.scheduler.recognizeProof : s.r.renderer.recognizeProof;
    const proofs = s.log.filter(e => e.kind === kind);
    assert.ok(proofs.some(e => source(e.proof).state === 'FAILED'));
    assert.equal(source(Object.freeze({})), null);
    assert.ok(pending); s.h.owner.cancel();
});

test('accepted empty Owner response frees its origin only from finalized actual audit proof', async () => {
    const s = setup(); await s.start(); await s.answer(s.payload([]));
    assert.equal(s.ownerPort.observationStatus().origins, 1);
    assert.equal(s.consumeAll().every(e => e.accepted), true);
    assert.equal(s.ownerPort.observationStatus().origins, 0);
    assert.equal(s.retire.status().retiredOrigins, 1); s.h.owner.cancel();
});

test('Content terminal original occurrences retire once after actual audit and terminal proof', async () => {
    const s = setup({ display: false }); await s.start(); await s.answer(s.payload(['a','a','b']));
    const handles = s.batches[0].identity.occurrences;
    assert.equal(s.consumeAll().every(e => e.accepted), true);
    for (const handle of handles) assert.equal(s.retire.retire(handle), true);
    assert.equal(s.retire.retire(handles[0]), false);
    assert.equal(s.ownerPort.observationStatus().occurrences, 0); assert.equal(s.ownerPort.observationStatus().origins, 0);
    assert.equal(s.retire.status().retiredOccurrences, 3); s.h.owner.cancel();
});

test('actual pending-only removal retires the original item without renderer obligations', async () => {
    const s = setup({ blocked: true }); await s.start(); await s.answer(s.payload()); s.consumeAll();
    const handle = s.batches[0].identity.occurrences[0];
    assert.equal(s.retire.retire(handle), false); s.runtime.clear();
    assert.equal(s.consumeAll().every(e => e.accepted), true); assert.equal(s.retire.retire(handle), true);
    assert.equal(s.r.animations.length, 0); s.h.owner.cancel();
});

test('launch confirmation alone retains occurrence until original native settlement and cleanup', async () => {
    const s = setup(); await s.start(); await s.answer(s.payload()); s.consumeAll();
    const handle = s.batches[0].identity.occurrences[0]; s.tick();
    assert.equal(s.consumeAll().every(e => e.accepted), true);
    assert.equal(s.retire.retire(handle), false); assert.equal(s.retire.obligations(handle).committed, true);
    await s.settle(); assert.equal(s.consumeAll().every(e => e.accepted), true);
    assert.equal(s.retire.retire(handle), true); assert.equal(s.ownerPort.observationStatus().origins, 0); s.h.owner.cancel();
});

test('actual native cancellation without settlement cannot retire even after cleanup emptied active stock', async () => {
    const s = setup({ animationMode: 'never' }); await s.start(); await s.answer(s.payload()); s.consumeAll();
    const handle = s.batches[0].identity.occurrences[0]; s.tick(); s.consumeAll(); s.r.renderer.cleanupOverlay();
    assert.equal(s.r.state.activeDanmaku.size, 0); assert.equal(s.r.renderer.observationStatus().unresolved, 1);
    assert.equal(s.retire.retire(handle), false); assert.equal(s.retire.obligations(handle).native, false); s.h.owner.cancel();
});

test('actual rejected native promise and cleanup produce valid terminal proof exactly once', async () => {
    const s = setup(); await s.start(); await s.answer(s.payload()); s.consumeAll();
    const handle = s.batches[0].identity.occurrences[0]; s.tick(); s.consumeAll(); await s.settle(0, true);
    const terminal = s.log.find(e => s.r.renderer.recognizeProof(e.proof)?.kind === 'RENDER_TERMINAL');
    assert.equal(s.r.renderer.recognizeProof(terminal.proof).settlement, 'REJECTED');
    assert.equal(s.consumeAll().every(e => e.accepted), true); assert.equal(s.retire.retire(handle), true);
    assert.equal(s.retire.consume('renderer', terminal.proof), false); assert.equal(s.retire.status().retiredOccurrences, 1); s.h.owner.cancel();
});

test('cleanup exception latches unknown even when a later callback can clean actual resources', async () => {
    const s = setup(); await s.start(); await s.answer(s.payload()); s.consumeAll();
    const handle = s.batches[0].identity.occurrences[0]; s.tick(); s.consumeAll();
    s.r.setRemoveFailure(true); assert.throws(() => s.r.renderer.cleanupOverlay(), /remove failed/);
    s.r.setRemoveFailure(false); await s.settle();
    assert.equal(s.consumeAll().some(e => !e.accepted), true); assert.equal(s.retire.retire(handle), false);
    assert.equal(s.ownerPort.observationStatus().occurrences, 1); s.h.owner.cancel();
});

for (const partial of [false, true]) test('actual enqueue exception retains unknown obligations, partial=' + partial, async () => {
    const marker = {}; const s = setup({ enqueueError: marker, partialEnqueue: partial });
    await s.start(); await s.answer(s.payload());
    assert.equal(s.h.owner.status().accepted, 1); assert.equal(s.h.owner.status().phase, 'TERMINAL');
    assert.ok(s.log.some(e => e.kind === 'content' && s.content.recognizeProof(e.proof).event.disposition === 'UNKNOWN'));
    assert.equal(s.consumeAll().some(e => !e.accepted), true);
    const handle = s.batches[0].identity.occurrences[0]; assert.equal(s.retire.retire(handle), false);
    assert.equal(s.ownerPort.observationStatus().occurrences, 1);
});

test('copied/foreign/reused proofs and lookalike occurrences cannot release records', async () => {
    const s = setup({ display: false }); await s.start(); await s.answer(s.payload());
    const audit = s.log.find(e => e.kind === 'audit');
    assert.equal(s.retire.consume('audit', Object.freeze({ ...audit.proof })), false);
    const other = setup(); await other.start(); await other.answer(other.payload([]));
    assert.equal(s.retire.consume('audit', other.log.find(e => e.kind === 'audit').proof), false);
    assert.equal(s.retire.retire(Object.freeze({})), false); assert.equal(s.ownerPort.observationStatus().occurrences, 1);
    assert.equal(s.consumeAll().every(e => e.accepted), true);
    const handle = s.batches[0].identity.occurrences[0]; assert.equal(s.retire.retire(handle), true);
    assert.equal(s.retire.consume('audit', audit.proof), false); assert.equal(s.retire.status().state, 'UNKNOWN');
    s.h.owner.cancel(); other.h.owner.cancel();
});

test('missing source and genuine lease lookup failure never become proof', () => {
    const p = createOccurrenceProvenance({ owner: {}, document: {}, binding: {} }), port = p.enableRetirement();
    const message = {}, handles = p.accept({}, {}, [message]);
    assert.equal(p.associate([message], handles, Object.freeze({}), () => null), null);
    assert.equal(port.consume('content', Object.freeze({})), false); assert.equal(port.retire(handles[0]), false);
    assert.equal(p.lookup(handles[0]).association, 'KNOWN_UNASSIGNED'); assert.equal(p.status().occurrences, 1);
});

test('pending callback cannot consume its own proof or retire; normal post-return consumption is separate', async () => {
    let state;
    const s = setup({ audit(event, proof, api) {
        state = api.ownerPort.recognizeAuditProof(proof).state;
        assert.equal(api.retire.consume('audit', proof), false);
    } });
    await s.start(); await s.answer(s.payload([])); assert.equal(state, 'PENDING');
    const proof = s.log.find(e => e.kind === 'audit').proof;
    assert.equal(s.ownerPort.recognizeAuditProof(proof).state, 'UNKNOWN');
    assert.equal(s.retire.consume('audit', proof), false); assert.equal(s.ownerPort.observationStatus().origins, 1); s.h.owner.cancel();
});

test('H-S reentrant processing is blocked and cannot finalize a successful disposition proof', async () => {
    const s = setup({ content(event, proof, api) { assert.throws(() => api.content.processRegisteredBatch(api.batches[0].handle), /REENTRANT_PROCESSING/); } });
    await s.start(); await s.answer(s.payload());
    assert.equal(s.content.recognizeProof(s.log.find(e => e.kind === 'content').proof).state, 'UNKNOWN');
    assert.equal(s.consumeAll().some(e => !e.accepted), true); assert.equal(s.h.owner.status().accepted, 1); s.h.owner.cancel();
});

test('rejected launch needs actual no-token Renderer result before pending deletion can finish obligations', async () => {
    const s = setup(); await s.start(); await s.answer(s.payload()); s.consumeAll();
    const handle = s.batches[0].identity.occurrences[0]; s.r.video.paused = true; s.tick();
    assert.equal(s.consumeAll().every(e => e.accepted), true); assert.equal(s.retire.retire(handle), false);
    assert.equal(s.r.animations.length, 0); s.runtime.clear(); assert.equal(s.consumeAll().every(e => e.accepted), true);
    assert.equal(s.retire.retire(handle), true); s.h.owner.cancel();
});

test('unassociated future-only original responses remain retained until real due association', async () => {
    const s = setup({ mode: 'replay' }); await s.start(); await s.answer(s.payload(['one'], 'first', [5000]));
    const first = s.ownerPort.recognizeAuditProof(s.log.find(e => e.kind === 'audit').proof).event.occurrences[0]; s.consumeAll();
    await s.h.advance(1000); await s.answer(s.payload(['two'], 'second', [6000]), 1);
    const second = s.ownerPort.recognizeAuditProof(s.log.find(e => e.kind === 'audit').proof).event.occurrences[0]; s.consumeAll();
    assert.equal(s.view.status().scopes.length, 0); assert.equal(s.ownerPort.recognizeOccurrence(first).association, 'KNOWN_UNASSIGNED');
    assert.equal(s.retire.retire(first), false); assert.equal(s.retire.retire(second), false);
    s.h.facts.currentTime = 6; await s.h.advance(2000);
    assert.equal(s.batches.length, 1); assert.deepEqual(s.batches[0].identity.occurrences, [first, second]);
    assert.equal(s.consumeAll().every(e => e.accepted), true); s.h.owner.cancel();
});

test('actual SEEK replacement retires future debt, while old Scope native obligation survives under new Scope', async () => {
    const s = setup({ native: true }); await s.start(); await s.answer(s.payload(['a','future'], 'first', [0,5000]));
    const audit = s.ownerPort.recognizeAuditProof(s.log.find(e => e.kind === 'audit').proof).event;
    const [old, future] = audit.occurrences, a = s.batches[0].scope; s.consumeAll(); s.tick(); s.consumeAll();
    s.h.seeking(true, 30); s.h.seeking(false, 30); await s.h.tick();
    assert.equal(s.retire.retire(old), false); assert.equal(s.retire.retire(future), false);
    await s.answer(s.payload(['b'], 'fresh', [30000]), 1);
    const b = s.batches.at(-1).scope; assert.notEqual(a, b);
    assert.equal(s.consumeAll().every(e => e.accepted), true);
    assert.equal(s.retire.obligations(future).content, null); assert.equal(s.retire.obligations(future).temporalTerminal, true);
    assert.equal(s.retire.retire(future), true);
    assert.equal(s.retire.retire(old), false); await s.settle();
    const proof = s.log.find(e => e.kind === 'renderer').proof;
    assert.equal(s.r.renderer.recognizeProof(proof).identity.scope, a);
    assert.equal(s.consumeAll().every(e => e.accepted), true); assert.equal(s.retire.retire(old), true); s.h.owner.cancel();
});

test('actual COVERAGE_HOLE repair retains original future occurrence and does not manufacture terminal proof', async () => {
    const s = setup({ native: true }); await s.start(); await s.answer(s.payload(['a','future'], 'first', [0,60000]));
    const future = s.ownerPort.recognizeAuditProof(s.log.find(e => e.kind === 'audit').proof).event.occurrences[1]; s.consumeAll();
    s.tick(); s.consumeAll(); await s.h.tick(); assert.equal(s.h.owner.status().lastReanchor, 'COVERAGE_HOLE');
    await s.answer(s.payload(['repair','later'], 'repair', [0,500]), 1); s.consumeAll();
    assert.equal(s.ownerPort.recognizeOccurrence(future).residence, 'FUTURE');
    assert.equal(s.retire.retire(future), false); assert.equal(s.log.some(e => e.kind === 'temporal'), false); s.h.owner.cancel();
});

test('64 origins and one-over overflow stay sticky after all finalized zero-output audits release', async () => {
    const s = setup(); await s.start();
    for (let i = 0; i < 65; i++) {
        if (i) { s.h.clock.set(i * 1000); s.h.owner.synchronize(); s.h.clock.fire(); }
        await s.answer(s.payload([], 'next-' + i), i);
    }
    assert.equal(s.h.owner.status().accepted, 65); assert.equal(s.ownerPort.observationStatus().origins, 64);
    assert.equal(s.ownerPort.observationStatus().exhausted, true);
    const result = s.consumeAll(); assert.equal(result.filter(e => e.accepted).length, 64);
    assert.equal(s.ownerPort.observationStatus().origins, 0); assert.equal(s.retire.status().state, 'UNKNOWN');
    s.h.clock.set(65000); s.h.owner.synchronize(); s.h.clock.fire(); await s.answer(s.payload([], 'last'), 65);
    assert.equal(s.h.owner.status().accepted, 66); assert.equal(s.ownerPort.observationStatus().origins, 0);
    assert.equal(s.ownerPort.observationStatus().exhausted, true); s.h.owner.cancel();
});

for (const count of [1024, 1025]) test('actual occurrence bound preserves all Product input at ' + count, async () => {
    const s = setup(); await s.start(); await s.answer(s.payload(Array.from({ length: count }, (_, i) => 'id-' + i)));
    assert.equal(s.h.owner.status().accepted, 1); assert.equal(s.batches[0].messages.length, count);
    assert.equal(s.ownerPort.observationStatus().occurrences, count === 1024 ? 1024 : 0);
    assert.equal(s.ownerPort.observationStatus().exhausted, count > 1024); assert.equal(s.h.requests.length, 1); s.h.owner.cancel();
});

test('metadata receiver failure leaves actual acquisition, queue, renderer and request result equivalent', async () => {
    async function run(observed) {
        const s = setup({ observed, audit() { throw Error('metadata failure'); } }); await s.start(); await s.answer(s.payload()); s.tick();
        const value = { accepted: s.h.owner.status().accepted, history: s.state.currentMessages,
            credit: s.runtime.queue.successfulLaunchSequence(), pending: s.runtime.queue.snapshot().length,
            animations: s.r.animations.length, active: s.r.state.activeDanmaku.size,
            requests: s.h.requests.map(e => ({ url: e.url, body: (e.init || e.request).body })) };
        s.h.owner.cancel(); return value;
    }
    assert.deepEqual(await run(true), await run(false));
});

test('removed-prefix proof stays PENDING until the actual clear operation completes; partial throw prevents finalization', async () => {
    const s = setup(); await s.start(); await s.answer(s.payload(['one','two'])); s.consumeAll();
    const handles = s.batches[0].identity.occurrences, queue = s.runtime.queue.snapshot();
    const marker = {}, shift = Array.prototype.shift;
    Array.prototype.shift = function (...args) {
        if (this.length === 1 && this[0] === queue[1]) throw marker;
        return Reflect.apply(shift, this, args);
    };
    try { assert.throws(() => s.runtime.clear(), error => error === marker); }
    finally { Array.prototype.shift = shift; }
    const proof = s.log.find(e => e.kind === 'item').proof;
    assert.equal(s.scheduler.recognizeProof(proof).state, 'UNKNOWN');
    assert.equal(s.retire.consume('item', proof), false);
    assert.equal(s.retire.retire(handles[0]), false); assert.equal(s.retire.retire(handles[1]), false);
    s.h.owner.cancel();
});

test('native cleanup with failed terminal receiver is not a retire proof even when renderer stock is zero', async () => {
    const s = setup({ renderer(id, proof, api) {
        if (api.r.renderer.recognizeProof(proof).kind === 'RENDER_TERMINAL') throw Error('receiver');
    } });
    await s.start(); await s.answer(s.payload()); s.consumeAll(); const handle = s.batches[0].identity.occurrences[0];
    s.tick(); s.consumeAll(); await s.settle();
    assert.equal(s.r.renderer.observationStatus().unresolved, 0); assert.equal(s.r.state.activeDanmaku.size, 0);
    assert.equal(s.consumeAll().every(e => e.accepted), false); assert.equal(s.retire.retire(handle), false);
    assert.equal(s.ownerPort.observationStatus().occurrences, 1); s.h.owner.cancel();
});

test('missing an authentic Item event is a sequence gap, not an inferred zero obligation', async () => {
    const s = setup(); await s.start(); await s.answer(s.payload()); s.consumeAll();
    const handle = s.batches[0].identity.occurrences[0]; s.tick();
    const selected = s.log.shift(); assert.equal(s.scheduler.recognizeProof(selected.proof).event.type, 'SELECTED');
    assert.equal(s.consumeAll().some(e => !e.accepted), true); await s.settle(); s.consumeAll();
    assert.equal(s.retire.retire(handle), false); assert.equal(s.ownerPort.observationStatus().occurrences, 1); s.h.owner.cancel();
});

for (const kind of ['audit','content','item','renderer']) test(kind + ' async return is UNKNOWN without awaiting or granting finalization', async () => {
    const s = setup({ [kind]() { return Promise.resolve(); } }); await s.start(); await s.answer(s.payload());
    if (kind === 'item' || kind === 'renderer') s.tick();
    const reader = kind === 'audit' ? s.ownerPort.recognizeAuditProof : kind === 'content' ? s.content.recognizeProof
        : kind === 'item' ? s.scheduler.recognizeProof : s.r.renderer.recognizeProof;
    assert.equal(reader(s.log.find(e => e.kind === kind).proof).state, 'UNKNOWN');
    assert.equal(s.consumeAll().some(e => !e.accepted), true); s.h.owner.cancel();
});

test('failed source binding and reusing accepted ticket cannot reconstruct a retired origin', () => {
    const p = createOccurrenceProvenance({ owner: {}, document: {}, binding: {} }), port = p.enableRetirement();
    assert.equal(port.bindSource('audit', { get recognize() { throw Error('bad port'); } }), false);
    const ticket = {}; assert.deepEqual(p.accept(ticket, {}, []), []); assert.equal(p.accept(ticket, {}, []), null);
    assert.equal(p.status().origins, 1); assert.equal(p.status().state, 'UNKNOWN');
});

test('normal receiver return values do not grant or deny proof; producer transition decides', async () => {
    const s = setup({ audit: () => false, content: () => false, item: () => false, renderer: () => false });
    await s.start(); await s.answer(s.payload()); assert.equal(s.consumeAll().every(e => e.accepted), true);
    const handle = s.batches[0].identity.occurrences[0]; s.tick(); assert.equal(s.consumeAll().every(e => e.accepted), true);
    await s.settle(); assert.equal(s.consumeAll().every(e => e.accepted), true); assert.equal(s.retire.retire(handle), true); s.h.owner.cancel();
});

test('Item proof remains pending after receiver returns until original operation post-check completes', async () => {
    let inside;
    const s = setup({ generic(event, api) {
        if (event.type === 'PENDING_CLEARED') inside = api.scheduler.recognizeProof(api.log.at(-1).proof).state;
    } });
    await s.start(); await s.answer(s.payload()); s.consumeAll(); s.runtime.clear();
    assert.equal(inside, 'PENDING'); assert.equal(s.scheduler.recognizeProof(s.log[0].proof).state, 'FINAL_DELIVERED');
    assert.equal(s.consumeAll().every(e => e.accepted), true); s.h.owner.cancel();
});

test('Item receiver reentry fails finalization while preserving actual confirmed Product launch', async () => {
    const s = setup({ item(event, proof, api) { assert.throws(() => api.runtime.clear(), /PRIVATE_OBSERVER_REENTRANCY/); } });
    await s.start(); await s.answer(s.payload()); s.consumeAll(); const handle = s.batches[0].identity.occurrences[0]; s.tick();
    assert.equal(s.runtime.queue.successfulLaunchSequence(), 1); assert.equal(s.r.animations.length, 1);
    assert.equal(s.scheduler.recognizeProof(s.log.find(e => e.kind === 'item').proof).state, 'UNKNOWN');
    s.consumeAll(); await s.settle(); s.consumeAll(); assert.equal(s.retire.retire(handle), false); s.h.owner.cancel();
});

test('retirement cannot be installed after earlier unobserved accepted origins disappeared', () => {
    const p = createOccurrenceProvenance({ owner: {}, document: {}, binding: {} });
    const handles = p.accept({}, {}, [{}]); p.discard(handles, 'TEMPORAL_REPLACED');
    assert.equal(p.status().origins, 0); assert.equal(p.status().occurrences, 0);
    assert.equal(p.enableRetirement(), null);
    assert.equal(p.status().state, 'UNKNOWN');
});
