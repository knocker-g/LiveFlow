'use strict';
const endpoints=new Set(['/youtubei/v1/live_chat/get_live_chat?prettyPrint=false','/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false']);
function createTransport(realm){let active=0,max=0,unknown=false;const counts={A:0,B:0};
 function send(epoch,url,init){if(!Object.hasOwn(counts,epoch)||!endpoints.has(url)||init?.method!=='POST'||init.credentials!=='omit'||typeof init.body!=='string'||active!==0){unknown=true;return Promise.reject(Error('FIXED_READ_OR_OVERLAP_DENIED'));}
   counts[epoch]++;active++;max=Math.max(max,active);let settled=false;
   function done(){if(!settled){settled=true;active--;}}
   let pending;try{pending=realm.fetch(url,init);}catch(e){done();throw e;}
   return Promise.resolve(pending).then(response=>{
     if(!(response.status>=200&&response.status<300)){unknown=true;return response;} // Unconsumed error body is not a completion receipt.
     let used=false;return Object.freeze({status:response.status,json(){if(used){unknown=true;throw Error('BODY_ALREADY_USED');}used=true;
       try{return Promise.resolve(response.json()).finally(done);}catch(e){done();throw e;}}});
   },e=>{done();throw e;});
 }
 return Object.freeze({send,status:()=>Object.freeze({...counts,active,max,unknown})});
}
function fixedChatURL(origin,path){
 if((origin!=='https://www.youtube.com'&&origin!=='https://youtube.com')||!endpoints.has(path))throw Error('FIXED_READ_ONLY');
 return origin+path;
}
module.exports=Object.freeze({createTransport,fixedChatURL});
