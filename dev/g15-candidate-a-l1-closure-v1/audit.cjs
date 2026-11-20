'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const prior=JSON.parse(fs.readFileSync(path.join(__dirname,'evidence.json'))),runs={};
for(const [name,args]of [['red-audited',['--red-mid-proof']],['green-audited',[]]]){
 const r=cp.spawnSync(process.execPath,[path.join(__dirname,'test.cjs'),...args],{cwd:root,timeout:10000,encoding:'utf8'});
 fs.writeFileSync(path.join(__dirname,name+'.log'),r.stdout+r.stderr,{flag:'wx'});runs[name]={exit:r.status,report:JSON.parse(r.stdout)};
}
const storage=require('./global-spent.cjs').createGlobalSpent({indexedDB:globalThis.indexedDB,validateQualifiedB:()=>false,recognizeFullL1:()=>null});
(async()=>{
 const controls={update:await storage.provisionFromBrowserInstall({reason:'update'}),missingNativeInstall:await storage.provisionFromBrowserInstall({reason:'install'}),unqualified:await storage.claim({},{}),nativeAvailable:typeof indexedDB!=='undefined'};
 assert.equal(controls.update,'DENY');assert.equal(controls.missingNativeInstall,'UNKNOWN_DENY');assert.equal(controls.unqualified.status,'DENY');
 const baseline=JSON.parse(fs.readFileSync(path.join(__dirname,'baseline.json')));
 const changes=baseline.records.filter(r=>{const file=path.join(root,r.path);if(!fs.existsSync(file))return true;const s=fs.lstatSync(file);return r.type==='LINK'?(!s.isSymbolicLink()||fs.readlinkSync(file)!==r.target):(!s.isFile()||sha(fs.readFileSync(file))!==r.sha256);});
 const index=sha(fs.readFileSync(path.join(root,'.git/index'))),head=fs.readFileSync(path.join(root,'.git/refs/heads/wip/g13-source-checkpoint-20261105'),'utf8').trim();
 const syntax=['coordinator.cjs','virtual-source.cjs','global-spent.cjs','owner.virtual.cjs','content.virtual.cjs','test.cjs'].map(file=>({file,exit:cp.spawnSync(process.execPath,['--check',path.join(__dirname,file)]).status}));
 const files=fs.readdirSync(__dirname).filter(f=>fs.statSync(path.join(__dirname,f)).isFile()).map(file=>({file,sha256:sha(fs.readFileSync(path.join(__dirname,file)))}));
 const result={...prior,status:'PARTIAL',fullL1:'QUALIFIED_FOR_TESTED_DEV_SOURCE_COMPOSITION_ONLY',runs,storageReadinessControls:{...controls,assertions:3,meaning:'fail-closed only; no native transaction executed'},syntax,
 preservation:{preexistingRecords:baseline.records.length,changedPaths:changes,headUnchanged:head===baseline.head,indexUnchanged:index===baseline.index},files,
 nextBlocker:'Native installation-global strict-IDB initialization/commit/concurrent-tab/restart proof not executed; no B effect authorized from this offline receipt alone'};
 fs.writeFileSync(path.join(__dirname,'evidence-audited.json'),JSON.stringify(result,null,2),{flag:'wx'});
 assert.equal(changes.length,0);assert.equal(index,baseline.index);assert.equal(head,baseline.head);assert(syntax.every(x=>x.exit===0));assert.equal(runs['green-audited'].exit,0);assert.equal(runs['red-audited'].exit,1);
 console.log(JSON.stringify({green:runs['green-audited'].report.counts,redExit:runs['red-audited'].exit,greenExit:runs['green-audited'].exit,storageControls:controls,preserved:baseline.records.length,changed:changes.length,filesCreated:files.length+1,syntax:syntax.length}));
})().catch(e=>{console.error(e);process.exitCode=1;});
