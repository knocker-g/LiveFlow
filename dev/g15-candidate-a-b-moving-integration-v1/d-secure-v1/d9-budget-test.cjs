'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Module=require('node:module');
const {fixtureIDB}=require('./accounting-idb-fixture.cjs');
const {recoverySource,combinedSource}=require('./d9-recovery-fixture.cjs');
const file=path.join(__dirname,'persistent-store.cjs');
const mod=new Module(file,module);
mod.filename=file;mod.paths=module.paths;
mod._compile(recoverySource(fs.readFileSync(file,'utf8')),file);
const {createPersistentStore}=mod.exports;
const combined=new Module(file,module);
combined.filename=file;combined.paths=module.paths;
combined._compile(combinedSource(fs.readFileSync(file,'utf8')),file);
const route=tabId=>({tabId,frameId:0,documentId:String(tabId).repeat(32)});
const id=i=>i.toString(16).padStart(32,'0');
const scope=(i,leg)=>'fixture-epoch-'+i+'-'+leg+'-live';
const same=(a,b)=>a.route.tabId===b.route.tabId&&a.route.documentId===b.route.documentId&&
    a.route.frameId===b.route.frameId&&a.source===b.source;
function harness(cadence,factory=createPersistentStore){
    const indexedDB=fixtureIDB(), progress=new WeakMap(), current=new WeakMap();
    let time=0;
    function setup(incarnation){
        return factory({indexedDB,now:()=>time,incarnation,fixtureCadence:cadence,
            fixtureProgress(w,v){const p=progress.get(w);return !!p&&same(p,v)&&p.parent===v.parent;},
            fixtureCurrent(w,v){const p=current.get(w);return !!p&&same(p,v)&&p.operationId===v.operationId;}});
    }
    return {setup,advance:value=>{time=value;},witness(fields,kind=progress){
        const w=Object.freeze({});kind.set(w,fields);return w;
    },current};
}
async function failure(store,tab,i,leg='A'){
    const fields={route:route(tab),operationId:id(i),source:scope(tab,leg)};
    assert.equal(await store.data(fields),'COMMITTED');
    assert.equal(await store.noteFailure({...fields,outcome:'WAIT_SOURCE'}),'COMMITTED');
    return fields;
}
function recovery(h,from,next){
    const request={route:from.route,source:from.source,parent:from.operationId,operationId:id(next)};
    return {...request,witness:h.witness(request)};
}
async function compare(cadence){
    const h=harness(cadence), a=h.setup('worker-A'), sameWorker=h.setup('worker-A');
    const f=await failure(a,1,1), other=await failure(a,2,2);
    assert.equal(await a.bound(f.route,f.operationId).claim({key:'fixture-read'}),'UNKNOWN_DENY');
    assert.equal(await a.qualify({...f,witness:h.witness(f,h.current)}),'DENIED','failed DATA cannot be qualified');
    const ra=recovery(h,f,3), rb=recovery(h,other,4);
    assert.equal(await a.reserveRecovery({...ra,witness:{}}),'DENIED','events/time are no witness');
    assert.equal(await a.reserveRecovery({...ra,route:route(2)}),'DENIED','wrong route');
    assert.equal(await a.reserveRecovery({...ra,operationId:ra.parent}),'DENIED','same operation');
    assert.deepEqual(await Promise.all([a.reserveRecovery(ra),sameWorker.reserveRecovery(rb)]),['COMMITTED','BUSY']);
    assert.equal(await sameWorker.reserveRecovery(recovery(h,f,5)),'DENIED','different port cannot repeat source');
    const b=h.setup('worker-B');
    assert.equal(await b.reserveRecovery(rb),'BUSY','restart cannot release extraction with unknown settlement');
    assert.equal(await b.finishRecovery(ra),'UNKNOWN_DENY','new Worker cannot certify old settlement');
    assert.equal(await a.finishRecovery(ra),'COMMITTED','original Worker proves local extraction ended');
    assert.equal(await b.reserveRecovery(rb),cadence?'CADENCE':'COMMITTED','restart cannot accelerate cadence');
    if(cadence){h.advance(cadence);assert.equal(await b.reserveRecovery(rb),'COMMITTED');}
    assert.equal(await b.finishRecovery(rb),'COMMITTED');
    assert.equal(await a.noteFailure({...ra,outcome:'WAIT_SOURCE'}),'DENIED','no recovery chain');
    assert.equal(await b.bound(rb.route,rb.operationId).claim({key:'fixture-read'}),'UNKNOWN_DENY');
    assert.equal(await b.qualify({...rb,witness:h.witness(rb,h.current)}),'COMMITTED');
    const read=b.bound(rb.route,rb.operationId);
    assert.equal(await read.claim({key:'fixture-read'}),'COMMITTED');
    assert.equal(await read.beforeDispatch({key:'fixture-read'}),'COMMITTED');
    assert.equal(await read.unknown('fixture-read'),'UNKNOWN_DENY');
    const after=h.setup('worker-C').bound(rb.route,rb.operationId);
    assert.equal(await after.classify('fixture-read'),'EMISSION_UNKNOWN');
    assert.equal(await after.beforeDispatch({key:'fixture-read'}),'ALREADY_SPENT');
    assert.equal(await after.claim({key:'next-fixture-read'}),'NO_DEBIT');
    return {cadence,sameOperationDenied:true,crossTabSerialized:true,restartRetainsState:true,failedReadDenied:true,unknownNotReplayed:true};
}
async function compareCombined(cadence){
    const h=harness(cadence,combined.exports.createPersistentStore);
    const first=h.setup('worker-A'),later=h.setup('worker-B');
    const original={route:route(1),operationId:id(1),source:scope(1,'A')};
    assert.equal(await first.data(original),'COMMITTED');
    for(const reason of ['VALIDATED_TARGET_MISMATCH','POLICY_DENIED','TRANSPORT_UNKNOWN','INVALID_MODE','EXTRACTION_EXCEPTION'])
        assert.equal(await first.noteFailure({...original,outcome:reason}),'DENIED');
    assert.equal(await first.noteFailure({...original,outcome:'WAIT_SOURCE'}),'COMMITTED');
    const next=recovery(h,original,2);
    const other={route:route(2),operationId:id(3),source:scope(2,'B')};
    assert.equal(await later.data(other),'BUSY','initial slot must be shared across ports and Workers');
    assert.equal(await first.reserveRecovery(next),'BUSY');
    assert.equal(await later.finishRecovery(original),'UNKNOWN_DENY');
    assert.equal(await first.finishRecovery(original),'COMMITTED');
    if(cadence)h.advance(cadence);
    assert.equal(await first.reserveRecovery(next),'COMMITTED');
    assert.equal(await first.data(other),'BUSY','recovery occupies the same slot as fresh DATA');
    assert.equal(await later.data(other),'BUSY','restart cannot erase active recovery');
    assert.equal(await first.finishRecovery(next),'COMMITTED');
    assert.equal(await first.noteFailure({...next,outcome:'WAIT_SOURCE'}),'DENIED','no next link');
    assert.equal(await first.data(original),'ALREADY_SPENT');
    assert.equal(await later.data(other),cadence?'CADENCE':'COMMITTED',
        'ordinary generation can acquire next, subject to reconstructed cadence');
    if(cadence){h.advance(cadence*2);assert.equal(await later.data(other),'COMMITTED');}
    assert.equal(await later.finishRecovery(other),'COMMITTED');
    for(let i=4;i<=15;i++){
        if(cadence)h.advance(cadence*(i-1));
        const generation={route:route(2),operationId:id(i),source:scope(2,'normal-'+i)};
        assert.equal(await later.data(generation),'COMMITTED','no lifetime cap on normal generations');
        assert.equal(await later.finishRecovery(generation),'COMMITTED');
    }
    return {combined:true,cadence,ordinaryAndRecoveryShareSlot:true,restartRetainsState:true,
        negativeOutcomeNoProbe:true,noRecoveryChain:true,noNormalLifetimeCap:true};
}
(async()=>{
    for(const value of [0,100]){
        console.log(JSON.stringify(await compare(value)));
        console.log(JSON.stringify(await compareCombined(value)));
    }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
