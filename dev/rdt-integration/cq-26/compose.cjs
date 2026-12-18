'use strict';
const assert=require('node:assert/strict'), vm=require('node:vm');
const sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
function apply(fixed){
 assert.equal(sha(fixed),'3458e59840679d56f26004eb5f87994842410e34b54ddbda745cd827262d651d');
 let result=fixed;
 function edit(a,b){assert.equal(result.split(a).length,2,a);result=result.replace(a,()=>b);}
 edit("return !!privateLive && phase === 'HIDDEN' && accepted > 0 && canResumeGap() &&",
      "return !!privateLive && (phase === 'HIDDEN' || phase === 'LIVE_AD') && accepted > 0 && canResumeGap() &&");
 edit("if (privateLive ? !canFenceLiveTransport() : !replay.canFenceTransport()) return null;",
 `if (privateLive) {
            if (phase !== 'HIDDEN' && phase !== 'LIVE_AD')
                return denied(phase === 'PAUSED' ? 'R7_LIVE_PAUSED' : 'R7_LIVE_NOT_SUSPENDED');
            if (!canFenceLiveTransport()) return denied('R7_OWNER_NOT_QUIESCENT');
            if (phase === 'LIVE_AD') dReport?.('R7_LOCAL','PASS','R7_LIVE_AD_WAIT');
        } else if (!replay.canFenceTransport()) return null;`);
 edit("for(const reason of [\"R7_ACCOUNTING_NOT_CLEAR\"", "for(const reason of [\"R7_LIVE_PAUSED\",\"R7_LIVE_NOT_SUSPENDED\",\"R7_LIVE_AD_WAIT\",\"R7_ACCOUNTING_NOT_CLEAR\"");
 edit("||(liveReadReplaced||privateLive)&&f.paused)){clearTimer('read');phase='PAUSED';return false;}",
 `||(liveReadReplaced||privateLive)&&f.paused)){
            clearTimer('read');
            phase = privateLive && f.adActive === true && !f.seeking ? 'LIVE_AD' : 'PAUSED';
            return false;
        }`);
 edit("v.mode==='live'?suspension==='HIDDEN':","v.mode==='live'?(suspension==='HIDDEN'||suspension==='LIVE_AD'):");
 edit("abandonLiveFence() {",`abandonLiveFence(coordinator) {
                // Reacquire the cleanup-only presentation root before terminal seals readExit.
                if (privateLive && transportFence?.suspension === 'LIVE_AD') coordinator?.begin();`);
 edit("current?.ownerPort?.abandonLiveFence();","current?.ownerPort?.abandonLiveFence(current?.coordinator);");
 new vm.Script(result);return result;
}
module.exports={apply,sha};
