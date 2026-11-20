'use strict';
// DEV-private composition. Inputs must be captured from the actual Original
// factories before use. No page/message parser, issuer, transport, or timers.
function createFullL1({ owner, ownerPort, scopeView, scopeBinding, document, route,
 renderer, rendererEpoch, closeBridge, rendererState, queue }) {
 const initial=ownerPort?.readLifetime?.();
 if(!initial || !initial.owner || initial.document!==document || initial.binding!==scopeBinding ||
 scopeBinding.document!==document || renderer.ownsEpoch(rendererEpoch)!==true || !route ||
 typeof closeBridge!=='function' || typeof queue!=='function')return null;
 const identity=Object.freeze({owner:initial.owner,document,binding:initial.binding,rendererEpoch,
   route:Object.freeze({...route})});
 if(ownerPort.localReadActivities?.beginDevPresentation()!==true)return null;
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
   try{closeBridge();
     // Cancel requests do not certify completion. Actual renderer finished
     // handlers must remove their original records before final visual disposal.
     for(const value of rendererState.activeDanmaku.values())value.animation?.cancel();
     return true;}
   catch{return fail('TEARDOWN_FAILED');}finally{busy=false;}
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
     if(life.pendingFault||scope.collectorFault||scope.discardedIncomplete!==0||!Array.isArray(items)||!capturedLeases.size){fail('SCOPE_BINDING_UNKNOWN');return Object.freeze({state,reason,identity});}
     if(items.length || scope.incomplete || !scope.scopes.length || scope.scopes.some(s=>!s.terminal||s.state!=='CLOSED'||s.accounting!=='PRIVATE_COMPLETE'||!['VERIFIED','EMPTY_VERIFIED'].includes(s.pendingProof)))
       return Object.freeze({state,reason:'SCOPE_PENDING',identity});
     for(const [lease,a]of capturedLeases)if(scopeView.resolveProductLease(lease)!==null ||
       owner.isProductPresentationCurrent(lease)!==false || a.document!==document){fail('COMMIT_RIGHTS_REMAIN');return Object.freeze({state,reason,identity});}
     if(!presentationEnded){if(ownerPort.localReadActivities.endDevPresentation()!==true){fail('PRESENTATION_ROOT_UNKNOWN');return Object.freeze({state,reason,identity});}presentationEnded=true;}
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
     receipt=Object.freeze({});issued.set(receipt,Object.freeze({identity,kind:'DEV_FULL_LOCAL_L1',localReadSettled:true,
       scopeRetired:true,rendererCleaned:true,commitRightsRevoked:true,remotePhysicalCompletion:'NOT_PROVEN'}));
     state='CLOSED';reason='COMPLETE';return Object.freeze({state,reason,identity});
   }catch{fail('INSPECTION_UNKNOWN');return Object.freeze({state,reason,identity});}finally{busy=false;}
 }
 return Object.freeze({bindLease,begin,inspect,receipt(){inspect();return state==='CLOSED'?receipt:null;},
   recognize:r=>issued.get(r)||null,identity});
}
module.exports=Object.freeze({createFullL1});
