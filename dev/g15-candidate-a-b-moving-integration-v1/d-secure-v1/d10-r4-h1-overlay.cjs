'use strict';

const terminal = ('CURRENTNESS_INVALID CANCELLED READ_INVALIDATED REPLAY_TIMEOUT REPLAY_NAVIGATION_DRAIN '+
    'REPLAY_PAUSED_IN_FLIGHT REPLAY_READ_FAILED REPLAY_POLICY_DENIED REPLAY_ASSOCIATION_INVALID REPLAY_TRANSITION_INVALID '+
    'REPLAY_ALIGNMENT_INVALID REPLAY_ALIGNMENT_HOLD REPLAY_FOREGROUND_INVALID REPLAY_FOREGROUND_SEEK REPLAY_SEEK_BEFORE_ADMISSION '+
    'REPLAY_TEMPORAL_INVALID REPLAY_MEDIA_INVALID REPLAY_AUTHORITY_INVALID REPLAY_GRANT_INVALID REPLAY_RESPONSE_INVALID '+
    'REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE REPLAY_COVERAGE_RESPONSE_INVALID REPLAY_NO_FRESH_CHAIN REPLAY_CADENCE_INVALID '+
    'REPLAY_PAUSE_CLOSURE_INVALID HTTP_ERROR CLOCK_INVALID TIMER_FAILED INVALID_REQUEST INVALID_RESPONSE READ_FAILED '+
    'DEADLINE_EXPIRED BOOTSTRAP_INVALID DELIVERY_LOST CURSOR_UNAVAILABLE CURSOR_SPENT_HIDDEN MEDIA_UNAVAILABLE CURSOR_REPEATED').split(' ');
const l1 = ('OWNER_PENDING NATIVE_SETTLEMENT_PENDING SCOPE_PENDING READ_PENDING RENDERER_PENDING '+
    'READ_ACCOUNTING_UNKNOWN NATIVE_OR_CLEANUP_UNKNOWN IDENTITY_UNKNOWN PENDING_UNKNOWN RENDERER_UNKNOWN '+
    'REGISTRY_UNKNOWN SCOPE_UNKNOWN OWNER_UNKNOWN UNKNOWN_DENY TEARDOWN_FAILED SCOPE_BINDING_UNKNOWN '+
    'COMMIT_RIGHTS_REMAIN PRESENTATION_ROOT_UNKNOWN READ_RECEIPT_UNKNOWN CALLBACK_ACCOUNTING_UNKNOWN INSPECTION_UNKNOWN').split(' ');

const stages = Object.freeze({
    FIRST_FAILURE:'DENIED_POLICY', OWNER_FACTS:'DENIED_POLICY', OWNER_TERMINAL:'DENIED_POLICY',
    RETIREMENT_START:'STARTED', FULL_L1_WAIT:'WAIT_EXPECTED', FULL_L1_DENIED:'DENIED_POLICY',
    FULL_L1_PASS:'PASS', LOCAL_TRANSPORT_WAIT:'WAIT_EXPECTED', LOCAL_TRANSPORT_EXIT:'PASS',
    RETIREMENT_COMPLETE:'PASS', ATTEMPT_DENIAL:'DENIED_POLICY'
});
const reasons = [...new Set([
    ...('WATCH_ZERO WATCH_MULTIPLE PLAYER_ZERO PLAYER_MULTIPLE VIDEO_ZERO VIDEO_MULTIPLE OWNERSHIP_INVALID MINIPLAYER '+
        'SOURCE_OBSERVATION_UNKNOWN WATCH_NOT_UNIQUE PLAYER_NOT_UNIQUE VIDEO_NOT_UNIQUE NONWATCH '+
        'REFERENCE_DOCUMENT REFERENCE_WATCH REFERENCE_PLAYER REFERENCE_VIDEO REFERENCE_TARGET '+
        'NAVIGATION_MISMATCH ORIGINAL_PORT_CLOSED CHANNEL_MISMATCH RECEIPT_MISMATCH REVOKED OWNER_DISPOSED '+
        'MODE_TRANSITION READ_FACTS_THROW OWNER_FACTS_INVALID OWNER_TERMINAL_UNKNOWN '+
        'RETIREMENT_STARTED COORDINATOR_MISSING FULL_L1_RECEIPT FULL_L1_REASON_UNKNOWN '+
        'WAIT_LOCAL_TRANSPORT LOCAL_TRANSPORT_CLEAR RETIREMENT_COMPLETED ATTEMPT_ALREADY_USED RECOVERY_EXHAUSTED').split(' '),
    ...terminal,...l1
])];
const fixed = (value,allowed,fallback)=>JSON.stringify(allowed)+'.includes('+value+')?'+value+':'+JSON.stringify(fallback);
const denied = (test, reason, value='false') =>
    'if('+test+'){h1?.("FIRST_FAILURE",'+JSON.stringify(reason)+');return '+value+';}';

function applyContent(edit) {
    edit('d1-console', [
        ["'WATCH_CANDIDATES PLAYER_CANDIDATES SOURCE_READY", "'"+Object.keys(stages).map(stage=>'R4_H1_'+stage).join(' ')+" WATCH_CANDIDATES PLAYER_CANDIDATES SOURCE_READY"],
        [' ENTRY_SETUP_FAILED ', ' '+reasons.join(' ')+' ENTRY_SETUP_FAILED ']
    ]);
    edit('dev-b-authority', [
        ['function observe(realm,route,snapshot,replay=false){','function observe(realm,route,snapshot,replay=false,h1){'],
        ["if(count!==1){reason=top?'WATCH_NOT_UNIQUE':isVideo?'VIDEO_NOT_UNIQUE':'PLAYER_NOT_UNIQUE';throw Error('AMBIGUOUS');}",
         "if(count!==1){reason=top?'WATCH_NOT_UNIQUE':isVideo?'VIDEO_NOT_UNIQUE':'PLAYER_NOT_UNIQUE';\n"+
         "    if(h1&&(count===0||Number.isSafeInteger(count)&&count>1))\n"+
         "     h1('FIRST_FAILURE',(top?'WATCH':isVideo?'VIDEO':'PLAYER')+(count===0?'_ZERO':'_MULTIPLE'));\n"+
         "    throw Error('AMBIGUOUS');}"],
        ["}catch{return {state:'UNKNOWN',reason};}",
         "}catch{h1?.('FIRST_FAILURE',reason==='OWNERSHIP'?'OWNERSHIP_INVALID':reason);return {state:'UNKNOWN',reason};}"],
        ["return !v.revoked&&data?.replayReady===true&&data.used===true&&data.channel?.closed===false&&scope?.channel()===data.channel&&scope.current();",
         "const h1=scope?.h1;\n   "+[
             denied('v.revoked','REVOKED'),denied('data?.replayReady!==true||data.used!==true','RECEIPT_MISMATCH'),
             denied('data.channel?.closed!==false','ORIGINAL_PORT_CLOSED'),denied('scope?.channel()!==data.channel','CHANNEL_MISMATCH')
         ].join('\n   ')+"\n   return scope.current();"],
        ["function current(c){const v=candidates.get(c);if(v?.mode==='replay'&&!replayCurrent(v))return false;if(!v||!v.live||v.realm.document!==v.document)return false;const s=observe(v.realm,v.route);return ['READY','WAIT'].includes(s.state)&&['document','watch','player','video','targetId'].every(k=>s.value[k]===v[k]);}",
         "function h1References(value,v,h1){\n   return ['document','watch','player','video','targetId'].every(k=>{\n"+
         "    const exact=value[k]===v[k];\n    if(!exact&&h1)h1('FIRST_FAILURE','REFERENCE_'+(k==='targetId'?'TARGET':k.toUpperCase()));\n    return exact;\n   });\n }\n"+
         " function current(c){\n   const v=candidates.get(c),h1=v?.replayScope?.h1;\n"+
         "   if(v?.mode==='replay'&&!replayCurrent(v))return false;\n   "+[
             denied('!v||!v.live','REVOKED'),denied('v.realm.document!==v.document','REFERENCE_DOCUMENT')
         ].join('\n   ')+"\n   const s=observe(v.realm,v.route,undefined,false,h1);\n   "+
         denied("s.state==='NONWATCH'",'NONWATCH')+"\n   return ['READY','WAIT'].includes(s.state)&&h1References(s.value,v,h1);\n }"],
        ["const v=candidates.get(c),receipt=dataReceipts.get(v?.result);\n if(!v?.live||channel?.closed!==false||receipt?.channel!==channel||v.realm.document!==v.document)return 'INVALID';",
         "const v=candidates.get(c),receipt=dataReceipts.get(v?.result),h1=v?.replayScope?.h1;\n  "+[
             denied('!v?.live','REVOKED',"'INVALID'"),denied('channel?.closed!==false','ORIGINAL_PORT_CLOSED',"'INVALID'"),
             denied('receipt?.channel!==channel','CHANNEL_MISMATCH',"'INVALID'"),denied('v.realm.document!==v.document','REFERENCE_DOCUMENT',"'INVALID'")
         ].join('\n  ')],
        ["const snapshot={gapProbe:true},s=observe(v.realm,v.route,snapshot);\n if(snapshot.target!==v.targetId)return 'INVALID';",
         "const snapshot={gapProbe:true},s=observe(v.realm,v.route,snapshot,false,h1);\n "+denied('snapshot.target!==v.targetId','REFERENCE_TARGET',"'INVALID'")],
        ["return ['READY','WAIT'].includes(s.state)&&['document','watch','player','video','targetId'].every(k=>s.value[k]===v[k])\n     ? s.state : 'INVALID';",
         "return ['READY','WAIT'].includes(s.state)&&h1References(s.value,v,h1)\n     ? s.state : 'INVALID';"],
        ["const s=observe(v.realm,v.route,undefined,v.mode==='replay');if(!['READY','WAIT'].includes(s.state))return null;",
         "const s=observe(v.realm,v.route,undefined,v.mode==='replay',v.replayScope?.h1);if(!['READY','WAIT'].includes(s.state))return null;"],
        ["domain:'D_PRIVATE_LIVE_RETIREMENT',operationId:x.v.operationId,",
         "domain:'D_PRIVATE_LIVE_RETIREMENT',operationId:x.v.operationId,h1:x.v.liveScope?.h1,"],
        ["return Object.freeze({domain:'D_PRIVATE_REPLAY',operationId:x.v.operationId,",
         "return Object.freeze({domain:'D_PRIVATE_REPLAY',operationId:x.v.operationId,h1:x.v.replayScope.h1,"]
    ]);
    edit('dev-d-reconcile', [
        ['let active=null,activeNavigation=null,pending=null,attempt=null,retired=null, observedTarget, routeScope={};',
         'let active=null,activeNavigation=null,pending=null,attempt=null,retired=null, observedTarget, routeScope={};\n let activeH1,activeH1Attempt;'],
        ["if(active&&!sameTargetTransition&&activeNavigation===navigationState&&authority.current(active)){",
         "if(active){\n    if(sameTargetTransition)activeH1?.('FIRST_FAILURE','MODE_TRANSITION');\n"+
         "    else if(activeNavigation!==navigationState)activeH1?.('FIRST_FAILURE','NAVIGATION_MISMATCH');\n"+
         "    else if(authority.current(active)){"],
        ["return {state:observed.state==='WAIT'?'WAIT':'ACTIVE',candidate:active};\n  }",
         "return {state:observed.state==='WAIT'?'WAIT':'ACTIVE',candidate:active};\n    }\n   }"],
        ["authority.revokeAdmission(active);coordinator.begin();",
         "activeH1?.('RETIREMENT_START','RETIREMENT_STARTED');authority.revokeAdmission(active);coordinator.begin();"],
        ["coordinator=retirement(active);if(!coordinator){report('GENERATION','UNKNOWN','UNKNOWN_DENY',active);",
         "coordinator=retirement(active);if(!coordinator){activeH1?.('FULL_L1_DENIED','COORDINATOR_MISSING');report('GENERATION','UNKNOWN','UNKNOWN_DENY',active);"],
        ["const exit=coordinator.evaluate();receipt=exit.receipt;",
         "const exit=coordinator.evaluate();receipt=exit.receipt;\n    if(receipt)activeH1?.('FULL_L1_PASS','FULL_L1_RECEIPT');"],
        ["report('RETIREMENT','DENIED_POLICY',exit.reason,active);",
         "const reason=exit.reason;\n      activeH1?.('FULL_L1_DENIED',"+fixed('reason',l1,'FULL_L1_REASON_UNKNOWN')+");\n"+
         "      report('RETIREMENT','DENIED_POLICY',reason,active);"],
        ["if([\"OWNER_PENDING\",\"NATIVE_SETTLEMENT_PENDING\",\"SCOPE_PENDING\",\"READ_PENDING\",\"RENDERER_PENDING\"].includes(exit.reason))report('RETIREMENT','WAIT_EXPECTED',exit.reason,active);",
         "const reason=exit.reason;\n     activeH1?.('FULL_L1_WAIT',"+fixed('reason',l1,'FULL_L1_REASON_UNKNOWN')+");\n"+
         "     if([\"OWNER_PENDING\",\"NATIVE_SETTLEMENT_PENDING\",\"SCOPE_PENDING\",\"READ_PENDING\",\"RENDERER_PENDING\"].includes(reason))report('RETIREMENT','WAIT_EXPECTED',reason,active);"],
        ["if(readSettled?.(active)!==true){report('GENERATION','WAIT_EXPECTED','WAIT_LOCAL_TRANSPORT',active);",
         "if(readSettled?.(active)!==true){activeH1?.('LOCAL_TRANSPORT_WAIT','WAIT_LOCAL_TRANSPORT');report('GENERATION','WAIT_EXPECTED','WAIT_LOCAL_TRANSPORT',active);"],
        ["if(retired!==active){authority.retire(active);retired=active;report('GENERATION','PASS','RETIREMENT_COMPLETED',active);}",
         "activeH1?.('LOCAL_TRANSPORT_EXIT','LOCAL_TRANSPORT_CLEAR');if(retired!==active){authority.retire(active);retired=active;activeH1?.('RETIREMENT_COMPLETE','RETIREMENT_COMPLETED');report('GENERATION','PASS','RETIREMENT_COMPLETED',active);}"],
        ["report('D_DATA','DENIED_POLICY',candidateAttempt.stage==='RECOVERY'?'RECOVERY_EXHAUSTED':'ATTEMPT_ALREADY_USED',candidateAttempt.identity);",
         "const reason=candidateAttempt.stage==='RECOVERY'?'RECOVERY_EXHAUSTED':'ATTEMPT_ALREADY_USED';\n"+
         "     if(candidateAttempt===activeH1Attempt)activeH1?.('ATTEMPT_DENIAL',reason);\n"+
         "     report('D_DATA','DENIED_POLICY',reason,candidateAttempt.identity);"],
        ["   const c=authority.admit({realm,route,result,operationId,previous:active,coordinator,receipt,replayScope:Object.freeze({\n    identity,channel:()=>dataChannel.connection(),",
         "    let firstFailure=false;\n"+
         "    const h1=(stage,reason)=>{\n"+
         "     if(stage==='FIRST_FAILURE'){if(firstFailure)return;firstFailure=true;}\n"+
         "     report('R4_H1_'+stage,"+JSON.stringify(stages)+"[stage],reason,identity);\n"+
         "    };\n"+
         "    const c=authority.admit({realm,route,result,operationId,previous:active,coordinator,receipt,replayScope:Object.freeze({\n     identity,h1,channel:()=>dataChannel.connection(),"],
        ["current:()=>!disposed&&navigation.sample(authority.observeTarget(realm))===navigationState,",
         "current:()=>{\n      if(disposed){h1?.('FIRST_FAILURE','OWNER_DISPOSED');return false;}\n"+
         "      const same=navigation.sample(authority.observeTarget(realm))===navigationState;\n"+
         "      if(!same)h1?.('FIRST_FAILURE','NAVIGATION_MISMATCH');return same;\n     },"],
        ["active=c;activeBinding={", "active=c;activeH1=h1;activeH1Attempt=attempt;activeBinding={"],
        ["return !disposed&&candidate===active&&!(modeTransition?.owner===candidate&&modeTransition.cued)&&\n      navigation.sample(authority.observeTarget(realm))===activeNavigation\n      ? authority.observation(candidate,channel) : 'INVALID';",
         "if(disposed||candidate!==active)return 'INVALID';\n"+
         "      if(modeTransition?.owner===candidate&&modeTransition.cued){activeH1?.('FIRST_FAILURE','MODE_TRANSITION');return 'INVALID';}\n"+
         "      if(navigation.sample(authority.observeTarget(realm))!==activeNavigation){activeH1?.('FIRST_FAILURE','NAVIGATION_MISMATCH');return 'INVALID';}\n"+
         "      return authority.observation(candidate,channel);"]
    ]);
    edit('acquisition-owner', [
        ["if (phase === 'TERMINAL') return false;\n        if(['CURRENTNESS_INVALID','CANCELLED','READ_INVALIDATED'].includes(code))",
         "if (phase === 'TERMINAL') return false;\n        const h1Owner=privateReplay?.h1??privateLive?.h1;\n        if(h1Owner){\n"+
         "            const h1Reason="+fixed('code',terminal,'OWNER_TERMINAL_UNKNOWN')+";\n"+
         "            h1Owner('FIRST_FAILURE',h1Reason);\n            h1Owner('OWNER_TERMINAL',h1Reason);\n        }\n"+
         "        if(['CURRENTNESS_INVALID','CANCELLED','READ_INVALIDATED'].includes(code))"],
        ["try { f = readFacts(); } catch { terminal('CURRENTNESS_INVALID'); return null; }",
         "try { f = readFacts(); } catch {\n            if(privateReplay?.h1){privateReplay.h1('FIRST_FAILURE','READ_FACTS_THROW');privateReplay.h1('OWNER_FACTS','READ_FACTS_THROW');}\n"+
         "            terminal('CURRENTNESS_INVALID'); return null;\n        }"],
        ["!['visible', 'ready', 'adActive', 'seeking'].every(k => typeof f[k] === 'boolean')) {\n            terminal('CURRENTNESS_INVALID');",
         "!['visible', 'ready', 'adActive', 'seeking'].every(k => typeof f[k] === 'boolean')) {\n"+
         "            if(privateReplay?.h1){privateReplay.h1('FIRST_FAILURE','OWNER_FACTS_INVALID');privateReplay.h1('OWNER_FACTS','OWNER_FACTS_INVALID');}\n"+
         "            terminal('CURRENTNESS_INVALID');"]
    ]);
}

module.exports = {applyContent,stages,reasons};
