import {ORIGIN,PATH,DOMAIN,KEYS,exact,id,uuid,allowedURL,sameTuple,transcript,
  publicVerifier,initialSummary,summaryValues} from './protocol.js';

// This extension has NO acquisition capabilities. All SPENT records are synthetic.
const randomId=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
const incarnation=randomId();
let enrollmentBusy=false;
const pending=new Map(),seen=new Set();
const accessReady=chrome.storage.session.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'}).then(()=>true,()=>false);
const rootOK=r=>exact(r,['schema','session','extensionId','createdBy']) && r.schema===1 &&
  id(r.session) && r.extensionId===chrome.runtime.id && r.createdBy==='FRESH_INSTALL';
const fixedDeny=()=>({kind:'RESULT',parentStatus:'DENY',spendStatus:'SPEND_UNKNOWN',authorizedNewEffect:false});
async function publish(patch) {
  try {
    const previous=(await chrome.storage.session.get(KEYS.summary))[KEYS.summary];
    const base=initialSummary();
    for (const k of Object.keys(base)) if(summaryValues[k].includes(previous?.[k]))base[k]=previous[k];
    for (const k of Object.keys(patch)) if(summaryValues[k]?.includes(patch[k]))base[k]=patch[k];
    await chrome.storage.session.set({[KEYS.summary]:base});
  } catch { /* Missing observation is INCONCLUSIVE. Never print raw exception. */ }
}
function senderTuple(sender) {
  if(sender?.id!==chrome.runtime.id || !Number.isSafeInteger(sender?.tab?.id) || sender.tab.id<0 ||
    sender.frameId!==0 || !uuid(sender.documentId) || !allowedURL(sender.url))return null;
  return Object.freeze({extensionId:sender.id,tabId:sender.tab.id,frameId:0,documentId:sender.documentId});
}
async function snapshot(tuple,parent,session) {
  if(!await accessReady)return null;
  const r=await chrome.storage.session.get(Object.values(KEYS));
  const root=r[KEYS.root],b=r[KEYS.birth],op=r[KEYS.operation],s=r[KEYS.spent];
  if(!rootOK(root) || !exact(b,['schema','session','parent','operation','tuple','verifier','writer']) ||
    !exact(op,['schema','session','parent','operation','kind','predecessor']) ||
    !exact(s,['schema','session','parent','operation','state','predecessor']) || r[KEYS.unknown] ||
    b.schema!==1 || op.schema!==1 || s.schema!==1 || !publicVerifier(b.verifier) || !id(b.writer) ||
    !sameTuple(tuple,b.tuple) || b.parent!==parent || b.session!==session || root.session!==session ||
    !id(b.parent) || !id(b.operation) || op.parent!==parent || s.parent!==parent ||
    op.session!==session || s.session!==session || op.operation!==b.operation || s.operation!==b.operation ||
    op.kind!=='PROBE_RECONCILIATION' || op.predecessor!=='ParentBirth' ||
    s.predecessor!=='OperationBirth' || s.state!=='SPENT')return null;
  return {root,birth:b};
}
async function writeOnce(key,value) {
  const current=await chrome.storage.session.get(key);
  if(Object.hasOwn(current,key))throw new Error('DENY');
  await chrome.storage.session.set({[key]:value});
  const readback=(await chrome.storage.session.get(key))[key];
  if(JSON.stringify(readback)!==JSON.stringify(value))throw new Error('DENY');
}

// Root is initialized only by a fresh extension installation, NEVER by recovery.
// Reload/update/browser restart root absence intentionally blocks reuse.
chrome.runtime.onInstalled.addListener(details=>{
  if(details.reason!=='install')return;
  void (async()=>{
    try {
      if(!await accessReady)return;
      await writeOnce(KEYS.root,{schema:1,session:randomId(),extensionId:chrome.runtime.id,createdBy:'FRESH_INSTALL'});
      await publish({hostResult:'INCONCLUSIVE'});
    } catch {await publish({hostResult:'DENY'});}
  })();
});

async function enroll(message,tuple) {
  if(!exact(message,['kind','version','parent','verifier']) || !id(message.parent) ||
    !publicVerifier(message.verifier) || enrollmentBusy)return fixedDeny();
  enrollmentBusy=true; // Never refunded after failed/unknown enrollment.
  let root;
  try {
    if(!await accessReady)return fixedDeny();
    const all=await chrome.storage.session.get(Object.values(KEYS));root=all[KEYS.root];
    if(!rootOK(root) || [KEYS.birth,KEYS.operation,KEYS.spent,KEYS.unknown].some(k=>Object.hasOwn(all,k)))return fixedDeny();
    const operation=randomId();
    const birth={schema:1,session:root.session,parent:message.parent,operation,tuple,verifier:message.verifier,writer:incarnation};
    await writeOnce(KEYS.birth,birth);
    await writeOnce(KEYS.operation,{schema:1,session:root.session,parent:message.parent,operation,
      kind:'PROBE_RECONCILIATION',predecessor:'ParentBirth'});
    await writeOnce(KEYS.spent,{schema:1,session:root.session,parent:message.parent,operation,
      state:'SPENT',predecessor:'OperationBirth'});
    if(!await snapshot(tuple,message.parent,root.session))return fixedDeny();
    return {kind:'ENROLLED',version:1,session:root.session,parent:message.parent,operation,tuple,authorizedNewEffect:false};
  } catch {
    try {if(rootOK(root))await writeOnce(KEYS.unknown,{schema:1,session:root.session,state:'UNKNOWN'});}catch { /* No retry. */ }
    return fixedDeny();
  }
}
async function authenticate(message,tuple) {
  const base=['kind','version','session','parent','attempt'];
  if(!exact(message,message.kind==='INIT'?base:[...base,'incarnation','signature']) ||
    ![message.session,message.parent,message.attempt].every(id))return fixedDeny();
  const checked=await snapshot(tuple,message.parent,message.session);
  if(!checked)return fixedDeny();
  const episode=`${message.parent}:${message.attempt}`;
  if(message.kind==='INIT') {
    if(pending.has(message.parent) || seen.has(episode))return fixedDeny();
    const c={kind:'CHALLENGE',version:1,domain:DOMAIN,session:message.session,parent:message.parent,
      operation:checked.birth.operation,tuple,incarnation,attempt:message.attempt,nonce:randomId()};
    seen.add(episode);pending.set(message.parent,{state:'PENDING',c,verifier:checked.birth.verifier});
    return c;
  }
  if(message.incarnation!==incarnation) {
    await publish({incarnation:'OLD_INCARCATION_DENIED'});return fixedDeny();
  }
  const p=pending.get(message.parent);
  if(!p || p.state!=='PENDING' || p.c.attempt!==message.attempt || !sameTuple(tuple,p.c.tuple)) {
    if(seen.has(episode))await publish({replay:'REPLAY_DENIED'});
    return fixedDeny();
  }
  p.state='VERIFYING';
  try {
    if(typeof message.signature!=='string' || !/^[A-Za-z0-9_-]{86}$/.test(message.signature))return fixedDeny();
    const verifier=await crypto.subtle.importKey('jwk',p.verifier,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
    const bytes=Uint8Array.from(atob(message.signature.replace(/-/g,'+').replace(/_/g,'/')+'=='),c=>c.charCodeAt(0));
    const valid=await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},verifier,bytes,new TextEncoder().encode(transcript(p.c)));
    const fresh=await snapshot(tuple,message.parent,message.session);
    if(!valid || !fresh || pending.get(message.parent)!==p || p.c.incarnation!==incarnation ||
      JSON.stringify(fresh.birth.verifier)!==JSON.stringify(p.verifier))return fixedDeny();
    p.state='CLOSED';pending.delete(message.parent);
    await publish({holder:'HOLDER_VERIFIED',spend:'SPENT_CONFIRMED',hostResult:'API_PATH_OBSERVED'});
    return {kind:'RESULT',session:message.session,parent:message.parent,attempt:message.attempt,incarnation,
      parentStatus:'AUTHENTICATED_PARENT',spendStatus:'SPENT_CONFIRMED',authorizedNewEffect:false};
  } finally {p.state='CLOSED';if(pending.get(message.parent)===p)pending.delete(message.parent);}
}
chrome.runtime.onMessage.addListener((message,sender,sendResponse)=>{
  // One internal receiver. No external/page bridge, acquisition listener or Port.
  if(!message || !['ENROLL','INIT','PROOF'].includes(message.kind))return;
  const tuple=senderTuple(sender);
  let answered=false;
  const once=result=>{if(answered)return;answered=true;try{sendResponse(result);}catch{/* Channel lost: no retry. */}};
  if(!tuple || message.version!==1) {once(fixedDeny());return;}
  void (async()=>{
    try {
      const life=['active','cached','prerender','pending_deletion'].includes(sender.documentLifecycle)?sender.documentLifecycle:'UNKNOWN';
      await publish({sender:'SENDER_VALID',documentId:'DOCUMENT_ID_PRESENT',lifecycle:life,
        incarnation:'INITIAL_INCARCATION'});
      const reply=message.kind==='ENROLL'?await enroll(message,tuple):await authenticate(message,tuple);
      once(reply);
    } catch {await publish({hostResult:'DENY',spend:'SPEND_UNKNOWN'});once(fixedDeny());}
  })();
  return true;
});
