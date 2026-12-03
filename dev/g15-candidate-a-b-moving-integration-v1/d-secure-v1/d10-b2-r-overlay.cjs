'use strict';

// Isolated Replay cadence. The Content witness is a private, CP-consumed
// ticket reference. Only the Worker transaction can spend the exception.
function applyContent(edit) {
    edit('acquisition-owner', [
        ["    let pauseNoEmission=null;", "    let pauseNoEmission=null, cadencePredecessor=null;"],
        ["        if(pauseNoEmission?.proof===proof){", `        const alignment=auditProofs.get(proof)?.event.alignment;
        if(accepted&&completed&&alignment?.portCurrent()&&alignment.ticket.id===nextTicket&&
           alignment.owner===originOwner&&alignment.binding===binding&&!revoked)
            cadencePredecessor=alignment;
        if(pauseNoEmission?.proof===proof){`],
        ["if(['BOOTSTRAP','SEQUENTIAL'].includes(ticket.kind)&&flight===ticket",
         "if(['BOOTSTRAP','SEQUENTIAL','REANCHOR'].includes(ticket.kind)&&flight===ticket"],
        ["        } finally { if (activity&&!deferred)", `        const settled=audit.settlement;
        if(activity&&receipt.state==='FINAL_DELIVERED'&&outcome==='ACCEPTED'&&settled?.ticket===ticket&&
           settled.owner===originOwner&&settled.binding===binding&&settled.portCurrent()&&!revoked)
            cadencePredecessor=Object.freeze({...settled,earlySequential:ticket.cadenceShortened===true});
        } finally { if (activity&&!deferred)`],
        ["            register(operation,epoch,portCurrent){", `            cadence(operation,epoch,portCurrent){
                const previous=ticket.cadencePrevious;
                return previous&&flight===ticket&&ticket.valid&&!revoked&&key===operation&&
                    previous.operation!==operation&&epoch===previous.epoch&&portCurrent===previous.portCurrent&&
                    currentFlight(ticket,ticket.kind)&&portCurrent() ? previous.operation : undefined;
            },
            register(operation,epoch,portCurrent){`],
        ["            early = false; resumeRead = false;\n            flight = ticket;", `            const previous=cadencePredecessor;
            cadencePredecessor=null;
            if(privateReplay&&previous?.ticket.id===ticket.id-1&&previous.owner===originOwner&&
               previous.binding===binding&&previous.portCurrent()&&
               (type==='REANCHOR'||type==='SEQUENTIAL'&&previous.earlySequential))
                ticket.cadencePrevious=previous;
            early = false; resumeRead = false;
            flight = ticket;`],
        ["                due = at + delay;", "                ticket.cadenceShortened=type!=='REANCHOR'&&delay<validation.effectiveDelayMs;\n                due = at + delay;"],
        ["        pauseNoEmission=null;\n        notifyParentRevocation();","        pauseNoEmission=null;cadencePredecessor=null;\n        notifyParentRevocation();"]
    ]);
    edit('dev-d-accounting', [
        ["row.status=await store.claim({key:row.key,now:now()});",
         "row.status=await store.claim({key:row.key,now:now(),predecessor:row.retirement.cadence(row.key,row.epoch,row.portCurrent)});"]
    ]);
    edit('dev-b-authority', [
        ["function account(generation,action,operation,delay,signal,retainTerminal=false,onSent){",
         "function account(generation,action,operation,delay,signal,retainTerminal=false,onSent,predecessor){"],
        ["...(action==='SETTLE'?{delay,...(retainTerminal?{retainTerminal:true}:{})}:{})",
         "...(action==='SETTLE'?{delay,...(retainTerminal?{retainTerminal:true}:{})}:action==='CLAIM'&&predecessor!==undefined?{predecessor}:{})"],
        ["claim:({key})=>account(generation,'CLAIM',key)",
         "claim:({key,predecessor})=>account(generation,'CLAIM',key,undefined,undefined,false,undefined,predecessor)"]
    ]);
}

function applyWorker(edit) {
    edit('dev-b-authority', [
        ["'operation','action','delay','mode','retainTerminal'].includes(k)", "'operation','action','delay','mode','retainTerminal','predecessor'].includes(k)"],
        ["     if(bound&&generation?.admitted&&(!starts", `     const hasPredecessor=Object.hasOwn(request,'predecessor');
     const cadenceCurrent=()=>!closed&&!generation.revoked&&offered===request.generation&&
        generation===lastAdmitted&&generation.recovery===recovery;
     const qualifiesPredecessor=hasPredecessor&&generation?.mode==='replay'&&request.mode==='replay'&&
        request.action==='CLAIM'&&!exact&&typeof request.predecessor==='string'&&
        request.predecessor===recovery?.operation&&recovery.beginCommitted&&recovery.invoking&&
        recovery.settlement&&request.operation.startsWith(request.generation+':READ:')&&
        /^[1-9][0-9]*$/.test(request.operation.slice(request.generation.length+6))&&cadenceCurrent();
     if(bound&&(!hasPredecessor||qualifiesPredecessor)&&generation?.admitted&&(!starts`],
        ["CLAIM:()=>bound.claim({key:request.operation})",
         "CLAIM:()=>bound.claim({key:request.operation,predecessor:qualifiesPredecessor?request.predecessor:undefined,current:cadenceCurrent})"]
    ]);
    edit('persistent-store.cjs', [
        ["g.schedule.delay>=0)", "g.schedule.delay>=0&&(g.schedule.earlyUsed===undefined||g.schedule.earlyUsed===true))"],
        ["put(GLOBAL,{...g,active:null,schedule:{id:k,incarnation,at:t,delay}});return 'COMMITTED';", `const prior=g.schedule;
   const protect=prior?.earlyUsed===true&&prior.incarnation===incarnation&&!ready(g,t);
   const schedule=!protect?{id:k,incarnation,at:t,delay}:
    delay>prior.delay-(t-prior.at)?{...prior,at:t,delay}:prior;
   put(GLOBAL,{...g,active:null,schedule});return 'COMMITTED';`],
        ["   async claim({key:operation}){const k=operationKey(operation);if(!k)return 'UNKNOWN_DENY';const d=key(route,generation,'DATA');return transact([GLOBAL,d,k],",
         `   async claim({key:operation,predecessor,current}){const k=operationKey(operation);if(!k)return 'UNKNOWN_DENY';
    const p=predecessor===undefined?null:operationKey(predecessor);
    if(predecessor!==undefined&&(!p||p===k||typeof current!=='function'))return 'UNKNOWN_DENY';
    const d=key(route,generation,'DATA');return transact(p?[GLOBAL,d,k,p]:[GLOBAL,d,k],`],
        ["if(g.active!==null||!ready(g,t))return 'NO_DEBIT';put(k,", `if(p&&!current())return 'UNKNOWN_DENY';
    if(g.active!==null)return 'NO_DEBIT';
    let schedule=g.schedule;
    if(!ready(g,t)){
     const old=p?rows.get(p):null, terminal=old?.terminal;
     if(!p||schedule.id!==p||schedule.incarnation!==incarnation||schedule.earlyUsed||
        !valid(old)||old.incarnation!==incarnation||old.stage!=='CLOSED'||
        old.classification!=='LOCAL_SETTLED_REMOTE_UNKNOWN'||terminal?.incarnation!==incarnation||
        terminal.at!==schedule.at||terminal.delay!==schedule.delay)return 'NO_DEBIT';
     schedule={...schedule,earlyUsed:true};
    }
    put(k,`],
        ["put(GLOBAL,{...g,active:k});return 'COMMITTED';", "put(GLOBAL,{...g,schedule,active:k});return 'COMMITTED';"]
    ]);
}

module.exports={applyContent,applyWorker};
