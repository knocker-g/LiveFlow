import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const {load}=require('./fixtures/acquisition-harness');
const {environment}=load('worker-startup-diagnostic.test.js',['environment']);
const {CODES}=require('../src/dev-worker-diagnostic');
const {exactManifest}=require('../src/production-manifest');
const root=path.resolve('build/replay-z-dev-worker-startup-20261029-verified');
const read=name=>fs.readFileSync(path.join(root,name));
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const manifest=JSON.parse(read('manifest.json')),provenance=JSON.parse(read('provenance.json'));
const worker=read('dist/worker.js').toString();
function execute(mode='ok'){
    const e=environment(mode),output=[];
    if(!['manifestReject','manifestThrow'].includes(mode))e.api.runtime.getManifest=()=>manifest;
    vm.runInNewContext(worker,{chrome:e.api,console:{log:value=>output.push(value)},URL});
    return {e,output};
}
test('actual artifact exact Manifest envelope,17 assets and every provenance hash match',()=>{
    assert.equal(exactManifest(manifest),true);assert.equal(Object.keys(provenance.files).length,17);
    const receipt=JSON.parse(fs.readFileSync('.playwright-mcp/worker-bc2-result-20261029.json'));
    assert.equal(hash(read('provenance.json')),receipt.build.provenanceHash);
    assert.deepEqual(provenance.files,receipt.build.files);
    for(const [name,expected]of Object.entries(provenance.files))assert.equal(hash(read(name)),expected,name);
    // Independently apply the reviewed Content-only entry transformation.
    // Reject extra raw-entry code instead of silently dropping it as the builder does.
    const rawEntry=fs.readFileSync('src/production-entry.js','utf8');
    assert.match(rawEntry,/^'use strict';\r?\nrequire\('\.\/production-content\.js'\)\.startProduction\(\);\r?\n$/);
    const virtualEntry=rawEntry.replace(/\r\n/g,'\n').replace('startProduction();',
        "startProduction(globalThis, require('./dev-startup-diagnostic.js').createRecorder(globalThis.console));");
    assert.ok(fs.readFileSync('tools/build-startup-diagnostic.mjs','utf8').includes(JSON.stringify(virtualEntry)),
        'independent entry oracle agrees with the actual builder transformation');
    const previous=JSON.parse(fs.readFileSync('build/replay-z-dev-startup-diagnostic-20261029-verified/provenance.json'));
    assert.equal(hash(virtualEntry),previous.content['src/production-entry.js']);
    for(const [name,expected]of Object.entries({...provenance.content,...provenance.worker})) {
        const bytes=name==='src/production-entry.js'?virtualEntry:fs.readFileSync(name);
        assert.equal(hash(bytes),expected,name);
    }
    assert.deepEqual(provenance.workerDiagnostic,{version:1,slots:8,enabledAtBuildOnly:true,
        prefix:'LF_DEV_WORKER_STARTUP_V1',postRouteExport:false});
});
test('generated Content is byte-identical to accepted Content DEV; old Worker unchanged',()=>{
    const prior=JSON.parse(fs.readFileSync('.playwright-mcp/replay-z-dev-diagnostic-implementation-20261029.json'));
    assert.equal(hash(read('dist/content.js')),prior.build.files['dist/content.js']);
    assert.equal(hash(fs.readFileSync(prior.build.path+'/dist/worker.js')),prior.build.files['dist/worker.js']);
    assert.ok(read('dist/content.js').toString().includes('LF_DEV_STARTUP_V1:'));
});
test('normal Production entry/artifact excludes Worker DEV recorder and prefix',()=>{
    const original=fs.readFileSync('build/replay-z-production-20261029-final/dist/worker.js','utf8');
    assert.ok(!original.includes('LF_DEV_WORKER_STARTUP_V1'));
    assert.ok(!original.includes('dev-worker-diagnostic'));
    const seen=new Set();function visit(name){if(seen.has(name))return;seen.add(name);
        for(const match of fs.readFileSync(name,'utf8').matchAll(/require\(['"](\.\/[^'"]+)['"]\)/g))
            visit(path.posix.join(path.posix.dirname(name),match[1]));}
    visit('src/worker-entry.js');assert.ok(!seen.has('src/dev-worker-diagnostic.js'));
    assert.ok(!seen.has('src/dev-worker-entry.js'));
    assert.ok(provenance.worker['src/dev-worker-entry.js']);assert.ok(provenance.worker['src/dev-worker-diagnostic.js']);
    assert.ok(!provenance.worker['src/worker-entry.js']);
});
test('compiled DEV entry actually connects recorder; fixed primitive allowlist only',()=>{
    const {output}=execute();
    assert.deepEqual(output,['LF_DEV_WORKER_STARTUP_V1:W_ENTRY_ENTER','LF_DEV_WORKER_STARTUP_V1:W_LISTENER_REGISTER_RETURNED']);
    assert.ok(worker.includes('LF_DEV_WORKER_STARTUP_V1:'));
    const allowed=new Set([...CODES,'DIAG_INCOMPLETE'].map(x=>'LF_DEV_WORKER_STARTUP_V1:'+x));
    assert.ok(output.every(s=>typeof s==='string'&&allowed.has(s)));
});
for(const [mode,code]of [['apiReject','W_API_OR_DUPLICATE_REJECT'],['manifestReject','W_MANIFEST_REJECT'],
    ['manifestThrow','W_MANIFEST_READ_THROW'],['senderReject','W_SENDER_REJECT'],['setupThrow','W_PRE_ROUTE_SETUP_THROW']])
test('compiled DEV pre-ROUTE failure exports only actual branch '+mode,()=>{
    const {e,output}=execute(mode);
    if(['senderReject','setupThrow'].includes(mode))e.connect();
    assert.ok(output.includes('LF_DEV_WORKER_STARTUP_V1:'+code));
    assert.ok(output.every(x=>/^LF_DEV_WORKER_STARTUP_V1:[A-Z_]+$/.test(x)));
    assert.equal(e.execute,0);
});
for(const mode of ['ok','lookupThrow','postBefore','postAfter','extractReject'])
test('compiled DEV seals before original lookup/effect, no post-ROUTE output '+mode,()=>{
    const {e,output}=execute(mode),before=[...output];e.connect();
    if(mode==='extractReject')e.send({bad:true});
    e.disconnect();assert.deepEqual(output,before);
    assert.equal(e.messages.includes('ROUTE'),!['lookupThrow','postBefore'].includes(mode));
});
