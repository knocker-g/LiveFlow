import {pendingBinding,binding,principal,key,same,reply} from './contract.mjs';
const channel='LF_GATE_A_DEV_V1';
export function installAuthOnly({runtime,ledger}){
  const captured=new Map();
  // PRIVATE FUTURE HOOK ONLY: not reachable from runtime messages.
  // Caller must be actual Original Worker after used/request validation.
  function captureOriginal(sender,operation){
    const b=pendingBinding(principal(sender,runtime.id),operation);if(!b||captured.has(key(b)))return false;
    captured.set(key(b),b);
    // Never await persistence in Original Courier path. Catch sync/async failure.
    try{Promise.resolve(ledger.pending(b)).catch(()=>{});}catch{}
    return true;
  }
  async function handle(message,sender){
    try{
      if(!message||Object.getPrototypeOf(message)!==Object.prototype||
          Reflect.ownKeys(message).some(k=>!['channel','kind','operationId','generation','targetId','mode'].includes(k))||
          message.channel!==channel||!['FINAL_SUCCESS','INVALIDATE','STATUS'].includes(message.kind))return reply('DENY');
      const b=binding(principal(sender,runtime.id),message);if(!b)return reply('DENY');
      const row=await ledger.lookup(b);
      if(message.kind==='INVALIDATE'){
        const known=row||captured.get(key(b));if(!same(known,b))return reply('DENY');
        return reply(await ledger.invalidate(b));
      }
      // After restart only an existing valid durable record is considered.
      if(!same(row,b)||row.state==='INVALID')return reply('DENY');
      if(message.kind==='STATUS')return reply(row.state);
      // T0 Content-private assertion ONLY, not Worker-independent Owner proof.
      return reply(await ledger.promote(b));
    }catch{return reply('UNKNOWN_DENY');}
  }
  const listener=(message,sender,sendResponse)=>{
    if(message?.channel!==channel)return false;
    void handle(message,sender).then(sendResponse,()=>sendResponse(reply('UNKNOWN_DENY')));
    return true; // Chrome asynchronous sendResponse lifetime; no new Port.
  };
  runtime.onMessage.addListener(listener);
  return Object.freeze({captureOriginal,handle,dispose(){runtime.onMessage.removeListener(listener);}});
}
