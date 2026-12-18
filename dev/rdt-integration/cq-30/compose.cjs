'use strict';
const assert=require('node:assert/strict'),sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
function apply(s){
 assert.equal(sha(s),'6d7ca0738bb6a0a7cb6b87196efa3ec7576a147c78c19a549db20d2bd4f8c799');
 function edit(a,b,n=1){assert.equal(s.split(a).length,n+1,a);s=s.replaceAll(a,()=>b)}
 function cut(start,end){const p=s.indexOf(start),q=s.indexOf(end,p);assert.ok(p>=0&&q>p);edit(s.slice(p,q),'')}
 // Live only. Admission still requires eligible(), original permit, binding and deadline.
 edit('f.visible&&!f.seeking&&!f.ready&&f.ended!==true&&!f.adActive','f.visible&&(f.seeking||!f.ready)&&f.ended!==true&&!f.adActive');
 edit('!f.ready||(liveReadReplaced||privateLive)&&f.paused','!f.ready||privateLive&&f.seeking||(liveReadReplaced||privateLive)&&f.paused');
 edit('if(!f.adActive&&f.ready)', 'if(!f.adActive&&f.ready&&!(privateLive&&f.seeking))',2);
 edit('privateLive&&(f.adActive||f.paused||!f.visible)','privateLive&&(f.adActive||f.paused||f.seeking||!f.visible)',2);
 edit("if(mediaGap(f)&&originalNow!==null", "if(mediaGap(f)&&f.seeking&&originalNow!==null&&t0!==null&&originalNow-t0>=5000){terminal('DEADLINE_EXPIRED');return false;} if(mediaGap(f)&&originalNow!==null");
 // End events are not sampled by this bridge. Consecutive holds can look identical.
 edit('function mediaChanged() {','function mediaChanged(liveHold) {');
 edit('const value = sampleMedia(nativeAdapter?.readFacts());',
 'const sample = nativeAdapter?.readFacts();\n        const value = sampleMedia(sample);');
 edit('return Boolean(changed);\n    }\n    function geometryChanged',
 "return Boolean(changed || (successor && liveHold && sample.facts.mode.value === 'live' &&\n            (sample.facts.seeking.value === true || sample.facts.paused.value === true)));\n    }\n    function geometryChanged");
 edit('!privateBridge.mediaChanged()', "!privateBridge.mediaChanged(currentChatMode === 'live' && (event.type === 'seeking' || event.type === 'pause'))");
 // Preserve pause/seeking cleanup and current-playback checks. No historical edge latch.
 cut('    function classifyLiveEdgeProximity(', '    function computeLivePresentationAccounting(');
 cut('        classifyLiveEdgeProximity,','        computeLivePresentationAccounting,');
 cut('        let resumeEdge;', '        if (productInvalidated(productLease)) return;');
 cut('    function snapshotTimeRanges(', '    function publishReplayBatchAccounting(');
 cut('            const gate = overlayCore?.reduceLivePresentationResumeGate','            cleanupOverlay();');
 s=s.replace(/^.*livePresentationResumeGateActive.*\r?\n/gm,'');
 edit(', resumeEdge);',');',2);
 edit('fields = {}, outcome, edge','fields = {}, outcome');
 edit("edge??'NOT_EVALUATED'","'NOT_EVALUATED'");
 edit("!['NEAR_LIVE_EDGE','BEHIND_LIVE','UNKNOWN','NOT_EVALUATED'].includes(edge)","edge!=='NOT_EVALUATED'");
 edit('t.outcome===result&&t.edge===edge','t.outcome===result');
 edit('t.outcome=result;t.edge=edge;','t.outcome=result;');
 edit(",'LIVE_RESUME_SUPPRESSED'","");
 edit("'LIVE_RESUME_SUPPRESSED', ","",2);
 cut('            suppressedBehindLive: 0,','            suppressedOther: 0');
 return s;
}
module.exports={apply,sha};
