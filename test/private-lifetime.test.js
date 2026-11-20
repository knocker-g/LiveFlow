'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { setup } = require('./fixtures/retirement-harness');
const { createPrivateLifetime } = require('../src/private-lifetime');
const options = extra => ({ collector: true, lifetime: true, ...extra });

test('lifetime import is inert without browser, timers, storage or requests', () => {
    const fs = require('node:fs'), vm = require('node:vm'), module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(require.resolve('../src/private-lifetime'), 'utf8'), { module });
    assert.equal(typeof module.exports.createPrivateLifetime, 'function');
});

for (const mode of ['live','replay']) test(mode + ' actual terminal Content and pending proof close Scope/Owner without registry retirement', async () => {
    const s = setup(options({ mode, display: false }));
    try {
        assert.ok(s.lifetime); await s.start(); await s.answer(s.payload()); const a = s.batches[0].scope;
        assert.equal(s.lifetime.scope(a).state, 'OPEN'); assert.equal(s.lifetime.owner().state, 'OPEN');
        assert.equal(s.collector.snapshot().retired, 0);
        s.h.owner.cancel(); const closed = s.lifetime.scope(a);
        assert.equal(closed.state, 'CLOSED', JSON.stringify(closed));
        assert.equal(closed.pendingProof, 'EMPTY_VERIFIED'); assert.equal(s.lifetime.owner().state, 'CLOSED');
        assert.equal(s.lifetime.scope(a), closed); assert.ok(Object.isFrozen(closed));
        assert.equal(s.view.status().scopes[0].state, 'CLOSED');
        assert.equal(s.collector.snapshot(a).status, 'PARTIAL'); assert.equal(s.collector.snapshot().retired, 0);
    } finally { s.h.owner.cancel(); }
});

test('accepted empty Owner lifetime closes without synthesizing a Presentation Scope', async () => {
    const s = setup(options());
    try {
        await s.start(); await s.answer(s.payload([])); assert.equal(s.view.status().scopes.length, 0);
        s.h.owner.cancel(); assert.equal(s.lifetime.owner().state, 'CLOSED'); assert.equal(s.lifetime.archives().entries.length, 0);
    } finally { s.h.owner.cancel(); }
});

for (const reject of [false,true]) test('actual native ' + (reject ? 'rejection' : 'fulfillment') + ' plus cleanup closes original WAITING Scope only', async () => {
    const s = setup(options());
    try {
        await s.start(); await s.answer(s.payload()); const a = s.batches[0].scope; s.tick();
        s.h.owner.cancel(); assert.equal(s.r.state.activeDanmaku.size, 1);
        assert.equal(s.lifetime.scope(a).state, 'WAITING'); assert.equal(s.lifetime.owner().state, 'WAITING');
        assert.equal(s.retire.obligations(s.batches[0].identity.occurrences[0]).native, false);
        await s.settle(0, reject); assert.equal(s.r.state.activeDanmaku.size, 0);
        assert.equal(s.lifetime.scope(a).state, 'CLOSED'); assert.equal(s.lifetime.owner().state, 'CLOSED');
    } finally { s.h.owner.cancel(); }
});

test('cancel request and empty active map without native settlement cannot close', async () => {
    const s = setup(options({ animationMode: 'never' }));
    try {
        await s.start(); await s.answer(s.payload()); const a = s.batches[0].scope; s.tick();
        s.r.renderer.cleanupOverlay(); s.h.owner.cancel(); assert.equal(s.r.state.activeDanmaku.size, 0);
        assert.equal(s.lifetime.scope(a).state, 'WAITING'); assert.equal(s.lifetime.owner().state, 'WAITING');
        assert.equal(s.collector.retireComplete(), 0);
    } finally { s.h.owner.cancel(); }
});

test('cleanup exception never becomes completed native rejection or CLOSED', async () => {
    const s = setup(options());
    try {
        await s.start(); await s.answer(s.payload()); const a = s.batches[0].scope; s.tick();
        s.r.setRemoveFailure(true); assert.throws(() => s.r.renderer.cleanupOverlay(), /remove failed/);
        s.r.setRemoveFailure(false); s.h.owner.cancel(); await s.settle();
        assert.equal(s.lifetime.scope(a).state, 'INCOMPLETE'); assert.equal(s.lifetime.owner().state, 'INCOMPLETE');
    } finally { s.h.owner.cancel(); }
});

test('actual delayed M3a pending proof remains WAITING until exact removal completes', async () => {
    const s = setup(options({ blocked: true, delayPendingRemoval: true }));
    try {
        await s.start(); await s.answer(s.payload()); const a = s.batches[0].scope;
        s.h.owner.cancel(); assert.equal(s.runtime.queue.snapshot().length, 1);
        assert.equal(s.lifetime.scope(a).state, 'WAITING');
        const proof = s.view.remove(s.pendingOperations[0]); assert.equal(proof.count, 1); assert.equal(proof.proof, 'VERIFIED');
        const closed = s.lifetime.scope(a); assert.equal(closed.state, 'CLOSED'); assert.equal(closed.pendingProof, 'VERIFIED');
        assert.equal(s.lifetime.owner().state, 'CLOSED');
    } finally { s.h.owner.cancel(); }
});

test('Scope A late native settlement under B closes A while B and Owner remain open', async () => {
    const s = setup(options({ native: true }));
    try {
        await s.start(); await s.answer(s.payload(['a'], 'first', [0])); const a = s.batches[0].scope; s.tick();
        s.h.seeking(true, 30); s.h.seeking(false, 30); await s.h.tick();
        await s.answer(s.payload(['b'], 'fresh', [30000]), 1); const b = s.batches.at(-1).scope;
        assert.notEqual(a, b); assert.equal(s.lifetime.scope(a).state, 'WAITING'); assert.equal(s.lifetime.scope(b).state, 'OPEN');
        await s.settle(); const closed = s.lifetime.scope(a); assert.equal(closed.state, 'CLOSED');
        assert.equal(closed.ledger.stages.renderer.forwarded, 1); assert.equal(s.lifetime.scope(b).state, 'OPEN');
        assert.notEqual(s.lifetime.owner().state, 'CLOSED');
        assert.equal(s.lifetimePending.commit(b, closed.certificate), false);
        assert.equal(s.lifetime.scope(b).state, 'OPEN');
    } finally { s.h.owner.cancel(); }
});

test('future-only original debt has no Scope and needs actual terminal disposal before Owner closes', async () => {
    const s = setup(options({ mode: 'replay' }));
    try {
        await s.start(); await s.answer(s.payload(['future'], 'next', [5000]));
        assert.equal(s.view.status().scopes.length, 0); assert.equal(s.collector.snapshot().status, 'CONSERVED');
        assert.notEqual(s.lifetime.owner().state, 'CLOSED');
        s.h.owner.cancel(); assert.equal(s.lifetime.owner().state, 'CLOSED'); assert.equal(s.lifetime.archives().entries.length, 0);
    } finally { s.h.owner.cancel(); }
});

test('terminal Owner waits for its actual in-flight finalizer and never zero-fills an aborted audit', async () => {
    const s = setup(options({ display: false }));
    try {
        await s.start(); await s.answer(s.payload()); s.lifetime.owner();
        s.h.clock.set(1000); s.h.owner.synchronize(); s.h.clock.fire(); assert.equal(s.h.requests.length, 2);
        s.h.owner.cancel(); assert.equal(s.h.owner.status().inFlight, true);
        assert.equal(s.lifetime.owner().state, 'WAITING');
        await s.answer(s.payload([], 'late'), 1); assert.equal(s.h.owner.status().inFlight, false);
        assert.equal(s.lifetime.owner().state, 'INCOMPLETE'); assert.equal(s.h.owner.status().accepted, 1);
    } finally { s.h.owner.cancel(); }
});

test('balanced owner with missing collector cannot certify Scope or Owner lifetime', async () => {
    const s = setup(options({ display: false, omitCollectorSource: 'renderer' }));
    try {
        await s.start(); await s.answer(s.payload()); const a = s.batches[0].scope; s.h.owner.cancel();
        assert.equal(s.lifetime.scope(a).state, 'INCOMPLETE'); assert.equal(s.lifetime.owner().state, 'INCOMPLETE');
    } finally { s.h.owner.cancel(); }
});

test('copied/foreign certificates and fake Scope cannot mutate CLOSED or invent identity', async () => {
    const s = setup(options({ display: false })), other = setup(options({ display: false }));
    try {
        await s.start(); await s.answer(s.payload()); const a = s.batches[0].scope; s.h.owner.cancel();
        const closed = s.lifetime.scope(a);
        await other.start(); await other.answer(other.payload()); other.h.owner.cancel();
        const foreign = other.lifetime.scope(other.batches[0].scope).certificate;
        assert.equal(s.lifetime.recognizeCertificate({ ...closed.certificate }), null);
        assert.equal(s.lifetimePending.commit(a, { ...closed.certificate }), false);
        assert.equal(s.lifetimePending.commit(a, foreign), false);
        assert.equal(s.lifetime.scope(a), closed); assert.equal(s.lifetime.scope({}).state, 'UNKNOWN');
        assert.equal(s.view.status().scopes.length, 1);
    } finally { s.h.owner.cancel(); other.h.owner.cancel(); }
});

test('CLOSED certificate stays immutable after late duplicate provenance faults elsewhere', async () => {
    const s = setup(options({ native: true, display: false }));
    try {
        await s.start(); await s.answer(s.payload(['a'], 'first', [0])); const a = s.batches[0].scope;
        s.h.seeking(true, 30); s.h.seeking(false, 30); await s.h.tick();
        const closed = s.lifetime.scope(a); assert.equal(closed.state, 'CLOSED');
        await s.answer(s.payload(['b'], 'fresh', [30000]), 1); const b = s.batches.at(-1).scope;
        const audit = s.log.find(e => e.kind === 'audit'); s.collector.observe('audit', audit.proof);
        assert.equal(s.collector.snapshot().status, 'INCOMPLETE');
        assert.equal(s.lifetime.scope(a), closed); s.h.owner.cancel();
        assert.equal(s.lifetime.scope(b).state, 'INCOMPLETE'); assert.equal(s.lifetime.owner().state, 'INCOMPLETE');
        assert.ok(Object.isFrozen(s.lifetime.recognizeCertificate(closed.certificate)));
    } finally { s.h.owner.cancel(); }
});

test('actual record retirement is neither sufficient nor required for Scope closure', async () => {
    const s = setup(options({ display: false }));
    try {
        await s.start(); await s.answer(s.payload()); const a = s.batches[0].scope;
        assert.equal(s.collector.retireComplete(), 1); assert.equal(s.lifetime.scope(a).state, 'OPEN');
        s.h.owner.cancel(); assert.equal(s.lifetime.scope(a).state, 'CLOSED'); assert.equal(s.lifetime.owner().state, 'CLOSED');
    } finally { s.h.owner.cancel(); }
});

test('late lifetime installation cannot reconstruct proof from already retired C1 aggregates', async () => {
    const s = setup({ collector: true, display: false });
    try {
        await s.start(); await s.answer(s.payload()); assert.equal(s.collector.retireComplete(), 1);
        assert.equal(createPrivateLifetime({ collector: s.collector, ownerPort: s.ownerPort, pendingView: s.view }), null);
        assert.equal(s.collector.snapshot().status, 'CONSERVED');
    } finally { s.h.owner.cancel(); }
});

test('actual pending observer failure prevents closure despite removed queue and balanced ledger', async () => {
    const s = setup(options({ blocked: true, generic(event) { if (event.type === 'PENDING_OWNER_REMOVED') throw Error('receiver'); } }));
    try {
        await s.start(); await s.answer(s.payload()); const a = s.batches[0].scope; s.h.owner.cancel();
        assert.equal(s.runtime.queue.snapshot().length, 0); assert.equal(s.collector.snapshot().status, 'CONSERVED');
        assert.equal(s.lifetime.scope(a).state, 'INCOMPLETE'); assert.equal(s.lifetime.owner().state, 'INCOMPLETE');
    } finally { s.h.owner.cancel(); }
});

test('native terminal receiver throw leaves lifetime incomplete even after real cleanup', async () => {
    const s = setup(options({ renderer(identity, proof, api) {
        if (api.r.renderer.recognizeProof(proof)?.kind === 'RENDER_TERMINAL') throw Error('terminal receiver');
    } }));
    try {
        await s.start(); await s.answer(s.payload()); const a = s.batches[0].scope; s.tick(); s.h.owner.cancel(); await s.settle();
        assert.equal(s.r.state.activeDanmaku.size, 0); assert.equal(s.lifetime.scope(a).state, 'INCOMPLETE');
    } finally { s.h.owner.cancel(); }
});

for (const unresolved of [true,false]) test('actual bounded archive eviction ' + (unresolved ? 'cannot reopen incomplete A' : 'preserves closed A certificate'), async () => {
    const settings = options({ native: true, display: unresolved ? true : false });
    const s = setup(settings);
    try {
        await s.start(); await s.answer(s.payload(['a'], 'first', [0])); const a = s.batches[0].scope;
        if (unresolved) s.tick(); settings.display = false;
        let previous = a, closedA;
        for (let i = 1; i <= 10; i++) {
            s.h.seeking(true, i * 30); s.h.seeking(false, i * 30); await s.h.tick();
            const status = s.lifetime.scope(previous); if (i === 1 && !unresolved) { assert.equal(status.state, 'CLOSED'); closedA = status; }
            await s.answer(s.payload(['b-' + i], 'next-' + i, [i * 30000]), i);
            previous = s.batches.at(-1).scope;
        }
        const archive = s.lifetime.archives(); assert.ok(archive.entries.length <= 9);
        assert.equal(archive.discardedIncomplete, unresolved ? 1 : 0);
        if (unresolved) {
            assert.equal(s.lifetime.scope(a).state, 'EVICTED_INCOMPLETE');
            await s.settle(); s.collector.retireComplete();
            assert.equal(s.lifetime.scope(a).state, 'EVICTED_INCOMPLETE'); assert.equal(s.lifetime.archives().discardedIncomplete, 1);
        } else {
            assert.equal(s.lifetime.scope(a).state, 'EVICTED_CLOSED');
            assert.equal(s.lifetime.scope(a).certificate, closedA.certificate); assert.equal(closedA.state, 'CLOSED');
            assert.equal(s.lifetimePending.commit(a, closedA.certificate), false);
        }
        s.h.owner.cancel(); assert.equal(s.lifetime.owner().state, unresolved ? 'INCOMPLETE' : 'CLOSED');
    } finally { s.h.owner.cancel(); }
});

test('Owner pending notification throw after actual removal does not falsely complete Scope', async () => {
    let during;
    const s = setup(options({ display: false, pendingTerminalError: {}, pendingTerminalProbe(handle, api) { during = api.lifetime.scope(handle); } }));
    try {
        await s.start(); await s.answer(s.payload()); const a = s.batches[0].scope; s.h.owner.cancel();
        assert.equal(s.ownerPort.readLifetime().pendingFault, true);
        assert.equal(during.state, 'WAITING'); assert.equal(during.reason, 'SOURCE_FINALIZATION_PENDING');
        assert.equal(s.lifetimePending.inspect(a).pendingProof.proof, 'EMPTY_VERIFIED');
        assert.equal(s.collector.snapshot().status, 'CONSERVED');
        assert.equal(s.lifetime.scope(a).state, 'INCOMPLETE'); assert.equal(s.lifetime.owner().state, 'INCOMPLETE');
    } finally { s.h.owner.cancel(); }
});

test('SEEK terminal notification cannot certify old Scope before producer return', async () => {
    let during;
    const s = setup(options({ native: true, display: false, pendingTerminalError: {},
        pendingTerminalProbe(handle, api) { during = api.lifetime.scope(handle); } }));
    try {
        await s.start(); await s.answer(s.payload(['a'], 'first', [0])); const a = s.batches[0].scope;
        s.h.seeking(true, 30); s.h.seeking(false, 30); await s.h.tick();
        assert.equal(during.state, 'WAITING');
        assert.equal(s.lifetime.scope(a).state, 'INCOMPLETE');
        await s.answer(s.payload(['b'], 'fresh', [30000]), 1);
        assert.notEqual(s.batches.at(-1).scope, a); assert.equal(s.lifetime.scope(a).state, 'INCOMPLETE');
    } finally { s.h.owner.cancel(); }
});

test('a query during actual native notification sees WAITING, not receiver-certified CLOSED', async () => {
    let pending;
    const s = setup(options({ renderer(identity, proof, api) {
        if (api.r.renderer.recognizeProof(proof)?.kind === 'RENDER_TERMINAL') pending = api.lifetime.scope(identity.scope);
    } }));
    try {
        await s.start(); await s.answer(s.payload()); const a = s.batches[0].scope; s.tick(); s.h.owner.cancel();
        await s.settle(); assert.equal(pending.state, 'WAITING'); assert.equal(pending.reason, 'SOURCE_DELIVERY_PENDING');
        assert.equal(s.ownerPort.observationStatus().state, 'OBSERVING'); assert.equal(s.lifetime.scope(a).state, 'CLOSED');
    } finally { s.h.owner.cancel(); }
});

test('source registry overflow remains INCOMPLETE after record release, never rearms lifetime', async () => {
    const s = setup(options());
    try {
        await s.start();
        for (let i = 0; i < 65; i++) {
            if (i) { s.h.clock.set(i * 1000); s.h.owner.synchronize(); s.h.clock.fire(); }
            await s.answer(s.payload([], 'next-' + i), i);
        }
        assert.equal(s.h.owner.status().accepted, 65); assert.equal(s.ownerPort.observationStatus().exhausted, true);
        assert.equal(s.lifetime.owner().state, 'INCOMPLETE'); assert.equal(s.ownerPort.observationStatus().origins, 0);
        s.h.owner.cancel(); assert.equal(s.lifetime.owner().state, 'INCOMPLETE');
    } finally { s.h.owner.cancel(); }
});

test('original terminal exception and partial prefix survive; failed producer cannot finalize', async () => {
    const marker = {}; let fail = false, calls = 0;
    const s = setup(options({ native: true, display: false, configure(config) {
        const actual = config.control;
        config.control = { ...actual, invalidateAuthority(...args) {
            const result = actual.invalidateAuthority(...args); calls++;
            if (fail) throw marker;
            return result;
        } };
    } }));
    try {
        await s.start(); await s.answer(s.payload(['a'], 'first', [0])); const a = s.batches[0].scope;
        const before = calls; fail = true;
        assert.throws(() => s.h.owner.cancel(), error => error === marker);
        assert.equal(calls, before + 1); assert.equal(s.h.owner.status().phase, 'TERMINAL');
        assert.equal(s.ownerPort.readLifetime().terminalizing, false);
        assert.equal(s.ownerPort.readLifetime().terminalFinalized, false);
        assert.equal(s.lifetime.scope(a).state, 'INCOMPLETE');
        assert.equal(s.lifetime.owner().state, 'INCOMPLETE'); assert.equal(s.h.requests.length, 1);
    } finally { s.h.owner.cancel(); }
});

test('a foreign real Owner reader cannot match original Document/owner by copied status fields', async () => {
    const other = setup({ collector: true });
    const s = setup(options({ display: false, lifetimeOwnerPort: other.ownerPort }));
    try {
        await s.start(); await s.answer(s.payload()); const a = s.batches[0].scope; s.h.owner.cancel();
        assert.equal(s.lifetime.scope(a).state, 'INCOMPLETE'); assert.equal(s.lifetime.owner().state, 'INCOMPLETE');
        assert.equal(s.view.status().scopes[0].state, 'INCOMPLETE');
    } finally { s.h.owner.cancel(); other.h.owner.cancel(); }
});

test('rejected actual no-token render remains pending until genuine Item removal', async () => {
    const s = setup(options());
    try {
        await s.start(); await s.answer(s.payload()); const a = s.batches[0].scope;
        s.r.video.paused = true; s.tick(); assert.equal(s.r.animations.length, 0);
        assert.equal(s.runtime.queue.snapshot().length, 1); assert.equal(s.lifetime.scope(a).state, 'OPEN');
        s.h.owner.cancel(); const closed = s.lifetime.scope(a);
        assert.equal(closed.state, 'CLOSED'); assert.equal(closed.pendingProof, 'VERIFIED');
        assert.equal(closed.ledger.stages.scheduler.explicitRemoval, 1);
        assert.equal(closed.ledger.stages.launch.input, 0);
    } finally { s.h.owner.cancel(); }
});
