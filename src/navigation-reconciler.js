'use strict';
const core=require('./chat-read-core.js');
// DEV private orchestration only. Hints resample native top refs, never carry authority.
// Source: old respond/invalidate lifecycle; fixed Courier and actual new-domain issuer.
function createNavigationReadiness(authority, realm) {
    let current,lastWatch,continuous=true;
    function sample(target, hint) {
        if (target === undefined) { if(current)continuous=false; return null; }
        if (!current || current.target !== target) {
            current = {target, priorObserved: current, previousWatch: lastWatch, pending: !!current, pageDataUpdated: false, navigationFinished: false};
            if(target!==null)lastWatch=current;
        }
        if (current.pending && target !== null) {
            if (hint === 'yt-page-data-updated') current.pageDataUpdated = true;
            if (hint === 'yt-navigate-finish') current.navigationFinished = true;
        }
        return current;
    }
    function hint(type) {
        sample(authority.observeTarget(realm), type);
    }
    const initial={};
    const first=sample(authority.observeTarget(realm,undefined,initial));
    if(first&&initial.home)first.home=true;
    return {sample,hint,observed:()=>continuous?current:null};
}
function createReconciler({notice,readUnsettled,authority,realm,dataChannel,retirement,readSettled,navigation,sourceOpportunity,dataOpportunity,wake,report=()=>{}}){
 const route=dataChannel?.route;if(!route||typeof dataChannel.request!=='function')throw Error('BROWSER_ROUTE_DENIED');
 let active=null,activeNavigation=null,pending=null,attempt=null,retired=null, observedTarget, routeScope={};
 const originalConnection=dataChannel.connection();let discoveryClosed=false;
 let activeH1,activeH1Attempt,confirmedAckCandidate;
 const attemptScopes=new WeakMap();
 let sealedRecovery=null, cleanRevision=0;
  const recoveryDelay=2000;
  function dropRecoveryWait(row,reason){
   const wait=row?.recoveryWait;
   if(!wait)return;
   row.recoveryWait=null;
   try{if(wait.timer!==null)realm.clearTimeout(wait.timer);}catch{}
   if(reason)report('D_DATA',reason==='B1R_CANCELLED'?'DENIED_POLICY':'ERROR_UNEXPECTED',reason,row.identity);
  }
  function recoveryClock(){
   try{
    const now=realm.performance.now();
    if(Number.isFinite(now)&&now>=0)return now;
   }catch{}
   return null;
  }
  function checkRecoveryClock(row,wait,timerFired=false){
   const now=recoveryClock();
   if(now===null||now<wait.checkedAt){
    dropRecoveryWait(row,'B1R_CLOCK_INVALID');return false;
   }
   wait.checkedAt=now;
   if(now-wait.startedAt<recoveryDelay){
    if(timerFired)dropRecoveryWait(row,'B1R_TIMER_EARLY');
    return false;
   }
   if(!wait.elapsed){
    wait.elapsed=true;
    report('D_DATA','PASS','B1R_WAIT_ELAPSED',row.identity);
   }
   return true;
  }
  function beginRecoveryWait(row){
   const now=recoveryClock();
   if(now===null||now+recoveryDelay<=now){
    report('D_DATA','ERROR_UNEXPECTED','B1R_CLOCK_INVALID',row.identity);return;
   }
   const wait={startedAt:now,checkedAt:now,timer:null,elapsed:false};
   row.recoveryWait=wait;
   try{
    wait.timer=realm.setTimeout(()=>{
     if(disposed||attempt!==row||row.recoveryWait!==wait)return;
     if(checkRecoveryClock(row,wait,true))wake();
    },recoveryDelay);
   }catch{dropRecoveryWait(row,'B1R_TIMER_FAILED');return;}
   if(row.recoveryWait===wait)report('D_DATA','WAIT_EXPECTED','B1R_WAIT_STARTED',row.identity);
  }
  function checkRecoveryWait(row,observed,nav){
   const wait=row?.recoveryWait;
   if(!wait)return;
   if(disposed||nav!==row.navigation||dataChannel.connection()!==row.connection||
       !['READY','WAIT'].includes(observed.state)||!exact.every(k=>observed.value[k]===row.identity[k])){
    dropRecoveryWait(row,'B1R_CANCELLED');return;
   }
   checkRecoveryClock(row,wait);
  }
  const heldLifetime=300000;
  let disposed=false;
  function dropHeld(reason){
   const held=attempt?.held;
   if(!held)return;
   attempt.held=null;
   try{realm.clearTimeout(held.timer);}catch{}
   if(reason)report('D_RESULT','DENIED_POLICY',reason,attempt.identity);
  }
  function heldState(row, observed, nav){
   const held=row.held;
   if(!held)return null;
   let now;
   try{now=realm.performance.now();}catch{}
   if(!Number.isFinite(now)||now<held.checkedAt||now-held.receivedAt>=heldLifetime){
    dropHeld('DATA_HELD_EXPIRED');return null;
   }
   if(disposed||nav!==row.navigation||!['READY','WAIT'].includes(observed.state)||
       !exact.every(k=>observed.value[k]===row.identity[k])||
       dataChannel.receiptTime(held.result,row.operationId)!==held.receivedAt){
    dropHeld('DATA_HELD_INVALIDATED');return null;
   }
   held.checkedAt=now;
   return held;
  }
  function holdData(row,result,operation,previous){
   const stamp=dataChannel.receiptTime(result,operation);
   let now;
   try{now=realm.performance.now();}catch{}
   if(stamp===null||!Number.isFinite(now)||now<stamp||now-stamp>=heldLifetime||
       result?.status!=='OK'||result.targetId!==row.identity.targetId||!['live','replay'].includes(result.mode))return false;
   if(attempt!==row||disposed||row.held||active!==previous||previous&&retired!==previous)return false;
   const held={result,previous,receivedAt:stamp,checkedAt:now,timer:null};
   row.held=held;
   try{held.timer=realm.setTimeout(()=>{
    if(attempt===row&&row.held===held)dropHeld('DATA_HELD_EXPIRED');
   },heldLifetime-(now-stamp));}
   catch{dropHeld('DATA_HELD_INVALIDATED');return false;}
   report('D_RESULT','WAIT_EXPECTED','DATA_HELD_MEDIA_WAIT',row.identity);
   return true;
  }
 let lastSnapshot, activeBinding,modeTransition=null;
 const exact=['document','watch','player','video','targetId'];
 function sameTransition(row,observed,nav){
  const f=observed.value;
  return !disposed&&row.owner===active&&row.navigation===nav&&row.connection===dataChannel.connection()&&
   f&&exact.every(k=>f[k]===row.identity[k])&&f.visible&&!f.adActive&&!f.seeking;
 }
 function invalidateModeTransition(row){
  row.invalid=true;
  if(attempt?.transition===row)cancelWaiting();
 }
 function returningLive(nav){
  const gap=nav?.priorObserved;
  return !!active&&retired===active&&activeBinding?.mode==='live'&&
   gap?.target===null&&gap.priorObserved===activeNavigation&&nav.previousWatch===activeNavigation&&
   attempt?.navigation===activeNavigation&&nav.pending&&nav.target===activeBinding.targetId&&
   navigation.observed()===nav;
 }
 // Timing only: one unstarted Watch between a retired Live and a new target.
 // The next navigation also waits, once, whether startup succeeded or was denied.
 function afterWaitingWatch(nav){
  const prior=nav?.priorObserved;
  if(!prior||!active||retired!==active||!attempt||!nav.pending||
     navigation.observed()!==nav||nav.previousWatch!==prior||nav===attempt.navigation)return false;
  if(attempt.navigation===prior)return attempt.afterSkippedWait===true&&attempt.finished&&
    (activeNavigation===prior||attempt.postB===true);
  return activeBinding?.mode==='live'&&attempt.navigation===activeNavigation&&
    prior.mediaWait===true&&prior.previousWatch===activeNavigation&&prior.priorObserved===activeNavigation;
 }
 let firstMediaCue, deferred;
 function clearDeferred(){
  const row=deferred;deferred=null;
  if(row?.timer!=null)try{realm.clearTimeout(row.timer);}catch{}
 }
 // Defer only before the original first opportunity. This wake grants nothing.
 function deferOnce(nav){
  if(!nav.navigationFinished&&!nav.pageDataUpdated&&!nav.mediaWait)return true;
  if(deferred)return !deferred.elapsed;
  const row=deferred={nav,elapsed:false};
  try{
   row.timer=realm.setTimeout(()=>{
    if(disposed||deferred!==row)return;
    row.timer=null;row.elapsed=true;
    if(navigation.observed()===nav)wake();
   },recoveryDelay);
  }catch{clearDeferred();return false;}
  return true;
 }
 // CQ-43F. One wait for each navigation, before its first DATA. It ends with the page update of the same navigation, never with time alone,
 // except for the cap. A clock or a timer that fails ends it at once, as if there were no gate.
 const pageGate={near:500,nearCap:5000,settle:1000,floor:2000,cap:10000};let gate=null;
 function clearGate(){
  const row=gate;gate=null;
  if(row?.timer!=null)try{realm.clearTimeout(row.timer);}catch{}
 }
 function pageWait(nav,covered){
  const now=recoveryClock();
  if(gate&&gate.nav!==nav)clearGate();
  if(now===null||gate&&now<gate.checkedAt){clearGate();return false;}
  const row=gate??={nav,startedAt:now,updatedAt:null,checkedAt:now,timer:null,open:false,capped:false};
  row.checkedAt=now;
  if(row.open)return false;
  if(nav.pageDataUpdated&&row.updatedAt===null)row.updatedAt=now;
  const cap=row.startedAt+(covered?pageGate.nearCap:pageGate.cap);
  const due=row.updatedAt===null?cap:covered?Math.min(cap,row.updatedAt+pageGate.near):Math.min(cap,Math.max(row.updatedAt+pageGate.settle,row.startedAt+pageGate.floor));
  if(row.timer!==null){try{realm.clearTimeout(row.timer);}catch{}row.timer=null;}
  if(now>=due){row.open=true;row.capped=row.updatedAt===null;return false;}
  try{row.timer=realm.setTimeout(()=>{
   if(disposed||gate!==row)return;
   row.timer=null;if(navigation.observed()===nav)wake();
  },Math.ceil(due-now));}catch{row.open=true;return false;}
  return true;
 }
 function modeHint(type,target){
  if(!disposed&&target&&typeof target==='object'&&(type==='playing'||type==='canplay')){
   const nav=navigation.observed();
   if((!active&&!attempt&&nav?.priorObserved?.home&&!nav.previousWatch||afterWaitingWatch(nav)||returningLive(nav))&&(nav.navigationFinished||nav.pageDataUpdated))
    firstMediaCue={nav,target:new WeakRef(target)};
  }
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
 function invalidatePost(row){
  if(!row?.postOwner||row.postInvalid)return;
  row.postInvalid=true;dropRecoveryWait(row);if(row.pendingAdmission)authority.revokeAdmission(row.pendingAdmission);
  if(row.connection?.closed===false)row.connection.cancelData(row.operationId);
  row.waiting=false;row.finished=true;
 }
 function invalidateDiscovery(){
  invalidatePost(attempt);
  discoveryClosed=true;checkDiscovery();
 }
 function checkDiscovery(){
  if(attempt?.postOwner&&(navigation.observed()!==attempt.navigation||
      dataChannel.connection()!==originalConnection))invalidatePost(attempt);
  if(!attempt?.discovery||attempt.discoveryInvalid)return;
  if(discoveryClosed||navigation.observed()!==attempt.navigation||dataChannel.connection()!==originalConnection){
   attempt.discoveryInvalid=true;
   dropRecoveryWait(attempt,'B1R_CANCELLED');
   if(originalConnection?.closed===false)originalConnection.cancelData(attempt.operationId);
   attempt.waiting=false;attempt.finished=true;
  }
 }
 function cancelWaiting(){
  if(attempt?.waiting){dataChannel.cancelData(attempt.operationId);attempt.waiting=false;}
 }
 function nextId(){
  const bytes=new Uint8Array(16);realm.crypto.getRandomValues(bytes);
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 }
 function traceNav(code,scope){report('CQ31','PASS',code,scope);}
 function observeWithSnapshot(){
  const snapshot={};lastSnapshot=snapshot;
  const observed=authority.observe(realm,route,snapshot);
  // Report after observation, so no console call can interleave the queries.
  if(snapshot.target!==observedTarget){observedTarget=snapshot.target;routeScope={};}
  const scope=active&&observed.value?.targetId===observedTarget&&authorityScope(active)||routeScope;
  const why=snapshot.watch==='ZERO'?'WATCH_NOT_MOUNTED':snapshot.player==='ZERO'?'PLAYER_NOT_MOUNTED':
   snapshot.readiness??observed.reason??'SOURCE_NOT_READY';
  notice?.(snapshot.target,why==='AD_WAIT'?'ad':snapshot.nativeEnded===true?'ended':observed.value?.paused===true?'pause':observed.state==='READY'?'media':'wait');
  report('SOURCE_READY',observed.state==='READY'?'PASS':
   observed.state==='WAIT'||snapshot.watch==='ZERO'||snapshot.player==='ZERO'?'WAIT_EXPECTED':'UNKNOWN',why,scope);
  if(snapshot.watch)report('WATCH_CANDIDATES',snapshot.watch==='ONE'?'PASS':'UNKNOWN',snapshot.watch,scope);
  if(snapshot.player)report('PLAYER_CANDIDATES',snapshot.player==='ONE'?'PASS':'UNKNOWN',snapshot.player,scope);
  return observed;
 }
 function authorityScope(candidate){return attemptScopes.get(candidate);}
 function cleanReady(f){return f?.ready&&f.visible&&!f.adActive&&!f.seeking&&!f.paused;}
 function sameCleanIdentity(row){
  return !disposed&&navigation.observed()===row.navigation&&navigation.sample(authority.observeTarget(realm))===row.navigation;
 }
 function sameCleanSource(row,f){
  return !!f&&!f.seeking&&exact.every(k=>f[k]===row.identity[k]);
 }
 function sameCleanContext(row,f){
  return sameCleanIdentity(row)&&dataChannel.connection()===row.connection&&sameCleanSource(row,f);
 }
 function retainSealed(row,f){
  return sameCleanIdentity(row)&&sameCleanSource(row,f)&&
      (dataChannel.connection()===row.connection||row.handoffPending||authority.canHandoffInitial(row.owner,row.connection));
 }
 function checkClean(type){
  if(type==='yt-navigate-start')cleanRevision++;
  if(sealedRecovery&&(type==='yt-navigate-start'||!retainSealed(sealedRecovery,authority.observe(realm,route).value)))
      sealedRecovery=null;
  const row=attempt;
  if(!row?.cleanFrom||row.invalid||row.finished&&row.stage!=='ELIGIBLE'&&!row.pendingAdmission)return;
  const f=authority.observe(realm,route).value;
  if(type!=='yt-navigate-start'&&sameCleanContext(row,f)&&(!row.inFlight&&!row.pendingAdmission||cleanReady(f)))return;
  row.invalid=true;row.connection.cancelData(row.operationId);
 }
 async function step(){
   if(disposed)return {state:'STALE_GENERATION'};
   const observed=observeWithSnapshot();
   const navigationState=navigation.sample(lastSnapshot.target);
   if(deferred&&deferred.nav!==navigationState)clearDeferred();
   traceNav(!navigationState?'NAV_UNAVAILABLE':navigationState.target===null?'NAV_NONWATCH':
    !activeBinding?'NAV_FIRST':activeBinding.targetId===navigationState.target?'NAV_SAME':'NAV_DIFFERENT',routeScope);
   if(navigationState){
    traceNav(navigationState===activeNavigation?'NAV_STABLE':navigationState.priorObserved?.target===null?'NAV_RETURN':'NAV_NEW',routeScope);
    if(navigationState.navigationFinished)traceNav('FINISH',routeScope);
    if(navigationState.pageDataUpdated)traceNav('PAGE_UPDATE',routeScope);
    if(firstMediaCue?.nav===navigationState&&observed.value?.video&&firstMediaCue.target.deref()===observed.value.video)traceNav('MEDIA_CUE',routeScope);
   }
   checkDiscovery();
   const transition=modeTransition?.owner===active?modeTransition:null;
   if(transition&&!transition.invalid&&!sameTransition(transition,observed,navigationState))invalidateModeTransition(transition);
   const sameTargetTransition=transition?.cued&&transition.navigation===navigationState;
   if(attempt?.postOwner&&(!["READY","WAIT"].includes(observed.state)||
      !exact.every(k=>observed.value[k]===attempt.identity[k])))invalidatePost(attempt);
   checkRecoveryWait(attempt,observed,navigationState);
   const held=attempt&&heldState(attempt,observed,navigationState);
  if(attempt?.waiting && (observed.state!=='READY'||attempt.navigation!==navigationState||
      !exact.every(k=>attempt.identity[k]===observed.value[k])))cancelWaiting();
     const replayEnd=active&&activeNavigation===navigationState&&navigation.observed()===navigationState&&
      lastSnapshot.nativeEnded===true&&observed.value?.visible&&!observed.value.adActive&&!observed.value.seeking&&
      attempt?.identity&&exact.every(k=>attempt.identity[k]===observed.value[k])&&authority.replayEndedContext(active);
   if(active){
     if(sameTargetTransition)activeH1?.('FIRST_FAILURE','MODE_TRANSITION');
    else if(activeNavigation!==navigationState)activeH1?.('FIRST_FAILURE','NAVIGATION_MISMATCH');
    else if(!replayEnd&&authority.current(active)){
   if(observed.state==='WAIT')report('GENERATION','WAIT_EXPECTED','WAIT_MEDIA',active);
   return {state:observed.state==='WAIT'?'WAIT':'ACTIVE',candidate:active};
    }
   }
  let receipt=null,coordinator=null;
  if(active){if(retired!==active)traceNav(activeNavigation!==navigationState?'RETIRE_NAV':'RETIRE_SOURCE',routeScope);coordinator=retirement(active);if(!coordinator){activeH1?.('FULL_L1_DENIED','COORDINATOR_MISSING');report('GENERATION','UNKNOWN','UNKNOWN_DENY',active);return {state:'UNKNOWN_DENY'};}activeH1?.('RETIREMENT_START','RETIREMENT_STARTED');authority.revokeAdmission(active);
    try{report('D16_RETIREMENT_CALLER','PASS','ORDINARY_RECONCILER',attemptScopes.get(active));}catch{}
    coordinator.begin();
    const exit=coordinator.evaluate();receipt=exit.receipt;
    if(receipt)activeH1?.('FULL_L1_PASS','FULL_L1_RECEIPT');
   if(!receipt){
    if(exit.state==='UNKNOWN_DENY'){
     if(activeNavigation===navigationState&&activeBinding?.targetId===lastSnapshot.target)
        notice?.(lastSnapshot.target,'movingStop');
     const reason=exit.reason;
      activeH1?.('FULL_L1_DENIED',["OWNER_PENDING","NATIVE_SETTLEMENT_PENDING","SCOPE_PENDING","READ_PENDING","RENDERER_PENDING","READ_ACCOUNTING_UNKNOWN","NATIVE_OR_CLEANUP_UNKNOWN","IDENTITY_UNKNOWN","PENDING_UNKNOWN","RENDERER_UNKNOWN","REGISTRY_UNKNOWN","SCOPE_UNKNOWN","OWNER_UNKNOWN","UNKNOWN_DENY","TEARDOWN_FAILED","SCOPE_BINDING_UNKNOWN","COMMIT_RIGHTS_REMAIN","PRESENTATION_ROOT_UNKNOWN","READ_RECEIPT_UNKNOWN","CALLBACK_ACCOUNTING_UNKNOWN","INSPECTION_UNKNOWN"].includes(reason)?reason:"FULL_L1_REASON_UNKNOWN");
      report('RETIREMENT','DENIED_POLICY',reason,active);
     return {state:'UNKNOWN_DENY'};
    }
    const reason=exit.reason;
     activeH1?.('FULL_L1_WAIT',["OWNER_PENDING","NATIVE_SETTLEMENT_PENDING","SCOPE_PENDING","READ_PENDING","RENDERER_PENDING","READ_ACCOUNTING_UNKNOWN","NATIVE_OR_CLEANUP_UNKNOWN","IDENTITY_UNKNOWN","PENDING_UNKNOWN","RENDERER_UNKNOWN","REGISTRY_UNKNOWN","SCOPE_UNKNOWN","OWNER_UNKNOWN","UNKNOWN_DENY","TEARDOWN_FAILED","SCOPE_BINDING_UNKNOWN","COMMIT_RIGHTS_REMAIN","PRESENTATION_ROOT_UNKNOWN","READ_RECEIPT_UNKNOWN","CALLBACK_ACCOUNTING_UNKNOWN","INSPECTION_UNKNOWN"].includes(reason)?reason:"FULL_L1_REASON_UNKNOWN");
     if(["OWNER_PENDING","NATIVE_SETTLEMENT_PENDING","SCOPE_PENDING","READ_PENDING","RENDERER_PENDING"].includes(reason))report('RETIREMENT','WAIT_EXPECTED',reason,active);
    else report('RETIREMENT','UNKNOWN','INSPECTION_UNKNOWN',active);
    if(readUnsettled?.(active)&&activeNavigation===navigationState&&activeBinding?.targetId===lastSnapshot.target)
        notice?.(lastSnapshot.target,'movingStop');
    if(activeBinding?.mode==='replay'&&typeof activeH1?.terminal==='string'&&/^REPLAY_/.test(activeH1.terminal)&&activeH1.terminal!=='REPLAY_NAVIGATION_DRAIN'&&
       activeNavigation===navigationState&&activeBinding?.targetId===lastSnapshot.target)
        notice?.(lastSnapshot.target,'movingStop');
    report('GENERATION','WAIT_EXPECTED','WAIT_L1',active);return {state:'WAIT_L1'};
   }if(readSettled?.(active)!==true){activeH1?.('LOCAL_TRANSPORT_WAIT','WAIT_LOCAL_TRANSPORT');report('GENERATION','WAIT_EXPECTED','WAIT_LOCAL_TRANSPORT',active);return {state:'WAIT_LOCAL_TRANSPORT'};}activeH1?.('LOCAL_TRANSPORT_EXIT','LOCAL_TRANSPORT_CLEAR');if(retired!==active){authority.retire(active);retired=active;authority.closeRetiredRead(active);activeH1?.('RETIREMENT_COMPLETE','RETIREMENT_COMPLETED');report('GENERATION','PASS','RETIREMENT_COMPLETED',active);}}
     if(replayEnd&&active&&retired===active&&authority.rotateRetiredAcquisitionPort(active,coordinator,receipt,dataChannel.connection())){
      wake();return {state:'WAIT'};
   }
   // Observe a completed Live retirement only. Never create a transition ticket here.
   if(active&&retired===active&&!transition&&activeBinding?.mode==='live'&&activeBinding.connection?.closed&&
      activeNavigation===navigationState&&lastSnapshot.nativeEnded===true&&observed.value?.visible&&
      !observed.value.adActive&&!observed.value.seeking&&attempt?.identity&&
      exact.every(k=>attempt.identity[k]===observed.value[k]))notice?.(observed.value.targetId,'movingStop');
   if(transition?.invalid&&transition.navigation===navigationState)return {state:'STALE_GENERATION'};
  if(observed.state!=='READY'){
   const status=observed.state==='WAIT'||observed.state==='NONWATCH'||observed.reason==='WATCH_NOT_UNIQUE'&&lastSnapshot.watch==='ZERO'||observed.reason==='PLAYER_NOT_UNIQUE'&&lastSnapshot.player==='ZERO'?'WAIT_EXPECTED':'UNKNOWN';
   report('D_DATA',status,'BEFORE_DATA_NOT_READY',routeScope);
   if(!active)report('UI',status,'SOURCE_NOT_ESTABLISHED',routeScope);
   if(navigationState&&observed.state==='WAIT')navigationState.mediaWait=true;
   report('GENERATION',observed.state==='UNKNOWN'?'UNKNOWN':'WAIT_EXPECTED',
     observed.state==='WAIT'?'WAIT_MEDIA':observed.reason??observed.state,routeScope);
   return {state:observed.state};
  }
  // On the first home to Watch transition a lone route event
  // can precede source hydration. Do not spend the one attempt yet.
  const priorWatch=navigationState?.priorObserved;
  const afterInvalid=!!priorWatch&&typeof priorWatch.target==='string'&&navigationState.pending&&
    navigationState.previousWatch===priorWatch&&priorWatch.target!==navigationState.target&&
    navigation.observed()===navigationState&&attempt&&attempt.navigation!==navigationState&&attempt.invalidSource===true&&
    attempt.finished&&activeNavigation!==priorWatch&&(!active||retired===active);
  const returning=returningLive(navigationState);
  // CQ-43F. Counted from here, so that it runs beside the older waits below and not after them.
  let gated=false;
  if(navigationState?.pending&&navigationState.priorObserved&&(active||attempt)&&attempt?.navigation!==navigationState&&
     !pending&&!returning&&!sameTargetTransition){
   const covered=!!receipt&&!!active&&retired===active&&navigationState.previousWatch===activeNavigation&&
    activeBinding?.connection===dataChannel.connection()&&['live','replay'].includes(activeBinding.mode)&&
    activeBinding.targetId!==navigationState.target;
   gated=pageWait(navigationState,covered);
  }
  // A page update can precede the new source. It neither ends nor restarts this wait.
  if(afterInvalid&&deferOnce(navigationState)){
    traceNav('WAIT_AFTER_INVALID',routeScope);return {state:'WAIT_SOURCE'};
  }
  const afterWait=afterWaitingWatch(navigationState);
  // Media readiness alone does not attest page hydration. Defer only the first opportunity.
  if(returning&&!navigationState.pageDataUpdated&&deferOnce(navigationState)){
   traceNav('WAIT_RETURN',routeScope);
   return {state:'WAIT_SOURCE'};
  }
  if(afterWait||!active&&!attempt&&navigationState?.priorObserved?.home&&!navigationState.previousWatch){
   const paired=navigationState.navigationFinished&&navigationState.pageDataUpdated;
   const media=firstMediaCue?.nav===navigationState&&firstMediaCue.target.deref()===observed.value.video&&!observed.value.seeking;
   if(!paired&&!media&&(!afterWait||deferOnce(navigationState))){
    traceNav('WAIT_EXISTING',routeScope);report('GENERATION','WAIT_EXPECTED',afterWait?'WAIT_NAVIGATION':'TOP_WAIT_SOURCE',routeScope);
    return {state:'WAIT_SOURCE'};
   }
   if(!afterWait)report('GENERATION','PASS','TOP_VERIFY_SOURCE',routeScope);
  }
  // A route-scoped hint or observed media recovery only opens the
  // existing one-shot verification. MAIN hydration is verified by DATA.
  if(!navigationState || navigationState.pending && !navigationState.navigationFinished &&
     !navigationState.mediaWait && !core.canReevaluatePageLifecycle({
        navigationPending:true,pageDataUpdated:navigationState.pageDataUpdated
     })){
    report('GENERATION','WAIT_EXPECTED','WAIT_NAVIGATION',routeScope);
    return {state:'WAIT_SOURCE'};
  }
  if(gated){
   traceNav('WAIT_PAGE_UPDATE',routeScope);report('GENERATION','WAIT_EXPECTED','WAIT_NAVIGATION',routeScope);
   return {state:'WAIT_SOURCE'};
  }
  if(!dataChannel.available()){report('PORT_CONNECT','WAIT_EXPECTED','WAIT_PORT',routeScope);return {state:'WAIT_PORT'};}
       if(pending)return pending;
    const identity=observed.value;
    if(sealedRecovery){
       const ready=sealedRecovery;
       if(active!==ready.owner||retired!==ready.owner||!retainSealed(ready,identity))sealedRecovery=null;
       else if(!cleanReady(identity))return {state:'WAIT_MEDIA'};
       else if(dataChannel.connection()!==ready.connection){
          if(ready.handoffPending)return {state:'WAIT'};
          const next=dataChannel.connection(), revision=cleanRevision;
          const current=()=>sealedRecovery===ready&&revision===cleanRevision&&active===ready.owner&&retired===ready.owner&&
             dataChannel.connection()===next&&sameCleanIdentity(ready)&&sameCleanSource(ready,authority.observe(realm,route).value);
          ready.handoffPending=true;
          const started=authority.handoffInitial(ready.owner,ready.connection,next,current,accepted=>{
             if(sealedRecovery!==ready)return;
             ready.handoffPending=false;
             if(!accepted||!current())sealedRecovery=null;
             else ready.connection=next;
             wake();
          });
          if(!started)sealedRecovery=null;
          return {state:'WAIT'};
       }
       else{
          sealedRecovery=null;
          const sourceId=nextId();
          attempt={identity:ready.identity,navigation:ready.navigation,sourceId,operationId:sourceId,connection:ready.connection,
             cleanFrom:ready.cleanFrom,cleanOwner:ready.owner,stage:'INITIAL',waiting:false,finished:false};
       }
    }
   if(attempt?.cleanFrom&&!attempt.finished&&attempt.connection!==dataChannel.connection())return {state:'STALE_GENERATION'};
   if(held){
    const row=attempt;
    dropHeld();
    if(held.previous!==active||active&&(!receipt||retired!==active))return {state:'STALE_GENERATION'};
    const outcome=establish(held.result,observed,navigationState,identity,row.operationId,coordinator,receipt);
    const result=authority.needsAdmissionAck(held.result)?await outcome:outcome;
    if(result.state==='ADMITTED')report('D_RESULT','PASS','DATA_HELD_ADMITTED',identity);
    return result;
   }
  if(!attempt||attempt.navigation!==navigationState||!exact.every(k=>attempt.identity[k]===identity[k])||
     sameTargetTransition&&attempt.transition!==transition){
   cancelWaiting();
   const sourceId=nextId();
   const connection=dataChannel.connection();
   const predecessor=attempt?.navigation!==navigationState&&receipt&&active&&retired===active&&
    navigationState.previousWatch===activeNavigation&&
    activeBinding?.connection===connection&&['live','replay'].includes(activeBinding.mode)&&activeBinding.targetId!==identity.targetId?activeBinding.operationId:undefined;
   const prior=navigationState.priorObserved, discovery=!discoveryClosed&&!active&&!predecessor&&!sameTargetTransition&&
      !!originalConnection&&connection===originalConnection&&navigation.observed()===navigationState&&
      typeof prior?.target==="string"&&prior.target!==identity.targetId&&
      attempt?.navigation===prior&&attempt.connection===originalConnection;
   const proof=active&&retired===active&&!sameTargetTransition&&coordinator?.recognize(receipt);
    const revisit=!!prior&&prior.target!==identity.targetId&&identity.targetId===activeBinding?.targetId&&
       prior!==activeNavigation&&navigationState!==activeNavigation&&navigationState!==prior&&
       navigationState.previousWatch===prior&&prior.previousWatch===activeNavigation;
    const postOwner=proof?.identity===coordinator?.identity&&proof?.kind==="DEV_FULL_LOCAL_L1"&&
      proof.identity.document===identity.document&&activeBinding?.mode==="replay"&&
      connection===originalConnection&&connection===activeBinding.connection&&
      navigation.observed()===navigationState&&prior?.priorObserved===activeNavigation&&
      attempt?.navigation===prior&&attempt.connection===connection&&attempt.postB===true&&
      typeof prior.target==="string"&&(revisit||new Set([activeBinding.targetId,prior.target,identity.targetId]).size===3)&&
      predecessor===undefined?Object.freeze({a:activeBinding.operationId,b:attempt.sourceId}):null;
   const postAck=!!postOwner&&(revisit||attempt?.lag===true&&attempt.stage==='RECOVERY');
   invalidatePost(attempt);
   firstMediaCue=undefined;
   clearDeferred();
   const pageWaited=gate?.nav===navigationState,pageCapped=pageWaited&&gate.capped;clearGate();
   const afterSkippedWait=afterWait&&attempt.navigation!==prior;
   attempt={identity,navigation:navigationState,sourceId,operationId:sourceId,predecessor,connection,discovery,postOwner,postAck,afterSkippedWait,pageWaited,
    transition:sameTargetTransition?transition:null,
    stage:'INITIAL',waiting:false,finished:false};
   report('SOURCE_ESTABLISH','STARTED','ATTEMPT_RESERVED',identity);
   traceNav(pageCapped?'RESERVE_PAGE_CAP':navigationState.pageDataUpdated?afterInvalid?'RESERVE_PAGE_WAITED':'RESERVE_PAGE':afterInvalid?'RESERVE_TIMEOUT':returning?'RESERVE_DEFERRED':navigationState.mediaWait?'RESERVE_MEDIA':'RESERVE_DIRECT',identity);
  }
  const candidateAttempt=attempt,{sourceId}=candidateAttempt;
   if(candidateAttempt.cleanFrom){checkClean();if(candidateAttempt.invalid)return {state:'STALE_GENERATION'};
       if((!candidateAttempt.finished||candidateAttempt.stage==='ELIGIBLE')&&!cleanReady(observed.value))return {state:'WAIT_MEDIA'};}
   if(active&&retired===active&&candidateAttempt.finished&&candidateAttempt.navigation===activeNavigation&&
      candidateAttempt.connection?.closed===true&&coordinator&&receipt){
         const owner=active, connection=dataChannel.connection(), revision=cleanRevision;
    const revoke=connection&&authority.sealRetiredAcquisition(owner,coordinator,receipt,connection,realm,()=>
        !disposed&&revision===cleanRevision&&active===owner&&retired===owner&&attempt===candidateAttempt&&
        navigation.observed()===navigationState&&navigation.sample(authority.observeTarget(realm))===navigationState&&
        dataChannel.connection()===connection);
    if(revoke&&await revoke&&!authority.livePeerClosed(owner)){
      const latest=observeWithSnapshot();
       const ready={owner,identity:candidateAttempt.identity,navigation:navigationState,connection,cleanFrom:activeBinding.operationId};
       if(revision===cleanRevision&&active===owner&&retired===owner&&attempt===candidateAttempt&&retainSealed(ready,latest.value)){
          sealedRecovery=ready;
          if(cleanReady(latest.value))wake();
          return {state:'WAIT'};
       }
    }
   }
  if(candidateAttempt.discoveryInvalid||candidateAttempt.postInvalid)return {state:"ATTEMPT_SPENT_DENY"};
  if(candidateAttempt.lag&&dataChannel.connection()!==candidateAttempt.connection){
   cancelWaiting();
   return {state:'ATTEMPT_SPENT_DENY'};
  }
  if(candidateAttempt.finished){
   if(candidateAttempt.stage!=='ELIGIBLE'){
    const reason=candidateAttempt.stage==='RECOVERY'?'RECOVERY_EXHAUSTED':'ATTEMPT_ALREADY_USED';
     if(candidateAttempt===activeH1Attempt)activeH1?.('ATTEMPT_DENIAL',reason);
     report('D_DATA','DENIED_POLICY',reason,candidateAttempt.identity);
     if(!(modeTransition?.owner===active&&active&&!modeTransition.invalid))
        notice?.(identity.targetId,active&&activeBinding?.targetId===identity.targetId?'movingStop':'movingUnknown');
    return {state:'ATTEMPT_SPENT_DENY'};
   }
   if(sourceOpportunity()===candidateAttempt.after&&!(candidateAttempt.lag&&candidateAttempt.pageWaited&&candidateAttempt.recoveryWait?.elapsed))return {state:'WAIT_SOURCE'};
   if(candidateAttempt.lag||candidateAttempt.discoveryChild||candidateAttempt.postChild){
    const wait=candidateAttempt.recoveryWait;
    if(!wait)return {state:'ATTEMPT_SPENT_DENY'};
    if(!wait.elapsed)return {state:'WAIT_SOURCE'};
    dropRecoveryWait(candidateAttempt);
   }
   candidateAttempt.operationId=nextId();
   candidateAttempt.stage='RECOVERY';
   candidateAttempt.finished=false;
   report('D_DATA','PASS','RECOVERY_ELIGIBLE',candidateAttempt.identity);
  }
  const operationId=candidateAttempt.operationId;
  const budgetSignal=dataOpportunity(), sourceSignal=sourceOpportunity(), now=realm.performance.now();
  if(candidateAttempt.waiting&&candidateAttempt.budgetOpportunity===budgetSignal){
   // A later source signal can recover a lost Worker wake for a known
   // no-debit operation. Worker/IDB still decide when extraction may run.
   if(candidateAttempt.cleanFrom||candidateAttempt.transition||candidateAttempt.sourceSignal===sourceSignal||!Number.isFinite(now)||
      now-candidateAttempt.sentAt<100)return {state:'WAIT_DATA_BUDGET'};
  }
  candidateAttempt.budgetOpportunity=budgetSignal;
  candidateAttempt.sourceSignal=sourceSignal;
  candidateAttempt.sentAt=now;
     pending=(async()=>{
    if(candidateAttempt.cleanFrom){
     candidateAttempt.inFlight=true;
     if(candidateAttempt.stage==='INITIAL')authority.consumeLocalInitial(candidateAttempt.cleanOwner);
    }
    const outcome=await dataChannel.request(operationId,candidateAttempt.identity,sourceId,candidateAttempt.stage==='INITIAL'&&dataChannel.connection()===candidateAttempt.connection?candidateAttempt.predecessor:undefined,candidateAttempt.transition?.binding.operationId,candidateAttempt.discovery&&(candidateAttempt.stage==="INITIAL"||candidateAttempt.discoveryChild),
     candidateAttempt.stage==="INITIAL"||candidateAttempt.postChild?candidateAttempt.postOwner:undefined,candidateAttempt.postChild===true&&candidateAttempt.postAck||!!candidateAttempt.cleanFrom&&candidateAttempt.stage==='RECOVERY',candidateAttempt.cleanFrom),latest=observeWithSnapshot();
       if(candidateAttempt.cleanFrom)candidateAttempt.inFlight=false;
    candidateAttempt.waiting=outcome.kind==='WAIT_DATA_BUDGET';
   candidateAttempt.finished=!candidateAttempt.waiting;
    if(candidateAttempt.cleanFrom&&candidateAttempt.invalid)return {state:'STALE_GENERATION'};
        if(candidateAttempt.cleanFrom&&outcome.kind!=='VALID_DATA'){
     if(outcome.kind==='WAIT_SOURCE'&&candidateAttempt.stage==='INITIAL'&&sameCleanContext(candidateAttempt,latest.value)){
      candidateAttempt.stage='ELIGIBLE';candidateAttempt.after=sourceOpportunity();
      report('D_DATA','WAIT_EXPECTED','WAIT_SOURCE_UPDATE',identity);
     }
     return {state:outcome.kind};
    }
    if(disposed||candidateAttempt.postInvalid||candidateAttempt.postOwner&&dataChannel.connection()!==originalConnection||candidateAttempt.discoveryInvalid||candidateAttempt.discovery&&dataChannel.connection()!==originalConnection)return {state:'STALE_GENERATION'};
    if(candidateAttempt.transition){
     const selected=candidateAttempt.transition;
     if(selected.invalid||!sameTransition(selected,latest,navigation.sample(lastSnapshot.target))||latest.state!=='READY'){
      invalidateModeTransition(selected);return {state:'STALE_GENERATION'};
     }
     if(candidateAttempt.waiting)return {state:'WAIT_DATA_BUDGET'};
     if(outcome.kind!=='VALID_DATA'||outcome.result?.mode!=='replay'||outcome.result.targetId!==identity.targetId){
      notice?.(identity.targetId,'movingUnknown');
      return {state:'POLICY_DENIED'};
     }
     return establish(outcome.result,latest,navigationState,identity,operationId,coordinator,receipt);
    }
    if(outcome.kind==='VALID_DATA'&&latest.state==='WAIT'&&navigation.sample(lastSnapshot.target)===navigationState&&
        exact.every(k=>latest.value[k]===identity[k])&&(!active||receipt&&retired===active)&&
        holdData(candidateAttempt,outcome.result,operationId,active))return {state:'WAIT_MEDIA'};
    if(navigation.sample(lastSnapshot.target)!==navigationState||latest.state!=='READY'||!['document','watch','player','video','targetId'].every(k=>latest.value[k]===identity[k])){const fields={document:'DOCUMENT_CHANGED',watch:'WATCH_CHANGED',player:'PLAYER_CHANGED',video:'VIDEO_CHANGED',targetId:'TARGET_CHANGED'};const field=Object.keys(fields).find(k=>latest.value&&latest.value[k]!==identity[k]);report('SOURCE_ESTABLISH','DENIED_POLICY',fields[field]??'SOURCE_NO_LONGER_READY',identity);report('GENERATION','DENIED_POLICY','STALE_DENY',identity);report('SOURCE_ESTABLISH','DENIED_POLICY','STALE_GENERATION',identity);return {state:'STALE_GENERATION'};}
   if(outcome.kind!=='VALID_DATA'){
    // Only a validated result on the current route can mark an unestablished Watch.
    candidateAttempt.invalidSource=outcome.invalidSource===true&&candidateAttempt.finished&&
      !candidateAttempt.transition&&attempt===candidateAttempt&&dataChannel.connection()===candidateAttempt.connection;
    if(candidateAttempt.invalidSource)notice?.(identity.targetId,'movingUnknown');
    const postChild=candidateAttempt.postOwner&&outcome.kind==="POST_OWNER_SOURCE_ABSENCE"&&
      navigation.observed()===navigationState&&candidateAttempt.stage==="INITIAL";
    candidateAttempt.postB=outcome.kind==="POLICY_DENIED"&&(candidateAttempt.stage==="INITIAL"||candidateAttempt.stage==="RECOVERY"&&candidateAttempt.lag===true&&
      attempt===candidateAttempt&&operationId!==sourceId&&operationId===candidateAttempt.operationId&&
      !candidateAttempt.discovery&&navigation.observed()===navigationState&&dataChannel.connection()===candidateAttempt.connection)&&
      !candidateAttempt.transition&&!candidateAttempt.postOwner;
    const lag=outcome.kind==='PREDECESSOR_TARGET_LAG'&&candidateAttempt.predecessor!==undefined&&
     dataChannel.connection()===candidateAttempt.connection;
    const discovery=candidateAttempt.discovery&&outcome.kind==='SOURCE_DISCOVERY_ABSENCE'&&navigation.observed()===navigationState;
    const waiting=outcome.kind==='WAIT_SOURCE'||lag||discovery||postChild;
    report('SOURCE_ESTABLISH',waiting||outcome.kind==='WAIT_DATA_BUDGET'?'WAIT_EXPECTED':outcome.kind==='TRANSPORT_UNKNOWN'?'UNKNOWN':'DENIED_POLICY',lag?'PREDECESSOR_TARGET_LAG':waiting?'WAIT_SOURCE_UPDATE':outcome.kind==='WAIT_DATA_BUDGET'?(candidateAttempt.stage==='RECOVERY'?'RECOVERY_WAIT_BUDGET':'WAIT_DATA_BUDGET'):outcome.kind,identity);
    if(waiting&&candidateAttempt.stage==='INITIAL'){
     candidateAttempt.stage='ELIGIBLE';candidateAttempt.discoveryChild=discovery;candidateAttempt.postChild=postChild;candidateAttempt.lag=lag;candidateAttempt.after=sourceOpportunity();
     if(lag||discovery||postChild)beginRecoveryWait(candidateAttempt);
    }else if(waiting){
     report('D_DATA','DENIED_POLICY','RECOVERY_EXHAUSTED',candidateAttempt.identity);
     notice?.(identity.targetId,'movingUnknown');
    }
    return {state:outcome.kind};
   }
   const result=outcome.result;
    return establish(result,latest,navigationState,identity,operationId,coordinator,receipt);
  })();try{return await pending;}finally{pending=null;}
 }
 function establish(result,latest,navigationState,identity,operationId,coordinator,receipt){
   // DATA still must match the current source. A hint is not a DATA receipt.
   const old=active&&authority.inspect(active);
   const established=core.canEstablishPageLifecycle({navigationPending:navigationState.pending,
    // The fixed result on this exact route can attest source availability.
    // It does not retroactively mark a page-data event as received.
    pageDataUpdated:navigationState.pageDataUpdated || result.targetId===latest.value.targetId,
    navigationTargetMatched:result?.targetId===latest.value.targetId,pageTargetChanged:!old||old.targetId!==latest.value.targetId,
    bootstrapTargetMatched:result?.targetId===latest.value.targetId,pageStateUsable:!!result?.continuation&&!!result?.context&&['live','replay'].includes(result?.mode)});
   traceNav(result?.targetId===latest.value.targetId?'EXTRACT_CURRENT':'EXTRACT_OTHER',identity);
   if(activeBinding)traceNav(result?.targetId===activeBinding.targetId?'EXTRACT_PREVIOUS':'EXTRACT_NOT_PREVIOUS',identity);
   if(!established.ok){traceNav(established.reason,identity);report('SOURCE_ESTABLISH','DENIED_POLICY',!result||!result.continuation||!result.context?'DATA_UNUSABLE':result.mode!=='live'?'MODE_NOT_LIVE':result.targetId!==latest.value.targetId?'DATA_TARGET_MISMATCH':'SOURCE_ESTABLISHMENT_DENIED',identity);report('UI','WAIT_EXPECTED','SOURCE_NOT_ESTABLISHED',identity);report('GENERATION','DENIED_POLICY',result?.mode==='replay'?'MODE_NOT_LIVE':'SOURCE_ESTABLISHMENT_DENIED',identity);return {state:'POLICY_DENIED'};}
    let firstFailure=false;
    const h1=(stage,reason)=>{
     if(stage==='OWNER_TERMINAL'&&h1.terminal===undefined)h1.terminal=reason;
     if(stage==='FIRST_FAILURE'){if(firstFailure)return;firstFailure=true;}
     report('R4_H1_'+stage,{"FIRST_FAILURE":"DENIED_POLICY","OWNER_FACTS":"DENIED_POLICY","OWNER_TERMINAL":"DENIED_POLICY","RETIREMENT_START":"STARTED","FULL_L1_WAIT":"WAIT_EXPECTED","FULL_L1_DENIED":"DENIED_POLICY","FULL_L1_PASS":"PASS","LOCAL_TRANSPORT_WAIT":"WAIT_EXPECTED","LOCAL_TRANSPORT_EXIT":"PASS","RETIREMENT_COMPLETE":"PASS","ATTEMPT_DENIAL":"DENIED_POLICY"}[stage],reason,identity);
    };
    const needsAck=authority.needsAdmissionAck(result);
    const stamp=needsAck?dataChannel.receiptTime(result,operationId):null;
    const c=authority.admit({realm,route,result,operationId,previous:active,coordinator,receipt,replayScope:Object.freeze({
     identity,h1,channel:()=>dataChannel.connection(),
    navigated(){
        const target=authority.observeTarget(realm);
        return !disposed&&realm.document===identity.document&&target!==undefined&&target!==identity.targetId;
    },
    liveNavigationChanged(){
        const target=authority.observeTarget(realm);
        return !disposed&&realm.document===identity.document&&typeof target==='string'&&target!==identity.targetId;
    },
     current:note=>{
       if(disposed){h1?.('FIRST_FAILURE','OWNER_DISPOSED');note?.('SCOPE_DISPOSED');return false;}
       const sampled=navigation.sample(authority.observeTarget(realm,note));
       const same=sampled===navigationState;
       if(!same){h1?.('FIRST_FAILURE','NAVIGATION_MISMATCH');
        note?.(sampled===null?'NAVIGATION_SAMPLE_UNAVAILABLE':'NAVIGATION_IDENTITY_MISMATCH');
       }
       return same;
      },
     validTiming:(f,note)=>{
      if(!Number.isFinite(f.duration)||!(f.duration>0)){note?.('DURATION_INVALID');return false;}
      if(core.validatePlayerSeekOffset(f.position,f.duration,note)===null)return false;
      if(!Number.isFinite(f.rate)||!(f.rate>0)){note?.('RATE_INVALID');return false;}
      if(f.ended!==false){note?.('ENDED');return false;}
      return true;
     }
   })});
   if(!c){report('GENERATION','DENIED_POLICY','ADMISSION_DENIED',identity);return {state:'ADMISSION_DENIED'};}
   if(needsAck){
    const row=attempt,previous=active;
    if(stamp===null||disposed||row.postInvalid||row.invalid||row.operationId!==operationId||navigation.observed()!==navigationState||retired!==previous){authority.abandonUnclaimed(c);return {state:'STALE_GENERATION'};}
    row.pendingAdmission=c;
    return authority.waitAdmission(c,stamp+heldLifetime).then(ack=>{
     row.pendingAdmission=null;
     if(!ack||!authority.admissionAckCurrent(c)||disposed||row!==attempt||row.postInvalid||row.invalid||previous!==active||retired!==active||
        navigation.observed()!==navigationState||dataChannel.connection()!==row.connection||authority.observation(c,row.connection)!=='READY'){
      authority.abandonUnclaimed(c);return {state:'ADMISSION_DENIED'};
     }
     return publishAdmission();
    });
   }
   return publishAdmission();
   function publishAdmission(){if(needsAck){confirmedAckCandidate=c;}attemptScopes.set(c,identity);report('SOURCE_ESTABLISH','PASS','NONE',identity);report('GENERATION','PASS','NONE',identity);report('SOURCE_ESTABLISH','PASS','VALID_CURRENT',identity);discoveryClosed=true;active=c;activeH1=h1;activeH1Attempt=attempt;activeBinding={operationId,targetId:identity.targetId,connection:dataChannel.connection(),mode:result.mode};activeNavigation=navigationState;navigationState.pending=false;return {state:'ADMITTED',candidate:c,d4Scope:identity};}
 }
 function abandon(candidate) {
    if(active!==candidate || !authority.abandonUnclaimed(candidate))return false;
    active=null;activeNavigation=null;
    // Keep attempt intact. Losing the Port never recreates spent DATA.
    return true;
 }
 return Object.freeze({step,route,abandon,modeHint,checkClean,checkDiscovery,invalidateDiscovery,
    observation(candidate,channel){
     if(disposed||candidate!==active)return 'INVALID';
      if(modeTransition?.owner===candidate&&modeTransition.cued){activeH1?.('FIRST_FAILURE','MODE_TRANSITION');return 'INVALID';}
      if(navigation.sample(authority.observeTarget(realm))!==activeNavigation){activeH1?.('FIRST_FAILURE','NAVIGATION_MISMATCH');return 'INVALID';}
      return authority.observation(candidate,channel);
    },
    checkHeld(){
     if(!attempt?.held)return;
     const observed=observeWithSnapshot();
     heldState(attempt,observed,navigation.sample(lastSnapshot.target));
    },
    checkRecoveryWait(){
     if(!attempt?.recoveryWait&&(!attempt?.postOwner||attempt.postInvalid))return;
     const observed=observeWithSnapshot();
     if(attempt?.postOwner&&(!["READY","WAIT"].includes(observed.state)||
        !exact.every(k=>observed.value[k]===attempt.identity[k])))invalidatePost(attempt);
     checkRecoveryWait(attempt,observed,navigation.sample(lastSnapshot.target));
    },
    invalidateRecoveryWait(){dropRecoveryWait(attempt,'B1R_CANCELLED');},
    invalidateHeld(){dropHeld('DATA_HELD_INVALIDATED');},
    dispose(){disposed=true;clearDeferred();clearGate();sealedRecovery=null;if(active&&active===confirmedAckCandidate)authority.revokeAdmission(active);invalidatePost(attempt);dropRecoveryWait(attempt,'B1R_CANCELLED');dropHeld('DATA_HELD_INVALIDATED');}
   });
}
module.exports={createReconciler,createNavigationReadiness};
