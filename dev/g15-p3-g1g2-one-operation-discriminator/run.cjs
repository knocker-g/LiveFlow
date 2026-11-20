'use strict';
const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const dir=__dirname,hash=x=>crypto.createHash('sha256').update(x).digest('hex'),tag=process.argv.find(x=>x.startsWith('--receipt='))?.split('=')[1]||'initial';
if(!/^[a-z]+$/.test(tag))throw Error('INVALID_RECEIPT');
function run(name,args,exit){const r=cp.spawnSync(process.execPath,[path.join(dir,'tests.cjs'),...args],{encoding:'utf8',timeout:10000,maxBuffer:3e6});fs.writeFileSync(path.join(dir,tag+'-'+name+'.json'),JSON.stringify({exit:r.status,signal:r.signal,error:r.error?.message??null,stdout:r.stdout,stderr:r.stderr},null,2)+'\n',{flag:'wx'});assert.equal(r.error,undefined);assert.equal(r.signal,null);assert.equal(r.status,exit,name);return r;}
const red=run('red',['--red-control'],1);assert.ok(red.stderr.includes('duplicate-fixed-effect-must-stay-one'));
const green=JSON.parse(run('green',[],0).stdout);assert.equal(green.rows.length,21);assert.equal(new Set(green.rows.map(x=>x.id)).size,21);assert.equal(new Set(green.witnesses).size,green.witnesses.length);assert.equal(green.rows.reduce((n,x)=>n+x.assertions,0),green.witnesses.length);
const instances=green.rows.flatMap(r=>r.instances),keys=['ports','workerUsedTransitions','couriers','dataReservations','extracts','dataReceipts','dataReceiptConsumes','ownerClaims','bootstrapPermits','liveReads','replayReads','newGrants','staleMutations'];
const totals=Object.fromEntries(keys.map(key=>[key,instances.reduce((n,x)=>n+x.metrics[key],0)]));
const files=['src/production-content.js','src/production-worker.js','src/acquisition-owner.js','src/native-facts.js','src/bootstrap-coordinator.js','src/bootstrap-extractor.js','src/bootstrap-contract.js'];
const e={phase:'G15-P3-G1G2-ONE-OPERATION-DISCRIMINATOR',status:'PARTIAL',date:'2026-11-15 JST',tests:green.rows,witnesses:green.witnesses,assertions:green.witnesses.length,fixtureInstances:instances.length,totals,
  sourceEquivalence:'PARTIAL: unchanged original Content start body; actual Worker one-shot flow with explicit proposed parser and observation hook; actual Courier/extractor/validator',adapter:green.adapterInfo,
  sourceHashes:files.map(file=>({file,sha256:hash(fs.readFileSync(path.resolve(dir,'../..',file)))})),
  logs:[tag+'-red.json',tag+'-green.json'],redExit:1,greenExit:0,semantic:green.semantic,semanticWitness:green.semanticWitness,ownerAdmission:green.ownerAdmission,
  developmentHistory:['initial-red.json contains a DEV wrapper syntax error, not the intended RED; initial runner correctly rejected its failure witness','syntaxfixed receipt retained; audited receipt replaces a literal mode comparison with explicit auditor-only semantic labels; no Product guard changed'],
  normative:{G1:'CHANGE_REQUIRED: no-iframe eligibility expands from zero to one script; pre-Owner reservation absent in Product',G2:'CHANGE_REQUIRED: no independent qualified UI-free admission issuer'},
  limitations:['Fake Browser sender/Port lifecycle and Original eligibility are fixture inputs, not Host proof','DATA-only command parser is a proposed replacement of real EXTRACT_V2 mode contract, not existing rights','No actual bootstrap permit, Owner claim, Live/Replay READ or successor grant executed','Replay zero is DATA classification and unchanged fixture position only','Worker failure/UNKNOWN retains original fixture state; durable restart recovery not proved','Public MAIN surfaces, C02/C03 and Native/Moving Host behavior not qualified','Port reset oracle repeats actual start; does not claim a reset API exists'],
  productSecurity:'NOT_QUALIFIED',moving:'NOT_TESTED',c02:'NOT_QUALIFIED',c03:'NOT_QUALIFIED'};
fs.writeFileSync(path.join(dir,'evidence-'+tag+'.json'),JSON.stringify(e,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({tests:green.rows.length,assertions:e.assertions,instances:instances.length,totals,redExit:1,greenExit:0}));
