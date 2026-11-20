'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const vm=require('node:vm'),Module=require('node:module'),path=require('node:path'),crypto=require('node:crypto');
const root='build/g15-green-product-candidate-20261110';
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const code={content:fs.readFileSync(root+'/dist/content.js','utf8'),worker:fs.readFileSync(root+'/dist/worker.js','utf8')};
assert.equal(hash(code.content),'1540f80fa4f0c292a1baa561e12a133830e1dab21eb118bfa3062c6049fb6aa0');
assert.equal(hash(code.worker),'2e221858d63fd252db86969b3f1596a7fe4b887a13ced07cb4c992e962254e1b');
const manifest=JSON.parse(fs.readFileSync(root+'/manifest.json'));
const observations=[];
function loader(graph,realm){
  const entry=graph==='content'?'src/production-entry.js':'src/worker-entry.js';
  const anchor='load('+JSON.stringify(entry)+');';
  assert.equal(code[graph].split(anchor).length,2);
  // Offline private loader return only. No factory or Product guard rewritten.
  return vm.runInNewContext(code[graph].replace(anchor,'return {load,cache};'),realm);
}
function setup({top=false,staleSender=false}={}){
  let hooks;
  const file=path.resolve('test/fixtures/production-integration.js'),mod=new Module(file,module);
  mod.filename=file;mod.paths=Module._nodeModulePaths(path.dirname(file));const ordinary=mod.require.bind(mod);
  const sourceBridge=require('../../src/production-content.js');
  // Existing fixture supplies deterministic native realm/ports/timers. Its unused
  // setup Bridge is never started and never elects an Owner. Capture UI hooks only.
  mod.require=n=>n==='../../src/production-content'?{createProductionBridge(config){
    const b=sourceBridge.createProductionBridge(config);return {...b,bind(h){hooks=h;b.bind(h);}};
  }}:ordinary(n);
  mod._compile(fs.readFileSync(file,'utf8'),file);
  const f=mod.exports.fixture(manifest,{mode:'live',install:false});
  const realm=f.realm;realm.document=f.f.document;realm.URL=URL;
  const listeners=new Map();realm.addEventListener=(n,fn)=>{if(!listeners.has(n))listeners.set(n,new Set());listeners.get(n).add(fn);};
  realm.removeEventListener=(n,fn)=>listeners.get(n)?.delete(fn);
  const count={bridges:0,starts:0,owners:0,ownerCalls:0,routes:0,extracts:0,mockInjection:0,batches:0,batchItems:0,bars:0,mainExecuted:0};
  let active,owner,lastOwnerConfig;const events=[];
  const l=loader('content',realm),w=loader('worker',realm);
  const actualOwner=l.load('src/acquisition-owner.js');
  l.cache['src/acquisition-owner.js'].exports={...actualOwner,createLiveAcquisitionOwner(config){
    count.ownerCalls++;lastOwnerConfig=config;const value=actualOwner.createLiveAcquisitionOwner(config);
    if(value){count.owners++;owner=value;}return value;
  }};
  const ui=l.load('src/youtube-chat.js');
  const raw=fs.readFileSync('src/youtube-chat.js','utf8');
  assert.ok(code.content.includes(JSON.stringify('src/youtube-chat.js')+':function(module,exports,require){\n'+raw+'\n}'));
  const names=['resetPageState','requestInitialContinuation','detectPage','handleNavigation','handleNavigationStart'];
  const functions=names.map(n=>{const v=raw.match(new RegExp('^    function '+n+'\\(\\) \\{[\\s\\S]*?^    \\}','m'))?.[0];assert.ok(v,n);return v;}).join('\n');
  l.cache['src/youtube-chat.js'].exports={...ui,startContent({createBridge}){
    count.bridges++;const b=createBridge();
    active={...b,start(){count.starts++;return b.start();}};
    active.bind({...hooks,onBatch(batch){count.batches++;count.batchItems+=batch.length;}});
    // Exact complete original UI lifecycle functions; non-authorizing UI effects
    // are inert/count-only. This is not a full renderer/DOM-paint integration.
    const handlers=new Function('privateBridge','window','attachManagementBar','evaluateNativeChatVisibility',
      'cleanupManagementBar','cleanupOverlay','createLivePresentationAccounting','setReadIndicatorState',
      `const cutover=true;let persistentSettingsReady=true,currentPageKey='',currentMessages=[],internalApiContext=null,
       chatAvailable=false,readRequestedRevision=-1,currentChatMode='unknown',livePresentationResumeGateActive=false,livePresentationAccounting={};
       const isYouTubeWatchPage=()=>/\\/(watch|live)(?:[/?]|$)/.test(window.location.href);const logInfo=()=>{};
       ${functions}\nreturn {detectPage,handleNavigation,handleNavigationStart};`)(active,realm,()=>count.bars++,()=>{},()=>{},()=>{},()=>({}),()=>{});
    realm.addEventListener('yt-navigate-start',handlers.handleNavigationStart);
    realm.addEventListener('yt-navigate-finish',handlers.detectPage);
    realm.addEventListener('yt-page-data-updated',handlers.handleNavigation);
    // Original UI initialization tests CURRENT Watch URL, not the setup's TOP flag.
    if(realm.location.pathname==='/watch')handlers.detectPage();
  }};
  const native=l.load('src/native-facts.js'),realNative=native.createNativeFactsAdapter;
  const nativeOutcomes=[];
  // Capture returned readFacts results without invoking a second read or changing
  // its result/brand; adapter object identity MUST remain the actual one.
  l.cache['src/native-facts.js'].exports={...native,createNativeFactsAdapter(config){const a=realNative(config);nativeOutcomes.push(a);return a;}};
  const workerPost=f.workerPort.postMessage;
  f.workerPort.postMessage=v=>{if(v.kind==='ROUTE')count.routes++;return workerPost(v);};
  const clientPost=f.clientPort.postMessage;
  f.clientPort.postMessage=v=>{if(v.kind==='EXTRACT_V2')count.extracts++;return clientPost(v);};
  f.api.scripting.executeScript=async args=>{
    count.mockInjection++;assert.equal(args.world,'MAIN');
    assert.equal(args.target.documentIds[0],f.f.options.route.documentId);
    // No args.func invocation: pure response fixture at original host boundary.
    return [{frameId:0,documentId:f.f.options.route.documentId,result:{status:'OK',source:'C1',
      targetId:'target',mode:'live',continuation:'initial',context:{client:{hl:'en'}}}}];
  };
  w.load('src/production-worker.js').installWorker(f.api);
  const production=l.load('src/production-content.js');
  function url(target,updateSender=true){const value=target==='TOP'?'https://www.youtube.com/':'https://www.youtube.com/watch?v='+target;
    f.f.value(f.f.document).url=value;realm.location=new URL(value);if(updateSender)f.workerPort.sender.url=value;
    f.f.value(f.f.child).url='https://www.youtube.com/live_chat?v='+(target==='TOP'?'target':target);
  }
  url(top?'TOP':'target');
  if(staleSender)f.workerPort.sender.url='https://www.youtube.com/';
  function emit(n){for(const fn of [...(listeners.get(n)||[])])fn({});}
  async function settle(){await f.flush();f.fire();await f.flush();}
  function record(stage){const s=owner?.status();const row={stage,...count,ports:f.connections,readStarts:f.requests.length,
    ownerPhase:s?.phase||'NONE',permit:s?.permit||'NONE',bootstrap:s?.bootstrap||'NONE',reason:s?.reason||'NONE',
    documentRetained:realm.document===f.f.document};events.push(row);return row;}
  return {f,production,actualOwner,realm,count,url,emit,settle,record,events,nativeOutcomes,
    get active(){return active;},get owner(){return owner;},
    claimAgain(){return actualOwner.createLiveAcquisitionOwner(lastOwnerConfig);},
    install(){return production.startProduction(realm);},close(){active?.retire();}};
}
test('CASE1 pristine TOP first Watch through actual compiled original admission',async()=>{
  const h=setup({top:true});assert.equal(h.install(),false);await h.settle();
  const top=h.record('CASE1_TOP');assert.equal(top.bridges,0);assert.equal(top.ports,0);assert.equal(top.owners,0);
  h.url('target');h.emit('yt-navigate-finish');await h.settle();
  const a=h.record('CASE1_FIRST_A');assert.equal(a.bridges,1);assert.equal(a.ports,1);assert.equal(a.routes,1);
  assert.equal(a.owners,1);assert.equal(a.permit,'CONSUMED');assert.equal(a.bootstrap,'ACCEPTED');assert.equal(a.readStarts,1);
  await h.f.answer(0,h.f.livePayload());const batch=h.record('CASE1_BATCH');assert.equal(batch.batchItems,1);
  assert.equal(h.claimAgain(),null);assert.equal(h.install(),false);h.close();observations.push(...h.events);
});
test('CASE2 acquired A TOP B retains original compiled Bridge and denies successor',async()=>{
  const h=setup();assert.equal(h.install(),true);await h.settle();
  assert.equal(h.record('CASE2_A').readStarts,1);
  await h.f.answer(0,h.f.livePayload());const initial=h.record('CASE2_A_BATCH');assert.equal(initial.batchItems,1);
  h.url('TOP',false);h.emit('yt-navigate-start');h.emit('yt-navigate-finish');await h.settle();h.record('CASE2_TOP');
  h.url('other',false);h.emit('yt-navigate-start');h.emit('yt-navigate-finish');h.emit('yt-page-data-updated');await h.settle();
  const b=h.record('CASE2_B');assert.equal(b.bridges,1);assert.equal(b.ports,1);assert.equal(b.routes,1);
  assert.equal(b.owners,1);assert.equal(b.ownerCalls,1);assert.equal(b.extracts,1);assert.equal(b.readStarts,1);
  assert.equal(b.ownerPhase,'TERMINAL');assert.equal(b.batchItems,initial.batchItems);assert.ok(b.bars>initial.bars);
  assert.equal(h.claimAgain(),null);assert.equal(h.install(),false);h.close();observations.push(...h.events);
});
test('late A body cannot commit batch or admit B after same Document departure',async()=>{
  const h=setup();h.install();await h.settle();assert.equal(h.f.requests.length,1);
  h.url('TOP',false);h.emit('yt-navigate-start');h.url('other',false);h.emit('yt-navigate-finish');await h.settle();
  await h.f.answer(0,h.f.livePayload());const row=h.record('LATE_A_RESPONSE_AFTER_B');
  assert.equal(row.batchItems,0);assert.equal(row.readStarts,1);assert.equal(row.owners,1);assert.equal(row.routes,1);
  assert.equal(row.ownerPhase,'TERMINAL');h.close();observations.push(...h.events);
});
test('control pristine first entry with stale TOP sender is a distinct ROUTE rejection',async()=>{
  const h=setup({top:true});h.install();h.url('target',false);h.f.workerPort.sender.url='https://www.youtube.com/';
  h.emit('yt-navigate-finish');await h.settle();const row=h.record('FIRST_PORT_TARGET_INVALID_CONTROL');
  assert.equal(row.ports,1);assert.equal(row.routes,0);assert.equal(row.owners,0);assert.equal(row.readStarts,0);
  assert.ok(h.f.disconnected);h.close();observations.push(...h.events);
});
test.after(()=>fs.writeFileSync('dev/g15-compiled-spa-lifecycle-discriminator/observations-v2.json',
  JSON.stringify({kind:'OFFLINE_COMPILED_WITH_UI_AND_HOST_DOUBLES',mainExecuted:false,network:false,observations},null,2)+'\n',{flag:'wx'}));
