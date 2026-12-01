'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {createShell, ports} = require('./d9-test.cjs');
const {inject} = require('./d5-test.cjs');
const prior = require('./d9r-source-lifecycle-reader.cjs');
const replay = require('./d10-a1-reader.cjs');
const REPLAY = '/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false';
const LIVE = '/youtubei/v1/live_chat/get_live_chat?prettyPrint=false';
const A = 'target', B = 'BBBBBBBBBBB';

function payload(next, offsets = [0, 1000], delay = 1000) {
    return {continuationContents:{liveChatContinuation:{
        continuations:[{liveChatReplayContinuationData:{continuation:next,timeUntilLastMessageMsec:delay}}],
        actions:offsets.map((offset,i)=>({replayChatItemAction:{videoOffsetTimeMsec:String(offset),actions:[
            {addChatItemAction:{item:{liveChatTextMessageRenderer:{id:next+'-'+i,
                authorName:{simpleText:'fixture'},message:{runs:[{text:'fixture'}]}}}}}
        ]}}))
    }}};
}

async function setup(shell, {mode = () => true, source = () => A, media = () => 600, editContent, editWorker,
    wrongRoute, closedChat, existingDB, configure} = {}) {
    let pairs, db, h, video;
    const diagnostics=[];
    const t = await shell({b2:true,measure:true,diagnostics:true,
        consoleFor:()=>Object.fromEntries(['info','warn','error','log'].map(level=>[level,(label,...args)=>{
            if(label==='LF_D1')diagnostics.push(args.slice(0,4));
        }])),configure(f) {
        h = f.h;
        db = existingDB ?? f.indexedDB;
        if (existingDB) f.worker.indexedDB = existingDB;
        pairs = ports(h, wrongRoute);
        const connect = h.api.runtime.connect;
        h.api.runtime.connect = options => {
            const client = connect(options);
            for (const [port, edit] of [[client, editContent],[pairs.at(-1).worker, editWorker]]) {
                if (!edit) continue;
                const post = port.postMessage;
                port.postMessage = packet => {
                    const next = edit(packet);
                    if (next) post(next);
                };
            }
            return client;
        };
        video = h.f.value(h.r.video);
        if (closedChat) {
            const frame=new f.realm.HTMLIFrameElement({document:f.realm.document,denied:true});
            h.f.value(h.f.watch).queries['ytd-live-chat-frame iframe']=[frame];
        }
        Object.defineProperty(f.realm.HTMLMediaElement.prototype, 'duration', {configurable:true,get() {
            return h.f.value(this) === video ? media() : NaN;
        }});
        inject(h, ({chat, watch}) => {
            watch.currentVideoEndpoint.watchEndpoint.videoId = source();
            const value = mode();
            if (value === undefined) delete chat.isReplay; else chat.isReplay = value;
        });
        configure?.(f);
    }});
    return {...t, db, video, pairs, diagnostics, messages(kind) {return pairs.flatMap(pair=>pair.sent.filter(packet=>packet.kind===kind));}};
}

function expectRead(t, index, url, continuation) {
    const request = t.h.requests[index];
    assert.equal(request?.url, url, 'expected an exact-mode READ dispatch');
    assert.equal(request.init.method,'POST');
    assert.equal(request.init.credentials,'omit');
    assert.equal(Object.hasOwn(request.init,'startReplayTimeout'),false);
    assert.equal(Object.hasOwn(request.init,'retirement'),false);
    assert.equal(JSON.parse(request.init.body).continuation,continuation);
}

async function stableReplay(shell, composed = false) {
    const t = await setup(shell);
    assert.equal(t.h.injections.length,1);
    assert.equal(t.h.requests.length,1,'expected first private Replay READ');
    expectRead(t,0,REPLAY,'PRIVATE_SEED');
    assert.equal(t.messages('D_SOURCE_ADMITTED')[0]?.mode,'replay');
    await t.h.answer(0,payload('sequential'));
    await t.flush();
    if (composed) assert.ok(t.launches.includes('liveflow-danmaku'));
    else assert.ok(t.captures[0]?.devMeta().renderer.devState().activeDanmaku.size,
        JSON.stringify({owner:t.captures[0]?.devMeta().owner.status(),events:t.diagnostics.slice(-16)}));
    t.video.position = 1;
    t.h.advanceClock(2000);
    t.emit('playing');
    await t.flush();
    expectRead(t,1,REPLAY,'sequential');
    assert.equal(t.h.injections.length,1);
    assert.equal(t.publications.length,0);
    return {data:1,read:2,temporalMoving:true};
}

const shell = createShell({createReader: options => (process.env.LIVEFLOW_D10_BASELINE==='1'?prior:replay)
    .createReader({...options,b1:true,b1r:true,d10a1:true})});
const retirementShell=createShell({createReader:options=>replay.createReader({
    ...options,b1:true,b1r:true,d10a1:true,d10a1r:process.env.LIVEFLOW_D10R_RED!=='1'
})});
function withOwnerFault(before, after, d10a1r=false, id='src/acquisition-owner.js') {
    return createShell({createReader(options) {
        const reader=replay.createReader({...options,b1:true,b1r:true,d10a1:true,d10a1r});
        const source=reader.read(id);
        assert.equal(source.split(before).length,2);
        reader.virtual[id]=source.replace(before,()=>after);
        return reader;
    }});
}
async function retirementRace({first, action='CLAIM', outcome, delivery='delay', shell=retirementShell}){
    let target=A,t,armed=first,held;
    const pending=new Map();
    t=await setup(shell,{source:()=>target,
        editContent(packet){
            if(packet.kind==='D_ACCOUNT'){
                pending.set(packet.requestId,packet.action);
                if(packet.action==='NO_EMISSION'&&delivery==='throw')throw Error('fixture no emission transport fault');
            }
            return packet;
        },
        editWorker(packet){
            if(packet.kind!=='D_ACCOUNT_RESULT')return packet;
            const step=pending.get(packet.requestId);
            if(armed&&!held&&step===action){held=packet;return null;}
            if(step==='NO_EMISSION'&&delivery==='unknown')return {...packet,status:'UNKNOWN_DENY'};
            return packet;
        }
    });
    const old=t.captures[0].devMeta().owner;
    if(!first){
        await t.h.answer(0,payload('waiting',[0],30000));
        await t.flush();
        armed=true;
        t.h.advanceClock(1000);
        await t.flush();
    }
    assert.ok(held,'expected an outstanding '+action);
    assert.equal(held.status,first?'COMMITTED':'NO_DEBIT');
    target=B;
    t.h.advanceClock(first?200:1100);
    t.show(B);
    t.emit('yt-page-data-updated');
    t.emit('yt-navigate-finish');
    await t.flush();
    assert.equal(t.h.injections.length,1,'successor before outstanding '+action);
    const port=t.pairs[0];
    if(delivery==='disconnect')port.client.disconnect();
    port.late(outcome?{...held,status:outcome}:held);
    await t.flush();
    port.late(held); // Delayed/duplicate reply must not revive the retired READ.
    port.late({kind:'D_BUDGET_WAKE',budget:'READ'});
    await t.flush();
    return {t,old,priorReads:first?0:1};
}
module.exports = {setup,stableReplay,payload,expectRead,REPLAY,LIVE};

if (require.main===module) {
    test('D10-A1 stable Archive without a native child reaches Replay Temporal and Sequential', () => stableReplay(shell));
    test('D10-A1 preserves explicit Live dispatch', async () => {
        const t = await setup(shell,{mode:()=>false});
        expectRead(t,0,LIVE,'PRIVATE_SEED');
    });
    test('D10-A1 Live owner cannot dispatch the Replay endpoint',async()=>{
        const mismatched=withOwnerFault("transport('/youtubei/v1/live_chat/get_live_chat?prettyPrint=false'",
            "transport('/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false'");
        const t=await setup(mismatched,{mode:()=>false});
        assert.equal(t.h.requests.length,0);
        assert.equal(t.messages('D_ACCOUNT').filter(p=>p.action==='CLAIM'||p.action==='BEGIN').length,0);
    });
    test('D10-A1 disregards the mounted CLOSED native child for Archive', async () => {
        const t=await setup(shell,{closedChat:true});
        expectRead(t,0,REPLAY,'PRIVATE_SEED');
        await t.h.answer(0,payload('closed'));
        await t.flush();
        assert.equal(t.captures[0].devMeta().renderer.devState().activeDanmaku.size,1);
    });
    for (const [label, options] of [
        ['absent isReplay',{mode:()=>undefined}],
        ['invalid isReplay',{mode:()=>1}],
        ['wrong target',{source:()=>B}],
        ['invalid duration',{media:()=>Infinity}],
        ['wrong route',{editWorker:p=>p.kind==='D_RESULT'?{...p,route:{...p.route,tabId:9}}:p}],
        ['missing READY proof',{editWorker:p=>{if(p.kind!=='D_RESULT')return p;const {replayReady,...rest}=p;return rest;}}],
        ['wrong mode at admission',{editContent:p=>p.kind==='D_SOURCE_ADMITTED'?{...p,mode:'live'}:p}],
        ['wrong mode at CLAIM',{editContent:p=>p.action==='CLAIM'?{...p,mode:'live'}:p}],
        ['wrong mode at BEGIN',{editContent:p=>p.action==='BEGIN'?{...p,mode:'live'}:p}],
        ['wrong operation on Replay receipt',{editWorker:p=>p.kind==='D_RESULT'?{...p,operationId:'9'.repeat(32)}:p}]
    ]) test('D10-A1 rejects '+label, async () => {
        const t=await setup(shell,options);
        await t.flush();
        assert.equal(t.h.requests.length,0);
        assert.equal(t.publications.length,0);
    });
    for(const [label,before,after] of [
        ['missing validator',"association.domain==='D_PRIVATE_REPLAY'?association:null",'null'],
        ['required capability UNKNOWN',"playerTiming: timing?'SUPPORTED':'UNKNOWN'","playerTiming:'UNKNOWN'"],
        ['required capability UNSUPPORTED',"playerTiming: timing?'SUPPORTED':'UNKNOWN'","playerTiming:'UNSUPPORTED'"],
        ['Replay owner with Live endpoint',"transport('/youtubei/v1/live_chat/get_live_chat_replay","transport('/youtubei/v1/live_chat/get_live_chat"],
        ['invalidated stored grant',"const claimed = control.claimAuthorityRequestGrant(requestGrant, type);",
            "control.invalidateOwnerPolicyContext(policyContext); const claimed = control.claimAuthorityRequestGrant(requestGrant, type);"]
    ]) test('D10-A1 isolated control rejects '+label,async()=>{
        const t=await setup(withOwnerFault(before,after));
        assert.equal(t.h.requests.length,0);
        assert.equal(t.messages('D_ACCOUNT').filter(p=>p.action==='CLAIM'||p.action==='BEGIN').length,0);
    });
    test('D10-A1 rejects a delayed response after navigation and retains the consumed flight',async()=>{
        let target=A;
        const t=await setup(shell,{source:()=>target});
        const old=t.captures[0].devMeta().owner;
        expectRead(t,0,REPLAY,'PRIVATE_SEED');
        target=B;
        t.show(B);
        t.emit('yt-page-data-updated');
        await t.flush();
        await t.h.answer(0,payload('late'));
        await t.flush();
        assert.equal(old.status().accepted,0);
        assert.equal(old.status().phase,'TERMINAL');
        assert.equal(t.captures[0].devMeta().renderer.devState().activeDanmaku.size,0);
        assert.equal(t.messages('D_SOURCE_ADMITTED').length,1);
        assert.equal(t.h.injections.length,1);
        assert.equal(t.h.requests.length,1);
    });
    test('D10-A1 Port replacement cannot recover a consumed private authority',async()=>{
        const t=await setup(shell);
        const old=t.messages('D_SOURCE_ADMITTED')[0];
        t.pairs[0].client.disconnect();
        await t.flush();
        assert.equal(t.pairs.length,2);
        t.pairs[1].client.postMessage({kind:'D_SOURCE_ADMITTED',generation:old.generation,targetId:A,mode:'replay'});
        t.pairs[1].client.postMessage({kind:'D_ACCOUNT',generation:old.generation,operation:old.generation+':READ:2',
            mode:'replay',action:'CLAIM',requestId:987});
        await t.flush();
        assert.equal(t.pairs[1].replies.find(p=>p.requestId===987)?.status,'UNKNOWN_DENY');
        assert.equal(t.h.requests.length,1);
        assert.equal(t.h.injections.length,1);
    });
    test('D10-A1 Worker restart cannot infer an admitted Mode from durable DATA READY',async()=>{
        const t=await setup(shell);
        const old=t.messages('D_SOURCE_ADMITTED')[0];
        assert.ok([...t.db.rows.values()].some(row=>row.generation===old.generation&&row.kind==='DATA'&&row.result==='READY'));
        const restarted=await setup(shell,{existingDB:t.db,editContent:p=>p.kind==='D_DATA'?null:p});
        const port=restarted.pairs[0];
        port.client.postMessage({kind:'D_SOURCE_ADMITTED',generation:old.generation,targetId:A,mode:'replay'});
        port.client.postMessage({kind:'D_ACCOUNT',generation:old.generation,operation:old.generation+':READ:5',
            mode:'replay',action:'CLAIM',requestId:915});
        await restarted.flush();
        assert.equal(port.replies.find(p=>p.requestId===915)?.status,'UNKNOWN_DENY');
        assert.equal(restarted.h.requests.length,0);
    });
    test('D10-A1 a duplicate receipt cannot create another admission',async()=>{
        const t=await setup(shell);
        const port=t.pairs[0], receipt=port.replies.find(p=>p.replayReady);
        port.late(receipt);
        await t.flush();
        assert.equal(t.messages('D_SOURCE_ADMITTED').length,1);
        assert.equal(t.h.requests.length,1);
        assert.ok(t.diagnostics.some(row=>row[3]==='RESULT_ORPHAN'));
    });
    test('D10-A1 the same consumed owner ticket cannot be used twice',async()=>{
        const duplicate=withOwnerFault("const association = require('./dev-b-authority.js').consume(ticket, config);",
            "const authority=require('./dev-b-authority.js'); authority.consume(ticket,config); const association=authority.consume(ticket,config);");
        const t=await setup(duplicate);
        assert.equal(t.h.requests.length,0);
        assert.equal(t.messages('D_SOURCE_ADMITTED').length,0);
    });
    test('D10-A1 pending private result cannot cross an observed Navigation epoch',async()=>{
        let receipt;
        const t=await setup(shell,{editWorker:p=>{
            if (p.replayReady) { receipt=p; return null; }
            return p;
        }});
        assert.ok(receipt);
        t.show(B);
        t.emit('yt-page-data-updated');
        t.show(A);
        t.emit('yt-page-data-updated');
        t.pairs[0].late(receipt);
        await t.flush();
        assert.equal(t.messages('D_SOURCE_ADMITTED').length,0);
        assert.equal(t.h.requests.length,0);
    });
    test('D10-A1 Replay accounting wait leaves the remote timeout unarmed',async()=>{
        const t=await setup(shell);
        const owner=t.captures[0].devMeta().owner;
        await t.h.answer(0,payload('after-cadence',[0],30000));
        await t.flush();
        t.h.advanceClock(1000);
        await t.flush();
        assert.ok(t.diagnostics.some(row=>row[3]==='WAIT_ACCOUNTING'));
        t.h.advanceClock(17000);
        await t.flush();
        assert.notEqual(owner.status().phase,'TERMINAL');
        assert.equal(t.h.requests.length,1);
        t.h.advanceClock(30000);
        t.emit('playing');
        await t.flush();
        expectRead(t,1,REPLAY,'after-cadence');
    });
    test('D10-A1 retirement during an unparsed no-debit Replay read remains fail-closed',async()=>{
        let target=A;
        const t=await setup(shell,{source:()=>target});
        await t.h.answer(0,payload('waiting',[0],30000));
        t.h.advanceClock(1000);
        await t.flush();
        assert.ok(t.diagnostics.some(row=>row[3]==='WAIT_ACCOUNTING'));
        target=B;
        t.show(B);
        t.emit('yt-page-data-updated');
        await t.flush();
        assert.ok(t.diagnostics.some(row=>row[3]==='AUDIT_RECEIPT_UNKNOWN'));
        assert.equal(t.h.requests.length,1);
        assert.equal(t.h.injections.length,1);
        assert.equal(t.captures[0].devMeta().owner.status().phase,'TERMINAL');
    });
    test('D10-A1-R terminal NO_DEBIT can retire without a Parser response',async()=>{
        let target=A;
        const t=await setup(retirementShell,{source:()=>target});
        const old=t.captures[0].devMeta().owner;
        await t.h.answer(0,payload('waiting',[0],30000));
        await t.flush();
        t.h.advanceClock(1000);
        await t.flush();
        assert.ok(t.diagnostics.some(row=>row[3]==='WAIT_ACCOUNTING'));
        target=B;
        t.show(B);
        t.emit('yt-page-data-updated');
        await t.flush();
        assert.equal(t.h.injections.length,2,JSON.stringify(t.diagnostics.slice(-18)));
        assert.equal(t.h.requests.length,1);
        assert.equal(old.status().accepted,1);
        assert.ok(t.diagnostics.some(row=>row[3]==='RETIREMENT_COMPLETED'));
        assert.equal(t.captures[0].devMeta().renderer.devState().activeDanmaku.size,0);
        t.h.advanceClock(30000);
        t.emit('playing');
        await t.flush();
        expectRead(t,1,REPLAY,'PRIVATE_SEED');
        await t.h.answer(1,payload('successor'));
        await t.flush();
        assert.equal(t.captures[1].devMeta().renderer.devState().activeDanmaku.size,1);
        assert.equal(t.messages('D_ACCOUNT').filter(p=>p.generation===t.messages('D_SOURCE_ADMITTED')[0].generation&&p.action==='BEGIN').length,1);
    });
    for(const first of [false,true])test('D10-A1-R waits for outstanding CLAIM and proves '+(first?'RESERVED→NO_EMISSION':'NO_DEBIT'),async()=>{
        const {t,old,priorReads}=await retirementRace({first});
        assert.equal(t.h.injections.length,2,JSON.stringify(t.diagnostics.slice(-14)));
        assert.equal(t.h.requests.length,first?1:priorReads);
        assert.equal(old.status().accepted,priorReads);
        const generation=t.messages('D_SOURCE_ADMITTED')[0].generation;
        const oldAccount=t.messages('D_ACCOUNT').filter(p=>p.generation===generation);
        assert.equal(oldAccount.filter(p=>p.action==='BEGIN').length,priorReads);
        assert.equal(oldAccount.filter(p=>p.action==='NO_EMISSION').length,first?1:0);
        if(first){
            assert.ok([...t.db.rows.values()].some(row=>row.generation===generation&&row.classification==='NO_EMISSION_PROVEN'));
            expectRead(t,0,REPLAY,'PRIVATE_SEED');
        }
    });
    for(const [label,options] of [
        ['NO_EMISSION UNKNOWN',{first:true,delivery:'unknown'}],
        ['NO_EMISSION throw',{first:true,delivery:'throw'}],
        ['CLAIM UNKNOWN',{first:false,outcome:'UNKNOWN_DENY'}],
        ['outstanding BEGIN',{first:true,action:'BEGIN'}],
        ['Port lost with CLAIM pending',{first:true,delivery:'disconnect'}]
    ])test('D10-A1-R fail closed for '+label,async()=>{
        const {t,old,priorReads}=await retirementRace(options);
        assert.equal(t.h.injections.length,1);
        assert.equal(t.h.requests.length,priorReads);
        assert.equal(old.status().accepted,priorReads);
        assert.equal(old.status().phase,'TERMINAL');
        assert.ok(t.diagnostics.some(row=>row[3]==='AUDIT_RECEIPT_UNKNOWN'));
    });
    for(const [label,before,after,id] of [
        ['wrong ticket','audit.preBegin=Object.freeze({ticket,owner:','audit.preBegin=Object.freeze({ticket:{},owner:'],
        ['wrong owner','audit.preBegin=Object.freeze({ticket,owner:originOwner,','audit.preBegin=Object.freeze({ticket,owner:{},'],
        ['wrong operation','row.retirement.confirm(row.key,row.epoch,','row.retirement.confirm(row.key+"x",row.epoch,','src/dev-d-accounting.js'],
        ['duplicate proof','const returned = observeSource(() => audit.receive(event, proof));',
            'const returned = observeSource(() => {if(preBegin)audit.receive(event, proof);return audit.receive(event, proof);});'],
        ['absent proof delivery','const returned = observeSource(() => audit.receive(event, proof));',
            'const returned = observeSource(() => {if(!preBegin)return audit.receive(event, proof);});']
    ])test('D10-A1-R rejects '+label,async()=>{
        const {t,priorReads}=await retirementRace({first:false,shell:withOwnerFault(before,after,true,id)});
        assert.equal(t.h.injections.length,1);
        assert.equal(t.h.requests.length,priorReads);
        if(label==='absent proof delivery')assert.ok(!t.diagnostics.some(row=>row[3]==='RETIREMENT_COMPLETED'));
        else assert.ok(t.diagnostics.some(row=>row[2]==='DENIED_POLICY'&&
            ['AUDIT_RECEIPT_UNKNOWN','RETIREMENT_AUDIT','DUPLICATE_PROOF'].includes(row[3])));
    });
    for(const partialBody of [false,true])test('D10-A1-R post-BEGIN retirement keeps successor blocked, partial body='+partialBody,async()=>{
        let target=A;
        const t=await setup(retirementShell,{source:()=>target});
        let cancelCount=0;
        if(partialBody){
            const body=new ReadableStream({
                start(controller){controller.enqueue(new TextEncoder().encode('{"continuationContents":'));},
                cancel(){cancelCount++;}
            });
            t.h.requests[0].resolve(new Response(body));
            await t.flush();
        }
        target=B;
        t.show(B);
        t.emit('yt-page-data-updated');
        await t.flush();
        if(!partialBody)await t.h.answer(0,payload('late'));
        await t.flush();
        const meta=t.captures[0].devMeta();
        assert.equal(meta.owner.status().accepted,0);
        assert.equal(meta.renderer.devState().activeDanmaku.size,0);
        assert.equal(t.h.injections.length,1);
        assert.equal(t.h.requests.length,1);
        assert.equal(t.messages('D_ACCOUNT').filter(p=>p.action==='NO_EMISSION').length,0);
        if(partialBody)assert.equal(cancelCount,1);
    });
    test('D10-A1-R accounting proof does not waive outstanding Native or Scope cleanup',async()=>{
        let target=A,finish;
        const t=await setup(retirementShell,{source:()=>target,configure({realm}){
            const create=realm.document.createElement;
            realm.document.createElement=tag=>{
                const node=create(tag),animate=node.animate;
                if(typeof animate==='function')node.animate=(...args)=>{
                    const animation=animate.apply(node,args);
                    Object.defineProperty(animation,'finished',{value:new Promise(yes=>{finish=yes;})});
                    animation.cancel=()=>{};
                    return animation;
                };
                return node;
            };
        }});
        await t.h.answer(0,payload('waiting',[0],30000));
        await t.flush();
        assert.equal(typeof finish,'function');
        t.h.advanceClock(1000);
        await t.flush();
        assert.ok(t.diagnostics.some(row=>row[3]==='WAIT_ACCOUNTING'));
        target=B;
        t.show(B);
        t.emit('yt-page-data-updated');
        await t.flush();
        assert.equal(t.h.injections.length,1);
        assert.ok(t.diagnostics.some(row=>row[3]==='NATIVE_SETTLEMENT_PENDING'));
        finish();
        await t.flush();
        assert.equal(t.h.injections.length,2);
        assert.equal(t.h.requests.length,1);
    });
    test('D10-A1-R Worker restart does not turn a lost CLAIM into proof',async()=>{
        const {t}=await retirementRace({first:true,delivery:'disconnect'});
        const generation=t.messages('D_SOURCE_ADMITTED')[0].generation;
        const restarted=await setup(retirementShell,{existingDB:t.db,editContent:p=>p.kind==='D_DATA'?null:p});
        const port=restarted.pairs[0];
        port.client.postMessage({kind:'D_ACCOUNT',generation,mode:'replay',action:'NO_EMISSION',
            operation:generation+':READ:1',requestId:893});
        await restarted.flush();
        assert.equal(port.replies.find(p=>p.requestId===893)?.status,'UNKNOWN_DENY');
        assert.equal(restarted.h.requests.length,0);
        assert.equal(t.h.injections.length,1);
    });
}
