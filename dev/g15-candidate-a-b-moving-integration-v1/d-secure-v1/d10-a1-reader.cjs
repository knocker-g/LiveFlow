'use strict';
const {createReader: lifecycle} = require('./d9r-source-lifecycle-reader.cjs');
const {createReader: workerBase} = require('./d9r-plus-reader.cjs');

function createReader(options = {}, worker = false) {
    if (!options.d10a1 || !options.b1 || !options.b1r || !options.b2 || !options.diagnostics)
        throw Error('D10-A1 requires the qualified isolated B1-R profile');
    const reader = (worker ? workerBase : lifecycle)(options);
    function edit(name, patches) {
        const id = 'src/' + name + '.js';
        let source = reader.read(id).replaceAll('\r\n', '\n');
        for (const [before, after] of patches) {
            if (source.split(before).length !== 2) throw Error('D10-A1 composition anchor: ' + name + ': ' + before);
            source = source.replace(before, () => after);
        }
        reader.virtual[id] = source;
    }
    const workerPatches = [
        ["answer.targetId===targetId&&answer.mode==='live';", "answer.targetId===targetId&&(answer.mode==='live'||answer.mode==='replay'&&sourceId===operationId);"],
        ["request.mode==='live'&&request.mode===record.mode", "['live','replay'].includes(request.mode)&&request.mode===record.mode"],
        ["'operation','action','delay'].includes(k)", "'operation','action','delay','mode'].includes(k)"],
        ["!generation.revoked&&offered===request.generation", "!generation.revoked&&offered===request.generation&&request.mode===generation.mode"],
        ["previous===lastAdmitted&&previous.admitted&&", "previous===lastAdmitted&&previous.admitted&&previous.mode==='live'&&"],
        ["    reply(result);", `    if(outcome?.qualified===true&&result?.mode==='replay'){
     port.postMessage({kind:'D_RESULT',operationId,route,result,replayReady:true});
    }else reply(result);`]
    ];
    if (worker) {
        edit('dev-b-authority', workerPatches);
        return reader;
    }
    edit('native-facts', [
        ['function captureNativeAccess(realm) {', 'function captureNativeAccess(realm, replay = false) {'],
        ["rate: get('HTMLMediaElement', 'playbackRate')", "rate: get('HTMLMediaElement', 'playbackRate'),\n        ...(replay ? {duration: get('HTMLMediaElement', 'duration')} : {})"]
    ]);
    edit('dev-b-authority', [...workerPatches,
        ['function observe(realm,route,snapshot){', 'function observe(realm,route,snapshot,replay=false){'],
        ['const n=captureNativeAccess(realm),d=realm.document', 'const n=captureNativeAccess(realm,replay),d=realm.document'],
        ["const ad=n.hasClass(player,'ad-showing')||n.hasClass(player,'ad-interrupting'),ready=n.readyState(video)>=2&&!n.ended(video);",
            "const ad=n.hasClass(player,'ad-showing')||n.hasClass(player,'ad-interrupting'),readyState=n.readyState(video);\n  const ended=replay||readyState>=2?n.ended(video):undefined,ready=readyState>=2&&!ended;"],
        ['position:n.position(video),rate:n.rate(video)};', 'position:n.position(video),rate:n.rate(video),...(replay?{duration:n.duration(video),ended}:{})};'],
        ['previous=null,coordinator=null,receipt=null}){', 'previous=null,coordinator=null,receipt=null,replayScope}){'],
        ["const s=observe(realm,route);if(s.state!=='READY'||result?.status!=='OK'||result.targetId!==s.value.targetId||result.mode!=='live')return null;",
            `const replay=result?.mode==='replay';
  if(replay&&(data.replayReady!==true||data.used||data.channel?.closed!==false||replayScope?.channel()!==data.channel||
     !replayScope.current()))return null;
  const s=observe(realm,route,undefined,replay);
  if(s.state!=='READY'||result?.status!=='OK'||result.targetId!==s.value.targetId||!['live','replay'].includes(result.mode)||
     replay&&(!replayScope.validTiming(s.value)||!['document','watch','player','video','targetId'].every(k=>s.value[k]===replayScope.identity[k])))return null;
  if(replay)data.used=true;`],
        ['live:true,owner:null,claimed:false};', 'live:true,owner:null,claimed:false,mode:result.mode,replayScope:replay?replayScope:null};'],
        ['function current(c){const v=candidates.get(c);', `function replayCurrent(v){
  const data=dataReceipts.get(v.result),scope=v.replayScope;
  return !v.revoked&&data?.replayReady===true&&data.used===true&&data.channel?.closed===false&&scope?.channel()===data.channel&&scope.current();
 }
 function current(c){const v=candidates.get(c);if(v?.mode==='replay'&&!replayCurrent(v))return false;`],
        ['function recognizeSample(adapter,x){', `function replayEffectCurrent(candidate){
  const v=candidates.get(candidate),sampled=sample(candidate);
  if(v?.mode!=='replay'||!v.confirmed||!sampled)return false;
  const f=Object.fromEntries(Object.entries(sampled.facts).map(([k,z])=>[k,z.value]));
  return f.visible===true&&f.ready===true&&f.paused===false&&f.seeking===false&&f.adActive===false&&
   v.replayScope.validTiming(f);
 }
 function recognizeSample(adapter,x){`],
        ['const s=observe(v.realm,v.route);if(![\'READY\',\'WAIT\'].includes(s.state))return null;const values={...s.value,mode:\'live\'};',
            "const s=observe(v.realm,v.route,undefined,v.mode==='replay');if(!['READY','WAIT'].includes(s.state))return null;const values={...s.value,mode:v.mode};"],
        ["domain:'D_SECURE_UI_INDEPENDENT',facts:", "domain:v.mode==='replay'?'D_PRIVATE_REPLAY':'D_SECURE_UI_INDEPENDENT',facts:"],
        ["targetId:v.targetId,mode:'live',operationId:", "targetId:v.targetId,mode:v.mode,operationId:"],
        ["return current(x.c)&&config.document===x.v.document&&!config.nativeFacts&&['tabId','frameId','documentId'].every(k=>config.route?.[k]===x.v.route[k]);}",
            `if(!current(x.c)||config.document!==x.v.document||config.nativeFacts||
     !['tabId','frameId','documentId'].every(k=>config.route?.[k]===x.v.route[k]))return false;
  if(x.v.mode==='live')return true;
  const samples=new WeakSet();
  return Object.freeze({domain:'D_PRIVATE_REPLAY',
   readFacts(){const facts=ownerFacts(x.c,config.readPendingCount);samples.add(facts);return Object.freeze(facts);},
   validate(facts,owner){return x.v.owner===owner&&!!owner&&samples.has(facts)&&current(x.c);}});
 }`],
        ["const snapshot={gapProbe:true},s=observe(v.realm,v.route,snapshot);", "if(v.mode==='replay'&&!replayCurrent(v))return 'INVALID';\n  const snapshot={gapProbe:true},s=observe(v.realm,v.route,snapshot);"],
        ["s.state==='UNKNOWN'&&v.confirmed&&(", "s.state==='UNKNOWN'&&v.mode==='live'&&v.confirmed&&("],
        ['owned:true,capability:true,clockCurrent:', "owned:true,capability:v.mode==='live',clockCurrent:"],
        ['origin?.channel!==channel || !current(candidate)', `origin?.channel!==channel ||
         value.mode==='replay'&&(lifetime.binding?.mode!==value.mode||lifetime.binding.targetId!==value.targetId||
         lifetime.binding.generation!==value.epoch)||!current(candidate)`],
        ['value.confirmed=false;', "value.confirmed=false;if(value.mode==='replay')value.revoked=true;"],
        ['()=>current(candidate));', "()=>current(candidate)?value.mode:null);"],
        ["function account(generation,action,operation,delay){if(closed||!route||((action==='CLAIM'||action==='BEGIN')&&eligible.get(generation)?.()!==true))",
            "function account(generation,action,operation,delay){const starts=action==='CLAIM'||action==='BEGIN',mode=starts?eligible.get(generation)?.():null;if(closed||!route||starts&&!mode)"],
        ["generation,action,operation,...(action==='SETTLE'", "generation,action,operation,...(starts?{mode}:{}),...(action==='SETTLE'"],
        ['   let receivedAt;', `   const replayReady=c.value.result.mode==='replay'&&packet.replayReady===true&&
     Reflect.ownKeys(packet).length===5&&c.value.result.targetId===scope.targetId;
    if(c.value.result.mode==='replay'&&!replayReady){done({kind:'POLICY_DENIED'});return;}
    let receivedAt;`],
        ['{operationId:packet.operationId,route,channel,receivedAt}', '{operationId:packet.operationId,route,channel,receivedAt,replayReady}'],
        ['dataReceiptTime,observation});', 'dataReceiptTime,observation,replayEffectCurrent});']
    ]);
    edit('dev-d-reconcile', [
        ["holdData(candidateAttempt,outcome.result,operationId,active)", "outcome.result?.mode==='live'&&holdData(candidateAttempt,outcome.result,operationId,active)"],
        ["result?.mode==='live'});", "['live','replay'].includes(result?.mode)});"],
        ['previous:active,coordinator,receipt});', `previous:active,coordinator,receipt,replayScope:Object.freeze({
    identity,channel:()=>dataChannel.connection(),current:()=>!disposed&&navigation.sample(authority.observeTarget(realm))===navigationState,
    validTiming:f=>Number.isFinite(f.duration)&&f.duration>0&&core.validatePlayerSeekOffset(f.position,f.duration)!==null&&
     Number.isFinite(f.rate)&&f.rate>0&&f.ended===false
   })});`],
        ['activeBinding={operationId,targetId:identity.targetId,connection:dataChannel.connection()}', 'activeBinding={operationId,targetId:identity.targetId,connection:dataChannel.connection(),mode:result.mode}'],
        ['activeBinding?.connection===connection&&activeBinding.targetId!==identity.targetId', "activeBinding?.connection===connection&&activeBinding.mode==='live'&&activeBinding.targetId!==identity.targetId"]
    ]);
    edit('dev-d-client', [
        ["record.bridge?.allowDRead()===true;", "record.bridge?.allowDRead()===true&&\n    (info.mode!=='replay'||authority.replayEffectCurrent(candidate));"],
        ['const transport=accounting.transport({epoch:key,current:currentForRead', 'const transport=accounting.transport({epoch:key,mode:info.mode,current:currentForRead']
    ]);
    edit('dev-d-accounting', [
        ['transport({epoch,current,eligible=()=>true,send})', 'transport({epoch,mode:admittedMode,current,eligible=()=>true,send})'],
        ["  let body;", `  if(url!==(admittedMode==='replay'?'/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false':
    admittedMode==='live'?'/youtubei/v1/live_chat/get_live_chat?prettyPrint=false':null)){
    report('BODY_GUARD','DENIED_POLICY','FIXED_READ_ONLY');throw Error('FIXED_READ_ONLY');
   }
   const {startReplayTimeout,...dispatchRequest}=init;
   if(admittedMode==='replay'&&typeof startReplayTimeout!=='function')throw Error('REPLAY_DISPATCH_UNQUALIFIED');
   let body;`],
        ['const dispatchInit={...init,body:encoded.encodedBody}', 'const dispatchInit={...dispatchRequest,body:encoded.encodedBody}'],
        ['try{response=await monitor.send(', "try{if(admittedMode==='replay')startReplayTimeout();response=await monitor.send("],
        ['const settled=await store.settle({key', "if(admittedMode==='replay'&&!current())throw Error('D_SOURCE_EFFECT_DENIED');const settled=await store.settle({key"]
    ]);
    edit('acquisition-owner', [
        ["    if (require('./dev-b-authority.js').consume(ticket, config) !== true) return null;\n    return constructAcquisitionEpoch({...config,sourceProfile:",
            `    const association = require('./dev-b-authority.js').consume(ticket, config);
    if (!association) return null;
    const privateReplay = association.domain==='D_PRIVATE_REPLAY'?association:null;
    return constructAcquisitionEpoch({...config, privateReplay,
        ...(privateReplay?{readFacts:privateReplay.readFacts}:{}),sourceProfile:`],
        ['dReport = null, dObservation })', 'dReport = null, dObservation, privateReplay = null })'],
        ["        if (initial.mode === 'replay' && (!control", `        if (sourceProfile==='D_DEV'&&initial.mode==='replay'&&
            (privateReplay?.domain!=='D_PRIVATE_REPLAY'||typeof privateReplay.validate!=='function'||
             !Number.isFinite(initial.duration)||initial.duration<=0||
             core.validatePlayerSeekOffset?.(initial.currentTime,initial.duration)==null||
             !Number.isFinite(initial.playbackRate)||initial.playbackRate<=0||initial.ended!==false)) return null;
        if (initial.mode === 'replay' && (!control`],
        ["if(sourceProfile==='D_DEV'&&dObservation){", "if(sourceProfile==='D_DEV'&&!privateReplay&&dObservation){"],
        ["f.owned !== true || f.capability !== true ||", "f.owned !== true || (!privateReplay && f.capability !== true) ||"],
        ["f.owned === true && f.capability === true && f.clockCurrent === true && associationCurrent(f) &&",
            "f.owned === true && (privateReplay ? eligible(f)&&!f.paused&&!f.ended : f.capability === true) &&\n                        f.clockCurrent === true && associationCurrent(f) &&"],
        ['    function associationCurrent(f) {\n        if (!nativeFacts) return true;', `    function associationCurrent(f) {
        if (sourceProfile==='D_DEV'&&binding.mode==='replay') return privateReplay?.validate(f,originOwner)===true;
        if (!nativeFacts) return true;`],
        ['if (replay && nativeFacts && f && !replay.observe(f))', 'if (replay && (nativeFacts || privateReplay) && f && !replay.observe(f))'],
        ['        function observe(f) {\n            if (!nativeFacts) return true;',
            '        function observe(f) {\n            if (!nativeFacts && !privateReplay) return true;'],
        ['        function capability(path, f) {\n            if (!f || !associationCurrent(f)) return false;',
            `        function capability(path, f) {
            if (!f || !associationCurrent(f)) return false;
            if (privateReplay) {
                const timing = Number.isFinite(f.duration) && f.duration > 0 &&
                    core.validatePlayerSeekOffset(f.currentTime,f.duration)!==null &&
                    Number.isFinite(f.playbackRate) && f.playbackRate>0 && typeof f.ended==='boolean';
                const snapshot = control.createCapabilitySnapshot({binding:b,evidenceEpoch:b.revision,capabilities:{
                    bootstrapRead: typeof core.buildLiveChatReadRequest==='function'?'SUPPORTED':'UNKNOWN',
                    sequentialRead: typeof core.classifySequentialContinuationProgress==='function' &&
                        typeof core.extractReplayContinuationInfo==='function'?'SUPPORTED':'UNKNOWN',
                    reanchorRead: timing && replaySeekEvidence?'SUPPORTED':'UNKNOWN',
                    targetIdentity: f.targetId===binding.targetId?'SUPPORTED':'UNKNOWN',
                    mainContentOwnership: f.owned===true?'SUPPORTED':'UNKNOWN',
                    playerTiming: timing?'SUPPORTED':'UNKNOWN',
                    replayMessages: typeof core.validateReplayChatReadResponse==='function' &&
                        typeof core.extractReplayChatMessagesFromResponse==='function'?'SUPPORTED':'UNKNOWN'
                }}).snapshot;
                return control.canUseCapabilityPath(path,snapshot,b).allowed;
            }`],
        ["        let pendingOrigins = [];", "        let pendingOrigins = [], replaySeekEvidence = false;"],
        ["                if (token) {\n                    if (!currentFlight(ticket)) return;",
            "                if (token) {\n                    if (!currentFlight(ticket)) return;\n                    if (privateReplay) replaySeekEvidence = true;"],
        ["if (nativeFacts && state.phase === 'READING'", "if ((nativeFacts || privateReplay) && state.phase === 'READING'"],
        ["if (offset !== null) body.currentPlayerState", "if (!body) { terminal('INVALID_REQUEST'); return; }\n                if (offset !== null) body.currentPlayerState"],
        ["                timeout = timers.setTimeout(() => { if (flight === ticket) terminal('REPLAY_TIMEOUT'); }, 15000);",
            `                const startTimeout=()=>{timeout=timers.setTimeout(()=>{
                    if (flight===ticket) terminal('REPLAY_TIMEOUT');
                },15000);};
                if (!privateReplay) startTimeout();`],
        ["'Content-Type': 'application/json' }, body: JSON.stringify(body),", `'Content-Type': 'application/json' }, body: privateReplay ? body : JSON.stringify(body),
                    ...(privateReplay?{startReplayTimeout(){
                        if (timeout!==null||!currentFlight(ticket,type)) throw Error('D_SOURCE_EFFECT_DENIED');
                        startTimeout();
                    }}:{}),`],
        ["                if (!currentFlight(ticket)) return;\n                if (!core.isSuccessfulHttpStatus(response.status))",
            `                if (!currentFlight(ticket)) {
                    if (privateReplay && core.isSuccessfulHttpStatus(response.status)) {
                        const discarded=readExit.producers.BODY_PARSE.begin(readRoot);
                        if (!discarded) readExit.fault();
                        try { await response.json(); }
                        finally { if (discarded) readExit.producers.BODY_PARSE.complete(discarded); }
                    }
                    return;
                }
                if (!core.isSuccessfulHttpStatus(response.status))`]
    ]);
    return reader;
}

module.exports = {createReader};
