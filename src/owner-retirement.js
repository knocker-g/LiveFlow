'use strict';
// Proves that an owner has completely ended before another may start. Inputs are captured from the actual
// factories before use. No page/message parser, issuer, transport, or timers.
function createOwnerRetirement({ owner, ownerPort, scopeView, scopeBinding, document, route,
 renderer, rendererEpoch, closeBridge, rendererState, queue }) {
 const initial=ownerPort?.readLifetime?.();
 if(!initial || !initial.owner || initial.document!==document || initial.binding!==scopeBinding ||
 scopeBinding.document!==document || renderer.ownsEpoch(rendererEpoch)!==true || !route ||
 typeof closeBridge!=='function' || typeof queue!=='function')return null;
 const identity=Object.freeze({owner:initial.owner,document,binding:initial.binding,rendererEpoch,
   route:Object.freeze({...route})});
 if(ownerPort.localReadActivities?.beginPresentation()!==true)return null;
 let state='OPEN',busy=false,receipt=null,localReceipt=null,reason='NONE',visualCleaned=false,presentationEnded=false;
 const issued=new WeakMap(), capturedLeases=new Map();
 function bindLease(lease){
   if(state!=='OPEN')return false;
   const a=scopeView.resolveProductLease(lease);
   if(!a || a.document!==document || !a.scope || !a.pendingOwner)return false;
   if(a.pendingOwner.document!==route.documentId || a.pendingOwner.target!==scopeBinding.targetId)return false;
   capturedLeases.set(lease,a);return true;
 }
 function fail(r){state='UNKNOWN_DENY';reason=r;return false;}
 function begin(){
   if(state==='CLOSED'||state==='EXITING')return true;
   if(state!=='OPEN'||busy)return false;
   state='EXITING';busy=true;
   try{
     // A fresh accounting token owns irreversible retirement cleanup only.
     // The closed transport fence still prevents every new READ and launch.
     if (presentationEnded) {
       if (!ownerPort.localReadActivities.beginPresentation()) return fail('PRESENTATION_ROOT_UNKNOWN');
       presentationEnded = false;
     }
     closeBridge();
     // Cancel requests do not certify completion. Actual renderer finished
     // handlers must remove their original records before final visual disposal.
     for(const {animation} of rendererState.activeDanmaku.values())if(animation){animation.cancel();try{animation.effect=null;}catch{/* It only stays in memory. */}}
     return true;}
   catch{return fail('TEARDOWN_FAILED');}finally{busy=false;}
 }
 function endFencedPresentation(token, producers){
   if (state !== 'OPEN' || busy || presentationEnded || !ownerPort.transportFenced(token))
       return false;
   if (typeof producers !== 'function' || producers() !== true) return false;
   const life = ownerPort.readLifetime();
   const exit = ownerPort.localReadExit.status();
   const native = renderer.observationStatus();
   if (life.owner !== identity.owner || life.binding !== identity.binding || life.document !== document ||
       life.inFlight || life.delivering || life.readTimerPending || life.deadlinePending || life.bootstrapPending ||
       life.pendingFault || life.pendingDelivery || life.terminalizing || life.terminalFinalized)
       return false;
   if (exit.state !== 'OPEN' || exit.executing ||
       Object.entries(exit.counts).some(([kind,count])=>count !== (kind === 'SOURCE_CALLBACK' ? 1 : 0)))
       return false;
   if (!renderer.ownsEpoch(rendererEpoch) || native.state !== 'OBSERVING' || native.unresolved !== 0 ||
       renderer.isProofDelivering() || rendererState.activeDanmaku.size || queue().length ||
       [...capturedLeases].some(([lease])=>scopeView.resolveProductLease(lease) !== null))
       return false;
   if (!ownerPort.localReadActivities.endPresentation()) {
       return fail('PRESENTATION_ROOT_UNKNOWN');
   }
   presentationEnded = true;
   const clear=Object.values(ownerPort.localReadExit.status().counts).every(count=>count===0);
   return clear;
 }
 function resumeFencedPresentation(token){
   if(state!=='OPEN'||busy||!presentationEnded||!ownerPort.transportFenced(token)||!ownerPort.localReadActivities.beginPresentation())return false;
   presentationEnded=false;
   return ownerPort.resumeFencedTransport(token);
 }
 function inspect(){
   if(state==='CLOSED')return Object.freeze({state,reason,identity});
   if(state!=='EXITING'||busy)return Object.freeze({state,reason,identity});
   busy=true;
   try{
     const life=ownerPort.readLifetime();
     if(life.owner!==identity.owner||life.document!==document||life.binding!==identity.binding||!renderer.ownsEpoch(rendererEpoch)){
       fail('IDENTITY_UNKNOWN');return Object.freeze({state,reason,identity});}
     if(life.phase!=='TERMINAL'||!life.terminalFinalized||life.inFlight||life.delivering||life.readTimerPending||
       life.deadlinePending||life.bootstrapPending||life.pendingDelivery||life.terminalizing)return Object.freeze({state,reason:'OWNER_PENDING',identity});
     const read=owner.localReadExit.status();
     if(read.state==='FAULTED'){fail('READ_ACCOUNTING_UNKNOWN');return Object.freeze({state,reason,identity});}
     const native=renderer.observationStatus();
     if([...rendererState.activeDanmaku.values()].some(v=>v.productAttempt?.cleanupThrew||v.productAttempt?.native==='UNKNOWN')){
       fail('NATIVE_OR_CLEANUP_UNKNOWN');return Object.freeze({state,reason,identity});}
     if(native.state!=='OBSERVING'){fail('RENDERER_UNKNOWN');return Object.freeze({state,reason,identity});}
     if(native.unresolved||rendererState.activeDanmaku.size||renderer.isProofDelivering())return Object.freeze({state,reason:'NATIVE_SETTLEMENT_PENDING',identity});
     if(!visualCleaned){renderer.cleanupOverlay();visualCleaned=true;}
     const scope=scopeView.status(),items=queue();
     const zero=!capturedLeases.size&&scopeView.sealNeverIssued?.(identity,life,read);
     const zeroProof=zero&&scopeView.recognizeZero(zero);
     const neverIssued=zeroProof?.identity===identity&&zeroProof.kind==='NEVER_ISSUED_TERMINAL';
     if(life.pendingFault||scope.collectorFault||scope.discardedIncomplete!==0||!Array.isArray(items)||(!capturedLeases.size&&!neverIssued)){fail('SCOPE_BINDING_UNKNOWN');return Object.freeze({state,reason,identity});}
     if(items.length || (!neverIssued&&(scope.incomplete || !scope.scopes.length)) || scope.scopes.some(s=>!s.terminal||s.state!=='CLOSED'||s.accounting!=='PRIVATE_COMPLETE'||!['VERIFIED','EMPTY_VERIFIED'].includes(s.pendingProof)))
       return Object.freeze({state,reason:'SCOPE_PENDING',identity});
     for(const [lease,a]of capturedLeases)if(scopeView.resolveProductLease(lease)!==null ||
       owner.isProductPresentationCurrent(lease)!==false || a.document!==document){fail('COMMIT_RIGHTS_REMAIN');return Object.freeze({state,reason,identity});}
     if(!presentationEnded){if(ownerPort.localReadActivities.endPresentation()!==true){fail('PRESENTATION_ROOT_UNKNOWN');return Object.freeze({state,reason,identity});}presentationEnded=true;}
     if(!localReceipt){localReceipt=owner.localReadExit.takeReceipt();if(!localReceipt)return Object.freeze({state,reason:'READ_PENDING',identity});
       if(!owner.localReadExit.consumeReceipt(localReceipt)){fail('READ_RECEIPT_UNKNOWN');return Object.freeze({state,reason,identity});}}
     const rs=renderer.observationStatus();
     if(rs.state!=='OBSERVING'){fail('RENDERER_UNKNOWN');return Object.freeze({state,reason,identity});}
     if(rs.unresolved!==0||renderer.isProofDelivering()||rendererState.activeDanmaku.size||rendererState.overlayRoot||
       rendererState.overlaySurface||rendererState.phase3Runtime||rendererState.laneStates.length)
       return Object.freeze({state,reason:'RENDERER_PENDING',identity});
     const tail=owner.localReadExit.status();
     if(tail.state!=='RECEIPT_CONSUMED'||tail.executing||Object.values(tail.counts).some(n=>n!==0)){
       fail('CALLBACK_ACCOUNTING_UNKNOWN');return Object.freeze({state,reason,identity});}
     receipt=Object.freeze({});issued.set(receipt,Object.freeze({identity,kind:'FULL_LOCAL_RETIREMENT',localReadSettled:true,
       scopeRetired:true,rendererCleaned:true,commitRightsRevoked:true,remotePhysicalCompletion:'NOT_PROVEN'}));
     state='CLOSED';reason='COMPLETE';return Object.freeze({state,reason,identity});
   }catch{fail('INSPECTION_UNKNOWN');return Object.freeze({state,reason,identity});}finally{busy=false;}
 }
 function evaluate(){
   const snapshot=inspect();
   return Object.freeze({state:snapshot.state,reason:snapshot.reason,receipt:snapshot.state==='CLOSED'?receipt:null});
 }
 return Object.freeze({bindLease,begin,inspect,evaluate,endFencedPresentation,resumeFencedPresentation,receipt:()=>evaluate().receipt,
   recognize:r=>issued.get(r)||null,identity});
}
module.exports=Object.freeze({createOwnerRetirement});
