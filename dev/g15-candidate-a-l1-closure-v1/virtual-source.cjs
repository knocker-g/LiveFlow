'use strict';
// DEV-only source deltas. Every anchor must match once; Product disk is untouched.
function once(s,a,b){if(s.split(a).length!==2)throw Error('SOURCE_ANCHOR_MISMATCH');return s.replace(a,b);}
function content(s){s=once(s,'    function drain() {\n        if (!diagnosticActive) return;',
 '    function drain() {\n        if (ownerPort?.isProofDelivering() || hooks?.content.isProofDelivering() || hooks?.renderer.isProofDelivering()) return;\n        if (!diagnosticActive) return;');
 return once(s,'        return hooks.renderer.prepareDanmaku(entry.message, entry.generation, entry.video, geometry,\n            entry.settingsSnapshot, diagnosticLease, entry.productLease);',
 '        const prepared = hooks.renderer.prepareDanmaku(entry.message, entry.generation, entry.video, geometry,\n            entry.settingsSnapshot, diagnosticLease, entry.productLease);\n        return prepared && Object.freeze({ ...prepared, start() { try { return prepared.start(); } finally { const proof=hooks.renderer.proofForAttempt(event?.attempt); if (proof) registry.observeRenderer(proof); } } });');
}
function owner(s){
 s=once(s,'    let readRoot = null, terminalActivity = null, drainActivity = null, callbackActivity = null;',
 '    let readRoot = null, terminalActivity = null, drainActivity = null, callbackActivity = null, devPresentationRoot = null;');
 s=s.replaceAll('readRoot || terminalActivity || drainActivity || callbackActivity','readRoot || terminalActivity || drainActivity || callbackActivity || devPresentationRoot');
 return once(s,'    const localReadActivities = Object.freeze({','    const localReadActivities = Object.freeze({\n        beginDevPresentation() { if (devPresentationRoot) return false; devPresentationRoot = readExit.producers.SOURCE_CALLBACK.begin(); return Boolean(devPresentationRoot); },\n        endDevPresentation() { const token=devPresentationRoot; devPresentationRoot=null; return token ? readExit.producers.SOURCE_CALLBACK.complete(token) : false; },');
}
module.exports=Object.freeze({content,owner});
