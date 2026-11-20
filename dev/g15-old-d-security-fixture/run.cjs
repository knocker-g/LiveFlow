'use strict';
const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path'),assert=require('node:assert/strict');
const dir=__dirname,oracle=path.join(dir,'oracle.cjs');
const runs=[];
function execute(name,args,exit,witness) {
  const output=cp.spawnSync(process.execPath,[oracle,...args],{encoding:'utf8',timeout:10000,maxBuffer:2e6});
  const row={name,args,status:output.status,signal:output.signal,error:output.error?.message??null,stdout:output.stdout,stderr:output.stderr};
  fs.writeFileSync(path.join(dir,name+'.json'),JSON.stringify(row,null,2)+'\n',{flag:'wx'});
  assert.equal(output.error,undefined,name+' bounded execution');assert.equal(output.signal,null,name+' no signal');assert.equal(output.status,exit,name+' exit');
  if(witness)assert.ok(output.stderr.includes(witness),name+' exact intentional failure');
  runs.push({name,status:output.status,expectedExit:exit,expectedWitness:witness??null});return output;
}
const green=JSON.parse(execute('candidate-green',[],0).stdout);
assert.equal(green.rows.length,12);assert.equal(new Set(green.rows.map(x=>x.id)).size,12);
assert.equal(new Set(green.witnesses).size,green.witnesses.length);
for(const family of ['T1','T2','T3','T4'])execute('guard-disabled-'+family,['--negative='+family],1,'MUTANT.'+family+'.');
const restored=JSON.parse(execute('guards-restored',[],0).stdout);
assert.deepEqual(restored.rows,green.rows);assert.deepEqual(restored.witnesses,green.witnesses);
const before=JSON.parse(fs.readFileSync(path.join(dir,'baseline-before.json'),'utf8'));
const crypto=require('node:crypto'),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const changed=before.records.filter(r=>{
  const kind=fs.existsSync(r.path)?fs.statSync(r.path).isFile()?'file':'directory':'absent';
  return kind!==r.kind||(kind==='file'&&hash(fs.readFileSync(r.path))!==r.sha256);
});
const git=(...a)=>cp.execFileSync('git',['-c','core.autocrlf=false',...a],{encoding:'utf8'});
const control={head:git('rev-parse','HEAD').trim(),branch:git('branch','--show-current').trim(),index:hash(fs.readFileSync('.git/index')),staged:git('diff','--cached','--name-only')};
const newPaths=git('ls-files','--others','--exclude-standard','-z').split('\0').filter(Boolean).filter(x=>!before.untracked.includes(x));
assert.deepEqual(changed,[],'every existing tracked/untracked file preserved');
for(const k of Object.keys(control))assert.equal(control[k],before[k],k+' preserved');
assert.ok(newPaths.every(p=>p.startsWith('dev/g15-old-d-security-fixture/')),'new file allowlist');
const evidence={phase:'G15-OLD-D-SECURITY-ORACLE-ISOLATED-DEV',historicalSHA:'12fa14837dbac18fe56469ae85ccd15174f410e6',baseline:control,
  trackedDirty:before.dirty.length,preexistingRecords:before.records.length,existingChanges:changed,newPathsAtCheck:newPaths,
  sourceEquivalence:'PARTIAL: exact functions; explicit dependency spies; no full acquisition graph proof',
  tests:green.rows,witnesses:green.witnesses,assertionCount:green.witnesses.length,runs,
  sourceHashes:green.hashes,boundaries:[...new Map(green.boundaries.map(x=>[x.path+':'+x.symbol,x])).values()],
  initialHarnessFailure:{exit:1,reason:'Missing diagnostic publication dependency publishReplayScopeSnapshot',resolution:'Explicit diagnostic-only noop dependency, not removal of any source guard',countedAsPass:false},
  familySecurity:{T1:'FAIL: forged STOP disables loop; matching forged READ reaches one simulated pending POST',T2:'FAIL: forged matching batch accepted; forged invalidation ratchets state',T3:'FAIL: public probe mutates fetch/XHR; diagnostic arm/run NOT_EXECUTED',T4:'FAIL: arbitrary HTTPS accepted at actual image setters'},
  candidateStatus:'LOCAL_GUARDS_ONLY; private producer and full continuity not established',limitations:green.limitations,
  actualNetwork:false,browser:false,build:false,productChanged:false,oldBuildProvenance:'UNKNOWN'};
fs.writeFileSync(path.join(dir,'evidence.json'),JSON.stringify(evidence,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({tests:green.rows.length,assertions:green.witnesses.length,negativeControls:runs.filter(x=>x.status===1).length,existingFilesChanged:changed.length,sourceEquivalence:evidence.sourceEquivalence}));
