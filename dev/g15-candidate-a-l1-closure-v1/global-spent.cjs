'use strict';
// DEV Worker-only candidate; not installed by this packet. No quota is derived
// from Parent records. A fresh Browser onInstalled(reason=install) is the sole
// provisioning entry; normal open/upgrade/missing state must never rearm READY.
const DB='liveflow-candidate-a-dev-installation-once-v1',STORE='global',KEY='B_ONCE';
function createGlobalSpent({indexedDB,validateQualifiedB,recognizeFullL1}){
 let attempted=false;
 function open(provision=false){return new Promise((resolve,reject)=>{
   if(!indexedDB||typeof indexedDB.open!=='function')return reject(Error('NATIVE_IDB_UNAVAILABLE'));
   const req=indexedDB.open(DB,1);let fresh=false;
   req.onupgradeneeded=event=>{if(!provision){req.transaction.abort();return;}
     if(event.oldVersion!==0){req.transaction.abort();return;}
     fresh=true;req.result.createObjectStore(STORE).put({state:'READY',version:1},KEY);};
   req.onerror=()=>reject(Error('DB_UNKNOWN'));req.onblocked=()=>reject(Error('DB_BLOCKED'));
   req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();resolve({db,fresh});};
 });}
 // Closed Worker composition invokes this only from Browser's onInstalled.
 async function provisionFromBrowserInstall(event){
   if(event?.reason!=='install')return 'DENY';
   try{const {db,fresh}=await open(true);db.close();return fresh?'PROVISIONED':'NO_REARM';}catch{return 'UNKNOWN_DENY';}
 }
 async function claim(candidate,receipt){
   if(attempted)return Object.freeze({status:'DENY'});
   let identity;
   try{identity=recognizeFullL1(receipt)?.identity;
     if(!identity||validateQualifiedB(candidate,identity)!==true)return Object.freeze({status:'DENY'});
   }catch{return Object.freeze({status:'DENY'});}
   attempted=true; // No retry from this incarnation after any async uncertainty.
   try{const {db}=await open(false);return await new Promise(resolve=>{
     let answer='UNKNOWN_DENY',tx;
     try{tx=db.transaction(STORE,'readwrite',{durability:'strict'});
       if(tx.durability!=='strict'){tx.abort();db.close();return resolve(Object.freeze({status:'UNKNOWN_DENY'}));}
       const store=tx.objectStore(STORE),get=store.get(KEY);
       get.onsuccess=()=>{try{
         if(get.result?.version!==1||get.result.state!=='READY'){answer='DENY';return;}
         // Fixed installation-wide key, not tab/document/target or Worker scope.
         store.put({version:1,state:'SPENT'},KEY);answer='SPENT';
       }catch{tx.abort();}};
       tx.oncomplete=()=>{db.close();resolve(Object.freeze({status:answer}));};
       tx.onabort=tx.onerror=()=>{db.close();resolve(Object.freeze({status:'UNKNOWN_DENY'}));};
     }catch{db.close();resolve(Object.freeze({status:'UNKNOWN_DENY'}));}
   });}catch{return Object.freeze({status:'UNKNOWN_DENY'});}
 }
 return Object.freeze({provisionFromBrowserInstall,claim});
}
module.exports=Object.freeze({createGlobalSpent});
