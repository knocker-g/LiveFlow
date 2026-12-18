'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
function candidate(side,dir){
 const fixed=fs.readFileSync(path.join(dir,side+'.js'),'utf8');
 assert.equal(sha(fixed),({content:'770f4d12df847dfa151e4311f639fe79e2f8c06883c741681bf97ce39ccb42af',worker:'c30a82e7d5f70c80399894bb1127a7128bc2c5e2afc46013513d38b923091fdb'})[side]);
 let result=fixed;
 function edit(a,b){assert.equal(result.split(a).length,2,a);result=result.replace(a,()=>b);}
 if(side==='content'){
  edit('BOOT_MEDIA_WAIT BOOT_STALE','TOP_WAIT_SOURCE TOP_VERIFY_SOURCE BOOT_AD_WAIT BOOT_MEDIA_WAIT BOOT_STALE');
  edit("function observeTarget(realm,note){\n  try{return targetFromURL(captureNativeAccess(realm).url(realm.document));}",`function observeTarget(realm,note,initial){
  try{
   const raw=captureNativeAccess(realm).url(realm.document);
   const target=targetFromURL(raw);
   if(initial&&target===null)initial.home=new URL(raw).pathname==='/';
   return target;
  }`);
  edit("    hint();\n    return {sample,hint",`    const initial={};
    const first=sample(authority.observeTarget(realm,undefined,initial));
    if(first&&initial.home)first.home=true;
    return {sample,hint`);
  edit(" function modeHint(type,target){", " let firstMediaCue;\n function modeHint(type,target){");
  edit("  if(disposed||!active)return;\n  const connection=dataChannel.connection();",`  if(!disposed&&!active&&!attempt&&target&&typeof target==='object'&&(type==='playing'||type==='canplay')){
   const nav=navigation.observed();
   if(nav?.priorObserved?.home&&!nav.previousWatch&&(nav.navigationFinished||nav.pageDataUpdated))
    firstMediaCue={nav,target:new WeakRef(target)};
  }
  if(disposed||!active)return;
  const connection=dataChannel.connection();`);
  edit('  // A route-scoped hint or observed media recovery only opens the',`  // On the first home to Watch transition a lone route event
  // can precede source hydration. Do not spend the one attempt yet.
  if(!active&&!attempt&&navigationState?.priorObserved?.home&&!navigationState.previousWatch){
   const paired=navigationState.navigationFinished&&navigationState.pageDataUpdated;
   const media=firstMediaCue?.nav===navigationState&&firstMediaCue.target.deref()===observed.value.video&&!observed.value.seeking;
   if(!paired&&!media){
    report('GENERATION','WAIT_EXPECTED','TOP_WAIT_SOURCE',routeScope);
    return {state:'WAIT_SOURCE'};
   }
   report('GENERATION','PASS','TOP_VERIFY_SOURCE',routeScope);
  }
  // A route-scoped hint or observed media recovery only opens the`);
  edit('   attempt={identity,navigation:navigationState,sourceId,operationId:sourceId,predecessor,connection,discovery,postOwner,postAck,',
       '   firstMediaCue=undefined;\n   attempt={identity,navigation:navigationState,sourceId,operationId:sourceId,predecessor,connection,discovery,postOwner,postAck,');
  edit('    const eligible = f =>',`    // Only an already pending Live admission can wait through an ad.
    // Never treat the ad as eligible or restart the original deadline.
    const pendingAd=f=>privateLive&&bootstrap==='PENDING'&&permit==='CONSUMED'&&
        f&&f.visible&&f.adActive&&!f.seeking;
    const eligible = f =>`);
  edit("if(mediaGap(f))note('BOOT_MEDIA_WAIT');else", "if(pendingAd(f))note('BOOT_AD_WAIT');else if(mediaGap(f))note('BOOT_MEDIA_WAIT');else");
  edit("if(!mediaGap(facts()))return false;", "const sample=facts();\n                if(!mediaGap(sample)&&!pendingAd(sample))return false;");
  edit("note('BOOT_MEDIA_WAIT');return true;", "note(sample.adActive?'BOOT_AD_WAIT':'BOOT_MEDIA_WAIT');return true;");
 }
 new vm.Script(result);return {fixed,result};
}
module.exports={candidate,sha};
