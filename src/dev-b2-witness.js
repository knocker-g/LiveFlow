'use strict';
// Selected only by the B2 compile-time reader; never required by Product.
const CODES = Object.freeze(['ROUTE_ACCEPTED', 'NATIVE_READY', 'NATIVE_WAIT', 'NATIVE_UNKNOWN',
    'NATIVE_DENIED', 'SCOPE_CONNECTED', 'SCOPE_DENIED', 'OWNER_RETURNED', 'OWNER_DENIED',
    'BOOTSTRAP_ACCEPTED', 'BOOTSTRAP_NOT_ACCEPTED', 'READ_TRANSPORT_ENTERED',
    'RESPONSE_ACCEPTED', 'BATCH_ENTERED', 'BATCH_RETURNED', 'LAUNCH_COMMITTED', 'TRUNCATED']);
function createWitness(runtime) {
    let ordinal = 0, busy = false;
    return function emit(code) {
        let entered = false;
        try {
            if (busy || ordinal >= 64 || !CODES.includes(code)) return;
            busy = true; entered = true;
            const seq = ++ordinal;
            // Slot 64 describes truncation rather than silently exceeding the cap.
            runtime.sendMessage({ dev: 'LF_B2_EVENT_V1', seq, code: seq === 64 ? 'TRUNCATED' : code }, () => {
                try { void runtime.lastError; } catch (_) { /* Diagnostic failure only. */ }
            });
        } catch (_) { /* Never return/throw a diagnostic result into Product. */ }
        finally { if (entered) busy = false; }
    };
}
let witness;
function emit(code) {
    try {
        if (!witness) witness = createWitness(globalThis.chrome.runtime);
        witness(code);
    } catch (_) { /* Missing/disabled extension has no Product effect. */ }
}
module.exports = Object.freeze({ emit, createWitness, CODES });
