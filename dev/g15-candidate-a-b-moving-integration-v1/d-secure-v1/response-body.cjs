'use strict';
// Private response stream boundary. No numeric Host default, network or retry.
function validResponsePolicy(p){return p&&Number.isSafeInteger(p.maxBytes)&&p.maxBytes>0;}
function bodyError(code,localBodySettled,bytes){return Object.assign(Error(code),{code,localBodySettled,bytes});}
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
  for(;;){if(aborted)throw Error('BODY_ABORTED');const result=await Promise.race([reader.read(),abortNotice]);if(result===sentinel||aborted)throw Error('BODY_ABORTED');
   if(!result||typeof result.done!=='boolean')throw Error('BODY_PROTOCOL');if(result.done){eof=true;break;}
   const value=result.value;if(!ArrayBuffer.isView(value)||value.BYTES_PER_ELEMENT!==1)throw Error('BODY_CHUNK_INVALID');
   bytes+=value.byteLength;if(!Number.isSafeInteger(bytes)||bytes>policy.maxBytes)throw Error('RESPONSE_BODY_LIMIT');
   try{parts.push(decoder.decode(new Uint8Array(value.buffer,value.byteOffset,value.byteLength),{stream:true}));}catch{throw Error('INVALID_UTF8');}
  }
  try{parts.push(decoder.decode());}catch{throw Error('INVALID_UTF8');}if(aborted)throw Error('BODY_ABORTED');
  let payload;try{payload=parse(parts.join(''));}catch{throw Error('INVALID_JSON');}return Object.freeze({payload,...metadata(),headerOversize,localBodySettled:true});
 }catch(error){let settled=eof||error?.localBodySettled===true;if(reader&&!settled)try{await cancel();settled=true;}catch{}
  const codes=['BODY_STREAM_UNAVAILABLE','BODY_ABORTED','BODY_PROTOCOL','BODY_CHUNK_INVALID','RESPONSE_BODY_LIMIT','INVALID_UTF8','INVALID_JSON'];
  throw Object.assign(bodyError(codes.includes(error?.message)?error.message:'RESPONSE_BODY_INVALID',settled,bytes),metadata());
 }finally{try{signal?.removeEventListener('abort',onAbort);}catch{}try{reader?.releaseLock();}catch{}}
}
async function cancelBody(response){try{if(response.body===null)return true;if(!response.body||typeof response.body.cancel!=='function')return false;await response.body.cancel();return true;}catch{return false;}}
module.exports=Object.freeze({readBoundedJSON,cancelBody,validResponsePolicy});
