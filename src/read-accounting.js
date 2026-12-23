'use strict';
// DEV bridge at the existing Owner transport entry. No default grant/DB/provision.
// Store is a required separate qualification gate; test stores are never Host proof.
const {createBodyGuard,FIXTURE_POLICY,B2_POLICY}=require('./request-body-guard.js');
const core=require('./chat-read-core.js');
const {createTransport}=require('./read-transport.js');
const {readBoundedJSON,cancelBody,validResponsePolicy}=require('./response-body.js');
function createAccounting({store,now,responsePolicy=null,onMeasurement=null,requestPolicy=FIXTURE_POLICY,report=()=>{},observeR7}){
  const diagnostic=(stage,reason)=>{try{observeR7?.(stage,reason);}catch{}};
  const attempted=new Set(),waiting=new Map(),monitors=new Map(),unsettledBodies=new Set(),errorBodiesSettled=new Set();let dispatches=0,denied=0;
 async function hold(store,key,current,eligible,begun){if(!current()){if(begun)await store.unknown(key);else await store.noEmission?.({key});return false;}if(eligible())return true;return new Promise(resolve=>waiting.set(key,{store,current,eligible,committed:true,begun,resolve}));}
 async function reserve(store,key,current,eligible){if(attempted.has(key)){report('ACCOUNTING','DENIED_POLICY','ALREADY_SPENT');return false;}attempted.add(key);
  try{const a=await store.claim({key,now:now()});if(a==='COMMITTED'&&!current()){await store.noEmission?.({key});return false;}if(a==='COMMITTED'&&current()&&eligible())return true;if(!['COMMITTED','NO_DEBIT'].includes(a)){report('ACCOUNTING',a==='ALREADY_SPENT'?'DENIED_POLICY':'UNKNOWN',a==='ALREADY_SPENT'?a:'UNKNOWN_DENY');return false;}
   if(a==='NO_DEBIT')report('ACCOUNTING','WAIT_EXPECTED','WAIT_ACCOUNTING');
   return await new Promise(resolve=>waiting.set(key,{store,current,eligible,committed:a==='COMMITTED',resolve}));
  }catch{report('ACCOUNTING','ERROR_UNEXPECTED','ACCOUNT_EXCEPTION');return false;}
 }
 async function cancelReplayReservation(row){
  const store=row.store;
  let outcome=row.status;
  if(outcome==='COMMITTED'){
   try{outcome=await store.noEmission({key:row.key})==='COMMITTED'?'NO_EMISSION_COMMITTED':null;}
   catch{outcome=null;}
  }
  if(waiting.get(row.key)===row)waiting.delete(row.key);
   if(outcome==='NO_DEBIT'||outcome==='NO_EMISSION_COMMITTED'||outcome==='UNKNOWN_DENY'||outcome===null)
    diagnostic('D16_ACCOUNT_OPERATION',outcome==='NO_DEBIT'?'NO_DEBIT':outcome==='NO_EMISSION_COMMITTED'?'NO_EMISSION':'UNKNOWN');
   if(row.beforeBegin&&(outcome!=='NO_EMISSION_COMMITTED'||!row.portCurrent()))report('ACCOUNTING','UNKNOWN','PAUSE_PROOF_REJECTED');
   if(['NO_DEBIT','NO_EMISSION_COMMITTED'].includes(outcome)&&row.portCurrent()&&(row.retirement.retired()||outcome==='NO_EMISSION_COMMITTED'&&row.beforeBegin)){
   row.retirement.confirm(row.key,row.epoch,outcome,row.portCurrent);
  }
 }
 function wakeEpisode(row){
  queueMicrotask(()=>{if(waiting.get(row.key)===row&&row.status==='NO_DEBIT')void progressReplay(row);});
 }
 async function progressReplay(row){
  if(row.busy||waiting.get(row.key)!==row)return;
  row.busy=true;
  const store=row.store;
  try{
   if(!row.retirement.retired()&&row.current()&&row.eligible()&&row.status!=='COMMITTED'){
     diagnostic('D16_ACCOUNT_CLAIM','PENDING');
     row.retirement.noteClaim('PENDING');
    row.status=await store.claim({key:row.key,now:now(),...row.retirement.cadence(row.key,row.epoch,row.portCurrent)});
     const claimResult=row.status;
     row.retirement.noteClaim(claimResult);
     diagnostic('D16_ACCOUNT_CLAIM',['NO_DEBIT','COMMITTED','ALREADY_SPENT'].includes(claimResult)?claimResult:'UNKNOWN');
   }
   // An exact NO_DEBIT row holds no global slot. Keep only its local wait.
   if(row.status==='NO_DEBIT'&&row.retirement.pauseWait())return;
   if(row.status==='COMMITTED')row.retirement.rejectPausedReservation();
   if(row.retirement.retired()||!row.current()){
    await cancelReplayReservation(row);
    row.resolve(false);
   }else if(row.status==='COMMITTED'&&row.eligible()){
    waiting.delete(row.key);row.resolve(true);
   }else if(row.status==='NO_DEBIT'){
    report('ACCOUNTING','WAIT_EXPECTED','WAIT_ACCOUNTING');
   }else if(row.status===null&&row.retirement.liveHold?.()){
    return;
   }else if(row.status!=='COMMITTED'){
    waiting.delete(row.key);row.resolve(false);
   }
  }catch{
   waiting.delete(row.key);row.resolve(false);
  }finally{
   row.busy=false;
   const wakeRequested=row.episodeWake||row.budgetWake;
   row.episodeWake=false;
   row.budgetWake=false;
   if(wakeRequested&&row.status==='NO_DEBIT')wakeEpisode(row);
  }
 }
 function reserveReplay(store,key,epoch,current,eligible,retirement,portCurrent){
  if(attempted.has(key))return false;
  return new Promise(resolve=>{
   const row={store,key,epoch,current,eligible,retirement,portCurrent,resolve,busy:false,status:null,episodeWake:false,budgetWake:false,budgetWakeUsed:false};
   if(retirement.register(key,epoch,portCurrent,()=>{
    if(waiting.get(key)!==row)return;
    if(row.busy)row.episodeWake=true;
    else if(row.status==='NO_DEBIT')wakeEpisode(row);
   })!==true){resolve(false);return;}
   attempted.add(key);
   waiting.set(key,row);void progressReplay(row);
  });
 }
 function noteReadBudgetWake(){
  for(const row of waiting.values()){
   if(!row.retirement||!row.busy||row.budgetWakeUsed)continue;
   row.budgetWakeUsed=true;
   row.budgetWake=true;
  }
 }
 async function wake(){for(const[key,w]of waiting){
  const store=w.store;
  if(w.retirement){void progressReplay(w);continue;}if(!w.current()){waiting.delete(key);if(w.committed){if(w.begun)await store.unknown(key);else await store.noEmission?.({key});}w.resolve(false);continue;}if(!w.eligible())continue;if(w.committed){waiting.delete(key);w.resolve(true);continue;}let a;try{a=await store.claim({key,now:now()});}catch{report('ACCOUNTING','ERROR_UNEXPECTED','ACCOUNT_EXCEPTION');a='UNKNOWN_DENY';}if(a!=='NO_DEBIT'){if(a!=='COMMITTED')report('ACCOUNTING',a==='ALREADY_SPENT'?'DENIED_POLICY':'UNKNOWN',a==='ALREADY_SPENT'?a:'UNKNOWN_DENY');}if(a!=='NO_DEBIT'){waiting.delete(key);if(a==='COMMITTED'&&!w.current())await store.noEmission?.({key});w.resolve(a==='COMMITTED'&&w.current());}}}
 function transport({epoch,mode:admittedMode,portCurrent,current,eligible=()=>true,send,captureOperation=()=>({store,portCurrent,current,eligible,send})}){if(monitors.has(epoch))throw Error('DUPLICATE_EPOCH_TRANSPORT');let serial=0;const measurements=new WeakMap();const guard=createBodyGuard(),monitor=createTransport({fetch:async(url,init)=>{
   report('READ_DISPATCH','PASS');
   const {effectBinding,...originalInit}=init;
   const {invoked,canDrain,enter,...outgoing}=originalInit;
   const pending=effectBinding.send(url,invoked?outgoing:originalInit,enter);
   invoked?.();
   const raw=await pending;
   if(!effectBinding.current()&&!canDrain?.()){
    const localBodySettled=await cancelBody(raw);
    if(!localBodySettled)unsettledBodies.add(epoch);
    throw Object.assign(Error('D_SOURCE_EFFECT_DENIED'),{localBodySettled});
   }
   if(!(raw.status>=200&&raw.status<300)){report('RESPONSE_ACCEPT','DENIED_POLICY','HTTP_ERROR');if(!await cancelBody(raw)){report('RESPONSE_ACCEPT','UNKNOWN','ERROR_BODY_CANCELLATION_UNKNOWN');unsettledBodies.add(epoch);throw Object.assign(Error('ERROR_BODY_CANCELLATION_UNKNOWN'),{localBodySettled:false});}errorBodiesSettled.add(epoch);return {status:raw.status};}
   function remember(m){measurements.set(init,{bytes:m.bytes,contentLengthPresent:m.contentLengthPresent,contentLengthValue:m.contentLengthValue,code:m.code});}
   return {status:raw.status,async json(){try{const result=await readBoundedJSON(raw,responsePolicy,{signal:init.signal});remember(result);return result.payload;}catch(e){remember(e);
    const code=e.code;report('RESPONSE_ACCEPT',code==='RESPONSE_BODY_INVALID'||code==='BODY_PROTOCOL'||code==='BODY_STREAM_UNAVAILABLE'||code==='BODY_CHUNK_INVALID'?'ERROR_UNEXPECTED':'DENIED_POLICY',code);
    if(e.localBodySettled!==true)unsettledBodies.add(epoch);throw e;}}};
  }});monitors.set(epoch,monitor);return async(url,init)=>{
   const captured=captureOperation();
   if(!captured?.store)throw Error('READ_TRANSPORT_UNAVAILABLE');
   const {store,portCurrent,current,eligible,send,trace}=captured;
   const effectBinding=Object.freeze({current,send});
  if(!['/youtubei/v1/live_chat/get_live_chat?prettyPrint=false','/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false'].includes(url)||init?.method!=='POST'||init.credentials!=='omit'){report('BODY_GUARD','DENIED_POLICY','FIXED_READ_ONLY');throw Error('FIXED_READ_ONLY');}
  if(url!==(admittedMode==='replay'?'/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false':
    admittedMode==='live'?'/youtubei/v1/live_chat/get_live_chat?prettyPrint=false':null)){
    report('BODY_GUARD','DENIED_POLICY','FIXED_READ_ONLY');throw Error('FIXED_READ_ONLY');
   }
   const {startReplayTimeout,retirement,...dispatchRequest}=init;
   const liveRetirement=admittedMode==='live'&&retirement;
   const settlementBound=admittedMode==='replay'||!!liveRetirement;
   if(admittedMode==='replay'&&(typeof startReplayTimeout!=='function'||!retirement||typeof portCurrent!=='function'||typeof store.beforeDispatch!=='function'))throw Error('REPLAY_DISPATCH_UNQUALIFIED');
   let body;
  if(requestPolicy===B2_POLICY){
   body=init.body;
   if(!body||typeof body!=='object'||Array.isArray(body)||
      Reflect.ownKeys(body).some(k=>!['context','continuation','currentPlayerState'].includes(k))){report('BODY_GUARD','DENIED_POLICY','BODY_INVALID');throw Error('BODY_INVALID');}
  }else if(requestPolicy===FIXTURE_POLICY){
   try{body=JSON.parse(init.body);}catch{report('BODY_GUARD','DENIED_POLICY','BODY_INVALID');throw Error('BODY_INVALID');}
  }else {report('BODY_GUARD','DENIED_POLICY','REQUEST_POLICY_UNQUALIFIED');throw Error('REQUEST_POLICY_UNQUALIFIED');}
  const replay=url.includes('_replay'), player=body?.currentPlayerState;
  if(requestPolicy===B2_POLICY&&Object.hasOwn(body,'currentPlayerState')&&
     (!replay||!player||typeof player!=='object'||Reflect.ownKeys(player).length!==1||!Object.hasOwn(player,'playerOffsetMs'))){report('BODY_GUARD','DENIED_POLICY','BODY_INVALID');throw Error('BODY_INVALID');}
  const mode=player?'REANCHOR':replay?'REPLAY':'LIVE';
  const encoded=guard.validateAndEncodeChatRequest({kind:mode,context:body?.context,continuation:body?.continuation,playerOffsetMs:player?.playerOffsetMs,policy:requestPolicy});
  if(!validResponsePolicy(responsePolicy)){report('BODY_GUARD','DENIED_POLICY','RESPONSE_POLICY_UNQUALIFIED');throw Error('RESPONSE_POLICY_UNQUALIFIED');}
  if(encoded.ok)report('BODY_GUARD','PASS');else report('BODY_GUARD','DENIED_POLICY',encoded.reason);
  const key=epoch+':READ:'+ ++serial;if(!encoded.ok||!current()||!await (settlementBound?reserveReplay(store,key,epoch,current,eligible,retirement,portCurrent):reserve(store,key,current,eligible))){report('READ_BEGIN','DENIED_POLICY','BEGIN_NOT_REACHED');denied++;throw Error('READ_DENIED_NO_REFUND');}
  if(settlementBound){
    // No await on the successful path between this fence and invoking BEGIN.
    // Once BEGIN is invoked, neither its error nor its result can certify non-invocation.
    if(!liveRetirement)retirement.rejectPausedReservation();
    let blocked=retirement.retired()||!current()||!eligible();
    if(blocked&&liveRetirement&&!retirement.retired()&&current()&&retirement.liveHold(true)){
      const resumed=await new Promise(resolve=>waiting.set(key,
        {store,key,epoch,current,eligible,retirement,portCurrent,resolve,status:'COMMITTED'}));
      if(!resumed)throw Error('READ_DENIED_NO_REFUND');
      blocked=retirement.retired()||!current()||!eligible();
    }
    if(blocked){
     await cancelReplayReservation({store,key,epoch,retirement,portCurrent,status:'COMMITTED',beforeBegin:!!liveRetirement});
     denied++;throw Error('READ_DENIED_NO_REFUND');
    }
   }else{
   if(!await hold(store,key,current,eligible,false)){report('READ_BEGIN','DENIED_POLICY','BEGIN_NOT_REACHED');denied++;throw Error('READ_DENIED_NO_REFUND');}
  if(!current()){
   await store.noEmission?.({key});denied++;throw Error('READ_DENIED_NO_REFUND');
  }
  }
  if(store.beforeDispatch){
    const closureEligible=settlementBound;
    let beginSent=false;
    if(closureEligible&&!retirement.armBeginObligation(key,epoch,portCurrent)){
      report('READ_BEGIN','UNKNOWN','BEGIN_RESULT_UNKNOWN');
      denied++;throw Error('DISPATCH_COMMIT_UNKNOWN');
    }
    const decision=await store.beforeDispatch({key,onSent(){
      beginSent=true;
      report('READ_BEGIN','STARTED','C2_BEGIN_SENT');
    }});
    if(decision!=='COMMITTED'){
      if(decision==='CLOSED_NO_EMISSION'&&beginSent&&closureEligible&&retirement.excludeUncommittedBegin(key,epoch,portCurrent)&&
          retirement.confirmUncommittedBegin(key,epoch,portCurrent)){
         diagnostic('D16_ACCOUNT_OPERATION','NO_EMISSION');
         report('READ_SETTLEMENT','PASS','BEGIN_UNCOMMITTED_NO_EMISSION_PROVEN');
        denied++;throw Error('READ_DENIED_NO_REFUND');
      }
      report('READ_BEGIN','UNKNOWN','BEGIN_RESULT_UNKNOWN');
       diagnostic('D16_ACCOUNT_OPERATION','UNKNOWN');
       report('ACCOUNTING','UNKNOWN','DISPATCH_COMMIT_UNKNOWN');
      denied++;throw Error('DISPATCH_COMMIT_UNKNOWN');
    }
    if(closureEligible)retirement.beginCommitted(key,epoch,portCurrent);
  }
  if(store.beforeDispatch)report('READ_BEGIN','PASS','BEGIN_COMMITTED');
  const excludeReplayFetch=()=>settlementBound&&retirement.excludeDispatch(key,epoch);
  async function closeExcludedReplayFetch(){
    if(await store.closeExcludedFetch(key)==='COMMITTED'){
     diagnostic('D16_ACCOUNT_OPERATION','NO_EMISSION');
     retirement.confirmExcludedDispatch(key,epoch,portCurrent);
    }else diagnostic('D16_ACCOUNT_OPERATION','UNKNOWN');
  }
  if(settlementBound&&(!current()||!eligible()))retirement.observeBeforeFetch();
  if(excludeReplayFetch()){
   await closeExcludedReplayFetch();
   throw Error('READ_DENIED_AFTER_DISPATCH_MARK');
  }
  if(!await hold(store,key,current,eligible,!!store.beforeDispatch)){if(store.beforeDispatch)report('READ_SETTLEMENT','UNKNOWN','POST_BEGIN_UNKNOWN');denied++;throw Error('READ_DENIED_AFTER_DISPATCH_MARK');}
  report('ACCOUNTING','PASS');
  dispatches++;let response;const dispatchInit={...dispatchRequest,body:encoded.encodedBody,effectBinding,
   ...(settlementBound?{enter:()=>{retirement.enterInvocation(key,epoch);store.markInvocation(key);},invoked:()=>retirement.noteDispatch(key,epoch,portCurrent),canDrain:()=>retirement.canSettle(key,epoch)}:{})};
  const permitSettlement=()=>settlementBound&&retirement.canSettle(key,epoch);
  let reported=false;function reportMeasurement(completed){if(reported)return;reported=true;const m=measurements.get(dispatchInit);measurements.delete(dispatchInit);if(typeof onMeasurement!=='function'||!m)return;
   // Private fixed scalars only; never forward the result/error/payload or operation identity.
   let outcome=m.code==='RESPONSE_BODY_LIMIT'?'LIMIT':m.code==='BODY_ABORTED'?'ABORT':m.code==='INVALID_UTF8'?'INVALID_UTF8':m.code==='INVALID_JSON'?'INVALID_JSON':m.code?'STREAM_ERROR':'EOF';
   if(outcome==='EOF'){let live=false;try{live=current()===true;}catch{}outcome=!live?'STALE':completed?'EOF':'UNKNOWN';}
   const receipt=Object.freeze({mode,decodedBytes:m.bytes,contentLengthPresent:m.contentLengthPresent===true,...(Number.isSafeInteger(m.contentLengthValue)&&m.contentLengthValue>=0?{contentLengthValue:m.contentLengthValue}:{}),outcome,localSettlement:completed?'LOCAL_SETTLED_REMOTE_UNKNOWN':'EMISSION_UNKNOWN'});
   try{const result=onMeasurement(receipt);if(result&&typeof result.then==='function')Promise.resolve(result).catch(()=>{});}catch{}
  }
  try{if(admittedMode==='replay')startReplayTimeout();response=await monitor.send('A',url,dispatchInit);trace?.('RESPONSE');}catch(e){if(excludeReplayFetch()){await closeExcludedReplayFetch();throw e;}if(liveRetirement&&retirement.discarding())unsettledBodies.add(epoch);report('READ_DISPATCH','ERROR_UNEXPECTED','FETCH_FAILED');if(store.beforeDispatch)report('READ_SETTLEMENT','UNKNOWN','POST_BEGIN_UNKNOWN');try{await store.unknown(key);}catch{}throw e;}
  if(!current()&&!permitSettlement()){
   if(liveRetirement&&retirement.discarding())unsettledBodies.add(epoch);
   await store.unknown(key);
   throw Object.assign(Error('D_SOURCE_EFFECT_DENIED'),{localBodySettled:false});
  }
  // Keep the global local-flight accounting through actual body parsing. Abort is not remote completion.
  let used=false;return Object.freeze({status:response.status,async json(){if(used)throw Error('BODY_ALREADY_CONSUMED');used=true;try{const payload=await response.json(),info=url.includes('_replay')?core.extractReplayContinuationInfo(payload):core.extractContinuationInfoFromResponse(payload,trace);if(!info){report('RESPONSE_ACCEPT','DENIED_POLICY','RESPONSE_CONTINUATION_UNKNOWN');throw Error('RESPONSE_CONTINUATION_UNKNOWN');}if(settlementBound&&(retirement.discarding()||!current())&&(!permitSettlement()||!retirement.validateSettlement(payload)))throw Error('D_SOURCE_EFFECT_DENIED');let delay=body.currentPlayerState?0:info.timeoutMs;
   if(trace){
     trace(info.type==='nextContinuationData'?'NEXT':info.type==='timedContinuationData'?'TIMED':
       info.type==='invalidationContinuationData'?'INVALIDATION':info.type==='reloadContinuationData'?'RELOAD':'OTHER');
     trace(delay===null?'DELAY_NULL':!Number.isSafeInteger(delay)?'DELAY_NOT_SAFE_INTEGER':
       delay>2147483647?'DELAY_OVER_TIMER':delay===0?'DELAY_ZERO':'DELAY_INTEGER',
       !Number.isSafeInteger(delay)||delay>2147483647);
   }
   const choice=liveRetirement&&admittedMode==='live'&&info.type==='reloadContinuationData'&&
       delay===null&&!dispatchInit.signal.aborted&&!retirement.discarding()&&current()
       ?retirement.resolveMissing(payload,info,key,epoch,portCurrent,trace):null;
   const localOnly=choice?.localOnly===true,derived=choice?.delay!=null;
   if(derived){delay=choice.delay;trace?.('CADENCE_DERIVED');}
   else if(liveRetirement&&Number.isSafeInteger(delay)&&delay<=2147483647)trace?.('CADENCE_EXPLICIT');
   const settlement=(admittedMode==='replay'||liveRetirement&&retirement.discarding())&&retirement.validateSettlement(payload)
    ?store.settleWithReadback({key,delay,signal:dispatchInit.signal,permit:()=>retirement.canReadback(key,epoch)})
    :store.settle({key,now:now(),delay,localOnly,derived,retainTerminal:!!liveRetirement&&!retirement.discarding()&&current()&&
      retirement.validateSettlement(payload)});const settled=settlementBound?await retirement.untilDeadline(settlement):await settlement;if(settled!==undefined&&settled!=='COMMITTED'){
   trace?.(dispatchInit.signal.aborted?'ABORT_SIGNAL':'SETTLE_UNCONFIRMED',true);diagnostic('D16_ACCOUNT_OPERATION','UNKNOWN');report('ACCOUNTING','UNKNOWN','SETTLEMENT_UNKNOWN');throw Error('SETTLEMENT_UNKNOWN');}if(settled==='COMMITTED'&&(derived||localOnly))try{report('READ_SETTLEMENT','PASS',derived?'SLOT_SCHEDULED':'SLOT_HELD_TIME');}catch{}if(derived&&settled!=='COMMITTED')throw Error('ACK_REQUIRED');if(localOnly&&settled!=='COMMITTED')throw Error('LOCAL_RECEIPT_MISSING');if(!localOnly&&settlementBound&&settled==='COMMITTED'){diagnostic('D16_ACCOUNT_OPERATION','TERMINAL');retirement.confirmSettlement(key,epoch,portCurrent,payload);}reportMeasurement(true);return payload;}catch(e){if(store.beforeDispatch)report('READ_SETTLEMENT','UNKNOWN','POST_BEGIN_UNKNOWN');if(liveRetirement&&retirement.discarding())unsettledBodies.add(epoch);diagnostic('D16_ACCOUNT_OPERATION','UNKNOWN');try{const marking=store.unknown(key);if(settlementBound)await retirement.untilDeadline(marking);else await marking;}finally{reportMeasurement(false);}throw e;}}});
 };}
 return Object.freeze({transport,wake,noteReadBudgetWake,canRetire(epoch){
   const m=monitors.get(epoch)?.status();
   let active,unknown,errorBody,body,wait;
   const monitor=!!m&&(!(active=!!m.active)&&!(unknown=!!m.unknown)||(errorBody=errorBodiesSettled.has(epoch)));
   const clear=monitor&&(body=!unsettledBodies.has(epoch))&&(wait=![...waiting.keys()].some(k=>k.startsWith(epoch+':READ:')));
   if(observeR7){
    const verdict=value=>value===undefined?'NOT_EVALUATED':value?'PASS':'DENIED';
    const flag=value=>value===undefined?'NOT_EVALUATED':value?'YES':'NO';
    diagnostic('D16_ACCOUNT_MONITOR',verdict(monitor));
    diagnostic('D16_ACCOUNT_MONITOR_ACTIVE',flag(active));
    diagnostic('D16_ACCOUNT_MONITOR_UNKNOWN',flag(unknown));
    diagnostic('D16_ACCOUNT_ERROR_BODY',verdict(errorBody));
    diagnostic('D16_ACCOUNT_BODY',verdict(body));
    diagnostic('D16_ACCOUNT_WAITING',verdict(wait));
   }
   return clear;
  },status:()=>Object.freeze({dispatches,denied,waiting:waiting.size,attempted:attempted.size})});
}
module.exports={createAccounting,B2_POLICY};
