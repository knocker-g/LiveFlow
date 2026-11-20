import fs from'node:fs';import path from'node:path';import crypto from'node:crypto';import{fileURLToPath}from'node:url';
import{bundle,productionManifest}from'../../tools/build-production.mjs';import{createReader}from'./reader.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url)),hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const output=path.join(root,'build/g15-h1-g-native-reason-20261116');if(fs.existsSync(output))throw Error('FRESH_OUTPUT_REQUIRED');
const reader=createReader(),content=bundle('src/production-entry.js',reader.read),worker=bundle('src/worker-entry.js',reader.read);
if(Object.keys(worker.sources).some(p=>/acquisition-owner|chat-read-core|replay-control|scheduler-runtime/.test(p)))throw Error('WORKER_ACQUISITION_DEPENDENCY');
const manifest={...productionManifest(JSON.parse(fs.readFileSync(path.join(root,'manifest.json')))),name:'LiveFlow H1-G Native Reason ISOLATED DEV — OBSERVER AFFECTED'};
const files={'manifest.json':Buffer.from(JSON.stringify(manifest,null,4)+'\n'),'dist/content.js':Buffer.from(content.code),'dist/worker.js':Buffer.from(worker.code)};
for(const folder of['popup','icons','_locales'])for(const name of fs.readdirSync(path.join(root,folder),{recursive:true})){const p=path.join(root,folder,name);if(fs.statSync(p).isFile())files[folder+'/'+name.replaceAll('\\','/')]=fs.readFileSync(p);}
files['src/settings-core.js']=fs.readFileSync(path.join(root,'src/settings-core.js'));
for(const name of['status.html','status.mjs','README.md'])files['dev/h1-g/'+name]=fs.readFileSync(new URL(name,import.meta.url));
files['dev/h1-g/policy.mjs']=Buffer.from('export const nativeReasons='+JSON.stringify(reader.policy.nativeReasons)+';\nexport const ownerReasons='+JSON.stringify(reader.policy.ownerReasons)+';\nexport const outcomes='+JSON.stringify(reader.policy.outcomes)+';\n');
for(const name of['status.html','status.mjs'])files['dev/gate-a/'+name]=fs.readFileSync(path.join(root,'dev/g15-gate-a-host-proof/dev-composition',name));
const diskInputs={};for(const file of new Set([...Object.keys(content.sources),...Object.keys(worker.sources)]))if(fs.existsSync(path.join(root,file)))diskInputs[file]=hash(fs.readFileSync(path.join(root,file)));
for(const file of ['tools/build-production.mjs','manifest.json',...Object.keys(reader.inputs),
 'dev/g15-gate-a-host-proof/dev-composition/reader.mjs',
 ...['reader.mjs','diagnostic.cjs','receiver.cjs','build.mjs','status.html','status.mjs','README.md'].map(n=>'dev/g15-h1-g-native-reason/'+n)])diskInputs[file]=hash(fs.readFileSync(path.join(root,file)));
const sources={diskInputs,virtual:Object.fromEntries(Object.entries(reader.virtual).map(([p,t])=>[p,hash(t)])),selectedContent:content.sources,selectedWorker:worker.sources};
const configuration={compositionId:'H1_G_NATIVE_REASON_20261116',gateAEnabled:true,diagnosticEnabled:true,normalProductDiagnostic:false,S1:'DISABLED',AUTHORIZED_NEW_EFFECT:false,observerAffected:true,limits:{events:64,sequence:4096,queuedSnapshots:8,contexts:8,scopeCounter:65535},diagnosticPage:'dev/h1-g/status.html',host:'NOT_RUN'};
files['dev/h1-g/config.json']=Buffer.from(JSON.stringify(configuration,null,2));
const hashes=Object.fromEntries(Object.entries(files).sort(([a],[b])=>a.localeCompare(b)).map(([p,b])=>[p,hash(b)]));
const receipt={output,sourceHash:hash(JSON.stringify(sources)),manifestHash:hash(files['manifest.json']),buildHash:hash(JSON.stringify(hashes)),configuration,sources,files:hashes,
 captures:['Native denied reason before returning failed sample','Native successful sample before return','Owner phase TERMINAL / exact code assignment','first Parent revocation notification'],policy:reader.policy};
files['provenance.json']=Buffer.from(JSON.stringify(receipt,null,2));fs.mkdirSync(output);
for(const[name,bytes]of Object.entries(files)){const p=path.join(output,name);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,bytes,{flag:'wx'});}
console.log(JSON.stringify({output,sourceHash:receipt.sourceHash,manifestHash:receipt.manifestHash,buildHash:receipt.buildHash,files:Object.keys(files).length,configuration}));
