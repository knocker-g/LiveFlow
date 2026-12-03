'use strict';
const assert=require('node:assert/strict');
const {setup,payload}=require('./d10-a1-test.cjs');
const {inject}=require('./d5-test.cjs');
const {scene,aligned}=require('./d10-b0-fixture.cjs');
const {sequential}=require('./d10-b1-cd3-p-fixture.cjs');
const core=require('../../../src/chat-read-core.js');

const B='BBBBBBBBBBB';
const C='CCCCCCCCCCC';
const starts=t=>t.launches.filter(n=>n==='liveflow-danmaku').length;
const reanchors=t=>t.h.requests.map((r,i)=>Object.hasOwn(JSON.parse(r.init.body),'currentPlayerState')?i:-1).filter(i=>i>=0);
const diag=(t,reason)=>t.diagnostics.some(row=>row[3]===reason);
const activeRead=t=>t.db.rows.get(t.db.rows.get('@global').active);
function accountRows(t){return [...t.db.rows.values()].filter(r=>r.kind==='DATA');}
async function cue(t,name){for(const listener of [...t.listeners.get(name)||[]])listener({type:name,target:t.h.r.video});await t.flush();}
async function clock(t,now){t.h.advanceClock(now);await t.flush();}
async function answer(t,index,replay){await t.h.answer(index,replay?payload('archive-fixture-next',[0,500]):t.h.livePayload('live-fixture-next'));await t.flush();}

async function crossTarget(shell,kind,corrected=false,control=null,modes={}){
    const fromReplay=modes.fromReplay??(kind==='archiveToLive');
    const toReplay=modes.toReplay??(!fromReplay&&!['waitLive','lagLive'].includes(kind));
    const lag=kind.startsWith('lag'),wait=kind.startsWith('wait');
    let mode=fromReplay,target='target';
    const t=await setup(shell,{mode:()=>mode,source:()=>target,closedChat:true,wrongRoute:control==='foreignDocument',
        media:()=>control==='invalidTiming'?NaN:600,
        editContent(packet){
            if(!control)return packet;
            if(control==='nonRevoked'&&packet.kind==='D_SOURCE_REVOKED')return null;
            if(control==='foreignParent'&&packet.kind==='D_DATA'&&packet.sourceId!==packet.operationId)
                return {...packet,sourceId:'f'.repeat(32)};
            return packet;
        },
        editWorker(packet){
            if(control==='missingReady'&&packet.kind==='D_RESULT'&&packet.replayReady===true&&packet.result?.targetId===B){
                const {replayReady,...rest}=packet;
                return rest;
            }
            return packet;
        }
    });
    await answer(t,0,fromReplay);
    assert.equal(starts(t),1);
    if(['lateValid','unknown'].includes(kind)){await clock(t,1000);assert.equal(t.h.requests.length,2);}
    const pre=t.h.requests.length;
    if(control==='predecessorModeMismatch')mode=!fromReplay;
    if(!lag){mode=toReplay;target=B;}
    if(control==='generic')inject(t.h,({root,chat,watch})=>{
        if(target==='target')root.data=null;
        else{chat.isReplay=mode;watch.currentVideoEndpoint.watchEndpoint.videoId=target;}
    });
    let release;
    if(wait||['cancelled','staleNavigation'].includes(control)){
        const execute=t.h.api.scripting.executeScript;
        t.h.api.scripting.executeScript=async request=>{
            const result=await execute(request);
            if(t.h.injections.length===(wait?2:3))await new Promise(resolve=>{release=resolve;});
            return result;
        };
    }
    await cue(t,'yt-navigate-start');
    t.show(B);await cue(t,'yt-page-data-updated');await cue(t,'yt-navigate-finish');
    await clock(t,kind==='lateValid'||kind==='unknown'?1100:200);
    if(kind==='lateValid'||kind==='unknown'){
        assert.equal(t.h.injections.length,1);
        if(kind==='lateValid')await answer(t,1,false);
        else{t.h.requests[1].reject(Error('fixture transport interruption'));await t.flush();}
        await clock(t,40000);
        const active=activeRead(t);
        assert.equal(active?.classification,'EMISSION_UNKNOWN');
        assert.equal(t.h.injections.length,1);
        assert.equal(starts(t),1);
        return {classification:kind==='unknown'?'GENUINE_UNKNOWN':'CONTINUITY_LIMIT',
            boundary:'LOCAL_TRANSPORT_UNKNOWN_FULL_L1',data:1,main:1,read:pre,staleAnimation:0,
            accounting:active.classification,stage:active.stage,retired:diag(t,'RETIREMENT_COMPLETED'),
            parserAuditUnknown:diag(t,'AUDIT_RECEIPT_UNKNOWN')};
    }
    assert.ok(diag(t,'RETIREMENT_COMPLETED'));
    if(lag){
        if(['nonRevoked','predecessorModeMismatch'].includes(control)){
            assert.equal(diag(t,'PREDECESSOR_TARGET_LAG'),false);
            assert.equal(t.h.injections.length,2);
            assert.equal(t.h.requests.length,1);
            return {main:2,successorRead:0};
        }
        assert.ok(diag(t,control==='generic'?'SOURCE_NOT_READY':'PREDECESSOR_TARGET_LAG'));
        mode=toReplay;target=control==='wrongTarget'?C:B;
        if(['foreignPort','foreignDocument','replacementWorker'].includes(control)){
            const parent=t.messages('D_DATA').at(-1);
            const request={kind:'D_DATA',sourceId:parent.sourceId,operationId:'f'.repeat(32),targetId:B};
            if(control!=='replacementWorker'){
                const peer=t.h.api.runtime.connect({name:t.pairs[0].worker.name});
                await t.flush();
                peer.postMessage(request);
                await t.flush();
                assert.equal(t.h.injections.length,2);
                assert.equal(t.h.requests.length,1);
            }else{
                const peer=await setup(shell,{existingDB:t.db,source:()=>B,
                    editContent:packet=>packet.kind==='D_DATA'&&packet.sourceId===packet.operationId?null:packet,
                    configure({worker}){worker.crypto={...worker.crypto,randomUUID:()=> 'replacement-r1-worker'};}
                });
                peer.pairs[0].client.postMessage(request);
                await clock(peer,4000);
                assert.equal(peer.h.injections.length,0);
                assert.equal(peer.h.requests.length,0);
            }
            assert.equal(accountRows(t).some(row=>row.generation===request.operationId),false);
            return {main:0,successorRead:0};
        }
        await clock(t,300);await cue(t,'yt-page-data-updated');
        if(control!=='generic'){
            await clock(t,2199);
            assert.equal(t.h.injections.length,2);
        }
        await clock(t,2400);
        assert.equal(t.h.injections.length,control==='foreignParent'?2:3);
        if(control!=='generic')assert.ok(diag(t,'B1R_WAIT_ELAPSED'));
        if(control==='cancelled'){
            assert.equal(typeof release,'function');
            const child=t.messages('D_DATA').at(-1);
            t.pairs[0].client.postMessage({kind:'D_DATA_CANCEL',operationId:child.operationId});
            await t.flush();
            release();await t.flush();
        }
        if(control==='staleNavigation'){
            assert.equal(typeof release,'function');
            const old=t.messages('D_DATA').at(-1).operationId;
            await cue(t,'yt-navigate-start');t.show(C);
            await cue(t,'yt-page-data-updated');await cue(t,'yt-navigate-finish');
            release();await t.flush();await clock(t,2500);
            assert.equal(t.messages('D_SOURCE_ADMITTED').some(packet=>packet.generation===old),false);
            assert.equal(t.h.requests.length,1);
            assert.equal(starts(t),1);
            return {main:t.h.injections.length,successorRead:0};
        }
        if(control){
            assert.equal(t.h.requests.length,1);
            assert.equal(starts(t),1);
            assert.equal(t.messages('D_SOURCE_ADMITTED').length,1);
            const original=t.messages('D_DATA')[0].operationId;
            assert.equal(t.pairs.flatMap(pair=>pair.replies).some(packet=>packet.operationId!==original&&packet.replayReady===true),false);
            if(control==='wrongTarget'){
                await clock(t,5000);await cue(t,'yt-page-data-updated');
                assert.equal(t.h.injections.length,3);
            }
            return {main:t.h.injections.length,successorRead:0};
        }
    }
    if(wait){
        assert.equal(typeof release,'function');
        t.video.readyState=1;
        await cue(t,'canplay');release();await t.flush();
        assert.equal(t.h.requests.length,1);
        assert.equal(t.messages('D_SOURCE_ADMITTED').length,1);
        assert.equal(starts(t),1);
        if(control){
            const pair=t.pairs[0],packet=pair.replies.filter(p=>p.kind==='D_RESULT').at(-1);
            if(control==='expired'){
                pair.late(packet);await t.flush();
                await clock(t,300201);
                assert.ok(diag(t,'DATA_HELD_EXPIRED'));
            }
            if(control==='port')pair.client.disconnect();
            if(control==='identity'){
                const queries=t.h.f.value(t.h.f.watch).queries,selector='#movie_player, .html5-video-player';
                const previous=queries[selector];
                queries[selector]=[{}];await cue(t,'canplay');queries[selector]=previous;
                assert.ok(diag(t,'DATA_HELD_INVALIDATED'));
            }
            if(control==='target'||control==='aba'){
                await cue(t,'yt-navigate-start');t.show(C);
                await cue(t,'yt-page-data-updated');await cue(t,'yt-navigate-finish');
                if(control==='aba'){
                    await cue(t,'yt-navigate-start');t.show(B);
                    await cue(t,'yt-page-data-updated');await cue(t,'yt-navigate-finish');
                }
                assert.ok(diag(t,'DATA_HELD_INVALIDATED'));
                target='target';
            }
            if(control==='duplicate')pair.late(packet);
        }
        t.video.readyState=4;await cue(t,'canplay');
        if(control&&control!=='duplicate'){
            await clock(t,control==='expired'?301000:1200);
            assert.equal(t.h.requests.length,1,control);
            assert.equal(starts(t),1,control);
            assert.equal(t.messages('D_SOURCE_ADMITTED').length,1,control);
            return {main:t.h.injections.length,successorRead:0};
        }
    }
    await clock(t,lag?3500:1200);
    const replies=t.pairs.flatMap(p=>p.replies).filter(p=>p.kind==='D_RESULT');
    const last=replies.at(-1),rows=accountRows(t),op=rows.at(-1);
    if(!corrected&&(kind==='lag'||kind==='waitReplay')){
        assert.equal(t.h.requests.length,1);
        assert.equal(starts(t),1);
        assert.equal(op?.state,'SPENT');
        if(kind==='lag'){
            assert.equal(last.result?.mode,'replay');
            assert.notEqual(last.replayReady,true);
            assert.equal(op.result,'DENIED');
        }else{
            assert.equal(last.replayReady,true);
            assert.equal(op.result,'READY');
        }
        await cue(t,'yt-page-data-updated');
        assert.ok(diag(t,'ATTEMPT_ALREADY_USED')||diag(t,'RECOVERY_EXHAUSTED'),kind);
        return {classification:'SOURCE_DEFECT_REPRODUCED',boundary:kind==='lag'?'WORKER_RECOVERY_REPLAY_NOT_QUALIFIED':'REPLAY_MEDIA_WAIT_NOT_HELD',
            data:rows.length,main:t.h.injections.length,read:t.h.requests.length,replayReady:last.replayReady===true,
            durable:op.result,retired:true};
    }
    assert.equal(t.h.requests.length,2);
    assert.match(t.h.requests[1].url,toReplay?/get_live_chat_replay\?/:/get_live_chat\?/);
    if(toReplay)assert.equal(last.replayReady,true);
    await answer(t,1,toReplay);
    assert.equal(starts(t),2);
    assert.equal(t.diagnostics.filter(row=>String(row[1]).endsWith('FIRST_FAULT')).length,0);
    if(wait)assert.ok(diag(t,'DATA_HELD_ADMITTED'));
    if(lag||kind==='waitReplay'){
        const sent=t.pairs[0].sent;
        const retired=t.diagnostics.findIndex(row=>row[3]==='RETIREMENT_COMPLETED');
        const successor=t.diagnostics.findLastIndex(row=>row[3]==='DATA_SENT');
        assert.ok(retired>=0&&successor>retired);
        const firstAdmitted=t.messages('D_SOURCE_ADMITTED')[0];
        const revoked=sent.findIndex(p=>p.kind==='D_SOURCE_REVOKED'&&p.generation===firstAdmitted.generation);
        const firstSuccessor=sent.findIndex(p=>p.kind==='D_DATA'&&p.targetId===B);
        assert.ok(revoked>=0&&firstSuccessor>revoked);
        assert.equal(op.result,'READY');
        await cue(t,'yt-page-data-updated');
        const expected=lag?3:2;
        assert.equal(accountRows(t).length,expected);
        assert.equal(t.h.injections.length,expected);
        if(lag){
            const child=t.messages('D_DATA').at(-1);
            t.pairs[0].client.postMessage(child);await t.flush();
            assert.equal(t.h.injections.length,3);
            const repeated={...child,operationId:'e'.repeat(32)};
            t.pairs[0].client.postMessage(repeated);await t.flush();await clock(t,3600);
            assert.equal(t.h.injections.length,3);
        }
        if(control==='duplicate'){
            t.pairs[0].late(last);await t.flush();
            assert.equal(t.messages('D_SOURCE_ADMITTED').length,2);
            assert.equal(starts(t),2);
        }
    }
    return {classification:'PASS',data:rows.length,main:t.h.injections.length,read:2,animation:2,
        replayReady:last.replayReady===true,retired:true,held:diag(t,'DATA_HELD_ADMITTED')};
}
async function seek(t,now,position){
    t.video.seeking=true;await t.tick(now,'seeking');
    t.video.seeking=false;t.video.position=position;await t.tick(now+100,'seeked');
}
function replayStatus(t,label){
    t.snap(label);
    const s=t.reports.at(-1);
    return {phase:s.phase,control:s.control,reason:s.reason,accepted:s.accepted,
        consumed:s.consumed,read:s.reads.length,reanchors:reanchors(t).length,
        animations:s.animationStarts,lastReanchor:s.lastReanchor,
        proofFault:s.reasons.some(x=>x[2]==='AUDIT_RECEIPT_UNKNOWN'),
        bodyGuard:t.diagnostics.some(row=>row[1]==='BODY_GUARD'&&row[3]==='CONTINUATION')};
}

async function replacement(shell,kind,{previous=true}={}){
    const t=await scene(shell);
    await aligned(t,{seek:previous});
    await t.tick(1000);
    assert.equal(t.h.requests.length,2);
    const body=sequential(({fresh:'fresh',consumed:'consumed',alias:'alias',ambiguous:'ambiguous',oversized:'oversized',absent:'absent',same:'duplicate'})[kind]);
    await t.h.answer(1,body);await t.flush();
    await seek(t,1200,15);await t.tick(3000,'timeupdate');
    const i=reanchors(t)[0];
    const choice=i===undefined?'NONE':JSON.parse(t.h.requests[i].init.body).continuation==='fixture-seek-0'?'PREVIOUS':'REPLACEMENT';
    if(i!==undefined)await t.answer(i,[15000,15500],{seek:false});
    const status=replayStatus(t,'after-seek');
    return {choice,...status};
}

async function rejectedReplacement(shell,kind){
    const t=await scene(shell,{editContent(packet){
        if(kind==='uncommitted'&&packet.kind==='D_ACCOUNT'&&packet.action==='SETTLE'&&
            packet.operation.endsWith(':READ:2'))return null;
        return packet;
    }});
    await aligned(t);
    await t.tick(1000);
    assert.equal(t.h.requests.length,2);
    if(kind==='stale'){
        t.video.seeking=true;
        await t.tick(1200,'seeking');
    }
    if(kind==='foreignPort'){
        const peer=t.h.api.runtime.connect({name:t.pairs[0].worker.name});
        await t.flush();
        const old=t.messages('D_ACCOUNT').findLast(p=>p.action==='BEGIN');
        peer.postMessage({...old,action:'SETTLE',delay:0});
        await t.flush();
        const reply=t.pairs.at(-1).replies.find(p=>p.kind==='D_ACCOUNT_RESULT');
        assert.ok(reply);
        assert.notEqual(reply.status,'COMMITTED');
        t.pairs[0].client.disconnect();
    }
    await t.h.answer(1,sequential('fresh'));await t.flush();
    t.snap('rejected-replacement');
    assert.equal(t.reports.at(-1).accepted,1);
    assert.equal(starts(t),1);
    assert.equal(reanchors(t).length,0);
    return {accepted:0,candidateFetch:0};
}

async function consecutive(shell,kind){
    let begin,ack;
    const t=await scene(shell,{
        editContent(packet){
            if(kind==='preFetch'&&packet.action==='BEGIN'&&packet.operation.endsWith(':READ:2'))begin=packet;
            return packet;
        },
        editWorker(packet){
            if(packet.kind==='D_ACCOUNT_RESULT'&&packet.requestId===begin?.requestId){ack=packet;return null;}
            return packet;
        }
    });
    await aligned(t);
    if(kind==='unconsumed'){
        t.video.seeking=true;await t.tick(100,'seeking');
        assert.equal(replayStatus(t,'before-latest').consumed,1);
        await t.tick(200,'seeking');
        t.video.seeking=false;t.video.position=15;await t.tick(300,'seeked');
        assert.equal(reanchors(t).length,1);
        await t.answer(reanchors(t)[0],[15000,15500]);
        return replayStatus(t,'before-consumption');
    }
    await seek(t,100,10);
    if(kind==='preFetch'){
        assert.equal(ack?.status,'COMMITTED');
        assert.equal(reanchors(t).length,0);
        await seek(t,350,15);
        t.pairs[0].late(ack);await t.flush();
        await t.tick(5000,'timeupdate');
        assert.equal(reanchors(t).length,0);
        const old=t.accountingRows().filter(r=>r.kind==='READ').at(-1);
        return {oldFetch:0,accounting:old.classification,
            ...replayStatus(t,'pre-fetch-second')};
    }
    assert.equal(reanchors(t).length,1);
    const first=reanchors(t)[0];
    if(kind==='inFlight'){
        await seek(t,350,15);
        const before=starts(t);
        await t.answer(first,[10000,10500]);
        await t.tick(5000,'timeupdate');
        return {staleAnimation:starts(t)-before,...replayStatus(t,'in-flight-second')};
    }
    await t.answer(first,[10000,10500],{seek:kind!=='noFresh'});
    if(kind==='single')return replayStatus(t,'single');
    await seek(t,350,15);
    if(t.h.requests.length>2&&reanchors(t).length===1){
        const seq=t.h.requests.findIndex((_,i)=>i>first&&!reanchors(t).includes(i));
        if(seq!==-1)await t.answer(seq,[10000,10500],{seek:false});
    }
    await t.tick(2000,'timeupdate');
    const next=reanchors(t)[1];
    if(next!==undefined)await t.answer(next,[15000,15500]);
    assert.equal(new Set(t.h.requests.map(r=>JSON.parse(r.init.body).continuation)).size,t.h.requests.length);
    return replayStatus(t,'consecutive');
}

async function alignment(shell,kind){
    const t=await scene(shell);
    await aligned(t);
    await seek(t,100,15);
    const index=reanchors(t)[0];
    assert.notEqual(index,undefined);
    const offsets={aligned:[15000,15500],before:[1000],empty:[],invalid:[15000]}[kind];
    const body=payload('alignment-fixture-next',offsets,1000);
    if(kind==='invalid')body.continuationContents.liveChatContinuation.actions=null;
    const relation=core.summarizePlayerSeekDiagnosticResponse(body,15000).responseOffsetRelation;
    await t.h.answer(index,body);await t.flush();
    return {relation,...replayStatus(t,'alignment')};
}

async function seekAccounting(shell,kind,{dropSettle=false}={}){
    let pending,ack,dropped;
    const hold={reserved:'CLAIM',begin:'BEGIN'}[kind];
    const t=await scene(shell,{
        editContent(packet){
            if(hold&&packet.action===hold&&packet.operation.endsWith(':READ:2'))pending=packet;
            if(dropSettle&&packet.action==='SETTLE'&&packet.operation.endsWith(':READ:2'))dropped=packet;
            return packet;
        },
        editWorker(packet){
            if(packet.kind==='D_ACCOUNT_RESULT'&&packet.requestId===pending?.requestId){ack=packet;return null;}
            if(packet.kind==='D_ACCOUNT_RESULT'&&packet.requestId===dropped?.requestId)return null;
            return packet;
        }
    });
    await aligned(t,{delay:kind==='noDebit'?9000:1000});
    await t.tick(1000);
    const before=starts(t);
    let now=1100;
    if(kind==='noDebit'){
        await t.answer(1,[],{seek:false});await t.tick(2000);
        assert.ok(diag(t,'WAIT_ACCOUNTING'));
        now=2100;
    }else if(hold){
        assert.equal(ack?.status,'COMMITTED');assert.equal(t.h.requests.length,1);
    }else assert.equal(t.h.requests.length,2);
    t.video.seeking=true;await t.tick(now,'seeking');
    if(hold){t.pairs[0].late(ack);await t.flush();}
    if(kind==='validBody')await t.answer(1,[0,500]);
    if(kind==='unknown'){t.h.requests[1].reject(Error('fixture transport interruption'));await t.flush();}
    assert.equal(starts(t),before);
    const settled=replayStatus(t,'old-exit');
    const accounting=kind==='noDebit'?'NO_DEBIT':t.accountingRows().filter(r=>r.kind==='READ').at(-1)?.classification;
    const active=!!activeRead(t);
    const local=t.localRead();
    const pendingAt=t.h.requests.length;
    t.video.seeking=false;t.video.position=15;await t.tick(now+100,'seeked');
    const waited=reanchors(t).length===0;
    if(kind==='noDebit'){
        await t.tick(8999,'timeupdate');
        assert.equal(reanchors(t).length,0);
    }
    await t.tick(kind==='noDebit'?9000:5000,'timeupdate');
    const r=reanchors(t).at(-1);
    if(r!==undefined)await t.answer(r,[15000,15500]);
    const status=replayStatus(t,'seek-exit');
    return {accounting,active,localRoots:local.counts.READ_ROOT,auditFinalizers:local.counts.AUDIT_FINALIZER,
        oldAuditFault:settled.proofFault,waited,extraRead:t.h.requests.length-pendingAt,...status};
}

async function run(shell,{corrected=false,liveRetirement=false}={}){
    const spa={};
    const kinds=['initial','lag','waitLive','waitReplay','unknown','archiveToLive'];
    if(!liveRetirement)kinds.push('lateValid');
    for(const kind of kinds)
        spa[kind]=await crossTarget(shell,kind,corrected);
    const seekTokens={},seekSequence={},seekAlignment={};
    for(const kind of ['fresh','consumed','alias','ambiguous','oversized','absent','same'])
        seekTokens[kind]=await replacement(shell,kind);
    for(const kind of ['single','fresh','noFresh','unconsumed','preFetch','inFlight'])
        seekSequence[kind]=await consecutive(shell,kind);
    for(const kind of ['aligned','before','empty','invalid'])
        seekAlignment[kind]=await alignment(shell,kind);
    const accounting={};
    for(const kind of ['noDebit','reserved','begin','validBody','unknown'])
        accounting[kind]=await seekAccounting(shell,kind);
    const cadence=await require('./d10-b2-r2-fixture.cjs').checkEpisodes(shell);
    for(const kind of ['fresh','absent','same'])assert.equal(seekTokens[kind].reanchors,1);
    if(corrected){
        assert.equal(seekTokens.fresh.choice,'REPLACEMENT');
        assert.equal(seekTokens.absent.choice,'PREVIOUS');
        assert.equal(seekTokens.same.choice,'PREVIOUS');
        for(const kind of ['consumed','alias','ambiguous','oversized']){
            assert.equal(seekTokens[kind].choice,'PREVIOUS',kind);
            assert.equal(seekTokens[kind].reanchors,1,kind);
            assert.equal(seekTokens[kind].animations,3,kind);
            assert.equal(seekTokens[kind].bodyGuard,false,kind);
            assert.equal(seekTokens[kind].proofFault,false,kind);
        }
    }else{
        for(const kind of ['alias','ambiguous'])assert.equal(seekTokens[kind].choice,'REPLACEMENT');
        assert.equal(seekTokens.consumed.reason,'REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE');
        assert.equal(seekTokens.oversized.bodyGuard,true);
        assert.equal(seekTokens.oversized.reanchors,0);
    }
    for(const kind of ['preFetch','inFlight','noFresh'])
        assert.equal(seekSequence[kind].reason,'REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE');
    assert.equal(seekSequence.fresh.reanchors,2);
    assert.equal(seekSequence.unconsumed.reanchors,1);
    for(const kind of ['before','empty'])assert.equal(seekAlignment[kind].reason,'REPLAY_ALIGNMENT_INVALID');
    assert.equal(seekAlignment.invalid.reason,'REPLAY_RESPONSE_INVALID');
    for(const kind of ['reserved','begin'])assert.equal(accounting[kind].accounting,'NO_EMISSION_PROVEN');
    for(const kind of ['noDebit','reserved','begin','validBody']){
        assert.equal(accounting[kind].reanchors,1);
        assert.equal(accounting[kind].active,false);
        assert.equal(accounting[kind].localRoots,0);
        assert.equal(accounting[kind].auditFinalizers,0);
    }
    assert.equal(accounting.unknown.active,true);
    assert.equal(accounting.unknown.extraRead,0);
    const classify=(entries,labels)=>{
        for(const [key,[classification,boundary]] of Object.entries(labels))
            Object.assign(entries[key],{classification,boundary});
    };
    classify(seekTokens,{
        fresh:['PASS','REPLACEMENT_USED'],absent:['PASS','OLD_AUTHORITY_PRESERVED'],same:['PASS','SAME_TOKEN_USED_ONCE'],
        consumed:['SOURCE_DEFECT_REPRODUCED','AUTHORITY_REPLACEMENT_DROPS_OLD'],
        alias:['SOURCE_DEFECT_REPRODUCED','ALIAS_REPLACES_AUTHORITY'],ambiguous:['SOURCE_DEFECT_REPRODUCED','FIRST_SEEK_ENTRY_REPLACES_AUTHORITY'],
        oversized:['SOURCE_DEFECT_REPRODUCED','BODY_GUARD_CONTINUATION']
    });
    if(corrected)for(const kind of ['consumed','alias','ambiguous','oversized'])
        Object.assign(seekTokens[kind],{classification:'PASS',boundary:'OLD_AUTHORITY_PRESERVED'});
    classify(seekSequence,{
        single:['PASS','REANCHOR_SUCCEEDED'],fresh:['PASS','FRESH_AUTHORITY_RECOVERY'],unconsumed:['PASS','LATEST_SEEK_BEFORE_CONSUMPTION'],
        noFresh:['CONTINUITY_LIMIT','REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE'],
        preFetch:['CONTINUITY_LIMIT','REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE'],inFlight:['CONTINUITY_LIMIT','REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE']
    });
    classify(seekAlignment,{
        aligned:['PASS','REANCHOR_SUCCEEDED'],before:['EXPECTED_POLICY_DENIAL','REPLAY_ALIGNMENT_INVALID'],
        empty:['CONTINUITY_LIMIT','REPLAY_ALIGNMENT_INVALID'],invalid:['EXPECTED_POLICY_DENIAL','REPLAY_RESPONSE_INVALID']
    });
    classify(accounting,{
        noDebit:['PASS','FINITE_NO_DEBIT'],reserved:['PASS','NO_EMISSION_PROVEN'],
        begin:['PASS','NO_EMISSION_PROVEN'],validBody:['PASS','DISCARDED_SETTLEMENT_COMMITTED'],
        unknown:['GENUINE_UNKNOWN','SHARED_ACTIVE_RESERVATION']
    });
    let controls;
    if(corrected){
        const noPrevious=await replacement(shell,'alias',{previous:false});
        assert.equal(noPrevious.reason,'REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE');
        assert.equal(noPrevious.reanchors,0);
        const seek={};
        for(const name of ['stale','uncommitted','foreignPort'])
            seek[name]=await rejectedReplacement(shell,name);
        const recovery={};
        for(const name of ['foreignParent','nonRevoked','wrongTarget','generic','cancelled','missingReady','foreignPort','replacementWorker'])
            recovery[name]=await crossTarget(shell,'lag',true,name);
        recovery.live=await crossTarget(shell,'lagLive',true);
        const held={};
        for(const name of ['expired','target','aba','identity','port','duplicate','invalidTiming','missingReady'])
            held[name]=await crossTarget(shell,'waitReplay',true,name);
        controls={noPrevious,seek,recovery,held};
    }
    return {spa,seekTokens,seekSequence,seekAlignment,accounting,controls,
        cadence:{fetchCount:cadence.fetchTimes.length,episodeCount:cadence.episodeCount,animation:cadence.animationStarts}};
}
module.exports={run,crossTarget,replacement,alignment,seekAccounting,consecutive};
