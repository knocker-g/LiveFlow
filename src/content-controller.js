'use strict';
// Explicit isolated D startup only. Existing shell/Owner/Scope/Renderer are reused.
const authority=require('./read-authority.js');
const {createAccounting,B2_POLICY}=require('./read-accounting.js');
const {createReconciler,createNavigationReadiness}=require('./navigation-reconciler.js');
const {exactManifest}=require('./production-manifest.js');
const responsePolicy=require('./response-policy.js');
const {validResponsePolicy}=require('./response-body.js');
const {createImageDiagnostic}=require('./image-pipeline.js');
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
   target:()=>authority.observeTarget(realm),
   recovering:()=>!!(current?.parkedReplacement||current?.replacementAttempt),
   diagnostic:(code,scope)=>report('CQ31','PASS',code,scope),
   reloadPage:()=>realm.location.reload(),
   validRoute:()=>realm.document===document&&!!authority.observeTarget(realm)});
 const imageDiagnostic=createImageDiagnostic({realm,document,api,report,validRoute:()=>!!authority.observeTarget(realm),target:()=>authority.observeTarget(realm)});
  function trace(record,reason){
    if(record?.mode==='live')try{report('CQ35',record.readEpoch??1,reason,record.candidate);}catch{}
  }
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
    if(type==='yt-navigate-start'||type==='yt-navigate-finish')managementUI.navigation(type);
    if(type==='yt-navigate-start')imageDiagnostic.lost('NAVIGATION');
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
   current?.replacementAttempt?.abort();managementUI.dispose();imageDiagnostic.dispose();reconciler?.dispose();removeWake?.();observer?.disconnect();for(const remove of listeners)remove();
   const coordinator=current?.coordinator;
   if(coordinator){diagnostic(current,'D16_RETIREMENT_CALLER','DISPOSAL');coordinator.begin();}if(current?.mode==='replay')void current.accounting.wake();}
 function closedSourceFallback(){
  reconciler?.invalidateDiscovery();managementUI.invalidate();imageDiagnostic.lost('OWNER');current?.ownerPort?.abandonLiveFence(current?.coordinator);current?.ownerPort?.abortDisconnectedRead();
  reconciler?.invalidateRecoveryWait();reconciler?.invalidateHeld();
 }
 function peerClosed(closed){
    if(current?.mode==='live'&&(current.readChannel??current.ownerChannel)!==closed){
      trace(current,'STALE_PEER');return false;
    }
    if(current?.mode==='live'&&(current.parkedReplacement||current.replacementAttempt)){trace(current,'DUPLICATE');return true;}
    trace(current,current?.readChannel?'REPLACEMENT_PEER':'ORIGINAL_PEER');
    const bridge=current?.bridge;if(current?.mode==='live'&&!current.readChannel)authority.noteLivePeerClose(current.candidate);if(!current?.readChannel)report('R7_LOCAL','STARTED','R7_ORIGINAL_PEER_CLOSE',current?.candidate);if(!bridge)report('R7_LOCAL','DENIED_POLICY','R7_NO_CURRENT_BRIDGE',current?.candidate);const assessment={fence:false,quiescence:false,last:null};
     fenceObservation=assessment;
     let token;
     try{token=bridge?.fenceClosedReplayTransport(closed);}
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
      current.parkedReplacement={channel:closed,token};publishedParks.add(current);diagnostic(current,'D16_PARK_PUBLISHED','PUBLISHED');trace(current,'PARK');managementUI.invalidate();wake();return true;
     }
     diagnostic(current,'D16_FALLBACK','PEER_CLOSE_FALLBACK');trace(current,token&&!account?'R7_ACCOUNTING_NOT_CLEAR':assessment.last??'FALLBACK');closedSourceFallback();
 }
 function replaceClosedTransport(record,old,token){
  const denied=reason=>{report('R7_LOCAL','DENIED_POLICY',reason,record.candidate);return false;};
   if(!token||record.replacementAttempt||record.readChannel&&(record.mode!=='live'||record.readChannel!==old)){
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
   void authority.replaceReadTransport(api,record.candidate,old,record.ownerPort,still,controller.signal,(result,reason)=>{if(reason==='R7_START_SENT'||reason==='R7_ACK_EXACT'||result==='DENIED_POLICY'||result==='UNKNOWN')trace(record,reason);report('R7_REPLACEMENT',result,reason,record.candidate);}).then(next=>{
   let activated=false;
   try{
    if(!next)return;
    if(!still()||controller.signal.aborted){report('R7_REPLACEMENT','DENIED_POLICY','R7_ACTIVATION_STALE',record.candidate);return;}
    if(!authority.activateReplacement(record.candidate,next)){report('R7_REPLACEMENT','DENIED_POLICY','R7_ACTIVATION_DENIED',record.candidate);return;}
     record.readChannel=next;
     if(!authority.replayReplacementCurrent(record.candidate)||!record.bridge.resumeFencedTransport(token)){report('R7_REPLACEMENT','DENIED_POLICY','R7_RESUME_DENIED',record.candidate);return;}
    next.onWake(kind=>{
      if(record.mode==='live'&&(current!==record||record.readChannel!==next)){trace(record,'STALE_PEER');return;}
      if(kind==='DISCONNECTED'&&record.mode==='live'&&peerClosed(next))return;
      if(kind==='READ'&&current===record&&record.readChannel===next&&!next.closed)record.accounting.noteReadBudgetWake();wake();});
    activated=true;
    record.readEpoch=(record.readEpoch??1)+1;trace(record,'ACTIVATED');
    report('R7_REPLACEMENT','PASS','R7_ACTIVATED',record.candidate);
   }finally{if(!activated){record.readChannel=null;next?.close();}}
  }).catch(()=>{report('R7_REPLACEMENT','UNKNOWN','R7_REPLACEMENT_EXCEPTION',record.candidate);}).finally(()=>{
   realm.clearTimeout(timer);
   record.replacementAttempt=null;
   if(!record.readChannel||record.readChannel.closed){diagnostic(record,'D16_FALLBACK','REPLACEMENT_FAILURE_FALLBACK');closedSourceFallback();report('R7_REPLACEMENT','STARTED','R7_TERMINAL_FALLBACK',record.candidate);}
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
    channel=candidate;pinnedRoute=channel.route;removeWake=channel.onWake(kind=>{if(kind==='DISCONNECTED'){if(peerClosed(candidate))return;}if(kind==='DATA'||kind==='DISCONNECTED')budgetOpportunity={};
     if(kind==='READ'&&current?.mode==='replay'&&current.ownerChannel===candidate&&
        !current.readChannel&&channel===candidate&&!candidate.closed)current.accounting.noteReadBudgetWake();
     wake();});
   }else{channel=null;report('PORT_CONNECT','WAIT_EXPECTED','WAIT_PORT');}
  }
  if(!reconciler&&pinnedRoute){
   const dataChannel={route:pinnedRoute,receiptTime:(result,operation)=>authority.dataReceiptTime(channel,result,operation,pinnedRoute),cancelData:id=>channel?.cancelData(id),available:()=>!!channel&&!channel.closed,connection:()=>channel?.closed===false?channel:null,request:(...args)=>
     channel&&!channel.closed?channel.request(...args):Promise.resolve({kind:'TRANSPORT_UNKNOWN'})};
   reconciler=createReconciler({notice:(id,key)=>{if(key==='ad')imageDiagnostic.lost('AD');managementUI.notice(id,key);},readUnsettled:c=>records.get(c)?.unsettled===true,authority,realm,dataChannel,navigation,wake,sourceOpportunity:()=>opportunity,dataOpportunity:()=>budgetOpportunity,report,retirement:c=>{managementUI.invalidate();imageDiagnostic.lost('OWNER');return records.get(c)?.coordinator;},readSettled:c=>{const r=records.get(c);return !!r&&r.accounting.canRetire(r.key);}});}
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
  // Display only. The unresolved slot itself is neither read back nor changed here.
  const accountingReport=(stage,result,reason)=>{
   if(stage==='READ_SETTLEMENT'&&result==='UNKNOWN')record.unsettled=true;
   return diagnose(stage,result,reason);
  };
  const accounting=createAccounting({store:channel.bound(info.operationId),now:()=>realm.performance.now(),responsePolicy,requestPolicy:b2?B2_POLICY:undefined,onMeasurement,report:accountingReport,observeR7:info.mode==='replay'?(stage,reason)=>diagnose(stage,'PASS',reason):undefined});
  const key=info.operationId,ownerChannel=channel,record={candidate,accounting,key,ownerChannel,mode:info.mode,bridge:null,coordinator:null,shell:null,ownerPort:null};
   d16Scopes.set(record,next.d4Scope??candidate);
   let observedFailure=false;
   const observation=()=>{
    const linked=channel===ownerChannel||record.readChannel?.closed===false;
    const value=!stopped&&linked?reconciler.observation(candidate,ownerChannel):'INVALID';
    if(!observedFailure&&value==='INVALID'){observedFailure=true;trace(record,stopped?'STOPPED':record.readChannel?.closed?'READ_CLOSED':!linked?'CHANNEL_CHANGED':'SOURCE_INVALID');}
    return value;
   };
   record.observation=observation;
   const currentForRead=()=>['READY','WAIT'].includes(observation())&&record.bridge?.allowDRead()===true&&
    (info.mode==='replay'?authority.replayEffectCurrent(candidate):!record.readChannel||authority.replayReplacementReadiness(candidate,undefined,false,false,true)!=='INVALID');
   const originalStore=ownerChannel.bound(key);
   const transport=accounting.transport({epoch:key,mode:info.mode,captureOperation(){
    const read=record.readChannel??ownerChannel;
    const trace=info.mode==='live' ? (reason,fault=false)=>{
      if(read===ownerChannel&&!reason.startsWith('RELOAD_')&&!['CADENCE_DERIVED','NO_PREVIOUS_EXPLICIT'].includes(reason))return;
      try{diagnose('CQ13',fault?'UNKNOWN':'PASS',reason);}catch{}
    }:undefined;
    trace?.('POST_START');
    const ports=record.portChecks??=new WeakMap(),portCurrent=ports.get(read)??(()=>!read.closed&&(record.readChannel??ownerChannel)===read);ports.set(read,portCurrent);
    const current=()=>portCurrent()&&currentForRead();
    const eligible=()=>current()&&authority.observation(candidate,ownerChannel,true,record.ownerPort?.interruptedRead)==='READY'&&
       (info.mode!=='live'||read===ownerChannel||authority.replayReplacementReadiness(candidate,undefined,true,false,true)==='READY');
    return {trace,store:read===ownerChannel?originalStore:read.bound(key,trace),originalTransport:read===ownerChannel,portCurrent,current,eligible,
     send(url,init,enter){if(!eligible())throw Error('D_SOURCE_EFFECT_DENIED');enter?.();return realm.fetch(url,init);}};
   }});
  const dev={diagnose,observation,transport:(_kind,...a)=>transport(...a),prepareTransport:current=>authority.prepareTransport(ownerChannel,candidate,record.ownerPort,current),confirmAdmission:()=>authority.confirmAdmission(ownerChannel,candidate,record.ownerPort),disposeA:()=>record.shell?.dispose(),bindA(bridge,coordinator,ownerPort){
    if(!coordinator||record.coordinator||ownerPort.readLifetime().document!==document)throw Error('D_L1_BINDING');
    record.bridge=bridge;record.coordinator=coordinator;record.ownerPort=ownerPort;records.set(candidate,record);
    ownerPort.localReadExit?.subscribeCompletion?.(wake);
  }};
  current=record;
  diagnose('UI','STARTED','SHELL_START');
  startContent({managementUI,imageDiagnostic,
    resetDisplay(){
     if(current!==record||record.parkedReplacement||record.replacementAttempt||
        !record.ownerPort||record.observation()==='INVALID'||!authority.current(candidate))return false;
     record.ownerPort.expireDisplay?.();return true;
    },managementReplacement:()=>record.readChannel?.closed===false,managementCurrent(){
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
