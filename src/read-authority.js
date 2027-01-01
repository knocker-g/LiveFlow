'use strict';
// The admission domain of the page side. Sender transport and DATA receipts are separate from what the page shows of the video.
const {captureNativeAccess}=require('./native-facts.js');
const {validateEnvelope}=require('./bootstrap-contract.js');
// The same strict URL predicate as in production-content.js; it grants nothing.
function parseTarget(raw){try{if(typeof raw!=='string')return undefined;const u=new URL(raw);if(u.protocol!=='https:'||!['www.youtube.com','youtube.com'].includes(u.hostname)||u.port||u.username||u.password)return undefined;if(u.pathname==='/watch'){const v=u.searchParams.getAll('v');return v.length===1&&v[0]?v[0]:undefined;}const m=/^\/live\/([^/]+)$/.exec(u.pathname);return m?decodeURIComponent(m[1]):u.pathname==='/live/'?undefined:null;}catch{return undefined;}}
// The page is asked for its address every time. Only the reading of the same text again is saved: the answer depends on nothing else.
let lastAddress,lastTarget;
function targetFromURL(raw){if(typeof raw!=='string')return undefined;if(raw!==lastAddress){lastTarget=parseTarget(raw);lastAddress=raw;}return lastTarget;}
// The operations of the browser are taken once for each realm of the extension. What they read is read anew by every call.
const taken=new WeakMap();
function nativeAccess(realm,replay=false){
  let both=taken.get(realm);if(!both)taken.set(realm,both={});
  const key=replay?'replay':'usual';
  return both[key]??=captureNativeAccess(realm,replay);
 }
const candidates=new WeakMap(),tickets=new WeakMap(),samples=new WeakMap(),dataReceipts=new WeakMap();
const contentChannels=new WeakMap();
let generation=0;
function observeTarget(realm,initial){
  try{
   const raw=nativeAccess(realm).url(realm.document);
   const target=targetFromURL(raw);
   if(initial&&target===null)initial.home=new URL(raw).pathname==='/';
   return target;
  }
  catch{return undefined;}
 }
// Does the player show the slate of a broadcast that has not started? It does so over a trailer too. It only delays a look, and permits nothing.
function slateShown(realm,n,watch){
 try{
  const list=n.query(watch,'#movie_player .ytp-offline-slate');
  for(let i=0;i<n.length(list);i++)if(Reflect.apply(realm.Element.prototype.getClientRects,n.item(list,i),[]).length)return true;
 }catch{}
 return false;
}
function observe(realm,route,snapshot,replay=false){
  let reason='SOURCE_OBSERVATION_UNKNOWN';
  try{
   const n=nativeAccess(realm,replay);
   const d=realm.document,targetId=targetFromURL(n.url(d));if(snapshot)snapshot.target=targetId;
   if(targetId===undefined){return {state:'UNKNOWN',reason:'NAVIGATION_OBSERVATION_FAILED'};}
   if(!targetId){return {state:'NONWATCH'};}
  function one(receiver,selector,top=false){
    const list=top?n.queryDocument(receiver,selector):n.query(receiver,selector);
   const count=n.length(list), isVideo=selector.startsWith('video');
   if(snapshot&&!isVideo){
    // Native queries synchronously enumerate descendants of the Document or its
    // just-selected Watch. Multiple matches are connected to this Document at query time.
    snapshot[top?'watch':'player']=count===0?'ZERO':count===1?'ONE':'MULTIPLE_SAME_DOCUMENT_CONNECTED';
   }
   if(count!==1){reason=top?'WATCH_NOT_UNIQUE':isVideo?'VIDEO_NOT_UNIQUE':'PLAYER_NOT_UNIQUE';
     throw Error('AMBIGUOUS');}
   return n.item(list,0);
  }
  const watch=one(d,'ytd-watch-flexy',true);
    if(snapshot?.gapProbe){
    if(n.connected(watch)!==true||n.ownerDocument(watch)!==d||!n.contains(d,watch)){
     reason='OWNERSHIP';throw Error('OWNERSHIP');
    }
    snapshot.watchRef=watch;
   }
   // Whether the page has made the place of its chat yet. It comes with the same data as the first position. A closed chat has it too.
   if(snapshot)snapshot.chatPlace=n.length(n.query(watch,'ytd-live-chat-frame'))===0?'ZERO':'PRESENT';
   if(snapshot)snapshot.slate=slateShown(realm,n,watch);
   const player=one(watch,'#movie_player, .html5-video-player'),video=one(player,'video.html5-main-video, video');
   for(const [x,parent]of [[watch,d],[player,watch],[video,player]]){
    if(n.connected(x)!==true){reason='OWNERSHIP';throw Error('OWNERSHIP');}
    if(n.ownerDocument(x)!==d){reason='OWNERSHIP';throw Error('OWNERSHIP');}
    if(!n.contains(parent,x)){reason='OWNERSHIP';throw Error('OWNERSHIP');}
   }
   if(n.closest(player,'ytd-miniplayer')||n.closest(video,'ytd-miniplayer')){reason='MINIPLAYER';throw Error('MINIPLAYER');}
  const ad=n.hasClass(player,'ad-showing')||n.hasClass(player,'ad-interrupting'),readyState=n.readyState(video);
  const ended=replay||readyState>=2?n.ended(video):undefined,ready=readyState>=2&&!ended;
  if(snapshot){snapshot.readiness=ad?'AD_WAIT':!ready?'MEDIA_NOT_READY':'MEDIA_READY';snapshot.nativeEnded=ended;}
  const value={document:d,watch,player,video,targetId,route,native:n,visible:!n.hidden(d),ready,adActive:ad,seeking:n.seeking(video),paused:n.paused(video),position:n.position(video),rate:n.rate(video),ended,...(replay?{duration:n.duration(video),ended,
   mediaWaiting: Number.isInteger(readyState)&&readyState>=0&&readyState<2&&ended===false}:{})};
  return {state:ad||!ready?'WAIT':'READY',value};
 }catch{return {state:'UNKNOWN',reason};}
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
   if(v.revoked){return false;}
   if(data?.replayReady!==true||data.used!==true){return false;}
   if(v.r6Transport)return v.r6Transport.closed===false&&scope?.current()===true;
   if(data.channel?.closed!==false){return false;}
   if(scope?.channel()!==data.channel){return false;}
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
 function sameReferences(value,v){
   return ['document','watch','player','video','targetId'].every(k=>value[k]===v[k]);
 }
 function current(c){
   const v=candidates.get(c);
   if(v?.mode==='replay'&&!replayCurrent(v))return false;
   if(!v||!v.live){return false;}
   if(v.realm.document!==v.document){return false;}
   const s=observe(v.realm,v.route);
   if(s.state==='NONWATCH'){return false;}
   return ['READY','WAIT'].includes(s.state)&&sameReferences(s.value,v);
 }
function observation(c,channel,dispatch=false,interrupted){
 const v=candidates.get(c),receipt=dataReceipts.get(v?.result);
  if(!v?.live){return 'INVALID';}
  if((v.r6Transport??channel)?.closed!==false){return 'INVALID';}
  if(receipt?.channel!==channel){return 'INVALID';}
  if(v.realm.document!==v.document){return 'INVALID';}
 if(v.mode==='replay'&&!replayCurrent(v))return 'INVALID';
  const snapshot={gapProbe:true},s=observe(v.realm,v.route,snapshot);
 if(snapshot.target!==v.targetId){return 'INVALID';}
 if(s.state==='UNKNOWN'&&v.mode==='live'&&v.confirmed&&(
     s.reason==='WATCH_NOT_UNIQUE'&&snapshot.watch==='ZERO'||
     s.reason==='PLAYER_NOT_UNIQUE'&&snapshot.player==='ZERO'&&snapshot.watchRef===v.watch))return 'GAP';
 if(dispatch&&v.mode==='live'&&s.state==='READY'&&(s.value.paused||s.value.seeking)){
    if(!v.confirmed||v.revoked||!v.liveScope?.current()||!sameReferences(s.value,v))return 'INVALID';
    return interrupted?.(s.value)===true?'READY':'WAIT';
 }
 return ['READY','WAIT'].includes(s.state)&&sameReferences(s.value,v)
     ? (dispatch&&v.mode==='live'&&(s.value.paused||s.value.seeking||!s.value.visible&&
         (!Number.isFinite(s.value.rate)||s.value.rate<=0||!Number.isFinite(s.value.position)||s.value.position<0))?'WAIT':s.state) : 'INVALID';
}
function sample(c){const v=candidates.get(c);if(!v||!current(c))return null;const s=observe(v.realm,v.route,undefined,v.mode==='replay');if(!['READY','WAIT'].includes(s.state))return null;const values={...s.value,mode:v.mode};const facts=Object.fromEntries(Object.entries(values).filter(([k])=>!['native','route'].includes(k)).map(([k,value])=>[k,Object.freeze({state:'KNOWN',basis:k==='targetId'?'PAGE_OBSERVED':'ISOLATED_TOP_OBSERVATION',value})]));const x=Object.freeze({domain:v.mode==='replay'?'D_PRIVATE_REPLAY':'D_SECURE_UI_INDEPENDENT',facts:Object.freeze(facts)});samples.set(x,v.adapter);return x;}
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
      domain:'D_PRIVATE_LIVE_RETIREMENT',operationId:x.v.operationId,ended:x.v.liveScope?.ended,failed:x.v.liveScope?.failed,
      parkableLivePause,
      pauseCurrent:()=>replayReplacementReadiness(x.c,false,true)==='WAIT',
      isOriginalTransport:channel=>x.v.r6Transport
        ? x.v.r6Transport===channel&&x.v.closureCutover?.channel===channel&&x.v.closureCutover.peerClosed
        : dataReceipts.get(x.v.result)?.channel===channel,
      navigationChanged(){
       const channel=dataReceipts.get(x.v.result)?.channel;
       return !!x.v.owner&&(x.v.r6Transport?x.v.r6Transport.closed===false:channel?.closed===false&&x.v.liveScope?.channel()===channel)&&
        x.v.liveScope.liveNavigationChanged();
      }
    });
  const samples=new WeakSet();
  return Object.freeze({domain:'D_PRIVATE_REPLAY',operationId:x.v.operationId,ended:x.v.replayScope.ended,failed:x.v.replayScope.failed,
   isOriginalTransport:channel=>dataReceipts.get(x.v.result)?.channel===channel,
   navigationChanged:(crossWatchOnly=false)=>(x.v.r6Transport||x.v.replayScope.channel()===dataReceipts.get(x.v.result)?.channel)&&
     (crossWatchOnly?x.v.replayScope.liveNavigationChanged():x.v.replayScope.navigated()),
   readFacts(){const facts=ownerFacts(x.c,config.readPendingCount);samples.add(facts);return Object.freeze(facts);},
   validate(facts,owner){return x.v.owner===owner&&!!owner&&samples.has(facts)&&current(x.c);}});
 }
function ownerFacts(c,pending){
  const v=candidates.get(c),x=sample(c);if(!v||!x)throw Error('SOURCE_STALE');
  const f=Object.fromEntries(Object.entries(x.facts).map(([k,z])=>[k,z.value]));
  return {...f,lifecycle:v.epoch,revision:v.epoch,generation:v.epoch,currentTime:f.position,playbackRate:f.rate,owned:true,capability:v.mode==='live',
    clockCurrent:Number.isFinite(v.realm.performance.now()),schedulerPendingCount:pending()};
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
                const live=purpose==='R6_LIVE_READ_TRANSPORT';
                if(disabled||priorPort!==(cutover?.port??originalPort)||port===priorPort||
                   (live?(used!==pending?.expectedEpoch||pending?.port!==port||pending.expectedEpoch+1!==binding?.epoch):
                    (purpose!=='D26_CLOSE'||used||pending))||
                   !port||port===originalPort||binding?.epoch!==(cutover?.epoch??1)+1||!id(binding.id))return false;
                cutover={port,binding:binding.id,epoch:binding.epoch};
                if(live)pending=null;
                return true;
            },
            start({oldPort,newPort,expectedEpoch,expectedBinding,fenced}){
                const again=purpose==='D26_INITIAL_HANDOFF';if(again&&pending&&used===pending.expectedBinding&&expectedBinding!==used)pending=null;
                if(disabled||(purpose==="R6_LIVE_READ_TRANSPORT"?used===expectedEpoch:again?used===expectedBinding:used)||pending||oldPort!==(cutover?.port??originalPort)||purpose!=='D26_INITIAL_HANDOFF'&&expectedEpoch!==(cutover?.epoch??1)||cutover&&expectedBinding!==cutover.binding||!newPort||newPort===oldPort||!epoch(expectedEpoch)||!id(expectedBinding)||
                   typeof fenced!=='function'||fenced()!==true)return null;
                const attempt=nonce();
                pending={port:newPort,expectedEpoch,expectedBinding,attempt,fenced};
                return attempt;
            },
            async prove(port,challenge){
                const row=pending, bytes=transcript(challenge,purpose);
                if(disabled||!row||(purpose==="R6_LIVE_READ_TRANSPORT"?used===row.expectedEpoch:purpose==='D26_INITIAL_HANDOFF'?used===row.expectedBinding:used)||port!==row.port||!bytes||challenge.attempt!==row.attempt||
                   challenge.generation!==generation||challenge.expectedEpoch!==row.expectedEpoch||
                   challenge.expectedBinding!==row.expectedBinding||!sameRoute(challenge.route,route)||row.fenced()!==true)return null;
                used=purpose==='D26_INITIAL_HANDOFF'?row.expectedBinding:row.expectedEpoch;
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
// Parking only. Neither READ eligibility nor the replacement of a connection uses this predicate.
function parkableLivePause(f){
 return f?.paused===true&&(f.visible===true||f.visible===false)&&f.ready===true&&f.seeking===false&&
   f.adActive===false&&f.ended===false&&Number.isFinite(f.position)&&f.position>=0&&
   Number.isFinite(f.rate)&&f.rate>0;
}
function replayReplacementReadiness(candidate,allowBackground=false,checkPause=false,activeRead=false){
  const v=candidates.get(candidate);
  if(!v?.r6Signer)return 'INVALID';
  if(!v.live)return 'INVALID';
  if(v.revoked)return 'INVALID';
  if(!v.confirmed)return 'INVALID';
  if(v.realm.document!==v.document)return 'INVALID';
  if(v.mode==='live'){
    if(!v.liveScope?.current())return 'INVALID';
    const observed=observe(v.realm,v.route,undefined,true), f=observed.value;
    if(!['READY','WAIT'].includes(observed.state)||!sameReferences(f,v))return 'INVALID';
    if(f.seeking&&!activeRead)return 'INVALID';
    if(f.ended!==false)return 'INVALID';
    if(activeRead&&(f.seeking||f.paused))return observed.state==='READY'&&f.visible?'READY':'WAIT';
    if(checkPause)return observed.state==='READY'&&parkableLivePause(f)?'WAIT':'INVALID';
    return observed.state==='READY'&&(f.visible||allowBackground&&Number.isFinite(f.rate)&&f.rate>0)&&!f.paused?'READY':'WAIT';
  }
  if(v.mode!=='replay')return 'INVALID';
  if(!v.replayScope.current())return 'INVALID';
  const s=observe(v.realm,v.route,undefined,true),f=s.value;
  if(!['READY','WAIT'].includes(s.state)||!sameReferences(f,v))return 'INVALID';
  if(f.seeking)return 'INVALID';
  if(f.ended!==false)return 'INVALID';
  if(f.adActive||f.mediaWaiting)return 'WAIT';
  if(s.state!=='READY')return 'INVALID';
  if(!v.replayScope.validTiming(f))return 'INVALID';
 return f.visible&&!f.paused?'READY':'WAIT';
}
function replayReplacementCurrent(candidate){return replayReplacementReadiness(candidate)==='READY';}
async function replaceReadTransport(api,candidate,old,ownerPort,locallyFenced,signal){
 const v=candidates.get(candidate),prior=channelControls.get(old);
 const lifetime=ownerPort?.readLifetime(), owner=lifetime?.owner, suspension=lifetime?.phase;
 const current=()=>!signal.aborted&&old.closed===true&&v.owner===owner&&
   (v.mode==='live'?(suspension==='HIDDEN'||suspension==='LIVE_AD'||suspension==='LIVE_PAUSE'):suspension==='AD'||suspension==='HIDDEN')&&ownerPort.readLifetime().phase===suspension&&
   locallyFenced()&&replayReplacementCurrent(candidate);
 if(!owner||!prior||!v?.r6Binding||v.r6Attempted===old||
    (v.r6Transport ? v.mode!=='live'||v.r6Transport!==old||v.closureCutover?.channel!==old||
      !v.closureCutover.peerClosed||prior.bindings.get(v.operationId)!==v.closureCutover.binding
      : dataReceipts.get(v.result)?.channel!==old))
    return null;
 if(!current())return null;
 v.r6Attempted=old;
 const next=await connectDataChannel(api,v.document,true,signal);
 if(!next)return null;
 if(!current()||!exactRoute(next.route,v.route)){next?.close();return null;}
 const control=channelControls.get(next);
 const attempt=v.r6Signer.start({oldPort:prior.port,newPort:control.port,expectedEpoch:v.closureCutover?.binding.epoch??1,expectedBinding:v.closureCutover?.binding.id??v.r6Binding,fenced:current});
 if(!attempt){next.close();return null;}
 return new Promise(resolve=>{
  let offer=null,done=false,proofSent=false;
  const finish=accepted=>{
   if(done)return;
   done=true;removeWake();signal.removeEventListener('abort',lost);control.replacementPacket=null;
   if(!accepted){next.close();resolve(null);return;}
   if(!current()||next.closed){next.close();resolve(null);return;}
   const binding=Object.freeze({epoch:offer.expectedEpoch+1,id:offer.newBinding});
   control.bindings.set(v.operationId,binding);
   control.r7Acknowledged=binding;
   control.eligible.set(v.operationId,()=>v.mode==='live'?(v.r6Transport===next&&
     replayReplacementReadiness(candidate,false,false,true)==='READY'&&
     observation(candidate,dataReceipts.get(v.result)?.channel,true,ownerPort.interruptedRead)==='READY'?'live':null):replayEffectCurrent(candidate)?'replay':null);
   resolve(next);
  };
  const lost=()=>finish(false);
  const removeWake=next.onWake(event=>{if(event==='DISCONNECTED')lost();});
  signal.addEventListener('abort',lost,{once:true});
  control.replacementPacket=async packet=>{
   if(done||!current()){finish(false);return;}
   if(packet.kind==='D_R6_CHALLENGE'){
    if(offer)return;
    if(Reflect.ownKeys(packet).length!==2){finish(false);return;}
    offer=packet.offer;
    try{
     const signature=await v.r6Signer.prove(control.port,offer);
     if(done){finish(false);return;}
     if(!signature){finish(false);return;}
     if(!current()){finish(false);return;}
     proofSent=true;
     if(!control.post({kind:'D_R6_PROOF',attempt,signature}))finish(false);
    }catch{finish(false);}
    return;
   }
   const echoed=packet.offer;
   const accepted=!!proofSent&&Reflect.ownKeys(packet).length===3&&packet.accepted===true&&!!echoed&&Reflect.ownKeys(echoed).length===9&&
    !!echoed.route&&Reflect.ownKeys(echoed.route).length===3&&exactRoute(offer.route,echoed.route)&&
    ['version','purpose','generation','expectedEpoch','expectedBinding','incarnation','newBinding','attempt']
     .every(key=>Object.hasOwn(echoed,key)&&offer[key]===echoed[key]);
   finish(accepted);
  };
  if(!control.post({kind:'D_R6_START',generation:v.operationId,attempt}))finish(false);
 });
}
function activateReplacement(candidate,channel){
 const v=candidates.get(candidate);
 if(!v?.r6Attempted||v.r6Attempted!==(v.r6Transport??dataReceipts.get(v.result)?.channel)||channel?.closed!==false||!replayReplacementCurrent(candidate)||
    !channelControls.get(channel)?.bindings.has(v.operationId))return false;
 const next=channelControls.get(channel), origin=channelControls.get(v.r6Attempted);
 const binding=next.bindings.get(v.operationId);
 const cutover=next.r7Acknowledged===binding&&v.closureSigner?.bindActivatedReplacement(origin?.port,next.port,binding);
 if(v.mode==='live'&&(!cutover||!v.r6Signer.bindActivatedReplacement(origin?.port,next.port,binding)))return false;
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
    origin!==channel||channel?.closed!==false||proof?.kind!=='FULL_LOCAL_RETIREMENT'||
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
  return exactTransport()&&value.live===false&&!value.confirmed&&proof?.kind==='FULL_LOCAL_RETIREMENT'&&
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
     holdInitial(value,channel,offer);
    }
    finish(accepted);
   }
  };
  if(!next.post({kind:'D_D26_START',generation:value.operationId,attempt}))finish(false);
 });
}
// Tells the Worker, over a connection of now, that a completely retired generation has nothing on its way in this page.
// RELEASED: one of its READs has an unknown end, and the place it held is given back after a quarantine. CLEAR: none has.
function reportEnded(candidate,coordinator,receipt,channel,realm){
 const value=candidates.get(candidate),proof=coordinator?.recognize(receipt),next=channelControls.get(channel);
 if(!value||value.live!==false||value.confirmed||proof?.kind!=='FULL_LOCAL_RETIREMENT'||proof.identity!==coordinator.identity||
    proof.identity.owner!==value.owner||proof.identity.document!==value.document||realm.document!==value.document||
    !next||channel.closed||!exactRoute(channel.route,value.route)||next.endedPacket)return Promise.resolve(null);
 const last=value.r6Transport??dataReceipts.get(value.result)?.channel,binding=channelControls.get(last)?.bindings.get(value.operationId);
 if(!binding)return Promise.resolve('CLEAR');
 return new Promise(resolve=>{
  let done=false,timer,removeWake;
  const finish=status=>{if(done)return;done=true;if(timer!==undefined)realm.clearTimeout(timer);removeWake?.();next.endedPacket=null;resolve(status);};
  try{timer=realm.setTimeout(()=>finish(null),5000);}catch{finish(null);return;}
  removeWake=channel.onWake(kind=>{if(kind==='DISCONNECTED')finish(null);});
  next.endedPacket=packet=>{if(packet.generation===value.operationId)finish(['RELEASED','CLEAR'].includes(packet.status)?packet.status:'DENIED');};
  const asked=[last,dataReceipts.get(value.result)?.channel].map(c=>channelControls.get(c)?.waits.get(value.operationId)??0),delay=Math.max(...asked)||undefined;
  if(!next.post({kind:'D_READ_ENDED',generation:value.operationId,epoch:binding.epoch,binding:binding.id,...(delay===undefined?{}:{delay})}))finish(null);
 });
}
function holdInitial(value,channel,offer){
 const row={channel,offer,peerClosed:false,started:false,spent:false};
 value.initialHandoff=row;
 channel.onWake(kind=>{if(kind==='DISCONNECTED')row.peerClosed=true;});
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
    done=true;remove();next.closurePacket=null;
    // What was given can be given on, as long as nothing was reserved under it. Anything but a clear yes ends it.
    if(accepted)holdInitial(value,channel,offer);else value.handoffSigner.disable();
    complete(accepted);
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
// The connection this owner reads with is gone.
function transportLost(c){const v=candidates.get(c);return (v?.r6Transport??dataReceipts.get(v?.result)?.channel)?.closed===true;}
function closeRetiredRead(c){const v=candidates.get(c);if(v?.live===false)v.r6Transport?.close();}
function bindOwner(c,owner){const v=candidates.get(c);if(!v||v.owner)return false;v.owner=owner;return true;}
function classifyEnvelope(result) {
    if (result.status==='OK') return {kind:'VALID_DATA',result};
    if (result.stage==='MAIN' && result.code==='SOURCE_NOT_READY') return {kind:'WAIT_SOURCE'};
    if (result.stage==='MAIN' && result.code==='BROADCAST_WAITING') return {kind:'WAIT_BROADCAST'};
    if (result.code==='INJECTION_FAILED') return {kind:'TRANSPORT_UNKNOWN'};
    if (result.code==='INVALID_SOURCE') return {kind:'POLICY_DENIED',invalidSource:true};
    return {kind:'POLICY_DENIED'};
}
function dataReceiptTime(channel,result,operation,route){
 const receipt=dataReceipts.get(result);
 return channel&&!channel.closed&&receipt?.channel===channel&&receipt.operationId===operation&&
    ['tabId','frameId','documentId'].every(key=>receipt.route[key]===route[key])&&
    (result.mode!=='replay'||receipt.replayReady===true&&receipt.used!==true)&&
    Number.isFinite(receipt.receivedAt)&&receipt.receivedAt>=0 ? receipt.receivedAt : null;
}
function connectDataChannel(api,document,readOnly=false,openSignal,explain){
 if(openSignal?.aborted)return Promise.resolve(null);
 if(!readOnly&&contentChannels.has(document))return contentChannels.get(document);
 let promise;
 const remove=()=>{if(contentChannels.get(document)===promise)contentChannels.delete(document);};
 promise=new Promise(resolve=>{
  let port;try{port=api.runtime.connect({name:readOnly?'lf-d-secure-r6-read-v1':'lf-d-secure-data-v1'});}catch(error){resolve(null);return;}
  const pending=new Map(),used=new Set(),accounts=new Map(),wakeListeners=new Set(),admissions=new Map(),enrollments=new Map();const eligible=new Map(),bindings=new Map(),waits=new Map();let route=null,closed=false,accountSequence=0,channel;
  function finishClose(peer){
   if(closed)return false;
   closed=true;
   eligible.clear();
   openSignal?.removeEventListener('abort',closeLocal);
   if(!peer)remove();
   const admissionWaiters=[...admissions.values()],enrollmentWaiters=[...enrollments.values()];
   const listeners=[...wakeListeners];
   admissions.clear();enrollments.clear();wakeListeners.clear();
   for(const row of admissionWaiters)row.ack(false);
   for(const row of enrollmentWaiters)row.finish(null);
   // Only an actual peer event can enter the disconnect path.
   // Preserve its wake before local accounting and DATA waiters are settled.
   if(peer){
    remove();
    for(const f of listeners)try{f('DISCONNECTED');}catch{}
   }
   const accountWaiters=[...accounts.values()],dataWaiters=[...pending.values()];
   accounts.clear();pending.clear();
   for(const resolveAccount of accountWaiters)resolveAccount('UNKNOWN_DENY');
   for(const {done} of dataWaiters)done({kind:'TRANSPORT_UNKNOWN'});
   if(!route)resolve(null);
   return true;
  }
  function closeLocal(){
   if(!finishClose(false))return;
   try{port.disconnect();}catch{}
  }
  // The browser closed this connection while it kept the page in memory, and tells only the Worker.
  function closedWhileKept(){
   if(!finishClose(true))return;
   try{port.disconnect();}catch{}
  }
  // The browser does not tell a page that it had frozen about a connection that ended meanwhile. A word without a meaning to the Worker
  // finds it out: it can not be sent on an ended connection. On one that is there nothing happens.
  function endedWhileFrozen(){
   if(closed)return;
   try{port.postMessage({kind:'D_DATA_CANCEL',operationId:'0'.repeat(32)});}catch{finishClose(true);}
  }
  function account(binding,generation,action,operation,delay,signal,retainTerminal=false,onSent,predecessor,episode,localOnly,derived,background,failure){if(!binding)return Promise.resolve('UNKNOWN_DENY');const starts=action==='CLAIM'||action==='BEGIN',mode=starts?eligible.get(generation)?.():null;if(closed||!route||starts&&!mode)return Promise.resolve('UNKNOWN_DENY');return new Promise(resolve=>{
   const requestId=++accountSequence;
   const stopped=()=>done('UNKNOWN_DENY');
   function done(status){
    accounts.delete(requestId);
    signal?.removeEventListener('abort',stopped);
    resolve(status==='CLOSED_NO_EMISSION'&&action!=='BEGIN'?'UNKNOWN_DENY':status);
   }
   if(signal?.aborted){done('UNKNOWN_DENY');return;}
   signal?.addEventListener('abort',stopped,{once:true});
   accounts.set(requestId,done);try{port.postMessage({kind:'D_ACCOUNT',requestId,generation,action,operation,epoch:binding.epoch,binding:binding.id,...(starts?{mode}:{}),...(background?{background:true}:{}),...(action==='FAIL'?{delay,failure}:action==='SETTLE'?{delay,...(localOnly?{localOnly:true}:{}),...(derived?{derived:true}:{}),...(retainTerminal?{retainTerminal:true}:{})}:action==='CLAIM'&&predecessor!==undefined?{predecessor,...(episode===undefined?{}:{episode})}:{})});
   onSent?.();}catch{accounts.delete(requestId);done('UNKNOWN_DENY');}});}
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
   if(packet?.kind==='D_NOTE'){if(route)try{explain?.(packet.word);}catch{}return;}
   if(packet?.kind==='D_BUDGET_WAKE'){if(route)for(const f of wakeListeners)try{f(packet.budget);}catch{}return;}
   if(readOnly&&route&&(packet?.kind==='D_R6_CHALLENGE'||packet?.kind==='D_R6_COMMIT')){
    channelControls.get(channel)?.replacementPacket?.(packet);
    return;
   }
   if(route&&['D_D26_CHALLENGE','D_D26_COMMIT','D_D26_HANDOFF_CHALLENGE','D_D26_HANDOFF_COMMIT'].includes(packet?.kind)){
    channelControls.get(channel)?.closurePacket?.(packet);return;
   }
   if(packet?.kind==='D_READ_ENDED_ACK'){channelControls.get(channel)?.endedPacket?.(packet);return;}
   if(packet?.kind==='D_R6_ENROLL_ACK'){
    const entry=enrollments.get(packet.generation);
    if(entry&&Reflect.ownKeys(packet).length===5&&packet.route&&Reflect.ownKeys(packet.route).length===3&&
       ['tabId','frameId','documentId'].every(k=>route?.[k]===packet.route[k])&&packet.policy===entry.policy){
     const binding=packet.binding;
     const checked=typeof binding==='string'&&/^[a-f0-9]{32}$/.test(binding)?binding:null;
     entry.finish(checked);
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
   if(!route){if(packet?.kind!=='D_ROUTE')return;const c=validateEnvelope({version:1,operationId:'0'.repeat(32),route:packet.route,result:{status:'ERROR',stage:'COORDINATOR',code:'PERMIT_DENIED'}});if(!c.valid||c.value.route.frameId!==0){closeLocal();return;}route=Object.freeze(c.value.route);
    channel=Object.freeze({route,get closed(){return closed;},close:closeLocal,closedWhileKept,endedWhileFrozen,onWake(f){if(closed||typeof f!=='function')return ()=>{};wakeListeners.add(f);return ()=>wakeListeners.delete(f);},bound(generation){
      let original=null;
      const capture=()=>original??=(bindings.get(generation)??null);
      const issue=(...args)=>account(capture(),...args);
      return Object.freeze({claim:({key,predecessor,episode,background})=>background?account(capture(),generation,'CLAIM',key,undefined,undefined,false,undefined,undefined,undefined,false,false,true):issue(generation,'CLAIM',key,undefined,undefined,false,undefined,predecessor,episode),settle:({key,delay,retainTerminal,localOnly,derived})=>derived?account(capture(),generation,'SETTLE',key,delay,undefined,retainTerminal,undefined,undefined,undefined,false,true):localOnly?account(capture(),generation,'SETTLE',key,delay,undefined,false,undefined,undefined,undefined,true):issue(generation,'SETTLE',key,delay,undefined,retainTerminal===true),
      settleWithReadback:({key,delay,permit,signal})=>settleWithReadback(capture(),generation,key,delay,permit,signal),
      closeExcludedFetch:key=>issue(generation,'EXCLUDED_FETCH',key),
      markInvocation(operation){
       const binding=capture();if(closed||!binding)throw Error('READ_PORT_CLOSED');
       port.postMessage({kind:'D_ACCOUNT',requestId:++accountSequence,generation,operation,action:'INVOCATION',epoch:binding.epoch,binding:binding.id});
      },beforeDispatch:({key,onSent})=>issue(generation,'BEGIN',key,undefined,undefined,false,onSent),noEmission:({key})=>issue(generation,'NO_EMISSION',key),fail:({key,delay,failure})=>account(capture(),generation,'FAIL',key,delay,undefined,false,undefined,undefined,undefined,false,false,false,failure),unknown:key=>issue(generation,'UNKNOWN',key),noteWait(delay){waits.set(generation,Math.max(delay,waits.get(generation)??0));},ended(){
       // The browser closes the port of a page that it takes into memory before it delivers a last word there. A message of its own arrives.
       const binding=capture(),delay=waits.get(generation);
       if(binding)try{void Promise.resolve(api.runtime.sendMessage({kind:'D_PAGE_KEPT',generation,epoch:binding.epoch,binding:binding.id,...(delay===undefined?{}:{delay})})).catch(()=>{});}catch{}
      }});},cancelData(operationId){if(!closed)try{port.postMessage({kind:'D_DATA_CANCEL',operationId});}catch{}},request(operationId,scope,sourceId,predecessorId,transitionFrom,discovery,postOwner,expectedAck,cleanFrom,waitedFrom,leftover){ if(closed||used.has(operationId)){return Promise.resolve({kind:closed?'TRANSPORT_UNKNOWN':'POLICY_DENIED'});}used.add(operationId);return new Promise(done=>{pending.set(operationId,{done,scope,predecessorId,expectedAck:expectedAck===true,discovery:discovery===true&&operationId===sourceId,postOwner:!!postOwner&&operationId===sourceId});try{port.postMessage({kind:'D_DATA',operationId,sourceId,targetId:scope.targetId,...(predecessorId===undefined?{}:{predecessorId}),...(transitionFrom===undefined?{}:{transitionFrom}),...(discovery===true?{discovery:true}:{}),...(postOwner?{postOwner}:{}),...(cleanFrom?{cleanFrom}:{}),...(waitedFrom?{waitedFrom}:{}),...(leftover===true?{leftover:true}:{})});}catch{pending.delete(operationId);done({kind:'TRANSPORT_UNKNOWN'});}});}});
    channelControls.set(channel,{port,eligible,admissions,enrollments,bindings,waits,post(packet){if(closed)return false;try{port.postMessage(packet);return true;}catch{return false;}}});
    openSignal?.removeEventListener('abort',closeLocal);resolve(channel);return;
   }
   if(packet?.kind==='D_DATA_WAIT'){
    const entry=pending.get(packet.operationId);
    if(!entry||!['tabId','frameId','documentId'].every(k=>route[k]===packet.route?.[k])||
       !['DATA_SLOT_BUSY','DATA_CADENCE_WAIT','DATA_HOLD_WAIT'].includes(packet.reason))return;
    pending.delete(packet.operationId);used.delete(packet.operationId);
    entry.done({kind:'WAIT_DATA_BUDGET',...(packet.reason==='DATA_HOLD_WAIT'?{hold:true}:{})});return;
   }
   if(packet?.kind!=='D_RESULT')return;
   const entry=pending.get(packet.operationId);if(!entry){return;}
   const {done,scope}=entry;pending.delete(packet.operationId);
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
    done({kind:'PREDECESSOR_TARGET_LAG'});return;
   }
   const c=validateEnvelope({version:1,operationId:packet.operationId,route:packet.route,result:packet.result});
   if(!c.valid||!['tabId','frameId','documentId'].every(k=>route[k]===c.value.route[k])||c.value.result.status!=='OK'){const why=packet.result===null?'RESULT_NULL':!c.valid?'RESULT_SCHEMA_INVALID':!['tabId','frameId','documentId'].every(k=>route[k]===c.value.route[k])?'RESULT_ROUTE_MISMATCH':c.value.result.code;
    done(packet.result===null ? {kind:'TRANSPORT_UNKNOWN'} :
      !c.valid||why==='RESULT_ROUTE_MISMATCH' ? {kind:'POLICY_DENIED'} : classifyEnvelope(c.value.result));
    return;}
   const admissionAck=packet.admissionAck===true;
   const replayReady=c.value.result.mode==='replay'&&packet.replayReady===true&&
     admissionAck===entry.expectedAck&&Reflect.ownKeys(packet).length===(admissionAck?6:5)&&c.value.result.targetId===scope.targetId;
    if((entry.expectedAck||admissionAck||c.value.result.mode==='replay')&&!replayReady){done({kind:'POLICY_DENIED'});return;}
    let receivedAt;
   try { receivedAt=globalThis.performance.now(); } catch {}
   const result=Object.freeze(c.value.result);
   dataReceipts.set(result,{operationId:packet.operationId,route,channel,receivedAt,replayReady,admissionAck});done(classifyEnvelope(result));
  });
  if(openSignal?.aborted)closeLocal();
  else openSignal?.addEventListener('abort',closeLocal,{once:true});
 });if(!readOnly)contentChannels.set(document,promise);
 void promise.then(value=>{if(!value||value.closed)remove();},remove);return promise;
}
module.exports=Object.freeze({observe, observeTarget, admit, needsAdmissionAck, waitAdmission, admissionAckCurrent, admissionBootstrapAllowed, discardAcceptedAdmission, prepareTransport, replaceReadTransport, replayReplacementCurrent, replayReplacementReadiness, activateReplacement, confirmAdmission, revokeAdmission, abandonUnclaimed, current, inspect, mint, consume, ownerFacts, recognizeSample, envelope, retire, closeRetiredRead, transportLost, bindOwner, noteLivePeerClose, livePeerClosed, connectDataChannel, dataReceiptTime, observation, replayEffectCurrent, liveEnd, sealRetiredAcquisition, reportEnded, canHandoffInitial, consumeLocalInitial, handoffInitial, replayEndedContext, rotateRetiredAcquisitionPort});
