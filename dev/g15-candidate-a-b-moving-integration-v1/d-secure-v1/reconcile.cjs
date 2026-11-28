'use strict';
const core=require('../../../src/chat-read-core.js');
// DEV private orchestration only. Hints resample native top refs, never carry authority.
// Source: old respond/invalidate lifecycle; fixed Courier and actual new-domain issuer.
function createReconciler({authority,realm,dataChannel,retirement,readSettled,report=()=>{}}){
 const route=dataChannel?.route;if(!route||typeof dataChannel.request!=='function')throw Error('BROWSER_ROUTE_DENIED');
 let active=null,pending=null,attempt=null;
 function observeWithSnapshot(){
  const snapshot={};
  const observed=authority.observe(realm,route,snapshot);
  // Report after observation, so no console call can interleave the queries.
  if(snapshot.watch)report('WATCH_CANDIDATES',snapshot.watch==='ONE'?'PASS':'UNKNOWN',snapshot.watch);
  if(snapshot.player)report('PLAYER_CANDIDATES',snapshot.player==='ONE'?'PASS':'UNKNOWN',snapshot.player);
  return observed;
 }
 async function step(){
  const observed=observeWithSnapshot();
  if(active&&authority.current(active)){
   if(observed.state==='WAIT')report('GENERATION','WAIT_EXPECTED','WAIT',active);
   return {state:observed.state==='WAIT'?'WAIT':'ACTIVE',candidate:active};
  }
  let receipt=null,coordinator=null;
  if(active){coordinator=retirement(active);if(!coordinator){report('GENERATION','UNKNOWN','UNKNOWN_DENY',active);return {state:'UNKNOWN_DENY'};}coordinator.begin();receipt=coordinator.receipt();if(!receipt){report('GENERATION','WAIT_EXPECTED','WAIT_L1',active);return {state:'WAIT_L1'};}if(readSettled?.(active)!==true){report('GENERATION','WAIT_EXPECTED','WAIT_LOCAL_TRANSPORT',active);return {state:'WAIT_LOCAL_TRANSPORT'};}authority.retire(active);}
  if(observed.state!=='READY'){
   report('GENERATION',observed.state==='UNKNOWN'?'UNKNOWN':'WAIT_EXPECTED',observed.reason??observed.state,active);
   return {state:observed.state};
  }
  if(pending)return pending;
  const identity=observed.value;
  if(attempt&&['document','watch','video','targetId'].every(k=>attempt[k]===identity[k])){report('GENERATION','DENIED_POLICY','ATTEMPT_SPENT_DENY',attempt);return {state:'ATTEMPT_SPENT_DENY'};}
  attempt=identity;
  pending=(async()=>{
   const bytes=new Uint8Array(16);realm.crypto.getRandomValues(bytes);const operationId=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
   const result=await dataChannel.request(operationId),latest=observeWithSnapshot();
   if(latest.state!=='READY'||!['document','watch','player','video','targetId'].every(k=>latest.value[k]===identity[k])){report('GENERATION','DENIED_POLICY','STALE_DENY',identity);return {state:'STALE_DENY'};}
   // Actual old-D lifecycle predicate, retained in current chat-read-core.
   const old=active&&authority.inspect(active);
   const established=core.canEstablishPageLifecycle({navigationPending:!!active,pageDataUpdated:true,
    navigationTargetMatched:result?.targetId===latest.value.targetId,pageTargetChanged:!old||old.targetId!==latest.value.targetId,
    bootstrapTargetMatched:result?.targetId===latest.value.targetId,pageStateUsable:!!result?.continuation&&!!result?.context&&result?.mode==='live'});
   if(!established.ok){report('GENERATION','DENIED_POLICY',result?.mode==='replay'?'MODE_NOT_LIVE':'SOURCE_ESTABLISHMENT_DENIED',identity);return {state:'SOURCE_ESTABLISHMENT_DENIED'};}
   const c=authority.admit({realm,route,result,operationId,previous:active,coordinator,receipt});
   if(!c){report('GENERATION','DENIED_POLICY','ADMISSION_DENIED',identity);return {state:'ADMISSION_DENIED'};}report('GENERATION','PASS','NONE',c);active=c;return {state:'ADMITTED',candidate:c};
  })();try{return await pending;}finally{pending=null;}
 }
 return Object.freeze({step,route});
}
module.exports={createReconciler};
