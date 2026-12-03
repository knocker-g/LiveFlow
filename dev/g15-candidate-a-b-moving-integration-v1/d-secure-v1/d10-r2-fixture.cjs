'use strict';

const assert=require('node:assert/strict');
const {setup,payload}=require('./d10-a1-test.cjs');
const {scene,aligned}=require('./d10-b0-fixture.cjs');
const {sequential}=require('./d10-b1-cd3-p-fixture.cjs');
const targetB='BBBBBBBBBBB';
const animationCount=t=>t.launches.filter(name=>name==='liveflow-danmaku').length;
const seen=(t,reason)=>t.diagnostics.some(row=>row[3]===reason);
const reads=t=>t.h.requests;

async function at(t,now){
    t.h.advanceClock(now);
    await t.flush();
}

async function liveRetirement(shell,kind){
    let mode=false,target='target',ack,accountRequest,ignoredSettlement;
    const heldAction={preFetch:'BEGIN',beginAckUnknown:'BEGIN',reserved:'CLAIM'}[kind];
    const t=await setup(shell,{mode:()=>mode,source:()=>target,
        editContent(packet){
            if(packet.kind==='D_ACCOUNT'&&packet.operation.endsWith(':READ:2')){
                if(packet.action===heldAction)accountRequest=packet.requestId;
                if(kind==='ackLoss'&&packet.action==='SETTLE')ignoredSettlement=packet.requestId;
                if(kind==='unconfirmedSettle'&&packet.action==='SETTLE')return null;
            }
            return packet;
        },
        editWorker(packet){
            if(packet.kind==='D_ACCOUNT_RESULT'&&packet.requestId===accountRequest){ack=packet;return null;}
            if(packet.kind==='D_ACCOUNT_RESULT'&&packet.requestId===ignoredSettlement)return null;
            return packet;
        }
    });
    await t.h.answer(0,t.h.livePayload());await t.flush();
    assert.equal(animationCount(t),1);
    if(kind==='noDebit'){
        // Hold the existing shared cadence past the owner's next READ due.
        // The Worker still has to evaluate the real CLAIM and return NO_DEBIT.
        const global=t.db.rows.get('@global');
        assert.equal(global.active,null);
        t.db.rows.set('@global',{...global,schedule:{...global.schedule,delay:2000}});
    }
    await at(t,1000);
    const prior=t.messages('D_ACCOUNT').filter(p=>p.operation.endsWith(':READ:2'));
    const initial=prior.find(p=>p.action===(['reserved','noDebit'].includes(kind)?'CLAIM':'BEGIN'));
    assert.ok(initial);
    if(kind==='noDebit'){
        assert.ok(seen(t,'WAIT_ACCOUNTING'));
        assert.equal(reads(t).length,1);
        assert.ok(!prior.some(p=>['BEGIN','INVOCATION'].includes(p.action)));
    }else if(heldAction){
        assert.equal(ack?.status,'COMMITTED');
        assert.equal(reads(t).length,1);
        assert.ok(!prior.some(p=>p.action==='INVOCATION'));
    }else{
        assert.equal(reads(t).length,2);
        assert.equal(prior.filter(p=>p.action==='INVOCATION').length,1);
    }
    let stream,cancelPending,releaseCancel;
    if(kind==='partial'||kind==='body'||kind==='cancelPending'){
        const text=JSON.stringify(t.h.livePayload('retired-body'));
        const response=new Response(new ReadableStream({
            start(controller){stream=controller;stream.enqueue(new TextEncoder().encode(text.slice(0,24)));},
            cancel(){if(kind==='cancelPending')return new Promise(resolve=>{cancelPending=true;releaseCancel=resolve;});}
        }));
        reads(t)[1].resolve(response);await t.flush();
        if(kind==='body')stream.remaining=text.slice(24);
    }
    t.emit('yt-navigate-start');await t.flush();
    mode=kind!=='live';target=targetB;t.show(targetB);
    t.emit('yt-page-data-updated');t.emit('yt-navigate-finish');await t.flush();
    if(kind!=='noDebit'){
        assert.equal(t.h.injections.length,1,'Full-L1 must hold DATA while old work is open');
        assert.equal(seen(t,'RETIREMENT_COMPLETED'),false);
    }
    const originalPort=t.pairs[0];
    const beforeFetch=reads(t).length;
    if(kind==='noDebit'){
        assert.ok(!t.messages('D_ACCOUNT').some(p=>p.operation===initial.operation&&p.action==='BEGIN'));
    }else if(kind==='preFetch'||kind==='reserved'){originalPort.late(ack);await t.flush();}
    else if(kind==='beginAckUnknown'){
        assert.equal(t.messages('D_ACCOUNT').filter(p=>p.action==='EXCLUDED_FETCH').length,0);
    }
    else if(['expiry','nearDeadline','cancelPending','abaExpiry'].includes(kind)){
        await at(t,15000);
        t.emit('yt-page-data-updated');t.emit('canplay');await t.flush();
        if(kind==='abaExpiry'){
            for(const targetId of ['target',targetB]){
                t.emit('yt-navigate-start');t.show(targetId);
                t.emit('yt-page-data-updated');t.emit('yt-navigate-finish');await t.flush();
            }
        }
        assert.equal(reads(t)[1].init.signal.aborted,false);
        await at(t,kind==='nearDeadline'?15999:16000);
        assert.equal(reads(t)[1].init.signal.aborted,kind!=='nearDeadline');
        if(kind==='cancelPending'){
            assert.equal(cancelPending,true);
            assert.equal(t.h.injections.length,1);
            assert.equal(seen(t,'RETIREMENT_COMPLETED'),false);
            releaseCancel();await t.flush();
        }else await t.h.answer(1,t.h.livePayload('retired-late'));
    }else if(kind==='body'){
        stream.enqueue(new TextEncoder().encode(stream.remaining));stream.close();
    }else if(kind==='partial'){
        stream.error(Error('synthetic stream failure'));
    }else if(kind==='port'||kind==='restart'){
        originalPort.client.disconnect();
        if(kind==='restart'){
            const next=await setup(shell,{existingDB:t.db,source:()=>targetB,configure({worker}){
                worker.crypto={...worker.crypto,randomUUID:()=> 'd1-replacement-worker'};
            }});
            assert.equal(reads(next).length,0);
        }
        await t.h.answer(1,t.h.livePayload('retired-port'));
    }else if(kind==='invalid'){
        reads(t)[1].resolve(new Response('{}'));
    }else if(kind==='utf8'){
        reads(t)[1].resolve(new Response(Uint8Array.of(0xff)));
    }else if(kind==='cadence'){
        const body=t.h.livePayload('retired-invalid-cadence');
        const continuation=Object.values(body.continuationContents.liveChatContinuation.continuations[0])[0];
        continuation.timeoutMs=-1;
        await t.h.answer(1,body);
    }else{
        await t.h.answer(1,t.h.livePayload('retired-complete'));
    }
    await t.flush();
    const positive=['archive','live','body','nearDeadline','ackLoss','preFetch','reserved','noDebit'].includes(kind);
    if(!positive){
        await at(t,17000);
        assert.equal(t.h.injections.length,1,kind);
        assert.equal(reads(t).length,beforeFetch,kind);
        assert.equal(animationCount(t),1,kind);
        assert.equal(seen(t,'RETIREMENT_COMPLETED'),false,kind);
        const active=t.db.rows.get(t.db.rows.get('@global').active);
        assert.ok(active,kind);
        assert.notEqual(active.stage,'CLOSED',kind);
        return {successorData:0,oldPublication:0};
    }
    assert.equal(seen(t,'AUDIT_RECEIPT_UNKNOWN'),false);
    assert.equal(t.diagnostics.filter(row=>String(row[1]).endsWith('FIRST_FAULT')).length,0);
    assert.equal(seen(t,'RETIREMENT_COMPLETED'),true,kind);
    assert.equal(t.h.injections.length,2,kind);
    assert.equal(animationCount(t),1,kind);
    const old=t.accountingRows().filter(row=>row.kind==='READ')[1];
    if(kind==='noDebit')assert.equal(t.accountingRows().filter(row=>row.kind==='READ'&&row.operation===initial.operation).length,0);
    else assert.equal(old?.classification,heldAction?'NO_EMISSION_PROVEN':'LOCAL_SETTLED_REMOTE_UNKNOWN');
    if(kind==='ackLoss'){
        assert.ok(ignoredSettlement);
        assert.equal(t.messages('D_ACCOUNT').filter(p=>p.action==='READBACK'&&p.operation===initial.operation).length,1);
    }
    await at(t,kind==='nearDeadline'?17000:3000);
    assert.equal(reads(t).length,beforeFetch+1);
    await t.h.answer(beforeFetch,mode?payload('successor-replay',[0,500]):t.h.livePayload('successor-live'));
    await t.flush();
    assert.equal(animationCount(t),2);
    assert.equal(t.publications.length,0);
    return {successorData:1,successorRead:1,successorAnimation:1,oldPublication:0};
}

async function bootstrap(shell,kind,position){
    const t=await scene(shell,{position});
    const body=sequential(kind);
    await t.h.answer(0,body);
    await t.flush();
    const expectReanchor=position!==0&&kind==='fresh';
    if(expectReanchor){
        assert.equal(reads(t).length,2);
        assert.ok(Object.hasOwn(JSON.parse(reads(t)[1].init.body),'currentPlayerState'));
        await t.answer(1,[30000,30500]);
        assert.ok(animationCount(t)>0);
    }else if(position===0){
        await t.tick(1000);
        assert.equal(reads(t).length,2);
        assert.ok(!Object.hasOwn(JSON.parse(reads(t)[1].init.body),'currentPlayerState'));
        assert.ok(animationCount(t)>0);
    }else{
        await t.tick(1000);
        assert.equal(reads(t).length,1);
        assert.equal(animationCount(t),0);
        t.snap('alignment-hold');
        assert.equal(t.reports.at(-1).reason,'REPLAY_ALIGNMENT_HOLD');
    }
    return {reanchor:Number(expectReanchor),animation:animationCount(t)};
}

async function refusedBootstrap(shell,kind){
    const t=await scene(shell,{position:30,editContent(packet){
        if(kind==='noSettlement'&&packet.kind==='D_ACCOUNT'&&packet.action==='SETTLE')return null;
        return packet;
    }});
    if(kind==='stale'){
        t.video.seeking=true;
        await t.tick(100,'seeking');
    }
    await t.h.answer(0,sequential('fresh'));
    await t.tick(16000);
    assert.equal(reads(t).length,1);
    assert.equal(animationCount(t),0);
    return {reanchor:0,animation:0};
}

async function independentSeeks(shell){
    const t=await scene(shell);
    await aligned(t);
    const baseline=reads(t).length;
    async function event(name){
        for(const listener of [...t.listeners.get(name)||[]])listener({type:name,target:t.h.r.video});
        // Flush event and client microtasks, leaving the already-armed read timer
        // in the existing scheduler queue until both DOM event tasks finish.
        await t.h.flush();
    }
    async function episode(position,epoch){
        t.video.seeking=true;await event('seeking');t.snap('seeking');
        assert.equal(t.reports.at(-1).phase,'SEEKING');
        assert.equal(t.reports.at(-1).seekEpoch,epoch);
        t.video.position=position;t.video.seeking=false;await event('seeked');t.snap('seeked');
        const state=t.reports.at(-1);
        assert.equal(state.control,'REANCHORING');
        assert.equal(state.recovery,'SEEK');
        assert.equal(state.consumed,1);
        assert.equal(reads(t).length,baseline);
    }
    await episode(10,1);
    await episode(15,2);
    await t.flush();
    assert.equal(reads(t).length,baseline+1);
    const body=JSON.parse(reads(t)[baseline].init.body);
    assert.equal(body.currentPlayerState.playerOffsetMs,15000);
    t.snap('latest-dispatch');
    assert.equal(t.reports.at(-1).consumed,2);
    assert.equal(t.reports.at(-1).seekEpoch,2);
    await t.answer(baseline,[15000,15500]);
    assert.equal(reads(t).filter(request=>Object.hasOwn(JSON.parse(request.init.body),'currentPlayerState')).length,1);
    assert.equal(animationCount(t),2);
    return {episodes:2,queuedBeforeConsumption:true,latestIntent:true,reanchor:1,moving:true};
}

async function run(shell){
    const alignment={};
    for(const kind of ['fresh','consumed','alias','ambiguous','oversized','absent'])
        alignment[kind]={aligned:await bootstrap(shell,kind,0),outside:await bootstrap(shell,kind,30)};
    alignment.stale=await refusedBootstrap(shell,'stale');
    alignment.noSettlement=await refusedBootstrap(shell,'noSettlement');
    const retirement={};
    for(const kind of ['archive','live','body','nearDeadline','ackLoss','preFetch','reserved','noDebit',
        'expiry','abaExpiry','partial','invalid','utf8','cadence','port','restart','cancelPending','beginAckUnknown','unconfirmedSettle'])
        retirement[kind]=await liveRetirement(shell,kind);
    return {alignment,retirement,seek:await independentSeeks(shell)};
}

async function baselineAlignmentAlias(shell){
    const t=await scene(shell,{position:30});
    await t.h.answer(0,sequential('alias'));
    await t.flush();
    assert.equal(reads(t).length,2);
    const seeded=JSON.parse(reads(t)[1].init.body);
    assert.ok(Object.hasOwn(seeded,'currentPlayerState'));
    assert.equal(seeded.continuation,sequential('alias').continuationContents.liveChatContinuation.continuations[0].liveChatReplayContinuationData.continuation);
    return {ineligibleReanchor:1};
}

module.exports={run,independentSeeks,baselineAlignmentAlias,bootstrap,liveRetirement};
