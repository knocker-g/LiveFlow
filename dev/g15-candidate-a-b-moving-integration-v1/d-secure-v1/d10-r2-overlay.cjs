'use strict';

function applyWorker(edit) {
    edit('dev-b-authority', [
        ["     const special=['READBACK','EXCLUDED_FETCH','INVOCATION'].includes(request.action);", `     const special=['READBACK','EXCLUDED_FETCH','INVOCATION'].includes(request.action);
     const live=generation?.mode==='live';
     const liveRetiring=live&&generation.revoked&&generation.explicitlyRevoked===true;
     const liveInvocation=live&&request.action==='INVOCATION'&&!generation.revoked&&offered===request.generation;`],
        ["generation?.admitted&&generation.mode==='replay'&&exact&&Reflect.ownKeys(request).length===5",
         "generation?.admitted&&(generation.mode==='replay'||liveRetiring||liveInvocation)&&exact&&Reflect.ownKeys(request).length===5"],
        ["retainTerminal:request.retainTerminal===true&&exact&&generation.mode==='replay'&&recovery.invoking",
         "retainTerminal:request.retainTerminal===true&&exact&&(generation.mode==='replay'||liveRetiring)&&recovery.invoking"],
        ["const track=generation.mode==='replay'&&request.operation.startsWith",
         "const track=(generation.mode==='replay'||live)&&request.operation.startsWith"],
        ["      if(track&&exact&&request.action==='SETTLE')", `      if(live&&request.retainTerminal===true&&(!liveRetiring||!track||!exact||!recovery.invoking))
       throw Error('LIVE_RETIREMENT_SETTLEMENT_DENIED');
      if(track&&exact&&request.action==='SETTLE')`]
    ]);
}

function applyContent(edit) {
    edit('dev-d-reconcile', [
        ["    current:()=>!disposed", `    liveNavigationChanged(){
        const target=authority.observeTarget(realm);
        return !disposed&&realm.document===identity.document&&typeof target==='string'&&target!==identity.targetId;
    },
    current:()=>!disposed`]
    ]);
    edit('dev-b-authority', [
        ["replayScope:replay?replayScope:null", "replayScope:replay?replayScope:null,liveScope:replay?null:replayScope"],
        ["if(x.v.mode==='live')return true;", `if(x.v.mode==='live')return Object.freeze({
      domain:'D_PRIVATE_LIVE_RETIREMENT',operationId:x.v.operationId,
      navigationChanged(){
       const channel=dataReceipts.get(x.v.result)?.channel;
       return !!x.v.owner&&channel?.closed===false&&x.v.liveScope?.channel()===channel&&
        x.v.liveScope.liveNavigationChanged();
      }
    });`]
    ]);
    edit('dev-d-client', [
        ["    if(current)current.bridge?.noteDObservation(current.observation());",
         "    if(current){current.ownerPort?.observeLiveNavigation?.();current.bridge?.noteDObservation(current.observation());}"],
        ["else {await current.accounting.wake();current.bridge?.synchronize();}",
         "else {current.ownerPort?.observeLiveNavigation?.();await current.accounting.wake();current.bridge?.synchronize();}"]
    ]);
    edit('acquisition-owner', [
        ["...config, privateReplay,", "...config, privateReplay,privateLive:association.domain==='D_PRIVATE_LIVE_RETIREMENT'?association:null,"],
        ["privateReplay = null })", "privateReplay = null, privateLive = null })"],
        ["    function terminal(code) {", `    function markLiveNavigation(ticket){
        if(!privateLive||!ticket||ticket.accepted||!parserAudits.get(ticket)?.preBeginRegistered||
           ticket.liveNavigation||!privateLive.navigationChanged())return false;
        ticket.liveNavigation=true;
        if(ticket.dispatch?.portCurrent()&&!ticket.controller.signal.aborted){
            let at;
            try{at=clock.now();}catch{}
            if(Number.isFinite(at)&&Number.isFinite(at+15000)&&(lastNow===null||at>=lastNow)){
                lastNow=at;
                ticket.liveDeadline=at+15000;
                try{ticket.liveDrainTimer=timers.setTimeout(()=>{
                    if(flight===ticket&&ticket.liveNavigation){
                        ticket.liveDeadline=undefined;
                        ticket.controller.abort();
                    }
                },15000);}catch{ticket.liveDeadline=undefined;}
            }
        }
        return true;
    }
    function observeLiveNavigation(){
        if(!revoked&&markLiveNavigation(flight))terminal('LIVE_NAVIGATION_RETIREMENT');
    }
    function withinLiveDeadline(ticket){
        const at=time();
        return Number.isFinite(ticket.liveDeadline)&&at!==null&&at<ticket.liveDeadline;
    }
    function terminal(code) {`],
        ["        revoked = true;\n        pauseNoEmission", `        if(['CURRENTNESS_INVALID','CANCELLED','READ_INVALIDATED'].includes(code))markLiveNavigation(flight);
        revoked = true;
        pauseNoEmission`],
        ["if(!flight.drain)try { flight.controller.abort(); }", "if(!flight.drain&&!Number.isFinite(flight.liveDeadline))try { flight.controller.abort(); }"],
        ["if (flight && !privateReplay) finishParserAudit(flight);", "if (flight && !privateReplay && !flight.liveNavigation) finishParserAudit(flight);"],
        ["        if(privateReplay?.navigationChanged()&&flight){",
         "        observeLiveNavigation();\n        if(revoked)return null;\n        if(privateReplay?.navigationChanged()&&flight){"],
        ["body: encoded, credentials: 'omit', signal: requestSignal(ticket, ticket.controller.signal)",
         "body: encoded, credentials: 'omit', signal: requestSignal(ticket, ticket.controller.signal),\n                ...(privateLive?{retirement:createRetirementBinding(ticket,null)}:{})"],
        ["            if (flight === ticket) flight = null;\n            if (phase !== 'TERMINAL') synchronize();", `            if(ticket.liveDrainTimer!==undefined)try{timers.clearTimeout(ticket.liveDrainTimer);}catch{}
            if (flight === ticket) flight = null;
            if (phase !== 'TERMINAL') synchronize();`],
        ["        const validateSettlement=payload=>core.validateReplayChatReadResponse", "        const epochId=(privateReplay??privateLive).operationId;\n        const validateSettlement=privateLive?payload=>core.validateLiveChatReadResponse(payload).ok:payload=>core.validateReplayChatReadResponse"],
        ["(revoked&&phase==='TERMINAL'||!ticket.valid&&(Boolean(audit?.preBeginInterruption)||pauseNoEmission?.ticket===ticket));",
         "(privateLive?revoked&&phase==='TERMINAL'&&ticket.liveNavigation===true:\n             revoked&&phase==='TERMINAL'||!ticket.valid&&(Boolean(audit?.preBeginInterruption)||pauseNoEmission?.ticket===ticket));"],
        ...['flight!==ticket||revoked||epoch!==privateReplay.operationId',
            'epoch!==privateReplay.operationId||audit.claimPortCurrent',
            'if(fetchGate!==\'EXCLUDED\'||key!==operation||epoch!==privateReplay.operationId',
            'key===operation&&epoch===privateReplay.operationId&&portCurrent())\n                    ticket.dispatch',
            'if(!retired()||operation!==key||key===null||epoch!==privateReplay.operationId'
        ].map(anchor=>[anchor,anchor.replace('privateReplay.operationId','epochId')]),
        ["if(fetchGate!=='READY'||flight!==ticket||key!==operation||epoch!==privateReplay.operationId",
         "if(fetchGate!=='READY'||flight!==ticket||key!==operation||epoch!==epochId"],
        ["                const stopped=revoked&&phase==='TERMINAL'&&",
         "                const stopped=privateLive?retired():revoked&&phase==='TERMINAL'&&"],
        ["pauseWait:()=>canPauseSequential(ticket,facts()),", "pauseWait:()=>!privateLive&&canPauseSequential(ticket,facts()),"],
        ["outcome:'POST_BEGIN_NO_FETCH',portCurrent,interruption:audit.preBeginInterruption??null",
         "outcome:'POST_BEGIN_NO_FETCH',portCurrent,interruption:privateLive?'LIVE_NAVIGATION':audit.preBeginInterruption??null"],
        ["operation,epoch,outcome,portCurrent,interruption:audit.preBeginInterruption??null",
         "operation,epoch,outcome,portCurrent,interruption:privateLive?'LIVE_NAVIGATION':audit.preBeginInterruption??null"],
        ["sent.epoch===epoch&&sent.portCurrent()&&!ticket.controller.signal.aborted&&withinReplayDeadline(ticket);",
         "sent.epoch===epoch&&sent.portCurrent()&&!ticket.controller.signal.aborted&&\n                    (privateLive?retired()&&withinLiveDeadline(ticket):withinReplayDeadline(ticket));"],
        ["discarding:()=>Boolean(ticket.drain),", "discarding:()=>Boolean(ticket.drain||ticket.liveNavigation),"],
        ["            canSettle(operation,epoch){\n                const sent=ticket.dispatch;",
         "            canSettle(operation,epoch){\n                if(privateLive)observeLiveNavigation();\n                const sent=ticket.dispatch;"],
        ["!ticket.controller.signal.aborted&&withinReplayDeadline(ticket)&&\n                    (ticket.drain?",
         "!ticket.controller.signal.aborted&&(privateLive?retired()&&withinLiveDeadline(ticket):withinReplayDeadline(ticket))&&\n                    (privateLive? !ticket.valid : ticket.drain?"],
        ["            confirmSettlement(operation,epoch,portCurrent,payload){", `            confirmSettlement(operation,epoch,portCurrent,payload){
                if(privateLive){
                    if(retired()&&key===operation&&ticket.dispatch?.operation===operation&&ticket.dispatch.epoch===epoch&&
                       epoch===epochId&&ticket.dispatch.portCurrent===portCurrent&&portCurrent()&&
                       !ticket.controller.signal.aborted&&withinLiveDeadline(ticket)&&validateSettlement(payload))
                        audit.discarded=Object.freeze({ticket,owner:originOwner,binding,operation,epoch,portCurrent,reason:'LIVE_NAVIGATION'});
                    return;
                }`],
        ["const preBegin=privateReplay&&(revoked||", "const preBegin=(privateReplay||ticket.liveNavigation)&&(revoked||"],
        ["const discarded=privateReplay&&audit.discarded?.portCurrent()", "const discarded=(privateReplay||ticket.liveNavigation)&&audit.discarded?.portCurrent()"],
        ["discarded?'REPLAY_SETTLED_DISCARDED':ticket.accepted", "discarded?(ticket.liveNavigation?'LIVE_SETTLED_DISCARDED':'REPLAY_SETTLED_DISCARDED'):ticket.accepted"],
        ["record.kind==='REPLAY_SETTLED_DISCARDED' ?", "['REPLAY_SETTLED_DISCARDED','LIVE_SETTLED_DISCARDED'].includes(record.kind) ?"],
        ["'INITIAL_ALIGNMENT_DISCARDED','REPLAY_SETTLED_DISCARDED'].includes(auditProofs", "'INITIAL_ALIGNMENT_DISCARDED','REPLAY_SETTLED_DISCARDED','LIVE_SETTLED_DISCARDED'].includes(auditProofs"],
        ["...(privateReplay?{\n                abortDisconnectedRead(){", "...(privateReplay||privateLive?{\n                abortDisconnectedRead(){"],
        ["if(privateReplay)replayRetirementPort=port;", "if(privateReplay||privateLive)replayRetirementPort=port;"],
        ["...(privateReplay?{finishRetirementAudit}:{}),",
         "...(privateReplay||privateLive?{finishRetirementAudit}:{}),\n            ...(privateLive?{observeLiveNavigation}:{}),"],
        ["if(!privateReplay||ticket.kind==='BOOTSTRAP'||!ticket.accepted||",
         "if(!privateReplay||(ticket.kind==='BOOTSTRAP'?ticket.accepted:!ticket.accepted)||"],
        ["if(media?.paused!==false&&!pausedResponse(ticket,media))return;",
         "if(ticket.kind==='BOOTSTRAP'?media?.paused!==false:media?.paused!==false&&!pausedResponse(ticket,media))return;"],
        ["if (token && (!privateReplay || type === 'BOOTSTRAP')", "if (token && !privateReplay"],
        ["                if (type === 'BOOTSTRAP') {\n                    const alignment",
         "                if (type === 'BOOTSTRAP') {\n                    retainReplaySeek(ticket,token,validation.continuationInfo.continuation,payload);\n                    const alignment"],
        ["                retainReplaySeek(ticket,token,next,payload);", "                if(type!=='BOOTSTRAP')retainReplaySeek(ticket,token,next,payload);"]
    ]);
    edit('dev-d-accounting', [
        ["   const {startReplayTimeout,retirement,...dispatchRequest}=init;", `   const {startReplayTimeout,retirement,...dispatchRequest}=init;
   const liveRetirement=admittedMode==='live'&&retirement;
   const settlementBound=admittedMode==='replay'||!!liveRetirement;`],
        ["(admittedMode==='replay'?reserveReplay(", "(settlementBound?reserveReplay("],
        ["  if(admittedMode==='replay'){\n    // No await", "  if(settlementBound){\n    // No await"],
        ["    retirement.rejectPausedReservation();", "    if(!liveRetirement)retirement.rejectPausedReservation();"],
        ["  const excludeReplayFetch=()=>admittedMode==='replay'&&retirement.excludeDispatch", "  const excludeReplayFetch=()=>settlementBound&&retirement.excludeDispatch"],
        ["if(admittedMode==='replay'&&(!current()||!eligible()))retirement.observeBeforeFetch();", "if(settlementBound&&(!current()||!eligible()))retirement.observeBeforeFetch();"],
        ["...(admittedMode==='replay'?{enter:", "...(settlementBound?{enter:"],
        ["const permitSettlement=()=>admittedMode==='replay'&&retirement.canSettle", "const permitSettlement=()=>settlementBound&&retirement.canSettle"],
        ["if(admittedMode==='replay'&&(retirement.discarding()||!current())", "if(settlementBound&&(retirement.discarding()||!current())"],
        ["const settlement=admittedMode==='replay'&&retirement.validateSettlement(payload)", "const settlement=(admittedMode==='replay'||liveRetirement&&retirement.discarding())&&retirement.validateSettlement(payload)"],
        ["const settled=admittedMode==='replay'?await retirement.untilDeadline(settlement):await settlement",
         "const settled=settlementBound?await retirement.untilDeadline(settlement):await settlement"],
        ["if(admittedMode==='replay'&&settled==='COMMITTED')retirement.confirmSettlement", "if(settlementBound&&settled==='COMMITTED')retirement.confirmSettlement"],
        ["await closeExcludedReplayFetch();throw e;}report('READ_DISPATCH'",
         "await closeExcludedReplayFetch();throw e;}if(liveRetirement&&retirement.discarding())unsettledBodies.add(epoch);report('READ_DISPATCH'"],
        ["  if(!current()&&!permitSettlement()){\n   await store.unknown(key);",
         "  if(!current()&&!permitSettlement()){\n   if(liveRetirement&&retirement.discarding())unsettledBodies.add(epoch);\n   await store.unknown(key);"],
        ["try{const marking=store.unknown(key);if(admittedMode==='replay')await retirement.untilDeadline(marking);",
         "if(liveRetirement&&retirement.discarding())unsettledBodies.add(epoch);try{const marking=store.unknown(key);if(settlementBound)await retirement.untilDeadline(marking);"]
    ]);
    edit('occurrence-provenance', [
        ["if(kind==='audit'&&receipt.kind==='REPLAY_SETTLED_DISCARDED'){", "if(kind==='audit'&&['REPLAY_SETTLED_DISCARDED','LIVE_SETTLED_DISCARDED'].includes(receipt.kind)){"],
        ["const e=receipt.event,p=e.discarded;\n                    if(e.owner!==owner||e.document!==document||e.binding!==binding||binding.mode!=='replay'||",
         "const e=receipt.event,p=e.discarded;\n                    if(e.owner!==owner||e.document!==document||e.binding!==binding||\n                       binding.mode!==(receipt.kind==='LIVE_SETTLED_DISCARDED'?'live':'replay')||"],
        ["!['SEEK_STARTED','AD_ENTER','HIDDEN_ENTER','NAVIGATION'].includes(p.reason)", "!(receipt.kind==='LIVE_SETTLED_DISCARDED'?p.reason==='LIVE_NAVIGATION':['SEEK_STARTED','AD_ENTER','HIDDEN_ENTER','NAVIGATION'].includes(p.reason))"],
        ["const e=receipt.event,p=e.preBegin;\n                    if(e.owner!==owner||e.document!==document||e.binding!==binding||binding.mode!=='replay'||",
         "const e=receipt.event,p=e.preBegin;\n                    if(e.owner!==owner||e.document!==document||e.binding!==binding||\n                       binding.mode!==(p?.interruption==='LIVE_NAVIGATION'?'live':'replay')||"],
        ["!['SEEK_STARTED','AD_ENTER','HIDDEN_ENTER'].includes(p.interruption)", "!['SEEK_STARTED','AD_ENTER','HIDDEN_ENTER','LIVE_NAVIGATION'].includes(p.interruption)"]
    ]);
    edit('ten-stage-collector', [
        ["'POST_BEGIN_NO_FETCH_PROVEN','INITIAL_ALIGNMENT_DISCARDED','REPLAY_SETTLED_DISCARDED'",
         "'POST_BEGIN_NO_FETCH_PROVEN','INITIAL_ALIGNMENT_DISCARDED','REPLAY_SETTLED_DISCARDED','LIVE_SETTLED_DISCARDED'"]
    ]);
}

module.exports={applyWorker,applyContent};
