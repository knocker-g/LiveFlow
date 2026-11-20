import {KEYS,initialSummary,summaryValues,exact} from './protocol.js';
const button=document.getElementById('read'),output=document.getElementById('result');
button.addEventListener('click',async()=>{
  button.disabled=true;
  let safe=initialSummary();safe.hostResult='INCONCLUSIVE';
  try {
    const value=(await chrome.storage.session.get(KEYS.summary))[KEYS.summary];
    if(exact(value,Object.keys(safe)) && Object.entries(value).every(([k,v])=>summaryValues[k].includes(v)))safe=value;
  } catch { /* No raw error/record display. */ }
  output.textContent=JSON.stringify(safe,null,2);
},{once:true});
