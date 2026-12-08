'use strict';

const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict');
function compile(file,source) {
    const fixture=new Module(file,module);
    fixture.filename=file;
    fixture.paths=Module._nodeModulePaths(path.dirname(file));
    fixture._compile(source,file);
    return fixture.exports;
}
function patch(source, from, to){assert.equal(source.split(from).length,2,from);return source.replace(from,()=>to);}
const d0=require('./d10-r4-d0-fixture.cjs');
function instrument(contentCode,wrongBinding=false){
let tracked=d0.instrument(contentCode,{predicates:false});
tracked=patch(tracked,"if (!available(seekAuthority, 'REANCHOR') || !capability('REANCHOR', f)) {","if (!globalThis.authResult(reason,'available',available(seekAuthority,'REANCHOR'),f.ready) || !globalThis.authResult(reason,'capability',capability('REANCHOR',f),f.ready)) {");
tracked=patch(tracked,"const retain = available(seekAuthority, 'REANCHOR') && !f.seeking && !foregroundActive;","const retain = available(seekAuthority, 'REANCHOR') && !f.seeking && !foregroundActive; globalThis.authResult(reason,'retain',retain,f.ready);");
tracked=patch(tracked,"reanchorRead: timing && replaySeekEvidence?'SUPPORTED':'UNKNOWN',","reanchorRead: globalThis.authTiming(path,timing,replaySeekEvidence)?'SUPPORTED':'UNKNOWN',");

tracked=patch(tracked,"currentBinding: b, consumedRegistry: registry }).ok;","currentBinding: b, consumedRegistry: registry });");
tracked=patch(tracked,"            return control.inspectAuthorityRequestEligibility({ authority: value, expectedKind: type,","            const checked=control.inspectAuthorityRequestEligibility({ authority: value, expectedKind: type,");
tracked=patch(tracked,"currentBinding: b, consumedRegistry: registry });\n        }\n        function capability","currentBinding: b, consumedRegistry: registry });\n            return globalThis.authInspection(type,!!value,checked);\n        }\n        function capability");
 if(wrongBinding)tracked=patch(tracked,"currentBinding: b, consumedRegistry: registry });\n            return globalThis.authInspection",
     "currentBinding: globalThis.authBinding(type,b), consumedRegistry: registry });\n            return globalThis.authInspection");
 return tracked;
}
const {scene}=require('./d10-b0-fixture.cjs');
const {payload}=require('./d10-a1-test.cjs');
const {inject}=require('./d5-test.cjs');
const tokenResponse=(index,seek=true)=>{
 const body=payload('fixture-next-'+index,[0,500]);
 if(seek)body.continuationContents.liveChatContinuation.continuations.push({playerSeekContinuationData:{continuation:'anchor-'+index}});
 return body;
};
function observe(shell) {
 let stage='', rows=[];
 const wrapper=d0.witness(shell);
 return {rows,wrapper,mark(name){stage=name;wrapper.mark(name);},shell:opts=>wrapper.wrapped({...opts,configure(env){
   opts.configure?.(env);env.realm.authResult=(reason,check,pass,ready)=>{rows.push([stage,reason,check,pass,ready]);return pass;};
   env.realm.authInspection=(type,present,result)=>{if(type==='REANCHOR'&&stage)rows.push([stage,'inspect',present,result.reason]);return result.ok;};
   env.realm.authBinding=(type,binding)=>type==='REANCHOR'&&stage==='EXIT'?{...binding,revision:binding.revision+1}:binding;
   env.realm.authTiming=(type,timing,evidence)=>{if(type==='REANCHOR'&&stage)rows.push([stage,'timing',timing,evidence]);return timing&&evidence;};
 }})};
}
function effects(t){
 const accounts=t.messages('D_ACCOUNT'),req=t.h.requests;
 return {counts:[[...t.db.rows.values()].filter(row=>row.kind==='DATA').length,t.h.injections.length,
 accounts.filter(p=>p.action==='CLAIM').length,accounts.filter(p=>p.action==='BEGIN').length,req.length,t.launches.filter(x=>x==='liveflow-danmaku').length],
 duplicates:req.length-new Set(req.map(r=>JSON.parse(r.init.body).continuation)).size,public:t.publications.length,
 settlement:t.accountingRows().filter(row=>row.kind==='READ').map(row=>[row.stage,row.classification])};
}
async function direct(shell,kind){
 const o=observe(shell);
 let duration=600;
 const s=await scene(o.shell,{position:['consumed','fresh','replacement'].includes(kind)?30:0,configure(h,realm){
   Object.defineProperty(realm.HTMLMediaElement.prototype,'duration',{configurable:true,get(){return duration;}});
 }});
 const reports=[];
 const snap=label=>{s.snap(label);const {phase,reason,control,consumed,reads,animationStarts}=s.reports.at(-1);reports.push({label,phase,reason,control,consumed,reads,animationStarts});};
 const shifted=['consumed','fresh','replacement'].includes(kind);
 await s.answer(0,[0,500],{seek:kind!=='missing',delay:kind==='waitAccounting'?10000:1000});
 if(shifted){
   await s.tick(1000);
   await s.answer(1,[30000,30500],{seek:kind==='fresh'||kind==='replacement'});
   await s.tick(2000);if(s.h.requests[2])await s.answer(2,[30000,30500],{seek:kind==='replacement'});
 }
 if(['waitAccounting','dispatched','unknown'].includes(kind))await s.tick(1000);
 snap('before');
 o.mark('ENTER');o.wrapper.block();s.ad(true);await s.tick(shifted?2100:(['waitAccounting','dispatched','unknown'].includes(kind)?1100:200),'yt-page-data-updated');snap('ad');
 if(kind==='dispatched'){await s.answer(1,[0,500]);snap('settled-discard');}
 if(kind==='unknown'){s.h.requests[1].reject(Error('test transport'));await s.flush();snap('failed-dispatch');}
 if(kind==='wait'){s.video.readyState=0;duration=NaN;}
 if(kind==='readyWait'){s.video.readyState=0;}
 if(kind==='capability'){duration=NaN;}
 if(kind==='ended'){s.video.ended=true;s.video.readyState=0;}
 if(kind==='unknownReady'){s.video.readyState=NaN;duration=NaN;}
 s.ad(false);o.mark('EXIT');
 const before=s.h.requests.length;
 await s.tick(kind==='waitAccounting'?10000:3000,'canplay');snap('exit');
 if(kind==='wait'||kind==='readyWait'){
   s.video.readyState=4;duration=600;
   o.mark('READY');await s.tick(3200,'canplay');snap('ready');
 }
 if(kind==='unknown'){await s.tick(40000,'canplay');snap('later');s.go();await s.tick(41000);assert.equal(s.h.injections.length,1);assert.ok(!s.diagnostics.some(row=>row[3]==='RETIREMENT_COMPLETED'));snap('successor-blocked');}
 const progress=s.h.requests.length>before;
 if(kind==='fresh'||kind==='replacement'){
   const body=JSON.parse(s.h.requests[before]?.init.body??'{}');
   assert.ok(Object.hasOwn(body,'currentPlayerState'));
   assert.equal(body.continuation,'fixture-seek-'+(kind==='fresh'?1:2));
 }
 if(progress){
   const seq=before;
   o.wrapper.allow(seq);await s.answer(seq,shifted?[30000,30500]:[0,500]);snap('response');
 }
 if(kind==='repeated'){
   assert.equal(s.h.requests.length,3);
   await s.answer(2,[0,500],{delay:5000});
   const beforeSecond=effects(s).counts[5];
   o.wrapper.block();o.mark('ENTER_2');s.ad(true);await s.tick(3100,'yt-page-data-updated');
   assert.equal(s.h.requests.length,3);
   s.video.readyState=0;s.ad(false);o.mark('WAIT_2');await s.tick(3200,'canplay');
   assert.equal(s.h.requests.length,3);
   s.video.readyState=4;o.mark('READY_2');await s.tick(9000,'canplay');
   assert.equal(s.h.requests.length,4);
   assert.equal(JSON.parse(s.h.requests[3].init.body).continuation,'fixture-seek-2');
   o.wrapper.allow(3);await s.answer(3,[0,500]);snap('response-2');
   assert.equal(s.reports.at(-1).animationStarts,beforeSecond+1);
   assert.equal(o.rows.filter(row=>row[1]==='AD_EXIT'&&row[2]==='available').length,2);
   assert.equal(s.messages('D_SOURCE_ADMITTED').length,1);
 }
 return {reports,checks:o.rows,counts:effects(s),stale:o.wrapper.stale(),progress};
}
const crossFile=require.resolve('./d10-r-discrimination-fixture.cjs');
let source=fs.readFileSync(crossFile,'utf8').replaceAll('\r\n','\n');
source=patch(source,"        media:()=>control==='invalidTiming'?NaN:600,","        media:()=>control==='invalidTiming'?NaN:600,configure({h}){ if(modes.capture)inject(h,({watch,chat})=>{watch.currentVideoEndpoint.watchEndpoint.videoId=target;chat.isReplay=mode;chat.continuations[0].reloadContinuationData.continuation='fixture-seed-'+target;}); },");
const cross=compile(crossFile,patch(source,"    return {classification:'PASS',data:rows.length,main:t.h.injections.length,read:2,animation:2,","    if(modes.capture)return t;\n    return {classification:'PASS',data:rows.length,main:t.h.injections.length,read:2,animation:2,"));
async function successor(currentShell){
 const o=observe(currentShell);
 // Only the successor bootstrap is furnished with a fresh distinct Seek authority.
 const shell=opts=>o.shell({...opts,configure(env){
   opts.configure?.(env);
   const answer=env.h.answer;
   env.h.answer=(index,body)=>answer(index,index<=1?tokenResponse(index,index===1):body);
 }});
 const t=await cross.crossTarget(shell,'lag',true,null,{fromReplay:true,toReplay:true,capture:true});
 assert.equal(t.messages('D_SOURCE_ADMITTED').length,2);
 const row=t.diagnostics.findIndex(x=>x[3]==='RETIREMENT_COMPLETED');
 assert.ok(row>=0&&t.diagnostics.findLastIndex(x=>x[3]==='DATA_SENT')>row);
 o.mark('ENTER');o.wrapper.block();t.h.f.value(t.h.r.player).classes.add('ad-showing');t.h.advanceClock(3700);t.emit('yt-page-data-updated');await t.flush();
 o.mark('EXIT');t.h.f.value(t.h.r.player).classes.delete('ad-showing');t.h.advanceClock(5000);t.emit('canplay');await t.flush();
 const before=t.h.requests.length; assert.equal(before,3);assert.equal(JSON.parse(t.h.requests[2].init.body).continuation,'anchor-1');
 o.wrapper.allow(2);await t.h.answer(2,tokenResponse(2));await t.flush();
 return {checks:o.rows,counts:effects(t),fullL1:true,stale:o.wrapper.stale(),admitted:t.messages('D_SOURCE_ADMITTED').length};
}

async function actualNoDebit(shell){
 const o=observe(shell);
 const t=await scene(o.shell,{configure(h){
   const execute=h.api.scripting.executeScript;
   h.api.scripting.executeScript=async req=>{
     const rows=await execute(req);rows[0].documentId=req.target.documentIds[0];return rows;
   };
 }});
 await t.answer(0,[0,500]);t.video.paused=true;await t.tick(200,'pause');
 const port=t.h.api.runtime.connect({name:'lf-d-secure-data-v1'});
 const peer=t.pairs.at(-1),generation='b'.repeat(32),operation=generation+':READ:1';
 peer.worker.sender.tab={id:17};peer.worker.sender.documentId='c'.repeat(32);
 await t.flush();port.postMessage({kind:'D_DATA',operationId:generation,sourceId:generation,targetId:'target'});await t.flush();
 assert.ok(peer.replies.some(p=>p.replayReady===true));
 port.postMessage({kind:'D_SOURCE_ADMITTED',generation,targetId:'target',mode:'replay'});await t.flush();
 const send=async(action,requestId)=>{port.postMessage({kind:'D_ACCOUNT',generation,operation,requestId,action,mode:'replay'});await t.flush();return peer.replies.find(p=>p.requestId===requestId)?.status;};
 await t.tick(1001);
 assert.equal(await send('CLAIM',71),'COMMITTED');
 t.video.paused=false;await t.tick(1100,'playing');
 const own=t.pairs[0].sent.filter(p=>p.action==='CLAIM').at(-1);
 assert.equal(t.pairs[0].replies.find(p=>p.requestId===own.requestId)?.status,'NO_DEBIT');
 const before=effects(t);
 assert.deepEqual(before.counts.slice(3,5),[1,1]);
 o.mark('ENTER');o.wrapper.block();t.ad(true);await t.tick(1200,'yt-page-data-updated');
 assert.equal(t.h.requests.length,1);
 assert.equal(await send('NO_EMISSION',72),'COMMITTED');
 o.mark('EXIT');t.ad(false);await t.tick(2400,'canplay');
 assert.equal(t.h.requests.length,2);
 assert.ok(!t.pairs[0].sent.some(p=>p.action==='BEGIN'&&p.operation===own.operation));
 o.wrapper.allow(1);await t.answer(1,[0,500]);await t.flush();
 return {checks:o.rows,before,counts:effects(t),stale:o.wrapper.stale()};
}

async function waitLifecycle(shell,kind){
    const o=observe(shell);
    let duration=600;
    const t=await scene(o.shell,{configure(_h,realm){
        Object.defineProperty(realm.HTMLMediaElement.prototype,'duration',{configurable:true,get(){return duration;}});
    }});
    await t.answer(0,[0,500]);
    o.wrapper.block();o.mark('AD');t.ad(true);await t.tick(200,'yt-page-data-updated');
    const baseline=effects(t).counts;
    t.video.readyState=0;duration=NaN;t.ad(false);o.mark('WAIT');
    await t.tick(350,'canplay');await t.tick(400,'canplay');
    t.snap('waiting');
    assert.equal(t.reports.at(-1).phase,'WAITING_MEDIA',kind);
    assert.deepEqual(effects(t).counts,baseline,kind);
    if(kind==='readvertise'){
        t.ad(true);await t.tick(500,'yt-page-data-updated');
        t.ad(false);await t.tick(600,'canplay');
    }
    if(kind==='pause'){
        t.video.paused=true;await t.tick(500,'pause');
        t.video.paused=false;await t.tick(600,'playing');
    }
    assert.deepEqual(effects(t).counts,baseline,kind);
    assert.equal(o.rows.filter(row=>row[0]==='WAIT'&&row[1]==='inspect').length,0,kind);
    o.mark('INTERRUPT');
    if(kind==='seek'){t.video.seeking=true;await t.tick(650,'seeking');}
    if(kind==='hidden'){t.hidden(true);await t.tick(650,'visibilitychange');}
    if(kind==='navigation'){t.go();await t.tick(650);}
    if(kind==='port'){t.pairs[0].client.disconnect();await t.flush();}
    const gaps={
        watch:[t.h.f.document,'ytd-watch-flexy'],
        player:[t.h.f.watch,'#movie_player, .html5-video-player'],
        video:[t.h.r.player,'video.html5-main-video, video']
    };
    if(gaps[kind]){
        const [parent,selector]=gaps[kind];
        const node=t.h.f.value(parent);
        assert.equal(node.queries[selector].length,1,kind);
        node.queries[selector]=[];
        await t.tick(650,'yt-page-data-updated');
    }
    assert.equal(effects(t).counts[4],1,kind);
    if(gaps[kind]||['navigation','port'].includes(kind)){
        t.snap('invalidated');
        assert.equal(t.reports.at(-1).phase,'TERMINAL',kind);
        await t.tick(700,'canplay');
        assert.equal(effects(t).counts[4],1,kind);
        assert.equal(o.rows.filter(row=>row[1]==='AD_EXIT').length,0,kind);
        return {phase:'TERMINAL',counts:effects(t)};
    }
    if(kind==='seek'||kind==='hidden'){
        t.snap('priority');
        const status=t.reports.at(-1);
        assert.ok(kind==='seek'?['SEEKING','TERMINAL'].includes(status.phase):['HIDDEN','TERMINAL'].includes(status.phase),kind);
        assert.equal(o.rows.filter(row=>row[1]==='AD_EXIT').length,0,kind);
        return {phase:status.phase,counts:effects(t)};
    }
    duration=600;t.video.readyState=4;o.mark('READY');
    await t.tick(1200,'canplay');
    assert.equal(t.h.requests.length,2,kind);
    assert.equal(JSON.parse(t.h.requests[1].init.body).continuation,'fixture-seek-0');
    assert.equal(t.messages('D_SOURCE_ADMITTED').length,1);
    await t.tick(1250,'canplay');
    assert.equal(o.rows.filter(row=>row[1]==='AD_EXIT'&&row[2]==='available').length,1,kind);
    o.wrapper.allow(1);await t.answer(1,[0,500]);await t.flush();
    return {phase:'RESUMED',counts:effects(t)};
}

async function verify(candidate,baseline,adapter){
    const shellFor=built=>adapter.exports({...built,contentCode:instrument(built.contentCode)});
    const red=await direct(shellFor(baseline),'wait');
    assert.deepEqual(red.counts.counts,[1,1,1,1,1,1]);
    assert.equal(red.reports.at(-1).reason,'REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE');
    const shell=shellFor(candidate);
    const cases={};
    for(const name of ['normal','readyWait','wait','capability','missing','consumed','dispatched','unknown','ended','unknownReady','repeated'])
        cases[name]=await direct(shell,name);
    cases.successor=await successor(shell);
    cases.actualNoDebit=await actualNoDebit(shell);
    for(const [name,row] of Object.entries(cases)){
        assert.equal(row.counts.duplicates,0,name);
        assert.equal(row.counts.public,0,name);
        assert.equal(row.stale,0,name);
    }
    for(const kind of ['normal','readyWait','wait'])assert.deepEqual(cases[kind].counts.counts,[1,1,3,3,3,2]);
    const green=cases.wait;
    assert.equal(green.reports.find(row=>row.label==='exit').phase,'WAITING_MEDIA');
    assert.equal(green.reports.find(row=>row.label==='exit').control,'SUSPENDED');
    assert.ok(!green.checks.some(row=>row[0]==='EXIT'&&row[1]==='inspect'));
    for(const kind of ['capability','missing','consumed','unknownReady'])
        assert.equal(cases[kind].reports.at(-1).reason,'REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE',kind);
    assert.equal(cases.ended.counts.counts[4],1);
    assert.equal(cases.unknown.counts.counts[4],2);
    assert.ok(cases.unknown.counts.settlement.some(row=>row[0]==='UNKNOWN'));
    const lifecycle={};
    for(const kind of ['readvertise','pause','seek','hidden','navigation','port','watch','player','video'])
        lifecycle[kind]=await waitLifecycle(shell,kind);
    const foreign=await direct(adapter.exports({...candidate,contentCode:instrument(candidate.contentCode,true)}),'normal');
    assert.deepEqual(foreign.counts.counts,[1,1,1,1,1,1]);
    assert.equal(foreign.reports.at(-1).reason,'REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE');
    assert.ok(foreign.checks.some(row=>row[1]==='inspect'&&row[2]===true&&row[3]==='POLICY_DENIED'));
    return {red,cases,lifecycle,foreign};
}

module.exports={verify};
