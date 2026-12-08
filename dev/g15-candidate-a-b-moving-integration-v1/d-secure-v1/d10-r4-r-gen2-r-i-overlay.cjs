'use strict';

function worker(edit) {
    edit('persistent-store.cjs', [
        ['targetId, allowPredecessorLag, allowDiscovery}, trace)', 'targetId, allowPredecessorLag, allowDiscovery, retiredDebit}, trace)'],
        ['        return transact(recovery ? [global, slot, op, parent] : [global, slot, op], (rows, put) => {', [
            '        const retired = retiredDebit ? id(route, retiredDebit.operationId) : null;',
            "        if (retiredDebit && (!recovery || allowDiscovery !== true || !opOK(retiredDebit.operationId) ||",
            "            !opOK(retiredDebit.sourceId) || retired === op || retired === parent)) return 'UNKNOWN_DENY';",
            '        const keys = recovery ? [global, slot, op, parent] : [global, slot, op];',
            '        if (retired) keys.push(retired);',
            '        return transact(keys, (rows, put) => {'
        ].join('\n')],
        ["            if (rows.get(op) !== undefined) return 'ALREADY_SPENT';", [
            "            if (rows.get(op) !== undefined) return 'ALREADY_SPENT';",
            '            const retiredRow = retired ? rows.get(retired) : null;',
            "            if (retired && (retiredDebit.current() !== true || !record(retiredRow, route, retiredDebit.operationId) || retiredRow.result !== 'READY' ||",
            '                retiredRow.sourceId !== retiredDebit.sourceId || retiredRow.followed !== false ||',
            "                Object.hasOwn(retiredRow, 'postOwnerSpent') || Reflect.ownKeys(retiredRow).length !== 9 ||",
            "                Reflect.ownKeys(retiredRow.route).length !== 3 || before?.result !== 'SOURCE_DISCOVERY_ABSENCE'))",
            "                return 'UNKNOWN_DENY';"
        ].join('\n')],
        ["            if (wait > 0) return 'DATA_CADENCE_WAIT';", "            if (wait > 0) return 'DATA_CADENCE_WAIT';\n            if (retired) put(retired, {...retiredRow, postOwnerSpent: true});"]
    ]);

    edit('dev-b-authority', [
        ['discoveryChildRequest=false,requiredReplay=false', 'discoveryChildRequest=false,postCurrent=null,observeCleanDenial=null,requiredReplay=false'],
        ['mainInvoked=false,dispatchExcluded=false;', 'mainInvoked=false,dispatchExcluded=false,excludedAfterPermit=false;'],
        ["  if(dispatchExcluded)throw Error('DATA dispatch excluded');", [
            "  if(dispatchExcluded)throw Error('DATA dispatch excluded');",
            "  if(postCurrent&&!postCurrent()){excludedAfterPermit=true;throw Error('DATA dispatch excluded');}"
        ].join('\n')],
        ["if(verdict==='CANCELLED_AFTER_RESERVE'){", "if(verdict==='CANCELLED_AFTER_RESERVE'||verdict==='COMMITTED'&&excludedAfterPermit){"],
        ["  const absence=barAbsent&&isDiscoveryParent()&&answer?.stage==='MAIN'&&answer.code==='INVALID_SOURCE';",
            "  const cleanAbsence=barAbsent&&answer?.stage==='MAIN'&&answer.code==='INVALID_SOURCE';\n  const absence=cleanAbsence&&isDiscoveryParent();"],
        ["  return absence?{disposition:'SOURCE_DISCOVERY_ABSENCE'}:", "  if(cleanAbsence&&state==='DENIED')observeCleanDenial?.();\n  return absence?{disposition:'SOURCE_DISCOVERY_ABSENCE'}:"],
        ['inFlightDiscoveryInitial=null;port.onDisconnect', 'inFlightDiscoveryInitial=null,postWitness=null,witnessInFlight=null,postParent=null,inFlightPost=null;port.onDisconnect'],
        ['[lagParent,inFlightLag,discoveryParent,inFlightDiscovery,inFlightDiscoveryInitial]', '[lagParent,inFlightLag,discoveryParent,inFlightDiscovery,inFlightDiscoveryInitial,postParent,inFlightPost]'],
        ['(proof===discoveryParent||proof===inFlightDiscoveryInitial)&&proof.sourceId===request.operationId)',
         '(proof===discoveryParent||proof===inFlightDiscoveryInitial||proof===postParent||proof===inFlightPost)&&proof.sourceId===request.operationId)'],
        ['     dataQueue.remove(port,request.operationId);', [
            '     if(postWitness?.operationId===request.operationId)postWitness=null;',
            '     if(witnessInFlight?.operationId===request.operationId)witnessInFlight.cancelled=true;',
            '     if(postParent?.b===request.operationId)postParent.cancelled=true;',
            '     if(inFlightPost?.b===request.operationId)inFlightPost.cancelled=true;',
            '     dataQueue.remove(port,request.operationId);'
        ].join('\n')],
        ['lastAdmitted=record;lagParent=null;discoveryParent=null;', 'lastAdmitted=record;lagParent=null;discoveryParent=null;postWitness=null;postParent=null;'],
        ['const discoveryField=!!request&&Object.hasOwn(request,"discovery");', [
            'const discoveryField=!!request&&Object.hasOwn(request,"discovery");',
            '   const association=request?.postOwner,postField=!!request&&Object.hasOwn(request,"postOwner");',
            '   if(postField&&(!association||Reflect.ownKeys(association).length!==2||',
            "      typeof association.a!=='string'||typeof association.b!=='string'||",
            '      !/^[a-f0-9]{32}$/.test(association.a)||!/^[a-f0-9]{32}$/.test(association.b)||',
            '      discoveryField||predecessorId!==undefined||transitionFrom!==undefined))return;'
        ].join('\n')],
        ['+Number(discoveryField)||', '+Number(discoveryField)+Number(postField)||'],
        ['   const transition=transitionFrom===undefined?', [
            '   const postChild=postField&&sourceId!==operationId;',
            '   const old=postField?spent.get(association.a):null;',
            '   const exactA=a=>!closed&&a&&a===lastAdmitted&&a.admitted&&a.revoked&&a.explicitlyRevoked&&',
            "       !a.transitionOperation&&a.mode==='replay';",
            '   const post=postChild?postParent:postField&&postWitness&&exactA(old)&&',
            '      postWitness.owner===old&&postWitness.operationId===association.b&&',
            '      new Set([old.targetId,postWitness.targetId,targetId]).size===3&&',
            '      new Set([association.a,association.b,operationId]).size===3?',
            '      {owner:old, a:association.a, b:association.b, sourceId,targetId}:null;',
            '   const exactPost=()=>!!post&&exactA(old)&&post.owner===old&&post.a===association.a&&',
            '      post.b===association.b&&post.sourceId===sourceId&&post.targetId===targetId&&!post.cancelled&&',
            '      (!postChild||post===postParent&&(post.child===undefined||post.child===operationId));',
            "   if(postChild&&!exactPost()){port.postMessage({kind:'D_RESULT',operationId,route,result:null});return;}",
            '   if(!postChild)postParent=null;',
            '   if(sourceId===operationId&&!postField)postWitness=null;',
            '   const transition=transitionFrom===undefined?'
        ].join('\n')],
        ['let committedLag=null,committedDiscovery=false;', 'let committedLag=null,committedDiscovery=false,committedPost=false;'],
        ["    if(discoveryChild&&!exactDiscovery())return 'UNKNOWN_DENY';", [
            "    if(postChild&&!exactPost())return 'UNKNOWN_DENY';",
            '    if(postChild)post.child=operationId;',
            '    if(post&&exactPost())inFlightPost=post;',
            "    if(discoveryChild&&!exactDiscovery())return 'UNKNOWN_DENY';"
        ].join('\n')],
        ['reserve({...input,allowPredecessorLag,allowDiscovery:discoveryChild},trace);',
         'reserve({...input,allowPredecessorLag,allowDiscovery:discoveryChild||postChild,\n      ...(postChild?{retiredDebit:{operationId:post.a,sourceId:old.sourceId,current:exactPost}}:{})},trace);'],
        ['     committedDiscovery=discoveryChild;', '     committedDiscovery=discoveryChild;\n     committedPost=postChild;\n     if(sourceId===operationId)postWitness=null;'],
        ["    if(status==='COMMITTED'&&((discoveryChild", "    if(status==='COMMITTED'&&postChild&&!exactPost())return post.cancelled&&!closed?'CANCELLED_AFTER_RESERVE':'UNKNOWN_DENY';\n    if(status==='COMMITTED'&&((discoveryChild"],
        ['   try{const op=createDataOperation({api,channel:port,operationId,sourceId,targetId,reserve:claim,',
         '   const witnessOwner=lastAdmitted;\n   if(!postField&&!discoveryField&&transitionFrom===undefined&&sourceId===operationId&&\n      exactA(witnessOwner)&&targetId!==witnessOwner.targetId)witnessInFlight={owner:witnessOwner,operationId,targetId};\n   try{const op=createDataOperation({api,channel:port,operationId,sourceId,targetId,reserve:claim,'],
        ['discoveryChildRequest:discoveryChild,isDiscoveryParent:()=>discoveryInitial&&!initialProof.cancelled&&!closed&&lastAdmitted===null,',
         'discoveryChildRequest:discoveryChild||postChild,\n      postCurrent:postChild?()=>committedPost&&exactPost():null,\n      observeCleanDenial:()=>{if(witnessInFlight&&!witnessInFlight.cancelled&&exactA(witnessOwner))postWitness=witnessInFlight;},\n      isDiscoveryParent:()=>discoveryInitial&&!initialProof.cancelled&&!closed&&lastAdmitted===null||!postChild&&exactPost(),'],
        ['isDiscoveryChild:()=>committedDiscovery&&exactDiscovery()', 'isDiscoveryChild:()=>committedDiscovery&&exactDiscovery()||committedPost&&exactPost()'],
        ["    if(outcome?.disposition==='SOURCE_DISCOVERY_ABSENCE'){", [
            "    if(postField&&outcome?.disposition==='SOURCE_DISCOVERY_ABSENCE'){",
            '     if(postChild||!exactPost()){reply(null);return;}',
            '     postParent=post;',
            "     port.postMessage({kind:'D_RESULT',operationId,route,result:null,disposition:'POST_OWNER_SOURCE_ABSENCE'});return;",
            '    }',
            '    if(postChild&&(!committedPost||!exactPost()||outcome?.qualified!==true)){reply(null);return;}',
            "    if(outcome?.disposition==='SOURCE_DISCOVERY_ABSENCE'){"
        ].join('\n')],
        ['&&!(committedDiscovery&&exactDiscovery())){reply(null)', '&&!(committedDiscovery&&exactDiscovery())&&!(committedPost&&exactPost())){reply(null)'],
        ['{targetId:result.targetId,mode:result.mode,admitted:false,revoked:false}', '{targetId:result.targetId,sourceId,mode:result.mode,admitted:false,revoked:false}'],
        ['finally{inFlightLag=null;inFlightDiscovery=null;inFlightDiscoveryInitial=null;pending=false;',
         'finally{if(postChild&&!waiting&&postParent===post)postParent=null;inFlightPost=null;witnessInFlight=null;inFlightLag=null;inFlightDiscovery=null;inFlightDiscoveryInitial=null;pending=false;']
    ]);
}

function content(edit) {
    edit('dev-b-authority', [
        ['request(operationId,scope,sourceId,predecessorId,transitionFrom,discovery)', 'request(operationId,scope,sourceId,predecessorId,transitionFrom,discovery,postOwner)'],
        ['pending.set(operationId,{done,scope,predecessorId,discovery:discovery===true&&operationId===sourceId});',
         'pending.set(operationId,{done,scope,predecessorId,discovery:discovery===true&&operationId===sourceId,postOwner:!!postOwner&&operationId===sourceId});'],
        ['...(discovery===true?{discovery:true}:{})', '...(discovery===true?{discovery:true}:{}),...(postOwner?{postOwner}:{})'],
        ["   if(packet.disposition==='SOURCE_DISCOVERY_ABSENCE'){", [
            "   if(packet.disposition==='POST_OWNER_SOURCE_ABSENCE'){",
            '    const valid=entry.postOwner&&packet.result===null&&Reflect.ownKeys(packet).length===5&&',
            "      ['tabId','frameId','documentId'].every(k=>route[k]===packet.route?.[k]);",
            "    done({kind:valid?'POST_OWNER_SOURCE_ABSENCE':'POLICY_DENIED'});return;",
            '   }',
            "   if(packet.disposition==='SOURCE_DISCOVERY_ABSENCE'){"
        ].join('\n')]
    ]);
    edit('dev-d-reconcile', [
        [' function invalidateDiscovery(){', [
            ' function invalidatePost(row){',
            '  if(!row?.postOwner||row.postInvalid)return;',
            '  row.postInvalid=true;dropRecoveryWait(row);',
            '  if(row.connection?.closed===false)row.connection.cancelData(row.operationId);',
            '  row.waiting=false;row.finished=true;',
            ' }',
            ' function invalidateDiscovery(){',
            '  invalidatePost(attempt);'
        ].join('\n')],
        ['  if(!attempt?.discovery||attempt.discoveryInvalid)return;', [
            '  if(attempt?.postOwner&&(navigation.observed()!==attempt.navigation||',
            '      dataChannel.connection()!==originalConnection))invalidatePost(attempt);',
            '  if(!attempt?.discovery||attempt.discoveryInvalid)return;'
        ].join('\n')],
        ['   checkRecoveryWait(attempt,observed,navigationState);', [
            '   if(attempt?.postOwner&&(!["READY","WAIT"].includes(observed.state)||',
            '      !exact.every(k=>observed.value[k]===attempt.identity[k])))invalidatePost(attempt);',
            '   checkRecoveryWait(attempt,observed,navigationState);'
        ].join('\n')],
        ['     if(!attempt?.recoveryWait)return;\n     const observed=observeWithSnapshot();',
         '     if(!attempt?.recoveryWait&&(!attempt?.postOwner||attempt.postInvalid))return;\n     const observed=observeWithSnapshot();\n     if(attempt?.postOwner&&(!["READY","WAIT"].includes(observed.state)||\n        !exact.every(k=>observed.value[k]===attempt.identity[k])))invalidatePost(attempt);'],
        ['   attempt={identity,navigation:navigationState,sourceId,operationId:sourceId,predecessor,connection,discovery,', [
            '   const proof=active&&retired===active&&!sameTargetTransition&&coordinator?.recognize(receipt);',
            '   const postOwner=proof?.identity===coordinator?.identity&&proof?.kind==="DEV_FULL_LOCAL_L1"&&',
            '      proof.identity.document===identity.document&&activeBinding?.mode==="replay"&&',
            '      connection===originalConnection&&connection===activeBinding.connection&&',
            '      navigation.observed()===navigationState&&prior?.priorObserved===activeNavigation&&',
            '      attempt?.navigation===prior&&attempt.connection===connection&&attempt.postB===true&&',
            '      typeof prior.target==="string"&&new Set([activeBinding.targetId,prior.target,identity.targetId]).size===3&&',
            '      predecessor===undefined?Object.freeze({a:activeBinding.operationId,b:attempt.sourceId}):null;',
            '   invalidatePost(attempt);',
            '   attempt={identity,navigation:navigationState,sourceId,operationId:sourceId,predecessor,connection,discovery,postOwner,'
        ].join('\n')],
        ['if(candidateAttempt.discoveryInvalid)return', 'if(candidateAttempt.discoveryInvalid||candidateAttempt.postInvalid)return'],
        ['if(candidateAttempt.lag||candidateAttempt.discoveryChild){', 'if(candidateAttempt.lag||candidateAttempt.discoveryChild||candidateAttempt.postChild){'],
        ['candidateAttempt.discovery&&(candidateAttempt.stage==="INITIAL"||candidateAttempt.discoveryChild)),latest=',
         'candidateAttempt.discovery&&(candidateAttempt.stage==="INITIAL"||candidateAttempt.discoveryChild),\n     candidateAttempt.stage==="INITIAL"||candidateAttempt.postChild?candidateAttempt.postOwner:undefined),latest='],
        ['disposed||candidateAttempt.discoveryInvalid||', 'disposed||candidateAttempt.postInvalid||candidateAttempt.postOwner&&dataChannel.connection()!==originalConnection||candidateAttempt.discoveryInvalid||'],
        ["   if(outcome.kind!=='VALID_DATA'){", [
            "   if(outcome.kind!=='VALID_DATA'){",
            '    const postChild=candidateAttempt.postOwner&&outcome.kind==="POST_OWNER_SOURCE_ABSENCE"&&',
            '      navigation.observed()===navigationState&&candidateAttempt.stage==="INITIAL";',
            '    candidateAttempt.postB=outcome.kind==="POLICY_DENIED"&&candidateAttempt.stage==="INITIAL"&&',
            '      !candidateAttempt.transition&&!candidateAttempt.postOwner;',
        ].join('\n')],
        ["    const waiting=outcome.kind==='WAIT_SOURCE'||lag||discovery;", "    const waiting=outcome.kind==='WAIT_SOURCE'||lag||discovery||postChild;"],
        ['candidateAttempt.discoveryChild=discovery;candidateAttempt.lag=lag;', 'candidateAttempt.discoveryChild=discovery;candidateAttempt.postChild=postChild;candidateAttempt.lag=lag;'],
        ['if(lag||discovery)beginRecoveryWait(candidateAttempt);', 'if(lag||discovery||postChild)beginRecoveryWait(candidateAttempt);'],
        ["dispose(){disposed=true;dropRecoveryWait(attempt,", "dispose(){disposed=true;invalidatePost(attempt);dropRecoveryWait(attempt,"]
    ]);
}

module.exports={worker,content};
