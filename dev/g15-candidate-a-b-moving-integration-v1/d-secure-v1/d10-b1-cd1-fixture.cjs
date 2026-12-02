'use strict';
const assert = require('node:assert/strict');
const {scene, aligned} = require('./d10-b0-fixture.cjs');
const {setup} = require('./d10-a1-test.cjs');

const fault = t => t.diagnostics.some(row => ['AUDIT_RECEIPT_UNKNOWN','PROOF_UNFINALIZED_OR_FOREIGN'].includes(row[3]));
const animations = t => t.launches.filter(name => name === 'liveflow-danmaku').length;
const actions = t => t.pairs[0].sent.filter(p => p.kind === 'D_ACCOUNT');
const count = (t, action) => actions(t).filter(p => p.action === action).length;
const wake = (t, pair = t.pairs[0]) => pair.late({kind:'D_BUDGET_WAKE',budget:'READ'});

async function pauseWithPeer(shell) {
    const t = await scene(shell,{configure(h) {
        const extract=h.api.scripting.executeScript;
        h.api.scripting.executeScript=async request=>{
            const rows=await extract(request);
            rows[0].documentId=request.target.documentIds[0];
            return rows;
        };
    }});
    await aligned(t,{delay:10000});
    await t.tick(1000);
    const pending=actions(t).findLast(p=>p.action==='CLAIM');
    assert.equal(t.pairs[0].replies.find(p=>p.requestId===pending.requestId)?.status,'NO_DEBIT');
    const claims=count(t,'CLAIM'), started=animations(t);
    t.snap('waiting');
    t.video.paused=true;
    t.video.position=0.5;
    await t.tick(1100,'pause');
    await t.tick(120000,'pause');
    wake(t);
    await t.flush();
    t.snap('paused');
    assert.equal(t.reports.at(-1).phase,'PAUSED');
    assert.equal(t.reports.at(-1).pending,t.reports[0].pending);
    assert.equal(count(t,'CLAIM'),claims);
    assert.equal(count(t,'BEGIN'),1);
    assert.equal(t.h.requests.length,1);
    assert.equal(animations(t),started);
    assert.equal(t.h.injections.length,1);

    // Exercise the same Worker and durable slot from a separate routed tab.
    const client=t.h.api.runtime.connect({name:'lf-d-secure-data-v1'});
    const peer=t.pairs.at(-1), generation='b'.repeat(32);
    peer.worker.sender.tab={id:17};
    peer.worker.sender.documentId='c'.repeat(32);
    await t.flush();
    assert.ok(peer.replies.some(p=>p.kind==='D_ROUTE'));
    client.postMessage({kind:'D_DATA',operationId:generation,sourceId:generation,targetId:'target'});
    await t.flush();
    assert.ok(peer.replies.some(p=>p.kind==='D_RESULT'&&p.replayReady===true));
    client.postMessage({kind:'D_SOURCE_ADMITTED',generation,targetId:'target',mode:'replay'});
    await t.flush();
    const operation=generation+':READ:1';
    for(const [index,action] of ['CLAIM','BEGIN','SETTLE'].entries()){
        const requestId=index+1;
        client.postMessage({kind:'D_ACCOUNT',generation,operation,action,requestId,
            ...(action==='SETTLE'?{delay:1000}:{mode:'replay'})});
        await t.flush();
        assert.equal(peer.replies.find(p=>p.kind==='D_ACCOUNT_RESULT'&&p.requestId===requestId)?.status,'COMMITTED',action);
    }
    wake(t);
    await t.tick(122000,'pause');
    assert.equal(count(t,'CLAIM'),claims);
    assert.equal(count(t,'BEGIN'),1);
    assert.equal(t.h.requests.length,1);
    assert.equal(animations(t),started);
    assert.equal(t.h.injections.length,2,'only the peer added a DATA extraction');

    t.video.paused=false;
    await t.tick(123000,'playing');
    await t.tick(123100,'playing');
    assert.equal(count(t,'CLAIM'),claims+1);
    assert.equal(actions(t).findLast(p=>p.action==='CLAIM').operation,pending.operation);
    assert.equal(actions(t).findLast(p=>p.action==='BEGIN').operation,pending.operation);
    assert.equal(t.h.requests.length,2);
    assert.equal(t.h.injections.length,2);
    const beforeAnswer=animations(t);
    await t.answer(1,[500,1000],{delay:30000});
    t.snap('resumed');
    assert.equal(t.reports.at(-1).consumed,t.reports[0].consumed);
    assert.equal(t.reports.at(-1).auditProofs,t.reports.at(-1).accepted);
    assert.ok(animations(t)>beforeAnswer);
    assert.equal(fault(t),false);

    const afterResume=animations(t);
    client.disconnect();
    t.video.position=0;
    t.go();
    await t.tick(124000);
    assert.equal(t.h.injections.length,3);
    assert.equal(t.h.requests.length,2);
    assert.equal(animations(t),afterResume);
    const retired=t.diagnostics.findIndex(row=>row[3]==='RETIREMENT_COMPLETED');
    assert.ok(retired>=0&&retired<t.diagnostics.findLastIndex(row=>row[3]==='DATA_SENT'));
    await t.tick(155000,'playing');
    assert.equal(t.h.requests.length,3);
    await t.answer(2,[0,500]);
    assert.equal(animations(t),afterResume+1);
    assert.equal(fault(t),false);
    return {pauseClaims:0,pauseBegins:0,pauseDispatches:0,peerSettled:true,resumedSameOperation:true,successorMoving:true};
}

async function pauseRace(shell, outcome, begin = false) {
    let held;
    const requests=new Map();
    const action=begin?'BEGIN':'CLAIM';
    const t=await scene(shell,{
        editContent(packet){
            if(packet.kind==='D_ACCOUNT')requests.set(packet.requestId,packet);
            return packet;
        },
        editWorker(packet){
            const request=requests.get(packet.requestId);
            if(packet.kind==='D_ACCOUNT_RESULT'&&request?.action===action&&request.operation.endsWith(':READ:2')&&!held){
                held=packet;return null;
            }
            return packet;
        }
    });
    await aligned(t,{delay:outcome==='NO_DEBIT'||outcome==='UNKNOWN_DENY'?10000:1000});
    await t.tick(1000);
    assert.equal(held?.status,outcome==='UNKNOWN_DENY'?'NO_DEBIT':outcome);
    const counts=[count(t,'CLAIM'),count(t,'BEGIN'),t.h.requests.length,animations(t)];
    t.video.paused=true;
    await t.tick(1100,'pause');
    wake(t);
    await t.flush();
    t.pairs[0].late({...held,status:outcome});
    await t.flush();
    t.pairs[0].late(held);wake(t);
    await t.tick(12000,'pause');
    assert.deepEqual([count(t,'CLAIM'),count(t,'BEGIN'),t.h.requests.length,animations(t)],counts);
    t.snap('paused');
    const success=outcome==='NO_DEBIT'&&!begin;
    assert.equal(t.reports.at(-1).phase,success?'PAUSED':'TERMINAL');
    t.video.paused=false;
    await t.tick(13000,'playing');
    if(success){
        assert.equal(t.h.requests.length,2);
        const operation=requests.get(held.requestId).operation;
        assert.equal(actions(t).findLast(p=>p.action==='BEGIN').operation,operation);
        await t.answer(1,[0,500]);
        assert.equal(animations(t),counts[3]+1);
        assert.equal(fault(t),false);
    }else{
        assert.equal(t.h.requests.length,1);
        assert.equal(count(t,'CLAIM'),counts[0]);
        if(begin)assert.ok(t.accountingRows().some(row=>row.classification==='EMISSION_UNKNOWN'));
        if(outcome==='COMMITTED'&&!begin){
            assert.equal(count(t,'NO_EMISSION'),1);
            assert.ok(t.accountingRows().some(row=>row.classification==='NO_EMISSION_PROVEN'));
            assert.equal(t.localRead().counts.READ_ROOT,0);
            assert.equal(t.localRead().counts.AUDIT_FINALIZER,0);
        }
    }
    return {phase:t.reports.at(-1).phase,oldDispatches:1,resumeMoving:success};
}

async function precedence(shell, kind) {
    const t=await scene(shell);
    await aligned(t,{delay:10000});
    await t.tick(1000);
    const operation=actions(t).findLast(p=>p.action==='CLAIM').operation;
    t.video.paused=true;
    await t.tick(1100,'pause');
    if(kind==='seek')t.video.seeking=true;
    if(kind==='ad')t.ad(true);
    if(kind==='hidden')t.hidden(true);
    if(kind==='spa')t.go();
    if(kind==='disconnect'||kind==='restart')t.pairs[0].client.disconnect();
    await t.tick(1200,({seek:'seeking',ad:'yt-page-data-updated',hidden:'visibilitychange'})[kind]);
    wake(t);
    await t.flush();
    assert.equal(actions(t).some(p=>p.action==='BEGIN'&&p.operation===operation),false);
    assert.equal(t.h.requests.length,1);
    assert.equal(animations(t),1);
    if(kind==='restart'){
        const restarted=await setup(shell,{existingDB:t.db});
        const recoveryPort=restarted.pairs[0].client;
        recoveryPort.postMessage({kind:'D_ACCOUNT',generation:operation.split(':')[0],operation,
            action:'BEGIN',mode:'replay',requestId:9988});
        await restarted.flush();
        assert.equal(restarted.pairs[0].replies.find(p=>p.requestId===9988)?.status,'UNKNOWN_DENY');
    }
    if(kind==='seek')t.video.seeking=false;
    if(kind==='ad')t.ad(false);
    if(kind==='hidden')t.hidden(false);
    t.video.paused=false;
    await t.tick(15000,({seek:'seeked',ad:'canplay',hidden:'visibilitychange'})[kind]??'playing');
    assert.equal(actions(t).some(p=>p.action==='BEGIN'&&p.operation===operation),false);
    if(['seek','ad','hidden'].includes(kind)){
        assert.equal(fault(t),false,kind);
        assert.equal(t.h.injections.length,1);
        assert.equal(t.h.requests.length,2,kind);
        assert.ok(Object.hasOwn(JSON.parse(t.h.requests[1].init.body),'currentPlayerState'));
        await t.answer(1,[0,500]);
        assert.equal(animations(t),2);
    }else if(kind==='spa'){
        const retired=t.diagnostics.findIndex(row=>row[3]==='RETIREMENT_COMPLETED');
        assert.ok(retired>=0&&retired<t.diagnostics.findLastIndex(row=>row[3]==='DATA_SENT'));
        assert.equal(t.h.injections.length,2);
        assert.equal(t.h.requests.length,2);
        await t.answer(1,[0,500]);
        assert.equal(animations(t),2);
    }else{
        assert.equal(t.h.requests.length,1);
        assert.equal(animations(t),1);
    }
    return {oldSequentialBegin:0,stalePublication:0};
}

async function run(shell,{cd3ab=false,priorPauseShell=shell}={}) {
    const results={sameOperation:await pauseWithPeer(shell),
        delayedNoDebit:await pauseRace(shell,'NO_DEBIT'),
        claimUnknown:await pauseRace(shell,'UNKNOWN_DENY'),
        reservedRace:await pauseRace(priorPauseShell,'COMMITTED')};
    if(!cd3ab)results.beginRace=await pauseRace(shell,'COMMITTED',true);
    for(const kind of ['seek','ad','hidden','spa','disconnect','restart'])results[kind]=await precedence(shell,kind);
    return results;
}
module.exports={run};
