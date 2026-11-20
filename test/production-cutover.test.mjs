import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {createRequire} from 'node:module';
import {bundle,productionManifest} from '../tools/build-production.mjs';
const require=createRequire(import.meta.url);
const contentEntry=path.relative(process.cwd(),require.resolve('../src/production-entry.js')).replaceAll('\\','/');
const workerEntry=path.relative(process.cwd(),require.resolve('../src/worker-entry.js')).replaceAll('\\','/');
const {fixture}=require('./fixtures/production-integration');
const {installWorker}=require('../src/production-worker');
const {startProduction}=require('../src/production-content');
const {exactManifest}=require('../src/production-manifest');
const manifest=productionManifest(JSON.parse(fs.readFileSync(new URL('../manifest.json',import.meta.url))));

test('real Production Bridge + Worker + Native Facts + Owner performs one fixed Replay READ',async()=>{
    const f=fixture(manifest);await f.start();
    assert.equal(f.injections.length,1);assert.equal(f.requests.length,1);
    assert.equal(f.injections[0].world,'MAIN');assert.deepEqual(f.injections[0].target.documentIds,[f.f.options.route.documentId]);
    const request=f.requests[0];assert.equal(request.url,'/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false');
    assert.equal(request.init.credentials,'omit');assert.equal(request.init.method,'POST');
    await f.answer();
    assert.equal(f.runtime.queue.snapshot().length,1);
    f.launch();assert.equal(f.r.animations.length,1);
    f.bridge.retire();assert.equal(f.bridge.inspect().lifetime.state,'WAITING');
    const final=await f.settle();assert.equal(final.diagnostics,'OBSERVING');assert.equal(final.lifetime.state,'CLOSED');
});

test('actual Live path remains distinct and runs single-use cursor with the same private composition',async()=>{
    const f=fixture(manifest,{mode:'live'});await f.start();
    assert.equal(f.requests[0].url,'/youtubei/v1/live_chat/get_live_chat?prettyPrint=false');
    await f.answer(0,f.livePayload());assert.equal(f.runtime.queue.snapshot().length,1);
    f.launch();assert.equal(f.r.animations.length,1);
});

test('actual zero-v Production composes fixed Worker, typed Owner, Content, Scheduler, Renderer and native lifetime',async()=>{
    const f=fixture(manifest);
    f.f.value(f.f.child).url='https://www.youtube.com/live_chat_replay';
    await f.start();
    assert.equal(f.requests.length,1);assert.equal(f.injections.length,1);
    assert.equal(f.requests[0].url,'/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false');
    await f.answer();assert.equal(f.runtime.queue.snapshot().length,1);
    f.launch();assert.equal(f.r.animations.length,1);
    f.bridge.retire();assert.equal(f.bridge.inspect().lifetime.state,'WAITING');
    const final=await f.settle();assert.equal(final.lifetime.state,'CLOSED');
    assert.equal(f.requests.length,1);assert.equal(f.injections.length,1);
});

for(const suffix of ['?v=','?v=target&v=target','?v=other'])
test(`Production accepted-Z never admits invalid child suffix ${suffix}`,async()=>{
    const f=fixture(manifest);f.f.value(f.f.child).url='https://www.youtube.com/live_chat_replay'+suffix;
    await f.start();assert.equal(f.requests.length,0);assert.equal(f.injections.length,0);
});

test('zero-v Production Replay-to-Live and same-WindowProxy child replacement terminate, no rearm',async()=>{
    for(const replacement of [false,true]){
        const f=fixture(manifest);f.f.value(f.f.child).url='https://www.youtube.com/live_chat_replay';
        await f.start();
        if(replacement)f.f.value(f.f.frame).child=new f.f.realm.Document({url:'https://www.youtube.com/live_chat_replay'});
        else f.f.value(f.f.child).url='https://www.youtube.com/live_chat?v=target';
        f.bridge.synchronize();await f.answer();await f.tick(2000);
        assert.equal(f.bridge.inspect().owner,'TERMINAL');
        assert.equal(f.requests.length,1);assert.equal(f.injections.length,1);
    }
});

test('compiled content bundle fails closed before startup when extension facilities are missing',()=>{
    const content=bundle(contentEntry);
    const context={console};context.globalThis=context;
    assert.doesNotThrow(()=>vm.runInNewContext(content.code,context));
    assert.equal(Object.keys(context).some(key=>/Owner|Observer|Diagnostic/.test(key)),false);
});

test('compiled Worker has no acquisition executor, CP, network or legacy MAIN module dependency',()=>{
    const worker=bundle(workerEntry);
    for(const name of Object.keys(worker.sources))assert.doesNotMatch(name,/acquisition-owner|chat-read-core|replay-control|page-state-main|schema-probe|scheduler/);
    assert.doesNotMatch(worker.code,/\bfetch\s*\(/);
    assert.doesNotThrow(()=>vm.runInNewContext(worker.code,{}));
    const content=bundle(contentEntry);
    assert.ok(content.sources['src/private-lifetime.js']);assert.ok(content.sources['src/ten-stage-collector.js']);
    assert.ok(content.sources['src/runtime-source-registry.js']);
    assert.equal(Object.keys(content.sources).some(name=>/page-state-main|chat-frame-role-main|replay-schema-probe/.test(name)),false);
});

for(const [name,options]of[
    ['wrong frame',{sender:{frameId:1}}],['missing document',{sender:{documentId:undefined}}],
    ['foreign extension',{sender:{id:'b'.repeat(32)}}],['wrong result document',{resultDocument:'abcdefab-1234-1234-1234-123456789abc'}],
    ['permission denied',{permissionDenied:true}]
])test(name+' never dispatches READ or fallback',async()=>{
    const f=fixture(manifest,options);await f.start();
    assert.equal(f.requests.length,0);assert.ok(f.injections.length<=1);
    f.bridge.synchronize();await f.flush();assert.equal(f.requests.length,0);assert.ok(f.injections.length<=1);
});

test('Worker duplicate install and duplicate private dispatch cannot reinject',async()=>{
    const f=fixture(manifest);assert.equal(installWorker(f.api),false);await f.start();
    f.clientPort.postMessage({kind:'EXTRACT',operationId:'7'.repeat(32)});await f.flush();
    assert.equal(f.injections.length,1);assert.equal(f.requests.length,1);
});

test('Worker disconnect before private dispatch closes opportunity without stale-message injection',async()=>{
    const f=fixture(manifest,{install:false});f.bridge.start();await f.flush();
    installWorker(f.api);f.workerPort.disconnect();
    f.clientPort.postMessage({kind:'EXTRACT',operationId:'7'.repeat(32)});await f.flush();
    assert.equal(f.injections.length,0);assert.equal(f.requests.length,0);
});

test('cold Display OFF waits; later Display OFF cannot turn acquisition into a master switch',async()=>{
    const f=fixture(manifest,{enabled:false,mode:'live'});await f.start();assert.equal(f.injections.length,0);
    f.setEnabled(true);await f.start();assert.equal(f.requests.length,1);
    f.setEnabled(false);await f.answer(0,f.livePayload());assert.equal(f.runtime, null);
    await f.tick(1000);assert.equal(f.requests.length,2);assert.equal(f.injections.length,1);
});

test('unsupported permission envelope has no startup side effects',()=>{
    let connections=0;
    const realm={document:{},chrome:{runtime:{connect(){connections++;},getManifest:()=>({...manifest,permissions:['storage','scripting','cookies']})}}};
    assert.equal(startProduction(realm),false);assert.equal(connections,0);
});

test('runtime activation rejects dual MAIN Owner, partial graph and reordered metadata is semantically valid',()=>{
    const entry=manifest.content_scripts[0];
    assert.equal(exactManifest({...manifest,content_scripts:[{run_at:entry.run_at,world:entry.world,js:entry.js,matches:entry.matches}]}),true);
    for(const mutation of [
        {...manifest,content_scripts:[...manifest.content_scripts,{...entry,world:'MAIN',js:['src/page-state-main.js']}]},
        {...manifest,content_scripts:[{...entry,js:['src/youtube-chat.js']}]},
        {...manifest,content_scripts:[{...entry,all_frames:true}]},
        {...manifest,background:{service_worker:'src/page-state-main.js'}},
        {...manifest,externally_connectable:{matches:['*://*/*']}}
    ])assert.equal(exactManifest(mutation),false);
});

test('failed startup cannot rearm the same Document after a permission change',()=>{
    const doc={},api={runtime:{connect(){throw Error('No connection allowed');},getManifest:()=>({...manifest,permissions:['storage']})}};
    const realm={document:doc,chrome:api};assert.equal(startProduction(realm),false);
    api.runtime.getManifest=()=>manifest;assert.equal(startProduction(realm),false);
});

test('late worker result after channel loss cannot recreate original permit or READ',async()=>{
    const f=fixture(manifest,{deferredInjection:true});await f.start();assert.equal(f.injections.length,1);
    f.workerPort.disconnect();f.finishInjection();await f.flush();
    await f.tick(6000);f.bridge.start();await f.flush();
    assert.equal(f.requests.length,0);assert.equal(f.injections.length,1);assert.equal(f.bridge.inspect().owner,'TERMINAL');
});

test('one extraction owner-final deadline closes never-returned operation without retry',async()=>{
    const f=fixture(manifest,{lostInjection:true});await f.start();await f.tick(5000);await f.tick(9000);
    assert.equal(f.requests.length,0);assert.equal(f.injections.length,1);assert.equal(f.bridge.inspect().owner,'TERMINAL');
});

test('native target change and child Document replacement invalidate actual Owner without public authority',async()=>{
    for(const boundary of ['target','child']){
        const f=fixture(manifest);await f.start();
        if(boundary==='target')f.f.value(f.f.document).url='https://www.youtube.com/watch?v=other';
        else f.f.value(f.f.frame).child={};
        f.bridge.synchronize();await f.answer();await f.tick(1000);
        assert.equal(f.requests.length,1);assert.equal(f.injections.length,1);assert.equal(f.bridge.inspect().owner,'TERMINAL');
    }
});

test('actual compiled Worker/content startup installs exclusive private pipeline, no public bridge listeners',async()=>{
    const f=fixture(manifest,{install:false});
    const listeners=new Map();
    const add=(name,fn)=>{const values=listeners.get(name)||[];values.push(fn);listeners.set(name,values);};
    const doc=f.f.document, watch=f.f.watch;
    doc.querySelector=selector=>selector==='ytd-watch-flexy'?watch:null;
    doc.getElementById=()=>null;doc.addEventListener=add;
    watch.querySelector=selector=>/movie_player|html5-video-player/.test(selector)?f.r.player:null;
    watch.getAttribute=()=>null;
    f.r.player.closest=()=>null;
    const query=f.r.player.querySelector.bind(f.r.player);
    f.r.player.querySelector=selector=>selector.startsWith('video')?f.r.video:query(selector);
    const debug=[];
    const realm={...f.realm,URL,TextEncoder,document:doc,location:new URL(doc.URL),console:{log(value){debug.push(value);},warn(){},error(){}},
        addEventListener:add,queueMicrotask,MutationObserver:class{observe(){}disconnect(){}},
        getComputedStyle:f.r.dependencies.window.getComputedStyle};
    realm.window=realm;
    vm.runInNewContext(bundle(workerEntry).code,realm);
    vm.runInNewContext(bundle(contentEntry).code,realm);
    await f.flush();f.fire();await f.flush();
    assert.equal(f.injections.length,1,JSON.stringify({connections:f.connections,disconnected:f.disconnected,binding:f.binding,debug}));assert.equal(f.requests.length,1);
    assert.equal(listeners.has('message'),false);
    for(const key of ['LiveFlowStopReadLoop','LiveFlowDisplayState','LiveFlowReplayAccountingDiagnostic',
        'LiveFlowReplayRuntimeObserver','LiveFlowLivePresentationDiagnostic'])assert.equal(Object.hasOwn(realm,key),false,key);
    const before=f.requests.length;
    const listenerCount=[...listeners.values()].reduce((n,values)=>n+values.length,0);
    vm.runInNewContext(bundle(contentEntry).code,realm);
    await f.flush();f.fire();await f.flush();
    assert.equal(f.requests.length,before);assert.equal(f.injections.length,1);
    assert.equal([...listeners.values()].reduce((n,values)=>n+values.length,0),listenerCount);
    const marker=Symbol.for('LiveFlow.ISOLATED.documentInstallation');
    assert.equal(Object.getOwnPropertyDescriptor(realm,marker).enumerable,false);
    const main={document:doc};
    assert.equal(vm.runInNewContext("globalThis[Symbol.for('LiveFlow.ISOLATED.documentInstallation')]",main),undefined);
    for(const fn of listeners.get('yt-navigate-start')||[])fn({type:'yt-navigate-start'});
    await f.flush();assert.equal(f.requests.length,before);assert.equal(f.injections.length,1);
});
