'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const { unit, provenance } = require('./fixture.cjs');
const control = require('../../src/replay-control-plane-core.js');
const mode = process.argv[2] || 'green', tests = [], witnesses = [], results = [], units = [];
let active, sequence;
const layers = ['ACTUAL_SOURCE_FUNCTION', 'SOURCE_FAITHFUL_ADAPTER', 'SIMULATED_DEV_ONLY'];
function u() { const value = unit({ eagerNext: mode === 'red-eager' }); units.push(value); return value; }
function check(v, message) { const id = `${active}:A${++sequence}`; witnesses.push({ id, test: active, passed: !!v, message }); assert.ok(v, `${id} ${message}`); }
function add(id, title, fn, notProven = []) { tests.push({ id, title, fn, classification: layers, notProven }); }
function untouched(f) { return f.state().spent === 0 && f.counters.authorizeCalls === 0 && f.counters.claimCalls === 0 && f.counters.fakeFetch === 0; }
add('P1', 'private freeze retains unused Authority', () => {
    const f = u(), source = f.observe(), c = f.freeze(source);
    check(!!c, 'candidate created'); check(f.inspectSource(source).authorityState === 'OBSERVED_UNUSED', 'actual source Authority still unused');
    check(untouched(f), 'no authorize, claim, spend or fake fetch'); check(Object.isFrozen(c) && Reflect.ownKeys(c).length === 0, 'opaque immutable candidate, no public token getter');
    check(Reflect.ownKeys(source).length === 0 && !JSON.stringify(f.inspectSource(source)).includes('fixture-token'), 'Authority reference/token remain private');
    check(f.candidateStatus(c).bytes > 0 && f.candidateStatus(c).hash.length === 64, 'bounded exact body privately frozen');
}, ['G2 qualified Owner', 'actual Native currentness']);
add('P2', 'definitive NO_DEBIT preserves same candidate', async () => {
    const f = u(), source = f.observe(), c = f.freeze(source), before = f.candidateStatus(c);
    check(await f.request(c, 'NO_DEBIT') === 'WAIT', 'definite zero-debit wait');
    check(f.candidateStatus(c).ordinal === before.ordinal && f.candidateStatus(c).hash === before.hash, 'same identity and exact bytes');
    check(untouched(f) && f.budget.debits === 0, 'no debit/Authority spend/grant/fetch');
    check(f.counters.originalPort === 0 && f.counters.extract === 0, 'no original reentry');
    check(f.state().pending && !f.state().flight, 'pending candidate independent from flight');
});
add('P3', 'explicit permit authorizes and claims once', async () => {
    const f = u(), s = f.observe(), c = f.freeze(s); await f.request(c, 'NO_DEBIT');
    check(await f.request(c, 'PERMIT') === 'ACCEPTED', 'same candidate proceeds');
    check(f.counters.authorizeCalls === 1 && f.counters.authorizeSuccess === 1, 'actual authorize once');
    check(f.counters.claimCalls === 1 && f.counters.claimSuccess === 1 && f.state().spent === 1, 'actual grant claim/registry spend once');
    check(f.counters.fakeFetch === 1 && f.budget.debits === 1, 'one fake debit and transport');
    check(f.counters.dispatches[0].bodyHash === f.candidateStatus(c).hash, 'actual claimed token reconstructs exact frozen body');
    check(f.inspectSource(s).authorityState === 'CONSUMED', 'actual Authority irreversibly consumed');
}, ['IDB atomicity/durability', 'Worker sender/Owner registry', 'real fetch enforcement']);
add('P4', 'REANCHOR next SEQUENTIAL unspent with legal zero delay', async () => {
    const f = u(), anchor = f.observe('REANCHOR', { offset: 0 }), a = f.freeze(anchor);
    check(await f.request(a, 'PERMIT') === 'ACCEPTED', 'reanchor permitted');
    const next = f.nextFromReanchor();
    // SAME ORACLE in GREEN and deliberate RED; actual eager source fragment
    // consumes this Authority when red-eager is selected.
    check(f.inspectSource(next).authorityState === 'OBSERVED_UNUSED', 'next Authority must be unused BEFORE budget');
    const c = f.freeze(next); check(!!c, 'new unspent sequential candidate');
    check(f.counters.delays[0] === 0, 'exact extracted source REANCHOR delay expression returns zero');
    check(await f.request(c, 'PERMIT') === 'ACCEPTED', 'next independent permit accepted');
    check(f.counters.fakeFetch === 2 && f.budget.debits === 2 && f.state().spent === 2, 'one spend per response chain operation');
}, ['actual executeReplay response/parser/scheduler integration']);
add('P5', 'later Replay new candidate cannot reuse previous', async () => {
    const f = u(), a = f.freeze(f.observe()); await f.request(a, 'PERMIT');
    const b = f.freeze(f.observe()); check(a !== b, 'new candidate identity');
    check(await f.request(a, 'PERMIT') === 'DENY', 'old candidate cannot reuse');
    check(await f.request(b, 'PERMIT') === 'ACCEPTED', 'later distinct operation');
    check(f.counters.authorizeSuccess === 2 && f.counters.claimSuccess === 2 && f.counters.fakeFetch === 2 && f.budget.debits === 2, 'independent once-only spends');
});
add('N1', 'old eager authorize is a real-source counterexample', () => {
    const f = u(), next = f.observe(); const grant = f.eagerAuthorize(next);
    check(!!grant, 'exact extracted eager call returns actual grant');
    check(f.inspectSource(next).authorityState === 'CONSUMED' && f.state().spent === 1, 'authorize already consumed before claim');
    check(f.freeze(next) === null, 'cannot resurrect consumed Authority into frozen unused candidate');
    check(f.counters.claimCalls === 0 && f.counters.fakeFetch === 0, 'grant consumption distinct from fetch');
});
add('N2', 'duplicate permit callback denied', async () => {
    const f = u(), c = f.freeze(f.observe()), response = f.responseForTest(c, 'PERMIT');
    check(await f.deliver(c, response) === 'ACCEPTED', 'first bound response');
    check(await f.deliver(c, response) === 'DENY', 'duplicate callback');
    check(f.counters.authorizeSuccess === 1 && f.counters.claimSuccess === 1 && f.counters.fakeFetch === 1 && f.budget.debits === 1, 'no duplicate effects');
});
add('N3', 'committed debit reply lost', async () => {
    const f = u(), c = f.freeze(f.observe());
    check(await f.request(c, 'COMMITTED_REPLY_LOST') === 'UNKNOWN', 'lost response not NO_DEBIT');
    check(f.budget.debits === 1 && f.budget.refunds === 0 && untouched(f), 'debit burned with zero Authority/fetch');
    check(await f.request(c, 'PERMIT') === 'DENY' && f.budget.requests === 1, 'no speculative re-request');
    check(f.observe() === null && f.freeze({}) === null, 'no new identity rescue');
});
add('N4', 'retire A while frozen', async () => {
    const f = u(), c = f.freeze(f.observe()); f.retire();
    check(await f.request(c, 'PERMIT') === 'DENY', 'retired A cannot dispatch');
    check(untouched(f) && f.budget.debits === 0, 'zero effect after observed retirement');
    check(f.observe() === null && f.counters.ownerIssuance === 0 && f.counters.successorIssuance === 0, 'no B authority');
});
add('N5', 'seek generation changes while waiting', async () => {
    const f = u(), c = f.freeze(f.observe('REANCHOR', { offset: 0 })); await f.request(c, 'NO_DEBIT'); f.seek();
    check(f.candidateStatus(c).state === 'STALE', 'old candidate stale');
    check(await f.request(c, 'PERMIT') === 'DENY', 'stale seek denied');
    check(untouched(f) && f.budget.debits === 0 && f.budget.refunds === 0, 'no new credit or authority resurrection');
});
add('N6', 'unknown debit cannot be rechecked as zero debit', async () => {
    const f = u(), c = f.freeze(f.observe());
    check(await f.request(c, 'UNKNOWN') === 'UNKNOWN', 'unknown retained');
    check(await f.request(c, 'NO_DEBIT') === 'DENY', 'no conversion to definite no-debit');
    check(f.state().unknown && f.budget.requests === 1 && f.observe() === null && untouched(f), 'unknown blocks new candidate/effects');
});
add('N7', 'flight-null pending timer and reentry', async () => {
    const f = u(), source = f.observe(), c = f.freeze(source); await f.request(c, 'NO_DEBIT');
    check(!f.state().flight && f.state().pending, 'flight null is not idle');
    const timerCallback = () => f.freeze(source);
    check(timerCallback() === null && f.observe() === null && f.counters.candidates === 1, 'timer cannot duplicate candidate/cursor');
    let nested, duplicate;
    check(await f.request(c, 'PERMIT', { beforeAuthorize() { nested = f.freeze(source); duplicate = f.request(c, 'PERMIT'); } }) === 'ACCEPTED', 'outer accepted');
    check(nested === null && await duplicate === 'DENY', 'reentrant request denied before authorize');
    check(f.counters.authorizeSuccess === 1 && f.counters.fakeFetch === 1 && f.budget.debits === 1, 'once through reentry');
}, ['actual Product timers / READ_ROOT / finalizer integration']);
add('N8', 'malformed oversized mutated request', async () => {
    const f = u(); check(f.freeze({}) === null, 'unregistered candidate input');
    check(f.freeze(f.observe('SEQUENTIAL', { context: { client: { clientVersion: {} } } })) === null, 'malformed nested context');
    check(f.freeze(f.observe('SEQUENTIAL', { token: 'x'.repeat(5000) })) === null, 'fixture oversized body');
    check(untouched(f), 'bad input consumes no Authority and dispatches zero');
    const g = u(), context = { client: { clientVersion: 'before' } }, c = g.freeze(g.observe('REANCHOR', { context, offset: 0 }));
    const before = g.candidateStatus(c).hash; context.client.clientVersion = 'mutated';
    let rejected = false; try { c.body = 'mutated'; } catch { rejected = true; }
    check(rejected && g.candidateStatus(c).hash === before, 'opaque candidate immutable; caller context not retained');
    check(await g.request(c, 'PERMIT') === 'ACCEPTED' && g.counters.dispatches[0].bodyHash === before, 'only frozen body dispatched');
});
add('N9', 'fake budget receives no acquisition capabilities', async () => {
    const f = u(), c = f.freeze(f.observe()); const before = f.counters.authorities;
    await f.request(c, 'NO_DEBIT'); await f.request(c, 'PERMIT');
    check(f.counters.authorities === before, 'budget did not mint Authority');
    check(['originalPort','extract','ownerIssuance','successorIssuance'].every(k => f.counters[k] === 0), 'no Original/Owner/Port/EXTRACT/successor issuance');
    const fixtureText = fs.readFileSync(require.resolve('./fixture.cjs'), 'utf8');
    check(!/require\(['"][^'"]*(?:acquisition-owner|production-worker|production-content)\.js/.test(fixtureText), 'no runtime Owner/Worker/Content import');
    check(!/\b(?:fetch|XMLHttpRequest|WebSocket|indexedDB|chrome\.runtime)\s*\(/.test(fixtureText), 'no real API execution');
});
add('X1', 'unassociated existing Authority has no public snapshot/token seam', () => {
    const binding = control.createAuthorityBinding({ lifecycleId: 1, revision: 1, generation: 1, targetId: 'unit' }).binding;
    const a = control.createReplayAuthority({ kind: 'SEQUENTIAL', opaqueToken: 'private-fixture', binding, provenance: 'UNIT_ONLY' }).authority;
    check(Reflect.ownKeys(a).every(k => ['diagnostic','toJSON'].includes(k)), 'existing core exposes diagnostics only');
    check(a.diagnostic(binding).authorityState === 'OBSERVED_UNUSED', 'actual core unused');
    check(u().freeze(a) === null, 'no public token getter/Authority adoption workaround');
});
add('X2', 'pending fake transport not completed by retirement', async () => {
    const f = u(), c = f.freeze(f.observe()); let resolve;
    const deferred = new Promise(r => { resolve = r; });
    const operation = f.request(c, 'PERMIT', { transportResult: deferred });
    check(f.counters.outstandingTransport === 1 && f.state().flight, 'transport outstanding'); f.retire();
    check(f.counters.outstandingTransport === 1 && f.counters.completedTransport === 0, 'retirement not completion');
    resolve(); check(await operation === 'STALE', 'late result denied');
    check(f.counters.outstandingTransport === 0 && f.counters.completedTransport === 1 && f.counters.commits === 0, 'only real controlled completion clears model obligation');
    check(f.budget.debits === 1 && f.state().spent === 1 && f.budget.refunds === 0, 'no refund after spent');
}, ['actual body/parser/audit/finalizer retirement ACK', 'remote physical completion']);
(async () => {
    for (const t of tests) {
        active = t.id; sequence = 0; const start = witnesses.length;
        try { await t.fn(); results.push({ id: t.id, title: t.title, status: 'PASS', classifications: t.classification, notProven: t.notProven, witnesses: witnesses.slice(start).map(w=>w.id) }); }
        catch(e) { results.push({ id: t.id, title: t.title, status: 'FAIL', classifications: t.classification, notProven: t.notProven, error: e.message, witnesses: witnesses.slice(start).map(w=>w.id) }); }
    }
    const report = { mode, tests: results, witnesses, fixtures: units.map(f=>({counters:f.counters,budget:f.budget,state:f.state()})), provenance: provenance(),
        counts:{tests:results.length,passed:results.filter(t=>t.status==='PASS').length,assertions:witnesses.length,unique:new Set(witnesses.map(w=>w.id)).size},
        limitations:['legacy pure-core null policyContext; no qualified Owner mock or Product admission','private producer-input retention/snapshot adapter is new DEV-only','no full executeReplay/timer/READ_ROOT/finalizer integration','fake budget is not IDB/Worker registry or actual dispatch enforcement'] };
    console.log(JSON.stringify(report)); process.exitCode = results.every(t=>t.status==='PASS') && report.counts.assertions===report.counts.unique ? 0 : 1;
})().catch(e=>{console.error(e.stack);process.exitCode=2;});
