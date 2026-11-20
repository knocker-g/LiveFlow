'use strict';
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict');
const {createFullL1}=require('./coordinator.cjs');
const virtual=require('./virtual-source.cjs');
const root=path.resolve(__dirname,'../..');
const witnesses=[],results=[];let id,n;
const observations=[];
function check(v,label){witnesses.push({id:id+':'+(++n),label,passed:!!v});assert.ok(v,label);}
function compile(file,source,overrides){const m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));const base=m.require.bind(m);m.require=i=>overrides?.(i,base)??base(i);m._compile(source,file);return m.exports;}
async function setup(options={}){
 let owner,port,scope,scopeBinding,route,renderDeps,registry,collector,auditChecks=[];
 const ownFile=path.join(root,'src/acquisition-owner.js');
 const own=compile(ownFile,virtual.owner(fs.readFileSync(ownFile,'utf8').replaceAll('\r\n','\n'))),sp=require('../../src/private-pending-scope'),yt=require('../../src/youtube-chat');
 const file=path.join(root,'src/production-content.js');
 const raw=fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
 const content=compile(file,process.argv.includes('--red-mid-proof')?raw:virtual.content(raw),(i,base)=>{
   if(i==='./acquisition-owner.js')return{createLiveAcquisitionOwner(c){const p=c.provenance,connect=p.connect;
     owner=own.createLiveAcquisitionOwner({...c,provenance:{...p,connect(v){port=v;return connect(v);},onParserAudit(...a){
       if(owner){const s=owner.localReadExit.status();auditChecks.push({active:s.counts.AUDIT_FINALIZER,receipt:!!owner.localReadExit.takeReceipt()});}
       return p.onParserAudit(...a);}}});return owner;}};
   if(i==='./private-pending-scope.js')return{createPrivatePendingScope(c){const s=sp.createPrivatePendingScope(c);return s&&Object.freeze({connect(b,r){scopeBinding=b;route=r;scope=s.connect(b,r);return scope;}});}};
   if(i==='./runtime-source-registry.js')return{createRuntimeSourceRegistry(c){registry=base(i).createRuntimeSourceRegistry(c);return registry;}};
   if(i==='./ten-stage-collector.js')return{createTenStageCollector(c){collector=base(i).createTenStageCollector(c);return collector;}};
   return base(i);
 });
 const ff=path.join(root,'test/fixtures/production-integration.js');
 const fixture=compile(ff,fs.readFileSync(ff,'utf8').replace('const clientPort = {','const clientPort = { disconnect:()=>workerPort.disconnect(),'),(i,base)=>{
   if(i==='../../src/production-content')return content;
   if(i==='../../src/youtube-chat')return{...yt,createRenderer(d){renderDeps=d;return yt.createRenderer(d);}};
   return base(i);
 }).fixture;
 let gate;const leases=[];
 const h=fixture(JSON.parse(fs.readFileSync(path.join(root,'manifest.json'))),{mode:'live',...options,onBatch(v){leases.push(v.productLease);gate?.bindLease(v.productLease);}});
 h.f.options.mode='live';await h.start();
 gate=createFullL1({owner,ownerPort:port,scopeView:scope,scopeBinding,document:h.f.document,route,
   renderer:h.renderer,rendererEpoch:h.bridge.rendererEpoch,closeBridge:()=>h.bridge.retire(),rendererState:renderDeps.state,
   queue:()=>h.runtime?.queue.snapshot()||[]});
 return{h,gate,owner,port,scope,scopeBinding,route,renderDeps,leases,registry,collector,auditChecks};
}
async function populate(x){await x.h.answer(0,x.h.livePayload());x.h.launch();await x.h.flush();}
async function close(x){x.gate.begin();await x.h.flush();x.gate.inspect();await x.h.flush();return x.gate.inspect();}
async function run(name,fn){id=name;n=0;try{await fn();results.push({id,status:'PASS'});}catch(e){results.push({id,status:'FAIL',error:e.stack});}}
(async()=>{
 await run('P01_P05_N01',async()=>{const x=await setup();check(!!x.gate,'actual Owner and Scope immutable binding');
   check(x.h.requests.length===1,'Original first READ');let resolve;const p=new Promise(r=>resolve=r);
   x.h.requests[0].resolve({status:200,json:()=>p});await x.h.flush();x.gate.begin();check(!x.gate.receipt(),'pending body denies');
   resolve(x.h.livePayload());await x.h.flush();check(x.owner.status().accepted===0,'late A never accepted');
   check(x.h.connections===1&&x.h.injections.length===1&&x.h.requests.length===1,'no extra privilege');});
 await run('P02_P04_populated',async()=>{const x=await setup();await x.h.answer(0,x.h.livePayload());x.h.launch();
   check(x.leases.length===1,'actual batch scope lease');check(x.h.r.animations.length===1,'actual populated renderer');
   check(x.gate.identity.owner===x.port.readLifetime().owner&&x.gate.identity.binding===x.scopeBinding,'exact A identity');
   observations.push({point:'before-close',scope:x.scope.status(),bridge:x.h.bridge.inspect(),registry:x.registry.status(),collectorFaults:x.collector.snapshot().faults,renderer:x.h.renderer.observationStatus()});
   x.gate.begin();await x.h.flush();x.gate.inspect();await x.h.flush();const state=x.gate.inspect();
   observations.push({point:'full-state',state:{state:state.state,reason:state.reason},scope:x.scope.status(),renderer:x.h.renderer.observationStatus(),owner:x.owner.status(),read:x.owner.localReadExit.status()});
   check(state.state==='CLOSED','full closure requires actual source coverage');const r=x.gate.receipt();
   check(x.gate.recognize(r)?.kind==='DEV_FULL_LOCAL_L1','opaque exact full local receipt');
   check(x.scope.resolveProductLease(x.leases[0])===null,'A product commit rights revoked');
   check(x.h.r.state.activeDanmaku.size===0&&!x.h.r.state.overlayRoot,'renderer actually cleaned');});
 await run('N02_finalizer',async()=>{const x=await setup();await populate(x);check(x.auditChecks.some(a=>a.active>0),'actual audit finalizer entered');check(x.auditChecks.every(a=>!a.receipt),'no receipt during real finalizer');check((await close(x)).state==='CLOSED','later settled closure');});
 await run('N03_unknown_scope',async()=>{const x=await setup();const bad=createFullL1({owner:x.owner,ownerPort:x.port,scopeView:x.scope,scopeBinding:{...x.scopeBinding},document:x.h.f.document,route:x.route,renderer:x.h.renderer,rendererEpoch:x.h.bridge.rendererEpoch,closeBridge:()=>x.h.bridge.retire(),rendererState:x.renderDeps.state,queue:()=>[]});check(bad===null,'copied scope binding cannot impersonate actual Owner binding');});
 await run('N04_delayed_callback',async()=>{const x=await setup();await populate(x);const jobs=[...x.h.timers.values()];check(jobs.length>0,'actual scheduled continuation callback captured');await close(x);const before=x.h.requests.length;for(const j of jobs)j.callback();await x.h.flush();check(x.h.requests.length===before,'cancelled old callback cannot dispatch');check(x.owner.status().phase==='TERMINAL','no resurrection');});
 await run('N05_cross_epoch_cleanup',async()=>{const x=await setup();await populate(x);const rf=require('../../test/fixtures/acquisition-harness').load('renderer-lifecycle-seam.test.js',['fixture','settle']);
   const b=rf.fixture();check(b.render().status==='rendered','companion renderer populated without acquisition rights');const root=b.state.overlayRoot,entries=[...b.state.activeDanmaku],gen=b.state.rendererGeneration;
   await close(x);x.h.renderer.cleanupOverlay();await x.h.flush();check(b.state.overlayRoot===root&&root.isConnected&&b.state.rendererGeneration===gen,'late A cleanup cannot clear companion capsule');check([...b.state.activeDanmaku][0]?.[1]===entries[0][1],'B renderer record unchanged');b.renderer.cleanupOverlay();await rf.settle();});
 await run('N06_animation_pending',async()=>{const x=await setup({animationMode:'never'});await populate(x);x.gate.begin();await x.h.flush();check(!x.gate.receipt(),'cancel request is not native settlement');check(x.gate.inspect().reason==='NATIVE_SETTLEMENT_PENDING','native promise remains accounted');x.h.r.animations[0].resolve();await x.h.flush();check((await close(x)).state==='CLOSED','actual settlement allows closure');});
 await run('N07_duplicate_reentrant',async()=>{const x=await setup();await populate(x);const a=x.h.r.animations[0],original=a.cancel.bind(a);let calls=0;a.cancel=()=>{calls++;x.gate.begin();original();};
   await close(x);const r=x.gate.receipt();check(!!r&&x.gate.begin()&&x.gate.receipt()===r,'duplicate exit returns same opaque receipt');check(calls===1,'reentrant exit does not repeat native cancel');check(x.gate.recognize(Object.freeze({}))===null,'forged receipt denied');});
 await run('N08_unknown_cleanup',async()=>{const x=await setup();await populate(x);x.h.r.setRemoveFailure(true);x.gate.begin();await x.h.flush();check(x.gate.receipt()===null,'actual cleanup failure denies receipt');check(x.gate.inspect().state==='UNKNOWN_DENY','unknown terminal state');x.h.r.setRemoveFailure(false);check(x.gate.receipt()===null,'failure does not regain credit');});
 console.log(JSON.stringify({results,witnesses,observations,counts:{tests:results.length,passed:results.filter(x=>x.status==='PASS').length,assertions:witnesses.length,unique:new Set(witnesses.map(x=>x.id)).size},limits:['Browser/DOM/Animation/transport are controlled fixture doubles','DEV virtual Owner presentation-root and Content evidence wiring differ from Product; no Product disk edits','companion renderer is a capsule isolation test, not an authorized B Owner','no B authority']}));
 process.exitCode=results.every(x=>x.status==='PASS')?0:1;
})();
