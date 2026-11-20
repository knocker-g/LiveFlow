const output=document.getElementById('result');
function set(value){const text=document.getElementById('tab').value,tab=Number(text);if(!text||!Number.isSafeInteger(tab)||tab<0){output.textContent='INVALID_TAB';return;}
 try{chrome.storage.local.set({['LF_UI_ONLY_HIDE_TAB_'+tab]:value},()=>{output.textContent=chrome.runtime.lastError?'UNKNOWN':value?'PREFERENCE_ON — verify UI/Moving on target tab':'PREFERENCE_OFF — verify Chat restored';});}catch{output.textContent='UNKNOWN';}}
document.getElementById('hide').addEventListener('click',()=>set(true));
document.getElementById('restore').addEventListener('click',()=>set(false));
