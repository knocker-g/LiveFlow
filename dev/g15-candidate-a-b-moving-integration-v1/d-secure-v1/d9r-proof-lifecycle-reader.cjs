'use strict';
const {createReader: base} = require('./d9r-identity-reader.cjs');

const kinds = ['AUDIT', 'TRANSITION', 'TEMPORAL', 'CONTENT', 'ITEM', 'EVALUATION', 'RENDERER'];
const rejectionCodes = ['SOURCE_NOT_BOUND', 'RECEIPT_NOT_RECOGNIZED', 'RECEIPT_PENDING',
    'RECEIPT_UNKNOWN', 'RECEIPT_FAILED', 'RECEIPT_STATE_INVALID', 'PROOF_ALREADY_CONSUMED', 'RECOGNIZER_THROW'];
const phases = ['ACTIVE', 'RETIRING', 'FINALIZED', 'RELEASED', 'BOUND_PHASE_UNKNOWN', 'UNBOUND'];
const entries = ['DIRECT_SNAPSHOT', 'REGISTRY_SNAPSHOT', 'REGISTRY_RETIRE', 'RUNTIME_RELEASE',
    'TIMER_BEFORE', 'TIMER_AFTER', 'DEFERRED_DRAIN', 'READ_TIMER_BEFORE', 'READ_TIMER_AFTER', 'BRIDGE_DRAIN'];

function createReader(options = {}) {
    const reader = base(options);
    if (options.diagnostics !== true) return reader;
    function edit(name, change) {
        const file = 'src/' + name + '.js';
        let source = reader.read(file).replaceAll('\r\n', '\n');
        change((before, after) => {
            if (source.split(before).length !== 2) throw Error('Proof lifecycle anchor changed: ' + name);
            source = source.replace(before, () => after);
        });
        reader.virtual[file] = source;
    }

    edit('acquisition-owner', once => {
        once("const messages = parseResponse(ticket, payload, 'live')",
            "const messages = parseResponse(ticket, payload, 'live', sourceProfile === 'D_DEV')");
        once('function parseResponse(ticket, payload, mode)', 'function parseResponse(ticket, payload, mode, countOmittedLiveActions = false)');
        once('audit.trace = create.call(core, { slots: true });',
            'audit.trace = create.call(core, { slots: true, countOmittedLiveActions });');
    });
    edit('chat-read-core', once => {
        once('const source = response?.continuationContents?.liveChatContinuation?.actions;',
            'const liveChat = response?.continuationContents?.liveChatContinuation;\n        const source = liveChat?.actions;');
        once("            if (!Array.isArray(source)) failTrace(trace, 'MISSING_ACTIONS');",
            `            if (trace.countOmittedLiveActions && source === undefined && liveChat &&
                !('actions' in liveChat)) {
                // This validated Live response selected the parser's existing
                // zero-visit path. Record absence, not an observed empty array.
                trace.actionInput = 'OMITTED';
                trace.outerActionCount = 0;
            } else if (!Array.isArray(source)) failTrace(trace, 'MISSING_ACTIONS');`);
        once('    function createLiveParserTrace() {\n        const handle = createReplayParserTrace({ slots: true });\n        replayParserTraces.get(handle).mode = \'live\';',
            `    function createLiveParserTrace(options = {}) {
        const handle = createReplayParserTrace({ slots: true });
        const trace = replayParserTraces.get(handle);
        trace.mode = 'live';
        if (options.countOmittedLiveActions === true) trace.countOmittedLiveActions = true;`);
    });
    edit('ten-stage-collector', once => {
        once('    function drain() {', `    function rejected(kind, code, entry, source, proof) {
        if (!faults.size && devReport) try {
            devReport('COLLECTOR_REJECTION', 'DENIED_POLICY', kind.toUpperCase() + '_' + code);
            devReport('COLLECTOR_DRAIN_ENTRY', 'DENIED_POLICY', entry);
            const phase = source ? source.devPhase?.(proof) ?? 'BOUND_PHASE_UNKNOWN' : 'UNBOUND';
            devReport('COLLECTOR_SOURCE_PHASE', 'DENIED_POLICY', phase);
        } catch { /* Diagnostics cannot alter the proof verdict. */ }
        return Error('PROOF_UNFINALIZED_OR_FOREIGN');
    }
    function drain(entry) {`);
        once(`                    const receipt = sources.get(kind)?.recognize(proof);
                    if (!receipt || receipt.state !== 'FINAL_DELIVERED' || consumed.has(proof)) throw Error('PROOF_UNFINALIZED_OR_FOREIGN');`,
            `                    const source = sources.get(kind);
                    if (!source) throw rejected(kind, 'SOURCE_NOT_BOUND', entry, source, proof);
                    let receipt, state;
                    try { receipt = source.recognize(proof); state = receipt?.state; }
                    catch (error) {
                        rejected(kind, 'RECOGNIZER_THROW', entry, source, proof);
                        throw error; // Keep the existing sticky verdict for throws.
                    }
                    const code = !receipt ? 'RECEIPT_NOT_RECOGNIZED' : state === 'PENDING' ? 'RECEIPT_PENDING' :
                        state === 'UNKNOWN' ? 'RECEIPT_UNKNOWN' : state === 'FAILED' ? 'RECEIPT_FAILED' :
                        state !== 'FINAL_DELIVERED' ? 'RECEIPT_STATE_INVALID' :
                        consumed.has(proof) ? 'PROOF_ALREADY_CONSUMED' : null;
                    if (code) throw rejected(kind, code, entry, source, proof);`);
        once('function snapshot(scope) {\n        drain();', "function snapshot(scope, entry = 'DIRECT_SNAPSHOT') {\n        drain(entry);");
        once('function retireComplete() {\n        drain();', "function retireComplete(entry = 'REGISTRY_RETIRE') {\n        drain(entry);");
    });
    edit('runtime-source-registry', once => {
        once('recognize: proof => recognize(kind, proof),',
            `recognize: proof => recognize(kind, proof),
            devPhase(proof) {
                const route = routes.get(proof);
                return route?.kind === kind ? route.record.phase : undefined;
            },`);
        once('    function drain() {', "    function drain(entry = 'REGISTRY_SNAPSHOT') {");
        once('dependencies.collector.snapshot();', 'dependencies.collector.snapshot(undefined, entry);');
        once('function release(identity) {\n        drain();', "function release(identity) {\n        drain('RUNTIME_RELEASE');");
    });
    edit('production-content', once => {
        once(`                        drain();
                        try { returned = callback(); }
                        finally {
                            drain();`, `                        drain('READ_TIMER_BEFORE');
                        try { returned = callback(); }
                        finally {
                            drain('READ_TIMER_AFTER');`);
        once('drainQueued = false; drain();', "drainQueued = false; drain('DEFERRED_DRAIN');");
        once('    function drain() {', "    function drain(entry = 'BRIDGE_DRAIN') {");
        once('            registry.drain();', '            registry.drain(entry);');
        once('drain(); try { return callback(...args); } finally { drain(); }',
            "drain('TIMER_BEFORE'); try { return callback(...args); } finally { drain('TIMER_AFTER'); }");
    });
    edit('d1-console', once => {
        once("'CONTENT_FIRST_FAULT SCHEDULER_FIRST_FAULT", "'COLLECTOR_REJECTION COLLECTOR_DRAIN_ENTRY COLLECTOR_SOURCE_PHASE CONTENT_FIRST_FAULT SCHEDULER_FIRST_FAULT");
        once(' ENTRY_SETUP_FAILED ', ' ' + [...phases, ...entries,
            ...kinds.flatMap(kind => rejectionCodes.map(code => kind + '_' + code))].join(' ') + ' ENTRY_SETUP_FAILED ');
    });
    return reader;
}

module.exports = {createReader};
