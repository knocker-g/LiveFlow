'use strict';

const assert = require('node:assert/strict');
const {observe} = require('./d10-r2-h2-fixture.cjs');
const {discriminate, observeConsumer} = require('./d10-r3-ab-fixture.cjs');
const {vocabulary} = require('./d10-r3-h2b-overlay.cjs');

function instrument(code, conditional) {
    code = observeConsumer(code);
    if (conditional) {
        // Omit only the receiver argument, after the real producer created it.
        const receiver = /onBatch\(messages, scope, handle, pendingOwner, productLease(?:, h2bReport)?\) \{/g;
        assert.equal([...code.matchAll(receiver)].length, 1);
        code = code.replace(receiver, match => match+'\n            if (globalThis.r3ForceMissing?.()) handle = null;');
    }
    return code;
}

async function verify(reference, disk, adapter, endpoints) {
    const cases = {registered:{}, backlog:{backlog:true}, deferred:{backlog:true,deferred:true},
        capacity:{capacity:true}, conditional:{conditional:true}};
    async function run(input, options, fails = false) {
        const shell = adapter.exports({...input,contentCode:instrument(input.contentCode,options.conditional)});
        const observed = observe(shell,{fails,stagePrefix:'H2B_'});
        const result = await discriminate(observed.wrapped,{...options,captureEffects:true});
        return {result, effects:observed.effects(), logs:observed.logs, exceptions:observed.exceptions()};
    }
    const results = {};
    for (const [name, options] of Object.entries(cases)) {
        const before = await run(reference,options), after = await run(disk,options);
        assert.deepEqual(after.result,before.result,name);
        assert.deepEqual(after.effects,before.effects,name);
        for (const trace of after.effects.runs) {
            assert.equal(trace.publications,0);
            assert.equal(trace.extracts,1);
            for (const [url,method,credentials] of trace.requests) {
                assert.ok(endpoints.includes(url));
                assert.equal(method,'POST');
                assert.equal(credentials,'omit');
            }
        }
        const logged = after.logs.filter(row=>row[2].startsWith('H2B_'));
        for (const [tag,actor,stage,status,reason,ordinal,correlation,...rest] of logged) {
            assert.equal(tag,'LF_D1');
            assert.equal(actor,'CONTENT');
            assert.ok(vocabulary[stage.slice(4)]?.split(' ').includes(reason),stage+'/'+reason);
            assert.ok(['PASS','UNKNOWN','DENIED_POLICY','WAIT_EXPECTED'].includes(status));
            assert.ok(Number.isSafeInteger(ordinal)&&ordinal>0);
            assert.equal(correlation,'CROSS_CONTEXT_UNKNOWN');
            assert.equal(rest.length,0);
        }
        assert.equal(new Set(logged.map(row=>row[5])).size,1,name+' Owner-local scope');
        const has = (stage,reason) => logged.some(row=>row[2]==='H2B_'+stage&&row[4]===reason);
        const first = stage => logged.filter(row=>row[2]==='H2B_'+stage).map(row=>row[4]);
        for (const reason of ['HANDLE_PRESENT','REGISTRATION_ACCEPTED','REGISTERED_PATH']) assert.ok(has('HANDOFF',reason),name);
        for (const reason of ['DIAGNOSTIC_AVAILABLE','PRODUCT_AVAILABLE']) assert.ok(has('LEASE',reason),name);
        assert.ok(has('TEMPORAL','MAPPING_VALID'),name);
        assert.ok(has('ASSOCIATION','ASSOCIATION_ACCEPTED'),name);
        assert.deepEqual(first('SCOPE_FIRST_FAULT'),[],name);
        if (name === 'capacity') {
            assert.ok(has('CAPACITY','OCCURRENCE_LIMIT')&&has('ASSOCIATION','SKIPPED_EXHAUSTED'));
            assert.deepEqual(first('PROVENANCE_FIRST_FAULT'),['REGISTRY_OVERFLOW']);
            assert.ok(has('HANDOFF','HANDLE_ABSENT')&&has('HANDOFF','LEGACY_PATH'));
            assert.deepEqual(first('RETIREMENT_REJECTION'),[]);
            assert.ok(!after.result.firstFaults.includes('RETIREMENT_TEMPORAL'));
        } else if (name === 'conditional') {
            assert.ok(has('HANDOFF','HANDLE_ABSENT')&&has('HANDOFF','LEGACY_PATH'));
            assert.deepEqual(first('RETIREMENT_REJECTION'),['PROVENANCE_DELIVERING']);
            assert.deepEqual(first('PROVENANCE_FIRST_FAULT'),['RETIREMENT_REENTRANT']);
            assert.ok(after.result.temporal.some(row=>row.createRuntime&&row.delivering&&row.finality==='FINAL_DELIVERED'));
            const order=['LEGACY_PATH','PROVENANCE_DELIVERING','RETIREMENT_REENTRANT','RETIREMENT_TEMPORAL']
                .map(reason=>after.logs.findIndex(row=>row[4]===reason));
            assert.ok(order.every((position,i)=>position>=0&&(!i||position>order[i-1])),JSON.stringify(order));
        } else {
            assert.ok(!has('HANDOFF','LEGACY_PATH'));
            assert.deepEqual(first('PROVENANCE_FIRST_FAULT'),[]);
            assert.deepEqual(first('RETIREMENT_REJECTION'),[]);
            assert.ok(has('RETIREMENT','PROOF_CONSUMED'));
            assert.deepEqual(after.result.firstFaults,[]);
        }
        if (name === 'backlog') assert.ok(has('SCOPE_REMOVAL','VERIFIED'));
        if (name === 'deferred') assert.deepEqual([after.result.waitingNative,after.result.releasedNative,after.result.detachedNative],[1,1,1]);
        results[name]={reads:after.result.reads, animations:after.result.finalAnimations, phase:after.result.phase,
            reasons:[...new Set(logged.map(row=>row[2]+'/'+row[4]))]};
        if (name === 'conditional') {
            const throwing = await run(disk,options,true);
            assert.ok(throwing.exceptions>0);
            assert.deepEqual(throwing.result,after.result);
            assert.deepEqual(throwing.effects,after.effects);
        }
    }
    return {cases:results, observationalEquivalence:true, loggerFailure:true, privacy:true};
}

module.exports = {verify};
