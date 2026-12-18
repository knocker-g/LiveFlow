'use strict';
const assert=require('node:assert/strict');
const {isolatedReload}=require('../cq-18a/shape.cjs');
const {reloadDelay}=require('./cadence.cjs');
const consumed=new Set(['spent']);
const data={continuation:'new'};
const entry=d=>({reloadContinuationData:d});
const body=(...entries)=>({continuationContents:{liveChatContinuation:{actions:[],continuations:entries}}});
const evaluate=(response,prior)=>reloadDelay(isolatedReload(response,consumed),prior);
const valid=body(entry(data));
for(const n of [0,200,1000,10000,2147483647])assert.equal(evaluate(valid,n),Math.max(n,1000));
for(const n of [undefined,null,'1000',-1,1.5,NaN,Infinity,2147483648]){
    assert.equal(evaluate(valid,n),null);
    assert.equal(evaluate(body(entry({...data,timeoutMs:n})),10000),null);
}
for(const v of ['spent',null,'',' ',4])assert.equal(evaluate(body(entry({continuation:v})),10000),null);
assert.equal(evaluate(body(entry(data),entry(data)),10000),null);
assert.equal(evaluate(body({ ...entry(data), extra:{} }),10000),null);
assert.deepEqual(data,{continuation:'new'});
assert.deepEqual([...consumed],['spent']);
if(process.argv.length>2){
    assert.equal(process.argv.length,4);
    const {compose}=require('./compose.cjs');
    for(const [index,side] of ['content','worker'].entries()){
        compose(side,require('node:fs').readFileSync(process.argv[index+2],'utf8'));
    }
}
console.log('Timing and response shape controls passed');
