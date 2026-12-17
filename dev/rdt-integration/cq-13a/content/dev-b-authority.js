
'use strict';
// Isolated DEV admission domain. Never imports/recognizes Native admission samples.
// Sender transport and DATA receipts are separate from PAGE_OBSERVED video semantics.
const {captureNativeAccess}=require('./native-facts.js');
const {validateEnvelope}=require('./bootstrap-contract.js');
const {createBootstrapCourier}=require('./bootstrap-coordinator.js');
// Same strict URL predicate as production-content.js:22; not an authority oracle.
function targetFromURL(raw){try{const u=new URL(raw);if(u.protocol!=='https:'||!['www.youtube.com','youtube.com'].includes(u.hostname)||u.port||u.username||u.password)return null;if(u.pathname==='/watch'){const v=u.searchParams.getAll('v');return v.length===1&&v[0]?v[0]:null;}const m=/^\/live\/([^/]+)$/.exec(u.pathname);return m?decodeURIComponent(m[1]):null;}catch{return null;}}
const candidates=new WeakMap(),tickets=new WeakMap(),samples=new WeakMap(),dataReceipts=new WeakMap();
const installedWorkers=new WeakSet(),contentChannels=new WeakMap();
let generation=0;
function inspectSender(sender,extensionId){
 try{const route={tabId:sender.tab.id,frameId:sender.frameId,documentId:sender.documentId};
  const u=new URL(sender.url);if(sender.id!==extensionId||route.frameId!==0||u.protocol!=='https:'||!['www.youtube.com','youtube.com'].includes(u.hostname)||u.port||u.username||u.password)return null;
  const c=validateEnvelope({version:1,operationId:'0'.repeat(32),route,result:{status:'ERROR',stage:'COORDINATOR',code:'PERMIT_DENIED'}});
  return c.valid?Object.freeze(c.value.route):null;
 }catch{return null;}
}
function observeTarget(realm,note){
  try{return targetFromURL(captureNativeAccess(realm).url(realm.document));}
  catch{note?.('NAVIGATION_OBSERVATION_FAILED');return undefined;}
 }
function observe(realm,route,snapshot,replay=false,h1,note){
  let reason='SOURCE_OBSERVATION_UNKNOWN',leaf='ACCESSOR_UNAVAILABLE';
  try{
   const n=captureNativeAccess(realm,replay);
   leaf='OBSERVATION_THROW';
   const d=realm.document,targetId=targetFromURL(n.url(d));if(snapshot)snapshot.target=targetId;
   if(!targetId){note?.('NONWATCH');return {state:'NONWATCH'};}
  function one(receiver,selector,top=false){
    leaf='QUERY_FAILED';
    const list=top?n.queryDocument(receiver,selector):n.query(receiver,selector);
   const count=n.length(list), isVideo=selector.startsWith('video');
   if(snapshot&&!isVideo){
    // Native queries synchronously enumerate descendants of the Document or its
    // just-selected Watch. Multiple matches are connected to this Document at query time.
    snapshot[top?'watch':'player']=count===0?'ZERO':count===1?'ONE':'MULTIPLE_SAME_DOCUMENT_CONNECTED';
   }
   if(count!==1){reason=top?'WATCH_NOT_UNIQUE':isVideo?'VIDEO_NOT_UNIQUE':'PLAYER_NOT_UNIQUE';
    if(h1&&(count===0||Number.isSafeInteger(count)&&count>1))
     h1('FIRST_FAILURE',(top?'WATCH':isVideo?'VIDEO':'PLAYER')+(count===0?'_ZERO':'_MULTIPLE'));
     const kind=top?'WATCH':isVideo?'VIDEO':'PLAYER';
     leaf=count===0?kind+'_MISSING':Number.isSafeInteger(count)&&count>1?kind+'_MULTIPLE':'QUERY_FAILED';
     throw Error('AMBIGUOUS');}
   return n.item(list,0);
  }
  const watch=one(d,'ytd-watch-flexy',true);
    leaf='OBSERVATION_THROW';
    if(snapshot?.gapProbe){
    if(n.connected(watch)!==true||n.ownerDocument(watch)!==d||!n.contains(d,watch)){
     reason='OWNERSHIP';throw Error('OWNERSHIP');
    }
    snapshot.watchRef=watch;
   }
   const player=one(watch,'#movie_player, .html5-video-player'),video=one(player,'video.html5-main-video, video');
   leaf='OBSERVATION_THROW';
   for(const [x,parent]of [[watch,d],[player,watch],[video,player]]){
    if(n.connected(x)!==true){reason='OWNERSHIP';leaf='CONNECTIVITY_INVALID';throw Error('OWNERSHIP');}
    if(n.ownerDocument(x)!==d){reason='OWNERSHIP';leaf='OWNER_DOCUMENT_MISMATCH';throw Error('OWNERSHIP');}
    if(!n.contains(parent,x)){reason='OWNERSHIP';leaf='CONTAINMENT_INVALID';throw Error('OWNERSHIP');}
   }
   if(n.closest(player,'ytd-miniplayer')||n.closest(video,'ytd-miniplayer')){reason='MINIPLAYER';leaf='MINIPLAYER';throw Error('MINIPLAYER');}
  const ad=n.hasClass(player,'ad-showing')||n.hasClass(player,'ad-interrupting'),readyState=n.readyState(video);
  const ended=replay||readyState>=2?n.ended(video):undefined,ready=readyState>=2&&!ended;
  if(snapshot){snapshot.readiness=ad?'AD_WAIT':!ready?'MEDIA_NOT_READY':'MEDIA_READY';snapshot.nativeEnded=ended;}
  const value={document:d,watch,player,video,targetId,route,native:n,visible:!n.hidden(d),ready,adActive:ad,seeking:n.seeking(video),paused:n.paused(video),position:n.position(video),rate:n.rate(video),...(replay?{duration:n.duration(video),ended,
   mediaWaiting: Number.isInteger(readyState)&&readyState>=0&&readyState<2&&ended===false}:{})};
  return {state:ad||!ready?'WAIT':'READY',value};
 }catch{h1?.('FIRST_FAILURE',reason==='OWNERSHIP'?'OWNERSHIP_INVALID':reason);note?.(leaf);return {state:'UNKNOWN',reason};}
}
function admit({realm,route,result,operationId,previous=null,coordinator=null,receipt=null,replayScope}){
 const data=dataReceipts.get(result);if(!data||data.operationId!==operationId||!['tabId','frameId','documentId'].every(k=>data.route[k]===route[k]))return null;
 if(previous){const old=candidates.get(previous),proof=coordinator?.recognize(receipt);if(!old||old.live||proof?.identity?.document!==old.document||proof.identity.owner!==old.owner)return null;}
 const replay=result?.mode==='replay';
  if(replay&&(data.replayReady!==true||data.used||data.channel?.closed!==false||replayScope?.channel()!==data.channel||
     !replayScope.current()))return null;
  const s=observe(realm,route,undefined,replay);
  if(s.state!=='READY'||result?.status!=='OK'||result.targetId!==s.value.targetId||!['live','replay'].includes(result.mode)||
     replay&&(!replayScope.validTiming(s.value)||!['document','watch','player','video','targetId'].every(k=>s.value[k]===replayScope.identity[k])))return null;
  if(replay)data.used=true;
 const c=Object.freeze({}),v={...s.value,realm,result:Object.freeze(result),operationId,epoch:++generation,live:true,owner:null,claimed:false,mode:result.mode,replayScope:replay?replayScope:null,liveScope:replay?null:replayScope};
 v.adapter=Object.freeze({readFacts(){const x=sample(c);return x;}});candidates.set(c,v);return c;
}
function replayCurrent(v){
  const data=dataReceipts.get(v.result),scope=v.replayScope;
  const h1=scope?.h1;
   if(v.revoked){h1?.("FIRST_FAILURE","REVOKED");return false;}
   if(data?.replayReady!==true||data.used!==true){h1?.("FIRST_FAILURE","RECEIPT_MISMATCH");return false;}
   if(v.r6Transport)return v.r6Transport.closed===false&&scope?.current()===true;
   if(data.channel?.closed!==false){h1?.("FIRST_FAILURE","ORIGINAL_PORT_CLOSED");return false;}
   if(scope?.channel()!==data.channel){h1?.("FIRST_FAILURE","CHANNEL_MISMATCH");return false;}
   return scope.current();
 }
 function liveEnd(c,channel,eventTarget){
  const v=candidates.get(c);
  if(v?.mode!=='live'||!v.confirmed||!v.owner||!v.live||eventTarget!==v.video||
     channel?.closed!==false||dataReceipts.get(v.result)?.channel!==channel)return null;
  const snapshot={},s=observe(v.realm,v.route,snapshot),f=s.value;
  return s.state==='WAIT'&&snapshot.nativeEnded===true&&f.visible&&!f.adActive&&!f.seeking&&
     ['document','watch','player','video','targetId'].every(k=>v[k]===f[k])?f:null;
 }
 function h1References(value,v,h1,note){
   return ['document','watch','player','video','targetId'].every(k=>{
    const exact=value[k]===v[k];
    if(!exact&&h1)h1('FIRST_FAILURE','REFERENCE_'+(k==='targetId'?'TARGET':k.toUpperCase()));
     if(!exact)note?.((k==='targetId'?'TARGET':k.toUpperCase())+'_REFERENCE_MISMATCH');
     return exact;
    });
 }
 function current(c){
   const v=candidates.get(c),h1=v?.replayScope?.h1;
   if(v?.mode==='replay'&&!replayCurrent(v))return false;
   if(!v||!v.live){h1?.("FIRST_FAILURE","REVOKED");return false;}
   if(v.realm.document!==v.document){h1?.("FIRST_FAILURE","REFERENCE_DOCUMENT");return false;}
   const s=observe(v.realm,v.route,undefined,false,h1);
   if(s.state==='NONWATCH'){h1?.("FIRST_FAILURE","NONWATCH");return false;}
   return ['READY','WAIT'].includes(s.state)&&h1References(s.value,v,h1);
 }
function observation(c,channel){
 const v=candidates.get(c),receipt=dataReceipts.get(v?.result),h1=v?.replayScope?.h1;
  if(!v?.live){h1?.("FIRST_FAILURE","REVOKED");return 'INVALID';}
  if((v.r6Transport??channel)?.closed!==false){h1?.("FIRST_FAILURE","ORIGINAL_PORT_CLOSED");return 'INVALID';}
  if(receipt?.channel!==channel){h1?.("FIRST_FAILURE","CHANNEL_MISMATCH");return 'INVALID';}
  if(v.realm.document!==v.document){h1?.("FIRST_FAILURE","REFERENCE_DOCUMENT");return 'INVALID';}
 if(v.mode==='replay'&&!replayCurrent(v))return 'INVALID';
  const snapshot={gapProbe:true},s=observe(v.realm,v.route,snapshot,false,h1);
 if(snapshot.target!==v.targetId){h1?.("FIRST_FAILURE","REFERENCE_TARGET");return 'INVALID';}
 if(s.state==='UNKNOWN'&&v.mode==='live'&&v.confirmed&&(
     s.reason==='WATCH_NOT_UNIQUE'&&snapshot.watch==='ZERO'||
     s.reason==='PLAYER_NOT_UNIQUE'&&snapshot.player==='ZERO'&&snapshot.watchRef===v.watch))return 'GAP';
 return ['READY','WAIT'].includes(s.state)&&h1References(s.value,v,h1)
     ? s.state : 'INVALID';
}
function sample(c){const v=candidates.get(c);if(!v||!current(c))return null;const s=observe(v.realm,v.route,undefined,v.mode==='replay',v.replayScope?.h1);if(!['READY','WAIT'].includes(s.state))return null;const values={...s.value,mode:v.mode};const facts=Object.fromEntries(Object.entries(values).filter(([k])=>!['native','route'].includes(k)).map(([k,value])=>[k,Object.freeze({state:'KNOWN',basis:k==='targetId'?'PAGE_OBSERVED':'ISOLATED_TOP_OBSERVATION',value})]));const x=Object.freeze({domain:v.mode==='replay'?'D_PRIVATE_REPLAY':'D_SECURE_UI_INDEPENDENT',facts:Object.freeze(facts)});samples.set(x,v.adapter);return x;}
function replayEffectCurrent(candidate){
  const v=candidates.get(candidate),sampled=sample(candidate);
  if(v?.mode!=='replay'||!v.confirmed||!sampled)return false;
  const f=Object.fromEntries(Object.entries(sampled.facts).map(([k,z])=>[k,z.value]));
  return f.visible===true&&f.ready===true&&f.paused===false&&f.seeking===false&&f.adActive===false&&
   v.replayScope.validTiming(f);
 }
 function recognizeSample(adapter,x){return !!x&&samples.get(x)===adapter;}
function inspect(c){const v=candidates.get(c);return v&&current(c)?Object.freeze({document:v.document,route:v.route,targetId:v.targetId,mode:v.mode,operationId:v.operationId,adapter:v.adapter,epoch:v.epoch}):null;}
function mint(c){const v=candidates.get(c);if(!v||v.claimed||!current(c))return null;v.claimed=true;const t=Object.freeze({});tickets.set(t,{v,c,used:false});return t;}
function consume(t,config){const x=tickets.get(t);if(!x||x.used)return false;x.used=true;if(!current(x.c)||config.document!==x.v.document||config.nativeFacts||
     !['tabId','frameId','documentId'].every(k=>config.route?.[k]===x.v.route[k]))return false;
  if(x.v.mode==='live')return Object.freeze({
      domain:'D_PRIVATE_LIVE_RETIREMENT',operationId:x.v.operationId,h1:x.v.liveScope?.h1,
      isOriginalTransport:channel=>!x.v.r6Transport&&dataReceipts.get(x.v.result)?.channel===channel,
      navigationChanged(){
       const channel=dataReceipts.get(x.v.result)?.channel;
       return !!x.v.owner&&(x.v.r6Transport?x.v.r6Transport.closed===false:channel?.closed===false&&x.v.liveScope?.channel()===channel)&&
        x.v.liveScope.liveNavigationChanged();
      }
    });
  const samples=new WeakSet();
  return Object.freeze({domain:'D_PRIVATE_REPLAY',operationId:x.v.operationId,h1:x.v.replayScope.h1,
   isOriginalTransport:channel=>dataReceipts.get(x.v.result)?.channel===channel,
   navigationChanged:(crossWatchOnly=false)=>(x.v.r6Transport||x.v.replayScope.channel()===dataReceipts.get(x.v.result)?.channel)&&
     (crossWatchOnly?x.v.replayScope.liveNavigationChanged():x.v.replayScope.navigated()),
   readFacts(noteFailure){const facts=ownerFacts(x.c,config.readPendingCount,noteFailure);samples.add(facts);return Object.freeze(facts);},
   validate(facts,owner){return x.v.owner===owner&&!!owner&&samples.has(facts)&&current(x.c);}});
 }
function ownerFacts(c,pending,noteFailure){
  let reason='READ_FACTS_SOURCE_UNAVAILABLE';
  try{
   const v=candidates.get(c),x=sample(c);if(!v||!x)throw Error('SOURCE_STALE');
   reason='READ_FACTS_OTHER_THROW';
   const f=Object.fromEntries(Object.entries(x.facts).map(([k,z])=>[k,z.value]));
   return {...f,lifecycle:v.epoch,revision:v.epoch,generation:v.epoch,currentTime:f.position,playbackRate:f.rate,owned:true,capability:v.mode==='live',
     clockCurrent:(reason='READ_FACTS_CLOCK_THROW',Number.isFinite(v.realm.performance.now())),
     schedulerPendingCount:(reason='READ_FACTS_SCHEDULER_THROW',pending())};
  }catch(error){
   try{noteFailure?.(reason);}catch{}
   throw error;
  }
 }
function envelope(c,operationId){const v=candidates.get(c);if(!v||!current(c))return null;const {operationId:unused,...result}=v.result;return {version:1,operationId,route:v.route,result};}
const channelControls=new WeakMap();
const r6Crypto=(()=>{try{return (function createRebindPrimitives(crypto, Encoder, encodeBase64, decodeBase64) {
    const subtle=crypto.subtle;
    const generate=subtle.generateKey.bind(subtle), exportKey=subtle.exportKey.bind(subtle), importKey=subtle.importKey.bind(subtle);
    const sign=subtle.sign.bind(subtle), verify=subtle.verify.bind(subtle);
    const random=crypto.getRandomValues.bind(crypto), encoder=new Encoder(), utf8=encoder.encode.bind(encoder);
    const keyAlgorithm=Object.freeze({name:'ECDSA',namedCurve:'P-256'});
    const signatureAlgorithm=Object.freeze({name:'ECDSA',hash:'SHA-256'});
    const id=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);
    const epoch=value=>Number.isSafeInteger(value)&&value>0;
    const worker=value=>typeof value==='string'&&/^[a-zA-Z0-9-]{1,96}$/.test(value);
    const sameRoute=(left,right)=>!!left&&!!right&&['tabId','frameId','documentId'].every(field=>left[field]===right[field]);
    const validRoute=value=>value&&Reflect.ownKeys(value).length===3&&Number.isSafeInteger(value.tabId)&&value.tabId>=0&&
        value.frameId===0&&typeof value.documentId==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(value.documentId);
    const nonce=()=>Array.from(random(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
    const encode=bytes=>encodeBase64(String.fromCharCode(...new Uint8Array(bytes)));
    function decode(value,size){
        if(typeof value!=='string'||value.length>256||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))return null;
        const bytes=Uint8Array.from(decodeBase64(value),c=>c.charCodeAt(0));
        return bytes.length===size&&encode(bytes)===value?bytes:null;
    }
    function transcript(value,purpose){
        if(!value||Reflect.ownKeys(value).length!==9||value.version!==1||value.purpose!==purpose ||
           !validRoute(value.route)||!id(value.generation)||!epoch(value.expectedEpoch)||!id(value.expectedBinding)||
           !worker(value.incarnation)||!id(value.newBinding)||!id(value.attempt)||value.newBinding===value.expectedBinding)return null;
        return utf8(JSON.stringify([value.version,value.purpose,value.route.tabId,value.route.frameId,value.route.documentId,
            value.generation,value.expectedEpoch,value.expectedBinding,value.incarnation,value.newBinding,value.attempt]));
    }

    async function createSigner({route,generation,originalPort,current,purpose='R6_READ_TRANSPORT'}){
        if(!validRoute(route)||!id(generation)||!originalPort||typeof current!=='function'||current()!==true)return null;
        const keys=await generate(keyAlgorithm,false,['sign','verify']);
        if(keys.privateKey.extractable!==false||current()!==true)return null;
        const verifier=encode(await exportKey('spki',keys.publicKey));
        if(current()!==true)return null;
        let pending=null,disabled=false,used=false,cutover=null;
        return Object.freeze({
            verifier,
            bindActivatedReplacement(priorPort,port,binding){
                if(purpose!=='D26_CLOSE'||disabled||used||pending||cutover||priorPort!==originalPort||
                   !port||port===originalPort||binding?.epoch!==2||!id(binding.id))return false;
                cutover={port,binding:binding.id};return true;
            },
            start({oldPort,newPort,expectedEpoch,expectedBinding,fenced}){
                if(disabled||used||pending||oldPort!==(cutover?.port??originalPort)||purpose!=='D26_INITIAL_HANDOFF'&&expectedEpoch!==(cutover?2:1)||cutover&&expectedBinding!==cutover.binding||!newPort||newPort===oldPort||!epoch(expectedEpoch)||!id(expectedBinding)||
                   typeof fenced!=='function'||fenced()!==true)return null;
                const attempt=nonce();
                pending={port:newPort,expectedEpoch,expectedBinding,attempt,fenced};
                return attempt;
            },
            async prove(port,challenge){
                const row=pending, bytes=transcript(challenge,purpose);
                if(disabled||used||!row||port!==row.port||!bytes||challenge.attempt!==row.attempt||
                   challenge.generation!==generation||challenge.expectedEpoch!==row.expectedEpoch||
                   challenge.expectedBinding!==row.expectedBinding||!sameRoute(challenge.route,route)||row.fenced()!==true)return null;
                used=true;
                try{
                    const signature=encode(await sign(signatureAlgorithm,keys.privateKey,bytes));
                    return !disabled&&pending===row&&row.fenced()===true?signature:null;
                }catch{return null;}
            },
            disable(){disabled=true;pending=null;}
        });
    }

    function createWorkerChallenges(incarnation,purpose='R6_READ_TRANSPORT'){
        if(!worker(incarnation))return null;
        const pending=new WeakMap(),used=new WeakSet();
        return Object.freeze({
            issue({port,route,generation,attempt,record,current}){
                if(!port||used.has(port)||pending.has(port)||!validRoute(route)||!id(generation)||!id(attempt)||
                   !record||!epoch(record.epoch)||!id(record.binding)||typeof record.verifier!=='string'||
                   typeof current!=='function'||current()!==true)return null;
                const newBinding=nonce();
                const value=Object.freeze({version:1,purpose,route:Object.freeze({...route}),generation,
                    expectedEpoch:record.epoch,expectedBinding:record.binding,incarnation,newBinding,attempt});
                if(!transcript(value,purpose))return null;
                pending.set(port,{value,verifier:record.verifier,current});
                return value;
            },
            async accept(port,attempt,signature,commit){
                const row=pending.get(port);
                if(!row||used.has(port)||row.value.attempt!==attempt||row.current()!==true||typeof commit!=='function')return false;
                used.add(port);pending.delete(port);
                try{
                    const proof=decode(signature,64), verifier=decode(row.verifier,91);
                    if(!proof||!verifier)return false;
                    const publicKey=await importKey('spki',verifier,keyAlgorithm,false,['verify']);
                    if(row.current()!==true||await verify(signatureAlgorithm,publicKey,proof,transcript(row.value,purpose))!==true||row.current()!==true)return false;
                    return await commit(row.value,row.current)==='COMMITTED';
                }catch{return false;}
            },
            close(port){if(port){pending.delete(port);used.add(port);}}
        });
    }
    return Object.freeze({createSigner,createWorkerChallenges});
})(globalThis.crypto,globalThis.TextEncoder,
 globalThis.btoa.bind(globalThis),globalThis.atob.bind(globalThis));}catch{return null;}})();
function exactRoute(a,b){return !!a&&!!b&&['tabId','frameId','documentId'].every(k=>a[k]===b[k]);}
function replayReplacementReadiness(candidate,note){
  const invalid=leaf=>{note?.(leaf);return 'INVALID';};
  const v=candidates.get(candidate);
  if(!v?.r6Signer)return invalid(v?'SIGNER_MISSING':'CANDIDATE_MISSING');
  if(!v.live)return invalid('OWNER_NOT_LIVE');
  if(v.revoked)return invalid('OWNER_REVOKED');
  if(!v.confirmed)return invalid('ADMISSION_NOT_CONFIRMED');
  if(v.realm.document!==v.document)return invalid('DOCUMENT_MISMATCH');
  if(v.mode==='live'){
    if(!v.liveScope?.current(note))return invalid('NAVIGATION_MISMATCH');
    const observed=observe(v.realm,v.route,undefined,true,undefined,note), f=observed.value;
    if(!['READY','WAIT'].includes(observed.state)||!h1References(f,v,undefined,note))return invalid('UNKNOWN');
    if(f.seeking)return invalid('SEEKING');
    if(f.ended!==false)return invalid('ENDED');
    return observed.state==='READY'&&f.visible&&!f.paused?'READY':'WAIT';
  }
  if(v.mode!=='replay')return invalid('MODE_MISMATCH');
  if(!v.replayScope.current(note))return invalid('UNKNOWN');
  const s=observe(v.realm,v.route,undefined,true,undefined,note),f=s.value;
  if(!['READY','WAIT'].includes(s.state)||!h1References(f,v,undefined,note))return invalid('UNKNOWN');
  if(f.seeking)return invalid('SEEKING');
  if(f.ended!==false)return invalid('ENDED');
  if(f.adActive||f.mediaWaiting)return 'WAIT';
  if(s.state!=='READY')return invalid('MEDIA_READINESS_INVALID');
  if(!v.replayScope.validTiming(f,note))return invalid('UNKNOWN');
 return f.visible&&!f.paused?'READY':'WAIT';
}
function replayReplacementCurrent(candidate){return replayReplacementReadiness(candidate)==='READY';}
async function replaceReadTransport(api,candidate,old,ownerPort,locallyFenced,signal,diagnose){
 const denied=reason=>{diagnose?.('DENIED_POLICY',reason);return null;};
 const v=candidates.get(candidate),prior=channelControls.get(old);
 const lifetime=ownerPort?.readLifetime(), owner=lifetime?.owner, suspension=lifetime?.phase;
 const current=()=>!signal.aborted&&old.closed===true&&v.owner===owner&&
   (v.mode==='live'?suspension==='HIDDEN':suspension==='AD'||suspension==='HIDDEN')&&ownerPort.readLifetime().phase===suspension&&
   locallyFenced()&&replayReplacementCurrent(candidate);
 if(!owner||!prior||!v?.r6Binding||v.r6Attempted||dataReceipts.get(v.result)?.channel!==old)
    return denied('R7_ATTEMPT_BINDING_DENIED');
 if(!current())return denied('R7_ATTEMPT_STALE');
 v.r6Attempted=true;
 diagnose?.('STARTED','R7_ATTEMPT_STARTED');
 const next=await connectDataChannel(api,v.document,undefined,true,signal);
 if(!next)return denied('R7_REPLACEMENT_PORT_UNAVAILABLE');
 if(!current()||!exactRoute(next.route,v.route)){next?.close();return denied('R7_REPLACEMENT_PORT_STALE');}
 const control=channelControls.get(next);
 const attempt=v.r6Signer.start({oldPort:prior.port,newPort:control.port,expectedEpoch:1,expectedBinding:v.r6Binding,fenced:current});
 if(!attempt){next.close();return denied('R7_SIGNER_START_DENIED');}
 return new Promise(resolve=>{
  let offer=null,done=false,proofSent=false;
  const finish=accepted=>{
   if(done)return;
   done=true;removeWake();signal.removeEventListener('abort',lost);control.replacementPacket=null;
   if(!accepted){next.close();resolve(null);return;}
   if(!current()||next.closed){diagnose?.('DENIED_POLICY','R7_ACK_CURRENTNESS_DENIED');next.close();resolve(null);return;}
   const binding=Object.freeze({epoch:offer.expectedEpoch+1,id:offer.newBinding});
   control.bindings.set(v.operationId,binding);
   control.r7Acknowledged=binding;
   control.eligible.set(v.operationId,()=>v.mode==='live'?(v.r6Transport===next&&replayReplacementCurrent(candidate)?'live':null):replayEffectCurrent(candidate)?'replay':null);
   resolve(next);
  };
  const abort=reason=>{
   if(!done)diagnose?.(reason==='R7_ACK_NOT_OBSERVED'?'UNKNOWN':'DENIED_POLICY',reason);
   finish(false);
  };
  const lost=()=>abort('R7_ACK_NOT_OBSERVED');
  const removeWake=next.onWake(event=>{if(event==='DISCONNECTED')lost();});
  signal.addEventListener('abort',lost,{once:true});
  control.replacementPacket=async packet=>{
   if(done||!current()){abort('R7_PACKET_STALE');return;}
   if(packet.kind==='D_R6_CHALLENGE'){
    if(offer)return;
    diagnose?.('STARTED','R7_CHALLENGE_RECEIVED');
    if(Reflect.ownKeys(packet).length!==2){abort('R7_CHALLENGE_INVALID');return;}
    offer=packet.offer;
    try{
     const signature=await v.r6Signer.prove(control.port,offer);
     if(done){finish(false);return;}
     if(!signature){abort('R7_PROOF_UNAVAILABLE');return;}
     if(!current()){abort('R7_PROOF_STALE');return;}
     proofSent=true;
     if(!control.post({kind:'D_R6_PROOF',attempt,signature}))abort('R7_PROOF_SEND_DENIED');
     else diagnose?.('PASS','R7_PROOF_SENT');
    }catch{abort('R7_PROOF_EXCEPTION');}
    return;
   }
   diagnose?.('STARTED','R7_ACK_RECEIVED');
   const echoed=packet.offer;
   const accepted=!!proofSent&&Reflect.ownKeys(packet).length===3&&packet.accepted===true&&!!echoed&&Reflect.ownKeys(echoed).length===9&&
    !!echoed.route&&Reflect.ownKeys(echoed.route).length===3&&exactRoute(offer.route,echoed.route)&&
    ['version','purpose','generation','expectedEpoch','expectedBinding','incarnation','newBinding','attempt']
     .every(key=>Object.hasOwn(echoed,key)&&offer[key]===echoed[key]);
   diagnose?.(accepted?'PASS':'DENIED_POLICY',accepted?'R7_ACK_EXACT':'R7_ACK_DENIED');
   finish(accepted);
  };
  if(!control.post({kind:'D_R6_START',generation:v.operationId,attempt}))abort('R7_START_SEND_DENIED');
  else diagnose?.('PASS','R7_START_SENT');
 });
}
function activateReplacement(candidate,channel){
 const v=candidates.get(candidate);
 if(!v?.r6Attempted||v.r6Transport||channel?.closed!==false||!replayReplacementCurrent(candidate)||
    !channelControls.get(channel)?.bindings.has(v.operationId))return false;
 const next=channelControls.get(channel), origin=channelControls.get(dataReceipts.get(v.result)?.channel);
 const binding=next.bindings.get(v.operationId);
 const cutover=next.r7Acknowledged===binding&&v.closureSigner?.bindActivatedReplacement(origin?.port,next.port,binding);
 if(v.mode==='live'&&!cutover)return false;
 v.r6Transport=channel;
 if(cutover){
  const proof={channel,binding,peerClosed:false};v.closureCutover=proof;
  channel.onWake(kind=>{if(kind==='DISCONNECTED'&&v.r6Transport===channel)proof.peerClosed=true;});
 }
 return true;
}
async function prepareTransport(channel,candidate,ownerPort,bootstrapCurrent){
 const value=candidates.get(candidate),control=channelControls.get(channel),origin=dataReceipts.get(value?.result);
 const owner=ownerPort?.readLifetime().owner;
 function currentAttempt(){
  const life=ownerPort?.readLifetime();
  return life?.owner===owner&&life.document===value.document&&life.phase!=='TERMINAL'&&!life.terminalizing&&
   life.bootstrapPending===true&&channel.closed===false&&bootstrapCurrent()&&current(candidate)&&
   (!origin.admissionAck||admissionBootstrapAllowed(candidate));
 }
 if(!value?.claimed||!owner||value.owner!==owner||!control||origin?.channel!==channel||value.r6Requested||!currentAttempt())return false;
 value.r6Requested=true;
 const policy=value.mode==='live'?'LIVE_READ':'REPLAY_R6';
 let signer=null, closureSigner=null, handoffSigner=null;
 try{
  signer=await r6Crypto?.createSigner({route:value.route,generation:value.operationId,
   originalPort:control.port,current:currentAttempt,...(value.mode==='live'?{purpose:'R6_LIVE_READ_TRANSPORT'}:{})});
  closureSigner=await r6Crypto?.createSigner({route:value.route,generation:value.operationId,
   originalPort:control.port,current:currentAttempt,purpose:'D26_CLOSE'});
  if(policy==='REPLAY_R6')handoffSigner=await r6Crypto?.createSigner({route:value.route,generation:value.operationId,
   originalPort:control.port,current:currentAttempt,purpose:'D26_INITIAL_HANDOFF'});
 }catch{signer?.disable();return false;}
 if(!signer||policy==='REPLAY_R6'&&!handoffSigner||!closureSigner||!currentAttempt()){signer?.disable();closureSigner?.disable();handoffSigner?.disable();return false;}
 return new Promise(resolve=>{
  let ended=false;
  function finish(binding){
   if(ended)return;
   ended=true;control.enrollments.delete(value.operationId);value.abortEnrollment=null;
   if(binding&&currentAttempt()){
    control.bindings.set(value.operationId,Object.freeze({epoch:1,id:binding}));
    value.r6Binding=binding;value.r6Signer=signer;value.closureSigner=closureSigner;value.handoffSigner=handoffSigner;value.closureOwnerPort=ownerPort;resolve(true);return;
   }
   signer?.disable();closureSigner.disable();handoffSigner?.disable();
   if(value.ackAccepted)value.ackRevoked=true;
   if(value.mode==='replay')value.revoked=true;
   control.post({kind:'D_SOURCE_REVOKED',generation:value.operationId});
   resolve(false);
  }
  value.abortEnrollment=()=>finish(null);
  control.enrollments.set(value.operationId,{policy,finish});
  if(!origin.admissionAck&&!control.post({kind:'D_SOURCE_ADMITTED',generation:value.operationId,targetId:value.targetId,mode:value.mode})){
   finish(null);return;
  }
  if(!control.post({kind:'D_R6_ENROLL',generation:value.operationId,policy,verifier:signer?.verifier??null,closureVerifier:closureSigner.verifier,handoffVerifier:handoffSigner?.verifier??null}))finish(null);
 });
}
function waitAdmission(c,deadline){
 const v=candidates.get(c),data=dataReceipts.get(v?.result),channel=data?.channel,control=channelControls.get(channel);
 if(!v||!data?.admissionAck||!control||v.ackRequested||v.owner||v.claimed||!current(c))return Promise.resolve(false);
 v.ackRequested=true;
 return new Promise(resolve=>{
  let timer=null,done=false,requested=false;
  let now;
  try{now=v.realm.performance.now();}catch{}
  function end(ok){if(done)return;done=true;control.admissions.delete(v.operationId);v.abortAdmission=null;
   try{v.realm.clearTimeout(timer);}catch{}
   if(ok)v.ackAccepted=true;
   else if(requested){v.ackRevoked=true;control.post({kind:'D_SOURCE_REVOKED',generation:v.operationId});}
   resolve(ok);
  }
  v.abortAdmission=()=>end(false);
  if(!Number.isFinite(now)||!Number.isFinite(deadline)||now>=deadline){end(false);return;}
  control.admissions.set(v.operationId,{targetId:v.targetId,mode:v.mode,ack(accepted){
   let at;try{at=v.realm.performance.now();}catch{}
   if(accepted===true&&Number.isFinite(at)&&at>=now&&at<deadline&&current(c)&&!v.claimed&&!v.owner){
    v.ackWindow={received:at,deadline};end(true);
   }else end(false);
  }});
  try{timer=v.realm.setTimeout(()=>end(false),deadline-now);}catch{end(false);return;}
  requested=true;
  if(!control.post({kind:'D_SOURCE_ADMITTED',generation:v.operationId,targetId:v.targetId,mode:v.mode}))end(false);
 });
}
function admissionAckCurrent(c){
 const v=candidates.get(c),window=v?.ackWindow;
 if(!window||!v.ackAccepted||v.ackRevoked)return false;
 let now;
 try{now=v.realm.performance.now();}catch{return false;}
 return Number.isFinite(now)&&now>=window.received&&now<window.deadline;
}
function admissionBootstrapAllowed(c){
 const data=dataReceipts.get(candidates.get(c)?.result);
 return data?.admissionAck!==true||admissionAckCurrent(c)&&observation(c,data.channel)==='READY';
}
function discardAcceptedAdmission(c){const v=candidates.get(c);if(!v?.ackAccepted||v.confirmed)return false;revokeAdmission(c);return true;}
function needsAdmissionAck(result){return dataReceipts.get(result)?.admissionAck===true;}
function confirmAdmission(channel,candidate,ownerPort) {
    const value=candidates.get(candidate), lifetime=ownerPort?.readLifetime();
    const origin=dataReceipts.get(value?.result);
    if (!value || value.confirmed || !value.claimed || !value.owner ||
        lifetime?.owner!==value.owner || lifetime.document!==value.document || lifetime.phase!=='READY' ||
        origin?.channel!==channel ||
         value.mode==='replay'&&(lifetime.binding?.mode!==value.mode||lifetime.binding.targetId!==value.targetId||
         lifetime.binding.generation!==value.epoch)||!current(candidate)) return false;
    const control=channelControls.get(channel);
    if (!value.r6Binding||!control||origin.admissionAck&&!admissionBootstrapAllowed(candidate)) return false;
    value.confirmed=true;
    control.eligible.set(value.operationId,()=>current(candidate)?value.mode:null);
    return true;
}
function revokeAdmission(candidate) {
    const value=candidates.get(candidate);
    if(!value)return;
    if(value.abortAdmission){value.abortAdmission();return;}
    if(value.abortEnrollment){value.abortEnrollment();return;}
    value.r6Signer?.disable();
    if(value.r6Transport){
     const replacement=channelControls.get(value.r6Transport),binding=replacement?.bindings.get(value.operationId);
     replacement?.eligible.delete(value.operationId);
     if(binding&&!value.r6ReadRevoked){
      value.r6ReadRevoked=true;
      replacement.post({kind:'D_R6_READ_REVOKE',generation:value.operationId,epoch:binding.epoch,binding:binding.id});
     }
    }
    if(!value.confirmed&&!value.r6Binding&&(!value.ackAccepted||value.ackRevoked))return;
    if(value.ackAccepted)value.ackRevoked=true;
    value.confirmed=false;if(value.mode==='replay')value.revoked=true;
    const control=channelControls.get(dataReceipts.get(value.result)?.channel);
    control?.eligible.delete(value.operationId);
    control?.post({kind:'D_SOURCE_REVOKED',generation:value.operationId});
}
function abandonUnclaimed(candidate) {
    const value=candidates.get(candidate);
    if (!value || value.claimed || value.owner || value.confirmed) return false;
    revokeAdmission(candidate);value.live=false;
    return true;
}
function retire(c){const v=candidates.get(c);if(v){v.live=false;revokeAdmission(c);}}
function replayEndedContext(candidate){
 const value=candidates.get(candidate), facts=value?.closureOwnerPort?.readLifetime();
 return value?.mode==='replay'&&!!value.closureSigner&&!value.r6Transport&&
   facts?.owner===value.owner&&facts?.document===value.document&&!facts?.inFlight;
}
function rotateRetiredAcquisitionPort(candidate,coordinator,receipt,channel){
 const value=candidates.get(candidate), origin=dataReceipts.get(value?.result)?.channel;
 const proof=coordinator.recognize(receipt);
 if(!replayEndedContext(candidate)||value.closureOwnerPort.readLifetime().phase!=='TERMINAL'||value.live!==false||value.confirmed||value.closureStarted||
    origin!==channel||channel?.closed!==false||proof?.kind!=='DEV_FULL_LOCAL_L1'||
    proof.identity!==coordinator.identity||proof.identity.owner!==value.owner||proof.identity.document!==value.document)return false;
 channel.close();return channel.closed===true;
}
function sealRetiredAcquisition(candidate,coordinator,receipt,channel,realm,currentContext){
 const value=candidates.get(candidate), origin=dataReceipts.get(value?.result)?.channel;
 const cutover=value?.closureCutover, previous=value?.r6Transport??origin;
 const old=channelControls.get(previous), next=channelControls.get(channel);
 const exactTransport=()=>previous?.closed===true&&(!value.r6Transport||
  cutover?.channel===previous&&cutover.peerClosed&&old?.bindings.get(value.operationId)===cutover.binding);
 if(!value?.closureSigner||value.closureStarted||!old||!next||next.closurePacket||!exactTransport())return null;
 const eligible=()=>{
  const proof=coordinator.recognize(receipt);
  return exactTransport()&&value.live===false&&!value.confirmed&&proof?.kind==='DEV_FULL_LOCAL_L1'&&
   proof.identity===coordinator.identity&&proof.identity.owner===value.owner&&proof.identity.document===value.document&&
   realm.document===value.document&&channel.closed===false&&
   ['tabId','frameId','documentId'].every(k=>value.route[k]===channel.route[k])&&currentContext();
 };
 if(!eligible())return null;
 const attempt=value.closureSigner.start({oldPort:old.port,newPort:next.port,expectedEpoch:cutover?.binding.epoch??1,expectedBinding:cutover?.binding.id??value.r6Binding,fenced:eligible});
 if(!attempt)return null;
 value.closureStarted=true;
 return new Promise(resolve=>{
  let done=false,timer,removeWake,offer;
  function finish(ok){
   if(done)return;done=true;
   if(timer!==undefined)realm.clearTimeout(timer);
   removeWake?.();next.closurePacket=null;value.closureSigner.disable();resolve(ok);
  }
  try{timer=realm.setTimeout(()=>finish(false),5000);}catch{finish(false);return;}
  removeWake=channel.onWake(kind=>{if(kind==='DISCONNECTED')finish(false);});
  next.closurePacket=async packet=>{
   if(done||!eligible()){finish(false);return;}
   if(packet.kind==='D_D26_CHALLENGE'&&!offer){
    offer=packet.offer;
    const signature=await value.closureSigner.prove(next.port,offer);
    if(!signature||done||!eligible()||!next.post({kind:'D_D26_PROOF',attempt,signature}))finish(false);
   }else if(packet.kind==='D_D26_COMMIT'){
    const accepted=Reflect.ownKeys(packet).length===4&&packet.attempt===attempt&&packet.generation===value.operationId&&packet.accepted===true&&!!offer;
    if(accepted&&value.handoffSigner){
     const row={channel,offer,peerClosed:false,started:false,spent:false};
     value.initialHandoff=row;
     channel.onWake(kind=>{if(kind==='DISCONNECTED')row.peerClosed=true;});
    }
    finish(accepted);
   }
  };
  if(!next.post({kind:'D_D26_START',generation:value.operationId,attempt}))finish(false);
 });
}
function canHandoffInitial(candidate,previous){
 const value=candidates.get(candidate), row=value?.initialHandoff;
 return !!row&&row.channel===previous&&row.peerClosed&&previous.closed&&!row.started&&!row.spent;
}
function consumeLocalInitial(candidate){
 const row=candidates.get(candidate)?.initialHandoff;
 if(row){row.spent=true;candidates.get(candidate)?.handoffSigner?.disable();}
}
function handoffInitial(candidate,previous,channel,currentContext,complete){
 const value=candidates.get(candidate), row=value?.initialHandoff, next=channelControls.get(channel);
 const original=channelControls.get(dataReceipts.get(value?.result)?.channel);
 if(!canHandoffInitial(candidate,previous)||!next||!original||!value.handoffSigner||
    next.closurePacket||channel.closed||!exactRoute(channel.route,value.route))return false;
 const current=()=>!row.spent&&value.initialHandoff===row&&row.peerClosed&&previous.closed&&
    channel.closed===false&&currentContext();
 const attempt=value.handoffSigner.start({oldPort:original.port,newPort:next.port,expectedEpoch:row.offer.expectedEpoch,
    expectedBinding:row.offer.newBinding,fenced:current});
 if(!attempt)return false;
 row.started=true;
 let done=false,offer=null,sent=false;
 const remove=channel.onWake(kind=>{if(kind==='DISCONNECTED')finish(false);});
 function finish(accepted){
    if(done)return;
    done=true;remove();next.closurePacket=null;value.handoffSigner.disable();complete(accepted);
 }
 next.closurePacket=async packet=>{
    if(done||!current()){finish(false);return;}
    if(packet.kind==='D_D26_HANDOFF_CHALLENGE'&&!offer){
        offer=packet.offer;
        const signature=await value.handoffSigner.prove(next.port,offer);
        if(!signature||done||!current()||!next.post({kind:'D_D26_HANDOFF_PROOF',attempt,signature}))finish(false);
        else sent=true;
    }else if(packet.kind==='D_D26_HANDOFF_COMMIT'){
        const echoed=packet.offer;
        finish(sent&&packet.accepted===true&&Reflect.ownKeys(packet).length===3&&!!echoed&&
            Reflect.ownKeys(echoed).length===9&&!!echoed.route&&Reflect.ownKeys(echoed.route).length===3&&exactRoute(offer.route,echoed.route)&&
            ['version','purpose','generation','expectedEpoch','expectedBinding','incarnation','newBinding','attempt']
              .every(key=>Object.hasOwn(echoed,key)&&echoed[key]===offer[key]));
    }
 };
 if(!next.post({kind:'D_D26_HANDOFF_START',generation:value.operationId,attempt,binding:row.offer.newBinding}))finish(false);
 return true;
}
function noteLivePeerClose(c){const v=candidates.get(c);if(v?.mode==='live')v.livePeerClosed=true;}
function livePeerClosed(c){return candidates.get(c)?.livePeerClosed===true;}
function closeRetiredRead(c){const v=candidates.get(c);if(v?.live===false)v.r6Transport?.close();}
function bindOwner(c,owner){const v=candidates.get(c);if(!v||v.owner)return false;v.owner=owner;return true;}
function classifyEnvelope(result) {
    if (result.status==='OK') return {kind:'VALID_DATA',result};
    if (result.stage==='MAIN' && result.code==='SOURCE_NOT_READY') return {kind:'WAIT_SOURCE'};
    if (result.code==='INJECTION_FAILED') return {kind:'TRANSPORT_UNKNOWN'};
    return {kind:'POLICY_DENIED'};
}
function createDataOperation({api,channel,operationId,sourceId,targetId,reserve,settle,now,predecessorTarget,report=()=>{},scope={}}){
 const route=inspectSender(channel?.sender,api?.runtime?.id);if(!route||channel.name!=='lf-d-secure-data-v1'||!/^[a-f0-9]{32}$/.test(operationId))return null;
 let used=false,answer=null,sawEnvelope=false,verdict=null,completedAt=null;
 report('D_DATA','PASS','DATA_ROUTE_VERIFIED',scope);
 const privateChannel={sender:channel.sender,onDisconnect:channel.onDisconnect,postMessage(packet){sawEnvelope=true;const c=validateEnvelope(packet);
  if(!c.valid||packet.operationId!==operationId||!['tabId','frameId','documentId'].every(k=>packet.route[k]===route[k])){report('BOOTSTRAP','DENIED_POLICY','DATA_ROUTE_MISMATCH',scope);return;}
  if(packet.result.status!=='OK'){const {code}=c.value.result;report('BOOTSTRAP',code==='SOURCE_NOT_READY'?'WAIT_EXPECTED':code==='INJECTION_FAILED'||code==='EXTRACTION_EXCEPTION'?'ERROR_UNEXPECTED':'DENIED_POLICY',code,scope);answer=Object.freeze(c.value.result);return;}
  report('BOOTSTRAP','PASS','NONE',scope);answer=Object.freeze(c.value.result);dataReceipts.set(answer,{operationId,route});}};
 const scripting={async executeScript(request){
  const results=await api.scripting.executeScript(request);
  completedAt=now();
  return results;
 }};
 const courier=createBootstrapCourier({scripting,extensionId:api.runtime.id,channel:privateChannel,operationId,trace:(stage,outcome,why)=>report(stage,outcome,why,scope),
  async consumePermit(){if(used)return false;used=true;try{verdict=await reserve({kind:'DATA_ONLY',operationId,sourceId,targetId,route},(stage,outcome,why)=>report(stage,outcome,why,scope));
   if(verdict!=='COMMITTED')report('ACCOUNTING',verdict==='UNKNOWN_DENY'?'UNKNOWN':verdict==='DATA_SLOT_BUSY'||verdict==='DATA_CADENCE_WAIT'?'WAIT_EXPECTED':'DENIED_POLICY',verdict,scope);
   if(verdict==='COMMITTED')report('DATA_STORE','PASS','DATA_COMMITTED',scope);
    return verdict==='COMMITTED';}catch{report('ACCOUNTING','ERROR_UNEXPECTED','DATA_RESERVE_EXCEPTION',scope);return false;}}});
 return Object.freeze({async run(){report('BOOTSTRAP','STARTED','NONE',scope);const outcome=await courier.dispatch();
  if(!sawEnvelope&&!answer)report('BOOTSTRAP','UNKNOWN',outcome.status,scope);
  if(verdict==='DATA_SLOT_BUSY'||verdict==='DATA_CADENCE_WAIT')return {waiting:verdict};
  if(verdict!=='COMMITTED')return {result:answer};
  if(completedAt===null){
   report('DATA_STORE','UNKNOWN','DATA_SETTLEMENT_UNKNOWN',scope);return {result:null};
  }
  const qualified=answer?.status==='OK'&&answer.targetId===targetId&&(answer.mode==='live'||answer.mode==='replay'&&sourceId===operationId);
  const previous=predecessorTarget();
  const lag=sourceId===operationId&&typeof previous==='string'&&previous!==targetId&&
   answer?.status==='OK'&&answer.mode==='live'&&answer.targetId===previous;
  const state=qualified?'READY':lag?'PREDECESSOR_TARGET_LAG':
   answer?.stage==='MAIN'&&answer.code==='SOURCE_NOT_READY'?'SOURCE_NOT_READY':'DENIED';
  if(await settle({route,operationId,result:state,completedAt})!=='COMMITTED'){
   report('DATA_STORE','UNKNOWN','DATA_SETTLEMENT_UNKNOWN',scope);return {result:null};
  }
  report('DATA_STORE','PASS','DATA_LOCAL_SETTLED',scope);
  return lag?{disposition:'PREDECESSOR_TARGET_LAG'}:{result:answer,qualified};},route});
}
function createDataWaitQueue(store, host) {
    const queue = new Map();
    let timer = null, checking = false, changed = false;
    const needsWake = row => row.waiting && !row.notified;
    const hasWaiter = () => {
        for (const row of queue.values()) if (needsWake(row)) return true;
        return false;
    };
    function notify() {
        timer = null;
        // Each confirmed no-debit waiter gets one hint. The durable
        // transaction alone decides which responding Port can extract.
        for (const row of queue.values()) {
            if (!needsWake(row)) continue;
            row.notified = true;
            try { row.port.postMessage({kind: 'D_BUDGET_WAKE', budget: 'DATA'}); }
            catch { queue.delete(row.port); }
        }
    }
    async function refresh() {
        const delay = await store.nextDataWakeDelay();
        if (Number.isFinite(delay) && delay >= 0 && hasWaiter()) timer = host.set(notify, Math.ceil(delay));
    }
    function wake() {
        if (timer !== null || !hasWaiter()) return;
        if (checking) { changed = true; return; }
        checking = true;
        void refresh().catch(() => {}).finally(() => {
            checking = false;
            if (changed) { changed = false; wake(); }
        });
    }
    function begin(port, operationId, sourceId, targetId) {
        let row = queue.get(port);
        if (row && (row.operationId !== operationId || row.sourceId !== sourceId || row.targetId !== targetId)) return null;
        if (!row) {
            row = {port, operationId, sourceId, targetId, scope: {}, waiting: false, notified: false};
            queue.set(port, row);
        }
        row.waiting = false;
        row.notified = false;
        return row;
    }
    function remove(port, operationId) {
        const row = queue.get(port);
        if (row && (operationId === undefined || row.operationId === operationId && row.waiting)) {
            queue.delete(port);
        }
    }
    function end(row, waiting) {
        if (queue.get(row.port) === row) {
            if (waiting) row.waiting = true;
            else queue.delete(row.port);
        }
        // An execution can settle even after its Port has disconnected.
        wake();
    }
    return {begin, end, remove};
}
function installDataWorker(api,reserve,accountingStore=null,wakeHost=null,report=()=>{}){
 if(installedWorkers.has(api))return false;installedWorkers.add(api);
 const ports=new Set(),dataQueue=createDataWaitQueue(accountingStore,wakeHost);let wakeTimer=null,wakeAt=Infinity;
 async function planWake(){if(!wakeHost||!accountingStore?.nextWakeDelay)return;let delay;try{delay=await accountingStore.nextWakeDelay();}catch{return;}if(typeof delay!=='number'||!Number.isFinite(delay)||delay<0)return;const at=wakeHost.now()+delay;if(wakeTimer!==null&&wakeAt<=at)return;if(wakeTimer!==null)wakeHost.clear(wakeTimer);wakeAt=at;wakeTimer=wakeHost.set(()=>{wakeTimer=null;wakeAt=Infinity;for(const p of ports)try{p.postMessage({kind:'D_BUDGET_WAKE',budget:'READ'});}catch{}},delay);}
 api.runtime.onConnect.addListener(port=>{
  if(port.name!=='lf-d-secure-data-v1')return;
  const route=inspectSender(port.sender,api.runtime.id);if(!route){report('ROUTE_VALIDATE','DENIED_POLICY','SENDER_DENIED');port.disconnect();return;}
  report('ROUTE_VALIDATE','PASS','NONE',port);
  ports.add(port);let closed=false,pending=false,offered=null;const spent=new Map();let lastAdmitted=null,lagParent=null;port.onDisconnect.addListener(()=>{closed=true;ports.delete(port);dataQueue.remove(port);});
  port.onMessage.addListener(async request=>{
   if(request?.kind==='D_DATA_CANCEL'){
    if(!closed&&Reflect.ownKeys(request).length===2)dataQueue.remove(port,request.operationId);
    return;
   }
   if(request?.kind==='D_SOURCE_ADMITTED'||request?.kind==='D_SOURCE_REVOKED'){
    if(closed||!/^[a-f0-9]{32}$/.test(request.generation))return;
    const record=spent.get(request.generation);
    if(request.kind==='D_SOURCE_REVOKED'){
     if(Reflect.ownKeys(request).length!==2||!record)return;
     record.revoked=true;
     if(record===lastAdmitted)record.explicitlyRevoked=true;
     if(offered===request.generation)offered=null;
    }else if(Reflect.ownKeys(request).length===4&&offered===request.generation&&record&&!record.revoked&&
      request.targetId===record.targetId&&['live','replay'].includes(request.mode)&&request.mode===record.mode){
     record.admitted=true;lastAdmitted=record;lagParent=null;
    }
    return;
   }
   if(request?.kind==='D_ACCOUNT'){
    if(closed||!accountingStore||!Number.isSafeInteger(request.requestId)||request.requestId<1||
     !/^[a-f0-9]{32}$/.test(request.generation)||typeof request.operation!=='string'||!request.operation.length||request.operation.length>256||
     !['CLAIM','SETTLE','BEGIN','NO_EMISSION','UNKNOWN'].includes(request.action)||Reflect.ownKeys(request).some(k=>!['kind','requestId','generation','operation','action','delay','mode'].includes(k))){report('ACCOUNTING','DENIED_POLICY','ACCOUNT_SCHEMA_DENIED',port);return;}
    let status='UNKNOWN_DENY';try{const bound=accountingStore.bound(route,request.generation);
     const generation=spent.get(request.generation);
     // Finish bookkeeping for a genuinely admitted past generation, but
     // only the currently admitted, unrevoked offer can acquire or begin.
     const starts=request.action==='CLAIM'||request.action==='BEGIN';
     if(bound&&generation?.admitted&&(!starts||!generation.revoked&&offered===request.generation&&request.mode===generation.mode)){const methods={CLAIM:()=>bound.claim({key:request.operation}),SETTLE:()=>bound.settle({key:request.operation,delay:request.delay}),BEGIN:()=>bound.beforeDispatch({key:request.operation}),NO_EMISSION:()=>bound.noEmission({key:request.operation}),UNKNOWN:()=>bound.unknown(request.operation)};status=await methods[request.action]();}
    }catch{report('ACCOUNTING','ERROR_UNEXPECTED','ACCOUNT_EXCEPTION',port);}
    if(status==='UNKNOWN_DENY'||status==='ALREADY_SPENT')report('ACCOUNTING',status==='UNKNOWN_DENY'?'UNKNOWN':'DENIED_POLICY',status,port);
    if(!closed)port.postMessage({kind:'D_ACCOUNT_RESULT',requestId:request.requestId,status});
    if(status==='NO_DEBIT'||status==='COMMITTED'&&['SETTLE','NO_EMISSION'].includes(request.action))void planWake().catch(()=>{});return;
   }
   const predecessorId=request?.predecessorId;
   if(closed||pending||!request||Reflect.ownKeys(request).length!==(predecessorId===undefined?4:5)||
       (predecessorId!==undefined&&(!/^[a-f0-9]{32}$/.test(predecessorId)||request.operationId!==request.sourceId))||request.kind!=='D_DATA'||typeof request.targetId!=='string'||!request.targetId||request.targetId.length>1024||typeof request.sourceId!=='string'||!/^[a-f0-9]{32}$/.test(request.sourceId)||typeof request.operationId!=='string'||!/^[a-f0-9]{32}$/.test(request.operationId)||spent.has(request.operationId)){report('D_DATA','DENIED_POLICY',closed?'DATA_PORT_CLOSED':pending?'DATA_REQUEST_PENDING':spent.has(request?.operationId)?'DATA_ID_REUSED':'DATA_SCHEMA_INVALID');report('BOOTSTRAP','DENIED_POLICY','DATA_REQUEST_DENIED',port);return;}
   const {operationId,sourceId,targetId}=request;
   const queued=dataQueue.begin(port,operationId,sourceId,targetId);
   if(!queued){port.postMessage({kind:'D_RESULT',operationId,route,result:null});return;}
   const {scope}=queued;
   const previous=predecessorId===undefined?null:spent.get(predecessorId);
   const exactPredecessor=()=>!closed&&previous&&previous===lastAdmitted&&previous.admitted&&previous.mode==='live'&&
    previous.explicitlyRevoked&&previous.revoked?previous.targetId:null;
   pending=true;
   let waiting=false;
   function wait(reason){
    waiting=true;
    report('DATA_STORE','WAIT_EXPECTED',reason,scope);
    if(sourceId!==operationId)report('DATA_STORE','WAIT_EXPECTED','RECOVERY_WAIT_BUDGET',scope);
    if(!closed)port.postMessage({kind:'D_DATA_WAIT',operationId,route,reason});
   }
   async function claim(input,trace){
    const allowPredecessorLag=sourceId!==operationId&&lagParent?.sourceId===sourceId&&
     lagParent.targetId===targetId&&lagParent.predecessor===lastAdmitted&&lastAdmitted?.explicitlyRevoked===true;
    const status=await reserve({...input,allowPredecessorLag},trace);
    if(status==='COMMITTED'&&(sourceId===operationId||allowPredecessorLag))lagParent=null;
    if(status==='COMMITTED'){
     if(offered)spent.get(offered).revoked=true;
     offered=null;spent.set(operationId,null);
     if(sourceId!==operationId)report('DATA_STORE','PASS','RECOVERY_RESERVED',scope);
    }
    return status;
   }
   report('D_DATA','STARTED','DATA_RECEIVED',scope);
   function reply(result){
    report('D_RESULT',result?.status==='OK'?'PASS':result?'DENIED_POLICY':'UNKNOWN',result?'RESULT_GENERATED':'RESULT_NULL',scope);
    if(closed){report('D_RESULT','UNKNOWN','RESULT_DISCONNECTED',scope);return;}
    try{port.postMessage({kind:'D_RESULT',operationId,route,result});report('D_RESULT','PASS','RESULT_SENT',scope);}
    catch(error){report('D_RESULT','ERROR_UNEXPECTED','RESULT_SEND_FAILED',scope);throw error;}
   }
   try{const op=createDataOperation({api,channel:port,operationId,sourceId,targetId,reserve:claim,settle:accountingStore.finishData,now:wakeHost.now,predecessorTarget:exactPredecessor,report,scope});
    if(!op)report('ROUTE_VALIDATE','DENIED_POLICY','SENDER_DENIED',scope);const outcome=op?await op.run():null;
    if(outcome?.waiting){wait(outcome.waiting);return;}
    if(outcome?.disposition==='PREDECESSOR_TARGET_LAG'){
     if(closed||!exactPredecessor()){reply(null);return;}
     lagParent={sourceId,targetId,predecessor:previous};
     report('D_RESULT','WAIT_EXPECTED','PREDECESSOR_TARGET_LAG',scope);
     port.postMessage({kind:'D_RESULT',operationId,route,result:null,disposition:outcome.disposition});
     return;
    }
    const result=outcome?.result??null;
    if(outcome?.qualified===true&&result?.mode==='replay'){
     port.postMessage({kind:'D_RESULT',operationId,route,result,replayReady:true});
    }else reply(result);
    if(outcome?.qualified===true&&!closed){spent.set(operationId,{targetId:result.targetId,mode:result.mode,admitted:false,revoked:false});offered=operationId;}
   }catch{report('BOOTSTRAP','ERROR_UNEXPECTED','DATA_REPLY_EXCEPTION',scope);if(!closed)reply(null);}finally{pending=false;dataQueue.end(queued,waiting);}
  });
  port.postMessage({kind:'D_ROUTE',route});
 });return true;
}
function dataReceiptTime(channel,result,operation,route){
 const receipt=dataReceipts.get(result);
 return channel&&!channel.closed&&receipt?.channel===channel&&receipt.operationId===operation&&
    ['tabId','frameId','documentId'].every(key=>receipt.route[key]===route[key])&&
    (result.mode!=='replay'||receipt.replayReady===true&&receipt.used!==true)&&
    Number.isFinite(receipt.receivedAt)&&receipt.receivedAt>=0 ? receipt.receivedAt : null;
}
function connectDataChannel(api,document,report=()=>{},readOnly=false,openSignal){
 if(openSignal?.aborted)return Promise.resolve(null);
 if(!readOnly&&contentChannels.has(document))return contentChannels.get(document);
 let promise;
 const remove=()=>{if(contentChannels.get(document)===promise)contentChannels.delete(document);};
 promise=new Promise(resolve=>{
  report('PORT_CONNECT','STARTED');
  let port;try{port=api.runtime.connect({name:readOnly?'lf-d-secure-r6-read-v1':'lf-d-secure-data-v1'});}catch(error){report('PORT_CONNECT','ERROR_UNEXPECTED','PORT_CONNECT_EXCEPTION');resolve(null);return;}
  const pending=new Map(),used=new Set(),accounts=new Map(),wakeListeners=new Set(),admissions=new Map(),enrollments=new Map();const eligible=new Map(),bindings=new Map();let route=null,closed=false,accountSequence=0,channel;
  function finishClose(peer){
   if(closed)return false;
   closed=true;
   eligible.clear();
   openSignal?.removeEventListener('abort',closeLocal);
   if(!peer)remove();
   const admissionWaiters=[...admissions.values()],enrollmentWaiters=[...enrollments.values()];
   const listeners=[...wakeListeners];
   admissions.clear();enrollments.clear();wakeListeners.clear();
   if(peer)report('PORT_CONNECT','UNKNOWN','PORT_DISCONNECTED');
   for(const row of admissionWaiters)row.ack(false);
   for(const row of enrollmentWaiters)row.finish(null);
   // Only an actual peer event can enter the existing R6 disconnect path.
   // Preserve its wake before local accounting and DATA waiters are settled.
   if(peer){
    remove();
    for(const f of listeners)try{f('DISCONNECTED');}catch{}
   }
   const accountWaiters=[...accounts.values()],dataWaiters=[...pending.values()];
   accounts.clear();pending.clear();
   for(const resolveAccount of accountWaiters)resolveAccount('UNKNOWN_DENY');
   for(const {done,scope} of dataWaiters){
    report('D_RESULT','UNKNOWN','RESULT_DISCONNECTED',scope);
    done({kind:'TRANSPORT_UNKNOWN'});
   }
   if(!route)resolve(null);
   return true;
  }
  function closeLocal(){
   if(!finishClose(false))return;
   try{port.disconnect();}catch{}
  }
  function account(binding,generation,action,operation,delay,signal,retainTerminal=false,onSent,predecessor,episode){if(!binding)return Promise.resolve('UNKNOWN_DENY');const starts=action==='CLAIM'||action==='BEGIN',mode=starts?eligible.get(generation)?.():null;if(closed||!route||starts&&!mode)return Promise.resolve('UNKNOWN_DENY');return new Promise(resolve=>{
   const requestId=++accountSequence;
   const stopped=()=>done('UNKNOWN_DENY');
   function done(status){
    accounts.delete(requestId);
    signal?.removeEventListener('abort',stopped);
    resolve(status==='CLOSED_NO_EMISSION'&&action!=='BEGIN'?'UNKNOWN_DENY':status);
   }
   if(signal?.aborted){done('UNKNOWN_DENY');return;}
   signal?.addEventListener('abort',stopped,{once:true});
   accounts.set(requestId,done);try{port.postMessage({kind:'D_ACCOUNT',requestId,generation,action,operation,epoch:binding.epoch,binding:binding.id,...(starts?{mode}:{}),...(action==='SETTLE'?{delay,...(retainTerminal?{retainTerminal:true}:{})}:action==='CLAIM'&&predecessor!==undefined?{predecessor,...(episode===undefined?{}:{episode})}:{})});onSent?.();}catch{report('ACCOUNTING','ERROR_UNEXPECTED','ACCOUNT_SEND_EXCEPTION');accounts.delete(requestId);done('UNKNOWN_DENY');}});}
  function settleWithReadback(binding,generation,operation,delay,permit,signal){
   const cancellation=new AbortController();
   const abort=()=>cancellation.abort();
   if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
   let sent=false;
   const settlement=account(binding,generation,'SETTLE',operation,delay,cancellation.signal,true,()=>{sent=true;});
   const results=[settlement];
   if(sent&&!cancellation.signal.aborted&&permit()){
    results.push(new Promise(resolve=>{
     void account(binding,generation,'READBACK',operation,undefined,cancellation.signal).then(receipt=>{
      if(receipt?.kind==='TERMINAL_SETTLED'&&Number.isFinite(receipt.at)&&receipt.at>=0&&
         receipt.delay===delay&&permit())resolve('COMMITTED');
     }).catch(()=>{});
    }));
   }
   return Promise.race(results).finally(()=>{
    signal.removeEventListener('abort',abort);
    abort();
   });
  }
  port.onDisconnect.addListener(()=>finishClose(true));
  port.onMessage.addListener(packet=>{
   if(closed)return;
   if(packet?.kind==='D_BUDGET_WAKE'){if(route)for(const f of wakeListeners)try{f(packet.budget);}catch{}return;}
   if(readOnly&&route&&(packet?.kind==='D_R6_CHALLENGE'||packet?.kind==='D_R6_COMMIT')){
    channelControls.get(channel)?.replacementPacket?.(packet);
    return;
   }
   if(route&&['D_D26_CHALLENGE','D_D26_COMMIT','D_D26_HANDOFF_CHALLENGE','D_D26_HANDOFF_COMMIT'].includes(packet?.kind)){
    channelControls.get(channel)?.closurePacket?.(packet);return;
   }
   if(packet?.kind==='D_R6_ENROLL_ACK'){
    const entry=enrollments.get(packet.generation);
    if(entry&&Reflect.ownKeys(packet).length===5&&packet.route&&Reflect.ownKeys(packet.route).length===3&&
       ['tabId','frameId','documentId'].every(k=>route?.[k]===packet.route[k])&&packet.policy===entry.policy){
     const binding=packet.binding;
     entry.finish(typeof binding==='string'&&/^[a-f0-9]{32}$/.test(binding)?binding:null);
    }
    return;
   }
   if(packet?.kind==='D_SOURCE_ADMISSION_ACK'){
    const entry=admissions.get(packet.generation);
    if(entry&&Reflect.ownKeys(packet).length===6&&packet.route&&Reflect.ownKeys(packet.route).length===3&&['tabId','frameId','documentId'].every(k=>route[k]===packet.route?.[k])&&packet.mode===entry.mode&&packet.targetId===entry.targetId&&typeof packet.accepted==='boolean'){
     entry.ack(packet.accepted);
    }
    return;
   }
   if(packet?.kind==='D_ACCOUNT_RESULT'){const done=accounts.get(packet.requestId);if(done){accounts.delete(packet.requestId);done(['COMMITTED','NO_DEBIT','ALREADY_SPENT','CLOSED_NO_EMISSION'].includes(packet.status)||packet.status?.kind==='TERMINAL_SETTLED'?packet.status:'UNKNOWN_DENY');}return;}
   if(!route){if(packet?.kind!=='D_ROUTE')return;const c=validateEnvelope({version:1,operationId:'0'.repeat(32),route:packet.route,result:{status:'ERROR',stage:'COORDINATOR',code:'PERMIT_DENIED'}});if(!c.valid||c.value.route.frameId!==0){closeLocal();report('ROUTE_VALIDATE','DENIED_POLICY','ROUTE_MISMATCH');return;}route=Object.freeze(c.value.route);
    report('PORT_CONNECT','PASS');report('ROUTE_VALIDATE','PASS');
    channel=Object.freeze({route,get closed(){return closed;},close:closeLocal,onWake(f){if(closed||typeof f!=='function')return ()=>{};wakeListeners.add(f);return ()=>wakeListeners.delete(f);},bound(generation){
      let original=null;
      const capture=()=>original??=(bindings.get(generation)??null);
      const issue=(...args)=>account(capture(),...args);
      return Object.freeze({claim:({key,predecessor,episode})=>issue(generation,'CLAIM',key,undefined,undefined,false,undefined,predecessor,episode),settle:({key,delay,retainTerminal})=>issue(generation,'SETTLE',key,delay,undefined,retainTerminal===true),
      settleWithReadback:({key,delay,permit,signal})=>settleWithReadback(capture(),generation,key,delay,permit,signal),
      closeExcludedFetch:key=>issue(generation,'EXCLUDED_FETCH',key),
      markInvocation(operation){
       const binding=capture();if(closed||!binding)throw Error('READ_PORT_CLOSED');
       port.postMessage({kind:'D_ACCOUNT',requestId:++accountSequence,generation,operation,action:'INVOCATION',epoch:binding.epoch,binding:binding.id});
      },beforeDispatch:({key,onSent})=>issue(generation,'BEGIN',key,undefined,undefined,false,onSent),noEmission:({key})=>issue(generation,'NO_EMISSION',key),unknown:key=>issue(generation,'UNKNOWN',key)});},cancelData(operationId){if(!closed)try{port.postMessage({kind:'D_DATA_CANCEL',operationId});}catch{}},request(operationId,scope,sourceId,predecessorId,transitionFrom,discovery,postOwner,expectedAck,cleanFrom){ report('D_DATA','STARTED','DATA_PREPARE',scope);if(closed||used.has(operationId)){report('D_DATA','DENIED_POLICY',closed?'DATA_PORT_CLOSED':'DATA_ID_REUSED',scope);return Promise.resolve({kind:closed?'TRANSPORT_UNKNOWN':'POLICY_DENIED'});}used.add(operationId);return new Promise(done=>{pending.set(operationId,{done,scope,predecessorId,expectedAck:expectedAck===true,discovery:discovery===true&&operationId===sourceId,postOwner:!!postOwner&&operationId===sourceId});try{port.postMessage({kind:'D_DATA',operationId,sourceId,targetId:scope.targetId,...(predecessorId===undefined?{}:{predecessorId}),...(transitionFrom===undefined?{}:{transitionFrom}),...(discovery===true?{discovery:true}:{}),...(postOwner?{postOwner}:{}),...(cleanFrom?{cleanFrom}:{})});report('D_DATA','PASS',sourceId===operationId?'DATA_SENT':'RECOVERY_DATA_SENT',scope);}catch{report('D_DATA','ERROR_UNEXPECTED','DATA_SEND_EXCEPTION',scope);pending.delete(operationId);done({kind:'TRANSPORT_UNKNOWN'});}});}});
    channelControls.set(channel,{port,eligible,admissions,enrollments,bindings,post(packet){if(closed)return false;try{port.postMessage(packet);return true;}catch{return false;}}});
    openSignal?.removeEventListener('abort',closeLocal);resolve(channel);return;
   }
   if(packet?.kind==='D_DATA_WAIT'){
    const entry=pending.get(packet.operationId);
    if(!entry||!['tabId','frameId','documentId'].every(k=>route[k]===packet.route?.[k])||
       !['DATA_SLOT_BUSY','DATA_CADENCE_WAIT'].includes(packet.reason))return;
    pending.delete(packet.operationId);used.delete(packet.operationId);
    report('D_DATA','WAIT_EXPECTED',packet.reason,entry.scope);
    entry.done({kind:'WAIT_DATA_BUDGET'});return;
   }
   if(packet?.kind!=='D_RESULT')return;
   const entry=pending.get(packet.operationId);if(!entry){report('D_RESULT','DENIED_POLICY','RESULT_ORPHAN');return;}
   const {done,scope}=entry;pending.delete(packet.operationId);report('D_RESULT','STARTED','RESULT_RECEIVED',scope);
   if(packet.disposition==='POST_OWNER_SOURCE_ABSENCE'){
    const valid=entry.postOwner&&packet.result===null&&Reflect.ownKeys(packet).length===5&&
      ['tabId','frameId','documentId'].every(k=>route[k]===packet.route?.[k]);
    done({kind:valid?'POST_OWNER_SOURCE_ABSENCE':'POLICY_DENIED'});return;
   }
   if(packet.disposition==='SOURCE_DISCOVERY_ABSENCE'){
    const valid=entry.discovery&&packet.result===null&&Reflect.ownKeys(packet).length===5&&
      ['tabId','frameId','documentId'].every(k=>route[k]===packet.route?.[k]);
    done({kind:valid?'SOURCE_DISCOVERY_ABSENCE':'POLICY_DENIED'});return;
   }
   if(Object.hasOwn(packet,'disposition')){
    if(entry.predecessorId===undefined||packet.disposition!=='PREDECESSOR_TARGET_LAG'||packet.result!==null||
       Reflect.ownKeys(packet).length!==5||!['tabId','frameId','documentId'].every(k=>route[k]===packet.route?.[k])){
     done({kind:'POLICY_DENIED'});return;
    }
    report('D_RESULT','WAIT_EXPECTED','PREDECESSOR_TARGET_LAG',scope);
    done({kind:'PREDECESSOR_TARGET_LAG'});return;
   }
   const c=validateEnvelope({version:1,operationId:packet.operationId,route:packet.route,result:packet.result});
   if(!c.valid||!['tabId','frameId','documentId'].every(k=>route[k]===c.value.route[k])||c.value.result.status!=='OK'){const why=packet.result===null?'RESULT_NULL':!c.valid?'RESULT_SCHEMA_INVALID':!['tabId','frameId','documentId'].every(k=>route[k]===c.value.route[k])?'RESULT_ROUTE_MISMATCH':c.value.result.code;
    report('D_RESULT',why==='RESULT_NULL'?'UNKNOWN':'DENIED_POLICY',why,scope);
    done(packet.result===null ? {kind:'TRANSPORT_UNKNOWN'} :
      !c.valid||why==='RESULT_ROUTE_MISMATCH' ? {kind:'POLICY_DENIED'} : classifyEnvelope(c.value.result));
    return;}
   const admissionAck=packet.admissionAck===true;
   const replayReady=c.value.result.mode==='replay'&&packet.replayReady===true&&
     admissionAck===entry.expectedAck&&Reflect.ownKeys(packet).length===(admissionAck?6:5)&&c.value.result.targetId===scope.targetId;
    if((entry.expectedAck||admissionAck||c.value.result.mode==='replay')&&!replayReady){done({kind:'POLICY_DENIED'});return;}
    let receivedAt;
   try { receivedAt=globalThis.performance.now(); } catch {}
   report('D_RESULT','PASS','RESULT_VALID',scope);
   const result=Object.freeze(c.value.result);
   dataReceipts.set(result,{operationId:packet.operationId,route,channel,receivedAt,replayReady,admissionAck});done(classifyEnvelope(result));
  });
  if(openSignal?.aborted)closeLocal();
  else openSignal?.addEventListener('abort',closeLocal,{once:true});
 });if(!readOnly)contentChannels.set(document,promise);
 void promise.then(value=>{if(!value||value.closed)remove();},remove);return promise;
}
function installPersistentDataWorker(api,{indexedDB,workerGlobal=globalThis,report=()=>{}}){
 report('WORKER_START','STARTED');
 try{
 if(typeof workerGlobal.performance?.now!=='function'||typeof workerGlobal.crypto?.randomUUID!=='function'||typeof workerGlobal.setTimeout!=='function'||typeof workerGlobal.clearTimeout!=='function'||!indexedDB||typeof indexedDB.open!=='function'){report('WORKER_START','DENIED_POLICY','WORKER_API_UNAVAILABLE');return false;}
 // Capture trusted Worker intrinsics once, never Content/page or wall time.
 const now=workerGlobal.performance.now.bind(workerGlobal.performance),incarnation=workerGlobal.crypto.randomUUID();
 const store=require("./persistent-store.js").createPersistentStore({indexedDB,now,incarnation,report});
 const installed=installDataWorker(api,(request,trace)=>store.data(request,trace),store,{now,set:workerGlobal.setTimeout.bind(workerGlobal),clear:workerGlobal.clearTimeout.bind(workerGlobal)},report);
 if(installed)report('WORKER_START','PASS');return installed;
 }catch(error){report('WORKER_START','ERROR_UNEXPECTED','STARTUP_EXCEPTION');throw error;}
}
module.exports=Object.freeze({inspectSender,observe,observeTarget,admit,needsAdmissionAck,waitAdmission,admissionAckCurrent,admissionBootstrapAllowed,discardAcceptedAdmission,prepareTransport,replaceReadTransport,replayReplacementCurrent,replayReplacementReadiness,activateReplacement,confirmAdmission,revokeAdmission,abandonUnclaimed,current,inspect,mint,consume,ownerFacts,recognizeSample,envelope,retire,closeRetiredRead,bindOwner,noteLivePeerClose,livePeerClosed,createDataOperation,installDataWorker,installPersistentDataWorker,connectDataChannel,dataReceiptTime,observation,replayEffectCurrent,liveEnd,sealRetiredAcquisition,canHandoffInitial,consumeLocalInitial,handoffInitial,replayEndedContext,rotateRetiredAcquisitionPort});
