'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const previous=path.resolve(__dirname,'../d10-r8-s-b-candidate');
const file=path.join(previous,'g0-runner.cjs');
const source=fs.readFileSync(file,'utf8').replaceAll('\r\n','\n').split('\nasync function liveSubsequentNavigation')[0];
const {driver,candidate:stopped,counts,readStage}=new Function('module','require','__dirname','process',
    source+'\nreturn {driver,candidate,counts,readStage};')(module,createRequire(file),previous,{argv:['--candidate']});
const overlay=require('./c2-source.cjs');
const c2={...stopped,contentCode:overlay.compose('content'),workerCode:overlay.compose('worker')};
const {setup}=driver.req('./d10-a1-test.cjs');
async function run(selected,mode){
    let arm=false,waitOpen,request,closure,denied,heldReply;
    let replay=mode!=='live',sourceTarget='target';
    const fixture=driver.fixture(true,selected);
    const configure={
        editContent(packet){
            if(arm&&packet.kind==='D_ACCOUNT'&&packet.action==='BEGIN'&&!request)request=packet;
            if(request&&packet.operation===request.operation&&packet.action==='NO_EMISSION'){
                closure=packet;
            }
            return packet;
        },
        editWorker(packet){
            if(packet.kind!=='D_ACCOUNT_RESULT')return packet;
            if(closure&&mode==='lostClosureAck'&&packet.requestId===closure.requestId){
                heldReply=packet.status;return null;
            }
            if(request&&mode==='lostBeginAck'&&packet.requestId===request.requestId){
                heldReply=packet.status;return null;
            }
            if(request&&packet.requestId===request.requestId)denied=packet.status;
            return packet;
        }
    };
    const t=mode==='live'
        ?await setup(fixture,{...configure,mode:()=>replay,source:()=>sourceTarget,closedChat:true})
        :await driver.scene(fixture,configure);
    async function tick(at,event){
        t.h.advanceClock(at);
        if(event)t.emit(event);
        await t.flush();
    }
    await driver.settle(t,()=>t.h.requests.length===1);
    assert.equal(t.h.requests.length,1);
    if(mode==='live'){await t.h.answer(0,t.h.livePayload('fixture-next'));await t.flush();}
    else await driver.aligned(t,{delay:1000});
    await tick(120);
    const port=t.pairs[0],db=t.db,open=db.open;
    let held=false;
    db.open=function(...args){
        const result=open.apply(this,args);
        const hold=request&&!held&&mode!=='lostBeginAck';
        if(hold){
            held=true;
            const setter=Object.getOwnPropertyDescriptor(result,'onsuccess').set;
            Object.defineProperty(result,'onsuccess',{configurable:true,set(callback){
                setter.call(result,()=>{waitOpen=callback;});
            }});
        }
        return result;
    };
    arm=true;
    await tick(2300,'playing');
    await driver.settle(t,()=>mode==='lostBeginAck'?heldReply==='COMMITTED':typeof waitOpen==='function');
    const before=readStage(t);
    assert.equal(before.stage,mode==='lostBeginAck'?'DISPATCHING':'RESERVED');
    const oldKey=db.rows.get('@global').active;
    if(mode==='live'){replay=true;sourceTarget='BBBBBBBBBBB';t.show(sourceTarget);t.emit('yt-navigate-start');t.emit('yt-page-data-updated');t.emit('yt-navigate-finish');}
    else t.go();
    await tick(2400,'playing');
    await driver.settle(t,()=>port.sent.some(p=>p.kind==='D_SOURCE_REVOKED'));
    assert.ok(port.sent.some(p=>p.kind==='D_SOURCE_REVOKED'));
    db.open=open;
    waitOpen?.();
    if(mode==='lostBeginAck'){
        await t.flush();port.client.disconnect();
    }
    if(mode==='lostClosureAck'){
        await driver.settle(t,()=>heldReply==='COMMITTED');
        assert.equal(heldReply,'COMMITTED');
        port.client.disconnect();
    }
    await tick(3000,'playing');
    const end=counts(t),old=db.rows.get(oldKey);
    const reasons=t.diagnostics.map(r=>r[3]).filter(x=>['FULL_L1_RECEIPT','C2_PROOF_CONSUMED','BEGIN_RESULT_UNKNOWN',
        'READ_ACCOUNTING_UNKNOWN','C2_CLOSURE_UNCONFIRMED','C2_SLOT_CLOSED'].includes(x));
    const result={before,counts:end,oldStage:old?.stage,oldClassification:old?.classification,
        activeOld:db.rows.get('@global').active===oldKey,beginResponse:denied??'NOT_DELIVERED',
        withheldStatus:heldReply??null,closureRequests:port.sent.filter(p=>p.operation===request.operation&&p.action==='NO_EMISSION').length,
        reasons:[...new Set(reasons)]};
    if(mode==='lostBeginAck'){
        assert.equal(result.closureRequests,0);assert.ok(result.activeOld);
        assert.equal(result.counts.fetch,1);assert.ok(!reasons.includes('C2_PROOF_CONSUMED'));
    }
    if(mode==='lostClosureAck'){
        assert.equal(result.oldStage,'CLOSED');assert.equal(result.closureRequests,1);
        assert.ok(!reasons.includes('C2_PROOF_CONSUMED'));assert.equal(result.counts.data,1);
    }
    return result;
}
(async()=>{
    const mode=process.argv[2];
    assert.ok(['lostClosureAck','lostBeginAck','live'].includes(mode));
    const candidate=await run(c2,mode);
    const results={mode,candidate};
    if(mode==='live'){
        results.stoppedR8S=await run(stopped,mode);
        const r7={...stopped,contentCode:require('../d10-r8-s-b-candidate/candidate-source.cjs').base('content'),
            workerCode:require('../d10-r8-s-b-candidate/candidate-source.cjs').base('worker')};
        // The preserved v2 vs v3 aperture is provided independently for this baseline.
        const hostSource=source.replace("const r8=process.argv.includes('--candidate');","const r8=false;");
        const baseline=new Function('module','require','__dirname','process',
            hostSource+'\nreturn {driver};')(module,createRequire(file),previous,{argv:[]});
        const candidateDriverFixture=driver.fixture;
        driver.fixture=baseline.driver.fixture;
        try {results.baseline=await run(r7,mode);} finally {driver.fixture=candidateDriverFixture;}
    }
    fs.writeFileSync(path.join(__dirname,mode+'-confirmed.json'),JSON.stringify(results,null,2)+'\n',{flag:'wx'});
    console.log(JSON.stringify(results));
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
