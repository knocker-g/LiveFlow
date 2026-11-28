'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Module = require('node:module');
const crypto = require('node:crypto');
const {navigation} = require('./d8-test.cjs');
const evidence = require('./d8-build-evidence.json');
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

(async()=>{
    const shell=withBundles({contentCode,workerCode,manifest});
    const hints=['yt-page-data-updated','yt-navigate-finish'];
    const normal=await navigation(shell,hints);
    const mismatch=await navigation(shell,hints,{stale:true});
    console.log(JSON.stringify({pass:true,artifact:evidence.artifactSha256,exactBundles:true,normal,mismatch}));
})().catch(error=>{console.error(error.message);process.exitCode=1;});
