'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Module=require('node:module');
const {inject}=require('./d5-test.cjs');
const {liveWitness}=require('./d7-test.cjs');
const A='target', B='BBBBBBBBBBB';
const red=process.argv.includes('--red');

const fixtureFile=path.join(__dirname,'host-shell-fixture.cjs');
function createShell(reader) {
    const fixture=new Module(fixtureFile,module);
    fixture.filename=fixtureFile;fixture.paths=module.paths;
    const load=Module.createRequire(fixtureFile);
    fixture.require=id=>id==='./reader.cjs'?reader:load(id);
    fixture._compile(fs.readFileSync(fixtureFile,'utf8'),fixtureFile);
    return fixture.exports.shell;
}
const shell=createShell(require(red?'./d8-reader.cjs':'./d9-reader.cjs'));
module.exports={createShell,ports};

// The shared shell fixture uses one synthetic port pair. This supplies distinct
// pairs for successive connections while retaining the real Worker listeners.
function ports(h, wrongRoute) {
    const connectListeners=new Set(), pairs=[];
    h.api.runtime.onConnect.addListener=fn=>connectListeners.add(fn);
    h.api.runtime.connect=({name})=>{
        const fromClient=new Set(),fromWorker=new Set(),cd=new Set(),wd=new Set();
        const listen=items=>({addListener:fn=>items.add(fn),removeListener:fn=>items.delete(fn)});
        const deliver=(items,value)=>queueMicrotask(()=>{for(const fn of items)fn(value);});
        let closed=false;
        const disconnect=()=>{if(closed)return;closed=true;for(const fn of cd)fn();for(const fn of wd)fn();};
        const sender={...h.workerPort.sender};
        if(wrongRoute&&pairs.length)sender.documentId='b'.repeat(32);
        const sent=[], replies=[];
        const client={onMessage:listen(fromWorker),onDisconnect:listen(cd),disconnect,
            postMessage(packet){sent.push(packet);deliver(fromClient,packet);}};
        const worker={name,sender,onMessage:listen(fromClient),onDisconnect:listen(wd),disconnect,
            postMessage(packet){replies.push(packet);deliver(fromWorker,packet);}};
        pairs.push({client,worker,sent,replies,late:packet=>deliver(fromWorker,packet)});
        deliver(connectListeners,worker);
        return client;
    };
    return pairs;
}

async function start({mutation, transport, custom=false, wrongRoute=false, holdTarget}={}) {
    let target=A, pairs, release;
    const reasons=new Set();
    const t=await shell({b2:true,measure:true,diagnostics:true,
        consoleFor:()=>Object.fromEntries(['log','info','warn','error'].map(level=>[level,(label,_actor,_stage,_result,reason)=>{
            if(label==='LF_D1')reasons.add(reason);
        }])),
        configure({h}){
            if(custom)pairs=ports(h,wrongRoute);
            inject(h,args=>{
                const player=liveWitness(args);
                args.watch.currentVideoEndpoint.watchEndpoint.videoId=target;
                player.videoDetails.videoId=target;
                args.chat.continuations[0].reloadContinuationData.continuation='seed-'+target;
                mutation?.(args);
            });
            if(transport)h.api.scripting.executeScript=async()=>{throw Error('synthetic injection failure');};
            if(holdTarget){
                const execute=h.api.scripting.executeScript;
                h.api.scripting.executeScript=async request=>{
                    const result=await execute(request);
                    if(target===holdTarget)await new Promise(done=>{release=done;});
                    return result;
                };
            }
        }
    });
    return {...t,reasons,pairs,release:()=>release?.(),source:value=>{target=value;}};
}

async function moving(t,index,target){
    const request=t.h.requests[index];
    assert.ok(request,'READ missing');
    assert.equal(request.init.credentials,'omit');
    assert.equal(JSON.parse(request.init.body).continuation,'seed-'+target);
    const payload=t.h.livePayload('fixture-next');
    await t.h.answer(index,payload);await t.flush();
    assert.ok(t.captures[index].devMeta().renderer.devState().activeDanmaku.size>0);
}
async function go(t,target,hint){
    t.emit('yt-navigate-start');t.show(target);t.source(target);
    if(hint)t.emit(hint);
    t.h.advanceClock(1000);await t.flush();
}
const update='yt-page-data-updated', finish='yt-navigate-finish';
const cases=[
    ...[update,finish].map(hint=>[hint+' alone',async()=>{
        const t=await start();await moving(t,0,A);
        await go(t,B,hint);await moving(t,1,B);
        assert.equal(t.h.injections.length,2);
        assert.ok(t.reasons.has('RETIREMENT_COMPLETED'));
    }]),
    ['media recovery without navigation completion or update',async()=>{
        const t=await start();await moving(t,0,A);
        t.h.f.value(t.h.r.video).readyState=1;
        await go(t,B,null);
        assert.equal(t.h.injections.length,1);
        t.h.f.value(t.h.r.video).readyState=4;
        t.emit('canplay');await t.flush();
        await moving(t,1,B);assert.equal(t.h.injections.length,2);
    }],
    ['route-scoped hints, TOP and ordinary ABA',async()=>{
        const t=await start();await moving(t,0,A);
        t.emit(update);t.show(null);t.emit(finish);await t.flush();
        assert.equal(t.h.injections.length,1);
        await go(t,B,update);await moving(t,1,B);
        t.show(A);t.source(A);t.emit('canplay');await t.flush();
        assert.equal(t.h.injections.length,2);assert.ok(t.reasons.has('WAIT_NAVIGATION'));
        t.h.advanceClock(2000);t.emit(finish);await t.flush();
        await moving(t,2,A);assert.equal(t.h.injections.length,3);
    }],
    ...[
      ['strict absence','WAIT_SOURCE_UPDATE',args=>{delete args.root.data;}],
      ['invalid mode','POLICY_DENIED',args=>{args.chat.isReplay='fixture-invalid';}],
      ['target mismatch','DATA_TARGET_MISMATCH',args=>{
          args.watch.currentVideoEndpoint.watchEndpoint.videoId=B;args.root.__data.playerData.videoDetails.videoId=B;
      }],
      ['injection unavailable','TRANSPORT_UNKNOWN',undefined,true]
    ].map(([label,reason,mutation,transport])=>[label,async()=>{
        const t=await start({mutation,transport});
        assert.ok(t.reasons.has(reason),reason);
        for(const event of [update,finish,update,'canplay'])t.emit(event);
        await t.flush();assert.equal(t.h.requests.length,0);
        assert.equal(t.accountingRows().filter(r=>r.kind==='DATA').length,1);
    }]),
    ['failed DATA row cannot qualify an account request',async()=>{
        const t=await start({custom:true,mutation:args=>{args.chat.isReplay='fixture-invalid';}});
        const pair=t.pairs[0], generation=pair.sent.find(request=>request.kind==='D_DATA').operationId;
        pair.client.postMessage({kind:'D_ACCOUNT',requestId:999,generation,action:'CLAIM',operation:'fixture-read'});
        await t.flush();
        assert.equal(pair.replies.find(packet=>packet.requestId===999)?.status,'UNKNOWN_DENY');
        assert.deepEqual(t.accountingRows().map(row=>row.kind),['DATA']);
    }],
    ['pending A cannot be bypassed by B hints',async()=>{
        const t=await start();
        assert.equal(t.h.requests.length,1);
        await go(t,B,update);t.emit(finish);await t.flush();
        assert.ok(t.reasons.has('WAIT_L1'));
        assert.equal(t.h.injections.length,1);
        assert.equal(t.h.requests.length,1);
    }],
    ['delayed B cannot publish after C',async()=>{
        const C='CCCCCCCCCCC',t=await start({holdTarget:B});await moving(t,0,A);
        await go(t,B,update);t.emit(finish);await t.flush();
        assert.equal(t.h.injections.length,2);
        await go(t,C,finish);t.emit(update);await t.flush();
        assert.equal(t.h.requests.length,1);
        t.release();await t.flush();
        assert.ok(t.reasons.has('STALE_GENERATION'));
        assert.equal(t.h.injections.length,3);
        await moving(t,1,C);
    }],
    ['exact route reconnect after settled A then B',async()=>{
        const t=await start({custom:true});await moving(t,0,A);
        t.pairs[0].client.disconnect();
        for(const event of ['canplay',update,finish])t.emit(event);
        await t.flush();assert.equal(t.pairs.length,2);
        assert.equal(t.h.requests.length,1);assert.equal(t.h.injections.length,1);
        await go(t,B,update);await moving(t,1,B);
        assert.equal(t.pairs[0].sent.filter(p=>p.kind==='D_DATA').length,1);
        assert.equal(t.pairs[1].sent.filter(p=>p.kind==='D_DATA').length,1);
    }],
    ['reject different browser route after reconnect',async()=>{
        const t=await start({custom:true,wrongRoute:true});await moving(t,0,A);
        t.pairs[0].client.disconnect();t.emit('canplay');await t.flush();
        assert.equal(t.pairs.length,2);assert.ok(t.reasons.has('ROUTE_MISMATCH'));
        assert.equal(t.pairs[1].sent.length,0);assert.equal(t.h.requests.length,1);
    }],
    ['late old-port DATA does not replay or publish',async()=>{
        const t=await start({custom:true,holdTarget:A});
        assert.equal(t.h.injections.length,1);
        const old=t.pairs[0], request=old.sent.find(packet=>packet.kind==='D_DATA');
        old.client.disconnect();t.emit('canplay');t.emit(update);await t.flush();
        assert.equal(t.pairs.length,2);assert.equal(t.pairs[1].sent.length,0);
        old.late({kind:'D_RESULT',operationId:request.operationId,route:old.replies[0].route,
            result:{status:'OK',source:'C1',targetId:A,mode:'live',continuation:'fixture',context:{client:{hl:'en'}}}});
        t.release();await t.flush();
        assert.equal(t.h.injections.length,1);assert.equal(t.h.requests.length,0);
    }]
];

if(require.main===module)(async()=>{
    let failed=0;
    for(const [name,run]of cases){
        try{await run();console.log(name+' PASS');}
        catch(e){failed++;console.log(name+' FAIL: '+e.message);}
    }
    console.log(JSON.stringify({cases:cases.length,failed}));process.exitCode=failed?1:0;
})().catch(e=>{console.error(e.message);process.exitCode=1;});
