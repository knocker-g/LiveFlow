import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {fileURLToPath}from'node:url';
import {build}from'../../../tools/build-production.mjs';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const output=path.join(root,'build/g15-gate-a-host-preflight-20261116');
if(fs.existsSync(output))throw Error('FRESH_OUTPUT_REQUIRED');
const built=build(output); // Current worktree, no virtual Product transformation.
const original=JSON.parse(fs.readFileSync(path.join(output,'manifest.json'),'utf8'));
const manifest={...original,name:'LiveFlow Gate A ISOLATED DEV — DEFAULT OFF'};
fs.writeFileSync(path.join(output,'manifest.json'),JSON.stringify(manifest,null,4)+'\n');
const devInputs={};
for(const name of ['contract.mjs','ledger.mjs','worker.mjs','content.mjs','README.md']){
 const input='dev/g15-gate-a-host-proof/'+name,bytes=fs.readFileSync(path.join(root,input));
 const dest=path.join(output,'dev/gate-a',name);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,bytes,{flag:'wx'});devInputs[input]=hash(bytes);
}
const config={featureFlagDefault:false,S1:'DISABLED',AUTHORIZED_NEW_EFFECT:false,
 activation:'NONE; assets are dormant, no entrypoint wiring or public toggle',
 hostTransport:'NOT_RUN',hostPersistence:'NOT_RUN',productSecurity:'NOT_QUALIFIED',productMoving:'NOT_TESTED'};
fs.writeFileSync(path.join(output,'dev/gate-a/config.json'),JSON.stringify(config,null,2),{flag:'wx'});
const provenance=built.provenance;
provenance.mode='GATE_A_DEV_DEFAULT_OFF';provenance.devInputs=devInputs;
provenance.buildScript={file:'dev/g15-gate-a-host-proof/build-preflight/build.mjs',sha256:hash(fs.readFileSync(fileURLToPath(import.meta.url)))};
provenance.configuration=config;
function walk(directory,prefix=''){const rows=[];for(const e of fs.readdirSync(directory,{withFileTypes:true})){const rel=prefix+e.name;if(e.isDirectory())rows.push(...walk(path.join(directory,e.name),rel+'/'));else if(rel!=='provenance.json')rows.push([rel,hash(fs.readFileSync(path.join(directory,e.name)))]);}return rows;}
provenance.files=Object.fromEntries(walk(output).sort(([a],[b])=>a.localeCompare(b)));
fs.writeFileSync(path.join(output,'provenance.json'),JSON.stringify(provenance,null,2));
const sourceManifest={content:provenance.content,worker:provenance.worker,devInputs,buildScript:provenance.buildScript};
const receipt={output,sourceManifestHash:hash(JSON.stringify(sourceManifest)),outputManifestHash:hash(JSON.stringify(provenance.files)),files:Object.keys(provenance.files).length,configuration:config};
console.log(JSON.stringify(receipt));
