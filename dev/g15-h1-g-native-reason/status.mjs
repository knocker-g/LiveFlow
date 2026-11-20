import {nativeReasons,ownerReasons,outcomes}from'./policy.mjs';
const result=document.getElementById('result');
document.getElementById('read').addEventListener('click',()=>{
 result.textContent='READING';
 try{chrome.storage.session.get('LF_H1G_NATIVE_REASON_V1',values=>{
  if(chrome.runtime.lastError){result.textContent='UNKNOWN';return;}
  const saved=values?.LF_H1G_NATIVE_REASON_V1;
  if(!saved){result.textContent='NOT_OBSERVED';return;}
  if(saved.version!==1||!Array.isArray(saved.contexts)||saved.contexts.length>8){result.textContent='UNKNOWN';return;}
  const safe=[];
  for(const row of saved.contexts){
   if(!Number.isSafeInteger(row.tab)||row.tab<0||!Number.isSafeInteger(row.scope)||row.scope<1||
     !Number.isSafeInteger(row.sequence)||row.sequence<0||row.sequence>4096||!Number.isSafeInteger(row.dropped)||row.dropped<0||row.dropped>4096||
     typeof row.overflow!=='boolean'||!Array.isArray(row.events)||row.events.length>64){result.textContent='UNKNOWN';return;}
   const events=[];for(const e of row.events){
    if(!e||!Number.isSafeInteger(e.sequence)||e.sequence<1||e.sequence>4096||
      !['NATIVE','OWNER_TERMINAL','PARENT_INVALID'].includes(e.category)||!outcomes.includes(e.nativeOutcome)||
      !nativeReasons.includes(e.nativeReason)||!ownerReasons.includes(e.ownerReason)){result.textContent='UNKNOWN';return;}
    events.push({sequence:e.sequence,category:e.category,nativeOutcome:e.nativeOutcome,nativeReason:e.nativeReason,ownerReason:e.ownerReason});
   }
   safe.push({tab:row.tab,scope:row.scope,sequence:row.sequence,dropped:row.dropped,overflow:row.overflow,events});
  }
  result.textContent=JSON.stringify(safe,null,2);
 });}catch{result.textContent='UNKNOWN';}
});
