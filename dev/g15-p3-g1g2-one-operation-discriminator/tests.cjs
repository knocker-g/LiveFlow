'use strict';
const assert=require('node:assert/strict');
const {make,adapterInfo}=require('./harness.cjs');
const rows=[],witnesses=[],actors=[];let active='',ordinal=0,semanticWitness=null;
function eq(label,value,expected){witnesses.push(active+':'+(++ordinal)+':'+label);assert.deepEqual(value,expected,witnesses.at(-1));}
function fixture(options){const h=make(options);actors.push(h);return h;}
async function test(id,body){active=id;ordinal=0;const begin=actors.length,w=witnesses.length;await body();const snapshots=actors.slice(begin).map(h=>h.status());
  for(const [i,s]of snapshots.entries()){
    const m=s.metrics;eq('instance-'+i+' errors',m.errors,[]);eq('instance-'+i+' iframe queries',m.iframeQueries,0);
    for(const key of ['ownerClaims','bootstrapPermits','liveReads','replayReads','newGrants','staleMutations','indicators'])eq('instance-'+i+' '+key,m[key],0);
    eq('instance-'+i+' ports <=1',m.ports<=1,true);eq('instance-'+i+' worker used <=1',m.workerUsedTransitions<=1,true);
    eq('instance-'+i+' extraction <=1',m.extracts<=1,true);
  }
  rows.push({id,result:'PASS',assertions:witnesses.length-w,instances:snapshots});
}
async function positive(replay=false,extra={}){const h=fixture({replay});Object.assign(h.snapshot,extra);await h.open();eq('before-reserve-extract',h.status().metrics.extracts,0);eq('request',h.request(),true);await h.pump();const s=h.status();eq('data-state',s.dataState,'ADMISSION_PENDING');eq('one-port',s.metrics.ports,1);eq('worker-used',s.metrics.workerUsedTransitions,1);eq('one-effect',s.metrics.extracts,1);eq('mode',s.mode,replay?'replay':'live');eq('trace-order',s.metrics.trace.slice(0,4),['ORIGINAL_CONNECT','DATA_RESERVED','WORKER_USED','EXTRACT_ENTERED']);const r=h.consume();eq('DATA-receipt',r.kind,'DATA_ONLY');eq('admission',r.ownerAdmission,'BLOCKED');eq('no-new-right',r.authorizedNewEffect,false);eq('receipt-once',h.consume(),null);return h;}
async function rejectedData(options,change){const h=fixture(options);change?.(h);await h.open();h.request();await h.pump();eq('one-attempt',h.status().metrics.extracts,1);eq('no-data',h.status().metrics.dataReceipts,0);eq('no-retry',h.request(),false);await h.pump();eq('effect-still-one',h.status().metrics.extracts,1);eq('worker-still-spent',h.status().workerUsed,true);}
async function run(){
  if(process.argv.includes('--red-control')){
    active='RED-WORKER-GUARD-DISABLED';const h=fixture({disableWorkerGuard:true});await h.open();h.request();await h.pump();h.raw(h.knownMessage());await h.pump();eq('duplicate-fixed-effect-must-stay-one',h.status().metrics.extracts,1);throw Error('Expected RED did not occur');
  }
  await test('P1-Direct-Live-no-iframe',()=>positive());
  await test('P2-Direct-Replay-no-iframe',()=>positive(true));
  await test('P3-Replay-zero-DATA-only',async()=>{const h=await positive(true);eq('initial-zero-unchanged',h.current.position,0);});
  await test('P4-Premiere-live-classification',()=>positive(false,{isPremiere:true}));
  await test('P5-original-document-operation-receipt',async()=>{const h=await positive();eq('consumed-receipt-once',h.status().metrics.dataReceiptConsumes,1);eq('reservation-once',h.status().metrics.dataReservations,1);});
  await test('P6-no-second-extract-after-mode-known',async()=>{const h=await positive();eq('second-request',h.repeatFixedExtraction(),false);h.raw(h.knownMessage());await h.pump();eq('still-one',h.status().metrics.extracts,1);});
  await test('N1-duplicate-DATA-request',async()=>{const h=fixture();await h.open();eq('first',h.request(),true);eq('duplicate',h.request(),false);await h.pump();eq('one',h.status().metrics.extracts,1);});
  await test('N2-reentrant-original-connect-and-worker',async()=>{
    const a=fixture();a.onConnect(()=>a.start());await a.open();eq('reentrant-connect-once',a.status().metrics.ports,1);a.request();await a.pump();
    const b=fixture();await b.open();b.onUsed(()=>b.raw(b.knownMessage()));b.request();await b.pump();eq('worker-used-once',b.status().metrics.workerUsedTransitions,1);eq('effect-once',b.status().metrics.extracts,1);
  });
  await test('N3-wrong-Document-frame',async()=>{
    const a=fixture();await a.open();eq('wrong-document',a.request(a.proof({document:{}})),false);eq('no-reservation',a.status().metrics.dataReservations,0);
    const b=fixture({senderFrame:1});await b.open();eq('wrong-sender-frame',b.request(),false);eq('no-effect',b.status().metrics.extracts,0);
  });
  await test('N4-wrong-Port-operation-route',async()=>{
    for(const kind of ['port','operationId','route']){const h=fixture();await h.open();const change=kind==='port'?{port:{}}:kind==='operationId'?{operationId:'3'.repeat(32)}:{route:{...h.proof().route,documentId:'4'.repeat(32)}};eq(kind+' denied',h.request(h.proof(change)),false);eq(kind+' no-effect',h.status().metrics.extracts,0);}
    const h=fixture();await h.open();h.raw({kind:'DATA_ONLY_PROPOSED',operationId:'5'.repeat(32)});await h.pump();eq('invalid-wire-spends-worker',h.status().metrics.workerUsedTransitions,1);eq('invalid-wire-no-effect',h.status().metrics.extracts,0);h.start();await h.pump();eq('no-port-refund',h.status().metrics.ports,1);
  });
  await test('N5-wrong-video-target',()=>rejectedData({},h=>h.snapshot.currentVideoEndpoint.watchEndpoint.videoId='other'));
  await test('N6-missing-mode',()=>rejectedData({},h=>delete h.renderer.isReplay));
  await test('N7-missing-context-continuation',async()=>{await rejectedData({},h=>delete h.window.INNERTUBE_CONTEXT);await rejectedData({},h=>delete h.renderer.continuations[0].reloadContinuationData.continuation);});
  await test('N8-corrupt-oversized-DTO',async()=>{await rejectedData({corrupt:r=>({...r,unauthorizedGrant:true})});await rejectedData({corrupt:r=>({...r,continuation:'\0'.repeat(32768)})});});
  await test('N9-video-changes-during-await',async()=>{const h=fixture({hold:true});await h.open();h.request();await h.pump();eq('entered',h.status().metrics.extracts,1);h.current.video=Object.freeze({});h.release();await h.pump();eq('no-stale-receipt',h.status().metrics.dataReceipts,0);eq('no-new-extract',h.request(),false);});
  await test('N10-worker-effect-failure-after-spent',()=>rejectedData({effectFailure:true}));
  await test('N11-crash-UNKNOWN-no-refund',async()=>{
    const a=fixture();await a.open();a.onUsed(()=>a.crash());a.request();await a.pump();eq('pre-effect-crash-zero',a.status().metrics.extracts,0);eq('UNKNOWN-before',a.status().dataState,'UNKNOWN_DENY');eq('no-reissue-before',a.request(),false);
    const b=fixture({hold:true});await b.open();b.request();await b.pump();b.crash();b.release();await b.pump();eq('UNKNOWN-after',b.status().dataState,'UNKNOWN_DENY');eq('no-reissue-after',b.request(),false);b.start();eq('port-still-one',b.status().metrics.ports,1);
  });
  await test('N12-late-retired-epoch',async()=>{const h=fixture({hold:true});await h.open();h.request();await h.pump();h.retire();h.release();await h.pump();eq('retired',h.status().dataState,'RETIRED');eq('late-data-zero',h.status().metrics.dataReceipts,0);eq('retry-denied',h.request(),false);});
  await test('N13-attempt-second-fixed-extract',async()=>{const h=await positive();eq('candidate-deny',h.repeatFixedExtraction(),false);h.raw(h.knownMessage());await h.pump();eq('one-courier',h.status().metrics.couriers,1);eq('one-effect',h.status().metrics.extracts,1);});
  await test('N14-attempt-original-Port-reset',async()=>{const h=await positive();eq('no-reset-interface',h.attemptPortReset(),false);h.start();await h.pump();eq('one-port',h.status().metrics.ports,1);eq('worker-not-reset',h.status().metrics.workerUsedTransitions,1);});
  await test('N15-identical-genuine-fake-B-observation',async()=>{
    const genuine=await positive(),fake=await positive();
    const auditorGenuine={semanticLabel:'B',observations:genuine.status()},auditorImitation={semanticLabel:'A-with-B-page-data',observations:fake.status()};
    eq('same-observations-effects',auditorGenuine.observations,auditorImitation.observations);
    eq('auditor-labels-distinct',auditorGenuine.semanticLabel!==auditorImitation.semanticLabel,true);
    semanticWitness={auditorOnlyLabels:[auditorGenuine.semanticLabel,auditorImitation.semanticLabel],sameConsumerObservations:true,mode:genuine.status().mode,
      warning:'Labels are never inputs to extractor/Worker/consumer; no actual media or server genuineness claim'};
  });
  return{rows,witnesses,adapterInfo,semantic:'SEMANTICALLY_UNDECIDABLE',semanticWitness,ownerAdmission:'BLOCKED'};
}
run().then(x=>console.log(JSON.stringify(x))).catch(e=>{console.error(e.stack);console.error(JSON.stringify({completed:rows.map(r=>r.id),witnesses}));process.exitCode=1;});
