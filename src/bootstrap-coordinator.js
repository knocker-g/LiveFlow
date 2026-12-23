'use strict';

const extractBootstrap = require('./bootstrap-extractor.js');
const { validateMainResult, validateEnvelope } = require('./bootstrap-contract.js');

// Dormant private-channel adapter, not a runtime listener or acquisition owner.
// consumePermit is a private harness port until M2 supplies the real owner.
// Only true/false recognizes the original operation (grant/denial). Anything
// else, including a lost reply, is unrecognized: no reflected application DTO.
// A valid route/schema or operationId is correlation, never READ authority.
function createBootstrapCourier({ scripting, extensionId, channel, operationId, consumePermit, noteConversationBarAbsence, nativeMode, trace = () => {} }) {
    let started = false, active = true, subscribed = false;
    let port = channel, permit = consumePermit, execute = null, route = null;
    const outcome = status => Object.freeze({ status });

    function release() {
        active = false;
        if (subscribed) {
            subscribed = false;
            try { port.onDisconnect.removeListener(interrupt); } catch { /* No retry or raw error. */ }
        }
        port = null; permit = null; execute = null;
    }
    function interrupt() { release(); }

    // Browser MessageSender only; no payload-selected route, URL or function.
    try {
        const sender = port.sender;
        const candidate = { tabId: sender.tab.id, frameId: sender.frameId, documentId: sender.documentId };
        const checked = validateEnvelope({ version: 1, operationId, route: candidate,
            result: { status: 'ERROR', stage: 'COORDINATOR', code: 'PERMIT_DENIED' } });
        if (typeof extensionId === 'string' && /^[a-p]{32}$/.test(extensionId) && sender.id === extensionId &&
            checked.valid && typeof permit === 'function' && typeof port.postMessage === 'function' &&
            typeof port.onDisconnect.addListener === 'function' && typeof port.onDisconnect.removeListener === 'function' &&
            typeof scripting.executeScript === 'function') {
            route = Object.freeze(checked.value.route);
            execute = scripting.executeScript.bind(scripting);
            // Observe the original channel as soon as this operation is bound,
            // including a disconnect before dispatch is called.
            subscribed = true;
            port.onDisconnect.addListener(interrupt);
        }
    } catch { release(); /* No reflection for unrouteable/unavailable input. */ }

    function envelope(result) {
        return validateEnvelope({ version: 1, operationId, route, result });
    }
    function error(code) {
        return { status: 'ERROR', stage: 'COORDINATOR', code };
    }
    function deliver(result) {
        if (!active) return outcome('INTERRUPTED');
        let checked = envelope(result);
        // Owner validation failures must not be asserted by this courier.
        if (!checked.valid) checked = envelope(error('RESULT_INVALID'));
        if (!checked.valid) return outcome('DROPPED');
        // Terminal before calling the original channel (including reentrancy).
        const destination = port;
        release();
        try {
            destination.postMessage(checked.value);
            return outcome('DELIVERED'); // Sent, NOT an owner admission/receipt ACK.
        } catch { return outcome('INTERRUPTED'); }
    }
    const diagnosticCodes = Object.freeze([...["WATCH_DATA_NULL","WATCH_DATA_UNDEFINED","WATCH_DATA_INVALID_TYPE","WATCH_DATA_ACCESSOR_FORBIDDEN","WATCH_DATA_PROTOTYPE_EXHAUSTED","WATCH_DATA_EXTRACTION_EXCEPTION","CURRENT_VIDEO_ENDPOINT_NULL","CURRENT_VIDEO_ENDPOINT_UNDEFINED","CURRENT_VIDEO_ENDPOINT_INVALID_TYPE","CURRENT_VIDEO_ENDPOINT_ACCESSOR_FORBIDDEN","CURRENT_VIDEO_ENDPOINT_PROTOTYPE_EXHAUSTED","CURRENT_VIDEO_ENDPOINT_EXTRACTION_EXCEPTION","WATCH_ENDPOINT_NULL","WATCH_ENDPOINT_UNDEFINED","WATCH_ENDPOINT_INVALID_TYPE","WATCH_ENDPOINT_ACCESSOR_FORBIDDEN","WATCH_ENDPOINT_PROTOTYPE_EXHAUSTED","WATCH_ENDPOINT_EXTRACTION_EXCEPTION","CONTENTS_NULL","CONTENTS_UNDEFINED","CONTENTS_INVALID_TYPE","CONTENTS_ACCESSOR_FORBIDDEN","CONTENTS_PROTOTYPE_EXHAUSTED","CONTENTS_EXTRACTION_EXCEPTION","WATCH_NEXT_NULL","WATCH_NEXT_UNDEFINED","WATCH_NEXT_INVALID_TYPE","WATCH_NEXT_ACCESSOR_FORBIDDEN","WATCH_NEXT_PROTOTYPE_EXHAUSTED","WATCH_NEXT_EXTRACTION_EXCEPTION","CONVERSATION_BAR_NULL","CONVERSATION_BAR_UNDEFINED","CONVERSATION_BAR_INVALID_TYPE","CONVERSATION_BAR_ACCESSOR_FORBIDDEN","CONVERSATION_BAR_PROTOTYPE_EXHAUSTED","CONVERSATION_BAR_EXTRACTION_EXCEPTION","CHAT_RENDERER_NULL","CHAT_RENDERER_UNDEFINED","CHAT_RENDERER_INVALID_TYPE","CHAT_RENDERER_ACCESSOR_FORBIDDEN","CHAT_RENDERER_PROTOTYPE_EXHAUSTED","CHAT_RENDERER_EXTRACTION_EXCEPTION","CONTINUATIONS_NULL","CONTINUATIONS_UNDEFINED","CONTINUATIONS_INVALID_TYPE","CONTINUATIONS_ACCESSOR_FORBIDDEN","CONTINUATIONS_PROTOTYPE_EXHAUSTED","CONTINUATIONS_EXTRACTION_EXCEPTION","FIRST_CONTINUATION_NULL","FIRST_CONTINUATION_UNDEFINED","FIRST_CONTINUATION_INVALID_TYPE","FIRST_CONTINUATION_ACCESSOR_FORBIDDEN","FIRST_CONTINUATION_PROTOTYPE_EXHAUSTED","FIRST_CONTINUATION_EXTRACTION_EXCEPTION","RELOAD_SEED_NULL","RELOAD_SEED_UNDEFINED","RELOAD_SEED_INVALID_TYPE","RELOAD_SEED_ACCESSOR_FORBIDDEN","RELOAD_SEED_PROTOTYPE_EXHAUSTED","RELOAD_SEED_EXTRACTION_EXCEPTION","WATCH_ROOT_NULL","WATCH_ROOT_UNDEFINED","WATCH_ROOT_INVALID_TYPE","WATCH_ROOT_ACCESSOR_FORBIDDEN","WATCH_ROOT_PROTOTYPE_EXHAUSTED","WATCH_ROOT_EXTRACTION_EXCEPTION"],"IS_FIRST_CONTINUATION_MISSING","IS_VIDEO_ENDPOINT_MISSING","IS_WATCH_ENDPOINT_MISSING","IS_VIDEO_ID_MISSING","IS_CONTENTS_MISSING","IS_WATCH_NEXT_MISSING","IS_CONVERSATION_BAR_MISSING","IS_CHAT_RENDERER_MISSING","IS_CONTINUATIONS_MISSING","IS_RELOAD_SEED_MISSING","IS_CONTINUATION_MISSING","IS_LOOKUP_NON_OBJECT","IS_CONTEXT_SELECTION_STATE","IS_YTCFG_NOT_OBJECT","IS_YTCFG_DATA_NOT_OBJECT","IS_WATCH_ROOT_ABSENT","IS_WATCH_ROOT_WRONG_DOCUMENT","IS_WATCH_ROOT_DISCONNECTED","IS_WATCH_DATA_MISSING","IS_MODE_MISSING","IS_DOCUMENT_CHANGED","IS_WATCH_ROOT_CHANGED","IS_WATCH_ROOT_OWNER_CHANGED","IS_WATCH_ROOT_DETACHED"]);
    function inspect(results) {
        if (!Array.isArray(results) || results.length !== 1) {
            trace('MAIN_EXTRACT', 'DENIED_POLICY', results == null || (Array.isArray(results) && results.length === 0)
                ? 'EXTRACT_RESULT_ABSENT' : 'RESULT_SCHEMA_INVALID');
            return error('RESULT_INVALID');
        }
        const item = results[0];
        if (!item || typeof item !== 'object') {
            trace('MAIN_EXTRACT', 'DENIED_POLICY', item == null ? 'EXTRACT_RESULT_ABSENT' : 'RESULT_SCHEMA_INVALID');
            return error('RESULT_INVALID');
        }
        if (item.frameId !== route.frameId || item.documentId !== route.documentId) return error('RESULT_ROUTE_MISMATCH');
        const result = item.result;
        const checked = validateMainResult(result, diagnosticCodes);
        if (!checked.valid) {
            trace('MAIN_EXTRACT', 'DENIED_POLICY', result == null ? 'EXTRACT_RESULT_ABSENT' : 'RESULT_SCHEMA_INVALID');
            return error('RESULT_INVALID');
        }
        if (checked.value.status === 'ERROR' && checked.value.code === 'SOURCE_NOT_READY') return error('RESULT_INVALID');
        if (checked.value.status === 'ERROR' && diagnosticCodes.includes(checked.value.code)) {
            if (checked.value.code === 'IS_CONVERSATION_BAR_MISSING') noteConversationBarAbsence?.();
            trace('MAIN_EXTRACT', 'DENIED_POLICY', checked.value.code);
            const waiting = ["IS_WATCH_ROOT_ABSENT","IS_WATCH_DATA_MISSING","WATCH_DATA_NULL","WATCH_DATA_UNDEFINED"].includes(checked.value.code);
            return {status: 'ERROR', stage: 'MAIN', code: waiting ? 'SOURCE_NOT_READY' : 'INVALID_SOURCE'};
        }
        return checked.value.status === 'OK' ? checked.value
            : { status: 'ERROR', stage: 'MAIN', code: checked.value.code };
    }
    async function dispatch() {
        if (started) return outcome('IGNORED');
        started = true;
        if (!active || !route || !execute || (nativeMode !== undefined && nativeMode !== 'live' && nativeMode !== 'replay')) {
            trace('MAIN_EXTRACT','DENIED_POLICY','DOCUMENT_UNAVAILABLE');
            release(); return outcome('DROPPED');
        }
        try {
            let granted;
            try { granted = await permit(Object.freeze({ operationId, route })); }
            catch { return outcome('INTERRUPTED'); }
            if (!active) return outcome('INTERRUPTED');
            if (granted !== true && granted !== false) return outcome('DROPPED');
            if (granted === false) return deliver(error('PERMIT_DENIED'));
            let results;
            trace('MAIN_EXTRACT','STARTED','EXTRACT_REQUESTED');
            try {
                results = await execute({ target: { tabId: route.tabId, documentIds: [route.documentId] },
                    world: 'MAIN', func: extractBootstrap,
                    ...(nativeMode === undefined ? {} : { args: [nativeMode] }) });
            } catch { trace('MAIN_EXTRACT','ERROR_UNEXPECTED','INJECTION_FAILED'); return deliver(error('INJECTION_FAILED')); }
            if (!active) return outcome('INTERRUPTED');
            trace('MAIN_EXTRACT','PASS','EXTRACT_RETURNED');
            const checked = inspect(results);
            trace('MAIN_EXTRACT',checked.status==='OK'?'PASS':checked.code==='EXTRACTION_EXCEPTION'?'ERROR_UNEXPECTED':'DENIED_POLICY',
                checked.status==='OK'?'EXTRACT_VALID':checked.code);
            return deliver(checked);
        } catch { return deliver(error('RESULT_INVALID')); }
        finally { release(); }
    }
    return Object.freeze({ dispatch, interrupt });
}

module.exports = Object.freeze({ createBootstrapCourier });
