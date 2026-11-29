'use strict';
const {createReader: base} = require('./d9r-renderer-reader.cjs');

const identityCodes = [
    'I1_REGISTRATION_INPUT', 'I2_ATTEMPT_DUPLICATE', 'I3_ATTEMPT_UNRECOGNIZED',
    'I4_ATTEMPT_RECOGNIZER_THROW', 'I5_SCOPE_NOT_OWNED', 'I6_LEASE_UNRECOGNIZED', 'I7_LEASE_ALREADY_USED'
];
const bindingCodes = [
    'ORIGINAL_ITEM_MISSING', 'CONTENT_PROOF_MISSING', 'CONTENT_PROOF_PENDING', 'CONTENT_PROOF_UNKNOWN',
    'REQUEST_MISSING', 'REQUEST_ITEM_MISMATCH', 'ATTEMPT_BINDING_MISSING', 'REGISTRY_NOTIFICATION_SUPPRESSED',
    'ATTEMPT_REGISTRATION_THROW', 'DIAGNOSTIC_LEASE_MISSING'
];

function createReader(options = {}) {
    const reader = base(options);
    if (options.diagnostics !== true) return reader;
    const reasons = new Set([...identityCodes, ...bindingCodes, 'COLLECTOR_FAILED', 'UNKNOWN_UPSTREAM_FAULT']);
    function edit(name, change) {
        const file = 'src/' + name + '.js';
        let source = reader.read(file).replaceAll('\r\n', '\n');
        function once(before, after) {
            if (source.split(before).length !== 2) throw Error('Identity correction anchor ' + name + ': ' + before);
            source = source.replace(before, () => after);
        }
        change(once, () => source);
        reader.virtual[file] = source;
    }
    function literals(source, pattern) {
        for (const value of source.matchAll(pattern)) reasons.add(value[1]);
    }
    edit('runtime-source-registry', (once, read) => {
        const codes = [...read().matchAll(/(?:fault\(|throw Error\()'([A-Z_]+)'/g)].map(match => match[1]);
        for (const code of codes) reasons.add(code);
        once('function createRuntimeSourceRegistry({ owner, onProof })',
            'function createRuntimeSourceRegistry({ owner, onProof, devReconcileAttempts = false, devReport })');
        once('    const fault = reason => { faults.add(reason); };', `    const fault = reason => {
        const first = faults.size === 0;
        faults.add(reason);
        if (first)try {
            devReport?.('REGISTRY_FIRST_FAULT','DENIED_POLICY',${JSON.stringify([...new Set(codes)])}.includes(reason)?reason:'UNKNOWN_UPSTREAM_FAULT');
        } catch {}
    };`);
        once('        if (faults.size) return;', `        if (faults.size) {
            if (kind === 'item')try { devReport?.('ATTEMPT_BINDING','DENIED_POLICY','REGISTRY_NOTIFICATION_SUPPRESSED'); } catch {}
            return;
        }`);
        once('const source = scheduler.createPrivateSchedulerRuntime(options,',
            'const source = scheduler.createPrivateSchedulerRuntime(devReport ? {...options, devSourceFault:devReport} : options,');
        once('    function consume(entry) {', `    function releaseRejectedAttempt(o) {
        const result = o.result;
        if (!devReconcileAttempts || faults.size || !o.attempt || !o.rejected || o.commit ||
            o.confirmed || result?.identity.attempt !== o.attempt || result.created !== false ||
            !['drop', 'defer'].includes(result.status)) return;
        // Both receipts were finalized and consumed by Collector. Only
        // release this exact no-native attempt, preserving Item ownership.
        attempts.delete(o.attempt);
        o.attempt = null;
        o.rejected = false;
        o.result = null;
    }
    function consume(entry) {`);
        once("} else if (receipt.kind === 'RENDER_RESULT') o.result = receipt;",
            "} else if (receipt.kind === 'RENDER_RESULT') {\n                o.result = receipt; releaseRejectedAttempt(o);\n            }");
        once("} else if (e.type === 'LAUNCH_REJECTED') o.rejected = true;",
            `} else if (e.type === 'LAUNCH_REJECTED') {
            if (devReconcileAttempts && (o.attempt !== e.attempt || o.rejected || o.commit)) throw Error('ATTEMPT_IDENTITY');
            o.rejected = true;
            releaseRejectedAttempt(o);
        }`);
    });
    edit('ten-stage-collector', (once, read) => {
        literals(read().split('const fixedFaults = new Set([')[1].split(']);')[0], /'([A-Z_]+)'/g);
        for (const kind of ['audit', 'transition', 'temporal', 'content', 'item', 'evaluation', 'renderer'])
            for (const prefix of ['SOURCE_FAULT_', 'SOURCE_NOTIFICATION_MISSING_', 'SOURCE_UNKNOWN_'])
                reasons.add(prefix + kind);
        once('function createTenStageCollector({ core, ownerPort, retirement })',
            'function createTenStageCollector({ core, ownerPort, retirement, devReport })');
        once("    const fault = reason => { faults.add(fixedFaults.has(reason) ? reason : 'COLLECTOR_FAILED'); };", `    const fault = reason => {
        const first = faults.size === 0;
        const code = fixedFaults.has(reason) ? reason : 'COLLECTOR_FAILED';
        faults.add(code);
        if (first)try { devReport?.('COLLECTOR_FIRST_FAULT','DENIED_POLICY',code); } catch {}
    };`);
    });
    edit('scheduler-runtime', (once, read) => {
        const section = read().slice(read().indexOf('    function createPrivateSchedulerRuntime('),
            read().indexOf('    const api = { createSchedulerRuntime,'));
        literals(section, /faults\.add\('([A-Z_]+)'\)/g);
        once(section, section.replaceAll('faults.add(', 'sourceFault(').replace('        const faults = new Set();',
            `        const faults = new Set();
        function sourceFault(reason) {
            const first = faults.size === 0;
            faults.add(reason);
            if (first)try { options.devSourceFault?.('SCHEDULER_FIRST_FAULT','DENIED_POLICY',reason); } catch {}
        }`));
    });
    edit('production-content', once => {
        once('    const originalItems = new WeakMap(), attemptBindings = new WeakMap();', `    const originalItems = new WeakMap(), attemptBindings = new WeakMap();
    const upstreamReport = successor ? (stage, result, reason) => {
        try { dev?.diagnose?.(stage, result, reason); } catch {}
    } : undefined;`);
        once('    const privateEntry = Object.freeze({', `    const privateEntry = Object.freeze({
        ...(successor ? {devFault(reason){upstreamReport('CONTENT_FIRST_FAULT','DENIED_POLICY',reason);}} : {}),`);
        once('registry = createRuntimeSourceRegistry({ owner: portValue.readLifetime().owner,',
            'registry = createRuntimeSourceRegistry({ owner: portValue.readLifetime().owner, devReconcileAttempts:!!successor, devReport:upstreamReport,');
        once('collector = createTenStageCollector({ core, ownerPort: portValue, retirement });',
            'collector = createTenStageCollector({ core, ownerPort: portValue, retirement, devReport:upstreamReport });');
        once(`                        if (original && hooks.content.recognizeProof(original.proof)?.state === 'FINAL_DELIVERED')
                            attemptBindings.set(event.attempt, original);`, `                        const receipt = original && hooks.content.recognizeProof(original.proof);
                        if (receipt?.state === 'FINAL_DELIVERED') attemptBindings.set(event.attempt, original);
                        else if (upstreamReport) upstreamReport('ATTEMPT_BINDING','DENIED_POLICY',!original?'ORIGINAL_ITEM_MISSING':
                            !receipt?'CONTENT_PROOF_MISSING':receipt.state==='PENDING'?'CONTENT_PROOF_PENDING':'CONTENT_PROOF_UNKNOWN');`);
        once(`        } catch (_) { fault(); }
        const prepared = hooks.renderer.prepareDanmaku`, `        } catch (_) {
            upstreamReport?.('ATTEMPT_REGISTRATION','DENIED_POLICY','ATTEMPT_REGISTRATION_THROW');
            fault();
        }
        if (upstreamReport && !diagnosticLease) {
            upstreamReport('DIAGNOSTIC_LEASE','DENIED_POLICY','DIAGNOSTIC_LEASE_MISSING');
            upstreamReport('ATTEMPT_BINDING','DENIED_POLICY',!event?'REQUEST_MISSING':
                event.item.payload!==entry?'REQUEST_ITEM_MISMATCH':!original?'ATTEMPT_BINDING_MISSING':'DIAGNOSTIC_LEASE_MISSING');
        }
        const prepared = hooks.renderer.prepareDanmaku`);
    });
    edit('youtube-chat', (once, read) => {
        const content = read().slice(read().indexOf('    function createContentHandoff('));
        literals(content, /fault\('([A-Z_]+)'\)/g);
        once("                faults.add(reason);\n                try { privateEntry.onFault?.(reason);",
            "                const first = !faults.size;\n                faults.add(reason);\n" +
            "                if (first)try { privateEntry.devFault?.(reason); } catch {}\n" +
            "                try { privateEntry.onFault?.(reason);");
        once('        function registerAttempt(scope, pendingOwner, attempt) {', `        function rejectIdentity(reason) {
            if (dependencies.devNativeSettlement)
                try { dependencies.d4Diagnostics?.('ATTEMPT_REGISTRATION','DENIED_POLICY',reason); } catch {}
            fault(null, 'IDENTITY_INVALID');
        }
        function registerAttempt(scope, pendingOwner, attempt) {`);
        once("typeof recognizeAttempt !== 'function') { fault(null, 'IDENTITY_INVALID'); return null; }",
            "typeof recognizeAttempt !== 'function') { rejectIdentity('I1_REGISTRATION_INPUT'); return null; }");
        once("if (registeredAttempts.has(attempt)) { fault(null, 'IDENTITY_INVALID'); return null; }",
            "if (registeredAttempts.has(attempt)) { rejectIdentity('I2_ATTEMPT_DUPLICATE'); return null; }");
        once("recognizeAttempt(scope, pendingOwner, attempt) !== true) { fault(null, 'IDENTITY_INVALID'); return null; }",
            "recognizeAttempt(scope, pendingOwner, attempt) !== true) { rejectIdentity('I3_ATTEMPT_UNRECOGNIZED'); return null; }");
        once("} catch (_) { fault(null, 'IDENTITY_INVALID'); return null; }",
            "} catch (_) { rejectIdentity('I4_ATTEMPT_RECOGNIZER_THROW'); return null; }");
        once("if (!scopeOwned(scope)) { fault(null, 'IDENTITY_INVALID'); return null; }",
            "if (!scopeOwned(scope)) { rejectIdentity('I5_SCOPE_NOT_OWNED'); return null; }");
        once("if (!registered || registered.used) fault(null, 'IDENTITY_INVALID');",
            "if (!registered || registered.used) rejectIdentity(registered ? 'I7_LEASE_ALREADY_USED' : 'I6_LEASE_UNRECOGNIZED');");
    });
    edit('d1-console', once => {
        once("'RENDERER_FIRST_FAULT RENDERER_RETIREMENT", "'CONTENT_FIRST_FAULT SCHEDULER_FIRST_FAULT REGISTRY_FIRST_FAULT COLLECTOR_FIRST_FAULT ATTEMPT_BINDING ATTEMPT_REGISTRATION DIAGNOSTIC_LEASE RENDERER_FIRST_FAULT RENDERER_RETIREMENT");
        once(' ENTRY_SETUP_FAILED ', ' ' + [...reasons].join(' ') + ' ENTRY_SETUP_FAILED ');
    });
    return reader;
}

module.exports = {createReader};
