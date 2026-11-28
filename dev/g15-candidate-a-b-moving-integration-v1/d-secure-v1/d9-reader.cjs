'use strict';
const {createReader: base}=require('./d8-reader.cjs');

function classifyEnvelope(result) {
    if (result.status==='OK') return {kind:'VALID_DATA',result};
    if (result.stage==='MAIN' && result.code==='SOURCE_NOT_READY') return {kind:'WAIT_SOURCE'};
    if (result.code==='INJECTION_FAILED') return {kind:'TRANSPORT_UNKNOWN'};
    return {kind:'POLICY_DENIED'};
}

function createReader(options={}) {
    const reader=base(options);
    if (options.diagnostics!==true) return reader;
    function edit(id,pairs) {
        const file='src/'+id+'.js';
        let source=reader.read(file).replaceAll('\r\n','\n');
        for (const [before,after] of pairs) {
            if (source.split(before).length!==2) throw Error('D9 anchor '+id+': '+before);
            source=source.replace(before,()=>after);
        }
        reader.virtual[file]=source;
    }
    edit('bootstrap-contract', [
        ["const MAIN_ERRORS = Object.freeze(['ABSENT_CONTEXT'", "const MAIN_ERRORS = Object.freeze(['SOURCE_NOT_READY', 'ABSENT_CONTEXT'"]
    ]);
    edit('bootstrap-coordinator', [
        ["return {status: 'ERROR', stage: 'MAIN', code: 'INVALID_SOURCE'};",
         `const waiting = checked.value.code === 'IS_WATCH_ROOT_ABSENT' || checked.value.code === 'IS_WATCH_DATA_MISSING';
            return {status: 'ERROR', stage: 'MAIN', code: waiting ? 'SOURCE_NOT_READY' : 'INVALID_SOURCE'};`]
    ]);
    edit('dev-b-authority', [
        ["function observe(realm,route,snapshot){", `function observeTarget(realm){
 try{return targetFromURL(captureNativeAccess(realm).url(realm.document));}catch{return undefined;}
}
function observe(realm,route,snapshot){`],
        ["Object.freeze({inspectSender,observe,admit,", "Object.freeze({inspectSender,observe,observeTarget,admit,"],
        ["function createDataOperation(", classifyEnvelope.toString()+"\nfunction createDataOperation("],
        ["code,scope);return;}\n  report('BOOTSTRAP','PASS'", "code,scope);answer=Object.freeze(c.value.result);return;}\n  report('BOOTSTRAP','PASS'"],
        ["ports.add(port);let closed=false,pending=false;const spent=new Set();",
         "ports.add(port);let closed=false,pending=false;const spent=new Map();"],
        ["     if(bound){const methods=", "     if(bound && spent.get(request.generation)===true){const methods="],
        ["spent.add(operationId);pending=true;", "spent.set(operationId,false);pending=true;"],
        ["    reply(result);", "    reply(result);\n    if(result?.status==='OK'&&!closed)spent.set(operationId,true);"],
        ["result?'PASS':'UNKNOWN',result?'RESULT_GENERATED':'RESULT_NULL'",
         "result?.status==='OK'?'PASS':result?'DENIED_POLICY':'UNKNOWN',result?'RESULT_GENERATED':'RESULT_NULL'"],
        ["}catch(error){report('PORT_CONNECT','ERROR_UNEXPECTED','PORT_CONNECT_EXCEPTION');throw error;}",
         "}catch(error){report('PORT_CONNECT','ERROR_UNEXPECTED','PORT_CONNECT_EXCEPTION');resolve(null);return;}"],
        [" const promise=new Promise(resolve=>{"," let promise;promise=new Promise(resolve=>{"],
        ["closed=true;for(const r of accounts.values())", "closed=true;if(contentChannels.get(document)===promise)contentChannels.delete(document);wakeListeners.clear();for(const r of accounts.values())"],
        ["done(null);}pending.clear();", "done({kind:'TRANSPORT_UNKNOWN'});}pending.clear();"],
        ["resolve(Object.freeze({route,onWake(f)", "resolve(Object.freeze({route,get closed(){return closed;},close(){if(!closed)port.disconnect();},onWake(f)"],
        ["return Promise.resolve(null);}used.add(operationId);",
         "return Promise.resolve({kind:closed?'TRANSPORT_UNKNOWN':'POLICY_DENIED'});}used.add(operationId);"],
        ["pending.delete(operationId);done(null);", "pending.delete(operationId);done({kind:'TRANSPORT_UNKNOWN'});"],
        ["    report('D_RESULT',why==='RESULT_NULL'?'UNKNOWN':'DENIED_POLICY',why,scope);report('BOOTSTRAP','UNKNOWN','DATA_UNAVAILABLE',scope);done(null);return;}",
         `    report('D_RESULT',why==='RESULT_NULL'?'UNKNOWN':'DENIED_POLICY',why,scope);
    done(packet.result===null ? {kind:'TRANSPORT_UNKNOWN'} :
      !c.valid||why==='RESULT_ROUTE_MISMATCH' ? {kind:'POLICY_DENIED'} : classifyEnvelope(c.value.result));
    return;}`],
        ["route});done(result);", "route});done(classifyEnvelope(result));"],
        ["});contentChannels.set(document,promise);return promise;",
         `});contentChannels.set(document,promise);
 const remove=()=>{if(contentChannels.get(document)===promise)contentChannels.delete(document);};
 void promise.then(value=>{if(!value||value.closed)remove();},remove);return promise;`]
    ]);
    edit('dev-d-reconcile', [
        ["const snapshot = {};\n        authority.observe(realm, undefined, snapshot);\n        sample(snapshot.target, type);",
         "sample(authority.observeTarget(realm), type);"],
        ["let active=null,activeNavigation=null,pending=null,attempt=null,",
         "let active=null,activeNavigation=null,pending=null,attempt=null,retired=null,"],
        ["authority.retire(active);}", "if(retired!==active){authority.retire(active);retired=active;report('GENERATION','PASS','RETIREMENT_COMPLETED',active);}}"],
        ["if(observed.state==='WAIT')report('GENERATION','WAIT_EXPECTED','WAIT',active);",
         "if(observed.state==='WAIT')report('GENERATION','WAIT_EXPECTED','WAIT_MEDIA',active);"],
        ["   report('GENERATION',observed.state==='UNKNOWN'?'UNKNOWN':'WAIT_EXPECTED',observed.reason??observed.state,active);",
         `   if(navigationState&&observed.state==='WAIT')navigationState.mediaWait=true;
   report('GENERATION',observed.state==='UNKNOWN'?'UNKNOWN':'WAIT_EXPECTED',
     observed.state==='WAIT'?'WAIT_MEDIA':observed.reason??observed.state,routeScope);`],
        [`  // Both hints are scoped to an observed route. They make a single
  // DATA attempt eligible for verification without vouching for MAIN data.
  if (!navigationState || (navigationState.pending &&
      (!navigationState.navigationFinished || !core.canReevaluatePageLifecycle({
          navigationPending: navigationState.pending,
          pageDataUpdatedSeen: navigationState.pageDataUpdated,
          navigationFinished: navigationState.navigationFinished
      })))) return {state:'WAIT_SOURCE'};`,
         `  // A route-scoped hint or observed media recovery only opens the
  // existing one-shot verification. MAIN hydration is verified by DATA.
  if(!navigationState || navigationState.pending && !navigationState.navigationFinished &&
     !navigationState.mediaWait && !core.canReevaluatePageLifecycle({
        navigationPending:true,pageDataUpdated:navigationState.pageDataUpdated
     })){
    report('GENERATION','WAIT_EXPECTED','WAIT_NAVIGATION',routeScope);
    return {state:'WAIT_SOURCE'};
  }`],
        ["  if(pending)return pending;", "  if(!dataChannel.available()){report('PORT_CONNECT','WAIT_EXPECTED','WAIT_PORT',routeScope);return {state:'WAIT_PORT'};}\n  if(pending)return pending;"],
        ["const result=await dataChannel.request(operationId,identity),latest=observeWithSnapshot();",
         "const outcome=await dataChannel.request(operationId,identity),latest=observeWithSnapshot();"],
        ["return {state:'STALE_DENY'};}", "report('SOURCE_ESTABLISH','DENIED_POLICY','STALE_GENERATION',identity);return {state:'STALE_GENERATION'};}"],
        ["   // Actual old-D lifecycle predicate, retained in current chat-read-core.",
         `   if(outcome.kind!=='VALID_DATA'){
    const waiting=outcome.kind==='WAIT_SOURCE';
    report('SOURCE_ESTABLISH',waiting?'WAIT_EXPECTED':outcome.kind==='TRANSPORT_UNKNOWN'?'UNKNOWN':'DENIED_POLICY',waiting?'WAIT_SOURCE_UPDATE':outcome.kind,identity);
    return {state:outcome.kind};
   }
   const result=outcome.result;
   // DATA still must match the current source. A hint is not a DATA receipt.`],
        ["navigationPending:navigationState.pending,pageDataUpdated:navigationState.pageDataUpdated,",
         `navigationPending:navigationState.pending,
    // The fixed result on this exact route can attest source availability.
    // It does not retroactively mark a page-data event as received.
    pageDataUpdated:navigationState.pageDataUpdated || result.targetId===latest.value.targetId,`],
        ["return {state:'SOURCE_ESTABLISHMENT_DENIED'};}", "return {state:'POLICY_DENIED'};}"],
        ["active=c;activeNavigation", "report('SOURCE_ESTABLISH','PASS','VALID_CURRENT',identity);active=c;activeNavigation"]
    ]);
    edit('dev-d-client', [
        [" const navigation=createNavigationReadiness(authority,realm);", " const navigation=createNavigationReadiness(authority,realm);\n let pinnedRoute=null;"],
        [`  if(!channel)channel=await authority.connectDataChannel(api,document,report);if(stopped||!channel){if(!stopped)report('PORT_CONNECT','UNKNOWN','CHANNEL_UNAVAILABLE');return;}
  if(!reconciler){removeWake=channel.onWake(wake);reconciler=createReconciler({authority,realm,dataChannel:channel,navigation,report,`,
         `  if(!channel || channel.closed){
   removeWake?.();removeWake=null;
   const candidate=await authority.connectDataChannel(api,document,report);
   if(stopped||realm.document!==document){candidate?.close();dispose();return;}
   if(candidate&&!candidate.closed){
    if(pinnedRoute&&!['tabId','frameId','documentId'].every(k=>pinnedRoute[k]===candidate.route[k])){
     report('PORT_CONNECT','DENIED_POLICY','ROUTE_MISMATCH');candidate.close();dispose();return;
    }
    channel=candidate;pinnedRoute=channel.route;removeWake=channel.onWake(wake);
   }else{channel=null;report('PORT_CONNECT','WAIT_EXPECTED','WAIT_PORT');}
  }
  if(!reconciler&&pinnedRoute){
   const dataChannel={route:pinnedRoute,available:()=>!!channel&&!channel.closed,request:(...args)=>
     channel&&!channel.closed?channel.request(...args):Promise.resolve({kind:'TRANSPORT_UNKNOWN'})};
   reconciler=createReconciler({authority,realm,dataChannel,navigation,report,`],
        ["  const next=await reconciler.step();", "  if(!reconciler)return;\n  const next=await reconciler.step();"],
        ["  const candidate=next.candidate,info=", "  if(!channel||channel.closed)return;\n  const candidate=next.candidate,info="]
    ]);
    edit('dev-d-accounting', [
        ["if(a==='NO_DEBIT')report('ACCOUNTING','WAIT_EXPECTED','NO_DEBIT');",
         "if(a==='NO_DEBIT')report('ACCOUNTING','WAIT_EXPECTED','WAIT_ACCOUNTING');"]
    ]);
    edit('d1-console', [
        [' ENTRY_SETUP_FAILED ', ' SOURCE_NOT_READY VALID_CURRENT STALE_GENERATION WAIT_SOURCE_UPDATE WAIT_NAVIGATION WAIT_MEDIA '+
         'WAIT_ACCOUNTING WAIT_PORT RETIREMENT_COMPLETED POLICY_DENIED TRANSPORT_UNKNOWN ENTRY_SETUP_FAILED ']
    ]);
    return reader;
}
module.exports={createReader};
