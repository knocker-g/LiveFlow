'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),crypto=require('node:crypto');
const base=path.resolve(__dirname,'../..'),sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const extract=require('../../src/bootstrap-extractor.js');
const contract=require('../../src/bootstrap-contract.js');
const {createBootstrapCourier}=require('../../src/bootstrap-coordinator.js');
const manifest=require('../../manifest.json');
const contentSource=fs.readFileSync(path.join(base,'src/production-content.js'),'utf8').replaceAll('\r\n','\n');
const workerSource=fs.readFileSync(path.join(base,'src/production-worker.js'),'utf8').replaceAll('\r\n','\n');
function fn(source,name,indent='') {const start=source.indexOf(indent+'function '+name+'('),end=source.indexOf('\n'+indent+'}\n',start)+indent.length+3;if(start<0||end<=start)throw Error('SOURCE_ANCHOR_MISSING '+name);return source.slice(start,end);}
const originalStart=fn(contentSource,'start','    '),originalParser=fn(workerSource,'extractRequest');
const proposedParser=`function extractRequest(message) {
  if (!message || typeof message !== 'object' || Array.isArray(message)) return null;
  const keys=Reflect.ownKeys(message);
  if(keys.length!==2||keys.some(k=>!['kind','operationId'].includes(k)))return null;
  const a=Object.getOwnPropertyDescriptor(message,'kind'),b=Object.getOwnPropertyDescriptor(message,'operationId');
  if(!a||!b||!Object.hasOwn(a,'value')||!Object.hasOwn(b,'value'))return null;
  if(a.value!=='DATA_ONLY_PROPOSED'||b.value!==originalOperation)return null;
  return {kind:a.value,operationId:b.value};
}`;
function replaceOnce(text,from,to){if(text.split(from).length!==2)throw Error('NONUNIQUE_SOURCE_ANCHOR');return text.replace(from,to);}
const adapterInfo={contentStartSHA256:sha(originalStart),originalWorkerSHA256:sha(Buffer.from(workerSource)),
  originalParserSHA256:sha(originalParser),proposedParser,
  deltas:['Replace only EXTRACT_V2/nativeMode parser with explicit proposed DATA_ONLY parser bound to fixture operation',
    'After actual used=true append pure observation callback, no authority decision',
    'Original Content start() body unchanged; dispatch/Bootstrap receiver are proposed DATA-only dependencies'],
  limits:['Browser sender/eligibility, fake Port delivery and currentness are simulated',
    'No real mode-bound Owner admission or Original permit transfer implemented',
    'Worker used/closed remain volatile; crash durable recovery NOT_PROVEN']};
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};}
function make(options={}){
  const m={ports:0,workerUsedTransitions:0,couriers:0,dataReservations:0,extracts:0,dataReceipts:0,dataReceiptConsumes:0,ownerClaims:0,bootstrapPermits:0,liveReads:0,replayReads:0,newGrants:0,staleMutations:0,indicators:0,iframeQueries:0,errors:[],trace:[]};
  const OP='1'.repeat(32),DOC='2'.repeat(32),EXT='a'.repeat(32);
  const route=Object.freeze({tabId:7,frameId:0,documentId:DOC}),epoch=Object.freeze({}),eligibility=Object.freeze({});
  const renderer={isReplay:!!options.replay,continuations:[{reloadContinuationData:{continuation:'SYNTHETIC'}}]};
  const snapshot={currentVideoEndpoint:{watchEndpoint:{videoId:'target'}},contents:{twoColumnWatchNextResults:{conversationBar:{liveChatRenderer:renderer}}}};
  const root={data:snapshot,isConnected:true};
  const document={URL:'https://www.youtube.com/watch?v=target',querySelector(s){if(s.includes('iframe'))m.iframeQueries++;if(s!=='ytd-watch-flexy'){m.errors.push('UNEXPECTED_DOM_QUERY');return null;}return root;}};root.ownerDocument=document;
  const window={INNERTUBE_CONTEXT:{client:{clientName:'WEB'}}};
  const video=Object.freeze({});const current={document,epoch,target:'target',root,video,active:true,position:0};
  let dataState='UNSPENT',receipt=null,unknown=false,workerAccept,workerMessage,contentMessage,cp,wp;
  const queue=[],disconnectWorker=new Set(),disconnectContent=new Set(),tasks=[],receipts=new WeakMap();
  let beforeEffectHook=null,afterUsedHook=null,connectHook=null;
  const hold=options.hold?deferred():null;
  const currentOK=()=>current.active&&current.document===document&&current.epoch===epoch&&current.target==='target'&&current.root===root&&current.video===video;
  const routeOK=r=>r&&['tabId','frameId','documentId'].every(k=>r[k]===route[k]);
  function receive(raw){
    if(unknown||!currentOK()||dataState!=='EFFECT_ENTERED'){if(!unknown&&dataState!=='RETIRED')dataState='STALE_DENIED';return false;}
    const v=contract.validateEnvelope(raw);
    if(!v.valid||v.value.operationId!==OP||!routeOK(v.value.route)||v.value.result.status!=='OK'||v.value.result.targetId!==current.target){dataState='DENIED_SPENT';return false;}
    receipt=Object.freeze({});receipts.set(receipt,{document,epoch,port:cp,route,operationId:OP,mode:v.value.result.mode,consumed:false});m.dataReceipts++;dataState='ADMISSION_PENDING';
    if(!currentOK())m.staleMutations++;
    return false; // NEVER claim actual Bootstrap/Owner acceptance.
  }
  const facade=Object.freeze({receive,lost(){if(!['ADMISSION_PENDING','RETIRED'].includes(dataState)){unknown=true;dataState='UNKNOWN_DENY';}}});
  const proposedRequest=p=>p&&p.eligibility===eligibility&&p.document===document&&p.epoch===epoch&&p.port===cp&&p.operationId===OP&&routeOK(p.route)&&currentOK();
  const proof=extra=>({eligibility,document,epoch,port:cp,operationId:OP,route,...extra});
  let client;
  function request(p=proof()){
    if(!proposedRequest(p)||!cp||!client.route||client.failed||dataState!=='UNSPENT')return false;
    dataState='RESERVED_SPENT';m.dataReservations++;m.trace.push('DATA_RESERVED');client.bootstrap=facade;
    cp.postMessage({kind:'DATA_ONLY_PROPOSED',operationId:OP});return true;
  }
  const workerCtx=vm.createContext({URL,module:{exports:{}},originalOperation:OP,
    observeUsed(){m.workerUsedTransitions++;m.trace.push('WORKER_USED');if(afterUsedHook)afterUsedHook();},
    require(name){
      if(name==='./bootstrap-contract.js')return contract;
      if(name==='./production-manifest.js')return require('../../src/production-manifest.js');
      if(name==='./bootstrap-coordinator.js')return{
        createBootstrapCourier(args){
          m.couriers++;const actual=createBootstrapCourier(args);
          return{dispatch(){const t=actual.dispatch();tasks.push(t);t.catch(e=>m.errors.push(String(e)));return t;}};
        }
      };
      throw Error('FORBIDDEN_IMPORT '+name);
    }});
  let adapted=replaceOnce(workerSource,originalParser,proposedParser);
  adapted=replaceOnce(adapted,'used = true;','used = true; observeUsed();');
  if(options.disableWorkerGuard)adapted=replaceOnce(adapted,'if (used || closed) return;','if (closed) return;');
  vm.runInContext(adapted,workerCtx,{timeout:1000,filename:'isolated-copy/production-worker.js'});
  const api={runtime:{id:EXT,getManifest:()=>manifest,onConnect:{addListener:cb=>workerAccept=cb}},scripting:{async executeScript(args){
    if(args.func!==extract||args.world!=='MAIN'||args.target.tabId!==route.tabId||args.target.documentIds.length!==1||args.target.documentIds[0]!==DOC||Object.hasOwn(args,'args'))m.errors.push('WRONG_FIXED_EFFECT');
    if(!options.disableWorkerGuard&&dataState!=='RESERVED_SPENT')m.errors.push('EFFECT_WITHOUT_RESERVATION');
    dataState='EFFECT_ENTERED';m.extracts++;m.trace.push('EXTRACT_ENTERED');if(beforeEffectHook)beforeEffectHook();
    if(options.effectFailure)throw Error('SIMULATED_WORKER_EFFECT_FAILURE');
    let result=vm.runInNewContext('('+extract.toString()+')()',{window,document,fetch(){m.errors.push('NETWORK_ATTEMPT');throw Error('NO_NETWORK');}},{timeout:1000});
    result=JSON.parse(JSON.stringify(result));if(options.corrupt)result=options.corrupt(result);
    if(hold)await hold.promise;
    return[{frameId:0,documentId:DOC,result}];
  }}};
  if(!workerCtx.module.exports.installWorker(api))throw Error('WORKER_INSTALL_CONTROL_FAILED');
  function disconnected(){for(const cb of [...disconnectWorker])cb();for(const cb of [...disconnectContent])cb();}
  client=vm.createContext({URL,PORT_NAME:'liveflow-bootstrap-private-v1',owner:null,port:null,bootstrap:null,route:null,target:null,retired:false,failed:false,connecting:false,
    diagnostic:null,hooks:{document,setReadIndicatorState(){m.indicators++;}},targetFromURL:workerCtx.module.exports.targetFromURL,
    dispatch(){},synchronize(){},drain(){},api:{runtime:{connect(){
      m.ports++;m.trace.push('ORIGINAL_CONNECT');if(connectHook)connectHook();
      cp={onMessage:{addListener:cb=>contentMessage=cb},onDisconnect:{addListener:cb=>disconnectContent.add(cb)},
        postMessage:message=>queue.push(()=>workerMessage?.(message)),disconnect:disconnected};
      wp={name:'liveflow-bootstrap-private-v1',sender:{id:EXT,tab:{id:7},frameId:options.senderFrame??0,documentId:DOC,url:document.URL},
        onMessage:{addListener:cb=>workerMessage=cb},onDisconnect:{addListener:cb=>disconnectWorker.add(cb),removeListener:cb=>disconnectWorker.delete(cb)},
        postMessage:message=>queue.push(()=>contentMessage?.(message)),disconnect:disconnected};
      workerAccept(wp);return cp;
    }}}});
  vm.runInContext(originalStart,client,{timeout:1000,filename:'unchanged-original-content-start.js'});
  function start(){client.start();}
  async function pump(){for(let i=0;i<16;i++){for(const cb of queue.splice(0))cb();await Promise.resolve();}}
  async function open(){start();await pump();}
  function raw(message){if(workerMessage)workerMessage(message);}
  function retire(){current.active=false;dataState='RETIRED';client.retired=true;disconnected();}
  function crash(){unknown=true;current.active=false;dataState='UNKNOWN_DENY';disconnected();}
  function status(){return{dataState,spent:dataState!=='UNSPENT',portAttemptSpent:!!client.connecting,workerUsed:m.workerUsedTransitions>0,
    ownerAdmission:'BLOCKED',position:current.position,hasReceipt:!!receipt,metrics:JSON.parse(JSON.stringify(m)),mode:receipt?receipts.get(receipt).mode:null};}
  function consume(){const r=receipts.get(receipt);if(!currentOK()||dataState!=='ADMISSION_PENDING'||!r||r.document!==document||r.epoch!==epoch||r.port!==cp||r.consumed)return null;r.consumed=true;m.dataReceiptConsumes++;return Object.freeze({kind:'DATA_ONLY',mode:r.mode,ownerAdmission:'BLOCKED',authorizedNewEffect:false});}
  return{open,start,pump,request,proof,raw,consume,status,renderer,snapshot,window,current,
    retire,crash,release:()=>hold?.resolve(),onEffect:cb=>beforeEffectHook=cb,onUsed:cb=>afterUsedHook=cb,onConnect:cb=>connectHook=cb,
    repeatFixedExtraction(){return request();},attemptPortReset(){start();return false;},
    knownMessage:()=>({kind:'DATA_ONLY_PROPOSED',operationId:OP})};
}
module.exports={make,adapterInfo};
