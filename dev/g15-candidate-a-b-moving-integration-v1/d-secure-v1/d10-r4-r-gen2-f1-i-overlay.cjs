'use strict';

// Keep the acknowledged R3 denial and the one-use GEN2 budget on the original Port.
// Only the dependent child uses a private admission ACK.
function worker(edit) {
    edit("dev-b-authority", [
        ["     if(postWitness?.operationId===request.operationId)postWitness=null;",
         `     for(const lag of [lagParent,inFlightLag]){
      if(lag?.f1&&(lag.sourceId===request.operationId||lag.child===request.operationId))lag.f1.cancelled=true;
     }
     if(postWitness?.operationId===request.operationId||typeof postWitness?.terminalId==='string'&&postWitness.terminalId===request.operationId)postWitness=null;`],
        [`     if(postParent?.b===request.operationId)postParent.cancelled=true;
     if(inFlightPost?.b===request.operationId)inFlightPost.cancelled=true;`,
         `     if(postParent&&(postParent.b===request.operationId||typeof postParent.bTerminal==='string'&&postParent.bTerminal===request.operationId))postParent.cancelled=true;
     if(inFlightPost&&(inFlightPost.b===request.operationId||typeof inFlightPost.bTerminal==='string'&&inFlightPost.bTerminal===request.operationId))inFlightPost.cancelled=true;`],
        ["      postWitness.owner===old&&postWitness.operationId===association.b&&",
         `      postWitness.owner===old&&postWitness.operationId===association.b&&
      (!postWitness.r3Proof||postWitness.r3Proof.predecessor===old&&
       postWitness.r3Proof.sourceId===association.b&&postWitness.r3Proof.targetId===postWitness.targetId&&
       postWitness.r3Proof.child===postWitness.terminalId&&!postWitness.r3Proof.cancelled&&!postWitness.r3Proof.f1.cancelled)&&`],
        ["{owner:old, a:association.a, b:association.b, sourceId,targetId}:null;",
         "{owner:old, a:association.a, b:association.b, bTerminal:postWitness.terminalId, sourceId,targetId}:null;"],
        ["   if(!postChild)postParent=null;",
         `   if(postWitness?.terminalId&&!(!postChild&&postField&&post))postWitness=null;
   if(!postChild)postParent=null;`],
        ["     lagParent={sourceId,targetId,predecessor:previous};",
         "     lagParent={sourceId,targetId,predecessor:previous,f1:witnessInFlight};"],
        ["   try{const op=createDataOperation({api,channel:port,operationId,sourceId,targetId,reserve:claim,",
         `   let cleanR3=null;
   try{const op=createDataOperation({api,channel:port,operationId,sourceId,targetId,reserve:claim,`],
        ["      observeCleanDenial:()=>{if(witnessInFlight&&!witnessInFlight.cancelled&&exactA(witnessOwner))postWitness=witnessInFlight;},",
         `      observeCleanDenial:()=>{
       if(witnessInFlight&&!witnessInFlight.cancelled&&exactA(witnessOwner))postWitness=witnessInFlight;
       const f1=committedLag?.f1;
       if(!postField&&!discoveryField&&exactLag(committedLag)&&f1&&!f1.cancelled&&
          f1.owner===committedLag.predecessor&&exactA(f1.owner)&&f1.operationId===sourceId&&f1.targetId===targetId)
        cleanR3={owner:f1.owner,operationId:sourceId,targetId,terminalId:operationId,r3Proof:committedLag};
      },`],
        [`    }else reply(result);
    if(outcome?.qualified===true&&!closed)`,
         `    }else {
     reply(result);
     if(cleanR3&&exactLag(committedLag)&&!committedLag.f1.cancelled&&exactA(cleanR3.owner))postWitness=cleanR3;
    }
    if(outcome?.qualified===true&&!closed)`],
        ["     dataQueue.remove(port,request.operationId);",
         `     const f1Offer=spent.get(offered);
     if(f1Offer?.lineage&&!f1Offer.admitted&&[f1Offer.lineage.b,f1Offer.lineage.bTerminal].includes(request.operationId)){
      f1Offer.lineage.cancelled=true;f1Offer.revoked=true;offered=null;
     }
     dataQueue.remove(port,request.operationId);`],
        [`     if(offered===request.generation)offered=null;
    }else if(Reflect.ownKeys(request).length===4&&`,
         `     if(offered===request.generation)offered=null;
    }else if(record?.ackRequired===true){
     if(Reflect.ownKeys(request).length!==4||request.targetId!==record.targetId||request.mode!==record.mode||record.admitted===true||record.ackHandled===true)return;
     record.ackHandled=true;
     const lineage=record.lineage;
     const accepted=offered===request.generation&&!record.revoked&&!!lineage&&!lineage.cancelled&&!!lineage.bTerminal&&lineage.owner===lastAdmitted&&lastAdmitted.explicitlyRevoked===true;
     if(accepted){record.admitted=true;lastAdmitted=record;lagParent=null;discoveryParent=null;postWitness=null;postParent=null;record.lineage=null;}
     try{port.postMessage({kind:'D_SOURCE_ADMISSION_ACK',generation:request.generation,route,targetId:record.targetId,mode:record.mode,accepted});}catch{}
    }else if(Reflect.ownKeys(request).length===4&&`],
        ["    if(outcome?.qualified===true&&result?.mode==='replay'){",
         `    const ackRequired=committedPost===true&&!!post?.bTerminal;
    if(outcome?.qualified===true&&result?.mode==='replay'){`],
        ["port.postMessage({kind:'D_RESULT',operationId,route,result,replayReady:true});",
         "port.postMessage({kind:'D_RESULT',operationId,route,result,replayReady:true,...(ackRequired?{admissionAck:true}:{})});"],
        ["mode:result.mode,admitted:false,revoked:false});offered=operationId;",
         "mode:result.mode,admitted:false,revoked:false,...(ackRequired?{ackRequired:true,lineage:post}:{})});offered=operationId;"]
    ]);
}

function content(edit) {
    edit("dev-d-reconcile", [
        [`candidateAttempt.stage==="INITIAL"&&
      !candidateAttempt.transition&&!candidateAttempt.postOwner;`,
         `(candidateAttempt.stage==="INITIAL"||candidateAttempt.stage==="RECOVERY"&&candidateAttempt.lag===true&&
      attempt===candidateAttempt&&operationId!==sourceId&&operationId===candidateAttempt.operationId&&
      !candidateAttempt.discovery&&navigation.observed()===navigationState&&dataChannel.connection()===candidateAttempt.connection)&&
      !candidateAttempt.transition&&!candidateAttempt.postOwner;`],
        ["  row.postInvalid=true;dropRecoveryWait(row);",
         "  row.postInvalid=true;dropRecoveryWait(row);if(row.pendingAdmission)authority.revokeAdmission(row.pendingAdmission);"],
        [`   invalidatePost(attempt);
   attempt={identity,navigation:navigationState,sourceId,operationId:sourceId,predecessor,connection,discovery,postOwner,`,
         `   const postAck=!!postOwner&&attempt?.lag===true&&attempt.stage==='RECOVERY';
   invalidatePost(attempt);
   attempt={identity,navigation:navigationState,sourceId,operationId:sourceId,predecessor,connection,discovery,postOwner,postAck,`],
        ["candidateAttempt.stage===\"INITIAL\"||candidateAttempt.postChild?candidateAttempt.postOwner:undefined),latest=",
         "candidateAttempt.stage===\"INITIAL\"||candidateAttempt.postChild?candidateAttempt.postOwner:undefined,candidateAttempt.postChild===true&&candidateAttempt.postAck),latest="],
        ["const result=establish(held.result,observed,navigationState,identity,row.operationId,coordinator,receipt);",
         `const outcome=establish(held.result,observed,navigationState,identity,row.operationId,coordinator,receipt);
    const result=authority.needsAdmissionAck(held.result)?await outcome:outcome;`],
        ["    const c=authority.admit({realm,route,result,operationId,previous:active,coordinator,receipt,replayScope:",
         `    const needsAck=authority.needsAdmissionAck(result);
    const stamp=needsAck?dataChannel.receiptTime(result,operationId):null;
    const c=authority.admit({realm,route,result,operationId,previous:active,coordinator,receipt,replayScope:`],
        ["   if(!c){report('GENERATION','DENIED_POLICY','ADMISSION_DENIED',identity);return {state:'ADMISSION_DENIED'};}attemptScopes.set(c,identity);",
         `   if(!c){report('GENERATION','DENIED_POLICY','ADMISSION_DENIED',identity);return {state:'ADMISSION_DENIED'};}
   if(needsAck){
    const row=attempt,previous=active;
    if(stamp===null||disposed||row.postInvalid||row.operationId!==operationId||navigation.observed()!==navigationState||retired!==previous){authority.abandonUnclaimed(c);return {state:'STALE_GENERATION'};}
    row.pendingAdmission=c;
    return authority.waitAdmission(c,stamp+heldLifetime).then(ack=>{
     row.pendingAdmission=null;
     if(!ack||!authority.admissionAckCurrent(c)||disposed||row!==attempt||row.postInvalid||previous!==active||retired!==active||
        navigation.observed()!==navigationState||dataChannel.connection()!==row.connection||authority.observation(c,row.connection)!=='READY'){
      authority.abandonUnclaimed(c);return {state:'ADMISSION_DENIED'};
     }
     return publishAdmission();
    });
   }
   return publishAdmission();
   function publishAdmission(){attemptScopes.set(c,identity);`],
        [`return {state:'ADMITTED',candidate:c,d4Scope:identity};
 }`,
         `return {state:'ADMITTED',candidate:c,d4Scope:identity};}
 }`],
        ["let activeH1,activeH1Attempt;",
         "let activeH1,activeH1Attempt,confirmedAckCandidate;"],
        ["   function publishAdmission(){attemptScopes.set(c,identity);",
         "   function publishAdmission(){if(needsAck){confirmedAckCandidate=c;}attemptScopes.set(c,identity);"],
        ["dispose(){disposed=true;invalidatePost(attempt);",
         "dispose(){disposed=true;if(active&&active===confirmedAckCandidate)authority.revokeAdmission(active);invalidatePost(attempt);"]
    ]);
    edit("dev-b-authority", [
        ["const channelControls=new WeakMap();",
         `const channelControls=new WeakMap();
function waitAdmission(c,deadline){
 const v=candidates.get(c),data=dataReceipts.get(v?.result),channel=data?.channel,control=channelControls.get(channel);
 if(!v||!data?.admissionAck||!control||v.ackRequested||v.owner||v.claimed||!current(c))return Promise.resolve(false);
 v.ackRequested=true;
 return new Promise(resolve=>{
  let timer=null,done=false,requested=false;
  let now;
  try{now=v.realm.performance.now();}catch{}
  function end(ok){if(done)return;done=true;control.admissions.delete(v.operationId);v.abortAdmission=null;
   try{v.realm.clearTimeout(timer);}catch{}
   if(ok)v.ackAccepted=true;
   else if(requested){v.ackRevoked=true;control.post({kind:'D_SOURCE_REVOKED',generation:v.operationId});}
   resolve(ok);
  }
  v.abortAdmission=()=>end(false);
  if(!Number.isFinite(now)||!Number.isFinite(deadline)||now>=deadline){end(false);return;}
  control.admissions.set(v.operationId,{targetId:v.targetId,mode:v.mode,ack(accepted){
   let at;try{at=v.realm.performance.now();}catch{}
   if(accepted===true&&Number.isFinite(at)&&at>=now&&at<deadline&&current(c)&&!v.claimed&&!v.owner){
    v.ackWindow={received:at,deadline};end(true);
   }else end(false);
  }});
  try{timer=v.realm.setTimeout(()=>end(false),deadline-now);}catch{end(false);return;}
  requested=true;
  if(!control.post({kind:'D_SOURCE_ADMITTED',generation:v.operationId,targetId:v.targetId,mode:v.mode}))end(false);
 });
}
function admissionAckCurrent(c){
 const v=candidates.get(c),window=v?.ackWindow;
 if(!window||!v.ackAccepted||v.ackRevoked)return false;
 let now;
 try{now=v.realm.performance.now();}catch{return false;}
 return Number.isFinite(now)&&now>=window.received&&now<window.deadline;
}
function admissionBootstrapAllowed(c){
 const data=dataReceipts.get(candidates.get(c)?.result);
 return data?.admissionAck!==true||admissionAckCurrent(c)&&observation(c,data.channel)==='READY';
}
function discardAcceptedAdmission(c){const v=candidates.get(c);if(!v?.ackAccepted||v.confirmed)return false;revokeAdmission(c);return true;}
function needsAdmissionAck(result){return dataReceipts.get(result)?.admissionAck===true;}`],
        [`    if (!control?.post({kind:'D_SOURCE_ADMITTED',generation:value.operationId,
        targetId:value.targetId,mode:value.result.mode})) return false;`,
         `    if (origin.admissionAck ? !admissionBootstrapAllowed(candidate) : !control?.post({kind:'D_SOURCE_ADMITTED',generation:value.operationId,
        targetId:value.targetId,mode:value.result.mode})) return false;`],
        [`    if (!value?.confirmed) return;
    value.confirmed=false;`,
         `    if(!value)return;
    if(value.abortAdmission){value.abortAdmission();return;}
    if(!value.confirmed&&(!value.ackAccepted||value.ackRevoked))return;
    if(value.ackAccepted)value.ackRevoked=true;
    value.confirmed=false;`],
        [`    value.live=false;
    return true;`,
         `    revokeAdmission(candidate);value.live=false;
    return true;`],
        ["observeTarget,admit,confirmAdmission,revokeAdmission,",
         "observeTarget,admit,needsAdmissionAck,waitAdmission,admissionAckCurrent,admissionBootstrapAllowed,discardAcceptedAdmission,confirmAdmission,revokeAdmission,"],
        ["  const pending=new Map(),used=new Set(),accounts=new Map(),wakeListeners=new Set();",
         "  const pending=new Map(),used=new Set(),accounts=new Map(),wakeListeners=new Set(),admissions=new Map();"],
        ["closed=true;eligible.clear();if(contentChannels.get(document)",
         "closed=true;eligible.clear();for(const row of admissions.values())row.ack(false);if(contentChannels.get(document)"],
        ["   if(packet?.kind==='D_ACCOUNT_RESULT'){",
         `   if(packet?.kind==='D_SOURCE_ADMISSION_ACK'){
    const entry=admissions.get(packet.generation);
    if(entry&&Reflect.ownKeys(packet).length===6&&packet.route&&Reflect.ownKeys(packet.route).length===3&&['tabId','frameId','documentId'].every(k=>route[k]===packet.route?.[k])&&packet.mode===entry.mode&&packet.targetId===entry.targetId&&typeof packet.accepted==='boolean'){
     entry.ack(packet.accepted);
    }
    return;
   }
   if(packet?.kind==='D_ACCOUNT_RESULT'){`],
        ["transitionFrom,discovery,postOwner){ report('D_DATA'",
         "transitionFrom,discovery,postOwner,expectedAck){ report('D_DATA'"],
        ["pending.set(operationId,{done,scope,predecessorId,",
         "pending.set(operationId,{done,scope,predecessorId,expectedAck:expectedAck===true,"],
        [`   const replayReady=c.value.result.mode==='replay'&&packet.replayReady===true&&
     Reflect.ownKeys(packet).length===5&&c.value.result.targetId===scope.targetId;`,
         `   const admissionAck=packet.admissionAck===true;
   const replayReady=c.value.result.mode==='replay'&&packet.replayReady===true&&
     admissionAck===entry.expectedAck&&Reflect.ownKeys(packet).length===(admissionAck?6:5)&&c.value.result.targetId===scope.targetId;`],
        ["if(c.value.result.mode==='replay'&&!replayReady){done",
         "if((entry.expectedAck||admissionAck||c.value.result.mode==='replay')&&!replayReady){done"],
        ["channelControls.set(channel,{eligible,post(packet)",
         "channelControls.set(channel,{eligible,admissions,post(packet)"],
        ["channel,receivedAt,replayReady});done",
         "channel,receivedAt,replayReady,admissionAck});done"]
    ]);
    edit("production-content", [
        ["if(!packet){dev?.diagnose?.('OWNER_ADMISSION','DENIED_POLICY','DELIVERY_LOST');",
         "if(!packet||!devAuthority.admissionBootstrapAllowed(successor.candidate)){if(devAuthority.discardAcceptedAdmission(successor.candidate))owner.cancel();dev?.diagnose?.('OWNER_ADMISSION','DENIED_POLICY','DELIVERY_LOST');"],
        ["                    if(accepted&&dev?.confirmAdmission?.()!==true){",
         `                    if(!accepted&&devAuthority.discardAcceptedAdmission(successor.candidate))owner.cancel();
                    if(accepted&&dev?.confirmAdmission?.()!==true){
                        devAuthority.discardAcceptedAdmission(successor.candidate);`]
    ]);
    edit("dev-d-client", [
        ["  const localTicket=authority.mint(candidate);",
         `  if(!authority.admissionBootstrapAllowed(candidate)){reconciler.abandon(candidate);return;}
  const localTicket=authority.mint(candidate);`],
        ["if(!localTicket){diagnose('OWNER_ADMISSION','DENIED_POLICY','TICKET_DENIED');",
         "if(!localTicket){if(authority.discardAcceptedAdmission(candidate))reconciler.abandon(candidate);diagnose('OWNER_ADMISSION','DENIED_POLICY','TICKET_DENIED');"]
    ]);
}

module.exports = { worker, content };
