'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
function candidate(side,dir){
 const fixed=fs.readFileSync(path.join(dir,side+'.js'),'utf8');
 assert.equal(sha(fixed),({content:'698cdf80a99b2989d656b2c6f9bf3d682e6a81e50a5970e60b392a6ad7d0ef7a',worker:'c30a82e7d5f70c80399894bb1127a7128bc2c5e2afc46013513d38b923091fdb'})[side]);
 let result=fixed;
 function edit(a,b){assert.equal(result.split(a).length,2,a);result=result.replace(a,()=>b);}
 if(side==='content'){
  edit(' let firstMediaCue;',` // Timing only: one unstarted Watch between a retired Live and a new target.
 // The next navigation also waits, once, whether startup succeeded or was denied.
 function afterWaitingWatch(nav){
  const prior=nav?.priorObserved;
  if(!prior||!active||retired!==active||!attempt||!nav.pending||
     navigation.observed()!==nav||nav.previousWatch!==prior||nav===attempt.navigation)return false;
  if(attempt.navigation===prior)return attempt.afterSkippedWait===true&&attempt.finished&&
    (activeNavigation===prior||attempt.postB===true);
  return activeBinding?.mode==='live'&&attempt.navigation===activeNavigation&&
    prior.mediaWait===true&&prior.previousWatch===activeNavigation&&prior.priorObserved===activeNavigation;
 }
 let firstMediaCue, deferred;
 function clearDeferred(){
  const row=deferred;deferred=null;
  if(row?.timer!=null)try{realm.clearTimeout(row.timer);}catch{}
 }
 // Defer only before the original first opportunity. This wake grants nothing.
 function deferOnce(nav){
  if(!nav.navigationFinished&&!nav.pageDataUpdated&&!nav.mediaWait)return true;
  if(deferred)return !deferred.elapsed;
  const row=deferred={nav,elapsed:false};
  try{
   row.timer=realm.setTimeout(()=>{
    if(disposed||deferred!==row)return;
    row.timer=null;row.elapsed=true;
    if(navigation.observed()===nav)wake();
   },recoveryDelay);
  }catch{clearDeferred();return false;}
  return true;
 }`);
  edit('   const navigationState=navigation.sample(lastSnapshot.target);',
       '   const navigationState=navigation.sample(lastSnapshot.target);\n   if(deferred&&deferred.nav!==navigationState)clearDeferred();');
  edit('    dispose(){disposed=true;sealedRecovery=null;', '    dispose(){disposed=true;clearDeferred();sealedRecovery=null;');
  edit('   if(!paired&&!media){','   if(!paired&&!media&&(!afterWait||deferOnce(navigationState))){');
  edit("if(!disposed&&!active&&!attempt&&target&&typeof target==='object'", "if(!disposed&&target&&typeof target==='object'");
  edit('if(nav?.priorObserved?.home&&!nav.previousWatch&&(nav.navigationFinished||nav.pageDataUpdated))',
       'if((!active&&!attempt&&nav?.priorObserved?.home&&!nav.previousWatch||afterWaitingWatch(nav))&&(nav.navigationFinished||nav.pageDataUpdated))');
  edit('  if(!active&&!attempt&&navigationState?.priorObserved?.home&&!navigationState.previousWatch){',
       `  const afterWait=afterWaitingWatch(navigationState);
  if(afterWait||!active&&!attempt&&navigationState?.priorObserved?.home&&!navigationState.previousWatch){`);
  edit("report('GENERATION','WAIT_EXPECTED','TOP_WAIT_SOURCE',routeScope);",
       "report('GENERATION','WAIT_EXPECTED',afterWait?'WAIT_NAVIGATION':'TOP_WAIT_SOURCE',routeScope);");
  edit('   attempt={identity,navigation:navigationState,sourceId,operationId:sourceId,predecessor,connection,discovery,postOwner,postAck,',
       `   clearDeferred();
   const afterSkippedWait=afterWait&&attempt.navigation!==prior;
   attempt={identity,navigation:navigationState,sourceId,operationId:sourceId,predecessor,connection,discovery,postOwner,postAck,afterSkippedWait,`);
  edit("report('GENERATION','PASS','TOP_VERIFY_SOURCE',routeScope);",
       "if(!afterWait)report('GENERATION','PASS','TOP_VERIFY_SOURCE',routeScope);");
 }
 new vm.Script(result);return {fixed,result};
}
module.exports={candidate,sha};
