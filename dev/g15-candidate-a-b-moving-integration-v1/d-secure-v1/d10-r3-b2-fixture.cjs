'use strict';

const assert = require('node:assert/strict');
const {runInContext} = require('node:vm');
const {scene,interruption} = require('./d10-b0-fixture.cjs');
const {setup,stableReplay,LIVE} = require('./d10-a1-test.cjs');
const {crossTarget} = require('./d10-r-discrimination-fixture.cjs');
const {positive:modeTransition} = require('./d10-c2-c3-fixture.cjs');
const {deniedSettlement} = require('./d9r-renderer-test.cjs');
const {observeConsumer,observeLegacy,discriminate} = require('./d10-r3-ab-fixture.cjs');

function instrument(code,{controls=false}={}) {
    const patch = (before, after) => {
        assert.equal(code.split(before).length,2,before);
        code = code.replace(before,()=>after);
    };
    code = observeConsumer(code);
    patch('    function observe(event) {',
        "    function observe(event) {\n        if (event.type === 'PENDING_OWNER_REMOVED') globalThis.b2Removal?.(event.count, event.reason, collectorFault, new Error().stack);");
    patch("        record.proof = proof;",
        "        record.proof = proof;\n        globalThis.b2Terminal?.(proof, operation.result.status, operation.result.count);");
    const receiver = /onBatch\(messages, scope, handle, pendingOwner, productLease(?:, h2bReport)?\) \{/g;
    assert.equal([...code.matchAll(receiver)].length,1);
    code = code.replace(receiver, match=>match+
        '\n            globalThis.b2Handoff?.(messages.map(message=>message.id), scope, handle != null, productLease != null);');
    const registered = [
        ['if (handle && contentHandoff.registerBatch(handle)) contentHandoff.processRegisteredBatch(handle, productLease);',
            'if (handle && contentHandoff.registerBatch(handle)) { globalThis.b2Registered?.(); contentHandoff.processRegisteredBatch(handle, productLease); }'],
        ['if (registered) contentHandoff.processRegisteredBatch(handle, productLease);',
            'if (registered) { globalThis.b2Registered?.(); contentHandoff.processRegisteredBatch(handle, productLease); }']
    ].filter(([before])=>code.includes(before));
    assert.equal(registered.length,1);
    patch(...registered[0]);
    if (controls) {
        patch('    function observe(event) {', '    function observe(event) {\n'+
            '        if (event.type === "PENDING_OWNER_REMOVED") event = globalThis.b2EditRemoval?.(event, observe) ?? event;');
        patch('        try { result = runtime.removePendingOwner(record.binding); }',
            '        try { result = globalThis.b2Remove(() => runtime.removePendingOwner(record.binding)); }');
        patch('        return result;\n    }\n    function connectLifetime',
            '        globalThis.b2PresentationProof?.(operation.removalProof, record.removalReady, record.proof);\n'+
            '        return result;\n    }\n    function connectLifetime');
        patch('    return Object.freeze({\n        connect(binding, browserRoute)',
            '    globalThis.b2Scope?.(view, observe);\n    return Object.freeze({\n        connect(binding, browserRoute)');
        patch('globalThis.b2Handoff?.(messages.map(message=>message.id), scope, handle != null, productLease != null);',
            'globalThis.b2Binding?.(scope, productLease);');
    }
    return code;
}

async function pauseBeforeSeek(shell,{corrected=false,geometry=false}={}) {
    const removal=[], terminal=[], handoff=[], consumption=[], active=[];
    let registered=0;
    const t = await scene(shell,{configure(_h,realm) {
        runInContext('Error.stackTraceLimit = 40',realm);
        realm.b2Removal=(count,reason,fault,stack)=>removal.push({count,reason,fault,
            presentation:stack.includes('drainPresentationClears'),
            pause:stack.includes('handleReplayMediaContextChange')});
        realm.b2Terminal=(proof,status,count)=>terminal.push({proof,status,count});
        realm.b2Registered=()=>{registered++;};
        realm.b2Handoff=(ids,scope,handle,lease)=>handoff.push({ids:Array.from(ids),scope,handle,lease});
        realm.r3ObserveConsumption=(_proof,accepted,disposition)=>consumption.push([accepted,disposition]);
        const create=realm.document.createElement;
        realm.document.createElement=function(...args) {
            const node=Reflect.apply(create,this,args);
            const animate=node.animate;
            if (typeof animate==='function') node.animate=function(...parameters) {
                const animation=Reflect.apply(animate,this,parameters);
                active.push(node);
                return animation;
            };
            return node;
        };
    }});
    const animations=()=>t.launches.filter(name=>name==='liveflow-danmaku').length;
    const messages=()=>t.diagnostics.filter(([,stage])=>stage.endsWith('_FIRST_FAULT')).map(([,stage,,why])=>[stage,why]);
    await t.answer(0,[...Array(24).fill(0),500,90000]);
    t.snap('initial');
    assert.ok(t.reports.at(-1).pending>0);
    assert.ok(animations()>0&&active.some(node=>node.isConnected));
    assert.equal(removal.length,0);
    if (geometry) {
        const rect=t.realm.Element.prototype.getBoundingClientRect;
        t.realm.Element.prototype.getBoundingClientRect=function(){
            const value=Reflect.apply(rect,this,[]);
            return this===t.h.r.player?{...value,width:value.width-16}:value;
        };
        t.emit('resize');
        await t.flush();
    } else {
        t.video.paused=true;
        await t.tick(90,'pause');
    }
    t.snap('after-clear');
    assert.ok(removal.some(row=>row.presentation&&row.count>0&&row.reason==='FAIL_CLOSED'),JSON.stringify({removal,snap:t.reports.at(-1)}));
    assert.ok(geometry||removal.some(row=>row.presentation&&row.pause));
    assert.equal(terminal.length,0);
    assert.equal(t.reports.at(-1).scopeFault,!corrected);
    assert.equal(active.some(node=>node.isConnected),false,'the old animation actually detached');
    assert.equal(t.h.requests.length,1);
    if (geometry) return {removal,phase:t.reports.at(-1).phase,faults:messages()};
    const positions=corrected?[15,27,5]:[15];
    let time=100, priorSeek=-1;
    const moving=[];
    for (const position of positions) {
        t.video.seeking=true;
        await t.tick(time,'seeking');
        t.video.position=position;
        t.video.paused=false;
        t.video.seeking=false;
        await t.tick(time+100,'seeked');
        const pendingSeek=()=>t.h.requests.findIndex((row,index)=>index>priorSeek&&Object.hasOwn(JSON.parse(row.init.body),'currentPlayerState'));
        if(pendingSeek()<0)await t.tick(time+1100,'timeupdate');
        const request=pendingSeek();
        assert.ok(request>=0,JSON.stringify({position,history:t.reports,diagnostics:t.diagnostics.slice(-18)}));
        const before=animations(), batches=handoff.length, priorRegistrations=registered;
        await t.answer(request,[position*1000,position*1000+500,90000]);
        t.snap('after-seek');
        const newBatch=handoff.slice(batches);
        assert.ok(newBatch.length>0,JSON.stringify(t.reports.at(-1)));
        assert.ok(newBatch.every(row=>row.lease&&row.handle===corrected));
        assert.equal(registered-priorRegistrations,corrected?newBatch.length:0);
        assert.ok(newBatch.every(row=>row.ids.every(id=>id.startsWith('fixture-next-'+request+'-'))),'old timeline publication');
        if (corrected) {
            assert.notEqual(newBatch[0].scope,handoff[batches-1].scope);
            assert.ok(animations()>before);
            if (position!==positions.at(-1)) {
                const ordinary=t.h.requests.findIndex((row,index)=>index>request&&!Object.hasOwn(JSON.parse(row.init.body),'currentPlayerState'));
                if(ordinary>=0)await t.answer(ordinary,[90000]);
                t.video.paused=true;
                await t.tick(time+1150,'pause');
            }
        }
        moving.push({position,animations:animations()-before});
        priorSeek=request;
        time+=1500;
    }
    assert.equal(t.h.injections.length,1);
    assert.equal(t.messages('D_SOURCE_ADMITTED').length,1);
    assert.equal(t.publications.length,0);
    if (corrected) {
        assert.deepEqual(messages(),[]);
        assert.ok(terminal.some(row=>row.proof==='EMPTY_VERIFIED'&&row.count===0));
        assert.ok(terminal.every(row=>['VERIFIED','EMPTY_VERIFIED'].includes(row.proof)));
        assert.ok(consumption.length>0&&consumption.every(([accepted])=>accepted));
        assert.ok(t.h.requests.length>3,'expected downstream READ progression');
    }
    return {faults:messages(),removal,terminal,moving,reads:t.h.requests.length,
        beforeSeekFault:t.reports[1].scopeFault, consumed:consumption.length,
        consumptionRejected:consumption.filter(([ok])=>!ok).length};
}

async function scopeControls(shell) {
    const controls={};
    for (const scenario of ['valid','wrong-owner','unassociated','invalid-count','duplicate','mismatched-result',
        'throw','failed','supersession','mutation']) {
        let view, observer, handle, lease, physical=0, duplicated=false, faultEvent;
        const receipts=[];
        const t=await scene(shell,{configure(_h,realm){
            realm.b2Scope=(v,observe)=>{view=v;observer=observe;};
            realm.b2Binding=(scope,productLease)=>{handle=scope;lease=productLease;};
            realm.b2PresentationProof=(...row)=>receipts.push(row);
            realm.b2EditRemoval=(event,observe)=>{
                faultEvent=event;
                if (scenario==='wrong-owner') return {...event,pendingOwner:null};
                if (scenario==='invalid-count') return {...event,count:-1};
                if (scenario==='duplicate'&&!duplicated) { duplicated=true; observe(event); }
                return event;
            };
            realm.b2Remove=remove=>{
                physical++;
                if (scenario==='throw') throw Error('fixture-removal-throw');
                if (scenario==='failed') return {status:'FAILED',count:0};
                const result=remove();
                return scenario==='mismatched-result'?{...result,count:result.count+1}:result;
            };
        }});
        await t.answer(0,[...Array(24).fill(0),90000]);
        assert.ok(view&&handle&&lease);
        let result;
        const cleanup=()=>view.withPresentationCleanup(lease,()=>{
            if (scenario==='supersession') {
                assert.equal(view.requestTerminal(handle).status,'DEFERRED');
                assert.equal(physical,0);
            }
        });
        if (scenario==='throw') {
            assert.throws(cleanup,/fixture-removal-throw/);
            result=cleanup();
        } else if (scenario==='mutation') {
            view.withProductReceiver(lease,()=>{
                assert.equal(cleanup().status,'DEFERRED');
                assert.equal(physical,0);
            });
            result=view.presentationCleanupStatus(lease);
        } else result=cleanup();
        if (scenario==='unassociated') observer(faultEvent);
        if (scenario==='failed') assert.equal(cleanup().status,'FAILED');
        if (scenario==='supersession') {
            assert.equal(physical,0);
            assert.equal(result.status,'SUPERSEDED_BY_TERMINAL');
            assert.equal(view.status().scopes[0].pendingProof,'VERIFIED');
        } else {
            assert.equal(physical,1);
            assert.equal(view.status().scopes[0].terminal,false);
            assert.equal(view.status().scopes[0].pendingProof,'UNKNOWN');
        }
        if (['valid','unassociated','mutation'].includes(scenario)) {
            assert.deepEqual(receipts,[['VERIFIED',false,'UNKNOWN']]);
        }
        if (['wrong-owner','invalid-count','duplicate','mismatched-result'].includes(scenario)) {
            assert.deepEqual(receipts,[['INCOMPLETE',false,'UNKNOWN']]);
        }
        const fault=['wrong-owner','unassociated','invalid-count','duplicate','mismatched-result'].includes(scenario);
        assert.equal(view.status().collectorFault,fault);
        if (fault) {
            assert.equal(view.lease(handle),null);
            assert.equal(view.productLease(handle),lease);
        }
        assert.equal(result.status,['failed','throw'].includes(scenario)?'FAILED':
            scenario==='supersession'?'SUPERSEDED_BY_TERMINAL':'APPLIED');
        controls[scenario]={physical,result:result.status,collectorFault:fault,proof:receipts[0]?.[0]??null};
    }
    return controls;
}

async function conditionalDrain(built, adapter) {
    let code=observeLegacy(built.contentCode,{forceMissing:true});
    const audit="if (!retirement.consume('audit', proof)) throw Error('RETIREMENT_AUDIT');";
    const drain='            registry.drain(entry);';
    for (const anchor of [audit,drain]) assert.equal(code.split(anchor).length,2);
    code=code.replace(audit,audit+'\n        globalThis.b2DrainAudit?.(proof, receipt.state);')
        .replace(drain,"            globalThis.b2DrainEntry?.(entry);\n"+drain);
    const audits=new Map(), entries=[], temporalEntries=[];
    const shell=adapter.exports({...built,contentCode:code});
    const observed=await discriminate(options=>shell({...options,configure(env){
        options.configure?.(env);
        const consume=env.realm.r3ObserveConsumption;
        env.realm.r3ObserveConsumption=(...args)=>{temporalEntries.push(entries.at(-1));consume(...args);};
        env.realm.b2DrainEntry=entry=>entries.push(entry);
        env.realm.b2DrainAudit=(proof,state)=>{
            assert.equal(audits.has(proof),false);
            audits.set(proof,{state,entry:entries.at(-1)});
        };
    }}),{conditional:true,captureEffects:true});
    return {faults:observed.firstFaults,temporal:observed.temporal,consumption:observed.consumption,
        auditProofs:observed.reports.at(-1).auditProofs,auditsConsumed:[...audits.values()],
        temporalEntries,localRead:observed.localRead,
        legacy:observed.rows.filter(row=>row[0]==='PATH'),accepted:observed.reports.at(-1).accepted};
}

async function regress(shell) {
    const t=await setup(shell,{mode:()=>false,closedChat:true});
    await t.h.answer(0,t.h.livePayload());
    await t.flush();
    assert.equal(t.h.injections.length,1);
    assert.deepEqual(t.h.requests.map(row=>row.url),[LIVE]);
    assert.equal(t.launches.filter(name=>name==='liveflow-danmaku').length,1);
    assert.equal(t.publications.length,0);
    const results={
        live:{data:1,read:1,animation:1},
        archive:await stableReplay(shell,true),
        liveRecovery:await crossTarget(shell,'lagLive',true),
        replayRecovery:await crossTarget(shell,'lag',true),
        archiveToLive:await crossTarget(shell,'archiveToLive',true),
        archiveToArchive:await crossTarget(shell,'archiveToArchive',true,null,{fromReplay:true,toReplay:true}),
        genuineUnknown:await crossTarget(shell,'unknown',true),
        nativeUnknown:await deniedSettlement(shell,'unobservable'),
        sameId:await modeTransition(shell)
    };
    for (const [kind,window] of [['pause','idle'],['ad','dispatched'],['hidden','dispatched']]) {
        const snapshots=await interruption(shell,kind,window,true,false,true);
        const last=snapshots.at(-1);
        assert.ok(last.animationStarts>=2,kind);
        assert.ok(!snapshots.some(row=>row.scopeFault),kind);
        results[kind]={reads:last.reads,phase:last.phase,animations:last.animationStarts};
    }
    return results;
}

async function verifyIntegratedDisk(built,adapter,endpoints) {
    assert.equal(built.contentCode.match(/D_REMOTE_IMAGES_DISABLED/g)?.length,3);
    assert.match(built.contentCode,/devDenyImages:\s*privateBridge\?\.devIsSuccessor === true/);
    const checked = bundle => {
        const shell=adapter.exports(bundle);
        return async options=>{
            const t=await shell(options);
            const flush=t.flush;
            t.flush=async (...args)=>{
                const result=await flush(...args);
                assert.equal(t.publications.length,0);
                for (const {url,init} of t.h.requests) {
                    assert.ok(endpoints.includes(url));
                    assert.equal(init.method,'POST');
                    assert.equal(init.credentials,'omit');
                }
                return result;
            };
            return t;
        };
    };
    const shell=checked(built);
    const archiveRecovery=await crossTarget(shell,'lag',true,null,{fromReplay:true,toReplay:true});
    assert.deepEqual([archiveRecovery.data,archiveRecovery.main,archiveRecovery.read,archiveRecovery.animation],[3,3,2,2]);
    const seek=await pauseBeforeSeek(checked({...built,contentCode:instrument(built.contentCode)}),{corrected:true});
    const unknown=await crossTarget(shell,'unknown',true);
    assert.equal(unknown.classification,'GENUINE_UNKNOWN');
    assert.equal(unknown.retired,false);
    return {archiveRecovery,seek,unknown};
}

module.exports = {instrument,pauseBeforeSeek,scopeControls,conditionalDrain,regress,verifyIntegratedDisk};
