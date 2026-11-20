'use strict';
const test=require('node:test'),ordinaryAssert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
let assertions=0;
const assert=new Proxy(ordinaryAssert,{get(target,key){const value=target[key];return typeof value==='function'?
  (...args)=>{assertions++;return Reflect.apply(value,target,args);}:value;}});
test.after(()=>fs.writeFileSync(path.join(__dirname,'assertions.json'),JSON.stringify({
  explicitFocusedAssertions:assertions,scope:'new suite explicit assertions only; reused fixture internal assertions excluded'
},null,2)+'\n'));
const {integration,capsule,flush,settle,load}=require('./helpers.cjs');
const observations={};
function record(name,value){observations[name]=value;fs.writeFileSync(path.join(__dirname,'traces.json'),JSON.stringify(observations,null,2)+'\n');}
const once={};
function memo(key,fn){return once[key]||(once[key]=fn());}
const options={timeout:4000};
function snapshotB(b){return {root:b.state.overlayRoot,runtime:b.state.phase3Runtime,lanes:b.state.laneStates,
  generation:b.state.rendererGeneration,entries:[...b.state.activeDanmaku],counts:b.counts()};}
function unchangedB(b,s){assert.equal(b.state.overlayRoot,s.root);assert.equal(s.root.isConnected,true);
  assert.equal(b.state.phase3Runtime,s.runtime);assert.equal(b.state.laneStates,s.lanes);
  assert.equal(b.state.rendererGeneration,s.generation);assert.deepEqual([...b.state.activeDanmaku],s.entries);
  assert.deepEqual(b.counts(),s.counts);}

async function n1a(){return memo('n1a',async()=>{
  const trace=[];let f,entered=false,phaseAtRevoke;
  f=integration({},()=>{
    if(entered)return;entered=true;
    trace.push('AUDIT_CALLBACK_ENTERED');
    f.h.bridge.retire();trace.push('BRIDGE_RETIRED');phaseAtRevoke=f.owner.status().phase;
  });
  await f.h.start();assert.equal(f.h.requests.length,1);
  f.h.requests[0].resolve({status:200,json:async()=>f.h.livePayload('next')});await f.h.flush();
  const before=f.h.requests.length,exitAtRevoke=f.owner.localReadExit.status();
  await f.h.tick(1000);
  const after=f.h.requests.length;
  const result={sourceBoundary:'private audit receiver replacement; real Bridge/Owner/Worker source',
    trace,cancelResult:'NOT_DIRECTLY_OBSERVED; actual Bridge call leaves Owner READY',phaseAtRevoke,postRevokeDispatches:after-before,connections:f.h.connections,
    permit:f.owner.status().permit,bootstrap:f.owner.status().bootstrap,
    readExitStateAtRevoke:exitAtRevoke.state,readRootsAtRevoke:exitAtRevoke.counts.READ_ROOT,
    readRootsAfter: f.owner.localReadExit.status().counts.READ_ROOT,remote:'UNKNOWN',
    reachability:'PRIVATE_CALLBACK_SEAM; default audit receiver does not call retire; NOT_BROWSER_REPRODUCED'};
  record('N1_A',result);return result;
});}
test('CONTROL original current-source live chain reaches one fake READ',options,async()=>{
  const f=integration();await f.h.start();assert.equal(f.h.requests.length,1);assert.equal(f.h.connections,1);
  assert.equal(f.owner.status().bootstrap,'ACCEPTED');f.h.bridge.retire();
  assert.equal(f.owner.status().phase,'TERMINAL');assert.equal(f.owner.localReadExit.takeReceipt(),null);
  record('CONTROL',{source:'actual integration',requests:1,connections:1,afterRetire:'TERMINAL',pendingReceipt:'DENIED'});
});
test('CHAR N1-A actual audit reentry seam and post-revoke dispatch count',options,async()=>{
  const r=await n1a();assert.equal(r.phaseAtRevoke,'READY');assert.equal(r.connections,1);
  assert.equal(r.permit,'CONSUMED');assert.ok(r.postRevokeDispatches>=0);
});
test('RED N1-A post-revoke old-A dispatch must be zero',options,async()=>{
  const r=await n1a();assert.equal(r.postRevokeDispatches,0,'POST_REVOKE_DISPATCH');
});
test('N1-B actual abort event reenters cancellation after terminal latch',options,async()=>{
  const f=integration();await f.h.start();let calls=0,nested,phase;
  f.h.requests[0].init.signal.addEventListener('abort',()=>{calls++;phase=f.owner.status().phase;nested=f.owner.cancel();},{once:true});
  f.h.bridge.retire();assert.equal(calls,1);assert.equal(phase,'TERMINAL');assert.equal(nested,false);
  await f.h.tick(2000);assert.equal(f.h.requests.length,1);assert.equal(f.owner.localReadExit.takeReceipt(),null);
  record('N1_B',{calls,phase,nested,postRevokeDispatches:0,pendingReadRoots:f.owner.localReadExit.status().counts.READ_ROOT});
});
test('N1-C normal revoke then late body cannot commit or rearm old A',options,async()=>{
  const f=integration();await f.h.start();f.h.bridge.retire();
  f.h.requests[0].resolve({status:200,json:async()=>f.h.livePayload('next')});await f.h.flush();await f.h.tick(2000);
  assert.equal(f.h.requests.length,1);assert.equal(f.owner.status().accepted,0);
  assert.equal(f.owner.status().phase,'TERMINAL');
  record('N1_C',{postRevokeDispatches:0,accepted:0,phase:'TERMINAL',exit:f.owner.localReadExit.status().state});
});
async function n2(){return memo('n2',async()=>{
  const f=integration({deferredInjection:true});const trace=[];let entryAfterRevoke=false,revoked=false;
  const add=f.h.workerPort.onMessage.addListener.bind(f.h.workerPort.onMessage);
  f.h.workerPort.onMessage.addListener=fn=>add(message=>{
    trace.push('WORKER_MESSAGE_ENTER');fn(message);trace.push('COURIER_STARTED_AWAIT_PERMIT');
    f.h.bridge.retire();revoked=true;trace.push('CONTENT_REVOKED');
  });
  const execute=f.h.api.scripting.executeScript;
  f.h.api.scripting.executeScript=function(args){entryAfterRevoke=revoked;trace.push('FAKE_EXECUTION_API_ENTRY');return execute.call(this,args);};
  const post=f.h.workerPort.postMessage.bind(f.h.workerPort);
  f.h.workerPort.postMessage=value=>{trace.push(value.kind==='ROUTE'?'ROUTE_SENT':'LATE_BOOTSTRAP_ACK');return post(value);};
  await f.h.start();assert.equal(f.h.injections.length,1);assert.equal(f.owner.status().phase,'TERMINAL');
  const B=Object.freeze({identity:Object.freeze({}),writes:0,cancels:0}); // No B issuer, merely a sentinel.
  f.h.finishInjection();await f.h.flush();await f.h.tick(1000);
  assert.equal(f.h.requests.length,0);assert.equal(f.h.connections,1);assert.equal(f.h.injections.length,1);
  assert.equal(f.h.indicators.filter(x=>x==='active').length,0);
  const r={trace,postRevokeExecutionEntries:entryAfterRevoke?1:0,preRevokeCommandDispatches:1,
    fakeExecutionEntries:1,connections:1,lateContentAccept:0,reads:0,BWrites:B.writes,BCancels:B.cancels,
    bootstrap:f.owner.status().bootstrap,permit:f.owner.status().permit,
    remote:'REMOTE_PHYSICAL_SETTLEMENT_UNKNOWN',
    reachability:'actual Worker->Courier permit-await->fake scripting; cross-agent ordering controlled by delivery wrapper',
    workerCrash:'NOT_PRODUCT_REPRODUCED; globals/crash durability not simulated as actual Worker death'};
  record('N2',r);return r;
});}
test('CHAR N2 already handed-off Worker command and late response',options,async()=>{
  const r=await n2();assert.equal(r.preRevokeCommandDispatches,1);assert.equal(r.connections,1);
  assert.equal(r.lateContentAccept,0);assert.equal(r.reads,0);assert.equal(r.permit,'CONSUMED');
});
test('RED N2 LOCAL_FENCED at Content revoke cannot precede old Worker API entry',options,async()=>{
  const r=await n2();assert.equal(r.postRevokeExecutionEntries,0,'POST_REVOKE_WORKER_EFFECT_ENTRY');
});
test('N2 transient-state loss is a separate MODEL_ONLY accounting case',options,()=>{
  const before={used:true,dispatched:true,ack:false},after={};
  assert.equal(Object.hasOwn(after,'used'),false);assert.equal(before.dispatched,true);
  record('N2_CRASH_MODEL',{classification:'MODEL_ONLY_NOT_PRODUCT_REPRODUCED',dispatchKnownBeforeLoss:true,
    recoveredSpend:'UNKNOWN',reissue:'DENY',remote:'UNKNOWN'});
});

test('N3-A/D/E and N1-D late old animation cleanup cannot change B capsule',options,async()=>{
  const a=capsule(),attempt=a.prepare();assert.equal(attempt.start(),true);
  const old=[...a.state.activeDanmaku.values()][0].animation;
  a.revoke();attempt.abort();a.cleanup();
  const b=capsule(a.document),bt=b.prepare();assert.equal(bt.start(),true);const saved=snapshotB(b);
  assert.equal(attempt.status().native,'UNSETTLED');assert.equal(attempt.status().settledAndCleaned,false);
  old.reject(Error('fixture late settlement'));await settle();a.cleanup();unchangedB(b,saved);
  assert.equal(attempt.status().native,'REJECTED');assert.equal(bt.status().aborted,false);
  record('N3_A_D_E',{source:'actual renderer; fake native never-settling cancel',beforeLateSettlement:'UNSETTLED',
    afterLateSettlement:attempt.status().native,BWrites:0,BCancels:0,oldRootDetached:a.state.overlayRoot===null,
    classification:'SOURCE_RENDERER_GUARD_EFFECTIVE; B_PRIVATE_TEST_IDENTITY_ONLY'});
});
test('N3-B fake native effect-then-throw stays UNKNOWN and cannot be called terminated',options,async()=>{
  const a=capsule();const proto=a.player.constructor.prototype,animate=proto.animate;
  let unknownAnimation;
  proto.animate=function(...args){unknownAnimation=animate.apply(this,args);throw Error('fixture effect then throw');};
  const attempt=a.prepare();
  try {assert.throws(()=>attempt.start(),/fixture effect then throw/);}finally{proto.animate=animate;}
  assert.ok(unknownAnimation);assert.equal(attempt.status().native,'UNKNOWN');
  assert.equal(attempt.status().settledAndCleaned,false);assert.equal(a.counts().cancelCalls,0);
  const b=capsule(a.document);assert.equal(b.prepare().start(),true);const saved=snapshotB(b);
  a.revoke();a.cleanup();unchangedB(b,saved);
  record('N3_B',{native:attempt.status().native,settledAndCleaned:attempt.status().settledAndCleaned,
    unreturnedAnimationHandle:true,cancelCalls:a.counts().cancelCalls,BWrites:0,BCancels:0,
    classification:'MODEL_ONLY_NATIVE_EFFECT_THEN_THROW; actual Product error handling executed; NOT_BROWSER_REPRODUCED'});
});
test('N3-C cancel callback reentry cannot attach B during A cleanup',options,async()=>{
  const a=capsule(),b=capsule(a.document);const attempt=a.prepare();assert.equal(attempt.start(),true);
  const anim=[...a.state.activeDanmaku.values()][0].animation,cancel=anim.cancel.bind(anim);
  let calls=0,activated;
  anim.cancel=()=>{calls++;activated=b.renderer.attachOverlay(b.player);a.cleanup();return cancel();};
  a.revoke();a.cleanup();assert.equal(calls,1);assert.equal(activated,false);assert.equal(b.state.overlayRoot,null);
  assert.equal(b.prepare().start(),true);assert.equal(b.counts().cancelCalls,0);
  record('N3_C',{cancelReentryCalls:calls,BActivatedDuringCleanup:activated,BCancels:0,
    classification:'ACTUAL_CLEANUP_BOUNDARY_FAKE_CANCEL_CALLBACK; no real native reentry claim'});
});
