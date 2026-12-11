'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createRequire}=require('node:module');
const tmp=path.dirname(__dirname);
const previous=path.join(tmp,'d10-r8-s-b-candidate');
const text=fs.readFileSync(path.join(previous,'g0-runner.cjs'),'utf8').replaceAll('\r\n','\n');
async function check(r8){
    const binding=new Function('module','require','__dirname','process',
        text.split('\nasync function liveSubsequentNavigation')[0]+'\nreturn {driver,candidate,counts,readStage};')(
        module,createRequire(path.join(previous,"g0-runner.cjs")),previous,{argv:r8?['--candidate']:[]});
        const {driver,counts,readStage}=binding;
    const overlay=require('./c2-source.cjs');
    const candidate=r8?{...binding.candidate,contentCode:overlay.compose('content'),workerCode:overlay.compose('worker')}:binding.candidate;
    let arm=false,resumeOpen,request;
    const t=await driver.scene(driver.fixture(true,candidate),{
        editContent(packet){
            if(arm&&packet.kind==='D_ACCOUNT'&&packet.action==='BEGIN'&&!request){
                request=packet;
            }
            return packet;
        }
    });
    await driver.aligned(t,{delay:1000});
    await t.tick(120);
    const port=t.pairs[0];
    const db=t.db;
    const open=db.open;
    db.open=function(...args){
        const result=open.apply(this,args);
        if(request&&!resumeOpen){
            const setter=Object.getOwnPropertyDescriptor(result,'onsuccess').set;
            Object.defineProperty(result,'onsuccess',{configurable:true,set(callback){
                setter.call(result,()=>{resumeOpen=callback;});
            }});
        }
        return result;
    };
    arm=true;
    await t.tick(2300,'playing');
    await driver.settle(t,()=>typeof resumeOpen==='function');
    assert.equal(typeof resumeOpen,'function');
    assert.equal(readStage(t).stage,'RESERVED');
    const initial=counts(t);
    const heldKey=db.rows.get('@global').active;
    const at=t.diagnostics.length;
    t.go();
    await t.tick(2400,'playing');
    await driver.settle(t,()=>port.sent.some(p=>p.kind==='D_SOURCE_REVOKED'));
    const revoked=port.sent.some(p=>p.kind==='D_SOURCE_REVOKED');
    assert.ok(revoked,'exact incumbent revoke must be emitted while Worker BEGIN is queued');
    await t.flush();
    db.open=open;
    const beforeRelease=readStage(t);
    resumeOpen();
    await driver.settle(t,()=>port.replies.some(p=>p.kind==='D_ACCOUNT_RESULT'&&p.requestId===request.requestId));
    await t.tick(2600,'playing');
    await driver.settle(t,()=>t.h.requests.length===initial.fetch+1);
    const final=counts(t);
    const lifecycle=t.diagnostics.slice(at).map(row=>row[3]).filter(x=>[
        'FULL_L1_RECEIPT','RETIREMENT_COMPLETED','DATA_SENT','DATA_COMMITTED','DISPATCH_COMMIT_UNKNOWN',
        'C2_BEGIN_SENT','C2_LOCAL_FETCH_EXCLUDED','C2_SLOT_CLOSED','C2_PROOF_CONSUMED','BEGIN_UNCOMMITTED_NO_EMISSION_PROVEN','BEGIN_COMMITTED','BEGIN_RESULT_UNKNOWN','READ_ACCOUNTING_UNKNOWN','WAIT_LOCAL_TRANSPORT','STALE_GENERATION'
    ].includes(x));
    const stage=readStage(t);
    const oldStage=db.rows.get(heldKey)?.stage;
    const oldClassification=db.rows.get(heldKey)?.classification;
    const sameSlot=db.rows.get('@global').active===heldKey;
    if(!r8){
        assert.equal(oldStage,'CLOSED');
        assert.equal(oldClassification,'NO_EMISSION_PROVEN');
        assert.equal(final.fetch,initial.fetch+1);
    }else{
        assert.equal(oldStage,'CLOSED');
        assert.equal(oldClassification,'NO_EMISSION_PROVEN');
        assert.equal(final.fetch,initial.fetch+1);
        assert.equal(final.data,initial.data+1);
        assert.ok(lifecycle.includes('FULL_L1_RECEIPT'));
        assert.ok(lifecycle.includes('C2_PROOF_CONSUMED'));
    }
    await t.answer(initial.fetch,[0,500]);
    t.video.position=0.25;
    await t.tick(3000,'playing');
    const successorStarts=counts(t).anim-final.anim;
    assert.ok(successorStarts>0,JSON.stringify(t.diagnostics.slice(-14).map(r=>r.slice(0,4))));
    const dataRows=[...db.rows.values()].filter(row=>row.kind==='DATA').length;
    return {initial,beforeRelease,final,active:stage,oldStage,oldClassification,sameSlot,dataRows,successorStarts,revoked,lifecycle:[...new Set(lifecycle)],
        beginAck:port.replies.find(p=>p.kind==='D_ACCOUNT_RESULT'&&p.requestId===request.requestId)?.status,
        historicalClosureRequests:port.sent.filter(p=>['NO_EMISSION','EXCLUDED_FETCH','SETTLE','UNKNOWN'].includes(p.action)&&p.operation===request.operation).map(p=>p.action)};
}
(async()=>{
    const baseline=await check(false), candidate=await check(true);
    const result={baseline,candidate};
    console.log(JSON.stringify(result,null,2));
    fs.writeFileSync(path.join(__dirname,'green-final.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
})().catch(error=>{console.error(error.stack);process.exitCode=1;});
