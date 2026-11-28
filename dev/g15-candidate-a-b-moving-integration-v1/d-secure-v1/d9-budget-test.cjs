'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Module=require('node:module');
const {fixtureIDB}=require('./accounting-idb-fixture.cjs');
const {recoverySource}=require('./d9-recovery-fixture.cjs');
const file=path.join(__dirname,'persistent-store.cjs');
const mod=new Module(file,module);
mod.filename=file;mod.paths=module.paths;
mod._compile(recoverySource(fs.readFileSync(file,'utf8')),file);
const {createPersistentStore}=mod.exports;
const route=tabId=>({tabId,frameId:0,documentId:String(tabId).repeat(32)});
const id=i=>i.toString(16).padStart(32,'0');
const scope=(i,leg)=>'fixture-epoch-'+i+'-'+leg+'-live';
const same=(a,b)=>a.route.tabId===b.route.tabId&&a.route.documentId===b.route.documentId&&
    a.route.frameId===b.route.frameId&&a.source===b.source;
function harness(cadence){
    const indexedDB=fixtureIDB(), progress=new WeakMap(), current=new WeakMap();
    let time=0;
    function setup(incarnation){
        return createPersistentStore({indexedDB,now:()=>time,incarnation,fixtureCadence:cadence,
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
(async()=>{
    for(const value of [0,100])console.log(JSON.stringify(await compare(value)));
})().catch(e=>{console.error(e.message);process.exitCode=1;});
