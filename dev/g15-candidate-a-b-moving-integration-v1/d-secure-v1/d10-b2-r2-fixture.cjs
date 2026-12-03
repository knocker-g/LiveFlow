'use strict';
const assert=require('node:assert/strict');
const {scene,aligned}=require('./d10-b0-fixture.cjs');
const {extractPeer}=require('./d10-b1-cd3-discrimination.cjs');
const {inject}=require('./d5-test.cjs');
const {peer,claim,settlePeer}=require('./d10-b2-r-fixture.cjs');

const requests=t=>t.h.requests;
const starts=t=>t.launches.filter(x=>x==='liveflow-danmaku').length;
const global=t=>t.db.rows.get('@global');
const claims=t=>t.pairs[0].sent.filter(p=>p.kind==='D_ACCOUNT'&&p.action==='CLAIM');
const reply=(t,p)=>t.pairs[0].replies.find(r=>r.kind==='D_ACCOUNT_RESULT'&&r.requestId===p?.requestId)?.status;
const ownerClaim=(t,serial)=>claims(t).findLast(p=>p.operation.endsWith(':READ:'+serial));

async function at(t,ms,position=ms/1000,signal='timeupdate'){
    t.video.position=position;
    await t.tick(ms,signal);
}

async function first(shell,{withSeek=false}={}){
    const t=await scene(shell,{configure:extractPeer});
    const fetchTimes=[0],fetch=t.realm.fetch;
    t.realm.fetch=(...args)=>{
        fetchTimes.push(t.h.realm.performance.now());
        return fetch(...args);
    };
    await aligned(t,{delay:9000,seek:withSeek});
    await at(t,1000);
    assert.deepEqual(fetchTimes,[0,1000]);
    return {t,fetchTimes};
}

async function episodes(shell,corrected){
    const {t,fetchTimes}=await first(shell);
    await t.answer(1,[1000,2500],{delay:1000,seek:false});
    const recoveryStarts=starts(t);
    const replayPeer=corrected?await peer(t):null;
    await at(t,2000,2);
    assert.deepEqual(fetchTimes,[0,1000]);
    await at(t,2500);
    await at(t,2500);
    const onDepletion=starts(t);
    assert.ok(onDepletion>recoveryStarts);
    if(!corrected){
        assert.equal(reply(t,ownerClaim(t,3)),'NO_DEBIT');
        await at(t,8999);
        assert.deepEqual(fetchTimes,[0,1000]);
        await at(t,9000);
        assert.deepEqual(fetchTimes,[0,1000,9000]);
        return {reDepleted:2500,fetchAt:9000,wait:6500};
    }
    assert.deepEqual(fetchTimes,[0,1000,2500]);
    const firstEpisode=ownerClaim(t,3);
    assert.equal(reply(t,firstEpisode),'COMMITTED');
    assert.ok(Number.isSafeInteger(firstEpisode.episode));
    assert.equal(firstEpisode.predecessor,ownerClaim(t,2).operation);
    assert.equal(global(t).schedule.earlyEpisode,firstEpisode.episode);
    assert.equal(await claim(t,replayPeer,991),'NO_DEBIT');

    await t.answer(2,[2500],{delay:1000,seek:false});
    await at(t,3500,3.5);
    assert.deepEqual(fetchTimes,[0,1000,2500,3500]);
    const secondEpisode=ownerClaim(t,4);
    assert.ok(secondEpisode.episode>firstEpisode.episode);
    assert.equal(secondEpisode.predecessor,firstEpisode.operation);
    assert.equal(global(t).schedule.earlyEpisode,secondEpisode.episode);

    await t.answer(3,[3500,5500],{delay:1000,seek:false});
    const packet={...secondEpisode,requestId:991,operation:secondEpisode.generation+':READ:91',
        predecessor:secondEpisode.operation};
    t.pairs[0].client.postMessage(packet);
    await t.flush();
    assert.equal(reply(t,packet),'UNKNOWN_DENY');
    const stale={...packet,requestId:992,episode:secondEpisode.episode+1,predecessor:firstEpisode.operation};
    t.pairs[0].client.postMessage(stale);
    await t.flush();
    assert.equal(reply(t,stale),'UNKNOWN_DENY');
    const replayed=claims(t).length;
    await at(t,3500);
    await at(t,3500,3.5,'ratechange');
    assert.equal(claims(t).length,replayed);
    inject(t.h,({chat})=>{chat.isReplay=false;});
    extractPeer(t.h);
    const livePeer=await peer(t,'live');
    assert.equal(await claim(t,livePeer,991),'NO_DEBIT');

    t.video.paused=true;
    await at(t,4800,4.8,'pause');
    await at(t,8999);
    assert.equal(await claim(t,replayPeer,992),'NO_DEBIT');
    assert.equal(await claim(t,livePeer,992),'NO_DEBIT');
    assert.equal(global(t).schedule.at+global(t).schedule.delay,9000);
    await at(t,9000);
    assert.equal(await claim(t,replayPeer,993),'COMMITTED');
    await settlePeer(t,replayPeer,0);
    assert.equal(await claim(t,livePeer,993),'COMMITTED');
    await settlePeer(t,livePeer,0);
    assert.deepEqual(fetchTimes,[0,1000,2500,3500]);
    assert.ok(starts(t)>onDepletion);
    return {fetchTimes,intervals:[1000,1500,1000],episodeCount:2,
        peerAt:9000,replayWait:6500,liveWait:5500,animationStarts:starts(t),
        duplicate:'UNKNOWN_DENY',stale:'UNKNOWN_DENY'};
}

async function noNewEpisode(shell,kind){
    const {t,fetchTimes}=await first(shell,{withSeek:!['empty','future','unknown'].includes(kind)});
    await t.answer(1,kind==='empty'?[]:kind==='future'?[20000]:[1000,2500],{delay:1000,seek:false});
    switch(kind){
        case 'seek':
            t.video.seeking=true;await at(t,1250,1.25,'seeking');
            t.video.seeking=false;await at(t,2500,10,'seeked');break;
        case 'ad':
            t.ad(true);await at(t,1250,1.25,'canplay');
            t.ad(false);await at(t,2500,2.5,'canplay');break;
        case 'hidden':
            t.hidden(true);await at(t,1250,1.25,'visibilitychange');
            t.hidden(false);await at(t,2500,2.5,'visibilitychange');break;
        default:
            await at(t,2500);break;
    }
    assert.deepEqual(fetchTimes,[0,1000]);
    assert.ok(claims(t).filter(p=>p.operation.endsWith(':READ:3')).every(p=>p.episode===undefined));
    await at(t,8999);
    assert.deepEqual(fetchTimes,[0,1000]);
    return {earlyFetch:0,episode:0};
}

async function extendedWindow(shell){
    const {t,fetchTimes}=await first(shell);
    await t.answer(1,[1000,2500],{delay:12000,seek:false});
    await at(t,2000);
    await at(t,2500);
    await at(t,2500);
    assert.equal(global(t).schedule.extended,true);
    assert.equal(global(t).schedule.at+global(t).schedule.delay,13000);
    assert.ok(ownerClaim(t,3)?.episode);
    assert.equal(reply(t,ownerClaim(t,3)),'NO_DEBIT');
    await at(t,12999);
    assert.deepEqual(fetchTimes,[0,1000]);
    await at(t,13000);
    assert.deepEqual(fetchTimes,[0,1000,13000]);
    return {boundary:13000,earlyFetch:0};
}

async function crossesDeadline(shell){
    const {t,fetchTimes}=await first(shell);
    const other=await peer(t);
    await at(t,9000);
    assert.equal(await claim(t,other,991),'NO_DEBIT');
    await t.answer(1,[9000,10500],{delay:3000,seek:false});
    assert.equal(global(t).schedule.extended,true);
    assert.equal(global(t).schedule.at+global(t).schedule.delay,12000);
    await at(t,10000);
    await at(t,10500);
    await at(t,10500);
    assert.equal(reply(t,ownerClaim(t,3)),'NO_DEBIT');
    assert.deepEqual(fetchTimes,[0,1000]);
    t.video.paused=true;await at(t,11000,11,'pause');
    await at(t,12000);
    assert.equal(await claim(t,other,992),'COMMITTED');
    await settlePeer(t,other,0);
    return {heldAcross:9000,peerAt:12000};
}

async function reanchorHandoff(shell){
    const t=await scene(shell);
    await t.answer(0,[0,60000],{delay:9000});
    await at(t,1000,0);
    assert.equal(requests(t).length,2);
    assert.equal(Object.hasOwn(JSON.parse(requests(t)[1].init.body),'currentPlayerState'),true);
    await t.answer(1,[0,500],{seek:false});
    await at(t,1050,0);
    const waiting=ownerClaim(t,3);
    assert.equal(reply(t,waiting),'NO_DEBIT');
    assert.equal(waiting.episode,undefined);
    await at(t,1500,0.5);
    await at(t,1600,0.6);
    assert.equal(requests(t).length,3);
    const admitted=ownerClaim(t,3);
    assert.equal(admitted.operation,waiting.operation);
    assert.ok(admitted.episode);
    assert.equal(admitted.predecessor,ownerClaim(t,2).operation);
    assert.equal(Object.hasOwn(JSON.parse(requests(t)[2].init.body),'currentPlayerState'),false);
    return {withoutDepletion:'NO_DEBIT',recoveredAndDepleted:'COMMITTED',sameOperation:true};
}

async function run(shell,prior){
    return {red:await episodes(prior,false),green:await episodes(shell,true),
        empty:await noNewEpisode(shell,'empty'),future:await noNewEpisode(shell,'future'),
        seek:await noNewEpisode(shell,'seek'),ad:await noNewEpisode(shell,'ad'),hidden:await noNewEpisode(shell,'hidden'),
        extended:await extendedWindow(shell),crossesDeadline:await crossesDeadline(shell),
        reanchorHandoff:await reanchorHandoff(shell)};
}

async function schedulerNegative(code,makeShell){
    const anchor='function flush(f, recoveredResponse) {';
    assert.equal(code.split(anchor).length,2);
    const results={};
    for(const [kind,reading] of [['unknown','undefined'],['positivePending','1']]){
        const modified=code.replace(anchor,`${anchor}
            if(f.currentTime>=2)f=Object.freeze({...f,schedulerPendingCount:${reading}});`);
        results[kind]=await noNewEpisode(makeShell(modified),'unknown');
    }
    return results;
}

module.exports={run,schedulerNegative,checkEpisodes:shell=>episodes(shell,true)};
