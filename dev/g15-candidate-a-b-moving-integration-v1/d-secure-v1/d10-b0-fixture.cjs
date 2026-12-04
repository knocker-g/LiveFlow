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

async function scene(shell,{position=0,editContent,editWorker,configure}={}){
    let owner,auditPort,target=TARGET_A;
    const t=await setup(shell,{source:()=>target,editContent,editWorker,configure({h,realm}){
        configure?.(h,realm);
        h.f.value(h.r.video).position=position;
        realm.captureFixtureOwner=(kind,value)=>{if(kind==="owner")owner=value;else auditPort=value;};
        // Capture the first returned Owner interface. Native facts, timers,
        // Worker accounting and the bundles themselves are left intact.
        vm.runInContext(`{
            const freeze=Object.freeze, capture=globalThis.captureFixtureOwner;
            delete globalThis.captureFixtureOwner;
            let ownerSeen=false, auditSeen=false;
            Object.freeze=value=>{
                const result=freeze(value);
                if(!auditSeen&&value&&Object.hasOwn(value,'proofCoverage')&&Object.hasOwn(value,'recognizeAuditProof')){
                    auditSeen=true;capture('audit',result);
                }
                if(!ownerSeen&&value&&Object.hasOwn(value,'openBootstrap')&&Object.hasOwn(value,'localReadExit')&&
                    Object.hasOwn(value,'status')){
                    ownerSeen=true;capture('owner',result);
                }
                if(ownerSeen&&auditSeen)Object.freeze=freeze;
                return result;
            };
        }`,realm);
    }});
    assert.ok(owner&&auditPort,'the composed Owner and audit interfaces were not captured');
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
            pending:s.pending,consumed:s.consumedAuthorities,recovery:s.recovery,lastReanchor:s.lastReanchor,seekEpoch:s.seekEpoch,
            attempts:s.attempts,auditProofs:auditPort.proofCoverage().audit,foreground:s.foregroundResult,scopeFault:s.pendingScopes?.collectorFault===true,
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
    return {...t,tick,answer,snap,reports,hidden,ad,go,
        localRead:()=>({inFlight:auditPort.readLifetime().inFlight,...auditPort.localReadExit.status()})};
}

async function aligned(t,opts){await t.answer(0,[0,500],opts);}

async function initialAlignment(shell,offsets,seek,successor=false){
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
    if(successor)await navigateAfterRecovery(t,2);
    return t.reports;
}

async function navigateAfterRecovery(t, oldSequentialIndex) {
    assert.equal(t.h.requests.length, oldSequentialIndex+1);
    await t.answer(oldSequentialIndex,[],{delay:30000});
    t.snap('before-navigation');
    const animations=t.launches.filter(name=>name==='liveflow-danmaku').length;
    t.video.position=0;
    t.go();
    await t.tick(15000);
    assert.equal(t.h.injections.length,2,JSON.stringify(t.diagnostics.slice(-14)));
    assert.equal(t.h.requests.length,oldSequentialIndex+1);
    const retiredAt=t.diagnostics.findIndex(row=>row[3]==='RETIREMENT_COMPLETED');
    const nextDataAt=t.diagnostics.findLastIndex(row=>row[3]==='DATA_SENT');
    assert.ok(retiredAt>=0&&nextDataAt>retiredAt,'successor DATA before Full-L1 retirement');
    assert.equal(t.launches.filter(name=>name==='liveflow-danmaku').length,animations);
    t.snap('retired');
    await t.tick(65000,'playing');
    assert.equal(t.h.requests.length,oldSequentialIndex+2);
    await t.answer(oldSequentialIndex+1,[0,500]);
    assert.equal(t.launches.filter(name=>name==='liveflow-danmaku').length,animations+1,JSON.stringify(t.diagnostics.slice(-30)));
    t.snap('successor-moving');
}

async function interruption(shell,kind,window,seek=true,successor=false,cd2=false){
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
    if(window==='dispatched'&&!cd2){
        await t.tick(40000,signals[1]);
        t.snap('after-cooldown');
    }
    assert.equal(new Set(t.h.requests.map(r=>JSON.parse(r.init.body).continuation)).size,t.h.requests.length);
    if(successor)await navigateAfterRecovery(t,2);
    return t.reports;
}

async function delayedInterruption(shell, outcome, settlementUnknown = false) {
    let claims=0, held;
    const actions=new Map();
    const t=await scene(shell,{
        editContent(packet){
            if(packet.kind==='D_ACCOUNT')actions.set(packet.requestId,packet.action);
            return packet;
        },
        editWorker(packet){
            if(packet.kind!=='D_ACCOUNT_RESULT')return packet;
            const action=actions.get(packet.requestId);
            if(action==='CLAIM'&&++claims===2){held=packet;return null;}
            if(action==='NO_EMISSION'&&settlementUnknown)return {...packet,status:'UNKNOWN_DENY'};
            return packet;
        }
    });
    await aligned(t,{delay:outcome==='COMMITTED'?1000:10000});
    await t.tick(1000);
    assert.equal(held?.status,outcome);
    t.video.seeking=true;
    await t.tick(1100,'seeking');
    t.snap('claim-pending');
    assert.equal(t.reports.at(-1).auditProofs,1);
    assert.equal(t.h.requests.length,1);
    t.pairs[0].late(held);
    await t.flush();
    t.pairs[0].late(held);
    t.pairs[0].late({kind:'D_BUDGET_WAKE',budget:'READ'});
    await t.flush();
    t.snap('claim-released');
    assert.equal(t.h.requests.length,1);
    assert.equal(t.reports.at(-1).begin,1);
    assert.equal(t.messages('D_ACCOUNT').filter(p=>p.action==='NO_EMISSION').length,outcome==='COMMITTED'?1:0);
    const auditRejected=t.diagnostics.some(row=>row[3]==='AUDIT_RECEIPT_UNKNOWN');
    assert.equal(auditRejected,settlementUnknown);
    if(settlementUnknown){
        t.go();
        await t.tick(30000);
        assert.equal(t.h.injections.length,1);
        assert.equal(t.h.requests.length,1);
    }else{
        if(outcome==='COMMITTED')assert.ok(t.accountingRows().some(row=>row.classification==='NO_EMISSION_PROVEN'));
        t.video.seeking=false;t.video.position=15;
        await t.tick(12000,'seeked');
        assert.equal(t.h.requests.length,2);
        await t.answer(1,[15000,15500]);
        await navigateAfterRecovery(t,2);
    }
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

async function postBegin(shell,partial,cd2=false){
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
    if(cd2&&!partial&&t.h.requests[1]){await t.answer(1,[0,500]);t.snap('successor-moving');}
    return t.reports;
}

async function run(shell,{corrected=false,cd1=false,cd2=false}={}){
    const cases={
        alignmentAligned:()=>initialAlignment(shell,[30000,30500],true),
        alignmentOutside:()=>initialAlignment(shell,[0],true,corrected),
        alignmentUnknown:()=>initialAlignment(shell,[],true,corrected),
        alignmentNoAuthority:()=>initialAlignment(shell,[0],false),
        pauseIdle:()=>interruption(shell,'pause','idle'),
        pauseWait:()=>interruption(shell,'pause','waiting'),
        pauseDispatch:()=>interruption(shell,'pause','dispatched',true,false,cd2),
        seekIdle:()=>interruption(shell,'seek','idle'),
        seekWait:()=>interruption(shell,'seek','waiting',true,corrected),
        seekDispatch:()=>interruption(shell,'seek','dispatched',true,false,cd2),
        seekNoAuthority:()=>interruption(shell,'seek','idle',false),
        adIdle:()=>interruption(shell,'ad','idle'),
        adWait:()=>interruption(shell,'ad','waiting',true,corrected),
        adDispatch:()=>interruption(shell,'ad','dispatched',true,false,cd2),
        ...(cd2?{hiddenDispatch:()=>interruption(shell,'hidden','dispatched',true,false,true)}:{}),
        foregroundIdle:()=>interruption(shell,'hidden','idle'),
        ...(corrected?{hiddenWait:()=>interruption(shell,'hidden','waiting',true,true)}:{}),
        playbackRate:()=>playbackRate(shell),
        coverageProgress:()=>coverageHole(shell,true),
        coverageNoProgress:()=>coverageHole(shell,false),
        postBeginLate:()=>postBegin(shell,false,cd2),
        postBeginBody:()=>postBegin(shell,true)
    };
    const results={};
    for(const [name,execute] of Object.entries(cases))results[name]=await execute();
    const last=name=>results[name].find(row=>row.label==='reanchor-response'||row.label==='resume-response')??results[name].at(-1);
    const step=(name,label)=>results[name].find(row=>row.label===label);
    const fault=(name,reason)=>results[name].some(row=>row.reasons.some(r=>r[2]===reason));
    const reanchors=name=>last(name).reads.filter(mode=>mode==='REANCHOR').length;
    assert.deepEqual(last('alignmentAligned').reads,['ORDINARY','ORDINARY']);
    assert.equal(last('alignmentAligned').animationStarts,2);
    for(const name of ['alignmentOutside','alignmentUnknown']){
        assert.equal(step(name,'bootstrap-response').animationStarts,0);
        assert.equal(step(name,'bootstrap-response').accepted,0);
        assert.equal(fault(name,'AUDIT_RECEIPT_UNKNOWN'),!corrected,name);
        assert.equal(reanchors(name),1);
        assert.deepEqual(last(name).reads,['ORDINARY','REANCHOR','ORDINARY']);
        assert.equal(last(name).animationStarts,1);
    }
    assert.equal(last('alignmentNoAuthority').reason,'REPLAY_ALIGNMENT_HOLD');
    assert.equal(last('alignmentNoAuthority').animationStarts,0);
    assert.equal(reanchors('alignmentNoAuthority'),0);
    assert.equal(last('pauseIdle').animationStarts,2);
    assert.equal(step('pauseIdle','interrupted').reads.length,1);
    if(cd1)assert.equal(step('pauseWait','interrupted').phase,'PAUSED','NO_DEBIT Pause preserves the Owner');
    for(const name of cd2?[]:cd1?['pauseDispatch']:['pauseWait','pauseDispatch']){
        assert.equal(step(name,'interrupted').reason,'REPLAY_PAUSED_IN_FLIGHT');
        assert.equal(last(name).reads.length,step(name,'interrupted').reads.length);
        assert.equal(last(name).animationStarts,1);
    }
    for(const [name,cause] of [['seekIdle','SEEK'],['seekWait','SEEK'],['adIdle','AD_EXIT'],['adWait','AD_EXIT'],['foregroundIdle','FOREGROUND'],...(corrected?[['hiddenWait','FOREGROUND']]:[])]){
        assert.equal(last(name).lastReanchor,cause);
        assert.equal(reanchors(name),1);
        assert.equal(step(name,'interrupted').pending,0);
        assert.equal(step(name,'interrupted').reads.length,1);
        assert.equal(last(name).animationStarts,2);
        assert.equal(fault(name,'AUDIT_RECEIPT_UNKNOWN'),name.endsWith('Wait')&&!corrected,name);
    }
    assert.equal(last('seekNoAuthority').reason,'REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE');
    assert.equal(last('seekNoAuthority').reads.length,1);
    for(const name of cd2?[]:['seekDispatch','adDispatch']){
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
    for(const name of cd2?['postBeginBody']:['postBeginLate','postBeginBody']){
        assert.ok(fault(name,'POST_BEGIN_UNKNOWN'));
        assert.equal(last(name).accepted,0);
        assert.equal(last(name).animationStarts,0);
        assert.equal(last(name).reads.length,1);
        assert.equal(last(name).extracts,1);
        assert.ok(last(name).rows.some(row=>row[1]==='EMISSION_UNKNOWN'));
    }
    if(corrected)for(const name of ['alignmentOutside','alignmentUnknown','seekWait','adWait','hiddenWait']){
        assert.equal(fault(name,'PROOF_UNFINALIZED_OR_FOREIGN'),false,name);
        const before=step(name,'before-navigation'),after=step(name,'successor-moving');
        assert.equal(before.auditProofs,before.accepted+1,name);
        assert.equal(after.extracts,2,name);
    }
    if(corrected){
        results.delayedNoDebit=await delayedInterruption(shell,'NO_DEBIT');
        results.delayedReservation=await delayedInterruption(shell,'COMMITTED');
        results.unknownNoEmission=await delayedInterruption(shell,'COMMITTED',true);
    }
    if(cd2){
        assert.equal(step('pauseDispatch','interrupted').phase,'PAUSED');
        assert.equal(step('pauseDispatch','late-response').accepted,2,JSON.stringify(results.pauseDispatch));
        assert.equal(step('pauseDispatch','late-response').animationStarts,1);
        assert.equal(step('pauseDispatch','late-response').consumed,step('pauseDispatch','interrupted').consumed);
        assert.equal(step('pauseDispatch','late-response').reads.length,2);
        assert.ok(last('pauseDispatch').animationStarts>1);
        for(const name of ['pauseDispatch','seekDispatch','adDispatch','hiddenDispatch','postBeginLate']){
            assert.equal(fault(name,'AUDIT_RECEIPT_UNKNOWN'),false,JSON.stringify(results[name]));
            assert.equal(fault(name,'POST_BEGIN_UNKNOWN'),false,name);
        }
        for(const [name,cause] of [['seekDispatch','SEEK'],['adDispatch','AD_EXIT'],['hiddenDispatch','FOREGROUND']]){
            assert.equal(step(name,'late-response').accepted,1);
            assert.equal(step(name,'late-response').animationStarts,1);
            assert.equal(last(name).lastReanchor,cause);
            assert.equal(last(name).animationStarts,2);
        }
        assert.ok(step('postBeginLate','successor-moving'),JSON.stringify(results.postBeginLate));
        assert.equal(step('postBeginLate','successor-moving').animationStarts,1);
    }
    return results;
}
async function rejectInvalidAlignment(contentCode, makeShell) {
    const cases=[
        ['foreign','audit.alignment = Object.freeze({...audit.settlement,','audit.alignment = Object.freeze({...audit.settlement,ticket:{},'],
        ['count','normalizedOutputs: messages.length});','normalizedOutputs: messages.length+1});'],
        ['partial','audit.parser = audit.trace.snapshot();','audit.parser = {...audit.trace.snapshot(),state:"INCOMPLETE"};'],
        ['duplicate','const returned = observeSource(() => audit.receive(event, proof));',
            'const returned = observeSource(() => {if(alignment)audit.receive(event,proof);return audit.receive(event,proof);});'],
        ['missing','const returned = observeSource(() => audit.receive(event, proof));',
            'const returned = observeSource(() => {if(!alignment)return audit.receive(event,proof);});']
    ];
    const results={};
    for(const [name,before,after] of cases){
        const source=contentCode.replace(before,()=>after);
        assert.notEqual(source,contentCode,name);
        const t=await scene(makeShell(source),{position:30});
        await t.answer(0,[0,500]);
        assert.equal(t.launches.filter(n=>n==='liveflow-danmaku').length,0,name);
        t.go();
        await t.tick(35000);
        assert.equal(t.h.injections.length,1,name);
        assert.equal(t.h.requests.length,1,name);
        assert.equal(t.diagnostics.some(row=>row[3]==='RETIREMENT_COMPLETED'),false,name);
        const rejection=t.diagnostics.find(row=>['AUDIT_RECEIPT_UNKNOWN','RETIREMENT_AUDIT','DUPLICATE_PROOF'].includes(row[3]))?.[3];
        if(name!=='missing')assert.ok(rejection,name);
        results[name]=rejection??'NO_RETIREMENT_ACK';
    }
    return results;
}
module.exports={run,rejectInvalidAlignment,scene,aligned,interruption};
