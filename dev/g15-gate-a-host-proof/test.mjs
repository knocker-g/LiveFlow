import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {transition,key,validRecord} from './contract.mjs';import {installAuthOnly} from './worker.mjs';import {createFinalWitness} from './content.mjs';
const dir=path.dirname(fileURLToPath(import.meta.url)),mode=process.argv[2]||'green';
const cases=[],witnesses=[],responses=[];let id,n;
function check(v,label){const name=id+':'+(++n);witnesses.push({id:name,label,passed:!!v});assert.ok(v,name+' '+label);}
const sender={id:'a'.repeat(32),tab:{id:7},frameId:0,documentId:'01234567-89ab-cdef-0123-456789abcdef'};
const operation=Object.freeze({operationId:'1'.repeat(32),generation:1,targetId:'fixture',mode:'live'});
function model(){const records=new Map();let failure=false;return {records,setFailure(){failure=true;},
 async lookup(b){if(failure)throw Error('UNKNOWN');const r=records.get(key(b));return validRecord(r)?Object.freeze({...r}):null;},
 async change(b,action){if(failure)throw Error('UNKNOWN');let t=transition(records.get(key(b)),b,action);
  if(mode==='red-late'&&action==='PENDING'&&records.get(key(b))?.state==='INVALID')t={status:'PENDING',write:{...b,schema:1,state:'PENDING'}};
  if(t.write)records.set(key(b),t.write);return t.status;},
 pending(b){return this.change(b,'PENDING');},promote(b){return this.change(b,'PROMOTE');},invalidate(b){return this.change(b,'INVALID');}};}
function setup(store=model()){
 const listeners=new Set(),runtime={id:sender.id,onMessage:{addListener:f=>listeners.add(f),removeListener:f=>listeners.delete(f)}};
 const worker=installAuthOnly({runtime,ledger:store});let calls=0,current=true,terminal=false,lost=false;
 const contentRuntime={sendMessage(message,callback){calls++;worker.handle(message,sender).then(value=>{
  responses.push(value);if(lost){contentRuntime.lastError={message:'FIXTURE_ACK_LOST'};callback(undefined);delete contentRuntime.lastError;}else callback(value);
 });}};
 const owner={status:()=>({phase:terminal?'TERMINAL':'READY',bootstrap:'ACCEPTED'})},document={};
 const content=createFinalWitness({runtime:contentRuntime,owner,document,operation,isCurrent:refs=>current&&refs.owner===owner&&refs.document===document&&refs.operation.operationId===operation.operationId});
 const message=kind=>({channel:'LF_GATE_A_DEV_V1',kind,...operation});
 return {worker,store,content,message,listeners,runtime,calls:()=>calls,stale(){current=false;terminal=true;},loseAck(){lost=true;}};
}
const tests=[
 ['H01',async()=>{const h=setup();check(h.worker.captureOriginal(sender,operation),'private authenticated capture');check(!h.worker.captureOriginal(sender,operation),'duplicate capture denied');check((await h.worker.handle(h.message('STATUS'),sender)).status==='PENDING','PENDING is durable-model candidate only');check(!h.worker.captureOriginal({...sender,id:'b'.repeat(32)},operation),'wrong extension denied');}],
 ['H02',async()=>{const h=setup();h.worker.captureOriginal(sender,operation);const r=await h.content.finalSuccess(true);check(r.status==='REGISTERED_NONEXECUTING','private successful assertion promotes');check(h.calls()===1,'separate runtime message once');check(r.AUTHORIZED_NEW_EFFECT===false&&r.S1==='DISABLED','no new effect');}],
 ['H03',async()=>{const h=setup();h.worker.captureOriginal(sender,operation);check((await h.content.finalSuccess(false)).status==='DENY'&&h.calls()===0,'no SUCCESS means no transport');}],
 ['H04',async()=>{const h=setup();h.worker.captureOriginal(sender,operation);h.stale();check((await h.content.finalSuccess(true)).status==='DENY','retired private Owner denies');await h.content.retire();check((await h.worker.handle(h.message('FINAL_SUCCESS'),sender)).status==='DENY','INVALID rejects old assertion');check((await h.worker.handle({...h.message('FINAL_SUCCESS'),generation:2},sender)).status==='DENY','wrong generation denies');}],
 ['H05',async()=>{const h=setup();h.worker.captureOriginal(sender,operation);const b=[...h.store.records.values()][0];await h.store.invalidate(b);await h.store.pending(b);check((await h.store.lookup(b)).state==='INVALID','INVALID survives late PENDING');}],
 ['H06',async()=>{const h=setup();h.worker.captureOriginal(sender,operation);const results=await Promise.all([h.worker.handle(h.message('FINAL_SUCCESS'),sender),h.worker.handle(h.message('FINAL_SUCCESS'),sender)]);check(results.filter(r=>r.status==='REGISTERED_NONEXECUTING').length===1,'single MODEL transition winner');}],
 ['H07',async()=>{const h=setup();h.worker.captureOriginal(sender,operation);h.loseAck();check((await h.content.finalSuccess(true)).status==='UNKNOWN_DENY','ACK lost denies');check((await h.content.finalSuccess(true)).status==='DENY'&&h.calls()===1,'no retry');check((await h.worker.handle(h.message('STATUS'),sender)).status==='REGISTERED_NONEXECUTING','committed record not refunded');}],
 ['H08',async()=>{const h=setup();check((await h.worker.handle(h.message('FINAL_SUCCESS'),sender)).status==='DENY','missing provenance after simulated restart');h.worker.captureOriginal(sender,operation);await h.content.finalSuccess(true);const restarted=setup(h.store);check((await restarted.worker.handle(restarted.message('STATUS'),sender)).status==='REGISTERED_NONEXECUTING','restore only existing persisted-model record');h.store.setFailure();check((await restarted.worker.handle(restarted.message('FINAL_SUCCESS'),sender)).status==='UNKNOWN_DENY','unknown read denies');}],
 ['H09',async()=>{const b=JSON.parse(fs.readFileSync(path.join(dir,'baseline.json')));for(const f of ['src/production-worker.js','src/production-content.js','src/acquisition-owner.js','src/bootstrap-coordinator.js']){const rec=b.records.find(r=>r.path.replaceAll('\\','/')===f);check(!!rec&&crypto.createHash('sha256').update(fs.readFileSync(path.resolve(dir,'../..',f))).digest('hex')===rec.sha256,'Original file unchanged '+f);}const w=fs.readFileSync(path.resolve(dir,'../../src/production-worker.js'),'utf8');check(w.indexOf('used = true;')<w.indexOf('const courier = createBootstrapCourier'),'Original used before Courier');}],
 ['H10',async()=>{const h=setup();h.worker.captureOriginal(sender,operation);for(const kind of ['FINAL_SUCCESS','STATUS','INVALIDATE','READ','EXTRACT_V2']){const r=await h.worker.handle(h.message(kind),sender);check(r.AUTHORIZED_NEW_EFFECT===false&&r.S1==='DISABLED','fixed denial of execution rights '+kind);}for(const f of ['worker.mjs','content.mjs','ledger.mjs'])check(!/\b(fetch|XMLHttpRequest|WebSocket|executeScript|createLiveAcquisitionOwner)\b/.test(fs.readFileSync(path.join(dir,f),'utf8')),'no acquisition implementation '+f);const listener=[...h.listeners][0];let value;check(listener(h.message('STATUS'),sender,r=>{value=r;})===true,'Chrome async callback form');await new Promise(resolve=>setImmediate(resolve));check(value?.AUTHORIZED_NEW_EFFECT===false,'async fixed response');}]
];
for(const [name,fn]of tests){id=name;n=0;try{await fn();cases.push({id,status:'PASS'});}catch(e){cases.push({id,status:'FAIL',error:e.message});}}
console.log(JSON.stringify({mode,cases,witnesses,responses,counts:{tests:cases.length,passed:cases.filter(x=>x.status==='PASS').length,assertions:witnesses.length,unique:new Set(witnesses.map(x=>x.id)).size},limits:['MODEL ledger used: actual IDB not run','runtime mocked: actual Chrome transport not run','private final success assertion not wired to Product Owner']}));process.exitCode=cases.every(x=>x.status==='PASS')?0:1;
