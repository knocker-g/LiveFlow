'use strict';

// Loaded only by the isolated D10-B1-CD3-AB composition.
function applyWorker(edit) {
    edit('persistent-store.cjs', [
        ['async function transact(keys,change,trace=()=>{}){','async function transact(keys,change,trace=()=>{},readOnly=false){'],
        ["db.transaction(STORE,'readwrite',{durability:'strict'})","db.transaction(STORE,readOnly?'readonly':'readwrite',{durability:'strict'})"],
        ["if(tx.durability!=='strict')","if(!readOnly&&tx.durability!=='strict')"],
        ["async function finish(operation,action,delay)","async function finish(operation,action,delay,proof)"],
        ["   if(action==='NO_EMISSION'){", `   if(action==='EXCLUDED_FETCH'){
    if(proof?.()!==true||row.incarnation!==incarnation||!['RESERVED','DISPATCHING'].includes(row.stage))return 'UNKNOWN_DENY';
    put(k,{...row,stage:'CLOSED',classification:'NO_EMISSION_PROVEN'});
    put(GLOBAL,{...g,active:null});
    return 'COMMITTED';
   }
   if(action==='NO_EMISSION'){`],
        ["stage:'CLOSED',classification:'LOCAL_SETTLED_REMOTE_UNKNOWN'}", "stage:'CLOSED',classification:'LOCAL_SETTLED_REMOTE_UNKNOWN',...(proof===true?{terminal:{incarnation,at:t,delay}}:{})}"],
        ["settle:({key,delay})=>finish(key,'SETTLE',delay)","settle:({key,delay,retainTerminal})=>finish(key,'SETTLE',delay,retainTerminal)"],
        ["   async classify(operation){", `   closeExcludedFetch:({key,current})=>finish(key,'EXCLUDED_FETCH',undefined,current),
   async terminalReceipt(operation){
    const k=operationKey(operation);
    if(!k)return 'UNKNOWN_DENY';
    return transact([k],rows=>{
     const row=rows.get(k), proof=row?.terminal;
     return valid(row)&&row.incarnation===incarnation&&row.stage==='CLOSED'&&
      row.classification==='LOCAL_SETTLED_REMOTE_UNKNOWN'&&proof?.incarnation===incarnation&&
      Number.isFinite(proof.at)&&proof.at>=0&&Number.isSafeInteger(proof.delay)&&proof.delay>=0
      ? {kind:'TERMINAL_SETTLED',at:proof.at,delay:proof.delay}:'UNKNOWN_DENY';
    },undefined,true);
   },
   async classify(operation){`]
    ]);
    edit('dev-b-authority', [
        ["'operation','action','delay','mode'].includes(k)","'operation','action','delay','mode','retainTerminal'].includes(k)"],
        ["    let status='UNKNOWN_DENY';try{const bound", `    if(Object.hasOwn(request,'retainTerminal')&&(request.action!=='SETTLE'||request.retainTerminal!==true))return;
    let status='UNKNOWN_DENY';try{const bound`],
        ["['CLAIM','SETTLE','BEGIN','NO_EMISSION','UNKNOWN'].includes(request.action)", "['CLAIM','SETTLE','BEGIN','NO_EMISSION','UNKNOWN','READBACK','EXCLUDED_FETCH','INVOCATION'].includes(request.action)"],
        ["     const starts=request.action==='CLAIM'||request.action==='BEGIN';", `     const starts=request.action==='CLAIM'||request.action==='BEGIN';
     const recovery=generation?.recovery;
     const exact=!!recovery&&recovery.operation===request.operation;
     const special=['READBACK','EXCLUDED_FETCH','INVOCATION'].includes(request.action);
     if(special){
      if(bound&&generation?.admitted&&generation.mode==='replay'&&exact&&Reflect.ownKeys(request).length===5){
       if(request.action==='INVOCATION'&&recovery.beginCommitted&&!recovery.closing&&!recovery.invoking){
        recovery.invoking=true;
        status='COMMITTED';
       }else if(request.action==='READBACK'&&recovery.invoking&&recovery.settleInvoked&&!recovery.readback){
        recovery.readback=true;
        status=await bound.terminalReceipt(request.operation);
       }else if(request.action==='EXCLUDED_FETCH'&&recovery.beginCommitted&&!recovery.invoking&&!recovery.settleInvoked&&!recovery.closing){
        recovery.closing=true;
        status=await bound.closeExcludedFetch({key:request.operation,current:()=>!closed});
       }
      }
     }else {`],
        ["bound.settle({key:request.operation,delay:request.delay})",
         "bound.settle({key:request.operation,delay:request.delay,retainTerminal:request.retainTerminal===true&&exact&&generation.mode==='replay'&&recovery.invoking})"],
        ["status=await methods[request.action]();}", `const track=generation.mode==='replay'&&request.operation.startsWith(request.generation+':READ:')&&
       /^[1-9][0-9]*$/.test(request.operation.slice(request.generation.length+6));
      if(track&&exact&&request.action==='SETTLE')recovery.settleInvoked=true;
      status=await methods[request.action]();
      if(track&&status==='COMMITTED'&&request.action==='CLAIM')
       generation.recovery={operation:request.operation,beginCommitted:false,invoking:false,settleInvoked:false,closing:false,readback:false};
      if(track&&exact&&status==='COMMITTED'&&request.action==='BEGIN')recovery.beginCommitted=true;
     }
     }`],
        ["['SETTLE','NO_EMISSION'].includes(request.action)", "['SETTLE','NO_EMISSION','EXCLUDED_FETCH'].includes(request.action)"]
    ]);
}

function applyContent(edit) {
    edit('dev-b-authority', [
        ["function account(generation,action,operation,delay){", "function account(generation,action,operation,delay,signal,retainTerminal=false){"],
        ["return new Promise(done=>{const requestId=++accountSequence;accounts.set(requestId,done);", `return new Promise(resolve=>{
   const requestId=++accountSequence;
   const stopped=()=>done('UNKNOWN_DENY');
   function done(status){
    accounts.delete(requestId);
    signal?.removeEventListener('abort',stopped);
    resolve(status);
   }
   if(signal?.aborted){done('UNKNOWN_DENY');return;}
   signal?.addEventListener('abort',stopped,{once:true});
   accounts.set(requestId,done);`],
        ["...(action==='SETTLE'?{delay}:{})","...(action==='SETTLE'?{delay,...(retainTerminal?{retainTerminal:true}:{})}:{})"],
        ["  port.onDisconnect.addListener(()=>{report('PORT_CONNECT'", `  function settleWithReadback(generation,operation,delay,permit,signal){
   const cancellation=new AbortController();
   const abort=()=>cancellation.abort();
   if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
   let requested=false;
   let wake;
   const readback=new Promise(resolve=>{
    wake=budget=>{
     if(budget!=='READ'||requested||cancellation.signal.aborted||!permit())return;
     requested=true;
     void account(generation,'READBACK',operation,undefined,cancellation.signal).then(receipt=>{
      if(receipt?.kind==='TERMINAL_SETTLED'&&Number.isFinite(receipt.at)&&receipt.at>=0&&
         receipt.delay===delay&&permit())resolve('COMMITTED');
     }).catch(()=>{});
    };
   });
   wakeListeners.add(wake);
   const settlement=account(generation,'SETTLE',operation,delay,cancellation.signal,true);
   return Promise.race([settlement,readback]).finally(()=>{
    wakeListeners.delete(wake);
    signal.removeEventListener('abort',abort);
    abort();
   });
  }
  port.onDisconnect.addListener(()=>{report('PORT_CONNECT'`],
        ["done(['COMMITTED','NO_DEBIT','ALREADY_SPENT'].includes(packet.status)?packet.status:'UNKNOWN_DENY');", "done(['COMMITTED','NO_DEBIT','ALREADY_SPENT'].includes(packet.status)||packet.status?.kind==='TERMINAL_SETTLED'?packet.status:'UNKNOWN_DENY');"],
        ["settle:({key,delay})=>account(generation,'SETTLE',key,delay),", `settle:({key,delay})=>account(generation,'SETTLE',key,delay),
      settleWithReadback:({key,delay,permit,signal})=>settleWithReadback(generation,key,delay,permit,signal),
      closeExcludedFetch:key=>account(generation,'EXCLUDED_FETCH',key),
      markInvocation(operation){
       if(closed)throw Error('READ_PORT_CLOSED');
       port.postMessage({kind:'D_ACCOUNT',requestId:++accountSequence,generation,operation,action:'INVOCATION'});
      },`]
    ]);
    edit('dev-d-client', [
        ["eligible:()=>observation()==='READY',send:(...a)=>{", "eligible:()=>observation()==='READY',send:(url,init,enter)=>{"],
        ["    return realm.fetch(...a);", "    enter?.();\n    return realm.fetch(url,init);"]
    ]);
    edit('dev-d-accounting', [
        ["const {invoked,canDrain,...outgoing}=init;", "const {invoked,canDrain,enter,...outgoing}=init;"],
        ["const pending=send(url,invoked?outgoing:init);", "const pending=send(url,invoked?outgoing:init,enter);"],
        ["  if(!await hold(key,current,eligible,!!store.beforeDispatch))", `  const excludeReplayFetch=()=>admittedMode==='replay'&&retirement.excludeDispatch(key,epoch);
  async function closeExcludedReplayFetch(){
   if(await store.closeExcludedFetch(key)==='COMMITTED')retirement.confirmExcludedDispatch(key,epoch,portCurrent);
  }
  if(admittedMode==='replay'&&(!current()||!eligible()))retirement.observeBeforeFetch();
  if(excludeReplayFetch()){
   await closeExcludedReplayFetch();
   throw Error('READ_DENIED_AFTER_DISPATCH_MARK');
  }
  if(!await hold(key,current,eligible,!!store.beforeDispatch))`],
        ["response=await monitor.send('A',url,dispatchInit);}catch(e){report('READ_DISPATCH'",
         "response=await monitor.send('A',url,dispatchInit);}catch(e){if(excludeReplayFetch()){await closeExcludedReplayFetch();throw e;}report('READ_DISPATCH'"],
        ["invoked:()=>retirement.noteDispatch(key,epoch,portCurrent),canDrain:", "enter:()=>{retirement.enterInvocation(key,epoch);store.markInvocation(key);},invoked:()=>retirement.noteDispatch(key,epoch,portCurrent),canDrain:"],
        ["const settlement=store.settle({key,now:now(),delay:body.currentPlayerState?0:info.timeoutMs});", `const delay=body.currentPlayerState?0:info.timeoutMs;
   const settlement=admittedMode==='replay'&&retirement.validateSettlement(payload)
    ?store.settleWithReadback({key,delay,signal:dispatchInit.signal,permit:()=>retirement.canReadback(key,epoch)})
    :store.settle({key,now:now(),delay});`]
    ]);
    edit('acquisition-owner', [
        ["        if(privateReplay?.navigationChanged()&&markReplayDrain(flight,'NAVIGATION')){\n            terminal('REPLAY_NAVIGATION_DRAIN');return null;\n        }", `        if(privateReplay?.navigationChanged()&&flight){
            if(markReplayDrain(flight,'NAVIGATION')){
                terminal('REPLAY_NAVIGATION_DRAIN');return null;
            }
            flight.fetchNavigation=true;
        }`],
        ["function createRetirementBinding(ticket,request) {", "function createRetirementBinding(ticket,request) {\n        let fetchGate='READY';"],
        ["            noteDispatch(operation,epoch,portCurrent){", `            enterInvocation(operation,epoch){
                if(fetchGate!=='READY'||flight!==ticket||!ticket.valid||revoked||key!==operation||
                   epoch!==privateReplay.operationId||audit.claimPortCurrent?.()!==true)throw Error('READ_INVOCATION_DENIED');
                fetchGate='INVOKED';
            },
            observeBeforeFetch(){if(flight===ticket&&fetchGate==='READY'&&!revoked)synchronize();},
            excludeDispatch(operation,epoch){
                if(fetchGate!=='READY'||flight!==ticket||key!==operation||epoch!==privateReplay.operationId||
                   audit.claimPortCurrent?.()!==true)return false;
                const stopped=revoked&&phase==='TERMINAL'&&
                    (reason==='REPLAY_PAUSED_IN_FLIGHT'||(reason==='CURRENTNESS_INVALID'&&ticket.fetchNavigation));
                if(!stopped&&!(!ticket.valid&&audit.preBeginInterruption))return false;
                fetchGate='EXCLUDED';
                return true;
            },
            confirmExcludedDispatch(operation,epoch,portCurrent){
                if(fetchGate!=='EXCLUDED'||key!==operation||epoch!==privateReplay.operationId||!portCurrent()||
                   !retired()||audit.observed||audit.trace||audit.parser||ticket.accepted||
                   audit.preBegin||origins.acceptedOrigin(ticket)!==null)return;
                audit.preBegin=Object.freeze({ticket,owner:originOwner,binding,operation,epoch,
                    outcome:'POST_BEGIN_NO_FETCH',portCurrent,interruption:audit.preBeginInterruption??null});
            },
            canReadback(operation,epoch){
                const sent=ticket.dispatch;
                return fetchGate==='INVOKED'&&flight===ticket&&key===operation&&sent?.operation===operation&&
                    sent.epoch===epoch&&sent.portCurrent()&&!ticket.controller.signal.aborted&&withinReplayDeadline(ticket);
            },
            noteDispatch(operation,epoch,portCurrent){`],
        ["'PRE_BEGIN_NO_EMISSION_PROVEN','INITIAL_ALIGNMENT_DISCARDED','REPLAY_SETTLED_DISCARDED'", "'PRE_BEGIN_NO_EMISSION_PROVEN','POST_BEGIN_NO_FETCH_PROVEN','INITIAL_ALIGNMENT_DISCARDED','REPLAY_SETTLED_DISCARDED'"],
        ["record.kind==='PRE_BEGIN_NO_EMISSION_PROVEN' ?", "['PRE_BEGIN_NO_EMISSION_PROVEN','POST_BEGIN_NO_FETCH_PROVEN'].includes(record.kind) ?"],
        ["preBegin?'PRE_BEGIN_NO_EMISSION_PROVEN':alignment", "preBegin?(preBegin.outcome==='POST_BEGIN_NO_FETCH'?'POST_BEGIN_NO_FETCH_PROVEN':'PRE_BEGIN_NO_EMISSION_PROVEN'):alignment"]
    ]);
    edit('occurrence-provenance', [
        ["if(kind==='audit'&&receipt.kind==='PRE_BEGIN_NO_EMISSION_PROVEN'){", "if(kind==='audit'&&['PRE_BEGIN_NO_EMISSION_PROVEN','POST_BEGIN_NO_FETCH_PROVEN'].includes(receipt.kind)){"],
        ["!['NO_DEBIT','NO_EMISSION_COMMITTED'].includes(p.outcome)", "!(receipt.kind==='POST_BEGIN_NO_FETCH_PROVEN'?p.outcome==='POST_BEGIN_NO_FETCH':['NO_DEBIT','NO_EMISSION_COMMITTED'].includes(p.outcome))"]
    ]);
    edit('ten-stage-collector', [
        ["'PRE_BEGIN_NO_EMISSION_PROVEN','INITIAL_ALIGNMENT_DISCARDED','REPLAY_SETTLED_DISCARDED'", "'PRE_BEGIN_NO_EMISSION_PROVEN','POST_BEGIN_NO_FETCH_PROVEN','INITIAL_ALIGNMENT_DISCARDED','REPLAY_SETTLED_DISCARDED'"]
    ]);
}


function applyIndependentReadback(edit, worker) {
    if(worker){
        edit('dev-b-authority', [
            ["recovery.invoking&&recovery.settleInvoked&&!recovery.readback", "recovery.invoking&&recovery.settlement&&!recovery.readback"],
            ["        status=await bound.terminalReceipt(request.operation);", `        const committed=await recovery.settlement;
        if(committed==='COMMITTED'&&!closed&&generation.recovery===recovery)
         status=await bound.terminalReceipt(request.operation);`],
            ["      status=await methods[request.action]();", `      const retainedSettle=track&&exact&&recovery.invoking&&request.action==='SETTLE'&&request.retainTerminal===true;
      if(!retainedSettle||!recovery.settlement){
       const completion=methods[request.action]();
       // Register before yielding so an adjacent READBACK sees this exact SETTLE.
       if(retainedSettle)recovery.settlement=completion;
       status=await completion;
      }`]
        ]);
        return;
    }
    edit('dev-b-authority', [
        ["function account(generation,action,operation,delay,signal,retainTerminal=false){",
         "function account(generation,action,operation,delay,signal,retainTerminal=false,onSent){"],
        ["...(action==='SETTLE'?{delay,...(retainTerminal?{retainTerminal:true}:{})}:{})});}catch{",
         "...(action==='SETTLE'?{delay,...(retainTerminal?{retainTerminal:true}:{})}:{})});onSent?.();}catch{"],
        [`   let requested=false;
   let wake;
   const readback=new Promise(resolve=>{
    wake=budget=>{
     if(budget!=='READ'||requested||cancellation.signal.aborted||!permit())return;
     requested=true;
     void account(generation,'READBACK',operation,undefined,cancellation.signal).then(receipt=>{
      if(receipt?.kind==='TERMINAL_SETTLED'&&Number.isFinite(receipt.at)&&receipt.at>=0&&
         receipt.delay===delay&&permit())resolve('COMMITTED');
     }).catch(()=>{});
    };
   });
   wakeListeners.add(wake);
   const settlement=account(generation,'SETTLE',operation,delay,cancellation.signal,true);
   return Promise.race([settlement,readback]).finally(()=>{
    wakeListeners.delete(wake);`,
         `   let sent=false;
   const settlement=account(generation,'SETTLE',operation,delay,cancellation.signal,true,()=>{sent=true;});
   const results=[settlement];
   if(sent&&!cancellation.signal.aborted&&permit()){
    results.push(new Promise(resolve=>{
     void account(generation,'READBACK',operation,undefined,cancellation.signal).then(receipt=>{
      if(receipt?.kind==='TERMINAL_SETTLED'&&Number.isFinite(receipt.at)&&receipt.at>=0&&
         receipt.delay===delay&&permit())resolve('COMMITTED');
     }).catch(()=>{});
    }));
   }
   return Promise.race(results).finally(()=>{`]
    ]);
}
module.exports = {applyWorker, applyContent, applyIndependentReadback};
