'use strict';
const {candidate,sha}=require('./compose.cjs');
const assert=require('node:assert/strict'), pins=require('./pins.json');
const {result}=candidate('content',process.argv[2]);
assert.equal(sha(result),pins.content.after);
const worker=candidate('worker',process.argv[2]);
assert.equal(worker.fixed,worker.result);
assert.equal(sha(worker.result),pins.worker.after);
function segment(begin,end){
 const i=result.indexOf(begin),j=result.indexOf(end,i);
 assert.ok(i>=0&&j>i);
 return result.slice(i,j);
}
const gate=new Function('navigationState','firstMediaCue','observed','active','attempt',
 'const report=()=>{},routeScope={};'+segment('  // On the first home','  // A route-scoped hint')+'return null;');
const nav={priorObserved:{home:true},navigationFinished:true},video={},sample={value:{video,seeking:false}};
assert.equal(gate(nav,null,sample)?.state,'WAIT_SOURCE');
assert.equal(gate(nav,{nav,target:new WeakRef(video)},sample),null);
assert.equal(gate(nav,{nav,target:new WeakRef({})},sample)?.state,'WAIT_SOURCE');
assert.equal(gate(nav,{nav:{},target:new WeakRef(video)},sample)?.state,'WAIT_SOURCE');
assert.equal(gate({...nav,pageDataUpdated:true},null,sample),null);
assert.equal(gate({},null,sample),null);
const wait=new Function('privateLive','bootstrap','permit','f',segment('    const pendingAd=f=>','    const eligible = f =>')+'return pendingAd(f);');
const ad={visible:true,adActive:true,seeking:false};
assert.equal(wait(true,'PENDING','CONSUMED',ad),true);
assert.equal(wait(false,'PENDING','CONSUMED',ad),false);
assert.equal(wait(true,'ACCEPTED','CONSUMED',ad),false);
assert.equal(wait(true,'PENDING','UNUSED',ad),false);
assert.equal(wait(true,'PENDING','CONSUMED',{...ad,seeking:true}),false);
console.log('Pins and 11 local predicate controls passed');
