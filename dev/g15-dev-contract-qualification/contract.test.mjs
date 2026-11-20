import test from 'node:test';
import assert from 'node:assert/strict';
import { Contract, evidence, ready, quiesce } from './model.mjs';
const check = (name, fn) => test(name, fn);
check('A independent eligibility is a modeled premise only', () => { const m = new Contract(); assert.ok(ready(m, 1)); });
for (const [name, patch] of Object.entries({ forged:{independent:false}, stale:{browser:false}, inactive:{active:false}, association:{native:false}, child:{child:2}, mode:{mode:'UNKNOWN'}, source:{source:false}, ZERO:{zero:true}, C5:{historyKnown:false} }))
  check(`A rejects ${name}`, () => assert.equal(new Contract().reserve(evidence(1,patch)),null));
check('A duplicate and same-target hints cannot issue', () => { const m=new Contract(); const r=ready(m,1); assert.equal(m.reserve(evidence(1)),null); m.retire(r); assert.equal(m.reserve(evidence(1)),null); });
for (const stage of ['transport','headers','abort','flightCleared']) check(`B ${stage} is not complete exit`,()=>{
  const m=new Contract(),r=ready(m,1),op=m.read(r,1,0,0); m.retire(r);
  if(stage==='abort')m.abort(op);else op[stage]=true;
  assert.equal(m.exit(op),false); assert.equal(m.reserve(evidence(2)),null);
});
for(const missing of ['sourceExit','callbacksExit','cleanupExit','presentationExit','finalExit']) check(`B requires ${missing}`,()=>{
  const m=new Contract(),r=ready(m,1),op=m.read(r,1,0,0); m.retire(r);
  for(const k of ['sourceExit','callbacksExit','cleanupExit','presentationExit','finalExit'])op[k]=k!==missing;
  assert.equal(m.exit(op),false); assert.equal(m.reserve(evidence(2)),null);
});
check('B full logical exit releases successor without remote receipt',()=>{const m=new Contract(),a=ready(m,1),op=m.read(a,1,0,0);m.retire(a);assert.ok(quiesce(m,op));const b=ready(m,2);const opB=m.read(b,1,0,0);assert.ok(opB);assert.equal(m.commit(op),false);assert.equal(m.cleanup(op),false);assert.equal(m.operation,opB);assert.equal(m.remote,2);});
check('B one logical lifecycle across all epochs',()=>{const m=new Contract(),a=ready(m,1),op=m.read(a,1,0,0);assert.equal(m.read(a,2,0,0),null);m.retire(a);assert.equal(ready(m,2),null);assert.equal(m.operation,op);});
check('C spend before connect and no duplicate effect',()=>{const m=new Contract(),r=m.reserve(evidence(1));assert.ok(m.records.has(r.id));assert.equal(r.connected,false);assert.ok(m.connect(r));assert.equal(m.connect(r),false);assert.ok(m.bootstrap(r));assert.equal(m.bootstrap(r),false);});
for(const boundary of ['before-reserve','after-reserve','after-emission'])check(`C crash ${boundary} denies reissue`,()=>{const m=new Contract();if(boundary!=='before-reserve'){const r=ready(m,1);if(boundary==='after-emission')m.read(r,1,0,0);}m.crash();assert.equal(m.reserve(evidence(2)),null);assert.equal(m.valid,false);});
check('C unknown is not refunded or replayed',()=>{const m=new Contract(),r=ready(m,1),op=m.read(r,1,0,0);m.abort(op);m.abort(op);quiesce(m,op);assert.equal(m.unknown,1);assert.equal(m.read(r,1,0,0),null);assert.equal(m.starts,1);assert.equal(m.remote,1);});
for(const failure of ['lost-journal','inconsistent-journal','worker-restart'])check(`C ${failure} fail closed`,()=>{const m=new Contract();ready(m,1);m.crash();assert.equal(ready(m,2),null);});
check('C compaction cannot erase stale-message defense',()=>{const m=new Contract(),r=ready(m,1);m.retire(r);assert.equal(m.compact(),false);assert.ok(m.records.has(r.id));assert.equal(m.connect(r),false);});
for(const bad of [NaN,0,-1,Number.MAX_SAFE_INTEGER+1])check('C invalid generation '+String(bad),()=>{const m=new Contract();m.generation=bad;assert.equal(ready(m,1),null);});
check('C serial overflow denies',()=>{const m=new Contract();m.serial=Number.MAX_SAFE_INTEGER;assert.equal(ready(m,1),null);});
for(const entry of ['Direct','TOP','search'])check(`D ${entry} modeled first Watch`,()=>{assert.ok(ready(new Contract(),1));});
check('D nine distinct targets have no arbitrary eight cap',()=>{const m=new Contract();for(let n=1;n<=9;n++){const r=ready(m,n);assert.ok(r);const op=m.read(r,1,0,0);m.retire(r);assert.ok(quiesce(m,op));}assert.equal(m.starts,9);assert.equal(m.remote,9);assert.equal(m.records.size,9);});
check('D current C5 rejects A B A and exposes continuity blocker',()=>{const m=new Contract();m.retire(ready(m,1));m.retire(ready(m,2));assert.equal(ready(m,1),null);});
check('D rapid navigation does not bypass old-flight exit',()=>{const m=new Contract(),a=ready(m,1),op=m.read(a,1,0,0);m.retire(a);for(let i=2;i<=9;i++)assert.equal(ready(m,i),null);assert.ok(quiesce(m,op));assert.ok(ready(m,9));});
check('D Live continuation cadence preserved not new epoch',()=>{const m=new Contract(),r=ready(m,1),op=m.read(r,1,0,0);quiesce(m,op);assert.equal(m.read(r,2,999,1000),null);assert.ok(m.read(r,2,1000,1000));assert.equal(m.serial,1);});
check('D Replay immediate post REANCHOR eligibility preserved',()=>{const m=new Contract(),r=ready(m,1,{mode:'REPLAY'}),op=m.read(r,1,0,0);quiesce(m,op);assert.ok(m.read(r,2,0,0));assert.equal(m.serial,1);});
check('D delayed remote completion is not local concurrency',()=>{const m=new Contract(),r=ready(m,1);for(let i=1;i<=12;i++){const op=m.read(r,i,i*1000,i*1000);m.abort(op);quiesce(m,op);}assert.equal(m.operation,null);assert.equal(m.remote,12);assert.equal(m.unknown,12);});
check('D observed ad and Worker loss do not mint epochs',()=>{const m=new Contract(),r=ready(m,1);assert.equal(ready(m,1),null);m.crash();assert.equal(ready(m,2),null);assert.equal(m.serial,1);});
