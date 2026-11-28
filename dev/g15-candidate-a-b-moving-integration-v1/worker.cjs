'use strict';
const {createGlobalSpent}=require('./dev-global-spent.js');
const {createBootstrapCourier}=require('./bootstrap-coordinator.js');
const {validateEnvelope,LIMITS,utf8Bytes}=require('./bootstrap-contract.js');
const {targetFromURL}=require('./production-worker.js');
const CHANNEL='LF_CANDIDATE_A_B_V1';
function installCandidateWorker(api,{indexedDB=globalThis.indexedDB,entropy=bytes=>globalThis.crypto.getRandomValues(bytes)}={}){
 const originals=new Map(),proofs=new WeakMap(),candidates=new WeakMap();let closed=false,committed=0,extractions=0,scriptApiCalls=0,slot=null;
 const key=r=>`${r.tabId}:${r.frameId}:${r.documentId}`;
 function random(){const a=new Uint8Array(16);entropy(a);return Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');}
 function principal(sender){try{const route={tabId:sender.tab.id,frameId:sender.frameId,documentId:sender.documentId};
   const checked=validateEnvelope({version:1,operationId:'0'.repeat(32),route,result:{status:'ERROR',stage:'COORDINATOR',code:'PERMIT_DENIED'}});
   const u=new URL(sender.url);return sender.id===api.runtime.id&&route.frameId===0&&checked.valid&&u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&['www.youtube.com','youtube.com'].includes(u.hostname)?Object.freeze(checked.value.route):null;
 }catch{return null;}}
 const engine=createGlobalSpent({indexedDB,recognizeFullL1:p=>proofs.get(p)||null,validateQualifiedB:(c,i)=>{const v=candidates.get(c);return !!v&&Object.isFrozen(v.binding)&&v.original===i&&originals.get(key(i.route))===i&&i.confirmed===true&&i.retired===true&&i.pending===true;}});
 const gate=Object.freeze({enabled:true,captureOriginal(sender,operation){const route=principal(sender);if(!route||originals.has(key(route)))return false;
   const targetId=targetFromURL(sender.url);
   if(!targetId||!/^[a-f0-9]{32}$/.test(operation.operationId))return false;
   originals.set(key(route),{route,targetId,operationId:operation.operationId,mode:operation.nativeMode,confirmed:false,retired:false,pending:false});return true;}});
 function enabled(){return new Promise(resolve=>{try{api.storage.local.get('LF_CANDIDATE_A_DEV_ENABLED',v=>resolve(v?.LF_CANDIDATE_A_DEV_ENABLED===true));}catch{resolve(false);}});}
 function plain(m){return !!m&&Object.getPrototypeOf(m)===Object.prototype&&Reflect.ownKeys(m).every(k=>typeof k==='string'&&Object.hasOwn(Object.getOwnPropertyDescriptor(m,k),'value'));}
 async function handle(m,sender){
   if(!plain(m)||m.channel!==CHANNEL)return {status:'DENY'};
   const route=principal(sender),original=route&&originals.get(key(route));if(!route||!original)return {status:'DENY'};
   if(m.kind==='CONFIRM_A'){
     if(Reflect.ownKeys(m).some(k=>!['channel','kind','operationId','targetId','mode'].includes(k))||m.operationId!==original.operationId||m.targetId!==original.targetId||m.mode!==original.mode||original.confirmed)return {status:'DENY'};
     original.confirmed=true;return {status:'CONFIRMED'};
   }
   if(m.kind==='RETIRE_A'){
     if(Reflect.ownKeys(m).some(k=>!['channel','kind','operationId'].includes(k))||m.operationId!==original.operationId)return {status:'DENY'};
     original.retired=true;return {status:'RETIRED'}; // Historical lineage only, no Parent revival.
   }
   if(m.kind==='RESERVE_B'){
     if(Reflect.ownKeys(m).some(k=>!['channel','kind','originalOperation','operationId','targetId','mode','fullL1'].includes(k))||closed||!original.confirmed||!original.retired||original.pending||m.originalOperation!==original.operationId||m.fullL1!==true||
       !/^[a-f0-9]{32}$/.test(m.operationId)||m.operationId===original.operationId||typeof m.targetId!=='string'||!m.targetId||utf8Bytes(m.targetId)>LIMITS.targetId||m.targetId===original.targetId||!['live','replay'].includes(m.mode))return {status:'DENY'};
     const binding=Object.freeze({operationId:m.operationId,targetId:m.targetId,mode:m.mode,route});
     original.pending=true; // Before first await; never unset or refund.
     if(!await enabled()){closed=true;return{status:'DENY'};}
     const p=Object.freeze({}),c=Object.freeze({});proofs.set(p,{identity:original});candidates.set(c,{original,binding});
     const answer=await engine.claim(c,p);closed=true;
     if(answer.status!=='SPENT')return {status:'UNKNOWN_DENY'};
     committed++;slot={...binding,original,ticket:random(),used:false,active:true,courier:null};
     return {status:'COMMITTED',route,operationId:slot.operationId,targetId:slot.targetId,mode:slot.mode,ticket:slot.ticket};
   }
   if(m.kind==='EXTRACT_B'){
     if(Reflect.ownKeys(m).some(k=>!['channel','kind','operationId','ticket','ownerOperation','targetId','mode'].includes(k))||!slot||slot.used||!slot.active||slot.original!==original||m.operationId!==slot.operationId||m.ticket!==slot.ticket||m.targetId!==slot.targetId||m.mode!==slot.mode||!/^[a-f0-9]{32}$/.test(m.ownerOperation))return {status:'DENY'};
     slot.used=true;extractions++;const captured=slot,listeners=new Set();
     return await new Promise(resolve=>{
       const channel={sender,onDisconnect:{addListener:f=>listeners.add(f),removeListener:f=>listeners.delete(f)},postMessage:envelope=>resolve({status:'DELIVERED',envelope})};
       captured.cancel=()=>{captured.active=false;for(const f of listeners)f();resolve({status:'UNKNOWN_DENY'});};
       captured.courier=createBootstrapCourier({scripting:{executeScript(args){if(!captured.active)return Promise.reject(Error('REVOKED'));scriptApiCalls++;return api.scripting.executeScript(args);}},extensionId:api.runtime.id,channel,operationId:m.ownerOperation,nativeMode:captured.mode,
         consumePermit:q=>captured.active&&q.operationId===m.ownerOperation&&['tabId','frameId','documentId'].every(k=>q.route[k]===route[k])?true:false});
       void captured.courier.dispatch().then(r=>{if(r.status!=='DELIVERED')resolve({status:'UNKNOWN_DENY'});},()=>resolve({status:'UNKNOWN_DENY'}));
     });
   }
   if(m.kind==='REVOKE_B'&&slot&&slot.original===original&&m.operationId===slot.operationId&&m.ticket===slot.ticket){slot.active=false;slot.cancel?.();return {status:'REVOKED'};}
   return {status:'DENY'};
 }
 api.runtime.onMessage.addListener((m,sender,reply)=>{
   if(m?.kind==='LF_CANDIDATE_A_WORKER_STATS'&&sender?.id===api.runtime.id&&sender.url===api.runtime.getURL('candidate-a.html')){reply({committed,extractionAttempts:extractions,scriptApiCalls,closed,installationOneShot:true});return false;}
   if(m?.channel!==CHANNEL)return false;
   void handle(m,sender).then(v=>{try{reply(v);}catch{closed=true;slot?.cancel?.();}},()=>{closed=true;try{reply({status:'UNKNOWN_DENY'});}catch{}});return true;
 });
 api.runtime.onInstalled.addListener(e=>{if(e.reason==='install')void engine.provisionFromBrowserInstall(e).catch(()=>{closed=true;});});
 return Object.freeze({gate,handle,stats:()=>Object.freeze({committed,extractions,scriptApiCalls,closed})});
}
module.exports=Object.freeze({installCandidateWorker,CHANNEL});
