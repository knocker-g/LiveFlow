'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),Module=require('node:module');
const original=require('../g15-candidate-a-l1-closure-v1/global-spent.cjs');
const file=path.join(__dirname,'diagnostic.cjs');let source=fs.readFileSync(file,'utf8');
if(process.argv.includes('--red-real-db'))source=source.replace('return nativeIDB.open(DIAG_DB,version);','return nativeIDB.open(ENGINE_DB,version);');
const m=new Module(file,module);m.filename=file;m._compile(source,file);const {installDiagnostic,DIAG_DB,ENGINE_DB,CHANNEL}=m.exports;
const rows=[],witnesses=[];let id,n;
function check(v,label){witnesses.push({id:id+':'+(++n),label,passed:!!v});assert.ok(v,label);}
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
function gates(idb){const c={},r={},identity={testOnly:true};return {c,r,engine:original.createGlobalSpent({indexedDB:idb,validateQualifiedB:(x,i)=>x===c&&i===identity,recognizeFullL1:x=>x===r?{identity}:null})};}
function scripted(row={version:1,state:'READY'},durability='strict'){
 const opens=[],txs=[],writes=[];const db={version:1,objectStoreNames:{contains:n=>n==='global'},close(){},
   transaction(store,mode,options){const get={result:row},tx={durability,aborted:false,objectStore:()=>({get:()=>get,put:(v,k)=>writes.push({v,k})}),abort(){this.aborted=true;this.onabort?.();}};
     txs.push({store,mode,options,get,tx});return tx;}};
 return {opens,txs,writes,idb:{open(name,version){const q={};opens.push({name,version,q});return q;}},open(){const q=opens.at(-1).q;q.result=db;q.onsuccess();},get(){txs.at(-1).get.onsuccess();},complete(){txs.at(-1).tx.oncomplete();},abort(){txs.at(-1).tx.onabort();}};
}
function host(native,engine=original.createGlobalSpent){const listeners={},timers=new Map();let next=0;
 const api={runtime:{id:'a'.repeat(32),getURL:p=>'chrome-extension://'+'a'.repeat(32)+'/'+p,onMessage:{addListener:f=>listeners.message=f},onInstalled:{addListener:f=>listeners.install=f}}};
 const env={crypto:{randomUUID:()=> 'test-incarnation'},setTimeout(f,ms){const k=++next;timers.set(k,{f,ms});return k;},clearTimeout:k=>timers.delete(k)};
 const installed=installDiagnostic(api,native,engine,env),sender={id:api.runtime.id,url:api.runtime.getURL('diagnostic.html'),origin:'chrome-extension://'+api.runtime.id,frameId:0,documentId:'test-document-1'};
 let seq=0;function send(kind,override={}){let accepted;const promise=new Promise(resolve=>{accepted=listeners.message({channel:CHANNEL,kind,request:seq++},{...sender,...override},resolve);});return{accepted,promise};}
 return{api,listeners,timers,installed,sender,send};
}
async function run(name,f){id=name;n=0;try{await f();rows.push({id,status:'PASS'});}catch(e){rows.push({id,status:'FAIL',error:e.message});}}
(async()=>{
 await run('D01_name_only_isolation',async()=>{const calls=[];const h=host({open(name,version){calls.push({name,version});throw Error('CONTROLLED');}});h.listeners.install({reason:'install'});await flush();
   check(calls.length===1,'one install provisioning open');check(calls[0].name===DIAG_DB&&calls[0].name!==ENGINE_DB,'actual engine maps only to diagnostic DB');check(calls[0].version===1,'schema version unchanged');});
 await run('D02_commit_not_request_success',async()=>{const s=scripted(),g=gates(s.idb);let done=false;const p=g.engine.claim(g.c,g.r).then(r=>{done=true;return r;});s.open();await flush();s.get();await flush();
   check(!done,'get/put request success is not commit');check(s.writes.length===1&&s.writes[0].k==='B_ONCE','actual fixed global key');check(s.txs[0].options.durability==='strict','strict requested');s.complete();check((await p).status==='SPENT','only transaction complete yields SPENT');});
 await run('D03_abort_unknown_no_retry',async()=>{const s=scripted(),g=gates(s.idb),p=g.engine.claim(g.c,g.r);s.open();await flush();s.get();s.abort();check((await p).status==='UNKNOWN_DENY','interrupted commit unknown');check((await g.engine.claim(g.c,g.r)).status==='DENY','same instance cannot retry');check(s.opens.length===1,'no retry open');});
 await run('D04_duplicate_spent',async()=>{const s=scripted({version:1,state:'SPENT'}),g=gates(s.idb),p=g.engine.claim(g.c,g.r);s.open();await flush();s.get();s.complete();check((await p).status==='DENY','spent record denied by actual implementation');check(s.writes.length===0,'no reset or refund write');});
 await run('D05_strict_unavailable',async()=>{const s=scripted(undefined,'relaxed'),g=gates(s.idb),p=g.engine.claim(g.c,g.r);s.open();await flush();check((await p).status==='UNKNOWN_DENY','non-strict native transaction denied');check(s.writes.length===0,'no relaxed write');});
 await run('D06_sender_validation',async()=>{let opens=0;const h=host({open(){opens++;throw Error('CONTROLLED');}});
   check(!h.send('CLAIM',{url:'https://www.youtube.com/watch?v=fake'}).accepted,'Content/page sender denied');check(!h.send('CLAIM',{id:'b'.repeat(32)}).accepted,'foreign extension denied');check(!h.send('CLAIM',{frameId:1}).accepted,'subframe denied');check(!h.send('CLAIM',{origin:'https://www.youtube.com'}).accepted,'wrong origin denied');check(opens===0,'rejected messages cause no storage call');});
 await run('D07_unavailable_control_no_native_calls',async()=>{let opens=0;const h=host({open(){opens++;throw Error('MUST_NOT_CALL');}}),r=await h.send('UNAVAILABLE').promise;
   check(r.status==='UNKNOWN_DENY'&&r.controlPassed===true,'actual missing-storage implementation denies');check(opens===0,'unavailable action cannot consume diagnostic or real record');check(r.B_EFFECTS===0&&r.storageTestOnly,'no usable B ticket in response');});
 await run('D08_install_only_no_rearm',async()=>{let opens=0;const h=host({open(){opens++;throw Error('CONTROLLED');}});h.listeners.install({reason:'update'});await flush();check(opens===0,'update cannot provision');check(!h.send('RESET').accepted,'reset action absent');});
 await run('D09_two_document_barrier_routing',async()=>{let row='READY',claims=0;const names=[];
   const idb={open(name){names.push(name);const q={};queueMicrotask(()=>{q.result={version:1,objectStoreNames:{contains:()=>true},close(){},transaction(){const tx={objectStore:()=>({get(){const g={};queueMicrotask(()=>{g.result={version:1,state:row};g.onsuccess();queueMicrotask(()=>tx.oncomplete());});return g;}})};return tx;}};q.onsuccess();});return q;}};
   const scriptedEngine=()=>({claim:async()=>{claims++;if(claims===1){row='SPENT';return{status:'SPENT'};}return{status:'DENY'};},provisionFromBrowserInstall:async()=> 'NO_REARM'});
   const h=host(idb,scriptedEngine),one=h.send('RACE_JOIN'),two=h.send('RACE_JOIN',{documentId:'test-document-2'});const [a,b]=await Promise.all([one.promise,two.promise]);
   check(claims===2,'two independent claim instances reach storage branch');check(a.race==='ONE_WINNER'&&b.committed===1,'barrier/report routing with scripted outcomes only');check(names.every(x=>x===DIAG_DB),'snapshot remains diagnostic DB');check((await h.send('RACE_JOIN',{documentId:'test-document-3'}).promise).status==='NOT_TESTED','race cannot auto-repeat');});
 await run('D10_timeout_no_automatic_probe',async()=>{let calls=0;const h=host(null,()=>({claim:()=>{calls++;return new Promise(()=>{});}}));const r=h.send('RACE_JOIN');const t=[...h.timers.values()].find(x=>x.ms===20000);t.f();
   check((await r.promise).status==='UNKNOWN_DENY','missing second participant denies');check(calls===0,'timeout never starts claim');});
 await run('D11_pending_ack_loss',async()=>{const h=host(null);check(h.listeners.message({channel:CHANNEL,kind:'UNAVAILABLE',request:1},h.sender,()=>{throw Error('ACK_LOST');})===true,'async callback registered');await flush();check(h.timers.size===0,'lost ACK does not retry or keep timer');});
 await run('D12_page_and_bundle_safety',async()=>{const page=fs.readFileSync(path.join(__dirname,'diagnostic.js'),'utf8'),worker=fs.readFileSync(file,'utf8');
   check(!/innerHTML|insertAdjacentHTML|eval\(|fetch\(|XMLHttpRequest|WebSocket|sendBeacon/.test(page+worker),'no injection/network API');check(page.includes("addEventListener('click'"),'manual UI actions only');check(!/setInterval|location\.search|postMessage/.test(page+worker),'no poll or page bridge');check(worker.includes('if(events.length>32)events.shift()'),'bounded event retention');});
 await run('D13_unknown_circuit',async()=>{let calls=0;const h=host(null,()=>({claim:async()=>{calls++;return{status:'UNKNOWN_DENY'};}}));
   check((await h.send('CLAIM').promise).status==='UNKNOWN_DENY','uncertain storage denies');check((await h.send('CLAIM').promise).reason==='PREVIOUS_OUTCOME_UNKNOWN_NO_RETRY','another page/request cannot retry in same incarnation');check(calls===1,'no second engine attempt');});
 console.log(JSON.stringify({mode:process.argv.includes('--red-real-db')?'deliberate-red':'green',cases:rows,witnesses,counts:{tests:rows.length,passed:rows.filter(r=>r.status==='PASS').length,assertions:witnesses.length,unique:new Set(witnesses.map(w=>w.id)).size},hostProof:'NOT_RUN',limits:['controlled request-event ordering only; no native IndexedDB','D09 engine outcomes scripted: routing test, not atomicity proof','no Browser/Chrome/network executed']}));process.exitCode=rows.every(r=>r.status==='PASS')?0:1;
})();
