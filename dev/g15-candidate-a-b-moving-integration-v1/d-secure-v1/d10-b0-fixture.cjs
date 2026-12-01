'use strict';
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {setup,payload}=require('./d10-a1-test.cjs');
const TARGET_A='target', TARGET_B='BBBBBBBBBBB';

function replayPayload(index,offsets, {delay=1000,seek=true}={}){
    const body=payload('fixture-next-'+index,offsets,delay);
    if(seek)body.continuationContents.liveChatContinuation.continuations.push({
        playerSeekContinuationData:{continuation:'fixture-seek-'+index}
    });
    return body;
}

async function scene(shell,{position=0}={}){
    let owner,target=TARGET_A;
    const t=await setup(shell,{source:()=>target,configure({h,realm}){
        h.f.value(h.r.video).position=position;
        realm.captureFixtureOwner=value=>{owner=value;};
        // Capture the first returned Owner interface. Native facts, timers,
        // Worker accounting and the bundles themselves are left intact.
        vm.runInContext(`{
            const freeze=Object.freeze, capture=globalThis.captureFixtureOwner;
            delete globalThis.captureFixtureOwner;
            Object.freeze=value=>{
                const result=freeze(value);
                if(value&&Object.hasOwn(value,'openBootstrap')&&Object.hasOwn(value,'localReadExit')&&
                    Object.hasOwn(value,'status')){
                    Object.freeze=freeze;
                    capture(result);
                }
                return result;
            };
        }`,realm);
    }});
    assert.ok(owner,'the composed owner interface was not captured');
    assert.equal(t.h.requests.length,1);
    let serial=0;
    const reports=[];
    function snap(label){
        const s=owner.status(),account=t.accountingRows().filter(row=>row.kind==='READ');
        const reasons=t.diagnostics.slice(serial).filter(row=>
            ['OWNER_ADMISSION','READ_BEGIN','READ_DISPATCH','ACCOUNTING','READ_SETTLEMENT','COLLECTOR_REJECTION',
                'COLLECTOR_FIRST_FAULT','RETIREMENT','RENDERER_HANDOFF'].includes(row[1]))
            .map(([,stage,result,reason])=>[stage,result,reason]);
        serial=t.diagnostics.length;
        reports.push({label,phase:s.phase,control:s.replayPhase,reason:s.reason,accepted:s.accepted,
            pending:s.pending,consumed:s.consumedAuthorities,recovery:s.recovery,lastReanchor:s.lastReanchor,
            attempts:s.attempts,foreground:s.foregroundResult,scopeFault:s.pendingScopes?.collectorFault===true,
            coverageSpent:s.coverageEpisodeSpent,temporalReplaced:s.temporalReplaced,
            extracts:t.h.injections.length,reads:t.h.requests.map(req=>Object.hasOwn(JSON.parse(req.init.body),'currentPlayerState')?'REANCHOR':'ORDINARY'),
            animationStarts:t.launches.filter(name=>name==='liveflow-danmaku').length,
            begin:t.messages('D_ACCOUNT').filter(p=>p.action==='BEGIN').length,
            rows:account.map(({stage,classification})=>[stage,classification]),reasons});
    }
    async function tick(at,event){
        t.h.advanceClock(at);
        if(event)for(const listener of [...t.listeners.get(event)||[]])listener({type:event,target:t.h.r.video});
        await t.flush();
    }
    async function answer(index,offsets,opts){
        assert.ok(t.h.requests[index]);
        // Fresh fixture continuations per real response use; raw payloads never
        // enter the observations.
        const body=replayPayload(index,offsets,opts);
        await t.h.answer(index,body);await t.flush();
    }
    const hidden=value=>{
        const document=t.h.f.value(t.h.f.document);
        document.hidden=value;document.visibility=value?'hidden':'visible';
    };
    const ad=value=>t.h.f.value(t.h.r.player).classes[value?'add':'delete']('ad-showing');
    const go=()=>{
        target=TARGET_B;t.show(target);t.emit('yt-page-data-updated');t.emit('yt-navigate-finish');
    };
    return {...t,tick,answer,snap,reports,hidden,ad,go};
}

async function aligned(t,opts){await t.answer(0,[0,500],opts);}

async function initialAlignment(shell,offsets,seek){
    const t=await scene(shell,{position:30});
    await t.answer(0,offsets,{seek});
    t.snap('bootstrap-response');
    await t.tick(1000);
    if(t.h.requests[1]&&Object.hasOwn(JSON.parse(t.h.requests[1].init.body),'currentPlayerState')){
        t.snap('first-reanchor');
        await t.answer(1,[30000,30400]);
        await t.tick(2000);
        t.snap('reanchor-response');
    }else if(t.h.requests[1]){
        await t.answer(1,[30000,30400]);
        t.snap('sequential-response');
    }
    return t.reports;
}

async function interruption(shell,kind,window,seek=true){
    const t=await scene(shell);
    await aligned(t,{seek,delay:window==='waiting'?10000:1000});
    if(window!=='idle'){
        await t.tick(1000);
        if(window==='waiting')assert.equal(t.h.requests.length,1);
        else assert.equal(t.h.requests.length,2);
        t.snap(window==='waiting'?'accounting-wait':'sequential-dispatched');
    }
    const apply=value=>{
        if(kind==='pause')t.video.paused=value;
        if(kind==='seek'){t.video.seeking=value;if(!value)t.video.position=15;}
        if(kind==='ad')t.ad(value);
        if(kind==='hidden')t.hidden(value);
    };
    const signals={pause:['pause','playing'],seek:['seeking','seeked'],
        ad:['yt-page-data-updated','canplay'],hidden:['visibilitychange','visibilitychange']}[kind];
    apply(true);
    await t.tick(window==='idle'?200:1100,signals[0]);
    t.snap('interrupted');
    if(window==='dispatched'){
        await t.answer(1,[0]);
        t.snap('late-response');
    }
    apply(false);
    await t.tick(window==='waiting'?10000:2300,signals[1]);
    t.snap('resumed');
    const next=window==='dispatched'?2:1;
    if(t.h.requests[next]){
        const pos=kind==='seek'?15000:0;
        await t.answer(next,[pos,pos+500]);
        t.snap('resume-response');
    }
    if(window==='dispatched'){
        await t.tick(40000,signals[1]);
        t.snap('after-cooldown');
    }
    assert.equal(new Set(t.h.requests.map(r=>JSON.parse(r.init.body).continuation)).size,t.h.requests.length);
    return t.reports;
}

async function playbackRate(shell){
    const t=await scene(shell);
    await t.answer(0,[0,3000],{delay:9000});
    t.snap('before-rate');
    t.video.rate=2;
    t.video.position=1;
    await t.tick(500,'ratechange');
    t.snap('still-future');
    t.video.position=3;
    await t.tick(1500,'timeupdate');
    t.snap('now-due');
    return t.reports;
}

async function coverageHole(shell,progress){
    const t=await scene(shell);
    await t.answer(0,[0,60000],{delay:9000});
    t.snap('future-pending');
    await t.tick(9000,'timeupdate');
    t.snap('hole-opportunity');
    if(t.h.requests[1]){
        await t.answer(1,progress?[0,500]:[70000]);
        await t.tick(10000,'timeupdate');
        t.snap('response');
        if(!progress&&t.h.requests[2]){
            await t.answer(2,[80000]);
            await t.tick(15000,'timeupdate');
            t.snap('same-episode');
        }
    }
    return t.reports;
}

async function postBegin(shell,partial){
    const t=await scene(shell);
    if(partial){
        const stream=new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('{"continuationContents":'));}});
        t.h.requests[0].resolve(new Response(stream));await t.flush();
    }
    t.go();await t.tick(200);
    t.snap('navigated');
    if(!partial)await t.answer(0,[0]);
    await t.tick(40000);
    t.snap('after-settlement');
    return t.reports;
}

async function run(shell){
    const cases={
        alignmentAligned:()=>initialAlignment(shell,[30000,30500],true),
        alignmentOutside:()=>initialAlignment(shell,[0],true),
        alignmentUnknown:()=>initialAlignment(shell,[],true),
        alignmentNoAuthority:()=>initialAlignment(shell,[0],false),
        pauseIdle:()=>interruption(shell,'pause','idle'),
        pauseWait:()=>interruption(shell,'pause','waiting'),
        pauseDispatch:()=>interruption(shell,'pause','dispatched'),
        seekIdle:()=>interruption(shell,'seek','idle'),
        seekWait:()=>interruption(shell,'seek','waiting'),
        seekDispatch:()=>interruption(shell,'seek','dispatched'),
        seekNoAuthority:()=>interruption(shell,'seek','idle',false),
        adIdle:()=>interruption(shell,'ad','idle'),
        adWait:()=>interruption(shell,'ad','waiting'),
        adDispatch:()=>interruption(shell,'ad','dispatched'),
        foregroundIdle:()=>interruption(shell,'hidden','idle'),
        playbackRate:()=>playbackRate(shell),
        coverageProgress:()=>coverageHole(shell,true),
        coverageNoProgress:()=>coverageHole(shell,false),
        postBeginLate:()=>postBegin(shell,false),
        postBeginBody:()=>postBegin(shell,true)
    };
    const results={};
    for(const [name,execute] of Object.entries(cases))results[name]=await execute();
    const last=name=>results[name].at(-1);
    const step=(name,label)=>results[name].find(row=>row.label===label);
    const fault=(name,reason)=>results[name].some(row=>row.reasons.some(r=>r[2]===reason));
    const reanchors=name=>last(name).reads.filter(mode=>mode==='REANCHOR').length;
    assert.deepEqual(last('alignmentAligned').reads,['ORDINARY','ORDINARY']);
    assert.equal(last('alignmentAligned').animationStarts,2);
    for(const name of ['alignmentOutside','alignmentUnknown']){
        assert.equal(step(name,'bootstrap-response').animationStarts,0);
        assert.equal(step(name,'bootstrap-response').accepted,0);
        assert.ok(fault(name,'AUDIT_RECEIPT_UNKNOWN'));
        assert.equal(reanchors(name),1);
        assert.deepEqual(last(name).reads,['ORDINARY','REANCHOR','ORDINARY']);
        assert.equal(last(name).animationStarts,1);
    }
    assert.equal(last('alignmentNoAuthority').reason,'REPLAY_ALIGNMENT_HOLD');
    assert.equal(last('alignmentNoAuthority').animationStarts,0);
    assert.equal(reanchors('alignmentNoAuthority'),0);
    assert.equal(last('pauseIdle').animationStarts,2);
    assert.equal(step('pauseIdle','interrupted').reads.length,1);
    for(const name of ['pauseWait','pauseDispatch']){
        assert.equal(step(name,'interrupted').reason,'REPLAY_PAUSED_IN_FLIGHT');
        assert.equal(last(name).reads.length,step(name,'interrupted').reads.length);
        assert.equal(last(name).animationStarts,1);
    }
    for(const [name,cause] of [['seekIdle','SEEK'],['seekWait','SEEK'],['adIdle','AD_EXIT'],['adWait','AD_EXIT'],['foregroundIdle','FOREGROUND']]){
        assert.equal(last(name).lastReanchor,cause);
        assert.equal(reanchors(name),1);
        assert.equal(step(name,'interrupted').pending,0);
        assert.equal(step(name,'interrupted').reads.length,1);
        assert.equal(last(name).animationStarts,2);
        assert.equal(fault(name,'AUDIT_RECEIPT_UNKNOWN'),name.endsWith('Wait'));
    }
    assert.equal(last('seekNoAuthority').reason,'REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE');
    assert.equal(last('seekNoAuthority').reads.length,1);
    for(const name of ['seekDispatch','adDispatch']){
        assert.ok(fault(name,'POST_BEGIN_UNKNOWN'));
        assert.equal(last(name).accepted,1);
        assert.equal(last(name).reads.length,2);
        assert.equal(last(name).animationStarts,1);
        assert.ok(last(name).rows.some(row=>row[1]==='EMISSION_UNKNOWN'));
    }
    assert.equal(step('playbackRate','still-future').animationStarts,1);
    assert.equal(last('playbackRate').animationStarts,2);
    assert.equal(last('playbackRate').reads.length,1);
    for(const name of ['coverageProgress','coverageNoProgress']){
        assert.equal(reanchors(name),1);
        assert.equal(last(name).lastReanchor,'COVERAGE_HOLE');
        assert.equal(step(name,'hole-opportunity').pending,1);
        assert.equal(step(name,'response').pending,2);
        assert.equal(last(name).temporalReplaced,0);
        assert.equal(last(name).reads[2],'ORDINARY');
    }
    assert.equal(last('coverageProgress').animationStarts,2);
    assert.equal(last('coverageNoProgress').animationStarts,1);
    assert.equal(last('coverageNoProgress').coverageSpent,true);
    for(const name of ['postBeginLate','postBeginBody']){
        assert.ok(fault(name,'POST_BEGIN_UNKNOWN'));
        assert.equal(last(name).accepted,0);
        assert.equal(last(name).animationStarts,0);
        assert.equal(last(name).reads.length,1);
        assert.equal(last(name).extracts,1);
        assert.ok(last(name).rows.some(row=>row[1]==='EMISSION_UNKNOWN'));
    }
    return results;
}
module.exports={run};
