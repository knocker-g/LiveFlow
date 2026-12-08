'use strict';
const assert = require('node:assert/strict');
const {setup, payload} = require('./d10-a1-test.cjs');
const {inject} = require('./d5-test.cjs');
const {crossTarget} = require('./d10-r-discrimination-fixture.cjs');
const A = 'target', B = 'BBBBBBBBBBB', C = 'CCCCCCCCCCC';
const clock = async (t,ms) => {t.h.advanceClock(ms);await t.flush();};
const cue = async (t,event='yt-page-data-updated') => {t.emit(event);await t.flush();};
const counts = t => {
    const rows = [...t.db.rows.values()].filter(row=>row.kind==='DATA');
    return {data:rows.length,main:t.h.injections.length,read:t.h.requests.length,
        admits:t.messages('D_SOURCE_ADMITTED').length,animation:t.launches.filter(x=>x==='liveflow-danmaku').length,
        public:t.publications.length,rows:rows.map(row=>[row.state,row.result,row.followed===true])};
};

async function trySource(shell, kind, enabled, logging='normal', delayed=false) {
    let requested=A, captured=A, shape='missing', held, unblock;
    let intercepted=false,loggerCalls=0;
    const t=await setup(shell,{
        media:()=>kind==='invalidTiming'?NaN:600,
        editWorker(packet) {
            if(kind==='noReceipt'&&packet?.replayReady===true){
                const {replayReady,...remaining}=packet;
                return remaining;
            }
            return packet;
        },
        configure({h,indexedDB,worker}) {
            if(logging==='disabled')worker.console=undefined;
            if(logging==='throwing')worker.console=Object.fromEntries(['info','warn','error','log'].map(level=>
                [level,()=>{loggerCalls++;throw Error('fixture logger');}]));
            inject(h,({watch,chat})=>{
                watch.currentVideoEndpoint.watchEndpoint.videoId=captured;
                chat.isReplay=true;
                const watchNext=watch.contents.twoColumnWatchNextResults;
                if(shape==='missing')delete watchNext.conversationBar;
                if(shape==='null')watchNext.conversationBar=null;
                if(shape==='accessor')Object.defineProperty(watchNext,'conversationBar',{get(){throw Error('getter unexpectedly invoked');}});
                if(shape==='exception')watch.contents.twoColumnWatchNextResults=new Proxy(watchNext,{getOwnPropertyDescriptor(){throw Error('test lookup');}});
                if(shape==='unknown')throw Error('test transport loss');
            });
            const execute=h.api.scripting.executeScript;
            h.api.scripting.executeScript=async req=>{
                const results=await execute(req);
                if(kind==='crossTab')results[0].documentId=req.target.documentIds[0];
                if(kind==='settlementUnknown'&&h.injections.length===2)indexedDB.failNext();
                if(shape==='malformed')results[0].result={status:'OK'};
                if(['staleChild','crossTab'].includes(kind)&&h.injections.length===3&&!intercepted){
                    intercepted=true;held=new Promise(resolve=>{unblock=resolve;});await held;
                }
                return results;
            };
        }
    });
    assert.equal(counts(t).main,1);
    assert.equal(counts(t).admits,0);
    async function navigate(target) {
        requested=target;t.show(target);
        await cue(t,'yt-navigate-start');await cue(t);await cue(t,'yt-navigate-finish');
    }
    if(kind==='top')await navigate(null);
    if(kind==='continuity'){t.h.f.value(t.h.f.document).url='not-url';await cue(t);}
    if(kind==='reconnect'){t.pairs[0].client.disconnect();await t.flush();}
    captured=kind==='stale'?A:B;
    if(['null','accessor','exception','malformed','unknown'].includes(kind))shape=kind;
    if(kind==='ready')shape='ready';
    await navigate(B);await clock(t,300);
    const parent=counts(t);
    assert.equal(parent.main,2);
    if(kind==='ready'){
        assert.equal(parent.admits,1);
        return parent;
    }
    assert.deepEqual([parent.read,parent.admits],[0,0]);
    if(kind==='noCue'){ captured=B;shape='ready';await clock(t,2000);return counts(t); }

    if(kind==='foreignDocument'||kind==='restart'){
        const initial=t.messages('D_DATA').at(-1);
        const peer=await setup(shell,{existingDB:t.db,source:()=>B,wrongRoute:kind==='foreignDocument',
            editContent:p=>p.kind==='D_DATA'?null:p,
            configure({worker}){worker.crypto={...worker.crypto,randomUUID:()=> 'fixture-discovery-replacement'};}});
        peer.pairs[0].client.postMessage({...initial,operationId:'e'.repeat(32)});
        await clock(peer,1000);
        assert.equal(counts(peer).main,0);
        assert.equal(counts(peer).read,0);
        return counts(t);
    }
    if(kind==='simultaneous'){
        await clock(t,500);
        const initial=t.messages('D_DATA').at(-1);
        shape='missing';
        for(const hex of ['c','d'])t.pairs[0].client.postMessage({...initial,operationId:hex.repeat(32)});
        await t.flush();
        const result=counts(t);
        assert.equal(result.main,3);
        assert.equal(result.read,0);
        assert.deepEqual(result.rows[1],['SPENT','SOURCE_DISCOVERY_ABSENCE',true]);
        return result;
    }

    if(kind==='foreignPort'){
        const initial=t.messages('D_DATA').at(-1);
        const another=t.h.api.runtime.connect({name:t.pairs[0].worker.name});
        await t.flush();
        another.postMessage({...initial,operationId:'f'.repeat(32)});
        await t.flush();
        assert.equal(counts(t).main,2);
        return counts(t);
    }
    if(kind==='aba'){
        captured=A;shape='ready';
        await navigate(A);await clock(t,500);
        assert.ok(!t.messages('D_DATA').some(packet=>packet.targetId===B&&packet.operationId!==packet.sourceId));
        return counts(t);
    }
    captured=kind==='wrongTarget'?C:requested;
    shape=['permanent','late','crossTab'].includes(kind)?'missing':'ready';
    await cue(t);await clock(t,delayed?2400:500);
    if(kind==='staleChild'&&enabled){
        assert.ok(held);
        t.show(null);await cue(t,'yt-navigate-finish');
        unblock();await t.flush();
    }
    if(kind==='crossTab'){
        assert.ok(held);
        const port=t.h.api.runtime.connect({name:t.pairs[0].worker.name});
        const peer=t.pairs.at(-1);
        peer.worker.sender.tab={id:42};
        peer.worker.sender.documentId='f'.repeat(32);
        const operationId='e'.repeat(32);
        const packet={kind:'D_DATA',operationId,sourceId:operationId,targetId:B};
        let waiting=false;
        port.onMessage.addListener(reply=>{
            if(reply.kind==='D_ROUTE')port.postMessage(packet);
            if(reply.kind==='D_DATA_WAIT')waiting=true;
            if(reply.kind==='D_BUDGET_WAKE'&&reply.budget==='DATA'&&waiting){
                waiting=false;
                port.postMessage(packet);
            }
        });
        await t.flush();
        assert.equal(counts(t).main,3);
        assert.ok(waiting,'peer waits for the active discovery child');
        unblock();await t.flush();await clock(t,delayed?2650:750);
        assert.equal(counts(t).main,4);
        assert.equal(counts(t).read,0);
        return counts(t);
    }
    if(counts(t).read){
        await t.h.answer(0,payload('successor'));await t.flush();
    }
    if(kind==='late')shape='ready';
    // Avoid advancing beyond normal READ cadence in the positive controls.
    for(let i=0;i<4;i++)await cue(t);
    const result=counts(t);
    assert.equal(result.public,0);
    if(logging==='throwing')assert.ok(loggerCalls>0);
    if(kind==='settlementUnknown')assert.equal(result.rows[1][1],'RESERVED');
    const green=enabled&&['current','stale'].includes(kind);
    const attemptsChild=enabled&&['current','stale','permanent','late','wrongTarget','noReceipt','invalidTiming','staleChild'].includes(kind);
    assert.equal(result.main,attemptsChild?3:2,kind);
    assert.deepEqual([result.read,result.admits,result.animation],green?[1,1,1]:[0,0,0],kind);
    if(attemptsChild){
        assert.deepEqual(result.rows[1],['SPENT','SOURCE_DISCOVERY_ABSENCE',true],kind);
        assert.ok(result.rows.every(row=>row[0]==='SPENT'));
    }
    return result;
}

async function repeatedAbsence(shell,delayed){
    let target=A;
    const t=await setup(shell,{source:()=>target,configure({h}){
        inject(h,({watch})=>{
            watch.currentVideoEndpoint.watchEndpoint.videoId=target;
            delete watch.contents.twoColumnWatchNextResults.conversationBar;
        });
    }});
    let time=300;
    for(const next of [B,C,A]){
        target=next;t.show(next);
        await clock(t,time);await cue(t,'yt-navigate-finish');
        await cue(t);await clock(t,time+(delayed?2200:200));await cue(t);
        time+=delayed?2600:600;
    }
    const result=counts(t);
    assert.deepEqual([result.data,result.main,result.read,result.admits,result.animation],[7,7,0,0,0]);
    assert.equal(result.rows.filter(row=>row[2]).length,3);
    return result;
}

async function previousOwner(shell){
    let target=A, omit=false;
    const t=await setup(shell,{source:()=>target,configure({h}){
        inject(h,({watch,chat})=>{
            watch.currentVideoEndpoint.watchEndpoint.videoId=target;
            chat.isReplay=true;
            if(omit)delete watch.contents.twoColumnWatchNextResults.conversationBar;
        });
    }});
    assert.equal(counts(t).admits,1);
    // Until the dispatched original READ settles there is no successor slot.
    target=B;omit=true;t.show(B);
    await cue(t,'yt-navigate-start');await cue(t,'yt-navigate-finish');
    assert.equal(counts(t).main,1);
    assert.equal(t.messages('D_DATA').filter(x=>x.discovery===true).length,0);
    return counts(t);
}

async function verify(candidate, baseline, adapter, reference, delayed=false) {
    const red=adapter.exports(baseline), green=adapter.exports(candidate), cases={};
    for(const name of ['stale','current'])cases['red_'+name]=await trySource(red,name,false);
    for(const name of ['stale','current','ready','permanent','late','noCue','null','accessor','exception',
        'malformed','unknown','settlementUnknown','continuity','wrongTarget','noReceipt','invalidTiming','top','aba','reconnect','foreignPort','foreignDocument','restart','simultaneous','staleChild','crossTab'])
        cases[name]=await trySource(green,name,true,'normal',delayed);
    const r3=await crossTarget(green,'lag',true,null,{fromReplay:true,toReplay:true});
    assert.deepEqual([r3.data,r3.main,r3.read,r3.animation],[3,3,2,2]);
    const incumbent=await require('./d10-r4-ui-a2-r-fixture.cjs').verify(candidate,adapter,reference);
    return {cases,r3,incumbent,priorOwner:await previousOwner(green),repeatedSPA:await repeatedAbsence(green,delayed)};
}
module.exports = {verify,trySource};
