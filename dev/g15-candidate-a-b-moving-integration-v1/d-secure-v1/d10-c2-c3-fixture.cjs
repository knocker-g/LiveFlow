'use strict';
const assert=require('node:assert/strict');
const {setup,payload}=require('./d10-a1-test.cjs');

const moving=t=>t.launches.filter(n=>n==='liveflow-danmaku').length;
const read=t=>t.h.requests;
const actions=t=>t.messages('D_DATA');
const transitions=t=>actions(t).filter(p=>Object.hasOwn(p,'transitionFrom'));
const admitted=t=>t.messages('D_SOURCE_ADMITTED');
const complete=t=>t.diagnostics.some(d=>d[3]==='RETIREMENT_COMPLETED');

function repeatTransition(t,operationId,fresh=false){
    const initial=actions(t)[0],id=fresh?'d'.repeat(32):operationId;
    t.pairs[0].client.postMessage({kind:'D_DATA',operationId:id,sourceId:id,
        targetId:initial.targetId,transitionFrom:initial.operationId});
    return t.flush();
}

function dataRecord(t,operationId){
    return [...t.db.rows.values()].find(row=>row.kind==='DATA'&&row.generation===operationId);
}

async function live(shell){
    let mode=false,target='target',shellReady=false;
    const sent=[];
    const t=await setup(shell,{mode:()=>mode,source:()=>target,editContent(packet){
        if(shellReady&&packet.kind==='D_DATA'&&Object.hasOwn(packet,'transitionFrom'))
            sent.push(complete(t));
        return packet;
    }});
    shellReady=true;
    // The adapter's Native Chat iframe lookup has no mounted candidate.
    t.h.f.value(t.h.f.watch).queries['ytd-live-chat-frame iframe']=[];
    assert.equal(read(t).length,1);
    assert.match(read(t)[0].url,/get_live_chat\?/);
    await t.h.answer(0,t.h.livePayload('live-next'));await t.flush();
    assert.equal(moving(t),1);
    assert.equal(admitted(t)[0]?.mode,'live');
    async function hint(type){
        for(const listener of [...t.listeners.get(type)||[]])listener({type,target:t.h.r.video});
        await t.flush();
    }
    const end=async()=>{t.video.ended=true;await hint('ended');};
    const page=()=>hint('yt-page-data-updated');
    async function ready(nextMode,nextTarget='target'){
        mode=arguments.length===0?true:nextMode;target=nextTarget;t.video.ended=false;await hint('canplay');
    }
    function setAd(value){t.h.f.value(t.h.r.player).classes[value?'add':'delete']('ad-showing');}
    return {t,hint,end,page,ready,setAd,sent,changeMode:value=>{mode=value;},changeTarget:value=>{target=value;}};
}

async function positive(shell,baseline=false){
    const {t,end,page,ready,hint,sent}=await live(shell);
    await end();
    assert.equal(actions(t).length,1);
    await page();await page();
    assert.equal(actions(t).length,1,'confirmation waits for media readiness');
    await ready();
    if(!baseline){
        const before=transitions(t).length;
        await page();
        assert.equal(transitions(t).length,before,'source cue cannot replace the DATA budget wake');
        assert.equal(t.h.injections.length,1);
    }
    t.h.advanceClock(200);await t.flush();
    await page();
    if(baseline){
        assert.equal(actions(t).length,1);
        assert.equal(read(t).length,1);
        assert.equal(moving(t),1);
        return {data:1,replay:0};
    }
    assert.ok(sent.length>=1&&sent.every(Boolean));
    assert.equal(t.h.injections.length,2);
    assert.equal(new Set(transitions(t).map(p=>p.operationId)).size,1);
    const [old,newData]=actions(t);
    assert.equal(newData.targetId,old.targetId);
    assert.equal(newData.transitionFrom,old.operationId);
    assert.equal(newData.sourceId,newData.operationId);
    assert.notEqual(newData.operationId,old.operationId);
    assert.ok(t.pairs[0].sent.includes(newData));
    assert.equal(dataRecord(t,newData.operationId)?.state,'SPENT');
    assert.equal(dataRecord(t,newData.operationId)?.result,'READY');
    assert.ok(t.messages('D_SOURCE_REVOKED').some(p=>p.generation===old.operationId));
    assert.deepEqual(admitted(t).map(p=>p.mode),['live','replay']);
    t.h.advanceClock(1000);await t.flush();
    assert.deepEqual(read(t).map(r=>r.url.split('/').at(-1)),[
        'get_live_chat?prettyPrint=false','get_live_chat_replay?prettyPrint=false']);
    const begins=t.messages('D_ACCOUNT').filter(p=>p.action==='BEGIN');
    assert.deepEqual(begins.map(p=>p.generation),[old.operationId,newData.operationId]);
    await t.h.answer(1,payload('archive-next',[0,1000]));await t.flush();
    assert.equal(moving(t),2);
    await page();await hint('ended');
    assert.equal(t.h.injections.length,2);
    assert.equal(moving(t),2);
    return {data:2,read:2,moving:2,retirementBeforeData:true,sameTarget:true};
}

async function noTransition(shell,kind){
    const f=await live(shell);
    const {t,end,page,ready,hint,setAd}=f;
    if(kind==='cueOnly')await page();
    else if(kind==='endedOnly'){await end();await ready();}
    else if(kind==='notEnded'){
        t.video.readyState=1;await hint('ended');await page();t.video.readyState=4;await ready();
    }else{
        if(kind==='hidden')t.h.f.value(t.h.f.document).hidden=true;
        if(kind==='seek')t.video.seeking=true;
        if(kind==='ad')setAd(true);
        await end();await page();
        if(kind==='hidden')t.h.f.value(t.h.f.document).hidden=false;
        if(kind==='seek')t.video.seeking=false;
        if(kind==='ad')setAd(false);
        await ready();await page();
    }
    assert.equal(t.h.injections.length,1);
    assert.equal(transitions(t).length,0);
    assert.equal(admitted(t).filter(p=>p.mode==='replay').length,0);
    return {transition:0};
}

async function deniedData(shell,kind){
    const {t,end,page,ready}=await live(shell);
    await end();await page();
    const fields={live:[false,'target'],missing:[undefined,'target'],invalid:['bad','target'],wrong:[true,'BBBBBBBBBBB']};
    await ready(...fields[kind]);
    await page();t.h.advanceClock(1000);await t.flush();
    assert.equal(t.h.injections.length,2);
    assert.equal(new Set(transitions(t).map(p=>p.operationId)).size,1);
    const durable=dataRecord(t,transitions(t)[0].operationId);
    assert.equal(durable?.state,'SPENT');
    assert.notEqual(durable.result,'READY');
    assert.equal(admitted(t).length,1);
    assert.equal(read(t).length,1);
    assert.equal(moving(t),1);
    if(kind==='live'){
        const operationId=transitions(t)[0].operationId;
        await repeatTransition(t,operationId);
        await repeatTransition(t,operationId,true);
        assert.equal(t.h.injections.length,2);
        assert.equal(read(t).length,1);
    }
    return {extracts:1,replay:0};
}

async function portLoss(shell){
    const {t,end,page,ready}=await live(shell);
    await end();await page();
    t.pairs[0].client.disconnect();await t.flush();
    await ready();await page();
    assert.equal(t.h.injections.length,1);
    assert.equal(transitions(t).length,0);
    assert.equal(admitted(t).length,1);
    const previous=actions(t)[0];
    const replacement=await setup(shell,{existingDB:t.db,configure({worker}){
        worker.crypto={...worker.crypto,randomUUID:()=> 'replacement-mode-transition-worker'};
    }});
    const before=replacement.h.injections.length,operationId='d'.repeat(32);
    replacement.pairs[0].client.postMessage({kind:'D_DATA',operationId,sourceId:operationId,
        targetId:previous.targetId,transitionFrom:previous.operationId});
    await replacement.flush();
    assert.equal(replacement.h.injections.length,before);
    return {extracts:0,replacementExtracts:0};
}

async function inFlight(shell,unknown){
    const {t,end,page,ready}=await live(shell);
    t.h.advanceClock(1000);await t.flush();
    assert.equal(read(t).length,2);
    await end();await page();await ready();
    assert.equal(t.h.injections.length,1);
    assert.equal(transitions(t).length,0);
    if(unknown)read(t)[1].reject(Error('fixture transport failure'));
    else await t.h.answer(1,t.h.livePayload('late-live'));
    await t.flush();await page();
    assert.equal(moving(t),1);
    assert.equal(admitted(t).filter(p=>p.mode==='replay').length,0);
    assert.equal(t.h.injections.length,1);
    const active=t.db.rows.get(t.db.rows.get('@global').active);
    assert.equal(active?.generation,actions(t)[0].operationId);
    assert.equal(active.classification,'EMISSION_UNKNOWN');
    return {transition:0,staleAnimation:0,reservationHeld:true};
}

async function staleCue(shell){
    const {t,end,page,ready,hint}=await live(shell);
    await repeatTransition(t,undefined,true);
    assert.equal(t.h.injections.length,1,'Worker requires explicit predecessor revocation');
    const before=transitions(t).length;
    await end();await hint('yt-navigate-start');await ready();await page();
    assert.equal(t.h.injections.length,1);
    assert.equal(transitions(t).length,before);
    return {unrevokedWorkerExtracts:0,cancelledSourceExtracts:0};
}

async function spa(shell){
    const {t,end,page,hint,changeTarget}=await live(shell);
    await end();await page();
    await hint('yt-navigate-start');
    t.video.ended=false;changeTarget('BBBBBBBBBBB');t.show('BBBBBBBBBBB');
    await hint('yt-page-data-updated');await hint('yt-navigate-finish');
    t.h.advanceClock(1000);await t.flush();
    assert.equal(transitions(t).length,0);
    assert.equal(actions(t).at(-1).targetId,'BBBBBBBBBBB');
    assert.equal(read(t).length,2);
    await t.h.answer(1,t.h.livePayload('ordinary-b'));await t.flush();
    const first=actions(t)[0].operationId;
    await hint('yt-navigate-start');
    changeTarget('target');t.show('target');
    await hint('yt-page-data-updated');await hint('yt-navigate-finish');
    t.h.advanceClock(2000);await t.flush();
    assert.equal(transitions(t).length,0);
    assert.equal(actions(t).at(-1).targetId,'target');
    assert.notEqual(actions(t).at(-1).operationId,first);
    assert.equal(read(t).length,3);
    await t.h.answer(2,t.h.livePayload('ordinary-new-a'));await t.flush();
    assert.equal(moving(t),3);
    return {ordinary:true,aba:true};
}

async function spaWithPendingData(shell){
    const {t,end,page,hint,ready,changeTarget,changeMode}=await live(shell);
    const execute=t.h.api.scripting.executeScript;
    let release;
    t.h.api.scripting.executeScript=async request=>{
        const result=await execute(request);
        if(t.h.injections.length===2)await new Promise(resolve=>{release=resolve;});
        return result;
    };
    await end();await page();await ready();
    t.h.advanceClock(200);await t.flush();
    assert.equal(typeof release,'function');
    await hint('yt-navigate-start');
    changeMode(false);changeTarget('BBBBBBBBBBB');t.show('BBBBBBBBBBB');
    await hint('yt-page-data-updated');await hint('yt-navigate-finish');
    release();await t.flush();
    t.h.advanceClock(1200);await t.flush();
    assert.equal(t.h.injections.length,3);
    assert.deepEqual(admitted(t).map(p=>p.mode),['live','live']);
    assert.equal(t.h.requests.length,2);
    assert.match(t.h.requests[1].url,/get_live_chat\?/);
    assert.equal(moving(t),1);
    return {staleReplayAdmission:0,ordinarySuccessor:true};
}

async function run(shell,prior){
    const red=await positive(prior,true);
    const green=await positive(shell);
    const denied={};
    for(const kind of ['cueOnly','endedOnly','notEnded','ad','seek','hidden'])denied[kind]=await noTransition(shell,kind);
    for(const kind of ['live','missing','invalid','wrong'])denied[kind]=await deniedData(shell,kind);
    denied.portLoss=await portLoss(shell);
    denied.inFlightLate=await inFlight(shell,false);
    denied.inFlightUnknown=await inFlight(shell,true);
    denied.staleCue=await staleCue(shell);
    denied.spaWhileData=await spaWithPendingData(shell);
    return {red,green,denied,spa:await spa(shell)};
}
module.exports={run,positive,spa};
