'use strict';

const assert = require('node:assert/strict');
const {observe} = require('./d10-r2-h2-fixture.cjs');
const {run} = require('./d10-r4-d0-fixture.cjs');
const {positive:modeTransition} = require('./d10-c2-c3-fixture.cjs');
const {stages,reasons} = require('./d10-r4-h1-overlay.cjs');

async function verify(reference,disk,adapter,endpoints) {
    const prefix='R4_H1_';
    const comparison={predicates:false};
    // D0 applies the same fixture-only batch witness to both bundles. Wrap
    // the resulting shell, then retain the real results and Port order.
    function observedAdapter(captures,options={}) {
        return {exports(built){
            const observer=observe(adapter.exports(built),{stagePrefix:prefix,...options});
            captures.push(observer);
            return observer.wrapped;
        }};
    }
    const pairedA=[],pairedB=[];
    const before=await run(reference,observedAdapter(pairedA),comparison);
    const after=await run(disk,observedAdapter(pairedB),comparison);
    assert.deepEqual(after,before);
    const effects=rows=>rows.map(row=>row.effects());
    assert.deepEqual(effects(pairedB),effects(pairedA));
    const observeReference=observe(adapter.exports(reference)), observeDiagnostic=observe(adapter.exports(disk));
    assert.deepEqual(await modeTransition(observeDiagnostic.wrapped),await modeTransition(observeReference.wrapped));
    assert.deepEqual(observeDiagnostic.effects(),observeReference.effects());
    for(const group of [...effects(pairedB),observeDiagnostic.effects()]){
        for(const trace of group.runs){
            assert.equal(trace.publications,0);
            for(const [url,method,credentials] of trace.requests){
                assert.ok(endpoints.includes(url));
                assert.equal(method,'POST');
                assert.equal(credentials,'omit');
            }
        }
    }
    const logs=[...pairedB.flatMap(row=>row.logs),...observeDiagnostic.logs].filter(row=>row[2].startsWith(prefix));
    assert.ok(logs.length>0);
    for(const [label,actor,stage,status,reason,ordinal,relation,...rest] of logs){
        assert.equal(label,'LF_D1');
        assert.equal(actor,'CONTENT');
        assert.equal(status,stages[stage.slice(prefix.length)]);
        assert.ok(reasons.includes(reason),reason);
        assert.ok(Number.isSafeInteger(ordinal)&&ordinal>0);
        assert.equal(relation,'CROSS_CONTEXT_UNKNOWN');
        assert.equal(rest.length,0);
    }
    const first=logs.filter(row=>row[2]===prefix+'FIRST_FAILURE');
    const sequences={};
    for(const reason of ['WATCH_ZERO','PLAYER_ZERO','VIDEO_ZERO','PLAYER_MULTIPLE','REFERENCE_VIDEO',
        'ORIGINAL_PORT_CLOSED','NAVIGATION_MISMATCH','REPLAY_TIMEOUT','MODE_TRANSITION']){
        const start=logs.findIndex(row=>row[2]===prefix+'FIRST_FAILURE'&&row[4]===reason);
        assert.ok(start>=0,reason);
        const end=logs.findIndex((row,index)=>index>start&&row[2]===prefix+'FIRST_FAILURE');
        const rows=logs.slice(start,end<0?logs.length:end).filter(row=>row[5]===logs[start][5]);
        const sequence=rows.map(row=>[row[2].slice(prefix.length),row[4]]);
        assert.equal(sequence.filter(([stage])=>stage==='OWNER_TERMINAL').length,1,reason);
        assert.ok(sequence.some(([stage])=>stage==='RETIREMENT_START'),reason);
        if(reason==='REPLAY_TIMEOUT'){
            assert.ok(sequence.some(([stage,value])=>stage==='FULL_L1_DENIED'&&value==='READ_ACCOUNTING_UNKNOWN'));
            assert.ok(!sequence.some(([stage])=>stage==='RETIREMENT_COMPLETE'));
        }else{
            const ordered=['FULL_L1_PASS','LOCAL_TRANSPORT_EXIT','RETIREMENT_COMPLETE'];
            if(!['NAVIGATION_MISMATCH','MODE_TRANSITION'].includes(reason))ordered.push('ATTEMPT_DENIAL');
            let prior=-1;
            for(const stage of ordered){
                const index=sequence.findIndex(([candidate])=>candidate===stage);
                assert.ok(index>prior,reason+' '+stage);
                prior=index;
            }
        }
        sequences[reason]=sequence;
    }
    assert.equal(first.length,Object.keys(sequences).length);
    const normal=[],throwing=[];
    const single={...comparison,watchOnly:true};
    assert.deepEqual(await run(disk,observedAdapter(throwing,{fails:true}),single),
        await run(disk,observedAdapter(normal),single));
    assert.deepEqual(effects(throwing),effects(normal));
    assert.ok(throwing[0].exceptions()>0);
    return {pairedCases:5+Object.keys(after.currentness).length+3,
        orderedFirstFailures:sequences,privacy:true,throwingLogger:true,pairedBehavior:true,stalePublication:0};
}

module.exports={verify};
