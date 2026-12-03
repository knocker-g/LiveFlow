'use strict';

const terminalReasons = ('REPLAY_ALIGNMENT_HOLD REPLAY_ALIGNMENT_INVALID REPLAY_AUTHORITY_INVALID REPLAY_CADENCE_INVALID '+
    'REPLAY_COVERAGE_RESPONSE_INVALID REPLAY_FOREGROUND_INVALID REPLAY_FOREGROUND_SEEK REPLAY_GRANT_INVALID REPLAY_MEDIA_INVALID '+
    'REPLAY_NAVIGATION_DRAIN REPLAY_NO_FRESH_CHAIN REPLAY_PAUSE_CLOSURE_INVALID REPLAY_PAUSED_IN_FLIGHT REPLAY_POLICY_DENIED '+
    'REPLAY_READ_FAILED REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE REPLAY_RESPONSE_INVALID REPLAY_SEEK_BEFORE_ADMISSION '+
    'REPLAY_TEMPORAL_INVALID REPLAY_TIMEOUT REPLAY_TRANSITION_INVALID CANCELLED CLOCK_INVALID CURRENTNESS_INVALID '+
    'HTTP_ERROR INVALID_REQUEST READ_FAILED READ_INVALIDATED TIMER_FAILED BOOTSTRAP_INVALID DELIVERY_LOST DEADLINE_EXPIRED').split(' ');

function allowlist(edit) {
    const reasons = [
        'H2_CURRENT H2_PREVIOUS_RETIRED H2_OTHER H2_TARGET_UNKNOWN H2_CURRENT_LIVE H2_CURRENT_REPLAY H2_RECOVERED_REPLAY',
        'H2_UNQUALIFIED H2_INVALID_RESULT H2_TARGET_MISMATCH H2_RECOVERY_DENIED H2_REPLAY_PROOF_SENT H2_NO_REPLAY_PROOF_SENT',
        'H2_SCHEMA_VALID H2_ROUTE_MATCH H2_DISPOSITION_VALID H2_DISPOSITION_INVALID H2_KEYS_INVALID H2_KEYS_VALID',
        'H2_REPLAY_PROOF_PRESENT H2_REPLAY_PROOF_ABSENT H2_RECEIPT_QUALIFIED H2_RECEIPT_REJECTED H2_TARGET_MATCH',
        'H2_SEEK_STARTED H2_SEEK_COMPLETED H2_INTENT_QUEUED H2_INTENT_REPLACED H2_REANCHOR_SELECTED H2_REANCHOR_BLOCKED',
        'H2_AUTHORITY_ELIGIBLE H2_NO_AUTHORITY H2_AUTHORITY_CONSUMED H2_CANDIDATE_ABSENT H2_CANDIDATE_CONSUMED H2_CANDIDATE_ALIAS',
        'H2_CANDIDATE_AMBIGUOUS H2_CANDIDATE_BOUNDS H2_CANDIDATE_PHASE H2_CANDIDATE_CURRENTNESS H2_SETTLEMENT_MISSING',
        'H2_AUTHORITY_RETAINED H2_AUTHORITY_REPLACED H2_CANDIDATE_INELIGIBLE H2_HEADERS_RECEIVED H2_MOVING_HANDOFF',
        'H2_CLAIM_COMMITTED H2_INVOCATION_CONFIRMED H2_NO_EMISSION_PROVEN H2_LOCAL_SETTLED H2_RECEIPT_READBACK',
        'H2_ALIGNMENT_EMPTY H2_ALIGNMENT_BEFORE H2_ALIGNMENT_CURRENT H2_ALIGNMENT_UNKNOWN H2_TERMINAL_UNKNOWN',
        terminalReasons.join(' ')
    ].join(' ');
    edit('d1-console', [
        ["UI BAR ANIMATION').split", "UI BAR ANIMATION H2_DATA_QUALIFICATION H2_TARGET_RELATION H2_REPLY H2_RECEIPT H2_SEEK H2_SEEK_AUTHORITY H2_REANCHOR H2_INTERRUPTED_READ H2_REPLAY_ALIGNMENT H2_REPLAY_TERMINAL').split"],
        ["BAR_ATTACHED ANIMATE_REQUESTED'", "BAR_ATTACHED ANIMATE_REQUESTED "+reasons+"'"]
    ]);
}

function applyWorker(edit) {
    allowlist(edit);
    edit('dev-b-authority', [
        ["now,predecessorTarget,recoveredReplay,requiredReplay", "now,predecessorTarget,recoveredReplay,h2RetiredTarget,requiredReplay"],
        ["  const previous=predecessorTarget();", `  const h2Prior=h2RetiredTarget();
  const h2Relation=answer?.status!=='OK'?'H2_TARGET_UNKNOWN':answer.targetId===targetId?'H2_CURRENT':
   answer.targetId===h2Prior?'H2_PREVIOUS_RETIRED':'H2_OTHER';
  report('H2_TARGET_RELATION',h2Relation==='H2_TARGET_UNKNOWN'?'UNKNOWN':'PASS',h2Relation,scope);
  report('H2_DATA_QUALIFICATION',qualified?'PASS':'DENIED_POLICY',
   qualified?(answer.mode==='live'?'H2_CURRENT_LIVE':sourceId===operationId?'H2_CURRENT_REPLAY':'H2_RECOVERED_REPLAY'):
    answer?.status!=='OK'?'H2_INVALID_RESULT':answer.targetId!==targetId?'H2_TARGET_MISMATCH':'H2_UNQUALIFIED',scope);
  const previous=predecessorTarget();`],
        ["    const status=await reserve({...input,allowPredecessorLag},trace);",
         `    const status=await reserve({...input,allowPredecessorLag},trace);
    if(sourceId!==operationId&&!['COMMITTED','DATA_SLOT_BUSY','DATA_CADENCE_WAIT'].includes(status))
     report('H2_DATA_QUALIFICATION',status==='UNKNOWN_DENY'?'UNKNOWN':'DENIED_POLICY','H2_RECOVERY_DENIED',scope);`],
        ["   report('D_DATA','STARTED','DATA_RECEIVED',scope);\n   function reply(result){", `   const h2RetiredTarget=()=>!closed&&lastAdmitted?.admitted&&lastAdmitted.revoked&&lastAdmitted.explicitlyRevoked===true
    ?lastAdmitted.targetId:undefined;
   report('D_DATA','STARTED','DATA_RECEIVED',scope);
   function reply(result){`],
        ["report('D_RESULT','PASS','RESULT_SENT',scope);}", "report('D_RESULT','PASS','RESULT_SENT',scope);report('H2_REPLY','PASS','H2_NO_REPLAY_PROOF_SENT',scope);}"],
        ["predecessorTarget:exactPredecessor,recoveredReplay,requiredReplay:", "predecessorTarget:exactPredecessor,recoveredReplay,h2RetiredTarget,requiredReplay:"],
        ["port.postMessage({kind:'D_RESULT',operationId,route,result:null,disposition:outcome.disposition});",
         "port.postMessage({kind:'D_RESULT',operationId,route,result:null,disposition:outcome.disposition});\n     report('H2_REPLY','PASS','H2_NO_REPLAY_PROOF_SENT',scope);"],
        ["if(result?.mode==='replay'&&sourceId!==operationId&&!recoveredReplay()){reply(null);return;}",
         "if(result?.mode==='replay'&&sourceId!==operationId&&!recoveredReplay()){report('H2_DATA_QUALIFICATION','DENIED_POLICY','H2_RECOVERY_DENIED',scope);reply(null);return;}"],
        ["     port.postMessage({kind:'D_RESULT',operationId,route,result,replayReady:true});",
         `     report('D_RESULT','PASS','RESULT_GENERATED',scope);
     port.postMessage({kind:'D_RESULT',operationId,route,result,replayReady:true});
     report('D_RESULT','PASS','RESULT_SENT',scope);
     report('H2_REPLY','PASS','H2_REPLAY_PROOF_SENT',scope);`]
    ]);
}

function applyContent(edit) {
    allowlist(edit);
    edit('dev-b-authority', [
        [`    if(entry.predecessorId===undefined||packet.disposition!=='PREDECESSOR_TARGET_LAG'||packet.result!==null||
       Reflect.ownKeys(packet).length!==5||!['tabId','frameId','documentId'].every(k=>route[k]===packet.route?.[k])){
     done({kind:'POLICY_DENIED'});return;
    }`, `    const h2Disposition=entry.predecessorId===undefined||packet.disposition!=='PREDECESSOR_TARGET_LAG'||packet.result!==null
     ?'H2_DISPOSITION_INVALID':Reflect.ownKeys(packet).length!==5?'H2_KEYS_INVALID':
      !['tabId','frameId','documentId'].every(k=>route[k]===packet.route?.[k])?'RESULT_ROUTE_MISMATCH':null;
    if(h2Disposition){
     report('H2_RECEIPT','DENIED_POLICY',h2Disposition,scope);
     report('H2_RECEIPT','DENIED_POLICY','H2_RECEIPT_REJECTED',scope);
     done({kind:'POLICY_DENIED'});return;
    }
    report('H2_RECEIPT','PASS','H2_DISPOSITION_VALID',scope);
    report('H2_RECEIPT','PASS','H2_KEYS_VALID',scope);
    report('H2_RECEIPT','PASS','H2_ROUTE_MATCH',scope);`],
        ["    report('D_RESULT',why==='RESULT_NULL'?'UNKNOWN':'DENIED_POLICY',why,scope);",
         `    report('H2_RECEIPT',why==='RESULT_NULL'?'UNKNOWN':'DENIED_POLICY',why,scope);
    if(c.valid)report('H2_RECEIPT','PASS','H2_SCHEMA_VALID',scope);
    report('H2_RECEIPT','DENIED_POLICY','H2_RECEIPT_REJECTED',scope);
    report('D_RESULT',why==='RESULT_NULL'?'UNKNOWN':'DENIED_POLICY',why,scope);`],
        [`   const replayReady=c.value.result.mode==='replay'&&packet.replayReady===true&&
     Reflect.ownKeys(packet).length===5&&c.value.result.targetId===scope.targetId;
    if(c.value.result.mode==='replay'&&!replayReady){done({kind:'POLICY_DENIED'});return;}`, `   report('H2_RECEIPT','PASS','H2_SCHEMA_VALID',scope);
   report('H2_RECEIPT','PASS','H2_ROUTE_MATCH',scope);
   let replayReady=false;
   if(c.value.result.mode==='replay'){
    let h2Reason;
    if(packet.replayReady!==true)h2Reason='H2_REPLAY_PROOF_ABSENT';
    else{
     report('H2_RECEIPT','PASS','H2_REPLAY_PROOF_PRESENT',scope);
     if(Reflect.ownKeys(packet).length!==5)h2Reason='H2_KEYS_INVALID';
     else{
      report('H2_RECEIPT','PASS','H2_KEYS_VALID',scope);
      if(c.value.result.targetId!==scope.targetId)h2Reason='H2_TARGET_MISMATCH';
      else report('H2_RECEIPT','PASS','H2_TARGET_MATCH',scope);
     }
    }
    if(h2Reason){
     report('H2_RECEIPT','DENIED_POLICY',h2Reason,scope);
     report('H2_RECEIPT','DENIED_POLICY','H2_RECEIPT_REJECTED',scope);
     done({kind:'POLICY_DENIED'});return;
    }
    replayReady=true;
   }`],
        ["   dataReceipts.set(result,{operationId:packet.operationId,route,channel,receivedAt,replayReady});done(classifyEnvelope(result));",
         "   dataReceipts.set(result,{operationId:packet.operationId,route,channel,receivedAt,replayReady});\n   report('H2_RECEIPT','PASS','H2_RECEIPT_QUALIFIED',scope);done(classifyEnvelope(result));"],
        ["function settleWithReadback(generation,operation,delay,permit,signal){", "function settleWithReadback(generation,operation,delay,permit,signal,h2Readback){"],
        ["receipt.delay===delay&&permit())resolve('COMMITTED');", "receipt.delay===delay&&permit()){h2Readback?.();resolve('COMMITTED');}"],
        ["settleWithReadback:({key,delay,permit,signal})=>settleWithReadback(generation,key,delay,permit,signal),",
         "settleWithReadback:({key,delay,permit,signal,h2Readback})=>settleWithReadback(generation,key,delay,permit,signal,h2Readback),"]
    ]);
    edit('dev-d-client', [
        ["const diagnose=(stage,result,reason)=>report(stage,result,reason,next.d4Scope??candidate);",
         "const diagnose=(stage,result,reason,scope)=>report(stage,result,reason,scope??next.d4Scope??candidate);"]
    ]);
    edit('dev-d-accounting', [
        ["if(store.beforeDispatch)report('READ_BEGIN','PASS','BEGIN_COMMITTED');",
         "if(store.beforeDispatch){report('READ_BEGIN','PASS','BEGIN_COMMITTED');retirement?.h2Account('PASS','BEGIN_COMMITTED');}"],
        ["permit:()=>retirement.canReadback(key,epoch)})", "permit:()=>retirement.canReadback(key,epoch),h2Readback:()=>retirement.h2Account('PASS','H2_RECEIPT_READBACK')})"],
        ...["'FETCH_FAILED');", "return payload;}catch(e){"].map(prefix=>[
            prefix+"if(store.beforeDispatch)report('READ_SETTLEMENT','UNKNOWN','POST_BEGIN_UNKNOWN');",
            prefix+"if(store.beforeDispatch){report('READ_SETTLEMENT','UNKNOWN','POST_BEGIN_UNKNOWN');retirement?.h2Account('UNKNOWN','POST_BEGIN_UNKNOWN');}"
        ])
    ]);
    applySeek(edit);
}

function applySeek(edit) {
    edit('acquisition-owner', [
        ["    function terminal(code) {\n        if (phase === 'TERMINAL') return false;",
         `    let h2SeekScope, h2ReplacesSeek=false;
    const h2ReanchorScopes=new WeakMap(), h2InterruptedScopes=new WeakMap();
    function h2Seek(stage,result,code,scope){
        if(privateReplay)dReport?.(stage,result,code,scope);
    }
    function h2Accounting(ticket,result,reason){
        const reanchor=h2ReanchorScopes.get(ticket), interrupted=h2InterruptedScopes.get(ticket);
        if(reanchor)h2Seek('H2_REANCHOR',result,reason,reanchor);
        else if(interrupted)h2Seek('H2_INTERRUPTED_READ',result,reason,interrupted);
    }
    function terminal(code) {
        if (phase === 'TERMINAL') return false;
        h2Seek('H2_REPLAY_TERMINAL',code==='REPLAY_NAVIGATION_DRAIN'?'WAIT_EXPECTED':'DENIED_POLICY',
            ${JSON.stringify(terminalReasons)}.includes(code)?code:'H2_TERMINAL_UNKNOWN',h2ReanchorScopes.get(flight)??flight??h2SeekScope);`],
        ["                    seekObserved = true; seekEpoch++;",
         `                    seekObserved = true; seekEpoch++;
                    h2SeekScope={};
                    if(flight&&!h2ReanchorScopes.has(flight))h2InterruptedScopes.set(flight,h2SeekScope);
                    h2ReplacesSeek=recovery?.reason==='SEEK'&&!flight;
                    h2Seek('H2_SEEK','STARTED','H2_SEEK_STARTED',h2SeekScope);`],
        ["                if (!event('SEEK_COMPLETED') || !queueRecovery('SEEK', f)) return false;",
         `                if (!event('SEEK_COMPLETED')) return false;
                h2Seek('H2_SEEK','PASS','H2_SEEK_COMPLETED',h2SeekScope);
                if (!queueRecovery('SEEK', f)) return false;`],
        [`            if (recovery || kind === 'REANCHOR') return false;
            if (!available(seekAuthority, 'REANCHOR') || !capability('REANCHOR', f)) {`,
         `            const h2Intent=reason==='SEEK'?h2SeekScope:undefined;
            if (recovery || kind === 'REANCHOR') {
                h2Seek('H2_REANCHOR','WAIT_EXPECTED','H2_REANCHOR_BLOCKED',h2Intent);return false;
            }
            const h2Available=available(seekAuthority, 'REANCHOR');
            h2Seek('H2_SEEK_AUTHORITY',h2Available?'PASS':'DENIED_POLICY',h2Available?'H2_AUTHORITY_ELIGIBLE':'H2_NO_AUTHORITY',h2Intent);
            if (!h2Available || !capability('REANCHOR', f)) {
                h2Seek('H2_REANCHOR','DENIED_POLICY','H2_REANCHOR_BLOCKED',h2Intent);`],
        ["            kind = 'REANCHOR'; due = time();\n            if (reason !== 'COVERAGE_HOLE')",
         `            kind = 'REANCHOR'; due = time();
            if(reason==='SEEK')h2Seek('H2_SEEK','PASS',h2ReplacesSeek?'H2_INTENT_REPLACED':'H2_INTENT_QUEUED',h2SeekScope);
            if (reason !== 'COVERAGE_HOLE')`],
        [`            if(!privateReplay||(ticket.kind==='BOOTSTRAP'?ticket.accepted:!ticket.accepted)||
               !token||token===next||registry.has(token)||seekAuthority&&seekAuthorityToken===token)return;`,
         `            const h2Candidate=(result,reason)=>h2Seek('H2_SEEK_AUTHORITY',result,reason,h2ReanchorScopes.get(ticket)??ticket);
            if(!privateReplay)return;
            if(ticket.kind==='BOOTSTRAP'?ticket.accepted:!ticket.accepted){h2Candidate('DENIED_POLICY','H2_CANDIDATE_PHASE');return;}
            if(!token){h2Candidate('UNKNOWN','H2_CANDIDATE_ABSENT');return;}
            if(token===next){h2Candidate('DENIED_POLICY','H2_CANDIDATE_ALIAS');return;}
            if(registry.has(token)){h2Candidate('DENIED_POLICY','H2_CANDIDATE_CONSUMED');return;}
            if(seekAuthority&&seekAuthorityToken===token){h2Candidate('PASS','H2_AUTHORITY_RETAINED');return;}`],
        ["if(continuations.filter(entry=>Object.hasOwn(entry??{},'playerSeekContinuationData')).length!==1)return;",
         "if(continuations.filter(entry=>Object.hasOwn(entry??{},'playerSeekContinuationData')).length!==1){h2Candidate('DENIED_POLICY','H2_CANDIDATE_AMBIGUOUS');return;}"],
        ["if(bytes===null||bytes>B2_POLICY.continuation)return;", "if(bytes===null||bytes>B2_POLICY.continuation){h2Candidate('DENIED_POLICY','H2_CANDIDATE_BOUNDS');return;}"],
        [`            if(settlement?.ticket!==ticket||settlement.owner!==originOwner||settlement.binding!==binding||
               !settlement.portCurrent()||!currentFlight(ticket))return;`, `            if(settlement?.ticket!==ticket||settlement.owner!==originOwner||settlement.binding!==binding){
                h2Candidate('DENIED_POLICY','H2_SETTLEMENT_MISSING');return;
            }
            if(!settlement.portCurrent()||!currentFlight(ticket)){h2Candidate('DENIED_POLICY','H2_CANDIDATE_CURRENTNESS');return;}`],
        ["if(ticket.kind==='BOOTSTRAP'?media?.paused!==false:media?.paused!==false&&!pausedResponse(ticket,media))return;",
         "if(ticket.kind==='BOOTSTRAP'?media?.paused!==false:media?.paused!==false&&!pausedResponse(ticket,media)){h2Candidate('DENIED_POLICY','H2_CANDIDATE_CURRENTNESS');return;}"],
        ["                replaySeekEvidence=previousEvidence;\n                invalidate(candidate);",
         "                h2Candidate('DENIED_POLICY','H2_CANDIDATE_INELIGIBLE');\n                replaySeekEvidence=previousEvidence;\n                invalidate(candidate);"],
        ["            seekAuthorityToken=token;\n        }\n        async function executeReplay",
         "            seekAuthorityToken=token;\n            h2Candidate('PASS','H2_AUTHORITY_REPLACED');\n        }\n        async function executeReplay"],
        ["            const requestGrant = grant || authorize(authority, type, f);",
         `            const h2Selected=type==='REANCHOR'?(recoveryReason==='SEEK'?h2SeekScope:{}):undefined;
            if(h2Selected)h2Seek('H2_REANCHOR','STARTED','H2_REANCHOR_SELECTED',h2Selected);
            const requestGrant = grant || authorize(authority, type, f);`],
        ["                ticket.cadencePrevious=previous;\n            early = false;", `                ticket.cadencePrevious=previous;
            if(h2Selected){
                h2ReanchorScopes.set(ticket,h2Selected);
                h2Seek('H2_SEEK_AUTHORITY','PASS','H2_AUTHORITY_CONSUMED',h2Selected);
            }
            early = false;`],
        ["                ticket.headers=true;", "                ticket.headers=true;\n                if(h2Selected)h2Seek('H2_REANCHOR','PASS','H2_HEADERS_RECEIVED',h2Selected);"],
        ["if (!validation.ok) { terminal('REPLAY_RESPONSE_INVALID'); return; }", `if (!validation.ok) {
                    if(h2Selected)h2Seek('H2_REPLAY_ALIGNMENT','DENIED_POLICY','REPLAY_RESPONSE_INVALID',h2Selected);
                    terminal('REPLAY_RESPONSE_INVALID'); return;
                }`],
        ["                    const relation = core.summarizePlayerSeekDiagnosticResponse(payload, offset).responseOffsetRelation;",
         `                    const relation = core.summarizePlayerSeekDiagnosticResponse(payload, offset).responseOffsetRelation;
                    h2Seek('H2_REPLAY_ALIGNMENT',relation==='UNKNOWN'?'UNKNOWN':'PASS',
                        relation==='NO_TIMESTAMPED_ACTIONS'?'H2_ALIGNMENT_EMPTY':relation==='ALL_BEFORE_TARGET'?'H2_ALIGNMENT_BEFORE':
                        relation==='CROSSES_TARGET'||relation==='ALL_NEAR_OR_AFTER_TARGET'?'H2_ALIGNMENT_CURRENT':'H2_ALIGNMENT_UNKNOWN',h2Selected);`],
        ["            if (selection.due.length) { bridged += selection.due.length; publishBatch(selection.due, slots?.due); }",
         `            if (selection.due.length) { bridged += selection.due.length; publishBatch(selection.due, slots?.due);
                const h2Handoff=h2ReanchorScopes.get(recoveredResponse?.ticket);
                if(h2Handoff)h2Seek('H2_REANCHOR','PASS','H2_MOVING_HANDOFF',h2Handoff);
            }`],
        ["            noteClaim(status){", `            h2Account(result,reason){h2Accounting(ticket,result,reason);},
            noteClaim(status){`],
        ["                    audit.claimStatus=status;", `                    audit.claimStatus=status;
                    if(status==='NO_DEBIT')h2Accounting(ticket,'WAIT_EXPECTED','NO_DEBIT');
                    if(status==='COMMITTED')h2Accounting(ticket,'PASS','H2_CLAIM_COMMITTED');`],
        [`                if(flight===ticket&&ticket.valid&&!revoked&&key===operation&&epoch===epochId&&portCurrent())
                    ticket.dispatch=Object.freeze({operation,epoch,portCurrent});`, `                if(flight===ticket&&ticket.valid&&!revoked&&key===operation&&epoch===epochId&&portCurrent()){
                    ticket.dispatch=Object.freeze({operation,epoch,portCurrent});
                    h2Accounting(ticket,'PASS','H2_INVOCATION_CONFIRMED');
                }`],
        ["outcome:'POST_BEGIN_NO_FETCH',portCurrent,interruption:privateLive?'LIVE_NAVIGATION':audit.preBeginInterruption??null});",
         "outcome:'POST_BEGIN_NO_FETCH',portCurrent,interruption:privateLive?'LIVE_NAVIGATION':audit.preBeginInterruption??null});\n                h2Accounting(ticket,'PASS','H2_NO_EMISSION_PROVEN');"],
        ["operation,epoch,outcome,portCurrent,interruption:privateLive?'LIVE_NAVIGATION':audit.preBeginInterruption??null});",
         "operation,epoch,outcome,portCurrent,interruption:privateLive?'LIVE_NAVIGATION':audit.preBeginInterruption??null});\n                h2Accounting(ticket,'PASS','H2_NO_EMISSION_PROVEN');"],
        ["            confirmSettlement(operation,epoch,portCurrent,payload){",
         "            confirmSettlement(operation,epoch,portCurrent,payload){\n                h2Accounting(ticket,'PASS','H2_LOCAL_SETTLED');"]
    ]);
}

module.exports={applyWorker,applyContent};
