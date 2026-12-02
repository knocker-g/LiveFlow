'use strict';

// Content-only overlay. Reuse the exact accounting disposition and the existing
// single-use parser proof/Collector ACK before reentering Replay control.
function applyPauseNoEmission(edit) {
    edit('dev-d-accounting', [
        ["   if(row.retirement.retired()||!row.current()){\n    if(row.status==='COMMITTED')row.retirement.rejectPausedReservation();",
         "   if(row.status==='COMMITTED')row.retirement.rejectPausedReservation();\n   if(row.retirement.retired()||!row.current()){"],
        ["    if(!current()||!eligible()){\n     retirement.rejectPausedReservation();",
         "    retirement.rejectPausedReservation();\n    if(retirement.retired()||!current()||!eligible()){"]
    ]);
    edit('acquisition-owner', [
        ["    let auditProofCount = 0, retirementAudit=null, replayRetirementPort=null;",
         `    let auditProofCount = 0, retirementAudit=null, replayRetirementPort=null;
    let pauseNoEmission=null;
    function pauseCollision(ticket,key,audit) {
        if(pauseNoEmission)return pauseNoEmission.ticket===ticket;
        if(!key||audit.claimStatus!=='COMMITTED'||ticket.dispatch)return false;
        const f=facts();
        if(!pausedSequential(ticket,f,false,!ticket.pauseDuringClaim)||
           ticket.headers||audit.observed||audit.trace||audit.parser||!associationCurrent(f))return false;
        ticket.valid=false; // Irreversible and narrower than revoking the Owner.
        pauseNoEmission={ticket,key,portCurrent:audit.claimPortCurrent,proof:null,ack:false,superseded:false};
        return true;
    }
    function wakeAfterPauseClose(row) {
        // Collector can ACK inside its drain. Run only after that stack unwinds.
        void Promise.resolve().then(()=>{
            if(pauseNoEmission===row&&!revoked&&!flight)synchronize();
        });
    }`],
        ["        retirementAudit=null;\n        return readExit.producers.AUDIT_FINALIZER.complete(pending.activity);", `        retirementAudit=null;
        const completed=readExit.producers.AUDIT_FINALIZER.complete(pending.activity);
        if(pauseNoEmission?.proof===proof){
            pauseNoEmission.ack=accepted===true&&completed;
            wakeAfterPauseClose(pauseNoEmission);
        }
        return completed;`],
        ["            (revoked&&phase==='TERMINAL'||!ticket.valid&&Boolean(audit?.preBeginInterruption));",
         "            (revoked&&phase==='TERMINAL'||!ticket.valid&&(Boolean(audit?.preBeginInterruption)||pauseNoEmission?.ticket===ticket));"],
        ["function pausedSequential(ticket,f,accepting=false) {",
         "function pausedSequential(ticket,f,accepting=false,requirePaused=true) {"],
        ["if(key!==null&&flight===ticket&&parserAudits.get(ticket)===audit) audit.claimStatus=status;",
         "if(key!==null&&flight===ticket&&parserAudits.get(ticket)===audit){\n                    audit.claimStatus=status;\n                    if(status==='NO_DEBIT')ticket.pauseDuringClaim=false;\n                }"],
        ["f?.paused===true&&eligible(f)&&f.ended===false;",
         "(!requirePaused||f?.paused===true)&&eligible(f)&&f.ended===false;"],
        ["                if(pausedSequential(ticket,facts()))terminal('REPLAY_PAUSED_IN_FLIGHT');",
         "                if(fetchGate==='READY')pauseCollision(ticket,key,audit);\n                if(pausedSequential(ticket,facts()))terminal('REPLAY_PAUSED_IN_FLIGHT');"],
        ["if(!stopped&&!(!ticket.valid&&audit.preBeginInterruption))return false;",
         "if(!stopped&&!(!ticket.valid&&(audit.preBeginInterruption||pauseNoEmission?.ticket===ticket)))return false;"],
        ["                   !['NO_DEBIT','NO_EMISSION_COMMITTED'].includes(outcome)||audit.preBegin||",
         "                   !['NO_DEBIT','NO_EMISSION_COMMITTED'].includes(outcome)||\n                   pauseNoEmission?.ticket===ticket&&outcome!=='NO_EMISSION_COMMITTED'||audit.preBegin||"],
        ["(revoked||audit.preBegin?.interruption===audit.preBeginInterruption)",
         "(revoked||pauseNoEmission?.ticket===ticket&&audit.preBegin?.operation===pauseNoEmission.key||\n            audit.preBegin?.interruption===audit.preBeginInterruption)"],
        ["        auditProofs.set(proof, receipt);",
         `        auditProofs.set(proof, receipt);
        if(pauseNoEmission?.ticket===ticket&&preBegin?.operation===pauseNoEmission.key&&
           preBegin.portCurrent===pauseNoEmission.portCurrent&&
           ['NO_EMISSION_COMMITTED','POST_BEGIN_NO_FETCH'].includes(preBegin.outcome))pauseNoEmission.proof=proof;`],
        ["        revoked = true;\n        notifyParentRevocation();\n        const activity", "        revoked = true;\n        pauseNoEmission=null;\n        notifyParentRevocation();\n        const activity"],
        ["            if (root) readExit.producers.READ_ROOT.complete(root);",
         "            if (root) readExit.producers.READ_ROOT.complete(root);\n            if(pauseNoEmission&&!flight)wakeAfterPauseClose(pauseNoEmission);"],
        ["&& (!privateReplay || f.paused===false) && association.scope", "&& (!privateReplay || f.paused===false&&!pauseNoEmission) && association.scope"],
        ["f.owned === true && (privateReplay ? eligible(f)&&!f.paused&&!f.ended : f.capability === true)",
         "f.owned === true && (privateReplay ? eligible(f)&&!f.paused&&!f.ended&&!pauseNoEmission : f.capability === true)"],
        ["(!['AUTHORIZE', 'CLAIM', 'CONSUME'].includes(stage) || !f.paused)",
         "(!['AUTHORIZE', 'CLAIM', 'CONSUME'].includes(stage) || !f.paused&&!pauseNoEmission)"],
        ["allowDScheduler:()=>!gapSeen", "allowDScheduler:()=>!pauseNoEmission&&!gapSeen"],
        ["            if (!observe(f)) return false;\n            if (!validMedia(f))", `            if(pauseNoEmission){
                const row=pauseNoEmission;
                if(!row.portCurrent()||!associationCurrent(f))return terminal('REPLAY_PAUSE_CLOSURE_INVALID');
                const exit=readExit.consumer.status();
                if(exit.state==='FAULTED'||!flight&&!row.proof)return terminal('REPLAY_PAUSE_CLOSURE_INVALID');
                if(f.seeking||f.adActive||!f.visible){
                    row.superseded=true;
                    observe(f);
                    return false;
                }
                if(f.paused||!f.ready||f.ended)return false;
                if(!row.ack||flight||exit.counts.READ_ROOT||exit.counts.BODY_PARSE||
                   exit.counts.AUDIT_FINALIZER||exit.executing||retirementAudit)return false;
                pauseNoEmission=null; // Disposition is one-use, even on denial.
                if(!validMedia(f))return terminal('REPLAY_MEDIA_INVALID');
                if(!observe(f))return false;
                if(!row.superseded&&!queueRecovery('PAUSE_NO_EMISSION',f))return false;
                if(kind!=='REANCHOR')return terminal('REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE');
                phase='READY';armRead();return true;
            }
            if (!observe(f)) return false;
            if (!validMedia(f))`],
        ["if (privateReplay && (canPauseSequential(flight,f)||pausedResponse(flight,f))) {",
         "if (privateReplay && (canPauseSequential(flight,f)||pausedResponse(flight,f)||\n                        flight.holdPauseCollision?.()===true)) {\n                        if(parserAudits.get(flight)?.claimStatus==='PENDING')flight.pauseDuringClaim=true;"],
        ["        return Object.freeze({\n            register(operation,epoch,portCurrent){", `        ticket.holdPauseCollision=()=>fetchGate==='READY'&&pauseCollision(ticket,key,audit);
        return Object.freeze({
            register(operation,epoch,portCurrent){`],
        ["                if (phase !== 'TERMINAL') synchronize();\n                finishParserAudit(ticket);",
         "                if (phase !== 'TERMINAL'&&!pauseNoEmission) synchronize();\n                finishParserAudit(ticket);"]
    ]);
}

module.exports = {applyPauseNoEmission};
