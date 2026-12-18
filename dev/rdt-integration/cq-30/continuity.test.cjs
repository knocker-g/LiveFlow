'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {apply,sha}=require('./compose.cjs');
const result=apply(fs.readFileSync(process.argv[2],'utf8'));
assert.equal(sha(result),'e78ca17fcf7f849194d4543bcb341a6bef7d0eab387ab843791e634082dd8ac7');
new vm.Script(result);
assert.doesNotMatch(result,/classifyLiveEdgeProximity|livePresentationResumeGateActive|LIVE_RESUME_SUPPRESSED|snapshotTimeRanges/);
function section(start,end){
 const i=result.indexOf(start),j=result.indexOf(end,i);
 assert.ok(i>=0&&j>i);
 return result.slice(i,j);
}
const predicate=section('const mediaGap=f=>','// Only an already pending');
const gap=vm.runInNewContext(predicate+'mediaGap',{privateLive:true});
const current={visible:true,seeking:true,ready:true,ended:false,adActive:false};
assert.ok(gap(current));
for(const change of [{visible:false},{ended:true},{adActive:true},{seeking:false}])assert.ok(!gap({...current,...change}));
assert.ok(!vm.runInNewContext(predicate+'mediaGap',{privateLive:false})(current));
let reached=0;
const video={seeking:true,get buffered(){throw Error('unexpected edge query')}};
const schedule=vm.runInNewContext(section('function scheduleDanmakuBatch(','function publishReplayBatchAccounting(')+'scheduleDanmakuBatch',{
 state:{currentChatMode:'live'},active:null,productInvalidated:()=>false,isEffectiveDisplayActive:()=>true,
 getCurrentMainMedia:()=>({video}),overlayCore:{isMainContentPlaybackEligible:()=>true},
 observeLivePresentationBatch(){},ensurePhase3Runtime(){reached++;return null}
});
schedule([{}]);assert.equal(reached,0);
video.seeking=false;schedule([{}]);assert.equal(reached,1);
const transition=vm.runInNewContext(section('function classifySameTargetChatModeTransition(','function computeReplayAccountingLoss(')+'classifySameTargetChatModeTransition');
assert.equal(transition({previousMode:'live',nextMode:'replay',previousTargetIdentity:'same',nextTargetIdentity:'same'}),'LIVE_TO_REPLAY');
if(process.argv[3])fs.writeFileSync(process.argv[3],result,{flag:'wx'});
console.log('PASS',sha(result));
