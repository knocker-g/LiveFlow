'use strict';
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {compose,moduleLocation}=require('./compose.cjs');
if(process.argv.length!==3)throw Error('Usage: node port-wake.cjs <fixed-D21-directory>');
const {bundles}=compose(process.argv[2]);
function swap(source,name,update){
 const {start,end}=moduleLocation(source,name);
 return source.slice(0,start)+update(source.slice(start,end))+source.slice(end);
}
function runtime(){
 let code=bundles.content;
 const entry='load("src/production-entry.js");';
 assert.equal(code.split(entry).length,2);
 code=code.replace(entry,"globalThis.subject={connect:load('src/dev-b-authority.js').connectDataChannel,accounting:load('src/dev-d-accounting.js').createAccounting};");
 code=swap(code,'dev-d-accounting',source=>source.replace('{transport,wake,','{transport,wake,reserveReplay,'));
 const env={URL,AbortController,queueMicrotask,console:{log(){},warn(){},error(){}}};
 vm.runInNewContext(code,env);
 return env.subject;
}
function pair(){
 const message=[], disconnected=[];
 const port={onMessage:{addListener:f=>message.push(f),removeListener(){}},
  onDisconnect:{addListener:f=>disconnected.push(f),removeListener(){}},postMessage(){},
  disconnect(){}};
 return {port,send:packet=>message.forEach(f=>f(packet)),peerClose:()=>disconnected.forEach(f=>f())};
}
function handlers(){
 const code=bundles.content;
 const {start,end}=moduleLocation(code,'dev-d-client');
 const client=code.slice(start,end);
 const find=client.match(/if\(kind==='READ'&&current\?\.mode==='replay'&&current\.ownerChannel===candidate&&\s*!current\.readChannel&&channel===candidate&&!candidate\.closed\)current\.accounting\.noteReadBudgetWake\(\);/);
 const next=client.match(/next\.onWake\((kind=>\{if\(kind==='READ'.*?\})\);/);
 assert.ok(find&&next);
 return {
  original:new Function('current','candidate','channel','wake','return kind=>{'+find[0]+'wake();}'),
  replacement:new Function('current','record','next','wake','return '+next[1])
 };
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
 const {connect,accounting}=runtime();
 const original=pair(), replacement=pair(), realmDoc={};
 const open=(side,readOnly)=>{const wait=connect({runtime:{connect:()=>side.port}},realmDoc,()=>{},readOnly);
  side.send({kind:'D_ROUTE',route:{tabId:1,frameId:0,documentId:'b'.repeat(32)}});return wait;};
 const ownerChannel=await open(original,false), next=await open(replacement,true);
 const h=handlers(), time={now:0}, calls=[];
 const monitored=accounting({store:{},now:()=>time.now});
 const record={mode:'replay',ownerChannel,readChannel:null,accounting:monitored};
 const wake=()=>{void monitored.wake();};
 ownerChannel.onWake(h.original(record,ownerChannel,ownerChannel,wake));
 next.onWake(h.replacement(record,record,next,wake));
 const results={};
 async function trial(name,deliver,expected,firstResult='NO_DEBIT',secondResult='COMMITTED',condition='ready'){
  let respond,resolved=null, claims=0,paused=false,stillCurrent=true;
  const retirement={register:()=>true,retired:()=>false,noteClaim(){},cadence:()=>({}),
   pauseWait:()=>paused,rejectPausedReservation(){},confirm(){}};
  const store={claim(){
   calls.push({name,time:time.now});return ++claims===1?new Promise(ok=>respond=ok):Promise.resolve(secondResult);
  }};
  time.now=0;
  const row=monitored.reserveReplay(store,name,1,()=>stillCurrent,()=>!paused,retirement,()=>stillCurrent);
  row.then(value=>resolved=value);
  assert.equal(claims,1);
  time.now=15;
  for(let i=0;i<4;i++)deliver();
  await flush();assert.equal(claims,1);
  paused=condition==='paused';
  stillCurrent=condition!=='seek'&&condition!=='navigation';
  time.now=20;respond(firstResult);
  await flush();
  assert.equal(claims,expected);
  results[name]={claimCount:claims,resolution:resolved,elapsed:calls.filter(x=>x.name===name).map(x=>x.time)};
  return {row,stop(){paused=false;stillCurrent=false;wake();}};
 }
 const signal={kind:'D_BUDGET_WAKE',budget:'READ'};
 await (await trial('original',()=>original.send(signal),2)).row;
 record.readChannel=next;
 await (await trial('replacement',()=>replacement.send(signal),2)).row;
 // A late original pulse can still schedule the normal Client wake, but cannot latch the new row.
 const old=await trial('stale_original',()=>original.send(signal),1);
 time.now=1020;wake();await old.row;
 await trial('true_unknown',()=>replacement.send(signal),1,'UNKNOWN_DENY');
 for(const condition of ['paused','seek','navigation']){
  const stop=await trial(condition,()=>replacement.send(signal),1,'NO_DEBIT','COMMITTED',condition);
  stop.stop();
  await stop.row;
 }
 // A blocked Peer may produce one extra private CLAIM per distinct waiting row.
 const held=await trial('peer_still_active',()=>replacement.send(signal),2,'NO_DEBIT','NO_DEBIT');
 assert.equal(results.peer_still_active.resolution,null);
 held.stop();await held.row;
 assert.deepEqual(results.original.elapsed,[0,20]);assert.deepEqual(results.replacement.elapsed,[0,20]);
 assert.equal(results.true_unknown.resolution,false);
 assert.equal(results.stale_original.resolution,null);
 const localEvents=[],peerEvents=[];
 ownerChannel.onWake(kind=>localEvents.push(kind));
 next.onWake(kind=>peerEvents.push(kind));
 ownerChannel.close();
 replacement.peerClose();
 assert.deepEqual(localEvents,[]);
 assert.deepEqual(peerEvents,['DISCONNECTED']);
 process.stdout.write(JSON.stringify({scope:'Fixed D28-AB1 channel dispatch and Client callbacks; Worker delivery and accounting status are fixture inputs',results,claimCount:calls.length},null,2)+'\n');
})().catch(error=>{console.error(error);process.exitCode=1;});