'use strict';
// The Worker's durable ledger of every DATA and READ. No refund, authority, expiry, or network here.
// Of a long chain of settled READs only the last two are kept whole; the rest is one number that keeps them used.
// The database keeps its first name: a new name would start an empty ledger and lose the shared timing.
const DB='liveflow-d-secure-v1-accounting',STORE='operations',GLOBAL='@global';
const same=(a,b)=>a&&b&&['tabId','frameId','documentId'].every(k=>a[k]===b[k]);
const routeOK=r=>r&&Number.isSafeInteger(r.tabId)&&r.tabId>=0&&r.frameId===0&&typeof r.documentId==='string'&&/^(?:[a-f\d]{32}|[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})$/i.test(r.documentId);
const opOK=s=>typeof s==='string'&&/^[a-f\d]{32}$/.test(s);
function createPersistentStore({indexedDB,now,incarnation=globalThis.crypto?.randomUUID?.(),session=()=>null,keyRange=globalThis.IDBKeyRange}){
 let lastTime=-1,clockFault=false;const resumedDelays=new Map();
 // After a READ whose end at the server is unknown, or an error answer, no tab reads for at least this long.
 const HOLD_MS=60000;
 // What a delay that belongs to the position of one recorded video still asks of the other tabs: the pace of one live chat.
 const SHARED_MS=5000,PACES=64;
 async function open(){
  return new Promise((resolve,reject)=>{
   let request,denied=false;
   const deny=()=>{if(denied)return;denied=true;reject(Error('DB_UNKNOWN'));};
   try{request=indexedDB.open(DB,6);}catch{deny();return;}
   request.onblocked=deny;
   request.onerror=deny;
   request.onupgradeneeded=event=>{
    const tx=request.transaction,db=request.result;
    if(denied||!tx||tx.mode!=='versionchange'){deny();tx?.abort();return;}
    if(event.oldVersion===0){
     db.createObjectStore(STORE).put({version:1,clockDomain:'WORKER_MONOTONIC_V1',active:null,schedule:null},GLOBAL);
     return;
    }
    if([2,3,4,5].includes(event.oldVersion) && db.objectStoreNames.contains(STORE))return;
    if(event.oldVersion!==1||!db.objectStoreNames.contains(STORE)){deny();tx.abort();return;}
    const operations=tx.objectStore(STORE);
    const names=[GLOBAL,'@d9r-data-budget'];
    let remaining=names.length,priorGlobal,priorData;
    for(const name of names){
     const check=operations.get(name);
     check.onsuccess=()=>{
      if(name===GLOBAL)priorGlobal=check.result;
      else priorData=check.result;
      if(--remaining)return;
      if(denied||priorGlobal?.version!==1||priorGlobal.clockDomain!=='WORKER_MONOTONIC_V1'||
         priorGlobal.active!==null||clock(priorGlobal)===null||
         (priorData!==undefined&&(priorData?.version!==1||priorData.active!==null||
          !(priorData.closed===null||typeof priorData.closed?.key==='string'&&
           typeof priorData.closed.incarnation==='string'&&Number.isFinite(priorData.closed.at)&&priorData.closed.at>=0)))){
       deny();tx.abort();
      }
     };
    }
   };
   request.onsuccess=()=>{
    const db=request.result;
    db.onversionchange=()=>db.close();
    if(denied||db.version!==6||!db.objectStoreNames.contains(STORE)){db.close();deny();return;}
    resolve(db);
   };
  });
 }
 async function transact(keys,change,readOnly=false){try{const db=await open();return await new Promise(resolve=>{let answer='UNKNOWN_DENY',tx;try{tx=db.transaction(STORE,readOnly?'readonly':'readwrite',{durability:'strict'});tx.oncomplete=()=>{db.close();resolve(answer);};
   tx.onabort=tx.onerror=()=>{db.close();resolve('UNKNOWN_DENY');};if(!readOnly&&tx.durability!=='strict'){tx.abort();return;}const s=tx.objectStore(STORE),rows=new Map();let remaining=keys.length;for(const key of keys){const get=s.get(key);get.onsuccess=()=>{rows.set(key,get.result);if(--remaining===0)try{answer=change(rows,(k,v)=>s.put(v,k),(k,visit)=>{const pending=s.get(k);pending.onsuccess=()=>{try{visit(pending.result,v=>{answer=v;});}catch{tx.abort();}};},k=>s.delete(k));}catch{tx.abort();}};}}catch{db.close();resolve('UNKNOWN_DENY');}});}catch{return 'UNKNOWN_DENY';}}
 const key=(r,g,o)=>JSON.stringify([r.tabId,r.frameId,r.documentId,g,o]);
 const transportKey=(r,g)=>JSON.stringify(['@r6-transport',r.tabId,r.frameId,r.documentId,g]);
 const TRACKED=26;
 const cleanCadenceKey='@d26-clean-cadence';
 const BROADCAST_LOOKS=20; // Most looks in a row while a broadcast has not started. A look reads the open page only.
 const cleanDelayMs=1000; // Existing ordinary READ delay floor.
 const coverageKey=(route,generation)=>JSON.stringify(['@d26-coverage',route.tabId,route.frameId,route.documentId,generation]);
 const handoffKey=value=>typeof value==='string'&&/^[A-Za-z0-9+/]{122}==$/.test(value);
 function coverageOK(row,route,generation){
    return row?.kind==='D26_COVERAGE'&&row.version===1&&same(row.route,route)&&row.generation===generation&&
        opOK(row.sourceId)&&typeof row.dataClosed==='boolean'&&Number.isSafeInteger(row.writes)&&
        Number.isSafeInteger(row.closed)&&row.closed>=0&&row.writes>=row.closed&&
        (row.open===null ? row.writes===row.closed : typeof row.open==='string'&&
            row.open.startsWith(generation+':READ:')&&row.writes===row.closed+1)&&
        (row.folded===undefined||Number.isSafeInteger(row.folded.through)&&row.folded.through>0&&
            row.folded.through<row.closed&&serialOf(row.folded.last,generation)!==null);
 }
 // The number of an ordinary READ operation of this generation. They only go up.
 function serialOf(operation,generation){
    const m=typeof operation==='string'&&operation.startsWith(generation+':READ:')&&/^[1-9][0-9]*$/.exec(operation.slice(generation.length+6));
    return m&&Number.isSafeInteger(Number(m[0]))?Number(m[0]):null;
 }
 // A READ that ended, and stands in the chain where its transport epoch says. Both hold for good once they hold:
 // a closed row is never written again and a cutover is only added after the last READ.
 const endedRead=(row,route,generation)=>row?.kind==='READ'&&row.version===1&&row.state==='SPENT'&&row.stage==='CLOSED'&&
    row.generation===generation&&same(row.route,route)&&['NO_EMISSION_PROVEN','LOCAL_SETTLED_REMOTE_UNKNOWN'].includes(row.classification);
 function inChain(read,operation,binding,cuts){
    const epoch=read.transportEpoch;
    if(!Number.isSafeInteger(epoch)||epoch<1||epoch>binding.epoch||
       epoch>1&&read.coverageIndex<=cuts[epoch-2]?.writes)return false;
    if(epoch===binding.epoch)return read.transportBinding===binding.binding&&read.incarnation===binding.incarnation;
    const cut=cuts[epoch-1];
    return !!cut&&read.coverageIndex<=cut.writes&&(read.coverageIndex!==cut.writes||operation===cut.last)&&
       read.transportBinding===cut.from&&read.incarnation===cut.fromIncarnation;
 }
 // Replaces the record of the READ two before the new one by its place in the chain. The last two stay whole: the next
 // claim, a settlement, a replacement of the transport and a closure read them. A record that does not fit stays, and
 // with it every later one of this generation, so a closure that would have been refused is still refused.
 function foldRead({route,generation,coverage,binding,put,get,drop}){
    const through=coverage.writes-2,folded=coverage.folded,last=binding.coveragePrevious;
    if(through<1||(folded?.through??0)!==through-1)return;
    get(key(route,generation,last),latest=>{
       const operation=latest?.coverageIndex===through+1?latest.coveragePrevious:null;
       if(serialOf(operation,generation)===null)return;
       get(key(route,generation,operation),row=>{
          if(!endedRead(row,route,generation)||row.coverageIndex!==through||row.coveragePrevious!==(folded?.last??null)||
             !bindingOK(row.transportBinding)||!inChain(row,operation,binding,cutovers(coverage)))return;
          drop(key(route,generation,operation));
          put(coverageKey(route,generation),{...coverage,folded:{through,last:operation}});
       });
    });
 }
 // The video ID that a hand-over was checked with goes with the last step that can compare it. The rest of the record stays:
 // it still refuses a check that does not name the hand-over.
 function withoutTarget(coverage){
    if(!coverage?.cleanParent||!Object.hasOwn(coverage.cleanParent,'target'))return null;
    const {target,...cleanParent}=coverage.cleanParent;
    return {...coverage,cleanParent};
 }
 function dropHandedTarget({route,generation,sourceId,put,get}){
    if(!opOK(sourceId)||sourceId===generation)return;
    get(coverageKey(route,sourceId),row=>{const next=withoutTarget(row);if(next)put(coverageKey(route,sourceId),next);});
 }
 const pointerKey=r=>JSON.stringify(['@r8-current',r.tabId,r.frameId,r.documentId]);
 const pointerIs=(row,route,generation)=>row?.version===1&&row.kind==='R8_CURRENT'&&
    Reflect.ownKeys(row).length===4&&same(row.route,route)&&opOK(row.generation)&&
    (generation===undefined||row.generation===generation);
 function activeRoute(global) {
    if(global.active===null)return null;
    const value=JSON.parse(global.active);
    if(!Array.isArray(value)||value.length!==5||!opOK(value[3])||
       typeof value[4]!=='string'||!value[4].startsWith(value[3]+':READ:'))throw Error('INVALID_ACTIVE');
    const route={tabId:value[0],frameId:value[1],documentId:value[2]};
    if(!routeOK(route)||key(route,value[3],value[4])!==global.active)throw Error('INVALID_ACTIVE_ROUTE');
    return route;
 }
 const FAILURES=['RATE_LIMITED','SERVER_ERROR','DENIED','OTHER'];
 const bindingOK=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);
 const metaOK=(row,route,generation)=>row?.version===1&&row.kind==='R6_TRANSPORT'&&
    row.generation===generation&&routeOK(row.route)&&Reflect.ownKeys(row.route).length===3&&same(row.route,route)&&[8,TRACKED].includes(row.continuityVersion);
 const policyOK=policy=>policy==='LEGACY'||policy==='REPLAY_R6'||policy==='LIVE_READ';
 function bindingMatches(row,route,generation,binding){
    return metaOK(row,route,generation)&&
        ['ACTIVE','REVOKED'].includes(row.state)&&Reflect.ownKeys(row).length===12&&policyOK(row.policy)&&
        Number.isSafeInteger(row.epoch)&&row.epoch>0&&bindingOK(row.binding)&&
        binding?.policy===row.policy&&binding.epoch===row.epoch&&binding.id===row.binding&&
        binding.incarnation===incarnation&&row.incarnation===incarnation;
 }
 function readyData(row,route,generation){
    return row?.version===1&&row.kind==='DATA'&&row.state==='SPENT'&&row.result==='READY'&&
        row.dataPolicy==='D9R_PLUS'&&row.generation===generation&&same(row.route,route);
 }
 function enrollTransport({route,generation,policy,binding,verifier,closureVerifier,handoffVerifier,current,observed}){
    const reject=reason=>{if(observed)observed.reason=reason;return 'UNKNOWN_DENY';};
    if(!routeOK(route)||!opOK(generation)||!policyOK(policy)||!bindingOK(binding)||typeof current!=='function'||
       (policy==='LEGACY'?verifier!==null:
        typeof verifier!=='string'||verifier.length<100||verifier.length>256||!/^[A-Za-z0-9+/]+={0,2}$/.test(verifier)))return reject('ENROLL_INPUT');
    const proofKey=transportKey(route,generation), dataKey=key(route,generation,'DATA');
    const pointer=pointerKey(route);
    const cover=coverageKey(route,generation);
    return transact([proofKey,dataKey,GLOBAL,pointer,cover],(rows,put,get)=>{
        const row=rows.get(proofKey);
        const global=rows.get(GLOBAL), incumbent=rows.get(pointer);
        if(clock(global)===null)return reject('ENROLL_CLOCK');
        if(current()!==true)return reject('ENROLL_STALE');
        if(same(activeRoute(global),route))return reject('ENROLL_SAME_ROUTE_ACTIVE');
        if(!metaOK(row,route,generation)||row.state!=='PENDING'||Reflect.ownKeys(row).length!==7||
           !(incumbent===undefined ? row.pointerSnapshot===null :
               pointerIs(incumbent,route,row.pointerSnapshot)&&incumbent.generation===row.pointerSnapshot)||
           incumbent?.generation===generation||
           !readyData(rows.get(dataKey),route,generation))return reject('ENROLL_RECORD');
        if(row.continuityVersion===TRACKED){
            const coverage=rows.get(cover);
            if(!coverageOK(coverage,route,generation)||!coverage.dataClosed||coverage.sealed||
               typeof closureVerifier!=='string'||!/^[A-Za-z0-9+/]{122}==$/.test(closureVerifier))return reject('ENROLL_COVERAGE');
            if(policy==='REPLAY_R6'?!handoffKey(handoffVerifier):handoffVerifier!==null)return reject('ENROLL_HANDOFF');
            put(cover,{...coverage,closureVerifier,...(handoffVerifier?{handoffVerifier}:{})});
        }
        const {pointerSnapshot,...companion}=row;
        put(proofKey,{...companion,state:'ACTIVE',policy,binding,verifier,epoch:1,incarnation,lastOperation:null});
        put(pointer,{version:1,kind:'R8_CURRENT',route:{...route},generation});
        dropHandedTarget({route,generation,sourceId:rows.get(cover)?.sourceId,put,get});
        return 'COMMITTED';
    });
 }
 function revokeTransport({route,generation,binding,pendingBinding,current}){
    if(!routeOK(route)||!opOK(generation)||typeof current!=='function')return 'UNKNOWN_DENY';
    const proofKey=transportKey(route,generation);
    return transact([proofKey],(rows,put,get)=>{
        const row=rows.get(proofKey);
        if(current()!==true||!metaOK(row,route,generation))return 'UNKNOWN_DENY';
        const pending=row.state==='PENDING'&&Reflect.ownKeys(row).length===7&&binding===undefined;
        const active=row.state==='ACTIVE'&&(bindingMatches(row,route,generation,binding)||
           binding===undefined&&bindingOK(pendingBinding)&&row.epoch===1&&row.binding===pendingBinding&&
           row.incarnation===incarnation&&Reflect.ownKeys(row).length===12);
        if(!pending&&!active)return 'UNKNOWN_DENY';
        put(proofKey,{...row,state:'REVOKED'});
        if(pending)get(coverageKey(route,generation),own=>dropHandedTarget({route,generation,sourceId:own?.sourceId,put,get}));
        return 'COMMITTED';
    });
 }
 function terminalEligible(old,route,generation){
    const mark=old?.terminal;
    return old?.version===1&&old.kind==='READ'&&old.state==='SPENT'&&old.stage==='CLOSED'&&
       old.classification==='LOCAL_SETTLED_REMOTE_UNKNOWN'&&old.generation===generation&&same(old.route,route)&&
       typeof old.incarnation==='string'&&old.incarnation.length>0&&mark?.incarnation===old.incarnation&&
       Reflect.ownKeys(mark).length===3&&Number.isFinite(mark.at)&&mark.at>=0&&
       Number.isSafeInteger(mark.delay)&&mark.delay>=0;
 }
 function recoveryRow(row,route,generation){
    return metaOK(row,route,generation)&&row.state==='ACTIVE'&&
       Reflect.ownKeys(row).length===12&&(row.policy==='REPLAY_R6'||row.policy==='LIVE_READ'&&row.continuityVersion===TRACKED)&&bindingOK(row.binding)&&(row.epoch===1||row.policy==="LIVE_READ"&&Number.isSafeInteger(row.epoch)&&row.epoch>1)&&
       typeof row.incarnation==='string'&&typeof row.verifier==='string'&&typeof row.lastOperation==='string'&&
       row.lastOperation.startsWith(generation+':READ:')&&/^[1-9][0-9]*$/.test(row.lastOperation.slice(38));
 }
 async function readTransport({route,generation,current}){
    if(!routeOK(route)||!opOK(generation)||typeof current!=='function')return 'UNKNOWN_DENY';
    const proofKey=transportKey(route,generation),pointer=pointerKey(route),data=key(route,generation,'DATA');
    const first=await transact([proofKey,pointer],rows=>{
        const row=rows.get(proofKey);
        return current()===true&&pointerIs(rows.get(pointer),route,generation)&&recoveryRow(row,route,generation)
           ? {lastOperation:row.lastOperation,binding:row.binding}:'UNKNOWN_DENY';
    },true);
    if(first==='UNKNOWN_DENY')return first;
    const previous=key(route,generation,first.lastOperation);
    return transact([proofKey,pointer,data,previous,GLOBAL],rows=>{
        const row=rows.get(proofKey), global=rows.get(GLOBAL);
        if(current()!==true||!pointerIs(rows.get(pointer),route,generation)||!recoveryRow(row,route,generation)||
           row.lastOperation!==first.lastOperation||row.binding!==first.binding||
           !readyData(rows.get(data),route,generation)||!terminalEligible(rows.get(previous),route,generation)||
           clock(global)===null||same(activeRoute(global),route))return 'UNKNOWN_DENY';
        const old=rows.get(previous);
        if(row.policy==='LIVE_READ'&&(old.transportEpoch!==row.epoch||old.transportBinding!==row.binding||
           old.incarnation!==row.incarnation))return 'UNKNOWN_DENY';
        return {epoch:row.epoch,binding:row.binding,verifier:row.verifier,lastOperation:row.lastOperation,policy:row.policy};
    },true);
 }
 function replaceTransport({route,generation,expectedEpoch,expectedBinding,binding,lastOperation,policy,current}){
    if(!routeOK(route)||!opOK(generation)||!(expectedEpoch===1||policy==="LIVE_READ"&&Number.isSafeInteger(expectedEpoch)&&expectedEpoch>1)||
       !Number.isSafeInteger(expectedEpoch+1)||!bindingOK(expectedBinding)||!bindingOK(binding)||binding===expectedBinding||
       typeof lastOperation!=='string'||typeof current!=='function')return 'UNKNOWN_DENY';
    const proofKey=transportKey(route,generation),dataKey=key(route,generation,'DATA'),previous=key(route,generation,lastOperation);
    const pointer=pointerKey(route), coverage=coverageKey(route,generation);
    return transact([proofKey,dataKey,previous,GLOBAL,pointer,coverage],(rows,put)=>{
        const meta=rows.get(proofKey),global=rows.get(GLOBAL);
        if(clock(global)===null||current()!==true||!pointerIs(rows.get(pointer),route,generation)||
           !recoveryRow(meta,route,generation)||meta.policy!==policy||meta.epoch!==expectedEpoch||meta.binding!==expectedBinding||
           meta.lastOperation!==lastOperation||!readyData(rows.get(dataKey),route,generation)||
           !terminalEligible(rows.get(previous),route,generation)||same(activeRoute(global),route))return 'UNKNOWN_DENY';
        const history=rows.get(coverage);
        const old=rows.get(previous);
        if(policy==='LIVE_READ'&&(old.transportEpoch!==meta.epoch||old.transportBinding!==meta.binding||
           old.incarnation!==meta.incarnation))return 'UNKNOWN_DENY';
        if(meta.continuityVersion===TRACKED){
          if(!coverageOK(history,route,generation)||!history.dataClosed||history.open!==null||history.sealed||
             !closureEpoch(meta,history)||typeof history.closureVerifier!=='string'||
             rows.get(previous)?.coverageIndex!==history.writes)return 'UNKNOWN_DENY';
          // A different settled READ on this exact binding is mandatory for every cut.
          const cuts=cutovers(history);
          if(cuts.length&&(cuts.at(-1).writes>=history.writes||cuts.some(c=>c.from===binding)))return 'UNKNOWN_DENY';
          const cut={from:meta.binding,fromIncarnation:meta.incarnation,
              to:binding,toIncarnation:incarnation,last:lastOperation,writes:history.writes};
          put(coverage,{...history,r7Cutover:cuts.length?[...cuts,cut]:cut});
        }
        put(proofKey,{...meta,binding,epoch:expectedEpoch+1,incarnation});
        return 'COMMITTED';
    });
 }
 const scheduleOK=s=>s&&typeof s.id==='string'&&typeof s.incarnation==='string'&&Number.isFinite(s.at)&&s.at>=0&&Number.isSafeInteger(s.delay)&&s.delay>=0&&(s.earlyUsed===undefined||s.earlyUsed===true)&&
    (s.earlyEpisode===undefined||s.earlyUsed===true&&Number.isSafeInteger(s.earlyEpisode)&&s.earlyEpisode>0)&&
    (s.extended===undefined||s.earlyUsed===true&&s.extended===true);
 function clock(g){let t;try{t=now();}catch{clockFault=true;return null;}if(clockFault||typeof incarnation!=='string'||!incarnation||!Number.isFinite(t)||t<0||t<lastTime||g?.version!==1||g.clockDomain!=='WORKER_MONOTONIC_V1'||!(g.active===null||typeof g.active==='string')||!(g.schedule===null||scheduleOK(g.schedule))||
    !(g.gate===undefined||scheduleOK(g.gate))||!(g.hold===undefined||scheduleOK(g.hold))||!(g.paces===undefined||Array.isArray(g.paces)&&g.paces.every(scheduleOK))){clockFault=true;return null;}lastTime=t;return t;}
 // How much of a delay is left. A new lifetime cannot interpret old performance timestamps. Re-observe the
 // full delay on this lifetime, never release an active slot.
 function left(s,t){
    if(!s)return 0;
    if(s.incarnation===incarnation)return Math.max(0,s.delay-(t-s.at));
    if(!resumedDelays.has(s.id))resumedDelays.set(s.id,t);
    return Math.max(0,s.delay-(t-resumedDelays.get(s.id)));
 }
 const ready=(s,t)=>left(s,t)===0;
 const documentPart=route=>JSON.stringify([route.tabId,route.frameId,route.documentId]).slice(0,-1)+',';
 // The delay that the last answer to this document asked for, wherever it is kept.
 const ownSchedule=(g,route)=>[g.schedule,...(g.paces??[])].find(s=>s?.id.startsWith(documentPart(route)))??null;
 // What this document waits for because of the READs of others.
 const othersSchedule=(g,own)=>g.schedule===own?null:g.gate??g.schedule;
 const waitOf=(g,t,route)=>{const own=ownSchedule(g,route);return Math.max(left(g.hold,t),left(own,t),left(othersSchedule(g,own),t));};
 // The record of the shared timing after a READ of this document ended. A delay taken from the position of a recorded
 // video says nothing about other videos: they wait for it, but not longer than SHARED_MS. The document itself waits in full,
 // also when another one read in between. Every other delay stays one for all.
 function timing(g,t,route,schedule,individual){
    const {gate,paces,schedule:last,...rest}=g,own=documentPart(route);
    const kept=[...(paces??[]),...(gate&&last?[last]:[])].filter(s=>!s.id.startsWith(own)&&left(s,t)>0).slice(-PACES);
    return {...rest,schedule,...(individual?{gate:{id:schedule.id,incarnation,at:t,delay:Math.min(SHARED_MS,Math.ceil(left(schedule,t)))}}:{}),...(kept.length?{paces:kept}:{})};
 }
 // The quarantine of all tabs. It is only ever made longer, and only observed time ends it.
 const quarantine=(g,t,id,ms=HOLD_MS)=>({id:'hold:'+id,incarnation,at:t,delay:Math.max(ms,HOLD_MS,Math.ceil(left(g.hold,t)))});
 const dataBudget=(function createDataBudget({transact, clock, key, routeOK, opOK, incarnation, cadence}) {
    const global = '@global', slot = '@d9r-data-budget';
    const empty = {version: 1, active: null, closed: null};
    let observedId, observedAt;
    const id = (route, operation) => key(route, operation, 'DATA');
    const same = (a, b) => a && ['tabId', 'frameId', 'documentId'].every(k => a[k] === b[k]);
    function budgetOf(rows) {
        const stored = rows.get(slot);
        if (stored === undefined) return empty;
        if (stored?.version !== 1 || (stored.active !== null &&
            (typeof stored.active?.key !== 'string' || typeof stored.active.incarnation !== 'string')) ||
            (stored.closed !== null && (typeof stored.closed?.key !== 'string' ||
                typeof stored.closed.incarnation !== 'string' || !Number.isFinite(stored.closed.at) ||
                stored.closed.at < 0))) return null;
        return stored;
    }
    function delay(budget, now) {
        if (!budget.closed) return 0;
        const closed = budget.closed;
        if (closed.incarnation === incarnation) {
            if (now < closed.at) return null;
            return Math.max(0, cadence - (now - closed.at));
        }
        if (observedId !== closed.key) {
            observedId = closed.key;
            observedAt = now;
        }
        return Math.max(0, cadence - (now - observedAt));
    }
    function record(row, route, operation) {
        return row?.version === 1 && row.kind === 'DATA' && row.state === 'SPENT' &&
            row.generation === operation && same(row.route, route) && row.dataPolicy === 'D9R_PLUS';
    }
    function reserve({route, operationId, sourceId, targetId, allowPredecessorLag, allowDiscovery, retiredDebit, cleanFrom, cleanAdmission, waitedFrom, current}) {
        if (!routeOK(route) || !opOK(operationId) || !opOK(sourceId) ||
            typeof targetId !== 'string' || !targetId || targetId.length > 1024) return 'UNKNOWN_DENY';
        const op = id(route, operationId), parent = id(route, sourceId), recovery = parent !== op;
        const retired = retiredDebit ? id(route, retiredDebit.operationId) : null;
        if (retiredDebit && (!recovery || allowDiscovery !== true || !opOK(retiredDebit.operationId) ||
            !opOK(retiredDebit.sourceId) || retired === op || retired === parent)) return 'UNKNOWN_DENY';
        if(cleanFrom!==undefined&&(!opOK(cleanFrom)||cleanFrom===operationId||cleanFrom===sourceId||retiredDebit))return 'UNKNOWN_DENY';
        if (waitedFrom !== undefined && (!recovery || !opOK(waitedFrom) || waitedFrom === operationId || cleanFrom !== undefined || retiredDebit ||
            allowPredecessorLag === true || allowDiscovery === true)) return 'UNKNOWN_DENY';
        const waited = waitedFrom === undefined ? null : id(route, waitedFrom);
        const cleanCoverage=cleanFrom===undefined?null:coverageKey(route,cleanFrom);
        const cleanBinding=cleanFrom===undefined?null:transportKey(route,cleanFrom);
        const cleanCadence=cleanCadenceKey;
        const parentCoverage=recovery?coverageKey(route,sourceId):null;
        const marker = transportKey(route,operationId), pointer = pointerKey(route), coverage = coverageKey(route,operationId);
        const keys = recovery ? [global, slot, op, parent, marker, pointer, coverage] : [global, slot, op, marker, pointer, coverage];
         if(parentCoverage)keys.push(parentCoverage);
         if (retired) keys.push(retired);
         if (waited && waited !== parent) keys.push(waited);
         const retiredTransport=retiredDebit?.revisit===true?transportKey(route,retiredDebit.operationId):null;
         if(retiredTransport)keys.push(retiredTransport);
         if(cleanCoverage)keys.push(cleanCoverage,cleanBinding,cleanCadence);
        return transact(keys, (rows, put) => {
            const now = clock(rows.get(global)), budget = budgetOf(rows), before = rows.get(parent);
            const incumbent=rows.get(pointer);
            if (now === null || !budget || current?.()!==true ||
                (incumbent!==undefined&&!pointerIs(incumbent,route))) return 'UNKNOWN_DENY';
            if (rows.get(op) !== undefined || rows.get(marker) !== undefined || rows.get(coverage) !== undefined) return 'ALREADY_SPENT';
             if(retiredTransport){
                 const prior=rows.get(retiredTransport);
                 if(!pointerIs(incumbent,route,retiredDebit.operationId)||prior?.state!=='REVOKED'||same(activeRoute(rows.get(global)),route)||
                    !bindingMatches(prior,route,retiredDebit.operationId,retiredDebit.binding))return 'UNKNOWN_DENY';
             }
             const retiredRow = retired ? rows.get(retired) : null;
            if (retired && (retiredDebit.current() !== true || !record(retiredRow, route, retiredDebit.operationId) || retiredRow.result !== 'READY' ||
                retiredRow.sourceId !== retiredDebit.sourceId || retiredRow.followed !== false ||
                Object.hasOwn(retiredRow, 'postOwnerSpent') || Reflect.ownKeys(retiredRow).length !== 9 ||
                Reflect.ownKeys(retiredRow.route).length !== 3 || before?.result !== 'SOURCE_DISCOVERY_ABSENCE'))
                return 'UNKNOWN_DENY';
            // The answer before this one said that the broadcast has not started. It is followed once, by this request, and the number of
            // such requests in a row is written down with it. Nothing spent is given back: every look has an entry of its own.
            const last = waited ? rows.get(waited) : null;
            if (waited && (!record(before, route, sourceId) || !record(last, route, waitedFrom) || last.sourceId !== sourceId ||
                last.targetId !== targetId || last.result !== 'BROADCAST_WAITING' || last.followed !== false ||
                !Number.isSafeInteger(last.waits) || last.waits < 0 || last.waits >= BROADCAST_LOOKS)) return 'RECOVERY_EXHAUSTED';
            if (recovery && !waited && (!record(before, route, sourceId) || before.sourceId !== sourceId ||
                before.targetId !== targetId || !(before.result === 'SOURCE_NOT_READY' || allowPredecessorLag === true && before.result === 'PREDECESSOR_TARGET_LAG' || allowDiscovery === true && before.result === 'SOURCE_DISCOVERY_ABSENCE') ||
                before.followed !== false)) return 'RECOVERY_EXHAUSTED';
                        const cleanParent=parentCoverage&&rows.get(parentCoverage)?.cleanParent;
            if(recovery&&(!!cleanParent!==(cleanFrom!==undefined)))return 'UNKNOWN_DENY';
            if(cleanCoverage){
                const previous=rows.get(cleanCoverage), binding=rows.get(cleanBinding), g=rows.get(global);
                if(!coverageOK(previous,route,cleanFrom)||previous.sealed!==true||(recovery?previous.followed!==true:previous.followed!==undefined&&previous.followed!==false)||
                   !metaOK(binding,route,cleanFrom)||binding.state!=='REVOKED'||!closureEpoch(binding,previous)||
                   !pointerIs(incumbent,route,cleanFrom))return 'UNKNOWN_DENY';
                                if(recovery&&(cleanParent.from!==cleanFrom||cleanParent.source!==sourceId||cleanParent.target!==targetId||
                   cleanParent.binding!==binding.binding||cleanParent.epoch!==binding.epoch||cleanParent.incarnation!==incarnation||
                   !coverageOK(rows.get(parentCoverage),route,sourceId)||!rows.get(parentCoverage).dataClosed||before.result!=='SOURCE_NOT_READY'))return 'UNKNOWN_DENY';
                if(cleanAdmission!==undefined||previous.initialAdmission!==undefined){
                    const intake=previous.initialAdmission;
                    if(intake?.state!==(recovery?'ADMITTED':'WAITING')||intake.binding!==cleanAdmission||intake.operation!==(recovery?sourceId:operationId))return 'UNKNOWN_DENY';
                }
                if(g.active!==null)return 'DATA_SLOT_BUSY';
                const prior=rows.get(cleanCadence);
                if(prior!==undefined&&(prior.version!==1||!Number.isFinite(prior.at)||prior.at<0||
                   typeof prior.incarnation!=='string'||!opOK(prior.key)))return 'UNKNOWN_DENY';
                if(prior){
                    if(prior.incarnation!==incarnation&&!resumedDelays.has(prior.key))resumedDelays.set(prior.key,now);
                    const base=prior.incarnation===incarnation?prior.at:resumedDelays.get(prior.key);
                    // Reuse the ordinary READ delay floor; applies to recovery intake across generations.
                    if(now-base<cleanDelayMs)return 'DATA_CADENCE_WAIT';
                }
            }
            if (budget.active) return 'DATA_SLOT_BUSY';
            const wait = delay(budget, now);
            if (wait === null) return 'UNKNOWN_DENY';
            if (left(rows.get(global).hold, now) > 0) return 'DATA_HOLD_WAIT';
            if (wait > 0) return 'DATA_CADENCE_WAIT';
            if(cleanCoverage){
                // WAITING ends here, with the reservation and the key to hand it on, in one transaction.
                if(!recovery){const {handoffVerifier:consumed,...sealed}=rows.get(cleanCoverage);put(cleanCoverage,{...sealed,followed:true,...(sealed.initialAdmission?{initialAdmission:{...sealed.initialAdmission,state:'ADMITTED'}}:{})});}
                put(cleanCadence,{version:1,key:operationId,incarnation,at:now});
            }
            if (retired) put(retired, {...retiredRow, postOwnerSpent: true});
            if (recovery) {
                const {targetId: consumedTarget, waits: consumedWaits, ...parentRecord} = waited ? last : before;
                put(waited ?? parent, {...parentRecord, followed: true});
            }
            put(op, {version: 1, kind: 'DATA', route: {...route}, generation: operationId, state: 'SPENT',
                dataPolicy: 'D9R_PLUS', sourceId, targetId, ...(waited ? {waits: last.waits + 1} : {}), followed: false, result: 'RESERVED'});
            put(marker, {version:1,kind:'R6_TRANSPORT',route:{...route},generation:operationId,state:'PENDING',continuityVersion:TRACKED,pointerSnapshot:incumbent===undefined?null:incumbent.generation});
            put(coverage,{kind:'D26_COVERAGE',version:1,route:{...route},generation:operationId,sourceId,
                                dataClosed:false,writes:0,closed:0,open:null,session:session(),
                ...(cleanCoverage&&!recovery?{cleanParent:{from:cleanFrom,source:sourceId,target:targetId,
                    binding:rows.get(cleanBinding).binding,epoch:rows.get(cleanBinding).epoch,incarnation}}:{})});
            put(slot, {...budget, active: {key: op, incarnation,...(cleanCoverage?{cleanRecovery:true}:{})}});
            return 'COMMITTED';
        });
    }
    function cleanChildCurrent({route,sourceId,targetId,operationId,cleanFrom,state,current}){
        if(!routeOK(route)||!opOK(sourceId)||!opOK(operationId)||!opOK(cleanFrom)||
           !['RESERVED','READY'].includes(state)||typeof current!=='function')return 'UNKNOWN_DENY';
        const parent=id(route,sourceId),child=id(route,operationId),pointer=pointerKey(route);
        const old=transportKey(route,cleanFrom),parentHistory=coverageKey(route,sourceId),oldHistory=coverageKey(route,cleanFrom);
        const next=transportKey(route,operationId);
        return transact([parent,child,pointer,old,parentHistory,oldHistory,next,slot],rows=>{
            const p=rows.get(parent),c=rows.get(child),binding=rows.get(old),historical=rows.get(oldHistory);
            const covered=rows.get(parentHistory),provenance=covered?.cleanParent,nextBinding=rows.get(next);
            const active=rows.get(slot)?.active;
            return current()===true&&pointerIs(rows.get(pointer),route,cleanFrom)&&
                metaOK(binding,route,cleanFrom)&&binding.state==='REVOKED'&&closureEpoch(binding,historical)&&
                coverageOK(historical,route,cleanFrom)&&historical.sealed===true&&historical.followed===true&&
                coverageOK(covered,route,sourceId)&&covered.dataClosed===true&&
                provenance?.from===cleanFrom&&provenance.source===sourceId&&provenance.target===targetId&&
                provenance.incarnation===incarnation&&provenance.binding===binding.binding&&provenance.epoch===binding.epoch&&
                record(p,route,sourceId)&&p.result==='SOURCE_NOT_READY'&&p.followed===true&&record(c,route,operationId)&&
                c.sourceId===sourceId&&c.result===state&&metaOK(nextBinding,route,operationId)&&
                nextBinding.state==='PENDING'&&nextBinding.pointerSnapshot===cleanFrom&&
                (state==='READY'||active?.key===child&&active.incarnation===incarnation)?'COMMITTED':'UNKNOWN_DENY';
        },true);
    }
    function finish({route, operationId, result, completedAt}) {
        if (!routeOK(route) || !opOK(operationId) || !Number.isFinite(completedAt) || completedAt < 0 ||
            !['READY', 'SOURCE_NOT_READY', 'BROADCAST_WAITING', 'PREDECESSOR_TARGET_LAG', 'SOURCE_DISCOVERY_ABSENCE', 'DENIED'].includes(result)) return 'UNKNOWN_DENY';
        const op = id(route, operationId);
        const coverKey=coverageKey(route,operationId);
        const transport=transportKey(route,operationId);
        return transact([global, slot, op,coverKey,transport], (rows, put, get) => {
            const now = clock(rows.get(global)), budget = budgetOf(rows), row = rows.get(op);
            if (now === null || completedAt > now || budget?.active?.key !== op ||
                budget.active.incarnation !== incarnation || !record(row, route, operationId) ||
                row.result !== 'RESERVED') return 'UNKNOWN_DENY';
            const coverage=rows.get(coverKey);
            const binding=rows.get(transport);
            if(!metaOK(binding,route,operationId))return 'UNKNOWN_DENY';
            if(binding.continuityVersion===TRACKED){
                if(!coverageOK(coverage,route,operationId)||coverage.sourceId!==row.sourceId||coverage.sealed||coverage.dataClosed||coverage.open!==null||coverage.writes!==0)return 'UNKNOWN_DENY';
                // Only a chat that was not ready is asked for once more under this hand-over.
                put(coverKey,{...(result==='SOURCE_NOT_READY'?coverage:withoutTarget(coverage)??coverage),dataClosed:true});
            }
            if(result!=='READY')dropHandedTarget({route,generation:operationId,sourceId:row.sourceId,put,get});
            const {targetId, waits = 0, ...spent} = row;
            const eligible = ['SOURCE_NOT_READY', 'PREDECESSOR_TARGET_LAG', 'SOURCE_DISCOVERY_ABSENCE'].includes(result) && row.sourceId === operationId;
            put(op, eligible ? {...spent, targetId, result} : result === 'BROADCAST_WAITING' ? {...spent, targetId, waits, result} :
                {...spent, result: result === 'READY' ? 'READY' : 'DENIED'});
            put(slot, {version: 1, active: null, closed: {key: op, incarnation, at: completedAt}});
            return 'COMMITTED';
        });
    }
    function nextDataWakeDelay(cleanOnly=false) {
        return transact(cleanOnly?[global,slot,cleanCadenceKey]:[global,slot], rows => {
            const now = clock(rows.get(global)), budget = budgetOf(rows);
            if(now===null||!budget||budget.active)return null;
            const paced=delay(budget,now),dataDelay=paced===null?null:Math.max(paced,left(rows.get(global).hold,now));
            if(dataDelay===null||!cleanOnly)return dataDelay;
            if(rows.get(global).active!==null)return null;
            const prior=rows.get(cleanCadenceKey);
            if(prior===undefined)return dataDelay;
            if(prior.version!==1||!Number.isFinite(prior.at)||prior.at<0||
               typeof prior.incarnation!=='string'||!opOK(prior.key))return null;
            if(prior.incarnation!==incarnation&&!resumedDelays.has(prior.key))resumedDelays.set(prior.key,now);
            const base=prior.incarnation===incarnation?prior.at:resumedDelays.get(prior.key);
            if(now<base)return null;
            return Math.max(dataDelay,cleanDelayMs-(now-base));
        });
    }
    return {reserve, finish, nextDataWakeDelay, cleanChildCurrent};
})({transact,clock,key,routeOK,opOK,incarnation,cadence:100});
 function bound(route,generation,binding){if(!routeOK(route)||!opOK(generation))return null;
  route=Object.freeze({...route});
  const originalBinding=binding ? Object.freeze({policy:binding.policy,epoch:binding.epoch,id:binding.id,incarnation:binding.incarnation}) : null;
  const proofKey=transportKey(route,generation);
  const coverKey=coverageKey(route,generation);
  const pointer=pointerKey(route);
  const authorized=rows=>bindingMatches(rows.get(proofKey),route,generation,originalBinding);
  const historical=row=>originalBinding?.incarnation===incarnation&&row?.incarnation===incarnation&&
      row.transportEpoch===originalBinding.epoch&&row.transportBinding===originalBinding.id&&
      policyOK(originalBinding.policy);
  const startCurrent=(rows,current)=>authorized(rows)&&rows.get(proofKey).state==='ACTIVE'&&
      pointerIs(rows.get(pointer),route,generation)&&current?.()===true;
  // The record of a folded READ is gone; its number still says that it was used.
  const foldedAway=(coverage,operation)=>coverage?.folded!==undefined&&
      !(serialOf(operation,generation)>serialOf(coverage.folded.last,generation));
  const valid=r=>r?.version===1&&r.kind==='READ'&&r.state==='SPENT'&&r.generation===generation&&same(r.route,route);
  function operationKey(operation){return typeof operation==='string'&&operation.length>0&&operation.length<=256?key(route,generation,operation):null;}
  async function finish(operation,action,delay,proof,closeRevoked,normalLiveProof,localCurrent,derived){
   const k=operationKey(operation);if(!k)return 'UNKNOWN_DENY';return transact(action==='BEGIN'||normalLiveProof||localCurrent?[GLOBAL,k,proofKey,pointer,coverKey]:[GLOBAL,k,proofKey,coverKey],(rows,put,get)=>{const g=rows.get(GLOBAL),t=clock(g),row=rows.get(k);if(t===null)return 'UNKNOWN_DENY';
   if(!valid(row))return 'UNKNOWN_DENY';
   if(!historical(row))return 'UNKNOWN_DENY';
   if(g.active!==k)return 'UNKNOWN_DENY';
   const coverage=rows.get(coverKey);
   const trackBinding=rows.get(proofKey);
   const tracked=trackBinding?.continuityVersion===TRACKED||row.coverageIndex!==undefined;
   if(tracked&&(!metaOK(trackBinding,route,generation)||trackBinding.continuityVersion!==TRACKED||row.coverageIndex!==coverage?.writes||!coverageOK(coverage,route,generation)||!coverage.dataClosed||coverage.sealed||coverage.open!==operation))return 'UNKNOWN_DENY';
   function closeCoverage(){
       if(tracked)put(coverKey,{...coverage,closed:coverage.closed+1,open:null});
   }
   if(action==='BEGIN'){
    if(!startCurrent(rows,proof)){
     if(closeRevoked?.()!==true||!authorized(rows)||
        !pointerIs(rows.get(pointer),route,generation)||rows.get(proofKey).lastOperation!==operation||row.stage!=='RESERVED'||row.classification!=='LOCAL_FLIGHT_ACTIVE')
       return 'UNKNOWN_DENY';
     const companion=rows.get(proofKey);
     if(companion.state==='ACTIVE')put(proofKey,{...companion,state:'REVOKED'});
     closeCoverage();
     put(k,{...row,stage:'CLOSED',classification:'NO_EMISSION_PROVEN'});
     put(GLOBAL,{...g,active:null});
     return 'CLOSED_NO_EMISSION';
    }
    if(row.stage!=='RESERVED')return 'ALREADY_SPENT';
    put(k,{...row,stage:'DISPATCHING',classification:'EMISSION_UNKNOWN'});return 'COMMITTED';
   }
   if(action==='EXCLUDED_FETCH'){
    if(proof?.()!==true||row.incarnation!==incarnation||!['RESERVED','DISPATCHING'].includes(row.stage))return 'UNKNOWN_DENY';
    closeCoverage();
    put(k,{...row,stage:'CLOSED',classification:'NO_EMISSION_PROVEN'});
    put(GLOBAL,{...g,active:null});
    return 'COMMITTED';
   }
   if(action==='NO_EMISSION'){if(row.stage!=='RESERVED'||row.classification!=='LOCAL_FLIGHT_ACTIVE')return 'UNKNOWN_DENY';closeCoverage();put(k,{...row,stage:'CLOSED',classification:'NO_EMISSION_PROVEN'});put(GLOBAL,{...g,active:null});return 'COMMITTED';}
   // An answer that says error, received to its end. The operation is used up and closed; nothing of it can be asked again.
   if(action==='FAIL'){
    if(row.stage!=='DISPATCHING'||row.incarnation!==incarnation||!Number.isSafeInteger(delay)||delay<HOLD_MS||!FAILURES.includes(proof))return 'UNKNOWN_DENY';
    closeCoverage();
    put(k,{...row,stage:'CLOSED',classification:'LOCAL_SETTLED_REMOTE_UNKNOWN',failure:proof});
    put(GLOBAL,{...g,active:null,hold:quarantine(g,t,k,delay)});
    return 'COMMITTED';
   }
   if(action==='SETTLE'){if(row.stage!=='DISPATCHING')return 'UNKNOWN_DENY';
   if(localCurrent){
     if(delay!==null||proof||normalLiveProof||!tracked||trackBinding.policy!=='LIVE_READ'||
        trackBinding.lastOperation!==operation||!startCurrent(rows,localCurrent))return 'UNKNOWN_DENY';
     // Existing GLOBAL.active and schedule remain untouched under the same strict transaction.
     // No ordinary terminal marker, no readback or successor qualification.
     closeCoverage();
     put(k,{...row,stage:'CLOSED',classification:'LOCAL_COMPLETE_TIME_HELD'});
     return 'COMMITTED';
   }
   if(!Number.isSafeInteger(delay)||delay<0)return 'UNKNOWN_DENY';
   if(derived){
     const previous=operationKey(row.coveragePrevious);
     if(!previous||!tracked||proof||!normalLiveProof)return 'UNKNOWN_DENY';
     return get(previous,(prior,done)=>{
       if(!terminalEligible(prior,route,generation)||prior.coverageIndex!==row.coverageIndex-1||
          Object.hasOwn(prior,'derivedTiming')||prior.terminal.delay>2147483647||
          delay!==Math.max(1000,prior.terminal.delay))return done('UNKNOWN_DENY');
       done(commitSettlement());
     });
   }
   return commitSettlement();
   function commitSettlement(){
   const retained=proof===true||typeof normalLiveProof==='function'&&tracked&&
       trackBinding.policy==='LIVE_READ'&&trackBinding.lastOperation===operation&&
       startCurrent(rows,normalLiveProof);
   if(derived&&!retained)return 'UNKNOWN_DENY';
   closeCoverage();put(k,{...row,stage:'CLOSED',classification:'LOCAL_SETTLED_REMOTE_UNKNOWN',...(derived?{derivedTiming:true}:{}),...(retained?{terminal:{incarnation,at:t,delay}}:{})});const prior=ownSchedule(g,route);
   const protect=prior?.earlyUsed===true&&prior.incarnation===incarnation&&row.earlyWindow===prior.id;
   const schedule=!protect?{id:k,incarnation,at:t,delay}:
    delay>prior.delay-(t-prior.at)?{...prior,at:t,delay,extended:true}:prior;
   put(GLOBAL,timing({...g,active:null},t,route,schedule,trackBinding?.policy==='REPLAY_R6'));return 'COMMITTED';}}
   if(action==='UNKNOWN'){put(k,{...row,stage:'UNKNOWN',classification:'EMISSION_UNKNOWN'});return 'UNKNOWN_DENY';}
   return 'UNKNOWN_DENY';
  });}
  return Object.freeze({
   async claim({key:operation,predecessor,episode,current}){const k=operationKey(operation);if(!k)return 'UNKNOWN_DENY';
    const p=predecessor===undefined?null:operationKey(predecessor);
    if(episode!==undefined&&(!p||!Number.isSafeInteger(episode)||episode<1)||predecessor!==undefined&&(!p||p===k||typeof current!=='function'))return 'UNKNOWN_DENY';
    const d=key(route,generation,'DATA');return transact(p?[GLOBAL,d,k,p,proofKey,pointer,coverKey,'@d9r-data-budget']:[GLOBAL,d,k,proofKey,pointer,coverKey,'@d9r-data-budget'],(rows,put,get,drop)=>{const g=rows.get(GLOBAL),t=clock(g),data=rows.get(d);if(!startCurrent(rows,current))return 'UNKNOWN_DENY';if(t===null||data?.version!==1||data.kind!=='DATA'||data.state!=='SPENT'||data.dataPolicy!=='D9R_PLUS'||data.result!=='READY'||data.generation!==generation||!same(data.route,route)){return 'UNKNOWN_DENY';}if(rows.get(k)!==undefined||foldedAway(rows.get(coverKey),operation))return 'ALREADY_SPENT';if(p&&!current())return 'UNKNOWN_DENY';
    if(g.active!==null||rows.get('@d9r-data-budget')?.active?.cleanRecovery===true)return 'NO_DEBIT';
    if(!ready(g.hold,t))return 'NO_DEBIT';
    const own=ownSchedule(g,route);let schedule=own;
    if(!ready(othersSchedule(g,own),t))return 'NO_DEBIT';
    if(!ready(own,t)){
     const old=p?rows.get(p):null, terminal=old?.terminal;
     if(!p||schedule.incarnation!==incarnation||
        !valid(old)||old.incarnation!==incarnation||old.stage!=='CLOSED'||
        old.classification!=='LOCAL_SETTLED_REMOTE_UNKNOWN'||terminal?.incarnation!==incarnation||
        !Number.isFinite(terminal.at)||terminal.at<0||!Number.isSafeInteger(terminal.delay)||terminal.delay<0)return 'NO_DEBIT';
     if(schedule.earlyUsed){
      const origin=JSON.parse(schedule.id);
      // Once a successor extends the window, give the existing ordinary wake
      // an opportunity instead of allowing repeated extensions from the same owner.
      if(schedule.extended||!episode||episode<=(schedule.earlyEpisode??0)||
         !Array.isArray(origin)||origin.length!==5||key(route,generation,origin[4])!==schedule.id||
         terminal.at>t)return 'NO_DEBIT';
     }else if(schedule.id!==p||terminal.at!==schedule.at||terminal.delay!==schedule.delay)return 'NO_DEBIT';
     schedule={...schedule,earlyUsed:true,...(episode===undefined?{}:{earlyEpisode:episode})};
    }
    const coverage=rows.get(coverKey);
    const tracked=rows.get(proofKey).continuityVersion===TRACKED;
    if(tracked){
        if(!coverageOK(coverage,route,generation)||!coverage.dataClosed||coverage.sealed||coverage.open!==null||
           coverage.sourceId!==data.sourceId||coverage.writes===Number.MAX_SAFE_INTEGER)return 'UNKNOWN_DENY';
        const next={...coverage,writes:coverage.writes+1,open:operation};
        put(coverKey,next);
        foldRead({route,generation,coverage:next,binding:{...rows.get(proofKey),coveragePrevious:rows.get(proofKey).lastOperation},put,get,drop});
    }
    put(proofKey,{...rows.get(proofKey),lastOperation:operation});
    put(k,{version:1,kind:'READ',route:{...route},generation,state:'SPENT',stage:'RESERVED',incarnation,...(!tracked?{}:{coverageIndex:coverage.writes+1,coveragePrevious:rows.get(proofKey).lastOperation}),transportEpoch:originalBinding.epoch,transportBinding:originalBinding.id,classification:'LOCAL_FLIGHT_ACTIVE',...(schedule!==own?{earlyWindow:schedule.id}:{})});
    put(GLOBAL,{...g,active:k,...(schedule===own?{}:own===g.schedule?{schedule}:{paces:g.paces.map(s=>s===own?schedule:s)})});return 'COMMITTED';});},
   beforeDispatch:({key,current,closeRevoked})=>finish(key,'BEGIN',undefined,current,closeRevoked),noEmission:({key})=>finish(key,'NO_EMISSION'),
   settle:({key,delay,retainTerminal,normalLiveProof,localCurrent,derived})=>finish(key,'SETTLE',delay,retainTerminal,undefined,normalLiveProof,localCurrent,derived),unknown:operation=>finish(operation,'UNKNOWN'),
   fail:({key,delay,failure})=>finish(key,'FAIL',delay,failure),
   closeExcludedFetch:({key,current})=>finish(key,'EXCLUDED_FETCH',undefined,current),
   async terminalReceipt(operation){
    const k=operationKey(operation);
    if(!k)return 'UNKNOWN_DENY';
    return transact([k,proofKey],rows=>{
     const row=rows.get(k), proof=row?.terminal;
     if(!historical(row))return 'UNKNOWN_DENY';
     return valid(row)&&row.incarnation===incarnation&&row.stage==='CLOSED'&&
      row.classification==='LOCAL_SETTLED_REMOTE_UNKNOWN'&&proof?.incarnation===incarnation&&
      Number.isFinite(proof.at)&&proof.at>=0&&Number.isSafeInteger(proof.delay)&&proof.delay>=0
      ? {kind:'TERMINAL_SETTLED',at:proof.at,delay:proof.delay}:'UNKNOWN_DENY';
    },true);
   },
   async classify(operation){const k=operationKey(operation);if(!k)return 'EMISSION_UNKNOWN';return transact([k],rows=>{const row=rows.get(k);return valid(row)&&['NO_EMISSION_PROVEN','LOCAL_FLIGHT_ACTIVE','LOCAL_SETTLED_REMOTE_UNKNOWN','EMISSION_UNKNOWN'].includes(row.classification)?row.classification:'EMISSION_UNKNOWN';});}
  });
 }
 // Durable accounting evidence only. This cannot certify a retirement or admit an acquisition.
 function cutovers(row){
    const cut=row?.r7Cutover;
    return Array.isArray(cut)?cut:cut?[cut]:[];
 }
 function closureEpoch(binding,coverage){
    if(binding?.epoch===1)return !coverage?.r7Cutover;
    const cuts=cutovers(coverage);
    if(!cuts.length||Object.keys(cuts).length!==cuts.length||binding?.epoch!==cuts.length+1||
       !(binding.policy==='LIVE_READ'||binding.policy==='REPLAY_R6'&&binding.epoch===2))return false;
    const seen=new Set([binding.binding]);
    return cuts.every((cut,i)=>{
       const next=cuts[i+1];
       if(!bindingOK(cut?.from)||seen.has(cut.from)||typeof cut.fromIncarnation!=='string')return false;
       seen.add(cut.from);
       return cut.to===(next?next.from:binding.binding)&&cut.toIncarnation===(next?next.fromIncarnation:binding.incarnation)&&
          Number.isSafeInteger(cut.writes)&&cut.writes>(i?cuts[i-1].writes:0)&&cut.writes<=coverage.writes&&
          typeof cut.last==='string'&&cut.last.startsWith(coverage.generation+':READ:');
    });
 }
 async function readClosureEnrollment(route,generation){
    if(!routeOK(route)||!opOK(generation))return 'UNKNOWN_DENY';
    return transact([transportKey(route,generation),pointerKey(route),coverageKey(route,generation)],rows=>{
       const binding=rows.get(transportKey(route,generation)), coverage=rows.get(coverageKey(route,generation));
       return metaOK(binding,route,generation)&&binding.continuityVersion===TRACKED&&closureEpoch(binding,coverage)&&
          ['ACTIVE','REVOKED'].includes(binding.state)&&pointerIs(rows.get(pointerKey(route)),route,generation)&&
          coverageOK(coverage,route,generation)&&!coverage.sealed&&typeof coverage.closureVerifier==='string'
          ? {epoch:binding.epoch,binding:binding.binding,verifier:coverage.closureVerifier}:'UNKNOWN_DENY';
    },true);
 }
 async function readbackAccountingClosure(route,generation,authenticated){
    if(!routeOK(route)||!opOK(generation))return 'UNKNOWN_DENY';
    const coverage=coverageKey(route,generation), transport=transportKey(route,generation);
    const first=await transact([coverage,transport],rows=>{
       const row=rows.get(coverage), binding=rows.get(transport);
       if(!coverageOK(row,route,generation)||!metaOK(binding,route,generation)|| (binding.lastOperation!==null&&typeof binding.lastOperation!=='string'))return 'UNKNOWN_DENY';
       return {sourceId:row.sourceId,lastOperation:binding.lastOperation};
    },true);
    if(first==='UNKNOWN_DENY')return first;
    const data=key(route,generation,'DATA');
    const parent=first.sourceId===generation?null:key(route,first.sourceId,'DATA');
    const last=first.lastOperation===null?null:key(route,generation,first.lastOperation);
    const slot='@d9r-data-budget',pointer=pointerKey(route);
    return transact([coverage,transport,GLOBAL,slot,pointer,data,...(parent?[parent]:[]),...(last?[last]:[])],(rows,put,get)=>{
       const row=rows.get(coverage), binding=rows.get(transport), d=rows.get(data), g=rows.get(GLOBAL);
       if(!coverageOK(row,route,generation)||!row.dataClosed||row.open!==null||row.sourceId!==first.sourceId||
          !readyData(d,route,generation)||d.sourceId!==first.sourceId||!pointerIs(rows.get(pointer),route,generation)||
          !metaOK(binding,route,generation)||binding.continuityVersion!==TRACKED||!['ACTIVE','REVOKED'].includes(binding.state)||
          (!authenticated&&binding.state!=='REVOKED')||
          Reflect.ownKeys(binding).length!==12||!policyOK(binding.policy)||!bindingOK(binding.binding)||
          !Number.isSafeInteger(binding.epoch)||binding.epoch<1||typeof binding.incarnation!=='string'||
          binding.lastOperation!==first.lastOperation||clock(g)===null)return 'UNKNOWN_DENY';
       const budget=rows.get(slot);
       if(budget?.version!==1||typeof budget.closed?.key!=='string'||
          typeof budget.closed.incarnation!=='string'||!Number.isFinite(budget.closed.at)||budget.closed.at<0)return 'UNKNOWN_DENY';
       if(parent){
          const p=rows.get(parent);
          if(p?.version!==1||p.kind!=='DATA'||p.state!=='SPENT'||p.dataPolicy!=='D9R_PLUS'||p.generation!==first.sourceId||
             p.sourceId!==first.sourceId||!same(p.route,route)||p.followed!==true||
             !['SOURCE_NOT_READY','BROADCAST_WAITING','PREDECESSOR_TARGET_LAG','SOURCE_DISCOVERY_ABSENCE'].includes(p.result))return 'UNKNOWN_DENY';
       }
       function commitClosure(){
          if(!authenticated)return 'DURABLE_CLOSED';
          if(row.sealed||authenticated.current()!==true||!closureEpoch(binding,row)||binding.epoch!==authenticated.epoch||
             binding.binding!==authenticated.binding||row.closureVerifier!==authenticated.verifier)return 'UNKNOWN_DENY';
          if(!bindingOK(authenticated.dataBinding))return 'UNKNOWN_DENY';
          put(transport,{...binding,state:'REVOKED'});
          const {closureVerifier:consumed,...sealedCoverage}=row;
          put(coverage,{...sealedCoverage,sealed:true,initialAdmission:{state:'UNUSED',binding:authenticated.dataBinding}});
          return 'COMMITTED';
       }
               // Peer slots are observed, never changed. A clean local close need not wait
        // for another tab's ordinary flight. The DATA reservation still waits.
        function checkPeerData(){
           return withKnownPeerData(budget,route,get,commitClosure);
        }
        function finish(){
           return withKnownPeerRead(g,route,get,checkPeerData);
        }
        if(!last)return row.writes===0?finish():'UNKNOWN_DENY';
       const cuts=cutovers(row);
       const exact=(read,operation)=>inChain(read,operation,binding,cuts);
       function terminal(row,operation){
          return endedRead(row,route,generation)&&Number.isSafeInteger(row.transportEpoch)&&
             row.transportEpoch>0&&row.transportEpoch<=binding.epoch&&bindingOK(row.transportBinding)&&
             typeof row.incarnation==='string'&&(!authenticated||exact(row,operation));
       }
       // Down the chain from the READ with this number, to the first one or to the folded part.
       function below(previous,ordinal,done){
          if(ordinal===0){done(previous===null?finish():'UNKNOWN_DENY');return;}
          if(typeof previous!=='string'||!previous.startsWith(generation+':READ:')){done('UNKNOWN_DENY');return;}
          if(row.folded?.through===ordinal){done(previous===row.folded.last?finish():'UNKNOWN_DENY');return;}
          get(key(route,generation,previous),(prior,complete)=>{
             if(!terminal(prior,previous)||prior.coverageIndex!==ordinal){complete('UNKNOWN_DENY');return;}
             below(prior.coveragePrevious,ordinal-1,complete);
          });
       }
       const tail=rows.get(last);
       if(row.writes<1||!first.lastOperation.startsWith(generation+':READ:')||!terminal(tail,first.lastOperation)||tail.coverageIndex!==row.writes||
          (authenticated?!exact(tail,first.lastOperation):tail.incarnation!==binding.incarnation||tail.transportEpoch!==binding.epoch||tail.transportBinding!==binding.binding))return 'UNKNOWN_DENY';
       let result='UNKNOWN_DENY';
       below(tail.coveragePrevious,row.writes-1,value=>{result=value;});
       return result;
    },undefined,!authenticated);
 }
 async function sealAuthenticatedClosure(route,generation,proof){
    if(typeof proof?.current!=='function'||proof.current()!==true)return 'UNKNOWN_DENY';
    return readbackAccountingClosure(route,generation,proof);
 }
 function withKnownPeerRead(g,route,get,checkPeerData){
           if(g.active===null)return checkPeerData();
           const peerRoute=activeRoute(g);
           if(peerRoute.tabId===route.tabId)return 'UNKNOWN_DENY';
           get(g.active,(peer,done)=>{
              if(!opOK(peer?.generation)||!same(peer.route,peerRoute)||peer.version!==1||peer.kind!=='READ'||
                 peer.state!=='SPENT'||peer.incarnation!==incarnation||
                 !(peer.stage==='RESERVED'&&peer.classification==='LOCAL_FLIGHT_ACTIVE'||
                   peer.stage==='DISPATCHING'&&peer.classification==='EMISSION_UNKNOWN')){done('UNKNOWN_DENY');return;}
              get(transportKey(peerRoute,peer.generation),(transport,complete)=>{
                 if(!bindingMatches(transport,peerRoute,peer.generation,{policy:transport?.policy,
                    epoch:peer.transportEpoch,id:peer.transportBinding,incarnation:peer.incarnation})||
                    transport.state!=='ACTIVE'||typeof transport.lastOperation!=='string'||
                    g.active!==key(peerRoute,peer.generation,transport.lastOperation)){complete('UNKNOWN_DENY');return;}
                 get(pointerKey(peerRoute),(pointer,result)=>{
                    if(!pointerIs(pointer,peerRoute,peer.generation)){result('UNKNOWN_DENY');return;}
                    result(checkPeerData());
                 });
              });
           });
           return 'UNKNOWN_DENY';
 }
 function withKnownPeerData(budget,route,get,commitClosure){
           const active=budget.active;
           if(active===null)return commitClosure();
           if(active?.incarnation!==incarnation||typeof active.key!=='string')return 'UNKNOWN_DENY';
           get(active.key,(peer,complete)=>{
              if(!routeOK(peer?.route)||peer.route.tabId===route.tabId||!opOK(peer.generation)||
                 active.key!==key(peer.route,peer.generation,'DATA')||peer.version!==1||peer.kind!=='DATA'||
                 peer.dataPolicy!=='D9R_PLUS'||peer.state!=='SPENT'||peer.result!=='RESERVED'){complete('UNKNOWN_DENY');return;}
              complete(commitClosure());
           });
           return 'UNKNOWN_DENY';
 }
 async function successorIntake(route,generation,{kind,binding,newBinding,epoch,verifier,operation,current}){
    if(!routeOK(route)||!opOK(generation)||!bindingOK(binding)||typeof current!=='function'||
       (kind==='ADMIT'&&!opOK(operation))||(kind==='TRANSFER'&&!bindingOK(newBinding)))return 'UNKNOWN_DENY';
    const cover=coverageKey(route,generation), transport=transportKey(route,generation), pointer=pointerKey(route);
    const dataSlot='@d9r-data-budget';
    return transact([cover,transport,pointer,GLOBAL,dataSlot],(rows,put,get)=>{
       const row=rows.get(cover), previous=rows.get(transport), global=rows.get(GLOBAL), budget=rows.get(dataSlot);
       if(!coverageOK(row,route,generation)||row.sealed!==true||row.open!==null||!row.dataClosed||
          !metaOK(previous,route,generation)||previous.state!=='REVOKED'||!closureEpoch(previous,row)||
          !pointerIs(rows.get(pointer),route,generation)||clock(global)===null||budget?.version!==1||current()!==true)return 'UNKNOWN_DENY';
       const intake=row.initialAdmission;
       // Legacy sealed rows lack a positive unused marker and cannot qualify.
       if(!intake||intake.binding!==binding)return 'UNKNOWN_DENY';
       if(row.followed!==undefined&&row.followed!==false)return 'UNKNOWN_DENY';
       function take(){
          if(!current())return 'UNKNOWN_DENY';
          if(kind==='ADMIT'){
             if(intake.state==='WAITING')return intake.operation===operation?'COMMITTED':'UNKNOWN_DENY';
             if(!['UNUSED','TRANSFERRED'].includes(intake.state))return 'UNKNOWN_DENY';
             put(cover,{...row,initialAdmission:{state:'WAITING',binding,operation}});
             return 'COMMITTED';
          }
          // WAITING says by itself that nothing was reserved: the one reservation ends it in its own transaction. ADMITTED never counts as such,
          // not even without `followed`: the version before wrote it for both. The old binding and operation stop to count with the change below.
          if(!['UNUSED','TRANSFERRED','WAITING'].includes(intake.state)||intake.state==='WAITING'&&!opOK(intake.operation)||!handoffKey(row.handoffVerifier)||!bindingOK(intake.binding))return 'UNKNOWN_DENY';
          if(kind==='LOOKUP')return {epoch:previous.epoch,binding:intake.binding,verifier:row.handoffVerifier};
          if(kind!=='TRANSFER'||epoch!==previous.epoch||verifier!==row.handoffVerifier||newBinding===binding)return 'UNKNOWN_DENY';
          put(cover,{...row,initialAdmission:{state:'TRANSFERRED',binding:newBinding}});
          return 'COMMITTED';
       }
       return withKnownPeerRead(global,route,get,()=>withKnownPeerData(budget,route,get,take));
    },undefined,kind==='LOOKUP');
 }
 // The two parts of an unknown end. The operation: used up, its end unknown, for good; its record stays and no message can
 // still complete it. The one place that all tabs share: given back after a quarantine, when who held it can hold nothing any
 // more. Never by time alone: `why` names the proof the caller has.
 function detach({g,t,put,get,why,then,delay}){
    const held=g.active,[tabId,frameId,documentId,generation]=JSON.parse(held),route=activeRoute(g);
    if(!same(route,{tabId,frameId,documentId}))throw Error('INVALID_ACTIVE_ROUTE');
    get(held,(row,done)=>{
       const known=row?.version===1&&row.kind==='READ'&&row.state==='SPENT'&&row.generation===generation&&same(row.route,route)&&
          (row.stage==='CLOSED'?row.classification==='LOCAL_COMPLETE_TIME_HELD':['RESERVED','DISPATCHING','UNKNOWN'].includes(row.stage));
       if(!known){done('UNKNOWN_DENY');return;}
       get(transportKey(route,generation),(meta,complete)=>{
          if(!metaOK(meta,route,generation)||!['ACTIVE','REVOKED'].includes(meta.state)){complete('UNKNOWN_DENY');return;}
          put(transportKey(route,generation),{...meta,state:'REVOKED'});
          put(held,row.stage==='CLOSED'?{...row,released:why}:{...row,stage:'UNKNOWN',classification:'EMISSION_UNKNOWN',released:why});
          put(GLOBAL,{...g,active:null,hold:quarantine(g,t,held,delay)});
          complete(then);
       });
    });
    return 'UNKNOWN_DENY';
 }
 // The page itself says that this generation ended in it completely: nothing on its way, no script left that could read.
 // RELEASED: a READ of it has an unknown end. CLEAR: none has.
 function releaseEnded({route,generation,binding,delay,current}){
    if(!routeOK(route)||!opOK(generation)||!bindingOK(binding?.id)||!Number.isSafeInteger(binding.epoch)||typeof current!=='function')return 'UNKNOWN_DENY';
    const proofKey=transportKey(route,generation),coverKey=coverageKey(route,generation);
    return transact([GLOBAL,proofKey,coverKey],(rows,put,get)=>{
       const g=rows.get(GLOBAL),t=clock(g),meta=rows.get(proofKey),coverage=rows.get(coverKey);
       if(t===null||current()!==true||!metaOK(meta,route,generation)||!['ACTIVE','REVOKED'].includes(meta.state)||
          meta.binding!==binding.id||meta.epoch!==binding.epoch||!coverageOK(coverage,route,generation))return 'UNKNOWN_DENY';
       const holds=g.active!==null&&same(activeRoute(g),route)&&JSON.parse(g.active)[3]===generation;
       if(holds)return detach({g,t,put,get,why:'LOCAL_END',then:'RELEASED',delay});
       if(meta.state==='ACTIVE')put(proofKey,{...meta,state:'REVOKED'});
       return coverage.open===null?'CLEAR':'RELEASED';
    });
 }
 // Who holds a shared place, for the Worker to ask the browser about.
 function holders(){
    return transact([GLOBAL,'@d9r-data-budget'],rows=>{
       const g=rows.get(GLOBAL),active=rows.get('@d9r-data-budget')?.active??null;
       if(clock(g)===null)return 'UNKNOWN_DENY';
       const list=[];
       if(g.active!==null)list.push({key:g.active,route:activeRoute(g)});
       if(active!==null){
          const [tabId,frameId,documentId,generation]=JSON.parse(active.key),route={tabId,frameId,documentId};
          if(!routeOK(route)||active.key!==key(route,generation,'DATA'))throw Error('INVALID_ACTIVE_ROUTE');
          list.push({key:active.key,route});
       }
       return list;
    },true);
 }
 // The browser said that the document which holds this place does not exist any more.
 function releaseGone(held){
    return transact([GLOBAL,'@d9r-data-budget'],(rows,put,get)=>{
       const g=rows.get(GLOBAL),t=clock(g),budget=rows.get('@d9r-data-budget');
       if(t===null)return 'UNKNOWN_DENY';
       if(g.active===held)return detach({g,t,put,get,why:'DOCUMENT_GONE',then:'RELEASED'});
       if(budget?.version!==1||budget.active?.key!==held)return 'CLEAR';
       put('@d9r-data-budget',{version:1,active:null,closed:{key:held,incarnation,at:t}});
       put(GLOBAL,{...g,hold:quarantine(g,t,held)});
       return 'RELEASED';
    });
 }
 // Keeps what was observed of the quarantine, so that the next lifetime of the Worker goes on from there and not from the start.
 async function keepHold(){
    if(await transact([GLOBAL],rows=>rows.get(GLOBAL)?.hold!==undefined,true)!==true)return 0;
    return transact([GLOBAL],(rows,put)=>{
       const g=rows.get(GLOBAL),t=clock(g);
       if(t===null)return null;
       // The delays of a former Worker run beside it, each in full, and not one after the other.
       for(const s of [g.schedule,g.gate,...(g.paces??[])])left(s,t);
       const rest=Math.ceil(left(g.hold,t)),{hold,...others}=g;
       if(hold)put(GLOBAL,rest>0?{...g,hold:{...hold,incarnation,at:t,delay:rest}}:others);
       return rest;
    });
 }
 // The records of a document go when the browser says that it does not exist any more and every one of them is settled.
 // A new session is only the occasion to ask, never the proof. Anything reserved, on its way or of an unknown end stays,
 // with all other records of the document. null: not finished; the next Worker start goes on, each document being one transaction.
 async function dropEndedDocuments(current,gone){
    if(typeof current!=='string'||!current||!keyRange||typeof gone!=='function')return null;
    const range=(...head)=>{const text=JSON.stringify(head).slice(0,-1)+',';return keyRange.bound(text,text+'\uffff');};
    const ended=row=>row?.kind==='D26_COVERAGE'&&routeOK(row.route)&&row.session!==null&&row.session!==current;
    const documents=new Map();
    const all=await collect([range('@d26-coverage')],found=>found[0]);
    if(all===null)return null;
    for(const row of all)if(ended(row))documents.set(pointerKey(row.route),row.route);
    let dropped=0,open=false;
    for(const [pointer,route] of documents){
       if(await gone(route)!==true){open=true;continue;}
       const {tabId,frameId,documentId}=route,parts=[range('@d26-coverage',tabId,frameId,documentId),range(tabId,frameId,documentId),
          range('@r6-transport',tabId,frameId,documentId)];
       const done=await collect([...parts,GLOBAL,'@d9r-data-budget',pointer],([covers,operations,transports,g,budget,own],drop)=>{
          const settled=row=>row?.kind==='DATA'?row.state==='SPENT'&&row.result!=='RESERVED':endedRead(row,route,row?.generation);
          if(g?.version!==1||g.active!==null&&same(activeRoute(g),route)||budget?.version!==1||
             typeof budget.active?.key==='string'&&budget.active.key.startsWith(JSON.stringify([tabId,frameId,documentId]).slice(0,-1)+',')||
             own!==undefined&&!pointerIs(own,route)||
             !covers.every(row=>ended(row)&&coverageOK(row,route,row.generation)&&row.dataClosed&&row.open===null)||
             !operations.every(settled)||!transports.every(row=>metaOK(row,route,row?.generation)))return 0;
          for(const part of [...parts,pointer])drop(part);
          return 1;
       },true);
       if(done===null)return null;
       dropped+=done;
    }
    return open?null:dropped;
 }
 // One transaction over ranges and single keys. null: it could not be read or written, and nothing changed.
 async function collect(places,use,write=false){
    let db;try{db=await open();}catch{return null;}
    return new Promise(resolve=>{
       let answer=null,tx;
       try{
          tx=db.transaction(STORE,write?'readwrite':'readonly',{durability:'strict'});
          tx.oncomplete=()=>{db.close();resolve(answer);};tx.onabort=tx.onerror=()=>{db.close();resolve(null);};
          const s=tx.objectStore(STORE),found=[];let left=places.length;
          places.forEach((place,i)=>{const q=typeof place==='string'?s.get(place):s.getAll(place);
             q.onsuccess=()=>{found[i]=q.result;if(--left===0)try{answer=use(found,k=>s.delete(k));}catch{tx.abort();}};});
       }catch{db.close();resolve(null);}
    });
 }
 // How long each of these documents still waits; null while a READ is on its way.
 async function waits(routes){return transact([GLOBAL],rows=>{const g=rows.get(GLOBAL),t=clock(g);return t===null||g.active!==null?null:routes.map(route=>waitOf(g,t,route));},true);}
 // When the next of the waiting documents may go. Without one: when the last answer allows it.
 async function nextWakeDelay(routes=[]){return transact([GLOBAL],rows=>{const g=rows.get(GLOBAL),t=clock(g);if(t===null||g.active!==null)return null;return routes.length?Math.min(...routes.map(route=>waitOf(g,t,route))):Math.max(left(g.hold,t),left(g.schedule,t));},true);}
 const random=globalThis.crypto?.getRandomValues?.bind(globalThis.crypto);
 function transportBinding(){
  const id=Array.from(random(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
  return Object.freeze({id,incarnation});
 }
 return Object.freeze({waits,releaseEnded,releaseGone,holders,keepHold,dropEndedDocuments,successorIntake,readClosureEnrollment,sealAuthenticatedClosure,readbackAccountingClosure,transportBinding,data:dataBudget.reserve,finishData:dataBudget.finish,nextDataWakeDelay:dataBudget.nextDataWakeDelay,cleanChildCurrent:dataBudget.cleanChildCurrent,bound,nextWakeDelay,enrollTransport,revokeTransport,readTransport,replaceTransport});
}
module.exports=Object.freeze({createPersistentStore});
