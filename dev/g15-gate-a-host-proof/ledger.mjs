import {key,transition,validRecord} from './contract.mjs';
// Browser IndexedDB candidate, NOT executed/qualified on a Host in this phase.
export function createLedger(indexedDB) {
  let opened;
  function open(){if(!opened)opened=new Promise((resolve,reject)=>{
    const request=indexedDB.open('liveflow-gate-a-dev-only',1);
    request.onupgradeneeded=()=>{request.result.createObjectStore('parents');};
    request.onerror=()=>reject(Error('DB_UNKNOWN'));
    request.onblocked=()=>reject(Error('DB_BLOCKED'));
    request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>db.close();resolve(db);};
  });return opened;}
  async function change(b,action){const db=await open();return new Promise((resolve,reject)=>{
    // Conditional get+write occurs inside ONE readwrite transaction, no await inside.
    const tx=db.transaction('parents','readwrite'),store=tx.objectStore('parents');
    let answer='DENY';const get=store.get(key(b));
    get.onsuccess=()=>{try{const t=transition(get.result,b,action);answer=t.status;if(t.write)store.put(t.write,key(b));}catch{tx.abort();}};
    tx.oncomplete=()=>resolve(answer); // Never acknowledge request.onsuccess as commit.
    tx.onerror=()=>reject(Error('COMMIT_UNKNOWN'));tx.onabort=()=>reject(Error('COMMIT_UNKNOWN'));
  });}
  async function lookup(b){const db=await open();return new Promise((resolve,reject)=>{
    const tx=db.transaction('parents','readonly'),get=tx.objectStore('parents').get(key(b));let value;
    get.onsuccess=()=>{value=get.result;};tx.oncomplete=()=>resolve(validRecord(value)?Object.freeze(value):null);
    tx.onerror=()=>reject(Error('READ_UNKNOWN'));tx.onabort=()=>reject(Error('READ_UNKNOWN'));
  });}
  return Object.freeze({pending:b=>change(b,'PENDING'),promote:b=>change(b,'PROMOTE'),invalidate:b=>change(b,'INVALID'),lookup});
}
