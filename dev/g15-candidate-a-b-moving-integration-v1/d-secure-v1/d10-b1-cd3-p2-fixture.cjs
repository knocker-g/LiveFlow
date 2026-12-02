'use strict';
const assert=require('node:assert/strict');
const {scene,aligned}=require('./d10-b0-fixture.cjs');
const {extractPeer,peerProgress,readRow,staleWake}=require('./d10-b1-cd3-discrimination.cjs');
const {payload,setup}=require('./d10-a1-test.cjs');

const actions=t=>t.messages('D_ACCOUNT');
const animations=t=>t.launches.filter(name=>name==='liveflow-danmaku').length;
const fetches=t=>t.h.requests.length;

async function collision(shell,{hold='CLAIM',early=false,repeated=false,transition,withholdClose=false,
    portLoss=false,restart=false,noSeek=false,consumedSeek=false,baseline=false,unknownBegin=false,denyProof=false}={}){
    const requests=new Map();
    let ack,closeAck,original,localAtRecovery;
    const t=await scene(shell,{
        configure:extractPeer,
        editContent(packet){
            if(packet.kind==='D_ACCOUNT'){
                requests.set(packet.requestId,packet);
                if(packet.action==='INVOCATION'&&original&&packet.operation!==original.operation)
                    localAtRecovery=t.localRead();
            }
            return packet;
        },
        editWorker(packet){
            if(packet.kind!=='D_ACCOUNT_RESULT')return packet;
            const request=requests.get(packet.requestId);
            if(request?.action===hold&&request.operation.endsWith(':READ:2')&&!ack){
                ack=packet;original=request;return null;
            }
            if(withholdClose&&['NO_EMISSION','EXCLUDED_FETCH'].includes(request?.action)&&
               request.operation===original?.operation){
                closeAck=packet;return null;
            }
            return packet;
        }
    });
    if(consumedSeek){
        const first=payload('already-spent',[0,500],1000);
        first.continuationContents.liveChatContinuation.continuations.push(
            {playerSeekContinuationData:{continuation:'already-spent'}});
        await t.h.answer(0,first);await t.flush();
    }else await aligned(t,{seek:!noSeek});
    await t.tick(1000);
    assert.equal(ack?.status,'COMMITTED');
    assert.equal(fetches(t),1);
    assert.equal(animations(t),1);
    const before=t.reports.length;
    t.snap('before-pause');
    t.video.paused=true;await t.tick(1100,'pause');
    if(repeated)await t.tick(1200,'pause');
    const commandCount=actions(t).length;
    if(early){t.video.paused=false;await t.tick(1250,'playing');}
    // Losing/unknown ACKs are never proof of no emission.
    await staleWake(t,unknownBegin?{...ack,status:'UNKNOWN_DENY'}:ack);
    await staleWake(t,ack);
    if(withholdClose)assert.equal(closeAck?.status,'COMMITTED');
    if(early){
        t.snap('resume-proof-pending');
        const pending=t.reports.at(-1);
        assert.equal(pending.consumed,t.reports[before].consumed);
        assert.equal(pending.pending,t.reports[before].pending);
    }
    if(withholdClose&&transition){
        if(transition==='seek'){t.video.seeking=true;await t.tick(1300,'seeking');}
        if(transition==='ad'){t.ad(true);await t.tick(1300,'canplay');}
        if(transition==='hidden'){t.hidden(true);await t.tick(1300,'visibilitychange');}
        if(transition==='spa'){t.go();await t.tick(1300);}
    }
    assert.equal(fetches(t),1);
    assert.equal(animations(t),1);
    assert.equal(actions(t).slice(commandCount).some(row=>['CLAIM','BEGIN','INVOCATION'].includes(row.action)),false);
    if(portLoss)t.pairs[0].client.disconnect();
    if(restart){
        const replacement=await setup(shell,{existingDB:t.db,configure({worker}){
            worker.crypto={...worker.crypto,randomUUID:()=> 'replacement-pause-closure-worker'};
        }});
        assert.equal(fetches(replacement),0);
    }
    if(closeAck&&!portLoss)await staleWake(t,closeAck);
    const durable=readRow(t,original);
    assert.equal(durable.stage,unknownBegin?'DISPATCHING':'CLOSED');
    assert.equal(durable.active,unknownBegin);
    if(!unknownBegin)assert.equal(durable.classification,'NO_EMISSION_PROVEN');
    assert.equal(actions(t).filter(row=>row.operation===original.operation&&row.action==='CLAIM').length,1);
    assert.equal(actions(t).filter(row=>row.operation===original.operation&&row.action==='BEGIN').length,hold==='BEGIN'?1:0);
    assert.equal(actions(t).filter(row=>row.operation===original.operation&&row.action==='INVOCATION').length,0);
    let peer=false;
    if(!portLoss&&!unknownBegin){
        if(!early){
            assert.equal(t.localRead().counts.READ_ROOT,0);
            if(!denyProof)assert.equal(t.localRead().counts.AUDIT_FINALIZER,0);
        }
        if(!denyProof&&!baseline&&transition!=='spa')assert.equal(t.localRead().state,'OPEN');
        if(!denyProof&&!baseline&&!early&&transition!=='spa'){
            assert.equal(await peerProgress(t,'COMMITTED'),'COMMITTED');
            peer=true;
        }
    }
    if(transition==='seek'){t.video.seeking=false;t.video.position=10;}
    if(transition==='ad')t.ad(false);
    if(transition==='hidden')t.hidden(false);
    t.video.paused=false;
    await t.tick(4000,{seek:'seeked',ad:'canplay',hidden:'visibilitychange'}[transition]??'playing');
    if(portLoss||unknownBegin||noSeek||consumedSeek||baseline||denyProof){
        assert.equal(fetches(t),1);
        assert.equal(animations(t),1);
        return {moving:false,emissions:fetches(t),durable:durable.stage};
    }
    assert.equal(fetches(t),2);
    assert.equal(localAtRecovery?.counts.AUDIT_FINALIZER,0);
    if(transition!=='spa')assert.equal(localAtRecovery?.counts.READ_ROOT,1);
    t.snap('recovery');
    const status=t.reports.at(-1);
    assert.equal(status.lastReanchor,({seek:'SEEK',ad:'AD_EXIT',hidden:'FOREGROUND',spa:'NONE'})[transition]??'PAUSE_NO_EMISSION');
    const body=JSON.parse(t.h.requests[1].init.body);
    assert.equal(Object.hasOwn(body,'currentPlayerState'),transition!=='spa');
    if(transition!=='spa'){
        assert.equal(body.continuation,'fixture-seek-0');
        assert.equal(t.h.injections.length,1+Number(peer));
        assert.equal(status.consumed,t.reports[before].consumed+1);
    }
    const count=animations(t);
    await t.answer(1,transition==='seek'?[10000,10500]:[0,500],{seek:false});
    assert.ok(animations(t)>count);
    assert.equal(t.diagnostics.some(z=>['AUDIT_RECEIPT_UNKNOWN','PROOF_UNFINALIZED_OR_FOREIGN'].includes(z[3])),false);
    if(closeAck)await staleWake(t,closeAck);
    await staleWake(t,ack);
    await t.tick(5000,'playing');
    assert.equal(t.h.requests.filter(r=>Object.hasOwn(JSON.parse(r.init.body),'currentPlayerState')).length,transition==='spa'?0:1);
    if(!transition){
        assert.equal(fetches(t),3);
        assert.equal(Object.hasOwn(JSON.parse(t.h.requests[2].init.body),'currentPlayerState'),false);
    }
    if(transition==='spa')assert.ok(t.diagnostics.some(row=>row[3]==='RETIREMENT_COMPLETED'));
    return {moving:true,oldFetches:0,spent:true,recovery:status.lastReanchor};
}

async function run(shell,prior) {
    const red={
        reserved:await collision(prior,{baseline:true}),
        begin:await collision(prior,{hold:'BEGIN',baseline:true})
    };
    const green={
        reserved:await collision(shell),
        begin:await collision(shell,{hold:'BEGIN'}),
        earlyResume:await collision(shell,{hold:'BEGIN',early:true,withholdClose:true}),
        earlyReserved:await collision(shell,{early:true,withholdClose:true}),
        repeated:await collision(shell,{hold:'BEGIN',repeated:true}),
        seek:await collision(shell,{hold:'BEGIN',transition:'seek',withholdClose:true}),
        ad:await collision(shell,{hold:'BEGIN',transition:'ad',withholdClose:true}),
        hidden:await collision(shell,{hold:'BEGIN',transition:'hidden',withholdClose:true}),
        spa:await collision(shell,{hold:'BEGIN',transition:'spa',withholdClose:true})
    };
    const negative={
        noSeek:await collision(shell,{noSeek:true}),
        consumedSeek:await collision(shell,{consumedSeek:true}),
        portLoss:await collision(shell,{hold:'BEGIN',portLoss:true,withholdClose:true}),
        restart:await collision(shell,{hold:'BEGIN',restart:true,portLoss:true,withholdClose:true}),
        unknownBegin:await collision(shell,{hold:'BEGIN',unknownBegin:true})
    };
    return {red,green,negative};
}

async function rejectProof(code,makeShell){
    const original='const returned = observeSource(() => audit.receive(event, proof));';
    assert.equal(code.split(original).length,2);
    const rejected={};
    for(const [name,body] of Object.entries({
        missing:'return;',
        foreign:'return audit.receive(event,{});',
        duplicate:'audit.receive(event,proof);'
    })){
        const altered=code.replace(original,`const returned = observeSource(() => {
            if(preBegin?.outcome==='POST_BEGIN_NO_FETCH'){${body}}
            return audit.receive(event,proof);
        });`);
        rejected[name]=await collision(makeShell(altered),{hold:'BEGIN',denyProof:true});
    }
    return rejected;
}

module.exports={run,rejectProof};
