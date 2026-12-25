'use strict';
// The Worker side of the read authority: who may connect, which operation may run, and which ledger entry it uses.
const {validateEnvelope}=require('./bootstrap-contract.js');
const {createBootstrapCourier}=require('./bootstrap-coordinator.js');
const {startWord}=require('./status-log.js');
const dataReceipts=new WeakMap();
const installedWorkers=new WeakSet();
function inspectSender(sender,extensionId){
 try{const route={tabId:sender.tab.id,frameId:sender.frameId,documentId:sender.documentId};
  const u=new URL(sender.url);if(sender.id!==extensionId||route.frameId!==0||u.protocol!=='https:'||!['www.youtube.com','youtube.com'].includes(u.hostname)||u.port||u.username||u.password)return null;
  const c=validateEnvelope({version:1,operationId:'0'.repeat(32),route,result:{status:'ERROR',stage:'COORDINATOR',code:'PERMIT_DENIED'}});
  return c.valid?Object.freeze(c.value.route):null;
 }catch{return null;}
}
function createDataOperation({api,channel,operationId,sourceId,targetId,reserve,settle,now,predecessorTarget,recoveredReplay,isDiscoveryParent=()=>false,isDiscoveryChild=()=>false,discoveryChildRequest=false,postCurrent=null,observeCleanDenial=null,requiredReplay=false,cleanParentRequest=false,cleanChildCurrent=null,explain=null,leftover=false}){
 const route=inspectSender(channel?.sender,api?.runtime?.id);if(!route||channel.name!=='lf-d-secure-data-v1'||!/^[a-f0-9]{32}$/.test(operationId))return null;
 let used=false,answer=null,verdict=null,completedAt=null,barAbsent=false,mainInvoked=false,dispatchExcluded=false,excludedAfterPermit=false,pageWord=null;
 // For the log alone. It is a listed word or nothing, and no answer depends on it.
 const because=word=>{try{if(startWord(word))explain?.(word);}catch{}};
 const privateChannel={sender:channel.sender,onDisconnect:channel.onDisconnect,postMessage(packet){const c=validateEnvelope(packet);
  if(!c.valid||packet.operationId!==operationId||!['tabId','frameId','documentId'].every(k=>packet.route[k]===route[k])){return;}
  if(packet.result.status!=='OK'){answer=Object.freeze(c.value.result);return;}
  answer=Object.freeze(c.value.result);dataReceipts.set(answer,{operationId,route});}};
 const scripting={async executeScript(request){
  if(dispatchExcluded)throw Error('DATA dispatch excluded');
  if(cleanChildCurrent&&!(await cleanChildCurrent('RESERVED'))||postCurrent&&!postCurrent()){excludedAfterPermit=true;throw Error('DATA dispatch excluded');}
  mainInvoked=true;
  const results=await api.scripting.executeScript(request);
  completedAt=now();
  try{const page=results[0].result;if(page.status==='ERROR'&&startWord(page.code))pageWord=page.code;}catch{}
  return results;
 }};
 const courier=createBootstrapCourier({scripting,extensionId:api.runtime.id,channel:privateChannel,operationId,leftover,noteConversationBarAbsence:()=>{barAbsent=true;},
  async consumePermit(){if(used)return false;used=true;try{verdict=await reserve({kind:'DATA_ONLY',operationId,sourceId,targetId,route});
    return verdict==='COMMITTED';}catch{return false;}}});
 return Object.freeze({async run(){const outcome=await courier.dispatch();
  if(['DATA_SLOT_BUSY','DATA_CADENCE_WAIT','DATA_HOLD_WAIT'].includes(verdict))return {waiting:verdict};
  if(verdict==='CANCELLED_AFTER_RESERVE'||verdict==='COMMITTED'&&excludedAfterPermit){
   because('OPERATION_ENDED');
   // The original one-use Courier has returned without a permit.
   dispatchExcluded=true;
   if(mainInvoked)return {result:null};
   const terminalAt=now();
   if(await settle({route,operationId,result:'DENIED',completedAt:terminalAt})!=='COMMITTED'){
    return {result:null};
   }
   return {result:null};
  }
  if(verdict!=='COMMITTED'){because('LEDGER_DENIED');return {result:answer};}
  if(completedAt===null){
   because('INJECTION_FAILED');
   return {result:null};
  }
  const qualified=(!discoveryChildRequest||isDiscoveryChild()&&answer?.mode==='replay')&&answer?.status==='OK'&&answer.targetId===targetId&&(!requiredReplay&&answer.mode==='live'||answer.mode==='replay'&&(sourceId===operationId||(requiredReplay?cleanChildCurrent&&await cleanChildCurrent('RESERVED'):recoveredReplay()||isDiscoveryChild())));
  const previous=predecessorTarget();
  const lag=sourceId===operationId&&previous!==null&&previous.targetId!==targetId&&
   answer?.status==='OK'&&answer.mode===previous.mode&&answer.targetId===previous.targetId;
  const cleanAbsence=barAbsent&&answer?.stage==='MAIN'&&answer.code==='INVALID_SOURCE';
  const absence=cleanAbsence&&isDiscoveryParent();
  const state=qualified?'READY':lag?'PREDECESSOR_TARGET_LAG':absence?'SOURCE_DISCOVERY_ABSENCE':
   answer?.stage==='MAIN'&&answer.code==='SOURCE_NOT_READY'?'SOURCE_NOT_READY':
   answer?.stage==='MAIN'&&answer.code==='BROADCAST_WAITING'&&!requiredReplay&&!discoveryChildRequest?'BROADCAST_WAITING':'DENIED';
  if(!qualified)because(answer===null?'OPERATION_ENDED':answer.status!=='OK'?answer.stage==='MAIN'?pageWord:answer.code:answer.targetId!==targetId?'TARGET_DIFFERS':'MODE_NOT_ALLOWED');
  if(await settle({route,operationId,result:state,completedAt})!=='COMMITTED'){
   if(qualified)because('LEDGER_UNSETTLED');
   return {result:null};
  }
  if(cleanAbsence&&state==='DENIED')observeCleanDenial?.();
  return absence?{disposition:'SOURCE_DISCOVERY_ABSENCE'}:lag?{disposition:'PREDECESSOR_TARGET_LAG'}:{result:requiredReplay&&!qualified&&!(cleanParentRequest&&state==='SOURCE_NOT_READY')?null:answer,qualified,settledState:state};},route});
}
// Whether a Document still exists, by the word of the browser and in its exact words only: true, it does not. A page that
// is kept in memory, one that cannot be reached and any other answer are not an end. The script that is run does nothing.
async function documentGone(api,{tabId,documentId}) {
    try{await api.scripting.executeScript({target:{tabId,documentIds:[documentId]},func:()=>true});return false;}
    catch(error){
        const said=typeof error?.message==='string'?error.message.replace(/\.$/,''):'';
        return said==='No tab with id: '+tabId||said==='No document with id '+documentId+' in tab with id '+tabId;
    }
}
// Whose turn the shared READ is, among the tabs that asked for it and found it taken. It only ever defers a claim: the
// ledger alone decides when a READ may start, and nothing here makes one start earlier or lets two run.
// The tab in front that waited longest goes first, of those whose own delay is over. A tab whose turn it is gets a moment to
// answer; one that is paused, closed or no longer due does not, and the next one goes. A hidden tab lets each waiting tab in
// front go once.
// The ledger lets a tab read once before its own delay is over, and the others then wait again. While another tab in front
// is about to read, that is left out.
const TURN_MS=250,SOON_MS=2500;
function createReadTurns(store,host,wakeAll) {
    const waiting=new Map();
    let asked=null,timer=null;
    const wakeLater=()=>{
        if(timer!==null)return;
        timer=host.set(()=>{timer=null;wakeAll();},TURN_MS);
    };
    return {
        // True: another tab goes first and this one waits.
        async yields(port,route,hidden,early) {
            if(!host)return false;
            const now=host.now(),own=waiting.get(port)??{route,since:now,hidden,passed:new WeakSet()};
            own.hidden=hidden;
            // The longest waiting tab in front that goes before this one and may read within the given time.
            const rows=[...waiting].filter(([other,row])=>other!==port&&!row.hidden);
            const goes=row=>own.hidden?!own.passed.has(row[0]):row[1].since<own.since;
            if(!rows.some(goes))return false;
            const waits=await store.waits([route,...rows.map(([,row])=>row.route)]);
            if(!Array.isArray(waits))return false;
            const due=new Map(rows.map(([other],i)=>[other,waits[i+1]]));
            const before=within=>[...waiting].filter(row=>row[0]!==port&&!row[1].hidden&&goes(row)&&due.get(row[0])<=within)
                .sort((a,b)=>a[1].since-b[1].since)[0]??null;
            if(waits[0]!==0)return early===true&&!!before(SOON_MS);
            for(let next;(next=before(0));) {
                if(asked?.port!==next[0]) {
                    asked={port:next[0],at:host.now()};
                    try{next[0].postMessage({kind:'D_BUDGET_WAKE',budget:'READ'});}catch{}
                }
                if(host.now()-asked.at<TURN_MS){waiting.set(port,own);wakeLater();return true;}
                waiting.delete(next[0]);asked=null;
            }
            return false;
        },
        waits(port,route,hidden) {
            const row=waiting.get(port);
            if(row)row.hidden=hidden;else waiting.set(port,{route,since:host?.now()??0,hidden,passed:new WeakSet()});
        },
        went(port) {
            for(const row of waiting.values())if(row.hidden)row.passed.add(port);
            waiting.delete(port);if(asked?.port===port)asked=null;
        },
        left(port){waiting.delete(port);if(asked?.port===port)asked=null;},
        routes:()=>[...waiting.values()].map(row=>row.route)
    };
}
// The shared places that a page which is gone can still hold, given back when the browser confirms that it is gone. It is
// asked when a tab found a place taken, a few times more while tabs wait, and never on its own.
const ASK_MS=2000,ASK_AGAIN_MS=10000,ASK_TIMES=6;
function createHeldPlaces(api,store,host,connected,changed) {
    let busy=false,askedAt=-Infinity,again=0,timer=null;
    async function look(fromTimer=false) {
        if(busy||!host||!store?.holders)return;
        if(!fromTimer){if(host.now()-askedAt<ASK_MS)return;again=ASK_TIMES;}
        busy=true;askedAt=host.now();
        let open=false,released=false;
        try{
            const list=await store.holders();
            for(const held of Array.isArray(list)?list:[]) {
                // A connected page answers for its own READs.
                if(connected(held.route))continue;
                if(await documentGone(api,held.route)!==true){open=true;continue;}
                if(!connected(held.route)&&await store.releaseGone(held.key)==='RELEASED')released=true;
            }
        }catch{}finally{busy=false;}
        if(released)changed();
        if(open&&again>0&&timer===null){again--;timer=host.set(()=>{timer=null;void look(true);},ASK_AGAIN_MS);}
    }
    return {look:()=>void look()};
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
            row = {port, operationId, sourceId, targetId, cleanOnly, waiting: false, notified: false};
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
const HOLD_STEP_MS=5000;
// A page that ended may add how long the server asked to wait. It can only make the quarantine longer.
const endedShape=request=>{const n=Reflect.ownKeys(request).length;return n===4||n===5&&Number.isSafeInteger(request.delay)&&request.delay>=60000&&request.delay<=2147483647;};
function installDataWorker(api,reserve,accountingStore=null,wakeHost=null){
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
 const ports=new Set(),dataQueue=createDataWaitQueue(accountingStore,wakeHost);let wakeTimer=null,wakeAt=Infinity,holdTimer=null;
 const connected=route=>[...pages.values()].some(r=>['tabId','frameId','documentId'].every(k=>r[k]===route[k])),pages=new Map();
 const heldPlaces=createHeldPlaces(api,accountingStore,wakeHost,connected,()=>{dataQueue.wake();void planWake().catch(()=>{});});
 // While a quarantine runs, what is left of it is written down now and then. The Worker is not kept alive for that.
 async function watchHold(){
  if(holdTimer!==null||!wakeHost)return;
  holdTimer=0;
  let rest=null;try{rest=await accountingStore.keepHold();}catch{}
  holdTimer=rest>0?wakeHost.set(()=>{holdTimer=null;void watchHold();},Math.min(HOLD_STEP_MS,rest)):null;
 }
 async function planWake(){if(!wakeHost||!accountingStore?.nextWakeDelay)return;void watchHold();let delay;try{delay=await accountingStore.nextWakeDelay(turns.routes());}catch{return;}if(typeof delay!=='number'||!Number.isFinite(delay)||delay<0)return;const at=wakeHost.now()+delay;if(wakeTimer!==null&&wakeAt<=at)return;if(wakeTimer!==null)wakeHost.clear(wakeTimer);wakeAt=at;wakeTimer=wakeHost.set(()=>{wakeTimer=null;wakeAt=Infinity;wakeAll();},delay);}
 function wakeAll(){for(const p of ports)try{p.postMessage({kind:'D_BUDGET_WAKE',budget:'READ'});}catch{}}
 const turns=createReadTurns(accountingStore,wakeHost,wakeAll);
 // The last word of a page that the browser takes into its memory: its open request ended in it. The browser says which page
 // speaks, only that page got the binding, and it counts once every connection of the page is closed, so that nothing of
 // that generation can start any more.
 const partings=new Map();
 api.runtime.onMessage?.addListener((request,sender)=>{
  if(request?.kind!=='D_PAGE_KEPT'||!accountingStore?.releaseEnded)return;
  // The top frame of a page in that memory has another number. Its Document is the same, and the ledger compares that.
  const route=inspectSender(sender?.documentLifecycle==='cached'?{id:sender.id,url:sender.url,tab:sender.tab,documentId:sender.documentId,frameId:0}:sender,api.runtime.id);
  if(!route||!endedShape(request)||!/^[a-f0-9]{32}$/.test(request.generation)||!/^[a-f0-9]{32}$/.test(request.binding))return;
  const {generation,epoch,binding,delay}=request;
  const part=()=>{
   if(connected(route))return;
   partings.delete(route.documentId);
   void (async()=>{
    let status=null;
    try{status=await accountingStore.releaseEnded({route,generation,binding:{id:binding,epoch},delay,current:()=>!connected(route)});}catch{}
    if(status==='RELEASED'){dataQueue.wake();void planWake().catch(()=>{});}
   })();
  };
  partings.set(route.documentId,part);part();
 });
 api.runtime.onConnect.addListener(port=>{
  const readOnly=port.name==='lf-d-secure-r6-read-v1';
  if(!readOnly&&port.name!=='lf-d-secure-data-v1')return;
  const route=inspectSender(port.sender,api.runtime.id);if(!route){port.disconnect();return;}
  if(!readOnly)ports.add(port);pages.set(port,route);let challenge=null,closureAttempt=null,handoff=null,initialPending=null,cutoverSerial=null,closed=false,pending=false,offered=null;const spent=new Map();let lastAdmitted=null,lagParent=null,inFlightLag=null,discoveryParent=null,inFlightDiscovery=null,inFlightDiscoveryInitial=null,postWitness=null,witnessInFlight=null,postParent=null,inFlightPost=null;port.onDisconnect.addListener(()=>{closed=true;ports.delete(port);pages.delete(port);partings.get(route.documentId)?.();turns.left(port);dataQueue.remove(port);verifier?.close(port);liveVerifier?.close(port);closureVerifier?.close(port);handoffVerifier?.close(port);
  });
  port.onMessage.addListener(async request=>{
   if(readOnly){
    if(closed)return;
    if(request?.kind==='D_R6_START'){
     if(challenge||offered||Reflect.ownKeys(request).length!==3||!/^[a-f0-9]{32}$/.test(request.generation)||
        !/^[a-f0-9]{32}$/.test(request.attempt))return;
     const current=()=>!closed&&!offered;
     const row={current,generation:request.generation,attempt:request.attempt};
     challenge=row;
     let durable;
     try{durable=await accountingStore.readTransport({route,generation:row.generation,current});}
     catch{return;}
     if(challenge!==row||!current())return;
     if(!durable||typeof durable!=='object')return;
     const suffix=durable.lastOperation.slice(row.generation.length+6);
     if(!durable.lastOperation.startsWith(row.generation+':READ:')||!/^[1-9][0-9]*$/.test(suffix)||
        !Number.isSafeInteger(Number(suffix)))return;
     row.policy=durable.policy;
     row.verifier=row.policy==='LIVE_READ'?liveVerifier:verifier;
     const offer=row.verifier?.issue({port,route,generation:row.generation,attempt:row.attempt,record:durable,current});
     if(!offer)return;
     row.offer=offer;row.lastOperation=durable.lastOperation;row.serial=Number(suffix);
     try{
      port.postMessage({kind:'D_R6_CHALLENGE',offer});
     }catch{}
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
   // The page says that everything of one of its generations ended in it. Which page speaks is the word of the browser, and
   // which generation the binding that only this page got. Nothing is given back that the ledger does not find held by it.
   if(request?.kind==='D_READ_ENDED'){
    if(closed||!endedShape(request)||!/^[a-f0-9]{32}$/.test(request.generation)||!/^[a-f0-9]{32}$/.test(request.binding))return;
    const {generation}=request,record=spent.get(generation);
    if(record&&(!record.revoked||offered===generation))return;
    let status='UNKNOWN_DENY';
    try{status=await accountingStore.releaseEnded({route,generation,binding:{id:request.binding,epoch:request.epoch},delay:request.delay,current:()=>!closed});}catch{}
    if(!closed)try{port.postMessage({kind:'D_READ_ENDED_ACK',generation,status});}catch{}
    if(status==='RELEASED'){dataQueue.wake();void planWake().catch(()=>{});}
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
     const observed={reason:'ENROLL_UNCLASSIFIED'};
     const enrollment=await accountingStore.enrollTransport({route,generation,policy,binding:token.id,verifier:request.verifier,closureVerifier:request.closureVerifier,handoffVerifier:request.handoffVerifier,current,observed});
     if(enrollment==='COMMITTED'&&current()){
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
     !['CLAIM','SETTLE','BEGIN','NO_EMISSION','UNKNOWN','READBACK','EXCLUDED_FETCH','INVOCATION','FAIL'].includes(request.action)||Reflect.ownKeys(request).some(k=>!['kind','requestId','generation','operation','action','delay','mode','retainTerminal','localOnly','derived','background','predecessor','episode','epoch','binding','failure'].includes(k))){return;}
    if(Object.hasOwn(request,'background')&&!(request.action==='CLAIM'&&request.mode==='live'&&request.background===true))return;
    if(Object.hasOwn(request,'failure')!==(request.action==='FAIL'))return;
    if(Object.hasOwn(request,'retainTerminal')&&(request.action!=='SETTLE'||request.retainTerminal!==true))return;
    let status='UNKNOWN_DENY',yielded=false;try{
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
     const special=['READBACK','EXCLUDED_FETCH','INVOCATION','FAIL'].includes(request.action);
     const live=generation?.mode==='live';
     const liveRetiring=live&&generation.revoked&&generation.explicitlyRevoked===true;
     const liveInvocation=live&&request.action==='INVOCATION'&&!generation.revoked&&offered===request.generation;
     if(request.action==='FAIL'){
      if(bound&&generation?.admitted&&exact&&Reflect.ownKeys(request).length===9&&recovery.beginCommitted&&recovery.invoking&&
         !recovery.settleInvoked&&!recovery.closing){
       recovery.closing=true;
       status=await bound.fail({key:request.operation,delay:request.delay,failure:request.failure});
      }
     }else if(special){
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
     const localOnly=Object.hasOwn(request,'localOnly');
     if(localOnly&&!(request.localOnly===true&&live&&expected?.policy==='LIVE_READ'&&
        bound&&exact&&generation.admitted&&request.action==='SETTLE'&&request.delay===null&&
        Reflect.ownKeys(request).length===9&&recovery.beginCommitted&&recovery.invoking&&
        !recovery.settleInvoked&&!recovery.closing&&startCurrentForSettlement()))throw Error('DENIED');
     const normalLiveProof=live&&expected?.policy==='LIVE_READ'&&exact&&request.action==='SETTLE'&&
        request.retainTerminal===true&&recovery.beginCommitted&&recovery.invoking&&!recovery.settleInvoked&&!recovery.closing
        ? startCurrentForSettlement : undefined;
     const derived=Object.hasOwn(request,'derived');
     if(derived&&!(request.derived===true&&!localOnly&&normalLiveProof&&bound&&generation.admitted&&
        !liveRetiring&&startCurrentForSettlement()&&Number.isSafeInteger(request.delay)&&
        request.delay>=1000&&request.delay<=2147483647&&Reflect.ownKeys(request).length===10))throw Error('DENIED');
     function startCurrentForSettlement(){
       return !closed&&!generation.revoked&&offered===request.generation&&generation===lastAdmitted&&
          generation.recovery===recovery&&generation.r6Binding===expected;
     }
     if(bound&&episodeOK&&(!hasPredecessor||qualifiesPredecessor)&&generation?.admitted&&(!starts||!generation.revoked&&offered===request.generation&&request.mode===generation.mode)){const methods={CLAIM:()=>bound.claim({key:request.operation,predecessor:qualifiesPredecessor?request.predecessor:undefined,episode:hasEpisode?request.episode:undefined,current:cadenceCurrent}),SETTLE:()=>bound.settle({key:request.operation,delay:request.delay,normalLiveProof,derived,localCurrent:localOnly?startCurrentForSettlement:undefined,retainTerminal:request.retainTerminal===true&&exact&&(generation.mode==='replay'||liveRetiring)&&recovery.invoking}),BEGIN:()=>bound.beforeDispatch({key:request.operation,current:startCurrent,closeRevoked}),NO_EMISSION:()=>bound.noEmission({key:request.operation}),UNKNOWN:()=>bound.unknown(request.operation)};const track=(generation.mode==='replay'||live)&&request.operation.startsWith(request.generation+':READ:')&&
       /^[1-9][0-9]*$/.test(request.operation.slice(request.generation.length+6));
      if(live&&request.retainTerminal===true&&(!track||!exact||!recovery.invoking||!liveRetiring&&!normalLiveProof))
       throw Error('LIVE_RETIREMENT_SETTLEMENT_DENIED');
      if(track&&exact&&request.action==='SETTLE')recovery.settleInvoked=true;
      const retainedSettle=track&&exact&&recovery.invoking&&request.action==='SETTLE'&&request.retainTerminal===true;
      if(!retainedSettle||!recovery.settlement){
       const claim=request.action==='CLAIM',hidden=request.background===true;
       yielded=claim&&await turns.yields(port,route,hidden,hasPredecessor);
       const completion=yielded?'NO_DEBIT':methods[request.action]();
       // Register before yielding so an adjacent READBACK sees this exact SETTLE.
       if(retainedSettle)recovery.settlement=completion;
       status=await completion;
       if(claim&&status==='COMMITTED')turns.went(port);
       else if(claim&&status==='NO_DEBIT'&&startCurrent()){turns.waits(port,route,hidden);heldPlaces.look();}
       else if(claim)turns.left(port);
      }
      if(track&&status==='COMMITTED'&&request.action==='CLAIM'&&hasEpisode)generation.cadenceEpisode=request.episode;
      if(track&&status==='COMMITTED'&&request.action==='CLAIM')
       generation.recovery={operation:request.operation,beginCommitted:false,invoking:false,settleInvoked:false,closing:false,readback:false};
      if(track&&exact&&status==='COMMITTED'&&request.action==='BEGIN')recovery.beginCommitted=true;
     }
     }
    }catch{}
    if(!closed){
     port.postMessage({kind:'D_ACCOUNT_RESULT',requestId:request.requestId,status});
    }
    if(request.localOnly===true)return;
    if(status==='COMMITTED'&&['SETTLE','NO_EMISSION','EXCLUDED_FETCH','FAIL'].includes(request.action))dataQueue.wake();
     if(status==='NO_DEBIT'&&!yielded||status==='COMMITTED'&&['SETTLE','NO_EMISSION','EXCLUDED_FETCH','FAIL'].includes(request.action))void planWake().catch(()=>{});return;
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
   // One more look after an answer that the broadcast has not started. The ledger decides: each such answer is followed once, up to a fixed number.
   const waitedFrom=request?.waitedFrom,waitedField=!!request&&Object.hasOwn(request,'waitedFrom');
   if(waitedField&&(typeof waitedFrom!=='string'||!/^[a-f0-9]{32}$/.test(waitedFrom)||waitedFrom===request.operationId||
      request.sourceId===request.operationId||cleanField||postField||discoveryField||predecessorId!==undefined||transitionFrom!==undefined))return;
   // The page is not sure that the video before has left the player. It makes the look stricter and permits nothing.
   const leftoverField=!!request&&Object.hasOwn(request,'leftover');
   if(leftoverField&&request.leftover!==true)return;
   if(closed||initialPending||pending||!request||Reflect.ownKeys(request).length!==4+Number(leftoverField)+Number(predecessorId!==undefined)+Number(transitionFrom!==undefined)+Number(discoveryField)+Number(postField)+Number(cleanField)+Number(waitedField)||
       (discoveryField&&(discovery!==true||predecessorId!==undefined||transitionFrom!==undefined||lastAdmitted!==null))||
       (predecessorId!==undefined&&(!/^[a-f0-9]{32}$/.test(predecessorId)||request.operationId!==request.sourceId))||request.kind!=='D_DATA'||typeof request.targetId!=='string'||!request.targetId||request.targetId.length>1024||typeof request.sourceId!=='string'||!/^[a-f0-9]{32}$/.test(request.sourceId)||typeof request.operationId!=='string'||!/^[a-f0-9]{32}$/.test(request.operationId)||spent.has(request.operationId)){return;}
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
   const previous=predecessorId===undefined?null:spent.get(predecessorId);
   const exactPredecessor=()=>!closed&&previous&&previous===lastAdmitted&&previous.admitted&&
    ['live','replay'].includes(previous.mode)&&previous.explicitlyRevoked&&previous.revoked?previous:null;
   pending=true;
   let waiting=false;
   function wait(reason){
    waiting=true;
    if(!closed)port.postMessage({kind:'D_DATA_WAIT',operationId,route,reason});
    if(reason==='DATA_HOLD_WAIT')void watchHold();else if(reason==='DATA_SLOT_BUSY')heldPlaces.look();
   }
   let committedLag=null,committedDiscovery=false,committedPost=false;
   function exactLag(proof){
    return !closed&&transitionFrom===undefined&&predecessorId===undefined&&sourceId!==operationId&&
     proof?.sourceId===sourceId&&proof.targetId===targetId&&proof.child===operationId&&!proof.cancelled&&
     proof.predecessor===lastAdmitted&&['live','replay'].includes(lastAdmitted?.mode)&&lastAdmitted.admitted&&
     lastAdmitted.revoked&&lastAdmitted.explicitlyRevoked===true;
   }
   const recoveredReplay=()=>exactLag(committedLag);
   async function claim(input){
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
     const status=await reserve({...input,current,cleanFrom,cleanAdmission:cleanField?closureAttempt.offer.newBinding:undefined,allowPredecessorLag,allowDiscovery:discoveryChild||postChild,...(waitedField?{waitedFrom}:{}),
      ...(postChild?{retiredDebit:{operationId:post.a,sourceId:old.sourceId,current:exactPost,...(post.revisit?{revisit:true,binding:old.r6Binding}:{})}}:{})});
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
    }
    if(status==='COMMITTED'&&cleanField&&closureAttempt.cancelled)return closed?'UNKNOWN_DENY':'CANCELLED_AFTER_RESERVE';
     if(status==='COMMITTED'&&postChild&&!exactPost())return post.cancelled&&!closed?'CANCELLED_AFTER_RESERVE':'UNKNOWN_DENY';
    if(status==='COMMITTED'&&((discoveryChild&&!exactDiscovery())||initialProof?.cancelled)){
     if(!closed&&(discoveryChild&&proof.cancelled||initialProof?.cancelled))return 'CANCELLED_AFTER_RESERVE';
     return 'UNKNOWN_DENY';
    }
    return status;
   }
   function reply(result){
    if(closed){return;}
    try{port.postMessage({kind:'D_RESULT',operationId,route,result});}
    catch(error){throw error;}
   }
   const witnessOwner=lastAdmitted;
   if(!postField&&!discoveryField&&transitionFrom===undefined&&sourceId===operationId&&
      exactA(witnessOwner)&&targetId!==witnessOwner.targetId)witnessInFlight={owner:witnessOwner,operationId,targetId};
   let cleanR3=null;
   try{const op=createDataOperation({api,channel:port,operationId,sourceId,targetId,leftover:leftoverField,reserve:claim,settle:accountingStore.finishData,now:wakeHost.now,predecessorTarget:exactPredecessor,recoveredReplay,discoveryChildRequest:discoveryChild||postChild,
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
      isDiscoveryChild:()=>committedDiscovery&&exactDiscovery()||committedPost&&exactPost(),requiredReplay:transitionFrom!==undefined||cleanField,
      explain:word=>{if(!closed)port.postMessage({kind:'D_NOTE',word});}});
    const outcome=op?await op.run():null;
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
   }catch{if(!closed)reply(null);}finally{if(postChild&&!waiting&&postParent===post)postParent=null;inFlightPost=null;witnessInFlight=null;inFlightLag=null;inFlightDiscovery=null;inFlightDiscoveryInitial=null;pending=false;dataQueue.end(queued,waiting);}
  });
  port.postMessage({kind:'D_ROUTE',route});
 });return true;
}
function installPersistentDataWorker(api,{indexedDB,workerGlobal=globalThis}){
 if(typeof workerGlobal.performance?.now!=='function'||typeof workerGlobal.crypto?.randomUUID!=='function'||typeof workerGlobal.setTimeout!=='function'||typeof workerGlobal.clearTimeout!=='function'||!indexedDB||typeof indexedDB.open!=='function'){return false;}
 // Capture trusted Worker intrinsics once, never Content/page or wall time.
 const now=workerGlobal.performance.now.bind(workerGlobal.performance),incarnation=workerGlobal.crypto.randomUUID();
 let session=null;
 const store=require('./read-ledger-store.js').createPersistentStore({indexedDB,now,incarnation,session:()=>session});
 // One identifier for as long as the browser runs and this extension is not reloaded or updated; the browser drops it then.
 // The first Worker of a session tidies up after the pages of the former ones that the browser says are gone.
 // Without the identifier nothing is ever tidied.
 const known=(async()=>{
  const area=api.storage?.session,key='liveFlowSession';
  if(!area)return;
  const kept=(await area.get(key))?.[key];
  const row=typeof kept?.id==='string'&&kept.id?kept:{id:workerGlobal.crypto.randomUUID(),tidy:false};
  if(row!==kept)await area.set({[key]:row});
  session=row.id;
  if(row.tidy!==true)void store.dropEndedDocuments(row.id,route=>documentGone(api,route)).then(done=>done===null?null:area.set({[key]:{id:row.id,tidy:true}})).catch(()=>{});
 })().catch(()=>{});
 return installDataWorker(api,async request=>{await known;return store.data(request);},store,{now,set:workerGlobal.setTimeout.bind(workerGlobal),clear:workerGlobal.clearTimeout.bind(workerGlobal)});
}
module.exports=Object.freeze({inspectSender, createReadTurns, documentGone, installPersistentDataWorker});
