'use strict';

const assert=require('node:assert/strict');
const {setup,payload}=require('./d10-a1-test.cjs');
const {inject}=require('./d5-test.cjs');
const {trySource}=require('./d10-r4-r-a2-fixture.cjs');

const A='target', B='BBBBBBBBBBB', C='CCCCCCCCCCC';
const slot='@d9r-data-budget';
const tick=async(t,ms)=>{t.h.advanceClock(ms);await t.flush();};
const cue=async(t,event='yt-page-data-updated')=>{t.emit(event);await t.flush();};
const counts=t=>[t.h.injections.length,t.h.requests.length,t.messages('D_SOURCE_ADMITTED').length,
    t.launches.filter(name=>name==='liveflow-danmaku').length,t.publications.length];

async function scene(shell, initialMissing=true){
    let captured=A, missing=initialMissing;
    const t=await setup(shell,{configure({h}){
        inject(h,({watch,chat})=>{
            watch.currentVideoEndpoint.watchEndpoint.videoId=captured;
            chat.isReplay=true;
            if(missing)delete watch.contents.twoColumnWatchNextResults.conversationBar;
        });
        const execute=h.api.scripting.executeScript;
        h.api.scripting.executeScript=async request=>{
            const results=await execute(request);
            results[0].documentId=request.target.documentIds[0];
            return results;
        };
    }});
    return {t,async go(target,absent=true){
        captured=target;missing=absent;t.show(target);
        await cue(t,'yt-navigate-finish');
    }};
}

function peer(t,target=C){
    const port=t.h.api.runtime.connect({name:t.pairs[0].worker.name});
    const pair=t.pairs.at(-1);
    pair.worker.sender.tab={id:42};
    pair.worker.sender.documentId='f'.repeat(32);
    const operationId='e'.repeat(32);
    const packet={kind:'D_DATA',operationId,sourceId:operationId,targetId:target};
    port.onMessage.addListener(result=>{
        if(result.kind==='D_ROUTE'||result.kind==='D_BUDGET_WAKE'&&result.budget==='DATA')port.postMessage(packet);
    });
    return pair;
}

async function race(shell, child, corrected, control='cancel', delayed=false){
    const {t,go}=await scene(shell);
    if(child){await go(B);await tick(t,300);}
    const before=t.h.injections.length;
    const terminalClock=child?(delayed?2617:617):317;
    let committed,cancel,packet,activeKey;
    t.db.beforeAck=async rows=>{
        const key=rows.get(slot)?.active?.key;
        const row=rows.get(key);
        if(committed||row?.result!=='RESERVED'||child===(row.sourceId===row.generation))return;
        committed=structuredClone(row);
        activeKey=key;
        t.db.beforeAck=null;
        assert.equal(t.h.injections.length,before);
        packet={kind:'D_DATA_CANCEL',operationId:row.generation};
        if(control==='ackLost')t.db.loseNext();
        if(control==='settlementLost')t.db.failNext();
        if(control==='foreign'){
            const other=t.h.api.runtime.connect({name:t.pairs[0].worker.name});
            other.postMessage(packet);
            t.pairs[0].client.postMessage({...packet,operationId:'f'.repeat(32)});
        }else{
            t.show(null);t.emit('yt-navigate-finish');
            t.pairs[0].client.postMessage(packet);
            t.pairs[0].client.postMessage(packet);
        }
        await new Promise(setImmediate);
        t.h.advanceClock(terminalClock);
        cancel=t.messages('D_DATA_CANCEL').filter(item=>item.operationId===row.generation).length;
    };
    if(child){await tick(t,600);await cue(t);if(delayed)await tick(t,2600);}
    else{await tick(t,300);await go(B);}
    assert.equal(committed?.state,'SPENT');
    assert.equal(committed?.result,'RESERVED');
    assert.equal(committed?.generation,packet.operationId);
    if(control!=='foreign')assert.ok(cancel>=2);
    const settled=t.db.rows.get(activeKey);
    const account=t.db.rows.get(slot);
    const main=t.h.injections.length-before;
    assert.deepEqual(counts(t).slice(1),[0,0,0,0]);
    if(control==='foreign'){
        assert.equal(main,1);
        assert.equal(settled.result,'DENIED');
        assert.equal(account.active,null);
        return {main,terminal:settled.result,cancel};
    }

    assert.equal(main,0);
    assert.equal(settled.state,'SPENT');
    const released=corrected&&control==='cancel';
    assert.equal(settled.result,released?'DENIED':'RESERVED');
    assert.equal(account.active?.key,released?undefined:activeKey);
    const parent=child?[...t.db.rows.values()].find(row=>row.kind==='DATA'&&row.generation===committed.sourceId):null;
    if(child)assert.deepEqual([parent.state,parent.followed],['SPENT',true]);

    const other=peer(t);
    await t.flush();
    assert.equal(t.h.injections.length,before);
    assert.ok(other.replies.some(reply=>reply.kind==='D_DATA_WAIT'&&
        reply.reason===(released?'DATA_CADENCE_WAIT':'DATA_SLOT_BUSY')));
    const at=account.closed?.at;
    if(released){
        assert.equal(at,terminalClock);
        let late=false;
        t.db.beforeAck=async rows=>{
            const key=rows.get(slot)?.active?.key;
            if(rows.get(key)?.route.tabId!==42)return;
            t.db.beforeAck=null;
            t.pairs[0].client.postMessage(packet);
            await new Promise(setImmediate);
            assert.equal(rows.get(slot).active.key,key);
            late=true;
        };
        await tick(t,at+99);
        assert.equal(t.h.injections.length,before);
        await tick(t,at+101);
        assert.equal(t.h.injections.length,before+1);
        assert.ok(other.replies.some(reply=>reply.kind==='D_BUDGET_WAKE'));
        assert.ok(late);
    }else{
        await tick(t,1500);
        assert.equal(t.h.injections.length,before);
    }
    assert.deepEqual(counts(t).slice(1),[0,0,0,0]);
    return {main,terminal:settled.result,slot:released?'FREE':'HELD',
        followed:parent?.followed,peer:released?'WAKE_AFTER_CADENCE':'WAITING',cancel};
}

async function retiredOwner(shell){
    const {t,go}=await scene(shell,false);
    assert.equal(t.h.requests.length,1);
    await t.h.answer(0,payload('initial-archive'));await t.flush();
    assert.deepEqual(counts(t),[1,1,1,1,0]);
    await go(B);await tick(t,750);
    assert.equal(t.h.injections.length,2);
    const retired=t.diagnostics.findIndex(row=>row[3]==='RETIREMENT_COMPLETED');
    const successor=t.diagnostics.findLastIndex(row=>row[3]==='DATA_SENT');
    assert.ok(retired>=0&&successor>retired);
    await go(C);await tick(t,1200);
    for(let i=0;i<3;i++)await cue(t);
    await tick(t,1400);
    assert.deepEqual(counts(t),[3,1,1,1,0]);
    assert.equal(t.messages('D_DATA').filter(packet=>packet.discovery).length,0);
    return {fullyRetired:true,discovery:0,counts:counts(t)};
}

async function verify(candidate, baseline, adapter) {
    const green=adapter.exports(candidate), red=adapter.exports(baseline);
    const cancellation={};
    for(const child of [false,true]){
        const label=child?'child':'parent';
        cancellation[label]={red:await race(red,child,false),green:await race(green,child,true)};
    }
    const controls={};
    for(const kind of ['ackLost','settlementLost','foreign'])controls[kind]=await race(green,true,true,kind);
    const diagnostic={};
    for(const mode of ['current','null']){
        diagnostic[mode]=await trySource(green,mode,true);
        for(const logger of ['disabled','throwing'])assert.deepEqual(await trySource(green,mode,true,logger),diagnostic[mode]);
    }
    return {cancellation,controls,diagnostic,retiredOwner:await retiredOwner(green)};
}

module.exports={verify,race,retiredOwner};
