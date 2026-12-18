'use strict';
const a=require('node:assert/strict'),{apply,sha}=require('./compose.cjs'),vm=require('node:vm');
const input=require('node:fs').readFileSync(process.argv[2],'utf8'),output=apply(input);
a.equal(sha(output),'c5c00bd533d61578666810dc055b8078ebc3593f736ae36ab60ce94a491ac0ce');
new vm.Script(output);
function extract(code){
 const defs=['DANMAKU_MAX_BATCH_SPREAD_MS','DANMAKU_TARGET_DURATION_MS'].map(k=>code.match(new RegExp('const '+k+' = [0-9]+;'))[0]);
 return new Function(defs.join('\n')+code.slice(code.indexOf('function classifyLiveEdgeProximity'),code.indexOf('function computeLivePresentationAccounting'))+'return [classifyLiveEdgeProximity,reduceLivePresentationResumeGate]')();
}
const [before]=extract(input),[after,gate]=extract(output);
const range=end=>({start:0,end}),sample=(end,time)=>({currentTime:time,seekable:[range(120)],buffered:[range(end)]});
for(const end of [119.999,119.5,119.2]){
 const f=sample(end,118);
 a.equal(before(f),'BEHIND_LIVE');a.equal(after(f),'NEAR_LIVE_EDGE');
 a.ok(gate(true,'BATCH',after(f)).allowLaunch);
}
for(const f of [sample(119.199,118),sample(119.999,111.999),sample(70,60),sample(110,109)])a.equal(after(f),'BEHIND_LIVE');
a.equal(after(sample(119,119.5)),'UNKNOWN');
a.equal(after({currentTime:118,seekable:[range(119),{start:119.2,end:120}],buffered:[range(119.5)]}),'BEHIND_LIVE');
for(const e of ['PAUSE','SEEKING'])a.equal(gate(false,e).allowLaunch,false);
console.log('Verified composition and presentation gates');
