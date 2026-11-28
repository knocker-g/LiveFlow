'use strict';
// Isolated DEV Worker accounting. No refund, authority mint, expiry, or network.
const DB='liveflow-d-secure-v1-accounting',STORE='operations',GLOBAL='@global';
const same=(a,b)=>a&&b&&['tabId','frameId','documentId'].every(k=>a[k]===b[k]);
const routeOK=r=>r&&Number.isSafeInteger(r.tabId)&&r.tabId>=0&&r.frameId===0&&typeof r.documentId==='string'&&/^(?:[a-f\d]{32}|[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})$/i.test(r.documentId);
const opOK=s=>typeof s==='string'&&/^[a-f\d]{32}$/.test(s);
function createPersistentStore({indexedDB,now,incarnation=globalThis.crypto?.randomUUID?.()}){
 let lastTime=-1,clockFault=false;const resumedDelays=new Map();
 async function open(){return new Promise((resolve,reject)=>{let q;try{q=indexedDB.open(DB,1);}catch(e){reject(e);return;}q.onupgradeneeded=e=>{if(e.oldVersion!==0){q.transaction.abort();return;}q.result.createObjectStore(STORE).put({version:1,clockDomain:'WORKER_MONOTONIC_V1',active:null,schedule:null},GLOBAL);};q.onerror=q.onblocked=()=>reject(Error('DB_UNKNOWN'));q.onsuccess=()=>{const db=q.result;db.onversionchange=()=>db.close();if(db.version!==1||!db.objectStoreNames.contains(STORE)){db.close();reject(Error('SCHEMA_UNKNOWN'));return;}resolve(db);};});}
 async function transact(keys,change){try{const db=await open();return await new Promise(resolve=>{let answer='UNKNOWN_DENY',tx;try{tx=db.transaction(STORE,'readwrite',{durability:'strict'});tx.oncomplete=()=>{db.close();resolve(answer);};tx.onabort=tx.onerror=()=>{db.close();resolve('UNKNOWN_DENY');};if(tx.durability!=='strict'){tx.abort();return;}const s=tx.objectStore(STORE),rows=new Map();let remaining=keys.length;for(const key of keys){const get=s.get(key);get.onsuccess=()=>{rows.set(key,get.result);if(--remaining===0)try{answer=change(rows,(k,v)=>s.put(v,k));}catch{tx.abort();}};}}catch{db.close();resolve('UNKNOWN_DENY');}});}catch{return 'UNKNOWN_DENY';}}
 const key=(r,g,o)=>JSON.stringify([r.tabId,r.frameId,r.documentId,g,o]);
 function clock(g){let t;try{t=now();}catch{clockFault=true;return null;}if(clockFault||typeof incarnation!=='string'||!incarnation||!Number.isFinite(t)||t<0||t<lastTime||g?.version!==1||g.clockDomain!=='WORKER_MONOTONIC_V1'||!(g.active===null||typeof g.active==='string')||!(g.schedule===null||g.schedule&&typeof g.schedule.id==='string'&&typeof g.schedule.incarnation==='string'&&Number.isFinite(g.schedule.at)&&g.schedule.at>=0&&Number.isSafeInteger(g.schedule.delay)&&g.schedule.delay>=0)){clockFault=true;return null;}lastTime=t;return t;}
 function ready(g,t){const s=g.schedule;if(!s)return true;if(s.incarnation===incarnation)return t-s.at>=s.delay;
  // A new lifetime cannot interpret old performance timestamps. Re-observe the
  // full RESPONSE-derived delay on this lifetime, never release an active slot.
  if(!resumedDelays.has(s.id))resumedDelays.set(s.id,t);return t-resumedDelays.get(s.id)>=s.delay;
 }
 async function data({route,operationId}){if(!routeOK(route)||!opOK(operationId))return 'UNKNOWN_DENY';const k=key(route,operationId,'DATA');return transact([GLOBAL,k],(rows,put)=>{if(clock(rows.get(GLOBAL))===null)return 'UNKNOWN_DENY';if(rows.get(k)!==undefined)return 'ALREADY_SPENT';put(k,{version:1,kind:'DATA',route:{...route},generation:operationId,state:'SPENT'});return 'COMMITTED';});}
 function bound(route,generation){if(!routeOK(route)||!opOK(generation))return null;
  const valid=r=>r?.version===1&&r.kind==='READ'&&r.state==='SPENT'&&r.generation===generation&&same(r.route,route);
  function operationKey(operation){return typeof operation==='string'&&operation.length>0&&operation.length<=256?key(route,generation,operation):null;}
  async function finish(operation,action,delay){const k=operationKey(operation);if(!k)return 'UNKNOWN_DENY';return transact([GLOBAL,k],(rows,put)=>{const g=rows.get(GLOBAL),t=clock(g),row=rows.get(k);if(t===null||!valid(row)||g.active!==k)return 'UNKNOWN_DENY';
   if(action==='BEGIN'){if(row.stage!=='RESERVED'||row.incarnation!==incarnation)return 'ALREADY_SPENT';put(k,{...row,stage:'DISPATCHING',classification:'EMISSION_UNKNOWN'});return 'COMMITTED';}
   if(action==='NO_EMISSION'){if(row.stage!=='RESERVED')return 'UNKNOWN_DENY';put(k,{...row,stage:'CLOSED',classification:'NO_EMISSION_PROVEN'});put(GLOBAL,{...g,active:null});return 'COMMITTED';}
   if(action==='SETTLE'){if(row.stage!=='DISPATCHING'||!Number.isSafeInteger(delay)||delay<0)return 'UNKNOWN_DENY';put(k,{...row,stage:'CLOSED',classification:'LOCAL_SETTLED_REMOTE_UNKNOWN'});put(GLOBAL,{...g,active:null,schedule:{id:k,incarnation,at:t,delay}});return 'COMMITTED';}
   if(action==='UNKNOWN'){put(k,{...row,stage:'UNKNOWN',classification:'EMISSION_UNKNOWN'});return 'UNKNOWN_DENY';}
   return 'UNKNOWN_DENY';
  });}
  return Object.freeze({
   async claim({key:operation}){const k=operationKey(operation);if(!k)return 'UNKNOWN_DENY';const d=key(route,generation,'DATA');return transact([GLOBAL,d,k],(rows,put)=>{const g=rows.get(GLOBAL),t=clock(g),data=rows.get(d);if(t===null||data?.version!==1||data.kind!=='DATA'||data.state!=='SPENT'||data.generation!==generation||!same(data.route,route))return 'UNKNOWN_DENY';if(rows.get(k)!==undefined)return 'ALREADY_SPENT';if(g.active!==null||!ready(g,t))return 'NO_DEBIT';put(k,{version:1,kind:'READ',route:{...route},generation,state:'SPENT',stage:'RESERVED',incarnation,classification:'LOCAL_FLIGHT_ACTIVE'});put(GLOBAL,{...g,active:k});return 'COMMITTED';});},
   beforeDispatch:({key})=>finish(key,'BEGIN'),noEmission:({key})=>finish(key,'NO_EMISSION'),
   settle:({key,delay})=>finish(key,'SETTLE',delay),unknown:operation=>finish(operation,'UNKNOWN'),
   async classify(operation){const k=operationKey(operation);if(!k)return 'EMISSION_UNKNOWN';return transact([k],rows=>{const row=rows.get(k);return valid(row)&&['NO_EMISSION_PROVEN','LOCAL_FLIGHT_ACTIVE','LOCAL_SETTLED_REMOTE_UNKNOWN','EMISSION_UNKNOWN'].includes(row.classification)?row.classification:'EMISSION_UNKNOWN';});}
  });
 }
 async function nextWakeDelay(){return transact([GLOBAL],rows=>{const g=rows.get(GLOBAL),t=clock(g);if(t===null||g.active!==null)return null;if(!g.schedule)return 0;const s=g.schedule;if(s.incarnation===incarnation)return Math.max(0,s.delay-(t-s.at));if(!resumedDelays.has(s.id))resumedDelays.set(s.id,t);return Math.max(0,s.delay-(t-resumedDelays.get(s.id)));});}
 return Object.freeze({data,bound,nextWakeDelay});
}
module.exports=Object.freeze({createPersistentStore,DB,STORE});
