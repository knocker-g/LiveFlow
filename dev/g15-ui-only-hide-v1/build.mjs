import fs from'node:fs';import path from'node:path';import crypto from'node:crypto';import{fileURLToPath}from'node:url';
import{bundle,productionManifest}from'../../tools/build-production.mjs';import{createReader}from'./reader.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url)),hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const output=path.join(root,'build/g15-ui-only-hide-v1-20261116');if(fs.existsSync(output))throw Error('FRESH_OUTPUT_REQUIRED');
const r=createReader(),content=bundle('src/production-entry.js',r.read),worker=bundle('src/worker-entry.js',r.read);
const manifest={...productionManifest(JSON.parse(fs.readFileSync(path.join(root,'manifest.json')))),name:'LiveFlow UI-only Hide ISOLATED DEV — NOT Native CLOSED'};
const files={'manifest.json':Buffer.from(JSON.stringify(manifest,null,4)+'\n'),'dist/content.js':Buffer.from(content.code),'dist/worker.js':Buffer.from(worker.code)};
for(const folder of['popup','icons','_locales'])for(const name of fs.readdirSync(path.join(root,folder),{recursive:true})){const p=path.join(root,folder,name);if(fs.statSync(p).isFile())files[folder+'/'+name.replaceAll('\\','/')]=fs.readFileSync(p);}
files['src/settings-core.js']=fs.readFileSync(path.join(root,'src/settings-core.js'));
for(const name of['control.html','control.mjs','README.md'])files['dev/ui-only/'+name]=fs.readFileSync(new URL(name,import.meta.url));
for(const name of['status.html','status.mjs'])files['dev/h1-g/'+name]=fs.readFileSync(path.join(root,'dev/g15-h1-g-native-reason',name));
files['dev/h1-g/policy.mjs']=Buffer.from('export const nativeReasons='+JSON.stringify(r.policy.nativeReasons)+';\nexport const ownerReasons='+JSON.stringify(r.policy.ownerReasons)+';\nexport const outcomes='+JSON.stringify(r.policy.outcomes)+';\n');
const inputs={};for(const f of new Set([...Object.keys(content.sources),...Object.keys(worker.sources)]))if(fs.existsSync(path.join(root,f)))inputs[f]=hash(fs.readFileSync(path.join(root,f)));
for(const f of ['tools/build-production.mjs','manifest.json',...Object.keys(r.inputs),
 ...['reader.mjs','diagnostic.cjs','receiver.cjs','status.html','status.mjs'].map(n=>'dev/g15-h1-g-native-reason/'+n),
 'dev/g15-gate-a-host-proof/dev-composition/reader.mjs',
 ...['hide.cjs','reader.mjs','build.mjs','control.html','control.mjs','README.md'].map(n=>'dev/g15-ui-only-hide-v1/'+n)])inputs[f]=hash(fs.readFileSync(path.join(root,f)));
const sources={inputs,virtual:Object.fromEntries(Object.entries(r.virtual).map(([p,t])=>[p,hash(t)])),content:content.sources,worker:worker.sources};
const configuration={id:'G15_UI_ONLY_HIDE_V1',default:'OFF',activation:'extension-owned per-tab boolean preference',nativeClose:false,S1:'DISABLED',AUTHORIZED_NEW_EFFECT:false,host:'NOT_RUN',productMoving:'NOT_QUALIFIED'};
files['dev/ui-only/config.json']=Buffer.from(JSON.stringify(configuration,null,2));
const hashes=Object.fromEntries(Object.entries(files).sort(([a],[b])=>a.localeCompare(b)).map(([p,b])=>[p,hash(b)]));
const receipt={output,sourceHash:hash(JSON.stringify(sources)),manifestHash:hash(files['manifest.json']),buildHash:hash(JSON.stringify(hashes)),configuration,sources,files:hashes};
files['provenance.json']=Buffer.from(JSON.stringify(receipt,null,2));fs.mkdirSync(output);
for(const[name,bytes]of Object.entries(files)){const p=path.join(output,name);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,bytes,{flag:'wx'});}
console.log(JSON.stringify({output,sourceHash:receipt.sourceHash,manifestHash:receipt.manifestHash,buildHash:receipt.buildHash,files:Object.keys(files).length,configuration}));
