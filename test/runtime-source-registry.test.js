const test = require('node:test');
const assert = require('node:assert/strict');
const { setup } = require('./fixtures/retirement-harness');
const runtimeCore = require('../src/scheduler-runtime');

function fixture(options = {}) { return setup({ collector: true, lifetime: true, generations: true, ...options }); }

test('actual geometry cleanup preserves original Scope while A native remains and B is constructed', async () => {
    const a = fixture({ animationMode: 'never' });
    await a.start(); await a.answer(a.payload());
    a.generations.drain();
    const scope = a.batches[0].identity.scope;
    const A = a.runtime;
    a.tick(); a.generations.drain();
    assert.equal(a.r.state.activeDanmaku.size, 1);
    a.recreateRuntime();
    const B = a.runtime;
    assert.notEqual(A, B);
    assert.equal(a.generations.status().retained, 2);
    assert.equal(a.view.resolveLease(a.view.lease(scope)).scope, scope);
    assert.equal(a.generations.status().state, 'OBSERVING');
    assert.equal(a.collector.snapshot(scope).status, 'PARTIAL');
});

test('actual empty generation requires producer seal after cleanup, then frees a capacity slot', async () => {
    const a = fixture();
    await a.start(); await a.answer(a.payload([]));
    assert.equal(a.generations.status().retained, 1);
    const [identity] = a.generations.sources();
    assert.equal(a.generations.release(identity), false);
    const runtime = a.runtime;
    a.r.renderer.cleanupOverlay();
    a.generations.drain();
    assert.equal(runtime.queue.snapshot().length, 0);
    assert.equal(a.generations.status().state, 'OBSERVING');
    assert.equal(a.generations.generation(identity).phase, 'FINALIZED');
    assert.equal(a.generations.release(identity), true);
    assert.equal(a.generations.status().retained, 0);
});

test('actual original queue selective deletion remains source-qualified with generation facade', async () => {
    const a = fixture();
    await a.start(); await a.answer(a.payload(['one','two']));
    a.generations.drain();
    const scope = a.batches[0].identity.scope;
    a.h.owner.cancel(); a.generations.drain();
    assert.equal(a.view.status().scopes[0].removed, 2);
    assert.equal(a.view.status().scopes[0].pendingProof, 'VERIFIED');
    assert.equal(a.lifetime.scope(scope).state, 'CLOSED');
});

test('late actual native settlement belongs to Runtime A under same Scope after B starts', async () => {
    const a = fixture({ animationMode: 'never' });
    await a.start(); await a.answer(a.payload(['A'])); a.generations.drain();
    const scope = a.batches[0].identity.scope, [identityA] = a.generations.sources();
    a.tick(); a.generations.drain();
    const commitA = a.r.events.find(e => e[0] === 'commit')[1];
    a.recreateRuntime();
    assert.equal(a.generations.generation(identityA).phase, 'RETIRING');
    assert.equal(a.generations.release(identityA), false);
    a.h.clock.set(1000); a.h.clock.fire(); await a.answer(a.payload(['B'], 'next-B'), 1); a.generations.drain();
    assert.equal(a.batches[1].identity.scope, scope);
    assert.notEqual(a.batches[0].identity.occurrences[0], a.batches[1].identity.occurrences[0]);
    await a.settle(0); a.generations.drain();
    assert.equal(a.r.events.find(e => e[0] === 'terminal')[1], commitA);
    assert.equal(a.generations.generation(identityA).phase, 'FINALIZED');
    assert.equal(a.generations.release(identityA), true);
    assert.equal(a.lifetime.scope(scope).state, 'OPEN');
    assert.equal(a.runtime.queue.snapshot().length, 1);
});

test('64 actual concurrent producers are retained; 65th stays Product-capable with sticky UNKNOWN', async () => {
    const a = fixture(); await a.start(); await a.answer(a.payload([])); a.generations.drain();
    for (let i = 1; i < 64; i++) assert.equal(a.generations.create(a.runtimeConfiguration).tracked, true);
    assert.equal(a.generations.status().retained, 64);
    const over = a.generations.create(a.runtimeConfiguration);
    assert.equal(over.tracked, false);
    assert.equal(a.generations.status().retained, 64);
    assert.equal(a.generations.status().state, 'UNKNOWN');
    assert.equal(over.runtime.enqueue({ message: { authorRole: 'guest' } }, { id: 'overflow-product', enqueuedAt: 1000,
        rendererType: 'liveChatTextMessageRenderer', footprint: { width: 40, height: 20 } }), true);
    assert.equal(over.runtime.queue.snapshot().length, 1);
    assert.equal(a.generations.create(a.runtimeConfiguration).tracked, false);
    assert.equal(a.h.requests.length, 1);
});

test('successful empty source release reuses capacity without cumulative lifetime limit', async () => {
    const a = fixture(); await a.start(); await a.answer(a.payload([])); a.generations.drain();
    for (let i = 0; i < 70; i++) {
        const [old] = a.generations.sources();
        a.recreateRuntime();
        assert.equal(a.generations.generation(old).phase, 'FINALIZED');
        assert.equal(a.generations.release(old), true);
        assert.equal(a.generations.release(old), false);
        assert.equal(a.generations.status().retained, 1);
    }
    assert.equal(a.generations.status().released, 70);
    assert.equal(a.generations.status().state, 'OBSERVING');
    assert.equal(a.h.requests.length, 1);
});

test('released actual source proofs cannot be recognized as a newer source proof', async () => {
    const a = fixture(); await a.start(); await a.answer(a.payload(['A'])); a.generations.drain();
    const [old] = a.generations.sources();
    const sourceA = a.runtime;
    a.recreateRuntime();
    const oldProof = a.log.find(e => e.kind === 'item').proof;
    assert.ok(a.generations.itemSource.recognize(oldProof));
    assert.equal(a.generations.generation(old).phase, 'FINALIZED');
    assert.equal(a.generations.release(old), true);
    assert.equal(a.generations.itemSource.recognize(oldProof), null);
    assert.equal(a.generations.itemSource.recognize({ ...oldProof }), null);
    assert.equal(sourceA.enqueue({ message: { authorRole: 'guest' } }, { id: 'old-source', enqueuedAt: 1000,
        rendererType: 'liveChatTextMessageRenderer', footprint: { width: 40, height: 20 } }), true);
    assert.equal(a.generations.status().state, 'UNKNOWN');
    assert.equal(a.generations.itemSource.recognize(oldProof), null);
});

test('cancel-only never settles the original native obligation or releases its generation', async () => {
    const a = fixture({ animationMode: 'never' }); await a.start(); await a.answer(a.payload()); a.generations.drain();
    const [A] = a.generations.sources(); a.tick(); a.generations.drain();
    a.recreateRuntime(); a.h.owner.cancel(); a.generations.drain();
    const scope = a.batches[0].identity.scope;
    assert.equal(a.r.state.activeDanmaku.size, 0);
    assert.equal(a.generations.generation(A).phase, 'RETIRING');
    assert.equal(a.generations.release(A), false);
    assert.equal(a.lifetime.scope(scope).state, 'WAITING');
});

test('native rejection plus actual cleanup closes original Scope independently of B', async () => {
    const a = fixture({ animationMode: 'never' }); await a.start(); await a.answer(a.payload()); a.generations.drain();
    const [A] = a.generations.sources(), scope = a.batches[0].identity.scope;
    a.tick(); a.generations.drain(); a.recreateRuntime(); a.h.owner.cancel(); a.generations.drain();
    await a.settle(0, true); a.generations.drain();
    assert.equal(a.lifetime.scope(scope).state, 'CLOSED');
    assert.equal(a.generations.generation(A).phase, 'FINALIZED');
    assert.equal(a.generations.release(A), true);
    assert.equal(a.lifetime.scope(scope).state, 'CLOSED');
});

test('missing Item notification is UNKNOWN even when actual selective removal succeeds', async () => {
    const a = fixture({ dropCollectorKind: 'item' }); await a.start(); await a.answer(a.payload()); a.generations.drain();
    const [A] = a.generations.sources(); a.recreateRuntime();
    assert.equal(a.runtime.queue.snapshot().length, 0);
    assert.equal(a.generations.status().state, 'UNKNOWN');
    assert.notEqual(a.generations.generation(A).phase, 'FINALIZED');
    assert.equal(a.generations.release(A), false);
});

test('observer throw preserves actual cleanup while source seal/finalization fails closed', async () => {
    const marker = {};
    const a = fixture({ item: () => { throw marker; } }); await a.start(); await a.answer(a.payload()); a.generations.drain();
    const [A] = a.generations.sources(), old = a.runtime;
    assert.doesNotThrow(() => a.r.renderer.cleanupOverlay()); a.generations.drain();
    assert.equal(old.queue.snapshot().length, 0);
    assert.equal(a.r.state.phase3Runtime, null);
    assert.equal(a.generations.release(A), false);
    assert.equal(a.generations.status().state, 'UNKNOWN');
});

test('observer reentry does not create source finalization or alter original clear prefix', async () => {
    const a = fixture({ item: (_event, _proof, api) => api.runtime.clear() });
    await a.start(); await a.answer(a.payload()); a.generations.drain();
    const [A] = a.generations.sources(), old = a.runtime;
    a.r.renderer.cleanupOverlay(); a.generations.drain();
    assert.equal(old.queue.snapshot().length, 0);
    assert.equal(a.generations.status().state, 'UNKNOWN');
    assert.equal(a.generations.release(A), false);
});

test('foreign and copied proof cannot become Runtime source evidence', async () => {
    const a = fixture(); await a.start(); await a.answer(a.payload()); a.generations.drain();
    const b = fixture(); await b.start(); await b.answer(b.payload()); b.generations.drain();
    b.recreateRuntime();
    const foreign = b.log.find(e => e.kind === 'item').proof;
    assert.equal(a.generations.itemSource.recognize(foreign), null);
    assert.equal(a.generations.itemSource.recognize({ ...foreign }), null);
    a.generations.observeRenderer(foreign); a.generations.drain();
    assert.equal(a.generations.status().state, 'UNKNOWN');
});

test('duplicate genuine proof permanently faults metadata without replaying Product processing', async () => {
    const a = fixture(); await a.start(); await a.answer(a.payload()); a.generations.drain();
    a.recreateRuntime();
    const proof = a.log.find(e => e.kind === 'item').proof;
    const before = a.h.requests.length;
    a.generations.observeRenderer(proof); a.generations.drain();
    assert.equal(a.generations.status().state, 'UNKNOWN');
    assert.equal(a.h.requests.length, before);
    assert.equal(a.runtime.queue.snapshot().length, 0);
});

test('cleanup exception retains original object/partial prefix and prevents source seal', async () => {
    const a = fixture({ animationMode: 'never' }); await a.start(); await a.answer(a.payload()); a.generations.drain();
    a.tick(); a.generations.drain(); const [A] = a.generations.sources(), old = a.runtime;
    a.r.setRemoveFailure(true);
    assert.throws(() => a.r.renderer.cleanupOverlay(), /remove failed/);
    assert.equal(a.r.state.phase3Runtime, old);
    a.generations.drain();
    assert.equal(a.generations.generation(A).phase, 'ACTIVE');
    assert.equal(a.generations.release(A), false);
});

test('issuer seal is genuine, not zero queue/clear inference, and permanently stops new proof issuance', async () => {
    const a = fixture();
    const evaluations = [], items = [];
    const source = runtimeCore.createPrivateSchedulerRuntime(a.runtimeConfiguration,
        (_item, _outcome, proof) => { evaluations.push(proof); }, (_event, proof) => { items.push(proof); });
    assert.ok(runtimeCore.recognizePrivateRuntimeSource(source));
    assert.equal(runtimeCore.recognizePrivateRuntimeSource({ ...source }), null);
    assert.equal(source.runtime.queue.snapshot().length, 0);
    assert.equal(source.seal(), null);
    let late = 0;
    assert.equal(source.watchSealedFault(() => { late++; }), true);
    source.runtime.clear();
    const proof = source.seal();
    assert.equal(source.recognizeSealProof(proof).state, 'FINAL_DELIVERED');
    assert.equal(source.recognizeSealProof({ ...proof }), null);
    assert.equal(source.seal(), proof);
    assert.equal(source.runtime.enqueue({ message: { authorRole: 'guest' } }, { id: 'late', enqueuedAt: 1000,
        rendererType: 'liveChatTextMessageRenderer', footprint: { width: 40, height: 20 } }), true);
    source.runtime.clear();
    assert.equal(source.recognizeSealProof(proof), null);
    assert.ok(late > 0);
    assert.deepEqual(items, []);
    assert.deepEqual(evaluations, []);
});

test('failed original timer cancellation retains exact exception and cannot certify empty source', async () => {
    const a = fixture(), marker = {};
    const source = runtimeCore.createPrivateSchedulerRuntime({ ...a.runtimeConfiguration,
        cancelOneShot() { throw marker; } }, () => {}, () => {});
    assert.equal(source.runtime.enqueue({ message: { authorRole: 'guest' } }, { id: 'queued', enqueuedAt: 1000,
        rendererType: 'liveChatTextMessageRenderer', footprint: { width: 40, height: 20 } }), true);
    assert.throws(() => source.runtime.clear(), value => value === marker);
    assert.equal(source.seal(), null);
    assert.equal(source.observationStatus().state, 'UNKNOWN');
});

test('unknown timer identity does not change Product return but prevents producer seal', async () => {
    const a = fixture();
    const source = runtimeCore.createPrivateSchedulerRuntime({ ...a.runtimeConfiguration,
        scheduleOneShot() {}, cancelOneShot() {} }, () => {}, () => {});
    assert.equal(source.runtime.enqueue({ message: { authorRole: 'guest' } }, { id: 'queued', enqueuedAt: 1000,
        rendererType: 'liveChatTextMessageRenderer', footprint: { width: 40, height: 20 } }), true);
    source.runtime.clear();
    assert.equal(source.seal(), null);
});

test('completed release after overflow never rearms Owner diagnostic registration', async () => {
    const a = fixture(); await a.start(); await a.answer(a.payload([])); a.generations.drain();
    const [old] = a.generations.sources(); a.recreateRuntime();
    assert.equal(a.generations.generation(old).phase, 'FINALIZED');
    for (let i = 2; i < 64; i++) a.generations.create(a.runtimeConfiguration);
    assert.equal(a.generations.create(a.runtimeConfiguration).tracked, false);
    assert.equal(a.generations.release(old), true);
    assert.equal(a.generations.status().retained, 63);
    assert.equal(a.generations.create(a.runtimeConfiguration).tracked, false);
    assert.equal(a.generations.status().state, 'UNKNOWN');
});

test('actual Replay SEEK creates a genuinely new Scope while old native stays with original generation', async () => {
    const a = fixture({ native: true, animationMode: 'never' });
    await a.start(); await a.answer(a.payload(['A'], 'next-A', [0])); a.generations.drain();
    const [A] = a.generations.sources(), scopeA = a.batches[0].identity.scope;
    a.tick(); a.generations.drain();
    a.h.seeking(true, 5); a.recreateRuntime();
    a.h.seeking(false, 5); a.h.time.fire();
    await a.answer(a.payload(['B'], 'next-B', [5000]), 1); a.generations.drain();
    const scopeB = a.batches.at(-1).identity.scope;
    assert.notEqual(scopeA, scopeB);
    await a.settle(0); a.generations.drain();
    assert.equal(a.generations.generation(A).phase, 'FINALIZED');
    assert.equal(a.lifetime.scope(scopeA).state, 'CLOSED');
    assert.equal(a.lifetime.scope(scopeB).state, 'OPEN');
});
