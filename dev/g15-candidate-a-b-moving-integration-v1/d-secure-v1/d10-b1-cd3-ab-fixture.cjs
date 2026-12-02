'use strict';
const assert = require('node:assert/strict');
const {scene,aligned} = require('./d10-b0-fixture.cjs');
const {setup} = require('./d10-a1-test.cjs');
const {extractPeer,peerProgress,readRow,staleWake} = require('./d10-b1-cd3-discrimination.cjs');

const account=t=>t.pairs[0].sent.filter(p=>p.kind==='D_ACCOUNT');
const animations=t=>t.launches.filter(z=>z==='liveflow-danmaku').length;
const retired=t=>t.diagnostics.some(z=>z[3]==='RETIREMENT_COMPLETED');
const noAuditFault=t=>!t.diagnostics.some(z=>['AUDIT_RECEIPT_UNKNOWN','PROOF_UNFINALIZED_OR_FOREIGN'].includes(z[3]));
function originalKey(t,packet){
    const s=t.pairs[0].worker.sender;
    return JSON.stringify([s.tab.id,s.frameId,s.documentId,packet.generation,packet.operation]);
}
async function noise(t, original, action, requestId, port=t.pairs[0]) {
    port.client.postMessage({kind:'D_ACCOUNT',generation:original.generation,operation:original.operation,action,requestId});
    await t.flush();
    return port.replies.find(p=>p.kind==='D_ACCOUNT_RESULT'&&p.requestId===requestId)?.status;
}

async function withheldSettle(shell, kind) {
    let settle, ack, readback, receipt, releaseReadback=false;
    const t=await scene(shell,{
        configure:extractPeer,
        editContent(p){
            if(p.kind==='D_ACCOUNT'&&p.operation.endsWith(':READ:2')){
                if(p.action==='SETTLE'){
                    settle=p;
                    if(kind==='uncommitted')return null;
                }
                if(p.action==='READBACK'){
                    readback=p;
                    if(kind==='peer'&&!releaseReadback)return null;
                }
            }
            return p;
        },
        editWorker(p){
            if(p.kind!=='D_ACCOUNT_RESULT')return p;
            if(p.requestId===settle?.requestId){ack=p;return null;}
            if(p.requestId===readback?.requestId){
                receipt=p;
                if(kind==='race'&&ack)t.pairs[0].late(ack);
            }
            return p;
        }
    });
    await aligned(t);await t.tick(1000);
    if(kind==='retire'||kind==='uncommitted'||kind==='missing'||kind==='late'||kind==='disconnected'){
        t.go();await t.tick(1100);
        assert.equal(t.h.injections.length,1);
    }else{
        t.video.paused=true;await t.tick(1100,'pause');
    }
    assert.equal(t.h.requests.length,2);
    await t.answer(1,[0,500],{delay:1000});
    assert.ok(settle);
    assert.equal(ack?.status,kind==='uncommitted'?undefined:'COMMITTED');
    const key=originalKey(t,settle);
    const terminal=t.db.rows.get(key)?.terminal;
    if(kind!=='uncommitted')assert.equal(terminal?.delay,1000);
    if(kind==='missing'){
        const old=t.db.rows.get(key);
        const {terminal:removed,...legacy}=old;
        t.db.rows.set(key,legacy);
    }
    if(kind==='disconnected'){
        t.pairs[0].client.disconnect();await t.flush();
        const replacement=await setup(shell,{existingDB:t.db,configure({worker}){
            worker.crypto={...worker.crypto,randomUUID:()=> 'replacement-fixture-worker'};
        }});
        assert.equal(await noise(replacement,settle,'READBACK',9910,replacement.pairs[0]),'UNKNOWN_DENY');
    }
    if(kind==='late')await t.tick(16000);
    else await t.tick(2200); // The existing Worker schedule supplies a READ budget wake.
    if(kind==='peer'){
        assert.ok(readback,'existing READ wake should trigger the readback');
        assert.equal(await peerProgress(t,'COMMITTED'),'COMMITTED');
        assert.notEqual(t.db.rows.get('@global').schedule.id,key);
        assert.deepEqual(t.db.rows.get(key).terminal,terminal);
        releaseReadback=true;
        t.pairs[0].client.postMessage(readback);
        await t.flush();
    }
    if(kind==='uncommitted'||kind==='missing'){
        await staleWake(t);
        await staleWake(t);
    }
    const normal=['retire','peer','race'].includes(kind);
    if(normal){
        assert.equal(readback?.operation,settle.operation);
        assert.equal(receipt?.status.kind,'TERMINAL_SETTLED');
        assert.equal(receipt.status.delay,1000);
        await staleWake(t,ack);
        await staleWake(t,receipt);
        assert.equal(account(t).filter(p=>p.operation===settle.operation&&p.action==='SETTLE').length,1);
        assert.ok(account(t).filter(p=>p.operation===settle.operation&&p.action==='READBACK').length<=
            (kind==='peer'?2:1)); // In the peer case only the harness releases its intercepted packet.
        assert.equal(noAuditFault(t),true);
        if(kind==='retire'){
            assert.ok(retired(t));
            await t.tick(2500,'playing');
            assert.equal(t.h.requests.length,3);
            await t.answer(2,[0,500]);
        }else{
            assert.equal(t.h.requests.length,2);
            assert.equal(animations(t),1);
            t.video.paused=false;await t.tick(2400,'playing');
        }
        assert.equal(animations(t),2);
        return {readback:true,exactDelay:true,moving:true,peerUpdatedSchedule:kind==='peer'};
    }
    await t.tick(30000);
    if(ack)await staleWake(t,ack);
    assert.equal(t.h.injections.length,1);
    assert.equal(t.h.requests.length,2);
    assert.equal(animations(t),1);
    assert.equal(retired(t),false);
    if(kind==='uncommitted')assert.equal(readRow(t,settle).active,true);
    if(kind==='late'||kind==='disconnected')assert.equal(readback,undefined);
    return {retirement:false,extraDispatch:0,readbackSent:!!readback};
}

async function withheldBegin(shell, transition, options = {}) {
    let begin, ack, releaseBegin;
    const t=await scene(shell,{
        configure:extractPeer,
        editContent(p){
            if(p.kind==='D_ACCOUNT'&&p.action==='BEGIN'&&p.operation.endsWith(':READ:2')){
                begin=p;
                if(options.pendingBegin)releaseBegin=pauseNextDbOpen(t.db);
                if(options.undelivered)return null;
            }
            return p;
        },
        editWorker(p){
            if(p.kind==='D_ACCOUNT_RESULT'&&p.requestId===begin?.requestId){ack=p;return null;}
            return p;
        }
    });
    await aligned(t);await t.tick(1000);
    assert.ok(begin);
    assert.equal(ack?.status,options.undelivered||options.pendingBegin?undefined:'COMMITTED');
    assert.equal(t.h.requests.length,1);
    assert.equal(readRow(t,begin).stage,options.undelivered||options.pendingBegin?'RESERVED':'DISPATCHING');
    if(transition==='spa'){t.go();await t.tick(1100);}
    else {t.video.paused=true;await t.tick(1100,'pause');}
    assert.equal(t.h.injections.length,1);
    if(options.pendingBegin){
        assert.equal(await noise(t,begin,'EXCLUDED_FETCH',9900),'UNKNOWN_DENY');
        assert.equal(readRow(t,begin).stage,'RESERVED');
        releaseBegin();await t.flush();
        assert.equal(ack?.status,'COMMITTED');
        assert.equal(readRow(t,begin).stage,'DISPATCHING');
    }
    if(options.ambiguous||options.undelivered)t.pairs[0].client.disconnect();
    await staleWake(t,ack);
    await staleWake(t,ack);
    const closed=!options.ambiguous&&!options.undelivered;
    assert.equal(t.h.requests.length,closed&&transition==='spa'&&!options.proofFault?2:1);
    const row=readRow(t,begin);
    assert.equal(row.stage,closed?'CLOSED':options.undelivered?'RESERVED':'DISPATCHING');
    assert.equal(row.active,!closed);
    assert.equal(account(t).filter(p=>p.action==='EXCLUDED_FETCH').length,Number(closed)+Number(!!options.pendingBegin));
    assert.equal(account(t).filter(p=>p.action==='INVOCATION'&&p.operation===begin.operation).length,0);
    if(closed){
        assert.equal(row.classification,'NO_EMISSION_PROVEN');
        if(options.proofFault)assert.ok(t.diagnostics.some(z=>z[3]==='DUPLICATE_PROOF'));
        else assert.equal(noAuditFault(t),true);
        const close=account(t).findLast(p=>p.action==='EXCLUDED_FETCH');
        assert.equal(close.operation,begin.operation);
        assert.equal(t.pairs[0].replies.find(p=>p.requestId===close.requestId)?.status,'COMMITTED');
        if(options.proofFault){
            assert.equal(retired(t),false);
            assert.equal(t.h.injections.length,1);
            await t.tick(20000);
            assert.equal(t.h.requests.length,1);
        }else if(transition==='spa'){
            assert.ok(retired(t));
            await t.tick(2300,'playing');
            assert.equal(t.h.requests.length,2);
            await t.answer(1,[0,500]);assert.equal(animations(t),2);
        }else{
            assert.equal(await peerProgress(t,'COMMITTED'),'COMMITTED');
            assert.equal(t.h.requests.length,1);
            t.video.paused=false;await t.tick(3000,'playing');
            assert.equal(animations(t),1);
            t.snap('excluded-paused');
            assert.equal(t.reports.at(-1).phase,'TERMINAL');
            assert.equal(t.localRead().counts.READ_ROOT,0);
            assert.equal(t.localRead().counts.AUDIT_FINALIZER,0);
        }
        assert.equal(await noise(t,begin,'EXCLUDED_FETCH',9901),'UNKNOWN_DENY');
    }else{
        await t.tick(20000);
        assert.equal(t.h.requests.length,1);
        assert.equal(t.h.injections.length,1);
    }
    return {stage:row.stage,active:row.active,oldFetches:0,successorMoving:closed&&transition==='spa'&&!options.proofFault};
}

async function fetchInvoked(shell, throws=false) {
    const t=await scene(shell);
    await aligned(t);
    let threw=0;
    const fetch=t.realm.fetch;
    t.realm.fetch=(...args)=>{
        const sequence=account(t).map(p=>p.action);
        assert.equal(sequence.at(-1),'INVOCATION','marker must be sent before actual fetch');
        assert.ok(sequence.lastIndexOf('BEGIN')<sequence.lastIndexOf('INVOCATION'));
        if(throws){threw++;throw Error('fixture synchronous fetch failure');}
        return fetch(...args);
    };
    await t.tick(1000);
    const original=account(t).findLast(p=>p.action==='BEGIN');
    assert.equal(account(t).filter(p=>p.action==='INVOCATION'&&p.operation===original.operation).length,1);
    assert.equal(t.h.requests.length,throws?1:2);
    assert.equal(threw,throws?1:0);
    assert.equal(await noise(t,original,'EXCLUDED_FETCH',9903),'UNKNOWN_DENY');
    assert.equal(await noise(t,original,'READBACK',9906),'UNKNOWN_DENY');
    assert.equal(await noise(t,{...original,operation:original.generation+':READ:99'},'READBACK',9907),'UNKNOWN_DENY');
    const other=t.h.api.runtime.connect({name:'lf-d-secure-data-v1'});
    const pair=t.pairs.at(-1);
    await t.flush();
    assert.equal(await noise(t,original,'EXCLUDED_FETCH',9904,pair),'UNKNOWN_DENY');
    assert.equal(await noise(t,original,'READBACK',9905,pair),'UNKNOWN_DENY');
    other.disconnect();
    if(!throws){
        t.go();await t.tick(1100);
        const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array([0x7b]));}});
        t.h.requests[1].resolve(new Response(stream));await t.flush();
        await t.tick(16000);
    }
    const row=readRow(t,original);
    assert.equal(row.stage,'UNKNOWN');
    assert.equal(row.active,true);
    assert.equal(account(t).filter(p=>p.operation===original.operation&&p.action==='SETTLE').length,0);
    assert.equal(t.h.injections.length,1);
    return {active:true,actualInvocation:1,forbiddenClose:true};
}


function pauseNextDbOpen(db) {
    const open = db.open;
    let resume;
    db.open = (...args) => {
        db.open = open;
        const request = open(...args);
        const held = {};
        request.onsuccess = event => {
            held.result = request.result;
            resume = () => held.onsuccess(event);
        };
        request.onerror = event => held.onerror(event);
        return held;
    };
    return () => {
        assert.equal(typeof resume, 'function', 'SETTLE did not open the expected transaction');
        resume();
    };
}

async function independentSettlement(shell, kind, priorProfile=false) {
    const delay = kind === 'long' ? 20000 : 1000;
    let settle, ack, readback, receipt, release;
    let forwardReadback = false;
    let droppedWakes = 0;
    const attempts=[];
    const t = await scene(shell, {
        configure: extractPeer,
        editContent(packet) {
            if (packet.kind !== 'D_ACCOUNT' || !packet.operation.endsWith(':READ:2')) return packet;
            attempts.push(packet);
            if (packet.action === 'SETTLE') {
                settle = packet;
                if (kind === 'uncommitted') return null;
                if (['long','abort','deadline','portLoss'].includes(kind)) release = pauseNextDbOpen(t.db);
            }
            if (packet.action === 'READBACK') {
                readback = packet;
                if (['peer','legacy'].includes(kind) && !forwardReadback) return null;
            }
            return packet;
        },
        editWorker(packet) {
            if (packet.kind === 'D_BUDGET_WAKE' && packet.budget === 'READ') {
                droppedWakes++;
                return null;
            }
            if (packet.kind !== 'D_ACCOUNT_RESULT') return packet;
            if (packet.requestId === settle?.requestId) {
                ack = packet;
                return kind === 'ackFirst' || kind === 'abort' ? packet : null;
            }
            if (packet.requestId === readback?.requestId) {
                receipt = packet;
                if (kind === 'ackFirst' || kind === 'lateReceipt') return null;
            }
            return packet;
        }
    });
    await aligned(t);
    await t.tick(1000);
    if(kind==='spa'){t.go();await t.tick(1100);}
    else {t.video.paused=true;await t.tick(1100,'pause');}
    assert.equal(t.h.requests.length,2);
    await t.answer(1,[0,500],{delay});
    assert.ok(settle);
    if(priorProfile){
        assert.equal(readback,undefined);
        assert.equal(readRow(t,settle).stage,'DISPATCHING');
        release();
        await t.flush();
        assert.equal(ack?.status,'COMMITTED');
        await t.tick(16000,'pause');
        await staleWake(t);
        t.video.paused=false;
        await t.tick(17000,'playing');
        assert.equal(readback,undefined);
        assert.equal(t.h.requests.length,2);
        assert.equal(animations(t),1);
        return {committed:true,readbacks:0,moving:false};
    }
    assert.ok(readback,'independent READBACK must be sent before any READ budget wake');
    assert.equal(readback.operation,settle.operation);
    assert.equal(readback.generation,settle.generation);
    assert.ok(attempts.indexOf(settle)<attempts.indexOf(readback),kind);
    assert.equal(attempts.filter(p=>p.action==='READBACK').length,1,kind);
    assert.equal(animations(t),1);

    const key=originalKey(t,settle);
    if (release) {
        assert.equal(ack,undefined);
        assert.equal(receipt,undefined,'READBACK answered before the original transaction finished');
        assert.equal(readRow(t,settle).stage,'DISPATCHING');
        if(kind==='abort')t.db.failNext();
        if(kind==='deadline')await t.tick(16000);
        if(kind==='portLoss')t.pairs[0].client.disconnect();
        release();
        await t.flush();
    }
    if (['peer','legacy'].includes(kind)) {
        const original=t.db.rows.get(key);
        assert.ok(original?.terminal);
        if(kind==='legacy'){
            const {terminal, ...oldRow}=original;
            t.db.rows.set(key,oldRow);
        }else{
            await t.tick(2200);
            assert.equal(await peerProgress(t,'COMMITTED'),'COMMITTED');
            assert.notEqual(t.db.rows.get('@global').schedule.id,key);
            assert.deepEqual(t.db.rows.get(key),original);
        }
        forwardReadback=true;
        t.pairs[0].client.postMessage(readback);
        await t.flush();
    }
    if(kind==='portLoss'){
        const fresh=await setup(shell,{existingDB:t.db,configure({worker}){
            worker.crypto={...worker.crypto,randomUUID:()=> 'independent-readback-replacement'};
        }});
        assert.equal(await noise(fresh,settle,'READBACK',9910),'UNKNOWN_DENY');
    }

    if(kind==='lateReceipt')assert.equal(receipt?.status?.kind,'TERMINAL_SETTLED');
    const successful=['readbackFirst','ackFirst','long','peer','spa'].includes(kind);
    if(successful){
        assert.equal(ack?.status,'COMMITTED');
        assert.equal(receipt?.status?.kind,'TERMINAL_SETTLED');
        assert.equal(receipt.status.delay,delay);
        assert.equal(t.db.rows.get(key).terminal?.delay,delay);
        assert.equal(readRow(t,settle).stage,'CLOSED');
        assert.equal(t.localRead().counts.READ_ROOT,0,'the first valid reply completed the original READ');
        await staleWake(t,ack);
        await staleWake(t,receipt);
        assert.equal(noAuditFault(t),true);
        if(kind==='spa'){
            assert.ok(retired(t));
            assert.equal(t.h.injections.length,2);
            await t.tick(2500,'playing');
            assert.equal(t.h.requests.length,3);
            await t.answer(2,[0,500]);
        }else{
            t.video.paused=false;
            await t.tick(kind==='peer'?2400:1200,'playing');
            assert.equal(t.h.requests.length,2);
        }
        assert.equal(animations(t),2);
        assert.equal(account(t).filter(p=>p.action==='SETTLE'&&p.operation===settle.operation).length,1);
        const attempts=account(t).filter(p=>p.action==='READBACK'&&p.operation===settle.operation).length;
        assert.equal(attempts,1); // Intercepted packets count only on delivery to the Worker.
        return {moving:true,sameTimeline:kind!=='spa',readbacks:1,cadence:delay,
            blockedBeforeCommit:kind==='long',globalScheduleMoved:kind==='peer',droppedWakes};
    }

    await t.tick(30000);
    if(ack)await staleWake(t,ack);
    if(receipt)await staleWake(t,receipt);
    t.video.paused=false;
    t.go();
    await t.tick(30500);
    assert.equal(t.h.requests.length,2);
    assert.equal(t.h.injections.length,1);
    assert.equal(animations(t),1);
    assert.equal(retired(t),false);
    if(['uncommitted','abort'].includes(kind)){
        assert.equal(receipt?.status,'UNKNOWN_DENY');
        assert.equal(readRow(t,settle).active,true);
    }
    if(kind==='legacy')assert.equal(receipt?.status,'UNKNOWN_DENY');
    return {moving:false,readbacks:1,successorData:0};
}

async function markerFailure(shell){
    let failed=0;
    const t=await scene(shell,{editContent(packet){
        if(packet.kind==='D_ACCOUNT'&&packet.action==='INVOCATION'&&packet.operation.endsWith(':READ:2')){
            failed++;
            throw Error('fixture invocation marker send failure');
        }
        return packet;
    }});
    await aligned(t);
    await t.tick(1000);
    assert.equal(failed,1);
    assert.equal(t.h.requests.length,1);
    const begun=account(t).findLast(p=>p.action==='BEGIN');
    const row=readRow(t,begun);
    assert.equal(row.active,true);
    assert.equal(row.stage,'UNKNOWN');
    assert.equal(await noise(t,begun,'EXCLUDED_FETCH',9908),'UNKNOWN_DENY');
    assert.equal(account(t).filter(p=>p.action==='READBACK'&&p.operation===begun.operation).length,0);
    return {fetch:0,active:true,unknown:true};
}

async function run(shell,{cd3abr=false,priorPauseShell=shell}={}){
    const cases={};
    if(cd3abr){
        for(const kind of ['readbackFirst','ackFirst','long','peer','spa','uncommitted','abort','legacy','deadline','lateReceipt','portLoss'])
            cases['independent_'+kind]=await independentSettlement(shell,kind);
        cases.markerFailure=await markerFailure(shell);
        cases.beginCloseOrdering=await withheldBegin(shell,'spa',{pendingBegin:true});
    }else
    for(const kind of ['retire','peer','race','uncommitted','missing','late','disconnected'])
        cases['readback_'+kind]=await withheldSettle(shell,kind);
    cases.beginSpa=await withheldBegin(shell,'spa');
    cases.beginPause=await withheldBegin(priorPauseShell,'pause');
    cases.beginLost=await withheldBegin(shell,'spa',{ambiguous:true});
    cases.beginUndelivered=await withheldBegin(shell,'spa',{undelivered:true});
    cases.actualFetch=await fetchInvoked(shell);
    cases.syncThrow=await fetchInvoked(shell,true);
    return cases;
}
async function duplicateProof(contentCode,makeShell){
    const from='const returned = observeSource(() => audit.receive(event, proof));';
    assert.equal(contentCode.split(from).length,2);
    const changed=contentCode.replace(from, 'const returned = observeSource(() => {'+
        'if(preBegin?.outcome==="POST_BEGIN_NO_FETCH")audit.receive(event,proof);return audit.receive(event,proof);});');
    return withheldBegin(makeShell(changed),'spa',{proofFault:true});
}
module.exports={run,duplicateProof,priorLateWake:shell=>independentSettlement(shell,'long',true)};
