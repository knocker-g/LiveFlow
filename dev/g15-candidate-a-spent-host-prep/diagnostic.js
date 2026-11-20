'use strict';
const output=document.getElementById('output'),previous=document.getElementById('previous');
let request=0,pending=false,uncertain=false;
const controls=[['status','STATUS'],['race','RACE_JOIN'],['claim','CLAIM'],['unavailable','UNAVAILABLE']];
for(const[id,kind]of controls)document.getElementById(id).addEventListener('click',async()=>{
 if(pending||(uncertain&&kind!=='STATUS'))return;
 pending=true;for(const[name]of controls)document.getElementById(name).disabled=true;
 try{previous.textContent=sessionStorage.getItem('LF_SPENT_DIAG_INCARNATION')||'NOT_TESTED';
   const r=await chrome.runtime.sendMessage({channel:'LF_G15_SPENT_STORAGE_ONLY_V1',kind,request:++request});
   if(!r||r.storageTestOnly!==true)throw Error('UNKNOWN_REPLY');
   if(r.incarnation)sessionStorage.setItem('LF_SPENT_DIAG_INCARNATION',r.incarnation);
   output.textContent=JSON.stringify(r,null,2);if(r.status==='UNKNOWN_DENY'&&kind!=='STATUS'&&kind!=='UNAVAILABLE')uncertain=true;
 }catch{output.textContent='UNKNOWN_DENY — ACK不明。再送しないでください。';uncertain=true;}
 finally{pending=false;for(const[name,k]of controls)document.getElementById(name).disabled=uncertain&&k!=='STATUS';}
});
