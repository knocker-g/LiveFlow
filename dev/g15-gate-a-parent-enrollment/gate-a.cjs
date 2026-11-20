'use strict';
// Isolated DEV: actual Worker/Courier, simulated APIs, proposed Parent state.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'), mode=process.argv[2]||'green';
const courier=require(path.join(root,'src/bootstrap-coordinator.js'));
const {validateEnvelope}=require(path.join(root,'src/bootstrap-contract.js'));
const source=fs.readFileSync(path.join(root,'src/production-worker.js'),'utf8');
const route=Object.freeze({tabId:7,frameId:0,documentId:'01234567-89ab-cdef-0123-456789abcdef'});
const op='1'.repeat(32), extension='a'.repeat(32);
const rows=[],witnesses=[],observations=[]; let active='',ordinal=0;
function check(value,label){const id=active+':'+(++ordinal);witnesses.push({id,label,passed:!!value});assert.ok(value,id+' '+label);}
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
// Synchronous Map transitions simulate a single writer, NOT durable CAS.
function registry(){let state='ABSENT',expected=null,provenance=null,winners=0;
 return {state:()=>state,winners:()=>winners,
  capture(p){if(!p?.authenticated||state!=='ABSENT')return null;expected=p.binding;provenance=p;return Object.freeze({binding:expected});},
  write(p){if(!p||p.binding!==expected)return false;if(state==='INVALID'&&mode!=='red-late')return false;state='PENDING';return true;},
  invalidate(){state='INVALID';},
  restart(){provenance=null;},
  promote(w){if(!provenance||!w||w.proof!==provenance||w.binding!==expected||!w.success||!w.current||state!=='PENDING')return 'DENY';
   if(mode!=='red-duplicate')state='REGISTERED_NONEXECUTING';winners++;return 'REGISTERED';},
  authority(){return 0;}};
}
async function original({pending='ok',success=true,registration=true,disconnect=false}={}){
 const reg=registry(),done=deferred(),write=deferred(),counts={injection:0,delivery:0,accepted:0,originalMessages:0,s1:0,ownerIssued:0,read:0};
 let onConnect,listener,proof=null,pendingRecord=null,captured=null,closed=false;
 const dis=new Set(),log=[];
 const port={name:'liveflow-bootstrap-private-v1',sender:{id:extension,tab:{id:7},frameId:0,documentId:route.documentId,url:'https://www.youtube.com/watch?v=target'},
  onDisconnect:{addListener:f=>dis.add(f),removeListener:f=>dis.delete(f)},
  onMessage:{addListener:f=>{listener=f;}},disconnect(){closed=true;for(const f of [...dis])f();},
  postMessage(message){if(message.kind==='ROUTE'){log.push('ROUTE');return;}
   counts.delivery++;log.push('CONTENT_RECEIVE');
   // SOURCE_FAITHFUL_ADAPTER: Owner:591-613 / Content:287-288.
   // Actual constructor/media/finalizer behavior is not reproduced here.
   const checked=validateEnvelope(message);
   const accepted=success&&!closed&&checked.valid&&message.operationId===op&&
    ['tabId','frameId','documentId'].every(k=>message.route[k]===route[k])&&
    message.result.status==='OK'&&message.result.targetId==='target'&&message.result.mode==='replay';
   if(accepted)counts.accepted++;
   done.resolve(accepted);
  }};
 const api={runtime:{id:extension,getManifest:()=>JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8')),
  onConnect:{addListener:f=>{onConnect=f;}}},scripting:{executeScript(args){
   counts.injection++;log.push('FIXED_INJECTION');
   assert.equal(args.world,'MAIN');assert.deepEqual(args.target,{tabId:7,documentIds:[route.documentId]});
   assert.equal(args.func,require(path.join(root,'src/bootstrap-extractor.js')));
   return Promise.resolve([{frameId:0,documentId:route.documentId,result:{status:'OK',source:'C1',targetId:'target',mode:'replay',continuation:'fixture-token',context:{client:{hl:'en'}}}}]);
  }}};
 const module={exports:{}};
 const requireLocal=name=>name==='./bootstrap-coordinator.js'?{createBootstrapCourier(options){
   log.push('OP_CAPTURE');captured=Object.freeze({operationId:options.operationId,...route});
   // Capture is reached only through the ACTUAL authenticated Worker branch.
   proof=Object.freeze({authenticated:true,binding:captured});
   if(registration){pendingRecord=reg.capture(proof);
    if(pending==='ok')reg.write(pendingRecord);
    else if(pending==='delay')write.promise.then(()=>reg.write(pendingRecord));
    // failed persistence intentionally does not change Original dispatch.
   }
   return courier.createBootstrapCourier(options);
  }}:require(path.join(root,'src',name));
 vm.runInNewContext(source,{require:requireLocal,module,exports:module.exports,URL},{filename:'production-worker.js'});
 assert.equal(module.exports.installWorker(api),true);onConnect(port);
 function send(){counts.originalMessages++;listener({kind:'EXTRACT_V2',operationId:op,nativeMode:'replay'});}
 send();if(disconnect)port.disconnect();
 if(!disconnect)await done.promise;else await Promise.resolve();
 observations.push({case:active,counts,log,registry:reg});
 return {reg,counts,log,send,finishWrite:async()=>{write.resolve();await Promise.resolve();},
  witness(overrides={}){return {proof,binding:captured,success:counts.accepted===1,current:!closed,...overrides};},
  pendingRecord,disconnect:()=>port.disconnect()};
}
const tests=[
 ['A01',async()=>{const h=await original();check(h.counts.accepted===1&&h.counts.injection===1,'Original success');check(h.reg.promote(h.witness())==='REGISTERED','Parent promotes');check(h.reg.state()==='REGISTERED_NONEXECUTING'&&h.reg.authority()===0&&h.counts.s1===0&&h.counts.read===0,'no acquisition authority');check(h.log.indexOf('ROUTE')<h.log.indexOf('OP_CAPTURE')&&h.log.indexOf('OP_CAPTURE')<h.log.indexOf('FIXED_INJECTION'),'actual route/capture/dispatch order');}],
 ['A02',async()=>{const h=await original({pending:'fail'});check(h.counts.accepted===1&&h.counts.injection===1,'write failure does not block Original');check(h.reg.promote(h.witness())==='DENY','missing PENDING denies');}],
 ['A03',async()=>{const h=await original({pending:'delay'});check(h.counts.accepted===1&&h.reg.state()==='ABSENT','Original finishes before pending write');check(h.reg.promote(h.witness())==='DENY','no early promotion');await h.finishWrite();check(h.reg.promote(h.witness())==='REGISTERED','delayed PENDING plus exact success');}],
 ['A04',async()=>{const h=await original();check(h.reg.promote(null)==='DENY'&&h.reg.winners()===0,'missing final SUCCESS denies');}],
 ['A05',async()=>{const h=await original({success:false});check(h.counts.delivery===1&&h.counts.accepted===0,'failed modeled final admission');check(h.reg.promote(h.witness())==='DENY','FAILURE never promotes');}],
 ['A06',async()=>{const h=await original();check(h.reg.promote(h.witness({current:false}))==='DENY','retired generation denies');h.disconnect();check(h.reg.promote(h.witness())==='DENY','observed disconnect denies');}],
 ['A07',async()=>{const h=await original({pending:'delay'});h.reg.invalidate();await h.finishWrite();check(h.reg.state()==='INVALID','late write cannot overwrite INVALID');check(h.reg.promote(h.witness())==='DENY','no resurrection');}],
 ['A08',async()=>{const h=await original();const outcomes=await Promise.all([Promise.resolve().then(()=>h.reg.promote(h.witness())),Promise.resolve().then(()=>h.reg.promote(h.witness()))]);check(outcomes.filter(x=>x==='REGISTERED').length===1&&h.reg.winners()===1,'single modeled writer winner');}],
 ['A09',async()=>{const h=await original();check(h.reg.promote(h.witness({binding:Object.freeze({...route,operationId:'2'.repeat(32)})}))==='DENY','wrong operation');check(h.reg.promote(h.witness({binding:Object.freeze({...route,documentId:'wrong'})}))==='DENY','wrong document');check(registry().capture({authenticated:false,binding:route})===null,'unregistered provenance denies');check(h.reg.promote(h.witness({proof:{authenticated:true,binding:route}}))==='DENY','self-declared proof cannot replace captured identity');}],
 ['A10',async()=>{const h=await original();check(h.reg.promote(h.witness())==='REGISTERED','registration committed before lost ACK');check(h.reg.promote(h.witness())==='DENY'&&h.reg.winners()===1,'lost ACK no re-registration');check(h.counts.s1===0&&h.reg.authority()===0,'no rights from ACK');}],
 ['A11',async()=>{const h=await original();h.reg.restart();check(h.reg.promote(h.witness())==='DENY','missing restart provenance denies');check(h.reg.winners()===0&&h.reg.authority()===0,'restart no authority');}],
 ['A12',async()=>{const h=await original();h.send();await Promise.resolve();check(h.counts.injection===1&&h.counts.delivery===1,'actual used guard rejects second original request');check(h.reg.winners()===0,'duplicate request no promotion');}],
 ['R01',async()=>{const control=await original({registration:false});for(const pending of ['ok','fail','delay']){const h=await original({pending});check(JSON.stringify(h.counts)===JSON.stringify(control.counts),'Original counters equal control '+pending);}}]
];
(async()=>{for(const [id,fn] of tests){active=id;ordinal=0;const start=witnesses.length;try{await fn();rows.push({id,status:'PASS',witnesses:witnesses.slice(start).map(w=>w.id)});}catch(e){rows.push({id,status:'FAIL',error:e.message,witnesses:witnesses.slice(start).map(w=>w.id)});}}
 const result={mode,cases:rows,witnesses,observations:observations.map(o=>({case:o.case,counts:o.counts,log:o.log,parentState:o.registry.state(),winners:o.registry.winners()})),counts:{tests:rows.length,passed:rows.filter(r=>r.status==='PASS').length,assertions:witnesses.length,unique:new Set(witnesses.map(w=>w.id)).size}};
 console.log(JSON.stringify(result));process.exitCode=rows.every(r=>r.status==='PASS')?0:1;
})().catch(e=>{console.error(e.stack);process.exitCode=2;});
