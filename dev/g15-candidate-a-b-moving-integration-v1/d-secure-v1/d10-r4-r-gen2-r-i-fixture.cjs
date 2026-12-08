'use strict';

const assert=require('node:assert/strict');
const vm=require('node:vm');
const {setup,payload}=require('./d10-a1-test.cjs');
const {inject}=require('./d5-test.cjs');
const {fixtureIDB}=require('./accounting-idb-fixture.cjs');
const A='target',B='BBBBBBBBBBB',C='CCCCCCCCCCC',D='DDDDDDDDDDD',E='EEEEEEEEEEE';
const slot='@d9r-data-budget';
const tick=async(t,at)=>{t.h.advanceClock(at);await t.flush();};
const cue=async(t,event='yt-page-data-updated')=>{t.emit(event);await t.flush();};
const counts=t=>[t.h.injections.length,t.h.requests.length,t.messages('D_SOURCE_ADMITTED').length,
    t.launches.filter(name=>name==='liveflow-danmaku').length,t.publications.length];
const packets=t=>t.messages('D_DATA');
const row=(t,id)=>[...t.db.rows.values()].find(r=>r.kind==='DATA'&&r.generation===id);

async function scenario(shell,kind='positive'){
    let snapshot=A,shape='ready',t,held,release,childId,parentId,childPacket,peer;
    let at=0;
    const failAt={bSettle:2,bAck:2,cSettle:3,cAck:3}[kind];
    const wire={cancelled:[],returned:[]};
    t=await setup(shell,{
        editContent(packet){
            if(packet.kind==='D_DATA'&&packet.postOwner&&packet.sourceId!==packet.operationId){
                if(packet.operationId!=='f'.repeat(32)&&parentId!==packet.sourceId){
                    childPacket=packet;childId=packet.operationId;parentId=packet.sourceId;
                }
                if(kind==='wrongAssociation')return {...packet,postOwner:{...packet.postOwner,b:'e'.repeat(32)}};
            }
            if(packet.kind==='D_DATA_CANCEL'){
                wire.cancelled.push(packet.operationId);
                if(kind==='dispatchRace')return null;
            }
            return packet;
        },
        editWorker(packet){
            if(packet.kind==='D_RESULT'&&packet.operationId===childId){
                wire.returned.push(packet.replayReady===true);
                if(kind==='inTransit'&&packet.replayReady){held=packet;return null;}
            }
            return packet;
        },
        configure({h,indexedDB}){
            inject(h,({watch,chat})=>{
                watch.currentVideoEndpoint.watchEndpoint.videoId=snapshot;
                chat.isReplay=true;
                chat.continuations[0].reloadContinuationData.continuation='seed-'+snapshot;
                const next=watch.contents.twoColumnWatchNextResults;
                if(shape==='missing')delete next.conversationBar;
                if(shape==='null')next.conversationBar=null;
                if(shape==='accessor')Object.defineProperty(next,'conversationBar',{get(){throw Error('unexpected getter');}});
                if(shape==='exception')watch.contents.twoColumnWatchNextResults=new Proxy(next,{getOwnPropertyDescriptor(){throw Error('lookup');}});
                if(shape==='transport')throw Error('transport');
            });
            const execute=h.api.scripting.executeScript;
            h.api.scripting.executeScript=async request=>{
                const answer=await execute(request);
                answer[0].documentId=request.target.documentIds[0];
                if(shape==='malformed')answer[0].result={status:'OK'};
                if(h.injections.length===failAt){
                    if(kind.endsWith('Ack'))indexedDB.loseNext();
                    else indexedDB.failNext();
                }
                if(['mainHeld','peer'].includes(kind)&&h.injections.length===4)await new Promise(resolve=>{release=resolve;});
                if(kind==='knownWait'&&request.target.tabId===42)await new Promise(resolve=>{release=resolve;});
                return answer;
            };
        }
    });
    if(kind!=='unretired'){await t.h.answer(0,payload('walk-a'));await t.flush();}
    const admitted=t.messages('D_SOURCE_ADMITTED').at(-1);
    assert.ok(admitted);
    const a=admitted.generation;
    const move=async(target,mode='missing',captured=target)=>{
        snapshot=captured;shape=mode;t.show(target);await cue(t,'yt-navigate-finish');
    };
    async function round(b,c,start,variant='positive'){
        at=start;
        await tick(t,at);
        if(variant==='topBefore'){await move(null);await tick(t,at+25);}
        await move(b,['null','accessor','malformed','exception'].includes(variant)?variant:'missing',variant==='staleB'?A:b);
        if(variant==='top'){await move(null);await tick(t,at+100);}
        await tick(t,at+300);
        await move(c,variant==='readyC'?'ready':'missing',variant==='staleC'?b:c);
        await tick(t,at+500);
        snapshot=c;shape='ready';
        if(variant!=='noCue')await cue(t);
        await tick(t,at+2299);
        if(packets(t).some(packet=>packet.postOwner&&packet.targetId===c&&packet.sourceId!==packet.operationId))
            assert.fail('A child was requested during the readiness wait');
        return at+2600;
    }
    if(kind==='missingA'||kind==='malformedA'||kind==='foreignA'){
        const [key,value]=[...t.db.rows].find(([,r])=>r.kind==='DATA'&&r.generation===a);
        if(kind==='missingA')t.db.rows.delete(key);
        if(kind==='malformedA')t.db.rows.set(key,{...value,postOwnerSpent:0});
        if(kind==='foreignA')t.db.rows.set(key,{...value,route:{...value.route,tabId:value.route.tabId+1}});
    }
    const time=await round(B,kind==='aba'?A:C,300,kind);
    assert.equal(packets(t).some(p=>p.targetId===B&&p.sourceId!==p.operationId),false);
    if(['cancelReserved','lostReserve','abortReserve','dispatchRace','concurrent'].includes(kind)){
        const beforeAck=async rows=>{
            const key=rows.get(slot)?.active?.key;
            if(!childId||rows.get(key)?.generation!==childId)return;
            t.db.beforeAck=null;
            if(kind==='lostReserve')t.db.loseNext();
            if(kind==='cancelReserved'||kind==='dispatchRace'){
                t.show(null);t.emit('yt-navigate-finish');
                await new Promise(setImmediate);
            }
            if(kind==='concurrent')t.pairs[0].client.postMessage({...childPacket,operationId:'f'.repeat(32)});
        };
        if(kind==='abortReserve')t.db.failNext();
        else t.db.beforeAck=beforeAck;
    }
    if(kind==='cancelBefore'||kind==='reconnect'){
        if(kind==='reconnect'){t.pairs[0].client.disconnect();await t.flush();}
        else await move(null);
    }
    if(kind==='foreign'){
        const parent=packets(t).at(-1),operationId='f'.repeat(32);
        const forged={...parent,operationId};
        const port=t.h.api.runtime.connect({name:t.pairs[0].worker.name});
        t.pairs.at(-1).worker.sender.documentId='c'.repeat(32);
        await t.flush();
        port.postMessage(forged);
        for(const fn of t.listeners.get('message')??[])fn({data:forged,source:t.realm});
        await t.flush();
        assert.equal(row(t,operationId),undefined);
    }
    if(kind==='restart'){
        const parent=packets(t).at(-1),operationId='f'.repeat(32);
        t.pairs[0].client.disconnect();await t.flush();
        const replacement=await setup(shell,{existingDB:t.db,source:()=>C,editContent:packet=>packet.kind==='D_DATA'?null:packet,
            configure({worker}){worker.crypto={...worker.crypto,randomUUID:()=> 'different-test-incarnation'};}});
        replacement.pairs[0].client.postMessage({...parent,operationId});
        await tick(replacement,time);
        assert.equal(replacement.h.injections.length,0);
        assert.equal(row(t,operationId),undefined);
    }
    if(kind==='unknownMain')shape='transport';
    if(kind==='knownWait'){
        const port=t.h.api.runtime.connect({name:t.pairs[0].worker.name});
        peer=t.pairs.at(-1);peer.worker.sender.tab={id:42};peer.worker.sender.documentId='f'.repeat(32);
        const operationId='e'.repeat(32);
        await t.flush();
        port.postMessage({kind:'D_DATA',operationId,sourceId:operationId,targetId:C});
        await t.flush();
        assert.equal(typeof release,'function');
    }
    await tick(t,time);
    if(kind==='knownWait'){
        assert.ok(t.pairs[0].replies.some(p=>p.kind==='D_DATA_WAIT'&&p.operationId===childId&&p.reason==='DATA_SLOT_BUSY'));
        assert.equal(row(t,a).postOwnerSpent,undefined);
        assert.equal(row(t,parentId).followed,false);
        assert.equal(row(t,childId),undefined);
        const waitingChild=childId;
        release();await t.flush();await tick(t,time+250);
        assert.equal(childId,waitingChild);
        assert.equal(new Set(packets(t).filter(p=>p.sourceId===parentId&&p.operationId!==p.sourceId).map(p=>p.operationId)).size,1);
    }
    if(kind==='mainHeld'){
        assert.equal(typeof release,'function');
        await move(null);release();await t.flush();
    }
    if(kind==='peer'){
        assert.equal(typeof release,'function');
        const port=t.h.api.runtime.connect({name:t.pairs[0].worker.name});
        peer=t.pairs.at(-1);peer.worker.sender.tab={id:42};peer.worker.sender.documentId='f'.repeat(32);
        const operationId='e'.repeat(32),packet={kind:'D_DATA',operationId,sourceId:operationId,targetId:C};
        let waiting=false;
        port.onMessage.addListener(r=>{
            if(r.kind==='D_ROUTE')port.postMessage(packet);
            if(r.kind==='D_DATA_WAIT')waiting=true;
            if(r.kind==='D_BUDGET_WAKE'&&r.budget==='DATA'&&waiting){waiting=false;port.postMessage(packet);}
        });
        await t.flush();
        assert.ok(peer.replies.some(p=>p.kind==='D_DATA_WAIT'&&p.reason==='DATA_SLOT_BUSY'));
        assert.equal(t.h.injections.length,4);
        release();await t.flush();await tick(t,time+250);
        assert.equal(t.h.injections.length,5);
        assert.ok(peer.replies.some(p=>p.kind==='D_BUDGET_WAKE'));
    }
    if(kind==='inTransit'){
        assert.ok(held);
        await move(null);t.pairs[0].late(held);await t.flush();
    }
    if(kind==='second'){
        assert.ok(t.h.requests[1]);
        await t.h.answer(1,payload('walk-c'));await t.flush();
        const c=t.messages('D_SOURCE_ADMITTED').at(-1).generation;
        assert.equal(row(t,c).sourceId,parentId);
        const later=await round(D,E,time+150);
        await tick(t,later);
        assert.equal(row(t,c).postOwnerSpent,true,JSON.stringify({counts:counts(t),audit:t.diagnostics.slice(-16).map(r=>r.slice(1))}));
        assert.ok(t.h.requests[2]);
        await t.h.answer(2,payload('walk-e'));await t.flush();
        assert.deepEqual(counts(t),[7,3,3,3,0]);
        return {counts:counts(t),childOriginDebit:true};
    }
    const success=['positive','staleB','staleC','concurrent','peer','foreign','knownWait'].includes(kind);
    if(success||kind==='readyC'){
        assert.ok(t.h.requests[1],kind);
        await t.h.answer(1,payload('walk-c'));await t.flush();
    }
    if(success||['cancelReserved','mainHeld','inTransit','lostReserve','dispatchRace','unknownMain'].includes(kind)){
        assert.equal(row(t,a).postOwnerSpent,true,kind);
        assert.equal(row(t,parentId).followed,true,kind);
        assert.equal(row(t,childId).state,'SPENT',kind);
    }
    if(kind==='concurrent')assert.equal(row(t,'f'.repeat(32)),undefined);
    if(kind==='dispatchRace'){
        assert.ok(wire.cancelled.includes(childId));
        assert.ok(wire.returned.includes(true));
    }
    if(kind==='abortReserve'){
        assert.equal(row(t,a).postOwnerSpent,undefined);
        assert.equal(row(t,parentId).followed,false);
        assert.equal(row(t,childId),undefined);
        assert.equal(t.db.rows.get(slot).active,null);
    }
    if(kind==='lostReserve'||kind==='unknownMain'){
        assert.equal(row(t,childId).result,'RESERVED');
        assert.ok(t.db.rows.get(slot).active);
    }
    if(kind==='cancelReserved'){
        assert.equal(row(t,childId).result,'DENIED');
        assert.equal(t.db.rows.get(slot).active,null);
    }
    if(kind==='mainHeld')assert.ok(!wire.returned.includes(true));
    const expected=['peer','knownWait'].includes(kind)?[5,2,2,2,0]:success?[4,2,2,2,0]:
        kind==='readyC'?[3,2,2,2,0]:
        ['mainHeld','inTransit','dispatchRace','unknownMain'].includes(kind)?[4,1,1,1,0]:
        kind==='bSettle'?[2,1,1,1,0]:
        kind==='unretired'?[1,1,1,0,0]:
        kind==='transportFence'?[1,1,1,1,0]:
        kind==='aba'?[3,1,1,1,0]:
        kind==='top'?[3,1,1,1,0]:[3,1,1,1,0];
    assert.deepEqual(counts(t),expected,kind);
    if(kind==='unretired'||kind==='transportFence')assert.ok(t.messages('D_SOURCE_REVOKED').length);
    if(kind==='transportFence')assert.ok(t.diagnostics.some(row=>row[3]==='WAIT_LOCAL_TRANSPORT'));
    return {counts:counts(t),child:!!childId,marker:row(t,a)?.postOwnerSpent===true,
        childState:row(t,childId)?.result,peerSlot:t.db.rows.get(slot)?.active?'HELD':'FREE'};
}

async function ledger(candidate){
    const code=candidate.workerCode,begin=code.indexOf('"src/persistent-store.js":function(module,exports,require){');
    const next=code.indexOf('\n"src/',begin+1);
    assert.ok(begin>=0&&next>begin);
    const factory=vm.runInNewContext('('+code.slice(code.indexOf('function(',begin),next).trimEnd().replace(/,$/,'')+')');
    const module={exports:{}};
    factory(module,module.exports);
    const db=fixtureIDB();
    let time=0;
    const store=module.exports.createPersistentStore({indexedDB:db,now:()=>time,incarnation:'post-owner-test'});
    const route={tabId:1,frameId:0,documentId:'d'.repeat(32)};
    const op=(letter,parent=letter)=>({route,operationId:letter.repeat(32),sourceId:parent.repeat(32),targetId:letter});
    const finish=(o,result)=>store.finishData({route,operationId:o.operationId,result,completedAt:time});
    const old=op('a'),left=op('b'),right=op('c'),first={...op('1','b'),targetId:'b'},second={...op('2','c'),targetId:'c'};
    const request=o=>({...o,allowDiscovery:true,retiredDebit:{operationId:old.operationId,sourceId:old.sourceId,current:()=>true}});
    assert.equal(await store.data(old),'COMMITTED');
    assert.equal(await finish(old,'READY'),'COMMITTED');
    time=120;assert.equal(await store.data(left),'COMMITTED');
    assert.equal(await finish(left,'SOURCE_DISCOVERY_ABSENCE'),'COMMITTED');
    time=240;assert.equal(await store.data(right),'COMMITTED');
    assert.equal(await finish(right,'SOURCE_DISCOVERY_ABSENCE'),'COMMITTED');
    assert.equal(await store.data(request(first)),'DATA_CADENCE_WAIT');
    assert.equal(row({db},old.operationId).postOwnerSpent,undefined);
    assert.equal(row({db},left.operationId).followed,false);
    time=360;const pair=await Promise.all([store.data(request(first)),store.data(request(second))]);
    assert.deepEqual(pair,['COMMITTED','UNKNOWN_DENY']);
    assert.equal(await finish(first,'DENIED'),'COMMITTED');
    time=480;assert.equal(await store.data(request(second)),'UNKNOWN_DENY');
    assert.equal(row({db},right.operationId).followed,false);
    assert.equal(row({db},second.operationId),undefined);
    assert.equal(row({db},old.operationId).postOwnerSpent,true);
    assert.equal(await store.data(op('e')),'COMMITTED');
    return {cadenceNoDebit:true,oneUseAcrossDistinctParents:true,ordinaryAfterDebit:true};
}

async function verify(candidate,baseline,adapter){
    const red=await scenario(adapter.exports(baseline),'baseline');
    const shell=adapter.exports(candidate),cases={};
    for(const kind of ['positive','staleB','staleC','readyC','second','null','accessor','exception','malformed',
        'bSettle','bAck','cSettle','cAck','unretired','wrongAssociation','top','topBefore','aba','missingA','malformedA','foreignA',
        'cancelBefore','cancelReserved','abortReserve','lostReserve','mainHeld','inTransit','dispatchRace','concurrent','peer',
        'noCue','foreign','reconnect','restart','knownWait','unknownMain'])
        cases[kind]=await scenario(shell,kind);
    const sentinel='if(readSettled?.(active)!==true){activeH1';
    assert.equal(candidate.contentCode.split(sentinel).length,2);
    cases.transportFence=await scenario(adapter.exports({...candidate,contentCode:candidate.contentCode.replace(sentinel,
        'if((readSettled?.(active),true)){activeH1')}),'transportFence');
    return {red,cases,ledger:await ledger(candidate)};
}

module.exports={verify};
