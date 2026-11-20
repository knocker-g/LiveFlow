'use strict';
// Only Git-pinned historical strings execute in VM. No current Product import.
const fs = require('node:fs');
const cp = require('node:child_process');
const vm = require('node:vm');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const SHA = '12fa14837dbac18fe56469ae85ccd15174f410e6';
const hashes = {}, boundaries = [];
function source(path) {
  const bytes = cp.execFileSync('git', ['show', SHA + ':' + path], {maxBuffer: 4e6});
  hashes[path] = crypto.createHash('sha256').update(bytes).digest('hex');
  return bytes.toString('utf8').replaceAll('\r\n', '\n');
}
const main = source('src/page-state-main.js'), content = source('src/youtube-chat.js');
function fn(text, name, path) {
  const start = text.search(new RegExp('    (?:async )?function ' + name + '\\('));
  assert.ok(start >= 0, name);
  const end = text.indexOf('\n    }\n', start) + 7;
  assert.ok(end > start, name);
  const value = text.slice(start, end);
  boundaries.push({path, symbol:name, line:text.slice(0,start).split('\n').length,
    extractedSHA256:crypto.createHash('sha256').update(value).digest('hex')});
  return value;
}
const noop = () => {};
function realm(extra={}) {
  const c = vm.createContext({URL, Intl, AbortController, console:{log:noop,warn:noop,error:noop}, ...extra});
  return c;
}
function load(c, text, path) { vm.runInContext(text,c,{filename:SHA+':'+path,timeout:1000}); }
function core(c,path,exportName) { load(c,source(path),path); return c.window[exportName]; }
const types = Object.fromEntries([...main.matchAll(/const (\w+_TYPE) = '([^']+)';/g)].map(m=>[m[1],m[2]]));
function mainRealm() {
  const calls={fetch:[],loopStart:0,abort:0,errors:[],resume:0,bootstrap:0,suspend:0,adExit:0};
  const c=realm({...types, document:{hidden:false,visibilityState:'visible'},
    pageState:{mode:'live',context:{client:{clientName:'WEB',visitorData:'SYNTHETIC'}},continuation:'SYNTHETIC',targetIdentity:'A',bootstrapTargetMatched:true},
    pageLifecycleGeneration:1,pageRevision:1,currentLoopGeneration:0,activeLoopGeneration:0,
    navigationPending:false,readRequestInFlight:false,replayReanchorLock:false,replayPlayerSeekDiagnosticLock:false,
    runtimeUserEnabled:true,replayRestartDiagnostic:{sequence:0},replayPipelineDiagnostic:{},
    replayProductionControlState:null,deferredReadStartGeneration:null,deferredVisibilityResumeGeneration:null,
    replayReanchorIntent:null,activeAbortController:null,activeWaitTimer:null,readStopReason:'none',readCount:0,
    replayPending:[],replayPendingOwner:null,replayPendingOwners:new Map(),replayObservedSequentialAuthority:null,
    replayCoverageHoleEpisodeState:null,replayAdExitReadiness:null,replayBootstrapEligibilityLifecycleId:1,
    replayInitialBootstrapCancelledLifecycleId:-1,replayAdActive:false,replayInitialBootstrapIntent:null,
    isCurrentPageStateTarget:()=>true,setReplayRestartStage:noop,observeReplayControlShadow:noop,
    postLifecycleDiagnostic:(kind)=>{if(kind==='READ_START')calls.loopStart++;},
    cancelReplayTemporalWakeup:noop,observeReplayTemporalPendingRemoval:noop,invalidateAuthorityHandle:noop,
    resetReplayGapOriginDiagnostic:noop,abortReplayPlayerSeekDiagnostic:noop,
    terminateReplayForegroundRetainedDiagnostic:noop,invalidateReplayCredentiallessSchemaDiagnostic:noop,
    invalidateReplaySeekAuthority:noop,beginReplayRestart:noop,respond:noop,
    startReplayBootstrap:()=>calls.bootstrap++,deferReplayInitialBootstrap:()=>calls.bootstrap++,
    enterReplaySuspended:()=>calls.suspend++,observeReplayRuntimeAccounting:noop,
    resumeInitialReplayBootstrap:()=>calls.adExit++,observeSuspendedRecoveryCapabilities:noop,settleReplayAdExit:()=>{calls.adExit++;return true;},
    resumeReadAfterVisibility:()=>{calls.resume++;return false;},
    fetch:(url,init)=>{calls.fetch.push({url,method:init.method,credentials:init.credentials,bodyKeys:Object.keys(JSON.parse(init.body)),visitorMarker:JSON.parse(init.body).context?.client?.visitorData==='SYNTHETIC'});return new Promise(()=>{});}
  });
  c.window={location:{origin:'https://www.youtube.com',href:'https://www.youtube.com/watch?v=A'},setTimeout:()=>1,clearTimeout:noop,queueMicrotask:noop,addEventListener:(type,cb)=>{c.listener=cb;}};
  core(c,'src/chat-read-core.js','LiveFlowChatReadCore');
  for(const name of ['performRead','startReadLoop','stopReadLoop','requestVisibilityResume']) load(c,fn(main,name,'src/page-state-main.js'),'src/page-state-main.js');
  // Capture async rejections outside the Product callback, never count swallowed errors as PASS.
  const original=c.startReadLoop;
  c.startReadLoop=(...args)=>{const task=original(...args);task.catch(e=>calls.errors.push(String(e)));return task;};
  const start=main.indexOf("    window.addEventListener('message', (event) => {");
  const end=main.indexOf("    window.addEventListener('yt-navigate-finish',",start);
  load(c,main.slice(start,end),'src/page-state-main.js:3159');
  return {c,calls,event:(type,g=1)=>({source:c.window,origin:c.window.location.origin,data:{source:'liveflow-content-script',type:types[type],pageLifecycleGeneration:g,userEnabled:true}})};
}
function contentRealm() {
  const calls={schedule:0,enqueued:0,cleanup:0,posts:[],bar:0};
  const c=realm({...types,minimumAcceptedPageRevision:0,currentPageRevision:1,currentPageLifecycleGeneration:1,
    currentPageKey:'',internalApiContext:null,currentChatMode:'live',acceptingReadResults:true,currentMessages:[],MAX_MESSAGES:500,
    replayDiagnosticEpoch:0,replayDiagnosticAwaiting:null,readRequestedRevision:-1,chatAvailable:false,
    logInfo:noop,setReadIndicatorState:noop,rememberReplayPendingOwner:noop,publishReplayBatchAccounting:noop,publishReplayScopeSnapshot:noop,
    scheduleDanmakuBatch:messages=>{calls.schedule++;calls.enqueued+=messages.length;},
    cleanupOverlay:()=>calls.cleanup++,getCurrentMainMedia:()=>null,attachManagementBar:()=>calls.bar++,
    ensurePlaybackContextObserver:noop,isEffectiveDisplayActive:()=>true,attachOverlay:noop});
  c.window={location:{origin:'https://www.youtube.com',pathname:'/watch',search:'?v=A'},postMessage:d=>calls.posts.push(d),LiveFlowPendingSelection:{clonePendingOwner:x=>x}};
  for(const n of ['handleInitialContinuation','requestReadOnce','handleReadResult','handlePageLifecycleInvalidated'])load(c,fn(content,n,'src/youtube-chat.js'),'src/youtube-chat.js');
  return {c,calls,event:(kind,extra={})=>({source:c.window,origin:c.window.location.origin,data:{source:'liveflow-page-state',type:types[kind],pageRevision:1,pageLifecycleGeneration:1,...extra}})};
}
// Candidate ingress filters are DEV-only assumptions: an external private producer
// admits exact event objects. They do NOT authenticate the historical page source.
function privateIngress(callback) {
  const admitted=new WeakSet();
  return {admit:event=>admitted.add(event),receive:event=>{if(admitted.has(event))return callback(event);}};
}
function renderer() {
  const sinks=[];
  function node(tag) {
    return {tag,childNodes:[],style:{},dataset:{},classList:{add:noop},
      append(...children){this.childNodes.push(...children);},appendChild(child){this.childNodes.push(child);return child;},
      set src(url){sinks.push({url,host:new URL(url).hostname});},set textContent(value){this.text=value;}};
  }
  const c=realm({phase5Tuning:{fontSize:24,lineHeight:32},runtimeSettings:{showAvatars:true},document:{createElement:node,createTextNode:text=>({text})}});
  c.window={}; const overlay=core(c,'src/overlay-core.js','LiveFlowOverlayCore');
  assert.ok(overlay,'actual overlay export');c.overlayCore=overlay;
  load(c,fn(content,'createDanmakuNode','src/youtube-chat.js'),'src/youtube-chat.js');
  return {c,sinks,render:message=>{const normalized=overlay.normalizeDanmakuMessage(message);return normalized?c.createDanmakuNode(normalized):null;}};
}
function probe() {
  const calls={fetch:0,xhr:0}; function XHR(){};
  XHR.prototype.open=noop;XHR.prototype.setRequestHeader=noop;XHR.prototype.send=()=>calls.xhr++;
  const c=realm({XMLHttpRequest:XHR,Headers,document:{querySelector:()=>null,addEventListener:noop,removeEventListener:noop}});
  c.window={frames:[],fetch:()=>{calls.fetch++;return Promise.resolve({});},addEventListener:noop};c.window.top=c.window;
  core(c,'src/replay-schema-probe-core.js','LiveFlowReplayProbeCore');
  const original={fetch:c.window.fetch,open:XHR.prototype.open,send:XHR.prototype.send};
  load(c,source('src/replay-schema-probe.js'),'src/replay-schema-probe.js');
  return {c,calls,original,XHR};
}
const rows=[],witnesses=[];
function check(id,actual,expected){witnesses.push(id);assert.deepEqual(actual,expected,id);}
async function test(id,body){await body();rows.push({id,result:'PASS'});}
async function tick(){await Promise.resolve();await Promise.resolve();}
async function run(){
  await test('T1-real-listener-forged-STOP',async()=>{
    const h=mainRealm();h.c.activeLoopGeneration=7;h.c.listener(h.event('STOP_READ_LOOP_TYPE'));
    check('T1.stop.enabled',h.c.runtimeUserEnabled,false);check('T1.stop.loop',h.c.activeLoopGeneration,0);check('T1.stop.http',h.calls.fetch.length,0);
  });
  await test('T1-real-listener-READ-stale-current-and-singleflight',async()=>{
    const h=mainRealm();h.c.listener(h.event('READ_REQUEST_TYPE',0));await tick();check('T1.stale.dispatch',h.calls.fetch.length,0);
    h.c.listener(h.event('READ_REQUEST_TYPE'));await tick();check('T1.current.loop',h.calls.loopStart,1);check('T1.current.dispatch',h.calls.fetch.length,1);
    h.c.listener(h.event('READ_REQUEST_TYPE'));await tick();check('T1.inflight.dispatch',h.calls.fetch.length,1);check('T1.errors',h.calls.errors,[]);
    check('T1.omit',h.calls.fetch[0].credentials,'omit');check('T1.visitor',h.calls.fetch[0].visitorMarker,true);
    h.c.listener(h.event('STOP_READ_LOOP_TYPE'));check('T1.abort.pending',h.c.readRequestInFlight,true);
  });
  await test('T1-RESUME-AD-boundary-reachability',async()=>{
    const h=mainRealm();h.c.listener(h.event('RESUME_READ_LOOP_TYPE'));check('T1.resume.reached',h.calls.resume,1);
    h.c.pageState.mode='replay';h.c.listener(h.event('REPLAY_AD_ENTER_TYPE'));check('T1.ad.state',h.c.replayAdActive,true);check('T1.ad.suspend.boundary',h.calls.suspend,1);
    h.c.listener(h.event('REPLAY_AD_EXIT_TYPE'));check('T1.ad.exit',h.c.replayAdActive,false);check('T1.ad.http',h.calls.fetch.length,0);
  });
  await test('T1-candidate-ingress-denies-page-STOP-preserves-unspent-start',async()=>{
    const h=mainRealm(),gate=privateIngress(h.c.listener);gate.receive(h.event('STOP_READ_LOOP_TYPE'));check('T1.candidate.enabled',h.c.runtimeUserEnabled,true);
    const e=h.event('READ_REQUEST_TYPE');gate.admit(e);gate.receive(e);await tick();check('T1.candidate.original.dispatch',h.calls.fetch.length,1);check('T1.candidate.errors',h.calls.errors,[]);
  });
  await test('T2-forged-matching-batch-vs-stale',async()=>{
    const h=contentRealm();h.c.handleReadResult(h.event('READ_RESPONSE_TYPE',{ok:true,messages:[{id:'fake',message:'synthetic'}]}));
    check('T2.accepted',h.c.currentMessages.length,1);check('T2.scheduler',h.calls.schedule,1);check('T2.enqueued.boundary',h.calls.enqueued,1);
    h.c.handleReadResult(h.event('READ_RESPONSE_TYPE',{pageRevision:0,ok:true,messages:[{id:'stale'}]}));check('T2.stale',h.c.currentMessages.length,1);
    check('T2.no.acquisition',h.calls.posts.length,0);
  });
  await test('T2-forged-page-state-and-lifecycle-ratchet',async()=>{
    const h=contentRealm();h.c.handleInitialContinuation(h.event('RESPONSE_TYPE',{context:{client:{}},mode:'live',chatAvailable:true}));
    check('T2.request.hint',h.calls.posts.filter(x=>x.type===types.READ_REQUEST_TYPE).length,1);
    h.c.handlePageLifecycleInvalidated(h.event('NAVIGATION_INVALIDATED_TYPE',{pageRevision:99,pageLifecycleGeneration:99}));check('T2.inactive',h.c.acceptingReadResults,false);
    h.c.handleInitialContinuation(h.event('RESPONSE_TYPE',{context:{client:{}},mode:'live',chatAvailable:true}));check('T2.ratchet',h.c.currentPageRevision,1);check('T2.still.inactive',h.c.acceptingReadResults,false);
  });
  await test('T2-candidate-private-ingress-denies-forged-batch',async()=>{
    const h=contentRealm(),gate=privateIngress(h.c.handleReadResult);gate.receive(h.event('READ_RESPONSE_TYPE',{ok:true,messages:[{id:'bad'}]}));check('T2.candidate.enqueue',h.calls.enqueued,0);
    const e=h.event('READ_RESPONSE_TYPE',{ok:true,messages:[{id:'legitimate-modeled'}]});gate.admit(e);gate.receive(e);check('T2.candidate.valid',h.calls.enqueued,1);
  });
  await test('T3-full-probe-enable-disable-hook-effects',async()=>{
    const h=probe();h.c.window.LiveFlowReplayProbe.enable();check('T3.fetch.wrapper',h.c.window.fetch===h.original.fetch,false);check('T3.xhr.wrapper',h.XHR.prototype.send===h.original.send,false);check('T3.enable.no.http',h.calls.fetch,0);
    await h.c.window.fetch('/synthetic-unmatched');check('T3.forward.once',h.calls.fetch,1);
    h.c.window.LiveFlowReplayProbe.disable();check('T3.fetch.restore',h.c.window.fetch===h.original.fetch,true);check('T3.xhr.restore',h.XHR.prototype.send===h.original.send,true);
  });
  await test('T3-candidate-exclude-probe-no-loss-of-transport',async()=>{
    const h=probe();delete h.c.window.LiveFlowReplayProbe;check('T3.public.absent',typeof h.c.window.LiveFlowReplayProbe,'undefined');await h.c.window.fetch('/synthetic-unmatched');check('T3.original.transport',h.calls.fetch,1);
  });
  await test('T4-actual-normalize-and-DOM-sinks',async()=>{
    const h=renderer();const basic={messageType:'text',message:'ordinary text'};
    check('T4.text.node',!!h.render(basic),true);check('T4.text.images',h.sinks.length,0);
    h.render({...basic,authorPhoto:'https://i.ytimg.com/synthetic'});check('T4.youtube.syntax',h.sinks.length,1);
    h.render({...basic,messageRuns:[{type:'image',url:'https://third-party.invalid/image'},{type:'image',url:'javascript:bad'},{type:'image',url:'data:text/plain,bad'}]});check('T4.offsite.assignment',h.sinks.filter(x=>x.host==='third-party.invalid').length,1);
    h.render({...basic,messageRuns:Array.from({length:100},()=>({type:'image',url:'https://third-party.invalid/repeat'}))});check('T4.repeated.assignments',h.sinks.length,102);
    h.render({messageType:'superSticker',message:'special',sticker:{url:'https://third-party.invalid/sticker',alt:'synthetic'}});check('T4.sticker.assignment',h.sinks.length,103);
  });
  await test('T4-candidate-no-remote-image-default-retains-text',async()=>{
    // No invented CDN allowlist: deny remote image output until policy evidence exists.
    const h=renderer(),m={messageType:'text',message:'retained text',authorPhoto:'https://third-party.invalid/a',messageRuns:[{type:'text',text:'retained text'},{type:'image',url:'https://third-party.invalid/b'}]};
    const safe={...m,authorPhoto:'',messageRuns:m.messageRuns.filter(x=>x.type==='text')};const n=h.render(safe);check('T4.candidate.images',h.sinks.length,0);check('T4.candidate.text',n.childNodes[0].childNodes[0].text,'retained text');
  });
  await test('POS-content-only-nine-plus-ABA-mode-inputs-no-chat-frame',async()=>{
    const h=contentRealm();for(let i=1;i<=12;i++){
      h.c.window.location.search='?v=synthetic-distinct-'+i;
      h.c.handleInitialContinuation(h.event('RESPONSE_TYPE',{pageRevision:i,pageLifecycleGeneration:i,context:{client:{}},chatAvailable:true,mode:i%2?'live':'replay'}));
    }
    check('POS.snapshot.requests',h.calls.posts.filter(x=>x.type===types.READ_REQUEST_TYPE).length,12);check('POS.management.bar',h.calls.bar,12);
    for(const target of ['A','B','A']) {
      const revision=h.c.currentPageRevision+1;h.c.window.location.search='?v='+target;
      h.c.handleInitialContinuation(h.event('RESPONSE_TYPE',{pageRevision:revision,pageLifecycleGeneration:revision,context:{client:{}},chatAvailable:true,mode:'live'}));
    }
    check('POS.ABA.snapshot.requests',h.calls.posts.filter(x=>x.type===types.READ_REQUEST_TYPE).length,15);
    // These are synthetic response hints, NOT actual genuine source qualification or HTTP.
  });
  const mutant=process.argv.find(x=>x.startsWith('--negative='))?.split('=')[1];
  if(mutant){
    if(mutant==='T1'){const h=mainRealm();h.c.listener(h.event('STOP_READ_LOOP_TYPE'));check('MUTANT.T1.reject-stop',h.c.runtimeUserEnabled,true);}
    else if(mutant==='T2'){const h=contentRealm();h.c.handleReadResult(h.event('READ_RESPONSE_TYPE',{ok:true,messages:[{id:'bad'}]}));check('MUTANT.T2.reject-batch',h.calls.enqueued,0);}
    else if(mutant==='T3'){const h=probe();h.c.window.LiveFlowReplayProbe.enable();check('MUTANT.T3.no-hook',h.c.window.fetch===h.original.fetch,true);}
    else if(mutant==='T4'){const h=renderer();h.render({messageType:'text',message:'x',authorPhoto:'https://third-party.invalid/x'});check('MUTANT.T4.no-egress',h.sinks.length,0);}
    else throw Error('unknown mutant');
  }
  return {scope:'EXACT_EXTRACTED_FUNCTIONS_AND_FULL_PROBE_ONLY',rows,witnesses,hashes,boundaries,
    limitations:['Private ingress trusted-producer enrollment NOT_IMPLEMENTED; no authority proof',
      'Scheduler and media dependencies are spies; enqueue boundary != renderer launch',
      'Valid transport held pending; complete response/finalizer/continuation NOT_TESTED',
      'Replay grant creation, reanchor 0ms and genuine SPA acquisition NOT_TESTED',
      'Diagnostic arm/run source inspected only; active diagnostic execution NOT_TESTED',
      'Resource assignments != physical HTTP; CDN policy UNKNOWN',
      'Candidate image removal preserves text only; legitimate image completeness NOT_QUALIFIED']};
}
run().then(result=>console.log(JSON.stringify(result))).catch(error=>{console.error(error.stack);process.exitCode=1;});
