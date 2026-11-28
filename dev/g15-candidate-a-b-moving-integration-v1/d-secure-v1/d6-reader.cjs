'use strict';
const {createReader: base} = require('./d5-reader.cjs');

// Candidate paths are observations to test in Host. Their availability and
// meaning have no role in generation admission or in selecting a READ route.
const candidates = [
    ['ROOT_PLAYER_RESPONSE', 'root', ['playerResponse']],
    ['ROOT_PLAYER_DATA', 'root', ['playerData']],
    ['ROOT_PLAYER_DATA_RESPONSE', 'root', ['playerData','playerResponse']],
    ['ROOT_INTERNAL_PLAYER_RESPONSE', 'root', ['__data','playerResponse']],
    ['ROOT_INTERNAL_PLAYER_DATA', 'root', ['__data','playerData']],
    ['ROOT_INTERNAL_PLAYER_DATA_RESPONSE', 'root', ['__data','playerData','playerResponse']],
    ['WATCH_DATA_PLAYER_RESPONSE', 'watch', ['playerResponse']],
    ['WATCH_DATA_PLAYER_DATA', 'watch', ['playerData']],
    ['WATCH_DATA_PLAYER_DATA_RESPONSE', 'watch', ['playerData','playerResponse']]
];
const fields = [
    ['IS_LIVE', ['videoDetails','isLive']],
    ['IS_UPCOMING', ['videoDetails','isUpcoming']],
    ['IS_POST_LIVE_DVR', ['videoDetails','isPostLiveDvr']],
    ['IS_LIVE_CONTENT', ['videoDetails','isLiveContent']],
    ['IS_LIVE_NOW', ['microformat','playerMicroformatRenderer','liveBroadcastDetails','isLiveNow']],
    ['BROADCAST_IS_LIVE_NOW', ['liveBroadcastDetails','isLiveNow']]
];
const states = ['ABSENT','ACCESSOR','TRAP','OBJECT','ARRAY','NULL',
    'UNDEFINED','TRUE','FALSE','STRING','NUMBER','BIGINT','SYMBOL','FUNCTION'];
const outcomes = ['MATCH','MISMATCH',...states];
const binding = ['WATCH_REFERENCE_SAME','WATCH_REFERENCE_CHANGED','WATCH_REFERENCE_UNKNOWN',
    'WATCH_DATA_REFERENCE_SAME','WATCH_DATA_REFERENCE_CHANGED','WATCH_DATA_REFERENCE_UNKNOWN',
    'CHAT_IS_REPLAY_ABSENT','MODE_PROBE_UNAVAILABLE'];
const codes = [...binding, ...states.map(state => 'ROOT_INTERNAL_' + state), ...candidates.flatMap(([name]) => [
    ...states.map(state => name + '_' + state),
    ...outcomes.map(state => name + '_TARGET_' + state),
    ...fields.flatMap(([field]) => states.map(state => name + '_' + field + '_' + state))
])];
const maxEvents = 4 + candidates.length * (2 + fields.length);

// Serialized inside the existing MAIN function. No arbitrary path traversal,
// property getter, Player method invocation, or raw value in the returned list.
function observeMode(documentBefore, root, watch, target, candidates, fields) {
    const observations = [];
    const add = code => { observations[observations.length] = code; };
    function descriptor(receiver, key) {
        try {
            const property = Object.getOwnPropertyDescriptor(receiver, key);
            if (!property) return {kind:'ABSENT'};
            if (!Object.prototype.hasOwnProperty.call(property,'value')) return {kind:'ACCESSOR'};
            const value = property.value;
            let kind;
            switch (typeof value) {
                case 'object': kind = value === null ? 'NULL' : Array.isArray(value) ? 'ARRAY' : 'OBJECT'; break;
                case 'boolean': kind = value ? 'TRUE' : 'FALSE'; break;
                case 'string': kind = 'STRING'; break;
                case 'number': kind = 'NUMBER'; break;
                case 'bigint': kind = 'BIGINT'; break;
                case 'symbol': kind = 'SYMBOL'; break;
                case 'function': kind = 'FUNCTION'; break;
                default: kind = 'UNDEFINED';
            }
            return {kind,value};
        } catch { return {kind:'TRAP'}; }
    }
    // Cache shared prefixes within this observation, so a candidate and its
    // fields use the same descriptor sample even if a trap is stateful.
    const samples = [];
    function sample(receiver, key) {
        for (let i=0;i<samples.length;i++) {
            const entry = samples[i];
            if (entry.receiver === receiver && entry.key === key) return entry.read;
        }
        const read = descriptor(receiver, key);
        samples[samples.length] = {receiver,key,read};
        return read;
    }
    function path(receiver, keys) {
        let read = {kind:'OBJECT',value:receiver};
        for (let i=0;i<keys.length && read.kind==='OBJECT';i++) read = sample(read.value,keys[i]);
        return read;
    }
    add('CHAT_IS_REPLAY_ABSENT');
    add('ROOT_INTERNAL_'+sample(root,'__data').kind);
    for (let i=0;i<candidates.length;i++) {
        const candidate = candidates[i], name = candidate[0];
        const observed = path(candidate[1]==='root' ? root : watch,candidate[2]);
        add(name+'_'+observed.kind);
        if (observed.kind!=='OBJECT') continue;
        const id = path(observed.value,['videoDetails','videoId']);
        add(name+'_TARGET_'+(id.kind==='STRING' ? id.value===target ? 'MATCH' : 'MISMATCH' : id.kind));
        for (let j=0;j<fields.length;j++) {
            const field = fields[j];
            add(name+'_'+field[0]+'_'+path(observed.value,field[1]).kind);
        }
    }
    try {
        add(document === documentBefore && documentBefore.querySelector('ytd-watch-flexy') === root &&
            root.ownerDocument === documentBefore && root.isConnected
            ? 'WATCH_REFERENCE_SAME' : 'WATCH_REFERENCE_CHANGED');
    } catch { add('WATCH_REFERENCE_UNKNOWN'); }
    const snapshot = descriptor(root,'data');
    add(snapshot.kind==='OBJECT' && snapshot.value===watch ? 'WATCH_DATA_REFERENCE_SAME' :
        Object.hasOwn(snapshot,'value') ? 'WATCH_DATA_REFERENCE_CHANGED' : 'WATCH_DATA_REFERENCE_UNKNOWN');
    return observations;
}

function createReader(options = {}) {
    const reader = base(options);
    if (options.diagnostics !== true) return reader;
    function edit(name, before, after) {
        const id = 'src/' + name + '.js';
        const source = reader.read(id).replaceAll('\r\n','\n');
        if (source.split(before).length !== 2) throw Error('D6 anchor: ' + name);
        reader.virtual[id] = source.replace(before, () => after);
    }
    const serialized = JSON.stringify(codes);
    edit('bootstrap-extractor', 'function extractBootstrap(nativeMode) {',
        'function extractBootstrap(nativeMode) {\n    let modeEvidence;');
    edit('bootstrap-extractor', "if (!mode.present && nativeMode !== 'live' && nativeMode !== 'replay') stop('IS_MODE_MISSING');",
        `if (!mode.present && nativeMode !== 'live' && nativeMode !== 'replay') {
            try {
                modeEvidence = (${observeMode.toString()})(currentDocument, root, watch, targetId,
                    ${JSON.stringify(candidates)}, ${JSON.stringify(fields)});
            } catch { modeEvidence = ['MODE_PROBE_UNAVAILABLE']; }
            stop('IS_MODE_MISSING');
        }`);
    edit('bootstrap-extractor', "result.code = typeof code === 'string' && codes.includes(code) ? code : 'EXTRACTION_EXCEPTION';",
        "result.code = typeof code === 'string' && codes.includes(code) ? code : 'EXTRACTION_EXCEPTION';\n" +
        "        if (result.code === 'IS_MODE_MISSING' && modeEvidence) result.modeEvidence = modeEvidence;");

    edit('bootstrap-coordinator', '    function inspect(results) {', `
    const modeEvidenceCodes = new Set(${serialized});
    function observeModeRejection(result) {
        // Permit a bounded diagnostic attachment on this error only. The
        // ordinary rejection DTO is reconstructed before D5 validation.
        if (!result || typeof result !== 'object') return result;
        const diagnostic = Object.getOwnPropertyDescriptor(result,'modeEvidence');
        if (!diagnostic || !Object.hasOwn(diagnostic,'value') ||
            Object.getOwnPropertyDescriptor(result,'status')?.value !== 'ERROR' ||
            Object.getOwnPropertyDescriptor(result,'code')?.value !== 'IS_MODE_MISSING' ||
            Reflect.ownKeys(result).length !== 3) return result;
        const evidence = diagnostic.value;
        if (Array.isArray(evidence) && evidence.length > 0 && evidence.length <= ${maxEvents}) {
            const accepted = [];
            for (let i=0;i<evidence.length;i++) {
                const reason = Object.getOwnPropertyDescriptor(evidence,i)?.value;
                if (!modeEvidenceCodes.has(reason)) return {status:'ERROR',code:'IS_MODE_MISSING'};
                accepted.push(reason);
            }
            for (const reason of accepted) trace('MODE_EVIDENCE','PASS',reason);
        }
        return {status:'ERROR',code:'IS_MODE_MISSING'};
    }
    function inspect(results) {`);
    edit('bootstrap-coordinator', 'const result = item.result;',
        'const result = observeModeRejection(item.result);');
    edit('d1-console', 'MAIN_EXTRACT READ_BEGIN', 'MAIN_EXTRACT MODE_EVIDENCE READ_BEGIN');
    edit('d1-console', ' ENTRY_SETUP_FAILED ', ' ' + codes.join(' ') + ' ENTRY_SETUP_FAILED ');
    return reader;
}

module.exports = {createReader};
