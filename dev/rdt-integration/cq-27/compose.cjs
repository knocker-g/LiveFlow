'use strict';
const assert=require('node:assert/strict'),sha=x=>require('crypto').createHash('sha256').update(x).digest('hex');
function apply(s,observe=true){
 assert.equal(sha(s),'59339bee3086bbe6b49870c650e39d1d8226e2f2ae1012ee5b6980a6a7288682');
 function edit(a,b){assert.equal(s.split(a).length,2,a);s=s.replace(a,()=>b)}
 edit('state.overlayRoot.parentElement === player) return true;',`state.overlayRoot.parentElement === player &&
                state.overlaySurface?.isConnected && state.overlaySurface.parentElement === state.overlayRoot) return true;`);
 if(!observe)return s;
 edit('dReport = null, dObservation,','dReport = null, viewStats, dObservation,');
 edit('owner = factory({ dObservation:',`owner = factory({ viewStats:()=>{
                const view=hooks.renderer.devState(),root=view.overlayRoot,surface=view.overlaySurface;
                const q=registry.pendingRuntime.status(true);
                return [q.pendingCount,q.armed?'ARMED':q.state,!root?'NONE':!root.isConnected?'ROOT_OFF':
                    !surface?.isConnected||surface.parentElement!==root?'SURFACE_OFF':'CONNECTED'];
            }, dObservation:`);
 edit('let dReadyWaiter=null;',`let dReadyWaiter=null;
    let lastOK=null, comments=0, previousMedia, media='UNKNOWN', sampled=-Infinity, reports=0, failures=0;
    function snapshotLive(){
        if(!privateLive||!accepted||reports>=48)return;
        try{
            const now=performance.now();
            if(media===previousMedia && phase!=='TERMINAL' && (reports>=32||now-sampled<60000))return;
            if(previousMedia==='END')return;
            reports++;sampled=now;previousMedia=phase==='TERMINAL'?'END':media;
            dReport?.('CQ27','PASS',[attempts,accepted,failures,lastOK===null?-1:Math.max(0,Math.floor(now-lastOK)),
                readTimer!==null,!!flight,cursor?.state==='UNUSED',!!dReadyWaiter,media,phase,comments,...viewStats()]);
        }catch{}
    }`);
 edit('function synchronize() {\n        if (revoked || transportFence)',`function synchronize(){
        try{return syncOwner();}finally{snapshotLive();}
    }
    function syncOwner() {
        if (revoked || transportFence)`);
 edit('const f = facts(true);\n        if (!f) return false;',`const f = facts(true);
        if(privateLive)media=!f?'UNKNOWN':f.adActive?'AD':!f.ready?'WAIT':f.paused?'PAUSE':'READY';
        if (!f) return false;`);
 edit("accepted++;\n            if(sourceProfile==='D_DEV')dReport?.('RESPONSE_ACCEPT','PASS');",`accepted++;
            if(privateLive)try{lastOK=performance.now();comments=Math.min(2147483647,comments+messages.length);}catch{}
            if(sourceProfile==='D_DEV')dReport?.('RESPONSE_ACCEPT','PASS');`);
 edit('if(ticket.liveDrainTimer!==undefined)try{timers.clearTimeout(ticket.liveDrainTimer);}catch{}\n            if (flight === ticket) flight = null;',`if(ticket.liveDrainTimer!==undefined)try{timers.clearTimeout(ticket.liveDrainTimer);}catch{}
            if(privateLive&&!ticket.accepted)failures++;
            if (flight === ticket) flight = null;`);
 edit("if(pauseNoEmission&&!flight)wakeAfterPauseClose(pauseNoEmission);", "if(pauseNoEmission&&!flight)wakeAfterPauseClose(pauseNoEmission);\n            if(privateLive&&phase==='TERMINAL')snapshotLive();");
 edit('productAttempt.visibleActive = true;',`productAttempt.visibleActive = true;
                if(productAttempt.nativeReturned)try{dependencies.d4Diagnostics?.('CQ27_STARTED','PASS');}catch{}`);
 edit('let cqRoutine=256, cqFault=32;',`let cqRoutine=256, cqFault=32;
    const totals=new WeakMap();let remaining=256;`);
 edit("if(stage==='BG_READS'){",`if(scope&&typeof scope==='object'&&remaining&&
                (stage==='CQ27'||stage==='CQ27_STARTED'||stage==='RENDERER_HANDOFF'&&result==='PASS')){
                let t=totals.get(scope);
                if(!t)totals.set(scope,t=[0,0]);
                if(stage==='CQ27_STARTED'){t[1]=Math.min(2147483647,t[1]+1);return;}
                if(stage==='CQ27'){
                    if(!Array.isArray(reason)||reason.length!==14)return;
                    const safe=reason.map((v,i)=>typeof v==='boolean'||Number.isSafeInteger(v)?v:
                       (i===8?['AD','WAIT','PAUSE','READY']:i===9?['READY','READING','HIDDEN','PAUSED','LIVE_AD','TERMINAL']:
                        i===12?['IDLE','EVALUATING','ARMED']:i===13?['NONE','ROOT_OFF','SURFACE_OFF','CONNECTED']:[]).includes(v)?v:'UNKNOWN');
                    remaining--;
                    realm.console?.log?.('LF_D1',actor,'CQ27','PASS','LIVE',ordinals.get(scope)??'UNKNOWN','CROSS_CONTEXT_UNKNOWN',...safe,...t);
                    return;
                }
                t[0]=Math.min(2147483647,t[0]+1);
            }
            if(stage==='BG_READS'){`);
 edit("status: () => Object.freeze({ state: actualRuntimes().some", "status: (observeArm=false) => Object.freeze({ ...(observeArm===true?{armed:actualRuntimes().some(r=>r.status().armed===true)}:{}), state: actualRuntimes().some");
 edit("if (state.overlayRoot) {\n                if (typeof withPresentationCleanup",`if (state.overlayRoot) {
                try{dependencies.d4Diagnostics?.('CQ27_SURFACE','PASS');}catch{}
                if (typeof withPresentationCleanup`);
 edit("if(scope&&typeof scope==='object'&&remaining&&",`if(stage==='CQ27_SURFACE'){
                if(remaining&&scope&&typeof scope==='object'&&!scopes.get(scope)?.has('CQ27_SURFACE')){
                    if(!scopes.has(scope))scopes.set(scope,new Set());
                    scopes.get(scope).add('CQ27_SURFACE');remaining--;
                    realm.console?.log?.('LF_D1',actor,'CQ27','PASS','OVERLAY_INVALID',ordinals.get(scope)??'UNKNOWN','CROSS_CONTEXT_UNKNOWN');
                }
                return;
            }
            if(scope&&typeof scope==='object'&&remaining&&`);
 return s;
}
module.exports={apply,sha};
