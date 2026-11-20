// Extension-owned read-only observation. No IDs, tokens, bodies or grants displayed.
const output=document.getElementById('result');
document.getElementById('read').addEventListener('click',()=>{
  output.textContent='READING';
  const request=indexedDB.open('liveflow-gate-a-dev-only');
  request.onupgradeneeded=()=>request.transaction.abort(); // Never initialize a missing DB.
  request.onerror=()=>{output.textContent='MISSING_OR_UNKNOWN';};
  request.onblocked=()=>{output.textContent='UNKNOWN';};
  request.onsuccess=()=>{
    const db=request.result;db.onversionchange=()=>db.close();
    try{const counts={PENDING:0,REGISTERED_NONEXECUTING:0,INVALID:0,UNKNOWN:0};
      const tx=db.transaction('parents','readonly'),cursor=tx.objectStore('parents').openCursor();
      cursor.onsuccess=()=>{const c=cursor.result;if(!c)return;const s=c.value?.state;
        if(Object.hasOwn(counts,s)&&s!=='UNKNOWN')counts[s]++;else counts.UNKNOWN++;c.continue();};
      tx.oncomplete=()=>{db.close();output.textContent=JSON.stringify(counts,null,2);};
      tx.onabort=tx.onerror=()=>{db.close();output.textContent='UNKNOWN';};
    }catch{db.close();output.textContent='UNKNOWN';}
  };
});
