'use strict';
const fs=require('node:fs'),cp=require('node:child_process'),vm=require('node:vm'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const SHA='12fa14837dbac18fe56469ae85ccd15174f410e6',hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const sourceHashes={},extractions=[];
function source(path){const b=cp.execFileSync('git',['show',SHA+':'+path],{maxBuffer:4e6});sourceHashes[path]=hash(b);return b.toString('utf8').replaceAll('\r\n','\n');}
const main=source('src/page-state-main.js');
function extract(name){const start=main.search(new RegExp('    (?:async )?function '+name+'\\(')),end=main.indexOf('\n    }\n',start)+7;assert.ok(start>=0&&end>start,name);const code=main.slice(start,end);extractions.push({symbol:name,line:main.slice(0,start).split('\n').length,sha256:hash(code)});return code;}
const noop=()=>{};
function makeRealm(){
  const dispatches=[],commits=[],diagnostics=[],errors=[],microtasks=[],timers=[],observations=[];
  const decisions=[],reservations=[],tasks=[];
  let snapshot=null,semanticTarget='A';
  // This opaque semantic marker is for the auditor only. Historical source cannot read it.
  const video={};
  const root={get data(){observations.push(['snapshot',snapshot?.currentVideoEndpoint?.watchEndpoint?.videoId??null]);return snapshot;},
    querySelector(selector){observations.push(['videoSelector',selector]);return video;},
    getAttribute(name){observations.push(['attribute',name]);return snapshot?.currentVideoEndpoint?.watchEndpoint?.videoId??null;}};
  const location={origin:'https://www.youtube.com',pathname:'/watch',search:'?v=A',href:'https://www.youtube.com/watch?v=A'};
  const c=vm.createContext({...Object.fromEntries([...main.matchAll(/const (\w+_TYPE) = '([^']+)';/g)].map(m=>[m[1],m[2]])),URL,AbortController,console:{log:noop,warn:noop,error:noop},location,
    document:{hidden:false,visibilityState:'visible',querySelector(selector){observations.push(['documentSelector',selector]);return location.pathname==='/watch'?root:null;}},
    MutationObserver:class{constructor(callback){this.callback=callback;}observe(){}disconnect(){}},
    pageKey:'',pageRevision:0,pageLifecycleGeneration:0,pageState:{continuation:'',context:null,targetIdentity:'',bootstrapTargetMatched:false,mode:'unknown'},
    currentLoopGeneration:0,activeLoopGeneration:0,activeAbortController:null,activeWaitTimer:null,
    readCount:0,readAttemptedRevision:-1,readRequestInFlight:false,navigationPending:false,navigationPageDataUpdated:false,navigationCompletionTargetIdentity:'',
    establishedTargetIdentity:'',invalidatedTargetIdentity:'',lastEstablishedWatchRoot:null,lastEstablishedVideo:null,
    observedWatchRoot:null,watchRootObserver:null,ownershipReevaluationQueued:false,
    runtimeUserEnabled:true,deferredReadStartGeneration:null,deferredVisibilityResumeGeneration:null,
    replayBootstrapAuthority:null,replayInitialBootstrapIntent:null,replayInitialBootstrapWait:null,replayInitialBootstrapCancelledLifecycleId:-1,
    replayPlayerSeekDiagnostic:{armed:false,inFlight:false},replayCredentiallessSchemaDiagnostic:{armed:false},
    replayProductionControlState:null,replayConsumedAuthorityRegistry:null,replayReanchorLock:false,replayPlayerSeekDiagnosticLock:false,
    replayReanchorIntent:null,replayRestartDiagnostic:{sequence:0},replayPipelineDiagnostic:{},readStopReason:'none',
    replayPending:[],replayPendingOwner:null,replayPendingOwners:new Map(),replayObservedSequentialAuthority:null,replayCoverageHoleEpisodeState:null,
    replayAdExitReadiness:null,replaySeekAuthority:null,replayTemporalWakeSequence:0,replayTemporalWakeTimer:null,
    terminateReplayForegroundRetainedDiagnostic:noop,observeReplayControlShadow:noop,
    invalidateReplayCredentiallessSchemaDiagnostic:noop,invalidateReplaySeekAuthority:noop,
    abortReplayPlayerSeekDiagnostic:noop,resetReplayGapOriginDiagnostic:noop,
    observeReplayRuntimeAccounting:noop,observeReplayTemporalPendingRemoval:noop,
    createReplayTemporalStarvationDiagnostic:()=>({}),createReplayTimingDiagnosticSeen:()=>({}),
    setReplayRestartStage:noop,admitReadyReplayBootstrap:()=>{throw Error('Replay outside authorized experiment');},
    postLifecycleDiagnostic:(event,data)=>diagnostics.push({event,data}),
    openReplayDiagnosticScope:noop,diagnosticScopes:{currentLifecycle:()=>c.pageLifecycleGeneration,currentEpoch:()=>0},
    performRead(continuation,context,readNumber,revision,generation,controller,mode){
      if(mode!=='live')throw Error('No Replay expansion');
      let resolve;const promise=new Promise(r=>resolve=r);
      dispatches.push({target:c.pageState.targetIdentity,continuation,mode,readNumber,revision,generation,
        signal:controller.signal,resolve,contextKeys:Object.keys(context),settled:false});
      return promise;
    }
  });
  c.window={location,INNERTUBE_CONTEXT:{client:{clientName:'WEB',clientVersion:'SYNTHETIC'}},
    ytInitialPlayerResponse:{videoDetails:{videoId:'A'}},
    postMessage(message){if(message.type==='LIVEFLOW_CHAT_READ_ONCE_RESULT')commits.push({target:message.messages?.[0]?.id,revision:message.pageRevision,lifecycle:message.pageLifecycleGeneration});},
    queueMicrotask:callback=>microtasks.push(callback),setTimeout:callback=>(timers.push(callback),timers.length),clearTimeout:noop};
  function evaluate(code,label){vm.runInContext(code,c,{filename:label,timeout:1000});}
  evaluate(source('src/chat-read-core.js'),'historical/chat-read-core.js');
  evaluate(source('src/replay-control-plane-core.js'),'historical/replay-control-plane-core.js');
  c.replayControlPlaneCore=c.window.LiveFlowReplayControlPlaneCore;
  assert.ok(c.replayControlPlaneCore,'actual historical replay control core');
  for(const n of ['getYtcfgValue','readContinuation','readInternalApiContext','readBootstrapTargetEvidence','readNavigationCompletionTarget',
    'isCurrentPageStateTarget','disconnectWatchRootObserver','bindWatchRootObserver','invalidateAuthorityHandle',
    'invalidateReplayBootstrapAuthority','postLifecycleInvalidated','cancelReplayTemporalWakeup','stopReadLoop',
    'invalidatePageLifecycle','applyLiveToReplayModeTransition','respond','startReadLoop','waitForNextRead','postReadResult'])evaluate(extract(n),'historical/'+n);
  const originalStart=c.startReadLoop;
  c.startReadLoop=(...args)=>{const task=originalStart(...args);tasks.push(task);task.catch(error=>errors.push(String(error)));return task;};
  // O1 experiment delta: public READ receiver is absent. Other historical public
  // surfaces are NOT represented or claimed hardened by this focused adapter.
  let deniedPublic=0;
  function publicRead(_event){deniedPublic++;return false;}
  const spent=new Set();let enabled=true;
  function privateLaunch(){
    if(!enabled||!c.isCurrentPageStateTarget()||c.navigationPending||c.pageState.mode!=='live')return false;
    const key=c.pageLifecycleGeneration+':'+c.pageRevision+':'+c.pageState.targetIdentity;
    if(spent.has(key))return false;
    spent.add(key); // Explicit synthetic source-episode reservation before invoking READ.
    reservations.push({key,target:c.pageState.targetIdentity,state:'ATTEMPT_SPENT',normative:'NOT_AUTHORIZED_IN_PRODUCT'});
    decisions.push(c.pageState.targetIdentity);c.startReadLoop(c.pageLifecycleGeneration);return true;
  }
  function drive(target,semantic=target){
    semanticTarget=semantic;location.pathname=target==='TOP'?'/':'/watch';location.search=target==='TOP'?'':'?v='+target;
    location.href=location.origin+location.pathname+location.search;
    snapshot=target==='TOP'?null:{currentVideoEndpoint:{watchEndpoint:{videoId:target}},contents:{twoColumnWatchNextResults:{conversationBar:{liveChatRenderer:{isReplay:false,continuations:[{reloadContinuationData:{continuation:'SYNTHETIC_'+target}}]}}}}};
    c.window.ytInitialPlayerResponse={videoDetails:{videoId:target}};
    if(c.pageKey)c.invalidatePageLifecycle('yt-navigate-start');
    const accepted=c.respond({pageDataUpdated:true,navigationFinished:true,eventSource:'yt-navigate-finish',
      event:{detail:{response:{playerResponse:{videoDetails:{videoId:target==='TOP'?'':target}}}}}});
    if(accepted)privateLaunch();
    return {accepted,semantic:semanticTarget,target:c.pageState.targetIdentity};
  }
  function finish(index){const d=dispatches[index];assert.ok(d&&!d.settled,'exact pending mocked operation');d.settled=true;
    d.resolve({ok:true,status:200,readNumber:d.readNumber,revision:d.revision,generation:d.generation,
      messages:[{id:d.target,message:'SYNTHETIC'}],continuationInfo:{continuation:''},effectiveDelayMs:0});}
  async function pump(){for(let i=0;i<12;i++){
    await Promise.resolve();const q=microtasks.splice(0);for(const cb of q)cb();
    const t=timers.splice(0);for(const cb of t)cb();
  }assert.deepEqual(errors,[],'no swallowed asynchronous source error');}
  function audit(){return {acceptedReservations:reservations,decisions,dispatches:dispatches.map(({resolve,signal,...d})=>({...d,aborted:signal.aborted})),commits,
    deniedPublic,publicAccepted:0,readRequestInFlight:c.readRequestInFlight,observations,errors,
    retiredA:dispatches[0]?.signal.aborted??false};}
  return {drive,finish,pump,privateLaunch,publicRead,audit,c};
}
const witnesses=[];
function equal(id,actual,expected){witnesses.push(id);assert.deepEqual(actual,expected,id);}
async function initial(){const h=makeRealm();
  h.publicRead({source:'liveflow-content-script',type:'LIVEFLOW_REQUEST_CHAT_READ_ONCE',pageLifecycleGeneration:0});
  equal('initial.public-before',h.audit().dispatches.length,0);
  equal('initial.respond',h.drive('A').accepted,true);equal('initial.private',h.audit().decisions.length,1);equal('initial.dispatch',h.audit().dispatches.length,1);
  equal('initial.duplicate-decision',h.privateLaunch(),false);
  h.publicRead({source:'liveflow-content-script',type:'LIVEFLOW_REQUEST_CHAT_READ_ONCE',pageLifecycleGeneration:0});
  equal('initial.no-extra',h.audit().dispatches.length,1);equal('initial.spent',h.audit().acceptedReservations.length,1);
  h.finish(0);await h.pump();equal('initial.commit',h.audit().commits.map(x=>x.target),['A']);equal('initial.exit',h.audit().readRequestInFlight,false);
  return h.audit();
}
async function journey(fake){const h=makeRealm();equal('journey.'+fake+'.A',h.drive('A').accepted,true);
  equal('journey.'+fake+'.TOP',h.drive('TOP','A').accepted,false);
  equal('journey.'+fake+'.abort-not-complete',h.audit().readRequestInFlight,true);
  const result=h.drive('B',fake?'A':'B');equal('journey.'+fake+'.B',result.accepted,true);
  equal('journey.'+fake+'.B-waits-A',h.audit().dispatches.length,1);
  equal('journey.'+fake+'.duplicate-B',h.privateLaunch(),false);
  h.finish(0);await h.pump();equal('journey.'+fake+'.A-stale-commit',h.audit().commits.length,0);
  equal('journey.'+fake+'.B-dispatch',h.audit().dispatches.map(x=>x.target),['A','B']);
  equal('journey.'+fake+'.reservations',h.audit().acceptedReservations.length,2);
  h.finish(1);await h.pump();equal('journey.'+fake+'.B-commit',h.audit().commits.map(x=>x.target),['B']);
  equal('journey.'+fake+'.complete',h.audit().readRequestInFlight,false);
  return {...h.audit(),auditorOnlySemanticAtB:result.semantic};
}
(async()=>{
  const i=await initial(),g=await journey(false),f=await journey(true);
  const {auditorOnlySemanticAtB:gs,...go}=g,{auditorOnlySemanticAtB:fakeSemantic,...fo}=f;
  equal('identical.algorithm-observations-and-effects',go,fo);equal('different.auditor-only-semantics',[gs,fakeSemantic],['B','A']);
  if(process.argv.includes('--deliberate-failure'))equal('CONTROL.fake-B-must-reject',f.decisions.includes('B'),false);
  const reused=['dev/g15-old-d-security-fixture/result.md','dev/g15-old-d-security-fixture/evidence.json',
    'dev/g15-v1-binding-receipt-u1u2-isolated/result.md','dev/g15-v1-binding-receipt-u1u2-isolated/evidence.json'];
  console.log(JSON.stringify({initial:i,genuine:g,fake:f,witnesses,sourceHashes,
    extractions:[...new Map(extractions.map(x=>[x.symbol,x])).values()],
    reusedEvidence:reused.map(path=>({path,sha256:hash(fs.readFileSync(path))})),
    classification:{technical:'SOURCE_LOCAL_LIVE_PATH_WORKS',semantic:'INDISTINGUISHABLE',normative:'CHANGE_REQUIRED',risk:'NOT_ACCEPTED',host:'REQUIRED'},
    limitations:['Live only; no Replay/Premiere/9+ expansion','Mock performRead returns already-normalized synthetic results; no transport/body/parser equivalence',
      'Observer delivery is fixture controlled, not authenticated page source','Internal launch reservation is new DEV-only per-source episode accounting, NOT current R5 authority',
      'Duplicate launch decision tested, not full duplicate respond/event histories','Diagnostics/cleanup publication spies are outside tested security boundary',
      'No global churn/remote work bound; two-source dispatch counts only','Pending A forever blocks B in this actual-source path','Native Chat absent synthetic document; actual Moving NOT_TESTED']}));
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
