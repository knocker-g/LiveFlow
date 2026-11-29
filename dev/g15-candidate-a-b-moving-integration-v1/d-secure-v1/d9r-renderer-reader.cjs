'use strict';
const {createReader: base} = require('./d9r-plus-reader.cjs');

const faults = [
    'PROOF_COUNTER_OVERFLOW', 'FAULT_RECEIVER_FAILED', 'OBSERVER_INVALID', 'IDENTITY_INVALID',
    'REGISTRY_EXHAUSTED', 'CLEANUP_UNPROVEN', 'PROOF_REENTRANT', 'PROOF_RECEIVER_ASYNC',
    'TERMINAL_RECEIVER_FAILED', 'COMMIT_RECEIVER_FAILED', 'PRODUCT_OWNERSHIP_UNKNOWN',
    'CLEANUP_FAILED', 'SETTLEMENT_UNOBSERVABLE', 'RENDER_FAILED', 'RUNTIME_RECEIVER_FAILED'
];

function createReader(options = {}) {
    const reader = base(options);
    if (options.diagnostics !== true) return reader;
    function edit(name, change) {
        const file = 'src/' + name + '.js';
        let source = reader.read(file).replaceAll('\r\n', '\n');
        const once = (before, after) => {
            if (source.split(before).length !== 2) throw Error('Renderer correction anchor ' + name + ': ' + before);
            source = source.replace(before, () => after);
        };
        change(once, () => source);
        reader.virtual[file] = source;
    }
    edit('youtube-chat', (once, read) => {
        const from = read().indexOf('        function issuedProof() {');
        const to = read().indexOf('        function attachOverlay(player, productLease) {', from);
        assertRange(from, to);
        const section = read().slice(from, to);
        const sites = section.match(/faults\.add\(/g) ?? [];
        if (sites.length !== 7) throw Error('Renderer sticky fault path changed');
        once(section, section.replaceAll('faults.add(', 'latchFault('));
        once('        function issuedProof() {', `        function latchFault(reason) {
            const first = faults.size === 0;
            faults.add(reason);
            if (first && dependencies.devNativeSettlement) {
                try { dependencies.d4Diagnostics?.('RENDERER_FIRST_FAULT', 'DENIED_POLICY', reason); }
                catch { /* Diagnostic output cannot alter the Renderer. */ }
            }
        }
        function issuedProof() {`);
        once('        devDenyImages: privateBridge?.devIsSuccessor === true,', `        devDenyImages: privateBridge?.devIsSuccessor === true,
        devNativeSettlement: privateBridge?.devIsSuccessor === true,`);
        once(`            const finished = animation.finished;
            if (productAttempt) {`, `            let finished;
            try { finished = animation.finished; }
            catch (error) {
                if (productAttempt && dependencies.devNativeSettlement)
                    fault(observation?.identity || null, 'SETTLEMENT_UNOBSERVABLE');
                throw error;
            }
            if (productAttempt && dependencies.devNativeSettlement) {
                const clean = () => productAttempt.clean();
                try {
                    // The captured Promise intrinsic checks the receiver's
                    // brand across realms without invoking its own then.
                    const next = nativeThen.call(finished,
                        () => { productAttempt.settled('FINISHED'); clean(); },
                        () => { productAttempt.settled('REJECTED'); clean(); });
                    nativeThen.call(next, undefined, () => { if (!productAttempt.cleanupAttempted) clean(); });
                } catch {
                    productAttempt.native = 'UNKNOWN';
                    fault(observation?.identity || null, 'SETTLEMENT_UNOBSERVABLE');
                    return { status: 'drop' };
                }
            } else if (productAttempt) {`);
    });
    edit('production-content', once => once('closeBridge:()=>{dev.disposeA(); self.retire();},',
        'closeBridge:()=>{dev.disposeA(); self.retire();}, report:successor?dev.diagnose:undefined,'));
    edit('dev-full-l1', once => {
        once('rendererState, queue })', 'rendererState, queue, report })');
        once(' function inspect(){', ` function rendererDenied(status, phase){
   try {
     report?.('RENDERER_RETIREMENT','DENIED_POLICY',phase);
     if(status.faults?.length)report?.('RENDERER_RETIREMENT','DENIED_POLICY',status.faults[0]);
   } catch { /* Lifecycle proof and state stay authoritative. */ }
   fail('RENDERER_UNKNOWN');
 }
 function inspect(){`);
        once("if(native.state!=='OBSERVING'){fail('RENDERER_UNKNOWN');", "if(native.state!=='OBSERVING'){rendererDenied(native,'RENDERER_BEFORE_FINAL_CLEANUP');");
        once("if(rs.state!=='OBSERVING'){fail('RENDERER_UNKNOWN');", "if(rs.state!=='OBSERVING'){rendererDenied(rs,'RENDERER_AFTER_FINAL_CLEANUP');");
    });
    edit('d1-console', once => {
        once("'RETIREMENT CONTENT_START", "'RENDERER_FIRST_FAULT RENDERER_RETIREMENT RETIREMENT CONTENT_START");
        once(' ENTRY_SETUP_FAILED ', ' ' + [...faults, 'RENDERER_BEFORE_FINAL_CLEANUP',
            'RENDERER_AFTER_FINAL_CLEANUP'].join(' ') + ' ENTRY_SETUP_FAILED ');
    });
    return reader;
}

function assertRange(from, to) {
    if (from < 0 || to <= from) throw Error('Renderer fault scope changed');
}

module.exports = {createReader};
