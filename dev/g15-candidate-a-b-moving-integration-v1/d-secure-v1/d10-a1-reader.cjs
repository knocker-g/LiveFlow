'use strict';
const {createReader: lifecycle} = require('./d9r-source-lifecycle-reader.cjs');
const {createReader: workerBase} = require('./d9r-plus-reader.cjs');

function createReader(options = {}, worker = false) {
    if (!options.d10a1 || !options.b1 || !options.b1r || !options.b2 || !options.diagnostics)
        throw Error('D10-A1 requires the qualified isolated B1-R profile');
    if(options.d10cd3ab&&!options.d10cd2)throw Error('CD3-AB requires CD2');
    if(options.d10cd3abr&&!options.d10cd3ab)throw Error('CD3-AB-R requires CD3-AB');
    if(options.d10cd3p&&!options.d10cd3abr)throw Error('CD3-P requires CD3-AB-R');
    if(options.d10cd3p2&&!options.d10cd3p)throw Error('CD3-P2 requires CD3-P');
    if(options.d10b2r&&!options.d10cd3p2)throw Error('D10-B2-R requires CD3-P2');
    if(options.d10b2r2&&!options.d10b2r)throw Error('D10-B2-R2 requires D10-B2-R');
    if(options.d10c&&!options.d10b2r2)throw Error('D10-C requires D10-B2-R2');
    if(options.d10r1&&!options.d10c)throw Error('D10-R1 requires D10-C');
    if(options.d10r2&&!options.d10r1)throw Error('D10-R2 requires D10-R1');
    if(options.d10h2&&!options.d10r2)throw Error('D10-R2-H2 requires D10-R2');
    if(options.d10h2b&&!options.d10h2)throw Error('H2-B requires fixed R2 + H2');
    if(options.d10r4gen2f1i&&(!options.d10r4gen2ri||options.d10r4h2corr))throw Error('F1-I requires GEN2-R-I without H2-CORR');
    if(options.d10r4h2corr&&!options.d10r4gen2ri)throw Error('H2-CORR requires GEN2-R-I');
    if(options.d10r4gen2ri&&!options.d10r4rauth1a)throw Error('GEN2-R-I requires R-AUTH1-A');
    if(options.d10r4rauth1a&&!options.d10r4ra3)throw Error('R-AUTH1-A requires R-A3');
    if(options.d10r4ra3&&!options.d10r4ra2r)throw Error('R-A3 requires R-A2-R');
    if(options.d10r4ra2r&&!options.d10r4ra2)throw Error('R-A2-R requires R-A2');
    if(options.d10r4ra2&&!options.d10r4uia2r)throw Error('R-A2 requires UI-A2-R');
    if(options.d10r4uia2r&&!options.d10r4h1)throw Error('UI-A2-R requires H1');
    if(options.d10r4h1&&!options.d10r3b2Drain)throw Error('R4-H1 requires fixed R3');
    if(options.d10r3b2Drain&&!options.d10r3b2)throw Error('R3-B2 drain requires R3-B2 presentation');
    if(options.d10r3b2&&!options.d10r3)throw Error('R3-B2 requires R3-A');
    if(options.d10r3&&(!options.d10r2||options.d10h2))throw Error('D10-R3 composes over fixed R2');
    const reader = (worker ? workerBase : lifecycle)(options);
    function edit(name, patches) {
        const id = 'src/' + (name.endsWith('.cjs')?name:name+'.js');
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
        if(options.d10cd3ab)require('./d10-b1-cd3-ab-overlay.cjs').applyWorker(edit);
        if(options.d10cd3abr)require('./d10-b1-cd3-ab-overlay.cjs').applyIndependentReadback(edit,true);
        if(options.d10b2r)require('./d10-b2-r-overlay.cjs').applyWorker(edit);
        if(options.d10b2r2)require('./d10-b2-r2-overlay.cjs').applyWorker(edit);
        if(options.d10c)require('./d10-c2-c3-overlay.cjs').applyWorker(edit);
        if(options.d10r1)require('./d10-r1-overlay.cjs').applyWorker(edit);
        if(options.d10r2)require('./d10-r2-overlay.cjs').applyWorker(edit);
        if(options.d10h2)require('./d10-r2-h2-overlay.cjs').applyWorker(edit);
        if(options.d10r3)require('./d10-r3-a-overlay.cjs').applyWorker(edit);
        if(options.d10r4ra2)require('./d10-r4-r-a2-overlay.cjs').worker(edit);
        if(options.d10r4ra2r)require('./d10-r4-r-a2-overlay.cjs').cancelSettlement(edit);
        if(options.d10r4gen2ri)require('./d10-r4-r-gen2-r-i-overlay.cjs').worker(edit);
        if(options.d10r4h2corr)require('./d10-r4-h2-corr-overlay.cjs').worker(edit);
        if(options.d10r4gen2f1i)require('./d10-r4-r-gen2-f1-i-overlay.cjs').worker(edit);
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
    if (options.d10a1r === true) {
        edit('dev-b-authority', [
            ["return Object.freeze({domain:'D_PRIVATE_REPLAY',",
                "return Object.freeze({domain:'D_PRIVATE_REPLAY',operationId:x.v.operationId,"]
        ]);
        edit('dev-d-client', [
            ["current?.coordinator?.begin();}", "current?.coordinator?.begin();if(current?.mode==='replay')void current.accounting.wake();}"],
            ["await current.accounting.wake();current.bridge?.synchronize();",
                "if(current.mode==='replay'){current.bridge?.synchronize();await current.accounting.wake();}\n    else {await current.accounting.wake();current.bridge?.synchronize();}"],
            ["record={candidate,accounting,key,bridge:", "record={candidate,accounting,key,mode:info.mode,bridge:"],
            ["mode:info.mode,current:currentForRead", "mode:info.mode,portCurrent:()=>channel===ownerChannel&&!ownerChannel.closed,current:currentForRead"]
        ]);
        edit('dev-d-accounting', [
            [' async function wake(){for(const[key,w]of waiting){', ` async function cancelReplayReservation(row){
  let outcome=row.status;
  if(outcome==='COMMITTED'){
   try{outcome=await store.noEmission({key:row.key})==='COMMITTED'?'NO_EMISSION_COMMITTED':null;}
   catch{outcome=null;}
  }
  if(waiting.get(row.key)===row)waiting.delete(row.key);
  if(['NO_DEBIT','NO_EMISSION_COMMITTED'].includes(outcome)&&row.portCurrent()&&row.retirement.retired()){
   row.retirement.confirm(row.key,row.epoch,outcome,row.portCurrent);
  }
 }
 async function progressReplay(row){
  if(row.busy||waiting.get(row.key)!==row)return;
  row.busy=true;
  try{
   if(row.current()&&row.eligible()&&row.status!=='COMMITTED'){
    row.status=await store.claim({key:row.key,now:now()});
   }
   if(!row.current()){
    await cancelReplayReservation(row);
    row.resolve(false);
   }else if(row.status==='COMMITTED'&&row.eligible()){
    waiting.delete(row.key);row.resolve(true);
   }else if(row.status==='NO_DEBIT'){
    report('ACCOUNTING','WAIT_EXPECTED','WAIT_ACCOUNTING');
   }else if(row.status!=='COMMITTED'){
    waiting.delete(row.key);row.resolve(false);
   }
  }catch{
   waiting.delete(row.key);row.resolve(false);
  }finally{row.busy=false;}
 }
 function reserveReplay(key,epoch,current,eligible,retirement,portCurrent){
  if(attempted.has(key)||retirement.register(key,epoch)!==true)return false;
  attempted.add(key);
  return new Promise(resolve=>{
   const row={key,epoch,current,eligible,retirement,portCurrent,resolve,busy:false,status:null};
   waiting.set(key,row);void progressReplay(row);
  });
 }
 async function wake(){for(const[key,w]of waiting){
  if(w.retirement){void progressReplay(w);continue;}`],
            ['mode:admittedMode,current,', 'mode:admittedMode,portCurrent,current,'],
            ['const {startReplayTimeout,...dispatchRequest}=init;', 'const {startReplayTimeout,retirement,...dispatchRequest}=init;'],
            ["admittedMode==='replay'&&typeof startReplayTimeout!=='function'",
                "admittedMode==='replay'&&(typeof startReplayTimeout!=='function'||!retirement||typeof portCurrent!=='function'||typeof store.beforeDispatch!=='function')"],
            ["if(!encoded.ok||!current()||!await reserve(key,current,eligible))",
                "if(!encoded.ok||!current()||!await (admittedMode==='replay'?reserveReplay(key,epoch,current,eligible,retirement,portCurrent):reserve(key,current,eligible)))"],
            ["  if(!await hold(key,current,eligible,false))", `  if(admittedMode==='replay'){
    // No await on the successful path between this fence and invoking BEGIN.
    // Once BEGIN is invoked, neither its error nor its result can certify non-invocation.
    if(!current()||!eligible()){
     await cancelReplayReservation({key,epoch,retirement,portCurrent,status:'COMMITTED'});
     denied++;throw Error('READ_DENIED_NO_REFUND');
    }
   }else{
   if(!await hold(key,current,eligible,false))`],
            ["  if(store.beforeDispatch&&await store.beforeDispatch", "  }\n  if(store.beforeDispatch&&await store.beforeDispatch"]
        ]);
        edit('acquisition-owner', [
            ['    let auditProofCount = 0;', `    let auditProofCount = 0, retirementAudit=null, replayRetirementPort=null;
    function finishRetirementAudit(proof, accepted){
        if(auditProofs.get(proof)?.kind!=='PRE_BEGIN_NO_EMISSION_PROVEN')return false;
        const pending=retirementAudit;
        if(!accepted)readExit.fault();
        if(pending?.proof!==proof)return false;
        if(accepted&&(recognizeAuditProof(proof)?.state!=='FINAL_DELIVERED'||
            replayRetirementPort?.consumedPreBegin(proof)!==true))return false;
        retirementAudit=null;
        return readExit.producers.AUDIT_FINALIZER.complete(pending.activity);
    }`],
            ["return record ? Object.freeze({ ...record }) : null;", `return record && (record.kind!=='PRE_BEGIN_NO_EMISSION_PROVEN' ||
             record.event.preBegin.portCurrent()) ? Object.freeze({ ...record }) : null;`],
            ['    function requestSignal(ticket, signal) {', `    function createRetirementBinding(ticket) {
        const audit=parserAudits.get(ticket);
        let key=null;
        const retired=()=>revoked&&phase==='TERMINAL'&&flight===ticket&&parserAudits.get(ticket)===audit;
        return Object.freeze({
            register(operation,epoch){
                if (!audit||key!==null||flight!==ticket||revoked||epoch!==privateReplay.operationId||
                    typeof operation!=='string'||!operation.startsWith(epoch+':READ:')) return false;
                key=operation; audit.preBeginRegistered=true; return true;
            },
            retired,
            confirm(operation,epoch,outcome,portCurrent){
                if(!retired()||operation!==key||key===null||epoch!==privateReplay.operationId||
                   !['NO_DEBIT','NO_EMISSION_COMMITTED'].includes(outcome)||audit.preBegin||
                   audit.observed||audit.trace||audit.parser||ticket.accepted||origins.acceptedOrigin(ticket)!==null) return;
                audit.preBegin=Object.freeze({ticket,owner:originOwner,binding,operation,epoch,outcome,portCurrent});
            }
        });
    }
    function requestSignal(ticket, signal) {`],
            ["        const origin = origins.acceptedOrigin(ticket);\n        const complete", `        const origin = origins.acceptedOrigin(ticket);
        const preBegin=privateReplay&&revoked&&audit.preBegin?.portCurrent()&&
            !ticket.accepted&&!audit.observed&&!audit.trace&&!audit.parser&&origin===null ? audit.preBegin : null;
        const complete`],
            ["if (!complete) origins.fault('PARSER_AUDIT_INCOMPLETE');", `if (!complete&&!preBegin) {
            origins.fault('PARSER_AUDIT_INCOMPLETE');
            if (privateReplay&&audit.preBeginRegistered) readExit.fault();
        }`],
            ["const outcome = ticket.accepted ? 'ACCEPTED'", "const outcome = preBegin?'PRE_BEGIN_NO_EMISSION_PROVEN':ticket.accepted ? 'ACCEPTED'"],
            ["coverage: complete ? 'COMPLETE' : 'INCOMPLETE' });", "coverage: preBegin?'RETIREMENT_ONLY':complete ? 'COMPLETE' : 'INCOMPLETE',\n            ...(preBegin?{preBegin}:{}) });"],
            ["receipt = { kind: 'AUDIT', state:", "receipt = { kind: preBegin?'PRE_BEGIN_NO_EMISSION_PROVEN':'AUDIT', state:"],
            ['        if (!activity) readExit.fault();\n        try {\n        parserAudits.delete(ticket);',
                '        if (!activity) readExit.fault();\n        let deferred=false;\n        try {\n        parserAudits.delete(ticket);'],
            ['        auditProofs.set(proof, receipt);', `        auditProofs.set(proof, receipt);
        if(preBegin&&activity&&!retirementAudit){
            retirementAudit={proof,activity};deferred=true;
        }else if(preBegin)readExit.fault();`],
            ['if (activity) readExit.producers.AUDIT_FINALIZER.complete(activity);',
                'if (activity&&!deferred) readExit.producers.AUDIT_FINALIZER.complete(activity);'],
            ["receipt.state = complete && outcome === 'ACCEPTED' &&", "receipt.state = (preBegin||complete && outcome === 'ACCEPTED') &&"],
            ["if (flight) finishParserAudit(flight);", "if (flight && !privateReplay) finishParserAudit(flight);"],
            ['inFlight: flight !== null, delivering:', 'inFlight: flight !== null || retirementAudit!==null, delivering:'],
            ['            enableRetirement: origins.enableRetirement,', `            enableRetirement(){
                const port=origins.enableRetirement();
                if(privateReplay)replayRetirementPort=port;
                return port;
            },
            ...(privateReplay?{finishRetirementAudit}:{}),`],
            ["...(privateReplay?{startReplayTimeout(){", "...(privateReplay?{retirement:createRetirementBinding(ticket),startReplayTimeout(){"]
        ]);
        edit('occurrence-provenance', [
            ["const terminalContent = new Set(['EXACT_ID_DUPLICATE'", "const preBeginTickets=new WeakSet(),preBeginProofs=new WeakSet();\n        const terminalContent = new Set(['EXACT_ID_DUPLICATE'"],
            ["                if (kind === 'audit' && receipt.kind === 'AUDIT') {", `                if(kind==='audit'&&receipt.kind==='PRE_BEGIN_NO_EMISSION_PROVEN'){
                    const e=receipt.event,p=e.preBegin;
                    if(e.owner!==owner||e.document!==document||e.binding!==binding||binding.mode!=='replay'||
                       p?.owner!==owner||p.binding!==binding||p.ticket!==e.ticket||preBeginTickets.has(e.ticket)||
                       acceptedTickets.has(e.ticket)||e.acceptedOrigin!==null||e.parserObserved!==false||
                       e.parser!==null||e.occurrences!==null||e.coverage!=='RETIREMENT_ONLY'||
                       e.outcome!==receipt.kind||!['NO_DEBIT','NO_EMISSION_COMMITTED'].includes(p.outcome)||
                       !/^[a-f0-9]{32}$/.test(p.epoch)||!p.operation.startsWith(p.epoch+':READ:'))
                        return fail(null,'RETIREMENT_AUDIT_UNKNOWN');
                    preBeginTickets.add(e.ticket);preBeginProofs.add(proof);consumed.add(proof);return true;
                }
                if (kind === 'audit' && receipt.kind === 'AUDIT') {`],
            ['            consume,', '            consume, consumedPreBegin:proof=>preBeginProofs.has(proof),']
        ]);
        edit('ten-stage-collector', [
            ["if (queuedProofs.has(proof) || consumed.has(proof)) { fault('DUPLICATE_PROOF'); return; }",
                "if (queuedProofs.has(proof) || consumed.has(proof)) {\n            if(kind==='audit')ownerPort.finishRetirementAudit?.(proof,false);\n            fault('DUPLICATE_PROOF'); return;\n        }"],
            ["        if (receipt.kind !== 'AUDIT' ||", `        if (receipt.kind==='PRE_BEGIN_NO_EMISSION_PROVEN'){
            if(audited.has(e.ticket)||!retirement.consume('audit',proof)||
                ownerPort.finishRetirementAudit?.(proof,true)!==true)throw Error('RETIREMENT_AUDIT');
            audited.add(e.ticket);
            return;
        }
        if (receipt.kind !== 'AUDIT' ||`],
            ["                } catch (error) { fault(error?.message || 'COLLECTOR_FAILED'); }",
                "                } catch (error) {\n                    if(kind==='audit')ownerPort.finishRetirementAudit?.(proof,false);\n                    fault(error?.message || 'COLLECTOR_FAILED');\n                }"]
        ]);
    }
    if (options.d10b1ab === true) {
        if (options.d10a1r !== true) throw Error('D10-B1-AB requires D10-A1-R');
        edit('dev-d-accounting', [
            ["if(row.current()&&row.eligible()&&row.status!=='COMMITTED')", "if(!row.retirement.retired()&&row.current()&&row.eligible()&&row.status!=='COMMITTED')"],
            ["   if(!row.current()){", "   if(row.retirement.retired()||!row.current()){"],
            ["reportMeasurement(true);return payload;", "if(admittedMode==='replay'&&settled==='COMMITTED')retirement.confirmSettlement(key,epoch,portCurrent);reportMeasurement(true);return payload;"]
        ]);
        edit('acquisition-owner', [
            ["if(auditProofs.get(proof)?.kind!=='PRE_BEGIN_NO_EMISSION_PROVEN')return false;",
             "if(!['PRE_BEGIN_NO_EMISSION_PROVEN','INITIAL_ALIGNMENT_DISCARDED'].includes(auditProofs.get(proof)?.kind))return false;"],
            ["record.kind!=='PRE_BEGIN_NO_EMISSION_PROVEN' ||\n             record.event.preBegin.portCurrent()",
             "record.kind==='PRE_BEGIN_NO_EMISSION_PROVEN' ? record.event.preBegin.portCurrent() :\n             record.kind!=='INITIAL_ALIGNMENT_DISCARDED' || record.event.alignment.portCurrent()"],
            ["const retired=()=>revoked&&phase==='TERMINAL'&&flight===ticket&&parserAudits.get(ticket)===audit;", `const retired=()=>flight===ticket&&parserAudits.get(ticket)===audit&&
            (revoked&&phase==='TERMINAL'||!ticket.valid&&Boolean(audit?.preBeginInterruption));`],
            ["            retired,\n            confirm(", `            retired,
            confirmSettlement(operation,epoch,portCurrent){
                if(ticket.kind==='BOOTSTRAP'&&flight===ticket&&ticket.valid&&!revoked&&key!==null&&
                   key===operation&&epoch===privateReplay.operationId&&portCurrent()){
                    audit.settlement=Object.freeze({ticket,owner:originOwner,binding,operation,epoch,portCurrent});
                }
            },
            confirm(`],
            ["operation,epoch,outcome,portCurrent});", "operation,epoch,outcome,portCurrent,interruption:audit.preBeginInterruption??null});"],
            ["const preBegin=privateReplay&&revoked&&audit.preBegin?.portCurrent()&&", "const preBegin=privateReplay&&(revoked||audit.preBegin?.interruption===audit.preBeginInterruption)&&audit.preBegin?.portCurrent()&&"],
            ["        if (!complete&&!preBegin)", `        const alignment=privateReplay&&audit.alignment&&complete&&!revoked&&ticket.valid&&ticket.kind==='BOOTSTRAP'&&
            !ticket.accepted&&origin===null&&audit.occurrences===null&&audit.observed&&audit.parser.unknownTail===false&&
            audit.alignment.normalizedOutputs===audit.parser.normalizedOutputs&&audit.alignment.portCurrent()
                ?audit.alignment:null;
        if(audit.alignmentRequired&&!alignment)readExit.fault();
        if (!complete&&!preBegin)`],
            ["preBegin?'PRE_BEGIN_NO_EMISSION_PROVEN':ticket.accepted", "preBegin?'PRE_BEGIN_NO_EMISSION_PROVEN':alignment?'INITIAL_ALIGNMENT_DISCARDED':ticket.accepted"],
            ["...(preBegin?{preBegin}:{})", "...(preBegin?{preBegin}:alignment?{alignment}:{})"],
            ["kind: preBegin?'PRE_BEGIN_NO_EMISSION_PROVEN':'AUDIT'", "kind: preBegin||alignment?outcome:'AUDIT'"],
            ["if(preBegin&&activity&&!retirementAudit)", "if((preBegin||alignment)&&activity&&!retirementAudit)"],
            ["}else if(preBegin)readExit.fault();","}else if(preBegin||alignment)readExit.fault();"],
            ["(preBegin||complete && outcome === 'ACCEPTED')", "(preBegin||alignment||complete && outcome === 'ACCEPTED')"],
            ["            state = step.nextState; return true;", `            state = step.nextState;
            if(privateReplay&&flight&&!flight.valid&&!flight.accepted&&!revoked&&
               step.pendingAction==='CLEAR'&&state.phase!=='STOPPED'&&
               ['SEEK_STARTED','AD_ENTER','HIDDEN_ENTER'].includes(name)&&associationCurrent(facts())){
                const audit=parserAudits.get(flight);
                if(audit?.preBeginRegistered&&!audit.preBeginInterruption) audit.preBeginInterruption=name;
            }
            return true;`],
            ["                        event('INITIAL_ALIGNMENT_REQUIRED');", "                        const transitioned = event('INITIAL_ALIGNMENT_REQUIRED');\n                        if (privateReplay&&!transitioned) return;"],
            ["                        alignmentUsed = true; authority", `                        if (privateReplay) {
                            const audit = parserAudits.get(ticket);
                            if(audit)audit.alignmentRequired=true;
                            if (audit?.settlement?.portCurrent() && audit.observed &&
                                audit.parser?.state === 'COMPLETE' && audit.parser.normalizedOutputs === messages.length) {
                                audit.alignment = Object.freeze({...audit.settlement, normalizedOutputs: messages.length});
                            }
                        }
                        alignmentUsed = true; authority`]
        ]);
        edit('occurrence-provenance', [
            ["                if(kind==='audit'&&receipt.kind==='PRE_BEGIN_NO_EMISSION_PROVEN'){", `                if(kind==='audit'&&receipt.kind==='INITIAL_ALIGNMENT_DISCARDED'){
                    const e=receipt.event,p=e.alignment;
                    if(e.owner!==owner||e.document!==document||e.binding!==binding||binding.mode!=='replay'||
                       p?.owner!==owner||p.binding!==binding||p.ticket!==e.ticket||e.ticket.kind!=='BOOTSTRAP'||
                       preBeginTickets.has(e.ticket)||acceptedTickets.has(e.ticket)||e.acceptedOrigin!==null||
                       e.occurrences!==null||e.parserObserved!==true||e.coverage!=='COMPLETE'||e.outcome!==receipt.kind||
                       e.parser?.state!=='COMPLETE'||e.parser.unknownTail!==false||!Number.isSafeInteger(p.normalizedOutputs)||
                       p.normalizedOutputs<0||p.normalizedOutputs!==e.parser.normalizedOutputs||
                       !/^[a-f0-9]{32}$/.test(p.epoch)||!p.operation.startsWith(p.epoch+':READ:'))
                        return fail(null,'RETIREMENT_AUDIT_UNKNOWN');
                    preBeginTickets.add(e.ticket);preBeginProofs.add(proof);consumed.add(proof);return true;
                }
                if(kind==='audit'&&receipt.kind==='PRE_BEGIN_NO_EMISSION_PROVEN'){`],
            ["e.outcome!==receipt.kind||!['NO_DEBIT'", "e.outcome!==receipt.kind||p.interruption!==null&&!['SEEK_STARTED','AD_ENTER','HIDDEN_ENTER'].includes(p.interruption)||!['NO_DEBIT'"]
        ]);
        edit('ten-stage-collector', [
            ["outerActions = 0, observedPromotions", "outerActions = 0, alignmentExcluded = 0, observedPromotions"],
            ["        if (receipt.kind==='PRE_BEGIN_NO_EMISSION_PROVEN'){", `        if (['PRE_BEGIN_NO_EMISSION_PROVEN','INITIAL_ALIGNMENT_DISCARDED'].includes(receipt.kind)){
            const excluded=receipt.kind==='INITIAL_ALIGNMENT_DISCARDED'?e.alignment?.normalizedOutputs:0;
            if(!Number.isSafeInteger(excluded)||excluded<0||!Number.isSafeInteger(alignmentExcluded+excluded))
                throw Error('AUDIT_INCOMPLETE');`],
            ["            audited.add(e.ticket);\n            return;", "            alignmentExcluded+=excluded;audited.add(e.ticket);\n            return;"],
            ["acceptedResponses: responses, outerActions,", "acceptedResponses: responses, alignmentExcluded, outerActions,"]
        ]);
    }
    if (options.d10cd1 === true) {
        if (options.d10b1ab !== true) throw Error('D10-B1-CD1 requires D10-B1-AB');
        edit('dev-d-accounting', [
            ['row.status=await store.claim({key:row.key,now:now()});', `row.retirement.noteClaim('PENDING');
    row.status=await store.claim({key:row.key,now:now()});
    row.retirement.noteClaim(row.status);`],
            ['   if(row.retirement.retired()||!row.current()){', `   // An exact NO_DEBIT row holds no global slot. Keep only its local wait.
   if(row.status==='NO_DEBIT'&&row.retirement.pauseWait())return;
   if(row.retirement.retired()||!row.current()){
    if(row.status==='COMMITTED')row.retirement.rejectPausedReservation();`],
            ['  if(attempted.has(key)||retirement.register(key,epoch)!==true)', '  if(attempted.has(key)||retirement.register(key,epoch,portCurrent)!==true)'],
            ["     await cancelReplayReservation({key,epoch,retirement,portCurrent,status:'COMMITTED'});",
             "     retirement.rejectPausedReservation();\n     await cancelReplayReservation({key,epoch,retirement,portCurrent,status:'COMMITTED'});"]
        ]);
        edit('acquisition-owner', [
            ['    function createRetirementBinding(ticket) {', `    function pausedSequential(ticket,f) {
        const audit=parserAudits.get(ticket);
        return ticket?.kind==='SEQUENTIAL'&&flight===ticket&&ticket.valid&&!ticket.accepted&&
            !ticket.controller.signal.aborted&&!revoked&&phase!=='TERMINAL'&&audit?.claimPortCurrent?.()===true&&
            f?.paused===true&&eligible(f)&&f.ended===false;
    }
    function canPauseSequential(ticket,f) {
        const status=parserAudits.get(ticket)?.claimStatus;
        return (status==='PENDING'||status==='NO_DEBIT')&&pausedSequential(ticket,f);
    }
    function createRetirementBinding(ticket) {`],
            ['            register(operation,epoch){', '            register(operation,epoch,portCurrent){'],
            ['key=operation; audit.preBeginRegistered=true; return true;',
             'key=operation; audit.preBeginRegistered=true; audit.claimPortCurrent=portCurrent; return true;'],
            ['            retired,\n            confirmSettlement', `            retired,
            noteClaim(status){
                if(key!==null&&flight===ticket&&parserAudits.get(ticket)===audit) audit.claimStatus=status;
            },
            pauseWait:()=>canPauseSequential(ticket,facts()),
            rejectPausedReservation(){
                if(pausedSequential(ticket,facts()))terminal('REPLAY_PAUSED_IN_FLIGHT');
            },
            confirmSettlement`],
            ["                if (flight && !flight.accepted) { terminal('REPLAY_PAUSED_IN_FLIGHT'); return false; }", `                if (flight && !flight.accepted) {
                    if (privateReplay && canPauseSequential(flight,f)) {
                        // The authorized CP flight stays READING. No promotion or new grant
                        // is possible while paused, and resume uses the same accounting row.
                        phase='PAUSED';
                    } else terminal('REPLAY_PAUSED_IN_FLIGHT');
                    return false;
                }`],
            ["return !revoked && phase !== 'TERMINAL' && eligible(f) && association.scope === pendingScope &&",
             "return !revoked && phase !== 'TERMINAL' && eligible(f) && (!privateReplay || f.paused===false) && association.scope === pendingScope &&"],
            ["            const selection = start !== null ? flush(f) : null;",
             "            if(privateReplay&&flight&&phase==='PAUSED')phase='READING';\n            const selection = start !== null ? flush(f) : null;"]
        ]);
    }

    if (options.d10cd2 === true) {
        if (options.d10cd1 !== true) throw Error('D10-B1-CD2 requires CD1');
        edit('dev-b-authority', [
            ["operationId:x.v.operationId,",`operationId:x.v.operationId,
   navigationChanged:()=>x.v.replayScope.channel()===dataReceipts.get(x.v.result)?.channel&&x.v.replayScope.navigated(),`]
        ]);
        edit('dev-d-reconcile', [
            ["identity,channel:()=>dataChannel.connection(),current:", `identity,channel:()=>dataChannel.connection(),
    navigated(){
        const target=authority.observeTarget(realm);
        return !disposed&&realm.document===identity.document&&target!==undefined&&target!==identity.targetId;
    },
    current:`]
        ]);
        edit('dev-d-client', [
            ["if(kind==='DISCONNECTED'){reconciler", "if(kind==='DISCONNECTED'){current?.ownerPort?.abortDisconnectedRead();reconciler"]
        ]);
        edit('dev-d-accounting', [
            ["   const raw=await send(url,init);", `   const {invoked,canDrain,...outgoing}=init;
   const pending=send(url,invoked?outgoing:init);
   invoked?.();
   const raw=await pending;`],
            ["   if(!current()){\n    const localBodySettled=await cancelBody(raw);", "   if(!current()&&!canDrain?.()){\n    const localBodySettled=await cancelBody(raw);"],
            ["const dispatchInit={...dispatchRequest,body:encoded.encodedBody};",
             `const dispatchInit={...dispatchRequest,body:encoded.encodedBody,
   ...(admittedMode==='replay'?{invoked:()=>retirement.noteDispatch(key,epoch,portCurrent),canDrain:()=>retirement.canSettle(key,epoch)}:{})};
  const permitSettlement=()=>admittedMode==='replay'&&retirement.canSettle(key,epoch);`],
            ["try{await store.unknown(key);}finally{reportMeasurement(false);}",
             "try{const marking=store.unknown(key);if(admittedMode==='replay')await retirement.untilDeadline(marking);else await marking;}finally{reportMeasurement(false);}"],
            ["  if(!current()){\n   await store.unknown(key);\n   throw Object.assign(Error('D_SOURCE_EFFECT_DENIED')",
             "  if(!current()&&!permitSettlement()){\n   await store.unknown(key);\n   throw Object.assign(Error('D_SOURCE_EFFECT_DENIED')"],
            ["if(admittedMode==='replay'&&!current())throw Error('D_SOURCE_EFFECT_DENIED');const settled=await store.settle({key,now:now(),delay:body.currentPlayerState?0:info.timeoutMs});",
             "if(admittedMode==='replay'&&(retirement.discarding()||!current())&&(!permitSettlement()||!retirement.validateSettlement(payload)))throw Error('D_SOURCE_EFFECT_DENIED');const settlement=store.settle({key,now:now(),delay:body.currentPlayerState?0:info.timeoutMs});const settled=admittedMode==='replay'?await retirement.untilDeadline(settlement):await settlement;"],
            ["if(admittedMode==='replay'&&settled==='COMMITTED')retirement.confirmSettlement(key,epoch,portCurrent);",
             "if(admittedMode==='replay'&&settled==='COMMITTED')retirement.confirmSettlement(key,epoch,portCurrent,payload);"]
        ]);
        edit('acquisition-owner', [
            ["    function facts(resumeGap = false) {\n        if (revoked) return null;", `    function facts(resumeGap = false) {
        if (revoked) return null;
        if(privateReplay?.navigationChanged()&&markReplayDrain(flight,'NAVIGATION')){
            terminal('REPLAY_NAVIGATION_DRAIN');return null;
        }`],
            ['function pausedSequential(ticket,f) {','function pausedSequential(ticket,f,accepting=false) {'],
            ['flight===ticket&&ticket.valid&&!ticket.accepted&&','flight===ticket&&ticket.valid&&(accepting||!ticket.accepted)&&'],
            ["const startTimeout=()=>{timeout=timers.setTimeout(()=>{\n                    if (flight===ticket) terminal('REPLAY_TIMEOUT');\n                },15000);};", `const startTimeout=()=>{
                    const at=privateReplay?time():null;
                    if(privateReplay&&at===null)throw Error('REPLAY_TIMEOUT');
                    ticket.deadline=at===null?null:at+15000;
                    timeout=timers.setTimeout(()=>{
                        if(flight!==ticket)return;
                        if(!privateReplay){terminal('REPLAY_TIMEOUT');return;}
                        ticket.deadlineExpired=true;
                        // The original header-only behavior remains for uninterrupted ordinary READs.
                        if(!ticket.headers||type==='REANCHOR'||ticket.drain||ticket.pauseDrain){
                            ticket.controller.abort();
                            terminal('REPLAY_TIMEOUT');
                        }
                    },15000);
                };`],
            ["retirement:createRetirementBinding(ticket),startReplayTimeout()", "retirement:createRetirementBinding(ticket,{token:claimed.opaqueToken,registry}),startReplayTimeout()"],
            ["if (type !== 'REANCHOR') { timers.clearTimeout(timeout); timeout = null; }",
             "ticket.headers=true;\n                if (!privateReplay&&type !== 'REANCHOR') { timers.clearTimeout(timeout); timeout = null; }"],
            ["    function createRetirementBinding(ticket) {", `    function withinReplayDeadline(ticket) {
        const at=time();
        return !ticket.deadlineExpired&&Number.isFinite(ticket.deadline)&&at!==null&&at<ticket.deadline;
    }
    function markReplayDrain(ticket, interruption) {
        if(!privateReplay||!ticket?.dispatch||!ticket.dispatch.portCurrent()||ticket.accepted||
           (!ticket.valid&&!ticket.drain)||ticket.controller.signal.aborted||!withinReplayDeadline(ticket))return false;
        ticket.drain=interruption; return true;
    }
    function createRetirementBinding(ticket,request) {
        const validateSettlement=payload=>core.validateReplayChatReadResponse(payload,ticket.kind==='REANCHOR'?null:
            {requestContinuation:request.token,consumedContinuations:request.registry}).ok;`],
            ["            confirmSettlement(operation,epoch,portCurrent){", `            noteDispatch(operation,epoch,portCurrent){
                if(flight===ticket&&ticket.valid&&!revoked&&key===operation&&epoch===privateReplay.operationId&&portCurrent())
                    ticket.dispatch=Object.freeze({operation,epoch,portCurrent});
            },
            discarding:()=>Boolean(ticket.drain),
            canSettle(operation,epoch){
                const sent=ticket.dispatch;
                return flight===ticket&&sent?.operation===operation&&sent.epoch===epoch&&sent.portCurrent()&&
                    !ticket.controller.signal.aborted&&withinReplayDeadline(ticket)&&
                    (ticket.drain? !ticket.valid : ticket.pauseDrain&&ticket.valid&&!revoked&&replay.pausedResponse(ticket,facts()));
            },
            validateSettlement,
            untilDeadline(pending){
                const signal=ticket.controller.signal;
                if(signal.aborted)return Promise.resolve('UNKNOWN_DENY');
                let cancel;
                const stopped=new Promise(resolve=>{
                    cancel=()=>resolve('UNKNOWN_DENY');
                    signal.addEventListener('abort',cancel,{once:true});
                });
                return Promise.race([pending,stopped]).finally(()=>signal.removeEventListener('abort',cancel));
            },
            confirmSettlement(operation,epoch,portCurrent,payload){
                if(ticket.drain&&flight===ticket&&ticket.dispatch?.operation===operation&&ticket.dispatch.epoch===epoch&&
                   key===operation&&portCurrent()&&!ticket.controller.signal.aborted&&withinReplayDeadline(ticket)&&
                   validateSettlement(payload))
                    audit.discarded=Object.freeze({ticket,owner:originOwner,binding,operation,epoch,portCurrent,reason:ticket.drain});`],
            ["if (flight) { flight.valid = false; try { flight.controller.abort(); } catch { /* Remains invalid. */ } }",
             `if (flight) {
            flight.valid=false;
            if(code!=='REPLAY_NAVIGATION_DRAIN')flight.drain=null;
            if(!flight.drain)try { flight.controller.abort(); } catch { /* Remains invalid. */ }
        }`],
            ["            enableRetirement(){", `            ...(privateReplay?{
                abortDisconnectedRead(){
                    if(flight?.dispatch)flight.controller.abort();
                }
            }:{}),
            enableRetirement(){`],
            ["        function abortActive() {", "        function abortActive(interruption) {"],
            ["                flight.valid = false;\n                try { flight.controller.abort(); } catch { /* Ticket remains invalid. */ }",
             `                const drain=markReplayDrain(flight,interruption);
                flight.valid = false;
                if(!drain)try { flight.controller.abort(); } catch { /* Ticket remains invalid. */ }`],
            ["\n            abortActive(); clearPending(); recovery = null; kind = 'SEQUENTIAL';", "\n            abortActive(reason==='HIDDEN'?'HIDDEN_ENTER':'AD_ENTER'); clearPending(); recovery = null; kind = 'SEQUENTIAL';"],
            ["                    abortActive(); clearPending(); recovery = null; kind = 'SEQUENTIAL';", "                    abortActive('SEEK_STARTED'); clearPending(); recovery = null; kind = 'SEQUENTIAL';"],
            ["if (privateReplay && canPauseSequential(flight,f)) {", `if (privateReplay && (canPauseSequential(flight,f)||pausedResponse(flight,f))) {
                        if(flight.dispatch)flight.pauseDrain=true;`],
            ["        function sync(f) {", `        function pausedResponse(ticket,f) {
            return state.phase==='READING'&&ticket?.dispatch?.portCurrent()===true&&
                pausedSequential(ticket,f,true)&&withinReplayDeadline(ticket);
        }
        function sync(f) {`],
            ["if (replay && !replay.current(f)) { terminal('READ_INVALIDATED'); return false; }",
             "if (replay && !replay.current(f) && (path||!privateReplay||!replay.pausedResponse(ticket,f))) { terminal('READ_INVALIDATED'); return false; }"],
            ["            read: executeReplay, sync, observe,", "            read: executeReplay, sync, observe, pausedResponse,"],
            ["                if (token) {\n                    if (!currentFlight(ticket)) return;", "                if (token && (!ticket.pauseDrain || facts()?.paused === false)) {\n                    if (!currentFlight(ticket)) return;"],
            ["const updated = facts(); if (!updated || !flush(updated) || phase === 'TERMINAL') return;",
             "const updated = facts(); if (!updated || (!privateReplay||!updated.paused)&&!flush(updated) || phase === 'TERMINAL') return;"],
            ["'PRE_BEGIN_NO_EMISSION_PROVEN','INITIAL_ALIGNMENT_DISCARDED'", "'PRE_BEGIN_NO_EMISSION_PROVEN','INITIAL_ALIGNMENT_DISCARDED','REPLAY_SETTLED_DISCARDED'"],
            ["record.kind!=='INITIAL_ALIGNMENT_DISCARDED' || record.event.alignment.portCurrent()",
             "record.kind==='REPLAY_SETTLED_DISCARDED' ? record.event.discarded.portCurrent() :\n             record.kind!=='INITIAL_ALIGNMENT_DISCARDED' || record.event.alignment.portCurrent()"],
            ["        if (!complete&&!preBegin)", `        const discarded=privateReplay&&audit.discarded?.portCurrent()&&!ticket.accepted&&
            !audit.observed&&!audit.trace&&!audit.parser&&origin===null ? audit.discarded : null;
        if (!complete&&!preBegin&&!discarded)`],
            ["alignment?'INITIAL_ALIGNMENT_DISCARDED':ticket.accepted","alignment?'INITIAL_ALIGNMENT_DISCARDED':discarded?'REPLAY_SETTLED_DISCARDED':ticket.accepted"],
            ["preBegin?'RETIREMENT_ONLY':complete","discarded?'SETTLED_WITHOUT_PARSER':preBegin?'RETIREMENT_ONLY':complete"],
            ["...(preBegin?{preBegin}:alignment?{alignment}:{})", "...(preBegin?{preBegin}:alignment?{alignment}:discarded?{discarded}:{})"],
            ["preBegin||alignment?outcome","preBegin||alignment||discarded?outcome"],
            ["if((preBegin||alignment)&&activity", "if((preBegin||alignment||discarded)&&activity"],
            ["else if(preBegin||alignment)", "else if(preBegin||alignment||discarded)"],
            ["(preBegin||alignment||complete", "(preBegin||alignment||discarded||complete"]
        ]);
        edit('occurrence-provenance', [
            ["                if(kind==='audit'&&receipt.kind==='INITIAL_ALIGNMENT_DISCARDED'){", `                if(kind==='audit'&&receipt.kind==='REPLAY_SETTLED_DISCARDED'){
                    const e=receipt.event,p=e.discarded;
                    if(e.owner!==owner||e.document!==document||e.binding!==binding||binding.mode!=='replay'||
                       p?.owner!==owner||p.binding!==binding||p.ticket!==e.ticket||preBeginTickets.has(e.ticket)||
                       acceptedTickets.has(e.ticket)||e.acceptedOrigin!==null||e.parserObserved!==false||
                       e.parser!==null||e.occurrences!==null||e.coverage!=='SETTLED_WITHOUT_PARSER'||
                       e.outcome!==receipt.kind||!['SEEK_STARTED','AD_ENTER','HIDDEN_ENTER','NAVIGATION'].includes(p.reason)||
                       !/^[a-f0-9]{32}$/.test(p.epoch)||!p.operation.startsWith(p.epoch+':READ:'))
                        return fail(null,'RETIREMENT_AUDIT_UNKNOWN');
                    preBeginTickets.add(e.ticket);preBeginProofs.add(proof);consumed.add(proof);return true;
                }
                if(kind==='audit'&&receipt.kind==='INITIAL_ALIGNMENT_DISCARDED'){`]
        ]);
        edit('ten-stage-collector', [
            ["'PRE_BEGIN_NO_EMISSION_PROVEN','INITIAL_ALIGNMENT_DISCARDED'",
             "'PRE_BEGIN_NO_EMISSION_PROVEN','INITIAL_ALIGNMENT_DISCARDED','REPLAY_SETTLED_DISCARDED'"]
        ]);
    }

    if(options.d10cd3ab)require('./d10-b1-cd3-ab-overlay.cjs').applyContent(edit);
    if(options.d10cd3abr)require('./d10-b1-cd3-ab-overlay.cjs').applyIndependentReadback(edit,false);

    if(options.d10cd3p){
        edit('acquisition-owner', [
            ["if(ticket.kind==='BOOTSTRAP'&&flight===ticket&&ticket.valid", "if(['BOOTSTRAP','SEQUENTIAL'].includes(ticket.kind)&&flight===ticket&&ticket.valid"],
            ["let pendingOrigins = [], replaySeekEvidence = false;", "let pendingOrigins = [], replaySeekEvidence = false, seekAuthorityToken = null;"],
            ["invalidate(seekAuthority); seekAuthority = make('REANCHOR', token);",
             "invalidate(seekAuthority); seekAuthority = make('REANCHOR', token);\n                    seekAuthorityToken = seekAuthority ? token : null;"],
            ['grant = null; registry = null;', 'grant = null; registry = null; seekAuthorityToken = null;'],
            ["        async function executeReplay() {", `        function retainPausedSeek(ticket, token, next, response) {
            if(!privateReplay||!ticket.pauseDrain||ticket.kind!=='SEQUENTIAL'||!ticket.accepted||
               !token||token===next||registry.has(token)||seekAuthority&&seekAuthorityToken===token)return;
            const continuations=response.continuationContents.liveChatContinuation.continuations;
            if(continuations.filter(entry=>Object.hasOwn(entry??{},'playerSeekContinuationData')).length!==1)return;
            const {utf8Bytes}=require('./bootstrap-contract.js');
            const {B2_POLICY}=require('./dev-d-body-guard.js');
            const bytes=utf8Bytes(token);
            if(bytes===null||bytes>B2_POLICY.continuation)return;
            const settlement=parserAudits.get(ticket)?.settlement;
            if(settlement?.ticket!==ticket||settlement.owner!==originOwner||settlement.binding!==binding||
               !settlement.portCurrent()||!pausedResponse(ticket,facts())||!currentFlight(ticket))return;

            const previousEvidence=replaySeekEvidence;
            replaySeekEvidence=true;
            const candidate=make('REANCHOR',token);
            if(!candidate||!available(candidate,'REANCHOR')||!currentFlight(ticket)){
                replaySeekEvidence=previousEvidence;
                invalidate(candidate);
                return;
            }
            invalidate(seekAuthority);
            seekAuthority=candidate;
            seekAuthorityToken=token;
        }
        async function executeReplay() {`],
            ["                const updated = facts(); if (!updated || (!privateReplay||!updated.paused)&&!flush(updated)",
             "                retainPausedSeek(ticket,token,next,payload);\n                const updated = facts(); if (!updated || (!privateReplay||!updated.paused)&&!flush(updated)"]
        ]);
    }
    if(options.d10cd3p2)require('./d10-b1-cd3-p2-overlay.cjs').applyPauseNoEmission(edit);
    if(options.d10b2r)require('./d10-b2-r-overlay.cjs').applyContent(edit);
    if(options.d10b2r2)require('./d10-b2-r2-overlay.cjs').applyContent(edit);
    if(options.d10c)require('./d10-c2-c3-overlay.cjs').applyContent(edit);
    if(options.d10r1)require('./d10-r1-overlay.cjs').applyContent(edit);
    if(options.d10r2)require('./d10-r2-overlay.cjs').applyContent(edit);
    if(options.d10h2)require('./d10-r2-h2-overlay.cjs').applyContent(edit);
    if(options.d10h2b)require('./d10-r3-h2b-overlay.cjs').applyContent(edit);
    if(options.d10r3b2)require('./d10-r3-b2-overlay.cjs').applyPresentation(edit);
    if(options.d10r3b2Drain)require('./d10-r3-b2-overlay.cjs').applyDrain(edit);
    if(options.d10r4h1)require('./d10-r4-h1-overlay.cjs').applyContent(edit);
    if(options.d10r3)require('./d10-r3-a-overlay.cjs').applyContent(edit);
    if(options.d10r4ra2&&!options.d10r4uia2r)throw Error('R-A2 requires UI-A2-R');
    if(options.d10r4uia2r)require('./d10-r4-ui-a2-r-overlay.cjs').apply(edit,id=>reader.read(id));
    if(options.d10r4ra2)require('./d10-r4-r-a2-overlay.cjs').content(edit);
    if(options.d10r4ra3)require('./d10-r4-r-a2-overlay.cjs').waitForReadiness(edit);
    if(options.d10r4rauth1a){
        edit('dev-b-authority', [
            ['duration:n.duration(video),ended}', 'duration:n.duration(video),ended,\n   mediaWaiting: Number.isInteger(readyState)&&readyState>=0&&readyState<2&&ended===false}']
        ]);
        edit('acquisition-owner', [
            ["                if (!event('AD_EXIT_READY', { hidden: false })) return false;",
             "                if (privateReplay && f.mediaWaiting === true && f.visible === true &&\n                    f.adActive === false && f.seeking === false) {\n                    phase = 'WAITING_MEDIA';\n                    return false;\n                }\n                if (!event('AD_EXIT_READY', { hidden: false })) return false;"]
        ]);
    }
    if(options.d10r4gen2ri)require('./d10-r4-r-gen2-r-i-overlay.cjs').content(edit);
    if(options.d10r4h2corr)require('./d10-r4-h2-corr-overlay.cjs').content(edit);
    if(options.d10r4gen2f1i)require('./d10-r4-r-gen2-f1-i-overlay.cjs').content(edit);
    return reader;
}

module.exports = {createReader};
