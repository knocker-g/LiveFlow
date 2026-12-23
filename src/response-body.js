'use strict';
// Private response stream boundary. No numeric Host default, network or retry.
function validResponsePolicy(p){return p&&Number.isSafeInteger(p.maxBytes)&&p.maxBytes>0;}
function bodyError(code,localBodySettled,bytes){return Object.assign(Error(code),{code,localBodySettled,bytes});}
// A stream that broke off cannot be cancelled any more: it has ended by itself. An open one has not.
async function endedStream(reader){
 let open=true;const closed=reader.closed;
 if(typeof closed?.then!=='function')return false;
 closed.then(()=>{open=false;},()=>{open=false;});
 for(let i=0;i<3;i++)await null;
 return !open;
}
async function readBoundedJSON(response,policy,{signal,parse=JSON.parse}={}){
 if(!validResponsePolicy(policy))throw bodyError('RESPONSE_POLICY_UNQUALIFIED',false,0);
 let reader,bytes=0,eof=false,cancelPromise=null,aborted=false,abortWake;
 const abortNotice=new Promise(resolve=>{abortWake=resolve;}),sentinel={};
 let headerOversize=false,contentLengthPresent=false,contentLengthValue;try{const raw=response.headers?.get('content-length');contentLengthPresent=typeof raw==='string';if(contentLengthPresent&&/^\d+$/.test(raw.trim())){const n=Number(raw);if(Number.isSafeInteger(n)&&n>=0){contentLengthValue=n;headerOversize=n>policy.maxBytes;}}}catch{}
 const metadata=()=>Object.freeze({bytes,contentLengthPresent,...(contentLengthValue===undefined?{}:{contentLengthValue})});
 // Content-Length is advisory (may describe compressed bytes or be incorrect).
 // Only decoded stream bytes below decide admission; header never raises the cap.
 async function cancel(){if(!cancelPromise)cancelPromise=Promise.resolve().then(()=>reader.cancel());await cancelPromise;}
 const onAbort=()=>{aborted=true;void cancel().catch(()=>{});abortWake(sentinel);};
 try{
  if(!response.body||typeof response.body.getReader!=='function')throw bodyError('BODY_STREAM_UNAVAILABLE',response.body===null,bytes);
  reader=response.body.getReader();signal?.addEventListener('abort',onAbort,{once:true});if(signal?.aborted)onAbort();
  const decoder=new TextDecoder('utf-8',{fatal:true}),parts=[];
  for(;;){if(aborted)throw Error('BODY_ABORTED');const result=await Promise.race([reader.read().catch(()=>{throw Error('BODY_CUT');}),abortNotice]);if(result===sentinel||aborted)throw Error('BODY_ABORTED');
   if(!result||typeof result.done!=='boolean')throw Error('BODY_PROTOCOL');if(result.done){eof=true;break;}
   const value=result.value;if(!ArrayBuffer.isView(value)||value.BYTES_PER_ELEMENT!==1)throw Error('BODY_CHUNK_INVALID');
   bytes+=value.byteLength;if(!Number.isSafeInteger(bytes)||bytes>policy.maxBytes)throw Error('RESPONSE_BODY_LIMIT');
   try{parts.push(decoder.decode(new Uint8Array(value.buffer,value.byteOffset,value.byteLength),{stream:true}));}catch{throw Error('INVALID_UTF8');}
  }
  try{parts.push(decoder.decode());}catch{throw Error('INVALID_UTF8');}if(aborted)throw Error('BODY_ABORTED');
  let payload;try{payload=parse(parts.join(''));}catch{throw Error('INVALID_JSON');}return Object.freeze({payload,...metadata(),headerOversize,localBodySettled:true});
 }catch(error){let settled=eof||error?.localBodySettled===true;if(reader&&!settled)try{await cancel();settled=true;}catch{settled=await endedStream(reader);}
  const codes=['BODY_STREAM_UNAVAILABLE','BODY_ABORTED','BODY_CUT','BODY_PROTOCOL','BODY_CHUNK_INVALID','RESPONSE_BODY_LIMIT','INVALID_UTF8','INVALID_JSON'];
  throw Object.assign(bodyError(codes.includes(error?.message)?error.message:'RESPONSE_BODY_INVALID',settled,bytes),metadata());
 }finally{try{signal?.removeEventListener('abort',onAbort);}catch{}try{reader?.releaseLock();}catch{}}
}
async function cancelBody(response){let reader;try{if(response.body===null)return true;if(!response.body||typeof response.body.cancel!=='function')return false;await response.body.cancel();return true;}
 catch{try{reader=response.body.getReader();return await endedStream(reader);}catch{return false;}finally{try{reader?.releaseLock();}catch{}}}}
// Reads an answer that is not used, to its end. true: every byte arrived and nothing of it is open in the page any more.
async function drainBody(response,policy,signal){
 let reader,bytes=0,wake;
 const aborted=new Promise(resolve=>{wake=()=>resolve(null);});
 try{
  if(response.body===null)return true;
  if(!validResponsePolicy(policy))return false;
  reader=response.body.getReader();
  signal?.addEventListener('abort',wake,{once:true});if(signal?.aborted)wake();
  for(;;){
   const result=await Promise.race([reader.read(),aborted]);
   if(result?.done===true)return true;
   bytes+=result?.value?.byteLength;
   if(!Number.isSafeInteger(bytes)||bytes>policy.maxBytes)break;
  }
 }catch{}finally{signal?.removeEventListener('abort',wake);if(reader)try{reader.releaseLock();}catch{}}
 return false;
}
module.exports=Object.freeze({readBoundedJSON,cancelBody,drainBody,validResponsePolicy});
