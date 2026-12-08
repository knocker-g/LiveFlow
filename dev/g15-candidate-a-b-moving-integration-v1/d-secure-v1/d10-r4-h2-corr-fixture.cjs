'use strict';

const assert=require('node:assert/strict');
const vm=require('node:vm');
const {setup,payload}=require('./d10-a1-test.cjs');
const {inject}=require('./d5-test.cjs');

const A='target', B='BBBBBBBBBBB', C='CCCCCCCCCCC';
async function focus(built, adapter, kind, sink) {
    let snapshot=A, shape='ready', probes=0, throws=0, restart;
    let windows=0, observerCount=0, timerCount=0, queryCount=0;
    const events=[], wire=[];
    const observe=(label,...args)=>{
        if(label!=='LF_D1_CORR')return;
        if(sink==='throw'){throws++;throw Error('diagnostic test');}
        if(sink!=='on')return;
        events.push(JSON.parse(JSON.stringify(args)));
    };
    const observeWire=side=>packet=>{
        if(side==='worker'&&packet.kind==='D_ROUTE'&&kind==='disconnect'&&windows>0)return null;
        wire.push([side,packet]);return packet;
    };
    const t=await setup(adapter.exports(built),{
        editContent:observeWire('content'),
        editWorker:observeWire('worker'),
        configure({h,realm,worker}) {
            const register=h.api.runtime.onConnect.addListener;
            let latestConnect;
            register(port=>latestConnect(port));
            h.api.runtime.onConnect.addListener=listener=>{latestConnect=listener;};
            let incarnation=0;
            worker.crypto={...worker.crypto,randomUUID:()=>`fixture-worker-${++incarnation}`};
            restart=()=>vm.runInContext(built.workerCode,worker);
            const Observer=realm.MutationObserver;
            realm.MutationObserver=class extends Observer {
                observe(...args){observerCount++;return super.observe(...args);}
            };
            for(const side of [realm,worker]){
                const set=side.setTimeout;
                side.setTimeout=(...args)=>{timerCount++;return set(...args);};
            }
            for(const side of [realm,worker]) {
                if(sink==='off')side.console={log(){},warn(){},error(){}};
                else side.console={info:observe,warn:observe,error:observe,log:observe};
            }
            inject(h,({watch,chat,root,world})=>{
                const query=world.document.querySelector;
                world.document.querySelector=(...args)=>{queryCount++;return query(...args);};
                watch.currentVideoEndpoint.watchEndpoint.videoId=snapshot;
                chat.isReplay=true;
                chat.continuations[0].reloadContinuationData.continuation='seed-'+snapshot;
                const next=watch.contents.twoColumnWatchNextResults;
                if(shape==='missing')delete next.conversationBar;
                if(shape==='generic')next.conversationBar=null;
                watch.contents.twoColumnWatchNextResults=new Proxy(next,{getOwnPropertyDescriptor(target,key){
                    probes++;
                    return Reflect.getOwnPropertyDescriptor(target,key);
                }});

            });
            const execute=h.api.scripting.executeScript;
            h.api.scripting.executeScript=async request=>{
                if(shape==='unknown'){h.injections.push(request);throw Error('fixture transport');}
                const answer=await execute(request);
                answer[0].documentId=request.target.documentIds[0];
                return answer;
            };
        }
    });
    const tick=async at=>{t.h.advanceClock(at);await t.flush();};
    const cue=async (type='yt-page-data-updated')=>{t.emit(type);await t.flush();};
    const move=async (target,mode,captured=target)=>{
        snapshot=captured; shape=mode; t.show(target); await cue('yt-navigate-finish');
    };
    await t.h.answer(0,payload('next-a'));
    await t.flush();
    await tick(300);
    const lag=kind.startsWith('lag');
    await move(B,lag?'ready':'missing',lag?A:B);
    if(lag){
        await tick(800);
        snapshot=B;
        shape=kind==='lagClean'?'missing':kind==='lagGeneric'?'generic':'unknown';
        await cue();
        await tick(2450);
    }
    if(['disconnect','reconnect','replacement'].includes(kind)){
        windows++;
        if(kind==='replacement')restart();
        t.pairs[0].client.disconnect();
        await t.flush();
    }
    await tick(3000);
    await move(C,'missing');
    await tick(3200);
    snapshot=C;shape='ready';
    await cue();
    if(kind==='reconnect')await cue();
    await tick(5300);
    if(t.h.requests.length===2){await t.h.answer(1,payload('next-c'));await t.flush();}
    const operations=t.messages('D_DATA');
    const counts={
        main:t.h.injections.length, fetch:t.h.requests.length,
        claim:t.messages('D_ACCOUNT').filter(p=>p.action==='CLAIM').length,
        begin:t.messages('D_ACCOUNT').filter(p=>p.action==='BEGIN').length,
        admit:t.messages('D_SOURCE_ADMITTED').length,
        animation:t.launches.filter(name=>name==='liveflow-danmaku').length,
        public:t.publications.length, probes, queryCount, observerCount,timerCount, ports:t.pairs.length,
        bChild:operations.some(p=>p.targetId===B&&p.operationId!==p.sourceId),
        cAssociation:operations.some(p=>p.targetId===C&&p.postOwner),
        cChild:operations.some(p=>p.targetId===C&&p.operationId!==p.sourceId),
    };
    return {counts,events,throws,wire:JSON.parse(JSON.stringify(wire)),rows:JSON.parse(JSON.stringify([...t.db.rows]))};
}

async function verify(candidate,baseline,adapter) {
    const results={};
    for(const kind of ['direct','lagClean','lagGeneric','lagUnknown','disconnect','reconnect','replacement']){
        const reference=await focus(baseline,adapter,kind,'on');
        assert.equal(reference.events.length,0);
        const actual=await focus(candidate,adapter,kind,'on');
        const offline=await focus(candidate,adapter,kind,'off');
        const throwing=await focus(candidate,adapter,kind,'throw');
        assert.equal(offline.events.length,0);
        assert.ok(throwing.throws>0);
        for(const result of [actual,offline,throwing]){
            assert.deepEqual(result.counts,reference.counts,kind);
            assert.deepEqual(result.wire,reference.wire,kind);
            assert.deepEqual(result.rows,reference.rows,kind);
        }
        assert.ok(actual.events.length>0);
        const found=(event,status)=>actual.events.some(([,name,value])=>event===name&&(!status||status===value));
        const expected=kind==='direct';
        assert.equal(actual.counts.cChild,expected);
        assert.equal(actual.counts.fetch,expected?2:1);
        assert.equal(actual.counts.animation,expected?2:1);
        if(kind==='lagClean')assert.ok(found('B_NON_INITIAL_OPERATION','DENIED'));
        if(kind==='lagGeneric')assert.ok(found('MAIN_OTHER_RESULT','PASS')&&!found('B_NON_INITIAL_OPERATION','DENIED'));
        if(kind==='lagUnknown')assert.ok(found('DATA_STORE','UNKNOWN'));
        assert.equal(actual.events.filter(([actor,event])=>actor==='WORKER'&&event==='REPORTER_START').length,kind==='replacement'?2:1);
        if(['disconnect','reconnect','replacement'].includes(kind))assert.ok(found('PORT_DISCONNECTED_CAUSE_UNKNOWN','UNKNOWN'));
        assert.equal(found('PORT_RECONNECTED','PASS'),['reconnect','replacement'].includes(kind));
        assert.equal(actual.events.filter(([actor,event])=>actor==='WORKER'&&event==='WORKER_INCARNATION').length,kind==='replacement'?2:1);
        assert.equal(actual.events.some(event=>JSON.stringify(event).match(/BBBBBBBBBBB|CCCCCCCCCCC|seed-|next-[ac]|[0-9a-f]{32}/)),false);
        for(const actor of ['CONTENT','WORKER'])assert.ok(actual.events.filter(e=>e[0]===actor).length<=(kind==='replacement'&&actor==='WORKER'?384:192));
        results[kind]={counts:actual.counts, events:actual.events.filter(([,event])=>
            /^(B_|A_EXPLICIT|TYPED_ABSENCE|PORT_|WATCH_TRANSITION|POST_OWNER_ASSOCIATION|PREDECESSOR|OWNER_ADMISSION)/.test(event))};
    }
    const marker='"src/d1-console.js":function(module,exports,require){';
    const start=candidate.contentCode.indexOf(marker)+marker.length;
    const end=candidate.contentCode.indexOf('\n},\n',start);
    assert.ok(start>=marker.length&&end>start);
    const loaded={exports:{}};
    vm.runInNewContext('(function(module,exports){'+candidate.contentCode.slice(start,end)+'\n})')(loaded,loaded.exports);
    let hits=0;
    const trace=loaded.exports.createD1Console({console:{info(){hits++;}}},'CONTENT');
    for(let i=0;i<1000;i++)assert.equal(trace.gate('WATCH_TRANSITION',true,i),true);
    assert.equal(hits,192);
    return results;
}
module.exports={verify};