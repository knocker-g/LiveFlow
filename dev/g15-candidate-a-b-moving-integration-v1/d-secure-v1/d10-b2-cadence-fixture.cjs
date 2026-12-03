'use strict';
const assert = require('node:assert/strict');
const {scene,aligned} = require('./d10-b0-fixture.cjs');

function capture(t, label) {
    t.snap(label);
    const {phase,control,pending,consumed,attempts,animationStarts,reads,lastReanchor,coverageSpent,temporalReplaced} = t.reports.at(-1);
    const pair = t.pairs[0];
    const claims = pair.sent.filter(packet => packet.kind === 'D_ACCOUNT' && packet.action === 'CLAIM');
    const matches = claims.filter(packet => packet.operation.endsWith(':READ:2'));
    const claimResults = matches.map(({requestId}) => pair.replies.find(packet =>
        packet.kind === 'D_ACCOUNT_RESULT' && packet.requestId === requestId)?.status ?? 'PENDING');
    const global = t.db.rows.get('@global');
    const begins = pair.sent.filter(packet => packet.kind === 'D_ACCOUNT' && packet.action === 'BEGIN').length;
    return {label,ms:t.h.realm.performance.now(),phase,control,pending,consumed,attempts,animationStarts,reads,
        lastReanchor,coverageSpent,temporalReplaced,claimResults,begins,
        slot:global.active===null?'FREE':'ACTIVE',
        schedule:global.schedule?{at:global.schedule.at,delay:global.schedule.delay}:null};
}

async function run(shell,{corrected=false}={}) {
    const samples=[];
    async function sample(t, label, ms, position) {
        t.video.position=position;
        await t.tick(ms,'timeupdate');
        const result=capture(t,label);samples.push(result);return result;
    }
    const long=await scene(shell);
    await aligned(long,{delay:9000,seek:false});
    samples.push(capture(long,'long-settled'));
    const longBefore=await sample(long,'long-before-owner-due',999,0.999);
    const longDue=await sample(long,'long-owner-due',1000,1);
    const longBlocked=corrected?longDue:await sample(long,'long-before-worker-due',8999,8.999);
    const longRead=corrected?longDue:await sample(long,'long-worker-due',9000,9);
    const offset=corrected?1000:9000;
    await long.answer(1,[offset,offset+500],{seek:false});
    const longMoving=capture(long,'long-new-moving');samples.push(longMoving);
    assert.equal(longBefore.pending,0);
    assert.equal(longDue.consumed,longBefore.consumed+1);
    assert.equal(longDue.attempts,longBefore.attempts+1);
    assert.equal(longDue.lastReanchor,'NONE');
    assert.equal(longDue.slot,corrected?'ACTIVE':'FREE');
    assert.deepEqual(longDue.schedule,{at:0,delay:9000});
    assert.deepEqual(longBefore.claimResults,[]);
    assert.deepEqual(longDue.claimResults,[corrected?'COMMITTED':'NO_DEBIT']);
    assert.deepEqual(longBlocked.reads,corrected?['ORDINARY','ORDINARY']:['ORDINARY']);
    assert.equal(longBlocked.begins,corrected?2:1);
    assert.equal(longBlocked.animationStarts,longBefore.animationStarts);
    assert.deepEqual(longRead.reads,['ORDINARY','ORDINARY']);
    assert.equal(longRead.begins,2);
    assert.equal(longRead.consumed,longDue.consumed);
    assert.equal(longRead.claimResults.at(-1),'COMMITTED');
    assert.ok(longMoving.animationStarts>longBefore.animationStarts);

    const short=await scene(shell);
    await aligned(short,{delay:1000,seek:false});
    const shortBefore=await sample(short,'short-before-due',999,0.999);
    const shortRead=await sample(short,'short-due',1000,1);
    await short.answer(1,[1000,1500],{seek:false});
    const shortMoving=capture(short,'short-new-moving');samples.push(shortMoving);
    assert.deepEqual(shortBefore.schedule,{at:0,delay:1000});
    assert.deepEqual(shortBefore.claimResults,[]);
    assert.deepEqual(shortRead.claimResults,['COMMITTED']);
    assert.deepEqual(shortRead.reads,['ORDINARY','ORDINARY']);
    assert.ok(shortMoving.animationStarts>shortBefore.animationStarts);

    const covered=await scene(shell);
    await covered.answer(0,[0,60000],{delay:9000,seek:false});
    const coveredEarly=await sample(covered,'future-early-check',1000,1);
    const coveredDue=await sample(covered,'future-worker-due',9000,9);
    for(const observed of [coveredEarly,coveredDue]){
        assert.equal(observed.phase,'READ_AHEAD_DEFERRED');
        assert.equal(observed.pending,1);
        assert.equal(observed.consumed,1);
        assert.deepEqual(observed.claimResults,[]);
        assert.deepEqual(observed.reads,['ORDINARY']);
    }
    const coveredMoving=await sample(covered,'future-now-due',60000,60);
    assert.ok(coveredMoving.animationStarts>coveredDue.animationStarts);

    const hole=await scene(shell);
    await hole.answer(0,[0,60000],{delay:9000});
    samples.push(capture(hole,'hole-future-pending'));
    const holeEarly=await sample(hole,'hole-before-worker-due',corrected?1000:8999,0);
    if(corrected)await hole.answer(1,[0,500]);
    const holeRead=await sample(hole,'hole-worker-due',9000,0);
    assert.equal(holeEarly.lastReanchor,'COVERAGE_HOLE');
    assert.equal(holeEarly.coverageSpent,true);
    assert.equal(holeEarly.claimResults.at(-1),corrected?'COMMITTED':'NO_DEBIT');
    assert.deepEqual(holeEarly.reads,corrected?['ORDINARY','REANCHOR']:['ORDINARY']);
    assert.equal(holeRead.lastReanchor,'COVERAGE_HOLE');
    assert.deepEqual(holeRead.reads,corrected?['ORDINARY','REANCHOR','ORDINARY']:['ORDINARY','REANCHOR']);
    if(!corrected)await hole.answer(1,[0,500]);
    const holeNext=await sample(hole,'hole-next-sequential',10000,0);
    assert.deepEqual(holeNext.reads,['ORDINARY','REANCHOR','ORDINARY']);
    assert.deepEqual(holeNext.schedule,corrected?{at:0,delay:9000}:{at:9000,delay:0});
    assert.equal(holeNext.temporalReplaced,0);
    assert.ok(holeNext.animationStarts>holeEarly.animationStarts);
    for(const t of [long,short,covered,hole])assert.equal(t.h.injections.length,1);
    return samples;
}

module.exports={run};
