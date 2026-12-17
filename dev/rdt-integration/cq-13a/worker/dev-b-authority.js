
'use strict';
// Isolated DEV admission domain. Never imports/recognizes Native admission samples.
// Sender transport and DATA receipts are separate from PAGE_OBSERVED video semantics.
const {captureNativeAccess}=require('./native-facts.js');
const {validateEnvelope}=require('./bootstrap-contract.js');
const {createBootstrapCourier}=require('./bootstrap-coordinator.js');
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
function observeTarget(realm){
 try{return targetFromURL(captureNativeAccess(realm).url(realm.document));}catch{return undefined;}
}
function observe(realm,route,snapshot){
 let reason='SOURCE_OBSERVATION_UNKNOWN';
 try{const n=captureNativeAccess(realm),d=realm.document,targetId=targetFromURL(n.url(d));if(snapshot)snapshot.target=targetId; if(!targetId)return {state:'NONWATCH'};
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
  if(snapshot)snapshot.readiness=ad?'AD_WAIT':!ready?'MEDIA_NOT_READY':'MEDIA_READY';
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
const channelControls=new WeakMap();
function confirmAdmission(channel,candidate,ownerPort) {
    const value=candidates.get(candidate), lifetime=ownerPort?.readLifetime();
    const origin=dataReceipts.get(value?.result);
    if (!value || value.confirmed || !value.claimed || !value.owner ||
        lifetime?.owner!==value.owner || lifetime.document!==value.document || lifetime.phase!=='READY' ||
        origin?.channel!==channel || !current(candidate)) return false;
    const control=channelControls.get(channel);
    if (!control?.post({kind:'D_SOURCE_ADMITTED',generation:value.operationId,
        targetId:value.targetId,mode:value.result.mode})) return false;
    value.confirmed=true;
    control.eligible.set(value.operationId,()=>current(candidate));
    return true;
}
function revokeAdmission(candidate) {
    const value=candidates.get(candidate);
    if (!value?.confirmed) return;
    value.confirmed=false;
    const control=channelControls.get(dataReceipts.get(value.result)?.channel);
    control?.eligible.delete(value.operationId);
    control?.post({kind:'D_SOURCE_REVOKED',generation:value.operationId});
}
function abandonUnclaimed(candidate) {
    const value=candidates.get(candidate);
    if (!value || value.claimed || value.owner || value.confirmed) return false;
    value.live=false;
    return true;
}
function retire(c){const v=candidates.get(c);if(v){v.live=false;revokeAdmission(c);}}
function bindOwner(c,owner){const v=candidates.get(c);if(!v||v.owner)return false;v.owner=owner;return true;}
function classifyEnvelope(result) {
    if (result.status==='OK') return {kind:'VALID_DATA',result};
    if (result.stage==='MAIN' && result.code==='SOURCE_NOT_READY') return {kind:'WAIT_SOURCE'};
    if (result.code==='INJECTION_FAILED') return {kind:'TRANSPORT_UNKNOWN'};
    return {kind:'POLICY_DENIED'};
}
function createDataOperation({api,channel,operationId,sourceId,targetId,reserve,settle,now,predecessorTarget,recoveredReplay,isDiscoveryParent=()=>false,isDiscoveryChild=()=>false,discoveryChildRequest=false,postCurrent=null,observeCleanDenial=null,requiredReplay=false,cleanParentRequest=false,cleanChildCurrent=null,report=()=>{},scope={}}){
 const route=inspectSender(channel?.sender,api?.runtime?.id);if(!route||channel.name!=='lf-d-secure-data-v1'||!/^[a-f0-9]{32}$/.test(operationId))return null;
 let used=false,answer=null,sawEnvelope=false,verdict=null,completedAt=null,barAbsent=false,mainInvoked=false,dispatchExcluded=false,excludedAfterPermit=false;
 report('D_DATA','PASS','DATA_ROUTE_VERIFIED',scope);
 const privateChannel={sender:channel.sender,onDisconnect:channel.onDisconnect,postMessage(packet){sawEnvelope=true;const c=validateEnvelope(packet);
  if(!c.valid||packet.operationId!==operationId||!['tabId','frameId','documentId'].every(k=>packet.route[k]===route[k])){report('BOOTSTRAP','DENIED_POLICY','DATA_ROUTE_MISMATCH',scope);return;}
  if(packet.result.status!=='OK'){const {code}=c.value.result;report('BOOTSTRAP',code==='SOURCE_NOT_READY'?'WAIT_EXPECTED':code==='INJECTION_FAILED'||code==='EXTRACTION_EXCEPTION'?'ERROR_UNEXPECTED':'DENIED_POLICY',code,scope);answer=Object.freeze(c.value.result);return;}
  report('BOOTSTRAP','PASS','NONE',scope);answer=Object.freeze(c.value.result);dataReceipts.set(answer,{operationId,route});}};
 const scripting={async executeScript(request){
  if(dispatchExcluded)throw Error('DATA dispatch excluded');
  if(cleanChildCurrent&&!(await cleanChildCurrent('RESERVED'))||postCurrent&&!postCurrent()){excludedAfterPermit=true;throw Error('DATA dispatch excluded');}
  mainInvoked=true;
  const results=await api.scripting.executeScript(request);
  completedAt=now();
  return results;
 }};
 const courier=createBootstrapCourier({scripting,extensionId:api.runtime.id,channel:privateChannel,operationId,noteConversationBarAbsence:()=>{barAbsent=true;},trace:(stage,outcome,why)=>report(stage,outcome,why,scope),
  async consumePermit(){if(used)return false;used=true;try{verdict=await reserve({kind:'DATA_ONLY',operationId,sourceId,targetId,route},(stage,outcome,why)=>report(stage,outcome,why,scope));
   if(verdict!=='COMMITTED')report('ACCOUNTING',verdict==='UNKNOWN_DENY'?'UNKNOWN':verdict==='DATA_SLOT_BUSY'||verdict==='DATA_CADENCE_WAIT'?'WAIT_EXPECTED':'DENIED_POLICY',verdict,scope);
   if(verdict==='COMMITTED')report('DATA_STORE','PASS','DATA_COMMITTED',scope);
    return verdict==='COMMITTED';}catch{report('ACCOUNTING','ERROR_UNEXPECTED','DATA_RESERVE_EXCEPTION',scope);return false;}}});
 return Object.freeze({async run(){report('BOOTSTRAP','STARTED','NONE',scope);const outcome=await courier.dispatch();
  if(!sawEnvelope&&!answer)report('BOOTSTRAP','UNKNOWN',outcome.status,scope);
  if(verdict==='DATA_SLOT_BUSY'||verdict==='DATA_CADENCE_WAIT')return {waiting:verdict};
  if(verdict==='CANCELLED_AFTER_RESERVE'||verdict==='COMMITTED'&&excludedAfterPermit){
   // The original one-use Courier has returned without a permit.
   dispatchExcluded=true;
   if(mainInvoked)return {result:null};
   const terminalAt=now();
   if(await settle({route,operationId,result:'DENIED',completedAt:terminalAt})!=='COMMITTED'){
    report('DATA_STORE','UNKNOWN','DATA_SETTLEMENT_UNKNOWN',scope);return {result:null};
   }
   report('DATA_STORE','PASS','DATA_LOCAL_SETTLED',scope);return {result:null};
  }
  if(verdict!=='COMMITTED')return {result:answer};
  if(completedAt===null){
   report('DATA_STORE','UNKNOWN','DATA_SETTLEMENT_UNKNOWN',scope);return {result:null};
  }
  const qualified=(!discoveryChildRequest||isDiscoveryChild()&&answer?.mode==='replay')&&answer?.status==='OK'&&answer.targetId===targetId&&(!requiredReplay&&answer.mode==='live'||answer.mode==='replay'&&(sourceId===operationId||(requiredReplay?cleanChildCurrent&&await cleanChildCurrent('RESERVED'):recoveredReplay()||isDiscoveryChild())));
  const previous=predecessorTarget();
  const lag=sourceId===operationId&&previous!==null&&previous.targetId!==targetId&&
   answer?.status==='OK'&&answer.mode===previous.mode&&answer.targetId===previous.targetId;
  const cleanAbsence=barAbsent&&answer?.stage==='MAIN'&&answer.code==='INVALID_SOURCE';
  const absence=cleanAbsence&&isDiscoveryParent();
  const state=qualified?'READY':lag?'PREDECESSOR_TARGET_LAG':absence?'SOURCE_DISCOVERY_ABSENCE':
   answer?.stage==='MAIN'&&answer.code==='SOURCE_NOT_READY'?'SOURCE_NOT_READY':'DENIED';
  if(await settle({route,operationId,result:state,completedAt})!=='COMMITTED'){
   report('DATA_STORE','UNKNOWN','DATA_SETTLEMENT_UNKNOWN',scope);return {result:null};
  }
  report('DATA_STORE','PASS','DATA_LOCAL_SETTLED',scope);
  if(cleanAbsence&&state==='DENIED')observeCleanDenial?.();
  return absence?{disposition:'SOURCE_DISCOVERY_ABSENCE'}:lag?{disposition:'PREDECESSOR_TARGET_LAG'}:{result:requiredReplay&&!qualified&&!(cleanParentRequest&&state==='SOURCE_NOT_READY')?null:answer,qualified,settledState:state};},route});
}
function createDataWaitQueue(store, host) {
    const queue = new Map();
    let timer = null, timerCleanOnly=false, checking = false, changed = false;
    const needsWake = row => row.waiting && !row.notified;
    function hasOrdinary(){return [...queue.values()].some(row=>!row.cleanOnly);}
    const hasWaiter = () => {
        for (const row of queue.values()) if (needsWake(row)) return true;
        return false;
    };
    function notify(cleanOnly) {
        timer = null;
        // Each confirmed no-debit waiter gets one hint. The durable
        // transaction alone decides which responding Port can extract.
        for (const row of queue.values()) {
            if (!needsWake(row)||row.cleanOnly!==cleanOnly||cleanOnly&&hasOrdinary()) continue;
            row.notified = true;
            try { row.port.postMessage({kind: 'D_BUDGET_WAKE', budget: 'DATA'}); }
            catch { queue.delete(row.port); }
        }
        wake();
    }
    async function refresh() {
        const cleanOnly=!hasOrdinary();
        if(![...queue.values()].some(row=>needsWake(row)&&row.cleanOnly===cleanOnly))return;
        const delay = await store.nextDataWakeDelay(cleanOnly);
        if (Number.isFinite(delay) && delay >= 0 && hasWaiter()) {timerCleanOnly=cleanOnly;timer = host.set(()=>notify(cleanOnly), Math.ceil(delay));}
    }
    function wake() {
        if(timer!==null&&timerCleanOnly&&hasOrdinary()){host.clear(timer);timer=null;}
        if (timer !== null || !hasWaiter()) return;
        if (checking) { changed = true; return; }
        checking = true;
        void refresh().catch(() => {}).finally(() => {
            checking = false;
            if (changed) { changed = false; wake(); }
        });
    }
    function begin(port, operationId, sourceId, targetId, cleanOnly) {
        let row = queue.get(port);
        if (row && (row.operationId !== operationId || row.sourceId !== sourceId || row.targetId !== targetId)) return null;
        if (!row) {
            row = {port, operationId, sourceId, targetId, cleanOnly, scope: {}, waiting: false, notified: false};
            queue.set(port, row);
        }
        row.waiting = false;
        row.notified = false;
        return row;
    }
    function remove(port, operationId) {
        const row = queue.get(port);
        if (row && (operationId === undefined || row.operationId === operationId && row.waiting)) {
            queue.delete(port);
        }
    }
    function end(row, waiting) {
        if (queue.get(row.port) === row) {
            if (waiting) row.waiting = true;
            else queue.delete(row.port);
        }
        // An execution can settle even after its Port has disconnected.
        wake();
    }
    return {begin, end, remove, wake, hasOther:port=>[...queue.values()].some(row=>row.port!==port&&!row.cleanOnly)};
}
function installDataWorker(api,reserve,accountingStore=null,wakeHost=null,report=()=>{}){
 if(installedWorkers.has(api))return false;installedWorkers.add(api);
 const makeVerifier=purpose=>{try{
  const {incarnation}=accountingStore.transportBinding();
  return (function createRebindPrimitives(crypto, Encoder, encodeBase64, decodeBase64) {
    const subtle=crypto.subtle;
    const generate=subtle.generateKey.bind(subtle), exportKey=subtle.exportKey.bind(subtle), importKey=subtle.importKey.bind(subtle);
    const sign=subtle.sign.bind(subtle), verify=subtle.verify.bind(subtle);
    const random=crypto.getRandomValues.bind(crypto), encoder=new Encoder(), utf8=encoder.encode.bind(encoder);
    const keyAlgorithm=Object.freeze({name:'ECDSA',namedCurve:'P-256'});
    const signatureAlgorithm=Object.freeze({name:'ECDSA',hash:'SHA-256'});
    const id=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);
    const epoch=value=>Number.isSafeInteger(value)&&value>0;
    const worker=value=>typeof value==='string'&&/^[a-zA-Z0-9-]{1,96}$/.test(value);
    const sameRoute=(left,right)=>!!left&&!!right&&['tabId','frameId','documentId'].every(field=>left[field]===right[field]);
    const validRoute=value=>value&&Reflect.ownKeys(value).length===3&&Number.isSafeInteger(value.tabId)&&value.tabId>=0&&
        value.frameId===0&&typeof value.documentId==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(value.documentId);
    const nonce=()=>Array.from(random(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
    const encode=bytes=>encodeBase64(String.fromCharCode(...new Uint8Array(bytes)));
    function decode(value,size){
        if(typeof value!=='string'||value.length>256||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))return null;
        const bytes=Uint8Array.from(decodeBase64(value),c=>c.charCodeAt(0));
        return bytes.length===size&&encode(bytes)===value?bytes:null;
    }
    function transcript(value,purpose){
        if(!value||Reflect.ownKeys(value).length!==9||value.version!==1||value.purpose!==purpose ||
           !validRoute(value.route)||!id(value.generation)||!epoch(value.expectedEpoch)||!id(value.expectedBinding)||
           !worker(value.incarnation)||!id(value.newBinding)||!id(value.attempt)||value.newBinding===value.expectedBinding)return null;
        return utf8(JSON.stringify([value.version,value.purpose,value.route.tabId,value.route.frameId,value.route.documentId,
            value.generation,value.expectedEpoch,value.expectedBinding,value.incarnation,value.newBinding,value.attempt]));
    }

    async function createSigner({route,generation,originalPort,current,purpose='R6_READ_TRANSPORT'}){
        if(!validRoute(route)||!id(generation)||!originalPort||typeof current!=='function'||current()!==true)return null;
        const keys=await generate(keyAlgorithm,false,['sign','verify']);
        if(keys.privateKey.extractable!==false||current()!==true)return null;
        const verifier=encode(await exportKey('spki',keys.publicKey));
        if(current()!==true)return null;
        let pending=null,disabled=false,used=false;
        return Object.freeze({
            verifier,
            start({oldPort,newPort,expectedEpoch,expectedBinding,fenced}){
                if(disabled||used||pending||oldPort!==originalPort||!newPort||newPort===oldPort||!epoch(expectedEpoch)||!id(expectedBinding)||
                   typeof fenced!=='function'||fenced()!==true)return null;
                const attempt=nonce();
                pending={port:newPort,expectedEpoch,expectedBinding,attempt,fenced};
                return attempt;
            },
            async prove(port,challenge){
                const row=pending, bytes=transcript(challenge,purpose);
                if(disabled||used||!row||port!==row.port||!bytes||challenge.attempt!==row.attempt||
                   challenge.generation!==generation||challenge.expectedEpoch!==row.expectedEpoch||
                   challenge.expectedBinding!==row.expectedBinding||!sameRoute(challenge.route,route)||row.fenced()!==true)return null;
                used=true;
                try{
                    const signature=encode(await sign(signatureAlgorithm,keys.privateKey,bytes));
                    return !disabled&&pending===row&&row.fenced()===true?signature:null;
                }catch{return null;}
            },
            disable(){disabled=true;pending=null;}
        });
    }

    function createWorkerChallenges(incarnation,purpose='R6_READ_TRANSPORT'){
        if(!worker(incarnation))return null;
        const pending=new WeakMap(),used=new WeakSet();
        return Object.freeze({
            issue({port,route,generation,attempt,record,current}){
                if(!port||used.has(port)||pending.has(port)||!validRoute(route)||!id(generation)||!id(attempt)||
                   !record||!epoch(record.epoch)||!id(record.binding)||typeof record.verifier!=='string'||
                   typeof current!=='function'||current()!==true)return null;
                const newBinding=nonce();
                const value=Object.freeze({version:1,purpose,route:Object.freeze({...route}),generation,
                    expectedEpoch:record.epoch,expectedBinding:record.binding,incarnation,newBinding,attempt});
                if(!transcript(value,purpose))return null;
                pending.set(port,{value,verifier:record.verifier,current});
                return value;
            },
            async accept(port,attempt,signature,commit){
                const row=pending.get(port);
                if(!row||used.has(port)||row.value.attempt!==attempt||row.current()!==true||typeof commit!=='function')return false;
                used.add(port);pending.delete(port);
                try{
                    const proof=decode(signature,64), verifier=decode(row.verifier,91);
                    if(!proof||!verifier)return false;
                    const publicKey=await importKey('spki',verifier,keyAlgorithm,false,['verify']);
                    if(row.current()!==true||await verify(signatureAlgorithm,publicKey,proof,transcript(row.value,purpose))!==true||row.current()!==true)return false;
                    return await commit(row.value,row.current)==='COMMITTED';
                }catch{return false;}
            },
            close(port){if(port){pending.delete(port);used.add(port);}}
        });
    }
    return Object.freeze({createSigner,createWorkerChallenges});
})(globalThis.crypto,globalThis.TextEncoder,
    globalThis.btoa.bind(globalThis),globalThis.atob.bind(globalThis)).createWorkerChallenges(incarnation,purpose);
  }catch{return null;}};
 const liveVerifier=makeVerifier('R6_LIVE_READ_TRANSPORT');
 const verifier=makeVerifier('R6_READ_TRANSPORT'), closureVerifier=makeVerifier('D26_CLOSE'), handoffVerifier=makeVerifier('D26_INITIAL_HANDOFF');
 const ports=new Set(),dataQueue=createDataWaitQueue(accountingStore,wakeHost);let wakeTimer=null,wakeAt=Infinity;
 async function planWake(){if(!wakeHost||!accountingStore?.nextWakeDelay)return;let delay;try{delay=await accountingStore.nextWakeDelay();}catch{return;}if(typeof delay!=='number'||!Number.isFinite(delay)||delay<0)return;const at=wakeHost.now()+delay;if(wakeTimer!==null&&wakeAt<=at)return;if(wakeTimer!==null)wakeHost.clear(wakeTimer);wakeAt=at;wakeTimer=wakeHost.set(()=>{wakeTimer=null;wakeAt=Infinity;for(const p of ports)try{p.postMessage({kind:'D_BUDGET_WAKE',budget:'READ'});}catch{}},delay);}
 api.runtime.onConnect.addListener(port=>{
  const readOnly=port.name==='lf-d-secure-r6-read-v1';
  if(!readOnly&&port.name!=='lf-d-secure-data-v1')return;
  const route=inspectSender(port.sender,api.runtime.id);if(!route){report('ROUTE_VALIDATE','DENIED_POLICY','SENDER_DENIED');port.disconnect();return;}
  report('ROUTE_VALIDATE','PASS','NONE',port);
  if(!readOnly)ports.add(port);let challenge=null,closureAttempt=null,handoff=null,initialPending=null,cutoverSerial=null,closed=false,pending=false,offered=null;const spent=new Map();let lastAdmitted=null,lagParent=null,inFlightLag=null,discoveryParent=null,inFlightDiscovery=null,inFlightDiscoveryInitial=null,postWitness=null,witnessInFlight=null,postParent=null,inFlightPost=null;port.onDisconnect.addListener(()=>{closed=true;ports.delete(port);dataQueue.remove(port);verifier?.close(port);liveVerifier?.close(port);closureVerifier?.close(port);handoffVerifier?.close(port);
  });
  port.onMessage.addListener(async request=>{
   if(readOnly){
    if(closed)return;
    if(request?.kind==='D_R6_START'){
     const denied=reason=>report('R7_WORKER','DENIED_POLICY',reason,port);
     report('R7_WORKER','STARTED','R7_START_RECEIVED',port);
     if(challenge||offered||Reflect.ownKeys(request).length!==3||!/^[a-f0-9]{32}$/.test(request.generation)||
        !/^[a-f0-9]{32}$/.test(request.attempt))return denied('R7_START_INVALID');
     const current=()=>!closed&&!offered;
     const row={current,generation:request.generation,attempt:request.attempt};
     challenge=row;
     let durable;
     try{durable=await accountingStore.readTransport({route,generation:row.generation,current});}
     catch{report('R7_WORKER','UNKNOWN','R7_WORKER_LOOKUP_EXCEPTION',port);return;}
     if(challenge!==row||!current())return denied('R7_CHALLENGE_STALE');
     if(!durable||typeof durable!=='object')return denied('R7_DURABLE_DENIED');
     const suffix=durable.lastOperation.slice(row.generation.length+6);
     if(!durable.lastOperation.startsWith(row.generation+':READ:')||!/^[1-9][0-9]*$/.test(suffix)||
        !Number.isSafeInteger(Number(suffix)))return denied('R7_DURABLE_SERIAL_DENIED');
     row.policy=durable.policy;
     row.verifier=row.policy==='LIVE_READ'?liveVerifier:verifier;
     const offer=row.verifier?.issue({port,route,generation:row.generation,attempt:row.attempt,record:durable,current});
     if(!offer)return denied('R7_CHALLENGE_DENIED');
     row.offer=offer;row.lastOperation=durable.lastOperation;row.serial=Number(suffix);
     try{
      port.postMessage({kind:'D_R6_CHALLENGE',offer});
      report('R7_WORKER','PASS','R7_CHALLENGE_SENT',port);
     }catch{report('R7_WORKER','UNKNOWN','R7_CHALLENGE_SEND_UNKNOWN',port);}
     return;
    }
    if(request?.kind==='D_R6_PROOF'){
     const row=challenge;
     if(!row?.offer||Reflect.ownKeys(request).length!==3||request.attempt!==row.attempt||row.proving)return;
     row.proving=true;
     let authenticated=false;
     const committed=await row.verifier.accept(port,row.attempt,request.signature,(offer,current)=>{
      authenticated=true;
      return accountingStore.replaceTransport({
       route,generation:row.generation,expectedEpoch:offer.expectedEpoch,expectedBinding:offer.expectedBinding,
       binding:offer.newBinding,lastOperation:row.lastOperation,policy:row.policy,current
      });
     });

     const valid=committed&&row.current();
     if(valid)report('R7_WORKER','PASS','R7_COMMIT_CONFIRMED',port);
     else if(committed)report('R7_WORKER','DENIED_POLICY','R7_COMMIT_STALE',port);
     else report('R7_WORKER','UNKNOWN','R7_COMMIT_NOT_CONFIRMED',port);
     if(valid){
      const o=row.offer;
      const shadow={mode:row.policy==='LIVE_READ'?'live':'replay',admitted:true,revoked:false,r6Binding:Object.freeze({policy:row.policy,epoch:o.expectedEpoch+1,id:o.newBinding,incarnation:o.incarnation})};
      lastAdmitted=shadow;offered=row.generation;spent.set(offered,shadow);cutoverSerial=row.serial;ports.add(port);
     }
     if(authenticated&&!closed)try{port.postMessage({kind:'D_R6_COMMIT',offer:row.offer,accepted:!!valid});}catch{}
     return;
    }
    if(!offered||request?.generation!==offered)return;
    if(request.kind==='D_R6_READ_REVOKE'){
     if(Reflect.ownKeys(request).length===4&&request.epoch===lastAdmitted.r6Binding.epoch&&request.binding===lastAdmitted.r6Binding.id){
      const record=lastAdmitted,binding=record.r6Binding;
      record.revoked=true;
      record.explicitlyRevoked=true;
      await accountingStore.revokeTransport({route,generation:request.generation,binding,current:()=>lastAdmitted===record});
     }
     return;
    }
    if(request.kind!=='D_ACCOUNT')return;
   }
   if(request?.kind==='D_DATA_CANCEL'){
    if(!closed&&Reflect.ownKeys(request).length===2){
     if(initialPending?.operationId===request.operationId&&closureAttempt)closureAttempt.cancelled=true;
     if(lastAdmitted?.transitionOperation&&lastAdmitted.transitionOperation===request.operationId)lastAdmitted.transitionCancelled=true;
     for(const proof of [lagParent,inFlightLag,discoveryParent,inFlightDiscovery,inFlightDiscoveryInitial,postParent,inFlightPost]){
      if(proof&&(proof.child===request.operationId||(proof===discoveryParent||proof===inFlightDiscoveryInitial||proof===postParent||proof===inFlightPost)&&proof.sourceId===request.operationId))proof.cancelled=true;
     }
     for(const lag of [lagParent,inFlightLag]){
      if(lag?.f1&&(lag.sourceId===request.operationId||lag.child===request.operationId))lag.f1.cancelled=true;
     }
     if(postWitness?.operationId===request.operationId||typeof postWitness?.terminalId==='string'&&postWitness.terminalId===request.operationId)postWitness=null;
     if(witnessInFlight?.operationId===request.operationId)witnessInFlight.cancelled=true;
     if(postParent&&(postParent.b===request.operationId||typeof postParent.bTerminal==='string'&&postParent.bTerminal===request.operationId))postParent.cancelled=true;
     if(inFlightPost&&(inFlightPost.b===request.operationId||typeof inFlightPost.bTerminal==='string'&&inFlightPost.bTerminal===request.operationId))inFlightPost.cancelled=true;
     const f1Offer=spent.get(offered);
     if(f1Offer?.lineage&&!f1Offer.admitted&&[f1Offer.lineage.b,f1Offer.lineage.bTerminal].includes(request.operationId)){
      f1Offer.lineage.cancelled=true;f1Offer.revoked=true;offered=null;
     }
          if(closureAttempt&&(closureAttempt.operationId===request.operationId||closureAttempt.child===request.operationId))closureAttempt.cancelled=true;
     dataQueue.remove(port,request.operationId);
    }
    return;
   }
   if(request?.kind==='D_SOURCE_ADMITTED'||request?.kind==='D_SOURCE_REVOKED'){
    if(closed||!/^[a-f0-9]{32}$/.test(request.generation))return;
    const record=spent.get(request.generation);
    if(request.kind==='D_SOURCE_REVOKED'){
     if(Reflect.ownKeys(request).length!==2||!record)return;
     record.revoked=true;
     if(record===lastAdmitted)record.explicitlyRevoked=true;
     if(offered===request.generation)offered=null;
     if(record.admitted||record.r6Requested)await accountingStore.revokeTransport({
      route,generation:request.generation,binding:record.r6Binding,pendingBinding:record.enrollmentToken?.id,
      current:()=>spent.get(request.generation)===record
     });
    }else if(record?.ackRequired===true){
     if(Reflect.ownKeys(request).length!==4||request.targetId!==record.targetId||request.mode!==record.mode||record.admitted===true||record.ackHandled===true)return;
     record.ackHandled=true;
     const lineage=record.lineage;
     const cleanAccepted=record.cleanAdmission?await record.cleanAdmission('READY'):false;
     const accepted=offered===request.generation&&!record.revoked&&(record.cleanAdmission?cleanAccepted&&record.cleanCurrent():!!lineage&&!lineage.cancelled&&(!!lineage.bTerminal||lineage.revisit===true)&&lineage.owner===lastAdmitted&&lastAdmitted.explicitlyRevoked===true);
     if(accepted){record.admitted=true;lastAdmitted=record;lagParent=null;discoveryParent=null;postWitness=null;postParent=null;record.lineage=null;}
     try{port.postMessage({kind:'D_SOURCE_ADMISSION_ACK',generation:request.generation,route,targetId:record.targetId,mode:record.mode,accepted});}catch{}
    }else if(Reflect.ownKeys(request).length===4&&offered===request.generation&&record&&!record.revoked&&
      request.targetId===record.targetId&&['live','replay'].includes(request.mode)&&request.mode===record.mode){
     record.admitted=true;lastAdmitted=record;lagParent=null;discoveryParent=null;postWitness=null;postParent=null;
    }
    return;
   }
   if(request?.kind==='D_D26_START'){
    if(closed||handoff||closureAttempt||pending||offered||lastAdmitted||Reflect.ownKeys(request).length!==3||
       !/^[a-f0-9]{32}$/.test(request.generation)||!/^[a-f0-9]{32}$/.test(request.attempt))return;
    const {generation,attempt}=request, current=()=>!closed&&!pending&&!offered&&!lastAdmitted;
    const row={current,generation,attempt};closureAttempt=row;
    const record=await accountingStore.readClosureEnrollment(route,generation);
    const offer=current()&&record!=='UNKNOWN_DENY'&&closureVerifier?.issue({port,route,generation,attempt,record,current});
    if(!offer){if(!closed)try{port.postMessage({kind:'D_D26_COMMIT',generation,attempt,accepted:false});}catch{}return;}
    row.offer=offer;row.record=record;
    try{port.postMessage({kind:'D_D26_CHALLENGE',offer});}catch{}
    return;
   }
   if(request?.kind==='D_D26_PROOF'){
    const row=closureAttempt;
    if(!row?.offer||!row.current()||row.proving||Reflect.ownKeys(request).length!==3||request.attempt!==row.attempt)return;
    row.proving=true;
    const accepted=await closureVerifier.accept(port,row.attempt,request.signature,(offer,current)=>
      accountingStore.sealAuthenticatedClosure(route,row.generation,{epoch:offer.expectedEpoch,
          binding:offer.expectedBinding,verifier:row.record.verifier,dataBinding:offer.newBinding,current}));
    row.sealed=accepted===true&&row.current();
    if(!closed)try{port.postMessage({kind:'D_D26_COMMIT',generation:row.generation,attempt:row.attempt,accepted:row.sealed});}catch{}
    return;
   }
   if(request?.kind==='D_D26_HANDOFF_START'){
    if(closed||handoff||closureAttempt||pending||offered||lastAdmitted||Reflect.ownKeys(request).length!==4||
       !/^[a-f0-9]{32}$/.test(request.generation)||!/^[a-f0-9]{32}$/.test(request.attempt)||!/^[a-f0-9]{32}$/.test(request.binding))return;
    const {generation,attempt,binding}=request;
    const current=()=>!closed&&!closureAttempt&&!initialPending&&!pending&&!offered&&!lastAdmitted;
    const row={generation,attempt,current};handoff=row;
    const record=await accountingStore.successorIntake(route,generation,{kind:'LOOKUP',binding,current});
    const offer=record!=='UNKNOWN_DENY'&&record.binding===binding&&current()&&handoffVerifier?.issue({port,route,generation,attempt,record,current});
    if(!offer){if(!closed)port.postMessage({kind:'D_D26_HANDOFF_COMMIT',accepted:false});return;}
    row.offer=offer;row.record=record;
    port.postMessage({kind:'D_D26_HANDOFF_CHALLENGE',offer});
    return;
   }
   if(request?.kind==='D_D26_HANDOFF_PROOF'){
    const row=handoff;
    if(!row?.offer||!row.current()||row.proving||Reflect.ownKeys(request).length!==3||request.attempt!==row.attempt)return;
    row.proving=true;
    const committed=await handoffVerifier.accept(port,row.attempt,request.signature,(offer,current)=>
      accountingStore.successorIntake(route,row.generation,{kind:'TRANSFER',binding:offer.expectedBinding,newBinding:offer.newBinding,
        epoch:offer.expectedEpoch,verifier:row.record.verifier,current}));
    const accepted=committed===true&&row.current();
    if(accepted)closureAttempt={generation:row.generation,sealed:true,offer:row.offer};
    if(!closed)port.postMessage({kind:'D_D26_HANDOFF_COMMIT',offer:row.offer,accepted});
    return;
   }
   if(request?.kind==='D_R6_ENROLL'){
    const generation=request.generation,record=spent.get(generation);
    if(closed||!record?.admitted||record.revoked||record!==lastAdmitted||offered!==generation||record.r6Requested||
       Reflect.ownKeys(request).length!==6||!Object.hasOwn(request,'handoffVerifier')||!Object.hasOwn(request,'verifier')||!Object.hasOwn(request,'closureVerifier')||Object.hasOwn(request,'binding'))return;
    const policy=record.mode==='replay'?'REPLAY_R6':'LIVE_READ';
    if(request.policy!==policy||policy==='LEGACY'&&request.verifier!==null)return;
    const current=()=>!closed&&!record.revoked&&lastAdmitted===record&&offered===generation;
    record.r6Requested=true;
    let binding=null;
    try{
     const token=accountingStore.transportBinding();
     record.enrollmentToken=token;
     if(await accountingStore.enrollTransport({route,generation,policy,binding:token.id,verifier:request.verifier,closureVerifier:request.closureVerifier,handoffVerifier:request.handoffVerifier,current})==='COMMITTED'&&current()){
      record.r6Binding=Object.freeze({policy,epoch:1,id:token.id,incarnation:token.incarnation});
      binding=token.id;
     }
    }catch{}
    if(!closed)try{port.postMessage({kind:'D_R6_ENROLL_ACK',generation,route,policy,binding});}catch{}
    return;
   }
   if(request?.kind==='D_ACCOUNT'){
    if(closed||!accountingStore||!Number.isSafeInteger(request.requestId)||request.requestId<1||
     !/^[a-f0-9]{32}$/.test(request.generation)||typeof request.operation!=='string'||!request.operation.length||request.operation.length>256||
     !['CLAIM','SETTLE','BEGIN','NO_EMISSION','UNKNOWN','READBACK','EXCLUDED_FETCH','INVOCATION'].includes(request.action)||Reflect.ownKeys(request).some(k=>!['kind','requestId','generation','operation','action','delay','mode','retainTerminal','predecessor','episode','epoch','binding'].includes(k))){report('ACCOUNTING','DENIED_POLICY','ACCOUNT_SCHEMA_DENIED',port);return;}
    if(Object.hasOwn(request,'retainTerminal')&&(request.action!=='SETTLE'||request.retainTerminal!==true))return;
    let status='UNKNOWN_DENY';try{
     const generation=spent.get(request.generation);
     const serial=readOnly&&typeof request.operation==='string'&&request.operation.startsWith(request.generation+':READ:')
       ? request.operation.slice(request.generation.length+6) : '';
     const afterCutover=!readOnly||/^[1-9][0-9]*$/.test(serial)&&Number.isSafeInteger(Number(serial))&&Number(serial)>cutoverSerial;
     const expected=afterCutover?generation?.r6Binding:null;
     const bound=expected&&request.epoch===expected.epoch&&request.binding===expected.id
       ?accountingStore.bound(route,request.generation,expected):null;
     // Finish bookkeeping for a genuinely admitted past generation, but
     // only the currently admitted, unrevoked offer can acquire or begin.
     const starts=request.action==='CLAIM'||request.action==='BEGIN';
     const recovery=generation?.recovery;
     const exact=!!recovery&&recovery.operation===request.operation;
     const special=['READBACK','EXCLUDED_FETCH','INVOCATION'].includes(request.action);
     const live=generation?.mode==='live';
     const liveRetiring=live&&generation.revoked&&generation.explicitlyRevoked===true;
     const liveInvocation=live&&request.action==='INVOCATION'&&!generation.revoked&&offered===request.generation;
     if(special){
      if(bound&&generation?.admitted&&(generation.mode==='replay'||liveRetiring||liveInvocation)&&exact&&Reflect.ownKeys(request).length===7){
       if(request.action==='INVOCATION'&&recovery.beginCommitted&&!recovery.closing&&!recovery.invoking){
        recovery.invoking=true;
        status='COMMITTED';
       }else if(request.action==='READBACK'&&recovery.invoking&&recovery.settlement&&!recovery.readback){
        recovery.readback=true;
        const committed=await recovery.settlement;
        if(committed==='COMMITTED'&&!closed&&generation.recovery===recovery)
         status=await bound.terminalReceipt(request.operation);
       }else if(request.action==='EXCLUDED_FETCH'&&recovery.beginCommitted&&!recovery.invoking&&!recovery.settleInvoked&&!recovery.closing){
        recovery.closing=true;
        status=await bound.closeExcludedFetch({key:request.operation,current:()=>!closed});
       }
      }
     }else {
     const hasPredecessor=Object.hasOwn(request,'predecessor');
     const hasEpisode=Object.hasOwn(request,'episode');
     const episodeOK=!hasEpisode||hasPredecessor&&Number.isSafeInteger(request.episode)&&request.episode>0&&
        request.episode>(generation?.cadenceEpisode??0);
     const startCurrent=()=>!closed&&!generation.revoked&&offered===request.generation&&
        generation===lastAdmitted&&generation.recovery===recovery&&request.mode===generation.mode;
     const admittedBegin=request.action==='BEGIN'&&expected?.epoch===(readOnly?2:1)&&exact&&
        !recovery.beginCommitted&&!recovery.invoking&&!recovery.closing;
     const closeRevoked=()=>admittedBegin&&!closed&&generation.admitted&&generation.revoked&&
        generation.explicitlyRevoked===true&&generation===lastAdmitted&&generation.recovery===recovery&&
        generation.r6Binding===expected&&!recovery.beginCommitted&&!recovery.invoking&&!recovery.closing;
     const cadenceCurrent=()=>startCurrent()&&(!hasEpisode||request.episode>(generation.cadenceEpisode??0));
     const qualifiesPredecessor=hasPredecessor&&generation?.mode==='replay'&&request.mode==='replay'&&
        request.action==='CLAIM'&&!exact&&typeof request.predecessor==='string'&&
        request.predecessor===recovery?.operation&&recovery.beginCommitted&&recovery.invoking&&
        recovery.settlement&&request.operation.startsWith(request.generation+':READ:')&&
        /^[1-9][0-9]*$/.test(request.operation.slice(request.generation.length+6))&&cadenceCurrent();
     const normalLiveProof=live&&expected?.policy==='LIVE_READ'&&exact&&request.action==='SETTLE'&&
        request.retainTerminal===true&&recovery.beginCommitted&&recovery.invoking&&!recovery.settleInvoked&&!recovery.closing
        ? startCurrentForSettlement : undefined;
     function startCurrentForSettlement(){
       return !closed&&!generation.revoked&&offered===request.generation&&generation===lastAdmitted&&
          generation.recovery===recovery&&generation.r6Binding===expected;
     }
     if(bound&&episodeOK&&(!hasPredecessor||qualifiesPredecessor)&&generation?.admitted&&(!starts||!generation.revoked&&offered===request.generation&&request.mode===generation.mode)){const methods={CLAIM:()=>bound.claim({key:request.operation,predecessor:qualifiesPredecessor?request.predecessor:undefined,episode:hasEpisode?request.episode:undefined,current:cadenceCurrent}),SETTLE:()=>bound.settle({key:request.operation,delay:request.delay,normalLiveProof,retainTerminal:request.retainTerminal===true&&exact&&(generation.mode==='replay'||liveRetiring)&&recovery.invoking}),BEGIN:()=>bound.beforeDispatch({key:request.operation,current:startCurrent,closeRevoked}),NO_EMISSION:()=>bound.noEmission({key:request.operation}),UNKNOWN:()=>bound.unknown(request.operation)};const track=(generation.mode==='replay'||live)&&request.operation.startsWith(request.generation+':READ:')&&
       /^[1-9][0-9]*$/.test(request.operation.slice(request.generation.length+6));
      if(live&&request.retainTerminal===true&&(!track||!exact||!recovery.invoking||!liveRetiring&&!normalLiveProof))
       throw Error('LIVE_RETIREMENT_SETTLEMENT_DENIED');
      if(track&&exact&&request.action==='SETTLE')recovery.settleInvoked=true;
      const retainedSettle=track&&exact&&recovery.invoking&&request.action==='SETTLE'&&request.retainTerminal===true;
      if(!retainedSettle||!recovery.settlement){
       const completion=methods[request.action]();
       // Register before yielding so an adjacent READBACK sees this exact SETTLE.
       if(retainedSettle)recovery.settlement=completion;
       status=await completion;
      }
      if(track&&status==='COMMITTED'&&request.action==='CLAIM'&&hasEpisode)generation.cadenceEpisode=request.episode;
      if(track&&status==='COMMITTED'&&request.action==='CLAIM')
       generation.recovery={operation:request.operation,beginCommitted:false,invoking:false,settleInvoked:false,closing:false,readback:false};
      if(track&&exact&&status==='COMMITTED'&&request.action==='BEGIN')recovery.beginCommitted=true;
     }
     }
    }catch{report('ACCOUNTING','ERROR_UNEXPECTED','ACCOUNT_EXCEPTION',port);}
    if(status==='CLOSED_NO_EMISSION')report('READ_SETTLEMENT','PASS','X_ATOMIC_SLOT_CLOSED',port);
    if(request.action==='NO_EMISSION'&&status==='COMMITTED')report('READ_SETTLEMENT','PASS','C2_SLOT_CLOSED',port);
    if(status==='UNKNOWN_DENY'||status==='ALREADY_SPENT')report('ACCOUNTING',status==='UNKNOWN_DENY'?'UNKNOWN':'DENIED_POLICY',status,port);
    if(!closed)port.postMessage({kind:'D_ACCOUNT_RESULT',requestId:request.requestId,status});
    if(status==='COMMITTED'&&['SETTLE','NO_EMISSION','EXCLUDED_FETCH'].includes(request.action))dataQueue.wake();
     if(status==='NO_DEBIT'||status==='COMMITTED'&&['SETTLE','NO_EMISSION','EXCLUDED_FETCH'].includes(request.action))void planWake().catch(()=>{});return;
   }
   const predecessorId=request?.predecessorId,transitionFrom=request?.transitionFrom,discovery=request?.discovery;
   const discoveryField=!!request&&Object.hasOwn(request,"discovery");
   const association=request?.postOwner,postField=!!request&&Object.hasOwn(request,"postOwner");
        const cleanFrom=request?.cleanFrom, cleanField=!!request&&Object.hasOwn(request,'cleanFrom');
    const cleanChild=cleanField&&request.sourceId!==request.operationId;
    const exactCleanChild=()=>!closed&&closureAttempt?.sealed===true&&!closureAttempt.cancelled&&
       closureAttempt.generation===cleanFrom&&closureAttempt.operationId===request.sourceId&&
       closureAttempt.targetId===request.targetId&&closureAttempt.terminal===true&&
       (closureAttempt.child===undefined||closureAttempt.child===request.operationId)&&!lastAdmitted;
    if(cleanField&&(!closureAttempt?.sealed||closureAttempt.generation!==cleanFrom||
       (cleanChild?!exactCleanChild():closureAttempt.operationId!==undefined&&(closureAttempt.operationId!==request.operationId||closureAttempt.targetId!==request.targetId))||postField||discoveryField||predecessorId!==undefined||transitionFrom!==undefined))return;
   if(postField&&(!association||Reflect.ownKeys(association).length!==2||
      typeof association.a!=='string'||typeof association.b!=='string'||
      !/^[a-f0-9]{32}$/.test(association.a)||!/^[a-f0-9]{32}$/.test(association.b)||
      discoveryField||predecessorId!==undefined||transitionFrom!==undefined))return;
   if(closed||initialPending||pending||!request||Reflect.ownKeys(request).length!==4+Number(predecessorId!==undefined)+Number(transitionFrom!==undefined)+Number(discoveryField)+Number(postField)+Number(cleanField)||
       (discoveryField&&(discovery!==true||predecessorId!==undefined||transitionFrom!==undefined||lastAdmitted!==null))||
       (predecessorId!==undefined&&(!/^[a-f0-9]{32}$/.test(predecessorId)||request.operationId!==request.sourceId))||request.kind!=='D_DATA'||typeof request.targetId!=='string'||!request.targetId||request.targetId.length>1024||typeof request.sourceId!=='string'||!/^[a-f0-9]{32}$/.test(request.sourceId)||typeof request.operationId!=='string'||!/^[a-f0-9]{32}$/.test(request.operationId)||spent.has(request.operationId)){report('D_DATA','DENIED_POLICY',closed?'DATA_PORT_CLOSED':pending?'DATA_REQUEST_PENDING':spent.has(request?.operationId)?'DATA_ID_REUSED':'DATA_SCHEMA_INVALID');report('BOOTSTRAP','DENIED_POLICY','DATA_REQUEST_DENIED',port);return;}
       const {operationId,sourceId,targetId}=request;
        if(cleanChild)closureAttempt.child=operationId;
    const durableCleanChild=async state=>exactCleanChild()&&await accountingStore.cleanChildCurrent({
        route,sourceId,targetId,operationId,cleanFrom,state,current:exactCleanChild
    })==='COMMITTED'&&exactCleanChild();
   const discoveryInitial=discovery===true&&sourceId===operationId;
   const discoveryChild=discovery===true&&sourceId!==operationId;
   const initialProof=discoveryInitial?{sourceId,targetId}:null;
   const proof=discoveryChild?discoveryParent:null;
   const exactDiscovery=()=>!closed&&lastAdmitted===null&&proof?.sourceId===sourceId&&proof.targetId===targetId&&
      (proof.child===undefined||proof.child===operationId)&&!proof.cancelled;
   if(discoveryChild&&!exactDiscovery()){port.postMessage({kind:'D_RESULT',operationId,route,result:null});return;}
   const postChild=postField&&sourceId!==operationId;
   const old=postField?spent.get(association.a):null;
   const exactA=a=>!closed&&a&&a===lastAdmitted&&a.admitted&&a.revoked&&a.explicitlyRevoked&&
       !a.transitionOperation&&a.mode==='replay';
   const revisit=!!old&&!!postWitness&&old.targetId===targetId&&postWitness.targetId!==targetId;
   const post=postChild?postParent:postField&&postWitness&&exactA(old)&&
      postWitness.owner===old&&postWitness.operationId===association.b&&
      (!postWitness.r3Proof||postWitness.r3Proof.predecessor===old&&
       postWitness.r3Proof.sourceId===association.b&&postWitness.r3Proof.targetId===postWitness.targetId&&
       postWitness.r3Proof.child===postWitness.terminalId&&!postWitness.r3Proof.cancelled&&!postWitness.r3Proof.f1.cancelled)&&
      (revisit||new Set([old.targetId,postWitness.targetId,targetId]).size===3)&&
      new Set([association.a,association.b,operationId]).size===3?
      {owner:old, a:association.a, b:association.b, bTerminal:postWitness.terminalId, revisit, sourceId,targetId}:null;
   const exactPost=()=>!!post&&exactA(old)&&post.owner===old&&post.a===association.a&&
      post.b===association.b&&post.sourceId===sourceId&&post.targetId===targetId&&!post.cancelled&&
      (!postChild||post===postParent&&(post.child===undefined||post.child===operationId));
   if(postChild&&!exactPost()){port.postMessage({kind:'D_RESULT',operationId,route,result:null});return;}
   if(postWitness?.terminalId&&!(!postChild&&postField&&post))postWitness=null;
   if(!postChild)postParent=null;
   if(sourceId===operationId&&!postField)postWitness=null;
   const transition=transitionFrom===undefined?null:spent.get(transitionFrom);
   const exactTransition=()=>!closed&&transition&&transition===lastAdmitted&&transition.admitted&&
     !transition.transitionCancelled&&transition.explicitlyRevoked&&transition.revoked&&transition.mode==='live'&&transition.targetId===targetId;
   if(transitionFrom!==undefined){
    if(predecessorId!==undefined||typeof transitionFrom!=='string'||sourceId!==operationId||transitionFrom===operationId||
       !exactTransition()||transition.transitionOperation&&transition.transitionOperation!==operationId){
     port.postMessage({kind:'D_RESULT',operationId,route,result:null});return;
    }
    transition.transitionOperation=operationId;
   }
   if(cleanField&&!cleanChild){
    const row=closureAttempt;
    const ticket={operationId};initialPending=ticket;
    const current=()=>!closed&&initialPending===ticket&&closureAttempt===row&&row.sealed&&!row.cancelled&&!pending&&!lastAdmitted;
    let accepted=false;
    try{
     const result=await accountingStore.successorIntake(route,cleanFrom,{kind:'ADMIT',binding:row.offer.newBinding,operation:operationId,current});
     accepted=result==='COMMITTED'&&current();
    }finally{initialPending=null;}
    if(!accepted){if(!closed)port.postMessage({kind:'D_RESULT',operationId,route,result:null});return;}
    row.operationId=operationId;row.targetId=targetId;
   }
   const queued=dataQueue.begin(port,operationId,sourceId,targetId,cleanField);
   if(!queued){port.postMessage({kind:'D_RESULT',operationId,route,result:null});return;}
   const {scope}=queued;
   const previous=predecessorId===undefined?null:spent.get(predecessorId);
   const exactPredecessor=()=>!closed&&previous&&previous===lastAdmitted&&previous.admitted&&
    ['live','replay'].includes(previous.mode)&&previous.explicitlyRevoked&&previous.revoked?previous:null;
   pending=true;
   let waiting=false;
   function wait(reason){
    waiting=true;
    report('DATA_STORE','WAIT_EXPECTED',reason,scope);
    if(sourceId!==operationId)report('DATA_STORE','WAIT_EXPECTED','RECOVERY_WAIT_BUDGET',scope);
    if(!closed)port.postMessage({kind:'D_DATA_WAIT',operationId,route,reason});
   }
   let committedLag=null,committedDiscovery=false,committedPost=false;
   function exactLag(proof){
    return !closed&&transitionFrom===undefined&&predecessorId===undefined&&sourceId!==operationId&&
     proof?.sourceId===sourceId&&proof.targetId===targetId&&proof.child===operationId&&!proof.cancelled&&
     proof.predecessor===lastAdmitted&&['live','replay'].includes(lastAdmitted?.mode)&&lastAdmitted.admitted&&
     lastAdmitted.revoked&&lastAdmitted.explicitlyRevoked===true;
   }
   const recoveredReplay=()=>exactLag(committedLag);
   async function claim(input,trace){
    if(transitionFrom!==undefined&&!exactTransition())return 'UNKNOWN_DENY';
    if(postChild&&!exactPost())return 'UNKNOWN_DENY';
    if(postChild)post.child=operationId;
    if(post&&exactPost())inFlightPost=post;
    if(discoveryChild&&!exactDiscovery())return 'UNKNOWN_DENY';
    if(discoveryChild){proof.child=operationId;inFlightDiscovery=proof;}
    if(initialProof)inFlightDiscoveryInitial=initialProof;
    const lag=lagParent;
    if(sourceId!==operationId&&lag?.sourceId===sourceId&&lag.targetId===targetId&&lag.child===undefined)
     lag.child=operationId;
    const allowPredecessorLag=!discovery&&exactLag(lag);
    if(allowPredecessorLag)inFlightLag=lag;
    const current=()=>!closed&&pending&&!spent.has(operationId)&&(!cleanField||!closureAttempt.cancelled)&&(!cleanChild||exactCleanChild())&&
      (transitionFrom===undefined||exactTransition())&&(!postChild||exactPost())&&
      (!discoveryChild||exactDiscovery())&&!initialProof?.cancelled&&(!allowPredecessorLag||exactLag(lag));
         if(cleanField&&(!closureAttempt.sealed||closureAttempt.cancelled))return 'UNKNOWN_DENY';
     if(cleanField&&dataQueue.hasOther(port))return 'DATA_SLOT_BUSY';
     const status=await reserve({...input,current,cleanFrom,cleanAdmission:cleanField?closureAttempt.offer.newBinding:undefined,allowPredecessorLag,allowDiscovery:discoveryChild||postChild,
      ...(postChild?{retiredDebit:{operationId:post.a,sourceId:old.sourceId,current:exactPost,...(post.revisit?{revisit:true,binding:old.r6Binding}:{})}}:{})},trace);
    if(status==='COMMITTED'){
     if(allowPredecessorLag)committedLag=lag;
     committedDiscovery=discoveryChild;
     committedPost=postChild;
     if(sourceId===operationId)postWitness=null;
     if(sourceId===operationId||discoveryChild)discoveryParent=null;
     if(sourceId===operationId||allowPredecessorLag)lagParent=null;
    }
    if(status==='COMMITTED'){
     if(offered)spent.get(offered).revoked=true;
     offered=null;spent.set(operationId,null);
     if(sourceId!==operationId)report('DATA_STORE','PASS','RECOVERY_RESERVED',scope);
    }
    if(status==='COMMITTED'&&cleanField&&closureAttempt.cancelled)return closed?'UNKNOWN_DENY':'CANCELLED_AFTER_RESERVE';
     if(status==='COMMITTED'&&postChild&&!exactPost())return post.cancelled&&!closed?'CANCELLED_AFTER_RESERVE':'UNKNOWN_DENY';
    if(status==='COMMITTED'&&((discoveryChild&&!exactDiscovery())||initialProof?.cancelled)){
     if(!closed&&(discoveryChild&&proof.cancelled||initialProof?.cancelled))return 'CANCELLED_AFTER_RESERVE';
     return 'UNKNOWN_DENY';
    }
    return status;
   }
   report('D_DATA','STARTED','DATA_RECEIVED',scope);
   function reply(result){
    report('D_RESULT',result?.status==='OK'?'PASS':result?'DENIED_POLICY':'UNKNOWN',result?'RESULT_GENERATED':'RESULT_NULL',scope);
    if(closed){report('D_RESULT','UNKNOWN','RESULT_DISCONNECTED',scope);return;}
    try{port.postMessage({kind:'D_RESULT',operationId,route,result});report('D_RESULT','PASS','RESULT_SENT',scope);}
    catch(error){report('D_RESULT','ERROR_UNEXPECTED','RESULT_SEND_FAILED',scope);throw error;}
   }
   const witnessOwner=lastAdmitted;
   if(!postField&&!discoveryField&&transitionFrom===undefined&&sourceId===operationId&&
      exactA(witnessOwner)&&targetId!==witnessOwner.targetId)witnessInFlight={owner:witnessOwner,operationId,targetId};
   let cleanR3=null;
   try{const op=createDataOperation({api,channel:port,operationId,sourceId,targetId,reserve:claim,settle:accountingStore.finishData,now:wakeHost.now,predecessorTarget:exactPredecessor,recoveredReplay,discoveryChildRequest:discoveryChild||postChild,
      cleanParentRequest:cleanField&&!cleanChild,cleanChildCurrent:cleanChild?durableCleanChild:null,
      postCurrent:cleanField?()=>!closed&&!closureAttempt.cancelled&&pending&&(!cleanChild||exactCleanChild()):postChild?()=>committedPost&&exactPost():null,
      observeCleanDenial:()=>{
       if(witnessInFlight&&!witnessInFlight.cancelled&&exactA(witnessOwner))postWitness=witnessInFlight;
       const f1=committedLag?.f1;
       if(!postField&&!discoveryField&&exactLag(committedLag)&&f1&&!f1.cancelled&&
          f1.owner===committedLag.predecessor&&exactA(f1.owner)&&f1.operationId===sourceId&&f1.targetId===targetId)
        cleanR3={owner:f1.owner,operationId:sourceId,targetId,terminalId:operationId,r3Proof:committedLag};
      },
      isDiscoveryParent:()=>discoveryInitial&&!initialProof.cancelled&&!closed&&lastAdmitted===null||!postChild&&exactPost(),
      isDiscoveryChild:()=>committedDiscovery&&exactDiscovery()||committedPost&&exactPost(),requiredReplay:transitionFrom!==undefined||cleanField,report,scope});
    if(!op)report('ROUTE_VALIDATE','DENIED_POLICY','SENDER_DENIED',scope);const outcome=op?await op.run():null;
        if(outcome?.waiting){wait(outcome.waiting);return;}
    if(cleanField&&!cleanChild&&outcome?.settledState==='SOURCE_NOT_READY'&&!closureAttempt.cancelled&&!closed)closureAttempt.terminal=true;
    if(cleanChild&&(!outcome?.qualified||!await durableCleanChild('READY')||!exactCleanChild())){reply(null);return;}
    if(postField&&outcome?.disposition==='SOURCE_DISCOVERY_ABSENCE'){
     if(postChild||!exactPost()){reply(null);return;}
     postParent=post;
     port.postMessage({kind:'D_RESULT',operationId,route,result:null,disposition:'POST_OWNER_SOURCE_ABSENCE'});return;
    }
    if(postChild&&(!committedPost||!exactPost()||outcome?.qualified!==true)){reply(null);return;}
    if(outcome?.disposition==='SOURCE_DISCOVERY_ABSENCE'){
     if(closed||!discoveryInitial||initialProof.cancelled||lastAdmitted!==null){reply(null);return;}
     discoveryParent=initialProof;
     port.postMessage({kind:'D_RESULT',operationId,route,result:null,disposition:'SOURCE_DISCOVERY_ABSENCE'});return;
    }
    if(discoveryChild&&(!committedDiscovery||!exactDiscovery()||outcome?.qualified!==true)){reply(null);return;}
    if(outcome?.disposition==='PREDECESSOR_TARGET_LAG'){
     if(closed||!exactPredecessor()){reply(null);return;}
     lagParent={sourceId,targetId,predecessor:previous,f1:witnessInFlight};
     report('D_RESULT','WAIT_EXPECTED','PREDECESSOR_TARGET_LAG',scope);
     port.postMessage({kind:'D_RESULT',operationId,route,result:null,disposition:outcome.disposition});
     return;
    }
    const result=outcome?.result??null;
    if(result?.mode==='replay'&&sourceId!==operationId&&!cleanChild&&!recoveredReplay()&&!(committedDiscovery&&exactDiscovery())&&!(committedPost&&exactPost())){reply(null);return;}
    const ackRequired=cleanChild||committedPost===true&&(!!post?.bTerminal||post?.revisit===true);
    if(outcome?.qualified===true&&result?.mode==='replay'){
     port.postMessage({kind:'D_RESULT',operationId,route,result,replayReady:true,...(ackRequired?{admissionAck:true}:{})});
    }else {
     reply(result);
     if(cleanR3&&exactLag(committedLag)&&!committedLag.f1.cancelled&&exactA(cleanR3.owner))postWitness=cleanR3;
    }
    if(outcome?.qualified===true&&!closed){spent.set(operationId,{targetId:result.targetId,sourceId,mode:result.mode,admitted:false,revoked:false,...(ackRequired?{ackRequired:true,lineage:post,...(cleanChild?{cleanAdmission:durableCleanChild,cleanCurrent:exactCleanChild}:{})}:{})});offered=operationId;}
   }catch{report('BOOTSTRAP','ERROR_UNEXPECTED','DATA_REPLY_EXCEPTION',scope);if(!closed)reply(null);}finally{if(postChild&&!waiting&&postParent===post)postParent=null;inFlightPost=null;witnessInFlight=null;inFlightLag=null;inFlightDiscovery=null;inFlightDiscoveryInitial=null;pending=false;dataQueue.end(queued,waiting);}
  });
  port.postMessage({kind:'D_ROUTE',route});
 });return true;
}
function connectDataChannel(api,document,report=()=>{}){
 if(contentChannels.has(document))return contentChannels.get(document);
 let promise;promise=new Promise(resolve=>{
  report('PORT_CONNECT','STARTED');
  let port;try{port=api.runtime.connect({name:'lf-d-secure-data-v1'});}catch(error){report('PORT_CONNECT','ERROR_UNEXPECTED','PORT_CONNECT_EXCEPTION');resolve(null);return;}
  const pending=new Map(),used=new Set(),accounts=new Map(),wakeListeners=new Set();const eligible=new Map();let route=null,closed=false,accountSequence=0,channel;
  function account(generation,action,operation,delay){if(closed||!route||((action==='CLAIM'||action==='BEGIN')&&eligible.get(generation)?.()!==true))return Promise.resolve('UNKNOWN_DENY');return new Promise(done=>{const requestId=++accountSequence;accounts.set(requestId,done);try{port.postMessage({kind:'D_ACCOUNT',requestId,generation,action,operation,...(action==='SETTLE'?{delay}:{})});}catch{report('ACCOUNTING','ERROR_UNEXPECTED','ACCOUNT_SEND_EXCEPTION');accounts.delete(requestId);done('UNKNOWN_DENY');}});}
  port.onDisconnect.addListener(()=>{report('PORT_CONNECT','UNKNOWN','PORT_DISCONNECTED');closed=true;eligible.clear();if(contentChannels.get(document)===promise)contentChannels.delete(document);for(const f of wakeListeners)try{f('DISCONNECTED');}catch{}wakeListeners.clear();for(const r of accounts.values())r('UNKNOWN_DENY');accounts.clear();for(const {done,scope} of pending.values()){report('D_RESULT','UNKNOWN','RESULT_DISCONNECTED',scope);done({kind:'TRANSPORT_UNKNOWN'});}pending.clear();if(!route)resolve(null);});
  port.onMessage.addListener(packet=>{
   if(closed)return;
   if(packet?.kind==='D_BUDGET_WAKE'){if(route)for(const f of wakeListeners)try{f(packet.budget);}catch{}return;}
   if(packet?.kind==='D_ACCOUNT_RESULT'){const done=accounts.get(packet.requestId);if(done){accounts.delete(packet.requestId);done(['COMMITTED','NO_DEBIT','ALREADY_SPENT'].includes(packet.status)?packet.status:'UNKNOWN_DENY');}return;}
   if(!route){if(packet?.kind!=='D_ROUTE')return;const c=validateEnvelope({version:1,operationId:'0'.repeat(32),route:packet.route,result:{status:'ERROR',stage:'COORDINATOR',code:'PERMIT_DENIED'}});if(!c.valid||c.value.route.frameId!==0){report('ROUTE_VALIDATE','DENIED_POLICY','ROUTE_MISMATCH');port.disconnect();return;}route=Object.freeze(c.value.route);
    report('PORT_CONNECT','PASS');report('ROUTE_VALIDATE','PASS');
    channel=Object.freeze({route,get closed(){return closed;},close(){if(!closed)port.disconnect();},onWake(f){if(typeof f!=='function')return ()=>{};wakeListeners.add(f);return ()=>wakeListeners.delete(f);},bound(generation){return Object.freeze({claim:({key})=>account(generation,'CLAIM',key),settle:({key,delay})=>account(generation,'SETTLE',key,delay),beforeDispatch:({key})=>account(generation,'BEGIN',key),noEmission:({key})=>account(generation,'NO_EMISSION',key),unknown:key=>account(generation,'UNKNOWN',key)});},cancelData(operationId){if(!closed)try{port.postMessage({kind:'D_DATA_CANCEL',operationId});}catch{}},request(operationId,scope,sourceId,predecessorId){ report('D_DATA','STARTED','DATA_PREPARE',scope);if(closed||used.has(operationId)){report('D_DATA','DENIED_POLICY',closed?'DATA_PORT_CLOSED':'DATA_ID_REUSED',scope);return Promise.resolve({kind:closed?'TRANSPORT_UNKNOWN':'POLICY_DENIED'});}used.add(operationId);return new Promise(done=>{pending.set(operationId,{done,scope,predecessorId});try{port.postMessage({kind:'D_DATA',operationId,sourceId,targetId:scope.targetId,...(predecessorId===undefined?{}:{predecessorId})});report('D_DATA','PASS',sourceId===operationId?'DATA_SENT':'RECOVERY_DATA_SENT',scope);}catch{report('D_DATA','ERROR_UNEXPECTED','DATA_SEND_EXCEPTION',scope);pending.delete(operationId);done({kind:'TRANSPORT_UNKNOWN'});}});}});
    channelControls.set(channel,{eligible,post(packet){if(closed)return false;try{port.postMessage(packet);return true;}catch{return false;}}});
    resolve(channel);return;
   }
   if(packet?.kind==='D_DATA_WAIT'){
    const entry=pending.get(packet.operationId);
    if(!entry||!['tabId','frameId','documentId'].every(k=>route[k]===packet.route?.[k])||
       !['DATA_SLOT_BUSY','DATA_CADENCE_WAIT'].includes(packet.reason))return;
    pending.delete(packet.operationId);used.delete(packet.operationId);
    report('D_DATA','WAIT_EXPECTED',packet.reason,entry.scope);
    entry.done({kind:'WAIT_DATA_BUDGET'});return;
   }
   if(packet?.kind!=='D_RESULT')return;
   const entry=pending.get(packet.operationId);if(!entry){report('D_RESULT','DENIED_POLICY','RESULT_ORPHAN');return;}
   const {done,scope}=entry;pending.delete(packet.operationId);report('D_RESULT','STARTED','RESULT_RECEIVED',scope);
   if(Object.hasOwn(packet,'disposition')){
    if(entry.predecessorId===undefined||packet.disposition!=='PREDECESSOR_TARGET_LAG'||packet.result!==null||
       Reflect.ownKeys(packet).length!==5||!['tabId','frameId','documentId'].every(k=>route[k]===packet.route?.[k])){
     done({kind:'POLICY_DENIED'});return;
    }
    report('D_RESULT','WAIT_EXPECTED','PREDECESSOR_TARGET_LAG',scope);
    done({kind:'PREDECESSOR_TARGET_LAG'});return;
   }
   const c=validateEnvelope({version:1,operationId:packet.operationId,route:packet.route,result:packet.result});
   if(!c.valid||!['tabId','frameId','documentId'].every(k=>route[k]===c.value.route[k])||c.value.result.status!=='OK'){const why=packet.result===null?'RESULT_NULL':!c.valid?'RESULT_SCHEMA_INVALID':!['tabId','frameId','documentId'].every(k=>route[k]===c.value.route[k])?'RESULT_ROUTE_MISMATCH':c.value.result.code;
    report('D_RESULT',why==='RESULT_NULL'?'UNKNOWN':'DENIED_POLICY',why,scope);
    done(packet.result===null ? {kind:'TRANSPORT_UNKNOWN'} :
      !c.valid||why==='RESULT_ROUTE_MISMATCH' ? {kind:'POLICY_DENIED'} : classifyEnvelope(c.value.result));
    return;}
   report('D_RESULT','PASS','RESULT_VALID',scope);
   const result=Object.freeze(c.value.result);dataReceipts.set(result,{operationId:packet.operationId,route,channel});done(classifyEnvelope(result));
  });
 });contentChannels.set(document,promise);
 const remove=()=>{if(contentChannels.get(document)===promise)contentChannels.delete(document);};
 void promise.then(value=>{if(!value||value.closed)remove();},remove);return promise;
}
function installPersistentDataWorker(api,{indexedDB,workerGlobal=globalThis,report=()=>{}}){
 report('WORKER_START','STARTED');
 try{
 if(typeof workerGlobal.performance?.now!=='function'||typeof workerGlobal.crypto?.randomUUID!=='function'||typeof workerGlobal.setTimeout!=='function'||typeof workerGlobal.clearTimeout!=='function'||!indexedDB||typeof indexedDB.open!=='function'){report('WORKER_START','DENIED_POLICY','WORKER_API_UNAVAILABLE');return false;}
 // Capture trusted Worker intrinsics once, never Content/page or wall time.
 const now=workerGlobal.performance.now.bind(workerGlobal.performance),incarnation=workerGlobal.crypto.randomUUID();
 const store=require("./persistent-store.js").createPersistentStore({indexedDB,now,incarnation,report});
 const installed=installDataWorker(api,(request,trace)=>store.data(request,trace),store,{now,set:workerGlobal.setTimeout.bind(workerGlobal),clear:workerGlobal.clearTimeout.bind(workerGlobal)},report);
 if(installed)report('WORKER_START','PASS');return installed;
 }catch(error){report('WORKER_START','ERROR_UNEXPECTED','STARTUP_EXCEPTION');throw error;}
}
module.exports=Object.freeze({inspectSender,observe,observeTarget,admit,confirmAdmission,revokeAdmission,abandonUnclaimed,current,inspect,mint,consume,ownerFacts,recognizeSample,envelope,retire,bindOwner,createDataOperation,installDataWorker,installPersistentDataWorker,connectDataChannel});
