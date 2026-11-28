'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const {inject} = require('./d5-test.cjs');

function liveWitness({chat,root}) {
    delete chat.isReplay;
    const player = {
        videoDetails:{videoId:'target',isLive:true,isLiveContent:true},
        microformat:{playerMicroformatRenderer:{liveBroadcastDetails:{isLiveNow:true}}}
    };
    root.__data = {playerData:player};
    return player;
}
module.exports = {liveWitness};

if (require.main === module) {
    const file = path.join(__dirname,'host-shell-fixture.cjs');
    const fixture = new Module(file,module);
    fixture.filename=file; fixture.paths=module.paths;
    const load=Module.createRequire(file);
    const red=process.argv.includes('--red');
    fixture.require=id=>id==='./reader.cjs' ? load(red?'./d6-reader.cjs':'./d7-reader.cjs') : load(id);
    fixture._compile(fs.readFileSync(file,'utf8'),file);
    const endpoint='/youtubei/v1/live_chat/get_live_chat?prettyPrint=false';
    async function run(change, expectRead, explicit, wrongDocument=false, lateTarget=false) {
        let calls=0;
        const t=await fixture.exports.shell({b2:true,measure:true,diagnostics:true,configure({h}){
            // The existing D shell tests run with no mounted Native child.
            inject(h, args=>{
                const player=explicit===undefined?liveWitness(args):null;
                if(explicit!==undefined)args.chat.isReplay=explicit;
                change(args,player,()=>{calls++;});
            });
            if(wrongDocument||lateTarget){
                const execute=h.api.scripting.executeScript;
                h.api.scripting.executeScript=async request=>{
                    const result=await execute(request);
                    if(wrongDocument)result[0].documentId='different-fixture-document';
                    if(lateTarget)h.f.document.URL='https://www.youtube.com/watch?v=BBBBBBBBBBB';
                    return result;
                };
            }
        }});
        assert.equal(calls,0,'page getter was invoked');
        assert.equal(t.h.injections.length,1,'DATA1');
        assert.equal(t.h.requests.length,expectRead?1:0,'READ count after initial DATA');
        if(expectRead){
            const request=t.h.requests[0];
            assert.ok(request.url.endsWith(endpoint));
            assert.equal(request.init.method,'POST');
            assert.equal(request.init.credentials,'omit');
            assert.equal(t.bodySerializations(),1);
            const payload=t.h.livePayload('synthetic-next');
            await t.h.answer(0,payload);
            await t.flush();
            assert.ok(t.captures[0].devMeta().renderer.devState().activeDanmaku.size>0);
            assert.ok(t.client.measurementReceipt());
            assert.deepEqual(t.accountingRows().map(r=>r.kind),['DATA','READ']);
        }else{
            assert.equal(t.captures.length,0);
            assert.equal(t.client.measurementReceipt(),null);
            assert.deepEqual(t.accountingRows().map(r=>r.kind),['DATA']);
        }
        if(!lateTarget){
            for(const event of ['yt-page-data-updated','canplay','yt-navigate-finish'])t.emit(event);
            await t.flush();
            assert.equal(t.h.injections.length,1,'duplicate wake had another extraction');
            assert.equal(t.h.requests.length,expectRead?1:0);
        }
        assert.equal(t.publications.length,0);
    }
    const valid=()=>{};
    const broadcast=player=>player.microformat.playerMicroformatRenderer.liveBroadcastDetails;
    function duringContext(args, mutation){
        const context=args.world.window.INNERTUBE_CONTEXT;
        args.world.window.INNERTUBE_CONTEXT=new Proxy(context,{getOwnPropertyDescriptor(target,key){
            mutation();
            return Reflect.getOwnPropertyDescriptor(target,key);
        }});
    }
    const cases=[
        ['D6 Host witness to text animation',valid,true],
        ['wrong target',(_a,p)=>{p.videoDetails.videoId='different-fixture-target';}],
        ['isLive missing',(_a,p)=>{delete p.videoDetails.isLive;}],
        ['isLiveNow missing',(_a,p)=>{delete broadcast(p).isLiveNow;}],
        ['isLive invalid',(_a,p)=>{p.videoDetails.isLive='true';}],
        ['isLiveNow invalid',(_a,p)=>{broadcast(p).isLiveNow=1;}],
        ['isLive false',(_a,p)=>{p.videoDetails.isLive=false;}],
        ['isLiveNow false',(_a,p)=>{broadcast(p).isLiveNow=false;}],
        ['upcoming',(_a,p)=>{p.videoDetails.isUpcoming=true;}],
        ['post live DVR',(_a,p)=>{p.videoDetails.isPostLiveDvr=true;}],
        ['upcoming invalid',(_a,p)=>{p.videoDetails.isUpcoming=undefined;}],
        ['post live DVR invalid',(_a,p)=>{p.videoDetails.isPostLiveDvr=null;}],
        ['live content contradicts',(_a,p)=>{p.videoDetails.isLiveContent=false;}],
        ['live content invalid',(_a,p)=>{p.videoDetails.isLiveContent='yes';}],
        ['array intermediate',(_a,p)=>{p.microformat=[];}],
        ['inherited evidence',(_a,p)=>{p.videoDetails=Object.create(p.videoDetails);}],
        ['Player accessor',({root},_p,c)=>{Object.defineProperty(root.__data,'playerData',{get(){c();return {};}});}],
        ['Proxy trap',({root})=>{root.__data=new Proxy({},{getOwnPropertyDescriptor(){throw Error('fixture');}});}],
        ['root replacement',a=>duringContext(a,()=>{a.world.document.querySelector=()=>null;})],
        ['Player replacement with same fields',(a,p)=>duringContext(a,()=>{a.root.__data.playerData={...p};})],
        ['mode mutation in same Player',(a,p)=>duringContext(a,()=>{p.videoDetails.isLive=false;})],
        ['own Watch snapshot replacement',(a)=>duringContext(a,()=>{a.root.data={...a.root.data};})],
        ['target mutation in same Watch data',a=>duringContext(a,()=>{
            a.watch.currentVideoEndpoint.watchEndpoint.videoId='different-fixture-target';
        })],
        ['wrong SPA Document',valid,false,undefined,true],
        ['late SPA target',valid,false,undefined,false,true],
        ['invalid continuation',({chat})=>{chat.continuations[0].reloadContinuationData.continuation='';}],
        ['invalid context',({world})=>{world.window.INNERTUBE_CONTEXT=null;}],
        ...[[false,true],[true,false],['invalid',false]].map(([mode,pass])=>[
            'explicit '+String(mode),({root},_p,c)=>{Object.defineProperty(root,'__data',{get(){c();return {};}});},pass,mode
        ])
    ];
    (async()=>{
        let failed=0;
        for(const [name,change,expected=false,explicit,doc,late] of cases){
            try{await run(change,expected,explicit,doc,late);console.log(name+' PASS');}
            catch(e){failed++;console.log(name+' FAIL: '+e.message);}
        }
        console.log(JSON.stringify({cases:cases.length,failed}));
        process.exitCode=failed?1:0;
    })().catch(e=>{console.error(e.message);process.exitCode=1;});
}
