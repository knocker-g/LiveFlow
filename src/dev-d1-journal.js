'use strict';
const KEY = 'LF_B2_SESSION_V1';
const API_NAME = 'LF_DEV_D1_V1';
const NAME = 'LiveFlow D1 ISOLATED DEV — OBSERVER_AFFECTED';
const UUID = /^(?:[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}|[\da-f]{32})$/i;
const categories = ['NONE', 'PORT_NAME_MISMATCH', 'EXTENSION_ID_MISMATCH', 'TARGET_INVALID',
    'ENVELOPE_INVALID_UNCLASSIFIED', 'FRAME_INVALID'];
const reasons = ['NONE', 'UNFINISHED', 'WRITE_FAILED', 'TRUST_FAILED', 'LOAD_OR_STORE_FAILED',
    'QUEUE_REFUSED', 'RECEIVER_UNAVAILABLE', 'DUPLICATE_BINDING', 'SETUP_THROW_BEFORE_VERDICT'];
function binding(r) {
    try {
        if (!r || typeof r !== 'object') return null;
        const values = {};
        for (const k of ['tabId', 'frameId', 'documentId']) {
            const d = Object.getOwnPropertyDescriptor(r, k);
            if (!d || !Object.hasOwn(d, 'value')) return null;
            values[k] = d.value;
        }
        return Number.isSafeInteger(values.tabId) && values.tabId >= 0 && values.frameId === 0 &&
            typeof values.documentId === 'string' && UUID.test(values.documentId) &&
            !/^0{32}$/.test(values.documentId) ? values : null;
    } catch (_) { return null; }
}
const equal = (a, b) => !!a && !!b && a.tabId === b.tabId && a.frameId === b.frameId && a.documentId === b.documentId;
function createJournal() {
    // This object is module-private. Console receives only control(), never this state.
    const state = { phase: 'IDLE', used: false, busy: false, before: false, invalid: null, A: null, B: null };
    let read = null, continuityLost = false;
    const watermarks = [];
    function own(r) { return !!r && (r === state.A || r === state.B); }
    function note(r, reason) {
        if (own(r) && reasons.includes(reason) && r.registration !== 'COMMITTED' && r.registration !== 'FAILED') r.reason = reason;
    }
    function writeStarted(r) { if (own(r)) r.writeStarted = true; }
    function writeFailed(r) {
        if (own(r) && r.writeStarted) { r.registration = 'FAILED'; r.reason = 'WRITE_FAILED'; }
    }
    function committed(r) { if (own(r)) { r.registration = 'COMMITTED'; r.reason = 'NONE'; } }
    function qualify() {
        const a = binding(state.A?.route), b = binding(state.B?.route);
        const aQualified = !state.invalid && !!a && !!state.A && state.A.routeGate !== 'NOT_OBSERVED' &&
            !(state.A.routeGate === 'REJECTED' && state.A.reject < 3);
        const sameTabFrame = a && b ? a.tabId === b.tabId && a.frameId === b.frameId : null;
        const newDocument = a && b ? a.documentId !== b.documentId : null;
        const sameTarget = typeof state.A?.target === 'string' && typeof state.B?.target === 'string' ?
            state.A.target === state.B.target : null;
        const bQualified = aQualified && !!b && sameTabFrame === true && newDocument === true && sameTarget === true &&
            state.B.routeGate !== 'NOT_OBSERVED' && !(state.B.routeGate === 'REJECTED' && state.B.reject < 3);
        return { a, b, aQualified, bQualified, sameTabFrame, newDocument, sameTarget };
    }
    function assess(store) {
        const cases = store?.cases || [], q = qualify();
        for (const r of [state.A, state.B]) {
            if (!r || r.registration !== 'COMMITTED') continue;
            const original = binding(r.route);
            if (!original || !cases.some(c => equal(binding(c.binding), original))) continuityLost = true;
        }
        for (const prior of watermarks) {
            const current = cases.find(c => equal(binding(c.binding), prior.binding));
            if (!current || current.last < prior.last || prior.events.some((e, i) =>
                current.events[i]?.seq !== e.seq || current.events[i]?.code !== e.code)) continuityLost = true;
        }
        for (const c of cases) {
            const original = binding(c.binding);
            if (!original) { continuityLost = true; continue; }
            const existing = watermarks.find(w => equal(w.binding, original));
            const snapshot = { binding: original, last: c.last, events: c.events.map(e => ({ seq: e.seq, code: e.code })) };
            if (existing) Object.assign(existing, snapshot);
            else if (watermarks.length < 2) watermarks.push(snapshot);
        }
        const matches = cases.map(c => ({ matchesA: q.aQualified ? equal(binding(c.binding), q.a) : 'UNKNOWN',
            matchesB: q.bQualified ? equal(binding(c.binding), q.b) : 'UNKNOWN' }));
        const allCommittedPresent = [state.A, state.B].filter(Boolean).length === 2 &&
            [state.A, state.B].every(r => r.registration === 'COMMITTED');
        return { continuity: continuityLost ? 'CONTINUITY_LOST' :
            !state.invalid && q.aQualified && q.bQualified && allCommittedPresent ? 'CONTINUITY_QUALIFIED' : 'UNKNOWN',
            slots: matches, sameTabFrame: q.sameTabFrame ?? 'UNKNOWN', newDocument: q.newDocument ?? 'UNKNOWN',
            sameTarget: q.sameTarget ?? 'UNKNOWN', aQualified: q.aQualified, bQualified: q.bQualified };
    }
    function phase(r) {
        if (!r) return { routeGate: 'NOT_OBSERVED', registration: 'UNKNOWN', reason: 'UNFINISHED' };
        return { routeGate: ['ACCEPTED', 'REJECTED'].includes(r.routeGate) ? r.routeGate : 'NOT_OBSERVED',
            rejectCategory: r.routeGate === 'REJECTED' ? categories[r.reject] || 'ENVELOPE_INVALID_UNCLASSIFIED' : 'NONE',
            registration: ['COMMITTED', 'FAILED'].includes(r.registration) ? r.registration : 'UNKNOWN',
            reason: reasons.includes(r.reason) ? r.reason : 'UNFINISHED', setupThrow: r.setupThrow === true, postReturned: r.postReturned === true,
            registrationAtSeal: ['COMMITTED', 'FAILED'].includes(r.registrationAtSeal) ? r.registrationAtSeal : 'UNKNOWN' };
    }
    function result(status, observation = null) {
        const out = { version: 'D1_V1', observer: 'OBSERVER_AFFECTED', status,
            invalid: state.invalid || 'NONE', A: phase(state.A), B: phase(state.B),
            correlation: observation || { continuity: 'UNKNOWN', slots: [], aQualified: false, bQualified: false } };
        const text = JSON.stringify(out);
        return new TextEncoder().encode(text).length <= 2048 ? text :
            '{"version":"D1_V1","observer":"OBSERVER_AFFECTED","status":"OUTPUT_LIMIT"}';
    }
    async function control(command) {
        if (!['ARM_A', 'SEAL_A_START_B', 'FINISH'].includes(command)) return result('COMMAND_REJECTED');
        if (state.busy) return result('BUSY_UNKNOWN');
        if (command !== 'ARM_A' && !state.used) return result('RUN_LOST');
        if (command === 'ARM_A' && state.used) return result('REARM_DENIED');
        if (command === 'SEAL_A_START_B' && state.phase !== 'A') return result('PHASE_REJECTED');
        if (command === 'FINISH' && state.phase !== 'B') return result('PHASE_REJECTED');
        state.busy = true;
        try {
            if (command === 'ARM_A') {
                state.used = true; state.phase = 'ARMING';
                if (state.before || state.invalid || typeof read !== 'function') { state.phase = 'BLOCKED'; return result('NOT_ATTRIBUTABLE'); }
                const store = await read();
                if (state.invalid || store?.cases?.length) { state.phase = 'BLOCKED'; return result('OCCUPIED_OR_AMBIGUOUS_HISTORY'); }
                state.phase = 'A'; return result('ARMED_A');
            }
            const store = await read();
            const observation = assess(store);
            if (command === 'SEAL_A_START_B') {
                if (state.invalid || !observation.aQualified || observation.continuity === 'CONTINUITY_LOST') {
                    state.phase = 'BLOCKED'; return result('NOT_ATTRIBUTABLE', observation);
                }
                state.A.registrationAtSeal = state.A.registration;
                state.phase = 'B'; return result('ARMED_B', observation);
            }
            state.phase = 'DONE';
            return result(state.invalid || !observation.bQualified || observation.continuity === 'CONTINUITY_LOST' ? 'NOT_ATTRIBUTABLE' : 'FINISHED', observation);
        } catch (_) {
            state.phase = 'BLOCKED'; return result('READ_UNKNOWN');
        } finally { state.busy = false; }
    }
    return Object.freeze({ state, control, note, writeStarted, writeFailed, committed,
        setReader(value) { read = value; } });
}
const journal = createJournal();
function installConsole(realm) {
    try {
        if (realm.document !== undefined || realm.location.protocol !== 'chrome-extension:' ||
            realm.location.pathname !== '/dist/worker.js' || realm.location.hostname !== realm.chrome.runtime.id) return false;
        if (Object.hasOwn(realm, API_NAME)) return false;
        Object.defineProperty(realm, API_NAME, { value: Object.freeze({ control: journal.control }), writable: false,
            configurable: false, enumerable: false });
        return true;
    } catch (_) { return false; }
}
module.exports = Object.freeze({ createJournal, internal: () => journal, installConsole, KEY, NAME, API_NAME });
