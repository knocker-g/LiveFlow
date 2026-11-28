'use strict';
// Explicit isolated D startup only. Existing shell/Owner/Scope/Renderer are reused.
const authority=require('./dev-b-authority.js');
const {createAccounting,B2_POLICY}=require('./dev-d-accounting.js');
const {createReconciler}=require('./dev-d-reconcile.js');
const {exactManifest}=require('./production-manifest.js');
const responsePolicy=require('./dev-d-response-policy.js');
const {validResponsePolicy}=require('./response-body.cjs');
const installations=new WeakMap();
function startD({api,realm,startContent,createBridge,b2=false,measure=false,report=()=>{}}){
 report('CONTENT_START','STARTED');
 if(!validResponsePolicy(responsePolicy)||(b2&&(!B2_POLICY||responsePolicy.maxBytes!==1048576))){report('CONTENT_START','DENIED_POLICY','RESPONSE_POLICY_UNQUALIFIED');return null;}
 const document=realm.document;if(installations.has(document))return installations.get(document);
 const installationKey=Symbol.for('LiveFlow.DSecureV1.ISOLATED.installation');
 try{if(Object.getOwnPropertyDescriptor(realm,installationKey)||!exactManifest(api.runtime.getManifest())){report('CONTENT_START','DENIED_POLICY','MANIFEST_DENIED');return null;}Object.defineProperty(realm,installationKey,{value:document,configurable:false,writable:false});}catch{report('CONTENT_START','ERROR_UNEXPECTED','STARTUP_EXCEPTION');return null;}
 let stopped=false,queued=false,running=false,again=false,reconciler=null,channel=null,current=null,removeWake=null;
 const records=new WeakMap(),listeners=[];let observer=null;
 let measurementReceipt=null;
 const onMeasurement=b2&&measure ? receipt=>{if(measurementReceipt===null)measurementReceipt=receipt;} : null;
 function wake(){if(stopped)return;if(running){again=true;return;}if(queued)return;queued=true;realm.queueMicrotask(()=>{queued=false;void advance();});}
 function dispose(){if(stopped)return;stopped=true;removeWake?.();observer?.disconnect();for(const remove of listeners)remove();current?.coordinator?.begin();}
 async function advance(){if(stopped||running)return;running=true;try{
  if(realm.document!==document){dispose();return;}
  if(!channel)channel=await authority.connectDataChannel(api,document,report);if(stopped||!channel){if(!stopped)report('PORT_CONNECT','UNKNOWN','CHANNEL_UNAVAILABLE');return;}
  if(!reconciler){removeWake=channel.onWake(wake);reconciler=createReconciler({authority,realm,dataChannel:channel,report,retirement:c=>records.get(c)?.coordinator,readSettled:c=>{const r=records.get(c);return !!r&&r.accounting.canRetire(r.key);}});}
  if(current){await current.accounting.wake();current.bridge?.synchronize();}
  const next=await reconciler.step();if(stopped||next.state!=='ADMITTED')return;
  const candidate=next.candidate,info=authority.inspect(candidate);if(!info)return;
  const diagnose=(stage,result,reason)=>report(stage,result,reason,candidate);
  const localTicket=authority.mint(candidate);if(!localTicket){diagnose('OWNER_ADMISSION','DENIED_POLICY','TICKET_DENIED');return;}
  const accounting=createAccounting({store:channel.bound(info.operationId),now:()=>realm.performance.now(),responsePolicy,requestPolicy:b2?B2_POLICY:undefined,onMeasurement,report:diagnose});
  const key=info.operationId,record={candidate,accounting,key,bridge:null,coordinator:null,shell:null};
  const transport=accounting.transport({epoch:key,current:()=>authority.current(candidate),eligible:()=>authority.observe(realm,info.route).state==='READY',send:(...a)=>realm.fetch(...a)});
  const dev={diagnose,transport:(_kind,...a)=>transport(...a),disposeA:()=>record.shell?.dispose(),bindA(bridge,coordinator,ownerPort){
    if(!coordinator||record.coordinator||ownerPort.readLifetime().document!==document)throw Error('D_L1_BINDING');
    record.bridge=bridge;record.coordinator=coordinator;records.set(candidate,record);
    ownerPort.localReadExit?.subscribeCompletion?.(wake);
  }};
  current=record;
  startContent({createBridge(){const bridge=createBridge({api,realm,dev,successor:{candidate,localTicket,ack:null}});record.bridge=bridge;
    const observer=bridge.rendererObserver;return Object.freeze({...bridge,rendererObserver:Object.freeze({...observer,onTerminal(...a){try{return observer.onTerminal(...a);}finally{wake();}},onFault(...a){try{return observer.onFault(...a);}finally{wake();}}})});},devLife:Object.freeze({capture:s=>{record.shell=s;},navigation:wake})});
 }catch{
  report('CONTENT_START','ERROR_UNEXPECTED','ASSEMBLY_EXCEPTION',current?.candidate);
  /* Unknown assembly is denial, never Original fallback or a retry. */
  dispose();
 }finally{running=false;if(again&&!stopped){again=false;wake();}}}
 function listen(target,type){target.addEventListener(type,wake,true);listeners.push(()=>target.removeEventListener(type,wake,true));}
 for(const event of ['yt-navigate-start','yt-navigate-finish','yt-page-data-updated','visibilitychange'])listen(realm,event);
 for(const event of ['loadeddata','canplay','playing','pause','seeking','seeked','ratechange'])listen(document,event);
 realm.addEventListener('pagehide',dispose,{once:true});
 try{observer=new realm.MutationObserver(wake);observer.observe(document.documentElement||document,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});}catch{}
 report('CONTENT_START','PASS');
 const client=Object.freeze({wake,dispose,measurementReceipt:()=>measurementReceipt,localState:()=>Object.freeze({stopped,mounted:!!current?.coordinator})});installations.set(document,client);wake();return client;
}
module.exports=Object.freeze({startD});
