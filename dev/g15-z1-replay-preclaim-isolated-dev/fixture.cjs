'use strict';
// Proposed private adapter only. No Owner factory, browser, Worker, IDB or network.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const control = require('../../src/replay-control-plane-core.js');
const readCore = require('../../src/chat-read-core.js');
const schema = require('../../src/bootstrap-contract.js');
const root = path.resolve(__dirname, '../..');
const ownerText = fs.readFileSync(path.join(root, 'src/acquisition-owner.js'), 'utf8');
function slice(start, end) {
    const a = ownerText.indexOf(start), b = ownerText.indexOf(end, a);
    if (a < 0 || b < 0 || ownerText.indexOf(start, a + start.length) >= 0) throw Error('SOURCE_SEAM_DRIFT');
    return ownerText.slice(a, b);
}
const makeText = slice('        function make(type, token) {', '\n        function available(');
const eagerText = slice("                    grant = authorize(fresh, 'SEQUENTIAL', facts());", '\n                    if (!grant)');
const delayText = slice("                const delay = type === 'REANCHOR' ? 0 :", '\n                const at = time();');
const makeFactory = new Function('control', 'b', 'policyContext', makeText + '\nreturn make;');
const eager = new Function('authorize', 'facts', 'fresh', 'let grant;\n' + eagerText + '\nreturn grant;');
const responseDelay = new Function('type', 'core', 'validation', 'pending', 'updated', delayText + '\nreturn delay;');
const hash = text => crypto.createHash('sha256').update(text).digest('hex');
let fixtures = 0;
function fakeBudget() {
    const committed = new WeakSet(), permits = new WeakMap();
    const counters = { requests: 0, debits: 0, refunds: 0 };
    function reserve(candidate, outcome) {
        counters.requests++;
        if (outcome === 'NO_DEBIT') return { kind: 'NO_DEBIT' };
        if (!['PERMIT', 'COMMITTED_REPLY_LOST', 'UNKNOWN'].includes(outcome)) return { kind: 'UNKNOWN' };
        if (outcome === 'UNKNOWN') return { kind: 'UNKNOWN' };
        if (!committed.has(candidate)) { committed.add(candidate); counters.debits++; }
        if (outcome === 'COMMITTED_REPLY_LOST') return { kind: 'UNKNOWN' };
        const permit = Object.freeze({}); permits.set(permit, candidate);
        return { kind: 'PERMIT', permit };
    }
    return { counters, reserve, matches: (permit, candidate) => permits.get(permit) === candidate };
}
function unit({ eagerNext = false } = {}) {
    const binding = control.createAuthorityBinding({ lifecycleId: 1, revision: 1, generation: 1, targetId: 'fixture-replay' }).binding;
    // LEGACY PURE CORE UNIT CONTEXT ONLY. Null is an existing core API option;
    // no returning-true qualified Owner/policy validator is fabricated.
    const policyContext = null, registry = control.createConsumedAuthorityRegistry(null);
    const make = makeFactory(control, binding, policyContext);
    const budget = fakeBudget(), observations = new WeakMap(), candidates = new WeakMap();
    const ownerDomain = Object.freeze({}), epoch = Object.freeze({});
    let pending = null, retired = false, unknown = false, flight = false, seekGeneration = 0, nextCandidate = 0;
    const counters = { fixture: ++fixtures, authorities: 0, authorizeCalls: 0, authorizeSuccess: 0,
        claimCalls: 0, claimSuccess: 0, fakeFetch: 0, denied: 0, candidates: 0,
        originalPort: 0, extract: 0, ownerIssuance: 0, successorIssuance: 0,
        outstandingTransport: 0, completedTransport: 0, commits: 0, dispatches: [], delays: [] };
    function inspect(record) {
        return control.inspectAuthorityRequestEligibility({ authority: record.authority, expectedKind: record.kind,
            currentBinding: binding, consumedRegistry: registry });
    }
    function authorize(record) {
        counters.authorizeCalls++;
        const r = control.authorizeAuthorityRequest({ authority: record.authority, expectedKind: record.kind,
            currentBinding: binding, consumedRegistry: registry });
        if (r.ok) counters.authorizeSuccess++;
        return r;
    }
    function observe(kind = 'SEQUENTIAL', input = {}) {
        if (retired || unknown || pending) return null;
        const token = input.token === undefined ? 'fixture-token-' + (counters.authorities + 1) : input.token;
        const authority = make(kind, token);
        if (!authority) return null;
        counters.authorities++;
        const handle = Object.freeze({});
        observations.set(handle, { authority, kind, token, context: input.context || { client: { clientName: 'WEB', clientVersion: 'fixture' } },
            offset: input.offset === undefined ? 0 : input.offset, seekGeneration, used: false });
        return handle;
    }
    function encode(record, token = record.token) {
        // Existing DTO schema as a shape check, not an all-READ Product policy.
        const checked = schema.validateMainResult({ status: 'OK', source: 'C1', targetId: binding.targetId,
            mode: 'replay', continuation: token, context: record.context });
        if (!checked.valid) return null;
        const context = checked.value.context;
        Object.freeze(context.client); Object.freeze(context);
        const body = readCore.buildLiveChatReadRequest(context, checked.value.continuation);
        if (record.kind === 'REANCHOR') {
            if (!Number.isSafeInteger(record.offset) || record.offset < 0) return null;
            body.currentPlayerState = { playerOffsetMs: record.offset };
        }
        const encoded = JSON.stringify(body), bytes = schema.utf8Bytes(encoded);
        // FIXTURE ONLY, never a Product byte limit.
        if (bytes === null || bytes > 4096) return null;
        return { encoded, bytes, context };
    }
    function freeze(observation) {
        const source = observations.get(observation);
        if (!source || pending || retired || unknown || source.used || source.seekGeneration !== seekGeneration || !inspect(source).ok) { counters.denied++; return null; }
        const body = encode(source);
        if (!body) { counters.denied++; return null; }
        const candidate = Object.freeze({}); source.used = true;
        const key = Object.freeze({ ownerDomain, epoch, binding, mode: 'replay', kind: source.kind,
            seekGeneration, ordinal: ++nextCandidate });
        // Private creation-input retention, not extraction from Authority internals.
        candidates.set(candidate, { source, key, body: Object.freeze(body), state: 'FROZEN', observation });
        pending = candidate; counters.candidates++;
        return candidate;
    }
    function current(candidate, record) {
        return !retired && !unknown && pending === candidate && record.key.ownerDomain === ownerDomain &&
            record.key.epoch === epoch && record.key.binding === binding && record.key.seekGeneration === seekGeneration;
    }
    async function deliver(candidate, response, { beforeAuthorize, beforeFetch, transportResult } = {}) {
        const rec = candidates.get(candidate);
        if (!rec || !current(candidate, rec) || !['FROZEN', 'WAIT'].includes(rec.state)) { counters.denied++; return 'DENY'; }
        if (response.kind === 'NO_DEBIT') { rec.state = 'WAIT'; return 'WAIT'; }
        if (response.kind !== 'PERMIT' || !budget.matches(response.permit, candidate)) {
            rec.state = 'UNKNOWN'; unknown = true; return 'UNKNOWN';
        }
        // Lock before any callback: duplicate or reentrant delivery cannot authorize.
        rec.state = 'PERMIT_LOCKED';
        if (beforeAuthorize) beforeAuthorize();
        if (!current(candidate, rec) || !inspect(rec.source).ok) { rec.state = 'STALE'; return 'DENY'; }
        const auth = authorize(rec.source);
        if (!auth.ok) { rec.state = 'DENIED'; unknown = true; return 'DENY'; }
        counters.claimCalls++;
        const claimed = control.claimAuthorityRequestGrant(auth.grant, rec.source.kind);
        if (!claimed.ok) { rec.state = 'DENIED'; unknown = true; return 'DENY'; }
        counters.claimSuccess++;
        // Reconstruct from the ACTUAL claimed private token, exact frozen context.
        const wire = encode({ ...rec.source, context: rec.body.context }, claimed.opaqueToken);
        if (!wire || wire.encoded !== rec.body.encoded || wire.bytes !== rec.body.bytes) { rec.state = 'MUTATED_DENY'; unknown = true; return 'DENY'; }
        if (beforeFetch) beforeFetch();
        if (!current(candidate, rec)) { rec.state = 'STALE'; return 'DENY'; }
        rec.state = 'DISPATCHED'; flight = true; counters.fakeFetch++; counters.outstandingTransport++;
        counters.dispatches.push({ candidate: rec.key.ordinal, kind: rec.source.kind, bodyHash: hash(wire.encoded), bytes: wire.bytes,
            endpoint: '/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false', method: 'POST', credentials: 'omit' });
        try {
            await (transportResult || Promise.resolve());
            if (!current(candidate, rec)) return 'STALE';
            counters.commits++; rec.state = 'COMPLETE'; return 'ACCEPTED';
        } finally { flight = false; counters.outstandingTransport--; counters.completedTransport++;
            if (pending === candidate && rec.state === 'COMPLETE') pending = null; }
    }
    function request(candidate, outcome, hooks) {
        const r = candidates.get(candidate);
        if (!r || !current(candidate, r) || !['FROZEN', 'WAIT'].includes(r.state)) { counters.denied++; return Promise.resolve('DENY'); }
        return deliver(candidate, budget.reserve(candidate, outcome), hooks);
    }
    function eagerAuthorize(observation) {
        const source = observations.get(observation); if (!source) return null;
        return eager((_fresh, kind) => kind === source.kind ? authorize(source).grant : null, () => null, source.authority);
    }
    function nextFromReanchor(input = {}) {
        const next = observe('SEQUENTIAL', input);
        if (eagerNext) eagerAuthorize(next);
        const delay = responseDelay('REANCHOR', readCore, { effectiveDelayMs: 1000 }, [], { currentTime: 0 });
        counters.delays.push(delay); return next;
    }
    return { counters, budget: budget.counters, observe, freeze, request, deliver, eagerAuthorize, nextFromReanchor,
        responseForTest(candidate, outcome) { return budget.reserve(candidate, outcome); },
        inspectSource(observation) { const s = observations.get(observation); return s ? control.authorityDiagnostic(s.authority, binding) : null; },
        candidateStatus(candidate) { const r = candidates.get(candidate); return r ? { state: r.state, hash: hash(r.body.encoded), bytes: r.body.bytes, ordinal: r.key.ordinal } : null; },
        state() { return { spent: registry.diagnostic().consumedCount, pending: !!pending, flight, retired, unknown }; },
        retire() { retired = true; const r = candidates.get(pending); if (r) { r.state = 'RETIRED'; control.invalidateAuthority(r.source.authority); } },
        seek() { seekGeneration++; const r = candidates.get(pending); if (r) { r.state = 'STALE'; control.invalidateAuthority(r.source.authority); } } };
}
function provenance() {
    return { files: ['src/replay-control-plane-core.js','src/acquisition-owner.js','src/chat-read-core.js','src/bootstrap-contract.js'].map(file =>
        ({ file, sha256: hash(fs.readFileSync(path.join(root, file))) })),
        fragments: { make: { sha256: hash(makeText), text: makeText }, eager: { sha256: hash(eagerText), text: eagerText }, delay: { sha256: hash(delayText), text: delayText } } };
}
module.exports = { unit, provenance };
