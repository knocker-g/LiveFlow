'use strict';
const assert=require('node:assert/strict'),sha=x=>require('crypto').createHash('sha256').update(x).digest('hex');
function apply(s,observe=true){
 assert.equal(sha(s),'0749d8d5680000a1db40401dbc22f512f088cb5c7fa5287fe3fbc2a3ab5f165b');
 function edit(a,b){assert.equal(s.split(a).length,2,a);s=s.replace(a,()=>b)}
 edit("return currentBuffer.end >= liveEdge ? 'NEAR_LIVE_EDGE' : 'BEHIND_LIVE';",`if (currentBuffer.end >= liveEdge) return 'NEAR_LIVE_EDGE';
        // Only bridge a tail mismatch within one existing presentation cohort.
        // Neither a previous range nor a distant playback head qualifies.
        const near = currentSeekable === seekable[seekable.length - 1] &&
            currentBuffer === buffered[buffered.length - 1] &&
            liveEdge * 1000 - currentBuffer.end * 1000 <= DANMAKU_MAX_BATCH_SPREAD_MS &&
            liveEdge * 1000 - currentTime * 1000 <= DANMAKU_TARGET_DURATION_MS;
        return near ? 'NEAR_LIVE_EDGE' : 'BEHIND_LIVE';`);
 if(!observe)return s;
 edit('function observeLivePresentationBatch(fields = {}) {','function observeLivePresentationBatch(fields = {}, outcome, edge) {');
 edit('livePresentationAccounting[key] += value;\n        }',`livePresentationAccounting[key] += value;
        }
        try {
            const {input,enqueued}=livePresentationAccounting;
            devLife?.diagnose?.('CQ28',outcome??(fields.enqueued?'ENQUEUED':'NO_ENQUEUE'),
                [edge??'NOT_EVALUATED',enqueued,input-enqueued]);
        } catch {}`);
 edit('if (active) markScheduled(\'DISPLAY_SUPPRESSED\');\n            observeLivePresentationBatch({ input: inputCount, lifecycleSuppressed: inputCount, suppressedOther: inputCount });',`if (active) markScheduled('DISPLAY_SUPPRESSED');
            observeLivePresentationBatch({ input: inputCount, lifecycleSuppressed: inputCount, suppressedOther: inputCount }, 'DISPLAY_SUPPRESSED');`);
 edit('suppressedOther: media?.video?.paused === true ? 0 : inputCount });',"suppressedOther: media?.video?.paused === true ? 0 : inputCount }, 'MEDIA_SUPPRESSED');");
 edit("if (state.currentChatMode === 'live' && state.livePresentationResumeGateActive) {","let resumeEdge;\n        if (state.currentChatMode === 'live' && state.livePresentationResumeGateActive) {");
 edit('state.livePresentationResumeGateActive = gate.active;','resumeEdge = proximity;\n            state.livePresentationResumeGateActive = gate.active;');
 edit("suppressedUnknown: gate.reason === 'UNKNOWN' ? inputCount : 0 });","suppressedUnknown: gate.reason === 'UNKNOWN' ? inputCount : 0 }, 'LIVE_RESUME_SUPPRESSED', proximity);");
 edit('observeLivePresentationBatch({ input: inputCount, enqueueRejected: inputCount });',"observeLivePresentationBatch({ input: inputCount, enqueueRejected: inputCount }, 'NO_ENQUEUE', resumeEdge);");
 edit('observeLivePresentationBatch({ input: inputCount, enqueued: enqueuedCount,\n            visibilityFiltered: inputCount - visibleMessages.length,\n            enqueueRejected: visibleMessages.length - enqueuedCount });','observeLivePresentationBatch({ input: inputCount, enqueued: enqueuedCount,\n            visibilityFiltered: inputCount - visibleMessages.length,\n            enqueueRejected: visibleMessages.length - enqueuedCount }, undefined, resumeEdge);');
 edit('let remaining=256;', 'let remaining=256, changesLeft=64;');
 edit("if(stage==='CQ27_SURFACE'){",`if(stage==='CQ28'){
                if(!changesLeft||!scope||typeof scope!=='object'||!Array.isArray(reason))return;
                const [edge,yes,no]=reason;
                if(!['ENQUEUED','NO_ENQUEUE','DISPLAY_SUPPRESSED','MEDIA_SUPPRESSED','LIVE_RESUME_SUPPRESSED'].includes(result)||
                   !['NEAR_LIVE_EDGE','BEHIND_LIVE','UNKNOWN','NOT_EVALUATED'].includes(edge)||
                   ![yes,no].every(n=>Number.isSafeInteger(n)&&n>=0))return;
                let t=totals.get(scope);
                if(!t)totals.set(scope,t=[0,0]);
                t.yes=yes;t.no=no;
                if(t.outcome===result&&t.edge===edge||t.changes>=24)return;
                t.outcome=result;t.edge=edge;t.changes=(t.changes||0)+1;changesLeft--;
                realm.console?.log?.('LF_D1',actor,'CQ28','PASS',result,ordinals.get(scope)??'UNKNOWN','CROSS_CONTEXT_UNKNOWN',edge,yes,no);
                return;
            }
            if(stage==='CQ27_SURFACE'){`);
 edit('...safe,...t);','...safe,...t,t.yes??-1,t.no??-1);');
 return s;
}
module.exports={apply,sha};
