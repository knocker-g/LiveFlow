import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {bundle,productionManifest} from '../../tools/build-production.mjs';
const require=createRequire(import.meta.url),root=process.cwd(),dir='dev/g15-candidate-a-b-moving-integration-v1/',output='build/g15-candidate-a-b-moving-integration-v1-20261117';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex'),ordered=o=>Object.fromEntries(Object.entries(o).sort(([a],[b])=>a.localeCompare(b)));
for(const [name,exit] of [['green',0],['compiled-on',0],['compiled-off',0],['deliberate-red',1]])if(JSON.parse(fs.readFileSync(dir+name+'.json')).exit!==exit)throw Error('Gate '+name);
if(fs.existsSync(output))throw Error('Output already exists');
const {virtual,read}=require('./reader.cjs').createReader(),content=bundle('src/production-entry.js',read),worker=bundle('src/worker-entry.js',read);
if(Object.keys(worker.sources).some(p=>/acquisition-owner|chat-read-core|replay-control|scheduler-runtime/.test(p)))throw Error('Worker acquisition graph');
const engine='dev/g15-candidate-a-l1-closure-v1/global-spent.cjs',prior=JSON.parse(fs.readFileSync('dev/g15-candidate-a-spent-host-prep/build-receipt-audited.json'));
if(hash(fs.readFileSync(engine))!==prior.inputs[engine])throw Error('Qualified engine drift');
const manifest=productionManifest(JSON.parse(fs.readFileSync('manifest.json')));manifest.name='LiveFlow Candidate A ONE B ISOLATED DEV';manifest.incognito='not_allowed';
const files={'manifest.json':Buffer.from(JSON.stringify(manifest,null,2)+'\n'),'dist/content.js':Buffer.from(content.code),'dist/worker.js':Buffer.from(worker.code)};
for(const folder of ['popup','icons','_locales'])for(const name of fs.readdirSync(folder,{recursive:true})){const p=path.join(folder,name);if(fs.statSync(p).isFile())files[p.replaceAll('\\','/')]=fs.readFileSync(p);}
files['src/settings-core.js']=fs.readFileSync('src/settings-core.js');
for(const name of ['candidate-a.html','candidate-a.css','candidate-a.js','README.md'])files[name]=fs.readFileSync(dir+name);
const sources={};for(const p of new Set([...Object.keys(content.sources),...Object.keys(worker.sources)]))if(!Object.hasOwn(virtual,p))sources[p]=hash(fs.readFileSync(p));
for(const p of [engine,'dev/g15-candidate-a-l1-closure-v1/coordinator.cjs','dev/g15-candidate-a-l1-closure-v1/virtual-source.cjs','manifest.json','tools/build-production.mjs',...fs.readdirSync(dir).filter(p=>/\.(cjs|mjs|html|css|js|md)$/.test(p)).map(p=>dir+p)])sources[p]=hash(fs.readFileSync(p));
const virtualHashes=ordered(Object.fromEntries(Object.entries(virtual).map(([p,s])=>[p,hash(s)]))),sourceHash=hash(JSON.stringify({sources:ordered(sources),virtual:virtualHashes})),payload=ordered(Object.fromEntries(Object.entries(files).map(([p,b])=>[p,hash(b)])));
const receipt={output,sourceHash,manifestHash:hash(files['manifest.json']),buildHash:hash(JSON.stringify(payload)),hashDefinition:'SHA256 ordered JSON payload map; provenance excluded',sources:ordered(sources),virtual:virtualHashes,content:content.sources,worker:worker.sources,files:payload,defaultOff:true,globalBGrants:1,formalS1:'DISABLED',hostMoving:'NOT_RUN',storageEngineReused:engine};
for(const [p,b]of Object.entries(files)){fs.mkdirSync(path.dirname(path.join(output,p)),{recursive:true});fs.writeFileSync(path.join(output,p),b,{flag:'wx'});}
fs.writeFileSync(output+'/provenance.json',JSON.stringify(receipt,null,2),{flag:'wx'});
fs.writeFileSync(dir+'build-receipt.json',JSON.stringify(receipt,null,2),{flag:'wx'});
fs.writeFileSync(dir+'virtual-source-manifest.json',JSON.stringify(virtualHashes,null,2),{flag:'wx'});
console.log(JSON.stringify({output,sourceHash,manifestHash:receipt.manifestHash,buildHash:receipt.buildHash,files:Object.keys(payload).length}));
