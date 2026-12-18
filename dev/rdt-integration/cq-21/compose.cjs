'use strict';
const fs=require('fs'),assert=require('assert/strict'),vm=require('vm'),path=require('path');
const {reloadReason}=require('./reload.cjs');
const sha=x=>require('crypto').createHash('sha256').update(x).digest('hex');
function candidate(side,dir){
 const fixed=fs.readFileSync(path.join(dir,side+'.js'),'utf8');
 assert.equal(sha(fixed),side==='content'?'10f8d989ec6eb7b4ab8210da0d14cbc85473b327703932cdfe0dd5310226c2e5':'56d66bf83d39bb5ed4a5d7c0d1bd48c3bb532220f128ace8b49eddd374eab11c');

 let result=fixed;
 function edit(a,b){assert.equal(result.split(a).length,2,a.slice(0,90));result=result.replace(a,()=>b);}
 function span(a,b,replacement){const i=result.indexOf(a),j=result.indexOf(b,i+1);assert.ok(i>=0&&j>i);edit(result.slice(i,j),replacement);}
 if(side==='worker'){
   edit("const ports=new Set(),dataQueue=",`let foregroundWait=null;
 const ports=new Set(),dataQueue=`);
   edit('ports.delete(port);dataQueue.remove(port);','ports.delete(port);if(foregroundWait===port)foregroundWait=null;dataQueue.remove(port);');
   edit("'derived','predecessor','episode','epoch'", "'derived','background','predecessor','episode','epoch'");
   edit("    if(Object.hasOwn(request,'retainTerminal')", "    if(Object.hasOwn(request,'background')&&!(request.action==='CLAIM'&&request.mode==='live'&&request.background===true))return;\n    if(Object.hasOwn(request,'retainTerminal')");
   edit('       const completion=methods[request.action]();',`       // A foreground contender gets one head start on an existing READ wake.
       // This hint can only defer a claim. All accepted claims still use the store.
       const claim=request.action==='CLAIM';
       const yieldOnce=claim&&request.background===true&&foregroundWait&&foregroundWait!==port;
       if(claim&&(yieldOnce||foregroundWait===port))foregroundWait=null;
       const completion=yieldOnce?'NO_DEBIT':methods[request.action]();`);
   edit("       status=await completion;\n      }\n      if(track",`       status=await completion;
       if(claim&&!request.background&&status==='NO_DEBIT'&&startCurrent())foregroundWait=port;
      }
      if(track`);
   new vm.Script(result);return {fixed,result};
 }
 span('function isolatedReload(', '    function createRetirementBinding',reloadReason.toString().replaceAll('\r\n','\n')+'\n');
 edit('const valid=this.completeOnly(body,operation,epoch,channel);',`const why=reloadReason(body,spent);
                if(!why&&!Object.hasOwn(body.continuationContents.liveChatContinuation,'actions'))trace?.('RELOAD_EMPTY');
                const valid=!why&&this.completeOnly(body,operation,epoch,channel,trace);
                if(why)trace?.(why,true);`);
 span('completeOnly(payload,operation,epoch,channel){','            untilDeadline(pending)',`completeOnly(payload,operation,epoch,channel,trace){
                const sent=ticket.dispatch;
                const reason=!privateLive||fetchGate!=='INVOKED'||flight!==ticket||!ticket.valid||revoked||ticket.liveNavigation?'RELOAD_OWNER':
                    key!==operation||sent?.operation!==operation?'RELOAD_OPERATION':
                    epoch!==epochId||sent.epoch!==epoch?'RELOAD_EPOCH':
                    sent.portCurrent!==channel||!channel()?'RELOAD_CHANNEL':
                    !currentFlight(ticket)||ticket.liveNavigation?'RELOAD_CURRENT':null;
                if(reason)trace?.(reason,true);
                return !reason;
            },
`);
 edit('CADENCE_EXPLICIT CADENCE_DERIVED','RELOAD_ACTIONS_INVALID RELOAD_EMPTY RELOAD_COUNT RELOAD_INNER RELOAD_OUTER RELOAD_INVALID RELOAD_SPENT RELOAD_OWNER RELOAD_OPERATION RELOAD_EPOCH RELOAD_CHANNEL RELOAD_CURRENT CADENCE_EXPLICIT CADENCE_DERIVED');
 edit('SETTLEMENT_UNKNOWN SLOT_HELD_TIME','BG_ACTIVE BG_PAUSE BG_MEDIA_WAIT BG_AD_WAIT BG_VISIBLE BG_STOP BG_READ_ONE BG_READ_FEW BG_READ_MANY BOOT_MEDIA_WAIT BOOT_STALE BOOT_PENDING BOOT_READY SETTLEMENT_UNKNOWN SLOT_HELD_TIME');
 edit('    const eligible = f =>',`    let bgReads=0, wasHidden=false;
    function note(reason){try{dReport?.('OWNER_ADMISSION','PASS',reason);}catch{}}
    const playingHidden=f=>privateLive&&bootstrap==='ACCEPTED'&&f&&!f.visible&&f.ready&&!f.adActive&&!f.seeking&&
        f.paused===false&&Number.isFinite(f.rate)&&f.rate>0&&Number.isFinite(f.position)&&f.position>=0;
    const mediaGap=f=>privateLive&&f&&f.visible&&!f.seeking&&!f.ready&&!f.adActive;
    const eligible = f =>`);
 edit("if (privateLive ? !canFenceLiveTransport()", "if(privateLive&&phase==='HIDDEN'&&!flight)clearTimer('read');\n        if (privateLive ? !canFenceLiveTransport()");
 edit("if (permit === 'CONSUMED' && !eligible(f)) terminal('CURRENTNESS_INVALID');", "if(permit==='CONSUMED'&&!eligible(f)){if(mediaGap(f))note('BOOT_MEDIA_WAIT');else{note('BOOT_STALE');terminal('CURRENTNESS_INVALID');}}");
 edit("if(sourceProfile==='D_DEV'&&dReadyWaiter)",`if(privateLive){
            if(!f.visible){
                wasHidden=true;
                note(f.adActive?'BG_AD_WAIT':!f.ready?'BG_MEDIA_WAIT':f.paused?'BG_PAUSE':'BG_ACTIVE');
            }else if(wasHidden){wasHidden=false;note('BG_VISIBLE');bgReads=0;}
        }
        if(sourceProfile==='D_DEV'&&dReadyWaiter)`);
 edit('liveReadReplaced&&f.paused','(liveReadReplaced||privateLive)&&f.paused');
 edit("if (!f.visible) {\n            clearTimer('read');",`if(!f.visible&&playingHidden(f)){
            if(flight)return false;
            if(!cursor||cursor.state!=='UNUSED'||spent.has(cursor.value)){terminal('CURSOR_UNAVAILABLE');return false;}
            phase='HIDDEN';armRead();return phase!=='TERMINAL';
        }
        if (!f.visible) {
            clearTimer('read');`);
 edit("if (!eligible(f)) { terminal('READ_INVALIDATED'); return false; }","if (!eligible(f)&&!playingHidden(f)&&!(privateLive&&f&&!f.visible&&f.ready&&!f.seeking&&!f.adActive&&f.paused&&ticket.dispatch)) { terminal('READ_INVALIDATED'); return false; }");
 edit('            const occurrences = captureOrigin(ticket, binding, messages);',`            const occurrences = captureOrigin(ticket, binding, messages);
            if(privateLive&&facts()?.visible===false){
                if(!revoked&&phase!=='TERMINAL'){
                    origins?.discard(occurrences,'TEMPORAL_REPLACED');
                    bgReads=Math.min(10000,bgReads+1);
                    note(bgReads===1?'BG_READ_ONE':bgReads<10?'BG_READ_FEW':'BG_READ_MANY');
                }
                return;
            }`);
 edit("phase = 'TERMINAL'; reason = code;", "phase = 'TERMINAL'; reason = code;if(privateLive&&wasHidden)note('BG_STOP');");
 edit("function replayReplacementReadiness(candidate,note)", "function replayReplacementReadiness(candidate,note,allowBackground=false)");
 edit("return observed.state==='READY'&&f.visible&&!f.paused?'READY':'WAIT';","return observed.state==='READY'&&(f.visible||allowBackground&&Number.isFinite(f.rate)&&f.rate>0)&&!f.paused?'READY':'WAIT';");
 edit('authority.replayReplacementCurrent(candidate));','authority.replayReplacementReadiness(candidate,undefined,true)===\'READY\');');
 edit('position:n.position(video),rate:n.rate(video),...(replay?', 'position:n.position(video),rate:n.rate(video),ended,...(replay?');
 edit('f.visible&&!f.seeking&&!f.ready&&!f.adActive;', 'f.visible&&!f.seeking&&!f.ready&&f.ended!==true&&!f.adActive;');
 edit("if(privateLive){\n            if(!f.visible)", "if(privateLive){\n            if(f.ended===true&&!f.adActive){terminal('MEDIA_UNAVAILABLE');return false;}\n            if(!f.visible)");

 edit("if (!eligible(f)) { terminal('CURRENTNESS_INVALID'); return false; }","if (!eligible(f)) { if(mediaGap(f)&&originalNow!==null&&t0!==null&&originalNow-t0>=0&&originalNow-t0<5000){note('BOOT_MEDIA_WAIT');return false;} terminal('CURRENTNESS_INVALID'); return false; }");
 edit("                if (!eligible(facts())) { terminal('CURRENTNESS_INVALID'); return false; }",`                const permitFacts=facts();
                if(mediaGap(permitFacts)){note('BOOT_MEDIA_WAIT');return 'WAIT_MEDIA';}
                if (!eligible(permitFacts)) { terminal('CURRENTNESS_INVALID'); return false; }`);
 edit("            takeModeCorroboration() {",`            waitingForLiveMedia(){
                if(!privateLive||revoked||phase==='TERMINAL'||bootstrapChannel!==original||bootstrap!=='PENDING')return false;
                if(!mediaGap(facts()))return false;
                const at=time();
                if(at===null||at<t0||at-t0>=5000)return false;
                note('BOOT_MEDIA_WAIT');return true;
            },
            takeModeCorroboration() {`);
 edit('    function dispatch() {',`    let pendingPermit=null, pendingAdmission=null;
    function dispatch() {`);
 edit('        bootstrap = owner.openBootstrap(port);','        bootstrap = pendingPermit || owner.openBootstrap(port);pendingPermit=null;');
 edit('        if (permit !== true) { failed = true; return; }',`        if(successor&&permit==='WAIT_MEDIA'){pendingPermit=bootstrap;bootstrap=null;return;}
        if (permit !== true) { failed = true; return; }`);
 edit('                    const accepted=startup.receive(packet);',`                    function finishAdmission(){
                    if(retired||failed||bootstrap!==startup)return;
                    if(startup.waitingForLiveMedia()){pendingAdmission=finishAdmission;return;}
                    const accepted=startup.receive(packet);`);
 edit("if(accepted)hooks.setReadIndicatorState('active');drain();", "if(accepted)hooks.setReadIndicatorState('active');drain();}\n                    finishAdmission();");
 edit("            if (!bootstrap) dispatch();",`            if(pendingAdmission){const finish=pendingAdmission;pendingAdmission=null;finish();}
            if (!bootstrap) dispatch();`);
 edit("    let bgReads=0, wasHidden=false;", "    let bgReads=0, wasHidden=false, hiddenRead=false;");
 edit("if(privateLive){\n            if(f.ended", "if(privateLive){\n            hiddenRead=!f.visible;\n            if(f.ended");
 edit("const previous=ticket.cadencePrevious;", "if(privateLive&&hiddenRead)return {background:true};\n                const previous=ticket.cadencePrevious;");
 edit('episode,trace,localOnly,derived){','episode,trace,localOnly,derived,background){');
 edit('...(starts?{mode}:{}),...(action', '...(starts?{mode}:{}),...(background?{background:true}:{}),...(action');
 edit("claim:({key,predecessor,episode})=>issue(generation,'CLAIM'", "claim:({key,predecessor,episode,background})=>background?account(capture(),generation,'CLAIM',key,undefined,undefined,false,undefined,undefined,undefined,trace,false,false,true):issue(generation,'CLAIM'");
 edit("wasHidden=false;note('BG_VISIBLE');bgReads=0;", "wasHidden=false;note('BG_VISIBLE');try{dReport?.('BG_READS','PASS',bgReads);}catch{}bgReads=0;");
 edit("            if(stage==='CQ13'){",`            if(stage==='BG_READS'){
                if(cqRoutine>0&&Number.isSafeInteger(reason)&&reason>=0&&reason<=10000){
                    scopes.get(scope)?.delete("ANIMATION/STARTED/ANIMATE_REQUESTED");
                    cqRoutine--;
                    realm.console?.log?.('LF_D1',actor,stage,'PASS','ACCEPTED',ordinals.get(scope)??'UNKNOWN','CROSS_CONTEXT_UNKNOWN',reason);
                }
                return;
            }
            if(stage==='CQ13'){`);
 edit("    const trace=info.mode==='live'&&read!==ownerChannel ? (reason,fault=false)=>{", "    const trace=info.mode==='live' ? (reason,fault=false)=>{\n      if(read===ownerChannel&&!reason.startsWith('RELOAD_')&&!['CADENCE_DERIVED','NO_PREVIOUS_EXPLICIT'].includes(reason))return;");
 edit('function observation(c,channel){', 'function observation(c,channel,dispatch=false){');
 edit("     ? s.state : 'INVALID';",`     ? (dispatch&&v.mode==='live'&&(s.value.paused||s.value.seeking||!s.value.visible&&
         (!Number.isFinite(s.value.rate)||s.value.rate<=0||!Number.isFinite(s.value.position)||s.value.position<0))?'WAIT':s.state) : 'INVALID';`);
 edit("const eligible=()=>current()&&observation()==='READY'&&","const eligible=()=>current()&&authority.observation(candidate,ownerChannel,true)==='READY'&&");
 edit("                permit = 'CONSUMED'; t0 = now; bootstrap = 'PENDING';","                permit = 'CONSUMED'; t0 = now; bootstrap = 'PENDING';if(privateLive)note('BOOT_PENDING');");
 edit("                clearTimer('deadline'); if (phase !== 'TERMINAL') armRead();", "                clearTimer('deadline'); if (phase !== 'TERMINAL') armRead();if(privateLive&&phase!=='TERMINAL')note('BOOT_READY');");
 edit("            if(pendingAdmission){const finish", "            if((pendingPermit||pendingAdmission)&&(retired||failed||owner.status().phase==='TERMINAL')){pendingAdmission=null;pendingPermit=null;return;}\n            if(pendingAdmission){const finish");
 new vm.Script(result);return {fixed,result};
}
module.exports={candidate,sha};
