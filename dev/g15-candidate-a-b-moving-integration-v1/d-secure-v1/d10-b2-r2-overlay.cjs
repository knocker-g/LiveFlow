'use strict';

function applyContent(edit) {
    edit('acquisition-owner', [
        ["const previous=ticket.cadencePrevious;\n                return previous&&flight===ticket&&ticket.valid&&!revoked&&key===operation&&\n                    previous.operation!==operation&&epoch===previous.epoch&&portCurrent===previous.portCurrent&&\n                    currentFlight(ticket,ticket.kind)&&portCurrent() ? previous.operation : undefined;", `const previous=ticket.cadencePrevious;
                const qualified=previous&&flight===ticket&&ticket.valid&&!revoked&&key===operation&&
                    previous.operation!==operation&&epoch===previous.epoch&&portCurrent===previous.portCurrent&&
                    currentFlight(ticket,ticket.kind)&&portCurrent();
                if(!qualified)return undefined;
                const episode=replay.cadenceEpisode(ticket,previous);
                if(episode===undefined&&ticket.kind==='SEQUENTIAL'&&!previous.earlySequential)return undefined;
                return {predecessor:previous.operation,...(episode===undefined?{}:{episode})};`],
        ["register(operation,epoch,portCurrent){", "register(operation,epoch,portCurrent,wakeForEpisode){"],
        ["key=operation; audit.preBeginRegistered=true; audit.claimPortCurrent=portCurrent; return true;",
         "key=operation; audit.preBeginRegistered=true; audit.claimPortCurrent=portCurrent; ticket.wakeForEpisode=wakeForEpisode; return true;"],
        ["        let replaced = 0;", "        let replaced = 0;\n        let episodeSerial=0, recoveredRunway=null;"],
        ["        function clearPending() {", "        function clearPending() {\n            recoveredRunway=null;"],
        ["        function flush(f) {", "        function flush(f, recoveredResponse) {"],
        ["            if (selection.due.length) { bridged += selection.due.length; publishBatch(selection.due, slots?.due); }",
         `            if (selection.due.length) { bridged += selection.due.length; publishBatch(selection.due, slots?.due); }
            if(privateReplay){
                const at=f.currentTime;
                if(!schedulerKnown||!Number.isFinite(at)||origins.status().state!=='OBSERVING'||
                   phase==='TERMINAL'||recoveredRunway&&at<recoveredRunway.last)recoveredRunway=null;
                else if(recoveredResponse&&trace?.snapshot().state==='COMPLETE'&&
                        selection.due.some(message=>recoveredResponse.messages.includes(message)&&
                            core.classifyReplayMessageRelation(message.replayOffsetMsec,at)==='CURRENT_WINDOW')){
                    recoveredRunway={ticket:recoveredResponse.ticket,at,last:at,depleted:false,
                        state:core.transitionReplayRunwayDepletionEpisode('UNKNOWN','RUNWAY_POSITIVE'),
                        episode:undefined,consumer:null};
                }else if(recoveredRunway){
                    recoveredRunway.last=at;
                    recoveredRunway.depleted=at>recoveredRunway.at&&selection.due.length===0&&f.schedulerPendingCount===0&&
                       (selection.pending.length===0||core.hasReplayCurrentWindowCoverageHole({
                           pendingMessages:selection.pending,currentTimeSeconds:at,dueCount:0,schedulerPendingCount:0}));
                    if(recoveredRunway.depleted&&recoveredRunway.state==='POSITIVE'&&episodeSerial<Number.MAX_SAFE_INTEGER){
                        recoveredRunway.state=core.transitionReplayRunwayDepletionEpisode(recoveredRunway.state,'RUNWAY_DEPLETED');
                        if(recoveredRunway.state==='DEPLETED_AVAILABLE'){
                            recoveredRunway.episode=++episodeSerial;
                            if(flight?.valid&&!flight.dispatch&&flight.cadencePrevious?.ticket===recoveredRunway.ticket)
                                flight.wakeForEpisode?.();
                        }
                    }
                }
            }`],
        ["const updated = facts(); if (!updated || (!privateReplay||!updated.paused)&&!flush(updated)",
         "const updated = facts(); if (!updated || (!privateReplay||!updated.paused)&&!flush(updated,{ticket,messages})"],
        ["(type==='REANCHOR'||type==='SEQUENTIAL'&&previous.earlySequential))",
         "(type==='REANCHOR'||type==='SEQUENTIAL'))"],
        ["            read: executeReplay, sync, observe, pausedResponse,", `            read: executeReplay, sync, observe, pausedResponse,
            cadenceEpisode(ticket,previous){
                const row=recoveredRunway;
                if(row?.ticket!==previous.ticket||!row.depleted||!row.episode)return;
                if(row.consumer===ticket)return row.episode;
                if(row.state!=='DEPLETED_AVAILABLE')return;
                row.state=core.transitionReplayRunwayDepletionEpisode(row.state,'EARLY_RESUME_STARTED');
                row.consumer=ticket;
                return row.episode;
            },`]
    ]);
    edit('dev-d-accounting', [
        ["predecessor:row.retirement.cadence(row.key,row.epoch,row.portCurrent)",
         "...row.retirement.cadence(row.key,row.epoch,row.portCurrent)"],
        [" async function progressReplay(row){", ` function wakeEpisode(row){
  queueMicrotask(()=>{if(waiting.get(row.key)===row&&row.status==='NO_DEBIT')void progressReplay(row);});
 }
 async function progressReplay(row){`],
        ["}finally{row.busy=false;}", `}finally{
   row.busy=false;
   if(row.episodeWake){
    row.episodeWake=false;
    if(row.status==='NO_DEBIT')wakeEpisode(row);
   }
  }`],
        ["  if(attempted.has(key)||retirement.register(key,epoch,portCurrent)!==true)return false;\n  attempted.add(key);\n  return new Promise(resolve=>{\n   const row={key,epoch,current,eligible,retirement,portCurrent,resolve,busy:false,status:null};",
         `  if(attempted.has(key))return false;
  return new Promise(resolve=>{
   const row={key,epoch,current,eligible,retirement,portCurrent,resolve,busy:false,status:null,episodeWake:false};
   if(retirement.register(key,epoch,portCurrent,()=>{
    if(waiting.get(key)!==row)return;
    if(row.busy)row.episodeWake=true;
    else if(row.status==='NO_DEBIT')wakeEpisode(row);
   })!==true){resolve(false);return;}
   attempted.add(key);`]
    ]);
    edit('dev-b-authority', [
        ["retainTerminal=false,onSent,predecessor){","retainTerminal=false,onSent,predecessor,episode){"],
        ["action==='CLAIM'&&predecessor!==undefined?{predecessor}:{}",
         "action==='CLAIM'&&predecessor!==undefined?{predecessor,...(episode===undefined?{}:{episode})}:{}"],
        ["claim:({key,predecessor})=>account(generation,'CLAIM',key,undefined,undefined,false,undefined,predecessor)",
         "claim:({key,predecessor,episode})=>account(generation,'CLAIM',key,undefined,undefined,false,undefined,predecessor,episode)"]
    ]);
}

function applyWorker(edit) {
    edit('dev-b-authority', [
        ["'retainTerminal','predecessor'].includes(k)","'retainTerminal','predecessor','episode'].includes(k)"],
        ["     const hasPredecessor=Object.hasOwn(request,'predecessor');", `     const hasPredecessor=Object.hasOwn(request,'predecessor');
     const hasEpisode=Object.hasOwn(request,'episode');
     const episodeOK=!hasEpisode||hasPredecessor&&Number.isSafeInteger(request.episode)&&request.episode>0&&
        request.episode>(generation?.cadenceEpisode??0);`],
        ["generation===lastAdmitted&&generation.recovery===recovery;",
         "generation===lastAdmitted&&generation.recovery===recovery&&(!hasEpisode||request.episode>(generation.cadenceEpisode??0));"],
        ["     if(bound&&(!hasPredecessor||qualifiesPredecessor)", "     if(bound&&episodeOK&&(!hasPredecessor||qualifiesPredecessor)"],
        ["predecessor:qualifiesPredecessor?request.predecessor:undefined,current:cadenceCurrent",
         "predecessor:qualifiesPredecessor?request.predecessor:undefined,episode:hasEpisode?request.episode:undefined,current:cadenceCurrent"],
        ["      if(track&&status==='COMMITTED'&&request.action==='CLAIM')",
         "      if(track&&status==='COMMITTED'&&request.action==='CLAIM'&&hasEpisode)generation.cadenceEpisode=request.episode;\n      if(track&&status==='COMMITTED'&&request.action==='CLAIM')"]
    ]);
    edit('persistent-store.cjs', [
        ["(g.schedule.earlyUsed===undefined||g.schedule.earlyUsed===true)",
         "(g.schedule.earlyUsed===undefined||g.schedule.earlyUsed===true)&&\n    (g.schedule.earlyEpisode===undefined||g.schedule.earlyUsed===true&&Number.isSafeInteger(g.schedule.earlyEpisode)&&g.schedule.earlyEpisode>0)&&\n    (g.schedule.extended===undefined||g.schedule.earlyUsed===true&&g.schedule.extended===true)"],
        ["prior?.earlyUsed===true&&prior.incarnation===incarnation&&!ready(g,t)",
         "prior?.earlyUsed===true&&prior.incarnation===incarnation&&row.earlyWindow===prior.id"],
        ["?{...prior,at:t,delay}:prior;", "?{...prior,at:t,delay,extended:true}:prior;"],
        ["async claim({key:operation,predecessor,current})", "async claim({key:operation,predecessor,episode,current})"],
        ["if(predecessor!==undefined&&(!p||p===k||typeof current!=='function'))",
         "if(episode!==undefined&&(!p||!Number.isSafeInteger(episode)||episode<1)||predecessor!==undefined&&(!p||p===k||typeof current!=='function'))"],
        ["     if(!p||schedule.id!==p||schedule.incarnation!==incarnation||schedule.earlyUsed||", `     if(!p||schedule.incarnation!==incarnation||`],
        ["        terminal.at!==schedule.at||terminal.delay!==schedule.delay)return 'NO_DEBIT';\n     schedule={...schedule,earlyUsed:true};", `        !Number.isFinite(terminal.at)||terminal.at<0||!Number.isSafeInteger(terminal.delay)||terminal.delay<0)return 'NO_DEBIT';
     if(schedule.earlyUsed){
      const origin=JSON.parse(schedule.id);
      // Once a successor extends the window, give the existing ordinary wake
      // an opportunity instead of allowing repeated extensions from the same owner.
      if(schedule.extended||!episode||episode<=(schedule.earlyEpisode??0)||
         !Array.isArray(origin)||origin.length!==5||key(route,generation,origin[4])!==schedule.id||
         terminal.at>t)return 'NO_DEBIT';
     }else if(schedule.id!==p||terminal.at!==schedule.at||terminal.delay!==schedule.delay)return 'NO_DEBIT';
     schedule={...schedule,earlyUsed:true,...(episode===undefined?{}:{earlyEpisode:episode})};`],
        ["incarnation,classification:'LOCAL_FLIGHT_ACTIVE'});put(GLOBAL,{...g,schedule,active:k});",
         "incarnation,classification:'LOCAL_FLIGHT_ACTIVE',...(schedule!==g.schedule?{earlyWindow:schedule.id}:{})});put(GLOBAL,{...g,schedule,active:k});"]
    ]);
}

module.exports={applyContent,applyWorker};
