'use strict';
const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const dir=__dirname,hash=x=>crypto.createHash('sha256').update(x).digest('hex'),receipt=process.argv.find(x=>x.startsWith('--receipt='))?.split('=')[1],prefix=receipt?receipt+'-':process.argv.includes('--final')?'final-':'';
if(receipt&&!/^[a-z]+$/.test(receipt))throw Error('Invalid receipt label');
function child(name,args,exit){const r=cp.spawnSync(process.execPath,[path.join(dir,'tests.cjs'),...args],{encoding:'utf8',timeout:10000,maxBuffer:3e6});fs.writeFileSync(path.join(dir,prefix+name+'.json'),JSON.stringify({exit:r.status,signal:r.signal,error:r.error?.message??null,stdout:r.stdout,stderr:r.stderr},null,2)+'\n',{flag:'wx'});assert.equal(r.error,undefined);assert.equal(r.signal,null);assert.equal(r.status,exit,name);return r;}
const red=child('red-reservation-disabled',['--red-control'],1);assert.ok(red.stderr.includes('RED-reservation-disabled:duplicate-must-not-extract-twice'));
const green=JSON.parse(child('green-restored',[],0).stdout);assert.equal(new Set(green.rows.map(r=>r.id)).size,green.rows.length);assert.equal(new Set(green.witnesses).size,green.witnesses.length);assert.equal(green.rows.reduce((n,r)=>n+r.assertions,0),green.witnesses.length);
const sources=['src/bootstrap-extractor.js','src/bootstrap-contract.js','src/bootstrap-coordinator.js','src/native-facts.js','src/production-content.js','src/production-worker.js','src/acquisition-owner.js'];
const observations=green.rows.flatMap(r=>r.observed.additionalFixture?[r.observed,r.observed.additionalFixture]:[r.observed]);
const totals=observations.reduce((a,r)=>{for(const k of ['extractions','readDispatch','ownerIssuance','grantIssuance','staleMutations'])a[k]=(a[k]||0)+(r.metrics[k]||0);return a;},{});
assert.equal(totals.readDispatch,0);assert.equal(totals.ownerIssuance,0);assert.equal(totals.grantIssuance,0);assert.equal(totals.staleMutations,0);
const e={phase:'G15-P3-PRE-OWNER-DATA-ISOLATED-DEV',status:'PARTIAL',date:'2026-11-15 JST',classification:green.classification,
  baseline:'baseline-before.json',sourceEquivalence:'PARTIAL: actual extractor, validators and Courier; proposed reservation/eligibility/freshness/private receipt adapters',
  sources:sources.map(file=>({file,sha256:hash(fs.readFileSync(path.resolve(dir,'../..',file)))})),
  tests:green.rows,fixtureInstances:observations.length,assertions:green.witnesses.length,witnesses:green.witnesses,totals,red:{exit:1,witness:'RED-reservation-disabled:duplicate-must-not-extract-twice'},
  finalLogs:[prefix+'red-reservation-disabled.json',prefix+'green-restored.json'],developmentFailure:{reason:'Seven cross-epoch invariant witness names repeated for two fixture identities; integrity check failed',resolution:'Distinct A/B witness namespaces; original logs preserved and excluded from final receipt'},supersedes:receipt?'evidence.json: prior local draft counted only one fixture from the cross-epoch case; audited receipt includes both':'NONE',
  replayZero:green.replayZero,
  ownerAdmission:'BLOCKED; no independent admission authority provided, no Owner/READ capability passed to DATA consumer',
  originalBudget:'CONTRACT_CHANGE_REQUIRED; production Worker requires EXTRACT_V2 nativeMode; existing permit is mode-bound Owner-owned, no pre-Owner DATA reservation',
  assumptions:['Browser sender/Original eligibility are explicitly simulated input, not real authentication',
    'Reservation ledger is fixture memory only; crash tests preserve original local spent latch, not real restart durability',
    'Freshness uses explicit fixture Document/epoch/route/target/root/video state, not semantic video authenticity',
    'Actual VM extract result is JSON-cloned locally, not Host structured-clone proof',
    'Plausible forged snapshot can produce DATA under already-simulated eligibility; no Owner or READ authority follows',
    'Replay zero checks only DATA classification and unchanged fixture media position, not scheduler/cadence or Moving'],
  execution:{browser:false,network:false,build:false,productModified:false,priorSuitesRerun:false}};
fs.writeFileSync(path.join(dir,receipt?'evidence-'+receipt+'.json':'evidence.json'),JSON.stringify(e,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({tests:green.rows.length,assertions:green.witnesses.length,totals,redExit:1,classification:e.classification}));
