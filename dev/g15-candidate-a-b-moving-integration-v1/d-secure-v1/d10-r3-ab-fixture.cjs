'use strict';

const assert=require('node:assert/strict');
const {scene}=require('./d10-b0-fixture.cjs');
const {crossTarget}=require('./d10-r-discrimination-fixture.cjs');
const {successor}=require('./d10-r2-h2-fixture.cjs');
const {setup}=require('./d10-a1-test.cjs');
const {runInNewContext}=require('node:vm');

function observeConsumer(content){
    const anchor="        function consume(kind, proof) {\n";
    assert.equal(content.split(anchor).length,2);
    const drain="    function drain(entry = 'BRIDGE_DRAIN') {";
    const publish='            origins.deliver(() => {';
    const consume="if (!retirement.consume('temporal', proof)) throw Error('RETIREMENT_TEMPORAL');";
    for(const point of [drain,publish,consume])assert.equal(content.split(point).length,2);
    return content.replace(anchor,()=>`        function consume(kind, proof) {
            if(kind==='temporal')globalThis.r3ObserveTemporal?.(busy,delivering,notifyingTemporal,notifyingTransition,
                temporalProofs.get(proof)?.state,new Error().stack);
`)
        .replace(drain,drain+"\n        if(entry==='BRIDGE_DRAIN')globalThis.r3ObserveRuntime?.(ownerPort?.isProofDelivering(),hooks?.content.isProofDelivering(),new Error().stack);")
        .replace(publish,publish+"\n                globalThis.r3ObserveDelivery?.(origins.isDelivering());")
        .replace(consume,"const retiredTemporal=retirement.consume('temporal', proof);\n"+
            "                        globalThis.r3ObserveConsumption?.(proof,retiredTemporal,receipt.event.disposition);\n"+
            "                        if (!retiredTemporal) throw Error('RETIREMENT_TEMPORAL');");
}

async function seekConflict(shell,{resize=false}={}){
    const temporal=[];
    const runtimes=[];
    const consumed=new Set(), dispositions={};
    let duplicates=0, rejected=0;
    let deliveries=0;
    const t=await scene(shell,{configure(_h,realm){
        realm.r3ObserveTemporal=(busy,delivery,notifyingTemporal,notifyingTransition,state,stack)=>
            temporal.push({busy,delivery,notifyingTemporal,notifyingTransition,state,
                createRuntime:stack.includes('createRuntime'),drain:stack.includes('drain')});
        realm.r3ObserveRuntime=(producer,content,stack)=>{
            if(stack.includes('createRuntime'))runtimes.push({producer,content});
        };
        realm.r3ObserveDelivery=delivering=>{if(delivering)deliveries++;};
        realm.r3ObserveConsumption=(proof,accepted,disposition)=>{
            if(consumed.has(proof))duplicates++;
            consumed.add(proof);
            if(!accepted)rejected++;
            if(['TEMPORAL_REPLACED','FILTERED'].includes(disposition))
                dispositions[disposition]=(dispositions[disposition]??0)+1;
        };
    }});
    const animations=()=>t.launches.filter(name=>name==='liveflow-danmaku').length;
    await t.answer(0,[0,500,90000]);
    t.snap('before-seek');
    assert.equal(animations(),1);
    assert.ok(t.reports.at(-1).pending>0);
    t.video.seeking=true;await t.tick(100,'seeking');
    t.video.seeking=false;t.video.position=15;await t.tick(200,'seeked');
    const first=t.h.requests.findIndex(row=>Object.hasOwn(JSON.parse(row.init.body),'currentPlayerState'));
    assert.notEqual(first,-1);
    if(resize){
        const rect=t.realm.Element.prototype.getBoundingClientRect;
        t.realm.Element.prototype.getBoundingClientRect=function(){
            const value=rect.call(this);
            return this===t.h.r.player?{...value,width:value.width-10}:value;
        };
        t.emit('resize');await t.flush();
    }
    const before=temporal.length;
    // The valid cross-window response contains both a before-start message and
    // current messages. The actual Temporal selector emits the disposal proof.
    await t.answer(first,[1000,15000,15500,90000]);
    t.snap('after-first-seek');
    const s=t.reports.at(-1);
    assert.equal(animations(),2);
    t.video.seeking=true;await t.tick(350,'seeking');
    t.video.seeking=false;t.video.position=27;await t.tick(450,'seeked');
    await t.tick(1500,'timeupdate');
    const second=t.h.requests.findIndex((row,index)=>index>first&&Object.hasOwn(JSON.parse(row.init.body),'currentPlayerState'));
    assert.notEqual(second,-1);
    await t.answer(second,[15000,27000,27500]);
    t.snap('after-second-seek');
    assert.equal(animations(),3);
    assert.equal(t.reports.at(-1).seekEpoch,2);
    assert.equal(rejected,0);
    assert.equal(duplicates,0);
    assert.ok(dispositions.TEMPORAL_REPLACED>0&&dispositions.FILTERED>0);
    return {oldFuture:true,firstReanchor:first>=0,runtimes,deliveries,animations:animations(),temporalBeforeResponse:before,
        temporalAfterResponse:temporal.slice(before),phase:s.phase,secondReanchor:true,
        proofConsumption:{unique:consumed.size,rejected,duplicates,dispositions},
        faults:t.diagnostics.filter(row=>row[1].endsWith('_FIRST_FAULT')).map(row=>row[3])};
}

async function recovery(before,shell){
    const red=await successor(before,'previous');
    assert.equal(red.read,1);
    assert.equal(red.animations,1);
    const positive={
        replayToReplay:await crossTarget(shell,'lag',true,null,{fromReplay:true,toReplay:true}),
        replayToLive:await crossTarget(shell,'lag',true,null,{fromReplay:true,toReplay:false}),
        liveToReplay:await crossTarget(shell,'lag',true),
        liveToLive:await crossTarget(shell,'lagLive',true),
        direct:await successor(shell,'current')
    };
    for(const name of ['replayToReplay','replayToLive','liveToReplay','liveToLive']){
        const {data,main,read,animation}=positive[name];
        assert.deepEqual({data,main,read,animation},{data:3,main:3,read:2,animation:2});
    }
    const negative={};
    for(const name of ['predecessorModeMismatch','nonRevoked','wrongTarget','cancelled','foreignPort','foreignDocument','replacementWorker',
        'generic','missingReady','foreignParent']){
        negative[name]=await crossTarget(shell,'lag',true,name,{fromReplay:true,toReplay:true});
    }
    negative.unrelated=await successor(shell,'other');
    negative.unadmitted=await unadmitted(shell);
    negative.staleNavigation=await crossTarget(shell,'lag',true,'staleNavigation',{fromReplay:true,toReplay:true});
    const transition=require('./d10-c2-c3-fixture.cjs');
    return {red,positive,negative,sameId:await transition.positive(shell),spaABA:await transition.spa(shell)};
}

async function unadmitted(shell){
    const t=await setup(shell,{editContent:packet=>packet.kind==='D_SOURCE_ADMITTED'?null:packet});
    assert.equal(t.h.requests.length,0);
    const initial=t.messages('D_DATA')[0];
    assert.ok(t.pairs[0].replies.some(row=>row.replayReady===true));
    t.h.advanceClock(200);await t.flush();
    const operationId='e'.repeat(32);
    t.pairs[0].client.postMessage({kind:'D_DATA',targetId:'BBBBBBBBBBB',
        operationId,sourceId:operationId,predecessorId:initial.operationId});
    await t.flush();
    const result=t.pairs[0].replies.find(row=>row.kind==='D_RESULT'&&row.operationId===operationId);
    assert.ok(result);
    assert.equal(result.disposition,undefined);
    assert.notEqual(result.replayReady,true);
    assert.equal(t.h.requests.length,0);
    return {main:t.h.injections.length,successorRead:0};
}

function observeLegacy(content,{forceMissing=false}={}){
    let instrumented=observeConsumer(content);
    function patch(before,after){
        assert.equal(instrumented.split(before).length,2,before);
        instrumented=instrumented.replace(before,()=>after);
    }
    const record=(kind,...fields)=>"globalThis.r3Legacy?.("+JSON.stringify(kind)+(fields.length?','+fields.join(','):'')+");";
    patch("            if (handle && contentHandoff.registerBatch(handle)) contentHandoff.processRegisteredBatch(handle, productLease);\n"+
        "            else contentHandoff.processLegacySuccess(messages, pendingOwner, scope, productLease);",
        `            ${record('HANDLE','Boolean(handle)','Boolean(scope)','Boolean(productLease)')}
            const observedHandle=${forceMissing?'globalThis.r3ForceMissing?.()?null:handle':'handle'};
            const registered=observedHandle&&contentHandoff.registerBatch(observedHandle);
            if(observedHandle)${record('REGISTRATION','registered===true')}
            ${record('PATH',"registered?'REGISTERED':'LEGACY'")}
            if (registered) contentHandoff.processRegisteredBatch(observedHandle, productLease);
            else contentHandoff.processLegacySuccess(messages, pendingOwner, scope, productLease);`);
    patch("            processLegacySuccess(messages, owner, scope, productLease) {",
        "            processLegacySuccess(messages, owner, scope, productLease) {\n                "+record('LEGACY_ENTER'));
    patch("        acceptanceStarted = true;\n        if (exhausted) return null;",
        "        acceptanceStarted = true;\n        "+record('ORIGIN_INPUT','origins.size','records.size','messages.length',
            "Boolean(ticket&&typeof ticket==='object'&&!acceptedTickets.has(ticket))","exhausted")+
        "\n        if (exhausted) return null;");
    patch("        acceptedOrigins.set(ticket, origin);",
        "        acceptedOrigins.set(ticket, origin);\n        "+record('ORIGIN_ACCEPTED','Boolean(acceptedOrigins.get(ticket)===origin)'));
    patch("else if (messages.length > 0 && !origins.isExhausted()) handle = origins.associate(messages, occurrences, pendingView?.lease(pendingScope), pendingView?.resolveLease);",
        "else if (messages.length > 0) {\n"+
        "                    if(origins.isExhausted()){"+record('ASSOCIATION_SKIPPED',"'ORIGIN_EXHAUSTED'")+"}\n"+
        "                    else handle = origins.associate(messages, occurrences, pendingView?.lease(pendingScope), pendingView?.resolveLease);\n                }");
    patch("    function fault(reason) {\n        faults.add(faultCodes.has(reason) ? reason : 'UNKNOWN_FAULT');",
        "    function fault(reason) {\n        "+record('PROVENANCE_FAULT',"faultCodes.has(reason)?reason:'UNKNOWN_FAULT'")+
        "\n        faults.add(faultCodes.has(reason) ? reason : 'UNKNOWN_FAULT');");
    patch("        if (!association || association.document !== document || !occurrences || messages.length !== occurrences.length ||",
        "        "+record('ASSOCIATION_INPUT','Boolean(lease)','Boolean(association)','Boolean(association?.document===document)',
            'messages.length','occurrences?.length??null')+
        "\n        if (!association || association.document !== document || !occurrences || messages.length !== occurrences.length ||");
    patch("if (!r || r.message !== messages[i] || r.association || r.temporalProof) { fault('INVALID_ASSOCIATION'); return null; }",
        "if (!r || r.message !== messages[i] || r.association || r.temporalProof) { "+
        record('ASSOCIATION_SLOT_REJECT','Boolean(r)','r?.message===messages[i]','Boolean(r?.association)','Boolean(r?.temporalProof)')+
        " fault('INVALID_ASSOCIATION'); return null; }");
    patch("            if (busy || delivering || notifyingTemporal || notifyingTransition) { fault('RETIREMENT_REENTRANT'); return true; }",
        "            if (busy || delivering || notifyingTemporal || notifyingTransition) { "+
        record('BLOCKED','busy','delivering','notifyingTemporal','notifyingTransition')+" fault('RETIREMENT_REENTRANT'); return true; }");
    patch("            if(kind==='temporal')globalThis.r3ObserveTemporal?.",
        "            if(kind==='temporal'){const info=temporalProofs.get(proof), entry=records.get(info?.event.occurrence);"+
        record('TEMPORAL_CONSUME','Boolean(info)','info?.state??null','Boolean(entry)','Boolean(entry?.association)',
            'entry?.temporalProof===proof','consumed.has(proof)')+"}\n            if(kind==='temporal')globalThis.r3ObserveTemporal?.");
    patch("if (runtimeGenerations && (typeof readRuntimeCoverage !== 'function' || readRuntimeCoverage() !== true)) collectorFault = true;",
        `const covered=!runtimeGenerations||typeof readRuntimeCoverage==='function'&&readRuntimeCoverage()===true;
            if(!covered){${record('SCOPE_FAULT',"'COVERAGE'",'collectorFault')}collectorFault=true;}
            ${record('REMOVAL','result?.status','result?.count','selected.length','operation.events','operation.observed','covered','positive','empty',
                'after.length')}`);
    patch("scopeEvent(record, 'TERMINAL'); scopes.reconcile();",
        "scopeEvent(record, 'TERMINAL'); "+record('REMOVAL_PROOF','proof','collectorFault')+" scopes.reconcile();");
    patch("                collectorFault = true;\n            } else { applying.events++;",
        "                "+record('SCOPE_FAULT',"'REMOVAL_OBSERVER'",'collectorFault')+" collectorFault = true;\n            } else { applying.events++;");
    patch("} catch (error) { collectorFault = true; result = { status: 'FAILED', count: null };",
        "} catch (error) { "+record('SCOPE_FAULT',"'REMOVAL_THROW'",'collectorFault')+" collectorFault = true; result = { status: 'FAILED', count: null };");
    patch("if (!countValid(applying.observed)) collectorFault = true;",
        "if (!countValid(applying.observed)) { "+record('SCOPE_FAULT',"'OBSERVED_COUNT'",'collectorFault')+" collectorFault = true; }");
    for(const [before,reason] of [
        ["catch { collectorFault = true; }",'OBSERVER_THROW'],
        ["if (arguments.length || !connected || current || records.size >= 64) { collectorFault = true; return null; }",'SCOPE_OPEN'],
        ["if (!binding) { collectorFault = true; return null; }",'SCOPE_BINDING'],
        ["if (operations.size >= 64) { collectorFault = true; return null; }",'OPERATION_LIMIT']
    ]){
        patch(before,before.replace('collectorFault = true;',
            record('SCOPE_FAULT',JSON.stringify(reason),'collectorFault')+' collectorFault = true;'));
    }
    patch("    function lease(handle) {\n        const record = records.get(handle);",
        "    function lease(handle) {\n        const record = records.get(handle);\n        "+
        record('DIAGNOSTIC_LEASE','Boolean(record)','Boolean(record?.terminal)','current===handle','collectorFault'));
    patch("    function productLease(handle) {\n        const record = records.get(handle);",
        "    function productLease(handle) {\n        const record = records.get(handle);\n        "+
        record('PRODUCT_LEASE','Boolean(record)','Boolean(record?.terminal)','current===handle','connected'));
    // Observe the existing mapping without invoking the temporal classifier again.
    patch("            if (origins && !trace) origins.fault('TEMPORAL_OBSERVER_MISSING');",
        "            "+record('TEMPORAL_MAPPING','Boolean(trace)','Boolean(pendingOrigins)','Boolean(slots)','slots?.due.length??null')+
        "\n            if (origins && !trace) origins.fault('TEMPORAL_OBSERVER_MISSING');");
    return instrumented;
}

async function discriminate(shell,{backlog=false,deferred=false,capacity=false,conditional=false,captureEffects=false}={}){
    const rows=[],temporal=[],drains=[],animations=[],consumption=[];
    let force=false;
    const counts=()=>t.launches.filter(name=>name==='liveflow-danmaku').length;
    const t=await scene(shell,{configure(_h,realm){
        realm.r3Legacy=(...args)=>rows.push(args);
        realm.r3ForceMissing=()=>force;
        const seen=new Set();
        if(captureEffects)realm.r3ObserveConsumption=(proof,accepted,disposition)=>{
            consumption.push([accepted,disposition,seen.has(proof)]);seen.add(proof);
        };
        realm.r3ObserveTemporal=(busy,delivering,notifyingTemporal,notifyingTransition,finality,stack)=>
            temporal.push({busy,delivering,notifyingTemporal,notifyingTransition,finality,
                createRuntime:stack.includes('createRuntime'),drain:stack.includes('drain')});
        realm.r3ObserveRuntime=(producer,content,stack)=>{
            if(stack.includes('createRuntime'))drains.push({producer,content});
        };
        if(deferred){
            const create=realm.document.createElement;
            realm.document.createElement=tag=>{
                const node=create(tag),animate=node.animate;
                if(typeof animate==='function')node.animate=function(...args){
                    const animation=animate.apply(this,args);
                    const receipt=runInNewContext(`(()=>{let reject;const finished=new Promise((_,no)=>{reject=no;});return {finished,reject};})()`);
                    const cancel=animation.cancel;
                    animation.finished.catch(()=>{});
                    Object.defineProperty(animation,'finished',{value:receipt.finished});
                    const sample={cancelled:false,settled:false,reject:receipt.reject,node};
                    animation.cancel=function(...params){sample.cancelled=true;return cancel?.apply(this,params);};
                    animations.push(sample);
                    return animation;
                };
                return node;
            };
        }
    }});
    await t.answer(0,backlog?[...Array(24).fill(0),500,90000]:[0,500,90000]);
    const initial=counts();
    assert.ok(initial>0);
    t.snap('old-future');
    assert.ok(t.reports.at(-1).pending>0);
    t.video.seeking=true;await t.tick(100,'seeking');
    const waitingNative=animations.filter(row=>row.cancelled&&!row.settled).length;
    t.video.seeking=false;t.video.position=15;await t.tick(200,'seeked');
    const first=t.h.requests.findIndex(row=>Object.hasOwn(JSON.parse(row.init.body),'currentPlayerState'));
    assert.notEqual(first,-1);
    const start=rows.length;
    force=conditional;
    await t.answer(first,capacity?[1000,15000,...Array(1023).fill(90000)]:[1000,15000,15500,90000]);
    t.snap('after-seek');
    const next=counts()-initial;
    let secondSeek=false;
    if(!capacity&&!conditional&&!rows.slice(start).some(row=>row[0]==='PATH'&&row[1]==='LEGACY')){
        t.video.seeking=true;await t.tick(350,'seeking');
        t.video.seeking=false;t.video.position=27;await t.tick(450,'seeked');
        await t.tick(1500,'timeupdate');
        const second=t.h.requests.findIndex((row,index)=>index>first&&Object.hasOwn(JSON.parse(row.init.body),'currentPlayerState'));
        if(second!==-1){await t.answer(second,[15000,27000,27500]);secondSeek=true;}
    }
    for(const animation of animations.filter(row=>row.cancelled&&!row.settled)){
        animation.settled=true;
        animation.reject(Error('fixture-native-cancel-settled'));
    }
    await t.flush();
    const history=t.reports.at(-1);
    return {conditional,initial,next,secondSeek,waitingNative,releasedNative:animations.filter(row=>row.settled).length,
        detachedNative:animations.filter(row=>row.settled&&!row.node.isConnected).length,finalAnimations:counts(),
        reads:t.h.requests.length,phase:history.phase,pending:history.pending,
        firstFaults:t.diagnostics.filter(row=>row[1].endsWith('_FIRST_FAULT')&&!row[1].startsWith('H2B_')).map(row=>row[3]),
        ...(captureEffects?{consumption,reports:t.reports,localRead:JSON.parse(JSON.stringify(t.localRead()))}:{}),rows,temporal,drains};
}

function verifyDiscrimination(cases){
    const rows=(name,kind)=>cases[name].rows.filter(row=>row[0]===kind).map(row=>row.slice(1));
    for(const name of ['registered','backlog','deferred','r3aControl']){
        assert.deepEqual(rows(name,'PATH'),[['REGISTERED'],['REGISTERED'],['REGISTERED']]);
        assert.ok(rows(name,'REGISTRATION').every(([ok])=>ok));
        assert.ok(cases[name].secondSeek);
        assert.ok(cases[name].drains.length>0&&cases[name].drains.every(row=>row.content));
        assert.ok(cases[name].temporal.every(row=>!row.delivering&&row.finality==='FINAL_DELIVERED'));
        assert.deepEqual(cases[name].firstFaults,[]);
        assert.deepEqual(rows(name,'SCOPE_FAULT'),[]);
    }
    assert.deepEqual(rows('backlog','REMOVAL')[0].slice(0,8),['APPLIED',23,23,1,23,true,true,false]);
    assert.deepEqual(rows('backlog','REMOVAL_PROOF')[0],['VERIFIED',false]);
    assert.equal(cases.deferred.waitingNative,1);
    assert.equal(cases.deferred.releasedNative,1);
    assert.equal(cases.deferred.detachedNative,1);
    assert.deepEqual(rows('capacity','ORIGIN_INPUT').at(-1),[0,0,1025,true,false]);
    assert.equal(rows('capacity','PROVENANCE_FAULT')[0][0],'REGISTRY_OVERFLOW');
    assert.deepEqual(rows('capacity','ASSOCIATION_SKIPPED'),[['ORIGIN_EXHAUSTED']]);
    assert.deepEqual(rows('capacity','HANDLE').at(-1),[false,true,true]);
    assert.deepEqual(rows('capacity','PATH').at(-1),['LEGACY']);
    assert.deepEqual(rows('capacity','BLOCKED'),[]);
    assert.ok(!cases.capacity.firstFaults.includes('RETIREMENT_TEMPORAL'));
    assert.deepEqual(rows('conditional','HANDLE').at(-1),[true,true,true]);
    assert.deepEqual(rows('conditional','PATH').at(-1),['LEGACY']);
    assert.deepEqual(rows('conditional','TEMPORAL_CONSUME').at(-1),[true,'FINAL_DELIVERED',true,false,true,false]);
    assert.deepEqual(rows('conditional','BLOCKED'),[[false,true,false,false]]);
    assert.equal(rows('conditional','PROVENANCE_FAULT')[0][0],'RETIREMENT_REENTRANT');
    assert.ok(cases.conditional.temporal.some(row=>row.createRuntime&&row.delivering));
    assert.ok(cases.conditional.firstFaults.includes('RETIREMENT_TEMPORAL'));
}

module.exports={observeConsumer,seekConflict,recovery,observeLegacy,discriminate,verifyDiscrimination};
