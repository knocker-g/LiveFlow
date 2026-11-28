'use strict';
// Only the isolated D5 build opts into these virtual bootstrap diagnostics.
const {createReader: base} = require('./d4-reader.cjs');

const missing = {
    currentVideoEndpoint: 'IS_VIDEO_ENDPOINT_MISSING',
    watchEndpoint: 'IS_WATCH_ENDPOINT_MISSING',
    videoId: 'IS_VIDEO_ID_MISSING',
    contents: 'IS_CONTENTS_MISSING',
    twoColumnWatchNextResults: 'IS_WATCH_NEXT_MISSING',
    conversationBar: 'IS_CONVERSATION_BAR_MISSING',
    liveChatRenderer: 'IS_CHAT_RENDERER_MISSING',
    continuations: 'IS_CONTINUATIONS_MISSING',
    '0': 'IS_FIRST_CONTINUATION_MISSING',
    reloadContinuationData: 'IS_RELOAD_SEED_MISSING',
    continuation: 'IS_CONTINUATION_MISSING'
};
const sourceReasons = Object.freeze([
    ...Object.values(missing), 'IS_LOOKUP_NON_OBJECT', 'IS_CONTEXT_SELECTION_STATE',
    'IS_YTCFG_NOT_OBJECT', 'IS_YTCFG_DATA_NOT_OBJECT', 'IS_WATCH_ROOT_ABSENT',
    'IS_WATCH_ROOT_WRONG_DOCUMENT', 'IS_WATCH_ROOT_DISCONNECTED', 'IS_WATCH_DATA_MISSING',
    'IS_MODE_MISSING', 'IS_DOCUMENT_CHANGED', 'IS_WATCH_ROOT_CHANGED',
    'IS_WATCH_ROOT_OWNER_CHANGED', 'IS_WATCH_ROOT_DETACHED'
]);
const inlineReasons = JSON.stringify(sourceReasons);

function createReader(options = {}) {
    const reader = base(options);
    if (options.diagnostics !== true) return reader;

    function edit(id, ...changes) {
        const filename = 'src/' + id + '.js';
        let source = reader.read(filename).replaceAll('\r\n', '\n');
        for (const [from, to] of changes) {
            if (source.split(from).length !== 2) throw Error('D5 anchor: ' + id + ': ' + from);
            source = source.replace(from, () => to);
        }
        reader.virtual[filename] = source;
    }

    edit('bootstrap-extractor',
        ["if (!object(value)) stop('INVALID_SOURCE');", "if (!object(value)) stop('IS_LOOKUP_NON_OBJECT');"],
        ['function required(value, key) {', 'function required(value, key, missingReason) {'],
        ["if (!result.present) stop('INVALID_SOURCE');", 'if (!result.present) stop(missingReason);'],
        ...Object.entries(missing).map(([key, reason]) => [", '" + key + "')", ", '" + key + "', '" + reason + "')"]),
        ["c1.state !== 'C1_BOUNDED_UNRESOLVED') stop('INVALID_SOURCE');", "c1.state !== 'C1_BOUNDED_UNRESOLVED') stop('IS_CONTEXT_SELECTION_STATE');"],
        ["if (!object(ytcfg.value)) stop('INVALID_SOURCE');", "if (!object(ytcfg.value)) stop('IS_YTCFG_NOT_OBJECT');"],
        ["if (!object(data.value)) stop('INVALID_SOURCE');", "if (!object(data.value)) stop('IS_YTCFG_DATA_NOT_OBJECT');"],
        ["if (!root || root.ownerDocument !== currentDocument || !root.isConnected) stop('INVALID_SOURCE');",
            "if (!root) stop('IS_WATCH_ROOT_ABSENT');\n        if (root.ownerDocument !== currentDocument) stop('IS_WATCH_ROOT_WRONG_DOCUMENT');\n        if (!root.isConnected) stop('IS_WATCH_ROOT_DISCONNECTED');"],
        ["if (!snapshot.present) stop('INVALID_SOURCE');", "if (!snapshot.present) stop('IS_WATCH_DATA_MISSING');"],
        ["nativeMode !== 'replay') stop('INVALID_SOURCE');", "nativeMode !== 'replay') stop('IS_MODE_MISSING');"],
        ["if (document !== currentDocument || currentDocument.querySelector('ytd-watch-flexy') !== root ||\n            root.ownerDocument !== currentDocument || !root.isConnected) stop('INVALID_SOURCE');",
            "if (document !== currentDocument) stop('IS_DOCUMENT_CHANGED');\n        if (currentDocument.querySelector('ytd-watch-flexy') !== root) stop('IS_WATCH_ROOT_CHANGED');\n        if (root.ownerDocument !== currentDocument) stop('IS_WATCH_ROOT_OWNER_CHANGED');\n        if (!root.isConnected) stop('IS_WATCH_ROOT_DETACHED');"],
        ["const codes = ['ABSENT_CONTEXT'", "const codes = [..." + inlineReasons + ", 'ABSENT_CONTEXT'"]);

    // The extra codes are accepted only for exact ERROR records from the fixed
    // MAIN function. The existing Worker envelope still carries INVALID_SOURCE.
    edit('bootstrap-contract',
        ['function validateMainResult(value)', 'function validateMainResult(value, diagnosticCodes)'],
        ["status !== 'ERROR' || !MAIN_ERRORS.includes(code)", "status !== 'ERROR' || (!MAIN_ERRORS.includes(code) && !diagnosticCodes?.includes(code))"]);
    edit('bootstrap-coordinator',
        ["    function inspect(results) {", "    const diagnosticCodes = Object.freeze(" + inlineReasons + ");\n    function inspect(results) {"],
        ["if (!Array.isArray(results) || results.length !== 1) return error('RESULT_INVALID');", `if (!Array.isArray(results) || results.length !== 1) {
            trace('MAIN_EXTRACT', 'DENIED_POLICY', results == null || (Array.isArray(results) && results.length === 0)
                ? 'EXTRACT_RESULT_ABSENT' : 'RESULT_SCHEMA_INVALID');
            return error('RESULT_INVALID');
        }`],
        ["if (!item || typeof item !== 'object') return error('RESULT_INVALID');", `if (!item || typeof item !== 'object') {
            trace('MAIN_EXTRACT', 'DENIED_POLICY', item == null ? 'EXTRACT_RESULT_ABSENT' : 'RESULT_SCHEMA_INVALID');
            return error('RESULT_INVALID');
        }`],
        ["const checked = validateMainResult(item.result);\n        if (!checked.valid) return error('RESULT_INVALID');", `const result = item.result;
        const checked = validateMainResult(result, diagnosticCodes);
        if (!checked.valid) {
            trace('MAIN_EXTRACT', 'DENIED_POLICY', result == null ? 'EXTRACT_RESULT_ABSENT' : 'RESULT_SCHEMA_INVALID');
            return error('RESULT_INVALID');
        }
        if (checked.value.status === 'ERROR' && diagnosticCodes.includes(checked.value.code)) {
            trace('MAIN_EXTRACT', 'DENIED_POLICY', checked.value.code);
            return {status: 'ERROR', stage: 'MAIN', code: 'INVALID_SOURCE'};
        }`]);
    edit('dev-d-reconcile',
        ["result.targetId!==latest.value.targetId?'TARGET_CHANGED'", "result.targetId!==latest.value.targetId?'DATA_TARGET_MISMATCH'"]);
    edit('d1-console',
        [' ENTRY_SETUP_FAILED ', ' ' + [...sourceReasons, 'EXTRACT_RESULT_ABSENT', 'DATA_TARGET_MISMATCH'].join(' ') + ' ENTRY_SETUP_FAILED ']);
    return reader;
}

module.exports = {createReader};
