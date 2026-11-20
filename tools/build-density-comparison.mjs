// DEV only. V1 instrumenters remain historical offline oracles.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {build as buildProduction,bundle} from './build-production.mjs';
import {currentRead,once} from './density-comparison/instrument-current.mjs';
const require=createRequire(import.meta.url),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {candidates,candidateC}=require('../test/fixtures/final-visual-candidates.js');
const {exactManifest}=require('../src/production-manifest.js');
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
export const PROFILE='ISOLATED_SOURCE_OBSERVATION_V2';
export const replaceOnce=once;
export const packageDigest=files=>hash(JSON.stringify(Object.keys(files).sort().map(p=>[p,hash(files[p])])));
export function verify(directory) {
 const p=JSON.parse(fs.readFileSync(path.join(directory,'provenance.json'))),files={};
 if(p.traceProfile!==PROFILE)throw Error('NOT_CURRENT_DEV_PROFILE');
 for(const [name,digest] of Object.entries(p.files)) {
  if(path.isAbsolute(name)||name.split(/[\\/]/).includes('..'))throw Error('Invalid package path');
  const bytes=fs.readFileSync(path.join(directory,name));if(hash(bytes)!==digest)throw Error('Package hash mismatch');files[name]=bytes;
 }
 const disk=fs.readdirSync(directory,{recursive:true}).filter(p=>fs.statSync(path.join(directory,p)).isFile()).map(p=>p.replaceAll('\\','/')).sort();
 if(JSON.stringify(disk)!==JSON.stringify([...Object.keys(files),'provenance.json'].sort()))throw Error('Unexpected package resource');
 if(packageDigest(files)!==p.packageDigest)throw Error('Package digest mismatch');
 const m=JSON.parse(files['manifest.json']);
 const id=hash(Buffer.from(m.key,'base64')).slice(0,32).replace(/[0-9a-f]/g,c=>String.fromCharCode(97+parseInt(c,16)));
 if(id!==p.extensionID||!exactManifest(m))throw Error('DEV identity/world/privilege drift');
 const expected=p.candidate==='B'?candidates[2].config:p.candidate==='D'?candidateC.config:null;
 if(!expected||JSON.stringify(p.config)!==JSON.stringify(expected))throw Error('DEV geometry configuration drift');
 if(Object.keys(p.content).some(p=>/page-state-main|replay-schema-probe|initial-authority-trace/.test(p)))throw Error('Historical MAIN in current graph');
 return {candidate:p.candidate,sourceSHA:p.sourceSHA,buildID:p.buildID,packageDigest:p.packageDigest,extensionID:id,traceProfile:p.traceProfile};
}
export function verifyComparison(packages) {
 if(packages.length!==2||packages[0].candidate!=='B'||packages[1].candidate!=='D'||
    packages[0].extensionID===packages[1].extensionID||packages[0].buildID===packages[1].buildID||
    packages[0].commonBuildID!==packages[1].commonBuildID)throw Error('DEV comparison identity drift');
 return packages.map(p=>verify(p.directory));
}
export function build(output=path.join(root,'build/current-dev'),options={}) {
 if(options.initialAuthorityTrace)throw Error('INITIAL_AUTHORITY_ORDER_V1 is HISTORICAL_OFFLINE, not a current loadable package');
 const resolved=path.resolve(output);
 if(!resolved.startsWith(path.join(root,'build')+path.sep)||fs.existsSync(resolved))throw Error('Use a fresh workspace build/ directory');
 const base=buildProduction(path.join(resolved,'production-base'));
 const sourceSHA=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 const inputNames=[...Object.keys(base.provenance.content),...Object.keys(base.provenance.worker),'tools/build-density-comparison.mjs','tools/density-comparison/current-observation.js','tools/density-comparison/instrument-current.mjs','test/fixtures/final-visual-candidates.js','manifest.json'];
 const inputs=Object.fromEntries([...new Set(inputNames)].sort().map(p=>[p,hash(fs.readFileSync(path.join(root,p)))]));
 const commonBuildID=hash(JSON.stringify({sourceSHA,inputs,profile:PROFILE})),packages=[];
 for(const candidate of ['B','D']) {
  const config=candidate==='B'?candidates[2].config:candidateC.config;
  const read=currentRead(config,p=>fs.readFileSync(path.join(root,p),'utf8'));
  const content=bundle('src/production-entry.js',read);
  const {publicKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
  const key=publicKey.export({type:'spki',format:'der'}),extensionID=hash(key).slice(0,32).replace(/[0-9a-f]/g,c=>String.fromCharCode(97+parseInt(c,16)));
  const manifest={...JSON.parse(fs.readFileSync(path.join(base.directory,'manifest.json'))),key:key.toString('base64'),name:'LiveFlow DEV '+candidate};
  const files=Object.fromEntries(Object.keys(base.provenance.files).map(p=>[p,fs.readFileSync(path.join(base.directory,p))]));
  files['dist/content.js']=Buffer.from(content.code);files['manifest.json']=Buffer.from(JSON.stringify(manifest,null,2)+'\n');
  const digest=packageDigest(files),buildID=hash(commonBuildID+candidate);
  const provenance={candidate,sourceSHA,commonBuildID,buildID,packageDigest:digest,extensionID,traceProfile:PROFILE,historicalProfile:'INITIAL_AUTHORITY_ORDER_V1:HISTORICAL_OFFLINE',config,inputs,content:content.sources,worker:base.provenance.worker,files:Object.fromEntries(Object.entries(files).map(([p,b])=>[p,hash(b)]))};
  const directory=path.join(resolved,candidate);
  for(const [p,bytes] of Object.entries(files)){const target=path.join(directory,p);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,bytes);}
  fs.writeFileSync(path.join(directory,'provenance.json'),JSON.stringify(provenance,null,2));packages.push({directory,...provenance});
 }
 verifyComparison(packages);return packages;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(JSON.stringify(process.argv[2]==='--verify'?verify(path.resolve(process.argv[3])):build(process.argv[2]).map(p=>verify(p.directory)),null,2));
