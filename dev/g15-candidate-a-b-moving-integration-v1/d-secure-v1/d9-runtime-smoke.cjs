'use strict';
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const Module=require('node:module');
const {inject}=require('./d5-test.cjs');
const {liveWitness}=require('./d7-test.cjs');
const {ports}=require('./d9-test.cjs');
const {qualification}=require('./d9-final-evidence.json');

const root=path.resolve(__dirname,'../../..'), artifact=path.join(root,qualification.out);
const read=name=>fs.readFileSync(path.join(artifact,name));
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const entries=fs.readdirSync(artifact,{recursive:true,withFileTypes:true});
assert.ok(entries.every(e=>!e.isSymbolicLink()));
const paths=entries.filter(e=>e.isFile()).map(e=>path.relative(artifact,path.join(e.parentPath,e.name))
    .replaceAll('\\','/')).sort();
assert.deepEqual(paths,Object.keys(qualification.files));
const actual=Object.fromEntries(paths.map(name=>[name,hash(read(name))]));
assert.deepEqual(actual,qualification.files);
assert.equal(hash(JSON.stringify(actual)),qualification.artifactSha256);
const manifest=JSON.parse(read('manifest.json'));
assert.deepEqual({...manifest,name:JSON.parse(fs.readFileSync(path.join(root,'manifest.json'))).name},
    JSON.parse(fs.readFileSync(path.join(root,'manifest.json'))));
const contentCode=read('dist/content.js').toString(), workerCode=read('dist/worker.js').toString();
for(const [name,code] of [['content',contentCode],['worker',workerCode]]){
    const links=JSON.parse(code.split('};const links=')[1].split(';const cache=')[0]);
    assert.deepEqual(links,qualification.graphs[name].links);
    assert.doesNotMatch(code,/fixtureRecovery|fixtureProgress|fixtureCurrent|scheduledOpportunity|@d9-fixture-recovery/);
}

// Reuse the prior actual-bundle adapter without running its D8 test cases.
const adapterFile=path.join(__dirname,'d8-smoke.cjs');
const source=fs.readFileSync(adapterFile,'utf8').replaceAll('\r\n','\n');
const start=source.indexOf("const file = path.join(__dirname, 'host-shell-fixture.cjs');");
const end=source.indexOf('\n(async()=>{',start);
assert.ok(start>=0&&end>start);
const adapter=new Module(adapterFile,module);
adapter.filename=adapterFile;adapter.paths=module.paths;
adapter._compile("const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),Module=require('node:module');\n"+
    source.slice(start,end)+'\nmodule.exports=withBundles;',adapterFile);
const shell=adapter.exports({contentCode,workerCode,manifest});

const A='target', B='BBBBBBBBBBB', update='yt-page-data-updated';
const count=t=>({data:t.h.injections.length,read:t.h.requests.length,
    animations:t.launches.filter(x=>x==='liveflow-danmaku').length});
const outcome=(t,name)=>t.reasons.has(name);
async function setup({wrongTarget=false,errorData=false,race=false,hold=false}={}){
    let sourceTarget=A,pairs,release,interrupt=race;
    const reasons=new Set();
    const t=await shell({b2:true,measure:true,diagnostics:true,
        consoleFor:()=>Object.fromEntries(['log','info','warn','error'].map(level=>[level,(label,actor,_stage,_result,reason)=>{
            if(label!=='LF_D1')return;
            reasons.add(reason);
            // This report occurs after candidate admission and synchronously
            // before the shell mounts. No byte in the bundle is changed.
            if(interrupt&&actor==='CONTENT'&&reason==='VALID_CURRENT'){
                interrupt=false;pairs[0].client.disconnect();
            }
        }])),
        configure({h}){
            pairs=ports(h,false);
            assert.deepEqual(h.f.value(h.f.watch).queries['ytd-live-chat-frame iframe'],[]);
            inject(h,args=>{
                const player=liveWitness(args), observed=wrongTarget?B:sourceTarget;
                args.watch.currentVideoEndpoint.watchEndpoint.videoId=observed;
                player.videoDetails.videoId=observed;
                args.chat.continuations[0].reloadContinuationData.continuation='seed-'+observed;
                if(errorData)args.chat.isReplay='fixture-invalid';
            });
            if(hold){
                const execute=h.api.scripting.executeScript;
                h.api.scripting.executeScript=async request=>{
                    const result=await execute(request);
                    if(sourceTarget===A)await new Promise(done=>{release=done;});
                    return result;
                };
            }
        }});
    return {...t,pairs,reasons,source:target=>{sourceTarget=target;},release:()=>release?.()};
}
async function render(t,index,target){
    const request=t.h.requests[index];
    assert.ok(request,'READ missing');
    assert.equal(request.url,'/youtubei/v1/live_chat/get_live_chat?prettyPrint=false');
    assert.equal(request.init.method,'POST');assert.equal(request.init.credentials,'omit');
    assert.equal(JSON.parse(request.init.body).continuation,'seed-'+target);
    await t.h.answer(index,t.h.livePayload('fixture-next'));await t.flush();
    assert.equal(count(t).animations,index+1);
    assert.ok(t.client.measurementReceipt());
    assert.equal(t.publications.length,0);
}
async function move(t,target){
    t.h.advanceClock(1000);t.emit('yt-navigate-start');t.show(target);t.source(target);
    t.emit(update);await t.flush();
}
const operation=pair=>pair.sent.find(packet=>packet.kind==='D_DATA').operationId;
async function deniedClaim(t,pair,generation){
    pair.client.postMessage({kind:'D_ACCOUNT',generation,action:'CLAIM',requestId:999,operation:'fixture-probe'});
    await t.flush();
    assert.equal(pair.replies.find(packet=>packet.requestId===999)?.status,'UNKNOWN_DENY');
}
function accounting(t, data, closed, unknown=0) {
    const rows=t.accountingRows();
    assert.equal(rows.filter(r=>r.kind==='DATA'&&r.state==='SPENT').length,data);
    assert.equal(rows.filter(r=>r.kind==='READ'&&r.state==='SPENT'&&r.stage==='CLOSED').length,closed);
    assert.equal(rows.filter(r=>r.kind==='READ'&&r.state==='SPENT'&&r.stage==='UNKNOWN').length,unknown);
    assert.equal(rows.length,data+closed+unknown);
}

(async()=>{
    const results={};
    {
        const t=await setup(), first=t.pairs[0], old=operation(first);
        await render(t,0,A);
        const admission=first.sent.findIndex(p=>p.kind==='D_SOURCE_ADMITTED');
        const claim=first.sent.findIndex(p=>p.kind==='D_ACCOUNT'&&p.action==='CLAIM');
        assert.ok(admission>=0&&admission<claim);
        results.directLive=count(t);
        t.h.advanceClock(1000);t.show(B);t.source(B);t.emit('canplay');await t.flush();
        await deniedClaim(t,first,old);
        assert.deepEqual(count(t),results.directLive);
        results.staleGeneration=count(t);
        t.emit(update);await t.flush();await render(t,1,B);
        accounting(t,2,2);results.spa=count(t);
    }
    {
        const t=await setup();await render(t,0,A);
        t.pairs[0].client.disconnect();t.emit('canplay');await t.flush();
        assert.equal(t.pairs.length,2);assert.equal(t.pairs[1].sent.length,0);
        await move(t,B);await render(t,1,B);
        assert.notEqual(operation(t.pairs[0]),operation(t.pairs[1]));
        accounting(t,2,2);results.reconnect=count(t);
    }
    for(const [key, options, status] of [
        ['wrongTarget',{wrongTarget:true},'OK'],['errorData',{errorData:true},'ERROR']
    ]){
        const t=await setup(options),pair=t.pairs[0];
        assert.ok(pair.replies.some(p=>p.kind==='D_RESULT'&&p.result?.status===status));
        if(key==='wrongTarget')assert.ok(outcome(t,'DATA_TARGET_MISMATCH'));
        assert.ok(pair.sent.every(p=>p.kind!=='D_SOURCE_ADMITTED'));
        await deniedClaim(t,pair,operation(pair));
        accounting(t,1,0);results[key]=count(t);
        assert.equal(results[key].read,0);
    }
    {
        const t=await setup({hold:true}),old=t.pairs[0],oldId=operation(old);
        old.client.disconnect();t.emit('canplay');await t.flush();
        assert.equal(t.pairs.length,2);assert.equal(t.pairs[1].sent.length,0);
        old.late({kind:'D_RESULT',operationId:oldId,route:old.replies[0].route,
            result:{status:'OK',source:'C1',targetId:A,mode:'live',continuation:'fixture',context:{client:{hl:'en'}}}});
        t.release();await t.flush();
        assert.deepEqual(count(t),{data:1, read:0, animations:0});
        accounting(t,1,0);results.oldPort=count(t);
    }
    {
        const t=await setup({race:true});
        assert.ok(outcome(t,'UNMOUNTED_PORT_CLOSED'));
        assert.deepEqual(count(t),{data:1,read:0,animations:0});
        assert.equal(t.client.localState().mounted,false);
        t.emit('canplay');await t.flush();
        assert.equal(t.pairs.length,2);assert.equal(t.pairs[1].sent.length,0);
        await move(t,B);await render(t,0,B);
        assert.ok(!outcome(t,'RETIREMENT_COMPLETED'));
        accounting(t,2,1);results.unmountedRace=count(t);
    }
    {
        const t=await setup();
        t.h.requests[0].resolve(new Response(new Uint8Array(1048577)));await t.flush();
        t.h.advanceClock(1000);t.emit(update);t.emit('canplay');await t.flush();
        assert.ok(outcome(t,'POST_BEGIN_UNKNOWN'));
        assert.deepEqual(count(t),{data:1,read:1,animations:0});
        accounting(t,1,0,1);results.unknown=count(t);
    }
    console.log(JSON.stringify({pass:true,exactBundles:true,artifactSha256:qualification.artifactSha256,
        nativeIframeAbsent:true,cases:results}));
})().catch(error=>{console.error(error.message);process.exitCode=1;});
