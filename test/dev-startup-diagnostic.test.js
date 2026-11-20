'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { createRecorder, CODES } = require('../src/dev-startup-diagnostic');
const { createProductionBridge } = require('../src/production-content');
const { load } = require('./fixtures/acquisition-harness');
const { harness } = load('acquisition-owner.test.js');
const manifest = JSON.parse(fs.readFileSync(path.join(__dirname,'../build/replay-z-production-20261029-final/manifest.json')));
function integration(diagnostic, configureBridge) {
    const filename = path.join(__dirname,'fixtures/production-integration.js');
    const m = new Module(filename,module); m.filename=filename; m.paths=Module._nodeModulePaths(path.dirname(filename));
    const original = m.require.bind(m);
    m.require = name => name === '../../src/production-content' ? { createProductionBridge(config) {
        configureBridge?.(config); return createProductionBridge({...config,diagnostic});
    }} : original(name);
    m._compile(fs.readFileSync(filename,'utf8'),filename);
    return options => m.exports.fixture(manifest,options);
}
function recorder() { const output=[];return {output,diag:createRecorder({log(value){output.push(value);}})}; }
function codes(output){return output.map(x=>x.replace('LF_DEV_STARTUP_V1:',''));}

test('16 fixed slots, overflow/duplicate/foreign values sticky incomplete, no raw serialization',()=>{
    const r=recorder(); for(const c of CODES.slice(0,17))r.diag.record(c);
    r.diag.record({toString(){throw Error('secret');}});r.diag.record(CODES[0]);r.diag.flush();
    assert.equal(r.output.length,17);assert.equal(codes(r.output).at(-1),'DIAG_INCOMPLETE');
    assert.ok(r.output.every(x=>typeof x==='string'&&!x.includes('secret')));
    r.diag.flush();assert.equal(r.output.length,17);
});
test('critical block never emits; sink throw is not retried; receiver reentry incomplete',()=>{
    let calls=0;const d=createRecorder({log(){calls++;throw Error('secret');}});
    d.record('O_PERMIT_CONSUMED');d.block();d.flush();assert.equal(calls,0);
    d.complete();d.flush();d.flush();assert.equal(calls,1);
    const output=[];let r;r=createRecorder({log(v){output.push(v);r.flush();r.record('C_START_ENTER');}});
    r.record('C_CONNECT_RETURNED');r.flush();assert.ok(output.includes('LF_DEV_STARTUP_V1:DIAG_INCOMPLETE'));
});
test('sink reentry that blocks a new window halts subsequent Console immediately',()=>{
    const output=[];let d;d=createRecorder({log(v){output.push(v);d.block();}});
    d.record('C_CONNECT_RETURNED');d.record('C_ROUTE_ACCEPTED');d.flush();
    assert.equal(output.length,1);d.flush();assert.equal(output.length,1);
});
for(const suffix of ['?v=target','','?v=','?v=x','?v=target&v=target'])
test('actual Native V/Z/X admission and no extra extraction '+suffix,async()=>{
    const r=recorder(),f=integration(r.diag)();f.f.value(f.f.child).url='https://www.youtube.com/live_chat_replay'+suffix;
    await f.start();const admitted=suffix==='?v=target'||suffix==='';
    assert.equal(f.requests.length,admitted?1:0);assert.equal(f.injections.length,admitted?1:0);
    assert.ok(codes(r.output).includes(admitted?'C_ADMISSION_ACCEPTED':'C_ADMISSION_DENIED'));
    f.bridge.retire();
});
test('actual Native capture throw and Owner null remain fail-closed',async()=>{
    for(const failure of ['native','entropy']){
        const r=recorder(),f=integration(r.diag,config=>{
            if(failure==='native')config.realm.Document=class {};
            else config.realm.crypto.getRandomValues=()=>{throw Error('private');};
        })();await f.start();assert.equal(f.requests.length,0);
        assert.ok(codes(r.output).includes(failure==='native'?'C_CONSTRUCT_THROW':'C_OWNER_NULL'));
        assert.ok(!r.output.some(s=>s.includes('private')));
    }
});
test('actual route reject, disconnect, and lost injection never invent acceptance',async()=>{
    const r=recorder(),f=integration(r.diag)({sender:{documentId:'wrong'}});await f.start();
    assert.equal(f.requests.length,0);assert.ok(codes(r.output).includes('C_PORT_DISCONNECTED'));
    const s=recorder(),g=integration(s.diag)({lostInjection:true});await g.start();
    assert.equal(g.injections.length,1);assert.equal(g.requests.length,0);
    assert.ok(!codes(s.output).includes('C_BOOTSTRAP_ACCEPTED_RETURN'));
    assert.ok(!codes(s.output).includes('O_PERMIT_CONSUMED'),'no Console within consumed window');
    await g.tick(5000);assert.equal(g.requests.length,0);
    assert.ok(codes(s.output).includes('O_BOOTSTRAP_DEADLINE'));
});
test('actual Content route-rejection branch does not create Owner',async()=>{
    const r=recorder(),f=integration(r.diag)({install:false});f.bridge.start();await f.flush();
    f.workerPort.postMessage({kind:'ROUTE',targetId:'wrong',route:f.f.options.route});await f.flush();
    assert.equal(f.bridge.inspect().owner,'NONE');assert.equal(f.requests.length,0);
    assert.ok(codes(r.output).includes('C_ROUTE_REJECTED'));
});
test('actual prepermit WAIT does not spend permit; only later readiness dispatches once',async()=>{
    const r=recorder(),f=integration(r.diag)();f.f.value(f.r.video).readyState=1;
    await f.start();assert.equal(f.injections.length,0);assert.ok(codes(r.output).includes('O_PREPERMIT_WAIT'));
    f.f.value(f.r.video).readyState=4;await f.tick(1);assert.equal(f.injections.length,1);
    f.bridge.retire();
});
for(const elapsed of [4999,5000])
test('actual Owner deadline preserved '+elapsed,async()=>{
    const r=recorder(),h=harness({configure:c=>c.diagnostic=r.diag,inject:async value=>{h.clock.set(elapsed);return value;}});
    const result=await h.bootstrap();r.diag.flush();assert.equal(result.bootstrap,elapsed<5000?'ACCEPTED':'FAILED');
    // Standalone Owner has no Content acceptance completion, so may deliberately retain records.
    assert.equal(result.permit,'CONSUMED');h.owner.cancel();r.diag.flush();
    assert.ok(codes(r.output).includes('O_PERMIT_CONSUMED'));
    if(elapsed===5000)assert.ok(codes(r.output).includes('O_BOOTSTRAP_DEADLINE'));
});
test('actual duplicate permit and stale candidate no rearm; original tombstone unchanged',async()=>{
    const r=recorder(),h=harness({configure:c=>c.diagnostic=r.diag});await h.bootstrap();
    assert.equal(h.bridge.consumePermit({operationId:h.bridge.operationId,route:h.config.route}),null);
    h.facts.targetId='other';assert.equal(h.bridge.receive(h.messages[0]),false);
    assert.equal(h.owner.openBootstrap(h.channel),null);assert.equal(require('../src/acquisition-owner').createLiveAcquisitionOwner(h.config),null);
});
test('actual Replay request reached marker is not transport success; sync throw and rejection preserve one request',async()=>{
    for(const mode of ['throw','reject']){
        const r=recorder(),f=integration(r.diag)();let calls=0;
        f.realm.fetch=()=>{calls++;if(mode==='throw')throw Error('private');return Promise.reject(Error('private'));};
        await f.start();assert.equal(calls,1);assert.equal(f.bridge.inspect().owner,'TERMINAL');
        assert.ok(codes(r.output).includes('O_READ_CALL_REACHED'));assert.ok(!r.output.some(x=>x.includes('private')));
    }
});
test('enabled versus absent diagnostic uses actual full composition with same request/batch/queue/native outcome',async()=>{
    const results=[];
    for(const enabled of [false,true]){
        const r=recorder(),f=integration(enabled?r.diag:null)();await f.start();await f.answer();
        const request=f.requests[0];const queued=f.runtime.queue.snapshot().length;f.launch();f.bridge.retire();
        const before=f.bridge.inspect().lifetime.state;const final=await f.settle();
        results.push({requests:f.requests.length,injections:f.injections.length,url:request.url,body:request.init.body,
            queued,before,final:final.lifetime.state});
    }
    assert.deepEqual(results[0],results[1]);
});

test('actual capability and Authority denial use coarse codes, no second evaluation',async()=>{
    const {harness:replay}=load('acquisition-owner-recovery.test.js',['harness']);
    for(const kind of ['capability','authority']){
        const r=recorder();let evaluations=0;
        const h=replay({configure(c){c.diagnostic=r.diag;
            if(kind==='capability'){const original=c.control.canUseCapabilityPath;c.control={...c.control,
                canUseCapabilityPath(...args){evaluations++;return {...original(...args),allowed:false};}};}
            else {const original=c.control.createReplayAuthority;c.control={...c.control,
                createReplayAuthority(...args){evaluations++;const v=original(...args);return {...v,authority:null};}};}
        }});
        await h.bootstrap();r.diag.flush();assert.equal(h.requests.length,0);assert.ok(evaluations>0);
        assert.ok(codes(r.output).includes(kind==='capability'?'O_POLICY_DENIED':'O_GRANT_DENIED') ||
            h.owner.status().reason==='REPLAY_AUTHORITY_INVALID');
    }
});
test('actual Owner constructor throw preserves original exception and prefix',()=>{
    const {harness:replay}=load('acquisition-owner-recovery.test.js',['harness']);
    const error=Object.freeze({private:'must not log'}),prefix=[];const r=recorder();
    assert.throws(()=>replay({configure(c){c.diagnostic=r.diag;c.control={...c.control,
        createOwnerPolicyContext(){prefix.push('context');throw error;}};}}),x=>x===error);
    assert.deepEqual(prefix,['context']);assert.deepEqual(r.output,[]);
});
test('original terminal cleanup throw does not unlock diagnostic export',async()=>{
    const {harness:replay}=load('acquisition-owner-recovery.test.js',['harness']);
    const sentinel=Object.freeze({failure:true}),r=recorder();
    const h=replay({configure(c){c.diagnostic=r.diag;c.control={...c.control,
        invalidateOwnerPolicyContext(){throw sentinel;}};}});
    await h.bootstrap();const before=h.requests.length;
    assert.throws(()=>h.owner.cancel(),e=>e===sentinel);r.diag.flush();
    assert.equal(h.requests.length,before);assert.deepEqual(r.output,[]);
});
