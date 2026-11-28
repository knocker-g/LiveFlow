'use strict';
// Isolated DEV admission domain. Never imports/recognizes Native admission samples.
// Sender transport and DATA receipts are separate from PAGE_OBSERVED video semantics.
const {captureNativeAccess}=require('../../../src/native-facts.js');
const {validateEnvelope}=require('../../../src/bootstrap-contract.js');
const {createBootstrapCourier}=require('../../../src/bootstrap-coordinator.js');
// Same strict URL predicate as production-content.js:22; not an authority oracle.
function targetFromURL(raw){try{const u=new URL(raw);if(u.protocol!=='https:'||!['www.youtube.com','youtube.com'].includes(u.hostname)||u.port||u.username||u.password)return null;if(u.pathname==='/watch'){const v=u.searchParams.getAll('v');return v.length===1&&v[0]?v[0]:null;}const m=/^\/live\/([^/]+)$/.exec(u.pathname);return m?decodeURIComponent(m[1]):null;}catch{return null;}}
const candidates=new WeakMap(),tickets=new WeakMap(),samples=new WeakMap(),dataReceipts=new WeakMap();
const installedWorkers=new WeakSet(),contentChannels=new WeakMap();
let generation=0;
function inspectSender(sender,extensionId){
 try{const route={tabId:sender.tab.id,frameId:sender.frameId,documentId:sender.documentId};
  const u=new URL(sender.url);if(sender.id!==extensionId||route.frameId!==0||u.protocol!=='https:'||!['www.youtube.com','youtube.com'].includes(u.hostname)||u.port||u.username||u.password)return null;
  const c=validateEnvelope({version:1,operationId:'0'.repeat(32),route,result:{status:'ERROR',stage:'COORDINATOR',code:'PERMIT_DENIED'}});
  return c.valid?Object.freeze(c.value.route):null;
 }catch{return null;}
}
function observe(realm,route,snapshot){
 let reason='SOURCE_OBSERVATION_UNKNOWN';
 try{const n=captureNativeAccess(realm),d=realm.document,targetId=targetFromURL(n.url(d));if(!targetId)return {state:'NONWATCH'};
  function one(receiver,selector,top=false){
   const list=top?n.queryDocument(receiver,selector):n.query(receiver,selector);
   const count=n.length(list), isVideo=selector.startsWith('video');
   if(snapshot&&!isVideo){
    // Native queries synchronously enumerate descendants of the Document or its
    // just-selected Watch. Multiple matches are connected to this Document at query time.
    snapshot[top?'watch':'player']=count===0?'ZERO':count===1?'ONE':'MULTIPLE_SAME_DOCUMENT_CONNECTED';
   }
   if(count!==1){reason=top?'WATCH_NOT_UNIQUE':isVideo?'VIDEO_NOT_UNIQUE':'PLAYER_NOT_UNIQUE';throw Error('AMBIGUOUS');}
   return n.item(list,0);
  }
  const watch=one(d,'ytd-watch-flexy',true),player=one(watch,'#movie_player, .html5-video-player'),video=one(player,'video.html5-main-video, video');
  for(const [x,parent]of [[watch,d],[player,watch],[video,player]])if(n.connected(x)!==true||n.ownerDocument(x)!==d||!n.contains(parent,x)){reason='OWNERSHIP';throw Error('OWNERSHIP');}
  if(n.closest(player,'ytd-miniplayer')||n.closest(video,'ytd-miniplayer')){reason='MINIPLAYER';throw Error('MINIPLAYER');}
  const ad=n.hasClass(player,'ad-showing')||n.hasClass(player,'ad-interrupting'),ready=n.readyState(video)>=2&&!n.ended(video);
  const value={document:d,watch,player,video,targetId,route,native:n,visible:!n.hidden(d),ready,adActive:ad,seeking:n.seeking(video),paused:n.paused(video),position:n.position(video),rate:n.rate(video)};
  return {state:ad||!ready?'WAIT':'READY',value};
 }catch{return {state:'UNKNOWN',reason};}
}
function admit({realm,route,result,operationId,previous=null,coordinator=null,receipt=null}){
 const data=dataReceipts.get(result);if(!data||data.operationId!==operationId||!['tabId','frameId','documentId'].every(k=>data.route[k]===route[k]))return null;
 if(previous){const old=candidates.get(previous),proof=coordinator?.recognize(receipt);if(!old||old.live||proof?.identity?.document!==old.document||proof.identity.owner!==old.owner)return null;}
 const s=observe(realm,route);if(s.state!=='READY'||result?.status!=='OK'||result.targetId!==s.value.targetId||result.mode!=='live')return null;
 const c=Object.freeze({}),v={...s.value,realm,result:Object.freeze(result),operationId,epoch:++generation,live:true,owner:null,claimed:false};
 v.adapter=Object.freeze({readFacts(){const x=sample(c);return x;}});candidates.set(c,v);return c;
}
function current(c){const v=candidates.get(c);if(!v||!v.live||v.realm.document!==v.document)return false;const s=observe(v.realm,v.route);return ['READY','WAIT'].includes(s.state)&&['document','watch','player','video','targetId'].every(k=>s.value[k]===v[k]);}
function sample(c){const v=candidates.get(c);if(!v||!current(c))return null;const s=observe(v.realm,v.route);if(!['READY','WAIT'].includes(s.state))return null;const values={...s.value,mode:'live'};const facts=Object.fromEntries(Object.entries(values).filter(([k])=>!['native','route'].includes(k)).map(([k,value])=>[k,Object.freeze({state:'KNOWN',basis:k==='targetId'?'PAGE_OBSERVED':'ISOLATED_TOP_OBSERVATION',value})]));const x=Object.freeze({domain:'D_SECURE_UI_INDEPENDENT',facts:Object.freeze(facts)});samples.set(x,v.adapter);return x;}
function recognizeSample(adapter,x){return !!x&&samples.get(x)===adapter;}
function inspect(c){const v=candidates.get(c);return v&&current(c)?Object.freeze({document:v.document,route:v.route,targetId:v.targetId,mode:'live',operationId:v.operationId,adapter:v.adapter,epoch:v.epoch}):null;}
function mint(c){const v=candidates.get(c);if(!v||v.claimed||!current(c))return null;v.claimed=true;const t=Object.freeze({});tickets.set(t,{v,c,used:false});return t;}
function consume(t,config){const x=tickets.get(t);if(!x||x.used)return false;x.used=true;return current(x.c)&&config.document===x.v.document&&!config.nativeFacts&&['tabId','frameId','documentId'].every(k=>config.route?.[k]===x.v.route[k]);}
function ownerFacts(c,pending){const v=candidates.get(c),x=sample(c);if(!v||!x)throw Error('SOURCE_STALE');const f=Object.fromEntries(Object.entries(x.facts).map(([k,z])=>[k,z.value]));return {...f,lifecycle:v.epoch,revision:v.epoch,generation:v.epoch,currentTime:f.position,playbackRate:f.rate,owned:true,capability:true,clockCurrent:Number.isFinite(v.realm.performance.now()),schedulerPendingCount:pending()};}
function envelope(c,operationId){const v=candidates.get(c);if(!v||!current(c))return null;const {operationId:unused,...result}=v.result;return {version:1,operationId,route:v.route,result};}
function retire(c){const v=candidates.get(c);if(v)v.live=false;}
function bindOwner(c,owner){const v=candidates.get(c);if(!v||v.owner)return false;v.owner=owner;return true;}
function createDataOperation({api,channel,operationId,reserve,report=()=>{}}){
 const route=inspectSender(channel?.sender,api?.runtime?.id);if(!route||channel.name!=='lf-d-secure-data-v1'||!/^[a-f0-9]{32}$/.test(operationId))return null;
 let used=false,answer=null,sawEnvelope=false;
 const scope={};
 const privateChannel={sender:channel.sender,onDisconnect:channel.onDisconnect,postMessage(packet){sawEnvelope=true;const c=validateEnvelope(packet);
  if(!c.valid||packet.operationId!==operationId||!['tabId','frameId','documentId'].every(k=>packet.route[k]===route[k])){report('BOOTSTRAP','DENIED_POLICY','DATA_ROUTE_MISMATCH',scope);return;}
  if(packet.result.status!=='OK'){const {code}=c.value.result;report('BOOTSTRAP',code==='INJECTION_FAILED'||code==='EXTRACTION_EXCEPTION'?'ERROR_UNEXPECTED':'DENIED_POLICY',code,scope);return;}
  report('BOOTSTRAP','PASS','NONE',scope);answer=Object.freeze(c.value.result);dataReceipts.set(answer,{operationId,route});}};
 const courier=createBootstrapCourier({scripting:api.scripting,extensionId:api.runtime.id,channel:privateChannel,operationId,
  async consumePermit(){if(used)return false;used=true;try{const verdict=await reserve({kind:'DATA_ONLY',operationId,route});
   if(verdict!=='COMMITTED')report('ACCOUNTING',verdict==='UNKNOWN_DENY'?'UNKNOWN':'DENIED_POLICY',verdict,scope);
   return verdict==='COMMITTED';}catch{report('ACCOUNTING','ERROR_UNEXPECTED','DATA_RESERVE_EXCEPTION',scope);return false;}}});
 return Object.freeze({async run(){report('BOOTSTRAP','STARTED','NONE',scope);const outcome=await courier.dispatch();
  if(!sawEnvelope&&!answer)report('BOOTSTRAP','UNKNOWN',outcome.status,scope);return answer;},route});
}
function installDataWorker(api,reserve,accountingStore=null,wakeHost=null,report=()=>{}){
 if(installedWorkers.has(api))return false;installedWorkers.add(api);
 const ports=new Set();let wakeTimer=null,wakeAt=Infinity;
 async function planWake(){if(!wakeHost||!accountingStore?.nextWakeDelay)return;let delay;try{delay=await accountingStore.nextWakeDelay();}catch{return;}if(typeof delay!=='number'||!Number.isFinite(delay)||delay<0)return;const at=wakeHost.now()+delay;if(wakeTimer!==null&&wakeAt<=at)return;if(wakeTimer!==null)wakeHost.clear(wakeTimer);wakeAt=at;wakeTimer=wakeHost.set(()=>{wakeTimer=null;wakeAt=Infinity;for(const p of ports)try{p.postMessage({kind:'D_BUDGET_WAKE'});}catch{}},delay);}
 api.runtime.onConnect.addListener(port=>{
  if(port.name!=='lf-d-secure-data-v1')return;
  const route=inspectSender(port.sender,api.runtime.id);if(!route){report('ROUTE_VALIDATE','DENIED_POLICY','SENDER_DENIED');port.disconnect();return;}
  report('ROUTE_VALIDATE','PASS','NONE',port);
  ports.add(port);let closed=false,pending=false;const spent=new Set();port.onDisconnect.addListener(()=>{closed=true;ports.delete(port);});
  port.onMessage.addListener(async request=>{
   if(request?.kind==='D_ACCOUNT'){
    if(closed||!accountingStore||!Number.isSafeInteger(request.requestId)||request.requestId<1||
     !/^[a-f0-9]{32}$/.test(request.generation)||typeof request.operation!=='string'||!request.operation.length||request.operation.length>256||
     !['CLAIM','SETTLE','BEGIN','NO_EMISSION','UNKNOWN'].includes(request.action)||Reflect.ownKeys(request).some(k=>!['kind','requestId','generation','operation','action','delay'].includes(k))){report('ACCOUNTING','DENIED_POLICY','ACCOUNT_SCHEMA_DENIED',port);return;}
    let status='UNKNOWN_DENY';try{const bound=accountingStore.bound(route,request.generation);
     if(bound){const methods={CLAIM:()=>bound.claim({key:request.operation}),SETTLE:()=>bound.settle({key:request.operation,delay:request.delay}),BEGIN:()=>bound.beforeDispatch({key:request.operation}),NO_EMISSION:()=>bound.noEmission({key:request.operation}),UNKNOWN:()=>bound.unknown(request.operation)};status=await methods[request.action]();}
    }catch{report('ACCOUNTING','ERROR_UNEXPECTED','ACCOUNT_EXCEPTION',port);}
    if(status==='UNKNOWN_DENY'||status==='ALREADY_SPENT')report('ACCOUNTING',status==='UNKNOWN_DENY'?'UNKNOWN':'DENIED_POLICY',status,port);
    if(!closed)port.postMessage({kind:'D_ACCOUNT_RESULT',requestId:request.requestId,status});
    if(status==='NO_DEBIT'||status==='COMMITTED'&&['SETTLE','NO_EMISSION'].includes(request.action))void planWake().catch(()=>{});return;
   }
   if(closed||pending||!request||Reflect.ownKeys(request).length!==2||request.kind!=='D_DATA'||!/^[a-f0-9]{32}$/.test(request.operationId)||spent.has(request.operationId)){report('BOOTSTRAP','DENIED_POLICY','DATA_REQUEST_DENIED',port);return;}
   const operationId=request.operationId;spent.add(operationId);pending=true;
   try{const op=createDataOperation({api,channel:port,operationId,reserve,report});const result=op?await op.run():null;
    if(!closed)port.postMessage({kind:'D_RESULT',operationId,route,result});
   }catch{report('BOOTSTRAP','ERROR_UNEXPECTED','DATA_REPLY_EXCEPTION',port);if(!closed)port.postMessage({kind:'D_RESULT',operationId,route,result:null});}finally{pending=false;}
  });
  port.postMessage({kind:'D_ROUTE',route});
 });return true;
}
function connectDataChannel(api,document,report=()=>{}){
 if(contentChannels.has(document))return contentChannels.get(document);
 const promise=new Promise(resolve=>{
  report('PORT_CONNECT','STARTED');
  let port;try{port=api.runtime.connect({name:'lf-d-secure-data-v1'});}catch(error){report('PORT_CONNECT','ERROR_UNEXPECTED','PORT_CONNECT_EXCEPTION');throw error;}
  const pending=new Map(),used=new Set(),accounts=new Map(),wakeListeners=new Set();let route=null,closed=false,accountSequence=0;
  function account(generation,action,operation,delay){if(closed||!route)return Promise.resolve('UNKNOWN_DENY');return new Promise(done=>{const requestId=++accountSequence;accounts.set(requestId,done);try{port.postMessage({kind:'D_ACCOUNT',requestId,generation,action,operation,...(action==='SETTLE'?{delay}:{})});}catch{report('ACCOUNTING','ERROR_UNEXPECTED','ACCOUNT_SEND_EXCEPTION');accounts.delete(requestId);done('UNKNOWN_DENY');}});}
  port.onDisconnect.addListener(()=>{report('PORT_CONNECT','UNKNOWN','PORT_DISCONNECTED');closed=true;for(const r of accounts.values())r('UNKNOWN_DENY');accounts.clear();for(const r of pending.values())r(null);pending.clear();if(!route)resolve(null);});
  port.onMessage.addListener(packet=>{
   if(closed)return;
   if(packet?.kind==='D_BUDGET_WAKE'){if(route)for(const f of wakeListeners)try{f();}catch{}return;}
   if(packet?.kind==='D_ACCOUNT_RESULT'){const done=accounts.get(packet.requestId);if(done){accounts.delete(packet.requestId);done(['COMMITTED','NO_DEBIT','ALREADY_SPENT'].includes(packet.status)?packet.status:'UNKNOWN_DENY');}return;}
   if(!route){if(packet?.kind!=='D_ROUTE')return;const c=validateEnvelope({version:1,operationId:'0'.repeat(32),route:packet.route,result:{status:'ERROR',stage:'COORDINATOR',code:'PERMIT_DENIED'}});if(!c.valid||c.value.route.frameId!==0){report('ROUTE_VALIDATE','DENIED_POLICY','ROUTE_MISMATCH');port.disconnect();return;}route=Object.freeze(c.value.route);
    report('PORT_CONNECT','PASS');report('ROUTE_VALIDATE','PASS');
    resolve(Object.freeze({route,onWake(f){if(typeof f!=='function')return ()=>{};wakeListeners.add(f);return ()=>wakeListeners.delete(f);},bound(generation){return Object.freeze({claim:({key})=>account(generation,'CLAIM',key),settle:({key,delay})=>account(generation,'SETTLE',key,delay),beforeDispatch:({key})=>account(generation,'BEGIN',key),noEmission:({key})=>account(generation,'NO_EMISSION',key),unknown:key=>account(generation,'UNKNOWN',key)});},request(operationId){if(closed||used.has(operationId))return Promise.resolve(null);used.add(operationId);return new Promise(done=>{pending.set(operationId,done);try{port.postMessage({kind:'D_DATA',operationId});}catch{report('BOOTSTRAP','ERROR_UNEXPECTED','DATA_SEND_EXCEPTION');pending.delete(operationId);done(null);}});}}));return;
   }
   const done=pending.get(packet?.operationId);if(!done||packet.kind!=='D_RESULT')return;pending.delete(packet.operationId);
   const c=validateEnvelope({version:1,operationId:packet.operationId,route:packet.route,result:packet.result});
   if(!c.valid||!['tabId','frameId','documentId'].every(k=>route[k]===c.value.route[k])||c.value.result.status!=='OK'){report('BOOTSTRAP','UNKNOWN','DATA_UNAVAILABLE');done(null);return;}
   const result=Object.freeze(c.value.result);dataReceipts.set(result,{operationId:packet.operationId,route});done(result);
  });
 });contentChannels.set(document,promise);return promise;
}
function installPersistentDataWorker(api,{indexedDB,workerGlobal=globalThis,report=()=>{}}){
 report('WORKER_START','STARTED');
 try{
 if(typeof workerGlobal.performance?.now!=='function'||typeof workerGlobal.crypto?.randomUUID!=='function'||typeof workerGlobal.setTimeout!=='function'||typeof workerGlobal.clearTimeout!=='function'||!indexedDB||typeof indexedDB.open!=='function'){report('WORKER_START','DENIED_POLICY','WORKER_API_UNAVAILABLE');return false;}
 // Capture trusted Worker intrinsics once, never Content/page or wall time.
 const now=workerGlobal.performance.now.bind(workerGlobal.performance),incarnation=workerGlobal.crypto.randomUUID();
 const store=require('./persistent-store.cjs').createPersistentStore({indexedDB,now,incarnation});
 const installed=installDataWorker(api,request=>store.data(request),store,{now,set:workerGlobal.setTimeout.bind(workerGlobal),clear:workerGlobal.clearTimeout.bind(workerGlobal)},report);
 if(installed)report('WORKER_START','PASS');return installed;
 }catch(error){report('WORKER_START','ERROR_UNEXPECTED','STARTUP_EXCEPTION');throw error;}
}
module.exports=Object.freeze({inspectSender,observe,admit,current,inspect,mint,consume,ownerFacts,recognizeSample,envelope,retire,bindOwner,createDataOperation,installDataWorker,installPersistentDataWorker,connectDataChannel});
