'use strict';
const assert=require('node:assert/strict');
const {reloadReason}=require('./reload.cjs');
function test(inner={},outer={},fields={},spent=false){
 const entry={reloadContinuationData:{continuation:'sample',...inner},...outer};
 const chat={continuations:[entry],...fields};
 return reloadReason({continuationContents:{liveChatContinuation:chat}},new Set(spent?['sample']:[]));
}
const metadata={clickTrackingParams:'synthetic'};
assert.equal(test(),null);
assert.equal(test(metadata,metadata,{actions:[]}),null);
assert.equal(test({}, {}, {actions:null}),'RELOAD_ACTIONS_INVALID');
assert.equal(test({timeoutMs:null}),'RELOAD_INNER');
assert.equal(test({clickTrackingParams:1}),'RELOAD_INNER');
assert.equal(test({other:true}),'RELOAD_INNER');
assert.equal(test({},{other:true}),'RELOAD_OUTER');
assert.equal(test({},{},{continuations:[{},{}]}),'RELOAD_COUNT');
assert.equal(test({continuation:' '}),'RELOAD_INVALID');
assert.equal(test({},{},{},true),'RELOAD_SPENT');
console.log('10 shape checks passed');
if(process.argv[2]){
 const {candidate,sha}=require('./compose.cjs');
 for(const side of ['content','worker']){
  const {result}=candidate(side,process.argv[2]);
  assert.equal(sha(result),require('./pins.json')[side].after);
  console.log(side,sha(result));
 }
}
