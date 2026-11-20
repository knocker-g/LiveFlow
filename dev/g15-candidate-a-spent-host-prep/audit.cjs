'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm'),assert=require('node:assert/strict'),cp=require('node:child_process');
const root=path.resolve(__dirname,'../..'),hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const baseline=JSON.parse(fs.readFileSync(path.join(__dirname,'baseline.json'))),receipt=JSON.parse(fs.readFileSync(path.join(__dirname,'build-receipt-audited.json'))),output=receipt.output;
const manifest=JSON.parse(fs.readFileSync(path.join(output,'manifest.json'))),worker=fs.readFileSync(path.join(output,'worker.js'),'utf8');
let checks=0;function check(v,label){checks++;assert.ok(v,label);}
check(Object.entries(receipt.files).every(([p,h])=>hash(fs.readFileSync(path.join(output,p)))===h),'payload hashes');
check(hash(JSON.stringify(receipt.files))===receipt.buildHash,'build-map hash');
check(Object.entries(receipt.inputs).every(([p,h])=>hash(fs.readFileSync(path.join(root,p)))===h),'source input hashes');
check(hash(JSON.stringify(receipt.inputs))===receipt.sourceHash,'source-map hash');
check(hash(fs.readFileSync(path.join(output,'manifest.json')))===receipt.manifestHash,'manifest hash');
check(worker.includes(fs.readFileSync(path.join(root,'dev/g15-candidate-a-l1-closure-v1/global-spent.cjs'),'utf8')),'exact original engine bytes');
check(!manifest.content_scripts&&!manifest.host_permissions&&!manifest.externally_connectable&&manifest.permissions.join(',')==='storage','no acquisition entry/permission');
check(manifest.incognito==='not_allowed','regular-profile storage scope only');
const syntaxes=['diagnostic.cjs','test.cjs','diagnostic.js','build.mjs','audit.cjs'].map(file=>({file,exit:cp.spawnSync(process.execPath,['--check',path.join(__dirname,file)]).status}));
check(syntaxes.every(x=>x.exit===0),'static syntax');
let listener,install;const api={runtime:{id:'a'.repeat(32),getURL:p=>'chrome-extension://'+'a'.repeat(32)+'/'+p,onMessage:{addListener:f=>listener=f},onInstalled:{addListener:f=>install=f}}};
const context=vm.createContext({chrome:api,indexedDB:undefined,URL,setTimeout,clearTimeout,crypto:{randomUUID:()=> 'VM_ONLY_NOT_HOST'}});
new vm.Script(worker).runInContext(context,{timeout:1000});check(typeof listener==='function'&&typeof install==='function','packaged Worker registers diagnostics only');
const payload=new vm.Script("({channel:'LF_G15_SPENT_STORAGE_ONLY_V1',kind:'UNAVAILABLE',request:1})").runInContext(context);
(async()=>{
 const response=await new Promise(resolve=>listener(payload,{id:api.runtime.id,url:api.runtime.getURL('diagnostic.html'),origin:'chrome-extension://'+api.runtime.id,frameId:0},resolve));
 check(response.status==='UNKNOWN_DENY'&&response.controlPassed&&response.B_EFFECTS===0,'packaged missing-IDB path denies');
 const changed=baseline.records.filter(r=>{const p=path.join(root,r.path);if(!fs.existsSync(p))return true;const s=fs.lstatSync(p);return r.type==='LINK'?(!s.isSymbolicLink()||fs.readlinkSync(p)!==r.target):(!s.isFile()||hash(fs.readFileSync(p))!==r.sha256);});
 check(changed.length===0,'all preexisting paths preserved');
 const head=fs.readFileSync(path.join(root,'.git',baseline.ref.slice(5)),'utf8').trim(),index=hash(fs.readFileSync(path.join(root,'.git/index')));
 check(head===baseline.head&&index===baseline.index&&fs.readFileSync(path.join(root,'.git/HEAD'),'utf8').trim()===baseline.ref,'git metadata unchanged');
 const known=new Set(baseline.records.map(r=>r.path)),added=[];
 function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name),r=path.relative(root,p).replaceAll('\\','/');if(r==='.git')continue;const s=fs.lstatSync(p);if(s.isDirectory()&&!s.isSymbolicLink())walk(p);else if(!known.has(r))added.push(r);}}
 walk(root);check(added.every(r=>r.startsWith('dev/g15-candidate-a-spent-host-prep/')||r.startsWith('build/g15-candidate-a-spent-host-prep-20261116/')||r.startsWith('build/g15-candidate-a-spent-host-prep-r2-20261116/')),'new paths confined to authorized outputs');
 const evidence={phase:'G15-CANDIDATE-A-SPENT-HOST-PREP',status:'PREPARED_HOST_NOT_RUN',build:receipt,
 preservation:{preexisting:baseline.records.length,changedPaths:changed,head,index,branch:baseline.ref,addedPaths:added},
 validation:{staticAndPackageChecks:checks,syntaxes,packagedWorkerVM:'PASS, fake runtime + absent IDB only'},
 host:{nativeIDB:'NOT_RUN',crossTabNativeAtomicity:'NOT_RUN',strictNativeCommit:'NOT_RUN',workerRestart:'NOT_RUN',crashPowerLoss:'NOT_RUN'},
 scope:{BEffects:0,BRead:0,BOwner:0,ProductFilesChanged:0,GitMutation:'NONE',network:'NOT_RUN',browser:'NOT_RUN',permissions:'storage only, reduced from Product'},
 limitations:['diagnostic database name differs intentionally; native IDB request/transaction path unchanged','diagnostic gate attestations are test-only, never B authority','one ordinary restart does not prove power-loss or durable UNKNOWN semantics','superseded unsuffixed Build retained; install only r2'],
 next:'With separate BROWSER_READY, manually install distinct diagnostic extension and execute README one-run race/readback/restart procedure; never reset DB'};
 fs.writeFileSync(path.join(__dirname,'evidence.json'),JSON.stringify(evidence,null,2),{flag:'wx'});
 console.log(JSON.stringify({checks,preserved:baseline.records.length,changed:changed.length,build:output,buildHash:receipt.buildHash,newFilesBeforeReport:added.length}));
})().catch(e=>{console.error(e);process.exitCode=1;});
