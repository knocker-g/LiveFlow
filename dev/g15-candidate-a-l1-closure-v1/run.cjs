'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const root=path.resolve(__dirname,'../..'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function inventory(dir=root,out=[]){for(const e of fs.readdirSync(dir,{withFileTypes:true})){
 const file=path.join(dir,e.name),rel=path.relative(root,file).replaceAll('\\','/');
 if(rel==='.git'||rel==='dev/g15-candidate-a-l1-closure-v1')continue;
 const s=fs.lstatSync(file);if(s.isSymbolicLink())out.push({path:rel,type:'LINK',target:fs.readlinkSync(file)});
 else if(s.isDirectory())inventory(file,out);else if(s.isFile())out.push({path:rel,type:'FILE',sha256:sha(fs.readFileSync(file))});
}return out;}
const head=fs.readFileSync(path.join(root,'.git/refs/heads/wip/g13-source-checkpoint-20261105'),'utf8').trim(),index=sha(fs.readFileSync(path.join(root,'.git/index')));
if(head!=='be5567c05e88b84a61800bc32cd2d16acf226765'||index!=='d678670c146640603e48d2c2a26770e6ae2f28c5df1c9ed1770850854fba4fc5')throw Error('BASELINE_DRIFT');
const before=inventory();fs.writeFileSync(path.join(__dirname,'baseline.json'),JSON.stringify({head,index,records:before}),{flag:'wx'});
const outputs={};
for(const [name,args]of [['red',['--red-mid-proof']],['green',[]]]){
 const r=cp.spawnSync(process.execPath,[path.join(__dirname,'test.cjs'),...args],{cwd:root,timeout:10000,encoding:'utf8'});
 fs.writeFileSync(path.join(__dirname,name+'.log'),r.stdout+r.stderr,{flag:'wx'});
 outputs[name]={exit:r.status,error:r.error?.message,report:JSON.parse(r.stdout.trim())};
}
const v=require('./virtual-source.cjs'),sourceHashes=[];
for(const file of ['src/acquisition-owner.js','src/production-content.js']){
 const raw=fs.readFileSync(path.join(root,file),'utf8'),dev=(file.includes('acquisition-owner')?v.owner:v.content)(raw.replaceAll('\r\n','\n'));
 const out=file.includes('acquisition-owner')?'owner.virtual.cjs':'content.virtual.cjs';
 fs.writeFileSync(path.join(__dirname,out),dev,{flag:'wx'});sourceHashes.push({path:file,raw:sha(raw),virtual:sha(dev),output:out});
}
const after=inventory(),preserved=JSON.stringify(before)===JSON.stringify(after)&&sha(fs.readFileSync(path.join(root,'.git/index')))===index;
const prior=JSON.parse(fs.readFileSync(path.join(root,'dev/g15-candidate-a-bounded-s-v1/evidence.json')));
const sourcePreserved=prior.sourceHashes.every(x=>sha(fs.readFileSync(path.join(root,x.path)))===x.sha256);
const evidence={phase:'G15-CANDIDATE-A-L1-CLOSURE-V1',head,index,preservation:{records:before.length,unchanged:preserved,priorProductHashesUnchanged:sourcePreserved},outputs,sourceHashes,
 fullL1:'DEV_SOURCE_LINKED_OFFLINE_ONLY',sourceEquivalence:'Actual modules plus explicit DEV virtual Owner/Content deltas; controlled Native/transport/Animation',
 globalSpent:{candidate:'global-spent.cjs',nativeIndexedDBAvailable:typeof globalThis.indexedDB!=='undefined',hostTransactions:'NOT_RUN',crossTabRestartCrashProof:'NOT_PROVEN',effects:0},
 successorOwner:'NOT_CREATED',build:'NOT_RUN',browser:'NOT_RUN',productFilesChanged:0,gitMutation:'NONE'};
fs.writeFileSync(path.join(__dirname,'evidence.json'),JSON.stringify(evidence,null,2),{flag:'wx'});
console.log(JSON.stringify({green:outputs.green.report.counts,greenExit:outputs.green.exit,redExit:outputs.red.exit,preservation:evidence.preservation,nativeIndexedDBAvailable:evidence.globalSpent.nativeIndexedDBAvailable}));
if(!preserved||!sourcePreserved||outputs.green.exit!==0||outputs.red.exit!==1)process.exitCode=1;
