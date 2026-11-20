'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Module=require('node:module');
const {createWorkerRecorder,CODES}=require('../src/dev-worker-diagnostic');
const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'../build/replay-z-production-20261029-final/manifest.json')));
function loadWorker(source=fs.readFileSync(path.join(__dirname,'../src/production-worker.js'),'utf8')){
    const name=path.join(__dirname,'../src/production-worker.js'),m=new Module(name,module);
    m.filename=name;m.paths=Module._nodeModulePaths(path.dirname(name));m._compile(source,name);return m.exports;
}
function environment(mode='ok'){
    const trace=[],messages=[],error=Object.freeze({secret:'not printable'});
    let listener=null,messageListener=null,disconnectListener=null,execute=0;
    const wrap=(value,label)=>new Proxy(value,{get(target,key,receiver){trace.push(label+'.'+String(key));return Reflect.get(target,key,receiver);}});
    const route={tabId:7,frameId:0,documentId:'12345678-1234-1234-1234-123456789abc'};
    const runtime=wrap({id:'a'.repeat(32),getManifest(){trace.push('manifest.call');if(mode==='manifestThrow')throw error;
        return mode==='manifestReject'?{}:manifest;},onConnect:wrap({addListener(fn){trace.push('connect.add');
            if(mode==='listenerThrow')throw error;listener=fn;}},'onConnect')},'runtime');
    const api=wrap({runtime,scripting:wrap({executeScript(){trace.push('execute.call');execute++;
        return Promise.resolve([{frameId:0,documentId:route.documentId,result:{status:'ERROR',code:'INVALID_SOURCE'}}]);}},'scripting')},'api');
    if(mode==='apiReject')Object.defineProperty(api,'scripting',{value:undefined});
    if(mode==='apiThrow')Object.defineProperty(api,'scripting',{get(){throw error;}});
    const sender=wrap({id:mode==='senderReject'?'wrong':'a'.repeat(32),tab:wrap({id:7},'tab'),frameId:0,
        documentId:route.documentId,url:'https://www.youtube.com/watch?v=target'},'sender');
    if(mode==='senderThrow')Object.defineProperty(sender,'tab',{get(){throw error;}});
    const target={name:'liveflow-bootstrap-private-v1',sender,
        onDisconnect:wrap({addListener(fn){trace.push('disconnect.add');disconnectListener=fn;},removeListener(){trace.push('disconnect.remove');}},'disconnect'),
        onMessage:wrap({addListener(fn){trace.push('message.add');if(mode==='setupThrow')throw error;messageListener=fn;}},'message'),
        disconnect(){trace.push('disconnect.call');disconnectListener?.();},
        postMessage(value){trace.push('post.call');if(mode==='postBefore')throw error;
            messages.push(value.kind||value.result.status);if(mode==='postAfter')throw error;}};
    if(mode==='lookupThrow')Object.defineProperty(target,'postMessage',{get(){trace.push('post.lookup.throw');throw error;}});
    const port=wrap(target,'port');
    return{api,port,trace,messages,error,connect:()=>listener(port),send:value=>messageListener(value),
        disconnect:()=>disconnectListener?.(),get execute(){return execute;}};
}
async function run(mode,diagnostic=null,source){
    const e=environment(mode),w=loadWorker(source);let result,thrown;
    try{result=w.installWorker(e.api,diagnostic);}catch(x){assert.equal(x,e.error);thrown='ORIGINAL';}
    if(result){e.connect();if(mode==='extractReject')e.send({bad:true});
        if(mode==='extract')e.send({kind:'EXTRACT',operationId:'0'.repeat(32)});}
    await new Promise(resolve=>setImmediate(resolve));
    return {trace:e.trace,messages:e.messages,result,thrown,execute:e.execute};
}
function recorder(){const output=[];return{output,rec:createWorkerRecorder({log:value=>output.push(value)})};}

test('eight independent fixed slots, overflow/duplicate/foreign code never serializes secrets',()=>{
    const r=recorder();for(const code of CODES)r.rec.record(code);r.rec.record(CODES[0]);
    r.rec.record({toString(){throw Error('secret');}});r.rec.flush();
    assert.equal(r.output.length,9);assert.equal(r.output.at(-1),'LF_DEV_WORKER_STARTUP_V1:DIAG_INCOMPLETE');
    assert.ok(r.output.every(x=>typeof x==='string'&&!x.includes('secret')));r.rec.flush();assert.equal(r.output.length,9);
});
test('seal is irreversible, including after flush and simulated disconnect',()=>{
    const r=recorder();r.rec.record('W_ENTRY_ENTER');r.rec.seal();r.rec.flush();
    r.rec.record('W_SENDER_REJECT');r.rec.seal();r.rec.flush();assert.deepEqual(r.output,[]);
    assert.equal(r.rec.complete,undefined);assert.equal(r.rec.unseal,undefined);
});
test('sink throw/reentry cannot escape; reentry seal stops next emission',()=>{
    let count=0;const r=createWorkerRecorder({log(){count++;throw Error('private');}});
    r.record('W_ENTRY_ENTER');assert.doesNotThrow(()=>r.flush());r.flush();assert.equal(count,1);
    const output=[];let d;d=createWorkerRecorder({log:x=>{output.push(x);d.seal();d.flush();}});
    d.record('W_ENTRY_ENTER');d.record('W_MANIFEST_REJECT');d.flush();assert.equal(output.length,1);
});
for(const [mode,expected] of [['apiReject','W_API_OR_DUPLICATE_REJECT'],['manifestThrow','W_MANIFEST_READ_THROW'],
    ['manifestReject','W_MANIFEST_REJECT'],['listenerThrow','W_INSTALL_THROW'],['apiThrow','W_INSTALL_THROW']])
test('actual install branch '+mode,async()=>{
    const r=recorder(),value=await run(mode,r.rec);
    assert.equal(value.execute,0);assert.ok(r.output.includes('LF_DEV_WORKER_STARTUP_V1:'+expected));
});
for(const [mode,expected] of [['senderReject','W_SENDER_REJECT'],['senderThrow','W_PRE_ROUTE_SETUP_THROW'],['setupThrow','W_PRE_ROUTE_SETUP_THROW']])
test('actual pre-ROUTE callback '+mode,async()=>{
    const r=recorder(),value=await run(mode,r.rec);assert.equal(value.execute,0);
    assert.ok(r.output.includes('LF_DEV_WORKER_STARTUP_V1:'+expected));assert.ok(value.trace.includes('disconnect.call'));
});
for(const mode of ['ok','lookupThrow','postBefore','postAfter','extractReject','extract'])
test('actual ROUTE attempt permanently stops Worker Console '+mode,async()=>{
    const r=recorder(),value=await run(mode,r.rec);
    // Only install completion was observable before the callback attempted ROUTE.
    assert.deepEqual(r.output,['LF_DEV_WORKER_STARTUP_V1:W_LISTENER_REGISTER_RETURNED']);
    r.rec.flush();assert.equal(r.output.length,1);
    assert.equal(value.messages.includes('ROUTE'),!['lookupThrow','postBefore'].includes(mode));
    assert.equal(value.execute,mode==='extract'?1:0);
});
test('fresh Worker incarnation has independent state, old sealed recorder never reopens',async()=>{
    const a=recorder(),b=recorder();await run('ok',a.rec);await run('senderReject',b.rec);
    a.rec.record('W_SENDER_REJECT');a.rec.flush();assert.equal(a.output.length,1);
    assert.ok(b.output.includes('LF_DEV_WORKER_STARTUP_V1:W_SENDER_REJECT'));
    assert.ok(!b.output.some(x=>x.includes('RESTART')));
});
test('second channel cannot export after first channel ROUTE, including duplicate install',()=>{
    const r=recorder(),e=environment(),w=loadWorker();assert.equal(w.installWorker(e.api,r.rec),true);e.connect();
    assert.equal(w.installWorker(e.api,r.rec),false);e.connect();r.rec.flush();assert.equal(r.output.length,1);
});
test('new recorder cannot undo same-incarnation source seal, even for a different API object',()=>{
    const a=recorder(),b=recorder(),c=recorder(),e=environment(),other=environment(),w=loadWorker();
    assert.equal(w.installWorker(e.api,a.rec),true);e.connect();
    assert.equal(w.installWorker(e.api,b.rec),false);assert.deepEqual(b.output,[]);
    assert.equal(w.installWorker(other.api,c.rec),true);other.connect();assert.deepEqual(c.output,[]);
});
test('reentrant route through another API seals the recorder currently emitting',()=>{
    const first=environment(),second=environment(),replacement=recorder(),w=loadWorker(),output=[];
    let once=false;const d=createWorkerRecorder({log(value){output.push(value);if(!once){once=true;
        w.installWorker(second.api,replacement.rec);second.connect();}}});
    d.record('W_ENTRY_ENTER');assert.equal(w.installWorker(first.api,d),true);
    assert.equal(output.length,1);assert.deepEqual(replacement.output,[]);d.flush();assert.equal(output.length,1);
});
test('synchronous registration reentry seals before install completion export',()=>{
    const r=recorder(),e=environment(),w=loadWorker();
    e.api.runtime.onConnect.addListener=fn=>fn(e.port);
    assert.equal(w.installWorker(e.api,r.rec),true);assert.deepEqual(r.output,[]);
});
test('diagnostic enabled/absent actual getter/return/throw/Port/request traces match',async()=>{
    for(const mode of ['ok','apiReject','apiThrow','manifestThrow','manifestReject','listenerThrow',
        'senderReject','senderThrow','setupThrow','lookupThrow','postBefore','postAfter','extractReject','extract']){
        const r=recorder();assert.deepEqual(await run(mode,r.rec),await run(mode),mode);
    }
});
