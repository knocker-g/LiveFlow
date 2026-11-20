(()=>{
  'use strict';
  const originalDocument=document;
  const nativeURL=Object.getOwnPropertyDescriptor(Document.prototype,'URL')?.get;
  const DOMAIN='G15_H1_AUTH_ONLY_V1';
  let retired=false,privateKey=null,started=false;
  const randomId=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
  const isId=v=>typeof v==='string' && /^[0-9a-f]{64}$/.test(v);
  const exact=(v,keys)=>!!v && Object.getPrototypeOf(v)===Object.prototype &&
    Reflect.ownKeys(v).length===keys.length && Reflect.ownKeys(v).every(k=>keys.includes(k) &&
      Object.hasOwn(Object.getOwnPropertyDescriptor(v,k),'value'));
  const sameTuple=(a,b)=>['extensionId','tabId','frameId','documentId'].every(k=>a[k]===b[k]);
  function current() {
    if(retired || document!==originalDocument || typeof nativeURL!=='function')return false;
    try {const u=new URL(Reflect.apply(nativeURL,originalDocument,[]));return u.origin==='http://127.0.0.1:18738' &&
      u.pathname==='/probe-page.html' && !u.search && !u.hash;}catch{return false;}
  }
  function transcript(c) {
    return JSON.stringify([DOMAIN,1,c.session,c.parent,c.operation,c.tuple.extensionId,
      c.tuple.tabId,c.tuple.frameId,c.tuple.documentId,c.incarnation,c.attempt,c.nonce]);
  }
  function send(message) {
    return new Promise((resolve,reject)=>{
      chrome.runtime.sendMessage(message,reply=>{
        if(chrome.runtime.lastError || !current()){reject(new Error('DENY'));return;}
        resolve(reply);
      });
    });
  }
  addEventListener('pagehide',()=>{retired=true;privateKey=null;},{once:true});
  async function runH1() {
    if(started || !current())return;
    started=true; // One finite episode per installation, no retry after any error.
    try {
      const subtle=crypto.subtle;
      const generate=subtle.generateKey.bind(subtle),sign=subtle.sign.bind(subtle),exportPublic=subtle.exportKey.bind(subtle);
      const keys=await generate({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
      if(!current() || keys.privateKey.extractable!==false)return;
      privateKey=keys.privateKey;
      const verifier=await exportPublic('jwk',keys.publicKey);
      if(!current())return;
      const parent=randomId();
      const registered=await send({kind:'ENROLL',version:1,parent,verifier});
      if(!exact(registered,['kind','version','session','parent','operation','tuple','authorizedNewEffect']) ||
        registered.kind!=='ENROLLED' || registered.version!==1 || registered.parent!==parent ||
        registered.authorizedNewEffect!==false || !isId(registered.session) || !isId(registered.operation) ||
        !exact(registered.tuple,['extensionId','tabId','frameId','documentId']) ||
        registered.tuple.extensionId!==chrome.runtime.id || registered.tuple.frameId!==0 ||
        !Number.isSafeInteger(registered.tuple.tabId) || registered.tuple.tabId<0 ||
        typeof registered.tuple.documentId!=='string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(registered.tuple.documentId))return;
      const attempt=randomId();
      const init={kind:'INIT',version:1,session:registered.session,parent,attempt};
      const c=await send(init);
      if(!exact(c,['kind','version','domain','session','parent','operation','tuple','incarnation','attempt','nonce']) ||
        c.kind!=='CHALLENGE' || c.version!==1 || c.domain!==DOMAIN || c.session!==registered.session ||
        c.parent!==parent || c.operation!==registered.operation || c.attempt!==attempt ||
        !isId(c.incarnation) || !isId(c.nonce) || !exact(c.tuple,['extensionId','tabId','frameId','documentId']) ||
        !sameTuple(c.tuple,registered.tuple) || !current())return;
      // Only this owned fixed challenge is signed. No event listener exposes a signer.
      const signature=await sign({name:'ECDSA',hash:'SHA-256'},privateKey,new TextEncoder().encode(transcript(c)));
      if(!current())return;
      const encoded=btoa(String.fromCharCode(...new Uint8Array(signature))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
      const proof={kind:'PROOF',version:1,session:registered.session,parent,attempt,incarnation:c.incarnation,signature:encoded};
      const r=await send(proof);
      if(!exact(r,['kind','session','parent','attempt','incarnation','parentStatus','spendStatus','authorizedNewEffect']) ||
        r.kind!=='RESULT' || r.session!==registered.session || r.parent!==parent || r.attempt!==attempt ||
        r.incarnation!==c.incarnation || r.parentStatus!=='AUTHENTICATED_PARENT' ||
        r.spendStatus!=='SPENT_CONFIRMED' || r.authorizedNewEffect!==false || !current())return;
      const replay=await send(proof); // One predetermined negative probe, not a failure retry.
      if(replay?.parentStatus!=='DENY' || replay?.authorizedNewEffect!==false)return;
    } catch { /* Fixed absence/INCONCLUSIVE in private readout; never log exception/input. */ }
    finally {privateKey=null;}
  }
  // H2/H3/H4 intentionally not implemented or armed in this source candidate.
  void runH1();
})();
