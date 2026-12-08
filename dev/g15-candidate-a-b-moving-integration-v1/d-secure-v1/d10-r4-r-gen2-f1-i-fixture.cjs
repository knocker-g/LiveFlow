'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),Module=require('node:module');
const base=__dirname;
function replace(source,from,to){assert.equal(source.split(from).length,2,from);return source.replace(from,()=>to);}
function compile(file,body){const m=new Module(file,module);m.filename=file;m.paths=module.paths;m._compile(body,file);return m.exports;}

const fp=path.join(base,'d10-r4-h2-corr-fixture.cjs');
let fixture=fs.readFileSync(fp,'utf8').replaceAll('\r\n','\n');
const F=(a,b)=>fixture=replace(fixture,a,b);
F('    let windows=0,', '    const traces=[];let aOp,bRoot,bChild,cRoot,cChild,dOp,lastAck,deadline,duplicated=false;\n    let windows=0,');
F("        wire.push([side,packet]);return packet;", [
 "        if(side==='content'&&packet.kind==='D_SOURCE_ADMITTED'&&packet.targetId===A&&!aOp)aOp=packet.generation;",
 "        if(side==='content'&&packet.kind==='D_DATA'){",
 "         if(packet.targetId===B){if(packet.operationId===packet.sourceId)bRoot=packet.operationId;else bChild=packet.operationId;}",
 "         if(packet.targetId===C){if(packet.operationId===packet.sourceId)cRoot=packet.operationId;else cChild=packet.operationId;}",
 "         if(packet.targetId==='DDDDDDDDDDD')dOp=packet.operationId;",
 "        }",
 "        if(side==='content'&&packet.kind==='D_SOURCE_ADMITTED'&&packet.generation===cChild){",
 "         if(kind==='lagSendFail')throw Error('synthetic send failure');",
 "         if(kind==='lagDuplicateRequest'&&!duplicated){duplicated=true;queueMicrotask(()=>t.pairs[0].client.postMessage(packet));}",
 "        }",
 "        if(side==='worker'&&packet.kind==='D_RESULT'&&packet.operationId===cChild&&packet.admissionAck){",
 "         traces.push(['OFFER',cChild]);",
 "         if(kind==='lagMarkerLost'){const {admissionAck,...rest}=packet;return rest;}",
 "         if(kind==='lagOfferRoot'||kind==='lagOfferTerminal'||kind==='lagDeniedLost'){",
 "          queueMicrotask(async()=>{t.pairs[0].client.postMessage({kind:'D_DATA_CANCEL',operationId:kind==='lagOfferTerminal'?bChild:bRoot});await new Promise(setImmediate);t.pairs[0].late(packet);});",
 "          return null;",
 "         }",
 "        }",
 "        if(side==='worker'&&packet.kind==='D_SOURCE_ADMISSION_ACK'&&packet.generation===cChild){",
 "         traces.push(['ACK_ATTEMPT',cChild,packet.accepted]);lastAck=packet;",
 "         if(kind==='lagWorkerSendFail')throw Error('synthetic Worker ACK send failure');",
 "         if(kind==='lagAckMalformed')return {...packet,accepted:'malformed'};",
 "         if(kind==='lagAckWrongGeneration')return {...packet,generation:'d'.repeat(32)};",
 "         if(kind==='lagAckWrongRoute')return {...packet,route:{...packet.route,tabId:99}};",
 "         if(kind==='lagDuplicateAck')queueMicrotask(()=>t.pairs[0].late(packet));",
 "         if(['lagAcceptedCancel','lagNav','lagLost','lagDeniedLost','lagLate','lagDisconnect','lagReplacement','lagWrongChannel','lagPeer','lagMediaWait','lagBeforeDeadline','lagAtDeadline','lagAfterDeadline','lagDelayedContinuation','lagTop','lagABA'].includes(kind))return null;",
 "        }",
 "        wire.push([side,packet]);return packet;"
].join('\n'));
F('        configure({h,realm,worker}) {', "        configure({h,realm,worker,indexedDB}) {\n            worker.fixtureBoundary=(...ev)=>{traces.push(ev);if(ev[0]==='REVOKE')traces.push(['REVOKE_TIME',ev[1],worker.performance.now()]);};\n            realm.fixtureBoundary=(event,id,value)=>{traces.push([event,id,value]);if(event==='ACK_WINDOW'&&id===cChild)deadline=value;if(event==='ACK_LATCHED'&&id===cChild&&kind==='lagDelayedContinuation')h.advanceClock(deadline+1);};\n            realm.fixtureRejectBootstrap=id=>id===cChild&&kind==='lagLocalStartupDenied';\n            indexedDB.beforeAck=async rows=>{\n             const record=[...rows.values()].find(row=>row.kind==='DATA'&&row.generation===cChild);\n             if(kind==='lagCancelCReserve'&&record?.result==='RESERVED'){indexedDB.beforeAck=null;t.pairs[0].client.postMessage({kind:'D_DATA_CANCEL',operationId:bChild});await new Promise(setImmediate);}\n             const b=[...rows.values()].find(row=>row.kind==='DATA'&&row.generation===(kind==='lagParentAckLost'?bRoot:bChild));\n             if((kind==='lagParentAckLost'&&b?.result==='PREDECESSOR_TARGET_LAG')||(kind==='lagChildAckLost'&&b?.result==='DENIED')){indexedDB.beforeAck=null;indexedDB.loseNext();}\n            };");
F("        if(sink==='throw')", "        if(sink==='throw')"); // exact fixture anchor retained
F("    await move(C,'missing');", "    await move(C,kind==='lagReadyC'?'ready':'missing');");
F("        shape=kind==='lagClean'?'missing':kind==='lagGeneric'?'generic':'unknown';", "        shape=kind==='lagLegacyR3'?'ready':kind==='lagGeneric'?'generic':kind==='lagUnknown'?'unknown':'missing';");
F("        await tick(2450);", "        await tick(2450);\n        if(kind==='lagLegacyR3'&&t.h.requests.length===2){await t.h.answer(1,payload('next-b'));await t.flush();}");
F("    await move(C,kind==='lagReadyC'?'ready':'missing');", "    await move(C,['lagReadyC','lagLegacyR3'].includes(kind)?'ready':'missing');");
F("    if(t.h.requests.length===2){await t.h.answer(1,payload('next-c'));await t.flush();}", [
 "    const local=()=>traces.filter(([e,id])=>e==='LOCAL_CONFIRM'&&id===cChild).length;",
 "    const accepted=()=>traces.filter(([e,id])=>e==='WORKER_ACCEPT'&&id===cChild).length;",
 "    const pending=['lagAcceptedCancel','lagNav','lagLost','lagLate','lagDisconnect','lagReplacement','lagWrongChannel','lagPeer','lagMediaWait','lagBeforeDeadline','lagAtDeadline','lagAfterDeadline','lagDelayedContinuation','lagTop','lagABA'].includes(kind);",
 "    if(pending){assert.ok(lastAck);assert.equal(local(),0);assert.equal(t.h.requests.length,1);}",
 "    if(['lagBeforeDeadline','lagAtDeadline','lagAfterDeadline','lagDelayedContinuation'].includes(kind)){",
 "      assert.ok(Number.isFinite(deadline));const offset=['lagBeforeDeadline','lagDelayedContinuation'].includes(kind)?-1:kind==='lagAtDeadline'?0:1;",
 "      t.h.advanceClock(deadline+offset);t.pairs[0].late(lastAck);await t.flush();",
 "    }",
 "    if(kind==='lagMediaWait'){",
"      t.video.readyState=0;await cue('canplay');t.pairs[0].late(lastAck);await t.flush();",
 "      assert.equal(t.launches.filter(name=>name==='liveflow-danmaku').length,1,'C animation before switching to D');",
 "      assert.equal(t.h.requests.length,1,'C fetch before switching to D');",
 "      t.video.readyState=4;snapshot='DDDDDDDDDDD';shape='ready';t.show(snapshot);await cue('yt-navigate-finish');await tick(5600);",
 "    }",
 "    if(kind==='lagTop'||kind==='lagABA'){",
 "      if(kind==='lagTop')t.show(null);else{snapshot=A;shape='ready';t.show(A);}",
 "      await cue('yt-navigate-finish');t.pairs[0].late(lastAck);await t.flush();",
 "    }",
 "    if(kind==='lagAcceptedCancel'){",
 "      t.pairs[0].client.postMessage({kind:'D_DATA_CANCEL',operationId:bChild});await t.flush();t.pairs[0].late(lastAck);await t.flush();",
 "    }",
 "    if(kind==='lagNav'||kind==='lagLate'){",
 "      if(kind==='lagLate')await tick(306000);",
 "      snapshot='DDDDDDDDDDD';shape='ready';t.show(snapshot);await cue('yt-navigate-finish');",
 "      t.pairs[0].late(lastAck);await t.flush();await tick(kind==='lagLate'?306300:5600);",
 "    }",
 "    if(['lagDisconnect','lagReplacement','lagWrongChannel'].includes(kind)){",
 "     if(kind==='lagReplacement')restart();",
 "     t.pairs[0].client.disconnect();await t.flush();",
 "     t.pairs[0].late(lastAck);",
 "     if(kind==='lagWrongChannel'){const fresh=t.pairs.at(-1);assert.notEqual(fresh,t.pairs[0]);fresh.late(lastAck);}",
 "     await t.flush();",
 "    }",
 "    let peerProgress=false;",
 "    if(kind==='lagPeer'){",
 "      t.h.api.runtime.connect({name:'lf-d-secure-data-v1'});const peer=t.pairs.at(-1);",
 "      peer.worker.sender.tab={id:42};peer.worker.sender.documentId='f'.repeat(32);await t.flush();",
 "      await tick(5500);const id='9'.repeat(32);",
 "      peer.client.postMessage({kind:'D_DATA',operationId:id,sourceId:id,targetId:C});await t.flush();",
 "      const result=peer.replies.find(p=>p.kind==='D_RESULT'&&p.operationId===id);",
 "      assert.ok(result?.replayReady&&result.result?.status==='OK');",
 "      peer.client.postMessage({kind:'D_SOURCE_ADMITTED',generation:id,targetId:C,mode:'replay'});",
 "      peer.client.postMessage({kind:'D_ACCOUNT',requestId:1,generation:id,operation:id+':READ:1',action:'CLAIM',mode:'replay'});await t.flush();",
 "      peerProgress=peer.replies.some(p=>p.kind==='D_ACCOUNT_RESULT'&&p.requestId===1&&p.status==='COMMITTED');assert.ok(peerProgress);",
 "      peer.client.postMessage({kind:'D_ACCOUNT',requestId:2,generation:id,operation:id+':READ:1',action:'NO_EMISSION'});await t.flush();",
 "      assert.ok(peer.replies.some(p=>p.kind==='D_ACCOUNT_RESULT'&&p.requestId===2&&p.status==='COMMITTED'));",
 "      t.pairs[0].late(lastAck);await t.flush();",
 "    }",
 "    if(['lagLost','lagDeniedLost','lagAckMalformed','lagAckWrongGeneration','lagAckWrongRoute','lagWorkerSendFail'].includes(kind))await tick(306000);",
 "    if(t.h.requests.length>=2){const i=t.h.requests.length-1;await t.h.answer(i,payload('next-c'));await t.flush();}",
 "    const cFetch=t.h.requests.filter(request=>JSON.parse(request.init.body).continuation==='seed-'+C).length;",
 "    for(const request of t.h.requests){assert.equal(request.init.method,'POST');assert.equal(request.init.credentials,'omit');}",
 "    const boundary={accepted:accepted(),local:local(),cFetch,",
 "      sent:traces.filter(([e,id])=>e==='ACK_SENT'&&id===cChild).map(([, ,v])=>v),",
 "      sendThrows:traces.filter(([e,id])=>e==='ACK_SEND_THROW'&&id===cChild).length,",
 "      eligible:traces.filter(([e,id])=>e==='ELIGIBLE'&&id===cChild).length,",
 "      bootstrap:traces.filter(([e,id])=>e==='BOOTSTRAP'&&id===cChild).length,",
 "      final:traces.filter(([e,id])=>e==='FINAL_ADMISSION'&&id===cChild).length,",
 "      closed:traces.filter(([e,id])=>e==='CLOSED'&&id===cChild).length,",
 "      priorFullL1:(()=>{const a=traces.findIndex(([e,id])=>e==='FULL_L1'&&id===aOp), l=traces.findIndex(([e,id])=>e==='TRANSPORT_CLEAR'&&id===aOp), c=traces.findIndex(([e,id])=>e==='OFFER'&&id===cChild);return {full:a>=0,transport:l>=0,ordered:a>=0&&l>a&&c>l};})(),",
 "      order:traces.flatMap(([e,id])=>id===cChild?[e]:e==='CANCEL'&&(id===bRoot||id===bChild)?['B_CANCEL']:[]),",
 "      received:traces.filter(([e,id])=>e==='ACK_RECEIVED'&&id===cChild).map(([, ,v])=>v),",
 "      claims:traces.filter(([e,id])=>e==='ACCOUNT_CLAIM'&&id===cChild).map(([, ,v])=>v),",
 "      begins:traces.filter(([e,id])=>e==='ACCOUNT_BEGIN'&&id===cChild).map(([, ,v])=>v),",
 "      enqueuedRevokes:wire.filter(([s,p])=>s==='content'&&p.kind==='D_SOURCE_REVOKED'&&p.generation===cChild).length,",
 "      revokedBeforeDeadline:traces.some(([e,id,at])=>e==='REVOKE_TIME'&&id===cChild&&at<deadline),",
 "      revoked:traces.filter(([e,id])=>e==='REVOKE'&&id===cChild).map(([, ,v])=>v),",
 "      cancelReceived:traces.filter(([e,id])=>e==='CANCEL'&&id===(kind==='lagOfferRoot'||kind==='lagDeniedLost'?bRoot:bChild)).length,",
 "      subsequentD:!!dOp&&t.messages('D_SOURCE_ADMITTED').some(p=>p.generation===dOp),peerProgress};"
].join('\n'));
F('    return {counts,events,throws,wire:', '    return {counts,boundary,events,throws,wire:');
F('module.exports={verify};','module.exports={focus};');
F("                answer[0].documentId=request.target.documentIds[0];",
 "                answer[0].documentId=request.target.documentIds[0];\n                if(kind==='lagCancelCMain'&&cChild&&snapshot===C){t.pairs[0].client.postMessage({kind:'D_DATA_CANCEL',operationId:bRoot});await new Promise(setImmediate);}");
F("        await tick(2450);", "        await tick(2450);\n        if(kind==='lagRetiredBudgetSpent'){const row=[...t.db.rows].find(([,v])=>v.kind==='DATA'&&v.generation===aOp);assert.ok(row);t.db.rows.set(row[0],{...row[1],postOwnerSpent:true});}");
const {focus}=compile(fp,fixture);
function instrument(built){
 let worker=built.workerCode,content=built.contentCode;
 const W=(a,b)=>worker=replace(worker,a,b), C=(a,b)=>content=replace(content,a,b);
 W("     dataQueue.remove(port,request.operationId);","     dataQueue.remove(port,request.operationId);globalThis.fixtureBoundary?.('CANCEL',request.operationId);");
 W("if(offered===request.generation)offered=null;\n    }else if(record?.ackRequired===true){", "if(offered===request.generation)offered=null;globalThis.fixtureBoundary?.('REVOKE',request.generation,record.admitted);\n    }else if(record?.ackRequired===true){");
 W("record.lineage=null;}", "record.lineage=null;globalThis.fixtureBoundary?.('WORKER_ACCEPT',request.generation);}");
 W("mode:record.mode,accepted});}catch{}", "mode:record.mode,accepted});globalThis.fixtureBoundary?.('ACK_SENT',request.generation,accepted);}catch{globalThis.fixtureBoundary?.('ACK_SEND_THROW',request.generation);}");
 W("closed=true;ports.delete(port);dataQueue.remove(port);","closed=true;ports.delete(port);dataQueue.remove(port);globalThis.fixtureBoundary?.('CLOSED',offered);");
 W("    if(!closed)port.postMessage({kind:'D_ACCOUNT_RESULT',requestId:request.requestId,status});",
   "    globalThis.fixtureBoundary?.('ACCOUNT_'+request.action,request.generation,typeof status==='string'?status:status?.kind);if(!closed)port.postMessage({kind:'D_ACCOUNT_RESULT',requestId:request.requestId,status});");
 C("    value.confirmed=true;", "    value.confirmed=true;globalThis.fixtureBoundary?.('LOCAL_CONFIRM',value.operationId);");
 C("    control.eligible.set(value.operationId,()=>current(candidate)?value.mode:null);", "    control.eligible.set(value.operationId,()=>current(candidate)?value.mode:null);globalThis.fixtureBoundary?.('ELIGIBLE',value.operationId);");
 C("v.ackRequested=true;", "v.ackRequested=true;globalThis.fixtureBoundary?.('ACK_WINDOW',v.operationId,deadline);");
 C("v.ackWindow={received:at,deadline};end(true);","v.ackWindow={received:at,deadline};end(true);globalThis.fixtureBoundary?.('ACK_LATCHED',v.operationId);");
 C("     entry.ack(packet.accepted);", "     globalThis.fixtureBoundary?.('ACK_RECEIVED',packet.generation,packet.accepted);entry.ack(packet.accepted);");
 C("if(needsAck){confirmedAckCandidate=c;}", "if(needsAck){confirmedAckCandidate=c;globalThis.fixtureBoundary?.('FINAL_ADMISSION',operationId);}");
 C("const packet=devAuthority.envelope(successor.candidate,request.operationId);","const packet=globalThis.fixtureRejectBootstrap?.(info.operationId)?null:devAuthority.envelope(successor.candidate,request.operationId);");
 C("                    const accepted=bootstrap.receive(packet);", "                    globalThis.fixtureBoundary?.('BOOTSTRAP',info.operationId);const accepted=bootstrap.receive(packet);");
 C("    if(receipt)activeH1?.('FULL_L1_PASS','FULL_L1_RECEIPT');", "    if(receipt){activeH1?.('FULL_L1_PASS','FULL_L1_RECEIPT');globalThis.fixtureBoundary?.('FULL_L1',activeBinding?.operationId);}");
 C("activeH1?.('LOCAL_TRANSPORT_EXIT','LOCAL_TRANSPORT_CLEAR');", "activeH1?.('LOCAL_TRANSPORT_EXIT','LOCAL_TRANSPORT_CLEAR');globalThis.fixtureBoundary?.('TRANSPORT_CLEAR',activeBinding?.operationId);");
 return {...built,workerCode:worker,contentCode:content};
}

async function verify(built,baseline,adapter){
 const candidate=instrument(built);
 const cases=['lagClean','lagOfferRoot','lagOfferTerminal','lagAcceptedCancel','lagNav','lagLost','lagDeniedLost',
    'lagAckMalformed','lagAckWrongGeneration','lagAckWrongRoute','lagWorkerSendFail','lagMarkerLost','lagLocalStartupDenied',
    'lagWrongChannel','lagDuplicateAck','lagDuplicateRequest','lagLate','lagDisconnect','lagReplacement','lagSendFail','lagPeer',
    'lagMediaWait','lagBeforeDeadline','lagAtDeadline','lagAfterDeadline','lagDelayedContinuation','lagTop','lagABA',
    'lagCancelCReserve','lagCancelCMain','lagRetiredBudgetSpent','lagParentAckLost','lagChildAckLost','lagGeneric','lagUnknown','direct','lagReadyC','lagLegacyR3'];
 const summary={};
 const red=await focus(baseline,adapter,'lagClean','on');
 assert.deepEqual([red.wire.filter(([side,p])=>side==='content'&&p.kind==='D_DATA').length,red.counts.main,red.counts.fetch,red.counts.animation],[4,4,1,1]);
 assert.equal(red.counts.cChild,false);
 for(const k of cases){
  if(process.env.LIVEFLOW_F1_I_TRACE)console.error(k);
  const r=await focus(candidate,adapter,k,'on'),b=r.boundary,n=r.counts;
  const ok=['lagClean','lagAcceptedCancel','lagDuplicateAck','lagDuplicateRequest','lagPeer','lagBeforeDeadline'].includes(k);
  const legacy=['direct','lagReadyC','lagLegacyR3'].includes(k);
  if(!legacy){
   assert.equal(b.local,ok?1:0,k+' local');
   assert.equal(b.final,ok||k==='lagLocalStartupDenied'?1:0,k+' final');
   assert.equal(b.bootstrap,ok?1:0,k+' bootstrap');
   assert.equal(b.eligible,ok?1:0,k+' eligible');
   assert.deepEqual(b.claims,ok?['COMMITTED']:[],k+' CLAIM');
   assert.deepEqual(b.begins,ok?['COMMITTED']:[],k+' BEGIN');
   assert.equal(b.cFetch,ok?1:0,k+' actual C fetch');
  }else{
   const reference=await focus(baseline,adapter,k,'on');
   if(k==='lagReadyC'){
    assert.equal(n.cChild,false);
    assert.deepEqual({...n,cAssociation:false},reference.counts,k+' effects');
    const ordinaryReadyWire=r.wire.map(([side,packet])=>{
     if(side!=='content'||packet.kind!=='D_DATA'||packet.targetId!=='CCCCCCCCCCC')return [side,packet];
     const {postOwner,...ordinary}=packet;
     assert.ok(postOwner);
     return [side,ordinary];
    });
    assert.deepEqual(ordinaryReadyWire,reference.wire,k+' wire excluding existing conditional association');
   }else{
    assert.deepEqual(n,reference.counts,k+' effects');
    assert.deepEqual(r.wire,reference.wire,k+' wire');
   }
   assert.deepEqual(r.rows,reference.rows,k+' rows');
  }
  if(ok){
   assert.equal(b.accepted,1,k);assert.deepEqual(b.sent,[true],k);assert.deepEqual(b.received,[true],k);
   const phases=['OFFER','WORKER_ACCEPT','ACK_SENT','ACK_RECEIVED','FINAL_ADMISSION','BOOTSTRAP','LOCAL_CONFIRM','ELIGIBLE','ACCOUNT_CLAIM','ACCOUNT_BEGIN'];
   assert.ok(phases.every(s=>b.order.includes(s)),k+' phase presence');
   assert.ok(phases.every((s,i)=>i===0||b.order.indexOf(phases[i-1])<b.order.indexOf(s)),k+' phase order');
   assert.equal(b.priorFullL1.ordered,true,k+' exact incumbent A');
  }
  if(['lagOfferRoot','lagOfferTerminal','lagDeniedLost'].includes(k)){assert.equal(b.cancelReceived,1,k);assert.equal(b.accepted,0,k);assert.deepEqual(b.sent,[false],k);}
  if(k==='lagAcceptedCancel')assert.ok(b.order.indexOf('WORKER_ACCEPT')<b.order.indexOf('B_CANCEL')&&b.order.indexOf('B_CANCEL')<b.order.indexOf('ACK_RECEIVED')&&b.cancelReceived===1);
  if(k==='lagWorkerSendFail'){assert.equal(b.sendThrows,1);assert.deepEqual(b.sent,[]);}
  if(k==='lagMarkerLost'){assert.equal(b.accepted,0);assert.deepEqual(b.sent,[]);}
  if(['lagLost','lagLate','lagNav','lagAckMalformed','lagAckWrongGeneration','lagAckWrongRoute','lagWorkerSendFail',
      'lagLocalStartupDenied','lagMediaWait','lagAtDeadline','lagAfterDeadline','lagDelayedContinuation'].includes(k)){
   assert.deepEqual(b.revoked,[true],k+' accepted generation revoke');
  }
  if(['lagAtDeadline','lagAfterDeadline'].includes(k))assert.ok(!b.order.includes('ACK_LATCHED'),k+' expired');
  if(k==='lagDelayedContinuation')assert.ok(b.order.includes('ACK_LATCHED')&&!b.order.includes('FINAL_ADMISSION'),k+' latched then expired');
  if(k==='lagNav'){assert.ok(b.revokedBeforeDeadline,k+' immediate revoke');}
  if(['lagNav','lagLate','lagMediaWait'].includes(k))assert.equal(b.subsequentD,true,k+' independent successor');
  if(['lagDisconnect','lagReplacement','lagWrongChannel'].includes(k))assert.equal(b.closed,1,k+' closed original channel');
  if(k==='lagPeer')assert.equal(b.peerProgress,true);
  if(['lagCancelCReserve','lagRetiredBudgetSpent'].includes(k)){assert.equal(n.main,4);assert.equal(b.accepted,0);}
  if(k==='lagCancelCMain'){assert.equal(n.main,5);assert.equal(b.accepted,0);assert.ok(b.order.includes('B_CANCEL'));}
  if(k==='lagClean'){
   assert.deepEqual([r.wire.filter(([side,p])=>side==='content'&&p.kind==='D_DATA').length,n.main,n.fetch,n.animation],[5,5,2,2]);
   assert.ok(!r.wire.some(([side,p])=>side==='content'&&p.kind==='D_SOURCE_ADMITTED'&&p.targetId==='BBBBBBBBBBB'));
  }
  const retired=r.rows.filter(([,row])=>row.postOwnerSpent).length;
  const noDebit=['lagReadyC','lagLegacyR3','lagParentAckLost','lagChildAckLost','lagGeneric','lagUnknown'].includes(k);
  assert.equal(retired,noDebit?0:1,k+' A debit');
  assert.equal(n.public,0,k);
  summary[k]={...b,data:r.wire.filter(([side,p])=>side==='content'&&p.kind==='D_DATA').length,main:n.main,read:n.fetch,animation:n.animation,cChild:n.cChild,retired};
 }
 const legacy=require('./d10-r-discrimination-fixture.cjs');
 const live=await legacy.crossTarget(adapter.exports(built),'lagLive',true);
 assert.deepEqual(live,await legacy.crossTarget(adapter.exports(baseline),'lagLive',true));
 return {red:{data:4,main:4,read:1,animation:1},summary,live};
}

module.exports={verify};
