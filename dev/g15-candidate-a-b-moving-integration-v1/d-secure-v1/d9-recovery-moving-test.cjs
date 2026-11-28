'use strict';
const assert=require('node:assert/strict');
const {inject}=require('./d5-test.cjs');
const {liveWitness}=require('./d7-test.cjs');
const {createShell}=require('./d9-test.cjs');
const {recoverySource,combinedSource}=require('./d9-recovery-fixture.cjs');
const combined=process.argv.includes('--combined');
const stillWaiting=process.argv.includes('--still-waiting');
const d9r=process.argv.includes('--d9r');
const {createReader}=require(d9r?'./d9r-reader.cjs':combined?'./d9-final-reader.cjs':'./d9-reader.cjs');

function fixtureReader(options) {
    const reader=createReader(options);
    function edit(id,before,after) {
        const key='src/'+id+'.js', source=reader.read(key);
        assert.equal(source.split(before).length,2);
        reader.virtual[key]=source.replace(before,()=>after);
    }
    const store='src/persistent-store.cjs';
    reader.virtual[store]=(combined?combinedSource:recoverySource)(reader.read(store));
    edit('dev-d-reconcile',"if(attempt&&['document'", "if(attempt&&!realm.fixtureRecoveryPermit(identity)&&['document'");
    edit('dev-b-authority','{indexedDB,now,incarnation,report}',
        '{indexedDB,now,incarnation,report,fixtureProgress:workerGlobal.fixtureProgress,fixtureCurrent:workerGlobal.fixtureCurrent}');
    edit('dev-b-authority','(request,trace)=>store.data(request,trace)',
        '(request,trace)=>workerGlobal.fixtureReserve(store,request,trace)');
    // Only the test oracle can recognize hydration and issue either proof.
    edit('dev-b-authority','    reply(result);','    await fixtureReceipt(operationId, result);\n    reply(result);');
    edit('dev-b-authority','function installDataWorker(api,reserve,accountingStore=null,wakeHost=null,report=()=>{})',
        'function installDataWorker(api,reserve,accountingStore=null,wakeHost=null,report=()=>{},fixtureReceipt)');
    edit('dev-b-authority','clear:workerGlobal.clearTimeout.bind(workerGlobal)},report);',
        'clear:workerGlobal.clearTimeout.bind(workerGlobal)},report,workerGlobal.fixtureReceipt);');
    return reader;
}

(async()=>{
    let hydrated=false,parent=null,next=null,store,browserRoute;
    const source='synthetic-source-generation-A-live';
    const progress=Object.freeze({}),qualified=Object.freeze({});
    let delivered=false, progressConsumed=false, scheduledOpportunity=false, attemptResult;
    const sameRoute=(a,b)=>['tabId','frameId','documentId'].every(k=>a[k]===b[k]);
    const t=await createShell({createReader:fixtureReader})({b2:true,measure:true,diagnostics:true,configure({h,realm,worker}){
        inject(h,args=>{
            if(hydrated)liveWitness(args);
            else if(d9r)args.root.data=null;
            else delete args.root.data;
        });
        realm.fixtureRecoveryPermit=identity=>{
            if(!(combined?scheduledOpportunity:hydrated)||!delivered||progressConsumed||identity.targetId!=='target')return false;
            progressConsumed=true;return true;
        };
        worker.fixtureProgress=(proof,binding)=>proof===progress&&(combined?scheduledOpportunity:hydrated)&&progressConsumed&&
            sameRoute(browserRoute,binding.route)&&binding.parent===parent&&binding.source===source;
        worker.fixtureCurrent=(proof,binding)=>proof===qualified&&hydrated&&
            sameRoute(browserRoute,binding.route)&&binding.operationId===next&&binding.source===source;
        worker.fixtureReserve=async(adapter,request)=>{
            store=adapter;
            if(!parent){
                parent=request.operationId;browserRoute=request.route;
                return store.data(request);
            }
            next=request.operationId;
            return store.reserveRecovery({...request,parent,source,witness:progress});
        };
        worker.fixtureReceipt=async(operationId,result)=>{
            const fields={route:browserRoute,operationId,source};
            if(combined)assert.equal(await store.finishRecovery(fields),'COMMITTED');
            if(operationId===parent&&result?.code==='SOURCE_NOT_READY'){
                assert.equal(await store.noteFailure({...fields,outcome:'WAIT_SOURCE'}),'COMMITTED');
                delivered=true;
            }else if(operationId===next&&result?.status==='OK'){
                assert.equal(result.targetId,'target');
                assert.equal(result.mode,'live');
                if(!combined)assert.equal(await store.finishRecovery(fields),'COMMITTED');
                assert.equal(await store.qualify({...fields,witness:qualified}),'COMMITTED');
            }
            if(operationId===next)attemptResult=result?.status;
        };
    }});
    assert.equal(t.h.injections.length,1);assert.equal(t.h.requests.length,0);
    for(const signal of ['yt-page-data-updated','canplay'])t.emit(signal);
    await t.flush();assert.equal(t.h.injections.length,1,'duplicate hint');
    scheduledOpportunity=true;hydrated=!stillWaiting;t.emit('yt-page-data-updated');await t.flush();
    assert.notEqual(parent,next);
    assert.equal(t.h.injections.length,2);
    if(stillWaiting){
        assert.equal(attemptResult,'ERROR');
        assert.equal(t.h.requests.length,0);
        assert.equal(await store.noteFailure({route:browserRoute,operationId:next,source,outcome:'WAIT_SOURCE'}),'DENIED');
        for(const signal of ['yt-page-data-updated','canplay'])t.emit(signal);
        await t.flush();assert.equal(t.h.injections.length,2);
        console.log(JSON.stringify({fixtureOnly:true,combined,DATA:2,READ:0,noRecoveryChain:true}));
        return;
    }
    assert.equal(t.h.requests.length,1);
    await t.h.answer(0,t.h.livePayload('fixture-recovery-next'));await t.flush();
    assert.ok(t.captures[0].devMeta().renderer.devState().activeDanmaku.size>0);
    assert.deepEqual(t.accountingRows().map(r=>r.kind),['DATA','DATA','READ']);
    assert.equal(await store.data({route:browserRoute,operationId:parent}),'ALREADY_SPENT');
    assert.equal(await store.bound(browserRoute,parent).claim({key:'failed-row-read'}),'UNKNOWN_DENY');
    assert.ok(t.client.measurementReceipt());
    t.emit('yt-page-data-updated');await t.flush();assert.equal(t.h.injections.length,2);
    console.log(JSON.stringify({fixtureOnly:true,combined,DATA:2,READ:1,textAnimation:true,oldSpent:true}));
})().catch(e=>{console.error(e.message);process.exitCode=1;});
