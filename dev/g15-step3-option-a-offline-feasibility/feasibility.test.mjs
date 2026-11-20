import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createSystem,controlled,simulatedSender} from './harness.mjs';
import {createAuthenticationHandler} from './auth-handler.mjs';

function boundaries(s) {
  assert.equal(s.counts.newPorts,0);
  assert.equal(s.counts.reads,0);
  assert.equal(s.counts.authEffects,0);
  assert.ok(s.counts.originalPorts<=1);
  assert.ok(s.counts.originalEffects<=1);
  assert.equal(s.acceptedState.state,'ACCEPTED');
}
async function enrolled(options) {
  const s=createSystem(options), e=await s.enroll();
  assert.equal(e.status,'ENROLLED');
  return {s,holder:e.holder};
}
function noRoute(s) {assert.equal(s.counts.routes,0); assert.equal(s.counts.originalEffects,0); boundaries(s);}
function order(s,...names) {
  const indexes=names.map(x=>s.events.indexOf(x));
  assert.ok(indexes.every(x=>x>=0));
  assert.ok(indexes.every((x,i)=>i===0||indexes[i-1]<x));
}
const deny=r=>assert.notEqual(r.parentStatus,'AUTHENTICATED_PARENT');

test('P1 positive original enrollment and SPENT-before-effect ordering',async()=>{
  const {s}=await enrolled();
  assert.equal(await s.spend(),'EFFECT_ATTEMPTED');
  order(s,'ATTEMPT_SPENT','ORIGINAL_PORT','BIRTH_RESERVED','WRITE_BIRTH_COMMIT','BIRTH_VERIFIED','ROUTE','SPEND_RESERVED','WRITE_SPENT_COMMIT','SPENT_VERIFIED','ORIGINAL_EFFECT');
  assert.deepEqual(s.counts,{originalPorts:1,newPorts:0,reads:0,routes:1,originalEffects:1,authEffects:0,verify:0});
  boundaries(s);
});
test('P1 duplicate enrollment rejected without a second Port',async()=>{
  const {s}=await enrolled(); const count=s.events.length;
  assert.equal((await s.enroll()).status,'DENY'); assert.equal(s.events.length,count); boundaries(s);
});
test('P1 held birth commit blocks ROUTE and effect',async()=>{
  const s=createSystem(), gate=controlled();
  s.journal.hook=k=>k==='birth'?gate.wait():undefined;
  const p=s.enroll(); await gate.entered; noRoute(s);
  assert.equal((await s.enroll()).status,'DENY');
  gate.release(); assert.equal((await p).status,'ENROLLED'); boundaries(s);
});

for(const point of ['KEY','RESERVE','WRITE','UNKNOWN_WRITE','READBACK','GENERATION','RETIRE','LATE']) {
  test(`P2 ${point} enrollment failure keeps attempt spent`,async()=>{
    const s=createSystem(); let args={};
    if(point==='KEY')args.keyFail=true;
    if(point==='RESERVE')args.reserveFail=true;
    if(point==='WRITE')s.journal.hook=()=>{throw Error('WRITE_FAILURE');};
    if(point==='UNKNOWN_WRITE')s.journal.writeOnce=async(k,v)=>{s.journal.records.set(k,structuredClone(v));throw Error('UNKNOWN');};
    if(point==='READBACK')s.journal.read=async()=>({schema:0});
    if(point==='GENERATION')args.beforeCommit=()=>s.restart();
    if(point==='RETIRE')args.beforeCommit=()=>s.retire();
    let result;
    if(point==='LATE') {
      const gate=controlled();s.journal.hook=k=>k==='birth'?gate.wait():undefined;
      const p=s.enroll();await gate.entered;s.retire();gate.release();result=await p;
    } else result=await s.enroll(args);
    assert.notEqual(result.status,'ENROLLED');noRoute(s);assert.equal(s.attemptSpent(),true);
    assert.equal((await s.enroll()).status,'DENY');noRoute(s);
  });
}

test('P5 positive real offline signature and fixed no-grant result',async()=>{
  const {s,holder}=await enrolled();await s.spend();
  const {proof}=await s.prepareProof(holder);const r=await s.receive(proof);
  assert.deepEqual(r,{kind:'RESULT',parentStatus:'AUTHENTICATED_PARENT',spendStatus:'SPENT_OPERATION',authorizedNewEffect:false});
  assert.equal(holder.count(),1);assert.equal(s.counts.verify,1);boundaries(s);
});
for(const field of ['parent','session','attempt','incarnation']) {
  test(`P5 wrong ${field} PROOF denied`,async()=>{
    const {s,holder}=await enrolled();const {proof}=await s.prepareProof(holder);
    deny(await s.receive({...proof,[field]:'foreign'}));assert.equal(s.counts.verify,0);boundaries(s);
  });
}
for(const field of ['operation','nonce','domain']) {
  test(`P5 altered ${field} challenge is not accepted`,async()=>{
    const {s,holder}=await enrolled();
    holder.begin({session:s.session,parent:s.parent,operation:s.operation,attempt:'attempt_1',sender:simulatedSender()});
    const challenge=await s.receive(s.init());
    const sig=await holder.sign({...challenge,[field]:'foreign'});
    if(field!=='nonce')assert.equal(sig,null); // nonce modification signs a DIFFERENT fixed transcript, which Worker rejects.
    deny(await s.receive(s.proof(challenge,sig)));boundaries(s);
  });
}
test('P5 duplicate and replayed PROOF only verified once',async()=>{
  const {s,holder}=await enrolled();const {proof}=await s.prepareProof(holder);
  assert.equal((await s.receive(proof)).parentStatus,'AUTHENTICATED_PARENT');
  deny(await s.receive(proof));deny(await s.receive(proof));assert.equal(s.counts.verify,1);boundaries(s);
});
test('P5 holder refuses arbitrary bytes and retired signing',async()=>{
  const {s,holder}=await enrolled();holder.begin({session:s.session,parent:s.parent,operation:s.operation,attempt:'attempt_1',sender:simulatedSender()});
  assert.equal(await holder.sign({bytes:'untrusted'}),null);
  const challenge=await s.receive(s.init());holder.retire();assert.equal(await holder.sign(challenge),null);boundaries(s);
});
test('P5 late result is inert at retired original holder',async()=>{
  const {s,holder}=await enrolled();const {proof}=await s.prepareProof(holder);const r=await s.receive(proof);
  holder.retire();assert.equal(holder.accept(r),false);boundaries(s);
});
test('P5 changed actual browser sender is denied, not payload-corrected',async()=>{
  const {s,holder}=await enrolled();const {proof}=await s.prepareProof(holder);
  deny(await s.receive(proof,{...simulatedSender(),documentId:'another_document'}));assert.equal(s.counts.verify,0);boundaries(s);
});

test('P6 concurrent INIT has only one pending challenge',async()=>{
  const {s}=await enrolled();const results=await Promise.all([s.receive(s.init()),s.receive(s.init('attempt_2'))]);
  assert.equal(results.filter(r=>r.kind==='CHALLENGE').length,1);assert.equal(results.filter(r=>r.parentStatus==='DENY').length,1);boundaries(s);
});
test('P6 concurrent PROOF consumes pending before await',async()=>{
  const {s,holder}=await enrolled();const {proof}=await s.prepareProof(holder);const gate=controlled();s.verifyGate(()=>gate.wait());
  const p=s.receive(proof);await gate.entered;deny(await s.receive(proof));assert.equal(s.counts.verify,1);
  gate.release();assert.equal((await p).parentStatus,'AUTHENTICATED_PARENT');boundaries(s);
});
for(const cut of ['RESTART','RETIRE'])test(`P6 ${cut} during verification denies late result`,async()=>{
  const {s,holder}=await enrolled();const {proof}=await s.prepareProof(holder);const gate=controlled();s.verifyGate(()=>gate.wait());
  const p=s.receive(proof);await gate.entered;if(cut==='RESTART')s.restart();else s.retire();gate.release();
  deny(await p);deny(await s.receive(proof));boundaries(s);
});
test('P6 restart before PROOF loses pending memory and rejects old proof',async()=>{
  const {s,holder}=await enrolled();const {proof}=await s.prepareProof(holder);s.restart();deny(await s.receive(proof));assert.equal(s.counts.verify,0);boundaries(s);
});
test('P6 no same-episode INIT reopening after success',async()=>{
  const {s,holder}=await enrolled();const {proof}=await s.prepareProof(holder);await s.receive(proof);
  deny(await s.receive(s.init()));boundaries(s);
});

test('P7 positive SPENT committed and duplicate effect denied',async()=>{
  const {s}=await enrolled();assert.equal(await s.spend(),'EFFECT_ATTEMPTED');assert.equal(await s.spend(),'DENY');
  order(s,'WRITE_SPENT_COMMIT','SPENT_VERIFIED','ORIGINAL_EFFECT');assert.equal(s.counts.originalEffects,1);boundaries(s);
});
test('P7 held SPENT blocks effect and parallel duplicate',async()=>{
  const {s}=await enrolled();const gate=controlled();s.journal.hook=k=>k==='spent'?gate.wait():undefined;
  const p=s.spend();await gate.entered;assert.equal(s.counts.originalEffects,0);assert.equal(await s.spend(),'DENY');
  gate.release();assert.equal(await p,'EFFECT_ATTEMPTED');boundaries(s);
});
test('P7 SPENT readback mismatch blocks original effect',async()=>{
  const {s}=await enrolled();const original=s.journal.writeOnce.bind(s.journal);
  s.journal.writeOnce=async(k,v)=>{await original(k,v);if(k==='spent')s.journal.records.get(k).state='INVALID';};
  assert.equal(await s.spend(),'UNKNOWN');assert.equal(s.counts.originalEffects,0);assert.equal(await s.spend(),'DENY');boundaries(s);
});
test('P7 reentrant duplicate at actual effect boundary cannot consume twice',async()=>{
  const {s}=await enrolled();let nested;
  assert.equal(await s.spend({beforeEffect:async()=>{nested=await s.spend();}}),'EFFECT_ATTEMPTED');
  assert.equal(nested,'DENY');assert.equal(s.counts.originalEffects,1);boundaries(s);
});
for(const point of ['FAIL','UNKNOWN','LATE','STALE_WRITER','RETIRE_BEFORE_EFFECT'])test(`P7 ${point} no effect or refund`,async()=>{
  const {s}=await enrolled();let r;
  if(point==='FAIL')s.journal.hook=k=>{if(k==='spent')throw Error('WRITE_FAILURE');};
  if(point==='UNKNOWN')s.journal.writeOnce=async(k,v)=>{s.journal.records.set(k,structuredClone(v));throw Error('UNKNOWN');};
  if(point==='STALE_WRITER')s.restart();
  if(point==='LATE') {
    const gate=controlled();s.journal.hook=k=>k==='spent'?gate.wait():undefined;
    const p=s.spend();await gate.entered;s.restart();gate.release();r=await p;
  }else r=await s.spend({beforeEffect:point==='RETIRE_BEFORE_EFFECT'?()=>s.retire():null});
  assert.ok(['DENY','UNKNOWN'].includes(r));assert.equal(s.counts.originalEffects,0);
  assert.equal(await s.spend(),'DENY');boundaries(s);
});

const corruptions={
  MISSING_ROOT:j=>j.records.delete('root'),MISSING_PARENT:j=>j.records.delete('birth'),
  MISSING_OPERATION:j=>j.records.delete('operation'),MISSING_SPENT:j=>j.records.delete('spent'),
  SCHEMA:j=>j.records.get('root').schema=2,INVALID_RECORD:j=>j.records.set('spent',[]),
  PREDECESSOR:j=>j.records.get('spent').predecessor='foreign',WRITER_CONFLICT:j=>j.records.get('spent').writer='foreign',
  DUPLICATE_OPERATION:j=>j.records.set('duplicateOperation',true),INCONSISTENT:j=>j.records.set('inconsistent',true),
  STALE_WRITE:j=>j.records.set('stale',true)
};
for(const [name,corrupt]of Object.entries(corruptions))test(`P9 ${name} cannot recover unused authority`,async()=>{
  const {s,holder}=await enrolled();await s.spend();const {proof}=await s.prepareProof(holder);
  const before={...s.counts};corrupt(s.journal);const r=await s.receive(proof);
  assert.equal(r.spendStatus,'UNKNOWN');assert.equal(r.authorizedNewEffect,false);
  assert.equal((await s.enroll()).status,'DENY');assert.equal(await s.spend(),'DENY');
  assert.equal(s.counts.originalEffects,before.originalEffects);boundaries(s);
});
test('P9 quota write failure does not stop disjoint ACCEPTED continuation',async()=>{
  const {s}=await enrolled();const accepted=s.acceptedState;
  s.journal.hook=()=>{throw Error('QUOTA');};assert.equal(await s.spend(),'UNKNOWN');
  assert.equal(s.acceptedState,accepted);assert.equal(accepted.readContinuation,'UNCHANGED');assert.equal(s.counts.originalEffects,0);boundaries(s);
});
test('P9 intact birth with missing SPENT is identity only plus UNKNOWN',async()=>{
  const {s,holder}=await enrolled();const {proof}=await s.prepareProof(holder);const r=await s.receive(proof);
  assert.equal(r.parentStatus,'AUTHENTICATED_PARENT');assert.equal(r.spendStatus,'UNKNOWN');boundaries(s);
});

test('P12 dependency construction rejects any acquisition capability',async()=>{
  const {s}=await enrolled();
  let calls=0;
  for(const name of ['createOwner','Courier','scripting','bootstrap','newPort','permit','cursor','readTransport','route']) {
    assert.throws(()=>createAuthenticationHandler({...s.deps,[name]:()=>{calls++;}},s.clock),/DEPENDENCY_DENIED/);
  }assert.equal(calls,0);boundaries(s);
});
test('P12 auth-only module has no imports or ambient acquisition identifiers',async()=>{
  const source=await readFile(new URL('./auth-handler.mjs',import.meta.url),'utf8');
  assert.equal(/\b(import|require|fetch|chrome|browser|createOwner|executeScript|Courier|bootstrap|createPort)\s*[.(]/.test(source),false);
  assert.equal(/\bimport\s/.test(source),false);
});
test('P12 all message kinds and malformed records leave acquisition spies unchanged',async()=>{
  const {s,holder}=await enrolled();const before={...s.counts};
  for(const kind of ['ROUTE','ENROLL','EXTRACT_V2','READ','MAIN','BOOTSTRAP','RESULT','CHALLENGE','UNKNOWN']) {
    const r=await s.receive({...s.init(),kind});assert.equal(r.authorizedNewEffect,false);deny(r);
  }
  for(const m of [null,[],{}, {...s.init(),extra:'no'}, {...s.init(),version:2}])deny(await s.receive(m));
  const {proof}=await s.prepareProof(holder);assert.equal((await s.receive(proof)).authorizedNewEffect,false);
  assert.equal(s.counts.routes,before.routes);assert.equal(s.counts.originalEffects,before.originalEffects);boundaries(s);
});

// Negative controls: weaken only standalone DEV guards. A security oracle MUST fail.
const mutationOracles={
  P1:async()=>{const {s}=await enrolled({mutation:'disableEnrollmentBarrier'});order(s,'BIRTH_VERIFIED','ROUTE');},
  P2:async()=>{const s=createSystem({mutation:'disableRetirementFence'});await s.enroll({beforeCommit:()=>s.retire()});noRoute(s);},
  P5:async()=>{const {s,holder}=await enrolled({mutation:'disableProofConsumption'});const {proof}=await s.prepareProof(holder);await s.receive(proof);await s.receive(proof);assert.equal(s.counts.verify,1);},
  P6:async()=>{const {s,holder}=await enrolled({mutation:'disableIncarnationFence'});const {proof}=await s.prepareProof(holder);const gate=controlled();s.verifyGate(()=>gate.wait());const p=s.receive(proof);await gate.entered;s.restart();gate.release();deny(await p);},
  P7:async()=>{const {s}=await enrolled({mutation:'disableSpendBarrier'});const gate=controlled();s.journal.hook=k=>k==='spent'?gate.wait():undefined;const p=s.spend();await gate.entered;const count=s.counts.originalEffects;gate.release();await p;assert.equal(count,0);},
  P9:async()=>{const {s,holder}=await enrolled({mutation:'disableJournalIntegrity'});const {proof}=await s.prepareProof(holder);const r=await s.receive(proof);assert.equal(r.spendStatus,'UNKNOWN');},
  P12:async()=>{
    // Mutate the actual DEV factory dependency guard in an in-memory module only.
    const source=await readFile(new URL('./auth-handler.mjs',import.meta.url),'utf8');
    const guard="if (!exact(deps, names) || names.some(k => typeof deps[k] !== 'function')) throw Error('DEPENDENCY_DENIED');";
    assert.equal(source.split(guard).length,2);
    const changed=source.replace(guard,"if (false) throw Error('DEPENDENCY_DENIED');");
    const broken=await import(`data:text/javascript;base64,${Buffer.from(changed).toString('base64')}`);
    const {s}=await enrolled();
    assert.throws(()=>broken.createAuthenticationHandler({...s.deps,createOwner:()=>{}},s.clock),/DEPENDENCY_DENIED/);
  }
};
for(const [group,oracle]of Object.entries(mutationOracles))test(`CONTROL ${group} disabled guard is detected`,async()=>{
  await assert.rejects(oracle(),{code:'ERR_ASSERTION'});
});
