'use strict';

function applyContent(edit) {
    edit('dev-b-authority', [
        ["if(snapshot)snapshot.readiness=ad?'AD_WAIT':!ready?'MEDIA_NOT_READY':'MEDIA_READY';",
         "if(snapshot){snapshot.readiness=ad?'AD_WAIT':!ready?'MEDIA_NOT_READY':'MEDIA_READY';snapshot.nativeEnded=ended;}"],
        ["function current(c){", `function liveEnd(c,channel,eventTarget){
  const v=candidates.get(c);
  if(v?.mode!=='live'||!v.confirmed||!v.owner||!v.live||eventTarget!==v.video||
     channel?.closed!==false||dataReceipts.get(v.result)?.channel!==channel)return null;
  const snapshot={},s=observe(v.realm,v.route,snapshot),f=s.value;
  return s.state==='WAIT'&&snapshot.nativeEnded===true&&f.visible&&!f.adActive&&!f.seeking&&
     ['document','watch','player','video','targetId'].every(k=>v[k]===f[k])?f:null;
 }
 function current(c){`],
        ["dataReceiptTime,observation,replayEffectCurrent});","dataReceiptTime,observation,replayEffectCurrent,liveEnd});"],
        ["request(operationId,scope,sourceId,predecessorId){",
         "request(operationId,scope,sourceId,predecessorId,transitionFrom){"],
        ["...(predecessorId===undefined?{}:{predecessorId})",
         "...(predecessorId===undefined?{}:{predecessorId}),...(transitionFrom===undefined?{}:{transitionFrom})"]
    ]);
    edit('dev-d-client', [
        [" function sourceWake(){", " function sourceWake(type,event){\n    if(typeof type==='string')reconciler?.modeHint(type,event?.target);"],
        ["navigation.hint(event);sourceWake();","navigation.hint(event);sourceWake(event);"],
        [" for(const event of ['loadeddata','canplay','playing','pause','seeking','seeked','ratechange'])listen(document,event);",
         ` for(const type of ['loadeddata','canplay','playing','pause','seeking','seeked','ratechange','ended'])
   listen(document,type,event=>sourceWake(type,event));
 listen(realm,'visibilitychange',()=>sourceWake('visibilitychange'));`],
        [" listen(realm,'visibilitychange');\n", ""]
    ]);
    edit('dev-d-reconcile', [
        [" let lastSnapshot, activeBinding;", " let lastSnapshot, activeBinding,modeTransition=null;"],
        [" function cancelWaiting(){", ` function sameTransition(row,observed,nav){
  const f=observed.value;
  return !disposed&&row.owner===active&&row.navigation===nav&&row.connection===dataChannel.connection()&&
   f&&exact.every(k=>f[k]===row.identity[k])&&f.visible&&!f.adActive&&!f.seeking;
 }
 function invalidateModeTransition(row){
  row.invalid=true;
  if(attempt?.transition===row)cancelWaiting();
 }
 function modeHint(type,target){
  if(disposed||!active)return;
  const connection=dataChannel.connection();
  if(modeTransition?.owner!==active&&type==='ended'&&activeBinding?.mode==='live'&&
     activeBinding.connection===connection&&activeNavigation&&!activeNavigation.pending){
   const identity=authority.liveEnd(active,connection,target);
   if(identity)modeTransition={owner:active,binding:activeBinding,navigation:activeNavigation,identity,connection,cued:false,invalid:false};
  }
  const row=modeTransition;
  if(row?.owner!==active||row.invalid)return;
  const observed=authority.observe(realm,route);
  const nav=navigation.sample(authority.observeTarget(realm));
  if(type==='yt-navigate-start'||!sameTransition(row,observed,nav)){invalidateModeTransition(row);return;}
  if(type==='yt-page-data-updated')row.cued=true;
 }
 function cancelWaiting(){`],
        ["   checkRecoveryWait(attempt,observed,navigationState);", `   const transition=modeTransition?.owner===active?modeTransition:null;
   if(transition&&!transition.invalid&&!sameTransition(transition,observed,navigationState))invalidateModeTransition(transition);
   const sameTargetTransition=transition?.cued&&transition.navigation===navigationState;
   checkRecoveryWait(attempt,observed,navigationState);`],
        ["if(active&&activeNavigation===navigationState&&authority.current(active)){",
         "if(active&&!sameTargetTransition&&activeNavigation===navigationState&&authority.current(active)){"],
        ["  if(observed.state!=='READY'){", `  if(transition?.invalid&&transition.navigation===navigationState)return {state:'STALE_GENERATION'};
  if(observed.state!=='READY'){`],
        ["  if(!attempt||attempt.navigation!==navigationState||!exact.every(k=>attempt.identity[k]===identity[k])){",
         "  if(!attempt||attempt.navigation!==navigationState||!exact.every(k=>attempt.identity[k]===identity[k])||\n     sameTargetTransition&&attempt.transition!==transition){"],
        ["   attempt={identity,navigation:navigationState,sourceId,operationId:sourceId,predecessor,connection,",
         "   attempt={identity,navigation:navigationState,sourceId,operationId:sourceId,predecessor,connection,\n    transition:sameTargetTransition?transition:null,"],
        ["if(candidateAttempt.sourceSignal===sourceSignal||!Number.isFinite(now)||",
         "if(candidateAttempt.transition||candidateAttempt.sourceSignal===sourceSignal||!Number.isFinite(now)||"],
        ["?candidateAttempt.predecessor:undefined),latest=observeWithSnapshot();",
         "?candidateAttempt.predecessor:undefined,candidateAttempt.transition?.binding.operationId),latest=observeWithSnapshot();"],
        ["    if(disposed)return {state:'STALE_GENERATION'};\n    if(outcome.kind",
         `    if(disposed)return {state:'STALE_GENERATION'};
    if(candidateAttempt.transition){
     const selected=candidateAttempt.transition;
     if(selected.invalid||!sameTransition(selected,latest,navigation.sample(lastSnapshot.target))||latest.state!=='READY'){
      invalidateModeTransition(selected);return {state:'STALE_GENERATION'};
     }
     if(candidateAttempt.waiting)return {state:'WAIT_DATA_BUDGET'};
     if(outcome.kind!=='VALID_DATA'||outcome.result?.mode!=='replay'||outcome.result.targetId!==identity.targetId)
      return {state:'POLICY_DENIED'};
     return establish(outcome.result,latest,navigationState,identity,operationId,coordinator,receipt);
    }
    if(outcome.kind`],
        ["return Object.freeze({step,route,abandon,", "return Object.freeze({step,route,abandon,modeHint,"],
        ["return !disposed&&candidate===active&&navigation.sample(authority.observeTarget(realm))===activeNavigation",
         "return !disposed&&candidate===active&&!(modeTransition?.owner===candidate&&modeTransition.cued)&&\n      navigation.sample(authority.observeTarget(realm))===activeNavigation"]
    ]);
}

function applyWorker(edit) {
    edit('dev-b-authority', [
        ["now,predecessorTarget,report=()=>{},scope={}})", "now,predecessorTarget,requiredReplay=false,report=()=>{},scope={}})"],
        ["(answer.mode==='live'||answer.mode==='replay'&&sourceId===operationId)",
         "(!requiredReplay&&answer.mode==='live'||answer.mode==='replay'&&sourceId===operationId)"],
        ["  return lag?{disposition:'PREDECESSOR_TARGET_LAG'}:{result:answer,qualified};",
         "  return lag?{disposition:'PREDECESSOR_TARGET_LAG'}:{result:requiredReplay&&!qualified?null:answer,qualified};"],
        ["   const predecessorId=request?.predecessorId;", "   const predecessorId=request?.predecessorId,transitionFrom=request?.transitionFrom;"],
        ["if(!closed&&Reflect.ownKeys(request).length===2)dataQueue.remove(port,request.operationId);",
         "if(!closed&&Reflect.ownKeys(request).length===2){\n     if(lastAdmitted?.transitionOperation&&lastAdmitted.transitionOperation===request.operationId)lastAdmitted.transitionCancelled=true;\n     dataQueue.remove(port,request.operationId);\n    }"],
        ["Reflect.ownKeys(request).length!==(predecessorId===undefined?4:5)",
         "Reflect.ownKeys(request).length!==4+Number(predecessorId!==undefined)+Number(transitionFrom!==undefined)"],
        ["   const {operationId,sourceId,targetId}=request;\n   const queued=dataQueue.begin", `   const {operationId,sourceId,targetId}=request;
   const transition=transitionFrom===undefined?null:spent.get(transitionFrom);
   const exactTransition=()=>!closed&&transition&&transition===lastAdmitted&&transition.admitted&&
     !transition.transitionCancelled&&transition.explicitlyRevoked&&transition.revoked&&transition.mode==='live'&&transition.targetId===targetId;
   if(transitionFrom!==undefined){
    if(predecessorId!==undefined||typeof transitionFrom!=='string'||sourceId!==operationId||transitionFrom===operationId||
       !exactTransition()||transition.transitionOperation&&transition.transitionOperation!==operationId){
     port.postMessage({kind:'D_RESULT',operationId,route,result:null});return;
    }
    transition.transitionOperation=operationId;
   }
   const queued=dataQueue.begin`],
        ["   async function claim(input,trace){", "   async function claim(input,trace){\n    if(transitionFrom!==undefined&&!exactTransition())return 'UNKNOWN_DENY';"],
        ["predecessorTarget:exactPredecessor,report,scope", "predecessorTarget:exactPredecessor,requiredReplay:transitionFrom!==undefined,report,scope"]
    ]);
}

module.exports={applyContent,applyWorker};
