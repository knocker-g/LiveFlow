'use strict';
// Test-only extension of the existing strict IndexedDB transaction adapter.
// Proofs are injected by the fixture. No runtime reader imports this file.
function recoverySource(source) {
    function replace(before,after) {
        if(source.split(before).length!==2)throw Error('recovery fixture anchor: '+before);
        source=source.replace(before,()=>after);
    }
    replace('now,incarnation=','now,fixtureProgress,fixtureCurrent,fixtureCadence=0,incarnation=');
    replace(' function bound(route,generation)', `
 const recoveryGlobal='@d9-fixture-recovery';
 const failedKey=(route,operation)=>key(route,operation,'FIXTURE_DATA_OUTCOME');
 const qualificationKey=(route,operation)=>key(route,operation,'FIXTURE_SOURCE_QUALIFIED');
 let restartKey,restartObservedAt;
 async function noteFailure({route,operationId,source,outcome}){
  if(!routeOK(route)||!opOK(operationId)||typeof source!=='string'||!source||
     !['WAIT_SOURCE','VALIDATED_TARGET_MISMATCH'].includes(outcome))return 'DENIED';
  const data=key(route,operationId,'DATA'),failure=failedKey(route,operationId);
  return transact([data,failure],(rows,put)=>{
   const row=rows.get(data);
   if(row?.state!=='SPENT'||row.fixtureRecovery===true||rows.get(failure)!==undefined)return 'DENIED';
   put(failure,{source,outcome,followed:false});return 'COMMITTED';
  });
 }
 async function reserveRecovery({route,operationId,parent,source,witness}){
  if(!routeOK(route)||!opOK(operationId)||!opOK(parent)||parent===operationId||
     !fixtureProgress?.(witness,{route,parent,source}))return 'DENIED';
  const failure=failedKey(route,parent), op=key(route,operationId,'DATA');
  return transact([GLOBAL,recoveryGlobal,failure,op],(rows,put)=>{
   const time=clock(rows.get(GLOBAL)), budget=rows.get(recoveryGlobal), before=rows.get(failure);
   if(time===null)return 'UNKNOWN_DENY';
   if(rows.get(op)!==undefined||!before||before.source!==source||before.followed)return 'DENIED';
   if(budget?.active)return 'BUSY';
   if(budget?.closed&&fixtureCadence>0){
    const closed=budget.closed;
    if(closed.incarnation!==incarnation&&restartKey!==closed.key){restartKey=closed.key;restartObservedAt=time;}
    const observed=closed.incarnation===incarnation?closed.at:restartObservedAt;
    if(time-observed<fixtureCadence)return 'CADENCE';
   }
   put(recoveryGlobal,{active:{op,incarnation},closed:budget?.closed??null});
   put(failure,{...before,followed:true});
   put(op,{version:1,kind:'DATA',route:{...route},generation:operationId,state:'SPENT',fixtureRecovery:true});
   return 'COMMITTED';
  });
 }
 async function finishRecovery({route,operationId}){
  if(!routeOK(route)||!opOK(operationId))return 'DENIED';
  const op=key(route,operationId,'DATA');
  return transact([GLOBAL,recoveryGlobal],(rows,put)=>{
   const time=clock(rows.get(GLOBAL)), budget=rows.get(recoveryGlobal);
   if(time===null||budget?.active?.op!==op||budget.active.incarnation!==incarnation)return 'UNKNOWN_DENY';
   put(recoveryGlobal,{active:null,closed:{key:op,incarnation,at:time}});
   return 'COMMITTED';
  });
 }
 async function qualify({route,operationId,source,witness}){
  if(!routeOK(route)||!opOK(operationId)||!fixtureCurrent?.(witness,{route,operationId,source}))return 'DENIED';
  const data=key(route,operationId,'DATA'), qualified=qualificationKey(route,operationId), failure=failedKey(route,operationId);
  return transact([data,qualified,failure],(rows,put)=>{
   const row=rows.get(data);
   if(row?.state!=='SPENT'||rows.get(qualified)!==undefined||rows.get(failure)!==undefined)return 'DENIED';
   put(qualified,{route:{...route},operationId,source});return 'COMMITTED';
  });
 }
 function bound(route,generation)`);
    replace("const d=key(route,generation,'DATA');return transact([GLOBAL,d,k],(rows,put)=>{",
        "const d=key(route,generation,'DATA'), q=qualificationKey(route,generation);return transact([GLOBAL,d,k,q],(rows,put)=>{");
    replace("if(t===null||data?.version!==1", "const qualified=rows.get(q);if(qualified?.operationId!==generation||!same(qualified.route,route))return 'UNKNOWN_DENY';if(t===null||data?.version!==1");
    replace('return Object.freeze({data,bound,nextWakeDelay});','return Object.freeze({data,bound,nextWakeDelay,noteFailure,reserveRecovery,finishRecovery,qualify});');
    return source;
}
function combinedSource(source) {
    let result=recoverySource(source);
    function replace(before,after) {
        if(result.split(before).length!==2)throw Error('combined fixture anchor');
        result=result.replace(before,()=>after);
    }
    replace("!['WAIT_SOURCE','VALIDATED_TARGET_MISMATCH'].includes(outcome)","outcome!=='WAIT_SOURCE'");
    // Both entry paths share the same slot and cadence transaction. Saturation
    // is a no-debit outcome. These two counters never affect the shipped store.
    replace("if(!routeOK(route)||!opOK(operationId)||!opOK(parent)||parent===operationId||\n     !fixtureProgress?.(witness,{route,parent,source}))return 'DENIED';\n  const failure=failedKey(route,parent), op=key(route,operationId,'DATA');",
        `const isRecovery=parent!==undefined;
  if(!routeOK(route)||!opOK(operationId)||isRecovery&&(!opOK(parent)||parent===operationId||
     !fixtureProgress?.(witness,{route,parent,source})))return 'DENIED';
  const op=key(route,operationId,'DATA'), failure=isRecovery?failedKey(route,parent):op;`);
    replace("if(rows.get(op)!==undefined||!before||before.source!==source||before.followed)return 'DENIED';",
        `if(rows.get(op)!==undefined)return 'ALREADY_SPENT';
   if(isRecovery&&(!before||before.source!==source||before.followed))return 'DENIED';`);
    replace("   put(failure,{...before,followed:true});","   if(isRecovery)put(failure,{...before,followed:true});");
    replace("state:'SPENT',fixtureRecovery:true", "state:'SPENT',fixtureRecovery:isRecovery");
    replace('return Object.freeze({data,bound,nextWakeDelay,noteFailure,reserveRecovery,finishRecovery,qualify});',
        'return Object.freeze({data:reserveRecovery,bound,nextWakeDelay,noteFailure,reserveRecovery,finishRecovery,qualify});');
    return result;
}
module.exports={recoverySource,combinedSource};
