'use strict';
const CHANNEL='LF_G15_SPENT_STORAGE_ONLY_V1';
const ENGINE_DB='liveflow-candidate-a-dev-installation-once-v1';
const DIAG_DB='liveflow-g15-spent-DIAGNOSTIC-ONLY-v1';
const STORE='global',KEY='B_ONCE';
function installDiagnostic(api,nativeIDB,createGlobalSpent,env=globalThis){
 const page=api.runtime.getURL('diagnostic.html'),parsed=new URL(page),origin=parsed.protocol+'//'+parsed.host;
 const events=[];let sequence=0,claims=0,race=null,raceUsed=false,uncertain=false;
 const incarnation=env.crypto?.randomUUID?.()||'UNAVAILABLE';
 function note(kind,status){events.push(Object.freeze({sequence:++sequence,kind,status}));if(events.length>32)events.shift();}
 // Name-only isolation. Requests, databases, object stores and transactions
 // returned below are the actual native objects. No transaction model here.
 const mappedIDB=Object.freeze({open(name,version){
   if(name!==ENGINE_DB||version!==1||!nativeIDB)throw Error('DIAGNOSTIC_DB_ONLY');
   return nativeIDB.open(DIAG_DB,version);
 }});
 function makeEngine(idb=mappedIDB){
   // Diagnostic-only attestations exercise the storage branch; these objects
   // are never Original/B identities, Full-L1 receipts, or usable grants.
   const identity=Object.freeze({storageTestOnly:true}),candidate=Object.freeze({}),receipt=Object.freeze({});
   const engine=createGlobalSpent({indexedDB:idb,
     recognizeFullL1:r=>r===receipt?Object.freeze({identity}):null,
     validateQualifiedB:(c,i)=>c===candidate&&i===identity});
   return {engine,candidate,receipt};
 }
 function snapshot(){return new Promise(resolve=>{
   if(!nativeIDB)return resolve({status:'UNKNOWN_DENY',schema:'UNKNOWN',row:'UNKNOWN'});
   let request;try{request=nativeIDB.open(DIAG_DB,1);}catch{return resolve({status:'UNKNOWN_DENY',schema:'UNKNOWN',row:'UNKNOWN'});}
   request.onupgradeneeded=()=>request.transaction.abort(); // Never provision on read.
   request.onerror=request.onblocked=()=>resolve({status:'UNKNOWN_DENY',schema:'UNKNOWN',row:'UNKNOWN'});
   request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>db.close();
     try{if(db.version!==1||!db.objectStoreNames.contains(STORE)){db.close();return resolve({status:'UNKNOWN_DENY',schema:'UNKNOWN',row:'UNKNOWN'});}
       const tx=db.transaction(STORE,'readonly'),get=tx.objectStore(STORE).get(KEY);let row='UNKNOWN';
       get.onsuccess=()=>{const v=get.result;row=v?.version===1&&['READY','SPENT'].includes(v.state)&&Object.keys(v).length===2?v.state:'UNKNOWN';};
       tx.oncomplete=()=>{db.close();resolve({status:row==='UNKNOWN'?'UNKNOWN_DENY':row==='SPENT'?'ALREADY_SPENT':'NOT_TESTED',schema:'VERIFIED',row,readback:'TRANSACTION_COMPLETE'});};
       tx.onerror=tx.onabort=()=>{db.close();resolve({status:'UNKNOWN_DENY',schema:'UNKNOWN',row:'UNKNOWN'});};
     }catch{db.close();resolve({status:'UNKNOWN_DENY',schema:'UNKNOWN',row:'UNKNOWN'});}
   };
 });}
 async function claim(){
   if(uncertain)return {status:'UNKNOWN_DENY',reason:'PREVIOUS_OUTCOME_UNKNOWN_NO_RETRY',B_EFFECTS:0};
   if(++claims>8)return {status:'UNKNOWN_DENY',reason:'DIAGNOSTIC_ACTION_BOUND'};
   // Separate instances intentionally reach the shared native transaction,
   // rather than letting one volatile attempted flag decide a cross-tab race.
   const {engine,candidate,receipt}=makeEngine();
   const result=await engine.claim(candidate,receipt),read=await snapshot();
   const status=result.status==='SPENT'?'COMMITTED':result.status==='DENY'&&read.row==='SPENT'?'ALREADY_SPENT':'UNKNOWN_DENY';
   if(status==='UNKNOWN_DENY'||read.row==='UNKNOWN')uncertain=true;
   note('CLAIM',status);return {status,row:read.row,readback:read.readback||'UNKNOWN',strictCommit:status==='COMMITTED'?'COMMITTED':'NOT_TESTED',B_EFFECTS:0};
 }
 function join(documentId){
   if(!documentId||typeof documentId!=='string'||documentId.length>64)return Promise.resolve({status:'NOT_TESTED',reason:'BROWSER_DOCUMENT_ID_REQUIRED'});
   if(raceUsed)return Promise.resolve({status:'NOT_TESTED',reason:'RACE_ALREADY_ATTEMPTED'});
   if(!race){race={members:new Map(),timer:env.setTimeout(()=>{
     const old=race;race=null;raceUsed=true;uncertain=true;for(const r of old.members.values())r({status:'UNKNOWN_DENY',reason:'RACE_JOIN_TIMEOUT'});
   },20000)};}
   if(race.members.has(documentId))return Promise.resolve({status:'NOT_TESTED',reason:'DISTINCT_BROWSER_DOCUMENTS_REQUIRED'});
   return new Promise(resolve=>{
     race.members.set(documentId,resolve);if(race.members.size!==2)return;
     const current=race;race=null;raceUsed=true;env.clearTimeout(current.timer);
     void (async()=>{const before=await snapshot();
       const results=await Promise.all([claim(),claim()]); // Two native opens before either result.
       const committed=results.filter(r=>r.status==='COMMITTED').length;
       const already=results.filter(r=>r.status==='ALREADY_SPENT').length;
       const verdict=before.row==='READY'&&committed===1&&already===1?'ONE_WINNER':before.row==='SPENT'?'NOT_TESTED_ALREADY_SPENT':'UNKNOWN_DENY';
       note('RACE',verdict);let n=0;for(const reply of current.members.values())reply({status:results[n++].status,race:verdict,participants:2,distinctBrowserDocuments:true,committed,alreadySpent:already,B_EFFECTS:0});
     })().catch(()=>{for(const reply of current.members.values())reply({status:'UNKNOWN_DENY'});});
   });
 }
 function allowed(message,sender){
   if(sender?.id!==api.runtime.id||sender.url!==page||sender.tab?.incognito===true||
     (sender.frameId!==undefined&&sender.frameId!==0)||(sender.origin!==undefined&&sender.origin!==origin))return false;
   if(!message||Object.getPrototypeOf(message)!==Object.prototype)return false;
   const d=Object.getOwnPropertyDescriptors(message);
   if(Reflect.ownKeys(d).some(k=>!['channel','kind','request'].includes(k)||!Object.hasOwn(d[k],'value')))return false;
   return message.channel===CHANNEL&&['STATUS','CLAIM','RACE_JOIN','UNAVAILABLE'].includes(message.kind)&&
     Number.isSafeInteger(message.request)&&message.request>=0&&message.request<=4096;
 }
 const listener=(message,sender,sendResponse)=>{
   if(!allowed(message,sender))return false;
   let answered=false;
   const timeout=env.setTimeout(()=>reply({status:'UNKNOWN_DENY',reason:'ACTION_TIMEOUT_NO_RETRY'}),30000);
   function reply(result){if(answered)return;answered=true;env.clearTimeout(timeout);
     if(result.reason==='ACTION_TIMEOUT_NO_RETRY'&&['CLAIM','RACE_JOIN'].includes(message.kind))uncertain=true;
     try{sendResponse({...result,storageTestOnly:true,incarnation,events:[...events],B_EFFECTS:0});}catch{if(['CLAIM','RACE_JOIN'].includes(message.kind))uncertain=true;/* ACK loss never refunds or retries. */}}
   let work;
   try{if(message.kind==='STATUS')work=snapshot();
     else if(message.kind==='CLAIM')work=claim();
     else if(message.kind==='RACE_JOIN')work=join(sender.documentId);
     else {const test=makeEngine(null);work=test.engine.claim(test.candidate,test.receipt).then(r=>({status:'UNKNOWN_DENY',control:'UNAVAILABLE_STORAGE',controlPassed:r.status==='UNKNOWN_DENY',storageResult:r.status,B_EFFECTS:0}));}
     Promise.resolve(work).then(reply,()=>reply({status:'UNKNOWN_DENY'}));
   }catch{reply({status:'UNKNOWN_DENY'});}return true;
 };
 api.runtime.onMessage.addListener(listener);
 api.runtime.onInstalled.addListener(event=>{
   if(event.reason!=='install'){note('INSTALL','NO_REARM');return;}
   const {engine}=makeEngine();
   void engine.provisionFromBrowserInstall(event).then(s=>note('INSTALL',s),()=>note('INSTALL','UNKNOWN_DENY'));
 });
 return Object.freeze({snapshot,listener}); // Closed test composition, no global export.
}
module.exports=Object.freeze({installDiagnostic,CHANNEL,ENGINE_DB,DIAG_DB});
