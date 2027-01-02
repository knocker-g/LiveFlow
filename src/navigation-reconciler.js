'use strict';
const core=require('./chat-read-core.js');
// Private orchestration of navigation, admission and recovery. Page events are hints: they resample the page and never carry authority.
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
    const first=sample(authority.observeTarget(realm,initial));
    if(first&&initial.home)first.home=true;
    return {sample,hint,observed:()=>continuous?current:null};
}
// Can the picture of the video before still be in the player? Only in a tab that came from another video, and only until the player showed
// its slate, or began to load something, after the address changed. A page that was opened directly never asks.
const leftover=nav=>typeof nav?.previousWatch?.target==='string'&&nav.previousWatch.target!==nav.target&&nav.playerMoved!==true;
function createReconciler({notice,readUnsettled,authority,realm,dataChannel,retirement,readSettled,navigation,sourceOpportunity,dataOpportunity,wake,onEnded}){
 const route=dataChannel?.route;if(!route||typeof dataChannel.request!=='function')throw Error('BROWSER_ROUTE_DENIED');
 let active=null,activeNavigation=null,pending=null,attempt=null,retired=null;
 const originalConnection=dataChannel.connection();let discoveryClosed=false;
 let activeEnd=null,confirmedAckCandidate;
 let sealedRecovery=null, cleanRevision=0;
  const recoveryDelay=2000;
  function dropRecoveryWait(row){
   const wait=row?.recoveryWait;
   if(!wait)return;
   row.recoveryWait=null;
   try{if(wait.timer!==null)realm.clearTimeout(wait.timer);}catch{}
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
    dropRecoveryWait(row);return false;
   }
   wait.checkedAt=now;
   if(now-wait.startedAt<recoveryDelay){
    if(timerFired)dropRecoveryWait(row);
    return false;
   }
   if(!wait.elapsed){
    wait.elapsed=true;
   }
   return true;
  }
  function beginRecoveryWait(row){
   const now=recoveryClock();
   if(now===null||now+recoveryDelay<=now){
    return;
   }
   const wait={startedAt:now,checkedAt:now,timer:null,elapsed:false};
   row.recoveryWait=wait;
   try{
    wait.timer=realm.setTimeout(()=>{
     if(disposed||attempt!==row||row.recoveryWait!==wait)return;
     if(checkRecoveryClock(row,wait,true))wake();
    },recoveryDelay);
   }catch{dropRecoveryWait(row);return;}
  }
  function checkRecoveryWait(row,observed,nav){
   const wait=row?.recoveryWait;
   if(!wait)return;
   if(disposed||nav!==row.navigation||dataChannel.connection()!==row.connection||
       !['READY','WAIT'].includes(observed.state)||!exact.every(k=>observed.value[k]===row.identity[k])){
    dropRecoveryWait(row);return;
   }
   checkRecoveryClock(row,wait);
  }
  const heldLifetime=300000;
 // A broadcast that has not started, by the word of the page itself. Later looks at the same video, each a request of its own that the
 // ledger counts; none of them starts a READ. They are made only while the video plays in view, and there are at most as many as delays
 // for one navigation. After noticeAt the bar says that it waits and offers a reload, while the looks go on.
 // No delay is near a multiple of 30 seconds: an idle Worker is ended by the browser then, and a look that falls on that moment is lost.
 const broadcast={delays:[2,3,5,10,15,20,20,...Array(13).fill(45)],hinted:1000,noticeAt:10000,slateAgain:5000};
 function dropBroadcast(row){
  const wait=row?.broadcast;
  if(!wait)return;
  row.broadcast=null;
  try{if(wait.timer!==null)realm.clearTimeout(wait.timer);}catch{}
 }
 function armBroadcast(row,after){
  const nav=row.navigation,now=recoveryClock(),count=nav.broadcastLooks??0;
  if(now===null||count>=broadcast.delays.length)return false;
  nav.broadcastSince??=now;
  const wait={after,at:now,due:now+broadcast.delays[count]*1000,timer:null};
  row.broadcast=wait;
  if(!timeBroadcast(row,wait,now)){row.broadcast=null;return false;}
  row.stage='ELIGIBLE';row.lag=false;row.discoveryChild=false;row.postChild=false;row.discovery=false;row.postOwner=null;
  return true;
 }
 function timeBroadcast(row,wait,now){
  const nav=row.navigation,shown=nav.broadcastSince+broadcast.noticeAt;
  try{
   if(wait.timer!==null)realm.clearTimeout(wait.timer);
   wait.timer=realm.setTimeout(()=>{wait.timer=null;if(!disposed&&attempt===row&&row.broadcast===wait)wake();},
     Math.max(0,Math.ceil((now<shown?Math.min(shown,wait.due):wait.due)-now)));
  }catch{return false;}
  return true;
 }
 // null: the time has come.
 function broadcastWait(row){
  const wait=row.broadcast,now=recoveryClock();
  if(now===null||now<wait.at){dropBroadcast(row);row.stage='RECOVERY';return {state:'ATTEMPT_SPENT_DENY'};}
  // While the player itself shows that it waits, as over a trailer, that is no fault to tell of, and a look would be spent on nothing.
  if(lastSnapshot?.slate===true){
   row.navigation.broadcastSince=now;wait.due=Math.max(wait.due,now+broadcast.slateAgain);
   if(!timeBroadcast(row,wait,now)){dropBroadcast(row);row.stage='RECOVERY';return {state:'ATTEMPT_SPENT_DENY'};}
   return {state:'WAIT_BROADCAST'};
  }
  if(now-row.navigation.broadcastSince>=broadcast.noticeAt)notice?.(row.identity.targetId,'movingStarting');
  if(now>=wait.due)return null;
  if(wait.timer===null&&!timeBroadcast(row,wait,now)){dropBroadcast(row);row.stage='RECOVERY';return {state:'ATTEMPT_SPENT_DENY'};}
  return {state:'WAIT_BROADCAST'};
 }
 // The data of the page changed, or another video was loaded, as when a countdown gives way: the look is made soon, not at once.
 function hintBroadcast(type){
  const wait=attempt?.broadcast,now=wait&&['yt-page-data-updated','loadeddata'].includes(type)?recoveryClock():null;
  if(now===null||now<wait.at)return;
  // Once for each look, and never nearer to the last one than its own first delay.
  wait.due=Math.min(wait.due,Math.max(now+broadcast.hinted,wait.at+broadcast.delays[0]*1000));
  timeBroadcast(attempt,wait,now);
 }
 // Going on after a READ without an answer, or after the connection to the Worker was lost. The former owner has completely
 // ended, and the Worker knows it. Then this page starts over like a page just opened: new DATA, a new generation, a new
 // READ that waits for its turn and for the quarantine. The operation without an answer is not asked again: DATA that would
 // lead to the very same request is refused, and the page stops as before.
 const BUSY=['HTTP_BUSY','READ_CUT','REPLAY_READ_CUT','REPLAY_TIMEOUT'];
 let report=null;
 const goesOn=()=>!!active&&(activeEnd?.failed===true?BUSY.includes(activeEnd.code)||activeEnd.lost&&!/^HTTP_/.test(activeEnd.code):
   activeBinding?.mode==='live'&&activeEnd?.code==='CURRENTNESS_INVALID'&&activeEnd.lost);
 const restarting=()=>goesOn()&&navigation.observed()===activeNavigation&&!(attempt?.restarted===active&&attempt.finished&&attempt.stage!=='ELIGIBLE');
 // One question for each ended owner, asked again only when the connection was lost before the answer.
 async function reportOnce(coordinator,receipt){
  if(report?.owner!==active)report={owner:active,state:null,asked:null};
  const row=report,connection=dataChannel.connection();
  if(row.state!==null||!connection||row.asked===connection)return;
  row.asked=connection;
  row.state=await authority.reportEnded(active,coordinator,receipt,connection,realm);
 }
  let disposed=false;
  function dropHeld(){
   const held=attempt?.held;
   if(!held)return;
   attempt.held=null;
   try{realm.clearTimeout(held.timer);}catch{}
  }
  function heldState(row, observed, nav){
   const held=row.held;
   if(!held)return null;
   let now;
   try{now=realm.performance.now();}catch{}
   if(!Number.isFinite(now)||now<held.checkedAt||now-held.receivedAt>=heldLifetime){
    dropHeld();return null;
   }
   if(disposed||nav!==row.navigation||!['READY','WAIT'].includes(observed.state)||
       !exact.every(k=>observed.value[k]===row.identity[k])||
       dataChannel.receiptTime(held.result,row.operationId)!==held.receivedAt){
    dropHeld();return null;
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
    if(attempt===row&&row.held===held)dropHeld();
   },heldLifetime-(now-stamp));}
   catch{dropHeld();return false;}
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
 // One wait for each navigation, before its first DATA. It ends with the page update of the same navigation, never with time alone,
 // except for the cap. A clock or a timer that fails ends it at once, as if there were no gate.
 // While the page has no place for a chat, its data is likely not whole: the video can play before that, and the one request would be
 // spent on nothing. So the update alone does not end the wait then. The place opens nothing by itself, and a video without a chat
 // only waits up to the cap. again: the wait before the one second request that a page without any data is allowed.
 const pageGate={near:500,nearCap:5000,settle:1000,floor:2000,cap:10000,bareCap:30000};let gate=null;
 const bare=()=>lastSnapshot?.chatPlace==='ZERO';
 function clearGate(){
  const row=gate;gate=null;
  if(row?.timer!=null)try{realm.clearTimeout(row.timer);}catch{}
 }
 function pageWait(nav,covered,again=false){
  const now=recoveryClock();
  if(gate&&gate.nav!==nav)clearGate();
  if(now===null||gate&&now<gate.checkedAt){clearGate();return false;}
  const row=gate??={nav,startedAt:now,updatedAt:null,checkedAt:now,timer:null,open:false,capped:false};
  row.checkedAt=now;
  if(row.open)return false;
  const empty=bare();
  if((again?!empty:nav.pageDataUpdated)&&row.updatedAt===null)row.updatedAt=now;
  const cap=row.startedAt+(covered?pageGate.nearCap:empty&&!again&&row.updatedAt===null?pageGate.bareCap:pageGate.cap);
  const due=row.updatedAt===null||empty?cap:covered?Math.min(cap,row.updatedAt+pageGate.near):Math.min(cap,Math.max(row.updatedAt+pageGate.settle,row.startedAt+pageGate.floor));
  if(row.timer!==null){try{realm.clearTimeout(row.timer);}catch{}row.timer=null;}
  if(now>=due){row.open=true;row.capped=row.updatedAt===null;return false;}
  try{row.timer=realm.setTimeout(()=>{
   if(disposed||gate!==row)return;
   row.timer=null;if(navigation.observed()===nav)wake();
  },Math.ceil(due-now));}catch{row.open=true;return false;}
  return true;
 }
 // The player began to load. Other videos of the page, as the previews beside it, do not count.
 function loadHint(target){
  if(disposed||!target||authority.observe(realm,route).value?.video!==target)return;
  const nav=navigation.sample(authority.observeTarget(realm));
  if(nav)nav.playerMoved=true;
 }
 function modeHint(type,target){
  if(!disposed)hintBroadcast(type);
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
   dropRecoveryWait(attempt);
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
 function observeWithSnapshot(){
  const snapshot={};lastSnapshot=snapshot;
  const observed=authority.observe(realm,route,snapshot);
  const mounted=snapshot.watch!=='ZERO'&&snapshot.player!=='ZERO';
  notice?.(snapshot.target,mounted&&snapshot.readiness==='AD_WAIT'?'ad':snapshot.nativeEnded===true?'ended':observed.value?.paused===true?'pause':observed.state==='READY'?'media':'wait');
  return observed;
 }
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
 // Kept while nothing is asked. A seek does not change the source, and nothing starts before it has settled and the video plays.
 function retainSealed(row,f){
  return sameCleanIdentity(row)&&!!f&&exact.every(k=>f[k]===row.identity[k])&&
      (dataChannel.connection()===row.connection||row.handoffPending||authority.canHandoffInitial(row.owner,row.connection));
 }
 // The way on after a rest that only waits for its turn: nothing is on its way, and it holds back no other tab. A seek, an
 // advertisement or a hidden tab does not change the source then. The same request goes out after that, when the video plays.
 function cleanWaits(row,f){
  return !!row?.cleanFrom&&row.waiting&&!row.inFlight&&!row.pendingAdmission&&!row.invalid&&!!f&&
      dataChannel.connection()===row.connection&&exact.every(k=>f[k]===row.identity[k]);
 }
 // Its connection ended while it waited and nothing had been reserved: it is kept again as before it was asked, for the next connection.
 function takeBack(row){
  if(!row?.cleanFrom||!row.waiting||row.inFlight||row.pendingAdmission||row.invalid||row.stage!=='INITIAL'||sealedRecovery||
     dataChannel.connection()===row.connection||active!==row.cleanOwner||retired!==active||
     !authority.canHandoffInitial(row.cleanOwner,row.connection))return false;
  const ready={owner:row.cleanOwner,identity:row.identity,navigation:row.navigation,connection:row.connection,cleanFrom:row.cleanFrom};
  if(!retainSealed(ready,authority.observe(realm,route).value))return false;
  row.waiting=false;row.finished=true;sealedRecovery=ready;
  return true;
 }
 function checkClean(type){
  if(type==='yt-navigate-start')cleanRevision++;
  if(sealedRecovery&&(type==='yt-navigate-start'||!retainSealed(sealedRecovery,authority.observe(realm,route).value)))
      sealedRecovery=null;
  const row=attempt;
  if(type!=='yt-navigate-start'&&takeBack(row))return;
  if(!row?.cleanFrom||row.invalid||row.finished&&row.stage!=='ELIGIBLE'&&!row.pendingAdmission)return;
  const f=authority.observe(realm,route).value;
  if(type!=='yt-navigate-start'&&cleanWaits(row,f)&&sameCleanIdentity(row))return;
  if(type!=='yt-navigate-start'&&sameCleanContext(row,f)&&(!row.inFlight&&!row.pendingAdmission||cleanReady(f)))return;
  // The one look at the page is on its way. A pause, a seek, an advertisement or a hidden tab changes nothing of what it reads: its answer is
  // used, or kept until the video plays, as for a page that was just opened.
  if(type!=='yt-navigate-start'&&row.inFlight&&!row.pendingAdmission&&row.stage==='INITIAL'&&sameCleanIdentity(row)&&dataChannel.connection()===row.connection&&!!f&&exact.every(k=>f[k]===row.identity[k]))return;
  row.invalid=true;row.connection.cancelData(row.operationId);
 }
 async function step(){
   if(disposed)return {state:'STALE_GENERATION'};
   const observed=observeWithSnapshot();
   const navigationState=navigation.sample(lastSnapshot.target);
   if(navigationState&&lastSnapshot.slate===true)navigationState.playerMoved=true;
   if(deferred&&deferred.nav!==navigationState)clearDeferred();
   checkDiscovery();
   const transition=modeTransition?.owner===active?modeTransition:null;
   if(transition&&!transition.invalid&&!sameTransition(transition,observed,navigationState))invalidateModeTransition(transition);
   const sameTargetTransition=transition?.cued&&transition.navigation===navigationState;
   if(attempt?.postOwner&&(!["READY","WAIT"].includes(observed.state)||
      !exact.every(k=>observed.value[k]===attempt.identity[k])))invalidatePost(attempt);
   checkRecoveryWait(attempt,observed,navigationState);
   const held=attempt&&heldState(attempt,observed,navigationState);
  takeBack(attempt);
  if(attempt?.waiting && (observed.state!=='READY'||attempt.navigation!==navigationState||
      !exact.every(k=>attempt.identity[k]===observed.value[k]))&&
      !(observed.state==='WAIT'&&attempt.navigation===navigationState&&cleanWaits(attempt,observed.value)))cancelWaiting();
     const replayEnd=active&&activeNavigation===navigationState&&navigation.observed()===navigationState&&
      lastSnapshot.nativeEnded===true&&observed.value?.visible&&!observed.value.adActive&&!observed.value.seeking&&
      attempt?.identity&&exact.every(k=>attempt.identity[k]===observed.value[k])&&authority.replayEndedContext(active);
   if(active){
     if(sameTargetTransition){}
    else if(activeNavigation!==navigationState){}
    else if(!replayEnd&&activeEnd?.failed!==true&&!goesOn()&&authority.current(active)){
   return {state:observed.state==='WAIT'?'WAIT':'ACTIVE',candidate:active};
    }
   }
  let receipt=null,coordinator=null;
  if(active){coordinator=retirement(active);if(!coordinator){return {state:'UNKNOWN_DENY'};}authority.revokeAdmission(active);
    coordinator.begin();
    const exit=coordinator.evaluate();receipt=exit.receipt;
   if(!receipt){
    if(exit.state==='UNKNOWN_DENY'){
     if(activeNavigation===navigationState&&activeBinding?.targetId===lastSnapshot.target)
        notice?.(lastSnapshot.target,'movingStop');
     return {state:'UNKNOWN_DENY'};
    }
    if(readUnsettled?.(active)&&!goesOn()&&activeNavigation===navigationState&&activeBinding?.targetId===lastSnapshot.target)
        notice?.(lastSnapshot.target,'movingStop');
    if(activeBinding?.mode==='replay'&&!goesOn()&&typeof activeEnd?.code==='string'&&/^REPLAY_/.test(activeEnd.code)&&activeEnd.code!=='REPLAY_NAVIGATION_DRAIN'&&
       activeNavigation===navigationState&&activeBinding?.targetId===lastSnapshot.target)
        notice?.(lastSnapshot.target,'movingStop');
    return {state:'WAIT_L1'};
   }if(readSettled?.(active)!==true){return {state:'WAIT_LOCAL_TRANSPORT'};}if(retired!==active){authority.retire(active);retired=active;authority.closeRetiredRead(active);}
   if(activeEnd?.failed===true||readUnsettled?.(active)||goesOn())await reportOnce(coordinator,receipt);
   if(disposed)return {state:'STALE_GENERATION'};}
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
   if(navigationState&&observed.state==='WAIT')navigationState.mediaWait=true;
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
  // Counted from here, so that it runs beside the older waits below and not after them.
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
    return {state:'WAIT_SOURCE'};
  }
  const afterWait=afterWaitingWatch(navigationState);
  // Media readiness alone does not attest page hydration. Defer only the first opportunity.
  if(returning&&!navigationState.pageDataUpdated&&deferOnce(navigationState)){
   return {state:'WAIT_SOURCE'};
  }
  if(afterWait||!active&&!attempt&&navigationState?.priorObserved?.home&&!navigationState.previousWatch){
   const paired=navigationState.navigationFinished&&navigationState.pageDataUpdated;
   const media=firstMediaCue?.nav===navigationState&&firstMediaCue.target.deref()===observed.value.video&&!observed.value.seeking;
   // From the home page too, a missing hint delays the first opportunity up to the cap of the page wait, and no longer.
   if(afterWait){
    if(!paired&&!media&&deferOnce(navigationState))return {state:'WAIT_SOURCE'};
   }
   // The video can play before the data of its page is there. Without the update it only makes the wait shorter.
   else if((bare()||!paired&&!(media&&navigationState.pageDataUpdated))&&pageWait(navigationState,media&&!bare())){
    return {state:'WAIT_SOURCE'};
   }
  }
  // A page opened directly gives no hints of its own. Only a missing place for the chat makes it wait.
  if(navigationState&&!navigationState.pending&&!active&&!attempt&&bare()&&pageWait(navigationState,true)){
   return {state:'WAIT_SOURCE'};
  }
  // A route-scoped hint or observed media recovery only opens the
  // existing one-shot verification. MAIN hydration is verified by DATA.
  if(!navigationState || navigationState.pending && !navigationState.navigationFinished &&
     !navigationState.mediaWait && !core.canReevaluatePageLifecycle({
        navigationPending:true,pageDataUpdated:navigationState.pageDataUpdated
     })){
    return {state:'WAIT_SOURCE'};
  }
  if(gated){
   return {state:'WAIT_SOURCE'};
  }
  if(!dataChannel.available()){return {state:'WAIT_PORT'};}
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
    return result;
   }
  if(active&&retired===active&&attempt?.navigation===navigationState&&attempt.restarted!==active&&attempt.finished&&
     goesOn()&&activeNavigation===navigationState&&['RELEASED','CLEAR'].includes(report?.owner===active&&report.state)&&
     exact.every(k=>attempt.identity[k]===identity[k])){
   if(realm.navigator?.onLine===false)return {state:'WAIT_ONLINE'};
   // A replay can use the answer only when it plays in sight. Asked for before that, it would be lost with the next Worker that ends meanwhile.
   if(activeBinding.mode==='replay'&&!cleanReady(identity))return {state:'WAIT_MEDIA'};
   const sourceId=nextId();
   attempt={identity,navigation:navigationState,sourceId,operationId:sourceId,connection:dataChannel.connection(),
    restarted:active,transition:null,stage:'INITIAL',waiting:false,finished:false};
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
    const postOwner=proof?.identity===coordinator?.identity&&proof?.kind==="FULL_LOCAL_RETIREMENT"&&
      proof.identity.document===identity.document&&activeBinding?.mode==="replay"&&
      connection===originalConnection&&connection===activeBinding.connection&&
      navigation.observed()===navigationState&&prior?.priorObserved===activeNavigation&&
      attempt?.navigation===prior&&attempt.connection===connection&&attempt.postB===true&&
      typeof prior.target==="string"&&(revisit||new Set([activeBinding.targetId,prior.target,identity.targetId]).size===3)&&
      predecessor===undefined?Object.freeze({a:activeBinding.operationId,b:attempt.sourceId}):null;
   const postAck=!!postOwner&&(revisit||attempt?.lag===true&&attempt.stage==='RECOVERY');
   invalidatePost(attempt);
   firstMediaCue=undefined;dropBroadcast(attempt);
   clearDeferred();
   const pageWaited=gate?.nav===navigationState;clearGate();
   const afterSkippedWait=afterWait&&attempt.navigation!==prior;
   attempt={identity,navigation:navigationState,sourceId,operationId:sourceId,predecessor,connection,discovery,postOwner,postAck,afterSkippedWait,pageWaited,
    transition:sameTargetTransition?transition:null,
    stage:'INITIAL',waiting:false,finished:false};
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
     if(!(modeTransition?.owner===active&&active&&!modeTransition.invalid))
        notice?.(identity.targetId,active&&activeBinding?.targetId===identity.targetId?'movingStop':'movingUnknown');
    return {state:'ATTEMPT_SPENT_DENY'};
   }
   if(candidateAttempt.broadcast){
    const waits=broadcastWait(candidateAttempt);
    if(waits)return waits;
    candidateAttempt.waitedFrom=candidateAttempt.broadcast.after;
    dropBroadcast(candidateAttempt);
    navigationState.broadcastLooks=(navigationState.broadcastLooks??0)+1;
   }else{
   // The one second request is not spent on the next small change of the page either.
   const plain=!candidateAttempt.cleanFrom&&!candidateAttempt.lag&&!candidateAttempt.discoveryChild&&!candidateAttempt.postChild;
   if(plain&&pageWait(navigationState,false,true))return {state:'WAIT_SOURCE'};
   if(!plain&&sourceOpportunity()===candidateAttempt.after&&!(candidateAttempt.lag&&candidateAttempt.pageWaited&&candidateAttempt.recoveryWait?.elapsed))return {state:'WAIT_SOURCE'};
   if(candidateAttempt.lag||candidateAttempt.discoveryChild||candidateAttempt.postChild){
    const wait=candidateAttempt.recoveryWait;
    if(!wait)return {state:'ATTEMPT_SPENT_DENY'};
    if(!wait.elapsed)return {state:'WAIT_SOURCE'};
    dropRecoveryWait(candidateAttempt);
   }
   if(plain)clearGate();
   }
   candidateAttempt.operationId=nextId();
   candidateAttempt.stage='RECOVERY';
   candidateAttempt.finished=false;
  }
  const operationId=candidateAttempt.operationId;
  const budgetSignal=dataOpportunity(), sourceSignal=sourceOpportunity(), now=realm.performance.now();
  if(candidateAttempt.waiting&&candidateAttempt.budgetOpportunity===budgetSignal){
   // A later source signal can recover a lost Worker wake for a known
   // no-debit operation. Worker/IDB still decide when extraction may run.
   if(candidateAttempt.cleanFrom||candidateAttempt.transition||candidateAttempt.sourceSignal===sourceSignal||!Number.isFinite(now)||
      now-candidateAttempt.sentAt<(candidateAttempt.hold?5000:100))return {state:'WAIT_DATA_BUDGET'};
  }
  candidateAttempt.budgetOpportunity=budgetSignal;
  candidateAttempt.sourceSignal=sourceSignal;
  candidateAttempt.sentAt=now;
     pending=(async()=>{
    if(candidateAttempt.cleanFrom){
     candidateAttempt.inFlight=true;
    }
    const outcome=await dataChannel.request(operationId,candidateAttempt.identity,sourceId,candidateAttempt.stage==='INITIAL'&&dataChannel.connection()===candidateAttempt.connection?candidateAttempt.predecessor:undefined,candidateAttempt.transition?.binding.operationId,candidateAttempt.discovery&&(candidateAttempt.stage==="INITIAL"||candidateAttempt.discoveryChild),
     candidateAttempt.stage==="INITIAL"||candidateAttempt.postChild?candidateAttempt.postOwner:undefined,candidateAttempt.postChild===true&&candidateAttempt.postAck||!!candidateAttempt.cleanFrom&&candidateAttempt.stage==='RECOVERY',candidateAttempt.cleanFrom,candidateAttempt.waitedFrom,leftover(navigationState)),latest=observeWithSnapshot();
       if(candidateAttempt.cleanFrom){
        candidateAttempt.inFlight=false;
        // Only the clear word that nothing was reserved keeps what the next connection could take over.
        if(candidateAttempt.stage==='INITIAL'&&outcome.kind!=='WAIT_DATA_BUDGET')authority.consumeLocalInitial(candidateAttempt.cleanOwner);
       }
    candidateAttempt.waiting=outcome.kind==='WAIT_DATA_BUDGET';candidateAttempt.hold=outcome.hold===true;
   candidateAttempt.finished=!candidateAttempt.waiting;
    if(candidateAttempt.cleanFrom&&candidateAttempt.invalid)return {state:'STALE_GENERATION'};
        if(candidateAttempt.cleanFrom&&outcome.kind!=='VALID_DATA'){
     if(outcome.kind==='WAIT_SOURCE'&&candidateAttempt.stage==='INITIAL'&&sameCleanContext(candidateAttempt,latest.value)){
      candidateAttempt.stage='ELIGIBLE';candidateAttempt.after=sourceOpportunity();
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
    // Kept also when the video stops at that very moment: the end of a trailer is no answer. Another video element is another attempt.
    if(outcome.kind==='WAIT_BROADCAST'&&attempt===candidateAttempt&&navigation.sample(lastSnapshot.target)===navigationState){
     candidateAttempt.invalidSource=dataChannel.connection()===candidateAttempt.connection;
     candidateAttempt.postB=candidateAttempt.invalidSource&&!candidateAttempt.postOwner&&!candidateAttempt.discovery;
     if(armBroadcast(candidateAttempt,operationId))return {state:'WAIT_BROADCAST'};
     candidateAttempt.stage='RECOVERY';notice?.(identity.targetId,'movingUnknown');
     return {state:'WAIT_BROADCAST'};
    }
    if(outcome.kind==='VALID_DATA'&&latest.state==='WAIT'&&navigation.sample(lastSnapshot.target)===navigationState&&
        exact.every(k=>latest.value[k]===identity[k])&&(!active||receipt&&retired===active)&&
        holdData(candidateAttempt,outcome.result,operationId,active))return {state:'WAIT_MEDIA'};
    if(navigation.sample(lastSnapshot.target)!==navigationState||latest.state!=='READY'||!['document','watch','player','video','targetId'].every(k=>latest.value[k]===identity[k])){return {state:'STALE_GENERATION'};}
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
    if(waiting&&candidateAttempt.stage==='INITIAL'){
     candidateAttempt.stage='ELIGIBLE';candidateAttempt.discoveryChild=discovery;candidateAttempt.postChild=postChild;candidateAttempt.lag=lag;candidateAttempt.after=sourceOpportunity();
     if(lag||discovery||postChild)beginRecoveryWait(candidateAttempt);
    }else if(waiting){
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
   if(!established.ok){return {state:'POLICY_DENIED'};}
    // Why this owner ended. The first reason counts.
    if(attempt?.restarted&&attempt.restarted===active&&activeEnd?.token!==undefined&&result.continuation===activeEnd.token){
     notice?.(identity.targetId,'movingStop');return {state:'POLICY_DENIED'};
    }
    const end={code:undefined,lost:false,failed:false,token:undefined},ended=code=>{if(end.code!==undefined)return;end.code=code;end.lost=authority.transportLost(c)===true;onEnded?.(code);};
    const needsAck=authority.needsAdmissionAck(result);
    const stamp=needsAck?dataChannel.receiptTime(result,operationId):null;
    const c=authority.admit({realm,route,result,operationId,previous:active,coordinator,receipt,replayScope:Object.freeze({
     identity,ended,failed(token){end.failed=true;end.token=token;},channel:()=>dataChannel.connection(),
    navigated(){
        const target=authority.observeTarget(realm);
        return !disposed&&realm.document===identity.document&&target!==undefined&&target!==identity.targetId;
    },
    liveNavigationChanged(){
        const target=authority.observeTarget(realm);
        return !disposed&&realm.document===identity.document&&typeof target==='string'&&target!==identity.targetId;
    },
     current:()=>!disposed&&navigation.sample(authority.observeTarget(realm))===navigationState,
     validTiming:f=>Number.isFinite(f.duration)&&f.duration>0&&core.validatePlayerSeekOffset(f.position,f.duration)!==null&&
       Number.isFinite(f.rate)&&f.rate>0&&f.ended===false
   })});
   if(!c){return {state:'ADMISSION_DENIED'};}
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
   function publishAdmission(){if(needsAck){confirmedAckCandidate=c;}discoveryClosed=true;active=c;activeEnd=end;activeBinding={operationId,targetId:identity.targetId,connection:dataChannel.connection(),mode:result.mode};activeNavigation=navigationState;navigationState.pending=false;return {state:'ADMITTED',candidate:c};}
 }
 function abandon(candidate) {
    if(active!==candidate || !authority.abandonUnclaimed(candidate))return false;
    active=null;activeNavigation=null;
    // Keep attempt intact. Losing the Port never recreates spent DATA.
    return true;
 }
 return Object.freeze({step,route,abandon,restarting,modeHint,loadHint,checkClean,checkDiscovery,invalidateDiscovery,
    observation(candidate,channel){
     if(disposed||candidate!==active)return 'INVALID';
      if(modeTransition?.owner===candidate&&modeTransition.cued){return 'INVALID';}
      if(navigation.sample(authority.observeTarget(realm))!==activeNavigation){return 'INVALID';}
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
    invalidateRecoveryWait(){dropRecoveryWait(attempt);},
    invalidateHeld(){dropHeld();},
    dispose(){disposed=true;dropBroadcast(attempt);clearDeferred();clearGate();sealedRecovery=null;if(active&&active===confirmedAckCandidate)authority.revokeAdmission(active);invalidatePost(attempt);dropRecoveryWait(attempt);dropHeld();}
   });
}
module.exports={createReconciler,createNavigationReadiness};
