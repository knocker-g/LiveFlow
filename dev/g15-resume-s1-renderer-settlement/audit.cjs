'use strict';
const fs=require('fs'),crypto=require('crypto'),cp=require('child_process');
const d=__dirname+'/',hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const base=JSON.parse(fs.readFileSync(d+'baseline.json'));
const allowed=['src/youtube-chat.js','test/g13-renderer-transaction.test.js','test/fixtures/production-integration.js'];
const reconstructed=[];
for(const p of allowed){
 let s=fs.readFileSync(p,'utf8');
 if(p.startsWith('src/')){const a=s.indexOf('                const retained = state.activeDanmaku.get(record.identity.token);'),z=s.indexOf('                record.cleaned = cleanupProven(record);',a);s=s.slice(0,a)+s.slice(z);}
 else if(p.includes('g13-renderer')){const a=s.indexOf('// Real Owner/Scope product lease'),z=s.indexOf("test('pre-L1 stale",a);s=s.slice(0,a)+s.slice(z);}
 else s=s.replace('disconnect: () => workerPort.disconnect(), ','').replace("INNERTUBE_CONTEXT:options.context || {hl:'en'}","INNERTUBE_CONTEXT:{hl:'en'}");
 const before=base.records.find(r=>r.path.replace(/^\.\//,'')===p);
 if(hash(s)!==before.sha256)throw Error('Preexisting delta not reconstructed: '+p);
 reconstructed.push({path:p,before:before.sha256,after:hash(fs.readFileSync(p)),priorBytesPreserved:true});
 fs.writeFileSync(d+p.replaceAll('/','_')+'.before',s,{flag:'wx'});
}
const unexpected=[];for(const r of base.records){const p=r.path.replace(/^\.\//,'');if(allowed.includes(p))continue;try{if(hash(fs.readFileSync(r.path))!==r.sha256)unexpected.push(p);}catch{unexpected.push(p);}}
const index=hash(fs.readFileSync('.git/index')),head=fs.readFileSync('.git/refs/heads/wip/g13-source-checkpoint-20261105','utf8').trim();
if(index!==base.index||head!==base.head||unexpected.length)throw Error(JSON.stringify({unexpected,index,head}));
const status=cp.execFileSync('git',['status','--porcelain=v1'],{encoding:'utf8'});
const evidence={phase:'G15-RESUME-S1',status:'PASS',scope:'Offline Source correction only; not Host cause or Moving qualification',head,index,baselineFiles:base.records.length,unexpected,changed:reconstructed,
 red:{log:'red-authoritative.tap',exit:1,tests:9,failed:4,controlsPassed:5,exactFailure:'CLEANUP_UNPROVEN while exact Product native UNSETTLED, node disconnected, lane removed'},
 green:{log:'green.tap',exit:0,tests:9,passed:9},regression:{product:{log:'product-regression.tap',exit:0,tests:22,includesNewTests:9},lifecycle:{log:'lifecycle-regression.tap',exit:0,tests:10},uniqueGreenTests:32,existingRegressionTests:23},
 fixtures:{actual:'Current production bridge / Owner / DEFERRED_PRIVATE Scope / product lease / Scheduler prepare / Renderer',controlled:'Existing DOM and Animation API doubles with native Node Promise; no Browser Animation',updates:['Optional schema-valid context input, existing default unchanged','Missing Port.disconnect supplied using same simulated paired Port disconnect']},
 earlierLogs:'red.tap/red-product.tap/red-product-valid-context.tap/red-qualified.tap/red-final.tap are retained development/debug logs; only red-authoritative.tap is final RED',
 invariants:['No fault cleared','Never-settle remains unresolved; cancel/repeated cleanup cannot complete','Node/lane/cleanup exception remains incomplete after actual settlement','Late A settlement leaves B Scope/native/node untouched','No new authority/controller/timer/transport'],
 hostCausality:'UNKNOWN',build:'NOT_RUN',browser:'NOT_RUN',gitMutation:'NONE',status};
fs.writeFileSync(d+'evidence.json',JSON.stringify(evidence,null,2),{flag:'wx'});
fs.writeFileSync(d+'result.md','# G15 RESUME S1\n\nOffline Source correction PASS; Host causality UNKNOWN, Security NOT_QUALIFIED, Moving HOST_NOT_QUALIFIED.\n\nActual Product bridge/Owner/Scope/renderer path reproduced four false CLEANUP_UNPROVEN failures. RED exit1; five safety controls passed. Same nine tests GREEN exit0 after a single confirmCleanup change. Product transaction file22 and selected lifecycle10 passed; unique tests32, existing regressions23. No Build/Browser/full suite.\n\nThe new branch recognizes only the exact retained Product record whose native is UNSETTLED and whose own node/lane visual cleanup is complete. It keeps record.cleaned=false and returns without terminal proof. Real native settlement and existing strict cleanupProven remain required. Unknown native, wrong ownership, surviving node/lane and exceptions do not receive the exemption. No faults are cleared.\n\nFixture corrections: old LEGACY Scope could not exercise cleanupPresentation; final tests use actual Production bridge DEFERRED_PRIVATE Scope. Existing production fixture needs a real paired disconnect method and explicitly schema-valid context for these tests. Default context remains unchanged. Early debug failures are retained but excluded from RED counts.\n\nPreservation: all preexisting nonallowed files hash checked; reverse-removing only this task additions reconstructs all three modified files byte-for-byte against the start hash. Prior dirty work preserved. HEAD/index unchanged.\n\nNext separately approved gate: source-hash-bound isolated Candidate A Build qualification with this Renderer delta, then observer-off A Moving / A→TOP→B smoke; no generic proof-program rerun. Host first-fault identity, ad terminal behavior, B Native and grant/spent remain unqualified. Existing old Build/evidence are not rewritten or promoted.\n',{flag:'wx'});
console.log(JSON.stringify({files:reconstructed,unexpected:0,preserved:base.records.length,index,uniqueGreenTests:32}));
