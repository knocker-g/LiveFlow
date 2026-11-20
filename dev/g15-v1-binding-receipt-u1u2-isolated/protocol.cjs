'use strict';
// Pure synthetic contract. No Product, browser, storage or transport imports.
function createProtocol({ verifyBirth, verifySource, verifyChannel, journal, effect, localOwnerCurrent, fault = null }) {
    const parents = new WeakMap(), grants = new WeakMap(), receipts = new WeakMap(), owners = new WeakMap();
    const incarnation = Object.freeze({}), trace = []; let stopped = false;
    const deny = reason => Object.freeze({ status: 'DENY', reason });
    function enroll(birth) {
        const b = verifyBirth(birth);
        if (stopped || !b || b.retired || b.frame !== 0 || journal.enroll(b.key) !== true) return deny('ENROLLMENT');
        const parent = Object.freeze({}), broker = Object.freeze({}), epoch = Object.freeze({});
        parents.set(parent, { ...b, broker, epoch, target: b.initialTarget, active: true, pending: null, state: 'PARENT_REGISTERED' });
        trace.push('PARENT_REGISTERED');
        return Object.freeze({ status: 'PARENT_REGISTERED', parent, broker, originalEpoch: epoch });
    }
    function qualify(parent, observation, requester) {
        const p = parents.get(parent), s = verifySource(observation);
        if (stopped || !p?.active || requester !== p.broker || !s) return deny('PARENT_OR_PRODUCER');
        trace.push('B_CANDIDATE');
        if (s.document !== p.document || s.frame !== p.frame || s.tab !== p.tab) return deny('DOCUMENT_FRAME');
        if (!s.current || !s.eligible || !['live', 'replay'].includes(s.mode)) return deny('SOURCE_UNKNOWN');
        if (s.target === p.target) return Object.freeze({ status: 'NO_NEW_GRANT' });
        trace.push('B_QUALIFIED'); return Object.freeze({ status: 'B_QUALIFIED' });
    }
    async function reserve(parent, observation, requester, oldExit) {
        const eligibility = qualify(parent, observation, requester);
        if (eligibility.status !== 'B_QUALIFIED') return eligibility;
        const p = parents.get(parent), s = verifySource(observation);
        if (oldExit !== 'QUALIFIED_FIXTURE_INPUT') return deny('OLD_EXIT_UNKNOWN');
        if (p.pending) return deny('DUPLICATE_PENDING');
        // Local one-use reservation precedes any hook or await. It is NOT a
        // claim of persistent atomicity: the journal has explicit failure cuts.
        const grant = Object.freeze({}), epoch = Object.freeze({});
        const record = { parent, p, source: s.source, target: s.target, mode: s.mode, child: s.child,
            epoch, incarnation, used: false, bindAttempted: false, receipt: null, state: 'GRANT_RESERVED' };
        p.pending = record; grants.set(grant, record);
        trace.push('GRANT_RESERVED');
        let committed;
        try { committed = await journal.commit(p.key, record, incarnation); }
        catch { committed = 'UNKNOWN'; }
        if (stopped || !p.active || p.pending !== record || committed !== 'CONFIRMED') {
            record.state = 'UNKNOWN_DENY'; journal.markUnknown(record);
            trace.push('UNKNOWN_DENY');
            return Object.freeze({ status: 'UNKNOWN_DENY' });
        }
        // Reobserve after async commit; stale snapshot or a different candidate
        // cannot retarget a spent operation. Unknown is never refunded.
        const current = verifySource(observation);
        if (!current?.current || current.source !== record.source || current.mode !== record.mode || current.child !== record.child) {
            record.state = 'UNKNOWN_DENY'; journal.markUnknown(record); return deny('POST_AWAIT_CURRENTNESS');
        }
        record.state = 'GRANT_SPENT'; p.pending = null; p.epoch = epoch; p.target = record.target;
        trace.push('GRANT_SPENT');
        return Object.freeze({ status: 'GRANT_SPENT', grant, epoch });
    }
    function bind(grant, channel) {
        const r = grants.get(grant), c = verifyChannel(channel);
        if (stopped || !r || r.state !== 'GRANT_SPENT' || r.bindAttempted || !r.p.active) return deny('BIND_STATE');
        r.bindAttempted = true;
        if (!c || c.document !== r.p.document || c.frame !== r.p.frame || c.tab !== r.p.tab || c.parent !== r.parent) {
            r.state = 'RETIRED'; return deny('CHANNEL_MISMATCH');
        }
        const receipt = Object.freeze({ kind: 'DEV_ONLY_BINDING', parent: r.parent, document: r.p.document,
            frame: r.p.frame, source: r.source, mode: r.mode, child: r.child, epoch: r.epoch,
            grant, channel, spent: 'CONFIRMED_BEFORE_BIND', retirement: 'ACTIVE_AT_ISSUANCE' });
        r.receipt = receipt; r.channel = channel; r.state = 'CHANNEL_BOUND'; receipts.set(receipt, r);
        trace.push('CHANNEL_BOUND');
        return Object.freeze({ status: 'CHANNEL_BOUND', receipt });
    }
    function use(receipt, observation, channel) {
        const r = receipts.get(receipt), s = verifySource(observation);
        if (stopped || !r || r.receipt !== receipt || !r.p.active || r.state === 'RETIRED' || r.state === 'UNKNOWN_DENY' ||
            r.p.epoch !== r.epoch || channel !== r.channel || !s?.current || s.document !== r.p.document ||
            s.frame !== r.p.frame || s.source !== r.source || s.mode !== r.mode || s.child !== r.child) return deny('EFFECT_CURRENTNESS');
        if (r.used && fault !== 'REUSE_SPENT') return deny('DUPLICATE_CONSUME');
        r.state = 'EFFECT_ELIGIBLE'; r.used = true; r.state = 'GRANT_SPENT';
        trace.push('EFFECT_ELIGIBLE');
        // One synchronous same-agent check/spend/effect tail. No cross-agent
        // actual retirement is read here unless its notification was delivered.
        try { effect(); } catch { r.state = 'UNKNOWN_DENY'; return Object.freeze({ status: 'UNKNOWN_DENY' }); }
        const owner = Object.freeze({}); owners.set(owner, { record: r, afterReanchor: false });
        return Object.freeze({ status: 'SPENT', owner });
    }
    function retireParent(parent) {
        const p = parents.get(parent); if (!p || !p.active) return false;
        p.active = false; p.state = 'RETIRED';
        trace.push('RETIRED');
        if (p.pending) { p.pending.state = 'UNKNOWN_DENY'; journal.markUnknown(p.pending); }
        return true;
    }
    function retireEpoch(parent, epoch) {
        const p = parents.get(parent); if (!p || p.epoch !== epoch) return false;
        p.epoch = null; return true;
    }
    function continuation(owner, observation, kind, delay) {
        // Models surviving accepted Content ownership, not a new Worker grant.
        const accepted = owners.get(owner), r = accepted?.record, s = verifySource(observation);
        if (!localOwnerCurrent() || !r || !r.p.active || r.p.epoch !== r.epoch || !s?.current || s.source !== r.source) return deny('CONTINUATION');
        // Compatibility probe only, not a READ executor/cursor issuer. Inputs
        // stand for a fixture-authorized response-derived continuation.
        const legal = r.mode === 'live' ? kind === 'LIVE' && delay >= 1000 :
            kind === 'REPLAY_REANCHOR' && delay >= 0 || kind === 'REPLAY_SEQUENTIAL' &&
                (delay >= 1000 || accepted.afterReanchor && delay === 0);
        if (!legal) return deny('CONTINUATION');
        accepted.afterReanchor = kind === 'REPLAY_REANCHOR';
        return Object.freeze({ status: 'EXISTING_CONTINUATION', freshGrants: 0 });
    }
    function stop() { stopped = true; journal.interrupt(incarnation); }
    return Object.freeze({ enroll, qualify, reserve, bind, use, retireParent, retireEpoch, continuation, stop,
        trace: () => Object.freeze(trace.slice()) });
}
module.exports = Object.freeze({ createProtocol });
