'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const file=path.join(__dirname,'host-shell-fixture.cjs');
const adapted=new Module(file,module);
adapted.filename=file;adapted.paths=module.paths;
const fallback=Module.createRequire(file);
adapted.require=id=>id==='./reader.cjs'&&!process.argv.includes('--red')?require('./d4-reader.cjs'):fallback(id);
adapted._compile(fs.readFileSync(file,'utf8'),file);
const {shell}=adapted.exports;
const cases=[];
const test=(name,run)=>cases.push({name,run});
async function setup(options={}){
 const events=[];
 const t=await shell({b2:true,diagnostics:true,consoleFor:realm=>Object.fromEntries(
  ['info','warn','error','log'].map(level=>[level,(...args)=>{if(args[0]==='LF_D1')events.push([realm,...args]);}])),...options});
 return {...t,events};
}
function event(t,realm,stage,result,reason){
 const e=t.events.find(x=>x[2]===realm&&x[3]===stage&&x[4]===result&&x[5]===reason);
 assert.ok(e,[realm,stage,result,reason].join(' '));return e;
}
function ready(t){t.h.f.value(t.h.r.player).classes.delete('ad-showing');t.h.f.value(t.h.r.video).readyState=4;t.emit('canplay');}
async function answer(t,index){await t.h.answer(index,t.h.livePayload('fixture-private-token'));await t.flush();}
test('WAIT and READY, both Port ends, UI, animation, ON/OFF parity',async()=>{
 async function run(diagnostics){
  const t=await setup({diagnostics,initialAd:true});
  assert.equal(t.h.requests.length,0);
  t.h.f.value(t.h.r.player).classes.delete('ad-showing');t.emit('canplay');await t.flush();
  ready(t);await t.flush();await answer(t,0);
  assert.ok(t.captures[0].devMeta().renderer.devState().activeDanmaku.size>0);
  if(diagnostics){
   for(const reason of ['AD_WAIT','MEDIA_NOT_READY'])event(t,'CONTENT','SOURCE_READY','WAIT_EXPECTED',reason);
   event(t,'CONTENT','SOURCE_READY','PASS','MEDIA_READY');
   const sent=event(t,'CONTENT','D_DATA','PASS','DATA_SENT');
   const received=event(t,'CONTENT','D_RESULT','PASS','RESULT_VALID');
   assert.equal(sent[6],received[6]);
   assert.equal(typeof sent[6],'number');
   event(t,'WORKER','D_DATA','STARTED','DATA_RECEIVED');
   event(t,'WORKER','DATA_STORE','PASS','DATA_COMMITTED');
   event(t,'WORKER','MAIN_EXTRACT','STARTED','EXTRACT_REQUESTED');
   event(t,'WORKER','D_RESULT','PASS','RESULT_SENT');
   event(t,'CONTENT','READ_BEGIN','PASS','BEGIN_COMMITTED');
   event(t,'CONTENT','UI','STARTED','SHELL_START');
   event(t,'CONTENT','BAR','WAIT_EXPECTED','BAR_PLACEMENT_UNAVAILABLE');
   event(t,'CONTENT','ANIMATION','STARTED','ANIMATE_REQUESTED');
   assert.ok(t.events.every(x=>x.length===8&&x[0]===x[2]&&x[7]==='CROSS_CONTEXT_UNKNOWN'));
   assert.doesNotMatch(JSON.stringify(t.events),/fixture-private-token|https:|documentId|visitorData|hello/);
  }else assert.equal(t.events.length,0);
  return JSON.stringify({request:t.h.requests.map(r=>[r.url,r.init.body,r.init.credentials]),
   rows:t.accountingRows(),receipt:t.client.measurementReceipt(),injections:t.h.injections.length});
 }
 assert.ok(await run(true)===await run(false),'diagnostics effect parity');
});
test('Watch and Player not mounted: no D_DATA or UI',async()=>{
 for(const kind of ['watch','player']){
  const t=await setup({configure({h}){const node=kind==='watch'?h.f.document:h.f.watch;
   h.f.value(node).queries[kind==='watch'?'ytd-watch-flexy':'#movie_player, .html5-video-player']=[];}});
  event(t,'CONTENT','SOURCE_READY','WAIT_EXPECTED',kind==='watch'?'WATCH_NOT_MOUNTED':'PLAYER_NOT_MOUNTED');
  event(t,'CONTENT','D_DATA','WAIT_EXPECTED','BEFORE_DATA_NOT_READY');
  event(t,'CONTENT','UI','WAIT_EXPECTED','SOURCE_NOT_ESTABLISHED');
  assert.equal(t.h.injections.length+t.h.requests.length+t.captures.length,0);
 }
});
test('IDB failure preserves pre-injection loss',async()=>{
 const t=await setup({configure({indexedDB}){indexedDB.failNext();}});
 event(t,'WORKER','DATA_STORE','ERROR_UNEXPECTED','STORE_TRANSACTION_FAILED');
 event(t,'CONTENT','D_RESULT','UNKNOWN','RESULT_NULL');
 assert.equal(t.h.injections.length+t.h.requests.length,0);
});
test('MAIN and D_RESULT failures preserve concrete reasons',async()=>{
 for(const scenario of ['injection','schema','route']){
  const t=await setup({configure({h}){const original=h.api.scripting.executeScript;
   if(scenario==='injection')h.api.scripting.executeScript=async()=>{throw Error('SECRET_EXCEPTION');};
   if(scenario==='schema')h.api.scripting.executeScript=async args=>{const x=await original(args);x[0].result={bad:'SECRET_BODY'};return x;};
   if(scenario==='route'){const send=h.workerPort.postMessage;h.workerPort.postMessage=function(packet){
    if(packet.kind==='D_RESULT')packet={...packet,route:{...packet.route,tabId:8}};
    return send.call(this,packet);
   };}
  }});
  if(scenario==='route')event(t,'CONTENT','D_RESULT','DENIED_POLICY','RESULT_ROUTE_MISMATCH');
  else event(t,'WORKER','MAIN_EXTRACT',scenario==='injection'?'ERROR_UNEXPECTED':'DENIED_POLICY',
   scenario==='injection'?'INJECTION_FAILED':'RESULT_INVALID');
  event(t,'CONTENT','SOURCE_ESTABLISH','DENIED_POLICY','DATA_UNUSABLE');
  t.emit('yt-page-data-updated');await t.flush();
  event(t,'CONTENT','D_DATA','DENIED_POLICY','ATTEMPT_ALREADY_USED');
  assert.doesNotMatch(JSON.stringify(t.events),/SECRET/);
  assert.equal(t.h.requests.length,0);
 }
});
test('explicit Replay mode is denied, not treated as a wait',async()=>{
 const t=await setup({configure({h}){const original=h.api.scripting.executeScript;
  h.api.scripting.executeScript=async args=>{const x=await original(args);x[0].result.mode='replay';return x;};}});
 event(t,'WORKER','MAIN_EXTRACT','PASS','EXTRACT_VALID');
 event(t,'CONTENT','SOURCE_ESTABLISH','DENIED_POLICY','MODE_NOT_LIVE');
 assert.equal(t.h.requests.length,0);
});
test('Live SPA has distinct local DATA ordinals with old attempt dedup',async()=>{
 const t=await setup();await answer(t,0);
 t.show(null);t.emit('yt-navigate-start');await t.flush();
 t.show('BBBBBBBBBBB');t.emit('yt-navigate-finish');await t.flush();
 t.h.advanceClock(1000);await t.flush();
 const sent=t.events.filter(x=>x[2]==='CONTENT'&&x[3]==='D_DATA'&&x[5]==='DATA_SENT');
 assert.equal(sent.length,2);assert.ok(sent[1][6]>sent[0][6]);
 assert.equal(t.h.requests.length,2);
});
test('READ post-BEGIN UNKNOWN retains spent and does not resend',async()=>{
 const t=await setup();
 t.h.requests[0].resolve(new Response(new Uint8Array(1048577)));await t.flush();
 t.h.advanceClock(1000);await t.flush();
 event(t,'CONTENT','READ_BEGIN','PASS','BEGIN_COMMITTED');
 event(t,'WORKER','READ_SETTLEMENT','UNKNOWN','POST_BEGIN_UNKNOWN');
 assert.equal(t.h.requests.length,1);
 assert.equal(t.accountingRows().find(r=>r.kind==='READ')?.stage,'UNKNOWN');
});
(async()=>{let failed=0;for(const {name,run} of cases){try{await run();console.log(JSON.stringify({name,pass:true}));}
 catch(error){failed++;console.log(JSON.stringify({name,pass:false,reason:error.message}));}}
 console.log(JSON.stringify({cases:cases.length,failed}));process.exitCode=failed?1:0;})();
