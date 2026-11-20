'use strict';
const { createProtocol } = require('./protocol.cjs');
function gate() {
    let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve };
}
function fixture() {
    const births = new WeakMap(), samples = new WeakMap(), channels = new WeakMap();
    const document = Object.freeze({}), key = Object.freeze({}), tab = Object.freeze({});
    let current, actualHolderRetired = false, workerObservedRetirement = false, parent, broker, originalEpoch;
    const effects = [], callbackErrors = [], records = new Map(), enrolled = new Set();
    let commitCount = 0, hold = null, commitHook = null, postCommitHook = null, commitMode = 'CONFIRMED';
    const journal = {
        enroll(k) { if (enrolled.has(k)) return false; enrolled.add(k); return true; },
        async commit(k, record, worker) {
            commitCount++; records.set(record, { k, worker, status: 'RESERVED' });
            if (commitHook) commitHook();
            let status = commitMode;
            if (hold) { const owned = hold; owned.entered.resolve(); status = await owned.release.promise; }
            const entry = records.get(record);
            if (entry.status === 'UNKNOWN') return 'UNKNOWN';
            entry.status = status; postCommitHook?.(); return status;
        },
        markUnknown(record) { const r = records.get(record); if (r) r.status = 'UNKNOWN'; },
        interrupt(worker) { for (const r of records.values()) if (r.worker === worker && r.status === 'RESERVED') r.status = 'UNKNOWN'; }
    };
    const birth = Object.freeze({}); births.set(birth, { key, document, frame: 0, tab, initialTarget: 'A', retired: false });
    function observation(overrides = {}) {
        const token = Object.freeze({}); samples.set(token, { ...current, current: true, eligible: true, ...overrides }); return token;
    }
    function setSource(target, mode = 'live') {
        current = { document, frame: 0, tab, target, mode, child: Object.freeze({}), source: Object.freeze({}) };
    }
    setSource('A');
    const dependencies = {
        verifyBirth: value => births.get(value) || null,
        verifySource(value) { const s = samples.get(value); return s && { ...s, current: s.current &&
            ['source','document','frame','tab','mode','child'].every(k => s[k] === current[k]) }; },
        verifyChannel: value => channels.get(value) || null,
        journal, localOwnerCurrent: () => !actualHolderRetired, effect() {
            effects.push('SYNTHETIC_EFFECT');
            if (process.env.ORACLE_FAILURE === '1') {
                try { require('node:assert/strict').fail('DELIBERATE_BINDING_ASSERTION'); }
                catch (error) { callbackErrors.push({ code: error.code, message: error.message }); throw error; }
            }
        }, fault: process.env.CONTRACT_MUTANT || null
    };
    let worker = createProtocol(dependencies);
    function enroll() {
        if (actualHolderRetired) return Object.freeze({ status: 'DENY', reason: 'LOCAL_HOLDER_RETIRED' });
        const r = worker.enroll(birth); if (r.status === 'PARENT_REGISTERED') ({ parent, broker, originalEpoch } = r); return r;
    }
    function channel(overrides = {}) {
        const token = Object.freeze({}); channels.set(token, { parent, document, frame: 0, tab, ...overrides }); return token;
    }
    async function reserve(sample = observation(), requester = broker, exit = 'QUALIFIED_FIXTURE_INPUT') {
        if (actualHolderRetired) return Object.freeze({ status: 'DENY', reason: 'LOCAL_HOLDER_RETIRED' });
        return worker.reserve(parent, sample, requester, exit);
    }
    async function acquire(target, mode = 'live') {
        setSource(target, mode); const sample = observation(); const r = await reserve(sample);
        if (r.status !== 'GRANT_SPENT') return r;
        const ch = channel(), b = worker.bind(r.grant, ch);
        if (b.status !== 'CHANNEL_BOUND') return b;
        return { ...worker.use(b.receipt, sample, ch), receipt: b.receipt, grant: r.grant, epoch: r.epoch, channel: ch, sample };
    }
    return {
        get worker() { return worker; }, get parent() { return parent; }, get broker() { return broker; },
        get originalEpoch() { return originalEpoch; }, document, birth, journal, effects, callbackErrors,
        get commits() { return commitCount; }, enroll, observation, channel, setSource, reserve, acquire,
        get current() { return current; },
        pauseCommit() { hold = { entered: gate(), release: gate() }; return hold; },
        set commitHook(hook) { commitHook = hook; }, set commitMode(mode) { commitMode = mode; },
        set postCommitHook(hook) { postCommitHook = hook; },
        retireLocally() { actualHolderRetired = true; },
        deliverRetirement() { workerObservedRetirement = true; return worker.retireParent(parent); },
        localUse(receipt, sample, ch) { return actualHolderRetired ? { status: 'DENY' } : worker.use(receipt, sample, ch); },
        restart() { worker.stop(); worker = createProtocol(dependencies); },
        snapshot() { return { effects: effects.length, commits: commitCount, recordStates: [...records.values()].map(x => x.status),
            actualHolderRetired, workerObservedRetirement }; }
    };
}
module.exports = Object.freeze({ fixture });
