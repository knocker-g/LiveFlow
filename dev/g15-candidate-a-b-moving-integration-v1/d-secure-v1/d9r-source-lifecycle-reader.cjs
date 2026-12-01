'use strict';
const {createReader: base} = require('./d9r-proof-lifecycle-reader.cjs');

function createReader(options = {}) {
    if (options.b1r === true && (options.b1 !== true || options.diagnostics !== true))
        throw Error('B1-R requires B1 and the isolated Content reader');
    const reader = base(options);
    if (options.diagnostics !== true) return reader;
    function edit(name, update) {
        const file = 'src/' + name + '.js';
        let source = reader.read(file).replaceAll('\r\n', '\n');
        function once(before, after) {
            if (source.split(before).length !== 2) throw Error('Source lifecycle anchor changed: ' + name + ': ' + before);
            source = source.replace(before, () => after);
        }
        update(once, () => source);
        reader.virtual[file] = source;
    }
    edit('dev-b-authority', once => {
        once("const watch=one(d,'ytd-watch-flexy',true),player=one(watch,",
            `const watch=one(d,'ytd-watch-flexy',true);
   if(snapshot?.gapProbe){
    if(n.connected(watch)!==true||n.ownerDocument(watch)!==d||!n.contains(d,watch)){
     reason='OWNERSHIP';throw Error('OWNERSHIP');
    }
    snapshot.watchRef=watch;
   }
   const player=one(watch,`);
        once('function sample(c){', `function observation(c,channel){
 const v=candidates.get(c),receipt=dataReceipts.get(v?.result);
 if(!v?.live||channel?.closed!==false||receipt?.channel!==channel||v.realm.document!==v.document)return 'INVALID';
 const snapshot={gapProbe:true},s=observe(v.realm,v.route,snapshot);
 if(snapshot.target!==v.targetId)return 'INVALID';
 if(s.state==='UNKNOWN'&&v.confirmed&&(
     s.reason==='WATCH_NOT_UNIQUE'&&snapshot.watch==='ZERO'||
     s.reason==='PLAYER_NOT_UNIQUE'&&snapshot.player==='ZERO'&&snapshot.watchRef===v.watch))return 'GAP';
 return ['READY','WAIT'].includes(s.state)&&['document','watch','player','video','targetId'].every(k=>s.value[k]===v[k])
     ? s.state : 'INVALID';
}
function sample(c){`);
        once("function connectDataChannel(api,document,report=()=>{}){", `function dataReceiptTime(channel,result,operation,route){
 const receipt=dataReceipts.get(result);
 return channel&&!channel.closed&&receipt?.channel===channel&&receipt.operationId===operation&&
    ['tabId','frameId','documentId'].every(key=>receipt.route[key]===route[key])&&
    Number.isFinite(receipt.receivedAt)&&receipt.receivedAt>=0 ? receipt.receivedAt : null;
}
function connectDataChannel(api,document,report=()=>{}){`);
        once("report('D_RESULT','PASS','RESULT_VALID',scope);\n   const result=Object.freeze(c.value.result);dataReceipts.set(result,{operationId:packet.operationId,route,channel});",
            `let receivedAt;
   try { receivedAt=globalThis.performance.now(); } catch {}
   report('D_RESULT','PASS','RESULT_VALID',scope);
   const result=Object.freeze(c.value.result);
   dataReceipts.set(result,{operationId:packet.operationId,route,channel,receivedAt});`);
        once('installPersistentDataWorker,connectDataChannel});', 'installPersistentDataWorker,connectDataChannel,dataReceiptTime,observation});');
    });
    edit('dev-d-client', once => {
        once('function sourceWake(){opportunity++;wake();}', `function sourceWake(){
    opportunity++;
    reconciler?.checkHeld();
    if(current)current.bridge?.noteDObservation(current.observation());
    wake();
   }`);
        once('if(stopped)return;stopped=true;removeWake?.();', 'if(stopped)return;stopped=true;reconciler?.dispose();removeWake?.();');
        once('const dataChannel={route:pinnedRoute,cancelData:', 'const dataChannel={route:pinnedRoute,receiptTime:(result,operation)=>authority.dataReceiptTime(channel,result,operation,pinnedRoute),cancelData:');
        once("if(kind==='DATA'||kind==='DISCONNECTED')budgetOpportunity={};wake();",
            "if(kind==='DISCONNECTED')reconciler?.invalidateHeld();if(kind==='DATA'||kind==='DISCONNECTED')budgetOpportunity={};wake();");
        once('if(current){await current.accounting.wake();current.bridge?.synchronize();}', `if(current){
    if(current.observation()==='GAP'){current.bridge?.synchronize();await current.accounting.wake();return;}
    await current.accounting.wake();current.bridge?.synchronize();
   }`);
        once('const transport=accounting.transport({epoch:key,current:()=>authority.current(candidate),eligible:()=>authority.observe(realm,info.route).state===\'READY\',send:(...a)=>realm.fetch(...a)});',
            `const observation=()=>!stopped&&channel===ownerChannel
     ? reconciler.observation(candidate,ownerChannel) : 'INVALID';
   record.observation=observation;
   const currentForRead=()=>['READY','WAIT'].includes(observation())&&record.bridge?.allowDRead()===true;
   const transport=accounting.transport({epoch:key,current:currentForRead,eligible:()=>observation()==='READY',send:(...a)=>{
    if(!currentForRead()||observation()!=='READY')throw Error('D_SOURCE_EFFECT_DENIED');
    return realm.fetch(...a);
   }});`);
        once('const dev={diagnose,transport:', 'const dev={diagnose,observation,transport:');
    });
    edit('dev-d-reconcile', (once, read) => {
        once(' const attemptScopes=new WeakMap();', ` const attemptScopes=new WeakMap();
  const heldLifetime=300000;
  let disposed=false;
  function dropHeld(reason){
   const held=attempt?.held;
   if(!held)return;
   attempt.held=null;
   try{realm.clearTimeout(held.timer);}catch{}
   if(reason)report('D_RESULT','DENIED_POLICY',reason,attempt.identity);
  }
  function heldState(row, observed, nav){
   const held=row.held;
   if(!held)return null;
   let now;
   try{now=realm.performance.now();}catch{}
   if(!Number.isFinite(now)||now<held.checkedAt||now-held.receivedAt>=heldLifetime){
    dropHeld('DATA_HELD_EXPIRED');return null;
   }
   if(disposed||nav!==row.navigation||!['READY','WAIT'].includes(observed.state)||
       !exact.every(k=>observed.value[k]===row.identity[k])||
       dataChannel.receiptTime(held.result,row.operationId)!==held.receivedAt){
    dropHeld('DATA_HELD_INVALIDATED');return null;
   }
   held.checkedAt=now;
   return held;
  }
  function holdData(row,result,operation,previous){
   const stamp=dataChannel.receiptTime(result,operation);
   let now;
   try{now=realm.performance.now();}catch{}
   if(stamp===null||!Number.isFinite(now)||now<stamp||now-stamp>=heldLifetime||
       result?.status!=='OK'||result.targetId!==row.identity.targetId||result.mode!=='live')return false;
   if(attempt!==row||disposed||row.held||active!==previous||previous&&retired!==previous)return false;
   const held={result,previous,receivedAt:stamp,checkedAt:now,timer:null};
   row.held=held;
   try{held.timer=realm.setTimeout(()=>{
    if(attempt===row&&row.held===held)dropHeld('DATA_HELD_EXPIRED');
   },heldLifetime-(now-stamp));}
   catch{dropHeld('DATA_HELD_INVALIDATED');return false;}
   report('D_RESULT','WAIT_EXPECTED','DATA_HELD_MEDIA_WAIT',row.identity);
   return true;
  }`);
        once('  const observed=observeWithSnapshot();\n  const navigationState=navigation.sample(lastSnapshot.target);',
            `   if(disposed)return {state:'STALE_GENERATION'};
   const observed=observeWithSnapshot();
   const navigationState=navigation.sample(lastSnapshot.target);
   const held=attempt&&heldState(attempt,observed,navigationState);`);
        once('  if(pending)return pending;\n  const identity=observed.value;', `   if(pending)return pending;
   const identity=observed.value;
   if(held){
    const row=attempt;
    dropHeld();
    if(held.previous!==active||active&&(!receipt||retired!==active))return {state:'STALE_GENERATION'};
    const result=establish(held.result,observed,navigationState,identity,row.operationId,coordinator,receipt);
    if(result.state==='ADMITTED')report('D_RESULT','PASS','DATA_HELD_ADMITTED',identity);
    return result;
   }`);
        const source = read();
        const start = source.indexOf('   // DATA still must match the current source.');
        const end = source.indexOf('\n  })();try{return await pending;}', start);
        if (start < 0 || end < 0) throw Error('Source establishment anchor absent');
        const body = source.slice(start,end);
        once(body, '    return establish(result,latest,navigationState,identity,operationId,coordinator,receipt);');
        once(' function abandon(candidate) {', ' function establish(result,latest,navigationState,identity,operationId,coordinator,receipt){\n' +
            body + '\n }\n function abandon(candidate) {');
        once("   if(navigation.sample(lastSnapshot.target)!==navigationState||latest.state!=='READY'||!",
            `    if(disposed)return {state:'STALE_GENERATION'};
    if(outcome.kind==='VALID_DATA'&&latest.state==='WAIT'&&navigation.sample(lastSnapshot.target)===navigationState&&
        exact.every(k=>latest.value[k]===identity[k])&&(!active||receipt&&retired===active)&&
        holdData(candidateAttempt,outcome.result,operationId,active))return {state:'WAIT_MEDIA'};
    if(navigation.sample(lastSnapshot.target)!==navigationState||latest.state!=='READY'||!`);
        once('return Object.freeze({step,route,abandon});', `return Object.freeze({step,route,abandon,
    observation(candidate,channel){
     return !disposed&&candidate===active&&navigation.sample(authority.observeTarget(realm))===activeNavigation
      ? authority.observation(candidate,channel) : 'INVALID';
    },
    checkHeld(){
     if(!attempt?.held)return;
     const observed=observeWithSnapshot();
     heldState(attempt,observed,navigation.sample(lastSnapshot.target));
    },
    invalidateHeld(){dropHeld('DATA_HELD_INVALIDATED');},
    dispose(){disposed=true;dropHeld('DATA_HELD_INVALIDATED');}
   });`);
    });
    edit('acquisition-owner', once => {
        once('sourceProfile = null, dReport = null', 'sourceProfile = null, dReport = null, dObservation');
        once('    function facts() {\n        if (revoked) return null;', `    let gapSuspended=false,gapSeen=false,gapInvalidated=false;
    function canResumeGap(){
        return !revoked&&phase!=='TERMINAL'&&bootstrap==='ACCEPTED'&&!flight&&!pendingDelivery&&
            !observingSource&&cursor?.state==='UNUSED'&&!spent.has(cursor.value);
    }
    function facts(resumeGap = false) {
        if (revoked) return null;
        if(sourceProfile==='D_DEV'&&dObservation){
            const observation=gapInvalidated?'INVALID':dObservation();
            if(observation==='GAP'||gapSeen&&observation!=='INVALID'){
                if(!canResumeGap()){
                    dReport?.('SOURCE_READY','DENIED_POLICY','CURSOR_UNAVAILABLE_AFTER_GAP');
                    terminal('CURRENTNESS_INVALID');
                    return null;
                }
                if(!gapSuspended){
                    gapSuspended=true;
                    clearTimer('read');
                    phase='PAUSED';
                    dReport?.('SOURCE_READY','WAIT_EXPECTED','OBSERVATION_SUSPENDED');
                }
                if(observation==='GAP')return null;
            }
            if(observation==='INVALID'){
                if(gapSuspended)dReport?.('SOURCE_READY','DENIED_POLICY','OBSERVATION_TERMINATED');
                terminal('CURRENTNESS_INVALID');
                return null;
            }
            if(gapSuspended&&(observation!=='READY'||!resumeGap))return null;
        }`);
        once('        }\n        return f;\n    }\n    function associationCurrent', `        }
        if(gapSuspended){
            if(!eligible(f))return null;
            if(!canResumeGap()){terminal('CURRENTNESS_INVALID');return null;}
            gapSuspended=false;
            gapSeen=false;
            dReport?.('SOURCE_READY','PASS','OBSERVATION_RESUMED');
        }
        return f;
    }
    function associationCurrent`);
        once("        if (phase === 'TERMINAL') return false;\n        const f = facts();\n        if (!f) return false;\n        if (bootstrap !== 'ACCEPTED')",
            "        if (phase === 'TERMINAL') return false;\n        const f = facts(true);\n        if (!f) return false;\n        if (bootstrap !== 'ACCEPTED')");
        once('return Object.freeze({ openBootstrap, synchronize, isProductPresentationCurrent,', `return Object.freeze({ openBootstrap, synchronize, isProductPresentationCurrent,
        ...(sourceProfile==='D_DEV' ? {noteDObservation(value){
            if(revoked||phase==='TERMINAL')return;
            if(value==='GAP')gapSeen=true;
            else if(value==='INVALID'&&(gapSeen||gapSuspended))gapInvalidated=true;
        }, allowDRead:()=>!revoked&&phase!=='TERMINAL'&&!gapSuspended&&!gapSeen&&!gapInvalidated,
            allowDScheduler:()=>!gapSeen&&!gapSuspended&&!gapInvalidated&&dObservation?.()==='READY'&&!revoked&&phase!=='TERMINAL'} : {}),`);
        once('if (revoked || phase === \'TERMINAL\' || !identity || identity.document !== document',
            'if (gapSuspended || gapSeen || revoked || phase === \'TERMINAL\' || !identity || identity.document !== document');
    });
    edit('production-content', once => {
        once('owner = factory({ dReport: successor?dev?.diagnose:null,', 'owner = factory({ dObservation:successor?dev?.observation:undefined,dReport: successor?dev?.diagnose:null,');
        once('const actualOptions = { ...options, productMutationFence: productFence, prepareLaunch,',
            'const actualOptions = { ...options, productMutationFence: productFence, prepareLaunch,\n            ...(successor?{allowDScheduler:()=>owner?.allowDScheduler()===true}:{}),');
        once('            owner.synchronize();\n            if (owner.status().phase', '            owner.synchronize();\n            if(successor&&owner.allowDScheduler())registry?.pendingRuntime.resumeArms();\n            if (owner.status().phase');
        once('devIsSuccessor:!!successor, devMeta:', 'devIsSuccessor:!!successor, noteDObservation:value=>owner?.noteDObservation(value), allowDRead:()=>owner?.allowDRead()===true, devMeta:');
    });
    edit('dev-d-accounting', once => {
        once('const key=epoch+\':READ:\'+ ++serial;if(!encoded.ok||!await reserve(key,current,eligible))',
            'const key=epoch+\':READ:\'+ ++serial;if(!encoded.ok||!current()||!await reserve(key,current,eligible))');
        once("  if(store.beforeDispatch&&await store.beforeDispatch({key})!=='COMMITTED')",
            `  if(!current()){
   await store.noEmission?.({key});denied++;throw Error('READ_DENIED_NO_REFUND');
  }
  if(store.beforeDispatch&&await store.beforeDispatch({key})!=='COMMITTED')`);
        once('   const raw=await send(url,init);', `   const raw=await send(url,init);
   if(!current()){
    const localBodySettled=await cancelBody(raw);
    if(!localBodySettled)unsettledBodies.add(epoch);
    throw Object.assign(Error('D_SOURCE_EFFECT_DENIED'),{localBodySettled});
   }`);
        once('  // Keep the global local-flight accounting through actual body parsing.', `  if(!current()){
   await store.unknown(key);
   throw Object.assign(Error('D_SOURCE_EFFECT_DENIED'),{localBodySettled:false});
  }
  // Keep the global local-flight accounting through actual body parsing.`);
    });
    // Capacity is decided before allocating the attempt's node or Native effect.
    // Use the existing exact no-effect rejection contract for this Product path.
    edit('youtube-chat', once => {
        once("return { status: resumeAtMs === null ? 'drop' : 'wait', resumeAtMs };",
            "return { status: resumeAtMs === null ? 'drop' : productAttempt ? 'defer' : 'wait', resumeAtMs };");
    });
    edit('scheduler-runtime', once => {
        once('                mayArm: selection => {\n',
            '                mayArm: selection => {\n                    if(options.allowDScheduler?.()===false)return false;\n');
        once('            policy,\n            config,\n            ...(fence ?', '            policy,\n            config,\n            allowDScheduler:options.allowDScheduler,\n            ...(fence ?');
    });
    edit('scheduler-state-machine', once => {
        once('        mayArm,\n        prepareLaunch', '        mayArm,\n        allowDScheduler,\n        prepareLaunch');
        once('            if (closing || (typeof mayArm', "            if (allowDScheduler?.()===false) { nextArm=delay;return false; }\n            if (closing || (typeof mayArm");
        once('            timerHandle = null;\n            evaluateOpportunity(expectedGeneration);', `            timerHandle = null;
            if(allowDScheduler?.()===false){state=STATES.IDLE;nextArm=0;return;}
            evaluateOpportunity(expectedGeneration);`);
        once('            if (closing || nextArm === null ||', '            if (allowDScheduler?.()===false || closing || nextArm === null ||');
    });
    edit('d1-console', once => once(' ENTRY_SETUP_FAILED ', ' DATA_HELD_MEDIA_WAIT DATA_HELD_ADMITTED DATA_HELD_EXPIRED DATA_HELD_INVALIDATED OBSERVATION_SUSPENDED OBSERVATION_RESUMED OBSERVATION_TERMINATED CURSOR_UNAVAILABLE_AFTER_GAP ENTRY_SETUP_FAILED '));
    if (options.b1r === true) {
        edit('dev-d-reconcile', once => {
            once('sourceOpportunity,dataOpportunity,report=', 'sourceOpportunity,dataOpportunity,wake,report=');
            once('  const heldLifetime=300000;', `  const recoveryDelay=2000;
  function dropRecoveryWait(row,reason){
   const wait=row?.recoveryWait;
   if(!wait)return;
   row.recoveryWait=null;
   try{if(wait.timer!==null)realm.clearTimeout(wait.timer);}catch{}
   if(reason)report('D_DATA',reason==='B1R_CANCELLED'?'DENIED_POLICY':'ERROR_UNEXPECTED',reason,row.identity);
  }
  function recoveryClock(){
   try{
    const now=realm.performance.now();
    if(Number.isFinite(now)&&now>=0)return now;
   }catch{}
   return null;
  }
  function checkRecoveryClock(row,wait,timerFired=false){
   const now=recoveryClock();
   if(now===null||now<wait.checkedAt){
    dropRecoveryWait(row,'B1R_CLOCK_INVALID');return false;
   }
   wait.checkedAt=now;
   if(now-wait.startedAt<recoveryDelay){
    if(timerFired)dropRecoveryWait(row,'B1R_TIMER_EARLY');
    return false;
   }
   if(!wait.elapsed){
    wait.elapsed=true;
    report('D_DATA','PASS','B1R_WAIT_ELAPSED',row.identity);
   }
   return true;
  }
  function beginRecoveryWait(row){
   const now=recoveryClock();
   if(now===null||now+recoveryDelay<=now){
    report('D_DATA','ERROR_UNEXPECTED','B1R_CLOCK_INVALID',row.identity);return;
   }
   const wait={startedAt:now,checkedAt:now,timer:null,elapsed:false};
   row.recoveryWait=wait;
   try{
    wait.timer=realm.setTimeout(()=>{
     if(disposed||attempt!==row||row.recoveryWait!==wait)return;
     if(checkRecoveryClock(row,wait,true))wake();
    },recoveryDelay);
   }catch{dropRecoveryWait(row,'B1R_TIMER_FAILED');return;}
   if(row.recoveryWait===wait)report('D_DATA','WAIT_EXPECTED','B1R_WAIT_STARTED',row.identity);
  }
  function checkRecoveryWait(row,observed,nav){
   const wait=row?.recoveryWait;
   if(!wait)return;
   if(disposed||nav!==row.navigation||dataChannel.connection()!==row.connection||
       !['READY','WAIT'].includes(observed.state)||!exact.every(k=>observed.value[k]===row.identity[k])){
    dropRecoveryWait(row,'B1R_CANCELLED');return;
   }
   checkRecoveryClock(row,wait);
  }
  const heldLifetime=300000;`);
            once('   const held=attempt&&heldState(attempt,observed,navigationState);',
                '   checkRecoveryWait(attempt,observed,navigationState);\n   const held=attempt&&heldState(attempt,observed,navigationState);');
            once('   candidateAttempt.operationId=nextId();', `   if(candidateAttempt.lag){
    const wait=candidateAttempt.recoveryWait;
    if(!wait)return {state:'ATTEMPT_SPENT_DENY'};
    if(!wait.elapsed)return {state:'WAIT_SOURCE'};
    dropRecoveryWait(candidateAttempt);
   }
   candidateAttempt.operationId=nextId();`);
            once("candidateAttempt.stage='ELIGIBLE';candidateAttempt.lag=lag;candidateAttempt.after=sourceOpportunity();",
                "candidateAttempt.stage='ELIGIBLE';candidateAttempt.lag=lag;candidateAttempt.after=sourceOpportunity();\n     if(lag)beginRecoveryWait(candidateAttempt);");
            once('    invalidateHeld(){', `    checkRecoveryWait(){
     if(!attempt?.recoveryWait)return;
     const observed=observeWithSnapshot();
     checkRecoveryWait(attempt,observed,navigation.sample(lastSnapshot.target));
    },
    invalidateRecoveryWait(){dropRecoveryWait(attempt,'B1R_CANCELLED');},
    invalidateHeld(){`);
            once("dispose(){disposed=true;dropHeld('DATA_HELD_INVALIDATED');}",
                "dispose(){disposed=true;dropRecoveryWait(attempt,'B1R_CANCELLED');dropHeld('DATA_HELD_INVALIDATED');}");
        });
        edit('dev-d-client', once => {
            once('    reconciler?.checkHeld();', '    reconciler?.checkRecoveryWait();\n    reconciler?.checkHeld();');
            once("if(kind==='DISCONNECTED')reconciler?.invalidateHeld();",
                "if(kind==='DISCONNECTED'){reconciler?.invalidateRecoveryWait();reconciler?.invalidateHeld();}");
            once('authority,realm,dataChannel,navigation,sourceOpportunity:', 'authority,realm,dataChannel,navigation,wake,sourceOpportunity:');
        });
        edit('d1-console', once => once(' ENTRY_SETUP_FAILED ',
            ' B1R_WAIT_STARTED B1R_WAIT_ELAPSED B1R_CANCELLED B1R_CLOCK_INVALID B1R_TIMER_EARLY B1R_TIMER_FAILED ENTRY_SETUP_FAILED '));
    }
    return reader;
}

module.exports = {createReader};
