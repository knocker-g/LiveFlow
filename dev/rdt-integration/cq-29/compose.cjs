'use strict';
const assert=require('node:assert/strict'),sha=x=>require('crypto').createHash('sha256').update(x).digest('hex');
function apply(s){
 assert.equal(sha(s),'c5c00bd533d61578666810dc055b8078ebc3593f736ae36ab60ce94a491ac0ce');
 function edit(a,b){assert.equal(s.split(a).length,2,a);s=s.replace(a,()=>b)}
 edit("return Object.freeze({ active: true, allowLaunch: false, reason: 'MEDIA_PAUSED' });",
 `// Pause clears presentation but cannot create or remove a DVR seek hold.
            return Object.freeze({ active: event === 'SEEKING' || active === true, allowLaunch: false, reason: 'MEDIA_PAUSED' });`);
 edit("if (!media || !overlayCore?.isMainContentPlaybackEligible?.(media.player, media.video)) {\n            if (active) markScheduled('MEDIA_SUPPRESSED');",
 `if (!media || !overlayCore?.isMainContentPlaybackEligible?.(media.player, media.video) ||
            (state.currentChatMode === 'live' && media.video.seeking === true)) {
            if (active) markScheduled('MEDIA_SUPPRESSED');`);
 edit("livePresentationResumeGateActive = gate?.active !== false;\n            cleanupOverlay();",
 `livePresentationResumeGateActive = gate?.active !== false;
            cleanupOverlay();
            observeLivePresentationBatch({}, event.type === 'pause' ? 'PAUSE_HOLD' : 'SEEK_HOLD');`);
 edit("['ENQUEUED','NO_ENQUEUE','DISPLAY_SUPPRESSED'", "['PAUSE_HOLD','SEEK_HOLD','ENQUEUED','NO_ENQUEUE','DISPLAY_SUPPRESSED'");
 edit("phase='PAUSED';return new Promise(resolve=>{dReadyWaiter=", "if(privateLive&&(f.adActive||f.paused||!f.visible))ticket.presentationExpired=true;phase='PAUSED';return new Promise(resolve=>{dReadyWaiter=");
 edit("if(sourceProfile==='D_DEV'&&dReadyWaiter){if(!f.adActive", "if(sourceProfile==='D_DEV'&&dReadyWaiter){if(privateLive&&(f.adActive||f.paused||!f.visible))dReadyWaiter.ticket.presentationExpired=true;if(!f.adActive");
 edit("if (!liveCommitCurrent()) return;\n            origins?.liveHandoff(occurrences);",
 "if (!liveCommitCurrent()) return;\n            if(privateLive&&ticket.presentationExpired){origins?.discard(occurrences,'TEMPORAL_REPLACED');return;}\n            origins?.liveHandoff(occurrences);");
 return s;
}
module.exports={apply,sha};
