'use strict';

function worker(edit) {
    edit('persistent-store.cjs', [
        ['targetId, allowPredecessorLag}, trace)', 'targetId, allowPredecessorLag, allowDiscovery}, trace)'],
        ["allowPredecessorLag === true && before.result === 'PREDECESSOR_TARGET_LAG')",
         "allowPredecessorLag === true && before.result === 'PREDECESSOR_TARGET_LAG' || allowDiscovery === true && before.result === 'SOURCE_DISCOVERY_ABSENCE')"],
        ["'PREDECESSOR_TARGET_LAG', 'DENIED'].includes(result)", "'PREDECESSOR_TARGET_LAG', 'SOURCE_DISCOVERY_ABSENCE', 'DENIED'].includes(result)"],
        ["['SOURCE_NOT_READY', 'PREDECESSOR_TARGET_LAG'].includes(result)", "['SOURCE_NOT_READY', 'PREDECESSOR_TARGET_LAG', 'SOURCE_DISCOVERY_ABSENCE'].includes(result)"]
    ]);
    edit('dev-b-authority', [
        ['predecessorTarget,recoveredReplay,requiredReplay=false', 'predecessorTarget,recoveredReplay,isDiscoveryParent=()=>false,isDiscoveryChild=()=>false,discoveryChildRequest=false,requiredReplay=false'],
        ['let used=false,answer=null,sawEnvelope=false,verdict=null,completedAt=null;', 'let used=false,answer=null,sawEnvelope=false,verdict=null,completedAt=null,barAbsent=false;'],
        ['operationId,trace:(stage,outcome,why)=>report(stage,outcome,why,scope),',
         "operationId,trace:(stage,outcome,why)=>{if(stage==='MAIN_EXTRACT'&&why==='IS_CONVERSATION_BAR_MISSING')barAbsent=true;report(stage,outcome,why,scope);},"],
        ["const qualified=answer?.status==='OK'", "const qualified=(!discoveryChildRequest||isDiscoveryChild()&&answer?.mode==='replay')&&answer?.status==='OK'"],
        ["||!requiredReplay&&recoveredReplay()", "||!requiredReplay&&(recoveredReplay()||isDiscoveryChild())"],
        ["const state=qualified?'READY':lag?'PREDECESSOR_TARGET_LAG':",
         "const absence=barAbsent&&isDiscoveryParent()&&answer?.stage==='MAIN'&&answer.code==='INVALID_SOURCE';\n  const state=qualified?'READY':lag?'PREDECESSOR_TARGET_LAG':absence?'SOURCE_DISCOVERY_ABSENCE':"],
        ["return lag?{disposition:'PREDECESSOR_TARGET_LAG'}:", "return absence?{disposition:'SOURCE_DISCOVERY_ABSENCE'}:lag?{disposition:'PREDECESSOR_TARGET_LAG'}:"],
        ['lagParent=null,inFlightLag=null;', 'lagParent=null,inFlightLag=null,discoveryParent=null,inFlightDiscovery=null,inFlightDiscoveryInitial=null;'],
        ['[lagParent,inFlightLag]', '[lagParent,inFlightLag,discoveryParent,inFlightDiscovery,inFlightDiscoveryInitial]'],
        ['if(proof?.child===request.operationId)proof.cancelled=true;',
         'if(proof&&(proof.child===request.operationId||(proof===discoveryParent||proof===inFlightDiscoveryInitial)&&proof.sourceId===request.operationId))proof.cancelled=true;'],
        ['lastAdmitted=record;lagParent=null;', 'lastAdmitted=record;lagParent=null;discoveryParent=null;'],
        ['transitionFrom=request?.transitionFrom;', 'transitionFrom=request?.transitionFrom,discovery=request?.discovery;\n   const discoveryField=!!request&&Object.hasOwn(request,"discovery");'],
        ['+Number(transitionFrom!==undefined)||', '+Number(transitionFrom!==undefined)+Number(discoveryField)||\n       (discoveryField&&(discovery!==true||predecessorId!==undefined||transitionFrom!==undefined||lastAdmitted!==null))||'],
        ['   const transition=transitionFrom===undefined?', [
            '   const discoveryInitial=discovery===true&&sourceId===operationId;',
            '   const discoveryChild=discovery===true&&sourceId!==operationId;',
            '   const initialProof=discoveryInitial?{sourceId,targetId}:null;',
            '   const proof=discoveryChild?discoveryParent:null;',
            '   const exactDiscovery=()=>!closed&&lastAdmitted===null&&proof?.sourceId===sourceId&&proof.targetId===targetId&&',
            '      (proof.child===undefined||proof.child===operationId)&&!proof.cancelled;',
            "   if(discoveryChild&&!exactDiscovery()){port.postMessage({kind:'D_RESULT',operationId,route,result:null});return;}",
            '   const transition=transitionFrom===undefined?'
        ].join('\n')],
        ['let committedLag=null;', 'let committedLag=null,committedDiscovery=false;'],
        ['    const lag=lagParent;', [
            "    if(discoveryChild&&!exactDiscovery())return 'UNKNOWN_DENY';",
            '    if(discoveryChild){proof.child=operationId;inFlightDiscovery=proof;}',
            '    if(initialProof)inFlightDiscoveryInitial=initialProof;',
            '    const lag=lagParent;'
        ].join('\n')],
        ['const allowPredecessorLag=exactLag(lag);', 'const allowPredecessorLag=!discovery&&exactLag(lag);'],
        ['reserve({...input,allowPredecessorLag},trace);', 'reserve({...input,allowPredecessorLag,allowDiscovery:discoveryChild},trace);'],
        ['     if(allowPredecessorLag)committedLag=lag;', '     if(allowPredecessorLag)committedLag=lag;\n     committedDiscovery=discoveryChild;\n     if(sourceId===operationId||discoveryChild)discoveryParent=null;'],
        ["    return status;\n   }\n   report('D_DATA','STARTED','DATA_RECEIVED',scope);",
         "    if(status==='COMMITTED'&&((discoveryChild&&!exactDiscovery())||initialProof?.cancelled))return 'UNKNOWN_DENY';\n    return status;\n   }\n   report('D_DATA','STARTED','DATA_RECEIVED',scope);"],
        ['recoveredReplay,requiredReplay:transitionFrom!==undefined,report,scope', 'recoveredReplay,discoveryChildRequest:discoveryChild,isDiscoveryParent:()=>discoveryInitial&&!initialProof.cancelled&&!closed&&lastAdmitted===null,\n      isDiscoveryChild:()=>committedDiscovery&&exactDiscovery(),requiredReplay:transitionFrom!==undefined,report,scope'],
        ["    if(outcome?.disposition==='PREDECESSOR_TARGET_LAG'){", [
            "    if(outcome?.disposition==='SOURCE_DISCOVERY_ABSENCE'){",
            '     if(closed||!discoveryInitial||initialProof.cancelled||lastAdmitted!==null){reply(null);return;}',
            '     discoveryParent=initialProof;',
            "     port.postMessage({kind:'D_RESULT',operationId,route,result:null,disposition:'SOURCE_DISCOVERY_ABSENCE'});return;",
            '    }',
            '    if(discoveryChild&&(!committedDiscovery||!exactDiscovery()||outcome?.qualified!==true)){reply(null);return;}',
            "    if(outcome?.disposition==='PREDECESSOR_TARGET_LAG'){"
        ].join('\n')],
        ["sourceId!==operationId&&!recoveredReplay()", "sourceId!==operationId&&!recoveredReplay()&&!(committedDiscovery&&exactDiscovery())"],
        ['inFlightLag=null;pending=false;', 'inFlightLag=null;inFlightDiscovery=null;inFlightDiscoveryInitial=null;pending=false;']
    ]);
}

function content(edit) {
    edit('dev-b-authority', [
        ['request(operationId,scope,sourceId,predecessorId,transitionFrom)', 'request(operationId,scope,sourceId,predecessorId,transitionFrom,discovery)'],
        ['pending.set(operationId,{done,scope,predecessorId});', 'pending.set(operationId,{done,scope,predecessorId,discovery:discovery===true&&operationId===sourceId});'],
        ['...(transitionFrom===undefined?{}:{transitionFrom})', '...(transitionFrom===undefined?{}:{transitionFrom}),...(discovery===true?{discovery:true}:{})'],
        ["   if(Object.hasOwn(packet,'disposition')){", [
            "   if(packet.disposition==='SOURCE_DISCOVERY_ABSENCE'){",
            '    const valid=entry.discovery&&packet.result===null&&Reflect.ownKeys(packet).length===5&&',
            "      ['tabId','frameId','documentId'].every(k=>route[k]===packet.route?.[k]);",
            "    done({kind:valid?'SOURCE_DISCOVERY_ABSENCE':'POLICY_DENIED'});return;",
            '   }',
            "   if(Object.hasOwn(packet,'disposition')){"
        ].join('\n')]
    ]);
    edit('dev-d-client', [
        ['    reconciler?.checkRecoveryWait();', '    reconciler?.checkDiscovery();\n    reconciler?.checkRecoveryWait();'],
        ["if(kind==='DISCONNECTED'){managementUI", "if(kind==='DISCONNECTED'){reconciler?.invalidateDiscovery();managementUI"]
    ]);
    edit('dev-d-reconcile', [
        ['let current,lastWatch;', 'let current,lastWatch,continuous=true;'],
        ['if (target === undefined) return null;', 'if (target === undefined) { if(current)continuous=false; return null; }'],
        ['current = {target, previousWatch:', 'current = {target, priorObserved: current, previousWatch:'],
        ['return {sample, hint};', 'return {sample,hint,observed:()=>continuous?current:null};'],
        ['let active=null,activeNavigation=null,pending=null,attempt=null,retired=null, observedTarget, routeScope={};',
         'let active=null,activeNavigation=null,pending=null,attempt=null,retired=null, observedTarget, routeScope={};\n const originalConnection=dataChannel.connection();let discoveryClosed=false;'],
        [' function cancelWaiting(){', [
            ' function invalidateDiscovery(){',
            '  discoveryClosed=true;checkDiscovery();',
            ' }',
            ' function checkDiscovery(){',
            '  if(!attempt?.discovery||attempt.discoveryInvalid)return;',
            '  if(discoveryClosed||navigation.observed()!==attempt.navigation||dataChannel.connection()!==originalConnection){',
            '   attempt.discoveryInvalid=true;',
            '   if(originalConnection?.closed===false)originalConnection.cancelData(attempt.operationId);',
            '   attempt.waiting=false;attempt.finished=true;',
            '  }',
            ' }',
            ' function cancelWaiting(){'
        ].join('\n')],
        ['   const transition=modeTransition?.owner===active?', '   checkDiscovery();\n   const transition=modeTransition?.owner===active?'],
        ['   attempt={identity,navigation:navigationState,sourceId,operationId:sourceId,predecessor,connection,', [
            '   const prior=navigationState.priorObserved, discovery=!discoveryClosed&&!active&&!predecessor&&!sameTargetTransition&&',
            '      !!originalConnection&&connection===originalConnection&&navigation.observed()===navigationState&&',
            '      typeof prior?.target==="string"&&prior.target!==identity.targetId&&',
            '      attempt?.navigation===prior&&attempt.connection===originalConnection;',
            '   attempt={identity,navigation:navigationState,sourceId,operationId:sourceId,predecessor,connection,discovery,'
        ].join('\n')],
        ['  const candidateAttempt=attempt,{sourceId}=candidateAttempt;', '  const candidateAttempt=attempt,{sourceId}=candidateAttempt;\n  if(candidateAttempt.discoveryInvalid)return {state:"ATTEMPT_SPENT_DENY"};'],
        ['candidateAttempt.transition?.binding.operationId),latest=', 'candidateAttempt.transition?.binding.operationId,candidateAttempt.discovery&&(candidateAttempt.stage==="INITIAL"||candidateAttempt.discoveryChild)),latest='],
        ["    if(disposed)return {state:'STALE_GENERATION'};", "    if(disposed||candidateAttempt.discoveryInvalid||candidateAttempt.discovery&&dataChannel.connection()!==originalConnection)return {state:'STALE_GENERATION'};"],
        ["    const waiting=outcome.kind==='WAIT_SOURCE'||lag;", "    const discovery=candidateAttempt.discovery&&outcome.kind==='SOURCE_DISCOVERY_ABSENCE'&&navigation.observed()===navigationState;\n    const waiting=outcome.kind==='WAIT_SOURCE'||lag||discovery;"],
        ["candidateAttempt.stage='ELIGIBLE';candidateAttempt.lag=lag;", "candidateAttempt.stage='ELIGIBLE';candidateAttempt.discoveryChild=discovery;candidateAttempt.lag=lag;"],
        ['active=c;activeH1=h1;', 'discoveryClosed=true;active=c;activeH1=h1;'],
        ['return Object.freeze({step,route,abandon,modeHint,', 'return Object.freeze({step,route,abandon,modeHint,checkDiscovery,invalidateDiscovery,']
    ]);
}

function cancelSettlement(edit) {
    edit('bootstrap-coordinator', [
        ['consumePermit, nativeMode', 'consumePermit, noteConversationBarAbsence, nativeMode'],
        ["            trace('MAIN_EXTRACT', 'DENIED_POLICY', checked.value.code);",
         "            if (checked.value.code === 'IS_CONVERSATION_BAR_MISSING') noteConversationBarAbsence?.();\n            trace('MAIN_EXTRACT', 'DENIED_POLICY', checked.value.code);"]
    ]);
    edit('dev-b-authority', [
        ['completedAt=null,barAbsent=false;', 'completedAt=null,barAbsent=false,mainInvoked=false,dispatchExcluded=false;'],
        ["operationId,trace:(stage,outcome,why)=>{if(stage==='MAIN_EXTRACT'&&why==='IS_CONVERSATION_BAR_MISSING')barAbsent=true;report(stage,outcome,why,scope);},",
         'operationId,noteConversationBarAbsence:()=>{barAbsent=true;},trace:(stage,outcome,why)=>report(stage,outcome,why,scope),'],
        ['  const results=await api.scripting.executeScript(request);',
         "  if(dispatchExcluded)throw Error('DATA dispatch excluded');\n  mainInvoked=true;\n  const results=await api.scripting.executeScript(request);"],
        ["  if(verdict!=='COMMITTED')return {result:answer};", [
            "  if(verdict==='CANCELLED_AFTER_RESERVE'){",
            '   // The original one-use Courier has returned without a permit.',
            '   dispatchExcluded=true;',
            '   if(mainInvoked)return {result:null};',
            '   const terminalAt=now();',
            "   if(await settle({route,operationId,result:'DENIED',completedAt:terminalAt})!=='COMMITTED'){",
            "    report('DATA_STORE','UNKNOWN','DATA_SETTLEMENT_UNKNOWN',scope);return {result:null};",
            '   }',
            "   report('DATA_STORE','PASS','DATA_LOCAL_SETTLED',scope);return {result:null};",
            '  }',
            "  if(verdict!=='COMMITTED')return {result:answer};"
        ].join('\n')],
        ["    if(status==='COMMITTED'&&((discoveryChild&&!exactDiscovery())||initialProof?.cancelled))return 'UNKNOWN_DENY';",
         "    if(status==='COMMITTED'&&((discoveryChild&&!exactDiscovery())||initialProof?.cancelled)){\n     if(!closed&&(discoveryChild&&proof.cancelled||initialProof?.cancelled))return 'CANCELLED_AFTER_RESERVE';\n     return 'UNKNOWN_DENY';\n    }"]
    ]);
}

function waitForReadiness(edit) {
    edit('dev-d-reconcile', [
        ["   if(candidateAttempt.lag){\n    const wait=candidateAttempt.recoveryWait;",
         "   if(candidateAttempt.lag||candidateAttempt.discoveryChild){\n    const wait=candidateAttempt.recoveryWait;"],
        ['if(lag)beginRecoveryWait(candidateAttempt);', 'if(lag||discovery)beginRecoveryWait(candidateAttempt);'],
        ['   attempt.discoveryInvalid=true;', "   attempt.discoveryInvalid=true;\n   dropRecoveryWait(attempt,'B1R_CANCELLED');"]
    ]);
}

module.exports={worker,content,cancelSettlement,waitForReadiness};
