'use strict';
// DEV bridge at the existing Owner transport entry. No default grant/DB/provision.
// Store is a required separate qualification gate; test stores are never Host proof.
const {createBodyGuard,FIXTURE_POLICY,B2_POLICY}=require('../../g15-g2-e1e2-isolated-guards/guards.cjs');
const core=require('../../../src/chat-read-core.js');
const {createTransport}=require('../transport.cjs');
const {readBoundedJSON,cancelBody,validResponsePolicy}=require('./response-body.cjs');
function createAccounting({store,now,responsePolicy=null,onMeasurement=null,requestPolicy=FIXTURE_POLICY,report=()=>{}}){
 const attempted=new Set(),waiting=new Map(),monitors=new Map(),unsettledBodies=new Set(),errorBodiesSettled=new Set();let dispatches=0,denied=0;
 async function hold(key,current,eligible,begun){if(!current()){if(begun)await store.unknown(key);else await store.noEmission?.({key});return false;}if(eligible())return true;return new Promise(resolve=>waiting.set(key,{current,eligible,committed:true,begun,resolve}));}
 async function reserve(key,current,eligible){if(attempted.has(key)){report('ACCOUNTING','DENIED_POLICY','ALREADY_SPENT');return false;}attempted.add(key);
  try{const a=await store.claim({key,now:now()});if(a==='COMMITTED'&&!current()){await store.noEmission?.({key});return false;}if(a==='COMMITTED'&&current()&&eligible())return true;if(!['COMMITTED','NO_DEBIT'].includes(a)){report('ACCOUNTING',a==='ALREADY_SPENT'?'DENIED_POLICY':'UNKNOWN',a==='ALREADY_SPENT'?a:'UNKNOWN_DENY');return false;}
   if(a==='NO_DEBIT')report('ACCOUNTING','WAIT_EXPECTED','NO_DEBIT');
   return await new Promise(resolve=>waiting.set(key,{current,eligible,committed:a==='COMMITTED',resolve}));
  }catch{report('ACCOUNTING','ERROR_UNEXPECTED','ACCOUNT_EXCEPTION');return false;}
 }
 async function wake(){for(const[key,w]of waiting){if(!w.current()){waiting.delete(key);if(w.committed){if(w.begun)await store.unknown(key);else await store.noEmission?.({key});}w.resolve(false);continue;}if(!w.eligible())continue;if(w.committed){waiting.delete(key);w.resolve(true);continue;}let a;try{a=await store.claim({key,now:now()});}catch{report('ACCOUNTING','ERROR_UNEXPECTED','ACCOUNT_EXCEPTION');a='UNKNOWN_DENY';}if(a!=='NO_DEBIT'){if(a!=='COMMITTED')report('ACCOUNTING',a==='ALREADY_SPENT'?'DENIED_POLICY':'UNKNOWN',a==='ALREADY_SPENT'?a:'UNKNOWN_DENY');}if(a!=='NO_DEBIT'){waiting.delete(key);if(a==='COMMITTED'&&!w.current())await store.noEmission?.({key});w.resolve(a==='COMMITTED'&&w.current());}}}
 function transport({epoch,current,eligible=()=>true,send}){if(monitors.has(epoch))throw Error('DUPLICATE_EPOCH_TRANSPORT');let serial=0;const measurements=new WeakMap();const guard=createBodyGuard(),monitor=createTransport({fetch:async(url,init)=>{
   report('READ_DISPATCH','PASS');
   const raw=await send(url,init);
   if(!(raw.status>=200&&raw.status<300)){report('RESPONSE_ACCEPT','DENIED_POLICY','HTTP_ERROR');if(!await cancelBody(raw)){report('RESPONSE_ACCEPT','UNKNOWN','ERROR_BODY_CANCELLATION_UNKNOWN');unsettledBodies.add(epoch);throw Object.assign(Error('ERROR_BODY_CANCELLATION_UNKNOWN'),{localBodySettled:false});}errorBodiesSettled.add(epoch);return {status:raw.status};}
   function remember(m){measurements.set(init,{bytes:m.bytes,contentLengthPresent:m.contentLengthPresent,contentLengthValue:m.contentLengthValue,code:m.code});}
   return {status:raw.status,async json(){try{const result=await readBoundedJSON(raw,responsePolicy,{signal:init.signal});remember(result);return result.payload;}catch(e){remember(e);
    const code=e.code;report('RESPONSE_ACCEPT',code==='RESPONSE_BODY_INVALID'||code==='BODY_PROTOCOL'||code==='BODY_STREAM_UNAVAILABLE'||code==='BODY_CHUNK_INVALID'?'ERROR_UNEXPECTED':'DENIED_POLICY',code);
    if(e.localBodySettled!==true)unsettledBodies.add(epoch);throw e;}}};
  }});monitors.set(epoch,monitor);return async(url,init)=>{
  if(!['/youtubei/v1/live_chat/get_live_chat?prettyPrint=false','/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false'].includes(url)||init?.method!=='POST'||init.credentials!=='omit'){report('BODY_GUARD','DENIED_POLICY','FIXED_READ_ONLY');throw Error('FIXED_READ_ONLY');}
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
  const key=epoch+':READ:'+ ++serial;if(!encoded.ok||!await reserve(key,current,eligible)){denied++;throw Error('READ_DENIED_NO_REFUND');}
  if(!await hold(key,current,eligible,false)){denied++;throw Error('READ_DENIED_NO_REFUND');}
  if(store.beforeDispatch&&await store.beforeDispatch({key})!=='COMMITTED'){report('ACCOUNTING','UNKNOWN','DISPATCH_COMMIT_UNKNOWN');denied++;throw Error('DISPATCH_COMMIT_UNKNOWN');}
  if(!await hold(key,current,eligible,!!store.beforeDispatch)){denied++;throw Error('READ_DENIED_AFTER_DISPATCH_MARK');}
  report('ACCOUNTING','PASS');
  dispatches++;let response;const dispatchInit={...init,body:encoded.encodedBody};
  let reported=false;function reportMeasurement(completed){if(reported)return;reported=true;const m=measurements.get(dispatchInit);measurements.delete(dispatchInit);if(typeof onMeasurement!=='function'||!m)return;
   // Private fixed scalars only; never forward the result/error/payload or operation identity.
   let outcome=m.code==='RESPONSE_BODY_LIMIT'?'LIMIT':m.code==='BODY_ABORTED'?'ABORT':m.code==='INVALID_UTF8'?'INVALID_UTF8':m.code==='INVALID_JSON'?'INVALID_JSON':m.code?'STREAM_ERROR':'EOF';
   if(outcome==='EOF'){let live=false;try{live=current()===true;}catch{}outcome=!live?'STALE':completed?'EOF':'UNKNOWN';}
   const receipt=Object.freeze({mode,decodedBytes:m.bytes,contentLengthPresent:m.contentLengthPresent===true,...(Number.isSafeInteger(m.contentLengthValue)&&m.contentLengthValue>=0?{contentLengthValue:m.contentLengthValue}:{}),outcome,localSettlement:completed?'LOCAL_SETTLED_REMOTE_UNKNOWN':'EMISSION_UNKNOWN'});
   try{const result=onMeasurement(receipt);if(result&&typeof result.then==='function')Promise.resolve(result).catch(()=>{});}catch{}
  }
  try{response=await monitor.send('A',url,dispatchInit);}catch(e){report('READ_DISPATCH','ERROR_UNEXPECTED','FETCH_FAILED');try{await store.unknown(key);}catch{}throw e;}
  // Keep the global local-flight accounting through actual body parsing. Abort is not remote completion.
  let used=false;return Object.freeze({status:response.status,async json(){if(used)throw Error('BODY_ALREADY_CONSUMED');used=true;try{const payload=await response.json(),info=url.includes('_replay')?core.extractReplayContinuationInfo(payload):core.extractContinuationInfoFromResponse(payload);if(!info){report('RESPONSE_ACCEPT','DENIED_POLICY','RESPONSE_CONTINUATION_UNKNOWN');throw Error('RESPONSE_CONTINUATION_UNKNOWN');}const settled=await store.settle({key,now:now(),delay:body.currentPlayerState?0:info.timeoutMs});if(settled!==undefined&&settled!=='COMMITTED'){report('ACCOUNTING','UNKNOWN','SETTLEMENT_UNKNOWN');throw Error('SETTLEMENT_UNKNOWN');}reportMeasurement(true);return payload;}catch(e){try{await store.unknown(key);}finally{reportMeasurement(false);}throw e;}}});
 };}
 return Object.freeze({transport,wake,canRetire(epoch){const m=monitors.get(epoch)?.status();return !!m&&(!m.active&&!m.unknown||errorBodiesSettled.has(epoch))&&!unsettledBodies.has(epoch)&&![...waiting.keys()].some(k=>k.startsWith(epoch+':READ:'));},status:()=>Object.freeze({dispatches,denied,waiting:waiting.size,attempted:attempted.size})});
}
module.exports={createAccounting,B2_POLICY};
