'use strict';
// D4-only diagnostics over the existing D3 virtual sources.
const {createReader:base}=require('./reader.cjs');
function once(source,from,to){
 if(source.split(from).length!==2)throw Error('D4 anchor: '+from.slice(0,80));
 return source.replace(from,()=>to);
}
function createReader(options={}){
 const d=base(options);
 if(options.diagnostics!==true)return d;
 const v=d.virtual;
 function edit(id,...pairs){
  let source=d.read('src/'+id).replaceAll('\r\n','\n');
  for(const [from,to] of pairs)source=once(source,from,to);
  v['src/'+id]=source;
 }
 edit('d1-console.js',
  ["'WATCH_CANDIDATES PLAYER_CANDIDATES'", "'WATCH_CANDIDATES PLAYER_CANDIDATES SOURCE_READY SOURCE_ESTABLISH D_DATA D_RESULT DATA_STORE MAIN_EXTRACT READ_BEGIN READ_SETTLEMENT UI BAR ANIMATION'"],
  ["'ZERO ONE MULTIPLE_SAME_DOCUMENT_CONNECTED'", "'ZERO ONE MULTIPLE_SAME_DOCUMENT_CONNECTED ENTRY_SETUP_FAILED AD_WAIT MEDIA_NOT_READY MEDIA_READY WATCH_NOT_MOUNTED PLAYER_NOT_MOUNTED SOURCE_NOT_READY SOURCE_NOT_ESTABLISHED BEFORE_DATA_NOT_READY ATTEMPT_ALREADY_USED ATTEMPT_RESERVED DATA_PREPARE DATA_PREPARE_FAILED DATA_SENT DATA_RECEIVED DATA_PORT_CLOSED DATA_ID_REUSED DATA_ROUTE_VERIFIED DATA_COMMITTED STORE_OPEN_FAILED STORE_TRANSACTION_FAILED STORE_DURABILITY_UNAVAILABLE STORE_ROUTE_INVALID STORE_METADATA_INVALID STORE_DUPLICATE DATA_RECORD_ABSENT DATA_RECORD_MISMATCH EXTRACT_REQUESTED EXTRACT_RETURNED EXTRACT_VALID RESULT_GENERATED RESULT_NULL RESULT_SENT RESULT_SEND_FAILED RESULT_RECEIVED RESULT_VALID RESULT_SCHEMA_INVALID RESULT_ORPHAN RESULT_DISCONNECTED DATA_UNUSABLE DOCUMENT_CHANGED WATCH_CHANGED PLAYER_CHANGED VIDEO_CHANGED TARGET_CHANGED SOURCE_NO_LONGER_READY BEGIN_COMMITTED BEGIN_NOT_REACHED BEGIN_RESULT_UNKNOWN POST_BEGIN_UNKNOWN SHELL_START SHELL_RETURNED BAR_MEDIA_UNAVAILABLE BAR_WATCH_MISMATCH BAR_PLACEMENT_UNAVAILABLE BAR_INSERT_REQUESTED BAR_ATTACHED ANIMATE_REQUESTED'"],
  ["'NONE STARTUP_EXCEPTION", "'DATA_REQUEST_PENDING DATA_SCHEMA_INVALID NONE STARTUP_EXCEPTION"],
  ['function createD1Console(realm) {','function createD1Console(realm, actor) {\n    const ordinals = new WeakMap(), lastReadiness = new WeakMap();\n    let nextOrdinal = 0;'],
  ['            if (seen.has(key)) return;\n            seen.add(key);',`            if (stage==='SOURCE_READY' && scope && typeof scope==='object') {
                if(lastReadiness.get(scope)===key)return;
                lastReadiness.set(scope,key);
            } else {
                if (seen.has(key)) return;
                seen.add(key);
            }`],
  ["sink?.[levels[result]]?.('LF_D1', stage, result, reason);",`let ordinal='UNKNOWN';
            if(scope&&typeof scope==='object'){
                if(!ordinals.has(scope))ordinals.set(scope,++nextOrdinal);
                ordinal=ordinals.get(scope);
            }
            sink?.[levels[result]]?.('LF_D1', actor, stage, result, reason, ordinal, 'CROSS_CONTEXT_UNKNOWN');`]);
 for(const [id,actor] of [['production-entry.js','CONTENT'],['worker-entry.js','WORKER']]){
  edit(id,[".createD1Console(globalThis)",".createD1Console(globalThis,'"+actor+"')"]);
 }
 edit('dev-b-authority.js',
  ["if(!targetId)return {state:'NONWATCH'};","if(snapshot)snapshot.target=targetId; if(!targetId)return {state:'NONWATCH'};"],
  ["const value={document:d,watch,player", "if(snapshot)snapshot.readiness=ad?'AD_WAIT':!ready?'MEDIA_NOT_READY':'MEDIA_READY';\n  const value={document:d,watch,player"],
  ["{api,channel,operationId,reserve,report=()=>{}})", "{api,channel,operationId,reserve,report=()=>{},scope={}})"],
  [' const scope={};\n const privateChannel=', ' report(\'D_DATA\',\'PASS\',\'DATA_ROUTE_VERIFIED\',scope);\n const privateChannel='],
  ["channel:privateChannel,operationId,","channel:privateChannel,operationId,trace:(stage,outcome,why)=>report(stage,outcome,why,scope),"],
  ["await reserve({kind:'DATA_ONLY',operationId,route})","await reserve({kind:'DATA_ONLY',operationId,route},(stage,outcome,why)=>report(stage,outcome,why,scope))"],
  ["return verdict==='COMMITTED';","if(verdict==='COMMITTED')report('DATA_STORE','PASS','DATA_COMMITTED',scope);\n    return verdict==='COMMITTED';"],
  ["{report('BOOTSTRAP','DENIED_POLICY','DATA_REQUEST_DENIED',port);return;}",
   "{report('D_DATA','DENIED_POLICY',closed?'DATA_PORT_CLOSED':pending?'DATA_REQUEST_PENDING':spent.has(request?.operationId)?'DATA_ID_REUSED':'DATA_SCHEMA_INVALID');report('BOOTSTRAP','DENIED_POLICY','DATA_REQUEST_DENIED',port);return;}"],
  ["const operationId=request.operationId;spent.add(operationId);pending=true;\n   try{const op=createDataOperation({api,channel:port,operationId,reserve,report});",
   "const operationId=request.operationId,scope={};spent.add(operationId);pending=true;\n   report('D_DATA','STARTED','DATA_RECEIVED',scope);\n   function reply(result){\n    report('D_RESULT',result?'PASS':'UNKNOWN',result?'RESULT_GENERATED':'RESULT_NULL',scope);\n    if(closed){report('D_RESULT','UNKNOWN','RESULT_DISCONNECTED',scope);return;}\n    try{port.postMessage({kind:'D_RESULT',operationId,route,result});report('D_RESULT','PASS','RESULT_SENT',scope);}\n    catch(error){report('D_RESULT','ERROR_UNEXPECTED','RESULT_SEND_FAILED',scope);throw error;}\n   }\n   try{const op=createDataOperation({api,channel:port,operationId,reserve,report,scope});\n    if(!op)report('ROUTE_VALIDATE','DENIED_POLICY','SENDER_DENIED',scope);"],
  ["    if(!closed)port.postMessage({kind:'D_RESULT',operationId,route,result});\n   }catch{report('BOOTSTRAP','ERROR_UNEXPECTED','DATA_REPLY_EXCEPTION',port);if(!closed)port.postMessage({kind:'D_RESULT',operationId,route,result:null});}finally{pending=false;}",
   "    reply(result);\n   }catch{report('BOOTSTRAP','ERROR_UNEXPECTED','DATA_REPLY_EXCEPTION',scope);if(!closed)reply(null);}finally{pending=false;}"],
  ["for(const r of pending.values())r(null);","for(const {done,scope} of pending.values()){report('D_RESULT','UNKNOWN','RESULT_DISCONNECTED',scope);done(null);}"],
  ["request(operationId){if(closed||used.has(operationId))return Promise.resolve(null);used.add(operationId);return new Promise(done=>{pending.set(operationId,done);try{port.postMessage({kind:'D_DATA',operationId});}catch{report('BOOTSTRAP','ERROR_UNEXPECTED','DATA_SEND_EXCEPTION');pending.delete(operationId);done(null);}});}",
   "request(operationId,scope){report('D_DATA','STARTED','DATA_PREPARE',scope);if(closed||used.has(operationId)){report('D_DATA','DENIED_POLICY',closed?'DATA_PORT_CLOSED':'DATA_ID_REUSED',scope);return Promise.resolve(null);}used.add(operationId);return new Promise(done=>{pending.set(operationId,{done,scope});try{port.postMessage({kind:'D_DATA',operationId});report('D_DATA','PASS','DATA_SENT',scope);}catch{report('D_DATA','ERROR_UNEXPECTED','DATA_SEND_EXCEPTION',scope);pending.delete(operationId);done(null);}});}"],
  ["const done=pending.get(packet?.operationId);if(!done||packet.kind!=='D_RESULT')return;pending.delete(packet.operationId);",
   "if(packet?.kind!=='D_RESULT')return;\n   const entry=pending.get(packet.operationId);if(!entry){report('D_RESULT','DENIED_POLICY','RESULT_ORPHAN');return;}\n   const {done,scope}=entry;pending.delete(packet.operationId);report('D_RESULT','STARTED','RESULT_RECEIVED',scope);"],
  ["{report('BOOTSTRAP','UNKNOWN','DATA_UNAVAILABLE');done(null);return;}",
   "{const why=packet.result===null?'RESULT_NULL':!c.valid?'RESULT_SCHEMA_INVALID':!['tabId','frameId','documentId'].every(k=>route[k]===c.value.route[k])?'RESULT_ROUTE_MISMATCH':c.value.result.code;\n    report('D_RESULT',why==='RESULT_NULL'?'UNKNOWN':'DENIED_POLICY',why,scope);report('BOOTSTRAP','UNKNOWN','DATA_UNAVAILABLE',scope);done(null);return;}\n   report('D_RESULT','PASS','RESULT_VALID',scope);"],
  ["const installed=installDataWorker(api,request=>store.data(request),","const installed=installDataWorker(api,(request,trace)=>store.data(request,trace),"],
  ["createPersistentStore({indexedDB,now,incarnation})","createPersistentStore({indexedDB,now,incarnation,report})"]);
 edit('bootstrap-coordinator.js',
  ['consumePermit, nativeMode })','consumePermit, nativeMode, trace = () => {} })'],
  ["            release(); return outcome('DROPPED');","            trace('MAIN_EXTRACT','DENIED_POLICY','DOCUMENT_UNAVAILABLE');\n            release(); return outcome('DROPPED');"],
  ['            try {\n                results = await execute', "            trace('MAIN_EXTRACT','STARTED','EXTRACT_REQUESTED');\n            try {\n                results = await execute"],
  ["} catch { return deliver(error('INJECTION_FAILED')); }","} catch { trace('MAIN_EXTRACT','ERROR_UNEXPECTED','INJECTION_FAILED'); return deliver(error('INJECTION_FAILED')); }"],
  ['            return deliver(inspect(results));',`            trace('MAIN_EXTRACT','PASS','EXTRACT_RETURNED');
            const checked = inspect(results);
            trace('MAIN_EXTRACT',checked.status==='OK'?'PASS':checked.code==='EXTRACTION_EXCEPTION'?'ERROR_UNEXPECTED':'DENIED_POLICY',
                checked.status==='OK'?'EXTRACT_VALID':checked.code);
            return deliver(checked);`]);
 edit('persistent-store.cjs',
  ["incarnation=globalThis.crypto?.randomUUID?.()})","incarnation=globalThis.crypto?.randomUUID?.(),report=()=>{}})"],
  ["async function transact(keys,change){try{const db=await open();","async function transact(keys,change,trace=()=>{}){let opened=false;try{const db=await open();opened=true;"],
  ["tx.onabort=tx.onerror=()=>{db.close();resolve('UNKNOWN_DENY');};","tx.onabort=tx.onerror=()=>{trace('DATA_STORE','ERROR_UNEXPECTED','STORE_TRANSACTION_FAILED');db.close();resolve('UNKNOWN_DENY');};"],
  ["if(tx.durability!=='strict'){tx.abort();return;}","if(tx.durability!=='strict'){trace('DATA_STORE','DENIED_POLICY','STORE_DURABILITY_UNAVAILABLE');tx.abort();return;}"],
  ["}catch{db.close();resolve('UNKNOWN_DENY');}});}catch{return 'UNKNOWN_DENY';}}",
   "}catch{trace('DATA_STORE','ERROR_UNEXPECTED','STORE_TRANSACTION_FAILED');db.close();resolve('UNKNOWN_DENY');}});}catch{trace('DATA_STORE','ERROR_UNEXPECTED',opened?'STORE_TRANSACTION_FAILED':'STORE_OPEN_FAILED');return 'UNKNOWN_DENY';}}"],
  ["async function data({route,operationId}){if(!routeOK(route)||!opOK(operationId))return 'UNKNOWN_DENY';const k=key(route,operationId,'DATA');return transact([GLOBAL,k],(rows,put)=>{if(clock(rows.get(GLOBAL))===null)return 'UNKNOWN_DENY';if(rows.get(k)!==undefined)return 'ALREADY_SPENT';put(k,{version:1,kind:'DATA',route:{...route},generation:operationId,state:'SPENT'});return 'COMMITTED';});}",
   "async function data({route,operationId},trace=()=>{}){if(!routeOK(route)||!opOK(operationId)){trace('DATA_STORE','DENIED_POLICY','STORE_ROUTE_INVALID');return 'UNKNOWN_DENY';}const k=key(route,operationId,'DATA');return transact([GLOBAL,k],(rows,put)=>{if(clock(rows.get(GLOBAL))===null){trace('DATA_STORE','UNKNOWN','STORE_METADATA_INVALID');return 'UNKNOWN_DENY';}if(rows.get(k)!==undefined){trace('DATA_STORE','DENIED_POLICY','STORE_DUPLICATE');return 'ALREADY_SPENT';}put(k,{version:1,kind:'DATA',route:{...route},generation:operationId,state:'SPENT'});return 'COMMITTED';},trace);}"],
  ["if(t===null||data?.version!==1||data.kind!=='DATA'||data.state!=='SPENT'||data.generation!==generation||!same(data.route,route))return 'UNKNOWN_DENY';",
   "if(t===null||data?.version!==1||data.kind!=='DATA'||data.state!=='SPENT'||data.generation!==generation||!same(data.route,route)){report('DATA_STORE','UNKNOWN',t===null?'STORE_METADATA_INVALID':data===undefined?'DATA_RECORD_ABSENT':'DATA_RECORD_MISMATCH');return 'UNKNOWN_DENY';}"],
  ["if(action==='UNKNOWN'){put(k,","if(action==='UNKNOWN'){if(row.stage==='DISPATCHING'||row.stage==='UNKNOWN')report('READ_SETTLEMENT','UNKNOWN','POST_BEGIN_UNKNOWN');put(k,"]);
 edit('dev-d-reconcile.js',
  ['let active=null,pending=null,attempt=null;',`let active=null,pending=null,attempt=null, observedTarget, routeScope={};
 const attemptScopes=new WeakMap();`],
  ['  // Report after observation, so no console call can interleave the queries.',`  // Report after observation, so no console call can interleave the queries.
  if(snapshot.target!==observedTarget){observedTarget=snapshot.target;routeScope={};}
  const scope=active&&observed.value?.targetId===observedTarget&&authorityScope(active)||routeScope;
  const why=snapshot.watch==='ZERO'?'WATCH_NOT_MOUNTED':snapshot.player==='ZERO'?'PLAYER_NOT_MOUNTED':
   snapshot.readiness??observed.reason??'SOURCE_NOT_READY';
  report('SOURCE_READY',observed.state==='READY'?'PASS':
   observed.state==='WAIT'||snapshot.watch==='ZERO'||snapshot.player==='ZERO'?'WAIT_EXPECTED':'UNKNOWN',why,scope);`],
  ["snapshot.watch==='ONE'?'PASS':'UNKNOWN',snapshot.watch);","snapshot.watch==='ONE'?'PASS':'UNKNOWN',snapshot.watch,scope);"],
  ["snapshot.player==='ONE'?'PASS':'UNKNOWN',snapshot.player);","snapshot.player==='ONE'?'PASS':'UNKNOWN',snapshot.player,scope);"],
  [' async function step(){',' function authorityScope(candidate){return attemptScopes.get(candidate);}\n async function step(){'],
  ["  if(observed.state!=='READY'){","  if(observed.state!=='READY'){\n   const status=observed.state==='WAIT'||observed.state==='NONWATCH'||observed.reason==='WATCH_NOT_UNIQUE'&&lastSnapshot.watch==='ZERO'||observed.reason==='PLAYER_NOT_UNIQUE'&&lastSnapshot.player==='ZERO'?'WAIT_EXPECTED':'UNKNOWN';\n   report('D_DATA',status,'BEFORE_DATA_NOT_READY',routeScope);\n   if(!active)report('UI',status,'SOURCE_NOT_ESTABLISHED',routeScope);"],
  ['function observeWithSnapshot(){\n  const snapshot={};','let lastSnapshot;\n function observeWithSnapshot(){\n  const snapshot={};lastSnapshot=snapshot;'],
  ["{report('GENERATION','DENIED_POLICY','ATTEMPT_SPENT_DENY',attempt);","{report('D_DATA','DENIED_POLICY','ATTEMPT_ALREADY_USED',attempt);report('GENERATION','DENIED_POLICY','ATTEMPT_SPENT_DENY',attempt);"],
  ['  attempt=identity;','  attempt=identity;\n  report(\'SOURCE_ESTABLISH\',\'STARTED\',\'ATTEMPT_RESERVED\',identity);'],
  ["const bytes=new Uint8Array(16);realm.crypto.getRandomValues(bytes);const operationId=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');",
   "let operationId;try{const bytes=new Uint8Array(16);realm.crypto.getRandomValues(bytes);operationId=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}catch(error){report('D_DATA','ERROR_UNEXPECTED','DATA_PREPARE_FAILED',identity);throw error;}"],
  ['dataChannel.request(operationId),latest=observeWithSnapshot();','dataChannel.request(operationId,identity),latest=observeWithSnapshot();'],
  ["{report('GENERATION','DENIED_POLICY','STALE_DENY',identity);",
   "{const fields={document:'DOCUMENT_CHANGED',watch:'WATCH_CHANGED',player:'PLAYER_CHANGED',video:'VIDEO_CHANGED',targetId:'TARGET_CHANGED'};const field=Object.keys(fields).find(k=>latest.value&&latest.value[k]!==identity[k]);report('SOURCE_ESTABLISH','DENIED_POLICY',fields[field]??'SOURCE_NO_LONGER_READY',identity);report('GENERATION','DENIED_POLICY','STALE_DENY',identity);"],
  ["if(!established.ok){report('GENERATION'","if(!established.ok){report('SOURCE_ESTABLISH','DENIED_POLICY',!result||!result.continuation||!result.context?'DATA_UNUSABLE':result.mode!=='live'?'MODE_NOT_LIVE':result.targetId!==latest.value.targetId?'TARGET_CHANGED':'SOURCE_ESTABLISHMENT_DENIED',identity);report('UI','WAIT_EXPECTED','SOURCE_NOT_ESTABLISHED',identity);report('GENERATION'"],
  ["report('GENERATION','PASS','NONE',c);active=c;return {state:'ADMITTED',candidate:c};",
   "attemptScopes.set(c,identity);report('SOURCE_ESTABLISH','PASS','NONE',identity);report('GENERATION','PASS','NONE',identity);active=c;return {state:'ADMITTED',candidate:c,d4Scope:identity};"]);
 edit('dev-d-client.js',
  ['report(stage,result,reason,candidate)','report(stage,result,reason,next.d4Scope??candidate)'],
  ['  startContent({createBridge()', "  diagnose('UI','STARTED','SHELL_START');\n  startContent({createBridge()"],
  ['navigation:wake})});','navigation:wake,diagnose})});\n  diagnose(\'UI\',\'PASS\',\'SHELL_RETURNED\');']);
 edit('dev-d-accounting.js',
  ["if(!encoded.ok||!await reserve(key,current,eligible)){denied++;","if(!encoded.ok||!await reserve(key,current,eligible)){report('READ_BEGIN','DENIED_POLICY','BEGIN_NOT_REACHED');denied++;"],
  ["if(!await hold(key,current,eligible,false)){denied++;","if(!await hold(key,current,eligible,false)){report('READ_BEGIN','DENIED_POLICY','BEGIN_NOT_REACHED');denied++;"],
  ["if(store.beforeDispatch&&await store.beforeDispatch({key})!=='COMMITTED'){report('ACCOUNTING'",
   "if(store.beforeDispatch&&await store.beforeDispatch({key})!=='COMMITTED'){report('READ_BEGIN','UNKNOWN','BEGIN_RESULT_UNKNOWN');report('ACCOUNTING'"],
  ["  if(!await hold(key,current,eligible,!!store.beforeDispatch)){denied++;", "  if(store.beforeDispatch)report('READ_BEGIN','PASS','BEGIN_COMMITTED');\n  if(!await hold(key,current,eligible,!!store.beforeDispatch)){if(store.beforeDispatch)report('READ_SETTLEMENT','UNKNOWN','POST_BEGIN_UNKNOWN');denied++;"],
  ["report('READ_DISPATCH','ERROR_UNEXPECTED','FETCH_FAILED');", "report('READ_DISPATCH','ERROR_UNEXPECTED','FETCH_FAILED');if(store.beforeDispatch)report('READ_SETTLEMENT','UNKNOWN','POST_BEGIN_UNKNOWN');"],
  ["}catch(e){try{await store.unknown(key);}finally{reportMeasurement(false);}",
   "}catch(e){if(store.beforeDispatch)report('READ_SETTLEMENT','UNKNOWN','POST_BEGIN_UNKNOWN');try{await store.unknown(key);}finally{reportMeasurement(false);}"]);
 edit('youtube-chat.js',
  ["            const animation = node.animate([","            dependencies.d4Diagnostics?.('ANIMATION','STARTED','ANIMATE_REQUESTED');\n            const animation = node.animate(["],
  ["    const renderer = createRenderer({","    const renderer = createRenderer({\n        d4Diagnostics: devLife?.diagnose,"],
  ["    function attachManagementBar() {\n        const media = getCurrentMainMedia();\n        if (!media) {",
   "    function attachManagementBar() {\n        const media = getCurrentMainMedia();\n        if (!media) {\n            devLife?.diagnose?.('BAR','WAIT_EXPECTED','BAR_MEDIA_UNAVAILABLE');"],
  ["if (!watchRoot || !watchRoot.contains(media.player)) {","if (!watchRoot || !watchRoot.contains(media.player)) {\n            devLife?.diagnose?.('BAR','WAIT_EXPECTED','BAR_WATCH_MISMATCH');"],
  ["if (!placement?.parent || !watchRoot.contains(placement.parent)) {","if (!placement?.parent || !watchRoot.contains(placement.parent)) {\n            devLife?.diagnose?.('BAR','WAIT_EXPECTED','BAR_PLACEMENT_UNAVAILABLE');"],
  ["        placement.parent.insertBefore(bar, placement.before);",
   "        devLife?.diagnose?.('BAR','STARTED','BAR_INSERT_REQUESTED');\n        placement.parent.insertBefore(bar, placement.before);\n        devLife?.diagnose?.('BAR','PASS','BAR_ATTACHED');"]);
 return {...d,read:id=>v[id]??d.read(id)};
}
module.exports={createReader};
