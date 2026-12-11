'use strict';
const assert=require('node:assert/strict');
const prior=require('../d10-r8-s-b-candidate/candidate-source.cjs');
const proof='BEGIN_UNCOMMITTED_NO_EMISSION_PROVEN';
function edit(code,before,after){
    assert.equal(code.split(before).length,2,'Expected unique source anchor: '+before.slice(0,100));
    return code.replace(before,()=>after);
}
function owner(code){
    code=edit(code,"'PRE_BEGIN_NO_EMISSION_PROVEN','POST_BEGIN_NO_FETCH_PROVEN','INITIAL_ALIGNMENT_DISCARDED'",
        "'PRE_BEGIN_NO_EMISSION_PROVEN','POST_BEGIN_NO_FETCH_PROVEN','"+proof+"','INITIAL_ALIGNMENT_DISCARDED'");
    code=edit(code,"['PRE_BEGIN_NO_EMISSION_PROVEN','POST_BEGIN_NO_FETCH_PROVEN'].includes(record.kind)",
        "['PRE_BEGIN_NO_EMISSION_PROVEN','POST_BEGIN_NO_FETCH_PROVEN','"+proof+"'].includes(record.kind)");
    code=edit(code,'        ticket.holdPauseCollision=()=>fetchGate',
`        const uncommittedBeginCurrent=(operation,epoch,portCurrent)=>
            !!privateReplay&&retired()&&revoked&&phase==='TERMINAL'&&reason==='CURRENTNESS_INVALID'&&
            ticket.fetchNavigation===true&&!audit.preBeginInterruption&&!pauseNoEmission&&
            operation===key&&epoch===epochId&&audit.claimPortCurrent===portCurrent&&portCurrent()&&
            !ticket.dispatch&&!ticket.accepted&&!audit.observed&&!audit.trace&&!audit.parser&&
            !audit.preBegin&&origins.acceptedOrigin(ticket)===null&&privateReplay.navigationChanged(true);
        ticket.holdPauseCollision=()=>fetchGate`);
    code=edit(code,'            confirmExcludedDispatch(operation,epoch,portCurrent){',
`            excludeUncommittedBegin(operation,epoch,portCurrent){
                if(fetchGate!=='READY'||!uncommittedBeginCurrent(operation,epoch,portCurrent))return false;
                fetchGate='BEGIN_UNCOMMITTED_EXCLUDED';
                return true;
            },
            confirmUncommittedBegin(operation,epoch,portCurrent){
                if(fetchGate!=='BEGIN_UNCOMMITTED_EXCLUDED'||!uncommittedBeginCurrent(operation,epoch,portCurrent))return false;
                audit.preBegin=Object.freeze({ticket,owner:originOwner,binding,operation,epoch,
                    outcome:'${proof}',portCurrent,interruption:'NAVIGATION'});
                return true;
            },
            confirmExcludedDispatch(operation,epoch,portCurrent){`);
    code=edit(code,"preBegin.outcome==='POST_BEGIN_NO_FETCH'?'POST_BEGIN_NO_FETCH_PROVEN':'PRE_BEGIN_NO_EMISSION_PROVEN'",
        "preBegin.outcome==='"+proof+"'?'"+proof+"':preBegin.outcome==='POST_BEGIN_NO_FETCH'?'POST_BEGIN_NO_FETCH_PROVEN':'PRE_BEGIN_NO_EMISSION_PROVEN'");
    return code;
}
function provenance(code){
    code=edit(code,"if(kind==='audit'&&['PRE_BEGIN_NO_EMISSION_PROVEN','POST_BEGIN_NO_FETCH_PROVEN'].includes(receipt.kind)){",
        "if(kind==='audit'&&['PRE_BEGIN_NO_EMISSION_PROVEN','POST_BEGIN_NO_FETCH_PROVEN','"+proof+"'].includes(receipt.kind)){");
    code=edit(code,"e.outcome!==receipt.kind||p.interruption!==null&&!['SEEK_STARTED','AD_ENTER','HIDDEN_ENTER','LIVE_NAVIGATION'].includes(p.interruption)||!(receipt.kind==='POST_BEGIN_NO_FETCH_PROVEN'?p.outcome==='POST_BEGIN_NO_FETCH':['NO_DEBIT','NO_EMISSION_COMMITTED'].includes(p.outcome))||",
`e.outcome!==receipt.kind||(receipt.kind==='${proof}'
                           ? binding.mode!=='replay'||p.interruption!=='NAVIGATION'||p.outcome!==receipt.kind||e.reason!=='CURRENTNESS_INVALID'
                           : p.interruption!==null&&!['SEEK_STARTED','AD_ENTER','HIDDEN_ENTER','LIVE_NAVIGATION'].includes(p.interruption)||
                             !(receipt.kind==='POST_BEGIN_NO_FETCH_PROVEN'?p.outcome==='POST_BEGIN_NO_FETCH':['NO_DEBIT','NO_EMISSION_COMMITTED'].includes(p.outcome)))||`);
    return code;
}
function collector(code){
    code=edit(code,"'PRE_BEGIN_NO_EMISSION_PROVEN','POST_BEGIN_NO_FETCH_PROVEN','INITIAL_ALIGNMENT_DISCARDED'",
        "'PRE_BEGIN_NO_EMISSION_PROVEN','POST_BEGIN_NO_FETCH_PROVEN','"+proof+"','INITIAL_ALIGNMENT_DISCARDED'");
    return edit(code,'            alignmentExcluded+=excluded;audited.add(e.ticket);',
`            if(receipt.kind==='${proof}')devReport?.('RETIREMENT','PASS','C2_PROOF_CONSUMED');
            alignmentExcluded+=excluded;audited.add(e.ticket);`);
}
function accounting(code){
    code=edit(code,'const {store,portCurrent,current,eligible,send}=captured;',
        'const {store,portCurrent,current,eligible,send,originalTransport}=captured;');
    return edit(code,"  if(store.beforeDispatch&&await store.beforeDispatch({key})!=='COMMITTED'){report('READ_BEGIN','UNKNOWN','BEGIN_RESULT_UNKNOWN');report('ACCOUNTING','UNKNOWN','DISPATCH_COMMIT_UNKNOWN');denied++;throw Error('DISPATCH_COMMIT_UNKNOWN');}",
`  let beginSent=false;
  if(store.beforeDispatch&&await store.beforeDispatch({key,onSent(){
      beginSent=true;
      report('READ_BEGIN','STARTED','C2_BEGIN_SENT');
  }})!=='COMMITTED'){
    if(beginSent&&originalTransport&&admittedMode==='replay'&&retirement.excludeUncommittedBegin(key,epoch,portCurrent)){
      report('READ_SETTLEMENT','STARTED','C2_LOCAL_FETCH_EXCLUDED');
      let closure;
      try{closure=await store.noEmission({key});}
      catch{report('READ_SETTLEMENT','ERROR_UNEXPECTED','C2_CLOSURE_EXCEPTION');}
      if(closure==='COMMITTED'&&retirement.confirmUncommittedBegin(key,epoch,portCurrent)){
        report('READ_SETTLEMENT','PASS','${proof}');
        denied++;throw Error('READ_DENIED_NO_REFUND');
      }
      report('READ_SETTLEMENT','UNKNOWN','C2_CLOSURE_UNCONFIRMED');
    }
    report('READ_BEGIN','UNKNOWN','BEGIN_RESULT_UNKNOWN');
    report('ACCOUNTING','UNKNOWN','DISPATCH_COMMIT_UNKNOWN');
    denied++;throw Error('DISPATCH_COMMIT_UNKNOWN');
  }`);
}
function contentAuthority(code){
    code=edit(code,"navigationChanged:()=>(x.v.r6Transport||x.v.replayScope.channel()===dataReceipts.get(x.v.result)?.channel)&&x.v.replayScope.navigated(),",
        "navigationChanged:(crossWatchOnly=false)=>(x.v.r6Transport||x.v.replayScope.channel()===dataReceipts.get(x.v.result)?.channel)&&\n     (crossWatchOnly?x.v.replayScope.liveNavigationChanged():x.v.replayScope.navigated()),");
    return edit(code,"beforeDispatch:({key})=>issue(generation,'BEGIN',key)",
        "beforeDispatch:({key,onSent})=>issue(generation,'BEGIN',key,undefined,undefined,false,onSent)");
}
function contentClient(code){
    return edit(code,'return {store:read===ownerChannel?originalStore:read.bound(key),portCurrent',
        'return {store:read===ownerChannel?originalStore:read.bound(key),originalTransport:read===ownerChannel,portCurrent');
}
function workerStore(code){
    return edit(code,"if(action==='NO_EMISSION'){if(row.stage!=='RESERVED')",
        "if(action==='NO_EMISSION'){if(row.stage!=='RESERVED'||row.classification!=='LOCAL_FLIGHT_ACTIVE')");
}
function workerAuthority(code){
    return edit(code,"    if(status==='UNKNOWN_DENY'||status==='ALREADY_SPENT')report('ACCOUNTING'",
`    if(request.action==='NO_EMISSION'&&status==='COMMITTED')report('READ_SETTLEMENT','PASS','C2_SLOT_CLOSED',port);
    if(status==='UNKNOWN_DENY'||status==='ALREADY_SPENT')report('ACCOUNTING'`);
}
function diagnostics(code){
    return edit(code,"'HTTP_ERROR ERROR_BODY_CANCELLATION_UNKNOWN",
        "'C2_BEGIN_SENT C2_LOCAL_FETCH_EXCLUDED C2_CLOSURE_EXCEPTION C2_CLOSURE_UNCONFIRMED C2_SLOT_CLOSED C2_PROOF_CONSUMED "+proof+" ' +\n    'HTTP_ERROR ERROR_BODY_CANCELLATION_UNKNOWN");
}
const changes={
    content:{'acquisition-owner':owner,'occurrence-provenance':provenance,'ten-stage-collector':collector,
        'dev-d-accounting':accounting,'dev-b-authority':contentAuthority,'dev-d-client':contentClient,'d1-console':diagnostics},
    worker:{'persistent-store':workerStore,'dev-b-authority':workerAuthority,'d1-console':diagnostics}
};
function compose(scope){
    let code=prior.compose(scope);
    for(const [name,update] of Object.entries(changes[scope])){
        const before=prior.moduleSource(code,name);
        code=edit(code,before,update(before));
    }
    return code;
}
module.exports={compose,changes,moduleSource:prior.moduleSource,base:prior.compose};
