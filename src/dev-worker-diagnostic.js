'use strict';

// Independent Worker-incarnation evidence. Not imported by the normal entry.
const CODES = Object.freeze(['W_ENTRY_ENTER', 'W_API_OR_DUPLICATE_REJECT', 'W_MANIFEST_READ_THROW',
    'W_MANIFEST_REJECT', 'W_LISTENER_REGISTER_RETURNED', 'W_INSTALL_THROW',
    'W_SENDER_REJECT', 'W_PRE_ROUTE_SETUP_THROW',
    'PORT_NAME_MISMATCH', 'EXTENSION_ID_MISMATCH', 'TARGET_INVALID',
    'ENVELOPE_INVALID_TAB_ID', 'ENVELOPE_INVALID_FRAME_ID',
    'DOCUMENT_ID_UNDEFINED', 'DOCUMENT_ID_NULL', 'DOCUMENT_ID_OTHER_NONSTRING', 'DOCUMENT_ID_STRING_INVALID_FORMAT',
    'ENVELOPE_INVALID_UNCLASSIFIED', 'FRAME_INVALID']);
// Build-time private classification metadata; no runtime output/API activation.
const SCHEMA = Object.freeze({ version: 3, table: 'SENDER_DOCUMENT_SHAPE_V3', slots: 8 });
function createWorkerRecorder(consoleReceiver) {
    const slots = new Array(8).fill(-1), seen = new Array(CODES.length).fill(false);
    let size = 0, sent = 0, anyRouteAttempted = false, incomplete = false;
    let emitting = false, interrupted = false, faultSent = false, sink = null;
    try { sink = Function.prototype.bind.call(consoleReceiver.log, consoleReceiver); }
    catch (_) { incomplete = true; }
    return Object.freeze({
        record(code) {
            if (emitting) { incomplete = true; interrupted = true; return; }
            if (anyRouteAttempted) { incomplete = true; return; }
            const index = CODES.indexOf(code);
            if (index < 0 || seen[index]) { incomplete = true; return; }
            if (size === 8) { incomplete = true; return; }
            seen[index] = true; slots[size++] = index;
        },
        // Must precede the original ROUTE property lookup, not just the call.
        seal() { anyRouteAttempted = true; incomplete = true; interrupted = true; },
        flush() {
            if (emitting) { incomplete = true; interrupted = true; return; }
            if (anyRouteAttempted || !sink) return;
            emitting = true; interrupted = false;
            try {
                while (sent < size && !anyRouteAttempted && !interrupted) {
                    const index = slots[sent++]; sink('LF_DEV_WORKER_STARTUP_V1:' + CODES[index]);
                }
                if (incomplete && !anyRouteAttempted && !faultSent) {
                    faultSent = true; sink('LF_DEV_WORKER_STARTUP_V1:DIAG_INCOMPLETE');
                }
            } catch (_) { incomplete = true; sink = null; }
            finally { emitting = false; }
        }
    });
}
module.exports = Object.freeze({ createWorkerRecorder, CODES, SCHEMA });
