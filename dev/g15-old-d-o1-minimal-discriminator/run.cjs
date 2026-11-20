'use strict';
const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const dir=__dirname,hash=x=>crypto.createHash('sha256').update(x).digest('hex');
function run(name,args,expected){
  const r=cp.spawnSync(process.execPath,[path.join(dir,'fixture.cjs'),...args],{encoding:'utf8',timeout:10000,maxBuffer:2e6});
  fs.writeFileSync(path.join(dir,name+'.json'),JSON.stringify({exit:r.status,signal:r.signal,error:r.error?.message??null,stdout:r.stdout,stderr:r.stderr},null,2)+'\n',{flag:'wx'});
  assert.equal(r.error,undefined);assert.equal(r.signal,null);assert.equal(r.status,expected);
  return r;
}
const pass=JSON.parse(run('scoped-comparison',[],0).stdout);
assert.equal(new Set(pass.witnesses).size,pass.witnesses.length,'unique assertion witnesses');
const negative=run('semantic-rejection-control',['--deliberate-failure'],1);
assert.ok(negative.stderr.includes('CONTROL.fake-B-must-reject'),'intentional security rejection assertion fails outside callbacks');
const before=JSON.parse(fs.readFileSync(path.join(dir,'baseline-before.json')));
const checked=before.records.map(r=>{
  const kind=fs.existsSync(r.path)?fs.statSync(r.path).isFile()?'file':'directory':'absent';
  const after=kind==='file'?hash(fs.readFileSync(r.path)):null;
  return {path:r.path,before:r.sha256,after,kind,unchanged:kind===r.kind&&after===r.sha256};
});
assert.ok(checked.every(x=>x.unchanged),'existing paths/hashes preserved');
const git=(...a)=>cp.execFileSync('git',['-c','core.autocrlf=false',...a],{encoding:'utf8'});
const control={head:git('rev-parse','HEAD').trim(),branch:git('branch','--show-current').trim(),index:hash(fs.readFileSync('.git/index')),staged:git('diff','--cached','--name-only')};
for(const k of Object.keys(control))assert.equal(control[k],before[k],k+' unchanged');
const evidence={phase:'G15-OLD-D-O1-MINIMAL-DISCRIMINATOR',historicalSHA:'12fa14837dbac18fe56469ae85ccd15174f410e6',
  sourceEquivalence:'PARTIAL: exact historical lifecycle/Live loop/guards; mock normalized performRead and diagnostic dependencies',
  baseline:control,checked,trackedDirty:before.dirty.length,
  scenarios:3,witnesses:pass.witnesses,assertions:pass.witnesses.length,
  direct:pass.initial,genuine:pass.genuine,fake:pass.fake,sourceHashes:pass.sourceHashes,extractions:pass.extractions,reusedEvidence:pass.reusedEvidence,
  limits:pass.limitations,classification:pass.classification,
  expectedFailure:{exit:negative.status,witness:'CONTROL.fake-B-must-reject'},
  developmentFailures:[{exit:1,reason:'Missing historical message type constants',countedAsEvidence:false},{exit:1,reason:'Auditor semantic variable shadowed fs import during report serialization',countedAsEvidence:false}],
  globalNetworkEffectBound:'UNKNOWN; only one initial operation and two-operation journeys measured',
  complexity:'INCONCLUSIVE',security:'NOT_QUALIFIED',moving:'NOT_TESTED',network:false,browser:false,build:false};
fs.writeFileSync(path.join(dir,'evidence.json'),JSON.stringify(evidence,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({scenarios:3,assertions:pass.witnesses.length,initialDispatches:pass.initial.dispatches.length,genuineDispatches:pass.genuine.dispatches.length,
  fakeDispatches:pass.fake.dispatches.length,genuineCommits:pass.genuine.commits,fakeCommits:pass.fake.commits,
  negativeExit:negative.status,preexistingPathsChanged:checked.filter(x=>!x.unchanged).length}));
