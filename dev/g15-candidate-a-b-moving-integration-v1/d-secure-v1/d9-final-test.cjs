'use strict';
const assert=require('node:assert/strict');
const {createShell,ports}=require('./d9-test.cjs');
const {inject}=require('./d5-test.cjs');
const {liveWitness}=require('./d7-test.cjs');
const A='target', B='BBBBBBBBBBB';
const recovery=process.argv.includes('--recovery');
const base=require(recovery?'./d9r-plus-reader.cjs':process.argv.includes('--red')?'./d9-reader.cjs':'./d9-final-reader.cjs');

async function start({badTarget=false,badMode=false,race=false}={}){
    let source=A,pairs;
    const logs=[];
    const reader={createReader(options){
        const built=base.createReader(options);
        if(race){
            const key='src/dev-d-reconcile.js', text=built.read(key);
            const anchor="return {state:'ADMITTED',candidate:c,d4Scope:identity};";
            assert.equal(text.split(anchor).length,2);
            built.virtual[key]=text.replace(anchor,"realm.fixtureCloseAfterAdmission?.();"+anchor);
        }
        return built;
    }};
    const t=await createShell(reader)({b2:true,measure:true,diagnostics:true,
        consoleFor:()=>Object.fromEntries(['log','info','warn','error'].map(level=>[level,(label,_actor,_stage,_result,reason)=>{
            if(label==='LF_D1')logs.push(reason);
        }])),configure({h,realm}){
            pairs=ports(h,false);
            if(race)realm.fixtureCloseAfterAdmission=()=>{delete realm.fixtureCloseAfterAdmission;pairs[0].client.disconnect();};
            inject(h,args=>{
                const player=liveWitness(args);
                args.watch.currentVideoEndpoint.watchEndpoint.videoId=badTarget?B:source;
                player.videoDetails.videoId=badTarget?B:source;
                if(badMode)args.chat.isReplay='fixture-invalid';
            });
        }});
    return {...t,pairs,logs,source:value=>{source=value;}};
}
const operation=pair=>pair.sent.find(p=>p.kind==='D_DATA').operationId;
async function claim(t,pair,generation){
    const requestId=999;
    pair.client.postMessage({kind:'D_ACCOUNT',generation,action:'CLAIM',requestId,operation:'fixture-probe'});
    await t.flush();
    assert.equal(pair.replies.find(packet=>packet.requestId===requestId)?.status,'UNKNOWN_DENY');
}
async function render(t,index){
    assert.ok(t.h.requests[index],'READ missing');
    await t.h.answer(index,t.h.livePayload('fixture-next'));await t.flush();
    assert.ok(t.captures[index].devMeta().renderer.devState().activeDanmaku.size>0);
}
const cases=[
    ['ERROR and wrong-target OK cannot claim',async()=>{
        for(const options of [{badMode:true},{badTarget:true}]){
            const t=await start(options), pair=t.pairs[0], generation=operation(pair);
            assert.equal(t.h.requests.length,0);
            assert.ok(pair.replies.some(p=>p.kind==='D_RESULT'&&p.result?.status===(options.badTarget?'OK':'ERROR')));
            await claim(t,pair,generation);
            assert.deepEqual(t.accountingRows().map(r=>r.kind),['DATA']);
        }
    }],
    ['admitted current Source can claim and continue Moving',async()=>{
        const t=await start(),pair=t.pairs[0];
        await render(t,0);
        const admission=pair.sent.findIndex(p=>p.kind==='D_SOURCE_ADMITTED');
        const claimIndex=pair.sent.findIndex(p=>p.kind==='D_ACCOUNT'&&p.action==='CLAIM');
        assert.ok(admission>=0&&admission<claimIndex,'Owner admission must precede CLAIM');
    }],
    ['stale admitted generation cannot claim before successor DATA',async()=>{
        const t=await start(),pair=t.pairs[0], original=operation(pair);
        await render(t,0);
        t.h.advanceClock(1000);t.show(B);t.source(B);t.emit('canplay');await t.flush();
        assert.equal(t.h.injections.length,1);
        await claim(t,pair,original);
        assert.equal(t.h.requests.length,1);
        t.emit('yt-page-data-updated');await t.flush();
        await render(t,1);
        assert.deepEqual(t.accountingRows().map(r=>r.kind),['DATA','READ','DATA','READ']);
    }],
    ['closed Port after candidate admission leaves no Owner',async()=>{
        const t=await start({race:true});
        assert.equal(t.captures.length,0);assert.equal(t.h.requests.length,0);
        t.emit('canplay');await t.flush();
        assert.equal(t.pairs.length,2);
        assert.equal(t.pairs[1].sent.filter(p=>p.kind==='D_DATA').length,0);
        if(recovery)t.h.advanceClock(100);
        t.show(B);t.source(B);t.emit('yt-page-data-updated');await t.flush();
        await render(t,0);
        assert.equal(t.h.injections.length,2);
        assert.equal(t.h.requests.length,1);
        assert.ok(t.logs.includes('UNMOUNTED_PORT_CLOSED'));
        assert.ok(!t.logs.includes('RETIREMENT_COMPLETED'));
        assert.deepEqual(t.accountingRows().map(r=>r.kind),['DATA','DATA','READ']);
    }]
];
(async()=>{
    let failed=0;
    for(const [name,run]of cases){
        try{await run();console.log(name+' PASS');}
        catch(e){failed++;console.log(name+' FAIL: '+e.message);}
    }
    console.log(JSON.stringify({cases:cases.length,failed}));process.exitCode=failed?1:0;
})().catch(e=>{console.error(e.message);process.exitCode=1;});
