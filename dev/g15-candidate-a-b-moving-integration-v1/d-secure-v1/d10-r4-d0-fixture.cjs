'use strict';

const assert = require('node:assert/strict');
const {scene,interruption} = require('./d10-b0-fixture.cjs');

function instrument(content,{predicates=true}={}) {
    let code=content;
    const patch=(before,after)=>{
        assert.equal(code.split(before).length,2,before);
        code=code.replace(before,()=>after);
    };
    if(predicates){
        // Record outcomes as the real checks evaluate them. Do not re-query the
        // DOM, resample Navigation, or resolve any receipt a second time.
        patch("if(snapshot){snapshot.readiness=ad?'AD_WAIT':!ready?'MEDIA_NOT_READY':'MEDIA_READY';snapshot.nativeEnded=ended;}",
            "if(snapshot){snapshot.readiness=ad?'AD_WAIT':!ready?'MEDIA_NOT_READY':'MEDIA_READY';snapshot.nativeEnded=ended;\n"+
            "    globalThis.r4Record('SOURCE',snapshot.readiness);}");
        patch("if(count!==1){reason=top?", "if(count!==1){globalThis.r4Record('CANDIDATE_'+(top?'WATCH':isVideo?'VIDEO':'PLAYER'),count===0?'ZERO':'MULTIPLE');reason=top?");
        patch("}catch{return {state:'UNKNOWN',reason};}",
            "}catch{globalThis.r4Record('SOURCE_UNKNOWN',reason);return {state:'UNKNOWN',reason};}");
        patch("if(v?.mode==='replay'&&!replayCurrent(v))return false;",
            "if(v?.mode==='replay'&&!globalThis.r4Result('ASSOCIATION',replayCurrent(v)))return false;");
        patch("return ['READY','WAIT'].includes(s.state)&&['document','watch','player','video','targetId'].every(k=>s.value[k]===v[k]);}",
            "return globalThis.r4Result('CURRENT', ['READY','WAIT'].includes(s.state))&&"+
            "['document','watch','player','video','targetId'].every(k=>globalThis.r4Result('REFERENCE_'+k,s.value[k]===v[k]));}");
        patch("if(active&&!sameTargetTransition&&activeNavigation===navigationState&&authority.current(active)){",
            "if(active&&!globalThis.r4Result('MODE_TRANSITION',Boolean(sameTargetTransition))&&"+
            "globalThis.r4Result('NAVIGATION',activeNavigation===navigationState)&&"+
            "globalThis.r4Result('RECONCILER_CURRENT',authority.current(active))){");
        patch("scope?.channel()===data.channel&&scope.current();",
            "globalThis.r4Result('RECEIPT_PORT',scope?.channel()===data.channel)&&globalThis.r4Result('RECEIPT_NAVIGATION',scope.current());");
        patch("return !v.revoked&&data?.replayReady===true&&data.used===true&&data.channel?.closed===false&&",
            "return globalThis.r4Result('RECEIPT_NOT_REVOKED',!v.revoked)&&"+
            "globalThis.r4Result('RECEIPT_READY',data?.replayReady===true)&&globalThis.r4Result('RECEIPT_USED',data.used===true)&&"+
            "globalThis.r4Result('RECEIPT_PORT_OPEN',data.channel?.closed===false)&&");
        patch("if(active){coordinator=retirement(active);",
            "if(active){globalThis.r4Record('RETIREMENT_START','ACTIVE_FENCE_FAILED');coordinator=retirement(active);");
        patch("const exit=coordinator.evaluate();receipt=exit.receipt;",
            "const exit=coordinator.evaluate();receipt=exit.receipt;globalThis.r4Record('FULL_L1',receipt?'RECEIPT':exit.reason);");
        patch("if(candidateAttempt.finished){",
            "if(candidateAttempt.finished){globalThis.r4Record('ATTEMPT',candidateAttempt.stage);");
        patch("        if (phase === 'TERMINAL') return false;\n        if(['CURRENTNESS_INVALID','CANCELLED','READ_INVALIDATED'].includes(code))",
            "        if (phase === 'TERMINAL') return false;\n        globalThis.r4Record('OWNER_TERMINAL', code);\n        if(['CURRENTNESS_INVALID','CANCELLED','READ_INVALIDATED'].includes(code))");
        patch("try { f = readFacts(); } catch { terminal('CURRENTNESS_INVALID'); return null; }",
            "try { f = readFacts(); } catch { globalThis.r4Record('OWNER_FACTS','READ_FACTS_THROW'); terminal('CURRENTNESS_INVALID'); return null; }");
        patch("function retire(c){const v=candidates.get(c);if(v){v.live=false;revokeAdmission(c);}}",
            "function retire(c){const v=candidates.get(c);if(v){globalThis.r4Record('CANDIDATE_LIVE_CLEARED','FENCED');v.live=false;revokeAdmission(c);}}");
        patch("report('GENERATION','PASS','RETIREMENT_COMPLETED',active);", "globalThis.r4Record('RETIREMENT_COMPLETE','AFTER_LOCAL_TRANSPORT');report('GENERATION','PASS','RETIREMENT_COMPLETED',active);");
    }
    patch("onBatch(messages, scope, handle, pendingOwner, productLease) {\n            if (handle",
        "onBatch(messages, scope, handle, pendingOwner, productLease) {\n            globalThis.r4Batch(messages);\n            if (handle");
    return code;
}



function witness(shell) {
    const rows=new Map(), terminals=[], effects=[];
    let boundary='INITIAL', minimum=0, stale=0, suppressed=false;
    const record=(kind,result)=>{
        const row={boundary,kind,result};
        if(kind==='OWNER_TERMINAL')terminals.push(row);
        const key=JSON.stringify(row);
        if(rows.size<1500&&!rows.has(key))rows.set(key,row);
    };
    const wrapped=options=>shell({...options,configure(env){
        options.configure?.(env);
        const {realm}=env,create=realm.document.createElement;
        realm.document.createElement=function(...args){
            const node=Reflect.apply(create,this,args), animate=node.animate;
            if(typeof animate==='function')node.animate=function(...parameters){
                const animation=Reflect.apply(animate,this,parameters);
                if(node.className!=='liveflow-danmaku')return animation;
                const duration=Number(parameters[1]?.duration??parameters[1]);
                assert.ok(Number.isFinite(duration)&&duration>0,'expected fixture animation duration');
                const elapsedAt=realm.performance.now()+duration;
                const {promise,resolve,reject}=Promise.withResolvers();
                const cancel=animation.cancel;
                animation.finished.catch(()=>{});
                Object.defineProperty(animation,'finished',{value:promise});
                const effect={clock:realm.performance,elapsedAt,resolve,done:false};
                animation.cancel=function(...options){
                    effect.done=true;
                    try{return Reflect.apply(cancel,this,options);}
                    finally {reject(Error('fixture native cancellation'));}
                };
                effects.push(effect);
                return animation;
            };
            return node;
        };
        env.realm.r4Record=record;
        env.realm.r4Result=(kind,value)=>{record(kind,value);return value;};
        env.realm.r4Batch=messages=>{
            if(suppressed||messages.some(message=>{
                const index=/^fixture-next-(\d+)-/.exec(message.id)?.[1];
                return index===undefined||Number(index)<minimum;
            }))stale++;
        };
    }});
    return {wrapped,rows,terminals,settleElapsed(){
        for(const effect of effects)if(!effect.done&&effect.clock.now()>=effect.elapsedAt){
            effect.done=true;effect.resolve();
        }
    },mark(label){boundary=label;},block(){suppressed=true;},
        allow(index){suppressed=false;minimum=index;},stale:()=>stale};
}

function counts(t) {
    return {data:t.h.injections.length,reads:t.h.requests.length,
        animations:t.launches.filter(name=>name==='liveflow-danmaku').length};
}
function report(t,w,steps) {
    const health=t.diagnostics.filter(([,stage])=>stage.endsWith('_FIRST_FAULT')).map(([,stage,,why])=>[stage,why]);
    const readRows=t.accountingRows().filter(row=>row.kind==='READ').map(({stage,classification})=>[stage,classification]);
    const dataRows=[...t.db.rows.values()].filter(row=>row.kind==='DATA').map(({state,result})=>[state,result]);
    const spent=t.diagnostics.some(row=>row[3]==='ATTEMPT_ALREADY_USED');
    const revokes=t.messages('D_SOURCE_REVOKED').length;
    const relevantReasons=new Set(['AD_WAIT','MEDIA_NOT_READY','RETIREMENT_COMPLETED','WAIT_MEDIA','MEDIA_READY','ATTEMPT_ALREADY_USED']);
    const logChain=t.diagnostics.filter(row=>!row[1].startsWith('R4_H1_')&&relevantReasons.has(row[3])).map(row=>row[3]);
    const relevant=new Set(['SOURCE','SOURCE_UNKNOWN','CURRENT','ASSOCIATION','NAVIGATION','RECONCILER_CURRENT',
        'REFERENCE_document','REFERENCE_watch','REFERENCE_player','REFERENCE_video','REFERENCE_targetId',
        'RECEIPT_PORT','RECEIPT_PORT_OPEN','RECEIPT_NAVIGATION','RECEIPT_NOT_REVOKED','RECEIPT_READY','RECEIPT_USED',
        'OWNER_FACTS','OWNER_TERMINAL','RETIREMENT_START','RETIREMENT_COMPLETE','CANDIDATE_LIVE_CLEARED',
        'CANDIDATE_WATCH','CANDIDATE_PLAYER','CANDIDATE_VIDEO','FULL_L1','ATTEMPT']);
    const observations=[...w.rows.values()].filter(row=>relevant.has(row.kind)).
        map(({boundary,kind,result})=>[boundary,kind,result]);
    const firstInvalid=observations.find(([,kind,result])=>kind==='SOURCE_UNKNOWN'||kind==='OWNER_FACTS'||
        result===false&&/^(CURRENT|REFERENCE_|ASSOCIATION|NAVIGATION|RECEIPT_|RECONCILER_CURRENT)/.test(kind));
    return {steps,counts:counts(t),health,readRows,dataRows,logChain,revokes,ports:t.pairs.length,spent,publications:t.publications.length,
        nativeReads:t.h.f.counts(),
        stale:w.stale(),retirement:t.diagnostics.some(row=>row[3]==='RETIREMENT_COMPLETED'),
        firstInvalid:firstInvalid??null,firstTerminal:w.terminals[0]??null,observations};
}

async function playback(shell,{durations,gap=false,pause=false,variation,navigation=false}={}) {
    const w=witness(shell),t=await scene(w.wrapped);
    const steps=[];
    let time=0;
    await t.answer(0,[0,500,3000]);
    assert.deepEqual(counts(t),{data:1,reads:1,animations:1});
    const record=label=>{
        t.snap(label);
        const {phase,reason,control,accepted,scopeFault,consumed}=t.reports.at(-1);
        steps.push({label,phase,reason,control,accepted,scopeFault,consumed,inFlight:t.localRead().inFlight,...counts(t)});
    };
    record('INITIAL_MOVING');
    for(const [i,duration] of durations.entries()){
        const tag='EPISODE_'+(i+1);
        const next=t.h.requests.length;
        const before=counts(t);
        assert.equal(t.localRead().inFlight,false,'expected a settled predecessor');
        time+=90;
        w.block();
        w.mark(tag+'_ENTER');
        if(pause)t.video.paused=true;else t.ad(true);
        await t.tick(time,pause?'pause':'yt-page-data-updated');
        record(tag+'_ENTER');
        if(duration===120000){
            for (const elapsed of [14999,15001]){
                w.mark(tag+'_HELD_'+elapsed);
                await t.tick(time+elapsed);
                record(tag+'_HELD_'+elapsed);
            }
        }
        await t.tick(time+duration-1);
        w.settleElapsed();
        await t.flush();
        time+=duration;
        if(gap){
            w.mark(tag+'_NOT_READY');
            t.video.readyState=1;
            t.ad(false);
            await t.tick(time,'yt-page-data-updated');
            record(tag+'_NOT_READY');
            if(variation)await variation(t,w,time+10);
            assert.equal(counts(t).reads,before.reads,'blocked media acquired a READ');
            t.video.readyState=4;
            time+=50;
        }
        if(pause)t.video.paused=false;else t.ad(false);
        w.mark(tag+'_READY');
        w.allow(next);
        await t.tick(time,pause?'playing':'canplay');
        for(const delta of [150,1200]){
            if(t.h.requests[next])break;
            await t.tick(time+delta,'canplay');
        }
        time+=1200;
        if(!t.h.requests[next]){
            record(tag+'_NO_READ');
            break;
        }
        const read=t.h.requests[next];
        const reanchor=Object.hasOwn(JSON.parse(read.init.body),'currentPlayerState');
        assert.equal(reanchor,!pause&&!navigation,'expected existing Replay progression mode');
        const start=t.video.position*1000;
        await t.answer(next,[start,start+500,start+3000]);
        for(let index=next+1;index<t.h.requests.length;index++)
            await t.answer(index,[start,start+500,start+3000]);
        if(counts(t).animations===before.animations){
            await t.tick(time+1300,'timeupdate');
            time+=1300;
        }
        record(tag+(counts(t).animations>before.animations?'_MOVING':'_NO_NEW_ANIMATION'));
        if(counts(t).animations===before.animations)break;
    }
    const result=report(t,w,steps);
    assert.equal(result.stale,0);
    assert.equal(result.publications,0);
    assert.equal(result.counts.data,navigation?2:1,'DATA must follow the existing Navigation/attempt fence');
    return result;
}

const gaps={
    watch:{node:t=>t.h.f.document,selector:'ytd-watch-flexy',selected:()=>[]},
    player:{node:t=>t.h.f.watch,selector:'#movie_player, .html5-video-player',selected:()=>[]},
    video:{node:t=>t.h.r.player,selector:'video.html5-main-video, video',selected:()=>[]},
    multiple:{node:t=>t.h.f.watch,selector:'#movie_player, .html5-video-player',
        selected:(t,original)=>[...original,new t.realm.Element({document:t.h.f.document})]},
    replacement:{node:t=>t.h.r.player,selector:'video.html5-main-video, video',selected(t){
        const video=new t.realm.HTMLMediaElement({...t.video});
        const parent=t.h.f.value(t.h.r.player);
        parent.children=[...parent.children,video];
        return [video];
    }}
};

function queryProbe(shell,kind,probe){
    return playback(shell,{durations:[2000],gap:true,async variation(t,w,time){
        const parent=t.h.f.value(probe.node(t)), original=parent.queries[probe.selector];
        const children=parent.children;
        assert.equal(original.length,1);
        parent.queries[probe.selector]=probe.selected(t,original);
        w.mark(kind.toUpperCase()+'_PROBE');
        await t.tick(time,'canplay');
        parent.queries[probe.selector]=original;
        parent.children=children;
        w.mark(kind.toUpperCase()+'_SAME_REFS_RESTORED');
        await t.tick(time+10,'canplay');
    }});
}

async function run(built,adapter,{predicates=true,watchOnly=false}={}) {
    const shell=adapter.exports({...built,contentCode:instrument(built.contentCode,{predicates})});
    if(watchOnly)return queryProbe(shell,'watch',gaps.watch);
    const results={
        short:await playback(shell,{durations:[2000]}),
        long:await playback(shell,{durations:[120000]}),
        repeated:await playback(shell,{durations:Array(6).fill(20000)}),
        longPause:await playback(shell,{durations:[120000],pause:true}),
        readiness:await playback(shell,{durations:[2000],gap:true})
    };
    if(!Object.values(results).some(row=>row.retirement&&row.spent)){
        const boundary={};
        for(const [kind,probe] of Object.entries(gaps)){
            boundary[kind]=await queryProbe(shell,kind,probe);
        }
        boundary.port=await playback(shell,{durations:[2000],gap:true,async variation(t,w,time){
            w.mark('PORT_DISCONNECT');
            t.pairs[0].client.disconnect();
            await t.tick(time,'canplay');
        }});
        boundary.navigation=await playback(shell,{durations:[2000],gap:true,navigation:true,async variation(t,w,time){
            w.mark('NAVIGATION_CHANGED');
            t.go();
            await t.tick(time,'yt-page-data-updated');
        }});
        results.currentness=boundary;
    }
    const existing=await interruption(adapter.exports(built),'ad','dispatched',true,false,true);
    results.dispatchedControl=existing;
    results.dispatchedDeadline=await dispatchedDeadline(shell);
    if(predicates)assertDiscrimination(results);
    return results;
}

async function dispatchedDeadline(shell) {
    const w=witness(shell),t=await scene(w.wrapped);
    await t.answer(0,[0,500,3000]);
    assert.equal(counts(t).animations,1);
    await t.tick(1000);
    if(t.h.requests.length===1)await t.tick(2000);
    assert.equal(t.h.requests.length,2);
    const at=t.realm.performance.now(), request=t.h.requests[1];
    assert.ok(t.localRead().inFlight);
    w.mark('DISPATCHED_AD_ENTER');w.block();
    t.ad(true);await t.tick(at+20,'yt-page-data-updated');
    const read=()=>t.accountingRows().filter(row=>row.kind==='READ').map(({stage,classification})=>[stage,classification]);
    const steps=[];
    for (const [label,offset] of [['BEFORE_DEADLINE',14999],['AFTER_DEADLINE',15001]]){
        w.mark(label);
        await t.tick(at+offset);
        t.snap(label);
        const {phase,reason}=t.reports.at(-1);
        steps.push({label,phase,reason,aborted:request.init.signal.aborted,read:read()});
    }
    await t.answer(1,[0,500]);
    t.ad(false);
    w.mark('AD_EXIT_READY');
    await t.tick(at+120000,'canplay');
    t.snap('AD_EXIT_READY');
    steps.push({label:'AD_EXIT_READY',phase:t.reports.at(-1).phase,reason:t.reports.at(-1).reason,
        aborted:request.init.signal.aborted,read:read()});
    const outcome=report(t,w,steps);
    assert.equal(outcome.stale,0);
    assert.equal(outcome.publications,0);
    assert.equal(outcome.counts.data,1);
    assert.equal(outcome.counts.reads,2);
    return outcome;
}

function assertDiscrimination(results) {
    for(const [name,episodes] of Object.entries({short:1,long:1,repeated:6,longPause:1,readiness:1})){
        const row=results[name];
        assert.equal(row.steps.filter(step=>step.label.endsWith('_MOVING')&&step.label!=='INITIAL_MOVING').length,episodes,name);
        assert.ok(row.steps.every(step=>!step.scopeFault),name);
        assert.equal(row.firstTerminal,null,name);
        assert.equal(row.revokes,0,name);
        assert.equal(row.spent,false,name);
        assert.deepEqual(row.health,[],name);
    }
    for(const [name,kind,reason] of [
        ['watch','SOURCE_UNKNOWN','WATCH_NOT_UNIQUE'], ['player','SOURCE_UNKNOWN','PLAYER_NOT_UNIQUE'],
        ['video','SOURCE_UNKNOWN','VIDEO_NOT_UNIQUE'], ['multiple','SOURCE_UNKNOWN','PLAYER_NOT_UNIQUE'],
        ['replacement','REFERENCE_video',false], ['port','RECEIPT_PORT_OPEN',false]
    ]){
        const row=results.currentness[name];
        assert.deepEqual(row.firstInvalid.slice(1),[kind,reason],name);
        assert.equal(row.firstTerminal.result,'CURRENTNESS_INVALID',name);
        assert.equal(row.retirement,true,name);
        assert.equal(row.spent,true,name);
        assert.deepEqual(row.counts,{data:1,reads:1,animations:1},name);
        assert.deepEqual(row.dataRows,[['SPENT','READY']],name);
        assert.equal(row.logChain.at(-1),'ATTEMPT_ALREADY_USED',name);
        assert.deepEqual(row.health,[],name);
        const evaluated=row.observations.findIndex(([,stage,outcome])=>stage==='FULL_L1'&&outcome==='RECEIPT');
        const completed=row.observations.findIndex(([,stage])=>stage==='RETIREMENT_COMPLETE');
        const attempt=row.observations.findIndex(([,stage])=>stage==='ATTEMPT');
        assert.ok(evaluated>=0&&completed>evaluated&&attempt>completed,name);
    }
    for(const [name,kind,count] of [['watch','WATCH','ZERO'],['player','PLAYER','ZERO'],['video','VIDEO','ZERO'],
        ['multiple','PLAYER','MULTIPLE']]){
        assert.ok(results.currentness[name].observations.some(([,stage,value])=>
            stage==='CANDIDATE_'+kind&&value===count),name);
    }
    const navigation=results.currentness.navigation;
    assert.deepEqual(navigation.firstInvalid.slice(1),['RECEIPT_NAVIGATION',false]);
    assert.equal(navigation.retirement,true);
    assert.equal(navigation.spent,false);
    assert.deepEqual(navigation.counts,{data:2,reads:2,animations:2});
    const deadline=results.dispatchedDeadline;
    assert.equal(deadline.steps[0].aborted,false);
    assert.equal(deadline.steps[1].aborted,true);
    assert.equal(deadline.firstTerminal.result,'REPLAY_TIMEOUT');
    assert.deepEqual(deadline.readRows.at(-1),['UNKNOWN','EMISSION_UNKNOWN']);
    assert.equal(deadline.retirement,false);
    assert.equal(deadline.spent,false);
    assert.ok(deadline.observations.some(([,stage,value])=>stage==='FULL_L1'&&value==='READ_ACCOUNTING_UNKNOWN'));
}

module.exports={instrument,run,witness};
