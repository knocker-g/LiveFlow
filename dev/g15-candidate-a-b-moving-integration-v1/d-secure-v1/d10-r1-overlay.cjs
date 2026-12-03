'use strict';

function applyWorker(edit) {
    edit('dev-b-authority', [
        ["now,predecessorTarget,requiredReplay=false,report", "now,predecessorTarget,recoveredReplay,requiredReplay=false,report"],
        ["answer.mode==='replay'&&sourceId===operationId",
         "answer.mode==='replay'&&(sourceId===operationId||!requiredReplay&&recoveredReplay())"],
        ["let lastAdmitted=null,lagParent=null;", "let lastAdmitted=null,lagParent=null,inFlightLag=null;"],
        ["     dataQueue.remove(port,request.operationId);", `     for(const proof of [lagParent,inFlightLag]){
      if(proof?.child===request.operationId)proof.cancelled=true;
     }
     dataQueue.remove(port,request.operationId);`],
        ["   async function claim(input,trace){", `   let committedLag=null;
   function exactLag(proof){
    return !closed&&transitionFrom===undefined&&predecessorId===undefined&&sourceId!==operationId&&
     proof?.sourceId===sourceId&&proof.targetId===targetId&&proof.child===operationId&&!proof.cancelled&&
     proof.predecessor===lastAdmitted&&lastAdmitted?.mode==='live'&&lastAdmitted.admitted&&
     lastAdmitted.revoked&&lastAdmitted.explicitlyRevoked===true;
   }
   const recoveredReplay=()=>exactLag(committedLag);
   async function claim(input,trace){`],
        [`const allowPredecessorLag=sourceId!==operationId&&lagParent?.sourceId===sourceId&&
     lagParent.targetId===targetId&&lagParent.predecessor===lastAdmitted&&lastAdmitted?.explicitlyRevoked===true;
    const status=await reserve({...input,allowPredecessorLag},trace);
    if(status==='COMMITTED'&&(sourceId===operationId||allowPredecessorLag))lagParent=null;`, `const lag=lagParent;
    if(sourceId!==operationId&&lag?.sourceId===sourceId&&lag.targetId===targetId&&lag.child===undefined)
     lag.child=operationId;
    const allowPredecessorLag=exactLag(lag);
    if(allowPredecessorLag)inFlightLag=lag;
    const status=await reserve({...input,allowPredecessorLag},trace);
    if(status==='COMMITTED'){
     if(allowPredecessorLag)committedLag=lag;
     if(sourceId===operationId||allowPredecessorLag)lagParent=null;
    }`],
        ["predecessorTarget:exactPredecessor,requiredReplay:", "predecessorTarget:exactPredecessor,recoveredReplay,requiredReplay:"],
        ["    const result=outcome?.result??null;", `    const result=outcome?.result??null;
    if(result?.mode==='replay'&&sourceId!==operationId&&!recoveredReplay()){reply(null);return;}`],
        ["pending=false;dataQueue.end(queued,waiting);", "inFlightLag=null;pending=false;dataQueue.end(queued,waiting);"]
    ]);
}

function applyContent(edit) {
    edit('acquisition-owner', [
        ["if (token && (!ticket.pauseDrain || facts()?.paused === false)) {",
         "if (token && (!privateReplay || type === 'BOOTSTRAP') && (!ticket.pauseDrain || facts()?.paused === false)) {"],
        [`        function retainPausedSeek(ticket, token, next, response) {
            if(!privateReplay||!ticket.pauseDrain||ticket.kind!=='SEQUENTIAL'||!ticket.accepted||
               !token||token===next||registry.has(token)||seekAuthority&&seekAuthorityToken===token)return;`,
         `        function retainReplaySeek(ticket, token, next, response) {
            if(!privateReplay||ticket.kind==='BOOTSTRAP'||!ticket.accepted||
               !token||token===next||registry.has(token)||seekAuthority&&seekAuthorityToken===token)return;`],
        ["!settlement.portCurrent()||!pausedResponse(ticket,facts())||!currentFlight(ticket))return;",
         `!settlement.portCurrent()||!currentFlight(ticket))return;
            const media=facts();
            if(media?.paused!==false&&!pausedResponse(ticket,media))return;`],
        ["retainPausedSeek(ticket,token,next,payload);", "retainReplaySeek(ticket,token,next,payload);"]
    ]);
    edit('dev-b-authority', [
        ["Number.isFinite(receipt.receivedAt)&&receipt.receivedAt>=0 ? receipt.receivedAt : null;",
         `(result.mode!=='replay'||receipt.replayReady===true&&receipt.used!==true)&&
    Number.isFinite(receipt.receivedAt)&&receipt.receivedAt>=0 ? receipt.receivedAt : null;`]
    ]);
    edit('dev-d-reconcile', [
        ["result.targetId!==row.identity.targetId||result.mode!=='live')return false;",
         "result.targetId!==row.identity.targetId||!['live','replay'].includes(result.mode))return false;"],
        ["outcome.result?.mode==='live'&&holdData(candidateAttempt,outcome.result,operationId,active)",
         "holdData(candidateAttempt,outcome.result,operationId,active)"]
    ]);
}

module.exports={applyWorker,applyContent};
