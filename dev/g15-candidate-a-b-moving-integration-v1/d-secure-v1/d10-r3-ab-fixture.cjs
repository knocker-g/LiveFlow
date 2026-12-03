'use strict';

const assert=require('node:assert/strict');
const {scene}=require('./d10-b0-fixture.cjs');
const {crossTarget}=require('./d10-r-discrimination-fixture.cjs');
const {successor}=require('./d10-r2-h2-fixture.cjs');
const {setup}=require('./d10-a1-test.cjs');

function observeConsumer(content){
    const anchor="        function consume(kind, proof) {\n            if (blocked()) return false;";
    assert.equal(content.split(anchor).length,2);
    const drain="    function drain(entry = 'BRIDGE_DRAIN') {";
    const publish='            origins.deliver(() => {';
    const consume="if (!retirement.consume('temporal', proof)) throw Error('RETIREMENT_TEMPORAL');";
    for(const point of [drain,publish,consume])assert.equal(content.split(point).length,2);
    return content.replace(anchor,()=>`        function consume(kind, proof) {
            if(kind==='temporal')globalThis.r3ObserveTemporal?.(busy,delivering,notifyingTemporal,notifyingTransition,
                temporalProofs.get(proof)?.state,new Error().stack);
            if (blocked()) return false;`)
        .replace(drain,drain+"\n        if(entry==='BRIDGE_DRAIN')globalThis.r3ObserveRuntime?.(ownerPort?.isProofDelivering(),hooks?.content.isProofDelivering(),new Error().stack);")
        .replace(publish,publish+"\n                globalThis.r3ObserveDelivery?.(origins.isDelivering());")
        .replace(consume,"const retiredTemporal=retirement.consume('temporal', proof);\n"+
            "                        globalThis.r3ObserveConsumption?.(proof,retiredTemporal,receipt.event.disposition);\n"+
            "                        if (!retiredTemporal) throw Error('RETIREMENT_TEMPORAL');");
}

async function seekConflict(shell,{resize=false}={}){
    const temporal=[];
    const runtimes=[];
    const consumed=new Set(), dispositions={};
    let duplicates=0, rejected=0;
    let deliveries=0;
    const t=await scene(shell,{configure(_h,realm){
        realm.r3ObserveTemporal=(busy,delivery,notifyingTemporal,notifyingTransition,state,stack)=>
            temporal.push({busy,delivery,notifyingTemporal,notifyingTransition,state,
                createRuntime:stack.includes('createRuntime'),drain:stack.includes('drain')});
        realm.r3ObserveRuntime=(producer,content,stack)=>{
            if(stack.includes('createRuntime'))runtimes.push({producer,content});
        };
        realm.r3ObserveDelivery=delivering=>{if(delivering)deliveries++;};
        realm.r3ObserveConsumption=(proof,accepted,disposition)=>{
            if(consumed.has(proof))duplicates++;
            consumed.add(proof);
            if(!accepted)rejected++;
            if(['TEMPORAL_REPLACED','FILTERED'].includes(disposition))
                dispositions[disposition]=(dispositions[disposition]??0)+1;
        };
    }});
    const animations=()=>t.launches.filter(name=>name==='liveflow-danmaku').length;
    await t.answer(0,[0,500,90000]);
    t.snap('before-seek');
    assert.equal(animations(),1);
    assert.ok(t.reports.at(-1).pending>0);
    t.video.seeking=true;await t.tick(100,'seeking');
    t.video.seeking=false;t.video.position=15;await t.tick(200,'seeked');
    const first=t.h.requests.findIndex(row=>Object.hasOwn(JSON.parse(row.init.body),'currentPlayerState'));
    assert.notEqual(first,-1);
    if(resize){
        const rect=t.realm.Element.prototype.getBoundingClientRect;
        t.realm.Element.prototype.getBoundingClientRect=function(){
            const value=rect.call(this);
            return this===t.h.r.player?{...value,width:value.width-10}:value;
        };
        t.emit('resize');await t.flush();
    }
    const before=temporal.length;
    // The valid cross-window response contains both a before-start message and
    // current messages. The actual Temporal selector emits the disposal proof.
    await t.answer(first,[1000,15000,15500,90000]);
    t.snap('after-first-seek');
    const s=t.reports.at(-1);
    assert.equal(animations(),2);
    t.video.seeking=true;await t.tick(350,'seeking');
    t.video.seeking=false;t.video.position=27;await t.tick(450,'seeked');
    await t.tick(1500,'timeupdate');
    const second=t.h.requests.findIndex((row,index)=>index>first&&Object.hasOwn(JSON.parse(row.init.body),'currentPlayerState'));
    assert.notEqual(second,-1);
    await t.answer(second,[15000,27000,27500]);
    t.snap('after-second-seek');
    assert.equal(animations(),3);
    assert.equal(t.reports.at(-1).seekEpoch,2);
    assert.equal(rejected,0);
    assert.equal(duplicates,0);
    assert.ok(dispositions.TEMPORAL_REPLACED>0&&dispositions.FILTERED>0);
    return {oldFuture:true,firstReanchor:first>=0,runtimes,deliveries,animations:animations(),temporalBeforeResponse:before,
        temporalAfterResponse:temporal.slice(before),phase:s.phase,secondReanchor:true,
        proofConsumption:{unique:consumed.size,rejected,duplicates,dispositions},
        faults:t.diagnostics.filter(row=>row[1].endsWith('_FIRST_FAULT')).map(row=>row[3])};
}

async function recovery(before,shell){
    const red=await successor(before,'previous');
    assert.equal(red.read,1);
    assert.equal(red.animations,1);
    const positive={
        replayToReplay:await crossTarget(shell,'lag',true,null,{fromReplay:true,toReplay:true}),
        replayToLive:await crossTarget(shell,'lag',true,null,{fromReplay:true,toReplay:false}),
        liveToReplay:await crossTarget(shell,'lag',true),
        liveToLive:await crossTarget(shell,'lagLive',true),
        direct:await successor(shell,'current')
    };
    for(const name of ['replayToReplay','replayToLive','liveToReplay','liveToLive']){
        const {data,main,read,animation}=positive[name];
        assert.deepEqual({data,main,read,animation},{data:3,main:3,read:2,animation:2});
    }
    const negative={};
    for(const name of ['predecessorModeMismatch','nonRevoked','wrongTarget','cancelled','foreignPort','foreignDocument','replacementWorker',
        'generic','missingReady','foreignParent']){
        negative[name]=await crossTarget(shell,'lag',true,name,{fromReplay:true,toReplay:true});
    }
    negative.unrelated=await successor(shell,'other');
    negative.unadmitted=await unadmitted(shell);
    negative.staleNavigation=await crossTarget(shell,'lag',true,'staleNavigation',{fromReplay:true,toReplay:true});
    const transition=require('./d10-c2-c3-fixture.cjs');
    return {red,positive,negative,sameId:await transition.positive(shell),spaABA:await transition.spa(shell)};
}

async function unadmitted(shell){
    const t=await setup(shell,{editContent:packet=>packet.kind==='D_SOURCE_ADMITTED'?null:packet});
    assert.equal(t.h.requests.length,0);
    const initial=t.messages('D_DATA')[0];
    assert.ok(t.pairs[0].replies.some(row=>row.replayReady===true));
    t.h.advanceClock(200);await t.flush();
    const operationId='e'.repeat(32);
    t.pairs[0].client.postMessage({kind:'D_DATA',targetId:'BBBBBBBBBBB',
        operationId,sourceId:operationId,predecessorId:initial.operationId});
    await t.flush();
    const result=t.pairs[0].replies.find(row=>row.kind==='D_RESULT'&&row.operationId===operationId);
    assert.ok(result);
    assert.equal(result.disposition,undefined);
    assert.notEqual(result.replayReady,true);
    assert.equal(t.h.requests.length,0);
    return {main:t.h.injections.length,successorRead:0};
}

module.exports={observeConsumer,seekConflict,recovery};
