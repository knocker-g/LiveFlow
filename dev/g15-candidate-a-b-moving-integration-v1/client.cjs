'use strict';
const authority=require('./dev-b-authority.js'),{createTransport}=require('./dev-b-transport.js');
const CHANNEL='LF_CANDIDATE_A_B_V1';
function createClient({api,realm,startContent,createBridge}){
 const originalDocument=realm.document,transport=createTransport(realm);let a=null,bBridge=null,shell=null,originalSnapshot=null,phase='A',poll=null,elapsed=0,bIssued=false,parentObserver=null,l1State='NOT_CREATED',l1Reason='NONE',nativeDecision='NOT_TESTED',confirmPromise=null,retiredPromise=null;
 function send(m){return new Promise((resolve,reject)=>{const timeout=realm.setTimeout(()=>reject(Error('ACK_UNKNOWN')),30000);try{api.runtime.sendMessage({...m,channel:CHANNEL},v=>{realm.clearTimeout(timeout);if(api.runtime.lastError||!v)reject(Error('ACK_UNKNOWN'));else resolve(v);});}catch(e){realm.clearTimeout(timeout);reject(e);}});}
 const originalGate=Object.freeze({enabled:true,createWitness(s){originalSnapshot=s;return Object.freeze({finalSuccess(ok){
   if(ok!==true||s.current()!==true||confirmPromise)return;confirmPromise=send({kind:'CONFIRM_A',operationId:s.operationId,targetId:s.targetId,mode:s.mode});void confirmPromise.catch(()=>{});
 },retire(){if(retiredPromise)return;retiredPromise=send({kind:'RETIRE_A',operationId:s.operationId});void retiredPromise.catch(()=>{});}});}});
 function fail(){phase='DENY';parentObserver?.disconnect();if(poll!==null){realm.clearTimeout(poll);poll=null;}}
 const dev={transport:(kind,url,init)=>transport.send(kind,url,init),disposeA(){shell?.dispose();},bindA(bridge,coordinator,ownerPort,route){
   if(a||!coordinator||bridge.devMeta().ownerPort!==ownerPort){fail();return;}
   a=Object.freeze({bridge,coordinator,ownerPort,route,originalDocument});l1State='OPEN';
 }};
 function life(){return Object.freeze({capture(v){if(shell){fail();return;}shell=v;},navigation(){wake();}});}
 function original(){startContent({createBridge:()=>createBridge({api,realm,gateA:originalGate,dev}),devLife:life()});}
 function random(){const bytes=new Uint8Array(16);realm.crypto.getRandomValues(bytes);return Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');}
 async function qualifyB(){
   if(phase!=='WAIT_B'||bIssued||realm.document!==originalDocument)return;
   const target=authority.targetFromURL(originalDocument.URL);if(!target||target===originalSnapshot?.targetId)return;
   phase='LINEAGE_WAIT';
   try{if(!confirmPromise||!retiredPromise){fail();return;}const[confirmed,retired]=await Promise.all([confirmPromise,retiredPromise]);if(phase!=='LINEAGE_WAIT'||confirmed.status!=='CONFIRMED'||retired.status!=='RETIRED'){fail();return;}}catch{fail();return;}
   phase='WAIT_B';
   const stats=transport.status();if(stats.active||stats.unknown||!shell?.status().disposed){fail();return;}
   const receipt=a.coordinator.receipt();if(!receipt)return;
   const candidate=authority.qualify({coordinator:a.coordinator,receipt,realm,route:a.route,operationId:random()});if(!candidate){nativeDecision=authority.lastDenial(originalDocument);return;}nativeDecision='V_MATCH';
   const info=authority.inspect(candidate);phase='RESERVING';bIssued=true;
   try{
     const ack=await send({kind:'RESERVE_B',originalOperation:originalSnapshot.operationId,operationId:info.operationId,targetId:info.targetId,mode:info.mode,fullL1:true});
     if(phase!=='RESERVING'||realm.document!==originalDocument||!authority.current(candidate)){fail();return;}
     const localTicket=authority.mint(candidate,ack);if(!localTicket){fail();return;}
     phase='B';parentObserver?.disconnect();
     startContent({createBridge:()=>{bBridge=createBridge({api,realm,dev,successor:{candidate,ack,localTicket}});return bBridge;},devLife:Object.freeze({capture(){},navigation(){}})});
   }catch{fail();}
 }
 function checkExit(){poll=null;if(phase!=='EXITING')return;
   const s=a.coordinator.inspect();l1State=s.state;l1Reason=s.reason;if(s.state==='UNKNOWN_DENY'){fail();return;}
   if(s.state==='CLOSED'){phase='WAIT_B';void qualifyB();return;}
   elapsed+=50;if(elapsed>=30000){fail();return;} // Wait deadline is denial, never a completion receipt.
   poll=realm.setTimeout(checkExit,50);
 }
 function wake(){
   if(realm.document!==originalDocument){fail();return;}
   if(phase==='A'&&a&&originalSnapshot){
     const target=authority.targetFromURL(originalDocument.URL);
     if(target!==originalSnapshot.targetId){phase='EXITING';a.coordinator.begin();checkExit();}
   }else if(phase==='WAIT_B')void qualifyB();
 }
 for(const name of['yt-navigate-start','yt-navigate-finish','yt-page-data-updated','load','visibilitychange'])realm.addEventListener(name,wake,true);
 try{parentObserver=new realm.MutationObserver(wake);parentObserver.observe(originalDocument.documentElement||originalDocument,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});}catch{parentObserver=null;}
 realm.addEventListener('pagehide',()=>{if(phase!=='B')fail();},true);
 api.runtime.onMessage.addListener((m,sender,reply)=>{if(m?.kind==='LF_CANDIDATE_A_CONTENT_STATS'&&sender?.id===api.runtime.id&&sender.url===api.runtime.getURL('candidate-a.html')){const meta=bBridge?.devMeta(),status=meta?.owner?.status();reply({phase,l1:l1State,l1Reason,nativeDecision,shellDisposed:shell?.status().disposed===true,Bphase:status?.phase||'NONE',Baccepted:status?.accepted||0,BactiveSnapshot:meta?.renderer.devState().activeDanmaku.size||0,...transport.status(),counters:'intact Content transport; local body/READ only, not remote concurrency or pixels'});}return false;});
 return Object.freeze({original,wake,dev,originalGate,status:()=>Object.freeze({phase,...transport.status()})});
}
module.exports=Object.freeze({createClient});
