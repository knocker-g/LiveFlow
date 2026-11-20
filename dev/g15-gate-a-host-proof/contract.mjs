// DEV-only nonexecuting Parent records. No acquisition capabilities.
export const reply = status => Object.freeze({status, S1:'DISABLED', AUTHORIZED_NEW_EFFECT:false});
export function principal(sender, extensionId) {
  if (!sender || sender.id !== extensionId || sender.frameId !== 0 ||
      !Number.isSafeInteger(sender.tab?.id) || sender.tab.id < 0 ||
      typeof sender.documentId !== 'string' ||
      !/^(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(sender.documentId)) return null;
  return Object.freeze({extensionId,tabId:sender.tab.id,frameId:0,documentId:sender.documentId});
}
export function pendingBinding(p,value){
  if(!p||!value||Reflect.ownKeys(value).length!==2||
      !Object.hasOwn(value,'operationId')||!Object.hasOwn(value,'nativeMode')||
      !/^[0-9a-f]{32}$/.test(value.operationId)||!['live','replay'].includes(value.nativeMode))return null;
  return Object.freeze({...p,operationId:value.operationId,nativeMode:value.nativeMode});
}
export function binding(p, value) {
  if(!p || !value || !/^[0-9a-f]{32}$/.test(value.operationId) ||
      !Number.isSafeInteger(value.generation) || value.generation<0 ||
      typeof value.targetId!=='string' || !value.targetId || value.targetId.length>1024 ||
      !['live','replay'].includes(value.mode)) return null;
  return Object.freeze({...p,operationId:value.operationId,nativeMode:value.mode,generation:value.generation,targetId:value.targetId,mode:value.mode});
}
const fields=['extensionId','tabId','frameId','documentId','operationId','nativeMode'];
export const same=(a,b)=>!!a&&!!b&&fields.every(k=>a[k]===b[k])&&
  (!Object.hasOwn(a,'generation')||['generation','targetId','mode'].every(k=>a[k]===b[k]));
// One key per original operation, not per claimed generation: mismatches cannot fork a record.
export const key=b=>JSON.stringify([b.extensionId,b.tabId,b.frameId,b.documentId,b.operationId]);
export function validRecord(r){if(!r||r.schema!==2)return false;
  const p=principal({id:r.extensionId,tab:{id:r.tabId},frameId:r.frameId,documentId:r.documentId},r.extensionId);
  if(!pendingBinding(p,{operationId:r.operationId,nativeMode:r.nativeMode}))return false;
  if(r.state==='REGISTERED_NONEXECUTING')return !!binding(p,r);
  return ['PENDING','INVALID'].includes(r.state)&&!Object.hasOwn(r,'generation')&&!Object.hasOwn(r,'targetId');
}
export function transition(old,b,action) {
  if(old!==undefined&&(!validRecord(old)||!fields.every(k=>old[k]===b[k])))return {status:'DENY'};
  if(old?.state==='INVALID')return {status:'DENY'};
  if(action==='INVALID')return {status:'INVALID',write:Object.fromEntries([...fields.map(k=>[k,b[k]]),['schema',2],['state','INVALID']])};
  if(action==='PENDING'&&old===undefined&&!Object.hasOwn(b,'generation')&&!Object.hasOwn(b,'targetId'))return {status:'PENDING',write:{...b,schema:2,state:'PENDING'}};
  if(action==='PROMOTE'&&old?.state==='PENDING'&&binding(principal({id:b.extensionId,tab:{id:b.tabId},frameId:b.frameId,documentId:b.documentId},b.extensionId),b))return {status:'REGISTERED_NONEXECUTING',write:{...b,schema:2,state:'REGISTERED_NONEXECUTING'}};
  return {status:'DENY'};
}
