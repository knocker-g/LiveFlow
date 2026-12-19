'use strict';
const assert=require('node:assert/strict'),sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
function apply(s){
 assert.equal(sha(s),'f3fc0088cdde8a0e611637769d7b598d50f0260f3d4fdbf0efe9246cf48ebe5f');
 function edit(a,b){assert.equal(s.split(a).length,2,a);s=s.replace(a,()=>b)}
 edit("function replayReplacementReadiness(candidate,note,allowBackground=false){",`function normalLivePause(f){
 return f?.paused===true&&f.visible===true&&f.ready===true&&f.seeking===false&&
   f.adActive===false&&f.ended===false&&Number.isFinite(f.position)&&f.position>=0&&
   Number.isFinite(f.rate)&&f.rate>0;
}
function replayReplacementReadiness(candidate,note,allowBackground=false,checkPause=false){`);
 edit("return observed.state==='READY'&&(f.visible||allowBackground",`if(checkPause)return observed.state==='READY'&&normalLivePause(f)?'WAIT':'INVALID';
    return observed.state==='READY'&&(f.visible||allowBackground`);
 edit("isOriginalTransport:channel=>!x.v.r6Transport",`normalLivePause,
      pauseCurrent:()=>replayReplacementReadiness(x.c,undefined,false,true)==='WAIT',
      isOriginalTransport:channel=>!x.v.r6Transport`);
 edit("? 'LIVE_AD' : 'PAUSED';", "? 'LIVE_AD' :\n                privateLive && privateLive.normalLivePause(f) ? 'LIVE_PAUSE' : 'PAUSED';");
 edit("(phase === 'HIDDEN' || phase === 'LIVE_AD')","(phase === 'HIDDEN' || phase === 'LIVE_AD' || phase === 'LIVE_PAUSE')");
 edit("if (phase !== 'HIDDEN' && phase !== 'LIVE_AD')",`if (phase === 'LIVE_PAUSE' && !privateLive.pauseCurrent()) return denied('R7_LIVE_PAUSE_STALE');
            if (phase !== 'HIDDEN' && phase !== 'LIVE_AD' && phase !== 'LIVE_PAUSE')`);
 edit("if (phase === 'LIVE_AD') dReport",`if (phase === 'LIVE_PAUSE') dReport?.('R7_LOCAL','PASS','R7_LIVE_PAUSE_WAIT');
            if (phase === 'LIVE_AD') dReport`);
 edit("privateLive && transportFence?.suspension === 'LIVE_AD'", "privateLive && (transportFence?.suspension === 'LIVE_AD' || transportFence?.suspension === 'LIVE_PAUSE')");
 edit("suspension==='HIDDEN'||suspension==='LIVE_AD'","suspension==='HIDDEN'||suspension==='LIVE_AD'||suspension==='LIVE_PAUSE'");
 edit('"R7_LIVE_PAUSED"','"R7_LIVE_PAUSE_WAIT","R7_LIVE_PAUSE_STALE","R7_LIVE_PAUSED"');
 edit("'PAUSED','LIVE_AD','TERMINAL'","'PAUSED','LIVE_AD','LIVE_PAUSE','TERMINAL'");
 // Reuse the existing per-scope count and budget for one native-return signal.
 edit("if(stage==='CQ27_STARTED'){t[1]=Math.min(2147483647,t[1]+1);return;}",`if(stage==='CQ27_STARTED'){
                    t[1]=Math.min(2147483647,t[1]+1);
                    if(t.pauseReturn){
                        t.pauseReturn=false;
                        remaining--;
                        realm.console?.log?.('LF_D1',actor,'CQ27','PASS','PAUSE_ANIMATION_STARTED',ordinals.get(scope)??'UNKNOWN','CROSS_CONTEXT_UNKNOWN',t[1]);
                    }
                    return;
                }`);
 edit("if(stage==='BG_READS'){",`if(stage==='R7_LOCAL'&&reason==='R7_LIVE_PAUSE_WAIT'&&result==='PASS'&&totals.has(scope))
                totals.get(scope).pauseReturn=true;
            if(stage==='BG_READS'){`);
 return s;
}
module.exports={apply,sha};
