'use strict';

// ISOLATED-private denial capability. It cannot create or restore acquisition.
function createOwnerTerminalLink({ document, route, port }) {
    if (!document || typeof document !== 'object' || !route || !port ||
        typeof port.disconnect !== 'function') throw Error('MISSING_ORIGINAL_BINDING');
    const originalDocument = document;
    const originalRoute = Object.freeze({ tabId: route.tabId, frameId: route.frameId, documentId: route.documentId });
    const originalPort = port, disconnect = port.disconnect;
    let source = null, spent = false;
    const producer = Object.freeze({
        bind(owner, ownerDocument, ownerRoute) {
            if (source || spent || !owner || typeof owner !== 'object' || ownerDocument !== originalDocument ||
                !ownerRoute || !['tabId', 'frameId', 'documentId'].every(key => ownerRoute[key] === originalRoute[key])) return false;
            source = owner;
            return true;
        },
        revoke(owner) {
            if (!source || source !== owner || spent) return false;
            spent = true;
            // A void native return means only that the local request returned.
            // Throw/nonvoid is UNKNOWN; never await it, retry it, or refund it.
            try { return disconnect.call(originalPort) === undefined; }
            catch { return false; }
        }
    });
    return Object.freeze({ producer });
}

module.exports = Object.freeze({ createOwnerTerminalLink });
