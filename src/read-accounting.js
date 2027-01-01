'use strict';
// The READ accounting at the Owner's transport entry. It has no grant, database or provision of its own; the store is a required gate.
const {createBodyGuard,FIXTURE_POLICY,READ_REQUEST_POLICY}=require('./request-body-guard.js');
const core=require('./chat-read-core.js');
const {createTransport}=require('./read-transport.js');
const {readBoundedJSON,cancelBody,drainBody,validResponsePolicy}=require('./response-body.js');
// What an answer that says error means, and how long no tab reads after it: 60 seconds, or longer when the server says so.
const HOLD_MS=60000,LONGEST_MS=2147483647;
const failureOf=status=>status===429?'RATE_LIMITED':status===408||status>=500&&status<=599?'SERVER_ERROR':status===401||status===403?'DENIED':'OTHER';
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const headerOf=(headers,name)=>{try{const value=headers?.get(name);return typeof value==='string'?value.trim():'';}catch{return '';}};
// The three forms of a date in HTTP (RFC 9110, 5.6.7). null: not a date.
function httpDate(text){
 // A year of two digits that would lie more than 50 years ahead is one of the past.
 const now=/^[A-Za-z]{3}, (\d{2}) ([A-Za-z]{3}) (\d{4}) (\d{2}):(\d{2}):(\d{2}) GMT$/.exec(text),
  old=now?null:/^[A-Za-z]{6,9}, (\d{2})-([A-Za-z]{3})-(\d{2}) (\d{2}):(\d{2}):(\d{2}) GMT$/.exec(text),
  c=now||old?null:/^[A-Za-z]{3} ([A-Za-z]{3}) ([ \d]\d) (\d{2}):(\d{2}):(\d{2}) (\d{4})$/.exec(text);
 const parts=now||old?(now||old).slice(1):c?[c[2],c[1],c[6],c[3],c[4],c[5]]:null;
 if(!parts)return null;
 const month=MONTHS.indexOf(parts[1]),[day,,year,h,m,s]=parts.map(Number);
 if(month<0||h>23||m>59||s>60)return null;
 const full=!old?year:2000+year>new Date().getUTCFullYear()+50?1900+year:2000+year,at=Date.UTC(full,month,day,h,m,s);
 return new Date(Date.UTC(full,month,day)).getUTCDate()===day?at:null;
}
// What the server says the time is, for one page. Each answer brings a date; between two answers the steady clock of the
// page goes on. That clock can only fall behind, which makes a wait longer. The clock of the computer, which can be wrong,
// is asked only while no answer ever had a date.
function createServerClock({now,wall=()=>Date.now()}){
 let seen=null;
 return Object.freeze({
  note(headers){const date=httpDate(headerOf(headers,'date'));if(date!==null){const at=now();if(Number.isFinite(at))seen={date,at};}},
  read(){if(seen){const passed=now()-seen.at;if(passed>=0)return seen.date+passed;}return wall();}
 });
}
function holdOf(headers,clock){
 const text=headerOf(headers,'retry-after');let ms=NaN;
 // The same header sent twice arrives as one list: the longest counts. More digits than a number can hold are still a long wait.
 if(/^\d+(?:\s*,\s*\d+)*$/.test(text))ms=Math.max(...text.split(',').map(Number))*1000;
 else{
  const until=httpDate(text);
  if(until!==null)ms=until-(httpDate(headerOf(headers,'date'))??clock.read());
 }
 return Number.isNaN(ms)?HOLD_MS:Math.min(LONGEST_MS,Math.max(HOLD_MS,Math.ceil(ms)));
}
function createAccounting({store,now,responsePolicy=null,requestPolicy=FIXTURE_POLICY,onUnsettled=()=>{},leaving=()=>false,serverClock=createServerClock({now})}){
  const attempted=new Set(),waiting=new Map(),monitors=new Map(),unsettledBodies=new Set(),errorBodiesSettled=new Set();let dispatches=0,denied=0;
 async function hold(store,key,current,eligible,begun){if(!current()){if(begun)await store.unknown(key);else await store.noEmission?.({key});return false;}if(eligible())return true;return new Promise(resolve=>waiting.set(key,{store,current,eligible,committed:true,begun,resolve}));}
 async function reserve(store,key,current,eligible){if(attempted.has(key)){return false;}attempted.add(key);
  try{const a=await store.claim({key,now:now()});if(a==='COMMITTED'&&!current()){await store.noEmission?.({key});return false;}if(a==='COMMITTED'&&current()&&eligible())return true;if(!['COMMITTED','NO_DEBIT'].includes(a)){return false;}
   return await new Promise(resolve=>waiting.set(key,{store,current,eligible,committed:a==='COMMITTED',resolve}));
  }catch{return false;}
 }
 async function cancelReplayReservation(row){
  const store=row.store;
  let outcome=row.status;
  if(outcome==='COMMITTED'){
   try{outcome=await store.noEmission({key:row.key})==='COMMITTED'?'NO_EMISSION_COMMITTED':null;}
   catch{outcome=null;}
  }
  if(waiting.get(row.key)===row)waiting.delete(row.key);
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
   if(row.status!=='COMMITTED'&&row.retirement.settling?.())return;
   if(!row.retirement.retired()&&row.current()&&row.eligible()&&row.status!=='COMMITTED'){
     row.retirement.noteClaim('PENDING');
    row.status=await store.claim({key:row.key,now:now(),...row.retirement.cadence(row.key,row.epoch,row.portCurrent)});
     row.retirement.noteClaim(row.status);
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
  if(w.retirement){void progressReplay(w);continue;}if(!w.current()){waiting.delete(key);if(w.committed){if(w.begun)await store.unknown(key);else await store.noEmission?.({key});}w.resolve(false);continue;}if(!w.eligible())continue;if(w.committed){waiting.delete(key);w.resolve(true);continue;}let a;try{a=await store.claim({key,now:now()});}catch{a='UNKNOWN_DENY';}if(a!=='NO_DEBIT'){waiting.delete(key);if(a==='COMMITTED'&&!w.current())await store.noEmission?.({key});w.resolve(a==='COMMITTED'&&w.current());}}}
 function transport({epoch,mode:admittedMode,portCurrent,current,eligible=()=>true,send,captureOperation=()=>({store,portCurrent,current,eligible,send})}){if(monitors.has(epoch))throw Error('DUPLICATE_EPOCH_TRANSPORT');let serial=0;const guard=createBodyGuard(),monitor=createTransport({fetch:async(url,init)=>{
   const {effectBinding,...originalInit}=init;
   const {invoked,canDrain,enter,...outgoing}=originalInit;
   const pending=effectBinding.send(url,invoked?outgoing:originalInit,enter);
   invoked?.();
   // A request that the browser gave up has ended in this page. What the server did with it is not known.
   const raw=await Promise.resolve(pending).catch(e=>{throw Object.assign(Error('REQUEST_CUT',{cause:e}),{localBodySettled:true,cut:true});});
   serverClock.note(raw?.headers);
   // Kept in the page too: when the error can not be settled, the end of this page brings the same wait to the ledger.
   const delay=raw.status>=200&&raw.status<300?null:holdOf(raw.headers,serverClock);
   if(delay>HOLD_MS)effectBinding.noteWait?.(delay);
   if(!effectBinding.current()&&!canDrain?.()){
    const localBodySettled=await cancelBody(raw);
    if(!localBodySettled)unsettledBodies.add(epoch);
    throw Object.assign(Error('D_SOURCE_EFFECT_DENIED'),{localBodySettled});
   }
   if(delay!==null){
    // Received to the end: the error itself is the answer to this operation. Else only the end in this page can be known.
    const whole=await drainBody(raw,responsePolicy,init.signal);
    if(!whole&&!await cancelBody(raw)){unsettledBodies.add(epoch);throw Object.assign(Error('ERROR_BODY_CANCELLATION_UNKNOWN'),{localBodySettled:false});}
    errorBodiesSettled.add(epoch);
    if(!whole)throw Object.assign(Error('ERROR_BODY_INCOMPLETE'),{localBodySettled:true,cut:true});
    return {status:raw.status,failure:{kind:failureOf(raw.status),delay}};
   }
   return {status:raw.status,async json(){try{const result=await readBoundedJSON(raw,responsePolicy,{signal:init.signal});return result.payload;}catch(e){
    if(e.localBodySettled!==true)unsettledBodies.add(epoch);else if(['BODY_ABORTED','BODY_CUT'].includes(e.code))e.cut=true;throw e;}}};
  }});monitors.set(epoch,monitor);return async(url,init)=>{
   const captured=captureOperation();
   if(!captured?.store)throw Error('READ_TRANSPORT_UNAVAILABLE');
   const {store,portCurrent,current,eligible,send}=captured;
   const effectBinding=Object.freeze({current,send,noteWait:store.noteWait});
  if(!['/youtubei/v1/live_chat/get_live_chat?prettyPrint=false','/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false'].includes(url)||init?.method!=='POST'||init.credentials!=='omit'){throw Error('FIXED_READ_ONLY');}
  if(url!==(admittedMode==='replay'?'/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false':
    admittedMode==='live'?'/youtubei/v1/live_chat/get_live_chat?prettyPrint=false':null)){
    throw Error('FIXED_READ_ONLY');
   }
   const {startReplayTimeout,retirement,...dispatchRequest}=init;
   const liveRetirement=admittedMode==='live'&&retirement;
   const settlementBound=admittedMode==='replay'||!!liveRetirement;
   if(admittedMode==='replay'&&(typeof startReplayTimeout!=='function'||!retirement||typeof portCurrent!=='function'||typeof store.beforeDispatch!=='function'))throw Error('REPLAY_DISPATCH_UNQUALIFIED');
   let body;
  if(requestPolicy===READ_REQUEST_POLICY){
   body=init.body;
   if(!body||typeof body!=='object'||Array.isArray(body)||
      Reflect.ownKeys(body).some(k=>!['context','continuation','currentPlayerState'].includes(k))){throw Error('BODY_INVALID');}
  }else if(requestPolicy===FIXTURE_POLICY){
   try{body=JSON.parse(init.body);}catch{throw Error('BODY_INVALID');}
  }else {throw Error('REQUEST_POLICY_UNQUALIFIED');}
  const replay=url.includes('_replay'), player=body?.currentPlayerState;
  if(requestPolicy===READ_REQUEST_POLICY&&Object.hasOwn(body,'currentPlayerState')&&
     (!replay||!player||typeof player!=='object'||Reflect.ownKeys(player).length!==1||!Object.hasOwn(player,'playerOffsetMs'))){throw Error('BODY_INVALID');}
  const mode=player?'REANCHOR':replay?'REPLAY':'LIVE';
  let encoded=guard.validateAndEncodeChatRequest({kind:mode,context:body?.context,continuation:body?.continuation,playerOffsetMs:player?.playerOffsetMs,policy:requestPolicy});
  if(!validResponsePolicy(responsePolicy)){throw Error('RESPONSE_POLICY_UNQUALIFIED');}
  const key=epoch+':READ:'+ ++serial;if(!encoded.ok||!current()||!await (settlementBound?reserveReplay(store,key,epoch,current,eligible,retirement,portCurrent):reserve(store,key,current,eligible))){denied++;throw Error('READ_DENIED_NO_REFUND');}
  if(settlementBound){
    // No await on the successful path between this fence and invoking BEGIN.
    // Once BEGIN is invoked, neither its error nor its result can certify non-invocation.
    if(!liveRetirement)retirement.rejectPausedReservation();
    let blocked=retirement.retired()||!current()||!eligible();
    // The same request with the same continuation, checked and written again by the same guard, when its position has changed while it waited.
    const aim=blocked||!player?undefined:retirement.aim?.();
    if(aim!==undefined){encoded=guard.validateAndEncodeChatRequest({kind:mode,context:body.context,continuation:body.continuation,playerOffsetMs:aim,policy:requestPolicy});
     blocked=aim===null||!encoded.ok||retirement.retired()||!current()||!eligible();}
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
   if(!await hold(store,key,current,eligible,false)){denied++;throw Error('READ_DENIED_NO_REFUND');}
  if(!current()){
   await store.noEmission?.({key});denied++;throw Error('READ_DENIED_NO_REFUND');
  }
  }
  if(store.beforeDispatch){
    const closureEligible=settlementBound;
    let beginSent=false;
    if(closureEligible&&!retirement.armBeginObligation(key,epoch,portCurrent)){
      denied++;throw Error('DISPATCH_COMMIT_UNKNOWN');
    }
    const decision=await store.beforeDispatch({key,onSent(){
      beginSent=true;
    }});
    if(decision!=='COMMITTED'){
      if(decision==='CLOSED_NO_EMISSION'&&beginSent&&closureEligible&&retirement.excludeUncommittedBegin(key,epoch,portCurrent)&&
          retirement.confirmUncommittedBegin(key,epoch,portCurrent)){
        denied++;throw Error('READ_DENIED_NO_REFUND');
      }
      denied++;throw Error('DISPATCH_COMMIT_UNKNOWN');
    }
    if(closureEligible)retirement.beginCommitted(key,epoch,portCurrent);
  }
  const excludeReplayFetch=()=>settlementBound&&retirement.excludeDispatch(key,epoch);
  async function closeExcludedReplayFetch(){
    if(await store.closeExcludedFetch(key)==='COMMITTED'){
     retirement.confirmExcludedDispatch(key,epoch,portCurrent);
    }
  }
  if(settlementBound&&(!current()||!eligible()))retirement.observeBeforeFetch();
  if(excludeReplayFetch()){
   await closeExcludedReplayFetch();
   throw Error('READ_DENIED_AFTER_DISPATCH_MARK');
  }
  if(!await hold(store,key,current,eligible,!!store.beforeDispatch)){if(store.beforeDispatch)onUnsettled();denied++;throw Error('READ_DENIED_AFTER_DISPATCH_MARK');}
  dispatches++;let response;const dispatchInit={...dispatchRequest,body:encoded.encodedBody,effectBinding,
   ...(settlementBound?{enter:()=>{retirement.enterInvocation(key,epoch);store.markInvocation(key);},invoked:()=>retirement.noteDispatch(key,epoch,portCurrent),canDrain:()=>retirement.canSettle(key,epoch)}:{})};
  const permitSettlement=()=>settlementBound&&retirement.canSettle(key,epoch);
  try{if(admittedMode==='replay')startReplayTimeout();response=await monitor.send('A',url,dispatchInit);}catch(e){if(excludeReplayFetch()){await closeExcludedReplayFetch();throw e;}if(liveRetirement&&retirement.discarding())unsettledBodies.add(epoch);if(store.beforeDispatch)onUnsettled();
   // The page goes into the memory of the browser: this may be the last word it can say.
   if(e.cut===true&&leaving()&&typeof store.ended==='function')store.ended();
   else try{await store.unknown(key);}catch{}throw e;}
  if(response.failure){
   const {kind,delay}=response.failure;
   let closed='UNKNOWN_DENY';
   if(typeof store.fail==='function')try{closed=await store.fail({key,delay,failure:kind});}catch{}
   if(closed!=='COMMITTED'){if(store.beforeDispatch)onUnsettled();try{await store.unknown(key);}catch{}}
   return Object.freeze({status:response.status,failure:kind});
  }
  if(!current()&&!permitSettlement()){
   if(liveRetirement&&retirement.discarding())unsettledBodies.add(epoch);
   await store.unknown(key);
   throw Object.assign(Error('D_SOURCE_EFFECT_DENIED'),{localBodySettled:false});
  }
  // Keep the global local-flight accounting through actual body parsing. Abort is not remote completion.
  let used=false;return Object.freeze({status:response.status,async json(){if(used)throw Error('BODY_ALREADY_CONSUMED');used=true;try{const payload=await response.json(),info=url.includes('_replay')?core.extractReplayContinuationInfo(payload):core.extractContinuationInfoFromResponse(payload);if(!info){throw Error('RESPONSE_CONTINUATION_UNKNOWN');}if(settlementBound&&(retirement.discarding()||!current())&&(!permitSettlement()||!retirement.validateSettlement(payload)))throw Error('D_SOURCE_EFFECT_DENIED');let delay=body.currentPlayerState?0:info.timeoutMs;
   const choice=liveRetirement&&admittedMode==='live'&&info.type==='reloadContinuationData'&&
       delay===null&&!dispatchInit.signal.aborted&&!retirement.discarding()&&current()
       ?retirement.resolveMissing(payload,info,key,epoch,portCurrent):null;
   const localOnly=choice?.localOnly===true,derived=choice?.delay!=null;
   if(derived){delay=choice.delay;}
   const settlement=(admittedMode==='replay'||liveRetirement&&retirement.discarding())&&retirement.validateSettlement(payload)
    ?store.settleWithReadback({key,delay,signal:dispatchInit.signal,permit:()=>retirement.canReadback(key,epoch)})
    :store.settle({key,now:now(),delay,localOnly,derived,retainTerminal:!!liveRetirement&&!retirement.discarding()&&current()&&
      retirement.validateSettlement(payload)});const settled=settlementBound?await retirement.untilDeadline(settlement):await settlement;if(settled!==undefined&&settled!=='COMMITTED'){
   throw Error('SETTLEMENT_UNKNOWN');}if(derived&&settled!=='COMMITTED')throw Error('ACK_REQUIRED');if(localOnly&&settled!=='COMMITTED')throw Error('LOCAL_RECEIPT_MISSING');if(!localOnly&&settlementBound&&settled==='COMMITTED'){retirement.confirmSettlement(key,epoch,portCurrent,payload);}return payload;}catch(e){if(store.beforeDispatch)onUnsettled();if(liveRetirement&&retirement.discarding())unsettledBodies.add(epoch);const marking=store.unknown(key);if(settlementBound)await retirement.untilDeadline(marking);else await marking;throw e;}}});
 };}
 return Object.freeze({transport,wake,noteReadBudgetWake,canRetire(epoch){
   const m=monitors.get(epoch)?.status();
   const settled=!!m&&(!m.active&&!m.unknown||errorBodiesSettled.has(epoch));
   return settled&&!unsettledBodies.has(epoch)&&![...waiting.keys()].some(k=>k.startsWith(epoch+':READ:'));
  },status:()=>Object.freeze({dispatches,denied,waiting:waiting.size,attempted:attempted.size})});
}
module.exports={createAccounting,createServerClock,holdOf,READ_REQUEST_POLICY};
