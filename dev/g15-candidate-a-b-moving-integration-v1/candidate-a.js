'use strict';
const out=document.getElementById('out'),flag=document.getElementById('enabled');
chrome.storage.local.get('LF_CANDIDATE_A_DEV_ENABLED',v=>{flag.checked=v?.LF_CANDIDATE_A_DEV_ENABLED===true;});
document.getElementById('save').addEventListener('click',()=>chrome.storage.local.set({LF_CANDIDATE_A_DEV_ENABLED:flag.checked},()=>{out.textContent='保存しました。次のDocumentのみ。既存Owner/Spent状態は変更しません。';}));
document.getElementById('read').addEventListener('click',async()=>{
 try{const worker=await chrome.runtime.sendMessage({kind:'LF_CANDIDATE_A_WORKER_STATS'});
   const tabs=await chrome.tabs.query({url:['https://www.youtube.com/*','https://youtube.com/*']}),content=[];
   for(const tab of tabs.slice(0,16)){try{content.push({tab:tab.id,status:await chrome.tabs.sendMessage(tab.id,{kind:'LF_CANDIDATE_A_CONTENT_STATS'})});}catch{content.push({tab:tab.id,status:'NOT_AVAILABLE'});}}
   out.textContent=JSON.stringify({worker,content,sampledTabs:content.length,truncated:tabs.length>16,scope:'per-Document counters; non-atomic sampling; no remote peak/pixel proof; Worker counters reset on restart, not budget'},null,2);
 }catch{out.textContent='UNKNOWN — no retry or grant was requested.';}
});
