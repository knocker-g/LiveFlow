// Extension-private pure helpers. No transport, storage or acquisition capability.
export const ORIGIN = 'http://127.0.0.1:18738';
export const PATH = '/probe-page.html';
export const DOMAIN = 'G15_H1_AUTH_ONLY_V1';
export const KEYS = Object.freeze({root:'h1.root',birth:'h1.birth',operation:'h1.operation',
  spent:'h1.spent',unknown:'h1.unknown',summary:'h1.summary'});
export function exact(v, keys) {
  if (!v || Object.getPrototypeOf(v)!==Object.prototype) return false;
  const own=Reflect.ownKeys(v);
  return own.length===keys.length && own.every(k=>keys.includes(k) &&
    Object.hasOwn(Object.getOwnPropertyDescriptor(v,k),'value'));
}
export const id = v => typeof v==='string' && /^[0-9a-f]{64}$/.test(v);
export const uuid = v => typeof v==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function allowedURL(raw) {
  try { const u=new URL(raw); return u.origin===ORIGIN && u.pathname===PATH && !u.search && !u.hash && !u.username && !u.password; }
  catch {return false;}
}
export function sameTuple(a,b) {
  return ['extensionId','tabId','frameId','documentId'].every(k=>a[k]===b[k]);
}
export function transcript(c) {
  return JSON.stringify([DOMAIN,1,c.session,c.parent,c.operation,c.tuple.extensionId,
    c.tuple.tabId,c.tuple.frameId,c.tuple.documentId,c.incarnation,c.attempt,c.nonce]);
}
export function publicVerifier(v) {
  return exact(v,['key_ops','ext','kty','x','y','crv']) && v.kty==='EC' && v.crv==='P-256' &&
    v.ext===true && Array.isArray(v.key_ops) && v.key_ops.length===1 && v.key_ops[0]==='verify' &&
    [v.x,v.y].every(x=>typeof x==='string' && /^[A-Za-z0-9_-]{43}$/.test(x));
}
export const initialSummary = () => ({
  phase:'H1',sender:'NOT_OBSERVED',documentId:'NOT_OBSERVED',lifecycle:'UNKNOWN',
  holder:'NOT_OBSERVED',spend:'SPEND_UNKNOWN',replay:'NOT_OBSERVED',
  incarnation:'NOT_OBSERVED',observer:'PROBE_INSTRUMENTED',authorizedNewEffect:false,
  hostResult:'RUNTIME_NOT_RUN'
});
export const summaryValues=Object.freeze({
  phase:['H1'],sender:['NOT_OBSERVED','SENDER_VALID','DENY'],
  documentId:['NOT_OBSERVED','DOCUMENT_ID_PRESENT','DENY'],
  lifecycle:['active','cached','prerender','pending_deletion','UNKNOWN'],
  holder:['NOT_OBSERVED','HOLDER_VERIFIED','DENY'],spend:['SPENT_CONFIRMED','SPEND_UNKNOWN'],
  replay:['NOT_OBSERVED','REPLAY_DENIED'],
  incarnation:['NOT_OBSERVED','INITIAL_INCARCATION','OLD_INCARCATION_DENIED'],
  observer:['PROBE_INSTRUMENTED'],authorizedNewEffect:[false],
  hostResult:['RUNTIME_NOT_RUN','API_PATH_OBSERVED','DENY','INCONCLUSIVE']
});
