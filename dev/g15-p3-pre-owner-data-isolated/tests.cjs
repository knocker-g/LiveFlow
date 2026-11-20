'use strict';
const assert=require('node:assert/strict');
const {makeFixture}=require('./protocol.cjs');
const rows=[],witnesses=[];let active='';
function eq(label,value,expected){const id=active+':'+label;witnesses.push(id);assert.deepEqual(value,expected,id);}
async function tick(){for(let i=0;i<5;i++)await Promise.resolve();}
function invariant(h,prefix=''){const s=h.status(),check=(label,value,expected)=>eq(prefix+label,value,expected);check('READ-zero',s.metrics.readDispatch,0);check('Owner-zero',s.metrics.ownerIssuance,0);check('grant-zero',s.metrics.grantIssuance,0);check('stale-mutation-zero',s.metrics.staleMutations,0);check('boundary-errors',s.metrics.boundaryErrors,[]);check('iframe-query-zero',s.metrics.iframeQueries,0);check('original-Owner-permit-unused',s.originalOwnerPermitUsed,false);}
async function test(id,body){active=id;const count=witnesses.length;const observed=await body();rows.push({id,result:'PASS',assertions:witnesses.length-count,observed});}
async function valid(mode,extra={}){const h=makeFixture({replay:mode==='replay'});Object.assign(h.snapshot,extra);await h.request();eq('effect-count',h.status().metrics.extractions,1);eq('DATA-commit',h.status().metrics.dataCommits,1);const value=h.consume();eq('mode',value.mode,mode);eq('DATA-only',value.kind,'DATA_ONLY');eq('admission-blocked',value.admission,'BLOCKED');eq('no-new-effect',value.authorizedNewEffect,false);eq('receipt-duplicate',h.consume(),null);invariant(h);return h.status();}
async function failure(id,options,change){await test(id,async()=>{const h=makeFixture(options);change?.(h);await h.request();eq('DATA-none',h.status().metrics.dataCommits,0);eq('receipt-none',h.consume(),null);eq('effect-once',h.status().metrics.extractions,1);eq('spent',h.status().spent,true);await h.request();eq('no-additional-effect',h.status().metrics.extractions,1);invariant(h);return h.status();});}
async function run(){
  if(process.argv.includes('--red-control')){
    await test('RED-reservation-disabled',async()=>{const h=makeFixture({disableReservationGuard:true});await h.request();await h.request();eq('duplicate-must-not-extract-twice',h.status().metrics.extractions,1);});
    throw Error('Expected negative assertion did not fail');
  }
  await test('P01-Live-no-iframe',()=>valid('live'));
  await test('P02-Replay-no-iframe',()=>valid('replay'));
  await test('P03-Replay-initial-zero-position',async()=>{const h=makeFixture({replay:true});eq('initial-position',h.current.position,0);await h.request();eq('DATA-Replay',h.consume().mode,'replay');eq('position-unchanged',h.current.position,0);eq('effect-once',h.status().metrics.extractions,1);invariant(h);return h.status();});
  await test('P04-Premiere-live-DATA-only',()=>valid('live',{isPremiere:true}));
  await test('P05-exact-private-receipt',async()=>{const h=makeFixture();await h.request();eq('receipt-opaque',Object.keys(h.getReceipt()),[]);eq('receipt-frozen',Object.isFrozen(h.getReceipt()),true);eq('foreign-receipt-denied',h.consume(Object.freeze({})),null);eq('exact-receipt',h.consume().target,'target');eq('consume-once',h.status().metrics.receiptConsumes,1);invariant(h);return h.status();});
  await test('N01-duplicate',async()=>{const h=makeFixture();await h.request();await h.request();eq('effect-once',h.status().metrics.extractions,1);eq('reservation-once',h.status().metrics.reservations,1);eq('spent',h.status().spent,true);invariant(h);return h.status();});
  for(const point of ['reservation','effect'])await test('N02-reentrant-'+point,async()=>{const h=makeFixture();let reentered;const hook=()=>{reentered=h.request();};if(point==='reservation')h.onReservation(hook);else h.onEffect(hook);await h.request();await reentered;eq('effect-once',h.status().metrics.extractions,1);eq('reservation-once',h.status().metrics.reservations,1);invariant(h);return h.status();});
  const wrongs={Document:h=>({document:{}}),frame:h=>({route:{...h.proof().route,frameId:1}}),operation:h=>({operationId:'3'.repeat(32)}),route:h=>({route:{...h.proof().route,documentId:'4'.repeat(32)}}),channel:h=>({channel:{}}),eligibility:h=>({eligibility:{}})};
  for(const[name,change]of Object.entries(wrongs))await test('N03-wrong-'+name,async()=>{const h=makeFixture();await h.request(h.proof(change(h)));eq('effect-zero',h.status().metrics.extractions,0);eq('reservation-zero',h.status().metrics.reservations,0);invariant(h);return h.status();});
  await failure('N04-wrong-DATA-target',{},h=>h.snapshot.currentVideoEndpoint.watchEndpoint.videoId='other');
  await failure('N05-mode-absent',{},h=>delete h.renderer.isReplay);
  await failure('N05-mode-present-invalid',{},h=>h.renderer.isReplay=undefined);
  await failure('N06-context-absent',{},h=>delete h.window.INNERTUBE_CONTEXT);
  await failure('N06-continuation-absent',{},h=>delete h.renderer.continuations[0].reloadContinuationData.continuation);
  await failure('N07-invalid-extra-DTO-field',{mutateResult:r=>({...r,authorizedNewEffect:true})});
  await failure('N07-oversized-envelope',{mutateResult:r=>({...r,continuation:'\0'.repeat(32768)})});
  await failure('N08-returned-frame-mismatch',{mutateItem:item=>({...item,frameId:1})});
  await failure('N08-returned-document-mismatch',{mutateItem:item=>({...item,documentId:'5'.repeat(32)})});
  await test('N09-source-change-during-await',async()=>{const h=makeFixture({holdEffect:true});const pending=h.request();await tick();eq('entered',h.status().metrics.extractions,1);h.current.target='other';h.current.epoch=Object.freeze({});h.releaseEffect();await pending;eq('DATA-none',h.status().metrics.dataCommits,0);eq('receipt-none',h.consume(),null);await h.request();eq('no-additional-effect',h.status().metrics.extractions,1);invariant(h);return h.status();});
  await test('N10-crash-reserved-before-effect',async()=>{const h=makeFixture({holdPermit:true});const pending=h.request();await tick();eq('reserved-spent',h.status().spent,true);eq('no-effect-yet',h.status().metrics.extractions,0);h.crash();h.releasePermit();await pending;await h.request();eq('UNKNOWN-retained',h.status().state,'UNKNOWN_DENY');eq('effect-zero',h.status().metrics.extractions,0);eq('DATA-none',h.status().metrics.dataCommits,0);invariant(h);return h.status();});
  await test('N10-crash-after-effect',async()=>{const h=makeFixture({holdEffect:true});const pending=h.request();await tick();h.crash();h.releaseEffect();await pending;await h.request();eq('UNKNOWN-retained',h.status().state,'UNKNOWN_DENY');eq('effect-once',h.status().metrics.extractions,1);eq('DATA-none',h.status().metrics.dataCommits,0);invariant(h);return h.status();});
  await test('N11-plausible-page-B-is-DATA-not-authority',async()=>{const h=makeFixture();h.snapshot.pageClaimsGenuineB=true;await h.request();const r=h.consume();eq('structural-DATA-accepted',r.kind,'DATA_ONLY');eq('no-semantic-authority',r.admission,'BLOCKED');await h.request();eq('no-additional-extract',h.status().metrics.extractions,1);invariant(h);return {...h.status(),semantic:'NOT_AUTHENTICATED'};});
  await test('N12-retired-epoch-late-completion',async()=>{const h=makeFixture({holdEffect:true});const pending=h.request();await tick();h.retire();h.releaseEffect();await pending;await h.request();eq('retirement-retained',h.status().state,'RETIRED_SPENT');eq('DATA-none',h.status().metrics.dataCommits,0);eq('effect-once',h.status().metrics.extractions,1);invariant(h);return h.status();});
  await test('N13-private-receipt-wrong-operation',async()=>{const h=makeFixture();await h.request();eq('wrong-op',h.consume(h.getReceipt(),h.proof({operationId:'6'.repeat(32)})),null);eq('no-consume',h.status().metrics.receiptConsumes,0);eq('original-receipt-still-exact',h.consume().kind,'DATA_ONLY');invariant(h);return h.status();});
  await test('N13-private-receipt-cross-epoch',async()=>{const a=makeFixture(),b=makeFixture();await a.request();await b.request();eq('cross-epoch',b.consume(a.getReceipt()),null);eq('no-cross-consume',b.status().metrics.receiptConsumes,0);eq('A.effect',a.status().metrics.extractions,1);eq('B.effect',b.status().metrics.extractions,1);invariant(a,'A.');invariant(b,'B.');return {...b.status(),additionalFixture:a.status()};});
  return{rows,witnesses,classification:'DATA_PATH_PASS / ADMISSION_BLOCKED',replayZero:'DATA classification and unchanged initial position only; READ cadence NOT_EXECUTED'};
}
run().then(r=>console.log(JSON.stringify(r))).catch(e=>{console.error(e.stack);console.error(JSON.stringify({completed:rows.map(r=>r.id),witnesses}));process.exitCode=1;});
