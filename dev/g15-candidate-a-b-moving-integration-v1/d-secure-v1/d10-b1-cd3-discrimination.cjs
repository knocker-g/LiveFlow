'use strict';

const assert = require('node:assert/strict');
const {scene, aligned} = require('./d10-b0-fixture.cjs');
const {setup} = require('./d10-a1-test.cjs');

const starts = t => t.launches.filter(name => name === 'liveflow-danmaku').length;
const accounting = t => t.pairs[0].sent.filter(p => p.kind === 'D_ACCOUNT');
const emitted = t => t.h.requests.length - 1; // Excludes the completed bootstrap control.
const ready = t => t.diagnostics.some(row => row[3] === 'RETIREMENT_COMPLETED');

function readRow(t, packet) {
    const sender = t.pairs[0].worker.sender;
    const key = JSON.stringify([sender.tab.id, sender.frameId, sender.documentId, packet.generation, packet.operation]);
    const row = t.db.rows.get(key);
    assert.equal(row?.state, 'SPENT');
    assert.equal(row.generation, packet.generation);
    const global = t.db.rows.get('@global');
    return {stage: row.stage, classification: row.classification,
        active: global.active === key, scheduled: global.schedule?.id === key};
}

function extractPeer(h) {
    const extract = h.api.scripting.executeScript;
    h.api.scripting.executeScript = async request => {
        const result = await extract(request);
        result[0].documentId = request.target.documentIds[0];
        return result;
    };
}

async function peerProgress(t, expected) {
    const client = t.h.api.runtime.connect({name:'lf-d-secure-data-v1'});
    const peer = t.pairs.at(-1), generation = 'b'.repeat(32);
    peer.worker.sender.tab = {id:17};
    peer.worker.sender.documentId = 'c'.repeat(32);
    await t.flush();
    assert.ok(peer.replies.some(row => row.kind === 'D_ROUTE'));
    client.postMessage({kind:'D_DATA',operationId:generation,sourceId:generation,targetId:'target'});
    await t.flush();
    assert.ok(peer.replies.some(row => row.kind === 'D_RESULT' && row.replayReady === true));
    client.postMessage({kind:'D_SOURCE_ADMITTED',generation,targetId:'target',mode:'replay'});
    await t.flush();
    async function account(action, requestId, status) {
        client.postMessage({kind:'D_ACCOUNT',generation,operation:generation+':READ:1',action,requestId,
            ...(action==='SETTLE'?{delay:1000}:{mode:'replay'})});
        await t.flush();
        assert.equal(peer.replies.find(row => row.requestId === requestId)?.status,status);
    }
    await account('CLAIM',1,expected);
    if(expected==='COMMITTED'){
        await account('BEGIN',2,'COMMITTED');
        await account('SETTLE',3,'COMMITTED');
    }
    client.disconnect();
    return expected;
}

async function staleWake(t, reply) {
    if(reply)t.pairs[0].late(reply);
    t.pairs[0].late({kind:'D_BUDGET_WAKE',budget:'READ'});
    await t.flush();
}

async function pausedOrNavigated(t, transition) {
    if(transition==='spa'){
        t.go();
        await t.tick(1100);
    }else{
        t.video.paused=true;
        await t.tick(1100,'pause');
    }
}

async function preDispatch(shell, kind, transition = 'pause') {
    const wanted = kind==='reservation'?'CLAIM':'BEGIN';
    let packet, ack;
    const t = await scene(shell,{
        configure:extractPeer,
        editContent(message) {
            if(message.kind!=='D_ACCOUNT'||message.action!==wanted||!message.operation.endsWith(':READ:2'))
                return message;
            packet ??= message;
            if(kind==='aborted')t.db.failNext();
            return kind==='undelivered'?null:message;
        },
        editWorker(message) {
            if(message.kind!=='D_ACCOUNT_RESULT'||message.requestId!==packet?.requestId)return message;
            ack=message;
            return null;
        }
    });
    await aligned(t);
    await t.tick(1000);
    assert.ok(packet);
    assert.equal(emitted(t),0);
    assert.equal(ack?.status,kind==='undelivered'?undefined:kind==='aborted'?'UNKNOWN_DENY':'COMMITTED');
    const before=readRow(t,packet);
    assert.equal(before.stage,['reservation','undelivered','aborted'].includes(kind)?'RESERVED':'DISPATCHING');
    assert.equal(before.active,true);
    await pausedOrNavigated(t,transition);
    assert.equal(t.h.injections.length,1);
    if(kind==='loss'||kind==='undelivered')t.pairs[0].client.disconnect();
    else await staleWake(t,ack);
    await t.flush();
    await staleWake(t,ack);
    t.video.paused=false;
    await t.tick(20000,'playing');
    assert.equal(emitted(t),0);
    assert.equal(starts(t),1);
    assert.equal(t.h.injections.length,1);
    assert.equal(accounting(t).filter(row=>row.operation===packet.operation&&row.action==='CLAIM').length,1);
    const after=readRow(t,packet);
    if(kind==='reservation'){
        assert.equal(after.stage,'CLOSED');
        assert.equal(after.classification,'NO_EMISSION_PROVEN');
        assert.equal(after.active,false);
        assert.equal(t.db.rows.get('@global').active,null);
        const close=accounting(t).find(row=>row.operation===packet.operation&&row.action==='NO_EMISSION');
        assert.ok(close);
        assert.equal(t.pairs[0].replies.find(row=>row.requestId===close.requestId)?.status,'COMMITTED');
    }else{
        assert.equal(after.active,true);
        assert.equal(after.stage,kind==='loss'?'DISPATCHING':kind==='undelivered'||kind==='aborted'?'RESERVED':'UNKNOWN');
    }
    const local=t.localRead();
    assert.equal(local.inFlight,false);
    assert.equal(local.counts.READ_ROOT,0);
    const peer = transition==='pause'&&kind!=='loss'&&kind!=='undelivered'
        ? await peerProgress(t,kind==='reservation'?'COMMITTED':'NO_DEBIT') : null;
    return {classification:kind==='reservation'?'PROVEN_NO_EMISSION':'CONTRACT_CHANGE_REQUIRED',
        before,after,emissions:0,localReadRoots:local.counts.READ_ROOT,peer};
}

async function settleAck(shell, kind) {
    let packet, ack;
    const t=await scene(shell,{
        configure:extractPeer,
        editContent(message){
            if(message.kind!=='D_ACCOUNT'||message.action!=='SETTLE'||!message.operation.endsWith(':READ:2'))
                return message;
            packet ??= message;
            if(kind==='aborted')t.db.failNext();
            return kind==='undelivered'?null:message;
        },
        editWorker(message){
            if(message.kind!=='D_ACCOUNT_RESULT'||message.requestId!==packet?.requestId)return message;
            ack=message;
            return null;
        }
    });
    await aligned(t);
    await t.tick(1000);
    assert.equal(emitted(t),1);
    await t.answer(1,[0,500]);
    assert.ok(packet);
    const before=readRow(t,packet);
    assert.equal(before.stage,kind==='undelivered'||kind==='aborted'?'DISPATCHING':'CLOSED');
    assert.equal(before.active,kind==='undelivered'||kind==='aborted');
    assert.equal(ack?.status,kind==='undelivered'?undefined:kind==='aborted'?'UNKNOWN_DENY':'COMMITTED');
    assert.equal(t.localRead().inFlight,true);
    if(kind==='late'){
        await staleWake(t,ack);
        await staleWake(t,ack);
        assert.equal(starts(t),2);
        assert.equal(emitted(t),1);
        assert.equal(t.localRead().counts.READ_ROOT,0);
        return {classification:'EXISTING_SAFE_RECOVERY',before,emissions:1,duplicateEffects:0};
    }
    if(kind==='replace'){
        t.pairs[0].client.disconnect();
        const fresh=await setup(shell,{existingDB:t.db});
        fresh.pairs[0].client.postMessage({kind:'D_ACCOUNT',generation:packet.generation,
            operation:packet.operation,action:'SETTLE',delay:1000,requestId:9898});
        await fresh.flush();
        assert.equal(fresh.pairs[0].replies.find(row=>row.requestId===9898)?.status,'UNKNOWN_DENY');
    }else{
        // Enter ordinary Pause while the original acknowledgement is outstanding.
        t.video.paused=true;
        await t.tick(1100,'pause');
    }
    await t.tick(17000,'pause');
    const after=readRow(t,packet);
    assert.equal(after.stage,kind==='undelivered'||kind==='aborted'?'UNKNOWN':'CLOSED');
    assert.equal(after.active,kind==='undelivered'||kind==='aborted');
    if(kind==='timeout'||kind==='replace')await staleWake(t,ack);
    await staleWake(t,ack);
    t.video.paused=false;
    await t.tick(19000,'playing');
    assert.equal(starts(t),1);
    assert.equal(emitted(t),1);
    assert.equal(t.h.injections.length,1);
    assert.equal(t.localRead().counts.READ_ROOT,0);
    const peer=kind==='timeout'||kind==='undelivered'
        ? await peerProgress(t,kind==='timeout'?'COMMITTED':'NO_DEBIT') : null;
    const data=t.h.injections.length;
    t.go();
    await t.tick(25000);
    assert.equal(t.h.injections.length,data);
    assert.equal(ready(t),false);
    assert.equal(emitted(t),1);
    return {classification:'DURABLE_SETTLEMENT_ACK_UNKNOWN',before,after,emissions:1,peer,successorData:0};
}

async function genuineUnknown(shell, kind = 'partialTimeout') {
    const t=await scene(shell,{configure:extractPeer});
    await aligned(t);
    await t.tick(1000);
    const begin=accounting(t).findLast(row=>row.action==='BEGIN');
    const signal=t.h.requests[1].init.signal;
    let cancelled=0;
    const body=new ReadableStream({start(controller){controller.enqueue(new Uint8Array([0x7b]));},
        cancel(){cancelled++;}});
    if(kind!=='fetchFailure'){
        t.h.requests[1].resolve(new Response(body));
        await t.flush();
    }
    t.video.seeking=true;
    await t.tick(1100,'seeking');
    if(kind==='fetchFailure'){
        t.h.requests[1].resolve(Promise.reject(Error('fixture transport failure')));
        await t.flush();
    }
    if(kind==='restart'){
        t.pairs[0].client.disconnect();
        await t.flush();
    }
    await t.tick(16000);
    if(kind!=='fetchFailure'){
        assert.equal(signal.aborted,true);
        assert.equal(cancelled,1);
    }
    assert.equal(t.localRead().inFlight,false);
    assert.equal(t.localRead().counts.READ_ROOT,0);
    t.video.seeking=false;
    await t.tick(17000,'seeked');
    const retained=readRow(t,begin);
    assert.equal(retained.stage,kind==='restart'?'DISPATCHING':'UNKNOWN');
    assert.equal(retained.active,true);
    assert.equal(t.h.injections.length,1);
    if(kind==='restart'){
        const restarted=await setup(shell,{existingDB:t.db,configure({h,worker}){
            h.workerPort.sender.tab={id:19};
            h.workerPort.sender.documentId='d'.repeat(32);
            worker.crypto={...worker.crypto,randomUUID:()=> 'replacement-fixture-worker'};
        }});
        restarted.h.advanceClock(2000);
        await restarted.flush();
        assert.equal(restarted.h.injections.length,1,JSON.stringify(restarted.diagnostics.slice(-15)));
        assert.equal(restarted.h.requests.length,0);
        assert.ok(restarted.pairs[0].replies.some(row=>row.kind==='D_ACCOUNT_RESULT'&&row.status==='NO_DEBIT'));
        assert.deepEqual(readRow(t,begin),retained);
    }else{
        assert.equal(await peerProgress(t,'NO_DEBIT'),'NO_DEBIT');
    }
    t.go();
    await t.tick(30000);
    assert.equal(t.h.injections.length,kind==='restart'?1:2,'no successor DATA');
    assert.equal(emitted(t),1);
    assert.equal(starts(t),1);
    return {classification:'GENUINE_EMISSION_UNKNOWN',retained,emissions:1,
        localQuiescent:true,peer:'NO_DEBIT',successorData:0};
}

async function compound(shell, kind, seekAuthority = true) {
    const t=await scene(shell);
    await aligned(t,{seek:seekAuthority});
    await t.tick(1000);
    t.video.paused=true;
    await t.tick(1100,'pause');
    await t.answer(1,[0,500]);
    assert.equal(starts(t),1);
    assert.equal(emitted(t),1);
    if(kind==='spa'){
        t.go();
        await t.tick(1200);
        t.video.paused=false;
        await t.tick(2500,'playing');
        assert.ok(ready(t));
        assert.equal(t.h.injections.length,2);
    }else{
        t.video.paused=false;
        if(kind==='seek')t.video.seeking=true;
        else t.ad(true);
        await t.tick(1150,'playing');
        if(kind==='seek'){
            t.video.seeking=false;
            t.video.position=10;
        }else t.ad(false);
        await t.tick(2500,kind==='seek'?'seeked':'canplay');
        assert.equal(t.h.injections.length,1);
    }
    if(!seekAuthority){
        assert.equal(emitted(t),1);
        t.snap('denial');
        assert.equal(t.reports.at(-1).reason,'REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE');
        return {classification:'CONTRACT_CHANGE_REQUIRED',emissions:1,successorMoving:false};
    }
    assert.equal(emitted(t),2);
    const oldStarts=starts(t);
    if(kind!=='spa')assert.ok(Object.hasOwn(JSON.parse(t.h.requests[2].init.body),'currentPlayerState'));
    await t.answer(2,kind==='seek'?[10000,10500]:[0,500]);
    assert.ok(starts(t)>oldStarts);
    return {classification:'EXISTING_SAFE_RECOVERY',emissions:2,successorMoving:true};
}

async function run(shell) {
    return {
        reserved:await preDispatch(shell,'reservation'),
        beginPause:await preDispatch(shell,'confirmed'),
        beginSpa:await preDispatch(shell,'confirmed','spa'),
        beginAckLoss:await preDispatch(shell,'loss'),
        beginUncommitted:await preDispatch(shell,'undelivered'),
        beginAborted:await preDispatch(shell,'aborted'),
        settleLate:await settleAck(shell,'late'),
        settleAckLoss:await settleAck(shell,'timeout'),
        settleUncommitted:await settleAck(shell,'undelivered'),
        settleAborted:await settleAck(shell,'aborted'),
        settlePortReplacement:await settleAck(shell,'replace'),
        partialTimeout:await genuineUnknown(shell),
        fetchFailure:await genuineUnknown(shell,'fetchFailure'),
        portLossAndRestart:await genuineUnknown(shell,'restart'),
        pauseSeek:await compound(shell,'seek'),
        pauseAd:await compound(shell,'ad'),
        pauseSpa:await compound(shell,'spa'),
        pauseSeekNoAuthority:await compound(shell,'seek',false)
    };
}

module.exports={run,extractPeer,peerProgress,readRow,staleWake,compound};
