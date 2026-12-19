'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {apply,sha}=require('./compose.cjs');
const result=apply(fs.readFileSync(process.argv[2],'utf8'));
assert.equal(sha(result),'cbe69489dd864a0e5c7e18ca32126f3dc9328bfa9356d9c400ae388c2f97e98b');
new vm.Script(result);
function extract(name,next,ctx={}){
 const i=result.indexOf('function '+name+'('),j=result.indexOf('function '+next+'(',i);
 assert.ok(i>=0&&j>i);
 return vm.runInNewContext(result.slice(i,j)+'\n'+name,ctx);
}
const pause=extract('normalLivePause','replayReplacementReadiness');
const valid={ready:true,paused:true,visible:true,ended:false,adActive:false,seeking:false,position:1,rate:1};
assert.equal(pause(valid),true);
for(const field of Object.keys(valid)){
 const copy={...valid};delete copy[field];assert.equal(pause(copy),false);
 if(typeof valid[field]==='boolean')assert.equal(pause({...valid,[field]:!valid[field]}),false);
}
for(const x of [{position:-1},{rate:0},{rate:NaN},{position:Infinity}])assert.equal(pause({...valid,...x}),false);
const ctx={privateLive:true,phase:'LIVE_PAUSE',accepted:1,canResumeGap:()=>true,origins:{isDelivering:()=>false},
 retirementAudit:null,pendingFault:false,dReadyWaiter:null,gapSeen:false,gapSuspended:false,gapInvalidated:false,terminalizing:false,readTimer:null};
const fence=extract('canFenceLiveTransport','fenceClosedReplayTransport',ctx);
for(const p of ['LIVE_PAUSE','HIDDEN','LIVE_AD','PAUSED','READY','TERMINAL']){
 ctx.phase=p;assert.equal(fence(),['LIVE_PAUSE','HIDDEN','LIVE_AD'].includes(p));
}
ctx.phase='LIVE_PAUSE';
for(const k of ['retirementAudit','pendingFault','dReadyWaiter','gapSeen','gapSuspended','gapInvalidated','terminalizing','readTimer']){
 const original=ctx[k];ctx[k]=true;assert.equal(fence(),false);ctx[k]=original;
}
ctx.accepted=0;assert.equal(fence(),false);
ctx.accepted=1;ctx.canResumeGap=()=>false;assert.equal(fence(),false);
if(process.argv[3])fs.writeFileSync(process.argv[3],result,{flag:'wx'});
console.log('PASS',sha(result));
