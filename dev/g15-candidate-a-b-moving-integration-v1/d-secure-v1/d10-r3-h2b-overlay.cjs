'use strict';

const vocabulary = Object.freeze({
    SCOPE_FIRST_FAULT: 'REMOVAL_OBSERVER_MISMATCH OBSERVED_COUNT_INVALID RUNTIME_COVERAGE_UNAVAILABLE REMOVAL_EXCEPTION OBSERVER_EXCEPTION SCOPE_OPEN_REJECTED SCOPE_BINDING_INVALID SCOPE_CAPACITY OPERATION_CAPACITY',
    SCOPE_REMOVAL: 'VERIFIED EMPTY_VERIFIED INCOMPLETE FAILED DEFERRED',
    LEASE: 'DIAGNOSTIC_AVAILABLE RECORD_MISSING SCOPE_TERMINAL NOT_CURRENT_SCOPE COLLECTOR_FAULT DIAGNOSTIC_UNKNOWN PRODUCT_AVAILABLE PRODUCT_UNAVAILABLE',
    PROVENANCE_FIRST_FAULT: 'REGISTRY_OVERFLOW RETIREMENT_REUSED_ORIGIN ORIGIN_INCOMPLETE TEMPORAL_INCOMPLETE MISSING_ORIGIN TEMPORAL_OBSERVER_MISSING INVALID_ASSOCIATION INVALID_DISCARD RETIREMENT_DUPLICATE ASSOCIATION_UNKNOWN PARSER_AUDIT_INCOMPLETE REENTRANT_DELIVERY RETIREMENT_REENTRANT UNKNOWN_FAULT',
    CAPACITY: 'ORIGIN_LIMIT OCCURRENCE_LIMIT ALREADY_EXHAUSTED',
    TEMPORAL: 'TRACE_UNAVAILABLE TRACE_INCOMPLETE TRACE_OVERFLOW PENDING_ORIGINS_MISSING SLOT_COUNT_MISMATCH MISSING_SLOT DUPLICATE_OCCURRENCE RECORD_MISSING MAPPING_VALID',
    ASSOCIATION: 'SKIPPED_EXHAUSTED SKIPPED_REENTRANT MISSING_DIAGNOSTIC_LEASE LEASE_RESOLUTION_FAILED DOCUMENT_MISMATCH OCCURRENCES_MISSING SLOT_COUNT_MISMATCH DUPLICATE_OCCURRENCE RECORD_MISSING MESSAGE_IDENTITY_MISMATCH ALREADY_ASSOCIATED TEMPORAL_PROOF_EXISTS ASSOCIATION_ACCEPTED ASSOCIATION_UNKNOWN',
    HANDOFF: 'HANDLE_PRESENT HANDLE_ABSENT REGISTRATION_ACCEPTED REGISTRATION_REJECTED REGISTERED_PATH LEGACY_PATH',
    REGISTRATION_REJECTION: 'INVALID_REGISTRATION IDENTITY_UNAVAILABLE BINDING_MISMATCH INVALID_ORIGIN RECEIVER_EXCEPTION REGISTRATION_UNKNOWN',
    RETIREMENT_REJECTION: 'RETIREMENT_BUSY PROVENANCE_DELIVERING NOTIFYING_TEMPORAL NOTIFYING_TRANSITION SOURCE_DELIVERING SOURCE_UNKNOWN PROOF_UNKNOWN PROOF_UNFINALIZED PROOF_ALREADY_CONSUMED RECORD_MISSING ASSOCIATION_PRESENT PROOF_IDENTITY_MISMATCH METADATA_FAILED RETIREMENT_UNKNOWN',
    RETIREMENT: 'PROOF_CONSUMED'
});

const report = (stage, reason, status = "'DENIED_POLICY'", sink = 'h2bReport') =>
    sink + "?.('H2B_" + stage + "'," + status + ',' + reason + ');';
const fixed = (stage, reason, status, sink) => report(stage, JSON.stringify(reason), status, sink);

// Replace one existing OR chain with a first-rejection expression. The original
// short-circuit order is retained and no predicate is read a second time.
function classification(conditions) {
    return conditions.map(([test, reason, expression = false]) => '(' + test + ')?' +
        (expression ? '(' + reason + ')' : JSON.stringify(reason)) + ':').join('') + 'null';
}
function reject(conditions, stage, body) {
    return 'const h2bReason = ' + classification(conditions) + ';\n        if (h2bReason) { ' +
        report(stage, 'h2bReason') + ' ' + body + ' }';
}

function applyContent(edit) {
    edit('d1-console', [
        ["H2_REPLAY_TERMINAL').split", "H2_REPLAY_TERMINAL " + Object.keys(vocabulary).map(stage=>'H2B_'+stage).join(' ') + "').split"],
        ["H2_TERMINAL_UNKNOWN ", "H2_TERMINAL_UNKNOWN " + [...new Set(Object.values(vocabulary).join(' ').split(' '))].join(' ') + ' ']
    ]);
    edit('production-content', [
        ["                readRuntimeCoverage: () => registry?.status().state === 'OBSERVING',",
         "                h2bReport: successor ? dev?.diagnose : null,\n                readRuntimeCoverage: () => registry?.status().state === 'OBSERVING',"],
        ['hooks.onBatch(messages, scope, handle, association?.pendingOwner, lease);',
         'hooks.onBatch(messages, scope, handle, association?.pendingOwner, lease, successor ? dev?.diagnose : null);']
    ]);
    scope(edit);
    provenance(edit);
    handoff(edit);
    const ownerReport = (stage, reason) => fixed(stage, reason, "'UNKNOWN'",'dReport');
    edit('acquisition-owner', [
        ['{ owner: originOwner, document, binding,\n        observe:', '{ owner: originOwner, document, binding, h2bReport: dReport,\n        observe:'],
        ["if (origins.isDelivering()) origins.fault('REENTRANT_DELIVERY');\n                else if (messages.length > 0 && !origins.isExhausted()) handle = origins.associate(messages, occurrences, pendingView?.lease(pendingScope), pendingView?.resolveLease);",
         "if (origins.isDelivering()) { "+ownerReport('ASSOCIATION','SKIPPED_REENTRANT')+" origins.fault('REENTRANT_DELIVERY'); }\n"+
         "                else if (messages.length > 0) {\n                    if (origins.isExhausted()) "+ownerReport('ASSOCIATION','SKIPPED_EXHAUSTED')+
         "\n                    else handle = origins.associate(messages, occurrences, pendingView?.lease(pendingScope), pendingView?.resolveLease);\n                }"],
        ["catch (_) { origins.fault('ASSOCIATION_UNKNOWN'); }", "catch (_) { "+ownerReport('ASSOCIATION','ASSOCIATION_UNKNOWN')+" origins.fault('ASSOCIATION_UNKNOWN'); }"],
        ["if (origins && !trace) origins.fault('TEMPORAL_OBSERVER_MISSING');",
         "if (origins && !trace) { "+ownerReport('TEMPORAL','TRACE_UNAVAILABLE')+" origins.fault('TEMPORAL_OBSERVER_MISSING'); }"],
        ["catch (_) { origins.fault('TEMPORAL_INCOMPLETE'); }",
         "catch (_) { "+ownerReport('TEMPORAL','TRACE_INCOMPLETE')+" origins.fault('TEMPORAL_INCOMPLETE'); }"]
    ]);
}

function scope(edit) {
    const faults = [
        ["catch { collectorFault = true; }",'OBSERVER_EXCEPTION'],
        ["if (!binding) { collectorFault = true; return null; }",'SCOPE_BINDING_INVALID'],
        ["if (operations.size >= 64) { collectorFault = true; return null; }",'OPERATION_CAPACITY'],
        ["if (runtimeGenerations && (typeof readRuntimeCoverage !== 'function' || readRuntimeCoverage() !== true)) collectorFault = true;",'RUNTIME_COVERAGE_UNAVAILABLE'],
        ["} catch (error) { collectorFault = true; result = { status: 'FAILED', count: null };",'REMOVAL_EXCEPTION']
    ];
    const lease = [
        ['!record','RECORD_MISSING'],['record.terminal','SCOPE_TERMINAL'],
        ['current !== handle','NOT_CURRENT_SCOPE'],['collectorFault','COLLECTOR_FAULT']
    ];
    const resolve = [
        ["!entry || entry.kind === 'PRODUCT'",'DIAGNOSTIC_UNKNOWN'],['entry.record.terminal','SCOPE_TERMINAL'],
        ['records.get(current) !== entry.record','NOT_CURRENT_SCOPE'],['collectorFault','COLLECTOR_FAULT']
    ];
    const logLease = report('LEASE',"denied??'DIAGNOSTIC_AVAILABLE'","denied?'DENIED_POLICY':'PASS'");
    edit('private-pending-scope', [
        ["terminalPath = 'LEGACY' })", "terminalPath = 'LEGACY', h2bReport })"],
        ["    function observe(event) {", "    function scopeFault(reason) {\n        const first = !collectorFault;\n        collectorFault = true;\n        if (first) "+report('SCOPE_FIRST_FAULT','reason',"'UNKNOWN'")+"\n    }\n    function observe(event) {"],
        ["event.reason !== 'FAIL_CLOSED' || !countValid(event.count) || event.count < 1 || (!runtimeGenerations && applying.events !== 0)) {\n                collectorFault = true;\n            } else { applying.events++; applying.observed += event.count; if (!countValid(applying.observed)) collectorFault = true; }",
         "event.reason !== 'FAIL_CLOSED') scopeFault('REMOVAL_OBSERVER_MISMATCH');\n"+
         "            else if (!countValid(event.count) || event.count < 1) scopeFault('OBSERVED_COUNT_INVALID');\n"+
         "            else if (!runtimeGenerations && applying.events !== 0) scopeFault('REMOVAL_OBSERVER_MISMATCH');\n"+
         "            else { applying.events++; applying.observed += event.count; if (!countValid(applying.observed)) scopeFault('OBSERVED_COUNT_INVALID'); }"],
        ['if (arguments.length || !connected || current || records.size >= 64) { collectorFault = true; return null; }',
         "if (arguments.length || !connected || current) { scopeFault('SCOPE_OPEN_REJECTED'); return null; }\n        if (records.size >= 64) { scopeFault('SCOPE_CAPACITY'); return null; }"],
        ...faults.map(([before, reason])=>[before,before.replace('collectorFault = true;', "scopeFault('"+reason+"');")]),
        ["            operation.record.proof = 'INCOMPLETE';",
         "            operation.record.proof = 'INCOMPLETE';\n            "+fixed('SCOPE_REMOVAL','FAILED',"'UNKNOWN'")],
        ['        record.proof = proof;',
         "        record.proof = proof;\n        "+report('SCOPE_REMOVAL',"operation.result.status==='FAILED'?'FAILED':proof","proof==='INCOMPLETE'?'UNKNOWN':'PASS'")],
        ["            !runtime.mutationQuiescent()) return Object.freeze({ status: 'DEFERRED' });\n        drainTerminalRemovals();\n        return operation.result || Object.freeze({ status: 'DEFERRED' });",
         "            !runtime.mutationQuiescent()) {\n            "+fixed('SCOPE_REMOVAL','DEFERRED',"'WAIT_EXPECTED'")+"\n            return Object.freeze({ status: 'DEFERRED' });\n        }\n        drainTerminalRemovals();\n        if (!operation.result) "+fixed('SCOPE_REMOVAL','DEFERRED',"'WAIT_EXPECTED'")+"\n        return operation.result || Object.freeze({ status: 'DEFERRED' });"],
        ['if (!record || record.terminal || current !== handle || collectorFault) return null;',
         'const denied = '+classification(lease)+';\n        '+logLease+'\n        if (denied) return null;'],
        ["return entry && entry.kind !== 'PRODUCT' && !entry.record.terminal && records.get(current) === entry.record && !collectorFault\n            ? entry.association : null;",
         'const denied = '+classification(resolve)+';\n        '+logLease+'\n        return denied ? null : entry.association;'],
        ['if (!connected || !record || record.terminal || current !== handle) return null;',
         'if (!connected || !record || record.terminal || current !== handle) { '+fixed('LEASE','PRODUCT_UNAVAILABLE')+' return null; }\n        '+fixed('LEASE','PRODUCT_AVAILABLE',"'PASS'")]
    ]);
}

function provenance(edit) {
    const associationBody = "fault('INVALID_ASSOCIATION'); return null;";
    edit('occurrence-provenance', [
        ['observe, observeTransition })', 'observe, observeTransition, h2bReport })'],
        ["        faults.add(faultCodes.has(reason) ? reason : 'UNKNOWN_FAULT');",
         "        const first = !faults.size;\n        faults.add(faultCodes.has(reason) ? reason : 'UNKNOWN_FAULT');\n        if (first) "+
         report('PROVENANCE_FIRST_FAULT',JSON.stringify(vocabulary.PROVENANCE_FIRST_FAULT.split(' '))+".includes(reason)?reason:'UNKNOWN_FAULT'","'UNKNOWN'")],
        ['        acceptanceStarted = true;\n        if (exhausted) return null;',
         '        acceptanceStarted = true;\n        if (exhausted) { '+fixed('CAPACITY','ALREADY_EXHAUSTED')+' return null; }'],
        ['if (origins.size >= 64 || messages.length > 1024 - records.size) { overflow(); return null; }',
         reject([['origins.size >= 64','ORIGIN_LIMIT'],['messages.length > 1024 - records.size','OCCURRENCE_LIMIT']],'CAPACITY','overflow(); return null;')],
        ["if (!occurrences || trace.state !== 'COMPLETE' || trace.slots.length !== occurrences.length ||\n            new Set(occurrences).size !== occurrences.length ||\n            Array.from({ length: occurrences.length }, (_, i) => !Object.hasOwn(trace.slots, i)).some(Boolean)) {\n            fault('TEMPORAL_INCOMPLETE'); return null;\n        }",
         reject([['!occurrences','PENDING_ORIGINS_MISSING'],["trace.state !== 'COMPLETE'","trace.reason === 'TRACE_OVERFLOW' ? 'TRACE_OVERFLOW' : 'TRACE_INCOMPLETE'",true],['trace.slots.length !== occurrences.length','SLOT_COUNT_MISMATCH'],
            ['new Set(occurrences).size !== occurrences.length','DUPLICATE_OCCURRENCE'],
            ['Array.from({ length: occurrences.length }, (_, i) => !Object.hasOwn(trace.slots, i)).some(Boolean)','MISSING_SLOT']],
         'TEMPORAL',"fault('TEMPORAL_INCOMPLETE'); return null;")],
        ["        trace.slots.forEach((outcome, index) => {\n            const r = records.get(occurrences[index]);\n            if (!r) { fault('MISSING_ORIGIN'); return; }",
         "        let mappingMissing = false;\n        trace.slots.forEach((outcome, index) => {\n            const r = records.get(occurrences[index]);\n            if (!r) { mappingMissing = true; "+fixed('TEMPORAL','RECORD_MISSING')+" fault('MISSING_ORIGIN'); return; }"],
        ['        return { due: trace.due.map', '        if (!mappingMissing) '+fixed('TEMPORAL','MAPPING_VALID',"'PASS'")+'\n        return { due: trace.due.map'],
        ['        if (exhausted) return null;\n        let association;',
         '        if (exhausted) { '+fixed('ASSOCIATION','SKIPPED_EXHAUSTED')+' return null; }\n        let association;'],
        ["if (!association || association.document !== document || !occurrences || messages.length !== occurrences.length ||\n            new Set(occurrences).size !== occurrences.length) { fault('INVALID_ASSOCIATION'); return null; }",
         reject([['!association && !lease','MISSING_DIAGNOSTIC_LEASE'],['!association','LEASE_RESOLUTION_FAILED'],
            ['association.document !== document','DOCUMENT_MISMATCH'],['!occurrences','OCCURRENCES_MISSING'],
            ['messages.length !== occurrences.length','SLOT_COUNT_MISMATCH'],['new Set(occurrences).size !== occurrences.length','DUPLICATE_OCCURRENCE']],
         'ASSOCIATION',associationBody)],
        ["if (!r || r.message !== messages[i] || r.association || r.temporalProof) { fault('INVALID_ASSOCIATION'); return null; }",
         reject([['!r','RECORD_MISSING'],['r.message !== messages[i]','MESSAGE_IDENTITY_MISMATCH'],['r.association','ALREADY_ASSOCIATED'],['r.temporalProof','TEMPORAL_PROOF_EXISTS']],
         'ASSOCIATION',associationBody)],
        ['batches.set(handle, identity); batchClaims.set(identity, false); return handle;',
         'batches.set(handle, identity); batchClaims.set(identity, false);\n        '+fixed('ASSOCIATION','ASSOCIATION_ACCEPTED',"'PASS'")+' return handle;'],
        ...retirement()
    ]);
}

function retirement() {
    const blocked = classification([['busy','RETIREMENT_BUSY'],['delivering','PROVENANCE_DELIVERING'],
        ['notifyingTemporal','NOTIFYING_TEMPORAL'],['notifyingTransition','NOTIFYING_TRANSITION']]);
    const rejection = (reason, code, subject = 'null') => "rejectTemporal('"+reason+"'); return fail("+subject+", '"+code+"');";
    return [
        ["        function blocked() {\n            if (busy || delivering || notifyingTemporal || notifyingTransition) { fault('RETIREMENT_REENTRANT'); return true; }",
         "        function reportTemporalRejection(reason) { "+report('RETIREMENT_REJECTION','reason')+" }\n        function blocked(temporal = false) {\n            const block = "+blocked+
         ";\n            if (block) { if (temporal) reportTemporalRejection(block); fault('RETIREMENT_REENTRANT'); return true; }"],
        ["if ([...sources.values()].some(source => source.isDelivering())) { fault('RETIREMENT_REENTRANT'); return true; }\n            } catch (_) { fault('RETIREMENT_SOURCE_UNKNOWN'); return true; }",
         "if ([...sources.values()].some(source => source.isDelivering())) {\n                    if (temporal) reportTemporalRejection('SOURCE_DELIVERING'); fault('RETIREMENT_REENTRANT'); return true;\n                }\n            } catch (_) { if (temporal) reportTemporalRejection('SOURCE_UNKNOWN'); fault('RETIREMENT_SOURCE_UNKNOWN'); return true; }"],
        ["        function consume(kind, proof) {\n            if (blocked()) return false;",
         "        function consume(kind, proof) {\n            const temporal = kind === 'temporal';\n            if (blocked(temporal)) return false;\n            function rejectTemporal(reason) { if (temporal) reportTemporalRejection(reason); }"],
        ["} catch (_) { return fail(null, 'RETIREMENT_SOURCE_UNKNOWN'); }\n            if (!receipt) return fail(null, 'RETIREMENT_FORGED_PROOF');\n            if (receipt.state !== 'FINAL_DELIVERED') return fail(null, 'RETIREMENT_UNFINALIZED_PROOF');\n            if (consumed.has(proof)) return fail(null, 'RETIREMENT_REUSED_PROOF');",
         "} catch (_) { "+rejection('SOURCE_UNKNOWN','RETIREMENT_SOURCE_UNKNOWN')+" }\n"+
         "            if (!receipt) { "+rejection('PROOF_UNKNOWN','RETIREMENT_FORGED_PROOF')+" }\n"+
         "            if (receipt.state !== 'FINAL_DELIVERED') { "+rejection('PROOF_UNFINALIZED','RETIREMENT_UNFINALIZED_PROOF')+" }\n"+
         "            if (consumed.has(proof)) { "+rejection('PROOF_ALREADY_CONSUMED','RETIREMENT_REUSED_PROOF')+" }"],
        ["if (!r || r.association || r.temporalProof !== proof) return fail(r, 'RETIREMENT_TEMPORAL_UNKNOWN');",
         "const proofFailure = "+classification([['!r','RECORD_MISSING'],['r.association','ASSOCIATION_PRESENT'],['r.temporalProof !== proof','PROOF_IDENTITY_MISMATCH']])+
         ";\n                    if (proofFailure) { rejectTemporal(proofFailure); return fail(r, 'RETIREMENT_TEMPORAL_UNKNOWN'); }"],
        ["                } else return fail(null, 'RETIREMENT_SOURCE_UNKNOWN');\n                reconcile(o); consumed.add(proof); return true;\n            } catch (_) { return fail(subject, 'RETIREMENT_METADATA_FAILED'); }",
         "                } else { "+rejection('RETIREMENT_UNKNOWN','RETIREMENT_SOURCE_UNKNOWN')+" }\n"+
         "                reconcile(o); consumed.add(proof);\n                if (temporal) "+fixed('RETIREMENT','PROOF_CONSUMED',"'PASS'")+
         "\n                return true;\n            } catch (_) { "+rejection('METADATA_FAILED','RETIREMENT_METADATA_FAILED','subject')+" }"]
    ];
}

function handoff(edit) {
    edit('youtube-chat', [
        ["function registerBatch(handle) {\n            guard();\n            if (!registrations) return false;",
         "function registerBatch(handle, h2bReport) {\n            guard();\n            const rejectRegistration = reason => { "+report('REGISTRATION_REJECTION','reason')+" };\n            if (!registrations) { rejectRegistration('REGISTRATION_UNKNOWN'); return false; }"],
        ["registrations.has(handle)) { fault('INVALID_REGISTRATION'); return false; }",
         "registrations.has(handle)) { rejectRegistration('INVALID_REGISTRATION'); fault('INVALID_REGISTRATION'); return false; }"],
        ["catch (_) { fault('REGISTRATION_UNKNOWN'); return false; }\n            if (!identity || !Object.isFrozen(identity)",
         "catch (_) { rejectRegistration('RECEIVER_EXCEPTION'); fault('REGISTRATION_UNKNOWN'); return false; }\n            if (!identity) { rejectRegistration('IDENTITY_UNAVAILABLE'); fault('INVALID_REGISTRATION'); return false; }\n            if (!Object.isFrozen(identity)"],
        [" ||\n                !pending.clonePendingOwner(identity.pendingOwner) ||\n                identity.pendingOwner.target !== identity.targetId || identity.pendingOwner.lifecycle !== identity.lifecycle ||\n                identity.pendingOwner.revision !== identity.revision || !Array.isArray(identity.messages) ||",
         ") { rejectRegistration('INVALID_REGISTRATION'); fault('INVALID_REGISTRATION'); return false; }\n"+
         "            if (!pending.clonePendingOwner(identity.pendingOwner) ||\n                identity.pendingOwner.target !== identity.targetId || identity.pendingOwner.lifecycle !== identity.lifecycle ||\n                identity.pendingOwner.revision !== identity.revision) { rejectRegistration('BINDING_MISMATCH'); fault('INVALID_REGISTRATION'); return false; }\n"+
         "            if (!Array.isArray(identity.messages) ||"],
        ["new Set(identity.occurrences).size !== identity.occurrences.length) { fault('INVALID_REGISTRATION'); return false; }",
         "new Set(identity.occurrences).size !== identity.occurrences.length) { rejectRegistration('INVALID_REGISTRATION'); fault('INVALID_REGISTRATION'); return false; }"],
        ["fault('INVALID_ORIGIN'); return false;\n                    }\n                }\n            } catch (_) { fault('INVALID_ORIGIN'); return false; }",
         "rejectRegistration('INVALID_ORIGIN'); fault('INVALID_ORIGIN'); return false;\n                    }\n                }\n            } catch (_) { rejectRegistration('RECEIVER_EXCEPTION'); fault('INVALID_ORIGIN'); return false; }"],
        ["onBatch(messages, scope, handle, pendingOwner, productLease) {\n            if (handle && contentHandoff.registerBatch(handle)) contentHandoff.processRegisteredBatch(handle, productLease);\n            else contentHandoff.processLegacySuccess(messages, pendingOwner, scope, productLease);",
         "onBatch(messages, scope, handle, pendingOwner, productLease, h2bReport) {\n            "+report('HANDOFF',"handle?'HANDLE_PRESENT':'HANDLE_ABSENT'","handle?'PASS':'UNKNOWN'")+
         "\n            const registered = handle && contentHandoff.registerBatch(handle, h2bReport);\n            if (handle) "+report('HANDOFF',"registered?'REGISTRATION_ACCEPTED':'REGISTRATION_REJECTED'","registered?'PASS':'DENIED_POLICY'")+
         "\n            "+report('HANDOFF',"registered?'REGISTERED_PATH':'LEGACY_PATH'","registered?'PASS':'UNKNOWN'")+
         "\n            if (registered) contentHandoff.processRegisteredBatch(handle, productLease);\n            else contentHandoff.processLegacySuccess(messages, pendingOwner, scope, productLease);"]
    ]);
}

module.exports = {applyContent, vocabulary};
