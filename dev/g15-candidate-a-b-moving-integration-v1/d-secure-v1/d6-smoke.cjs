'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Module = require('node:module');
const crypto = require('node:crypto');
const {inject} = require('./d5-test.cjs');
const evidence = require('./d6-build-evidence.json');
const root = path.resolve(__dirname, '../../..');
const artifact = path.join(root, evidence.out);
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const read = name => fs.readFileSync(path.join(artifact, name));
const actualPaths = fs.readdirSync(artifact, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => path.relative(artifact, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/')).sort();
assert.deepEqual(actualPaths, Object.keys(evidence.files));
for (const [name, expected] of Object.entries(evidence.files)) assert.equal(hash(read(name)), expected, name);
for (const [name, expected] of Object.entries(evidence.inputs)) {
    assert.equal(hash(fs.readFileSync(path.join(root, name))), expected, name);
}
assert.equal(hash(JSON.stringify(evidence.files)), evidence.artifactSha256);
const manifest = JSON.parse(read('manifest.json'));
const ordinary = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
assert.deepEqual({ ...manifest, name: ordinary.name }, ordinary);
const contentCode = read('dist/content.js').toString();
const workerCode = read('dist/worker.js').toString();
for (const [which, code] of [['content', contentCode], ['worker', workerCode]]) {
    const links = JSON.parse(code.split('};const links=')[1].split(';const cache=')[0]);
    assert.deepEqual(links, evidence.graphs[which].links);
}

// Execute unchanged Bundle bytes with the existing deterministic DOM and IDB fixture.
// The fixture alone witnesses the private client registration; no runtime readout is added.
const d5 = require('./d5-build-evidence.json');
function bundlePair(receipt) {
    const fromBuild = name => fs.readFileSync(path.join(root, receipt.out, name));
    return { contentCode: fromBuild('dist/content.js').toString(),
        workerCode: fromBuild('dist/worker.js').toString(),
        manifest: JSON.parse(fromBuild('manifest.json')) };
}
const d5Pair = bundlePair(d5);
const d6Pair = {contentCode, workerCode, manifest};
const file = path.join(__dirname, 'host-shell-fixture.cjs');
function withBundles(built) {
    const fixture = new Module(file, module);
    fixture.filename = file;
    fixture.paths = module.paths;
    const req = Module.createRequire(file);
    fixture.require = id => id === './d6-fixture-bundles' ? built : req(id);
    let body = fs.readFileSync(file, 'utf8');
    const replace = (from, to) => {
        assert.equal(body.split(from).length, 2, 'Fixture anchor changed');
        body = body.replace(from, () => to);
    };
    replace("worker.load('src/worker-entry.js');content.load('src/production-entry.js');", `
        const built=require('./d6-fixture-bundles');
        h.api.runtime.getManifest=()=>built.manifest;
        content.ctx.fixtureClient=value=>{client=value;};
        vm.runInContext(`+"`"+`{
            const original=WeakMap.prototype.set, capture=globalThis.fixtureClient;
            delete globalThis.fixtureClient;
            WeakMap.prototype.set=function(key,value){
                const result=original.call(this,key,value);
                const witness=value&&Object.getOwnPropertyDescriptor(value,'measurementReceipt');
                if(key===document&&typeof witness?.value==='function'){
                    WeakMap.prototype.set=original;
                    capture(value);
                }
                return result;
            };
        }`+"`"+`,content.ctx);
        vm.runInContext(built.workerCode,worker.ctx);
        vm.runInContext(built.contentCode,content.ctx);
    `);
    replace('doc.createElement=h.r.dependencies.document.createElement;',
        'const launches=[];doc.createElement=(...a)=>{const node=h.r.dependencies.document.createElement(...a);' +
        'const animate=node.animate;if(typeof animate==="function")node.animate=function(...args){launches.push(node.className);return animate.apply(this,args);};return node;};');
    replace('accountingRows,flush,emit(type)', 'accountingRows,launches,flush,emit(type)');
    fixture._compile(body, file);
    return fixture.exports.shell;
}

async function run(bundle,fail){
    const events=[];
    const t=await withBundles(bundle)({b2:true,initialAd:true,consoleFor(actor){
        return Object.fromEntries(['info','warn','error','log'].map(level=>[level,(...args)=>{
            if(args[0]==='LF_D1')events.push([actor,...args]);
        }]));
    },configure({h}){
        if(fail) inject(h, ({chat, watch}) => {
            delete chat.isReplay;
            watch.playerResponse = {videoDetails:{videoId:'target',isLive:true}};
        });
    }});
    assert.equal(t.h.requests.length+t.h.injections.length,0);
    t.h.f.value(t.h.r.player).classes.delete('ad-showing');
    t.h.f.value(t.h.r.video).readyState=4;t.emit('canplay');
    await t.flush();
    assert.equal(t.h.requests.length,fail?0:1);
    if(!fail){await t.h.answer(0,t.h.livePayload('PRIVATE_SMOKE_TOKEN'));await t.flush();}
    assert.equal(t.launches.includes('liveflow-danmaku'),!fail);
    assert.equal(t.publications.length,0);
    assert.equal(t.listeners.has('message'),false);
    return {events,effects:JSON.stringify({injections:t.h.injections.length,rows:t.accountingRows(),
        requests:t.h.requests.map(r=>[r.url,r.init.method,r.init.credentials,r.init.body]),
        receipt:t.client.measurementReceipt(),animations:t.launches.length})};
}
function has(events,actor,stage,outcome,reason){
    return events.some(x=>x[0]===actor&&x[3]===stage&&x[4]===outcome&&x[5]===reason);
}
(async()=>{
    const summary={pass:true,artifact:evidence.artifactSha256,exactBundles:true};
    for(const fail of [false,true]){
        const before=await run(d5Pair,fail),after=await run(d6Pair,fail);
        assert.equal(after.effects,before.effects,'D5/D6 effect parity');
        assert.ok(after.events.every(e=>e.length===8&&e[0]===e[2]&&
            e.slice(2,6).every(x=>/^[A-Z][A-Z0-9_]*$/.test(x))&&
            (e[6]==='UNKNOWN'||Number.isSafeInteger(e[6]))&&e[7]==='CROSS_CONTEXT_UNKNOWN'));
        assert.doesNotMatch(JSON.stringify(after.events),/PRIVATE|https:|visitorData/);
        assert.ok(has(after.events,'CONTENT','CONTENT_START','STARTED','NONE'));
        assert.ok(has(after.events,'WORKER','WORKER_START','STARTED','NONE'));
        assert.ok(has(after.events,'WORKER','D_DATA','STARTED','DATA_RECEIVED'));
        if(fail){
            assert.ok(has(after.events,'WORKER','MAIN_EXTRACT','DENIED_POLICY','IS_MODE_MISSING'));
            assert.ok(has(after.events,'WORKER','BOOTSTRAP','DENIED_POLICY','INVALID_SOURCE'));
            assert.ok(has(before.events,'WORKER','MAIN_EXTRACT','DENIED_POLICY','INVALID_SOURCE'));
            assert.ok(has(after.events,'WORKER','MODE_EVIDENCE','PASS','WATCH_DATA_PLAYER_RESPONSE_IS_LIVE_TRUE'));
            assert.ok(has(after.events,'WORKER','MODE_EVIDENCE','PASS','WATCH_DATA_PLAYER_RESPONSE_TARGET_MATCH'));
            assert.ok(after.events.filter(e=>e[3]==='MODE_EVIDENCE').every(e=>e[2]==='WORKER'));
            assert.ok(before.events.every(e=>e[3]!=='MODE_EVIDENCE'));
            assert.ok(has(after.events,'CONTENT','D_RESULT','UNKNOWN','RESULT_NULL'));
            assert.ok(has(after.events,'CONTENT','UI','WAIT_EXPECTED','SOURCE_NOT_ESTABLISHED'));
        }else{
            assert.ok(has(after.events,'CONTENT','READ_BEGIN','PASS','BEGIN_COMMITTED'));
            assert.ok(has(after.events,'CONTENT','ANIMATION','STARTED','ANIMATE_REQUESTED'));
            assert.ok(after.events.every(e=>e[3]!=='MODE_EVIDENCE'));
        }
        summary[fail?'missingMode':'normal']={sameEffects:true,read:fail?0:1,
            textAnimation:!fail,events:after.events.length};
    }
    console.log(JSON.stringify(summary));
})().catch(error=>{console.error(error);process.exitCode=1;});

