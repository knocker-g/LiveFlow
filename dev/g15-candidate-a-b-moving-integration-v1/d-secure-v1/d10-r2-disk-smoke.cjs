'use strict';

const assert=require('node:assert/strict');
const {setup,stableReplay,LIVE}=require('./d10-a1-test.cjs');
const {crossTarget}=require('./d10-r-discrimination-fixture.cjs');
const {bootstrap,liveRetirement}=require('./d10-r2-fixture.cjs');

async function verify(built,adapter,endpoints){
    const {contentCode,workerCode}=built;
    const actual=[...new Set([contentCode,workerCode].flatMap(code=>
        [...code.matchAll(/\/youtubei\/v1\/[a-z_/]+\?prettyPrint=false/g)].map(match=>match[0])))].sort();
    assert.deepEqual(actual,endpoints);
    assert.equal(contentCode.match(/D_REMOTE_IMAGES_DISABLED/g)?.length,3);
    assert.match(contentCode,/devDenyImages:\s*privateBridge\?\.devIsSuccessor === true/);
    const diskShell=adapter.exports(built);
    const runs=[];
    function shellFor(positive){
        return async options=>{
            const faults=[];
            const run=await diskShell({...options,consoleFor(actor){
                const sink=options.consoleFor?.(actor);
                return Object.fromEntries(['log','info','warn','error'].map(level=>[level,(...entry)=>{
                    if(entry[0]==='LF_D1'&&typeof entry[2]==='string'&&entry[2].endsWith('_FIRST_FAULT'))
                        faults.push(entry[2]);
                    sink?.[level]?.(...entry);
                }]));
            }});
            runs.push({run,positive,faults});
            return run;
        };
    }
    const positive=shellFor(true),negative=shellFor(false);
    const t=await setup(positive,{mode:()=>false,closedChat:true});
    assert.equal(t.h.injections.length,1);
    assert.deepEqual(t.h.requests.map(row=>row.url),[LIVE]);
    await t.h.answer(0,t.h.livePayload());await t.flush();
    assert.equal(t.launches.filter(name=>name==='liveflow-danmaku').length,1);
    const observations={
        live:{data:1,read:1,animation:1},
        archive:await stableReplay(positive,true),
        recoveredReplay:await crossTarget(positive,'lag',true),
        replayMediaWait:await crossTarget(positive,'waitReplay',true),
        validSeek:await bootstrap(positive,'fresh',30),
        invalidCandidate:await bootstrap(negative,'alias',30),
        lateValid:await liveRetirement(positive,'archive'),
        genuineUnknown:await crossTarget(negative,'unknown',true)
    };
    for(const {run,positive,faults} of runs){
        if(positive)assert.deepEqual(faults,[]);
        assert.equal(run.publications.length,0);
        for(const {url,init} of run.h.requests){
            assert.ok(endpoints.includes(url));
            assert.equal(init.method,'POST');
            assert.equal(init.credentials,'omit');
        }
    }
    return {...observations,positiveFirstFault:0};
}

module.exports={verify};
