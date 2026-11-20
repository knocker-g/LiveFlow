'use strict';
// ISOLATED DEV CANDIDATE ONLY. Denial on the captured original channel.
function createOwnerTerminalLink({ document, route, port }) {
    if (!document || !route || !port) throw Error('MISSING_ORIGINAL_BINDING');
    const original = Object.freeze({ document, route: Object.freeze({ ...route }), port });
    let source = null, spent = false, attempts = 0, state = 'UNBOUND';
    const producer = Object.freeze({
        bind(owner, ownerDocument, ownerRoute) {
            if (source || spent || !owner || typeof owner !== 'object' || ownerDocument !== original.document ||
                !ownerRoute || !['tabId', 'frameId', 'documentId'].every(key => ownerRoute[key] === original.route[key])) return false;
            source = owner; state = 'BOUND'; return true;
        },
        revoke(owner) {
            if (!source || owner !== source || spent) return false;
            spent = true; attempts++; state = 'REQUESTED_PEER_UNKNOWN';
            try { original.port.disconnect(); return true; }
            catch { state = 'DELIVERY_UNKNOWN'; return false; }
        }
    });
    return Object.freeze({ producer,
        status: () => Object.freeze({ state, attempts, spent, bound: source !== null }) });
}
module.exports = Object.freeze({ createOwnerTerminalLink });
