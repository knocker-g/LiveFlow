'use strict';

const assert = require('node:assert/strict');
const {scene,aligned} = require('./d10-b0-fixture.cjs');
const {payload,setup} = require('./d10-a1-test.cjs');

const reads=t=>t.h.requests;
const starts=t=>t.launches.filter(name=>name==='liveflow-danmaku').length;
const startsAuthority=t=>t.pairs[0].sent.filter(p=>p.kind==='D_ACCOUNT'&&['CLAIM','BEGIN','INVOCATION'].includes(p.action)).length;
const reason=(t,code)=>t.diagnostics.some(row=>row[3]===code);
const seekRow=token=>({playerSeekContinuationData:{continuation:token}});
const fixtureSeek='paused-response-seek';

function sequential(kind) {
    const body=payload('paused-next',[0,500],1000);
    const chat=body.continuationContents.liveChatContinuation;
    if(kind==='absent')return body;
    if(kind==='invalid')delete chat.actions;
    const token={consumed:'PRIVATE_SEED',duplicate:'fixture-seek-0',alias:'paused-next',oversized:'x'.repeat(32769)}[kind]??fixtureSeek;
    chat.continuations.push(seekRow(token));
    if(kind==='ambiguous')chat.continuations.push(seekRow('another-seek'));
    return body;
}

async function pauseFixture(shell, priorSeek, options = {}) {
    const t=await scene(shell,options);
    await aligned(t,{seek:priorSeek});
    await t.tick(1000);
    assert.equal(reads(t).length,2);
    const before=startsAuthority(t);
    t.snap('before-pause');
    t.video.paused=true;
    await t.tick(1100,'pause');
    return {t,before};
}

async function applyRecovery(t, kind) {
    t.video.paused=false;
    if(kind==='ad')t.ad(true);
    else if(kind==='hidden')t.hidden(true);
    else t.video.seeking=true;
    await t.tick(1350,{ad:'playing',hidden:'visibilitychange',seek:'seeking'}[kind]);
    if(kind==='ad')t.ad(false);
    else if(kind==='hidden')t.hidden(false);
    else {t.video.seeking=false;t.video.position=10;}
    await t.tick(2500,{ad:'canplay',hidden:'visibilitychange',seek:'seeked'}[kind]);
}

async function retained(shell, {kind='seek', token='fresh', old=false, repeated=false, foreign=false}={}) {
    const {t,before}=await pauseFixture(shell,old);
    if(repeated)await t.tick(1150,'pause');
    const response=sequential(token);
    await t.h.answer(1,response);
    await t.flush();
    t.snap('accepted-paused');
    const [start,paused]=t.reports;
    assert.equal(paused.accepted,2);
    assert.equal(paused.consumed,start.consumed);
    assert.equal(paused.attempts,start.attempts);
    assert.equal(startsAuthority(t),before);
    assert.equal(reads(t).length,2);
    assert.equal(starts(t),1);
    assert.equal(paused.pending>start.pending,true);

    if(repeated){
        t.video.paused=false;await t.tick(1180,'playing');
        t.video.paused=true;await t.tick(1200,'pause');
        assert.equal(reads(t).length,2);
    }
    if(kind==='spa'){
        t.go();await t.tick(1350);
        t.video.paused=false;await t.tick(2500,'playing');
        assert.ok(reason(t,'RETIREMENT_COMPLETED'));
        assert.equal(t.h.injections.length,2);
        assert.equal(reads(t).length,3);
        const request=JSON.parse(reads(t)[2].init.body);
        assert.equal(request.continuation,'PRIVATE_SEED');
        assert.equal(Object.hasOwn(request,'currentPlayerState'),false);
        await t.answer(2,[0,500]);
        assert.equal(starts(t),2);
        return {successorMoving:true,oldSeekHandoff:false};
    }
    await applyRecovery(t,kind);
    const expected=token==='fresh'&&!foreign?fixtureSeek:old?'fixture-seek-0':null;
    assert.equal(t.h.injections.length,1);
    if(!expected){
        assert.equal(reads(t).length,2);
        t.snap('denied');
        assert.equal(t.reports.at(-1).reason,'REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE');
        assert.equal(starts(t),1);
        return {reanchor:0,moving:false};
    }
    assert.equal(reads(t).length,3);
    const request=JSON.parse(reads(t)[2].init.body);
    assert.ok(Object.hasOwn(request,'currentPlayerState'));
    assert.equal(request.continuation,expected);
    const beforeReanchor=starts(t);
    await t.answer(2,kind==='seek'?[10000,10500]:[0,500],{seek:false});
    assert.ok(starts(t)>beforeReanchor);
    // Duplicate public lifecycle notifications never use the consumed token again.
    await t.tick(2600,kind==='seek'?'seeked':'canplay');
    assert.equal(reads(t).filter(r=>JSON.parse(r.init.body).continuation===expected).length,1);
    assert.equal(reason(t,'AUDIT_RECEIPT_UNKNOWN'),false);
    return {reanchor:1,moving:true,oldAuthorityRetained:expected!==fixtureSeek};
}

async function interruptedBody(shell, kind) {
    const {t}=await pauseFixture(shell,false);
    let body;
    const json=JSON.stringify(sequential('fresh'));
    const stream=new ReadableStream({start(c){
        body=c;c.enqueue(new TextEncoder().encode(json.slice(0,40)));
    }});
    reads(t)[1].resolve(new Response(stream));await t.flush();
    if(kind==='seek')t.video.seeking=true;
    if(kind==='ad')t.ad(true);
    if(kind==='hidden')t.hidden(true);
    await t.tick(1200,{seek:'seeking',ad:'canplay',hidden:'visibilitychange'}[kind]);
    body.enqueue(new TextEncoder().encode(json.slice(40)));body.close();await t.flush();
    assert.equal(starts(t),1);
    t.snap('discarded');
    assert.equal(t.reports.at(-1).accepted,1);
    t.video.seeking=false;t.ad(false);t.hidden(false);t.video.paused=false;
    await t.tick(2500,{seek:'seeked',ad:'canplay',hidden:'visibilitychange'}[kind]);
    assert.equal(reads(t).length,2);
    assert.equal(starts(t),1);
    return {stalePublication:0,reanchor:0};
}

async function refused(shell, kind) {
    const {t}=await pauseFixture(shell,false,{
        editContent(p){
            if(kind==='settlement'&&p.kind==='D_ACCOUNT'&&p.action==='SETTLE'&&p.operation.endsWith(':READ:2'))return null;
            return p;
        }
    });
    if(kind==='port'||kind==='restart')t.pairs[0].client.disconnect();
    await t.h.answer(1,sequential(kind==='invalid'?'invalid':'fresh'));await t.flush();
    if(kind==='restart'){
        const fresh=await setup(shell,{existingDB:t.db,configure({worker}){
            worker.crypto={...worker.crypto,randomUUID:()=> 'replacement-paused-seek-worker'};
        }});
        assert.equal(fresh.h.requests.length,0);
    }
    await t.tick(17000);
    await applyRecoveryAfterFailure(t);
    assert.equal(reads(t).length,2);
    assert.equal(starts(t),1);
    t.snap('refused');
    assert.equal(t.reports.at(-1).accepted,1);
    return {pausedResponseAccepted:false,reanchor:0};
}

async function applyRecoveryAfterFailure(t) {
    t.video.paused=false;t.video.seeking=true;
    await t.tick(18000,'seeking');
    t.video.seeking=false;
    await t.tick(19000,'seeked');
}

async function run(shell) {
    const out={
        seek:await retained(shell),
        ad:await retained(shell,{kind:'ad'}),
        foreground:await retained(shell,{kind:'hidden'}),
        spa:await retained(shell,{kind:'spa'}),
        repeatPause:await retained(shell,{repeated:true}),
        replaceWithFresh:await retained(shell,{old:true})
    };
    for(const token of ['absent','consumed','duplicate','alias','ambiguous','oversized'])
        out['preserve_'+token]=await retained(shell,{token,old:true});
    out.noAuthority=await retained(shell,{token:'absent'});
    for(const kind of ['seek','ad','hidden'])out['interrupted_'+kind]=await interruptedBody(shell,kind);
    for(const kind of ['invalid','settlement','port','restart'])out['denied_'+kind]=await refused(shell,kind);
    return out;
}
async function rejectForeignReceipt(code, makeShell) {
    const from='audit.settlement=Object.freeze({ticket,owner:originOwner,binding,operation,epoch,portCurrent});';
    assert.equal(code.split(from).length,2);
    const modified=code.replace(from,'audit.settlement=Object.freeze({ticket,owner:ticket.kind==="SEQUENTIAL"?{}:originOwner,binding,operation,epoch,portCurrent});');
    return retained(makeShell(modified),{foreign:true});
}
module.exports={run,rejectForeignReceipt,sequential,retained};
