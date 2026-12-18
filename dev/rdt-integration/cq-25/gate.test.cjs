'use strict';
const {candidate,sha}=require('./compose.cjs');
const assert=require('node:assert/strict'),pins=require('./pins.json');
const {result}=candidate('content',process.argv[2]);
assert.equal(sha(result),pins.content.after);
const worker=candidate('worker',process.argv[2]);
assert.equal(worker.fixed,worker.result);
assert.equal(sha(worker.result),pins.worker.after);
const begin=result.indexOf(' function afterWaitingWatch(nav)'),end=result.indexOf(' function modeHint(',begin);
assert.ok(begin>0&&end>begin);
const owner={},live={},waiting={mediaWait:true,previousWatch:live,priorObserved:live};
const target={priorObserved:waiting,previousWatch:waiting,pending:true,navigationFinished:true};
let current=target,wakes=0,scheduled=0,callback;
const gate=new Function('active','retired','activeBinding','activeNavigation','attempt','navigation','realm','wake','recoveryDelay','disposed',
 result.slice(begin,end)+';return {afterWaitingWatch,deferOnce,clearDeferred};');
function make(retired=owner,attempt={navigation:live}){
 return gate(owner,retired,{mode:'live'},live,attempt,{observed:()=>current},{
  setTimeout(fn,ms){assert.equal(ms,2000);callback=fn;return ++scheduled;},clearTimeout(){}
 },()=>{wakes++;},2000,false);
}
const g=make();
assert.ok(g.afterWaitingWatch(target));
assert.ok(!make({}).afterWaitingWatch(target));
assert.ok(!make(owner,{navigation:target}).afterWaitingWatch(target));
assert.ok(g.deferOnce(target)&&g.deferOnce(target));
assert.equal(scheduled,1);
callback();assert.equal(wakes,1);assert.equal(g.deferOnce(target),false);
g.clearDeferred();g.deferOnce(target);current={};
callback();assert.equal(wakes,1);
current=target;g.clearDeferred();callback();assert.equal(wakes,1);
const next=current={priorObserved:target,previousWatch:target,pending:true};
const attempt={navigation:target,afterSkippedWait:true,postB:true,finished:true};
assert.ok(make(owner,attempt).afterWaitingWatch(next));
assert.ok(!make(owner,{...attempt,afterSkippedWait:false}).afterWaitingWatch(next));
console.log('PASS: composition, navigation, single wake and stale callback controls');
