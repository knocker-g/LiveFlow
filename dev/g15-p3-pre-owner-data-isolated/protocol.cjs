'use strict';
// DEV proposal only. No Worker listener, real Port, Owner factory or READ transport.
const vm=require('node:vm');
const extract=require('../../src/bootstrap-extractor.js');
const {validateEnvelope}=require('../../src/bootstrap-contract.js');
const {createBootstrapCourier}=require('../../src/bootstrap-coordinator.js');
const EXTENSION='a'.repeat(32),OP='1'.repeat(32),DOC='2'.repeat(32);
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};}
function makeFixture(options={}){
  const metrics={extractions:0,reservations:0,dataCommits:0,receiptConsumes:0,readDispatch:0,ownerIssuance:0,grantIssuance:0,
    staleMutations:0,queryCount:0,iframeQueries:0,denials:0,boundaryErrors:[],trace:[]};
  const route=Object.freeze({tabId:7,frameId:0,documentId:DOC});
  const epoch=Object.freeze({}),eligibility=Object.freeze({}),channelIdentity=Object.freeze({});
  const renderer={isReplay:options.replay===true,continuations:[{reloadContinuationData:{continuation:'SYNTHETIC'}}]};
  const snapshot={currentVideoEndpoint:{watchEndpoint:{videoId:'target'}},contents:{twoColumnWatchNextResults:{conversationBar:{liveChatRenderer:renderer}}}};
  const root={data:snapshot,isConnected:true};
  const document={querySelector(selector){metrics.queryCount++;if(selector.includes('iframe'))metrics.iframeQueries++;
    if(selector!=='ytd-watch-flexy'){metrics.boundaryErrors.push('UNEXPECTED_DOM_QUERY');return null;}return root;}};
  root.ownerDocument=document;
  const window={INNERTUBE_CONTEXT:{client:{clientName:'WEB',clientVersion:'SYNTHETIC'}}};
  // Current facts are fixture inputs, not browser/YouTube attestation.
  const current={document,route,epoch,target:'target',root,video:Object.freeze({}),active:true,position:0};
  const heldVideo=current.video;
  const listeners=new Set(),receipts=new WeakMap();
  let state='UNSPENT',lastReceipt=null,courier=null,unknown=false;
  const holdPermit=options.holdPermit?deferred():null,holdEffect=options.holdEffect?deferred():null;
  let requestHook=null,effectHook=null;
  const routeEqual=r=>Boolean(r&&['tabId','frameId','documentId'].every(k=>r[k]===route[k]));
  const isCurrent=()=>current.active&&current.document===document&&current.epoch===epoch&&routeEqual(current.route)&&current.target==='target'&&current.root===root&&current.video===heldVideo;
  function receive(raw){
    if(unknown||state==='RETIRED_SPENT'||state==='UNKNOWN_DENY'){metrics.denials++;return false;}
    const checked=validateEnvelope(raw);
    if(!checked.valid||checked.value.operationId!==OP||!routeEqual(checked.value.route)||checked.value.result.status!=='OK'){
      metrics.denials++;if(!unknown)state='DENIED_SPENT';return false;
    }
    if(!isCurrent()||state!=='EFFECT_ATTEMPTED'){
      metrics.denials++;if(!unknown)state='STALE_SPENT';return false;
    }
    const result=checked.value.result;
    if(result.targetId!==current.target){metrics.denials++;state='DENIED_SPENT';return false;}
    // Empty opaque DATA receipt. Consumer has no acquisition capability dependency.
    const receipt=Object.freeze({});
    receipts.set(receipt,{document,route,epoch,channel:channelIdentity,operationId:OP,result,consumed:false});
    lastReceipt=receipt;state='DATA_READY';metrics.dataCommits++;
    if(!isCurrent())metrics.staleMutations++;
    return true;
  }
  const port={sender:{id:EXTENSION,tab:{id:7},frameId:0,documentId:DOC},
    onDisconnect:{addListener:cb=>listeners.add(cb),removeListener:cb=>listeners.delete(cb)},
    postMessage(raw){metrics.trace.push('PRIVATE_DELIVERY');return receive(raw);}};
  function proof(extra={}){return{eligibility,document,route,epoch,channel:channelIdentity,operationId:OP,...extra};}
  function validProof(p){return p&&p.eligibility===eligibility&&p.document===document&&p.epoch===epoch&&p.channel===channelIdentity&&p.operationId===OP&&routeEqual(p.route)&&isCurrent();}
  function crash(){unknown=true;state='UNKNOWN_DENY';current.active=false;for(const cb of [...listeners])cb();}
  function retire(){current.active=false;for(const cb of [...listeners])cb();if(!unknown)state='RETIRED_SPENT';}
  function request(p=proof()){
    if(!validProof(p)||(!options.disableReservationGuard&&state!=='UNSPENT')){metrics.denials++;return Promise.resolve({status:'DENY'});}
    // New proposed DATA-only spend domain: NOT existing Owner.consumePermit.
    state='RESERVED_SPENT';metrics.reservations++;metrics.trace.push('RESERVE_BEFORE_EFFECT');
    if(requestHook)requestHook();
    const thisCourier=createBootstrapCourier({extensionId:EXTENSION,channel:port,operationId:OP,
      consumePermit:async packet=>{
        if(packet.operationId!==OP||!routeEqual(packet.route)||!isCurrent()||unknown)return null;
        metrics.trace.push('DATA_ONLY_CONSUME');
        if(holdPermit)await holdPermit.promise;
        return isCurrent()&&!unknown?true:null;
      },
      scripting:{async executeScript(args){
        if(args.func!==extract||args.world!=='MAIN'||args.target.tabId!==route.tabId||args.target.documentIds.length!==1||args.target.documentIds[0]!==DOC||Object.hasOwn(args,'args')){
          metrics.boundaryErrors.push('WRONG_FIXED_EXECUTION');throw Error('WRONG_FIXED_EXECUTION');
        }
        if(!isCurrent()||unknown){metrics.boundaryErrors.push('EFFECT_AFTER_LOCAL_REVOKE');throw Error('REVOKED');}
        if(state!=='RESERVED_SPENT')metrics.boundaryErrors.push('UNRESERVED_EFFECT');
        state='EFFECT_ATTEMPTED';metrics.extractions++;metrics.trace.push('FIXED_EXTRACTION_ENTERED');
        if(effectHook)effectHook();
        let result=vm.runInNewContext('('+extract.toString()+')()',
          {window,document,fetch(){metrics.boundaryErrors.push('FORBIDDEN_FETCH');throw Error('NO_NETWORK');}},
          {timeout:1000,filename:'actual-bootstrap-extractor.js'});
        // Serialization boundary equivalent to a plain browser result DTO, not proof of Host cloning.
        result=JSON.parse(JSON.stringify(result));
        if(options.mutateResult)result=options.mutateResult(result);
        let item={frameId:0,documentId:DOC,result};
        if(options.mutateItem)item=options.mutateItem(item);
        if(holdEffect)await holdEffect.promise;
        return[item];
      }}
    });
    courier=thisCourier;
    return thisCourier.dispatch().then(outcome=>{if(state==='RESERVED_SPENT'||state==='EFFECT_ATTEMPTED')state=unknown?'UNKNOWN_DENY':'DENIED_SPENT';return outcome;});
  }
  function consume(receipt=lastReceipt,p=proof()){
    const entry=receipts.get(receipt);
    if(!validProof(p)||state!=='DATA_READY'||!entry||entry.consumed||entry.document!==document||entry.epoch!==epoch||entry.channel!==channelIdentity||entry.operationId!==OP){metrics.denials++;return null;}
    entry.consumed=true;state='RECEIPT_CONSUMED';metrics.receiptConsumes++;
    return Object.freeze({kind:'DATA_ONLY',mode:entry.result.mode,target:entry.result.targetId,admission:'BLOCKED',authorizedNewEffect:false});
  }
  function status(){return{state,spent:state!=='UNSPENT',hasReceipt:!!lastReceipt,metrics:JSON.parse(JSON.stringify(metrics)),
    position:current.position,originalOwnerPermitUsed:false,ownerAdmission:'BLOCKED',authorizedNewEffect:false};}
  return{request,consume,status,proof,renderer,snapshot,root,window,current,retire,crash,
    releasePermit:()=>holdPermit?.resolve(),releaseEffect:()=>holdEffect?.resolve(),
    onReservation:fn=>requestHook=fn,onEffect:fn=>effectHook=fn,
    corruptDelivery:raw=>receive(raw),getReceipt:()=>lastReceipt};
}
module.exports={makeFixture};
