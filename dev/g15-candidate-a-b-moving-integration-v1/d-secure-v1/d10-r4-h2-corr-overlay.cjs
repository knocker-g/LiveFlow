'use strict';

const reporter = `
    const correlationScopes = new WeakMap();
    const objectAliases = new WeakMap(), valueAliases = new Map();
    const observed = new Set(), disconnected = new WeakSet();
    let aliasSerial = 0, lines = 0, ordinal = 0;
    function alias(value) {
        if (value === null || value === undefined) return 'UNKNOWN';
        const map = typeof value === 'object' || typeof value === 'function' ? objectAliases : valueAliases;
        if (map.has(value)) return map.get(value);
        if (aliasSerial === 768) return 'UNKNOWN';
        map.set(value, ++aliasSerial);
        return aliasSerial;
    }
    function emit(event, result, metadata) {
        if (lines >= 192) return;
        const key = JSON.stringify([event, result, metadata]);
        if (observed.has(key)) return;
        observed.add(key);
        lines++;
        realm.console?.info?.('LF_D1_CORR', actor, event, result === 'WAIT_EXPECTED' ? 'WAIT' :
            result === 'DENIED_POLICY' ? 'DENIED' : result === 'ERROR_UNEXPECTED' ? 'UNKNOWN' : result,
            metadata, ++ordinal, 'CROSS_CONTEXT_UNKNOWN');
    }
    report.corr = function(event, result, ...keys) {
        try {
            if (lines < 192) emit(event, result, keys.map(alias));
        } catch { /* Diagnostic sink is outside the product path. */ }
        return result;
    };
    report.gate = function(event, value, ...keys) {
        report.corr(event, value ? 'PASS' : 'DENIED', ...keys);
        return value;
    };
    report.bindCorr = function(scope, ...keys) {
        try {
            if (lines < 192) correlationScopes.set(scope, keys.map(alias));
        } catch { /* No product work depends on correlation. */ }
    };
    report.portCorr = function(event, port, document, connection) {
        try {
            if (event === 'DISCONNECT') {
                disconnected.add(document);
                report.corr('PORT_DISCONNECTED_CAUSE_UNKNOWN','UNKNOWN',port,document);
            } else {
                report.corr(disconnected.has(document)?'PORT_RECONNECTED':'PORT_ESTABLISHED','PASS',
                    port,document,connection);
            }
        } catch { /* The port is independent of the diagnostic observer. */ }
    };
    report.corr('REPORTER_START', 'PASS');
    return report;
`;
const reporterEdit = [
    ['return function report(', 'function report('],
    ['            const key = stage', `            if (lines < 192 && scope && correlationScopes.has(scope) &&
                (stage.startsWith('R4_H1_') || ['BOOTSTRAP','ACCOUNTING','D_DATA','D_RESULT',
                    'DATA_STORE','GENERATION','SOURCE_ESTABLISH'].includes(stage))) {
                try { emit(stage, result, [reason, ...correlationScopes.get(scope)]); } catch {}
            }
            const key = stage`],
    ['    };\n}\nmodule.exports', '    }\n'+reporter+'}\nmodule.exports']
];

function worker(edit) {
    edit('d1-console', reporterEdit);
    edit('dev-b-authority', [
        ['incarnation=workerGlobal.crypto.randomUUID();',
         'incarnation=workerGlobal.crypto.randomUUID();\n report.corr?.("WORKER_INCARNATION","PASS",incarnation);'],
        ['ports.add(port);let closed=false', "report.corr?.('PORT_ESTABLISHED','PASS',port,route.documentId);ports.add(port);let closed=false"],
        ['closed=true;ports.delete(port);', "closed=true;report.corr?.('PORT_DISCONNECTED_CAUSE_UNKNOWN','UNKNOWN',port);ports.delete(port);"],
        ['if(record===lastAdmitted)record.explicitlyRevoked=true;', "if(record===lastAdmitted){record.explicitlyRevoked=true;report.corr?.('EXPLICIT_REVOCATION','PASS',port,request.generation);}"],
        ['lastAdmitted=record;lagParent=null;', "lastAdmitted=record;report.corr?.('OWNER_ADMISSION','PASS',port,request.generation);lagParent=null;"],
        ["  if(verdict==='DATA_SLOT_BUSY'||verdict==='DATA_CADENCE_WAIT')return {waiting:verdict};",
         "  if(verdict==='DATA_SLOT_BUSY'||verdict==='DATA_CADENCE_WAIT'){report.corr?.('DATA_NO_DEBIT','WAIT',channel,operationId,sourceId);return {waiting:verdict};}"],
        ['mainInvoked=true;\n', "mainInvoked=true;\n  report.corr?.('MAIN_DISPATCH','PASS',channel,operationId,sourceId);\n"],
        ["  const absence=cleanAbsence&&isDiscoveryParent();", "  report.corr?.(cleanAbsence?'TYPED_ABSENCE':'MAIN_OTHER_RESULT','PASS',channel,operationId,sourceId);\n  const absence=cleanAbsence&&isDiscoveryParent();"],
        ['   const postChild=postField&&sourceId!==operationId;', `   const postChild=postField&&sourceId!==operationId;
   report.corr?.(postField?'POST_OWNER_DISCOVERY':discoveryField?'FIRST_OWNER_DISCOVERY':
      transitionFrom!==undefined?'MODE_TRANSITION':sourceId!==operationId?'RECOVERY':'INITIAL',
      'PASS',port,operationId,sourceId,targetId);`],
        ["   const exactA=a=>!closed&&a&&a===lastAdmitted&&a.admitted&&a.revoked&&a.explicitlyRevoked&&\n       !a.transitionOperation&&a.mode==='replay';", `   const gate=(name,value)=>report.gate ? report.gate(name,value,port,operationId,sourceId) : value;
   const exactA=a=>gate('CONNECTION_CURRENT',!closed)&&gate('A_ADMISSION_MATCH',a&&a===lastAdmitted&&a.admitted)&&
       gate('A_EXPLICIT_REVOCATION',a.revoked&&a.explicitlyRevoked)&&gate('A_REPLAY_WITHOUT_MODE_TRANSITION',!a.transitionOperation&&a.mode==='replay');`],
        ['postChild?postParent:postField&&postWitness&&exactA(old)&&', "postChild?postParent:postField&&gate('B_WITNESS',postWitness)&&exactA(old)&&"],
        ['postWitness.owner===old&&postWitness.operationId===association.b&&', "gate('B_WITNESS_ASSOCIATION',postWitness.owner===old&&postWitness.operationId===association.b)&&"],
        ['const exactPost=()=>!!post&&exactA(old)&&post.owner===old&&post.a===association.a&&', "const exactPost=()=>gate('C_PARENT_WITNESS',!!post)&&exactA(old)&&post.owner===old&&post.a===association.a&&"],
        ["   if(postChild&&!exactPost()){port.postMessage", "   if(postChild&&!exactPost()){report.corr?.('POST_OWNER_CHILD_REJECTED','DENIED',port,operationId,sourceId);port.postMessage"],
        ["      new Set([old.targetId,postWitness.targetId,targetId]).size===3&&\n      new Set([association.a,association.b,operationId]).size===3?", "      gate('A_B_C_ASSOCIATION',new Set([old.targetId,postWitness.targetId,targetId]).size===3&&\n      new Set([association.a,association.b,operationId]).size===3)?"],
        ["    if(postChild&&(!committedPost||!exactPost()||outcome?.qualified!==true)){", "    if(postChild&&(!committedPost||!exactPost()||outcome?.qualified!==true)){report.corr?.('POST_OWNER_RESULT_DENIED','DENIED',port,operationId,sourceId);"],
        ['   const {scope}=queued;', '   const {scope}=queued;\n   report.bindCorr?.(scope,port,operationId,sourceId,targetId);'],
        ['    if(allowPredecessorLag)inFlightLag=lag;', "    if(allowPredecessorLag){inFlightLag=lag;report.corr?.('PREDECESSOR_TARGET_LAG','PASS',port,operationId,sourceId);}"],
        ['if(witnessInFlight&&!witnessInFlight.cancelled&&exactA(witnessOwner))postWitness=witnessInFlight;', "if(witnessInFlight&&!witnessInFlight.cancelled&&exactA(witnessOwner)){postWitness=witnessInFlight;report.corr?.('B_WITNESS_CREATED','PASS',port,operationId,sourceId);}else if(sourceId!==operationId)report.corr?.('B_NON_INITIAL_OPERATION','DENIED',port,operationId,sourceId);"]
    ]);
    edit('persistent-store.cjs', [
        ['                Object.hasOwn(retiredRow, \'postOwnerSpent\') || Reflect.ownKeys(retiredRow).length !== 9 ||',
         `                (Object.hasOwn(retiredRow, 'postOwnerSpent') &&
                    (() => { try {trace?.('DATA_STORE','DENIED_POLICY','POST_OWNER_BUDGET_SPENT');} catch {} return true; })()) || Reflect.ownKeys(retiredRow).length !== 9 ||`]
    ]);
    edit('d1-console', [
        ["const reasons = new Set((", "const reasons = new Set(('POST_OWNER_BUDGET_SPENT ' +"]
    ]);
}

function content(edit) {
    edit('d1-console', reporterEdit);
    edit('dev-d-client', [
        ['createNavigationReadiness(authority,realm)', 'createNavigationReadiness(authority,realm,report)']
    ]);
    edit('dev-d-reconcile', [
        ['function createNavigationReadiness(authority, realm)', 'function createNavigationReadiness(authority, realm, report)'],
        ['let current,lastWatch,continuous=true;', 'let current,lastWatch,continuous=true,latestTarget,priorTarget;'],
        ['if(current)continuous=false;', "if(current){if(continuous)report.corr?.('CONTINUITY_LOST','UNKNOWN',current);continuous=false;}"],
        ['            current = {target, priorObserved: current, previousWatch: lastWatch, pending: !!current, pageDataUpdated: false, navigationFinished: false};', `            const prior=current;
            current = {target, priorObserved: current, previousWatch: lastWatch, pending: !!current, pageDataUpdated: false, navigationFinished: false};
            report.corr?.(target===null?'TOP':!prior?'INITIAL_WATCH':target===priorTarget?'OBSERVED_ABA':'WATCH_TRANSITION','PASS',current,prior,target);
            priorTarget=latestTarget;latestTarget=target;`],
        ['let discoveryClosed=false;', "let discoveryClosed=false;report.corr?.('ORIGINAL_CONNECTION','PASS',originalConnection,route.documentId);"],
        ["   const proof=active&&retired===active&&!sameTargetTransition&&coordinator?.recognize(receipt);", `   const proof=active&&retired===active&&!sameTargetTransition&&coordinator?.recognize(receipt);
   const gate=(name,value)=>report.gate ? report.gate(name,value,navigationState,sourceId) : value;`],
        ['const postOwner=proof?.identity===coordinator?.identity&&proof?.kind==="DEV_FULL_LOCAL_L1"&&', 'const postOwner=gate("A_FULL_L1",proof?.identity===coordinator?.identity&&proof?.kind==="DEV_FULL_LOCAL_L1")&&'],
        ['      connection===originalConnection&&connection===activeBinding.connection&&', '      gate("CONNECTION_CURRENT",connection===originalConnection&&connection===activeBinding.connection)&&'],
        ['      navigation.observed()===navigationState&&prior?.priorObserved===activeNavigation&&', '      gate("NAVIGATION_CONTINUITY",navigation.observed()===navigationState&&prior?.priorObserved===activeNavigation)&&'],
        ['      attempt?.navigation===prior&&attempt.connection===connection&&attempt.postB===true&&', '      gate("B_ASSOCIATION",attempt?.navigation===prior&&attempt.connection===connection)&&gate("B_POST_CANDIDATE",attempt.postB===true)&&'],
        ['      proof.identity.document===identity.document&&activeBinding?.mode==="replay"&&', '      gate("A_DOCUMENT_REPLAY",proof.identity.document===identity.document&&activeBinding?.mode==="replay")&&'],
        ['      typeof prior.target==="string"&&new Set([activeBinding.targetId,prior.target,identity.targetId]).size===3&&', '      gate("A_B_C_ASSOCIATION",typeof prior.target==="string"&&new Set([activeBinding.targetId,prior.target,identity.targetId]).size===3)&&'],
        ['      predecessor===undefined?Object.freeze({a:activeBinding.operationId,b:attempt.sourceId}):null;', '      gate("NO_COMPETING_RECOVERY",predecessor===undefined)?Object.freeze({a:activeBinding.operationId,b:attempt.sourceId}):null;'],
        ['   invalidatePost(attempt);\n   attempt={identity', "   report.corr?.('POST_OWNER_ASSOCIATION',postOwner?'PASS':'DENIED',navigationState,sourceId,postOwner?.a,postOwner?.b);\n   invalidatePost(attempt);\n   attempt={identity"],
        ["   if(sourceOpportunity()===candidateAttempt.after)return {state:'WAIT_SOURCE'};", "   if(sourceOpportunity()===candidateAttempt.after){report.corr?.('SOURCE_CUE','WAIT',navigationState,sourceId);return {state:'WAIT_SOURCE'};}"],
        ["    if(!wait.elapsed)return {state:'WAIT_SOURCE'};", "    if(!wait.elapsed){report.corr?.('READINESS_WAIT','WAIT',navigationState,sourceId);return {state:'WAIT_SOURCE'};}"],
        ["   const connection=dataChannel.connection();", "   const connection=dataChannel.connection();\n   if(connection!==originalConnection)report.corr?.('DIFFERENT_CONNECTION','DENIED',connection,originalConnection,navigationState);"],
        ['  const operationId=candidateAttempt.operationId;', `  const operationId=candidateAttempt.operationId;
  report.corr?.(candidateAttempt.transition?'MODE_TRANSITION':candidateAttempt.postOwner?'POST_OWNER_DISCOVERY':
    candidateAttempt.lag?'PREDECESSOR_TARGET_LAG':candidateAttempt.discovery?'FIRST_OWNER_DISCOVERY':
    candidateAttempt.stage==='INITIAL'?'INITIAL':'RECOVERY','PASS',navigationState,operationId,sourceId,candidateAttempt.connection);`],
        ['  pending=(async()=>{\n   const outcome=await dataChannel.request', '  report.bindCorr?.(identity,navigationState,operationId,sourceId,candidateAttempt.connection);\n  pending=(async()=>{\n   const outcome=await dataChannel.request'],
        ["   candidateAttempt.waiting=outcome.kind==='WAIT_DATA_BUDGET';",
         "   report.corr?.('CONTENT_DATA_OUTCOME_'+outcome.kind,'PASS',navigationState,operationId,sourceId);\n   candidateAttempt.waiting=outcome.kind==='WAIT_DATA_BUDGET';"],
        ['      !candidateAttempt.transition&&!candidateAttempt.postOwner;', "      !candidateAttempt.transition&&!candidateAttempt.postOwner;\n    report.corr?.('B_CANDIDATE_AFTER_RESULT',candidateAttempt.postB?'PASS':'DENIED',navigationState,operationId,sourceId);"],
        ["report('SOURCE_ESTABLISH','DENIED_POLICY',fields[field]??'SOURCE_NO_LONGER_READY',identity);", "report.corr?.('STALE_RESULT','DENIED',navigationState,operationId,sourceId);report('SOURCE_ESTABLISH','DENIED_POLICY',fields[field]??'SOURCE_NO_LONGER_READY',identity);"],
        ["    report('R4_H1_'+stage,", "    report.bindCorr?.(identity,navigationState,operationId,identity.document);report('R4_H1_'+stage,"],
        ['active=c;activeH1=h1;', "report.corr?.('OWNER_ADMISSION','PASS',c,navigationState,operationId,identity.document);report.bindCorr?.(c,c,navigationState,operationId,identity.document);active=c;activeH1=h1;"]
    ]);
    edit('dev-b-authority', [
        ['    resolve(channel);return;', "    report.portCorr?.('CONNECT',port,document,channel);resolve(channel);return;"],
        ["  port.onDisconnect.addListener(()=>{report('PORT_CONNECT','UNKNOWN','PORT_DISCONNECTED');", "  port.onDisconnect.addListener(()=>{report.portCorr?.('DISCONNECT',port,document);report('PORT_CONNECT','UNKNOWN','PORT_DISCONNECTED');"]
    ]);
}

module.exports={content,worker};
