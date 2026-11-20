import {reply} from './contract.mjs';
export function createFinalWitness({runtime,owner,document,operation,isCurrent,status=()=>owner.status()}){
  // Private exact references; never installed on window/DOM/page message handler.
  const expected=Object.freeze({...operation});let sent=false,retired=false;
  function current(){try{return !retired&&isCurrent({owner,document,operation:expected})===true&&status().phase!=='TERMINAL'&&status().bootstrap==='ACCEPTED';}catch{return false;}}
  function send(kind){return new Promise(resolve=>{
    let done=false;const finish=value=>{if(done)return;done=true;resolve(value);};
    try{runtime.sendMessage({channel:'LF_GATE_A_DEV_V1',kind,...expected},value=>{
      if(runtime.lastError||!value||value.AUTHORIZED_NEW_EFFECT!==false||value.S1!=='DISABLED')return finish(reply('UNKNOWN_DENY'));
      if(kind==='FINAL_SUCCESS'&&!current())return finish(reply('DENY'));
      finish(value);
    });}catch{finish(reply('UNKNOWN_DENY'));}
    // If Host supplies no callback, this remains outstanding; no retry or false completion.
  });}
  return Object.freeze({
    finalSuccess(actualReturn){if(actualReturn!==true||sent||!current())return Promise.resolve(reply('DENY'));sent=true;return send('FINAL_SUCCESS');},
    retire(){if(retired)return Promise.resolve(reply('DENY'));retired=true;return send('INVALIDATE');}
  });
}
