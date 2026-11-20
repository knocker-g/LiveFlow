// Qualification recipe/evidence only. Never edits source or existing artifacts.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import cp from 'node:child_process';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {bundle,productionManifest} from '../../tools/build-production.mjs';
const require=createRequire(import.meta.url),d='dev/g15-resume-s2-r1/',old='dev/g15-candidate-a-b-moving-integration-v1/',output='build/g15-resume-s2-renderer-qualified-20261120';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex'),ordered=o=>Object.fromEntries(Object.entries(o).sort(([a],[b])=>a.localeCompare(b))),write=(p,v)=>fs.writeFileSync(p,typeof v==='string'?v:JSON.stringify(v,null,2),{flag:'wx'});
const executions=[];
function run(name,args,{input,expected=0}={}){const r=cp.spawnSync(process.execPath,args,{input,encoding:'utf8',timeout:45000,maxBuffer:8*1024*1024});const record={name,args,exit:r.status,signal:r.signal,error:r.error?.message,stdout:r.stdout,stderr:r.stderr};write(d+name+'.json',record);executions.push({name,exit:r.status});if(r.status!==expected)throw Error('TEST_GATE:'+name);return record;}
// Reuse S1 source-matched receipts; run its exact new discriminator and one
// directly affected Product transaction file, not unrelated proof programs.
run('s1-targeted',['--test','--test-name-pattern=^S1 ','test/g13-renderer-transaction.test.js']);
run('s1-product-regression',['--test','test/g13-renderer-transaction.test.js']);
run('candidate-integration',[old+'test.cjs']);
run('candidate-spend-red',[old+'test.cjs','--red-before-spent'],{expected:1});
const prior=JSON.parse(fs.readFileSync(old+'build-receipt.json')),s1=JSON.parse(fs.readFileSync('dev/g15-resume-s1-renderer-settlement/evidence.json'));
for(const r of s1.changed)if(hash(fs.readFileSync(r.path))!==r.after)throw Error('S1_DRIFT:'+r.path);
const {virtual,read}=require('../../'+old+'reader.cjs').createReader(),content=bundle('src/production-entry.js',read),worker=bundle('src/worker-entry.js',read);
const deltas=(a,b)=>[...new Set([...Object.keys(a),...Object.keys(b)])].filter(p=>a[p]!==b[p]);
const contentDelta=deltas(prior.content,content.sources),workerDelta=deltas(prior.worker,worker.sources);
if(JSON.stringify(contentDelta)!==JSON.stringify(['src/youtube-chat.js'])||workerDelta.length)throw Error('UNEXPECTED_GRAPH_DELTA');
if(Object.keys(worker.sources).some(p=>/acquisition-owner|chat-read-core|replay-control|scheduler-runtime/.test(p)))throw Error('WORKER_ACQUISITION_GRAPH');
const rawRenderer=fs.readFileSync('src/youtube-chat.js','utf8'),start=rawRenderer.indexOf('        function confirmCleanup(record) {'),end=rawRenderer.indexOf('        function cleanupToken(',start),patch=rawRenderer.slice(start,end).replaceAll('\r\n','\n');
if(!content.code.includes(patch)||content.code.split('const retained = state.activeDanmaku.get(record.identity.token);').length!==2)throw Error('PATCH_NOT_EXACT');
if(!virtual['src/youtube-chat.js'].includes(patch))throw Error('VIRTUAL_PATCH_MISMATCH');
const manifest=productionManifest(JSON.parse(fs.readFileSync('manifest.json')));manifest.name='LiveFlow Candidate A ONE B ISOLATED DEV';manifest.incognito='not_allowed';
const files={'manifest.json':Buffer.from(JSON.stringify(manifest,null,2)+'\n'),'dist/content.js':Buffer.from(content.code),'dist/worker.js':Buffer.from(worker.code)};
for(const folder of ['popup','icons','_locales'])for(const name of fs.readdirSync(folder,{recursive:true})){const p=path.join(folder,name);if(fs.statSync(p).isFile())files[p.replaceAll('\\','/')]=fs.readFileSync(p);}
files['src/settings-core.js']=fs.readFileSync('src/settings-core.js');
for(const name of ['candidate-a.html','candidate-a.css','candidate-a.js','README.md'])files[name]=fs.readFileSync(old+name);
const payload=ordered(Object.fromEntries(Object.entries(files).map(([p,b])=>[p,hash(b)]))),payloadDelta=deltas(prior.files,payload);
if(JSON.stringify(payloadDelta)!==JSON.stringify(['dist/content.js']))throw Error('PAYLOAD_AUTHORITY_DELTA');
const inputs={};for(const p of new Set([...Object.keys(content.sources),...Object.keys(worker.sources)]))if(!Object.hasOwn(virtual,p))inputs[p]=hash(fs.readFileSync(p));
for(const p of ['src/youtube-chat.js','src/acquisition-owner.js','src/production-content.js','src/production-worker.js','manifest.json','tools/build-production.mjs','dev/g15-candidate-a-l1-closure-v1/global-spent.cjs','dev/g15-candidate-a-l1-closure-v1/coordinator.cjs','dev/g15-candidate-a-l1-closure-v1/virtual-source.cjs',...fs.readdirSync(old).filter(n=>/\.(cjs|mjs|html|css|js|md)$/.test(n)).map(n=>old+n),'test/g13-renderer-transaction.test.js','test/fixtures/production-integration.js','test/renderer-lifecycle-seam.test.js',d+'qualify.mjs'])inputs[p]=hash(fs.readFileSync(p));
const virtualHashes=ordered(Object.fromEntries(Object.entries(virtual).map(([p,s])=>[p,hash(s)]))),inputManifest={raw:ordered(inputs),virtual:virtualHashes,content:content.sources,worker:worker.sources};
const receipt={phase:'G15-RESUME-S2-R1',output,sourceHash:hash(JSON.stringify(inputManifest)),manifestHash:payload['manifest.json'],buildHash:hash(JSON.stringify(payload)),hashDefinition:'SHA256 ordered JSON payload path/hash map; provenance excluded',files:payload,inputManifest,contentDelta,workerDelta,payloadDelta,defaultOff:true,oneBPerInstallation:true,formalS1:'DISABLED',hostMoving:'NOT_RUN'};
if(fs.existsSync(output))throw Error('OUTPUT_COLLISION');
for(const[p,b]of Object.entries(files)){fs.mkdirSync(path.dirname(output+'/'+p),{recursive:true});fs.writeFileSync(output+'/'+p,b,{flag:'wx'});}write(output+'/provenance.json',receipt);write(d+'build-receipt.json',receipt);write(d+'input-manifest.json',inputManifest);
// Execute the exact new output bytes through the existing compiled fixture.
// Keep its controlled DOM/Animation/IDB/IPC adapters unchanged; no Host claim.
let compiled=fs.readFileSync(old+'compiled-test.mjs','utf8');
compiled=compiled.replace("from'../../tools/build-production.mjs'",'from'+JSON.stringify(pathToFileURL(path.resolve('tools/build-production.mjs')).href));
compiled=compiled.replace('createRequire(import.meta.url)','createRequire('+JSON.stringify(pathToFileURL(path.resolve(old+'compiled-test.mjs')).href)+')');
for(const [entry,file]of [['worker','worker'],['production','content']]){const anchor=`bundle('src/${entry}-entry.js',reader.read).code`;if(compiled.split(anchor).length!==2)throw Error('COMPILED_ANCHOR');compiled=compiled.replace(anchor,`fs.readFileSync(${JSON.stringify(output+'/dist/'+file+'.js')},'utf8')`);}
new vm.Script(content.code);new vm.Script(worker.code);
run('artifact-on',['--input-type=module'],{input:compiled});run('artifact-off',['--input-type=module','--','--off'],{input:compiled});
write(d+'compiled-checks.json',{exactArtifactExecution:true,artifactHashes:{content:payload['dist/content.js'],worker:payload['dist/worker.js']},patchExact:true,oldConfirmCleanupImplementationReplaced:true,strictCleanupProvenRetained:true,contentDelta,workerDelta,payloadDelta,permissionsUnchanged:true,mainEntrypointsUnchanged:true,networkAuthorityUnchanged:true,limits:'Native Chrome/Edge, cross-realm Animation and real network NOT_RUN',executions});
console.log(JSON.stringify({output,buildHash:receipt.buildHash,sourceHash:receipt.sourceHash,manifestHash:receipt.manifestHash,executions}));
