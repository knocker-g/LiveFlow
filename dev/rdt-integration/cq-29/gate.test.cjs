'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {apply,sha}=require('./compose.cjs');
const result=apply(fs.readFileSync(process.argv[2],'utf8'));
assert.equal(sha(result),'6d7ca0738bb6a0a7cb6b87196efa3ec7576a147c78c19a549db20d2bd4f8c799');
new vm.Script(result);
function extract(name,next){
 const start=result.indexOf('function '+name+'('),end=result.indexOf('function '+next+'(',start);
 assert.ok(start>=0&&end>start);
 return vm.runInNewContext(result.slice(start,end)+'\n'+name);
}
const gate=extract('reduceLivePresentationResumeGate','computeLivePresentationAccounting');
for(const proximity of ['BEHIND_LIVE','UNKNOWN','NEAR_LIVE_EDGE']){
 const pause=gate(false,'PAUSE');
 assert.equal(pause.allowLaunch,false);
 assert.equal(gate(pause.active,'BATCH',proximity).allowLaunch,true);
 const seek=gate(false,'SEEKING');
 assert.equal(seek.allowLaunch,false);
 const held=gate(seek.active,'PAUSE');
 assert.equal(held.active,true);
 assert.equal(gate(held.active,'BATCH',proximity).allowLaunch,proximity==='NEAR_LIVE_EDGE');
}
const transition=extract('classifySameTargetChatModeTransition','computeReplayAccountingLoss');
assert.equal(transition({previousMode:'live',nextMode:'replay',previousTargetIdentity:'same',nextTargetIdentity:'same'}),'LIVE_TO_REPLAY');
if(process.argv[3])fs.writeFileSync(process.argv[3],result,{flag:'wx'});
console.log('PASS',sha(result));
