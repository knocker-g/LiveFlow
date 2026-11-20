'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const {fixture}=require(path.join(root,'test/fixtures/native-facts-dom.js'));
const {load}=require(path.join(root,'test/fixtures/acquisition-harness.js'));
const {fakeClock,deferred,payload,http}=load('acquisition-owner.test.js',['fakeClock','deferred','payload','http']);
const {createLiveAcquisitionOwner}=require(path.join(root,'src/acquisition-owner.js'));
const {createBootstrapCourier}=require(path.join(root,'src/bootstrap-coordinator.js'));
const core=require(path.join(root,'src/chat-read-core.js'));
const mode=process.argv[2]||'green',rows=[],witnesses=[],observations=[];let id,n;
function check(v,label){const key=id+':'+(++n);witnesses.push({id:key,label,passed:!!v});assert.ok(v,key+' '+label);}
async function setup(){
 const dom=fixture();dom.options.mode='live';dom.value(dom.child).url='https://www.youtube.com/live_chat?v=target';
 const adapter=dom.make(),clock=fakeClock(),requests=[],injections=[],events=[];let snapshot;
 const gateA={enabled:true,bind:s=>{snapshot=s;},invalidate:()=>{events.push('INVALID');}};
 const owner=createLiveAcquisitionOwner({document:dom.document,route:dom.options.route,nativeFacts:{adapter},
  clock,timers:clock,core,entropy:b=>b.fill(2),AbortController,onBatch(){},gateA,
  transport:(url,init)=>{const d=deferred();requests.push({url,init,...d});return d.promise;}});
 if(!owner)throw Error('ACTUAL_OWNER_REJECTED');
 let bridge;const listeners=new Set();const channel={sender:{id:'a'.repeat(32),tab:{id:7},frameId:0,documentId:dom.options.route.documentId},
  onDisconnect:{addListener:f=>listeners.add(f),removeListener:f=>listeners.delete(f)},postMessage:raw=>bridge.receive(raw)};
 bridge=owner.openBootstrap(channel);if(!bridge)throw Error('ACTUAL_BOOTSTRAP_REJECTED');
 const operationId=bridge.operationId;
 if(bridge.consumePermit({operationId,route:dom.options.route})!==true)throw Error('ORIGINAL_PERMIT_REJECTED');
 const nativeMode=bridge.takeModeCorroboration();
 let acknowledged=false;
 const courier=createBootstrapCourier({extensionId:'a'.repeat(32),channel,operationId,nativeMode,
  consumePermit:r=>!acknowledged&&r.operationId===operationId&&['tabId','frameId','documentId'].every(k=>r.route[k]===dom.options.route[k])?(acknowledged=true):false,
  scripting:{executeScript(args){injections.push(args);return Promise.resolve([{frameId:0,documentId:dom.options.route.documentId,
   result:{status:'OK',source:'C1',targetId:'target',mode:'live',continuation:'initial',context:{client:{hl:'en'}}}}]);}}});
 await courier.dispatch();clock.fire();
 if(owner.status().bootstrap!=='ACCEPTED'||requests.length!==1)throw Error('ORIGINAL_CONTROL_FAILED');
 return {dom,adapter,clock,requests,injections,events,owner,bridge,operationId,snapshot};
}
function sample(s){return {outcome:s.outcome,reason:s.reason,child:s.facts.childDocument.state,visible:s.facts.visible.state==='KNOWN'?s.facts.visible.value:'UNKNOWN'};}
const flush=()=>new Promise(r=>setImmediate(r));
const tests=[
 ['A',async()=>{const h=await setup(),frame=h.dom.frame,child=h.dom.child;
  // CSS attributes are fixture state only; native facts do not read CSS geometry.
  Object.assign(h.dom.value(frame),{style:{display:'none'},hidden:true,collapsed:true});
  const s=h.adapter.readFacts();check(s.outcome==='KNOWN'&&s.reason==='NONE','CSS-only sample valid');
  check(s.facts.frame.value===frame&&s.facts.childDocument.value===child,'same exact frame/child');
  h.owner.synchronize();
  check(h.owner.status().phase!=='TERMINAL','actual Owner remains active while existing flight owns READ');
  check(!h.requests[0].init.signal.aborted&&h.events.length===0,'no cancellation or INVALID');
  h.requests[0].resolve(http(payload('next',1000)));await flush();h.clock.set(1000);h.clock.fire();
  check(h.requests.length===2&&h.owner.status().attempts===2,'normal later READ eligible while CSS hidden');
  Object.assign(h.dom.value(frame),{style:{display:''},hidden:false,collapsed:false});h.owner.synchronize();
  check(h.bridge.operationId===h.operationId&&h.injections.length===1&&h.events.length===0,'same Original operation, no reissue/INVALID');
  observations.push({case:id,native:sample(s),owner:h.owner.status(),reads:h.requests.length,invalid:h.events.length,originalExtractions:h.injections.length,frameSame:true,childSame:true});
 }],
 ...['MISSING','REPLACED','ACCESS_UNKNOWN'].map(kind=>['B_'+kind,async()=>{
  const h=await setup(),frame=h.dom.frame,child=h.dom.child;
  if(kind==='MISSING')h.dom.value(frame).child=null;
  else if(kind==='REPLACED')h.dom.value(frame).child=new h.dom.realm.Document({url:'https://www.youtube.com/live_chat?v=target'});
  else h.dom.value(frame).denied=true;
  const s=h.adapter.readFacts(),expected=kind==='MISSING'?'CHILD_INACCESSIBLE':kind==='REPLACED'?'CHILD_REPLACED':'NATIVE_ACCESS_FAILED';
  check(s.reason===expected&&s.outcome===(kind==='REPLACED'?'TERMINAL':'UNKNOWN'),'actual Native reason/classification');
  h.owner.synchronize();const terminated=h.owner.status();
  check(mode==='red-unsafe-expect'&&kind==='MISSING'?terminated.phase!=='TERMINAL':terminated.phase==='TERMINAL','Owner must not continue after required identity loss');
  check(terminated.reason==='CURRENTNESS_INVALID'&&h.events.length===1,'Owner converts unknown to terminal and emits one local INVALID');
  check(h.requests[0].init.signal.aborted,'local in-flight abort requested');
  h.dom.value(frame).child=child;h.dom.value(frame).denied=false;const restored=h.adapter.readFacts();
  check(h.owner.synchronize()===false&&h.owner.status().phase==='TERMINAL','restoration cannot revive Owner');
  h.requests[0].resolve(http(payload('late',0)));await flush();h.clock.set(1000);h.clock.fire();
  check(h.requests.length===1&&h.owner.status().accepted===0&&h.events.length===1,'no late commit, next READ or duplicate INVALID');
  check(h.owner.openBootstrap(h.bridge)===null&&h.injections.length===1,'no Original reissue');
  observations.push({case:id,native:sample(s),restoredNative:sample(restored),owner:terminated,reads:h.requests.length,aborted:h.requests[0].init.signal.aborted,invalid:h.events.length,originalExtractions:h.injections.length,frameSame:h.dom.frame===frame});
 }])
];
(async()=>{for(const [name,fn]of tests){id=name;n=0;try{await fn();rows.push({id,status:'PASS'});}catch(e){rows.push({id,status:'FAIL',error:e.stack});}}
 console.log(JSON.stringify({mode,cases:rows,witnesses,observations,counts:{tests:rows.length,passed:rows.filter(r=>r.status==='PASS').length,assertions:witnesses.length,unique:new Set(witnesses.map(w=>w.id)).size},limits:['native access uses existing branded DOM doubles, not a Browser','CSS state is modeled; no actual layout or YouTube CLOSE event is executed','INVALID is actual local Owner hook emission, not Host message delivery or durable IDB commit','Actual MAIN bootstrap extraction is outside scope: scripted result is fixed fixture data','Pending HTTP is simulated; abort is not proof of remote completion']}));process.exitCode=rows.every(r=>r.status==='PASS')?0:1;
})().catch(e=>{console.error(e.stack);process.exitCode=2;});
