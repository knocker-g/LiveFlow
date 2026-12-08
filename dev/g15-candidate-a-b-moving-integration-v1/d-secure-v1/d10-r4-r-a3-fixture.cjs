'use strict';

const assert=require('node:assert/strict');
const {setup,payload}=require('./d10-a1-test.cjs');
const {inject}=require('./d5-test.cjs');

const A='target', B='BBBBBBBBBBB', C='CCCCCCCCCCC';
const slot='@d9r-data-budget';
const tick=async(t,ms)=>{t.h.advanceClock(ms);await t.flush();};
const cue=async(t,event='yt-page-data-updated')=>{t.emit(event);await t.flush();};
const rows=t=>[...t.db.rows.values()].filter(row=>row.kind==='DATA');
const count=t=>[rows(t).length,t.h.injections.length,t.h.requests.length,
    t.launches.filter(name=>name==='liveflow-danmaku').length];

async function scene(shell,{stale=false,fault}={}){
    let captured=A, missing=true, clockValue;
    const timers=[];
    const t=await setup(shell,{configure({h,realm}){
        if(fault==='clock')realm.performance={now:()=>clockValue??h.realm.performance.now()};
        const set=realm.setTimeout;
        realm.setTimeout=(callback,delay,...args)=>{
            if(delay===2000){
                timers.push(callback);
                if(fault==='set')throw Error('fixture timer registration');
            }
            return set(callback,delay,...args);
        };
        inject(h,({watch,chat})=>{
            watch.currentVideoEndpoint.watchEndpoint.videoId=captured;
            chat.isReplay=true;
            if(missing)delete watch.contents.twoColumnWatchNextResults.conversationBar;
        });
        const execute=h.api.scripting.executeScript;
        h.api.scripting.executeScript=async req=>{
            const result=await execute(req);
            result[0].documentId=req.target.documentIds[0];
            return result;
        };
    }});
    async function go(target){
        t.show(target);
        await cue(t,'yt-navigate-finish');
    }
    captured=stale?A:B;
    await tick(t,300);await go(B);
    assert.deepEqual(count(t),[2,2,0,0]);
    assert.equal(rows(t)[1].result,'SOURCE_DISCOVERY_ABSENCE');
    return {t,go,timers,hydrate(target=B){captured=target;missing=false;},setClock(value){clockValue=value;}};
}

function explorationCount(t){return t.messages('D_DATA').filter(packet=>packet.discovery&&packet.sourceId!==packet.operationId).length;}

async function early(shell,stale,corrected){
    const s=await scene(shell,{stale}), {t,timers}=s;
    await tick(t,600);await cue(t);
    assert.deepEqual(count(t),corrected?[2,2,0,0]:[3,3,0,0]);
    assert.equal(explorationCount(t),corrected?0:1);
    if(corrected){
        assert.equal(rows(t)[1].followed,false);
        assert.equal(t.db.rows.get(slot).active,null);
    }else{
        assert.equal(rows(t)[1].followed,true);
        assert.equal(rows(t)[2].result,'DENIED');
    }
    if(corrected&&!stale){
        await tick(t,900);await cue(t);await cue(t);
    }
    await tick(t,1300);s.hydrate();
    if(corrected){
        assert.equal(timers.length,1);
        await tick(t,2299);
        assert.deepEqual(count(t),[2,2,0,0]);
        await tick(t,2300);
        assert.equal(t.h.requests.length,1);
        await t.h.answer(0,payload('ready'));await t.flush();
        for(const f of timers)f();
    }
    await cue(t);
    assert.deepEqual(count(t),corrected?[3,3,1,1]:[3,3,0,0]);
    assert.equal(explorationCount(t),1);
    if(!corrected)assert.ok(t.diagnostics.some(row=>row[3]==='RECOVERY_EXHAUSTED'));
    assert.equal(t.publications.length,0);
    return {counts:count(t),timerCount:timers.length,followed:rows(t)[1].followed};
}

async function red(reference,adapter){
    const shell=adapter.exports(reference);
    return {stale:await early(shell,true,false),current:await early(shell,false,false)};
}

async function late(shell,allowCue){
    const s=await scene(shell),{t,timers}=s;
    s.hydrate();
    await tick(t,2300);
    assert.equal(timers.length,1);
    assert.deepEqual(count(t),[2,2,0,0]);
    timers[0]();
    await tick(t,2900);
    assert.equal(explorationCount(t),0);
    if(allowCue){
        await cue(t);
        await t.h.answer(0,payload('ready'));await t.flush();
    }
    assert.deepEqual(count(t),allowCue?[3,3,1,1]:[2,2,0,0]);
    return count(t);
}

async function exhausted(shell,lateHydration){
    const s=await scene(shell),{t,timers}=s;
    await tick(t,500);await cue(t);
    await tick(t,2300);
    assert.equal(rows(t)[2].result,'DENIED');
    if(lateHydration)s.hydrate();
    timers[0]();timers[0]();
    await cue(t);await cue(t);
    assert.deepEqual(count(t),[3,3,0,0]);
    assert.equal(explorationCount(t),1);
    return count(t);
}

async function invalidated(shell,kind){
    const s=await scene(shell,{fault:kind==='set'?'set':(['backward','nonFinite'].includes(kind)?'clock':null)});
    const {t,timers}=s;
    await tick(t,600);await cue(t);
    s.hydrate();
    if(kind==='early')timers[0]();
    if(kind==='backward'||kind==='nonFinite'){
        s.setClock(kind==='backward'?599:Infinity);await cue(t);s.setClock(undefined);
    }
    if(kind==='top')await s.go(null);
    if(kind==='spa')await s.go(C);
    if(kind==='aba'){await s.go(A);await s.go(B);}
    if(kind==='continuity'){
        t.h.f.value(t.h.f.document).url='not-url';
        await cue(t);
    }
    if(kind==='port'){t.pairs[0].client.disconnect();await t.flush();}
    await tick(t,2500);
    const beforeCallback=count(t);
    timers[0]();
    await t.flush();
    assert.deepEqual(count(t),beforeCallback);
    await cue(t);
    const original=t.messages('D_DATA').find(packet=>packet.discovery&&packet.targetId===B);
    assert.ok(original);
    assert.ok(!t.messages('D_DATA').some(packet=>packet.sourceId===original.sourceId&&packet.operationId!==original.operationId));
    if(!['spa','aba'].includes(kind))assert.equal(t.h.requests.length,0);
    return {staleChild:0,firstWaits:1};
}

async function peerWhileWaiting(shell){
    const s=await scene(shell),{t}=s;
    await tick(t,600);await cue(t);
    assert.equal(t.db.rows.get(slot).active,null);
    assert.equal(explorationCount(t),0);
    const port=t.h.api.runtime.connect({name:t.pairs[0].worker.name});
    const peer=t.pairs.at(-1),operationId='e'.repeat(32);
    peer.worker.sender.tab={id:42};
    peer.worker.sender.documentId='f'.repeat(32);
    await t.flush();
    port.postMessage({kind:'D_DATA',operationId,sourceId:operationId,targetId:C});
    await t.flush();
    assert.equal(rows(t).find(row=>row.generation===operationId)?.state,'SPENT');
    assert.equal(t.h.injections.length,3);
    assert.equal(rows(t)[1].followed,false);
    assert.equal(explorationCount(t),0);
    s.hydrate();
    await tick(t,2300);
    assert.equal(rows(t)[1].followed,true);
    assert.equal(t.h.injections.length,4);
    assert.equal(t.h.requests.length,1);
    return {peerBeforeDeadline:true,childAfterDeadline:true,total:count(t)};
}

async function verify(candidate,reference,adapter){
    const green=adapter.exports(candidate);
    const lifecycle={};
    const negatives=['spa','top','aba','port','continuity','backward','nonFinite','early','set'];
    for(const name of negatives)lifecycle[name]=await invalidated(green,name);
    const correction=require('./d10-r4-r-a2-r-fixture.cjs');
    return {red:await red(reference,adapter),stale:await early(green,true,true),
        current:await early(green,false,true),late:await late(green,true),noCue:await late(green,false),
        permanent:await exhausted(green,false),lateHydration:await exhausted(green,true),lifecycle,
        crossTab:await peerWhileWaiting(green),retiredOwner:await correction.retiredOwner(green),
        cancellation:{parent:await correction.race(green,false,true),child:await correction.race(green,true,true,'cancel',true),
            unknown:await correction.race(green,true,true,'ackLost',true)}};
}

module.exports={red,verify,early};
