'use strict';
const policy=require('./h1g-policy.js');
const CHANNEL='LF_H1G_NATIVE_REASON_V1',LIMIT=64,MAX_SEQUENCE=4096;
let sequence=0,dropped=0,scheduled=false,lastNative='',overflow=false;
const events=[];
function validEvent(e){return !!e&&Reflect.ownKeys(e).length===5&&
 ['sequence','category','nativeOutcome','nativeReason','ownerReason'].every(k=>Object.hasOwn(e,k))&&
 Number.isSafeInteger(e.sequence)&&e.sequence>0&&e.sequence<=MAX_SEQUENCE&&
 ['NATIVE','OWNER_TERMINAL','PARENT_INVALID'].includes(e.category)&&
 policy.outcomes.includes(e.nativeOutcome)&&policy.nativeReasons.includes(e.nativeReason)&&policy.ownerReasons.includes(e.ownerReason);}
function snapshot(){return Object.freeze({sequence,dropped,overflow,events:Object.freeze(events.slice())});}
function send(){scheduled=false;try{const packet=snapshot();globalThis.chrome?.runtime?.sendMessage({channel:CHANNEL,...packet},()=>{
 try{void globalThis.chrome.runtime.lastError;}catch{} // Consume diagnostic-only error, no retry.
});}catch{} }
function record(category,nativeOutcome,nativeReason,ownerReason){
 try{
  if(sequence>=MAX_SEQUENCE){overflow=true;return;}
  const event=Object.freeze({sequence:sequence+1,category,
   nativeOutcome:policy.outcomes.includes(nativeOutcome)?nativeOutcome:'NONE',
   nativeReason:policy.nativeReasons.includes(nativeReason)?nativeReason:'UNKNOWN_REASON',
   ownerReason:policy.ownerReasons.includes(ownerReason)?ownerReason:'UNKNOWN_REASON'});
  if(!validEvent(event))return;
  if(category==='NATIVE'){const signature=event.nativeOutcome+'|'+event.nativeReason;if(signature===lastNative)return;lastNative=signature;}
  sequence++;events.push(event);if(events.length>LIMIT){events.shift();dropped++;}
  if(!scheduled){scheduled=true;queueMicrotask(send);}
 }catch{} // Never affects Native/Owner decisions, return values or exceptions.
}
// Causal capture extends this existing DEV recorder. No automatic send/storage:
// one episode, same 64-event / 4096-sequence bounds as the H1-G journal.
function createCapture(provenance={}){
 const refs=new WeakMap(),docs=new WeakMap();
 const kinds=['ACTIVATION','BINDING','NATIVE','OWNER','READ','RESPONSE','BATCH','FINALIZER','SCOPE','SCHEDULER','GEOMETRY','ANIMATION','CLEANUP','L1','GRANT','DISPLAY'];
 const codes=['NOT_OBSERVED','UNKNOWN','NONE','OFF','ON','SAME','REPLACED','UNAVAILABLE','NOT_HELD','KNOWN','WAIT','TERMINAL','ACTIVE','EXITING','READING','READY','HIDDEN','PAUSED','CURRENTNESS_INVALID','MEDIA_UNAVAILABLE','CANCELLED','DISPATCH','ACCEPTED','HANDOFF','SETTLED','STARTED_ATTEMPT','FINISHED','REJECTED','UNSETTLED','CLEANED','INCOMPLETE','CLOSED','OPEN','UNKNOWN_DENY','COMPLETE','OWNER_PENDING','NATIVE_SETTLEMENT_PENDING','SCOPE_PENDING','RENDERER_PENDING','OBSERVING','NOT_INSTALLED','COMMITTED','DENY','NO_DEBIT','OPEN_OBSERVED','CLOSED_TRIGGER','CAPTURE_READY','LAUNCH_COMMITTED'];
 const reasons=new Set([...codes,...policy.nativeReasons,...policy.ownerReasons,...(provenance.reasons||[])]);
 const type=k=>kinds.includes(k)?k:'BINDING',code=v=>reasons.has(v)?v:'UNKNOWN';
 function doc(d){if(!d||typeof d!=='object')return null;let r=docs.get(d);if(!r){r={sequence:0,seen:0,counts:Object.create(null),installed:false,pre:[],post:[],trigger:null,frozen:false,overflow:false,dropped:0,dedup:0,last:new Map(),lastSuccess:null,firstFailure:null,contexts:0,visibility:null,openKey:null,armedOwner:0,gates:new Map(),missing:new Set(['NATIVE','OWNER','READ','RESPONSE','BATCH','SCHEDULER','ANIMATION','L1'])};docs.set(d,r);}return r;}
 function link(key,owner,d){try{const r=doc(d);if(!r)return;let v=refs.get(owner);if(!v){if(r.contexts>=8){r.overflow=true;return;}v={d,owner:++r.contexts};refs.set(owner,v);}if(v.d!==d){r.missing.add('CORRELATION');return;}if(key&&typeof key==='object')refs.set(key,v);return v;}catch{}}
 function arm(r,d){const v=r.openKey&&refs.get(r.openKey),g=v&&v.d===d&&r.gates.get(v.owner);if(!r.trigger&&r.visibility===true&&g?.active&&g.batch&&g.launch)r.armedOwner=v.owner;}
 function emit(key,d,kind,value,reason='NONE',bits=0,failed=false){try{
  const v=key&&refs.get(key),actual=d||v?.d,r=doc(actual);if(!r||r.frozen)return;
  const owner=v&&v.d===actual?v.owner:0;if(!owner)r.missing.add('CORRELATION');
  const k=type(kind),s=code(value),why=code(reason),b=Number.isInteger(bits)&&bits>=0&&bits<=255?bits:0;
  if(owner&&!r.trigger){let g=r.gates.get(owner);if(!g){g={active:false,batch:false,launch:false};r.gates.set(owner,g);}if(k==='OWNER'){if(s==='ACTIVE')g.active=true;else if(s==='TERMINAL'||s==='EXITING'){g.active=false;if(r.armedOwner===owner)r.armedOwner=0;}}if(k==='BATCH'&&s==='ACCEPTED')g.batch=true;if(k==='SCHEDULER'&&s==='LAUNCH_COMMITTED')g.launch=true;arm(r,actual);}
  r.seen=Math.min(MAX_SEQUENCE,r.seen+1);
  r.counts[k]=Math.min(MAX_SEQUENCE,(r.counts[k]||0)+1);
  const signature=owner+'|'+k+'|'+s+'|'+why+'|'+b;
  if(r.last.get(owner+'|'+k)===signature){r.dedup=Math.min(MAX_SEQUENCE,r.dedup+1);return;}
  r.last.set(owner+'|'+k,signature);if(r.sequence>=MAX_SEQUENCE){r.overflow=true;r.frozen=true;return;}
  const e=Object.freeze({sequence:++r.sequence,owner,correlation:owner?'MATCH':'UNKNOWN',kind:k,state:s,reason:why,bits:b});r.missing.delete(k);
  if(failed&&!r.firstFailure)r.firstFailure=e;
  if(['ACCEPTED','HANDOFF','STARTED','FINISHED','REJECTED','CLOSED','COMMITTED'].includes(s))r.lastSuccess=e;
  if(r.trigger){r.post.push(e);if(r.post.length>=LIMIT/2)r.frozen=true;}
  else{r.pre.push(e);if(r.pre.length>LIMIT/2){r.pre.shift();r.dropped=Math.min(MAX_SEQUENCE,r.dropped+1);}}
 }catch{}}
 function display(d,value,key){try{const r=doc(d);if(!r)return;const previous=r.visibility,v=key&&refs.get(key);r.visibility=value===true;if(value===true){r.openKey=key;arm(r,d);}if(previous===true&&value===false&&!r.trigger&&r.armedOwner&&v?.d===d&&v.owner===r.armedOwner){r.trigger=Object.freeze({sequence:r.sequence+1,kind:'NATIVE_CHAT_OPEN_TO_CLOSED',correlation:'MATCH',owner:r.armedOwner});r.last.clear();emit(key,d,'DISPLAY','CLOSED_TRIGGER');}else{if(value!==true){r.armedOwner=0;r.openKey=null;for(const g of r.gates.values()){g.batch=false;g.launch=false;}}emit(key,d,'DISPLAY',value?'OPEN_OBSERVED':'WAIT');}}catch{}}
 function snapshot(d){try{const r=docs.get(d);if(!r)return Object.freeze({state:'NOT_OBSERVED'});return Object.freeze({schema:'LF_CAUSAL_V1',provenance:Object.freeze({source:provenance.source||'UNKNOWN',artifact:'NOT_BUILT',observer:'DEV_PASSIVE_CAPTURE_READ_AFFECTED'}),state:r.frozen?'CAPTURE_READY':r.trigger?'POST_TRIGGER':'PRE_TRIGGER',trigger:r.trigger,arming:Object.freeze({state:r.armedOwner?'ARMED':'UNARMED',owner:r.armedOwner,requires:'SAME_OWNER_OPEN_ACTIVE_BATCH_LAUNCH'}),sequence:r.sequence,pre:Object.freeze(r.pre.slice()),post:Object.freeze(r.post.slice()),firstFailure:r.firstFailure,lastSuccessfulMilestone:r.lastSuccess,overflow:r.overflow,preHistoryDropped:r.dropped,deduplicated:r.dedup,eventCounts:Object.freeze({...r.counts}),postWindowClosed:r.frozen,completion:'CAPTURE_ONLY_NOT_L1',postTail:r.frozen?'NOT_OBSERVED':'OPEN',missing:Object.freeze([...r.missing]),history:r.pre.length?'BOUNDED':'HISTORY_UNOBSERVABLE',atomic:false,remoteCompletion:'NOT_PROVEN'});}catch{return Object.freeze({state:'UNKNOWN'});}}
 function native(adapter,d,s,relation){try{const f=s.facts;const known=['ready','seeking','adActive','visible'].reduce((b,k,i)=>b|(f?.[k]?.state==='KNOWN'?1<<(i+4):0),0);const bits=known|['ready','seeking','adActive','visible'].reduce((b,k,i)=>b|(f?.[k]?.state==='KNOWN'?(f[k].value?1<<i:0):0),0);emit(adapter,d,'NATIVE',s.outcome,s.reason,bits,['UNKNOWN','TERMINAL'].includes(s.outcome));emit(adapter,d,'BINDING',relation,'NONE',0,relation==='REPLACED'||relation==='UNAVAILABLE');}catch{}}
 function l1(s){try{emit(s.identity?.owner,s.identity?.document,'L1',s.state,s.reason,0,s.state==='UNKNOWN_DENY');}catch{}return s;}
 function installOriginal(api,d,enabled){try{if(enabled)return;const r=doc(d);if(!r||r.installed)return;api.runtime.onMessage.addListener((m,s,reply)=>{if(m?.kind!=='LF_CANDIDATE_A_CONTENT_STATS'||s?.id!==api.runtime.id||s.url!==api.runtime.getURL('candidate-a.html'))return false;try{reply({composition:'ORIGINAL_ONLY',causal:snapshot(d)});}catch{}return false;});r.installed=true;}catch{}}
 return Object.freeze({link,emit,display,snapshot,native,l1,installOriginal});
}
module.exports=Object.freeze({snapshot,validEvent,createCapture,
 native:sample=>record('NATIVE',sample.outcome,sample.reason,'NONE'),
 owner:reason=>record('OWNER_TERMINAL','NONE','NONE',reason),
 invalid:()=>record('PARENT_INVALID','NONE','NONE','NONE')});
