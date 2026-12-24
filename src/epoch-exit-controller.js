'use strict';

// Extension-private local READ accounting. Never an acquisition authority.
function createEpochExitController({ source, document }) {
    if (!source || typeof source !== 'object' || !document || typeof document !== 'object') return null;
    const kinds = Object.freeze(['READ_ROOT', 'BODY_PARSE', 'AUDIT_FINALIZER', 'SOURCE_CALLBACK', 'DEFERRED_DRAIN']);
    const live = new Map(), running = new Set(), issued = new WeakSet(), receipts = new WeakMap();
    const counts = Object.fromEntries(kinds.map(kind => [kind, 0]));
    let state = 'OPEN', depth = 0, sealed = false;
    let completionListener=null;
    function progress(){try{if(completionListener&&state!=='OPEN')queueMicrotask(()=>{try{completionListener?.();}catch{}});}catch{}}
    function fault() { state = 'FAULTED'; return false; }
    function settle() {
        if (state === 'EXITING' && live.size === 0 && depth === 0) state = 'QUIESCENT';
    }
    function begin(kind, parent = null) {
        if (state === 'FAULTED' || !Object.hasOwn(counts, kind)) { fault(); return null; }
        // Only an outstanding original producer can own completion work after seal.
        if (state !== 'OPEN' && (state !== 'EXITING' || !live.has(parent) || kind === 'READ_ROOT')) return null;
        if (!Number.isSafeInteger(counts[kind] + 1) || !Number.isSafeInteger(live.size + 1)) { fault(); return null; }
        const token = Object.freeze({}); issued.add(token); live.set(token, kind); counts[kind]++;
        return token;
    }
    function complete(token, expectedKind) {
        const kind = live.get(token);
        if (!kind || kind !== expectedKind || !issued.has(token) || running.has(token) || counts[kind] < 1) return fault();
        live.delete(token); counts[kind]--; settle(); progress(); return state !== 'FAULTED';
    }
    const producers = Object.freeze(Object.fromEntries(kinds.map(kind => [kind, Object.freeze({
        begin: parent => begin(kind, parent), complete: token => complete(token, kind)
    })])));
    function seal() {
        sealed = true;
        if (state !== 'OPEN') return false;
        state = 'SEALING';
        // No callback, cancellation or external operation in this transition.
        state = 'EXITING'; settle(); return true;
    }
    const consumer = Object.freeze({
        subscribeCompletion(f){if(completionListener||typeof f!=='function')return false;completionListener=f;return true;},
        status: () => Object.freeze({ kind: 'LOCAL_READ_EXIT_ONLY', state, counts: Object.freeze({ ...counts }), executing: depth }),
        takeReceipt() {
            settle();
            if (state !== 'QUIESCENT' || live.size || depth) return null;
            const receipt = Object.freeze({});
            receipts.set(receipt, { source, document, consumed: false }); state = 'RECEIPT_READY';
            return receipt;
        },
        consumeReceipt(receipt) {
            const value = receipts.get(receipt);
            if (state !== 'RECEIPT_READY' || !value || value.consumed || value.source !== source || value.document !== document) return false;
            value.consumed = true; state = 'RECEIPT_CONSUMED'; return true;
        }
    });
    return Object.freeze({ producers, consumer, seal, fault,
        // Accounting faults prohibit receipts, never silently suppress Product READs.
        open: () => !sealed,
        run(token, operation) {
            if (typeof operation !== 'function') { fault(); return; }
            if (token === null) { fault(); return operation(); }
            if (!live.has(token) || running.has(token)) { fault(); return; }
            const kind = live.get(token);
            if (!Number.isSafeInteger(depth + 1)) { fault(); return; }
            depth++; running.add(token);
            try {
                const returned = operation();
                // No then getter is read or callback awaited. Unknown async work
                // poisons exit proof while preserving the original return value.
                if (returned !== null && ['object', 'function'].includes(typeof returned)) fault();
                return returned;
            }
            finally { depth--; running.delete(token); complete(token, kind); }
        }
    });
}
module.exports = Object.freeze({ createEpochExitController });
