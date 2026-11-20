import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {fileURLToPath}from'node:url';
import {bundle,productionManifest}from'../../../tools/build-production.mjs';import {createReader}from'./reader.mjs';
const root=fileURLToPath(new URL('../../../',import.meta.url)),hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const output=path.join(root,'build/g15-gate-a-dev-composition-20261116');if(fs.existsSync(output))throw Error('FRESH_OUTPUT_REQUIRED');
const reader=createReader(),content=bundle('src/production-entry.js',reader.read),worker=bundle('src/worker-entry.js',reader.read);
if(Object.keys(worker.sources).some(p=>/acquisition-owner|chat-read-core|replay-control|scheduler-runtime/.test(p)))throw Error('WORKER_ACQUISITION_DEPENDENCY');
const rawManifest=fs.readFileSync(path.join(root,'manifest.json')),manifest={...productionManifest(JSON.parse(rawManifest)),name:'LiveFlow Gate A ENABLED ISOLATED DEV'};
const files={'manifest.json':Buffer.from(JSON.stringify(manifest,null,4)+'\n'),'dist/content.js':Buffer.from(content.code),'dist/worker.js':Buffer.from(worker.code)};
for(const folder of ['popup','icons','_locales'])for(const name of fs.readdirSync(path.join(root,folder),{recursive:true})){const p=path.join(root,folder,name);if(fs.statSync(p).isFile())files[folder+'/'+name.replaceAll('\\','/')]=fs.readFileSync(p);}
files['src/settings-core.js']=fs.readFileSync(path.join(root,'src/settings-core.js'));
for(const name of ['status.html','status.mjs','README.md'])files['dev/gate-a/'+name]=fs.readFileSync(new URL(name,import.meta.url));
const normalDiskInputs={};for(const name of new Set([...Object.keys(content.sources),...Object.keys(worker.sources)]))if(fs.existsSync(path.join(root,name)))normalDiskInputs[name]=hash(fs.readFileSync(path.join(root,name)));
const devInputs={...Object.fromEntries(Object.entries(reader.inputs).map(([p,t])=>[p,hash(t)]))};
for(const file of ['dev/g15-gate-a-host-proof/dev-composition/reader.mjs','dev/g15-gate-a-host-proof/dev-composition/build.mjs','dev/g15-gate-a-host-proof/dev-composition/README.md','dev/g15-gate-a-host-proof/dev-composition/status.html','dev/g15-gate-a-host-proof/dev-composition/status.mjs','tools/build-production.mjs','manifest.json'])devInputs[file]=hash(fs.readFileSync(path.join(root,file)));
const sources={normalDiskInputs,devInputs,virtual:Object.fromEntries(Object.entries(reader.virtual).map(([p,t])=>[p,hash(t)])),selectedContent:content.sources,selectedWorker:worker.sources};
const configuration={compositionId:'GATE_A_ISOLATED_DEV_20261116',gateAEnabled:true,normalProductDefaultOff:true,S1:'DISABLED',AUTHORIZED_NEW_EFFECT:false,activation:'fixed isolated bundle selection only; no page/DOM/URL toggle',hostTransport:'NOT_RUN',hostPersistence:'NOT_RUN'};
files['dev/gate-a/config.json']=Buffer.from(JSON.stringify(configuration,null,2));
const hashes=Object.fromEntries(Object.entries(files).sort(([a],[b])=>a.localeCompare(b)).map(([p,b])=>[p,hash(b)]));
const receipt={output,sourceHash:hash(JSON.stringify(sources)),manifestHash:hash(files['manifest.json']),buildHash:hash(JSON.stringify(hashes)),configuration,sources,files:hashes,
 transformations:['ESM DEV modules converted to closed CJS factories by fixed mapping','isolated Worker entry supplies createWorkerGate','isolated Content startProduction factory supplies createContentGate; disk Product unchanged']};
files['provenance.json']=Buffer.from(JSON.stringify(receipt,null,2));
fs.mkdirSync(output);for(const [name,bytes]of Object.entries(files)){const p=path.join(output,name);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,bytes,{flag:'wx'});}
console.log(JSON.stringify({output,sourceHash:receipt.sourceHash,manifestHash:receipt.manifestHash,buildHash:receipt.buildHash,files:Object.keys(files).length,configuration}));
