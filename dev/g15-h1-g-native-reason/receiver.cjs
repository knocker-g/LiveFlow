'use strict';
const diagnostic=require('./h1g-diagnostic.js');
const CHANNEL='LF_H1G_NATIVE_REASON_V1',KEY=CHANNEL,MAX_CONTEXTS=8;
function install(api){
 let queue=Promise.resolve(),disabled=false,queued=0;const contexts=new Map();
 try{queue=Promise.resolve(api.storage.session.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'})).catch(()=>{disabled=true;});}catch{disabled=true;}
 const listener=(packet,sender,reply)=>{
  if(packet?.channel!==CHANNEL)return false;
  try{
   if(sender?.id!==api.runtime.id||sender.frameId!==0||!Number.isSafeInteger(sender.tab?.id)||sender.tab.id<0||
    typeof sender.documentId!=='string'||!/^(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(sender.documentId)||
    Reflect.ownKeys(packet).length!==5||!Array.isArray(packet.events)||packet.events.length>64||
    !packet.events.every(diagnostic.validEvent)||!Number.isSafeInteger(packet.sequence)||packet.sequence<0||packet.sequence>4096||
    !Number.isSafeInteger(packet.dropped)||packet.dropped<0||packet.dropped>4096||typeof packet.overflow!=='boolean'){
     reply({status:'DENY'});return false;
   }
   // Bounded FIFO snapshots: never lose a terminal tail through coalescing.
   if(queued>=8){reply({status:'DROPPED'});return false;}
   const contextKey=sender.tab.id+'|'+sender.documentId;
   if(!contexts.has(contextKey)&&contexts.size>=MAX_CONTEXTS)contexts.delete(contexts.keys().next().value);
   let pending=contexts.get(contextKey);if(!pending){pending={scope:null};contexts.set(contextKey,pending);}
   const latest=Object.freeze({tab:sender.tab.id,sequence:packet.sequence,dropped:packet.dropped,overflow:packet.overflow,
     events:packet.events.map(e=>Object.freeze({...e}))});
   queued++;
   queue=queue.then(async()=>{
    try{
     if(disabled)return {status:'UNKNOWN'};
     const saved=(await api.storage.session.get(KEY))[KEY]||{version:1,nextScope:0,contexts:[]};
     if(saved.version!==1||!Number.isSafeInteger(saved.nextScope)||saved.nextScope<0||saved.nextScope>=65535||
       Object.keys(saved).length!==3||!Array.isArray(saved.contexts)||saved.contexts.length>MAX_CONTEXTS||
       !saved.contexts.every(row=>row&&Object.keys(row).length===6&&Number.isSafeInteger(row.scope)&&row.scope>0&&
        Number.isSafeInteger(row.tab)&&row.tab>=0&&Number.isSafeInteger(row.sequence)&&row.sequence>=0&&row.sequence<=4096&&
        Number.isSafeInteger(row.dropped)&&row.dropped>=0&&row.dropped<=4096&&typeof row.overflow==='boolean'&&
        Array.isArray(row.events)&&row.events.length<=64&&row.events.every(diagnostic.validEvent)))return {status:'UNKNOWN'};
     if(pending.scope===null)pending.scope=++saved.nextScope;
     if(saved.contexts.some(row=>row.scope===pending.scope&&row.sequence>=latest.sequence))return {status:'IGNORED'};
     const rows=saved.contexts.filter(row=>row.scope!==pending.scope).slice(-(MAX_CONTEXTS-1));
     rows.push({scope:pending.scope,...latest});
     await api.storage.session.set({[KEY]:{version:1,nextScope:saved.nextScope,contexts:rows}});
     return {status:'RECORDED'};
    }catch{return {status:'UNKNOWN'};}
    finally{queued--;}
   }).catch(()=>({status:'UNKNOWN'}));
   queue.then(value=>{try{reply(value);}catch{}},()=>{try{reply({status:'UNKNOWN'});}catch{}});return true;
  }catch{try{reply({status:'UNKNOWN'});}catch{}return false;}
 };
 api.runtime.onMessage.addListener(listener);
 return Object.freeze({dispose:()=>api.runtime.onMessage.removeListener(listener)});
}
module.exports=Object.freeze({install});
