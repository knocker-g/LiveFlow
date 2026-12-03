'use strict';
const assert=require('node:assert/strict');
const {setup,payload}=require('./d10-a1-test.cjs');
const {scene,aligned}=require('./d10-b0-fixture.cjs');
const {sequential}=require('./d10-b1-cd3-p-fixture.cjs');
const core=require('../../../src/chat-read-core.js');

const B='BBBBBBBBBBB';
const starts=t=>t.launches.filter(n=>n==='liveflow-danmaku').length;
const reanchors=t=>t.h.requests.map((r,i)=>Object.hasOwn(JSON.parse(r.init.body),'currentPlayerState')?i:-1).filter(i=>i>=0);
const diag=(t,reason)=>t.diagnostics.some(row=>row[3]===reason);
const activeRead=t=>t.db.rows.get(t.db.rows.get('@global').active);
function accountRows(t){return [...t.db.rows.values()].filter(r=>r.kind==='DATA');}
async function cue(t,name){for(const listener of [...t.listeners.get(name)||[]])listener({type:name,target:t.h.r.video});await t.flush();}
async function clock(t,now){t.h.advanceClock(now);await t.flush();}
async function answer(t,index,replay){await t.h.answer(index,replay?payload('archive-fixture-next',[0,500]):t.h.livePayload('live-fixture-next'));await t.flush();}

async function crossTarget(shell,kind){
    const fromReplay=kind==='archiveToLive',toReplay=!fromReplay&&kind!=='waitLive';
    let mode=fromReplay,target='target';
    const t=await setup(shell,{mode:()=>mode,source:()=>target,closedChat:true});
    await answer(t,0,fromReplay);
    assert.equal(starts(t),1);
    if(['lateValid','unknown'].includes(kind)){await clock(t,1000);assert.equal(t.h.requests.length,2);}
    const pre=t.h.requests.length;
    if(kind!=='lag'){mode=toReplay;target=B;}
    let release;
    if(kind.startsWith('wait')){
        const execute=t.h.api.scripting.executeScript;
        t.h.api.scripting.executeScript=async request=>{
            const result=await execute(request);
            if(t.h.injections.length===2)await new Promise(resolve=>{release=resolve;});
            return result;
        };
    }
    await cue(t,'yt-navigate-start');
    t.show(B);await cue(t,'yt-page-data-updated');await cue(t,'yt-navigate-finish');
    await clock(t,kind==='lateValid'||kind==='unknown'?1100:200);
    if(kind==='lateValid'||kind==='unknown'){
        assert.equal(t.h.injections.length,1);
        if(kind==='lateValid')await answer(t,1,false);
        else{t.h.requests[1].reject(Error('fixture transport interruption'));await t.flush();}
        await clock(t,40000);
        const active=activeRead(t);
        assert.equal(active?.classification,'EMISSION_UNKNOWN');
        assert.equal(t.h.injections.length,1);
        assert.equal(starts(t),1);
        return {classification:kind==='unknown'?'GENUINE_UNKNOWN':'CONTINUITY_LIMIT',
            boundary:'LOCAL_TRANSPORT_UNKNOWN_FULL_L1',data:1,main:1,read:pre,staleAnimation:0,
            accounting:active.classification,stage:active.stage,retired:diag(t,'RETIREMENT_COMPLETED'),
            parserAuditUnknown:diag(t,'AUDIT_RECEIPT_UNKNOWN')};
    }
    assert.ok(diag(t,'RETIREMENT_COMPLETED'));
    if(kind==='lag'){
        assert.ok(diag(t,'PREDECESSOR_TARGET_LAG'));
        mode=true;target=B;
        await clock(t,300);await cue(t,'yt-page-data-updated');
        await clock(t,2199);
        assert.equal(t.h.injections.length,2);
        await clock(t,2400);
        assert.equal(t.h.injections.length,3);
        assert.ok(diag(t,'B1R_WAIT_ELAPSED'));
    }
    if(kind.startsWith('wait')){
        assert.equal(typeof release,'function');
        t.video.readyState=1;
        await cue(t,'canplay');release();await t.flush();
        assert.equal(t.h.requests.length,1);
        t.video.readyState=4;await cue(t,'canplay');
    }
    await clock(t,kind==='lag'?3500:1200);
    const replies=t.pairs.flatMap(p=>p.replies).filter(p=>p.kind==='D_RESULT');
    const last=replies.at(-1),rows=accountRows(t),op=rows.at(-1);
    if(kind==='lag'||kind==='waitReplay'){
        assert.equal(t.h.requests.length,1);
        assert.equal(starts(t),1);
        assert.equal(op?.state,'SPENT');
        if(kind==='lag'){
            assert.equal(last.result?.mode,'replay');
            assert.notEqual(last.replayReady,true);
            assert.equal(op.result,'DENIED');
        }else{
            assert.equal(last.replayReady,true);
            assert.equal(op.result,'READY');
        }
        await cue(t,'yt-page-data-updated');
        assert.ok(diag(t,'ATTEMPT_ALREADY_USED')||diag(t,'RECOVERY_EXHAUSTED'),kind);
        return {classification:'SOURCE_DEFECT_REPRODUCED',boundary:kind==='lag'?'WORKER_RECOVERY_REPLAY_NOT_QUALIFIED':'REPLAY_MEDIA_WAIT_NOT_HELD',
            data:rows.length,main:t.h.injections.length,read:t.h.requests.length,replayReady:last.replayReady===true,
            durable:op.result,retired:true};
    }
    assert.equal(t.h.requests.length,2);
    assert.match(t.h.requests[1].url,toReplay?/get_live_chat_replay\?/:/get_live_chat\?/);
    if(toReplay)assert.equal(last.replayReady,true);
    await answer(t,1,toReplay);
    assert.equal(starts(t),2);
    if(kind==='waitLive')assert.ok(diag(t,'DATA_HELD_ADMITTED'));
    return {classification:'PASS',data:rows.length,main:t.h.injections.length,read:2,animation:2,
        replayReady:last.replayReady===true,retired:true,held:diag(t,'DATA_HELD_ADMITTED')};
}
async function seek(t,now,position){
    t.video.seeking=true;await t.tick(now,'seeking');
    t.video.seeking=false;t.video.position=position;await t.tick(now+100,'seeked');
}
function replayStatus(t,label){
    t.snap(label);
    const s=t.reports.at(-1);
    return {phase:s.phase,control:s.control,reason:s.reason,accepted:s.accepted,
        consumed:s.consumed,read:s.reads.length,reanchors:reanchors(t).length,
        animations:s.animationStarts,lastReanchor:s.lastReanchor,
        proofFault:s.reasons.some(x=>x[2]==='AUDIT_RECEIPT_UNKNOWN'),
        bodyGuard:t.diagnostics.some(row=>row[1]==='BODY_GUARD'&&row[3]==='CONTINUATION')};
}

async function replacement(shell,kind){
    const t=await scene(shell);
    await aligned(t);
    await t.tick(1000);
    assert.equal(t.h.requests.length,2);
    const body=sequential(({fresh:'fresh',consumed:'consumed',alias:'alias',ambiguous:'ambiguous',oversized:'oversized',absent:'absent',same:'duplicate'})[kind]);
    await t.h.answer(1,body);await t.flush();
    await seek(t,1200,15);await t.tick(3000,'timeupdate');
    const i=reanchors(t)[0];
    const choice=i===undefined?'NONE':JSON.parse(t.h.requests[i].init.body).continuation==='fixture-seek-0'?'PREVIOUS':'REPLACEMENT';
    if(i!==undefined)await t.answer(i,[15000,15500],{seek:false});
    const status=replayStatus(t,'after-seek');
    return {choice,...status};
}

async function consecutive(shell,kind){
    let begin,ack;
    const t=await scene(shell,{
        editContent(packet){
            if(kind==='preFetch'&&packet.action==='BEGIN'&&packet.operation.endsWith(':READ:2'))begin=packet;
            return packet;
        },
        editWorker(packet){
            if(packet.kind==='D_ACCOUNT_RESULT'&&packet.requestId===begin?.requestId){ack=packet;return null;}
            return packet;
        }
    });
    await aligned(t);
    if(kind==='unconsumed'){
        t.video.seeking=true;await t.tick(100,'seeking');
        assert.equal(replayStatus(t,'before-latest').consumed,1);
        await t.tick(200,'seeking');
        t.video.seeking=false;t.video.position=15;await t.tick(300,'seeked');
        assert.equal(reanchors(t).length,1);
        await t.answer(reanchors(t)[0],[15000,15500]);
        return replayStatus(t,'before-consumption');
    }
    await seek(t,100,10);
    if(kind==='preFetch'){
        assert.equal(ack?.status,'COMMITTED');
        assert.equal(reanchors(t).length,0);
        await seek(t,350,15);
        t.pairs[0].late(ack);await t.flush();
        await t.tick(5000,'timeupdate');
        assert.equal(reanchors(t).length,0);
        const old=t.accountingRows().filter(r=>r.kind==='READ').at(-1);
        return {oldFetch:0,accounting:old.classification,
            ...replayStatus(t,'pre-fetch-second')};
    }
    assert.equal(reanchors(t).length,1);
    const first=reanchors(t)[0];
    if(kind==='inFlight'){
        await seek(t,350,15);
        const before=starts(t);
        await t.answer(first,[10000,10500]);
        await t.tick(5000,'timeupdate');
        return {staleAnimation:starts(t)-before,...replayStatus(t,'in-flight-second')};
    }
    await t.answer(first,[10000,10500],{seek:kind!=='noFresh'});
    if(kind==='single')return replayStatus(t,'single');
    await seek(t,350,15);
    if(t.h.requests.length>2&&reanchors(t).length===1){
        const seq=t.h.requests.findIndex((_,i)=>i>first&&!reanchors(t).includes(i));
        if(seq!==-1)await t.answer(seq,[10000,10500],{seek:false});
    }
    await t.tick(2000,'timeupdate');
    const next=reanchors(t)[1];
    if(next!==undefined)await t.answer(next,[15000,15500]);
    assert.equal(new Set(t.h.requests.map(r=>JSON.parse(r.init.body).continuation)).size,t.h.requests.length);
    return replayStatus(t,'consecutive');
}

async function alignment(shell,kind){
    const t=await scene(shell);
    await aligned(t);
    await seek(t,100,15);
    const index=reanchors(t)[0];
    assert.notEqual(index,undefined);
    const offsets={aligned:[15000,15500],before:[1000],empty:[],invalid:[15000]}[kind];
    const body=payload('alignment-fixture-next',offsets,1000);
    if(kind==='invalid')body.continuationContents.liveChatContinuation.actions=null;
    const relation=core.summarizePlayerSeekDiagnosticResponse(body,15000).responseOffsetRelation;
    await t.h.answer(index,body);await t.flush();
    return {relation,...replayStatus(t,'alignment')};
}

async function seekAccounting(shell,kind){
    let pending,ack;
    const hold={reserved:'CLAIM',begin:'BEGIN'}[kind];
    const t=await scene(shell,{
        editContent(packet){
            if(hold&&packet.action===hold&&packet.operation.endsWith(':READ:2'))pending=packet;
            return packet;
        },
        editWorker(packet){
            if(packet.kind==='D_ACCOUNT_RESULT'&&packet.requestId===pending?.requestId){ack=packet;return null;}
            return packet;
        }
    });
    await aligned(t,{delay:kind==='noDebit'?9000:1000});
    await t.tick(1000);
    const before=starts(t);
    let now=1100;
    if(kind==='noDebit'){
        await t.answer(1,[],{seek:false});await t.tick(2000);
        assert.ok(diag(t,'WAIT_ACCOUNTING'));
        now=2100;
    }else if(hold){
        assert.equal(ack?.status,'COMMITTED');assert.equal(t.h.requests.length,1);
    }else assert.equal(t.h.requests.length,2);
    t.video.seeking=true;await t.tick(now,'seeking');
    if(hold){t.pairs[0].late(ack);await t.flush();}
    if(kind==='validBody')await t.answer(1,[0,500]);
    if(kind==='unknown'){t.h.requests[1].reject(Error('fixture transport interruption'));await t.flush();}
    assert.equal(starts(t),before);
    const settled=replayStatus(t,'old-exit');
    const accounting=kind==='noDebit'?'NO_DEBIT':t.accountingRows().filter(r=>r.kind==='READ').at(-1)?.classification;
    const active=!!activeRead(t);
    const local=t.localRead();
    const pendingAt=t.h.requests.length;
    t.video.seeking=false;t.video.position=15;await t.tick(now+100,'seeked');
    const waited=reanchors(t).length===0;
    if(kind==='noDebit'){
        await t.tick(8999,'timeupdate');
        assert.equal(reanchors(t).length,0);
    }
    await t.tick(kind==='noDebit'?9000:5000,'timeupdate');
    const r=reanchors(t).at(-1);
    if(r!==undefined)await t.answer(r,[15000,15500]);
    const status=replayStatus(t,'seek-exit');
    return {accounting,active,localRoots:local.counts.READ_ROOT,auditFinalizers:local.counts.AUDIT_FINALIZER,
        oldAuditFault:settled.proofFault,waited,extraRead:t.h.requests.length-pendingAt,...status};
}

async function run(shell){
    const spa={};
    for(const kind of ['initial','lag','waitLive','waitReplay','lateValid','unknown','archiveToLive'])
        spa[kind]=await crossTarget(shell,kind);
    const seekTokens={},seekSequence={},seekAlignment={};
    for(const kind of ['fresh','consumed','alias','ambiguous','oversized','absent','same'])
        seekTokens[kind]=await replacement(shell,kind);
    for(const kind of ['single','fresh','noFresh','unconsumed','preFetch','inFlight'])
        seekSequence[kind]=await consecutive(shell,kind);
    for(const kind of ['aligned','before','empty','invalid'])
        seekAlignment[kind]=await alignment(shell,kind);
    const accounting={};
    for(const kind of ['noDebit','reserved','begin','validBody','unknown'])
        accounting[kind]=await seekAccounting(shell,kind);
    const cadence=await require('./d10-b2-r2-fixture.cjs').checkEpisodes(shell);
    for(const kind of ['fresh','absent','same'])assert.equal(seekTokens[kind].reanchors,1);
    for(const kind of ['alias','ambiguous'])assert.equal(seekTokens[kind].choice,'REPLACEMENT');
    assert.equal(seekTokens.consumed.reason,'REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE');
    assert.equal(seekTokens.oversized.bodyGuard,true);
    assert.equal(seekTokens.oversized.reanchors,0);
    for(const kind of ['preFetch','inFlight','noFresh'])
        assert.equal(seekSequence[kind].reason,'REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE');
    assert.equal(seekSequence.fresh.reanchors,2);
    assert.equal(seekSequence.unconsumed.reanchors,1);
    for(const kind of ['before','empty'])assert.equal(seekAlignment[kind].reason,'REPLAY_ALIGNMENT_INVALID');
    assert.equal(seekAlignment.invalid.reason,'REPLAY_RESPONSE_INVALID');
    for(const kind of ['reserved','begin'])assert.equal(accounting[kind].accounting,'NO_EMISSION_PROVEN');
    for(const kind of ['noDebit','reserved','begin','validBody']){
        assert.equal(accounting[kind].reanchors,1);
        assert.equal(accounting[kind].active,false);
        assert.equal(accounting[kind].localRoots,0);
        assert.equal(accounting[kind].auditFinalizers,0);
    }
    assert.equal(accounting.unknown.active,true);
    assert.equal(accounting.unknown.extraRead,0);
    const classify=(entries,labels)=>{
        for(const [key,[classification,boundary]] of Object.entries(labels))
            Object.assign(entries[key],{classification,boundary});
    };
    classify(seekTokens,{
        fresh:['PASS','REPLACEMENT_USED'],absent:['PASS','OLD_AUTHORITY_PRESERVED'],same:['PASS','SAME_TOKEN_USED_ONCE'],
        consumed:['SOURCE_DEFECT_REPRODUCED','AUTHORITY_REPLACEMENT_DROPS_OLD'],
        alias:['SOURCE_DEFECT_REPRODUCED','ALIAS_REPLACES_AUTHORITY'],ambiguous:['SOURCE_DEFECT_REPRODUCED','FIRST_SEEK_ENTRY_REPLACES_AUTHORITY'],
        oversized:['SOURCE_DEFECT_REPRODUCED','BODY_GUARD_CONTINUATION']
    });
    classify(seekSequence,{
        single:['PASS','REANCHOR_SUCCEEDED'],fresh:['PASS','FRESH_AUTHORITY_RECOVERY'],unconsumed:['PASS','LATEST_SEEK_BEFORE_CONSUMPTION'],
        noFresh:['CONTINUITY_LIMIT','REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE'],
        preFetch:['CONTINUITY_LIMIT','REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE'],inFlight:['CONTINUITY_LIMIT','REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE']
    });
    classify(seekAlignment,{
        aligned:['PASS','REANCHOR_SUCCEEDED'],before:['EXPECTED_POLICY_DENIAL','REPLAY_ALIGNMENT_INVALID'],
        empty:['CONTINUITY_LIMIT','REPLAY_ALIGNMENT_INVALID'],invalid:['EXPECTED_POLICY_DENIAL','REPLAY_RESPONSE_INVALID']
    });
    classify(accounting,{
        noDebit:['PASS','FINITE_NO_DEBIT'],reserved:['PASS','NO_EMISSION_PROVEN'],
        begin:['PASS','NO_EMISSION_PROVEN'],validBody:['PASS','DISCARDED_SETTLEMENT_COMMITTED'],
        unknown:['GENUINE_UNKNOWN','SHARED_ACTIVE_RESERVATION']
    });
    return {spa,seekTokens,seekSequence,seekAlignment,accounting,
        cadence:{fetchCount:cadence.fetchTimes.length,episodeCount:cadence.episodeCount,animation:cadence.animationStarts}};
}
module.exports={run};
