'use strict';
// Starts the page side of LiveFlow in one Document: one connection to the Worker, one owner at a time, one bar.
const authority=require('./read-authority.js');
const {createAccounting,createServerClock,READ_REQUEST_POLICY}=require('./read-accounting.js');
const {createReconciler,createNavigationReadiness}=require('./navigation-reconciler.js');
const {exactManifest}=require('./production-manifest.js');
const responsePolicy=require('./response-policy.js');
const {validResponsePolicy}=require('./response-body.js');
const {createImagePipeline}=require('./image-pipeline.js');
const statusLog=require('./status-log.js');
const installations=new WeakMap();
const {fixedChatURL}=require('./read-transport.js');
function sendChatRead(realm,url,init,enter){
 // Resolve against the allowed document origin, never the page's base URI.
 const target=fixedChatURL(realm.location.origin,url);
 if(init?.method!=='POST'||init.credentials!=='omit')throw Error('FIXED_READ_ONLY');
 const options={...init,mode:'same-origin',redirect:'error',referrerPolicy:'no-referrer'};
 enter?.();
 return realm.fetch(target,options);
}
function startLiveFlow({api,realm,startContent,createManagementUI,createBridge}){
 const log=statusLog.create(realm);
 // Why the last request for the video's data led to no reader. For the log alone.
 let why=null;
 if(!validResponsePolicy(responsePolicy)||!READ_REQUEST_POLICY||responsePolicy.maxBytes!==8388608||responsePolicy.basis!=='FIXED_RESPONSE_LIMIT'){log.stopped('START_DENIED');return null;}
 const document=realm.document;if(installations.has(document))return installations.get(document);
 const installationKey=Symbol.for('LiveFlow.content.installation');
 try{if(Object.getOwnPropertyDescriptor(realm,installationKey)||!exactManifest(api.runtime.getManifest())){log.stopped('START_DENIED');return null;}Object.defineProperty(realm,installationKey,{value:document,configurable:false,writable:false});}catch{return null;}
 let stopped=false,queued=false,running=false,again=false,reconciler=null,channel=null,current=null,removeWake=null;
 const navigation=createNavigationReadiness(authority,realm);
 let opportunity=0, budgetOpportunity={};
 const serverClock=createServerClock({now:()=>realm.performance.now()});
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
   recovering:()=>!!(current?.parkedReplacement||current?.replacementAttempt||reconciler?.restarting()),
   reloadPage:()=>realm.location.reload(),
   validRoute:()=>realm.document===document&&!!authority.observeTarget(realm)});
 const images=createImagePipeline({realm,document,api,status:log.images,target:()=>authority.observeTarget(realm)});
  function sourceWake(type,event){
    if(type==='yt-navigate-start'||type==='yt-navigate-finish')managementUI.navigation(type);
    if(type==='yt-navigate-start')images.lost('NAVIGATION');
    reconciler?.checkClean(type);
    const pending=current?.replacementAttempt;
    if(pending&&(['seeking','seeked','visibilitychange','yt-navigate-start','yt-navigate-finish','ended'].includes(type)||
        !authority.replayReplacementCurrent(current.candidate)))pending.abort();
    managementUI.schedule();
     if(current?.replacementAttempt)return;
     if(current?.parkedReplacement){
       const observedNavigation=type==='yt-navigate-finish'?navigation.observed():null;
       const retainedFinish=!!observedNavigation&&current.bridge.transportFenced(current.parkedReplacement.token)&&
        current.accounting.canRetire(current.key)&&authority.replayReplacementReadiness(current.candidate)!=='INVALID'&&
        navigation.observed()===observedNavigation;
       if(!retainedFinish&&['seeking','seeked','yt-navigate-start','yt-navigate-finish','ended'].includes(type)){
        current.parkedReplacement=null;
        closedSourceFallback();
      }
      wake();return;
     }
     if(typeof type==='string')reconciler?.modeHint(type,event?.target);
    opportunity++;
    reconciler?.checkDiscovery();
    reconciler?.checkRecoveryWait();
    reconciler?.checkHeld();
    if(current){current.ownerPort?.observeLiveNavigation?.();const observation=current.observation();if(observation==="INVALID")managementUI.invalidate();current.bridge?.noteObservation(observation);}
    wake();
   }
 let pinnedRoute=null;
 const records=new WeakMap(),listeners=[];
  function wake(){if(stopped)return;if(running){again=true;return;}if(queued)return;queued=true;realm.queueMicrotask(()=>{queued=false;void advance();});}
 function dispose(){if(stopped)return;stopped=true;
   current?.replacementAttempt?.abort();managementUI.dispose();images.dispose();reconciler?.dispose();removeWake?.();observer?.disconnect();for(const remove of listeners)remove();
   const coordinator=current?.coordinator;
   if(coordinator){coordinator.begin();}if(current?.mode==='replay')void current.accounting.wake();}
 function closedSourceFallback(){
  if(current)log.stopped('CONNECTION_LOST');
  reconciler?.invalidateDiscovery();managementUI.invalidate();images.lost('OWNER');current?.ownerPort?.abandonLiveFence(current?.coordinator);current?.ownerPort?.abortDisconnectedRead();
  reconciler?.invalidateRecoveryWait();reconciler?.invalidateHeld();
 }
 function peerClosed(closed){
    if(current?.mode==='live'&&(current.readChannel??current.ownerChannel)!==closed){
      return false;
    }
    if(current?.mode==='live'&&(current.parkedReplacement||current.replacementAttempt)){return true;}
    const bridge=current?.bridge;if(current?.mode==='live'&&!current.readChannel)authority.noteLivePeerClose(current.candidate);
     const token=bridge?.fenceClosedReplayTransport(closed);
     if(token&&current.accounting.canRetire(current.key)){
      current.parkedReplacement={channel:closed,token};managementUI.invalidate();wake();return true;
     }
     closedSourceFallback();
 }
 function replaceClosedTransport(record,old,token){
   if(!token||record.replacementAttempt||record.readChannel&&(record.mode!=='live'||record.readChannel!==old))return false;
   if(!record.accounting.canRetire(record.key))return false;
   if(!authority.replayReplacementCurrent(record.candidate))return false;
  const controller=new realm.AbortController();
  record.replacementAttempt=controller;
  managementUI.invalidate();
  const still=()=>!stopped&&current===record&&record.replacementAttempt===controller&&record.bridge.transportFenced(token);
  let timer;
  const fallback=()=>{record.replacementAttempt=null;wake();};
  try{timer=realm.setTimeout(()=>controller.abort(),5000);}catch{fallback();return false;}
   void authority.replaceReadTransport(api,record.candidate,old,record.ownerPort,still,controller.signal).then(next=>{
   let activated=false;
   try{
    if(!next)return;
    if(!still()||controller.signal.aborted){return;}
    if(!authority.activateReplacement(record.candidate,next)){return;}
     record.readChannel=next;
     if(!authority.replayReplacementCurrent(record.candidate)||!record.bridge.resumeFencedTransport(token)){return;}
    next.onWake(kind=>{
      if(record.mode==='live'&&(current!==record||record.readChannel!==next)){return;}
      if(kind==='DISCONNECTED'&&record.mode==='live'&&peerClosed(next))return;
      if(kind==='READ'&&current===record&&record.readChannel===next&&!next.closed)record.accounting.noteReadBudgetWake();wake();});
    activated=true;
    record.readEpoch=(record.readEpoch??1)+1;
   }finally{if(!activated){record.readChannel=null;next?.close();}}
  }).catch(()=>{}).finally(()=>{
   realm.clearTimeout(timer);
   record.replacementAttempt=null;
   if(!record.readChannel||record.readChannel.closed){closedSourceFallback();}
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
      const readiness=fenced?authority.replayReplacementReadiness(current.candidate):'INVALID';
     if(readiness==='WAIT')return;
     current.parkedReplacement=null;
     if(readiness==='READY'&&replaceClosedTransport(current,parked.channel,parked.token))return;
     closedSourceFallback();
   }
   if((!channel||channel.closed)&&(!current?.readChannel||current.readChannel.closed||current.observation()==='INVALID')){
   removeWake?.();removeWake=null;
   const candidate=await authority.connectDataChannel(api,document,false,undefined,word=>{why=word;});
   if(stopped||realm.document!==document){candidate?.close();dispose();return;}
   if(candidate&&!candidate.closed){
    if(pinnedRoute&&!['tabId','frameId','documentId'].every(k=>pinnedRoute[k]===candidate.route[k])){
     candidate.close();dispose();return;
    }
    channel=candidate;pinnedRoute=channel.route;removeWake=channel.onWake(kind=>{if(kind==='DISCONNECTED'){if(peerClosed(candidate))return;}if(kind==='DATA'||kind==='DISCONNECTED')budgetOpportunity={};
     if(kind==='READ'&&current?.mode==='replay'&&current.ownerChannel===candidate&&
        !current.readChannel&&channel===candidate&&!candidate.closed)current.accounting.noteReadBudgetWake();
     wake();});
   }else{channel=null;}
  }
  if(!reconciler&&pinnedRoute){
   const dataChannel={route:pinnedRoute,receiptTime:(result,operation)=>authority.dataReceiptTime(channel,result,operation,pinnedRoute),cancelData:id=>channel?.cancelData(id),available:()=>!!channel&&!channel.closed,connection:()=>channel?.closed===false?channel:null,request(...args){
     why=null;return channel&&!channel.closed?channel.request(...args):Promise.resolve({kind:'TRANSPORT_UNKNOWN'});}};
   reconciler=createReconciler({notice:(id,key)=>{if(key==='ad')images.lost('AD');if(key==='movingUnknown')log.start(why??'UNSPECIFIED');managementUI.notice(id,key);},readUnsettled:c=>records.get(c)?.unsettled===true,authority,realm,dataChannel,navigation,wake,sourceOpportunity:()=>opportunity,dataOpportunity:()=>budgetOpportunity,onEnded:log.stopped,retirement:c=>{managementUI.invalidate();images.lost('OWNER');return records.get(c)?.coordinator;},readSettled:c=>{const r=records.get(c);return !!r&&r.accounting.canRetire(r.key);}});}
  if(current){
    if(current.observation()==='GAP'){current.bridge?.synchronize();await current.accounting.wake();return;}
    if(current.mode==='replay'){current.bridge?.synchronize();await current.accounting.wake();}
    else {current.ownerPort?.observeLiveNavigation?.();await current.accounting.wake();current.bridge?.synchronize();}
   }
  if(!reconciler||current?.parkedReplacement||current?.replacementAttempt)return;
  const next=await reconciler.step();
  if(['STALE_GENERATION','ADMISSION_DENIED','POLICY_DENIED','TRANSPORT_UNKNOWN'].includes(next.state)){
   why??=next.state;
   // The attempt is spent, so one more step changes nothing but the bar, which says it at once. A page that changed meanwhile is ordinary.
   if(next.state!=='STALE_GENERATION'){log.start(why);wake();}
  }
  if(next.state==='WAIT_BROADCAST')log.waits(why);
  if(stopped||next.state!=='ADMITTED')return;
  if(!channel||channel.closed){
    reconciler.abandon(next.candidate);
    return;
  }
  const candidate=next.candidate,info=authority.inspect(candidate);
  if(!info){reconciler.abandon(candidate);return;}
  if(!authority.admissionBootstrapAllowed(candidate)){reconciler.abandon(candidate);return;}
  const localTicket=authority.mint(candidate);if(!localTicket){if(authority.discardAcceptedAdmission(candidate))reconciler.abandon(candidate);return;}
  // Display only. The unresolved slot itself is neither read back nor changed here.
  const accounting=createAccounting({store:channel.bound(info.operationId),now:()=>realm.performance.now(),responsePolicy,requestPolicy:READ_REQUEST_POLICY,
   onUnsettled(){record.unsettled=true;},leaving:()=>kept,serverClock});
  const key=info.operationId,ownerChannel=channel,record={candidate,accounting,key,ownerChannel,mode:info.mode,bridge:null,coordinator:null,shell:null,ownerPort:null};
   const observation=()=>{
    const linked=channel===ownerChannel||record.readChannel?.closed===false;
    return !stopped&&linked?reconciler.observation(candidate,ownerChannel):'INVALID';
   };
   record.observation=observation;
   const currentForRead=()=>['READY','WAIT'].includes(observation())&&record.bridge?.allowRead()===true&&
    (info.mode==='replay'?authority.replayEffectCurrent(candidate):!record.readChannel||authority.replayReplacementReadiness(candidate,false,false,true)!=='INVALID');
   const originalStore=ownerChannel.bound(key);
   const transport=accounting.transport({epoch:key,mode:info.mode,captureOperation(){
    const read=record.readChannel??ownerChannel;
    const ports=record.portChecks??=new WeakMap(),portCurrent=ports.get(read)??(()=>!read.closed&&(record.readChannel??ownerChannel)===read);ports.set(read,portCurrent);
    const current=()=>portCurrent()&&currentForRead();
    const eligible=()=>current()&&authority.observation(candidate,ownerChannel,true,record.ownerPort?.interruptedRead)==='READY'&&
       (info.mode!=='live'||read===ownerChannel||authority.replayReplacementReadiness(candidate,true,false,true)==='READY');
    return {store:read===ownerChannel?originalStore:read.bound(key),originalTransport:read===ownerChannel,portCurrent,current,eligible,
     send(url,init,enter){if(!eligible())throw Error('D_SOURCE_EFFECT_DENIED');return sendChatRead(realm,url,init,enter);}};
   }});
  const session={observation,transport,prepareTransport:current=>authority.prepareTransport(ownerChannel,candidate,record.ownerPort,current),confirmAdmission:()=>authority.confirmAdmission(ownerChannel,candidate,record.ownerPort),dispose:()=>record.shell?.dispose(),bind(bridge,coordinator,ownerPort){
    if(!coordinator||record.coordinator||ownerPort.readLifetime().document!==document)throw Error('D_L1_BINDING');
    record.bridge=bridge;record.coordinator=coordinator;record.ownerPort=ownerPort;records.set(candidate,record);
    ownerPort.localReadExit?.subscribeCompletion?.(wake);
  }};
  current=record;
  startContent({managementUI,images,
    resetDisplay(){
     if(current!==record||record.parkedReplacement||record.replacementAttempt||
        !record.ownerPort||record.observation()==='INVALID'||!authority.current(candidate))return false;
     record.ownerPort.expireDisplay?.();return true;
    },managementReplacement:()=>record.readChannel?.closed===false,managementCurrent(){
    if(stopped||current!==record||record.replacementAttempt||record.ownerPort?.readLifetime().phase==="TERMINAL")return false;
    if(record.readChannel)return !record.readChannel.closed&&['READY','WAIT'].includes(record.observation());
    return channel===ownerChannel&&!ownerChannel.closed;
   },
    createBridge(){const bridge=createBridge({realm,session,successor:{candidate,localTicket,ack:null}});record.bridge=bridge;
    const observer=bridge.rendererObserver;return Object.freeze({...bridge,rendererObserver:Object.freeze({...observer,onTerminal(...args){
      try{return observer.onTerminal(...args);}
      finally{
       const managementCleanup=args[4]===true&&current===record&&record.readChannel?.closed===false&&
        record.ownerPort?.readLifetime().phase!=='TERMINAL'&&record.observation()!=='INVALID';
       if(!managementCleanup)wake();
      }
     },onFault(...a){try{return observer.onFault(...a);}finally{wake();}}})});},lifecycle:Object.freeze({capture:s=>{record.shell=s;},navigation:wake})});
 }catch{
  // An unknown assembly is a denial, never a fallback or a retry.
  log.stopped('ASSEMBLY_EXCEPTION');
  dispose();
 }finally{running=false;if(again&&!stopped){again=false;wake();}}}
 function listen(target,type,callback=sourceWake){target.addEventListener(type,callback,true);listeners.push(()=>target.removeEventListener(type,callback,true));}
 for(const event of ['yt-navigate-start','yt-navigate-finish','yt-page-data-updated'])listen(realm,event,()=>{navigation.hint(event);sourceWake(event);});
 for(const type of ['loadeddata','canplay','playing','pause','seeking','seeked','ratechange','ended'])
   listen(document,type,event=>sourceWake(type,event));
 listen(document,'loadstart',event=>{if(event?.isTrusted===true)reconciler?.loadHint(event.target);});
 // The browser may keep the page in memory and bring it back. Its connections do not come back, so they are lost like any
 // other. That is said before the page counts as visible again: a tab that lost its connection while hidden can go on.
 const sourceWakeOnline=()=>sourceWake('online');
 let kept=false;
 listen(realm,'pagehide',event=>{if(event?.persisted===true){kept=true;current?.ownerPort?.abortDisconnectedRead?.();}else dispose();});
 const back=()=>{
  if(!kept)return;
  kept=false;
  for(const lost of new Set([current?.readChannel,channel]))lost?.closedWhileKept();
 };
 // Said before the page goes on, so that a connection that ended while it was frozen is lost like any other, and not found out by a read.
 listen(document,'resume',()=>{back();for(const lost of new Set([current?.readChannel,channel]))lost?.endedWhileFrozen();sourceWake('resume');});
 listen(realm,'online',sourceWakeOnline);
 listen(realm,'visibilitychange',()=>{if(!document.hidden)back();sourceWake('visibilitychange');});
 listen(realm,'pageshow',event=>{if(event?.persisted!==true)return;back();sourceWake('pageshow');});
 try{observer=new realm.MutationObserver(sourceWake);observer.observe(document.documentElement||document,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});}catch{}
 managementUI.schedule();
 const client=Object.freeze({wake,dispose,localState:()=>Object.freeze({stopped,mounted:!!current?.coordinator})});installations.set(document,client);wake();return client;
}
module.exports=Object.freeze({startLiveFlow,sendChatRead});
