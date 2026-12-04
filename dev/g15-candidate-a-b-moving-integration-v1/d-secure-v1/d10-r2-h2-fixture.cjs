'use strict';

const assert=require('node:assert/strict');
const {setup,payload}=require('./d10-a1-test.cjs');
const {crossTarget,replacement,alignment,seekAccounting}=require('./d10-r-discrimination-fixture.cjs');
const {independentSeeks}=require('./d10-r2-fixture.cjs');

async function successor(shell,kind){
    const a='target',b='BBBBBBBBBBB',c='CCCCCCCCCCC';
    let extracted=a,following=false;
    const t=await setup(shell,{source:()=>extracted,closedChat:true,editWorker(packet){
        if(!following||packet.kind!=='D_RESULT'||packet.result?.status!=='OK')return packet;
        if(kind==='missingProof'){const {replayReady,...rest}=packet;return rest;}
        if(kind==='schema')return {...packet,result:{...packet.result,mode:{invalid:true}}};
        if(kind==='route')return {...packet,route:{...packet.route,tabId:99}};
        if(kind==='keys')return {...packet,ignored:true};
        if(kind==='packetTarget')return {...packet,result:{...packet.result,targetId:c}};
        if(kind==='disposition')return {...packet,disposition:'INVALID'};
        return packet;
    }});
    await t.h.answer(0,payload('archive-a-continuation',[0,500]));
    await t.flush();
    assert.equal(t.h.requests.length,1);
    following=true;
    extracted=kind==='previous'?a:kind==='other'?c:b;
    t.emit('yt-navigate-start');t.show(b);t.emit('yt-page-data-updated');t.emit('yt-navigate-finish');
    t.h.advanceClock(1100);await t.flush();
    assert.equal(t.h.injections.length,2,kind);
    const accepted=kind==='current';
    assert.equal(t.h.requests.length,accepted?2:1,kind);
    if(accepted){await t.h.answer(1,payload('archive-b-continuation',[0,500]));await t.flush();}
    t.emit('yt-page-data-updated');await t.flush();
    assert.equal(t.h.injections.length,2,kind);
    const read=t.h.requests.length,data=t.messages('D_DATA').length,
        animations=t.launches.filter(n=>n==='liveflow-danmaku').length,
        admitted=t.messages('D_SOURCE_ADMITTED').map(p=>p.mode);
    assert.equal(animations,accepted?2:1);
    assert.equal(admitted.length,accepted?2:1);
    assert.ok(t.diagnostics.some(row=>row[3]==='RETIREMENT_COMPLETED'));
    return {data,main:t.h.injections.length,read,animations,admitted};
}

const cases={
    current:[s=>successor(s,'current'),['H2_CURRENT','H2_CURRENT_REPLAY','H2_REPLAY_PROOF_SENT','H2_RECEIPT_QUALIFIED']],
    previous:[s=>successor(s,'previous'),['H2_PREVIOUS_RETIRED','H2_TARGET_MISMATCH','H2_REPLAY_PROOF_ABSENT','H2_RECEIPT_REJECTED']],
    other:[s=>successor(s,'other'),['H2_OTHER','H2_TARGET_MISMATCH','H2_RECEIPT_REJECTED']],
    missingProof:[s=>successor(s,'missingProof'),['H2_REPLAY_PROOF_ABSENT','H2_RECEIPT_REJECTED']],
    schema:[s=>successor(s,'schema'),['RESULT_SCHEMA_INVALID']],
    route:[s=>successor(s,'route'),['RESULT_ROUTE_MISMATCH']],
    keys:[s=>successor(s,'keys'),['H2_KEYS_INVALID']],
    packetTarget:[s=>successor(s,'packetTarget'),['H2_TARGET_MISMATCH']],
    disposition:[s=>successor(s,'disposition'),['H2_DISPOSITION_INVALID']],
    validDisposition:[s=>crossTarget(s,'lag',true),['H2_DISPOSITION_VALID','H2_RECOVERED_REPLAY']],
    live:[s=>crossTarget(s,'waitLive',true),['H2_CURRENT_LIVE','H2_NO_REPLAY_PROOF_SENT','H2_RECEIPT_QUALIFIED']],
    seek:[s=>alignment(s,'aligned'),['H2_SEEK_STARTED','H2_SEEK_COMPLETED','H2_INTENT_QUEUED','H2_REANCHOR_SELECTED',
        'H2_AUTHORITY_CONSUMED','H2_CLAIM_COMMITTED','BEGIN_COMMITTED','H2_INVOCATION_CONFIRMED',
        'H2_HEADERS_RECEIVED','H2_LOCAL_SETTLED','H2_ALIGNMENT_CURRENT','H2_MOVING_HANDOFF']],
    noAuthority:[s=>replacement(s,'alias',{previous:false}),['H2_CANDIDATE_ALIAS','H2_NO_AUTHORITY','REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE']],
    consumed:[s=>replacement(s,'consumed'),['H2_CANDIDATE_CONSUMED','H2_AUTHORITY_ELIGIBLE']],
    empty:[s=>alignment(s,'empty'),['H2_ALIGNMENT_EMPTY','REPLAY_ALIGNMENT_INVALID']],
    before:[s=>alignment(s,'before'),['H2_ALIGNMENT_BEFORE','REPLAY_ALIGNMENT_INVALID']],
    invalid:[s=>alignment(s,'invalid'),['REPLAY_RESPONSE_INVALID']],
    noDebit:[s=>seekAccounting(s,'noDebit'),['NO_DEBIT','H2_ALIGNMENT_CURRENT']],
    unknown:[s=>seekAccounting(s,'unknown'),['POST_BEGIN_UNKNOWN','H2_REANCHOR_SELECTED']],
    noEmission:[s=>seekAccounting(s,'begin'),['H2_NO_EMISSION_PROVEN','H2_ALIGNMENT_CURRENT']],
    readback:[s=>seekAccounting(s,'validBody',{dropSettle:true}),['H2_RECEIPT_READBACK','H2_LOCAL_SETTLED','H2_ALIGNMENT_CURRENT']],
    repeated:[independentSeeks,['H2_INTENT_QUEUED','H2_INTENT_REPLACED','H2_MOVING_HANDOFF']]
};

function observe(shell,{fails=false,stagePrefix='H2_'}={}){
    const logs=[],runs=[],messages=[];
    let exceptions=0;
    const wrapped=async options=>{
        const run=await shell({...options,configure(env){
            options.configure?.(env);
            const connect=env.h.api.runtime.connect;
            env.h.api.runtime.connect=config=>{
                const port=connect(config),post=port.postMessage;
                port.postMessage=packet=>{
                    messages.push(['OUT',packet.kind,packet.action??null,Object.keys(packet).sort()]);
                    return post(packet);
                };
                port.onMessage.addListener(packet=>{
                    messages.push(['IN',packet.kind,null,Object.keys(packet).sort()]);
                });
                return port;
            };
        },consoleFor(actor){
            const sink=options.consoleFor?.(actor);
            return Object.fromEntries(['log','info','warn','error'].map(level=>[level,(...entry)=>{
                if(entry[0]==='LF_D1')logs.push(entry);
                sink?.[level]?.(...entry);
                if(fails&&entry[2]?.startsWith(stagePrefix)){
                    exceptions++;
                    throw Error('Synthetic console observer failure');
                }
            }]));
        }});
        runs.push(run);
        return run;
    };
    function effects(){
        return {messages,runs:runs.map(run=>({
            extracts:run.h.injections.length,requests:run.h.requests.map(({url,init})=>[url,init.method,init.credentials]),
            animation:run.launches.filter(name=>name==='liveflow-danmaku').length,publications:run.publications.length,
            accounting:run.accountingRows().map(row=>[row.kind,row.stage,row.classification,row.result])
        }))};
    }
    return {wrapped,logs,effects,exceptions:()=>exceptions};
}

async function verify(baseline,diagnostic,vocabulary){
    const results={};
    const [stages,reasons]=vocabulary;
    for(const [name,[run,expected]] of Object.entries(cases)){
        const before=observe(baseline),after=observe(diagnostic);
        const original=await run(before.wrapped),observed=await run(after.wrapped);
        assert.deepEqual(observed,original,name);
        assert.deepEqual(after.effects(),before.effects(),name);
        const faults=logs=>logs.filter(row=>row[2].endsWith('_FIRST_FAULT')).map(row=>row.slice(1,5));
        assert.deepEqual(faults(after.logs),faults(before.logs),name);
        for(const [label,actor,stage,result,reason,ordinal,relation,...tail] of after.logs){
            assert.equal(label,'LF_D1');
            assert.ok(['CONTENT','WORKER'].includes(actor));
            assert.ok(stages.has(stage),stage);
            assert.ok(['STARTED','PASS','WAIT_EXPECTED','DENIED_POLICY','ERROR_UNEXPECTED','UNKNOWN'].includes(result));
            assert.ok(reasons.has(reason),reason);
            assert.ok(ordinal==='UNKNOWN'||Number.isSafeInteger(ordinal)&&ordinal>0);
            assert.equal(relation,'CROSS_CONTEXT_UNKNOWN');
            assert.equal(tail.length,0);
        }
        const h2=after.logs.filter(row=>row[2].startsWith('H2_'));
        for(const reason of expected)
            assert.ok(h2.some(row=>row[4]===reason),name+' missing '+reason);
        if(name==='repeated'){
            const starts=h2.filter(row=>row[4]==='H2_SEEK_STARTED');
            const completions=h2.filter(row=>row[4]==='H2_SEEK_COMPLETED');
            assert.equal(starts.length,2);
            assert.equal(completions.length,2);
            assert.equal(new Set(starts.map(row=>row[5])).size,2);
            assert.deepEqual(starts.map(row=>row[5]),completions.map(row=>row[5]));
        }
        if(name==='current'){
            const direct=h2.find(row=>row[4]==='H2_REPLAY_PROOF_SENT');
            assert.ok(after.logs.some(row=>row[1]==='WORKER'&&row[4]==='RESULT_SENT'&&row[5]===direct[5]));
        }
        results[name]={result:observed,reasons:[...new Set(h2.map(row=>row[4]))].sort()};
    }
    const reference=observe(diagnostic),throwing=observe(diagnostic,{fails:true});
    assert.deepEqual(await cases.seek[0](throwing.wrapped),await cases.seek[0](reference.wrapped));
    assert.deepEqual(throwing.effects(),reference.effects());
    assert.ok(throwing.exceptions()>0);
    return {results,reporterFailure:'PASS',privacy:'PASS'};
}

module.exports={verify,successor,observe};
