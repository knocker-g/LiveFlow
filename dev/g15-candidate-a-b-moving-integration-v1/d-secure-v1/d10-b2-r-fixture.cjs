'use strict';
const assert=require('node:assert/strict');
const {scene,aligned}=require('./d10-b0-fixture.cjs');
const {setup}=require('./d10-a1-test.cjs');
const {extractPeer,readRow,staleWake}=require('./d10-b1-cd3-discrimination.cjs');
const {inject}=require('./d5-test.cjs');
const cadence=require('./d10-b2-cadence-fixture.cjs');

const schedule=t=>t.db.rows.get('@global').schedule;
const actions=t=>t.pairs[0].sent.filter(p=>p.kind==='D_ACCOUNT');
const starts=t=>t.launches.filter(name=>name==='liveflow-danmaku').length;
const observe=(t,action,serial=2)=>actions(t).findLast(p=>p.action===action&&p.operation.endsWith(':READ:'+serial));
const reply=(pair,req)=>pair.replies.find(p=>p.kind==='D_ACCOUNT_RESULT'&&p.requestId===req.requestId)?.status;
function terminal(t,req){
    const sender=t.pairs[0].worker.sender;
    return t.db.rows.get(JSON.stringify([sender.tab.id,sender.frameId,sender.documentId,req.generation,req.operation]))?.terminal;
}

async function peer(t,mode='replay'){
    const client=t.h.api.runtime.connect({name:'lf-d-secure-data-v1'});
    const port=t.pairs.at(-1),generation=(mode==='live'?'d':'b').repeat(32);
    port.worker.sender.tab={id:mode==='live'?18:17};
    port.worker.sender.documentId=(mode==='live'?'e':'c').repeat(32);
    await t.flush();
    client.postMessage({kind:'D_DATA',operationId:generation,sourceId:generation,targetId:'target'});
    await t.flush();
    assert.equal(port.replies.findLast(p=>p.kind==='D_RESULT')?.result?.mode,mode);
    client.postMessage({kind:'D_SOURCE_ADMITTED',generation,targetId:'target',mode});
    await t.flush();
    return {client,port,generation,operation:generation+':READ:1',mode};
}

async function claim(t,participant,requestId,predecessor){
    const {client,port,generation,operation,mode}=participant;
    const request={kind:'D_ACCOUNT',action:'CLAIM',requestId,generation,operation,mode,
        ...(predecessor===undefined?{}:{predecessor})};
    client.postMessage(request);await t.flush();return reply(port,request);
}

async function settlePeer(t,participant,delay){
    const {client,port,generation,operation,mode}=participant;
    for(const [requestId,action] of [[995,'BEGIN'],[996,'SETTLE']]){
        const request={kind:'D_ACCOUNT',action,requestId,generation,operation,
            ...(action==='SETTLE'?{delay}:{mode})};
        client.postMessage(request);await t.flush();
        assert.equal(reply(port,request),'COMMITTED');
    }
}

async function earlyScene(shell,options={}){
    const t=await scene(shell,options);
    await aligned(t,{delay:9000,seek:false});
    t.video.position=1;await t.tick(1000,'timeupdate');
    assert.equal(t.h.requests.length,2);
    const original=observe(t,'CLAIM',1),early=observe(t,'CLAIM');
    assert.equal(early.predecessor,original.operation);
    assert.equal(readRow(t,early).active,true);
    assert.equal(schedule(t)?.earlyUsed,true);
    return {t,original,early};
}

async function protectedCadence(shell,after){
    const {t,original,early}=await earlyScene(shell,{configure:extractPeer});
    const originalReceipt=structuredClone(terminal(t,original));
    const other=await peer(t);
    assert.equal(await claim(t,other,991,'not-the-previous-read'),'UNKNOWN_DENY');
    assert.equal(await claim(t,other,992),'NO_DEBIT');
    // A duplicate exact operation does not acquire a second durable row.
    const first=t.pairs[0];
    assert.equal(await claim(t,{client:first.client,port:first,generation:early.generation,
        operation:early.operation,mode:'replay'},993),'ALREADY_SPENT');
    const before=starts(t);
    await t.answer(1,after==='re-depleted'?[1000,2500]:[],{delay:after==='longer'?12000:1000,seek:false});
    assert.equal(schedule(t).earlyUsed,true);
    assert.equal(JSON.parse(schedule(t).id).at(-1),original.operation);
    assert.deepEqual(terminal(t,original),originalReceipt);
    assert.equal(terminal(t,early)?.delay,after==='longer'?12000:1000);
    const expiry=schedule(t).at+schedule(t).delay;
    assert.equal(expiry,after==='longer'?13000:9000);
    assert.equal(await claim(t,other,994),'NO_DEBIT');
    if(after==='empty'){
        await t.tick(1100);
        inject(t.h,({chat})=>{chat.isReplay=false;});
        extractPeer(t.h);
        const live=await peer(t,'live');
        assert.equal(await claim(t,live,997),'NO_DEBIT');
        assert.equal(await claim(t,live,998,original.operation),'UNKNOWN_DENY');
    }
    if(after==='re-depleted'){
        t.video.position=2.5;await t.tick(2500,'timeupdate');
        assert.ok(starts(t)>before);
    }
    t.video.position=(expiry-1)/1000;await t.tick(expiry-1,'timeupdate');
    assert.equal(t.h.requests.length,2);
    assert.equal(reply(first,observe(t,'CLAIM',3)),'NO_DEBIT');
    t.video.position=expiry/1000;await t.tick(expiry,'timeupdate');
    assert.equal(t.h.requests.length,3);
    assert.equal(reply(first,observe(t,'CLAIM',3)),'COMMITTED');
    if(after==='re-depleted'){
        const prior=starts(t);
        await t.answer(2,[expiry,expiry+500],{seek:false});
        assert.ok(starts(t)>prior);
    }else if(after==='empty'){
        // Another empty response gets a new schedule only after the original window.
        await t.answer(2,[],{delay:9000,seek:false});
        t.video.position=10;await t.tick(10000,'timeupdate');
        assert.equal(t.h.requests.length,4);
        await t.answer(3,[],{delay:9000,seek:false});
        t.video.position=11;await t.tick(11000,'timeupdate');
        assert.equal(t.h.requests.length,4);
        assert.equal(schedule(t).at+schedule(t).delay,19000);
    }
    return {expiry,fetchAtExpiry:true,duplicate:'ALREADY_SPENT',peer:'NO_DEBIT',foreign:'UNKNOWN_DENY'};
}

async function foreignSchedule(shell,{activeRelease=false}={}){
    const t=await scene(shell,{configure:extractPeer});
    await aligned(t,{delay:9000,seek:false});
    t.video.paused=true;await t.tick(999,'pause');
    const other=await peer(t);
    await t.tick(9000);
    assert.equal(await claim(t,other,991),'COMMITTED');
    if(!activeRelease)await settlePeer(t,other,9000);
    t.video.paused=false;await t.tick(9001,'playing');
    const competing=observe(t,'CLAIM');
    assert.equal(competing.predecessor,observe(t,'CLAIM',1).operation);
    assert.equal(reply(t.pairs[0],competing),'NO_DEBIT');
    assert.equal(schedule(t).earlyUsed,undefined);
    assert.equal(t.h.requests.length,1);
    if(activeRelease){
        assert.notEqual(t.db.rows.get('@global').active,null);
        await settlePeer(t,other,0);
        assert.equal(JSON.parse(schedule(t).id).at(-1),other.operation);
        await t.tick(9001);
        assert.equal(t.h.requests.length,2);
        return {whileActive:'NO_DEBIT',afterRelease:'COMMITTED',fetchAt:9001};
    }
    assert.equal(JSON.parse(schedule(t).id).at(-1),other.operation);
    await t.tick(18000,'timeupdate');
    assert.equal(t.h.requests.length,2);
    return {beforeDeadline:'NO_DEBIT',fetchAt:18000};
}

async function noEmission(shell){
    let begin,ack;
    const t=await scene(shell,{
        editContent(packet){
            if(packet.action==='BEGIN'&&packet.operation.endsWith(':READ:2'))begin=packet;
            return packet;
        },
        editWorker(packet){
            if(packet.kind==='D_ACCOUNT_RESULT'&&packet.requestId===begin?.requestId){ack=packet;return null;}
            return packet;
        }
    });
    await aligned(t,{delay:9000});
    t.video.position=1;await t.tick(1000,'timeupdate');
    assert.equal(ack?.status,'COMMITTED');
    assert.equal(schedule(t).earlyUsed,true);
    t.video.paused=true;await t.tick(1100,'pause');
    await staleWake(t,ack);
    assert.equal(readRow(t,begin).classification,'NO_EMISSION_PROVEN');
    assert.equal(schedule(t).earlyUsed,true);
    t.video.paused=false;await t.tick(1200,'playing');
    assert.equal(t.h.requests.length,1);
    assert.equal(observe(t,'CLAIM',3).predecessor,undefined);
    assert.equal(reply(t.pairs[0],observe(t,'CLAIM',3)),'NO_DEBIT');
    await t.tick(9000,'timeupdate');
    assert.equal(t.h.requests.length,2);
    assert.equal(Object.hasOwn(JSON.parse(t.h.requests[1].init.body),'currentPlayerState'),true);
    return {spent:true,oldFetch:0,reanchorAt:9000};
}

async function unknown(shell){
    const {t,early}=await earlyScene(shell,{configure:extractPeer});
    t.h.requests[1].reject(Error('fixture transport failure'));
    await t.flush();
    const row=readRow(t,early);
    assert.equal(row.active,true);
    assert.equal(row.stage,'UNKNOWN');
    assert.equal(schedule(t).earlyUsed,true);
    await t.tick(10000,'timeupdate');
    assert.equal(await claim(t,await peer(t),991),'NO_DEBIT');
    assert.equal(t.h.requests.length,2);
    return {active:true,extraFetch:0};
}

async function replacement(shell){
    const {t}=await earlyScene(shell);
    await t.answer(1,[],{delay:1000,seek:false});
    t.pairs[0].client.disconnect();
    await t.flush();
    const fresh=await setup(shell,{existingDB:t.db,configure({worker}){
        worker.crypto={...worker.crypto,randomUUID:()=> 'cadence-replacement-worker'};
    }});
    assert.equal(fresh.h.requests.length,0);
    assert.equal(schedule(fresh).earlyUsed,true);
    assert.equal(schedule(fresh).delay,9000);
    fresh.h.advanceClock(1000);await fresh.flush();
    assert.equal(fresh.h.requests.length,0);
    return {protectedDelay:9000,earlyFetch:0};
}

async function initialAlignment(shell){
    const t=await scene(shell,{position:30});
    await t.answer(0,[0],{delay:9000});
    t.snap('alignment-discard');
    assert.equal(t.reports.at(-1).accepted,0);
    assert.equal(starts(t),0);
    await t.tick(1000,'timeupdate');
    const request=observe(t,'CLAIM');
    assert.equal(request.predecessor,observe(t,'CLAIM',1).operation);
    assert.equal(reply(t.pairs[0],request),'COMMITTED');
    assert.equal(t.h.requests.length,2);
    assert.equal(Object.hasOwn(JSON.parse(t.h.requests[1].init.body),'currentPlayerState'),true);
    await t.answer(1,[30000,30500]);
    assert.equal(starts(t),1);
    assert.equal(schedule(t).at+schedule(t).delay,9000);
    return {discardedBootstrap:false===Boolean(t.reports[0].accepted),earlyReanchor:true,moving:true};
}

async function run({runShell,priorPauseShell,episodes=false}){
    const observations=await cadence.run(runShell,{corrected:true});
    const safety={
        empty:await protectedCadence(runShell,'empty'),
        longer:await protectedCadence(runShell,'longer'),
        ...(!episodes?{reDepleted:await protectedCadence(runShell,'re-depleted')}:{}),
        unknown:await unknown(runShell),
        replacement:await replacement(runShell),
        foreignSchedule:await foreignSchedule(runShell),
        activeRelease:await foreignSchedule(runShell,{activeRelease:true}),
        noEmission:await noEmission(runShell),
        initialAlignment:await initialAlignment(runShell)
    };
    const pause=await require('./d10-b1-cd3-p2-fixture.cjs').run(runShell,priorPauseShell);
    const readback=await require('./d10-b1-cd3-ab-fixture.cjs').run(runShell,{cd3abr:true,priorPauseShell});
    return {observations,safety,pause,readback};
}

module.exports={run,peer,claim,settlePeer};
