'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const {inject} = require('./d5-test.cjs');
const {liveWitness} = require('./d7-test.cjs');
const A='target', B='BBBBBBBBBBB', C='CCCCCCCCCCC';

async function navigation(shell, order, {top=false, redirect=false, aba=false, stale=false,
    beforeUrl=false, pendingA=false, delayedB=false, provePremature=false}={}) {
    let source=A;
    let releaseB;
    const reasons=new Set();
    const t=await shell({b2:true,measure:true,diagnostics:true,consoleFor:()=>Object.fromEntries(
        ['log','info','warn','error'].map(level=>[level,(label,_role,_stage,_result,reason)=>{
            if(label==='LF_D1')reasons.add(reason);
        }])),configure({h}){
        inject(h,args=>{
            const player=liveWitness(args);
            args.watch.currentVideoEndpoint.watchEndpoint.videoId=source;
            player.videoDetails.videoId=source;
            args.chat.continuations[0].reloadContinuationData.continuation='seed-'+source;
        });
        if(delayedB){
            const execute=h.api.scripting.executeScript;
            h.api.scripting.executeScript=async request=>{
                const result=await execute(request);
                if(source===B)await new Promise(resolve=>{releaseB=resolve;});
                return result;
            };
        }
    }});
    async function render(index,target) {
        const request=t.h.requests[index];
        assert.ok(request,'READ missing');
        assert.ok(request.url.endsWith('/youtubei/v1/live_chat/get_live_chat?prettyPrint=false'));
        assert.equal(request.init.method,'POST');
        assert.equal(request.init.credentials,'omit');
        assert.equal(JSON.parse(request.init.body).continuation,'seed-'+target);
        await t.h.answer(index,t.h.livePayload('fixture-next'));
        await t.flush();
        if(t.launches) assert.equal(t.launches.filter(x=>x==='liveflow-danmaku').length,index+1);
        else assert.ok(t.captures[index].devMeta().renderer.devState().activeDanmaku.size>0);
    }
    if(!pendingA)await render(0,A);
    const chatFrames=t.h.f.value(t.h.f.watch).queries;
    for(const frames of [[t.h.f.frame],[],[t.h.f.frame]]){
        chatFrames['ytd-live-chat-frame iframe']=frames;
        t.emit('visibilitychange');await t.flush();
    }
    assert.equal(t.h.injections.length,1,'Native Chat toggle consumed DATA');
    assert.equal(t.h.requests.length,1);
    const update='yt-page-data-updated', finish='yt-navigate-finish', start='yt-navigate-start';
    if(top){t.emit(start);t.show(null);t.emit(finish);await t.flush();}
    t.emit(start);
    if(beforeUrl){t.emit(update);t.emit(finish);await t.flush();}
    t.show(B);t.emit('canplay');await t.flush();
    if(provePremature && t.h.injections.length===2){
        assert.ok(reasons.has('DATA_TARGET_MISMATCH'));
        source=B;t.emit(update);t.emit(finish);await t.flush();
        assert.ok(reasons.has('ATTEMPT_SPENT_DENY'));
        assert.equal(t.h.injections.length,2);
        assert.equal(t.h.requests.length,1);
        assert.fail('D7 reserved B before hints; DATA_TARGET_MISMATCH then ATTEMPT_SPENT_DENY');
    }
    assert.equal(t.h.injections.length,1,'early B consumed DATA with A still present');
    assert.equal(t.h.requests.length,1);
    let target=B;
    if(redirect){
        t.emit(order[0]);await t.flush();
        t.show(C);t.emit(start);t.emit(order[1]);await t.flush();
        assert.equal(t.h.injections.length,1,'B hint paired with C');
        target=C;
    }
    t.emit(redirect?order[1]:order[0]);await t.flush();
    assert.equal(t.h.injections.length,1,'single hint consumed DATA');
    if(!stale)source=target;
    t.h.f.value(t.h.r.video).readyState=1;
    t.emit(redirect?order[0]:order[1]);await t.flush();
    assert.equal(t.h.injections.length,1,'unready media consumed DATA');
    t.h.f.value(t.h.r.video).readyState=4;
    t.h.advanceClock(1000);t.emit('canplay');await t.flush();
    if(pendingA){
        assert.equal(t.h.injections.length,1,'B bypassed old settlement or Full-L1');
        assert.equal(t.h.requests.length,1);
        return {data:1,read:1,animations:0,waitedForA:true};
    }
    assert.equal(t.h.injections.length,2);
    if(delayedB){
        assert.equal(typeof releaseB,'function');
        t.show(C);source=C;t.emit(start);t.emit(update);t.emit(finish);
        await t.flush();
        assert.equal(t.h.requests.length,1,'pending B started READ');
        assert.equal(t.h.injections.length,2,'C overlapped pending DATA');
        releaseB();await t.flush();
        assert.equal(t.h.injections.length,3);
        assert.equal(t.h.requests.length,2);
        await render(1,C);
        return {data:3,read:2,animations:2,staleBRejected:true};
    }
    if(stale){
        assert.equal(t.h.requests.length,1,'mismatched DATA started READ');
        assert.ok(reasons.has('DATA_TARGET_MISMATCH'));
    }
    else await render(1,target);
    for(const hint of [start,finish,update,'canplay'])t.emit(hint);
    await t.flush();
    assert.equal(t.h.injections.length,2,'duplicate hints started DATA');
    if(aba){
        t.emit(start);t.show(A);t.emit(finish);await t.flush();
        assert.equal(t.h.injections.length,2);
        source=A;t.h.advanceClock(2000);t.emit(update);await t.flush();
        assert.equal(t.h.injections.length,3);
        await render(2,A);
    }
    const count=aba?3:2;
    const rows=t.accountingRows();
    assert.equal(rows.filter(row=>row.kind==='DATA'&&row.state==='SPENT').length,count);
    assert.equal(rows.filter(row=>row.kind==='READ'&&row.state==='SPENT').length,stale?1:count);
    assert.equal(t.publications.length,0);
    return {data:t.h.injections.length,read:t.h.requests.length,animations:stale?1:count};
}
module.exports={navigation};

if(require.main===module){
    const file=path.join(__dirname,'host-shell-fixture.cjs'), fixture=new Module(file,module);
    fixture.filename=file;fixture.paths=module.paths;
    const load=Module.createRequire(file), red=process.argv.includes('--red');
    fixture.require=id=>id==='./reader.cjs'?load(red?'./d7-reader.cjs':'./d8-reader.cjs'):load(id);
    fixture._compile(fs.readFileSync(file,'utf8'),file);
    const update='yt-page-data-updated',finish='yt-navigate-finish';
    const cases=[
        ['data then finish',[update,finish],{provePremature:red}],
        ['finish then data',[finish,update],{aba:true}],
        ['top then B',[update,finish],{top:true}],
        ['B superseded by C',[finish,update],{redirect:true}],
        ['old URL hints do not qualify B',[finish,update],{beforeUrl:true}],
        ['both hints can precede hydration',[update,finish],{stale:true}],
        ['old flight must settle',[update,finish],{pendingA:true}],
        ['delayed B DATA after switch to C',[update,finish],{delayedB:true}]
    ];
    (async()=>{
        let failed=0;
        for(const [name,order,options] of cases){
            try{console.log(name,JSON.stringify(await navigation(fixture.exports.shell,order,options)));}
            catch(e){failed++;console.log(name+' FAIL: '+e.message);}
        }
        console.log(JSON.stringify({cases:cases.length,failed}));
        process.exitCode=failed?1:0;
    })().catch(e=>{console.error(e.message);process.exitCode=1;});
}
