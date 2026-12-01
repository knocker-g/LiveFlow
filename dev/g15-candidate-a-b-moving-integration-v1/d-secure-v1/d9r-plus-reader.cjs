'use strict';
const {createReader: base} = require('./d9r-reader.cjs');
const {createDataBudget, targetLagBudgetSource} = require('./d9r-plus-store.cjs');
const DATA_CADENCE_MS = 100;

function createDataWaitQueue(store, host) {
    const queue = new Map();
    let timer = null, checking = false, changed = false;
    const needsWake = row => row.waiting && !row.notified;
    const hasWaiter = () => {
        for (const row of queue.values()) if (needsWake(row)) return true;
        return false;
    };
    function notify() {
        timer = null;
        // Each confirmed no-debit waiter gets one hint. The durable
        // transaction alone decides which responding Port can extract.
        for (const row of queue.values()) {
            if (!needsWake(row)) continue;
            row.notified = true;
            try { row.port.postMessage({kind: 'D_BUDGET_WAKE', budget: 'DATA'}); }
            catch { queue.delete(row.port); }
        }
    }
    async function refresh() {
        const delay = await store.nextDataWakeDelay();
        if (Number.isFinite(delay) && delay >= 0 && hasWaiter()) timer = host.set(notify, Math.ceil(delay));
    }
    function wake() {
        if (timer !== null || !hasWaiter()) return;
        if (checking) { changed = true; return; }
        checking = true;
        void refresh().catch(() => {}).finally(() => {
            checking = false;
            if (changed) { changed = false; wake(); }
        });
    }
    function begin(port, operationId, sourceId, targetId) {
        let row = queue.get(port);
        if (row && (row.operationId !== operationId || row.sourceId !== sourceId || row.targetId !== targetId)) return null;
        if (!row) {
            row = {port, operationId, sourceId, targetId, scope: {}, waiting: false, notified: false};
            queue.set(port, row);
        }
        row.waiting = false;
        row.notified = false;
        return row;
    }
    function remove(port, operationId) {
        const row = queue.get(port);
        if (row && (operationId === undefined || row.operationId === operationId && row.waiting)) {
            queue.delete(port);
        }
    }
    function end(row, waiting) {
        if (queue.get(row.port) === row) {
            if (waiting) row.waiting = true;
            else queue.delete(row.port);
        }
        // An execution can settle even after its Port has disconnected.
        wake();
    }
    return {begin, end, remove};
}

function createReader(options = {}) {
    const reader = base(options);
    if (options.diagnostics !== true) return reader;
    function edit(name, ...changes) {
        const file = 'src/' + name;
        let source = reader.read(file).replaceAll('\r\n', '\n');
        for (const [before, after] of changes) {
            if (source.split(before).length !== 2) throw Error('D9R+ anchor ' + file + ': ' + before);
            source = source.replace(before, () => after);
        }
        reader.virtual[file] = source;
    }
    edit('persistent-store.cjs',
        [reader.read('src/persistent-store.cjs').split(/\r?\n/).find(line => line.startsWith(' async function data(')),
            ' const dataBudget=('+(options.b1 === true ? targetLagBudgetSource() : createDataBudget.toString())+
                ')({transact,clock,key,routeOK,opOK,incarnation,cadence:'+DATA_CADENCE_MS+'});'],
        ["data.state!=='SPENT'||data.generation", "data.state!=='SPENT'||data.dataPolicy!=='D9R_PLUS'||data.result!=='READY'||data.generation"],
        ['return Object.freeze({data,bound,nextWakeDelay});',
            'return Object.freeze({data:dataBudget.reserve,finishData:dataBudget.finish,nextDataWakeDelay:dataBudget.nextDataWakeDelay,bound,nextWakeDelay});']);
    edit('bootstrap-coordinator.js',
        ["        if (checked.value.status === 'ERROR' && diagnosticCodes.includes(checked.value.code)) {",
            "        if (checked.value.status === 'ERROR' && checked.value.code === 'SOURCE_NOT_READY') return error('RESULT_INVALID');\n" +
            "        if (checked.value.status === 'ERROR' && diagnosticCodes.includes(checked.value.code)) {"]);
    edit('dev-b-authority.js',
        ['function createDataOperation({api,channel,operationId,reserve,report=()=>{},scope={}})',
            'function createDataOperation({api,channel,operationId,sourceId,targetId,reserve,settle,now,report=()=>{},scope={}})'],
        ['let used=false,answer=null,sawEnvelope=false;', 'let used=false,answer=null,sawEnvelope=false,verdict=null,completedAt=null;'],
        ["code==='INJECTION_FAILED'||code==='EXTRACTION_EXCEPTION'?'ERROR_UNEXPECTED':'DENIED_POLICY',code,scope",
            "code==='SOURCE_NOT_READY'?'WAIT_EXPECTED':code==='INJECTION_FAILED'||code==='EXTRACTION_EXCEPTION'?'ERROR_UNEXPECTED':'DENIED_POLICY',code,scope"],
        ['const courier=createBootstrapCourier({scripting:api.scripting,',
            `const scripting={async executeScript(request){
  const results=await api.scripting.executeScript(request);
  completedAt=now();
  return results;
 }};
 const courier=createBootstrapCourier({scripting,`],
        ["const verdict=await reserve({kind:'DATA_ONLY',operationId,route},", "verdict=await reserve({kind:'DATA_ONLY',operationId,sourceId,targetId,route},"],
        ["verdict==='UNKNOWN_DENY'?'UNKNOWN':'DENIED_POLICY',verdict,scope",
            "verdict==='UNKNOWN_DENY'?'UNKNOWN':verdict==='DATA_SLOT_BUSY'||verdict==='DATA_CADENCE_WAIT'?'WAIT_EXPECTED':'DENIED_POLICY',verdict,scope"],
        ["if(!sawEnvelope&&!answer)report('BOOTSTRAP','UNKNOWN',outcome.status,scope);return answer;},route});",
            `if(!sawEnvelope&&!answer)report('BOOTSTRAP','UNKNOWN',outcome.status,scope);
  if(verdict==='DATA_SLOT_BUSY'||verdict==='DATA_CADENCE_WAIT')return {waiting:verdict};
  if(verdict!=='COMMITTED')return {result:answer};
  if(completedAt===null){
   report('DATA_STORE','UNKNOWN','DATA_SETTLEMENT_UNKNOWN',scope);return {result:null};
  }
  const qualified=answer?.status==='OK'&&answer.targetId===targetId&&answer.mode==='live';
  const state=qualified?'READY':answer?.stage==='MAIN'&&answer.code==='SOURCE_NOT_READY'?'SOURCE_NOT_READY':'DENIED';
  if(await settle({route,operationId,result:state,completedAt})!=='COMMITTED'){
   report('DATA_STORE','UNKNOWN','DATA_SETTLEMENT_UNKNOWN',scope);return {result:null};
  }
  report('DATA_STORE','PASS','DATA_LOCAL_SETTLED',scope);
  return {result:answer,qualified};},route});`],
        ['function installDataWorker(', createDataWaitQueue.toString() + '\nfunction installDataWorker('],
        ['const ports=new Set();let wakeTimer=null,wakeAt=Infinity;',
            'const ports=new Set(),dataQueue=createDataWaitQueue(accountingStore,wakeHost);let wakeTimer=null,wakeAt=Infinity;'],
        ["p.postMessage({kind:'D_BUDGET_WAKE'});", "p.postMessage({kind:'D_BUDGET_WAKE',budget:'READ'});"],
        ['closed=true;ports.delete(port);', 'closed=true;ports.delete(port);dataQueue.remove(port);'],
        ["   if(request?.kind==='D_SOURCE_ADMITTED'", `   if(request?.kind==='D_DATA_CANCEL'){
    if(!closed&&Reflect.ownKeys(request).length===2)dataQueue.remove(port,request.operationId);
    return;
   }
   if(request?.kind==='D_SOURCE_ADMITTED'`],
        ["Reflect.ownKeys(request).length!==2||request.kind!=='D_DATA'||!/^[a-f0-9]{32}$/.test(request.operationId)||spent.has(request.operationId)",
            "Reflect.ownKeys(request).length!==4||request.kind!=='D_DATA'||typeof request.targetId!=='string'||!request.targetId||request.targetId.length>1024||typeof request.sourceId!=='string'||!/^[a-f0-9]{32}$/.test(request.sourceId)||typeof request.operationId!=='string'||!/^[a-f0-9]{32}$/.test(request.operationId)||spent.has(request.operationId)"],
        ['const operationId=request.operationId,scope={};if(offered)spent.get(offered).revoked=true;offered=null;spent.set(operationId,null);pending=true;',
            `const {operationId,sourceId,targetId}=request;
   const queued=dataQueue.begin(port,operationId,sourceId,targetId);
   if(!queued){port.postMessage({kind:'D_RESULT',operationId,route,result:null});return;}
   const {scope}=queued;
   pending=true;
   let waiting=false;
   function wait(reason){
    waiting=true;
    report('DATA_STORE','WAIT_EXPECTED',reason,scope);
    if(sourceId!==operationId)report('DATA_STORE','WAIT_EXPECTED','RECOVERY_WAIT_BUDGET',scope);
    if(!closed)port.postMessage({kind:'D_DATA_WAIT',operationId,route,reason});
   }
   async function claim(input,trace){
    const status=await reserve(input,trace);
    if(status==='COMMITTED'){
     if(offered)spent.get(offered).revoked=true;
     offered=null;spent.set(operationId,null);
     if(sourceId!==operationId)report('DATA_STORE','PASS','RECOVERY_RESERVED',scope);
    }
    return status;
   }`],
        ['try{const op=createDataOperation({api,channel:port,operationId,reserve,report,scope});',
            'try{const op=createDataOperation({api,channel:port,operationId,sourceId,targetId,reserve:claim,settle:accountingStore.finishData,now:wakeHost.now,report,scope});'],
        ["const result=op?await op.run():null;\n    reply(result);",
            "const outcome=op?await op.run():null;\n    if(outcome?.waiting){wait(outcome.waiting);return;}\n    const result=outcome?.result??null;\n    reply(result);"],
        ["if(result?.status==='OK'&&!closed){spent.set", "if(outcome?.qualified===true&&!closed){spent.set"],
        ['finally{pending=false;}','finally{pending=false;dataQueue.end(queued,waiting);}'],
        ["if(packet?.kind==='D_BUDGET_WAKE'){if(route)for(const f of wakeListeners)try{f();}catch{}return;}",
            "if(packet?.kind==='D_BUDGET_WAKE'){if(route)for(const f of wakeListeners)try{f(packet.budget);}catch{}return;}"],
        ['wakeListeners.clear();for(const r of accounts.values())',
            "for(const f of wakeListeners)try{f('DISCONNECTED');}catch{}wakeListeners.clear();for(const r of accounts.values())"],
        ['request(operationId,scope){',
            "cancelData(operationId){if(!closed)try{port.postMessage({kind:'D_DATA_CANCEL',operationId});}catch{}},request(operationId,scope,sourceId){ "],
        ["port.postMessage({kind:'D_DATA',operationId});report('D_DATA','PASS','DATA_SENT',scope);",
            "port.postMessage({kind:'D_DATA',operationId,sourceId,targetId:scope.targetId});report('D_DATA','PASS',sourceId===operationId?'DATA_SENT':'RECOVERY_DATA_SENT',scope);"],
        ["   if(packet?.kind!=='D_RESULT')return;", `   if(packet?.kind==='D_DATA_WAIT'){
    const entry=pending.get(packet.operationId);
    if(!entry||!['tabId','frameId','documentId'].every(k=>route[k]===packet.route?.[k])||
       !['DATA_SLOT_BUSY','DATA_CADENCE_WAIT'].includes(packet.reason))return;
    pending.delete(packet.operationId);used.delete(packet.operationId);
    report('D_DATA','WAIT_EXPECTED',packet.reason,entry.scope);
    entry.done({kind:'WAIT_DATA_BUDGET'});return;
   }
   if(packet?.kind!=='D_RESULT')return;`]);
    edit('dev-d-client.js',
        ['const navigation=createNavigationReadiness(authority,realm);',
            'const navigation=createNavigationReadiness(authority,realm);\n let opportunity=0, budgetOpportunity={};\n function sourceWake(){opportunity++;wake();}'],
        ['removeWake=channel.onWake(wake);',
            "removeWake=channel.onWake(kind=>{if(kind==='DATA'||kind==='DISCONNECTED')budgetOpportunity={};wake();});"],
        ['const dataChannel={route:pinnedRoute,available:', 'const dataChannel={route:pinnedRoute,cancelData:id=>channel?.cancelData(id),available:'],
        ['dataChannel,navigation,report,retirement:', 'dataChannel,navigation,sourceOpportunity:()=>opportunity,dataOpportunity:()=>budgetOpportunity,report,retirement:'],
        ['function listen(target,type,callback=wake)', 'function listen(target,type,callback=sourceWake)'],
        ['navigation.hint(event);wake();', 'navigation.hint(event);sourceWake();'],
        ['observer=new realm.MutationObserver(wake);', 'observer=new realm.MutationObserver(sourceWake);']);
    edit('dev-d-reconcile.js',
        ['readSettled,navigation,report', 'readSettled,navigation,sourceOpportunity,dataOpportunity,report'],
        [' let lastSnapshot;', ` let lastSnapshot;
 const exact=['document','watch','player','video','targetId'];
 function cancelWaiting(){
  if(attempt?.waiting){dataChannel.cancelData(attempt.operationId);attempt.waiting=false;}
 }
 function nextId(){
  const bytes=new Uint8Array(16);realm.crypto.getRandomValues(bytes);
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 }`],
        [reader.read('src/dev-d-reconcile.js').replaceAll('\r\n','\n').split('  const identity=observed.value;\n')[1].split('   if(navigation.sample(')[0],
            `  if(!attempt||attempt.navigation!==navigationState||!exact.every(k=>attempt.identity[k]===identity[k])){
   cancelWaiting();
   const sourceId=nextId();
   attempt={identity,navigation:navigationState,sourceId,operationId:sourceId,stage:'INITIAL',waiting:false,finished:false};
   report('SOURCE_ESTABLISH','STARTED','ATTEMPT_RESERVED',identity);
  }
  const candidateAttempt=attempt,{sourceId}=candidateAttempt;
  if(candidateAttempt.finished){
   if(candidateAttempt.stage!=='ELIGIBLE'){
    report('D_DATA','DENIED_POLICY',candidateAttempt.stage==='RECOVERY'?'RECOVERY_EXHAUSTED':'ATTEMPT_ALREADY_USED',candidateAttempt.identity);
    return {state:'ATTEMPT_SPENT_DENY'};
   }
   if(sourceOpportunity()===candidateAttempt.after)return {state:'WAIT_SOURCE'};
   candidateAttempt.operationId=nextId();
   candidateAttempt.stage='RECOVERY';
   candidateAttempt.finished=false;
   report('D_DATA','PASS','RECOVERY_ELIGIBLE',candidateAttempt.identity);
  }
  const operationId=candidateAttempt.operationId;
  const budgetSignal=dataOpportunity(), sourceSignal=sourceOpportunity(), now=realm.performance.now();
  if(candidateAttempt.waiting&&candidateAttempt.budgetOpportunity===budgetSignal){
   // A later source signal can recover a lost Worker wake for a known
   // no-debit operation. Worker/IDB still decide when extraction may run.
   if(candidateAttempt.sourceSignal===sourceSignal||!Number.isFinite(now)||
      now-candidateAttempt.sentAt<${DATA_CADENCE_MS})return {state:'WAIT_DATA_BUDGET'};
  }
  candidateAttempt.budgetOpportunity=budgetSignal;
  candidateAttempt.sourceSignal=sourceSignal;
  candidateAttempt.sentAt=now;
  pending=(async()=>{
   const outcome=await dataChannel.request(operationId,candidateAttempt.identity,sourceId),latest=observeWithSnapshot();
   candidateAttempt.waiting=outcome.kind==='WAIT_DATA_BUDGET';
   candidateAttempt.finished=!candidateAttempt.waiting;
`],
        ["    return {state:outcome.kind};",
            `    if(waiting&&candidateAttempt.stage==='INITIAL'){
     candidateAttempt.stage='ELIGIBLE';candidateAttempt.after=sourceOpportunity();
    }else if(waiting)report('D_DATA','DENIED_POLICY','RECOVERY_EXHAUSTED',candidateAttempt.identity);
    return {state:outcome.kind};`],
        ["waiting?'WAIT_SOURCE_UPDATE':outcome.kind,identity",
            "waiting?'WAIT_SOURCE_UPDATE':outcome.kind==='WAIT_DATA_BUDGET'?(candidateAttempt.stage==='RECOVERY'?'RECOVERY_WAIT_BUDGET':'WAIT_DATA_BUDGET'):outcome.kind,identity"],
        ["report('SOURCE_ESTABLISH',waiting?'WAIT_EXPECTED'", "report('SOURCE_ESTABLISH',waiting||outcome.kind==='WAIT_DATA_BUDGET'?'WAIT_EXPECTED'"],
        ['  const navigationState=navigation.sample(lastSnapshot.target);',
            `  const navigationState=navigation.sample(lastSnapshot.target);
  if(attempt?.waiting && (observed.state!=='READY'||attempt.navigation!==navigationState||
      !exact.every(k=>attempt.identity[k]===observed.value[k])))cancelWaiting();`]);
    edit('d1-console.js',
        [' ENTRY_SETUP_FAILED ',
            ' RECOVERY_ELIGIBLE RECOVERY_WAIT_BUDGET RECOVERY_RESERVED RECOVERY_DATA_SENT RECOVERY_EXHAUSTED WAIT_DATA_BUDGET DATA_SLOT_BUSY DATA_CADENCE_WAIT DATA_LOCAL_SETTLED DATA_SETTLEMENT_UNKNOWN ENTRY_SETUP_FAILED ']);
    if (options.b1 === true) {
        edit('dev-b-authority.js',
            ['sourceId,targetId,reserve,settle,now,report=()=>{},scope={}})',
                'sourceId,targetId,reserve,settle,now,predecessorTarget,report=()=>{},scope={}})'],
            ["const state=qualified?'READY':answer?.stage==='MAIN'&&answer.code==='SOURCE_NOT_READY'?'SOURCE_NOT_READY':'DENIED';",
                `const previous=predecessorTarget();
  const lag=sourceId===operationId&&typeof previous==='string'&&previous!==targetId&&
   answer?.status==='OK'&&answer.mode==='live'&&answer.targetId===previous;
  const state=qualified?'READY':lag?'PREDECESSOR_TARGET_LAG':
   answer?.stage==='MAIN'&&answer.code==='SOURCE_NOT_READY'?'SOURCE_NOT_READY':'DENIED';`],
            ['return {result:answer,qualified};},route});',
                "return lag?{disposition:'PREDECESSOR_TARGET_LAG'}:{result:answer,qualified};},route});"],
            ['const spent=new Map();port.onDisconnect',
                'const spent=new Map();let lastAdmitted=null,lagParent=null;port.onDisconnect'],
            ['     record.revoked=true;', '     record.revoked=true;\n     if(record===lastAdmitted)record.explicitlyRevoked=true;'],
            ['record.admitted=true;', 'record.admitted=true;lastAdmitted=record;lagParent=null;'],
            ['   if(closed||pending||!request||Reflect.ownKeys(request).length!==4||request.kind',
                `   const predecessorId=request?.predecessorId;
   if(closed||pending||!request||Reflect.ownKeys(request).length!==(predecessorId===undefined?4:5)||
       (predecessorId!==undefined&&(!/^[a-f0-9]{32}$/.test(predecessorId)||request.operationId!==request.sourceId))||request.kind`],
            ['   const {scope}=queued;\n   pending=true;', `   const {scope}=queued;
   const previous=predecessorId===undefined?null:spent.get(predecessorId);
   const exactPredecessor=()=>!closed&&previous&&previous===lastAdmitted&&previous.admitted&&
    previous.explicitlyRevoked&&previous.revoked?previous.targetId:null;
   pending=true;`],
            ['const status=await reserve(input,trace);', `const allowPredecessorLag=sourceId!==operationId&&lagParent?.sourceId===sourceId&&
     lagParent.targetId===targetId&&lagParent.predecessor===lastAdmitted&&lastAdmitted?.explicitlyRevoked===true;
    const status=await reserve({...input,allowPredecessorLag},trace);
    if(status==='COMMITTED'&&(sourceId===operationId||allowPredecessorLag))lagParent=null;`],
            ['now:wakeHost.now,report,scope});', 'now:wakeHost.now,predecessorTarget:exactPredecessor,report,scope});'],
            ['    const result=outcome?.result??null;\n    reply(result);', `    if(outcome?.disposition==='PREDECESSOR_TARGET_LAG'){
     if(closed||!exactPredecessor()){reply(null);return;}
     lagParent={sourceId,targetId,predecessor:previous};
     report('D_RESULT','WAIT_EXPECTED','PREDECESSOR_TARGET_LAG',scope);
     port.postMessage({kind:'D_RESULT',operationId,route,result:null,disposition:outcome.disposition});
     return;
    }
    const result=outcome?.result??null;
    reply(result);`],
            ['request(operationId,scope,sourceId){', 'request(operationId,scope,sourceId,predecessorId){'],
            ['pending.set(operationId,{done,scope});',
                'pending.set(operationId,{done,scope,predecessorId});'],
            ["port.postMessage({kind:'D_DATA',operationId,sourceId,targetId:scope.targetId});",
                "port.postMessage({kind:'D_DATA',operationId,sourceId,targetId:scope.targetId,...(predecessorId===undefined?{}:{predecessorId})});"],
            ["   const {done,scope}=entry;pending.delete(packet.operationId);report('D_RESULT','STARTED','RESULT_RECEIVED',scope);",
                `   const {done,scope}=entry;pending.delete(packet.operationId);report('D_RESULT','STARTED','RESULT_RECEIVED',scope);
   if(Object.hasOwn(packet,'disposition')){
    if(entry.predecessorId===undefined||packet.disposition!=='PREDECESSOR_TARGET_LAG'||packet.result!==null||
       Reflect.ownKeys(packet).length!==5||!['tabId','frameId','documentId'].every(k=>route[k]===packet.route?.[k])){
     done({kind:'POLICY_DENIED'});return;
    }
    report('D_RESULT','WAIT_EXPECTED','PREDECESSOR_TARGET_LAG',scope);
    done({kind:'PREDECESSOR_TARGET_LAG'});return;
   }`]);
        edit('dev-d-client.js',
            ['request:(...args)=>', 'connection:()=>channel?.closed===false?channel:null,request:(...args)=>']);
        edit('dev-d-reconcile.js',
            ['    let current;', '    let current,lastWatch;'],
            ['current = {target, pending: !!current, pageDataUpdated: false, navigationFinished: false};',
                `current = {target, previousWatch: lastWatch, pending: !!current, pageDataUpdated: false, navigationFinished: false};
            if(target!==null)lastWatch=current;`],
            [' let lastSnapshot;', ' let lastSnapshot, activeBinding;'],
            ["attempt={identity,navigation:navigationState,sourceId,operationId:sourceId,stage:'INITIAL',waiting:false,finished:false};",
                `const connection=dataChannel.connection();
   const predecessor=attempt?.navigation!==navigationState&&receipt&&active&&retired===active&&
    navigationState.previousWatch===activeNavigation&&
    activeBinding?.connection===connection&&activeBinding.targetId!==identity.targetId?activeBinding.operationId:undefined;
   attempt={identity,navigation:navigationState,sourceId,operationId:sourceId,predecessor,connection,
    stage:'INITIAL',waiting:false,finished:false};`],
            ['  if(candidateAttempt.finished){', `  if(candidateAttempt.lag&&dataChannel.connection()!==candidateAttempt.connection){
   cancelWaiting();
   return {state:'ATTEMPT_SPENT_DENY'};
  }
  if(candidateAttempt.finished){`],
            ['dataChannel.request(operationId,candidateAttempt.identity,sourceId)',
                "dataChannel.request(operationId,candidateAttempt.identity,sourceId,candidateAttempt.stage==='INITIAL'&&dataChannel.connection()===candidateAttempt.connection?candidateAttempt.predecessor:undefined)"],
            ["    const waiting=outcome.kind==='WAIT_SOURCE';", `    const lag=outcome.kind==='PREDECESSOR_TARGET_LAG'&&candidateAttempt.predecessor!==undefined&&
     dataChannel.connection()===candidateAttempt.connection;
    const waiting=outcome.kind==='WAIT_SOURCE'||lag;`],
            ["waiting?'WAIT_SOURCE_UPDATE':outcome.kind", "lag?'PREDECESSOR_TARGET_LAG':waiting?'WAIT_SOURCE_UPDATE':outcome.kind"],
            ["candidateAttempt.stage='ELIGIBLE';candidateAttempt.after=sourceOpportunity();",
                "candidateAttempt.stage='ELIGIBLE';candidateAttempt.lag=lag;candidateAttempt.after=sourceOpportunity();"],
            ['active=c;activeNavigation=navigationState;',
                'active=c;activeBinding={operationId,targetId:identity.targetId,connection:dataChannel.connection()};activeNavigation=navigationState;']);
        edit('d1-console.js', [' ENTRY_SETUP_FAILED ', ' PREDECESSOR_TARGET_LAG ENTRY_SETUP_FAILED ']);
    }
    return reader;
}

module.exports = {createReader};
