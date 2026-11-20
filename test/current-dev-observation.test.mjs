import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {createRequire} from 'node:module';import {currentPackages,currentModule} from './fixtures/current-dev.mjs';
import {compiledFixture} from './fixtures/compiled-production.mjs';
const require=createRequire(import.meta.url),{createRecorder}=require('../tools/density-comparison/current-observation.js');
const {fixture,settle}=require('./fixtures/acquisition-harness').load('renderer-lifecycle-seam.test.js',['fixture','settle']);
const {createRenderer}=require('../src/youtube-chat');
async function start(options={}) {
    const p=currentPackages()[1],manifest=JSON.parse(fs.readFileSync(p.directory+'/manifest.json'));
    return compiledFixture(manifest,{privateDev:true,contentCode:fs.readFileSync(p.directory+'/dist/content.js','utf8'),...options});
}
test('actual compiled startup/admission/permit/ticket/READ source ordering; no added requests or public outputs',async()=>{
    const h=await start(),r=h.privateDev.current;
    const s=r.snapshot(),k=s.rows.map(r=>r.kind);
    for(const key of ['OWNER','NATIVE','PERMIT','ADMISSION','CAPABILITY','TICKET','DISPATCH'])assert.equal(s.coverage[key],'OBSERVED');
    assert.ok(k.indexOf('OWNER')<k.indexOf('PERMIT'));assert.ok(k.indexOf('PERMIT')<k.indexOf('ADMISSION'));
    assert.ok(k.indexOf('ADMISSION')<k.indexOf('TICKET'));assert.ok(k.indexOf('TICKET')<k.indexOf('DISPATCH'));
    assert.equal(k.filter(k=>k==='PERMIT').length,1);assert.equal(h.f.requests.length,1);
    await h.f.answer();h.f.fire();await h.f.flush();
    const result=r.snapshot();assert.equal(result.coverage.AUDIT,'OBSERVED');assert.equal(result.coverage.RUNTIME,'OBSERVED');
    for(const key of ['CONTENT','ITEM','EVALUATION'])assert.equal(result.coverage[key],'OBSERVED',key);
    assert.equal(result.state,'OBSERVING');
    assert.equal(result.coverage.COMMIT,'OBSERVED');assert.equal(result.coverage.TERMINAL,'MISSING');
    assert.ok(result.unresolved>0);assert.equal(h.f.requests.length,1);
    h.f.r.animations[0].resolve();await h.f.flush();
    const ended=r.snapshot();assert.equal(ended.coverage.TERMINAL,'OBSERVED');
    const commit=ended.rows.find(r=>r.kind==='COMMIT'),terminal=ended.rows.find(r=>r.kind==='TERMINAL');
    assert.deepEqual(terminal.identities,commit.identities);assert.equal(ended.unresolved,0);
    assert.equal(h.publications.length,0);assert.equal(h.listeners.get('message')?.length||0,0);
    assert.doesNotMatch(JSON.stringify(ended),/initial|seek-next|continuation|visitorData|INNERTUBE|https?:|target/);
});
test('permission denial and missing source never imply zero-valued successful admission',async()=>{
    const h=await start({permissionDenied:true}),s=h.privateDev.current.snapshot();
    assert.equal(h.f.requests.length,0);assert.equal(s.coverage.ADMISSION,'MISSING');assert.equal(s.coverage.DISPATCH,'MISSING');
    assert.equal(s.coverageState,'INCOMPLETE');
});
test('actual Live cursor path never invents Replay capability/grant observations',async()=>{
    const h=await start({mode:'live'}),s=h.privateDev.current.snapshot();
    assert.equal(h.f.requests.length,1);assert.match(h.f.requests[0].url,/get_live_chat\?/);
    assert.equal(s.coverage.PERMIT,'OBSERVED');assert.equal(s.coverage.TICKET,'OBSERVED');
    assert.equal(s.coverage.CAPABILITY,'MISSING');assert.equal(s.coverageState,'INCOMPLETE');
});
test('native current Document target invalidation cannot rearm extraction or resurrect stale Owner',async()=>{
    const h=await start();h.f.f.value(h.f.f.document).url='https://www.youtube.com/watch?v=other';
    for(const fn of h.listeners.get('yt-navigate-start')||[])fn({});
    await h.f.flush();h.f.fire();await h.f.flush();
    for(const fn of h.listeners.get('yt-navigate-finish')||[])fn({});
    await h.f.flush();h.f.fire();await h.f.flush();
    assert.equal(h.f.requests.length,1);assert.equal(h.f.injections.length,1);
    assert.equal(h.f.requests[0].init.signal.aborted,true);assert.equal(h.privateDev.current.snapshot().state,'UNKNOWN');
});
test('missing permit observation and duplicate permit notification cannot certify dispatch; Product still runs once',async()=>{
    const p=currentPackages()[1],code=fs.readFileSync(p.directory+'/dist/content.js','utf8');
    for(const replacement of ['', 'devSource?.permit();devSource?.permit();']){
        const h=await start({contentCode:code.replace('devSource?.permit();',replacement)}),s=h.privateDev.current.snapshot();
        assert.equal(s.state,'UNKNOWN');assert.equal(h.f.requests.length,1);
        assert.equal(s.coverageState,'INCOMPLETE');
    }
});
test('opaque proof copying, foreign proof and reused proof reject; original references do not leak',()=>{
    let proof;const r=createRecorder({receive:p=>{proof=p;}}),document={},owner={},binding=Object.freeze({document});
    r.owner(owner,document,binding);assert.equal(r.accept({...proof}),null);
    assert.equal(r.accept(Object.freeze({})),null);assert.ok(r.accept(proof));assert.equal(r.accept(proof),null);
    const output=JSON.stringify(r.snapshot());assert.ok(!output.includes('document'));assert.equal(r.snapshot().state,'UNKNOWN');
});
test('wrong Document/second Owner and unregistered ticket reject',()=>{
    const r=createRecorder(),document={},owner={},binding=Object.freeze({document});
    const source=r.owner(owner,document,binding);assert.equal(r.owner({},document,binding),null);
    source.ticket({},binding);source.dispatch({});assert.equal(r.snapshot().state,'UNKNOWN');
    assert.equal(r.owner({}, {},binding),null);
});
test('actual native delivery classification preserves WAIT/UNKNOWN instead of treating missing facts as ready',()=>{
    const r=createRecorder(),document={},source=r.owner({},document,Object.freeze({document}));
    source.native({outcome:'WAIT',facts:{document:{value:document}}});
    assert.equal(r.snapshot().rows.at(-1).outcome,'WAIT');assert.equal(r.snapshot().coverage.ADMISSION,'MISSING');
    source.native({outcome:'UNKNOWN',facts:{document:{value:document}}});
    assert.equal(r.snapshot().rows.at(-1).outcome,'UNKNOWN');assert.equal(r.snapshot().state,'UNKNOWN');
    assert.equal(r.snapshot().coverageState,'INCOMPLETE');
});
test('actual factory cancel-only keeps original native obligation unresolved; old Scope terminal never attaches to newer Scope',async()=>{
    const r=createRecorder(),f=fixture({animationMode:'never',rendererFactory:r.wrapRenderer(createRenderer)});
    const a=f.lease();assert.equal(f.render({binding:a}).status,'rendered');r.flush();
    assert.equal(r.snapshot().unresolved,1);f.renderer.cleanupOverlay();r.flush();
    assert.equal(r.snapshot().coverage.TERMINAL,'MISSING');assert.equal(r.snapshot().unresolved,1);
    const b=f.lease();assert.equal(f.render({binding:b}).status,'rendered');
    f.animations[0].reject(Error('actual native A'));await settle();r.flush();
    const s=r.snapshot(),commits=s.rows.filter(r=>r.kind==='COMMIT'),terminal=s.rows.find(r=>r.kind==='TERMINAL');
    assert.deepEqual(terminal.identities,commits[0].identities);assert.notDeepEqual(terminal.identities,commits[1].identities);
    assert.equal(s.unresolved,1);
});
test('native rejection and actual cleanup observed, cleanup-only is not TERMINAL',async()=>{
    const r=createRecorder();let runtimeProof;
    const f=fixture({rendererFactory:r.wrapRenderer(createRenderer),runtimeObserver:p=>{runtimeProof=p;}});
    f.render();r.flush();f.renderer.cleanupOverlay();
    assert.ok(runtimeProof);await settle();const s=r.snapshot();
    assert.equal(s.coverage.CLEANUP,'OBSERVED');assert.equal(s.coverage.TERMINAL,'OBSERVED');assert.equal(s.unresolved,0);
});
test('receiver throw/reentry remains UNKNOWN without changing actual rendered status or animation',()=>{
    for(const kind of ['throw','reenter']){
        let r;r=createRecorder({receive(){if(kind==='throw')throw Error('private');r.snapshot();}});
        const f=fixture({rendererFactory:r.wrapRenderer(createRenderer)});
        assert.equal(f.render().status,'rendered');r.flush();assert.equal(f.animations.length,1);
        assert.equal(r.snapshot().state,'UNKNOWN');
    }
});
test('bounded events/overflow remain sticky UNKNOWN, state/payload never mutated or serialized',()=>{
    const r=createRecorder({limit:2}),document={},binding=Object.freeze({document}),source=r.owner({},document,binding);
    source.permit();source.admission();source.native({facts:{document:{value:document}}});
    const s=r.snapshot();assert.equal(s.rows.length,2);assert.equal(s.state,'UNKNOWN');r.stop();r.start();assert.equal(r.snapshot().state,'UNKNOWN');
    const input=Object.freeze({token:'PRIVATE',context:{visitorData:'PRIVATE'},url:'https://private.invalid'});
    assert.equal(r.accept(input),null);assert.ok(!JSON.stringify(r.snapshot()).includes('PRIVATE'));
});
test('runtime proof must belong to the real original Scheduler source; field copies are insufficient',()=>{
    const scheduler=require('../src/scheduler-runtime'),r=createRecorder();
    r.runtime({},Object.freeze({}),scheduler.recognizePrivateRuntimeSource);
    assert.equal(r.snapshot().state,'UNKNOWN');assert.equal(r.snapshot().coverage.RUNTIME,'MISSING');
});
test('real original Runtime release revokes late notification, never relabels its proof to a new generation',()=>{
    const scheduler=require('../src/scheduler-runtime'),r=createRecorder(),document={},owner={},binding=Object.freeze({document});
    r.owner(owner,document,binding);
    let source;
    const h=require('./fixtures/acquisition-harness').load('scheduler-item-events.test.js',['harness']).harness({runtimeModule:{...scheduler,
        createPrivateSchedulerRuntime(...args){source=scheduler.createPrivateSchedulerRuntime(...args);return source;}}});
    assert.ok(source);
    const identity=scheduler.recognizePrivateRuntimeSource(source);
    r.runtime(identity,source,scheduler.recognizePrivateRuntimeSource,owner);
    h.runtime.clear();const seal=source.seal();assert.ok(seal);
    assert.equal(r.release(identity,source,owner,seal),true);
    r.scheduler('item',Object.freeze({}),owner,identity,source);
    assert.equal(r.snapshot().state,'UNKNOWN');assert.equal(r.snapshot().coverage.ITEM,'MISSING');
    assert.equal(r.release(identity,source,owner,{...seal}),false);
});
test('false renderer attempt and missing receiver cannot become genuine COMMIT',()=>{
    const r=createRecorder(),f=fixture({rendererFactory:r.wrapRenderer(createRenderer)});
    const lease=f.renderer.registerAttempt(Object.freeze({}),Object.freeze({}),Object.freeze({}));
    assert.equal(lease,null);assert.equal(r.snapshot().coverage.COMMIT,'MISSING');
    const broken=fixture({observer:{onCommit(){}},rendererFactory:r.wrapRenderer(createRenderer)});
    assert.equal(broken.renderer.observationStatus().state,'UNKNOWN');assert.equal(r.snapshot().state,'UNKNOWN');
});
test('DEV package negatives reject historical relabel, geometry mismatch, shared B/D identity and source anchor loss',async()=>{
    const {verify,verifyComparison,build}=await import('../tools/build-density-comparison.mjs');
    const {currentRead}=await import('../tools/density-comparison/instrument-current.mjs');
    const [b,d]=currentPackages();
    assert.throws(()=>verifyComparison([b,{...d,extensionID:b.extensionID}]),/identity/);
    assert.throws(()=>build('build/not-created-v1',{initialAuthorityTrace:true}),/HISTORICAL_OFFLINE/);
    assert.throws(()=>currentRead({},()=>'' )('src/acquisition-owner.js'),/boundary/);
    const file=d.directory+'/provenance.json',original=fs.readFileSync(file);
    try {
        const changed=JSON.parse(original);changed.traceProfile='INITIAL_AUTHORITY_ORDER_V1';fs.writeFileSync(file,JSON.stringify(changed));
        assert.throws(()=>verify(d.directory),/NOT_CURRENT/);
        changed.traceProfile=d.traceProfile;changed.config=b.config;fs.writeFileSync(file,JSON.stringify(changed));
        assert.throws(()=>verify(d.directory),/configuration/);
    }finally{fs.writeFileSync(file,original);}
    assert.equal(verify(d.directory).traceProfile,d.traceProfile);
});
test('current actual factory leaves return/exception/native reads equivalent with optional observer',()=>{
    for(const observed of [false,true]){
        const r=createRecorder(),f=fixture({observed,rendererFactory:r.wrapRenderer(createRenderer)});
        f.setAnimateFailure(true);assert.throws(()=>f.render(),/animate failed/);assert.equal(f.animations.length,0);
    }
});
test('DEV source graph remains private; release graph never imports observer or historical trace',async()=>{
    const {bundle}=await import('../tools/build-production.mjs');
    const release=bundle('src/production-entry.js');assert.equal(release.sources['src/current-dev-observation.js'],undefined);
    const source=fs.readFileSync('tools/density-comparison/current-observation.js','utf8');
    assert.doesNotMatch(source,/postMessage|setTimeout|setInterval|fetch\(|XMLHttpRequest|addEventListener/);
    assert.equal(currentModule(currentPackages()[0],'src/current-dev-observation.js').PROFILE,'ISOLATED_SOURCE_OBSERVATION_V2');
});
test('actual compiled DEV and release have identical Product requests, timers, DOM and native animation reads',async()=>{
    const p=currentPackages()[1],manifest=JSON.parse(fs.readFileSync(p.directory+'/manifest.json'));
    const release=await compiledFixture(manifest),dev=await start();
    const requests=h=>h.f.requests.map(r=>({url:r.url,method:r.init.method,headers:r.init.headers,body:r.init.body,
        credentials:r.init.credentials,aborted:r.init.signal.aborted}));
    assert.deepEqual(JSON.parse(JSON.stringify(requests(dev))),JSON.parse(JSON.stringify(requests(release))));
    assert.equal(dev.f.timers.size,release.f.timers.size);
    for(const h of [dev,release]){await h.f.answer();h.f.fire();await h.f.flush();}
    assert.equal(dev.f.r.animations.length,release.f.r.animations.length);
    assert.deepEqual(dev.f.r.animations.map(a=>a.reads),release.f.r.animations.map(a=>a.reads));
    assert.deepEqual(dev.publications,release.publications);assert.deepEqual(dev.debug,release.debug);
    assert.equal(dev.f.requests.length,release.f.requests.length);assert.equal(dev.f.timers.size,release.f.timers.size);
});
