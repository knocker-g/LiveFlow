'use strict';
const {createReader: base} = require('./d9-final-reader.cjs');

// Receiver at each existing required lookup. The field's absent result still
// uses the exact D5 reason, which identifies the missing field.
const receiver = {
    IS_VIDEO_ENDPOINT_MISSING: 'WATCH_DATA',
    IS_WATCH_ENDPOINT_MISSING: 'CURRENT_VIDEO_ENDPOINT',
    IS_VIDEO_ID_MISSING: 'WATCH_ENDPOINT',
    IS_CONTENTS_MISSING: 'WATCH_DATA',
    IS_WATCH_NEXT_MISSING: 'CONTENTS',
    IS_CONVERSATION_BAR_MISSING: 'WATCH_NEXT',
    IS_CHAT_RENDERER_MISSING: 'CONVERSATION_BAR',
    IS_CONTINUATIONS_MISSING: 'CHAT_RENDERER',
    IS_FIRST_CONTINUATION_MISSING: 'CONTINUATIONS',
    IS_RELOAD_SEED_MISSING: 'FIRST_CONTINUATION',
    IS_CONTINUATION_MISSING: 'RELOAD_SEED'
};
const sourceCodes = [...new Set([...Object.values(receiver), 'WATCH_ROOT'])].flatMap(site =>
    ['NULL', 'UNDEFINED', 'INVALID_TYPE', 'ACCESSOR_FORBIDDEN', 'PROTOTYPE_EXHAUSTED',
        'EXTRACTION_EXCEPTION'].map(reason => site + '_' + reason));
const sourceNotReady = ['IS_WATCH_ROOT_ABSENT', 'IS_WATCH_DATA_MISSING', 'WATCH_DATA_NULL', 'WATCH_DATA_UNDEFINED'];
const pending = ['OWNER_PENDING', 'NATIVE_SETTLEMENT_PENDING', 'SCOPE_PENDING', 'READ_PENDING', 'RENDERER_PENDING'];
const faults = ['IDENTITY_UNKNOWN', 'READ_ACCOUNTING_UNKNOWN', 'NATIVE_OR_CLEANUP_UNKNOWN',
    'RENDERER_UNKNOWN', 'SCOPE_BINDING_UNKNOWN', 'COMMIT_RIGHTS_REMAIN', 'PRESENTATION_ROOT_UNKNOWN',
    'READ_RECEIPT_UNKNOWN', 'CALLBACK_ACCOUNTING_UNKNOWN', 'INSPECTION_UNKNOWN', 'TEARDOWN_FAILED'];

function createReader(options = {}) {
    const reader = base(options);
    if (options.diagnostics !== true) return reader;
    function edit(id, ...changes) {
        const filename = 'src/' + id + '.js';
        let source = reader.read(filename).replaceAll('\r\n', '\n');
        for (const [from, to] of changes) {
            if (source.split(from).length !== 2) throw Error('D9R anchor ' + id + ': ' + from);
            source = source.replace(from, () => to);
        }
        reader.virtual[filename] = source;
    }
    edit('bootstrap-extractor',
        ['    const stop = code => { throw code; };',
            "    const stop = code => { throw code; };\n" +
            "    const siteFailure = {}, receiver = " + JSON.stringify(receiver) + ";\n" +
            "    const siteCodes = " + JSON.stringify([...sourceCodes, ...sourceNotReady.slice(0, 2)]) + ";\n" +
            "    let lookupFailure;\n" +
            "    function rejectAtSite(code) { lookupFailure = code; throw siteFailure; }"],
        ['    function lookup(value, key, max = 2, watchData = false, initialC1 = false) {',
            '    function lookup(value, key, max = 2, watchData = false, initialC1 = false, site) {\n' +
            "        const reject = reason => {\n" +
            "            if (!site) stop(reason);\n" +
            "            rejectAtSite(site + '_' + reason);\n" +
            "        };"],
        ["if (!object(value)) stop('IS_LOOKUP_NON_OBJECT');",
            "if (!object(value)) {\n" +
            "            if (!site) stop('IS_LOOKUP_NON_OBJECT');\n" +
            "            reject(value === null ? 'NULL' : value === undefined ? 'UNDEFINED' : 'INVALID_TYPE');\n" +
            "        }"],
        ['            const d = Object.getOwnPropertyDescriptor(node, key);',
            "            let d;\n" +
            "            try { d = Object.getOwnPropertyDescriptor(node, key); } catch { reject('EXTRACTION_EXCEPTION'); }"],
        ["if (watchData && depth === 1 && typeof d.get === 'function') return { present: true, value: d.get.call(value) };",
            "if (watchData && depth === 1 && typeof d.get === 'function') {\n" +
            "                    try { return { present: true, value: d.get.call(value) }; } catch { reject('EXTRACTION_EXCEPTION'); }\n" +
            "                }"],
        ["stop('ACCESSOR_FORBIDDEN');", "reject('ACCESSOR_FORBIDDEN');"],
        ['            node = Object.getPrototypeOf(node);',
            "            try { node = Object.getPrototypeOf(node); } catch { reject('EXTRACTION_EXCEPTION'); }"],
        ["stop('PROTOTYPE_EXHAUSTED');", "reject('PROTOTYPE_EXHAUSTED');"],
        ['const result = lookup(value, key);',
            'const result = lookup(value, key, 2, false, false, receiver[missingReason]);'],
        ["lookup(root, 'data', 1, true)", "lookup(root, 'data', 1, true, false, 'WATCH_ROOT')"],
        ["lookup(renderer, 'isReplay')", "lookup(renderer, 'isReplay', 2, false, false, 'CHAT_RENDERER')"],
        ["stop('IS_WATCH_ROOT_ABSENT');", "rejectAtSite('IS_WATCH_ROOT_ABSENT');"],
        ["stop('IS_WATCH_DATA_MISSING');", "rejectAtSite('IS_WATCH_DATA_MISSING');"],
        ["result.code = typeof code === 'string' && codes.includes(code) ? code : 'EXTRACTION_EXCEPTION';",
            "result.code = code === siteFailure && siteCodes.includes(lookupFailure) ? lookupFailure :\n" +
            "            typeof code === 'string' && !siteCodes.includes(code) && codes.includes(code) ? code : 'EXTRACTION_EXCEPTION';"]);
    edit('bootstrap-coordinator',
        ['const diagnosticCodes = Object.freeze([', 'const diagnosticCodes = Object.freeze([...' + JSON.stringify(sourceCodes) + ','],
        ["checked.value.code === 'IS_WATCH_ROOT_ABSENT' || checked.value.code === 'IS_WATCH_DATA_MISSING';",
            JSON.stringify(sourceNotReady) + '.includes(checked.value.code);']);
    edit('dev-full-l1',
        [" return Object.freeze({bindLease,begin,inspect,receipt(){inspect();return state==='CLOSED'?receipt:null;},",
            " function evaluate(){\n" +
            "   const snapshot=inspect();\n" +
            "   return Object.freeze({state:snapshot.state,reason:snapshot.reason,receipt:snapshot.state==='CLOSED'?receipt:null});\n" +
            " }\n return Object.freeze({bindLease,begin,inspect,evaluate,receipt:()=>evaluate().receipt,"]);
    edit('dev-d-reconcile',
        ["coordinator.begin();receipt=coordinator.receipt();if(!receipt){report('GENERATION','WAIT_EXPECTED','WAIT_L1',active);return {state:'WAIT_L1'};}",
            `coordinator.begin();
   const exit=coordinator.evaluate();receipt=exit.receipt;
   if(!receipt){
    if(exit.state==='UNKNOWN_DENY'){
     report('RETIREMENT','DENIED_POLICY',exit.reason,active);
     return {state:'UNKNOWN_DENY'};
    }
    if(${JSON.stringify(pending)}.includes(exit.reason))report('RETIREMENT','WAIT_EXPECTED',exit.reason,active);
    else report('RETIREMENT','UNKNOWN','INSPECTION_UNKNOWN',active);
    report('GENERATION','WAIT_EXPECTED','WAIT_L1',active);return {state:'WAIT_L1'};
   }`]);
    edit('d1-console',
        ["'CONTENT_START WORKER_START", "'RETIREMENT CONTENT_START WORKER_START"],
        [' ENTRY_SETUP_FAILED ', ' ' + [...sourceCodes, ...pending, ...faults].join(' ') + ' ENTRY_SETUP_FAILED ']);
    return reader;
}

module.exports = {createReader};
