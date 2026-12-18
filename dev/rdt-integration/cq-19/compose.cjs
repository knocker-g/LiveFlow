'use strict';
const assert=require('node:assert/strict'), vm=require('node:vm');
const sha=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
const {reloadDelay}=require('./cadence.cjs');
const pins=require('./pins.json');
function compose(side,base){
 assert.ok(side==='content'||side==='worker');
 assert.equal(sha(base),pins[side].input);
 let result=base;
 function edit(a,b){assert.equal(result.split(a).length,2,a);result=result.replace(a,()=>b);}
 if(side==='content'){
  edit('    const spent = new Set();',reloadDelay.toString()+'\n    let lastExplicit = null;\n    const spent = new Set();');
  edit('        const validateSettlement=privateLive?payload=>core.validateLiveChatReadResponse(payload).ok:',`        const validateSettlement=privateLive?payload=>ticket.reloadValidation?.body.deref()===payload || core.validateLiveChatReadResponse(payload).ok:`);
  edit('            completeOnly(payload,operation,epoch,channel){',`            resolveMissing(body,info,operation,epoch,channel,trace){
                const valid=this.completeOnly(body,operation,epoch,channel);
                const delay=reloadDelay(valid,lastExplicit);
                if(delay===null){
                    trace?.(valid?'NO_PREVIOUS_EXPLICIT':'RELOAD_NOT_QUALIFIED',true);
                    return {localOnly:valid,delay:null};
                }
                // Validate the effective timing view without changing the response or its metadata.
                const cc=body.continuationContents, chat=cc.liveChatContinuation;
                const view={...body,continuationContents:{...cc,liveChatContinuation:{...chat,
                    continuations:[{reloadContinuationData:{...chat.continuations[0].reloadContinuationData,timeoutMs:delay}}]}}};
                const check=core.validateLiveChatReadResponse(view);
                if(!check.ok||check.continuationInfo.continuation!==info.continuation||check.effectiveDelayMs!==delay)
                    return {localOnly:false,delay:null};
                ticket.reloadValidation={body:new WeakRef(body),check};
                return {localOnly:false,delay};
            },
            completeOnly(payload,operation,epoch,channel){`);
  edit('const validation = core.validateLiveChatReadResponse(payload);',`const validation = ticket.reloadValidation?.body.deref()===payload
                ? ticket.reloadValidation.check : core.validateLiveChatReadResponse(payload);`);
  edit('            cursor = { state: \'UNUSED\', value: next, notBefore };',`            if(privateLive)lastExplicit = ticket.reloadValidation || payload.continuationContents.liveChatContinuation.continuations.length!==1 ? null : validation.continuationInfo.timeoutMs;
            cursor = { state: 'UNUSED', value: next, notBefore };`);
  edit('const delay=body.currentPlayerState?0:info.timeoutMs;', 'let delay=body.currentPlayerState?0:info.timeoutMs;');
  edit(`   const localOnly=!!liveRetirement&&admittedMode==='live'&&info.type==='reloadContinuationData'&&
       delay===null&&!retirement.discarding()&&current()&&retirement.completeOnly(payload,key,epoch,portCurrent);`,`   const choice=liveRetirement&&admittedMode==='live'&&info.type==='reloadContinuationData'&&
       delay===null&&!dispatchInit.signal.aborted&&!retirement.discarding()&&current()
       ?retirement.resolveMissing(payload,info,key,epoch,portCurrent,trace):null;
   const localOnly=choice?.localOnly===true,derived=choice?.delay!=null;
   if(derived){delay=choice.delay;trace?.('CADENCE_DERIVED');}
   else if(liveRetirement&&Number.isSafeInteger(delay)&&delay<=2147483647)trace?.('CADENCE_EXPLICIT');`);
  edit('delay,localOnly,retainTerminal:', 'delay,localOnly,derived,retainTerminal:');
  edit('if(localOnly&&settled', "if(derived&&settled!=='COMMITTED')throw Error('ACK_REQUIRED');if(localOnly&&settled");
  edit('episode,trace,localOnly){','episode,trace,localOnly,derived){');
  edit('...(localOnly?{localOnly:true}:{}),','...(localOnly?{localOnly:true}:{}),...(derived?{derived:true}:{}),');
  edit('retainTerminal,localOnly})=>localOnly?', "retainTerminal,localOnly,derived})=>derived?account(capture(),generation,'SETTLE',key,delay,undefined,retainTerminal,undefined,undefined,undefined,trace,false,true):localOnly?");
  edit("SETTLEMENT_UNKNOWN INVALID_RESPONSE CURSOR_", "SETTLEMENT_UNKNOWN SLOT_HELD_TIME SLOT_SCHEDULED SCOPE_QUEUE SCOPE_INCOMPLETE SCOPE_ABSENT SCOPE_OPEN SCOPE_TERMINAL SCOPE_ACCOUNT SCOPE_PROOF INVALID_RESPONSE CURSOR_");
  edit("if(derived&&settled!==", "if(settled==='COMMITTED'&&(derived||localOnly))try{report('READ_SETTLEMENT','PASS',derived?'SLOT_SCHEDULED':'SLOT_HELD_TIME');}catch{}if(derived&&settled!==");
  edit("return Object.freeze({state,reason:'SCOPE_PENDING',identity});",`{
         try{
           const first=items.length?'SCOPE_QUEUE':!neverIssued&&scope.incomplete?'SCOPE_INCOMPLETE':
               !neverIssued&&!scope.scopes.length?'SCOPE_ABSENT':null;
           const entry=first?null:scope.scopes.find(s=>!s.terminal||s.state!=='CLOSED'||s.accounting!=='PRIVATE_COMPLETE'||!['VERIFIED','EMPTY_VERIFIED'].includes(s.pendingProof));
           report?.('RETIREMENT','WAIT_EXPECTED',first||(!entry.terminal?'SCOPE_TERMINAL':entry.state!=='CLOSED'?'SCOPE_OPEN':entry.accounting!=='PRIVATE_COMPLETE'?'SCOPE_ACCOUNT':'SCOPE_PROOF'));
         }catch{}
         return Object.freeze({state,reason:'SCOPE_PENDING',identity});
       }`);
  edit('TIME_MISSING TIME_STRING','CADENCE_EXPLICIT CADENCE_DERIVED RELOAD_NOT_QUALIFIED NO_PREVIOUS_EXPLICIT TIME_MISSING TIME_STRING');
 }else{
  edit("'retainTerminal','localOnly','predecessor'","'retainTerminal','localOnly','derived','predecessor'");
  edit('     if(trace){\n       if(!bound)',`     const derived=Object.hasOwn(request,'derived');
     if(derived&&!(request.derived===true&&!localOnly&&normalLiveProof&&bound&&generation.admitted&&
        !liveRetiring&&startCurrentForSettlement()&&Number.isSafeInteger(request.delay)&&
        request.delay>=1000&&request.delay<=2147483647&&Reflect.ownKeys(request).length===10))throw Error('DENIED');
     if(trace){
       if(!bound)`);
  edit('normalLiveProof,localCurrent:localOnly?', 'normalLiveProof,derived,localCurrent:localOnly?');
  edit('normalLiveProof,trace,localCurrent})=>finish(', 'normalLiveProof,trace,localCurrent,derived})=>finish(');
  edit('normalLiveProof,trace,localCurrent),unknown:', 'normalLiveProof,trace,localCurrent,derived),unknown:');
  edit('normalLiveProof,observe,localCurrent){','normalLiveProof,observe,localCurrent,derived){');
  edit('transact(action===\'BEGIN\'||normalLiveProof||localCurrent?[GLOBAL,k,proofKey,pointer,coverKey]:[GLOBAL,k,proofKey,coverKey],(rows,put)=>','transact(action===\'BEGIN\'||normalLiveProof||localCurrent?[GLOBAL,k,proofKey,pointer,coverKey]:[GLOBAL,k,proofKey,coverKey],(rows,put,get)=>');
  edit("   const retained=proof===true||",`   if(derived){
     const previous=operationKey(row.coveragePrevious);
     if(!previous||!tracked||proof||!normalLiveProof)return deny('NO_PROOF');
     return get(previous,(prior,done)=>{
       if(!terminalEligible(prior,route,generation)||prior.coverageIndex!==row.coverageIndex-1||
          Object.hasOwn(prior,'derivedTiming')||prior.terminal.delay>2147483647||
          delay!==Math.max(1000,prior.terminal.delay))return done(deny('DELAY'));
       done(commitSettlement());
     });
   }
   return commitSettlement();
   function commitSettlement(){
   const retained=proof===true||`);
  edit("classification:'LOCAL_SETTLED_REMOTE_UNKNOWN',...(retained?", "classification:'LOCAL_SETTLED_REMOTE_UNKNOWN',...(derived?{derivedTiming:true}:{}),...(retained?");
  edit("put(GLOBAL,{...g,active:null,schedule});return 'COMMITTED';}", "put(GLOBAL,{...g,active:null,schedule});return 'COMMITTED';}}");
  edit('   if(observe&&!retained)',"   if(derived&&!retained)return deny('NO_PROOF');\n   if(observe&&!retained)");
 }

 new vm.Script(result);
 assert.equal(sha(result),pins[side].output);
 return result;
}
module.exports={compose};
