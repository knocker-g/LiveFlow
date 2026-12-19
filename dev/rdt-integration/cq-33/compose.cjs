'use strict';
const assert=require('node:assert/strict'),sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
function apply(s){
 assert.equal(sha(s),'cbe69489dd864a0e5c7e18ca32126f3dc9328bfa9356d9c400ae388c2f97e98b');
 function edit(a,b){assert.equal(s.split(a).length,2,a);s=s.replace(a,()=>b)}
 edit("let bgReads=0",`// Only positive playback closes a pause episode. The existing owner clock
    // is checked both at scheduling and by the transport before effects.
    let pausedAt=null, pauseReads=0, suppressed=0, resumePending=false, holdState='PLAY';
    function liveWindow(f){
        if(!privateLive||bootstrap!=='ACCEPTED'||!f)return false;
        const interrupt=f.paused===true||f.seeking===true;
        if(interrupt||!f.visible||f.adActive){
            if(flight)flight.presentationExpired=true;
            if(interrupt)resumePending=true;
        }
        const timing=Number.isFinite(f.position)&&f.position>=0&&Number.isFinite(f.rate)&&f.rate>0;
        const main=f.visible===true&&f.ready===true&&f.adActive===false&&f.ended===false&&timing;
        if(main&&f.paused===false&&f.seeking===false){
            pausedAt=null;holdState='PLAY';return false;
        }
        if(f.paused===true&&!f.adActive&&pausedAt===null){
            pausedAt=time();pauseReads=0;
            if(pausedAt===null)return false;
        }
        if(!interrupt||!main||typeof f.paused!=='boolean'||typeof f.seeking!=='boolean'){
            holdState='WAIT';return false;
        }
        if(pausedAt!==null){
            const now=time();
            if(now===null||now-pausedAt>=900000){holdState='LIMIT';return false;}
        }
        holdState=f.seeking?'SEEK_READ':'PAUSE_READ';
        return true;
    }
    let bgReads=0`);
 edit("if(privateLive&&phase==='HIDDEN'&&!flight)","if(privateLive&&(phase==='HIDDEN'||phase==='LIVE_PAUSE')&&!flight)");

 edit("if(sourceProfile==='D_DEV'&&dReadyWaiter)", "const continuing=liveWindow(f);\n        if(revoked||phase==='TERMINAL')return false;\n        if(sourceProfile==='D_DEV'&&dReadyWaiter)");
 edit("if(!f.adActive&&f.ready&&!(privateLive&&f.seeking)){const w", "if(!f.adActive&&f.ready){const w");
 edit("if(privateLive&&(f.adActive||f.paused||f.seeking||!f.visible))dReadyWaiter.ticket.presentationExpired=true;","");
 edit("if(privateLive&&(f.adActive||f.paused||f.seeking||!f.visible))ticket.presentationExpired=true;","");
 edit("if (replay) return replay.sync(f);",`if (replay) return replay.sync(f);
        if(continuing){
            phase=f.seeking?'PAUSED':'LIVE_PAUSE';
            if(flight)return false;
            if(!cursor||cursor.state!=='UNUSED'||spent.has(cursor.value)){terminal('CURSOR_UNAVAILABLE');return false;}
            armRead();return phase!=='TERMINAL';
        }`);
 edit("if(!f.adActive&&f.ready&&!(privateLive&&f.seeking))return true;", "if(privateLive)liveWindow(f);if(revoked||phase==='TERMINAL')return false;if(!f.adActive&&f.ready)return true;");
 edit("if (!eligible(f)&&!playingHidden(f)",`if(privateLive&&f)liveWindow(f);
        if (!eligible(f)&&!(privateLive&&f?.visible&&f.ready&&!f.adActive&&f.seeking&&f.ended===false)&&!playingHidden(f)`);
 edit("if (!liveCommitCurrent()) return;\n            if(privateLive&&ticket.presentationExpired){origins?.discard(occurrences,'TEMPORAL_REPLACED');return;}\n            origins?.liveHandoff",`if(privateLive){
                if(pausedAt!==null&&ticket.presentationExpired)pauseReads++;
                if(ticket.presentationExpired){
                    suppressed=Math.min(2147483647,suppressed+messages.length);
                    origins?.discard(occurrences,'TEMPORAL_REPLACED');return;
                }
            }
            if (!liveCommitCurrent()) return;
            origins?.liveHandoff`);
 edit("...(privateLive?{observeLiveNavigation}:{}),",`...(privateLive?{observeLiveNavigation,
                interruptedRead:f=>!revoked&&!transportFence&&phase!=='TERMINAL'&&!gapSuspended&&!gapSeen&&!gapInvalidated&&
                    !!flight&&flight.valid&&!flight.controller.signal.aborted&&liveWindow(f)
            }:{}),`);
 edit("observation(c,channel,dispatch=false)","observation(c,channel,dispatch=false,interrupted)");
 edit("return ['READY','WAIT'].includes(s.state)&&h1References(s.value,v,h1)\n     ?",`if(dispatch&&v.mode==='live'&&s.state==='READY'&&(s.value.paused||s.value.seeking)){
    if(!v.confirmed||v.revoked||!v.liveScope?.current()||!h1References(s.value,v,h1))return 'INVALID';
    return interrupted?.(s.value)===true?'READY':'WAIT';
 }
 return ['READY','WAIT'].includes(s.state)&&h1References(s.value,v,h1)
     ?`);
 edit("authority.observation(candidate,ownerChannel,true)==='READY'","authority.observation(candidate,ownerChannel,true,record.ownerPort?.interruptedRead)==='READY'");
 // Keep admission/park/replacement guards unchanged. Only an activated read
 // channel can use the observation dispatch predicate for Live media.
 edit("allowBackground=false,checkPause=false)", "allowBackground=false,checkPause=false,activeRead=false)");
 edit("if(f.seeking)return invalid('SEEKING');\n    if(f.ended!==false)", "if(f.seeking&&!activeRead)return invalid('SEEKING');\n    if(f.ended!==false)");
 edit("if(checkPause)return observed", "if(activeRead&&(f.seeking||f.paused))return observed.state==='READY'&&f.visible?'READY':'WAIT';\n    if(checkPause)return observed");
 edit("!record.readChannel||authority.replayReplacementReadiness(candidate)!=='INVALID'","!record.readChannel||authority.replayReplacementReadiness(candidate,undefined,false,false,true)!=='INVALID'");
 edit("authority.replayReplacementReadiness(candidate,undefined,true)==='READY'","authority.replayReplacementReadiness(candidate,undefined,true,false,true)==='READY'");
 edit("v.r6Transport===next&&replayReplacementCurrent(candidate)?'live'",`v.r6Transport===next&&
     replayReplacementReadiness(candidate,undefined,false,false,true)==='READY'&&
     observation(candidate,old,true,ownerPort.interruptedRead)==='READY'?'live'`);
 // Preserve the registered reservation across a media change in the
 // microtask between CLAIM acceptance and BEGIN. No second claim or refund.
 edit("pauseWait:()=>!privateLive",`liveHold(){
                if(!privateLive||flight!==ticket||!ticket.valid||revoked||ticket.dispatch)return false;
                const f=facts();
                return !!f&&f.visible&&!f.adActive&&f.ended!==true&&(f.paused===true||f.seeking===true);
            },
            pauseWait:()=>!privateLive`);
 edit("}else if(row.status!=='COMMITTED'){",`}else if(row.status===null&&row.retirement.liveHold?.()){
    return;
   }else if(row.status!=='COMMITTED'){`);
 edit("if(retirement.retired()||!current()||!eligible()){",`let blocked=retirement.retired()||!current()||!eligible();
    if(blocked&&liveRetirement&&!retirement.retired()&&current()&&retirement.liveHold()){
      const resumed=await new Promise(resolve=>waiting.set(key,
        {store,key,epoch,current,eligible,retirement,portCurrent,resolve,status:'COMMITTED'}));
      if(!resumed)throw Error('READ_DENIED_NO_REFUND');
      blocked=retirement.retired()||!current()||!eligible();
    }
    if(blocked){`);
 // Bounded fixed fields appended after the existing snapshot.
 edit("if(media===previousMedia", "const state=media+'/'+holdState+'/'+resumePending;\n            if(state===previousMedia");
 edit("previousMedia=phase==='TERMINAL'?'END':media;", "previousMedia=phase==='TERMINAL'?'END':state;");
 edit("comments,...viewStats()]);", "comments,...viewStats(),holdState,pausedAt===null?-1:Math.floor(now-pausedAt),pauseReads,suppressed,resumePending,\n                flight?.accepted?'ACCEPTED':flight?.dispatch?'DISPATCHED':parserAudits.get(flight)?.beginUnresolved?'BEGIN_PENDING':parserAudits.get(flight)?.claimStatus??'IDLE']);");
 edit("if(!Array.isArray(reason)||reason.length!==14)return;", "if(!Array.isArray(reason)||reason.length!==20)return;");
 edit("const safe=reason.map((v,i)", "const safe=reason.slice(0,14).map((v,i)");
 edit("...safe,...t,t.yes??-1,t.no??-1);",`...safe,...t,t.yes??-1,t.no??-1,
                        ['PLAY','WAIT','LIMIT','PAUSE_READ','SEEK_READ'].includes(reason[14])?reason[14]:'UNKNOWN',
                        ...reason.slice(15,18).map(v=>Number.isSafeInteger(v)?v:-1),reason[18]===true,
                        ['IDLE','PENDING','NO_DEBIT','COMMITTED','BEGIN_PENDING','DISPATCHED','ACCEPTED'].includes(reason[19])?reason[19]:'UNKNOWN');
                    if(reason[18]===true)t.pauseReturn=true;`);
 edit("publishBatch(messages, occurrences); // Private", "if(privateLive&&resumePending){resumePending=false;snapshotLive();}\n            publishBatch(messages, occurrences); // Private");
 return s;
}
module.exports={apply,sha};
