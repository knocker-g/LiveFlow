(function(){"use strict";
const factories={
"src/bootstrap-contract.js":function(module,exports,require){
'use strict';

// Dormant private-side validation. This module grants no acquisition authority.
const FIELDS = Object.freeze([
    'clientName', 'clientVersion', 'hl', 'gl', 'visitorData', 'userInterfaceTheme',
    'timeZone', 'utcOffsetMinutes', 'platform', 'clientFormFactor', 'browserName',
    'browserVersion', 'osName', 'osVersion', 'screenDensityFloat',
    'screenHeightPoints', 'screenPixelDensity', 'screenWidthPoints'
]);
const MAIN_ERRORS = Object.freeze(['ABSENT_CONTEXT', 'INVALID_SOURCE', 'ACCESSOR_FORBIDDEN',
    'PROTOTYPE_EXHAUSTED', 'INVALID_CONTEXT', 'INVALID_CONTINUATION', 'INVALID_TARGET',
    'INVALID_MODE', 'INVALID_STRING', 'PRECHECK_LIMIT', 'EXTRACTION_EXCEPTION']);
const ERRORS = Object.freeze({ MAIN: MAIN_ERRORS,
    COORDINATOR: ['PERMIT_DENIED', 'DOCUMENT_UNAVAILABLE', 'INJECTION_FAILED', 'RESULT_INVALID', 'RESULT_ROUTE_MISMATCH'],
    OWNER: ['INVALID_RESULT', 'FIELD_TYPE_INVALID', 'INVALID_STRING', 'FIELD_LIMIT',
        'CONTEXT_LIMIT', 'DTO_LIMIT', 'CURRENTNESS_INVALID', 'DEADLINE_EXPIRED', 'DELIVERY_LOST'] });
const LIMITS = Object.freeze({ ordinary: 1024, visitorData: 8192, continuation: 32768,
    targetId: 1024, context: 24576, envelope: 65536 });

function utf8Bytes(value) {
    if (typeof value !== 'string') return null;
    let bytes = 0;
    for (let i = 0; i < value.length; i++) {
        const c = value.charCodeAt(i);
        if (c >= 0xd800 && c <= 0xdbff) {
            const next = value.charCodeAt(++i);
            if (!(next >= 0xdc00 && next <= 0xdfff)) return null;
            bytes += 4;
        } else if (c >= 0xdc00 && c <= 0xdfff) return null;
        else bytes += c < 0x80 ? 1 : c < 0x800 ? 2 : 3;
    }
    return bytes;
}

function fail(code) { throw code; }
function record(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail('INVALID_RESULT');
    return value;
}
function data(value, key) {
    const d = Object.getOwnPropertyDescriptor(record(value), key);
    if (!d || !Object.hasOwn(d, 'value')) fail('INVALID_RESULT');
    return d.value;
}
function exact(value, keys) {
    record(value);
    const actual = Reflect.ownKeys(value);
    if (actual.length !== keys.length || actual.some(key => !keys.includes(key))) fail('INVALID_RESULT');
    for (const key of keys) data(value, key);
}
function string(value, cap, nonempty = false) {
    const n = utf8Bytes(value);
    if (n === null) fail('INVALID_STRING');
    if (nonempty && !value.length) fail('INVALID_RESULT');
    if (n > cap) fail('FIELD_LIMIT');
    return value;
}
function field(key, value) {
    if (typeof value === 'string') {
        if (!value.length) fail('FIELD_TYPE_INVALID');
        if (['utcOffsetMinutes', 'screenDensityFloat', 'screenHeightPoints', 'screenPixelDensity', 'screenWidthPoints'].includes(key)) fail('FIELD_TYPE_INVALID');
        return string(value, key === 'visitorData' ? LIMITS.visitorData : LIMITS.ordinary);
    }
    const integer = key === 'clientName' || key === 'utcOffsetMinutes' || key === 'screenHeightPoints' || key === 'screenWidthPoints';
    const density = key === 'screenDensityFloat' || key === 'screenPixelDensity';
    if (typeof value !== 'number' || !(integer ? Number.isSafeInteger(value) : density && Number.isFinite(value)) ||
        (key !== 'clientName' && key !== 'utcOffsetMinutes' && value < 0)) fail('FIELD_TYPE_INVALID');
    return value;
}
function contextProjection(value) {
    exact(value, ['client']);
    const client = data(value, 'client');
    record(client);
    const keys = Reflect.ownKeys(client);
    if (!keys.length || keys.some(key => !FIELDS.includes(key))) fail('INVALID_RESULT');
    const result = { client: Object.create(null) };
    for (const key of FIELDS) if (keys.includes(key)) result.client[key] = field(key, data(client, key));
    if (utf8Bytes(JSON.stringify(result)) > LIMITS.context) fail('CONTEXT_LIMIT');
    return result;
}
function success(value) {
    exact(value, ['status', 'source', 'targetId', 'mode', 'continuation', 'context']);
    const status = data(value, 'status'), source = data(value, 'source'), mode = data(value, 'mode');
    if (status !== 'OK' || !['C1', 'C2', 'C3'].includes(source) || !['live', 'replay'].includes(mode)) fail('INVALID_RESULT');
    return { status: 'OK', source,
        targetId: string(data(value, 'targetId'), LIMITS.targetId, true), mode,
        continuation: string(data(value, 'continuation'), LIMITS.continuation, true),
        context: contextProjection(data(value, 'context')) };
}
function attempt(project) {
    try { return { valid: true, value: project() }; }
    catch (code) { return { valid: false, code: ERRORS.OWNER.includes(code) ? code : 'INVALID_RESULT' }; }
}
function validateMainResult(value, diagnosticCodes) {
    // `valid` means schema/budget validity only, including well-shaped ERRORs.
    // It is not source authentication, currentness, a permit or admission.
    return attempt(() => {
        if (data(value, 'status') === 'OK') return success(value);
        exact(value, ['status', 'code']);
        const status = data(value, 'status'), code = data(value, 'code');
        if (status !== 'ERROR' || (!MAIN_ERRORS.includes(code) && !diagnosticCodes?.includes(code))) fail('INVALID_RESULT');
        return { status: 'ERROR', code };
    });
}
function validateEnvelope(value, diagnosticTrace = undefined) {
    // Actual private sender/route equality, deadline and terminal CAS belong to
    // the future owner. A schema-valid OWNER tag is not courier authorization.
    return attempt(() => {
        exact(value, ['version', 'operationId', 'route', 'result']);
        const operationId = data(value, 'operationId');
        if (data(value, 'version') !== 1 || typeof operationId !== 'string' || !/^[0-9a-f]{32}$/.test(operationId)) fail('INVALID_RESULT');
        const route = data(value, 'route');
        exact(route, ['tabId', 'frameId', 'documentId']);
        const tabId = data(route, 'tabId'), documentId = data(route, 'documentId');
        // Optional private per-call numeric scratch cell; never an admission input.
        // Keep the original upfront tab/document reads and operand short-circuit.
        if (!Number.isSafeInteger(tabId) || tabId < 0) {
            try { if (diagnosticTrace) diagnosticTrace[0] = 1; } catch (_) { /* Evidence only. */ }
            fail('INVALID_RESULT');
        }
        if (data(route, 'frameId') !== 0) {
            try { if (diagnosticTrace) diagnosticTrace[0] = 2; } catch (_) { /* Evidence only. */ }
            fail('INVALID_RESULT');
        }
        if (typeof documentId !== 'string') {
            try { if (diagnosticTrace) {
                diagnosticTrace[0] = 3;
                diagnosticTrace[1] = documentId === undefined ? 1 : documentId === null ? 2 : 3;
            } } catch (_) { /* Evidence only. */ }
            fail('INVALID_RESULT');
        }
        if (!(/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(documentId) ||
            (/^[0-9A-Fa-f]{32}$/.test(documentId) && !/^0{32}$/.test(documentId)))) {
            try { if (diagnosticTrace) { diagnosticTrace[0] = 3; diagnosticTrace[1] = 4; } } catch (_) { /* Evidence only. */ }
            fail('INVALID_RESULT');
        }
        const raw = data(value, 'result');
        let result;
        if (data(raw, 'status') === 'OK') result = success(raw);
        else {
            exact(raw, ['status', 'stage', 'code']);
            const stage = data(raw, 'stage'), code = data(raw, 'code');
            if (data(raw, 'status') !== 'ERROR' || typeof stage !== 'string' || typeof code !== 'string' ||
                !Object.hasOwn(ERRORS, stage) || !ERRORS[stage].includes(code)) fail('INVALID_RESULT');
            result = { status: 'ERROR', stage, code };
        }
        const projected = { version: 1, operationId, route: { tabId, frameId: 0, documentId }, result };
        if (utf8Bytes(JSON.stringify(projected)) > LIMITS.envelope) fail('DTO_LIMIT');
        return projected;
    });
}

module.exports = Object.freeze({ FIELDS, MAIN_ERRORS, LIMITS, utf8Bytes, validateMainResult, validateEnvelope });

},
"src/bootstrap-coordinator.js":function(module,exports,require){
'use strict';

const extractBootstrap = require('./bootstrap-extractor.js');
const { validateMainResult, validateEnvelope } = require('./bootstrap-contract.js');

// Dormant private-channel adapter, not a runtime listener or acquisition owner.
// consumePermit is a private harness port until M2 supplies the real owner.
// Only true/false recognizes the original operation (grant/denial). Anything
// else, including a lost reply, is unrecognized: no reflected application DTO.
// A valid route/schema or operationId is correlation, never READ authority.
function createBootstrapCourier({ scripting, extensionId, channel, operationId, consumePermit, nativeMode, trace = () => {} }) {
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
    const diagnosticCodes = Object.freeze(["IS_FIRST_CONTINUATION_MISSING","IS_VIDEO_ENDPOINT_MISSING","IS_WATCH_ENDPOINT_MISSING","IS_VIDEO_ID_MISSING","IS_CONTENTS_MISSING","IS_WATCH_NEXT_MISSING","IS_CONVERSATION_BAR_MISSING","IS_CHAT_RENDERER_MISSING","IS_CONTINUATIONS_MISSING","IS_RELOAD_SEED_MISSING","IS_CONTINUATION_MISSING","IS_LOOKUP_NON_OBJECT","IS_CONTEXT_SELECTION_STATE","IS_YTCFG_NOT_OBJECT","IS_YTCFG_DATA_NOT_OBJECT","IS_WATCH_ROOT_ABSENT","IS_WATCH_ROOT_WRONG_DOCUMENT","IS_WATCH_ROOT_DISCONNECTED","IS_WATCH_DATA_MISSING","IS_MODE_MISSING","IS_DOCUMENT_CHANGED","IS_WATCH_ROOT_CHANGED","IS_WATCH_ROOT_OWNER_CHANGED","IS_WATCH_ROOT_DETACHED"]);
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
        if (checked.value.status === 'ERROR' && diagnosticCodes.includes(checked.value.code)) {
            trace('MAIN_EXTRACT', 'DENIED_POLICY', checked.value.code);
            return {status: 'ERROR', stage: 'MAIN', code: 'INVALID_SOURCE'};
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

},
"src/bootstrap-extractor.js":function(module,exports,require){
'use strict';

(function () {
// Dormant, fixed MAIN function. Self-contained for later packaged injection.
// MAIN is hostile: descriptor/prototype traps and replaced intrinsics can run code.
function extractBootstrap(nativeMode) {
    const fields = ['clientName', 'clientVersion', 'hl', 'gl', 'visitorData', 'userInterfaceTheme',
        'timeZone', 'utcOffsetMinutes', 'platform', 'clientFormFactor', 'browserName',
        'browserVersion', 'osName', 'osVersion', 'screenDensityFloat',
        'screenHeightPoints', 'screenPixelDensity', 'screenWidthPoints'];
    const stop = code => { throw code; };
    const object = value => value !== null && typeof value === 'object';
    function lookup(value, key, max = 2, watchData = false, initialC1 = false) {
        if (!object(value)) stop('IS_LOOKUP_NON_OBJECT');
        let node = value;
        for (let depth = 0; depth <= max; depth++) {
            const d = Object.getOwnPropertyDescriptor(node, key);
            if (d) {
                if (Object.prototype.hasOwnProperty.call(d, 'value')) return initialC1 ? { state: 'FOUND', value: d.value } : { present: true, value: d.value };
                if (watchData && depth === 1 && typeof d.get === 'function') return { present: true, value: d.get.call(value) };
                stop('ACCESSOR_FORBIDDEN');
            }
            node = Object.getPrototypeOf(node);
            if (node === null) return initialC1 ? { state: 'ABSENT' } : { present: false };
        }
        // Approved H3/H5 exception: only the first optional C1 selection may
        // advance on normal bound completion. Exceptions still propagate.
        if (initialC1) return { state: 'C1_BOUNDED_UNRESOLVED' };
        stop('PROTOTYPE_EXHAUSTED');
    }
    function required(value, key, missingReason) {
        const result = lookup(value, key);
        if (!result.present) stop(missingReason);
        return result.value;
    }
    function text(value, cap, code, nonempty = false) {
        if (typeof value !== 'string' || (nonempty && !value.length)) stop(code);
        if (value.length > cap) stop('PRECHECK_LIMIT');
        // Fixed code-unit walk, no page TextEncoder or source serialization.
        let bytes = 0;
        for (let i = 0; i < value.length; i++) {
            const c = value.charCodeAt(i);
            if (c >= 0xd800 && c <= 0xdbff) {
                const next = value.charCodeAt(++i);
                if (!(next >= 0xdc00 && next <= 0xdfff)) stop('INVALID_STRING');
                bytes += 4;
            } else if (c >= 0xdc00 && c <= 0xdfff) stop('INVALID_STRING');
            else bytes += c < 128 ? 1 : c < 2048 ? 2 : 3;
        }
        if (bytes > cap) stop('PRECHECK_LIMIT');
        return value;
    }
    function leaf(key, value) {
        if (value === null || value === undefined || value === '') return { keep: false };
        const integer = key === 'clientName' || key === 'utcOffsetMinutes' || key === 'screenHeightPoints' || key === 'screenWidthPoints';
        const density = key === 'screenDensityFloat' || key === 'screenPixelDensity';
        if (typeof value === 'string' && (!integer || key === 'clientName') && !density) {
            return { keep: true, value: text(value, key === 'visitorData' ? 8192 : 1024, 'INVALID_CONTEXT') };
        }
        if (typeof value !== 'number' || !(integer ? Number.isSafeInteger(value) : density && Number.isFinite(value)) ||
            (key !== 'clientName' && key !== 'utcOffsetMinutes' && value < 0)) stop('INVALID_CONTEXT');
        return { keep: true, value };
    }
    function project(source, scalar = false) {
        if (!object(source)) stop('INVALID_CONTEXT');
        let selected = source;
        if (!scalar) {
            const client = lookup(source, 'client');
            if (client.present && object(client.value)) selected = client.value;
        }
        const client = Object.create(null);
        let count = 0, present = 0;
        const scalarKeys = ['INNERTUBE_CONTEXT_CLIENT_NAME', 'INNERTUBE_CONTEXT_CLIENT_VERSION', 'HL', 'GL', 'VISITOR_DATA'];
        const length = scalar ? 5 : fields.length;
        for (let i = 0; i < length; i++) {
            const d = lookup(selected, scalar ? scalarKeys[i] : fields[i]);
            if (!d.present) continue;
            present++;
            const result = leaf(fields[i], d.value);
            if (result.keep) { client[fields[i]] = result.value; count++; }
        }
        if (!count) {
            if (scalar && !present) return null;
            stop('INVALID_CONTEXT');
        }
        const context = Object.create(null);
        context.client = client;
        return context;
    }
    function selectContext() {
        const c1 = lookup(window, 'INNERTUBE_CONTEXT', 2, false, true);
        if (c1.state === 'FOUND') return { source: 'C1', context: project(c1.value) };
        if (c1.state !== 'ABSENT' && c1.state !== 'C1_BOUNDED_UNRESOLVED') stop('IS_CONTEXT_SELECTION_STATE');
        const ytcfg = lookup(window, 'ytcfg');
        if (!ytcfg.present) stop('ABSENT_CONTEXT');
        if (!object(ytcfg.value)) stop('IS_YTCFG_NOT_OBJECT');
        const data = lookup(ytcfg.value, 'data_');
        if (!data.present) stop('ABSENT_CONTEXT');
        if (!object(data.value)) stop('IS_YTCFG_DATA_NOT_OBJECT');
        const c2 = lookup(data.value, 'INNERTUBE_CONTEXT');
        if (c2.present) return { source: 'C2', context: project(c2.value) };
        const c3 = project(data.value, true);
        if (!c3) stop('ABSENT_CONTEXT');
        return { source: 'C3', context: c3 };
    }
    function sampleLivePlayer(root, watch, target) {
    function own(receiver, key) {
        const property = Object.getOwnPropertyDescriptor(receiver, key);
        if (property && !Object.prototype.hasOwnProperty.call(property, 'value')) throw 'IS_MODE_MISSING';
        return property;
    }
    function child(receiver, key) {
        const value = own(receiver, key)?.value;
        if (value === null || typeof value !== 'object' || Array.isArray(value)) throw 'IS_MODE_MISSING';
        return value;
    }
    function optional(receiver, key, expected) {
        const property = own(receiver, key);
        if (property && property.value !== expected) throw 'IS_MODE_MISSING';
        return !!property;
    }

    const internal = child(root, '__data');
    const player = child(internal, 'playerData');
    const details = child(player, 'videoDetails');
    const microformat = child(player, 'microformat');
    const format = child(microformat, 'playerMicroformatRenderer');
    const broadcast = child(format, 'liveBroadcastDetails');
    if (own(details, 'videoId')?.value !== target ||
        own(details, 'isLive')?.value !== true ||
        own(broadcast, 'isLiveNow')?.value !== true) throw 'IS_MODE_MISSING';
    const upcoming = optional(details, 'isUpcoming', false);
    const dvr = optional(details, 'isPostLiveDvr', false);
    const liveContent = optional(details, 'isLiveContent', true);

    // The existing root.data lookup can use the one permitted inherited
    // getter. Compare an own descriptor when available, without calling that
    // getter a second time or treating an unavailable reference as verified.
    const data = own(root, 'data');
    if (data && data.value !== watch) throw 'IS_WATCH_ROOT_CHANGED';
    return [internal, player, details, microformat, format, broadcast, upcoming, dvr, liveContent, !!data];
}
    try {
        const currentDocument = document;
        const root = currentDocument.querySelector('ytd-watch-flexy');
        if (!root) stop('IS_WATCH_ROOT_ABSENT');
        if (root.ownerDocument !== currentDocument) stop('IS_WATCH_ROOT_WRONG_DOCUMENT');
        if (!root.isConnected) stop('IS_WATCH_ROOT_DISCONNECTED');
        const snapshot = lookup(root, 'data', 1, true);
        if (!snapshot.present) stop('IS_WATCH_DATA_MISSING');
        const watch = snapshot.value;
        const endpoint = required(required(watch, 'currentVideoEndpoint', 'IS_VIDEO_ENDPOINT_MISSING'), 'watchEndpoint', 'IS_WATCH_ENDPOINT_MISSING');
        const targetId = text(required(endpoint, 'videoId', 'IS_VIDEO_ID_MISSING'), 1024, 'INVALID_TARGET', true);
        const contents = required(required(watch, 'contents', 'IS_CONTENTS_MISSING'), 'twoColumnWatchNextResults', 'IS_WATCH_NEXT_MISSING');
        const renderer = required(required(contents, 'conversationBar', 'IS_CONVERSATION_BAR_MISSING'), 'liveChatRenderer', 'IS_CHAT_RENDERER_MISSING');
        // One original bounded descriptor walk. Only genuine absence can use
        // the original operation's private Native corroboration argument.
        const mode = lookup(renderer, 'isReplay');
        let livePlayer;
        if (!mode.present && nativeMode !== 'live' && nativeMode !== 'replay') {
            if (nativeMode !== undefined) stop('IS_MODE_MISSING');
            livePlayer = sampleLivePlayer(root, watch, targetId);
        }
        const replay = mode.present ? mode.value : nativeMode === 'replay';
        if (replay !== true && replay !== false) stop('INVALID_MODE');
        const continuations = required(renderer, 'continuations', 'IS_CONTINUATIONS_MISSING');
        const token = required(required(required(continuations, '0', 'IS_FIRST_CONTINUATION_MISSING'), 'reloadContinuationData', 'IS_RELOAD_SEED_MISSING'), 'continuation', 'IS_CONTINUATION_MISSING');
        const continuation = text(token, 32768, 'INVALID_CONTINUATION', true);
        const chosen = selectContext();
        if (livePlayer) {
            const currentEndpoint = required(required(watch, 'currentVideoEndpoint', 'IS_VIDEO_ENDPOINT_MISSING'), 'watchEndpoint', 'IS_WATCH_ENDPOINT_MISSING');
            const currentTarget = text(required(currentEndpoint, 'videoId', 'IS_VIDEO_ID_MISSING'), 1024, 'INVALID_TARGET', true);
            if (currentTarget !== targetId) stop('IS_WATCH_ROOT_CHANGED');
            const current = sampleLivePlayer(root, watch, targetId);
            for (let i = 0; i < livePlayer.length; i++) {
                if (livePlayer[i] !== current[i]) stop('IS_WATCH_ROOT_CHANGED');
            }
        }
        if (document !== currentDocument) stop('IS_DOCUMENT_CHANGED');
        if (currentDocument.querySelector('ytd-watch-flexy') !== root) stop('IS_WATCH_ROOT_CHANGED');
        if (root.ownerDocument !== currentDocument) stop('IS_WATCH_ROOT_OWNER_CHANGED');
        if (!root.isConnected) stop('IS_WATCH_ROOT_DETACHED');
        const result = Object.create(null);
        result.status = 'OK'; result.source = chosen.source; result.targetId = targetId;
        result.mode = replay ? 'replay' : 'live'; result.continuation = continuation; result.context = chosen.context;
        return result;
    } catch (code) {
        const codes = [...["IS_FIRST_CONTINUATION_MISSING","IS_VIDEO_ENDPOINT_MISSING","IS_WATCH_ENDPOINT_MISSING","IS_VIDEO_ID_MISSING","IS_CONTENTS_MISSING","IS_WATCH_NEXT_MISSING","IS_CONVERSATION_BAR_MISSING","IS_CHAT_RENDERER_MISSING","IS_CONTINUATIONS_MISSING","IS_RELOAD_SEED_MISSING","IS_CONTINUATION_MISSING","IS_LOOKUP_NON_OBJECT","IS_CONTEXT_SELECTION_STATE","IS_YTCFG_NOT_OBJECT","IS_YTCFG_DATA_NOT_OBJECT","IS_WATCH_ROOT_ABSENT","IS_WATCH_ROOT_WRONG_DOCUMENT","IS_WATCH_ROOT_DISCONNECTED","IS_WATCH_DATA_MISSING","IS_MODE_MISSING","IS_DOCUMENT_CHANGED","IS_WATCH_ROOT_CHANGED","IS_WATCH_ROOT_OWNER_CHANGED","IS_WATCH_ROOT_DETACHED"], 'ABSENT_CONTEXT', 'INVALID_SOURCE', 'ACCESSOR_FORBIDDEN', 'PROTOTYPE_EXHAUSTED',
            'INVALID_CONTEXT', 'INVALID_CONTINUATION', 'INVALID_TARGET', 'INVALID_MODE',
            'INVALID_STRING', 'PRECHECK_LIMIT', 'EXTRACTION_EXCEPTION'];
        const result = Object.create(null);
        result.status = 'ERROR';
        result.code = typeof code === 'string' && codes.includes(code) ? code : 'EXTRACTION_EXCEPTION';
        return result;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = extractBootstrap;
})();

},
"src/d1-console.js":function(module,exports,require){
'use strict';

const stages = new Set(('CONTENT_START WORKER_START PORT_CONNECT ROUTE_VALIDATE GENERATION BOOTSTRAP ' +
    'OWNER_ADMISSION BODY_GUARD ACCOUNTING READ_DISPATCH RESPONSE_ACCEPT RENDERER_HANDOFF ' +
    'WATCH_CANDIDATES PLAYER_CANDIDATES SOURCE_READY SOURCE_ESTABLISH D_DATA D_RESULT DATA_STORE MAIN_EXTRACT READ_BEGIN READ_SETTLEMENT UI BAR ANIMATION').split(' '));
const levels = Object.freeze({
    STARTED: 'info', PASS: 'info', WAIT_EXPECTED: 'info',
    DENIED_POLICY: 'warn', ERROR_UNEXPECTED: 'error', UNKNOWN: 'warn'
});
const reasons = new Set((
    'DATA_REQUEST_PENDING DATA_SCHEMA_INVALID NONE STARTUP_EXCEPTION RESPONSE_POLICY_UNQUALIFIED MANIFEST_DENIED WORKER_API_UNAVAILABLE ' +
    'PORT_CONNECT_EXCEPTION PORT_DISCONNECTED CHANNEL_UNAVAILABLE SENDER_DENIED ROUTE_MISMATCH ' +
    'DATA_ROUTE_MISMATCH DATA_UNAVAILABLE DATA_REQUEST_DENIED DATA_SEND_EXCEPTION DATA_REPLY_EXCEPTION ' +
    'NONWATCH WAIT WAIT_L1 WAIT_LOCAL_TRANSPORT SOURCE_OBSERVATION_UNKNOWN WATCH_NOT_UNIQUE PLAYER_NOT_UNIQUE VIDEO_NOT_UNIQUE ' +
    'OWNERSHIP MINIPLAYER ATTEMPT_SPENT_DENY STALE_DENY MODE_NOT_LIVE ' +
    'SOURCE_ESTABLISHMENT_DENIED ADMISSION_DENIED UNKNOWN_DENY INVALID_SOURCE ACCESSOR_FORBIDDEN ' +
    'PROTOTYPE_EXHAUSTED INVALID_CONTEXT INVALID_CONTINUATION INVALID_TARGET INVALID_MODE ' +
    'INVALID_STRING PRECHECK_LIMIT EXTRACTION_EXCEPTION ABSENT_CONTEXT INJECTION_FAILED RESULT_INVALID ' +
    'RESULT_ROUTE_MISMATCH PERMIT_DENIED DROPPED INTERRUPTED IGNORED DATA_RESERVE_EXCEPTION ' +
    'ALREADY_SPENT NO_DEBIT ACCOUNT_EXCEPTION ACCOUNT_SCHEMA_DENIED ACCOUNT_SEND_EXCEPTION ' +
    'ASSEMBLY_EXCEPTION TICKET_DENIED SCOPE_CONSTRUCTION_DENIED OWNER_CONSTRUCTION_DENIED OWNER_CONSTRUCTION_EXCEPTION BOOTSTRAP_INVALID DELIVERY_LOST DOCUMENT_UNAVAILABLE ' +
    'FIXED_READ_ONLY BODY_INVALID REQUEST_POLICY_UNQUALIFIED POLICY SCHEMA CONTEXT SCALAR CONTINUATION ' +
    'OFFSET SERIALIZATION CONTEXT_SIZE BODY_SIZE DISPATCH_COMMIT_UNKNOWN FETCH_FAILED ' +
    'HTTP_ERROR ERROR_BODY_CANCELLATION_UNKNOWN RESPONSE_BODY_LIMIT BODY_ABORTED BODY_STREAM_UNAVAILABLE ' +
    'BODY_PROTOCOL BODY_CHUNK_INVALID INVALID_UTF8 INVALID_JSON RESPONSE_BODY_INVALID ' +
    'RESPONSE_CONTINUATION_UNKNOWN SETTLEMENT_UNKNOWN INVALID_RESPONSE CURSOR_REPEATED ' +
    'READ_INVALIDATED CURRENTNESS_INVALID CLOCK_INVALID DEADLINE_EXPIRED TIMER_FAILED CURSOR_UNAVAILABLE ' +
    'MEDIA_UNAVAILABLE CURSOR_SPENT_HIDDEN INVALID_REQUEST READ_FAILED HANDOFF_EXCEPTION ' +
    'ZERO ONE MULTIPLE_SAME_DOCUMENT_CONNECTED IS_FIRST_CONTINUATION_MISSING IS_VIDEO_ENDPOINT_MISSING IS_WATCH_ENDPOINT_MISSING IS_VIDEO_ID_MISSING IS_CONTENTS_MISSING IS_WATCH_NEXT_MISSING IS_CONVERSATION_BAR_MISSING IS_CHAT_RENDERER_MISSING IS_CONTINUATIONS_MISSING IS_RELOAD_SEED_MISSING IS_CONTINUATION_MISSING IS_LOOKUP_NON_OBJECT IS_CONTEXT_SELECTION_STATE IS_YTCFG_NOT_OBJECT IS_YTCFG_DATA_NOT_OBJECT IS_WATCH_ROOT_ABSENT IS_WATCH_ROOT_WRONG_DOCUMENT IS_WATCH_ROOT_DISCONNECTED IS_WATCH_DATA_MISSING IS_MODE_MISSING IS_DOCUMENT_CHANGED IS_WATCH_ROOT_CHANGED IS_WATCH_ROOT_OWNER_CHANGED IS_WATCH_ROOT_DETACHED EXTRACT_RESULT_ABSENT DATA_TARGET_MISMATCH ENTRY_SETUP_FAILED AD_WAIT MEDIA_NOT_READY MEDIA_READY WATCH_NOT_MOUNTED PLAYER_NOT_MOUNTED SOURCE_NOT_READY SOURCE_NOT_ESTABLISHED BEFORE_DATA_NOT_READY ATTEMPT_ALREADY_USED ATTEMPT_RESERVED DATA_PREPARE DATA_PREPARE_FAILED DATA_SENT DATA_RECEIVED DATA_PORT_CLOSED DATA_ID_REUSED DATA_ROUTE_VERIFIED DATA_COMMITTED STORE_OPEN_FAILED STORE_TRANSACTION_FAILED STORE_DURABILITY_UNAVAILABLE STORE_ROUTE_INVALID STORE_METADATA_INVALID STORE_DUPLICATE DATA_RECORD_ABSENT DATA_RECORD_MISMATCH EXTRACT_REQUESTED EXTRACT_RETURNED EXTRACT_VALID RESULT_GENERATED RESULT_NULL RESULT_SENT RESULT_SEND_FAILED RESULT_RECEIVED RESULT_VALID RESULT_SCHEMA_INVALID RESULT_ORPHAN RESULT_DISCONNECTED DATA_UNUSABLE DOCUMENT_CHANGED WATCH_CHANGED PLAYER_CHANGED VIDEO_CHANGED TARGET_CHANGED SOURCE_NO_LONGER_READY BEGIN_COMMITTED BEGIN_NOT_REACHED BEGIN_RESULT_UNKNOWN POST_BEGIN_UNKNOWN SHELL_START SHELL_RETURNED BAR_MEDIA_UNAVAILABLE BAR_WATCH_MISMATCH BAR_PLACEMENT_UNAVAILABLE BAR_INSERT_REQUESTED BAR_ATTACHED ANIMATE_REQUESTED'
).split(' '));

function createD1Console(realm, actor) {
    const ordinals = new WeakMap(), lastReadiness = new WeakMap();
    let nextOrdinal = 0;
    const unscoped = new Set(), scopes = new WeakMap();
    return function report(stage, result, reason = 'NONE', scope) {
        try {
            if (!stages.has(stage) || !Object.hasOwn(levels, result) || !reasons.has(reason)) return;
            let seen = unscoped;
            if (scope && typeof scope === 'object') {
                seen = scopes.get(scope);
                if (!seen) scopes.set(scope, seen = new Set());
            }
            const key = stage + '/' + result + '/' + reason;
            if (stage==='SOURCE_READY' && scope && typeof scope==='object') {
                if(lastReadiness.get(scope)===key)return;
                lastReadiness.set(scope,key);
            } else {
                if (seen.has(key)) return;
                seen.add(key);
            }
            const sink = realm.console;
            let ordinal='UNKNOWN';
            if(scope&&typeof scope==='object'){
                if(!ordinals.has(scope))ordinals.set(scope,++nextOrdinal);
                ordinal=ordinals.get(scope);
            }
            sink?.[levels[result]]?.('LF_D1', actor, stage, result, reason, ordinal, 'CROSS_CONTEXT_UNKNOWN');
        } catch { /* The observer has no effect on the state machine. */ }
    };
}
module.exports = Object.freeze({ createD1Console });

},
"src/dev-b-authority.js":function(module,exports,require){
'use strict';
// Isolated DEV admission domain. Never imports/recognizes Native admission samples.
// Sender transport and DATA receipts are separate from PAGE_OBSERVED video semantics.
const {captureNativeAccess}=require('./native-facts.js');
const {validateEnvelope}=require('./bootstrap-contract.js');
const {createBootstrapCourier}=require('./bootstrap-coordinator.js');
// Same strict URL predicate as production-content.js:22; not an authority oracle.
function targetFromURL(raw){try{const u=new URL(raw);if(u.protocol!=='https:'||!['www.youtube.com','youtube.com'].includes(u.hostname)||u.port||u.username||u.password)return null;if(u.pathname==='/watch'){const v=u.searchParams.getAll('v');return v.length===1&&v[0]?v[0]:null;}const m=/^\/live\/([^/]+)$/.exec(u.pathname);return m?decodeURIComponent(m[1]):null;}catch{return null;}}
const candidates=new WeakMap(),tickets=new WeakMap(),samples=new WeakMap(),dataReceipts=new WeakMap();
const installedWorkers=new WeakSet(),contentChannels=new WeakMap();
let generation=0;
function inspectSender(sender,extensionId){
 try{const route={tabId:sender.tab.id,frameId:sender.frameId,documentId:sender.documentId};
  const u=new URL(sender.url);if(sender.id!==extensionId||route.frameId!==0||u.protocol!=='https:'||!['www.youtube.com','youtube.com'].includes(u.hostname)||u.port||u.username||u.password)return null;
  const c=validateEnvelope({version:1,operationId:'0'.repeat(32),route,result:{status:'ERROR',stage:'COORDINATOR',code:'PERMIT_DENIED'}});
  return c.valid?Object.freeze(c.value.route):null;
 }catch{return null;}
}
function observe(realm,route,snapshot){
 let reason='SOURCE_OBSERVATION_UNKNOWN';
 try{const n=captureNativeAccess(realm),d=realm.document,targetId=targetFromURL(n.url(d));if(snapshot)snapshot.target=targetId; if(!targetId)return {state:'NONWATCH'};
  function one(receiver,selector,top=false){
   const list=top?n.queryDocument(receiver,selector):n.query(receiver,selector);
   const count=n.length(list), isVideo=selector.startsWith('video');
   if(snapshot&&!isVideo){
    // Native queries synchronously enumerate descendants of the Document or its
    // just-selected Watch. Multiple matches are connected to this Document at query time.
    snapshot[top?'watch':'player']=count===0?'ZERO':count===1?'ONE':'MULTIPLE_SAME_DOCUMENT_CONNECTED';
   }
   if(count!==1){reason=top?'WATCH_NOT_UNIQUE':isVideo?'VIDEO_NOT_UNIQUE':'PLAYER_NOT_UNIQUE';throw Error('AMBIGUOUS');}
   return n.item(list,0);
  }
  const watch=one(d,'ytd-watch-flexy',true),player=one(watch,'#movie_player, .html5-video-player'),video=one(player,'video.html5-main-video, video');
  for(const [x,parent]of [[watch,d],[player,watch],[video,player]])if(n.connected(x)!==true||n.ownerDocument(x)!==d||!n.contains(parent,x)){reason='OWNERSHIP';throw Error('OWNERSHIP');}
  if(n.closest(player,'ytd-miniplayer')||n.closest(video,'ytd-miniplayer')){reason='MINIPLAYER';throw Error('MINIPLAYER');}
  const ad=n.hasClass(player,'ad-showing')||n.hasClass(player,'ad-interrupting'),ready=n.readyState(video)>=2&&!n.ended(video);
  if(snapshot)snapshot.readiness=ad?'AD_WAIT':!ready?'MEDIA_NOT_READY':'MEDIA_READY';
  const value={document:d,watch,player,video,targetId,route,native:n,visible:!n.hidden(d),ready,adActive:ad,seeking:n.seeking(video),paused:n.paused(video),position:n.position(video),rate:n.rate(video)};
  return {state:ad||!ready?'WAIT':'READY',value};
 }catch{return {state:'UNKNOWN',reason};}
}
function admit({realm,route,result,operationId,previous=null,coordinator=null,receipt=null}){
 const data=dataReceipts.get(result);if(!data||data.operationId!==operationId||!['tabId','frameId','documentId'].every(k=>data.route[k]===route[k]))return null;
 if(previous){const old=candidates.get(previous),proof=coordinator?.recognize(receipt);if(!old||old.live||proof?.identity?.document!==old.document||proof.identity.owner!==old.owner)return null;}
 const s=observe(realm,route);if(s.state!=='READY'||result?.status!=='OK'||result.targetId!==s.value.targetId||result.mode!=='live')return null;
 const c=Object.freeze({}),v={...s.value,realm,result:Object.freeze(result),operationId,epoch:++generation,live:true,owner:null,claimed:false};
 v.adapter=Object.freeze({readFacts(){const x=sample(c);return x;}});candidates.set(c,v);return c;
}
function current(c){const v=candidates.get(c);if(!v||!v.live||v.realm.document!==v.document)return false;const s=observe(v.realm,v.route);return ['READY','WAIT'].includes(s.state)&&['document','watch','player','video','targetId'].every(k=>s.value[k]===v[k]);}
function sample(c){const v=candidates.get(c);if(!v||!current(c))return null;const s=observe(v.realm,v.route);if(!['READY','WAIT'].includes(s.state))return null;const values={...s.value,mode:'live'};const facts=Object.fromEntries(Object.entries(values).filter(([k])=>!['native','route'].includes(k)).map(([k,value])=>[k,Object.freeze({state:'KNOWN',basis:k==='targetId'?'PAGE_OBSERVED':'ISOLATED_TOP_OBSERVATION',value})]));const x=Object.freeze({domain:'D_SECURE_UI_INDEPENDENT',facts:Object.freeze(facts)});samples.set(x,v.adapter);return x;}
function recognizeSample(adapter,x){return !!x&&samples.get(x)===adapter;}
function inspect(c){const v=candidates.get(c);return v&&current(c)?Object.freeze({document:v.document,route:v.route,targetId:v.targetId,mode:'live',operationId:v.operationId,adapter:v.adapter,epoch:v.epoch}):null;}
function mint(c){const v=candidates.get(c);if(!v||v.claimed||!current(c))return null;v.claimed=true;const t=Object.freeze({});tickets.set(t,{v,c,used:false});return t;}
function consume(t,config){const x=tickets.get(t);if(!x||x.used)return false;x.used=true;return current(x.c)&&config.document===x.v.document&&!config.nativeFacts&&['tabId','frameId','documentId'].every(k=>config.route?.[k]===x.v.route[k]);}
function ownerFacts(c,pending){const v=candidates.get(c),x=sample(c);if(!v||!x)throw Error('SOURCE_STALE');const f=Object.fromEntries(Object.entries(x.facts).map(([k,z])=>[k,z.value]));return {...f,lifecycle:v.epoch,revision:v.epoch,generation:v.epoch,currentTime:f.position,playbackRate:f.rate,owned:true,capability:true,clockCurrent:Number.isFinite(v.realm.performance.now()),schedulerPendingCount:pending()};}
function envelope(c,operationId){const v=candidates.get(c);if(!v||!current(c))return null;const {operationId:unused,...result}=v.result;return {version:1,operationId,route:v.route,result};}
function retire(c){const v=candidates.get(c);if(v)v.live=false;}
function bindOwner(c,owner){const v=candidates.get(c);if(!v||v.owner)return false;v.owner=owner;return true;}
function createDataOperation({api,channel,operationId,reserve,report=()=>{},scope={}}){
 const route=inspectSender(channel?.sender,api?.runtime?.id);if(!route||channel.name!=='lf-d-secure-data-v1'||!/^[a-f0-9]{32}$/.test(operationId))return null;
 let used=false,answer=null,sawEnvelope=false;
 report('D_DATA','PASS','DATA_ROUTE_VERIFIED',scope);
 const privateChannel={sender:channel.sender,onDisconnect:channel.onDisconnect,postMessage(packet){sawEnvelope=true;const c=validateEnvelope(packet);
  if(!c.valid||packet.operationId!==operationId||!['tabId','frameId','documentId'].every(k=>packet.route[k]===route[k])){report('BOOTSTRAP','DENIED_POLICY','DATA_ROUTE_MISMATCH',scope);return;}
  if(packet.result.status!=='OK'){const {code}=c.value.result;report('BOOTSTRAP',code==='INJECTION_FAILED'||code==='EXTRACTION_EXCEPTION'?'ERROR_UNEXPECTED':'DENIED_POLICY',code,scope);return;}
  report('BOOTSTRAP','PASS','NONE',scope);answer=Object.freeze(c.value.result);dataReceipts.set(answer,{operationId,route});}};
 const courier=createBootstrapCourier({scripting:api.scripting,extensionId:api.runtime.id,channel:privateChannel,operationId,trace:(stage,outcome,why)=>report(stage,outcome,why,scope),
  async consumePermit(){if(used)return false;used=true;try{const verdict=await reserve({kind:'DATA_ONLY',operationId,route},(stage,outcome,why)=>report(stage,outcome,why,scope));
   if(verdict!=='COMMITTED')report('ACCOUNTING',verdict==='UNKNOWN_DENY'?'UNKNOWN':'DENIED_POLICY',verdict,scope);
   if(verdict==='COMMITTED')report('DATA_STORE','PASS','DATA_COMMITTED',scope);
    return verdict==='COMMITTED';}catch{report('ACCOUNTING','ERROR_UNEXPECTED','DATA_RESERVE_EXCEPTION',scope);return false;}}});
 return Object.freeze({async run(){report('BOOTSTRAP','STARTED','NONE',scope);const outcome=await courier.dispatch();
  if(!sawEnvelope&&!answer)report('BOOTSTRAP','UNKNOWN',outcome.status,scope);return answer;},route});
}
function installDataWorker(api,reserve,accountingStore=null,wakeHost=null,report=()=>{}){
 if(installedWorkers.has(api))return false;installedWorkers.add(api);
 const ports=new Set();let wakeTimer=null,wakeAt=Infinity;
 async function planWake(){if(!wakeHost||!accountingStore?.nextWakeDelay)return;let delay;try{delay=await accountingStore.nextWakeDelay();}catch{return;}if(typeof delay!=='number'||!Number.isFinite(delay)||delay<0)return;const at=wakeHost.now()+delay;if(wakeTimer!==null&&wakeAt<=at)return;if(wakeTimer!==null)wakeHost.clear(wakeTimer);wakeAt=at;wakeTimer=wakeHost.set(()=>{wakeTimer=null;wakeAt=Infinity;for(const p of ports)try{p.postMessage({kind:'D_BUDGET_WAKE'});}catch{}},delay);}
 api.runtime.onConnect.addListener(port=>{
  if(port.name!=='lf-d-secure-data-v1')return;
  const route=inspectSender(port.sender,api.runtime.id);if(!route){report('ROUTE_VALIDATE','DENIED_POLICY','SENDER_DENIED');port.disconnect();return;}
  report('ROUTE_VALIDATE','PASS','NONE',port);
  ports.add(port);let closed=false,pending=false;const spent=new Set();port.onDisconnect.addListener(()=>{closed=true;ports.delete(port);});
  port.onMessage.addListener(async request=>{
   if(request?.kind==='D_ACCOUNT'){
    if(closed||!accountingStore||!Number.isSafeInteger(request.requestId)||request.requestId<1||
     !/^[a-f0-9]{32}$/.test(request.generation)||typeof request.operation!=='string'||!request.operation.length||request.operation.length>256||
     !['CLAIM','SETTLE','BEGIN','NO_EMISSION','UNKNOWN'].includes(request.action)||Reflect.ownKeys(request).some(k=>!['kind','requestId','generation','operation','action','delay'].includes(k))){report('ACCOUNTING','DENIED_POLICY','ACCOUNT_SCHEMA_DENIED',port);return;}
    let status='UNKNOWN_DENY';try{const bound=accountingStore.bound(route,request.generation);
     if(bound){const methods={CLAIM:()=>bound.claim({key:request.operation}),SETTLE:()=>bound.settle({key:request.operation,delay:request.delay}),BEGIN:()=>bound.beforeDispatch({key:request.operation}),NO_EMISSION:()=>bound.noEmission({key:request.operation}),UNKNOWN:()=>bound.unknown(request.operation)};status=await methods[request.action]();}
    }catch{report('ACCOUNTING','ERROR_UNEXPECTED','ACCOUNT_EXCEPTION',port);}
    if(status==='UNKNOWN_DENY'||status==='ALREADY_SPENT')report('ACCOUNTING',status==='UNKNOWN_DENY'?'UNKNOWN':'DENIED_POLICY',status,port);
    if(!closed)port.postMessage({kind:'D_ACCOUNT_RESULT',requestId:request.requestId,status});
    if(status==='NO_DEBIT'||status==='COMMITTED'&&['SETTLE','NO_EMISSION'].includes(request.action))void planWake().catch(()=>{});return;
   }
   if(closed||pending||!request||Reflect.ownKeys(request).length!==2||request.kind!=='D_DATA'||!/^[a-f0-9]{32}$/.test(request.operationId)||spent.has(request.operationId)){report('D_DATA','DENIED_POLICY',closed?'DATA_PORT_CLOSED':pending?'DATA_REQUEST_PENDING':spent.has(request?.operationId)?'DATA_ID_REUSED':'DATA_SCHEMA_INVALID');report('BOOTSTRAP','DENIED_POLICY','DATA_REQUEST_DENIED',port);return;}
   const operationId=request.operationId,scope={};spent.add(operationId);pending=true;
   report('D_DATA','STARTED','DATA_RECEIVED',scope);
   function reply(result){
    report('D_RESULT',result?'PASS':'UNKNOWN',result?'RESULT_GENERATED':'RESULT_NULL',scope);
    if(closed){report('D_RESULT','UNKNOWN','RESULT_DISCONNECTED',scope);return;}
    try{port.postMessage({kind:'D_RESULT',operationId,route,result});report('D_RESULT','PASS','RESULT_SENT',scope);}
    catch(error){report('D_RESULT','ERROR_UNEXPECTED','RESULT_SEND_FAILED',scope);throw error;}
   }
   try{const op=createDataOperation({api,channel:port,operationId,reserve,report,scope});
    if(!op)report('ROUTE_VALIDATE','DENIED_POLICY','SENDER_DENIED',scope);const result=op?await op.run():null;
    reply(result);
   }catch{report('BOOTSTRAP','ERROR_UNEXPECTED','DATA_REPLY_EXCEPTION',scope);if(!closed)reply(null);}finally{pending=false;}
  });
  port.postMessage({kind:'D_ROUTE',route});
 });return true;
}
function connectDataChannel(api,document,report=()=>{}){
 if(contentChannels.has(document))return contentChannels.get(document);
 const promise=new Promise(resolve=>{
  report('PORT_CONNECT','STARTED');
  let port;try{port=api.runtime.connect({name:'lf-d-secure-data-v1'});}catch(error){report('PORT_CONNECT','ERROR_UNEXPECTED','PORT_CONNECT_EXCEPTION');throw error;}
  const pending=new Map(),used=new Set(),accounts=new Map(),wakeListeners=new Set();let route=null,closed=false,accountSequence=0;
  function account(generation,action,operation,delay){if(closed||!route)return Promise.resolve('UNKNOWN_DENY');return new Promise(done=>{const requestId=++accountSequence;accounts.set(requestId,done);try{port.postMessage({kind:'D_ACCOUNT',requestId,generation,action,operation,...(action==='SETTLE'?{delay}:{})});}catch{report('ACCOUNTING','ERROR_UNEXPECTED','ACCOUNT_SEND_EXCEPTION');accounts.delete(requestId);done('UNKNOWN_DENY');}});}
  port.onDisconnect.addListener(()=>{report('PORT_CONNECT','UNKNOWN','PORT_DISCONNECTED');closed=true;for(const r of accounts.values())r('UNKNOWN_DENY');accounts.clear();for(const {done,scope} of pending.values()){report('D_RESULT','UNKNOWN','RESULT_DISCONNECTED',scope);done(null);}pending.clear();if(!route)resolve(null);});
  port.onMessage.addListener(packet=>{
   if(closed)return;
   if(packet?.kind==='D_BUDGET_WAKE'){if(route)for(const f of wakeListeners)try{f();}catch{}return;}
   if(packet?.kind==='D_ACCOUNT_RESULT'){const done=accounts.get(packet.requestId);if(done){accounts.delete(packet.requestId);done(['COMMITTED','NO_DEBIT','ALREADY_SPENT'].includes(packet.status)?packet.status:'UNKNOWN_DENY');}return;}
   if(!route){if(packet?.kind!=='D_ROUTE')return;const c=validateEnvelope({version:1,operationId:'0'.repeat(32),route:packet.route,result:{status:'ERROR',stage:'COORDINATOR',code:'PERMIT_DENIED'}});if(!c.valid||c.value.route.frameId!==0){report('ROUTE_VALIDATE','DENIED_POLICY','ROUTE_MISMATCH');port.disconnect();return;}route=Object.freeze(c.value.route);
    report('PORT_CONNECT','PASS');report('ROUTE_VALIDATE','PASS');
    resolve(Object.freeze({route,onWake(f){if(typeof f!=='function')return ()=>{};wakeListeners.add(f);return ()=>wakeListeners.delete(f);},bound(generation){return Object.freeze({claim:({key})=>account(generation,'CLAIM',key),settle:({key,delay})=>account(generation,'SETTLE',key,delay),beforeDispatch:({key})=>account(generation,'BEGIN',key),noEmission:({key})=>account(generation,'NO_EMISSION',key),unknown:key=>account(generation,'UNKNOWN',key)});},request(operationId,scope){report('D_DATA','STARTED','DATA_PREPARE',scope);if(closed||used.has(operationId)){report('D_DATA','DENIED_POLICY',closed?'DATA_PORT_CLOSED':'DATA_ID_REUSED',scope);return Promise.resolve(null);}used.add(operationId);return new Promise(done=>{pending.set(operationId,{done,scope});try{port.postMessage({kind:'D_DATA',operationId});report('D_DATA','PASS','DATA_SENT',scope);}catch{report('D_DATA','ERROR_UNEXPECTED','DATA_SEND_EXCEPTION',scope);pending.delete(operationId);done(null);}});}}));return;
   }
   if(packet?.kind!=='D_RESULT')return;
   const entry=pending.get(packet.operationId);if(!entry){report('D_RESULT','DENIED_POLICY','RESULT_ORPHAN');return;}
   const {done,scope}=entry;pending.delete(packet.operationId);report('D_RESULT','STARTED','RESULT_RECEIVED',scope);
   const c=validateEnvelope({version:1,operationId:packet.operationId,route:packet.route,result:packet.result});
   if(!c.valid||!['tabId','frameId','documentId'].every(k=>route[k]===c.value.route[k])||c.value.result.status!=='OK'){const why=packet.result===null?'RESULT_NULL':!c.valid?'RESULT_SCHEMA_INVALID':!['tabId','frameId','documentId'].every(k=>route[k]===c.value.route[k])?'RESULT_ROUTE_MISMATCH':c.value.result.code;
    report('D_RESULT',why==='RESULT_NULL'?'UNKNOWN':'DENIED_POLICY',why,scope);report('BOOTSTRAP','UNKNOWN','DATA_UNAVAILABLE',scope);done(null);return;}
   report('D_RESULT','PASS','RESULT_VALID',scope);
   const result=Object.freeze(c.value.result);dataReceipts.set(result,{operationId:packet.operationId,route});done(result);
  });
 });contentChannels.set(document,promise);return promise;
}
function installPersistentDataWorker(api,{indexedDB,workerGlobal=globalThis,report=()=>{}}){
 report('WORKER_START','STARTED');
 try{
 if(typeof workerGlobal.performance?.now!=='function'||typeof workerGlobal.crypto?.randomUUID!=='function'||typeof workerGlobal.setTimeout!=='function'||typeof workerGlobal.clearTimeout!=='function'||!indexedDB||typeof indexedDB.open!=='function'){report('WORKER_START','DENIED_POLICY','WORKER_API_UNAVAILABLE');return false;}
 // Capture trusted Worker intrinsics once, never Content/page or wall time.
 const now=workerGlobal.performance.now.bind(workerGlobal.performance),incarnation=workerGlobal.crypto.randomUUID();
 const store=require("./persistent-store.js").createPersistentStore({indexedDB,now,incarnation,report});
 const installed=installDataWorker(api,(request,trace)=>store.data(request,trace),store,{now,set:workerGlobal.setTimeout.bind(workerGlobal),clear:workerGlobal.clearTimeout.bind(workerGlobal)},report);
 if(installed)report('WORKER_START','PASS');return installed;
 }catch(error){report('WORKER_START','ERROR_UNEXPECTED','STARTUP_EXCEPTION');throw error;}
}
module.exports=Object.freeze({inspectSender,observe,admit,current,inspect,mint,consume,ownerFacts,recognizeSample,envelope,retire,bindOwner,createDataOperation,installDataWorker,installPersistentDataWorker,connectDataChannel});

},
"src/native-facts.js":function(module,exports,require){
'use strict';

(function () {
const nativeAdapters = new WeakMap();
const nativeSamples = new WeakMap();
// Construct only in the extension's ISOLATED realm. Never pass page constructors.
// Capture native prototype operations once; observed elements' own expandos and
// getters are never consulted. No runtime work occurs on module import.
function captureNativeAccess(realm) {
    const get = (type, key) => {
        const descriptor = Object.getOwnPropertyDescriptor(realm[type].prototype, key);
        if (!descriptor || typeof descriptor.get !== 'function') throw new TypeError('NATIVE_ACCESS_UNAVAILABLE');
        return receiver => Reflect.apply(descriptor.get, receiver, []);
    };
    const method = (type, key) => {
        const descriptor = Object.getOwnPropertyDescriptor(realm[type].prototype, key);
        if (!descriptor || typeof descriptor.value !== 'function') throw new TypeError('NATIVE_ACCESS_UNAVAILABLE');
        return (receiver, ...args) => Reflect.apply(descriptor.value, receiver, args);
    };
    const query = method('Element', 'querySelectorAll');
    const queryDocument = method('Document', 'querySelectorAll');
    const length = get('NodeList', 'length'), item = method('NodeList', 'item');
    const contains = method('DOMTokenList', 'contains'), classList = get('Element', 'classList');
    return Object.freeze({
        url: get('Document', 'URL'), hidden: get('Document', 'hidden'),
        visibility: get('Document', 'visibilityState'), ownerDocument: get('Node', 'ownerDocument'),
        connected: get('Node', 'isConnected'), contains: method('Node', 'contains'),
        closest: method('Element', 'closest'), child: get('HTMLIFrameElement', 'contentDocument'),
        queryDocument, query, length, item,
        hasClass: (element, name) => contains(classList(element), name),
        readyState: get('HTMLMediaElement', 'readyState'), ended: get('HTMLMediaElement', 'ended'),
        seeking: get('HTMLMediaElement', 'seeking'), paused: get('HTMLMediaElement', 'paused'),
        position: get('HTMLMediaElement', 'currentTime'), rate: get('HTMLMediaElement', 'playbackRate')
    });
}

// All dependencies and results are extension-private. readDocument/readRoute
// originate in the private browser-routed owner, never a message payload.
// This adapter observes facts; it has no Authority, executor or event listener.
function createNativeFactsAdapter({ document, route, targetId, mode, native,
    readDocument, readRoute, classifyChatFramePath, discoverMode = false }) {
    const validRoute = r => {
        let documentId;
        return r && Number.isSafeInteger(r.tabId) && r.tabId >= 0 && r.frameId === 0 &&
            typeof r.documentId === 'string' && (documentId = r.documentId,
                /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(documentId) ||
                (typeof documentId === 'string' && /^[0-9A-Fa-f]{32}$/.test(documentId) && !/^0{32}$/.test(documentId)));
    };
    if (!document || !validRoute(route) || typeof targetId !== 'string' || !targetId ||
        (!['live', 'replay'].includes(mode) && !(discoverMode === true && mode === null)) || !native || typeof readDocument !== 'function' ||
        typeof readRoute !== 'function' || typeof classifyChatFramePath !== 'function') return null;
    const originalRoute = Object.freeze({ tabId: route.tabId, frameId: 0, documentId: route.documentId });
    let held = null, terminal = null, observing = false, heldMode = null;
    const names = ['document', 'targetId', 'mode', 'watch', 'player', 'video', 'frame', 'childDocument',
        'visible', 'readyState', 'ended', 'ready', 'adActive', 'seeking', 'paused', 'position', 'rate'];
    const known = (value, basis) => Object.freeze({ state: 'KNOWN', value, basis });
    function denied(reason, fatal = false) {
        if (fatal && !terminal) terminal = reason;
        const facts = Object.fromEntries(names.map(k => [k, Object.freeze({ state: 'UNKNOWN', reason: terminal || reason })]));
        return Object.freeze({ outcome: terminal ? 'TERMINAL' : 'UNKNOWN', reason: terminal || reason, facts: Object.freeze(facts) });
    }
    function fail(reason, fatal = false) { throw { nativeFactsFailure: true, reason, fatal }; }
    function routeCurrent() {
        const r = readRoute();
        return readDocument() === document && validRoute(r) &&
            r.tabId === originalRoute.tabId && r.frameId === 0 && r.documentId === originalRoute.documentId;
    }
    function list(receiver, selector, top = false) {
        const nodes = top ? native.queryDocument(receiver, selector) : native.query(receiver, selector);
        const count = native.length(nodes);
        if (!Number.isSafeInteger(count) || count < 0) fail('INVALID_COLLECTION');
        return { count, at: i => native.item(nodes, i) };
    }
    function unique(receiver, selector, top, reason, max = 1) {
        const nodes = list(receiver, selector, top);
        if (nodes.count === 0) fail(reason + '_MISSING');
        if (nodes.count > max || nodes.count !== 1) fail(reason + '_AMBIGUOUS');
        return nodes.at(0);
    }
    function owned(element, parent) {
        return element && native.connected(element) === true && native.ownerDocument(element) === document &&
            native.contains(parent, element) === true;
    }
    function topURL() {
        const raw = native.url(document);
        if (typeof raw !== 'string') fail('DOCUMENT_URL_UNKNOWN');
        const url = new URL(raw);
        if (url.protocol !== 'https:' || !['www.youtube.com', 'youtube.com'].includes(url.hostname) ||
            url.port || url.username || url.password) fail('DOCUMENT_URL_UNKNOWN');
        let target;
        if (url.pathname === '/watch') {
            const values = url.searchParams.getAll('v');
            if (values.length !== 1 || !values[0]) fail('TARGET_UNKNOWN');
            target = values[0];
        } else {
            const match = /^\/live\/([^/]+)$/.exec(url.pathname);
            if (!match) fail('TARGET_UNKNOWN');
            target = decodeURIComponent(match[1]);
        }
        if (target !== targetId) fail('TARGET_CHANGED', true);
        return { url, raw };
    }
    function selection(top) {
        if (held && (!owned(held.watch, document) || !owned(held.player, held.watch) ||
            !owned(held.video, held.player) || !owned(held.frame, held.watch))) fail('OWNER_BINDING_LOST', true);
        const watch = unique(document, 'ytd-watch-flexy', true, 'WATCH');
        const player = unique(watch, '#movie_player, .html5-video-player', false, 'PLAYER');
        const video = unique(player, 'video.html5-main-video, video', false, 'VIDEO');
        const frame = unique(watch, 'ytd-live-chat-frame iframe', false, 'FRAME', 8);
        if (!owned(watch, document) || !owned(player, watch) || !owned(video, player) || !owned(frame, watch) ||
            native.closest(video, 'ytd-miniplayer, #miniplayer') !== null || native.hasClass(player, 'ytp-player-minimized')) fail('OWNERSHIP_UNKNOWN');
        if (held && ['watch', 'player', 'video', 'frame'].some(k => ({ watch, player, video, frame })[k] !== held[k])) fail('OWNER_REPLACED', true);
        const child = native.child(frame);
        if (!child) fail('CHILD_INACCESSIBLE');
        if (held && child !== held.child) fail('CHILD_REPLACED', true);
        const raw = native.url(child);
        if (typeof raw !== 'string') fail('CHILD_URL_UNKNOWN');
        const url = new URL(raw);
        if (url.protocol !== 'https:' || url.origin !== top.url.origin || url.username || url.password) fail('CHILD_ORIGIN_UNKNOWN');
        const role = classifyChatFramePath(url.pathname);
        if (!['LIVE_CHAT', 'REPLAY_CHAT'].includes(role)) fail('MODE_UNKNOWN');
        const values = url.searchParams.getAll('v');
        const structuralReplay = values.length === 0 && role === 'REPLAY_CHAT';
        const structuralLive = values.length === 0 && role === 'LIVE_CHAT';
        if (!structuralReplay && !structuralLive && (values.length !== 1 || !values[0] || values[0] !== targetId)) fail('CHILD_TARGET_UNKNOWN');
        const observedMode = role === 'LIVE_CHAT' ? 'live' : 'replay';
        if ((mode !== null && observedMode !== mode) || (heldMode !== null && observedMode !== heldMode)) fail('MODE_CHANGED', true);
        return { watch, player, video, frame, child, raw, observedMode, structuralReplay, structuralLive };
    }
    function readFacts() {
        if (terminal) return denied(terminal);
        if (observing) return denied('REENTRANT_OBSERVATION', true);
        observing = true;
        try {
            if (!routeCurrent()) fail('DOCUMENT_CHANGED', true);
            const top = topURL(), s = selection(top), v = s.video;
            const hidden = native.hidden(document), visibility = native.visibility(document);
            const readyState = native.readyState(v), ended = native.ended(v), seeking = native.seeking(v);
            const paused = native.paused(v), position = native.position(v), rate = native.rate(v);
            const adShowing = native.hasClass(s.player, 'ad-showing');
            const adInterrupting = native.hasClass(s.player, 'ad-interrupting');
            if (typeof hidden !== 'boolean' || !['visible', 'hidden'].includes(visibility) || hidden !== (visibility === 'hidden') ||
                !Number.isInteger(readyState) || readyState < 0 || readyState > 4 ||
                ![ended, seeking, paused, adShowing, adInterrupting].every(x => typeof x === 'boolean') ||
                !Number.isFinite(position) || position < 0 || !Number.isFinite(rate) || rate <= 0) fail('MEDIA_UNKNOWN');
            if (!routeCurrent()) fail('DOCUMENT_CHANGED', true);
            const endTop = topURL(), end = selection(endTop);
            if (top.raw !== endTop.raw || s.raw !== end.raw ||
                s.structuralReplay !== end.structuralReplay ||
                s.structuralLive !== end.structuralLive ||
                ['watch', 'player', 'video', 'frame', 'child'].some(k => s[k] !== end[k])) fail('OBSERVATION_CHANGED', true);
            if (terminal) return denied(terminal);
            if (!held) held = Object.freeze({ watch: s.watch, player: s.player, video: v, frame: s.frame, child: s.child });
            if (heldMode === null) heldMode = s.observedMode;
            const facts = {
                document: known(document, 'BROWSER_DOCUMENT'), targetId: known(targetId, 'TOP_DOCUMENT_URL'),
                mode: known(s.observedMode, 'CHILD_DOCUMENT_PATH'), watch: known(s.watch, 'OWNED_DOM'),
                player: known(s.player, 'OWNED_DOM'), video: known(v, 'OWNED_DOM'), frame: known(s.frame, 'OWNED_DOM'),
                childDocument: known(s.child, 'NATIVE_CONTENT_DOCUMENT'), visible: known(!hidden, 'NATIVE_VISIBILITY'),
                readyState: known(readyState, 'NATIVE_MEDIA'), ended: known(ended, 'NATIVE_MEDIA'),
                ready: known(readyState >= 2 && !ended && !seeking, 'MEDIA_READINESS'),
                adActive: known(adShowing || adInterrupting, 'PLAYER_CLASS_INDICATOR'),
                seeking: known(seeking, 'NATIVE_MEDIA'), paused: known(paused, 'NATIVE_MEDIA'),
                position: known(position, 'NATIVE_MEDIA'), rate: known(rate, 'NATIVE_MEDIA')
            };
            const wait = hidden || readyState < 2 || ended || seeking || adShowing || adInterrupting;
            const sample = Object.freeze({
                outcome: s.structuralLive ? 'LIVE_ZERO_V_STRUCTURAL_UNVERIFIED' :
                    s.structuralReplay ? 'STRUCTURALLY_ASSOCIATED_TARGET_UNVERIFIED' : wait ? 'WAIT' : 'KNOWN',
                reason: wait ? 'MEDIA_NOT_ELIGIBLE' : 'NONE', facts: Object.freeze(facts),
                parentTargetEvidence: Object.freeze({ state: 'KNOWN', basis: 'ORIGINAL_TOP_ROUTE_MATCH' }),
                childAssociationEvidence: Object.freeze({ state: s.structuralLive ? 'LIVE_ZERO_V_STRUCTURAL_UNVERIFIED' :
                    s.structuralReplay ? 'Z_STRUCTURAL_UNVERIFIED' : 'V_MATCH',
                    childTargetIdentity: s.structuralReplay || s.structuralLive ? 'UNVERIFIED' : 'URL_V_MATCH' }),
                readiness: wait ? 'WAIT' : 'READY'
            });
            nativeSamples.set(sample, adapter);
            return sample;
        } catch (error) {
            return denied(error && error.nativeFactsFailure === true ? error.reason : 'NATIVE_ACCESS_FAILED',
                error && error.nativeFactsFailure === true && error.fatal === true);
        } finally { observing = false; }
    }
    const adapter = Object.freeze({ readFacts });
    nativeAdapters.set(adapter, { document, route: originalRoute }); return adapter;
}

if (typeof module !== 'undefined' && module.exports) module.exports = Object.freeze({ captureNativeAccess, createNativeFactsAdapter,
    inspectNativeAdmission(adapter, sample, policy, livePolicy = 'STRICT_V') {
        if (!sample || nativeSamples.get(sample) !== adapter || sample.parentTargetEvidence?.state !== 'KNOWN') return null;
        const association = sample.childAssociationEvidence?.state;
        if (association !== 'V_MATCH' && !(association === 'Z_STRUCTURAL_UNVERIFIED' &&
            policy === 'ACCEPTED_Z' && sample.facts.mode?.value === 'replay' &&
            sample.outcome === 'STRUCTURALLY_ASSOCIATED_TARGET_UNVERIFIED') &&
            !(association === 'LIVE_ZERO_V_STRUCTURAL_UNVERIFIED' && livePolicy === 'ACCEPTED_LIVE_ZERO_V' &&
                sample.facts.mode?.value === 'live' && sample.outcome === 'LIVE_ZERO_V_STRUCTURAL_UNVERIFIED')) return null;
        return Object.freeze({ parentTargetEvidence: sample.parentTargetEvidence,
            childAssociationEvidence: sample.childAssociationEvidence, readiness: sample.readiness });
    },
    recognizeNativeFactsAdapter(adapter, document, route) {
        const original = nativeAdapters.get(adapter);
        return Boolean(original && original.document === document && route &&
            ['tabId','frameId','documentId'].every(key => original.route[key] === route[key]));
    } });
})();

},
"src/persistent-store.js":function(module,exports,require){
﻿'use strict';
// Isolated DEV Worker accounting. No refund, authority mint, expiry, or network.
const DB='liveflow-d-secure-v1-accounting',STORE='operations',GLOBAL='@global';
const same=(a,b)=>a&&b&&['tabId','frameId','documentId'].every(k=>a[k]===b[k]);
const routeOK=r=>r&&Number.isSafeInteger(r.tabId)&&r.tabId>=0&&r.frameId===0&&typeof r.documentId==='string'&&/^(?:[a-f\d]{32}|[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})$/i.test(r.documentId);
const opOK=s=>typeof s==='string'&&/^[a-f\d]{32}$/.test(s);
function createPersistentStore({indexedDB,now,incarnation=globalThis.crypto?.randomUUID?.(),report=()=>{}}){
 let lastTime=-1,clockFault=false;const resumedDelays=new Map();
 async function open(){return new Promise((resolve,reject)=>{let q;try{q=indexedDB.open(DB,1);}catch(e){reject(e);return;}q.onupgradeneeded=e=>{if(e.oldVersion!==0){q.transaction.abort();return;}q.result.createObjectStore(STORE).put({version:1,clockDomain:'WORKER_MONOTONIC_V1',active:null,schedule:null},GLOBAL);};q.onerror=q.onblocked=()=>reject(Error('DB_UNKNOWN'));q.onsuccess=()=>{const db=q.result;db.onversionchange=()=>db.close();if(db.version!==1||!db.objectStoreNames.contains(STORE)){db.close();reject(Error('SCHEMA_UNKNOWN'));return;}resolve(db);};});}
 async function transact(keys,change,trace=()=>{}){let opened=false;try{const db=await open();opened=true;return await new Promise(resolve=>{let answer='UNKNOWN_DENY',tx;try{tx=db.transaction(STORE,'readwrite',{durability:'strict'});tx.oncomplete=()=>{db.close();resolve(answer);};tx.onabort=tx.onerror=()=>{trace('DATA_STORE','ERROR_UNEXPECTED','STORE_TRANSACTION_FAILED');db.close();resolve('UNKNOWN_DENY');};if(tx.durability!=='strict'){trace('DATA_STORE','DENIED_POLICY','STORE_DURABILITY_UNAVAILABLE');tx.abort();return;}const s=tx.objectStore(STORE),rows=new Map();let remaining=keys.length;for(const key of keys){const get=s.get(key);get.onsuccess=()=>{rows.set(key,get.result);if(--remaining===0)try{answer=change(rows,(k,v)=>s.put(v,k));}catch{tx.abort();}};}}catch{trace('DATA_STORE','ERROR_UNEXPECTED','STORE_TRANSACTION_FAILED');db.close();resolve('UNKNOWN_DENY');}});}catch{trace('DATA_STORE','ERROR_UNEXPECTED',opened?'STORE_TRANSACTION_FAILED':'STORE_OPEN_FAILED');return 'UNKNOWN_DENY';}}
 const key=(r,g,o)=>JSON.stringify([r.tabId,r.frameId,r.documentId,g,o]);
 function clock(g){let t;try{t=now();}catch{clockFault=true;return null;}if(clockFault||typeof incarnation!=='string'||!incarnation||!Number.isFinite(t)||t<0||t<lastTime||g?.version!==1||g.clockDomain!=='WORKER_MONOTONIC_V1'||!(g.active===null||typeof g.active==='string')||!(g.schedule===null||g.schedule&&typeof g.schedule.id==='string'&&typeof g.schedule.incarnation==='string'&&Number.isFinite(g.schedule.at)&&g.schedule.at>=0&&Number.isSafeInteger(g.schedule.delay)&&g.schedule.delay>=0)){clockFault=true;return null;}lastTime=t;return t;}
 function ready(g,t){const s=g.schedule;if(!s)return true;if(s.incarnation===incarnation)return t-s.at>=s.delay;
  // A new lifetime cannot interpret old performance timestamps. Re-observe the
  // full RESPONSE-derived delay on this lifetime, never release an active slot.
  if(!resumedDelays.has(s.id))resumedDelays.set(s.id,t);return t-resumedDelays.get(s.id)>=s.delay;
 }
 async function data({route,operationId},trace=()=>{}){if(!routeOK(route)||!opOK(operationId)){trace('DATA_STORE','DENIED_POLICY','STORE_ROUTE_INVALID');return 'UNKNOWN_DENY';}const k=key(route,operationId,'DATA');return transact([GLOBAL,k],(rows,put)=>{if(clock(rows.get(GLOBAL))===null){trace('DATA_STORE','UNKNOWN','STORE_METADATA_INVALID');return 'UNKNOWN_DENY';}if(rows.get(k)!==undefined){trace('DATA_STORE','DENIED_POLICY','STORE_DUPLICATE');return 'ALREADY_SPENT';}put(k,{version:1,kind:'DATA',route:{...route},generation:operationId,state:'SPENT'});return 'COMMITTED';},trace);}
 function bound(route,generation){if(!routeOK(route)||!opOK(generation))return null;
  const valid=r=>r?.version===1&&r.kind==='READ'&&r.state==='SPENT'&&r.generation===generation&&same(r.route,route);
  function operationKey(operation){return typeof operation==='string'&&operation.length>0&&operation.length<=256?key(route,generation,operation):null;}
  async function finish(operation,action,delay){const k=operationKey(operation);if(!k)return 'UNKNOWN_DENY';return transact([GLOBAL,k],(rows,put)=>{const g=rows.get(GLOBAL),t=clock(g),row=rows.get(k);if(t===null||!valid(row)||g.active!==k)return 'UNKNOWN_DENY';
   if(action==='BEGIN'){if(row.stage!=='RESERVED'||row.incarnation!==incarnation)return 'ALREADY_SPENT';put(k,{...row,stage:'DISPATCHING',classification:'EMISSION_UNKNOWN'});return 'COMMITTED';}
   if(action==='NO_EMISSION'){if(row.stage!=='RESERVED')return 'UNKNOWN_DENY';put(k,{...row,stage:'CLOSED',classification:'NO_EMISSION_PROVEN'});put(GLOBAL,{...g,active:null});return 'COMMITTED';}
   if(action==='SETTLE'){if(row.stage!=='DISPATCHING'||!Number.isSafeInteger(delay)||delay<0)return 'UNKNOWN_DENY';put(k,{...row,stage:'CLOSED',classification:'LOCAL_SETTLED_REMOTE_UNKNOWN'});put(GLOBAL,{...g,active:null,schedule:{id:k,incarnation,at:t,delay}});return 'COMMITTED';}
   if(action==='UNKNOWN'){if(row.stage==='DISPATCHING'||row.stage==='UNKNOWN')report('READ_SETTLEMENT','UNKNOWN','POST_BEGIN_UNKNOWN');put(k,{...row,stage:'UNKNOWN',classification:'EMISSION_UNKNOWN'});return 'UNKNOWN_DENY';}
   return 'UNKNOWN_DENY';
  });}
  return Object.freeze({
   async claim({key:operation}){const k=operationKey(operation);if(!k)return 'UNKNOWN_DENY';const d=key(route,generation,'DATA');return transact([GLOBAL,d,k],(rows,put)=>{const g=rows.get(GLOBAL),t=clock(g),data=rows.get(d);if(t===null||data?.version!==1||data.kind!=='DATA'||data.state!=='SPENT'||data.generation!==generation||!same(data.route,route)){report('DATA_STORE','UNKNOWN',t===null?'STORE_METADATA_INVALID':data===undefined?'DATA_RECORD_ABSENT':'DATA_RECORD_MISMATCH');return 'UNKNOWN_DENY';}if(rows.get(k)!==undefined)return 'ALREADY_SPENT';if(g.active!==null||!ready(g,t))return 'NO_DEBIT';put(k,{version:1,kind:'READ',route:{...route},generation,state:'SPENT',stage:'RESERVED',incarnation,classification:'LOCAL_FLIGHT_ACTIVE'});put(GLOBAL,{...g,active:k});return 'COMMITTED';});},
   beforeDispatch:({key})=>finish(key,'BEGIN'),noEmission:({key})=>finish(key,'NO_EMISSION'),
   settle:({key,delay})=>finish(key,'SETTLE',delay),unknown:operation=>finish(operation,'UNKNOWN'),
   async classify(operation){const k=operationKey(operation);if(!k)return 'EMISSION_UNKNOWN';return transact([k],rows=>{const row=rows.get(k);return valid(row)&&['NO_EMISSION_PROVEN','LOCAL_FLIGHT_ACTIVE','LOCAL_SETTLED_REMOTE_UNKNOWN','EMISSION_UNKNOWN'].includes(row.classification)?row.classification:'EMISSION_UNKNOWN';});}
  });
 }
 async function nextWakeDelay(){return transact([GLOBAL],rows=>{const g=rows.get(GLOBAL),t=clock(g);if(t===null||g.active!==null)return null;if(!g.schedule)return 0;const s=g.schedule;if(s.incarnation===incarnation)return Math.max(0,s.delay-(t-s.at));if(!resumedDelays.has(s.id))resumedDelays.set(s.id,t);return Math.max(0,s.delay-(t-resumedDelays.get(s.id)));});}
 return Object.freeze({data,bound,nextWakeDelay});
}
module.exports=Object.freeze({createPersistentStore,DB,STORE});

},
"src/worker-entry.js":function(module,exports,require){
'use strict';
require('./dev-b-authority.js').installPersistentDataWorker(globalThis.chrome,{report:require('./d1-console.js').createD1Console(globalThis,'WORKER'),indexedDB:globalThis.indexedDB,workerGlobal:globalThis});
}
};const links={"src/bootstrap-contract.js":{},"src/bootstrap-coordinator.js":{"./bootstrap-extractor.js":"src/bootstrap-extractor.js","./bootstrap-contract.js":"src/bootstrap-contract.js"},"src/bootstrap-extractor.js":{},"src/d1-console.js":{},"src/dev-b-authority.js":{"./native-facts.js":"src/native-facts.js","./bootstrap-contract.js":"src/bootstrap-contract.js","./bootstrap-coordinator.js":"src/bootstrap-coordinator.js","./persistent-store.js":"src/persistent-store.js"},"src/native-facts.js":{},"src/persistent-store.js":{},"src/worker-entry.js":{"./dev-b-authority.js":"src/dev-b-authority.js","./d1-console.js":"src/d1-console.js"}};const cache=Object.create(null);function load(name){if(cache[name])return cache[name].exports;if(!Object.prototype.hasOwnProperty.call(factories,name))throw new Error("MODULE_UNAVAILABLE");const module={exports:{}};cache[name]=module;factories[name](module,module.exports,request=>{const next=links[name][request];if(!next)throw new Error("MODULE_UNAVAILABLE");return load(next);});return module.exports;}
load("src/worker-entry.js");
})();
