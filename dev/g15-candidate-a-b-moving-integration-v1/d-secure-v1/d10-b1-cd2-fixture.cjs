'use strict';
const assert = require('node:assert/strict');
const {scene,aligned} = require('./d10-b0-fixture.cjs');
const {payload,setup} = require('./d10-a1-test.cjs');
const starts=t=>t.launches.filter(name=>name==='liveflow-danmaku').length;
const action=t=>t.pairs[0].sent.filter(row=>row.kind==='D_ACCOUNT');
const saw=(t,value)=>t.diagnostics.some(row=>row[3]===value);
const encode=value=>new TextEncoder().encode(value);

async function navigationBody(shell, kind) {
    let body, cancelled=0;
    const account=new Map();
    const t=await scene(shell,{
        editContent(packet){
            if(packet.kind==='D_ACCOUNT')account.set(packet.requestId,packet);
            return packet;
        },
        editWorker(packet){
            if(['ambiguous','ackTimeout'].includes(kind)&&packet.kind==='D_ACCOUNT_RESULT'&&account.get(packet.requestId)?.action==='SETTLE'
                &&account.get(packet.requestId).operation.endsWith(':READ:2'))return kind==='ackTimeout'?null:{...packet,status:'UNKNOWN_DENY'};
            return packet;
        }
    });
    await aligned(t);
    await t.tick(1000);
    assert.equal(t.h.requests.length,2);
    const completion=JSON.stringify(payload('discarded',[0,1000]));
    const stream=new ReadableStream({
        start(controller){body=controller; controller.enqueue(encode(completion.slice(0,40)));},
        cancel(){cancelled++;}
    });
    t.h.requests[1].resolve(new Response(stream));
    await t.flush();
    const oldStarts=starts(t);
    if(kind==='seekThenNavigation'){t.video.seeking=true;await t.tick(1100,'seeking');}
    t.go();await t.tick(1200);
    assert.equal(t.h.injections.length,1);
    assert.equal(t.h.requests.length,2);
    assert.equal(cancelled,0,'ordinary navigation should leave the original body open before deadline');
    if(kind==='disconnect'||kind==='restart'){
        t.pairs[0].client.disconnect();
        await t.flush();
        assert.equal(cancelled,1);
        if(kind==='restart'){
            const fresh=await setup(shell,{existingDB:t.db});
            const old=action(t).findLast(row=>row.action==='BEGIN');
            fresh.pairs[0].client.postMessage({kind:'D_ACCOUNT',generation:old.generation,operation:old.operation,
                action:'SETTLE',delay:0,requestId:9000});
            await fresh.flush();
            assert.equal(fresh.pairs[0].replies.find(row=>row.requestId===9000)?.status,'UNKNOWN_DENY');
        }
    }else if(['valid','seekThenNavigation','ambiguous','ackTimeout'].includes(kind)){
        body.enqueue(encode(completion.slice(40)));body.close();
    }else if(kind==='utf8'){
        body.enqueue(new Uint8Array([0xc3,0x28]));body.close();
    }else if(kind==='json'){
        body.close();
    }else if(kind==='streamError'){
        body.error(Error('fixture body failure'));
    }else if(kind==='limit'){
        body.enqueue(new Uint8Array(1048576));body.close();
    }
    await t.flush();
    if(kind==='valid'||kind==='seekThenNavigation'){
        t.video.seeking=false;
        assert.equal(t.h.injections.length,2);
        assert.ok(saw(t,'RETIREMENT_COMPLETED'));
        assert.equal(saw(t,'AUDIT_RECEIPT_UNKNOWN'),false);
        assert.equal(saw(t,'PROOF_UNFINALIZED_OR_FOREIGN'),false);
        const sent=t.pairs[0].sent;
        const revokedAt=sent.findIndex(row=>row.kind==='D_SOURCE_REVOKED');
        const settledAt=sent.findLastIndex(row=>row.kind==='D_ACCOUNT'&&row.action==='SETTLE');
        const began=sent.findLast(row=>row.kind==='D_ACCOUNT'&&row.action==='BEGIN');
        assert.ok(revokedAt>=0&&settledAt>revokedAt);
        assert.equal(sent[settledAt].generation,began.generation);
        assert.equal(sent[settledAt].operation,began.operation);
        assert.equal(t.pairs[0].replies.find(row=>row.requestId===sent[settledAt].requestId)?.status,'COMMITTED');
        assert.equal(starts(t),oldStarts);
        await t.tick(2500,'playing');
        assert.equal(t.h.requests.length,3);
        await t.answer(2,[0,500]);
        assert.equal(starts(t),oldStarts+1);
        return {revokedSettle:true,staleStarts:0,successorMoving:true};
    }
    if(kind==='timeout'){
        await t.tick(15999);
        assert.equal(cancelled,0);
        await t.tick(16000);
        assert.equal(cancelled,1,'original deadline must abort the active reader');
    }
    await t.tick(30000,'playing');
    assert.equal(t.h.injections.length,1,kind);
    assert.equal(t.h.requests.length,2,kind);
    assert.equal(starts(t),oldStarts,kind);
    assert.equal(saw(t,'RETIREMENT_COMPLETED'),false,kind);
    if(!['ambiguous','ackTimeout'].includes(kind))assert.ok(t.accountingRows().some(row=>row.kind==='READ'&&row.classification==='EMISSION_UNKNOWN'));
    return {staleStarts:0,successorData:0,cancelled};
}

async function peerAfterSettlement(shell) {
    const t=await scene(shell,{configure(h){
        const execute=h.api.scripting.executeScript;
        h.api.scripting.executeScript=async request=>{
            const rows=await execute(request);
            rows[0].documentId=request.target.documentIds[0];
            return rows;
        };
    }});
    await aligned(t);await t.tick(1000);
    t.video.seeking=true;await t.tick(1100,'seeking');
    const client=t.h.api.runtime.connect({name:'lf-d-secure-data-v1'});
    const peer=t.pairs.at(-1),generation='b'.repeat(32);
    peer.worker.sender.tab={id:17};
    peer.worker.sender.documentId='c'.repeat(32);
    await t.flush();
    client.postMessage({kind:'D_DATA',operationId:generation,sourceId:generation,targetId:'target'});
    await t.flush();
    assert.ok(peer.replies.some(p=>p.kind==='D_RESULT'&&p.replayReady===true));
    client.postMessage({kind:'D_SOURCE_ADMITTED',generation,targetId:'target',mode:'replay'});
    await t.flush();
    async function transact(action,requestId,expected){
        client.postMessage({kind:'D_ACCOUNT',generation,operation:generation+':READ:1',action,requestId,
            ...(action==='SETTLE'?{delay:1000}:{mode:'replay'})});
        await t.flush();
        assert.equal(peer.replies.find(row=>row.requestId===requestId)?.status,expected);
    }
    await transact('CLAIM',1,'NO_DEBIT');
    await t.answer(1,[0,500]);
    assert.equal(starts(t),1);
    await t.tick(2500);
    await transact('CLAIM',2,'COMMITTED');
    await transact('BEGIN',3,'COMMITTED');
    await transact('SETTLE',4,'COMMITTED');
    assert.equal(t.h.requests.length,2);
    return {whileOldDispatched:'NO_DEBIT',afterExactSettle:'COMMITTED'};
}

async function rejectDiscard(contentCode, makeShell) {
    const tests=[
        ['noDispatchWitness','ticket.dispatch=Object.freeze({operation,epoch,portCurrent});','void operation;'],
        ['foreign','audit.discarded=Object.freeze({ticket,owner:','audit.discarded=Object.freeze({ticket:{},owner:'],
        ['duplicate','const returned = observeSource(() => audit.receive(event, proof));',
            'const returned = observeSource(() => {if(discarded)audit.receive(event,proof);return audit.receive(event,proof);});'],
        ['missing','const returned = observeSource(() => audit.receive(event, proof));',
            'const returned = observeSource(() => {if(!discarded)return audit.receive(event,proof);});']
    ];
    const checked={};
    for(const [name,from,to] of tests){
        assert.equal(contentCode.split(from).length,2,name);
        const t=await scene(makeShell(contentCode.replace(from,()=>to)));
        await aligned(t);await t.tick(1000);
        t.go();await t.tick(1200);
        await t.answer(1,[0,500]);
        await t.tick(25000);
        assert.equal(t.h.injections.length,1,name);
        assert.equal(t.h.requests.length,2,name);
        assert.equal(starts(t),1,name);
        assert.equal(saw(t,'RETIREMENT_COMPLETED'),false,name);
        checked[name]='SUCCESSOR_DENIED';
    }
    return checked;
}

async function run(shell,{cd3abr=false}={}){
    const out={};
    for(const kind of ['valid','seekThenNavigation','timeout','utf8','json','streamError','limit','ambiguous',...(cd3abr?[]:['ackTimeout']),'disconnect','restart'])
        out[kind]=await navigationBody(shell,kind);
    out.peer=await peerAfterSettlement(shell);
    const ordinary=await scene(shell);
    await aligned(ordinary);await ordinary.tick(1000);
    let body, cancelled=0;
    const stream=new ReadableStream({start(c){body=c;},cancel(){cancelled++;}});
    ordinary.h.requests[1].resolve(new Response(stream));await ordinary.flush();
    await ordinary.tick(16001);
    assert.equal(cancelled,0,'unchanged uninterrupted Sequential header policy');
    body.enqueue(encode(JSON.stringify(payload('ordinary-body',[0,500]))));body.close();
    await ordinary.flush();
    assert.equal(starts(ordinary),2);
    assert.equal(saw(ordinary,'POST_BEGIN_UNKNOWN'),false);
    out.ordinary={headerPolicyUnchanged:true};
    return out;
}
module.exports={run,rejectDiscard};
