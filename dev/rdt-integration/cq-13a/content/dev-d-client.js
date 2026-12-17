
﻿'use strict';
// Explicit isolated D startup only. Existing shell/Owner/Scope/Renderer are reused.
const authority=require('./dev-b-authority.js');
const {createAccounting,B2_POLICY}=require('./dev-d-accounting.js');
const {createReconciler,createNavigationReadiness}=require('./dev-d-reconcile.js');
const {exactManifest}=require('./production-manifest.js');
const responsePolicy=require('./dev-d-response-policy.js');
const {validResponsePolicy}=require("./response-body.js");
const installations=new WeakMap();
function startD({api,realm,startContent,createManagementUI,createBridge,b2=false,measure=false,report=()=>{}}){
 report('CONTENT_START','STARTED');
 if(!validResponsePolicy(responsePolicy)||(b2&&(!B2_POLICY||(responsePolicy.maxBytes!==8388608||responsePolicy.basis!=="H1_D8_TEMPORARY_ISOLATED")))){report('CONTENT_START','DENIED_POLICY','RESPONSE_POLICY_UNQUALIFIED');return null;}
 const document=realm.document;if(installations.has(document))return installations.get(document);
 const installationKey=Symbol.for('LiveFlow.DSecureV1.ISOLATED.installation');
 try{if(Object.getOwnPropertyDescriptor(realm,installationKey)||!exactManifest(api.runtime.getManifest())){report('CONTENT_START','DENIED_POLICY','MANIFEST_DENIED');return null;}Object.defineProperty(realm,installationKey,{value:document,configurable:false,writable:false});}catch{report('CONTENT_START','ERROR_UNEXPECTED','STARTUP_EXCEPTION');return null;}
 let stopped=false,queued=false,running=false,again=false,reconciler=null,channel=null,current=null,removeWake=null;
 const navigation=createNavigationReadiness(authority,realm);
 let opportunity=0, budgetOpportunity={};
 let observer=null, mutationWakePending=false;
 function ownedWrite(parent,node,adds,effect) {
    if(typeof observer?.takeRecords!=="function")return effect();
    const before=observer.takeRecords();
    let completed=false;
    try{const result=effect();completed=true;return result;}
    finally{
      const after=observer.takeRecords(), only=after.length===1&&after[0];
      const owned=completed&&only?.type==="childList"&&only.target===parent&&
       only.addedNodes.length===(adds?1:0)&&only.removedNodes.length===(adds?0:1)&&
       (adds?only.addedNodes[0]:only.removedNodes[0])===node;
      if((before.length||after.length&&!owned)&&!mutationWakePending){
       mutationWakePending=true;
       realm.queueMicrotask(()=>{mutationWakePending=false;if(!stopped)sourceWake();});
      }
    }
 }
 const managementUI=createManagementUI({realm,api,write:ownedWrite,
   validRoute:()=>realm.document===document&&!!authority.observeTarget(realm)});
  const d16Scopes=new WeakMap();
  const publishedParks=new WeakSet();
  let fenceObservation=null;
  function diagnostic(record,stage,reason){
   try{report(stage,'PASS',reason,record?d16Scopes.get(record):undefined);}catch{}
  }
  function parkRemoved(record,site,reason){
   publishedParks.delete(record);
   diagnostic(record,'D16_PARK_REMOVAL_SITE',site);
   diagnostic(record,'D16_PARK_INVALIDATED',reason);
  }
  function sourceWake(type,event){
    reconciler?.checkClean(type);
    const pending=current?.replacementAttempt;
    if(pending&&(['seeking','seeked','visibilitychange','yt-navigate-start','yt-navigate-finish','ended'].includes(type)||
        !authority.replayReplacementCurrent(current.candidate)))pending.abort();
    managementUI.schedule();
     if(current?.replacementAttempt)return;
     if(current?.parkedReplacement){
       const observedNavigation=type==='yt-navigate-finish'?navigation.observed():null;
       let fenced,accountingClear,readiness,sameNavigation,leaf;
        const note=reason=>{leaf??=reason;};
       const retainedFinish=!!observedNavigation&&(fenced=current.bridge.transportFenced(current.parkedReplacement.token))&&
        (accountingClear=current.accounting.canRetire(current.key))&&(readiness=authority.replayReplacementReadiness(current.candidate,note))!=='INVALID'&&
        (sameNavigation=navigation.observed()===observedNavigation);
       if(readiness!==undefined)diagnostic(current,'D16_PARK_READINESS',readiness);
       if(!retainedFinish&&['seeking','seeked','yt-navigate-start','yt-navigate-finish','ended'].includes(type)){
        current.parkedReplacement=null;
        const reason=type==='yt-navigate-start'?'NAV_START':type==='seeking'||type==='seeked'?'SEEK':type==='ended'?'ENDED':
         fenced===false?'FENCE_INVALID':accountingClear===false?'ACCOUNTING_INELIGIBLE':
         readiness==='INVALID'?'SOURCE_INVALID':sameNavigation===false?'CURRENTNESS_INVALID':'NAV_FINISH';
        if(reason==='SOURCE_INVALID')diagnostic(current,'D20_READINESS_INVALID_LEAF','SOURCE_WAKE/'+(leaf??'UNKNOWN'));
        parkRemoved(current,'SOURCE_WAKE',reason);
        diagnostic(current,'D16_FALLBACK','PARK_INVALIDATION_FALLBACK');
        closedSourceFallback();
      }
      wake();return;
     }
     if(typeof type==='string')reconciler?.modeHint(type,event?.target);
    opportunity++;
    reconciler?.checkDiscovery();
    reconciler?.checkRecoveryWait();
    reconciler?.checkHeld();
    if(current){current.ownerPort?.observeLiveNavigation?.();const observation=current.observation();if(observation==="INVALID")managementUI.invalidate();current.bridge?.noteDObservation(observation);}
    wake();
   }
 let pinnedRoute=null;
 const records=new WeakMap(),listeners=[];
 let measurementReceipt=null;
 const onMeasurement=b2&&measure ? receipt=>{if(measurementReceipt===null)measurementReceipt=receipt;} : null;
 function wake(){if(stopped)return;if(running){again=true;return;}if(queued)return;queued=true;realm.queueMicrotask(()=>{queued=false;void advance();});}
 function dispose(){if(stopped)return;stopped=true;
   if(publishedParks.has(current))parkRemoved(current,'DOCUMENT_DISPOSE','DISPOSAL');
   current?.replacementAttempt?.abort();managementUI.dispose();reconciler?.dispose();removeWake?.();observer?.disconnect();for(const remove of listeners)remove();
   const coordinator=current?.coordinator;
   if(coordinator){diagnostic(current,'D16_RETIREMENT_CALLER','DISPOSAL');coordinator.begin();}if(current?.mode==='replay')void current.accounting.wake();}
 function closedSourceFallback(){
  reconciler?.invalidateDiscovery();managementUI.invalidate();current?.ownerPort?.abandonLiveFence();current?.ownerPort?.abortDisconnectedRead();
  reconciler?.invalidateRecoveryWait();reconciler?.invalidateHeld();
 }
 function replaceClosedTransport(record,old,token){
  const denied=reason=>{report('R7_LOCAL','DENIED_POLICY',reason,record.candidate);return false;};
   if(!token||record.replacementAttempt||record.readChannel){
    parkRemoved(record,'REPLACEMENT_ENTRY','OTHER_EXISTING_PATH');return denied('R7_ATTEMPT_INELIGIBLE');
   }
   if(!record.accounting.canRetire(record.key)){
    parkRemoved(record,'REPLACEMENT_ENTRY','ACCOUNTING_INELIGIBLE');return denied('R7_ACCOUNTING_NOT_CLEAR');
   }
   if(!authority.replayReplacementCurrent(record.candidate)){
    parkRemoved(record,'REPLACEMENT_ENTRY','CURRENTNESS_INVALID');return denied('R7_REPLACEMENT_CURRENTNESS_DENIED');
   }
  const controller=new realm.AbortController();
  record.replacementAttempt=controller;
  managementUI.invalidate();
  const still=()=>!stopped&&current===record&&record.replacementAttempt===controller&&record.bridge.transportFenced(token);
  let timer;
  const fallback=()=>{record.replacementAttempt=null;wake();};
  try{timer=realm.setTimeout(()=>controller.abort(),5000);}catch{parkRemoved(record,'REPLACEMENT_ENTRY','OTHER_EXISTING_PATH');report('R7_LOCAL','UNKNOWN','R7_ATTEMPT_TIMER_UNKNOWN',record.candidate);fallback();return false;}
   parkRemoved(record,'REPLACEMENT_ENTRY','REPLACEMENT_TRANSITION');
   void authority.replaceReadTransport(api,record.candidate,old,record.ownerPort,still,controller.signal,(result,reason)=>report('R7_REPLACEMENT',result,reason,record.candidate)).then(next=>{
   let activated=false;
   try{
    if(!next)return;
    if(!still()||controller.signal.aborted){report('R7_REPLACEMENT','DENIED_POLICY','R7_ACTIVATION_STALE',record.candidate);return;}
    if(!authority.activateReplacement(record.candidate,next)){report('R7_REPLACEMENT','DENIED_POLICY','R7_ACTIVATION_DENIED',record.candidate);return;}
     record.readChannel=next;
     if(!authority.replayReplacementCurrent(record.candidate)||!record.bridge.resumeFencedTransport(token)){report('R7_REPLACEMENT','DENIED_POLICY','R7_RESUME_DENIED',record.candidate);return;}
    next.onWake(kind=>{if(kind==='READ'&&current===record&&record.readChannel===next&&!next.closed)record.accounting.noteReadBudgetWake();wake();});
    activated=true;
    report('R7_REPLACEMENT','PASS','R7_ACTIVATED',record.candidate);
   }finally{if(!activated){record.readChannel=null;next?.close();}}
  }).catch(()=>{report('R7_REPLACEMENT','UNKNOWN','R7_REPLACEMENT_EXCEPTION',record.candidate);}).finally(()=>{
   realm.clearTimeout(timer);
   record.replacementAttempt=null;
   if(!record.readChannel){diagnostic(record,'D16_FALLBACK','REPLACEMENT_FAILURE_FALLBACK');closedSourceFallback();report('R7_REPLACEMENT','STARTED','R7_TERMINAL_FALLBACK',record.candidate);}
   try{if(record.readChannel?.closed===false)record.shell?.rebindManagement();}
   catch{managementUI.invalidate();}
   finally{wake();}
  });
  return true;
 }
 async function advance(){if(stopped||running||current?.replacementAttempt)return;running=true;try{
   if(realm.document!==document){dispose();return;}
   const parked=current?.parkedReplacement;
   if(parked){
      const fenced=current.bridge.transportFenced(parked.token);
      let leaf;
      const readiness=fenced?authority.replayReplacementReadiness(current.candidate,reason=>{leaf??=reason;}):'INVALID';
     if(fenced)diagnostic(current,'D16_PARK_READINESS',readiness);
     if(readiness==='WAIT')return;
     current.parkedReplacement=null;
     if(readiness==='READY'){
      if(replaceClosedTransport(current,parked.channel,parked.token))return;
      }else{
       if(fenced)diagnostic(current,'D20_READINESS_INVALID_LEAF','ADVANCE/'+(leaf??'UNKNOWN'));
       parkRemoved(current,'ADVANCE',fenced?'SOURCE_INVALID':'FENCE_INVALID');
      }
     diagnostic(current,'D16_FALLBACK','PARK_INVALIDATION_FALLBACK');
     closedSourceFallback();
   }
   if((!channel||channel.closed)&&(!current?.readChannel||current.readChannel.closed||current.observation()==='INVALID')){
   removeWake?.();removeWake=null;
   const candidate=await authority.connectDataChannel(api,document,report);
   if(stopped||realm.document!==document){candidate?.close();dispose();return;}
   if(candidate&&!candidate.closed){
    if(pinnedRoute&&!['tabId','frameId','documentId'].every(k=>pinnedRoute[k]===candidate.route[k])){
     report('PORT_CONNECT','DENIED_POLICY','ROUTE_MISMATCH');candidate.close();dispose();return;
    }
    channel=candidate;pinnedRoute=channel.route;removeWake=channel.onWake(kind=>{if(kind==='DISCONNECTED'){const bridge=current?.bridge;if(current?.mode==='live')authority.noteLivePeerClose(current.candidate);report('R7_LOCAL','STARTED','R7_ORIGINAL_PEER_CLOSE',current?.candidate);if(!bridge)report('R7_LOCAL','DENIED_POLICY','R7_NO_CURRENT_BRIDGE',current?.candidate);const assessment={fence:false,quiescence:false,last:null};
     fenceObservation=assessment;
     let token;
     try{token=bridge?.fenceClosedReplayTransport(channel);}
     finally{fenceObservation=null;}
     const account=token?current.accounting.canRetire(current.key):undefined;
     diagnostic(current,'D16_PARK_FENCE',assessment.fence?'PASS':assessment.last&&assessment.last!=='R7_BRIDGE_INELIGIBLE'?'DENIED':'NOT_EVALUATED');
     diagnostic(current,'D16_PARK_QUIESCENCE',assessment.quiescence?'PASS':assessment.fence?'DENIED':'NOT_EVALUATED');
     diagnostic(current,'D16_PARK_ACCOUNTING',account===undefined?'NOT_EVALUATED':account?'PASS':'DENIED');
     const eligibility=token?(account?'ELIGIBLE':'ACCOUNTING_DENIED'):
      !bridge||['R7_BRIDGE_INELIGIBLE','R7_OWNER_INELIGIBLE','R7_ORIGINAL_PORT_INELIGIBLE','R7_OWNER_POLICY_STALE'].includes(assessment.last)
       ?'OWNER_OR_SOURCE_INVALID':assessment.fence?'QUIESCENCE_DENIED':assessment.last?'FENCE_DENIED':'OTHER_EXISTING_DENIAL';
     diagnostic(current,'D16_PARK_ELIGIBILITY',eligibility);
     if(token&&account){
      current.parkedReplacement={channel,token};publishedParks.add(current);diagnostic(current,'D16_PARK_PUBLISHED','PUBLISHED');managementUI.invalidate();wake();return;
     }
     diagnostic(current,'D16_FALLBACK','PEER_CLOSE_FALLBACK');closedSourceFallback();}if(kind==='DATA'||kind==='DISCONNECTED')budgetOpportunity={};
     if(kind==='READ'&&current?.mode==='replay'&&current.ownerChannel===candidate&&
        !current.readChannel&&channel===candidate&&!candidate.closed)current.accounting.noteReadBudgetWake();
     wake();});
   }else{channel=null;report('PORT_CONNECT','WAIT_EXPECTED','WAIT_PORT');}
  }
  if(!reconciler&&pinnedRoute){
   const dataChannel={route:pinnedRoute,receiptTime:(result,operation)=>authority.dataReceiptTime(channel,result,operation,pinnedRoute),cancelData:id=>channel?.cancelData(id),available:()=>!!channel&&!channel.closed,connection:()=>channel?.closed===false?channel:null,request:(...args)=>
     channel&&!channel.closed?channel.request(...args):Promise.resolve({kind:'TRANSPORT_UNKNOWN'})};
   reconciler=createReconciler({authority,realm,dataChannel,navigation,wake,sourceOpportunity:()=>opportunity,dataOpportunity:()=>budgetOpportunity,report,retirement:c=>{managementUI.invalidate();return records.get(c)?.coordinator;},readSettled:c=>{const r=records.get(c);return !!r&&r.accounting.canRetire(r.key);}});}
  if(current){
    if(current.observation()==='GAP'){current.bridge?.synchronize();await current.accounting.wake();return;}
    if(current.mode==='replay'){current.bridge?.synchronize();await current.accounting.wake();}
    else {current.ownerPort?.observeLiveNavigation?.();await current.accounting.wake();current.bridge?.synchronize();}
   }
  if(!reconciler||current?.parkedReplacement||current?.replacementAttempt)return;
  const next=await reconciler.step();if(stopped||next.state!=='ADMITTED')return;
  if(!channel||channel.closed){
    if(reconciler.abandon(next.candidate))report('OWNER_ADMISSION','UNKNOWN','UNMOUNTED_PORT_CLOSED',next.d4Scope);
    return;
  }
  const candidate=next.candidate,info=authority.inspect(candidate);
  if(!info){reconciler.abandon(candidate);return;}
   const diagnose=(stage,result,reason)=>{
    if(fenceObservation&&stage==='R7_LOCAL'){
     if(reason==='R7_FENCE_SET'&&result==='PASS')fenceObservation.fence=true;
     else if(reason==='R7_QUIESCENT'&&result==='PASS')fenceObservation.quiescence=true;
     else fenceObservation.last=reason;
    }
    return report(stage,result,reason,next.d4Scope??candidate);
   };
  if(!authority.admissionBootstrapAllowed(candidate)){reconciler.abandon(candidate);return;}
  const localTicket=authority.mint(candidate);if(!localTicket){if(authority.discardAcceptedAdmission(candidate))reconciler.abandon(candidate);diagnose('OWNER_ADMISSION','DENIED_POLICY','TICKET_DENIED');return;}
  const accounting=createAccounting({store:channel.bound(info.operationId),now:()=>realm.performance.now(),responsePolicy,requestPolicy:b2?B2_POLICY:undefined,onMeasurement,report:diagnose,observeR7:info.mode==='replay'?(stage,reason)=>diagnose(stage,'PASS',reason):undefined});
  const key=info.operationId,ownerChannel=channel,record={candidate,accounting,key,ownerChannel,mode:info.mode,bridge:null,coordinator:null,shell:null,ownerPort:null};
   d16Scopes.set(record,next.d4Scope??candidate);
   const observation=()=>!stopped&&(channel===ownerChannel||record.readChannel?.closed===false)
     ? reconciler.observation(candidate,ownerChannel) : 'INVALID';
   record.observation=observation;
   const currentForRead=()=>['READY','WAIT'].includes(observation())&&record.bridge?.allowDRead()===true&&
    (info.mode==='replay'?authority.replayEffectCurrent(candidate):!record.readChannel||authority.replayReplacementReadiness(candidate)!=='INVALID');
   const originalStore=ownerChannel.bound(key);
   const transport=accounting.transport({epoch:key,mode:info.mode,captureOperation(){
    const read=record.readChannel??ownerChannel;
    const portCurrent=()=>!read.closed&&(record.readChannel??ownerChannel)===read;
    const current=()=>portCurrent()&&currentForRead();
    const eligible=()=>current()&&observation()==='READY'&&
       (info.mode!=='live'||read===ownerChannel||authority.replayReplacementCurrent(candidate));
    return {store:read===ownerChannel?originalStore:read.bound(key),originalTransport:read===ownerChannel,portCurrent,current,eligible,
     send(url,init,enter){if(!eligible())throw Error('D_SOURCE_EFFECT_DENIED');enter?.();return realm.fetch(url,init);}};
   }});
  const dev={diagnose,observation,transport:(_kind,...a)=>transport(...a),prepareTransport:current=>authority.prepareTransport(ownerChannel,candidate,record.ownerPort,current),confirmAdmission:()=>authority.confirmAdmission(ownerChannel,candidate,record.ownerPort),disposeA:()=>record.shell?.dispose(),bindA(bridge,coordinator,ownerPort){
    if(!coordinator||record.coordinator||ownerPort.readLifetime().document!==document)throw Error('D_L1_BINDING');
    record.bridge=bridge;record.coordinator=coordinator;record.ownerPort=ownerPort;records.set(candidate,record);
    ownerPort.localReadExit?.subscribeCompletion?.(wake);
  }};
  current=record;
  diagnose('UI','STARTED','SHELL_START');
  startContent({managementUI,managementReplacement:()=>record.readChannel?.closed===false,managementCurrent(){
    if(stopped||current!==record||record.replacementAttempt||record.ownerPort?.readLifetime().phase==="TERMINAL")return false;
    if(record.readChannel)return !record.readChannel.closed&&['READY','WAIT'].includes(record.observation());
    return channel===ownerChannel&&!ownerChannel.closed;
   },
    createBridge(){const bridge=createBridge({api,realm,dev,successor:{candidate,localTicket,ack:null}});record.bridge=bridge;
    const observer=bridge.rendererObserver;return Object.freeze({...bridge,rendererObserver:Object.freeze({...observer,onTerminal(...args){
      try{return observer.onTerminal(...args);}
      finally{
       const managementCleanup=args[4]===true&&current===record&&record.readChannel?.closed===false&&
        record.ownerPort?.readLifetime().phase!=='TERMINAL'&&record.observation()!=='INVALID';
       if(!managementCleanup)wake();
      }
     },onFault(...a){try{return observer.onFault(...a);}finally{wake();}}})});},devLife:Object.freeze({capture:s=>{record.shell=s;},navigation:wake,diagnose})});
  diagnose('UI','PASS','SHELL_RETURNED');
 }catch{
  report('CONTENT_START','ERROR_UNEXPECTED','ASSEMBLY_EXCEPTION',current?.candidate);
  /* Unknown assembly is denial, never Original fallback or a retry. */
  dispose();
 }finally{running=false;if(again&&!stopped){again=false;wake();}}}
 function listen(target,type,callback=sourceWake){target.addEventListener(type,callback,true);listeners.push(()=>target.removeEventListener(type,callback,true));}
 for(const event of ['yt-navigate-start','yt-navigate-finish','yt-page-data-updated'])listen(realm,event,()=>{navigation.hint(event);sourceWake(event);});
 for(const type of ['loadeddata','canplay','playing','pause','seeking','seeked','ratechange','ended'])
   listen(document,type,event=>sourceWake(type,event));
 listen(realm,'visibilitychange',()=>sourceWake('visibilitychange'));
 realm.addEventListener('pagehide',dispose,{once:true});
 try{observer=new realm.MutationObserver(sourceWake);observer.observe(document.documentElement||document,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});}catch{}
 managementUI.schedule();
 report('CONTENT_START','PASS');
 const client=Object.freeze({wake,dispose,measurementReceipt:()=>measurementReceipt,localState:()=>Object.freeze({stopped,mounted:!!current?.coordinator})});installations.set(document,client);wake();return client;
}
module.exports=Object.freeze({startD});
