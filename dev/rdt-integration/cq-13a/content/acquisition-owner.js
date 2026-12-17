
'use strict';

(function () {
const { validateEnvelope } = require('./bootstrap-contract.js');
const { createEpochExitController } = require('./epoch-exit-controller.js');
const { createNativeFactsAdapter, recognizeNativeFactsAdapter, inspectNativeAdmission } = require('./native-facts.js');

// ISOLATED module-private lifetime guard. No owner is constructed on import.
// Retain the document's admission tombstone even after terminal cleanup.
const admittedDocuments = new WeakSet();

// Retain the existing private factory entry point; mode is an observed binding,
// not a caller-selected request type or a user setting.
function createLiveAcquisitionOwner({ document, route, readFacts, clock, timers, transport,
    core, control, entropy, AbortController: Controller, onBatch, nativeFacts, readPendingCount, pendingScopePort, provenance, terminalNotice = null,
    replayAssociationPolicy = 'STRICT_V', liveAssociationPolicy = 'STRICT_V', diagnostic = null, gateA = null }) {
    if (!document || typeof document !== 'object' || admittedDocuments.has(document)) return null;
    // Claim before dependency callbacks can reenter construction. A failed
    // construction cannot create a replacement opportunity in this Document.
    admittedDocuments.add(document);
    return constructAcquisitionEpoch({ document, route, readFacts, clock, timers, transport, core, control, entropy, AbortController: Controller, onBatch, nativeFacts, readPendingCount, pendingScopePort, provenance, terminalNotice, replayAssociationPolicy, liveAssociationPolicy, diagnostic, gateA });
}
function createDevSuccessorOwner(config, ticket) {
    const association = require('./dev-b-authority.js').consume(ticket, config);
    if (!association) return null;
    const privateReplay = association.domain==='D_PRIVATE_REPLAY'?association:null;
    return constructAcquisitionEpoch({...config, privateReplay,privateLive:association.domain==='D_PRIVATE_LIVE_RETIREMENT'?association:null,
        ...(privateReplay?{readFacts:privateReplay.readFacts}:{}),sourceProfile:'D_DEV',replayAssociationPolicy:'STRICT_V',liveAssociationPolicy:'STRICT_V'});
}
function constructAcquisitionEpoch({ document, route, readFacts, clock, timers, transport,
    core, control, entropy, AbortController: Controller, onBatch, nativeFacts, readPendingCount, pendingScopePort, provenance, terminalNotice = null,
    replayAssociationPolicy = 'STRICT_V', liveAssociationPolicy = 'STRICT_V', diagnostic = null, gateA = null , sourceProfile = null, dReport = null, dObservation, privateReplay = null, privateLive = null }) {
    let initial, operationId;
    try {
        if (!['STRICT_V', 'ACCEPTED_Z'].includes(replayAssociationPolicy) ||
            (replayAssociationPolicy === 'ACCEPTED_Z' && !nativeFacts)) return null;
        if (!['STRICT_V', 'ACCEPTED_LIVE_ZERO_V'].includes(liveAssociationPolicy) ||
            (liveAssociationPolicy === 'ACCEPTED_LIVE_ZERO_V' && !nativeFacts)) return null;
        if (nativeFacts) {
            const adapter = nativeFacts.adapter
                ? recognizeNativeFactsAdapter(nativeFacts.adapter, document, route) ? nativeFacts.adapter : null
                : createNativeFactsAdapter({ ...nativeFacts, document, route });
            if (!adapter) return null;
            // These counters belong to this single Document owner, not native
            // observations or page notifications. No media event advances them.
            const epoch = Object.freeze({ lifecycle: 0, revision: 0, generation: 0 });
            readFacts = () => {
                const sample = adapter.readFacts();
                const admission = inspectNativeAdmission(adapter, sample, replayAssociationPolicy, liveAssociationPolicy);
                if (!admission) throw Error('NATIVE_FACTS_UNAVAILABLE');
                const values = {};
                for (const key of ['document', 'targetId', 'mode', 'watch', 'player', 'video', 'frame', 'childDocument',
                    'visible', 'ready', 'adActive', 'seeking', 'paused', 'ended', 'position', 'rate']) {
                    const fact = sample.facts[key];
                    if (!fact || fact.state !== 'KNOWN' || !Object.hasOwn(fact, 'value')) throw Error('NATIVE_FACT_UNKNOWN');
                    values[key] = fact.value;
                }
                // A future private Presentation port, never a public diagnostic
                // counter. UNKNOWN remains undefined, not a fabricated empty queue.
                const count = typeof readPendingCount === 'function' ? readPendingCount() : undefined;
                const clockCurrent = Number.isFinite(clock.now());
                // The clock/queue callbacks above may change the actual native
                // binding. Reobserve without acquiring a second clock value.
                const current = adapter.readFacts();
                const currentAdmission = inspectNativeAdmission(adapter, current, replayAssociationPolicy, liveAssociationPolicy);
                if (!currentAdmission) throw Error('NATIVE_FACTS_UNAVAILABLE');
                for (const key of Object.keys(values)) {
                    const fact = current.facts[key];
                    if (!fact || fact.state !== 'KNOWN' || !Object.hasOwn(fact, 'value')) throw Error('NATIVE_FACT_UNKNOWN');
                    values[key] = fact.value;
                }
                return { ...values, ...epoch, currentTime: values.position, playbackRate: values.rate,
                    owned: true, capability: true, clockCurrent,
                    parentTargetEvidence: currentAdmission.parentTargetEvidence,
                    childAssociationEvidence: currentAdmission.childAssociationEvidence,
                    schedulerPendingCount: Number.isInteger(count) && count >= 0 ? count : undefined };
            };
        }
        initial = readFacts();
        const bytes = new Uint8Array(16);
        entropy(bytes);
        operationId = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
        const checked = validateEnvelope({ version: 1, operationId, route,
            result: { status: 'ERROR', stage: 'OWNER', code: 'INVALID_RESULT' } });
        if (!checked.valid || initial.document !== document || !initial.video || !['live', 'replay'].includes(initial.mode) ||
            typeof initial.targetId !== 'string' || !initial.targetId ||
            !['lifecycle', 'revision', 'generation'].every(k => Number.isSafeInteger(initial[k]) && initial[k] >= 0) ||
            typeof transport !== 'function' || typeof Controller !== 'function' || typeof onBatch !== 'function' ||
            !['buildLiveChatReadRequest', 'validateLiveChatReadResponse', 'extractChatMessagesFromResponse',
                'isSuccessfulHttpStatus', 'canScheduleNextRead'].every(k => typeof core[k] === 'function') ||
            typeof clock.now !== 'function' || typeof timers.setTimeout !== 'function' || typeof timers.clearTimeout !== 'function') return null;
        if (sourceProfile==='D_DEV'&&initial.mode==='replay'&&
            (privateReplay?.domain!=='D_PRIVATE_REPLAY'||typeof privateReplay.validate!=='function'||
             !Number.isFinite(initial.duration)||initial.duration<=0||
             core.validatePlayerSeekOffset?.(initial.currentTime,initial.duration)==null||
             !Number.isFinite(initial.playbackRate)||initial.playbackRate<=0||initial.ended!==false)) return null;
        if (initial.mode === 'replay' && (!control || !['createReplayAuthority', 'createConsumedAuthorityRegistry',
            'createOwnerPolicyContext', 'invalidateOwnerPolicyContext', 'isOwnerPolicyContextCurrent',
            'authorizeAuthorityRequest', 'claimAuthorityRequestGrant', 'reduceReplayControlState', 'createReplayState',
            'evaluateInitialReplayAlignment', 'createCapabilitySnapshot', 'canUseCapabilityPath',
            'inspectAuthorityRequestEligibility', 'invalidateAuthority', 'evaluateForegroundRecoveryEligibility'].every(k => typeof control[k] === 'function'))) return null;
        if (initial.mode === 'replay' && !['validatePlayerSeekOffset', 'selectBoundedReplayDueMessages',
            'transitionReplayRunwayDepletionEpisode', 'getReplayTemporalWakeDelayMs', 'canRunReplayTemporalWakeup',
            'evaluateReplayNormalResume', 'evaluateReplayBufferEarlyResume', 'classifyNearestReplayFuture',
            'transitionReplayEarlyResumeSuppression', 'evaluateReplayReadAheadCadence', 'classifyReplayReadAheadHorizon',
            'validateReplayChatReadResponse', 'extractReplayChatMessagesFromResponse', 'extractPlayerSeekContinuation',
            'classifyReplayInitialStartupCoverage', 'summarizePlayerSeekDiagnosticResponse',
            'classifySequentialContinuationProgress', 'getReplayCoverageAwareReadDelayMs',
            'hasReplayCurrentWindowCoverageHole', 'evaluateReplayCoverageHoleRepair', 'transitionReplayCoverageHoleEpisode',
            'classifyReplayCoverageHoleRepairResult',
            'canRestartReplayAtCurrentPosition'].every(k => typeof core[k] === 'function')) return null;
        route = Object.freeze(checked.value.route);
    } catch { return null; }
    const binding = Object.freeze({ document, video: initial.video, targetId: initial.targetId, mode: initial.mode,
        lifecycle: initial.lifecycle, revision: initial.revision, generation: initial.generation });
    let phase = 'CREATED', reason = 'NONE', bootstrap = 'CREATED', permit = 'UNUSED';
    let bootstrapChannel = null, t0 = null, lastNow = null, deadlineTimer = null, readTimer = null;
    let cursor = null, context = null, flight = null, nextTicket = 0, attempts = 0, accepted = 0;
    let dReadyWaiter=null;
    async function waitDReady(ticket){const f=facts();if(!f||revoked||phase==='TERMINAL'||flight!==ticket)return false;if(!f.adActive&&f.ready)return true;phase='PAUSED';return new Promise(resolve=>{dReadyWaiter={ticket,resolve};});}
    // Document-lifetime private exact membership, not a persisted/public token log.
    // No eviction: forgetting a spent value could authorize its later reuse.
    const spent = new Set();
    const originOwner = Object.freeze({});
    const readExit = createEpochExitController({ source: originOwner, document });
    let readRoot = null, terminalActivity = null, drainActivity = null, callbackActivity = null, devPresentationRoot = null;
    const localReadActivities = Object.freeze({
        beginDevPresentation() { if (devPresentationRoot) return false; devPresentationRoot = readExit.producers.SOURCE_CALLBACK.begin(); return Boolean(devPresentationRoot); },
        endDevPresentation() { const token=devPresentationRoot; devPresentationRoot=null; return token ? readExit.producers.SOURCE_CALLBACK.complete(token) : false; },
        registerCallback() {
            const token = readExit.producers.SOURCE_CALLBACK.begin(readRoot || terminalActivity || drainActivity || callbackActivity || devPresentationRoot);
            if (!token) readExit.fault();
            return token;
        },
        completeCallback: token => readExit.producers.SOURCE_CALLBACK.complete(token),
        runCallback(token, operation) {
            const previous = callbackActivity; callbackActivity = token;
            try { return readExit.run(token, operation); }
            finally { callbackActivity = previous; }
        },
        registerDrain() {
            const token = readExit.producers.DEFERRED_DRAIN.begin(readRoot || terminalActivity || drainActivity || callbackActivity || devPresentationRoot);
            // Unowned completion work must never produce a successful receipt.
            if (!token) readExit.fault();
            return token;
        },
        runDrain(token, operation) {
            const previous = drainActivity; drainActivity = token;
            try { return readExit.run(token, operation); }
            finally { drainActivity = previous; }
        },
        fail: readExit.fault
    });
    function sourceCallback(operation) {
        const token = readExit.producers.SOURCE_CALLBACK.begin(readRoot || terminalActivity || drainActivity || callbackActivity || devPresentationRoot);
        if (!token) readExit.fault();
        return readExit.run(token, operation);
    }
    let observingSource = false, revoked = false;
    let transportFence = null;
    const transportFenced = token => !!token && transportFence === token && !revoked && phase === token.suspension;
    let liveReadReplaced = false;
    function canFenceLiveTransport() {
        return !!privateLive && phase === 'HIDDEN' && accepted > 0 && canResumeGap() &&
            !retirementAudit && !pendingFault && !dReadyWaiter && !gapSeen && !gapSuspended &&
            !gapInvalidated && !terminalizing && !origins.isDelivering() && readTimer === null;
    }
    function fenceClosedReplayTransport(channel) {
        const denied=reason=>{dReport?.('R7_LOCAL','DENIED_POLICY',reason);return null;};
        if (transportFence) return denied('R7_ALREADY_FENCED');
        if ((!privateReplay && !privateLive) || revoked || phase === 'TERMINAL') return denied('R7_OWNER_INELIGIBLE');
        if (bootstrap !== 'ACCEPTED' || permit !== 'CONSUMED') return denied('R7_BOOTSTRAP_INELIGIBLE');
        if (channel?.closed !== true || !(privateReplay ?? privateLive).isOriginalTransport(channel)) return denied('R7_ORIGINAL_PORT_INELIGIBLE');
        if (privateLive ? !canFenceLiveTransport() : !replay.canFenceTransport()) return null;
        transportFence = Object.freeze({ suspension: phase });
        // The completed bootstrap receiver is disabled through its existing channel check.
        // The original receipt, captured channel identity and consumed permit remain intact.
        bootstrapChannel = null;
        dReport?.('R7_LOCAL','PASS','R7_FENCE_SET');
        return transportFence;
    }
    let parentRevocationNotified = false;
    function notifyParentRevocation() {
        if (parentRevocationNotified) return;
        parentRevocationNotified = true;
        try { if (gateA?.enabled === true) gateA.invalidate(); } catch (_) { /* DEV observation cannot change Original. */ }
    }
    try { if (gateA?.enabled === true) gateA.bind(Object.freeze({ owner: originOwner, document, route,
        operationId, generation: binding.generation, targetId: binding.targetId, mode: binding.mode,
        status: () => Object.freeze({ phase, bootstrap }),
        current() {
            if (revoked || phase === 'TERMINAL' || bootstrap !== 'ACCEPTED') return false;
            try { const f = readFacts(); return !revoked && phase !== 'TERMINAL' && Boolean(f &&
                Object.keys(binding).every(key => f[key] === binding[key]) && f.owned === true &&
                f.capability === true && f.clockCurrent === true && associationCurrent(f)); } catch (_) { return false; }
        } })); } catch (_) { /* No change to Original construction. */ }
    let terminalNotifier = null, revocationNotified = false;
    function notifyRevocation() {
        if (!terminalNotifier || revocationNotified) return;
        // Spend before the callback: synchronous reentry cannot notify twice.
        // This is a local request, never proof of peer observation or READ exit.
        revocationNotified = true;
        const activity = readExit.producers.SOURCE_CALLBACK.begin(readRoot || terminalActivity || drainActivity || callbackActivity || devPresentationRoot);
        if (!activity) readExit.fault();
        try { if (terminalNotifier() !== true) readExit.fault(); }
        catch { readExit.fault(); }
        finally { if (activity) readExit.producers.SOURCE_CALLBACK.complete(activity); }
    }
    function observeSource(operation) {
        const previous = observingSource;
        observingSource = true;
        let failed = false;
        try { return operation(); }
        catch (error) { failed = true; throw error; }
        finally {
            observingSource = previous;
            // Reentrant retirement fences work immediately. Teardown waits for
            // the outer observation to exit, while its original activity is held.
            if (!observingSource && revoked && phase !== 'TERMINAL') {
                try { terminal('CANCELLED'); }
                catch (error) { readExit.fault(); if (!failed) throw error; }
            }
        }
    }
    const origins = provenance ? require('./occurrence-provenance.js').createOccurrenceProvenance({ owner: originOwner, document, binding,
        observe: (event, proof) => {
            return observeSource(() => sourceCallback(() => provenance.onDisposition?.(event, proof)));
        }, observeTransition: typeof provenance.onTemporalTransition === 'function' ? (event, proof) => {
            return observeSource(() => sourceCallback(() => provenance.onTemporalTransition(event, proof)));
        } : undefined }) : null;
    let replay = null;
    let pendingView = null, pendingScope = null, pendingProductLease = null, pendingFault = false;
    let checkingPresentation = false;
    let pendingDelivery = false, terminalizing = false, terminalFinalized = false;
    // Optional private evidence only. One in-flight ticket, bounded parser slots;
    // no audit history, payloads, or new acquisition opportunities are retained.
    const parserAudits = new WeakMap();
    const auditProofs = new WeakMap();
    let auditProofCount = 0, retirementAudit=null, replayRetirementPort=null;
    let pauseNoEmission=null, cadencePredecessor=null;
    function pauseCollision(ticket,key,audit) {
        if(pauseNoEmission)return pauseNoEmission.ticket===ticket;
        if(!key||audit.claimStatus!=='COMMITTED'||ticket.dispatch)return false;
        const f=facts();
        if(!pausedSequential(ticket,f,false,!ticket.pauseDuringClaim)||
           ticket.headers||audit.observed||audit.trace||audit.parser||!associationCurrent(f))return false;
        ticket.valid=false; // Irreversible and narrower than revoking the Owner.
        pauseNoEmission={ticket,key,portCurrent:audit.claimPortCurrent,proof:null,ack:false,superseded:false};
        return true;
    }
    function wakeAfterPauseClose(row) {
        // Collector can ACK inside its drain. Run only after that stack unwinds.
        void Promise.resolve().then(()=>{
            if(pauseNoEmission===row&&!revoked&&!flight)synchronize();
        });
    }
    function finishRetirementAudit(proof, accepted){
        if(!['PRE_BEGIN_NO_EMISSION_PROVEN','POST_BEGIN_NO_FETCH_PROVEN','BEGIN_UNCOMMITTED_NO_EMISSION_PROVEN','INITIAL_ALIGNMENT_DISCARDED','REPLAY_SETTLED_DISCARDED','LIVE_SETTLED_DISCARDED'].includes(auditProofs.get(proof)?.kind))return false;
        const pending=retirementAudit;
        if(!accepted)readExit.fault();
        if(pending?.proof!==proof)return false;
        if(accepted&&(recognizeAuditProof(proof)?.state!=='FINAL_DELIVERED'||
            replayRetirementPort?.consumedPreBegin(proof)!==true))return false;
        retirementAudit=null;
        const completed=readExit.producers.AUDIT_FINALIZER.complete(pending.activity);
        const alignment=auditProofs.get(proof)?.event.alignment;
        if(accepted&&completed&&alignment?.portCurrent()&&alignment.ticket.id===nextTicket&&
           alignment.owner===originOwner&&alignment.binding===binding&&!revoked)
            cadencePredecessor=alignment;
        if(pauseNoEmission?.proof===proof){
            pauseNoEmission.ack=accepted===true&&completed;
            wakeAfterPauseClose(pauseNoEmission);
        }
        return completed;
    }
    const recognizeAuditProof = proof => {
        const record = auditProofs.get(proof);
        return record && (['PRE_BEGIN_NO_EMISSION_PROVEN','POST_BEGIN_NO_FETCH_PROVEN','BEGIN_UNCOMMITTED_NO_EMISSION_PROVEN'].includes(record.kind) ? record.event.preBegin.portCurrent() :
             ['REPLAY_SETTLED_DISCARDED','LIVE_SETTLED_DISCARDED'].includes(record.kind) ? record.event.discarded.portCurrent() :
             record.kind!=='INITIAL_ALIGNMENT_DISCARDED' || record.event.alignment.portCurrent()) ? Object.freeze({ ...record }) : null;
    };
    function beginParserAudit(ticket, authorityBinding) {
        if (!origins) return;
        try {
            const receive = provenance.onParserAudit;
            if (typeof receive === 'function') parserAudits.set(ticket,
                { authorityBinding, receive, signal: null, trace: null, parser: null, observed: false, occurrences: null });
        } catch (_) { origins.fault('PARSER_AUDIT_INCOMPLETE'); }
    }
    function pausedSequential(ticket,f,accepting=false,requirePaused=true) {
        const audit=parserAudits.get(ticket);
        return ticket?.kind==='SEQUENTIAL'&&flight===ticket&&ticket.valid&&(accepting||!ticket.accepted)&&
            !ticket.controller.signal.aborted&&!revoked&&phase!=='TERMINAL'&&audit?.claimPortCurrent?.()===true&&
            (!requirePaused||f?.paused===true)&&eligible(f)&&f.ended===false;
    }
    function canPauseSequential(ticket,f) {
        const status=parserAudits.get(ticket)?.claimStatus;
        return (status==='PENDING'||status==='NO_DEBIT')&&pausedSequential(ticket,f);
    }
    function withinReplayDeadline(ticket) {
        const at=time();
        return !ticket.deadlineExpired&&Number.isFinite(ticket.deadline)&&at!==null&&at<ticket.deadline;
    }
    function markReplayDrain(ticket, interruption) {
        if(!privateReplay||!ticket?.dispatch||!ticket.dispatch.portCurrent()||ticket.accepted||
           (!ticket.valid&&!ticket.drain)||ticket.controller.signal.aborted||!withinReplayDeadline(ticket))return false;
        ticket.drain=interruption; return true;
    }
    function createRetirementBinding(ticket,request) {
        let fetchGate='READY';
        const epochId=(privateReplay??privateLive).operationId;
        const validateSettlement=privateLive?payload=>core.validateLiveChatReadResponse(payload).ok:payload=>core.validateReplayChatReadResponse(payload,ticket.kind==='REANCHOR'?null:
            {requestContinuation:request.token,consumedContinuations:request.registry}).ok;
        const audit=parserAudits.get(ticket);
        let key=null;
        const retired=()=>flight===ticket&&parserAudits.get(ticket)===audit&&
            (privateLive?revoked&&phase==='TERMINAL'&&ticket.liveNavigation===true:
             revoked&&phase==='TERMINAL'||!ticket.valid&&(Boolean(audit?.preBeginInterruption)||pauseNoEmission?.ticket===ticket));
        const beginObligationCurrent=(operation,epoch,portCurrent)=>
            flight===ticket&&parserAudits.get(ticket)===audit&&key===operation&&epoch===epochId&&
            audit.claimPortCurrent===portCurrent;
        const uncommittedBeginCurrent=(operation,epoch,portCurrent)=>
            beginObligationCurrent(operation,epoch,portCurrent)&&audit.beginUnresolved===true&&
            retired()&&revoked&&phase==='TERMINAL'&&!audit.preBeginInterruption&&!pauseNoEmission&&
            portCurrent()&&!ticket.dispatch&&!ticket.accepted&&!audit.observed&&!audit.trace&&!audit.parser&&
            !audit.preBegin&&origins.acceptedOrigin(ticket)===null;
        ticket.holdPauseCollision=()=>fetchGate==='READY'&&pauseCollision(ticket,key,audit);
        return Object.freeze({
            cadence(operation,epoch,portCurrent){
                const previous=ticket.cadencePrevious;
                const qualified=previous&&flight===ticket&&ticket.valid&&!revoked&&key===operation&&
                    previous.operation!==operation&&epoch===previous.epoch&&portCurrent===previous.portCurrent&&
                    currentFlight(ticket,ticket.kind)&&portCurrent();
                if(!qualified)return undefined;
                const episode=replay.cadenceEpisode(ticket,previous);
                if(episode===undefined&&ticket.kind==='SEQUENTIAL'&&!previous.earlySequential)return undefined;
                return {predecessor:previous.operation,...(episode===undefined?{}:{episode})};
            },
            register(operation,epoch,portCurrent,wakeForEpisode){
                if (!audit||key!==null||flight!==ticket||revoked||epoch!==epochId||
                    typeof operation!=='string'||!operation.startsWith(epoch+':READ:')) return false;
                key=operation; audit.preBeginRegistered=true; audit.claimPortCurrent=portCurrent; ticket.wakeForEpisode=wakeForEpisode; return true;
            },
            retired,
            noteClaim(status){
                if(key!==null&&flight===ticket&&parserAudits.get(ticket)===audit){
                    audit.claimStatus=status;
                    if(status==='NO_DEBIT')ticket.pauseDuringClaim=false;
                }
            },
            pauseWait:()=>!privateLive&&canPauseSequential(ticket,facts()),
            rejectPausedReservation(){
                if(fetchGate==='READY')pauseCollision(ticket,key,audit);
                if(pausedSequential(ticket,facts()))terminal('REPLAY_PAUSED_IN_FLIGHT');
            },
            enterInvocation(operation,epoch){
                if(fetchGate!=='READY'||flight!==ticket||!ticket.valid||revoked||key!==operation||
                   epoch!==epochId||audit.claimPortCurrent?.()!==true)throw Error('READ_INVOCATION_DENIED');
                fetchGate='INVOKED';
            },
            observeBeforeFetch(){if(flight===ticket&&fetchGate==='READY'&&!revoked)synchronize();},
            excludeDispatch(operation,epoch){
                if(fetchGate!=='READY'||flight!==ticket||key!==operation||epoch!==epochId||
                   audit.claimPortCurrent?.()!==true)return false;
                const stopped=privateLive?retired():revoked&&phase==='TERMINAL'&&
                    (reason==='REPLAY_PAUSED_IN_FLIGHT'||(reason==='CURRENTNESS_INVALID'&&ticket.fetchNavigation));
                if(!stopped&&!(!ticket.valid&&(audit.preBeginInterruption||pauseNoEmission?.ticket===ticket)))return false;
                fetchGate='EXCLUDED';
                return true;
            },
            armBeginObligation(operation,epoch,portCurrent){
                if(fetchGate!=='READY'||audit.beginUnresolved||!beginObligationCurrent(operation,epoch,portCurrent))return false;
                audit.beginUnresolved=true;
                return true;
            },
            beginCommitted(operation,epoch,portCurrent){
                if(beginObligationCurrent(operation,epoch,portCurrent))audit.beginUnresolved=false;
            },
            excludeUncommittedBegin(operation,epoch,portCurrent){
                if(fetchGate!=='READY'||!uncommittedBeginCurrent(operation,epoch,portCurrent))return false;
                fetchGate='BEGIN_UNCOMMITTED_EXCLUDED';
                return true;
            },
            confirmUncommittedBegin(operation,epoch,portCurrent){
                if(fetchGate!=='BEGIN_UNCOMMITTED_EXCLUDED'||!uncommittedBeginCurrent(operation,epoch,portCurrent))return false;
                audit.preBegin=Object.freeze({ticket,owner:originOwner,binding,operation,epoch,
                    outcome:'BEGIN_UNCOMMITTED_NO_EMISSION_PROVEN',portCurrent,interruption:ticket.liveNavigation?'LIVE_NAVIGATION':null});
                audit.beginUnresolved=false;
                return true;
            },
            confirmExcludedDispatch(operation,epoch,portCurrent){
                if(fetchGate!=='EXCLUDED'||key!==operation||epoch!==epochId||!portCurrent()||
                   !retired()||audit.observed||audit.trace||audit.parser||ticket.accepted||
                   audit.preBegin||origins.acceptedOrigin(ticket)!==null)return;
                audit.preBegin=Object.freeze({ticket,owner:originOwner,binding,operation,epoch,
                    outcome:'POST_BEGIN_NO_FETCH',portCurrent,interruption:privateLive?'LIVE_NAVIGATION':audit.preBeginInterruption??null});
            },
            canReadback(operation,epoch){
                const sent=ticket.dispatch;
                return fetchGate==='INVOKED'&&flight===ticket&&key===operation&&sent?.operation===operation&&
                    sent.epoch===epoch&&sent.portCurrent()&&!ticket.controller.signal.aborted&&
                    (privateLive?retired()&&withinLiveDeadline(ticket):withinReplayDeadline(ticket));
            },
            noteDispatch(operation,epoch,portCurrent){
                if(flight===ticket&&ticket.valid&&!revoked&&key===operation&&epoch===epochId&&portCurrent())
                    ticket.dispatch=Object.freeze({operation,epoch,portCurrent});
            },
            discarding:()=>Boolean(ticket.drain||ticket.liveNavigation),
            canSettle(operation,epoch){
                if(privateLive)observeLiveNavigation();
                const sent=ticket.dispatch;
                return flight===ticket&&sent?.operation===operation&&sent.epoch===epoch&&sent.portCurrent()&&
                    !ticket.controller.signal.aborted&&(privateLive?retired()&&withinLiveDeadline(ticket):withinReplayDeadline(ticket))&&
                    (privateLive? !ticket.valid : ticket.drain? !ticket.valid : ticket.pauseDrain&&ticket.valid&&!revoked&&replay.pausedResponse(ticket,facts()));
            },
            validateSettlement,
            untilDeadline(pending){
                const signal=ticket.controller.signal;
                if(signal.aborted)return Promise.resolve('UNKNOWN_DENY');
                let cancel;
                const stopped=new Promise(resolve=>{
                    cancel=()=>resolve('UNKNOWN_DENY');
                    signal.addEventListener('abort',cancel,{once:true});
                });
                return Promise.race([pending,stopped]).finally(()=>signal.removeEventListener('abort',cancel));
            },
            confirmSettlement(operation,epoch,portCurrent,payload){
                if(privateLive){
                    if(retired()&&key===operation&&ticket.dispatch?.operation===operation&&ticket.dispatch.epoch===epoch&&
                       epoch===epochId&&ticket.dispatch.portCurrent===portCurrent&&portCurrent()&&
                       !ticket.controller.signal.aborted&&withinLiveDeadline(ticket)&&validateSettlement(payload))
                        audit.discarded=Object.freeze({ticket,owner:originOwner,binding,operation,epoch,portCurrent,reason:'LIVE_NAVIGATION'});
                    return;
                }
                if(ticket.drain&&flight===ticket&&ticket.dispatch?.operation===operation&&ticket.dispatch.epoch===epoch&&
                   key===operation&&portCurrent()&&!ticket.controller.signal.aborted&&withinReplayDeadline(ticket)&&
                   validateSettlement(payload))
                    audit.discarded=Object.freeze({ticket,owner:originOwner,binding,operation,epoch,portCurrent,reason:ticket.drain});
                if(['BOOTSTRAP','SEQUENTIAL','REANCHOR'].includes(ticket.kind)&&flight===ticket&&ticket.valid&&!revoked&&key!==null&&
                   key===operation&&epoch===privateReplay.operationId&&portCurrent()){
                    audit.settlement=Object.freeze({ticket,owner:originOwner,binding,operation,epoch,portCurrent});
                }
            },
            confirm(operation,epoch,outcome,portCurrent){
                if(!retired()||operation!==key||key===null||epoch!==epochId||
                   !['NO_DEBIT','NO_EMISSION_COMMITTED'].includes(outcome)||
                   pauseNoEmission?.ticket===ticket&&outcome!=='NO_EMISSION_COMMITTED'||audit.preBegin||
                   audit.observed||audit.trace||audit.parser||ticket.accepted||origins.acceptedOrigin(ticket)!==null) return;
                audit.preBegin=Object.freeze({ticket,owner:originOwner,binding,operation,epoch,outcome,portCurrent,interruption:privateLive?'LIVE_NAVIGATION':audit.preBeginInterruption??null});
            }
        });
    }
    function requestSignal(ticket, signal) {
        const audit = parserAudits.get(ticket);
        if (audit) audit.signal = signal;
        return signal;
    }
    function parseResponse(ticket, payload, mode, countOmittedLiveActions = false) {
        const ordinary = mode === 'live' ? core.extractChatMessagesFromResponse : core.extractReplayChatMessagesFromResponse;
        const audit = parserAudits.get(ticket);
        if (!audit) return ordinary.call(core, payload);
        const create = mode === 'live' ? core.createLiveParserTrace : core.createReplayParserTrace;
        const parse = mode === 'live' ? core.extractLiveChatMessagesWithTrace : core.extractReplayChatMessagesWithTrace;
        try {
            if (typeof create === 'function' && typeof parse === 'function') audit.trace = create.call(core, { slots: true, countOmittedLiveActions });
        } catch (_) { origins.fault('PARSER_AUDIT_INCOMPLETE'); }
        if (!audit.trace) { origins.fault('PARSER_AUDIT_INCOMPLETE'); return ordinary.call(core, payload); }
        audit.observed = true;
        // The actual parser is executed once. Its original exception escapes to
        // the unchanged Owner failure handler, never to a fallback parser.
        try { return parse.call(core, payload, audit.trace); }
        finally {
            try { audit.parser = audit.trace.snapshot(); }
            catch (_) { origins.fault('PARSER_AUDIT_INCOMPLETE'); }
        }
    }
    function finishParserAudit(ticket) {
        const audit = parserAudits.get(ticket);
        if (!audit) return;
        const activity = readExit.producers.AUDIT_FINALIZER.begin(readRoot || terminalActivity);
        if (!activity) readExit.fault();
        let deferred=false;
        try {
        parserAudits.delete(ticket);
        if (!audit.parser && audit.trace) {
            try { audit.parser = audit.trace.snapshot(); }
            catch (_) { origins.fault('PARSER_AUDIT_INCOMPLETE'); }
        }
        const origin = origins.acceptedOrigin(ticket);
        const preBegin=(privateReplay||ticket.liveNavigation)&&(revoked||pauseNoEmission?.ticket===ticket&&audit.preBegin?.operation===pauseNoEmission.key||
            audit.preBegin?.interruption===audit.preBeginInterruption)&&audit.preBegin?.portCurrent()&&
            !ticket.accepted&&!audit.observed&&!audit.trace&&!audit.parser&&origin===null ? audit.preBegin : null;
        const complete = audit.parser?.state === 'COMPLETE' && (!ticket.accepted ||
            (origin !== null && audit.occurrences?.length === audit.parser.normalizedOutputs));
        const alignment=privateReplay&&audit.alignment&&complete&&!revoked&&ticket.valid&&ticket.kind==='BOOTSTRAP'&&
            !ticket.accepted&&origin===null&&audit.occurrences===null&&audit.observed&&audit.parser.unknownTail===false&&
            audit.alignment.normalizedOutputs===audit.parser.normalizedOutputs&&audit.alignment.portCurrent()
                ?audit.alignment:null;
        if(audit.alignmentRequired&&!alignment)readExit.fault();
        const discarded=(privateReplay||ticket.liveNavigation)&&audit.discarded?.portCurrent()&&!ticket.accepted&&
            !audit.observed&&!audit.trace&&!audit.parser&&origin===null ? audit.discarded : null;
        if (!complete&&!preBegin&&!discarded) {
            origins.fault('PARSER_AUDIT_INCOMPLETE');
            if (audit.beginUnresolved||(privateReplay&&audit.preBeginRegistered)) readExit.fault();
        }
        const outcome = preBegin?(preBegin.outcome==='BEGIN_UNCOMMITTED_NO_EMISSION_PROVEN'?'BEGIN_UNCOMMITTED_NO_EMISSION_PROVEN':preBegin.outcome==='POST_BEGIN_NO_FETCH'?'POST_BEGIN_NO_FETCH_PROVEN':'PRE_BEGIN_NO_EMISSION_PROVEN'):alignment?'INITIAL_ALIGNMENT_DISCARDED':discarded?(ticket.liveNavigation?'LIVE_SETTLED_DISCARDED':'REPLAY_SETTLED_DISCARDED'):ticket.accepted ? 'ACCEPTED'
            : ['READ_INVALIDATED', 'CURRENTNESS_INVALID'].includes(reason) ? 'STALE'
            : ['CANCELLED', 'CURSOR_SPENT_HIDDEN', 'REPLAY_TIMEOUT'].includes(reason) ? 'ABORTED'
            : 'NOT_ACCEPTED';
        const event = Object.freeze({ ticket, signal: audit.signal,
            owner: originOwner, document, binding, authorityBinding: audit.authorityBinding,
            acceptedOrigin: origin, occurrences: audit.occurrences, outcome, reason: ticket.accepted ? 'NONE' : reason,
            parser: audit.parser, parserObserved: audit.observed,
            coverage: discarded?'SETTLED_WITHOUT_PARSER':preBegin?'RETIREMENT_ONLY':complete ? 'COMPLETE' : 'INCOMPLETE',
            ...(preBegin?{preBegin}:alignment?{alignment}:discarded?{discarded}:{}) });
        const proof = Object.freeze({}), receipt = { kind: preBegin||alignment||discarded?outcome:'AUDIT', state: 'PENDING', event };
        if (auditProofCount < Number.MAX_SAFE_INTEGER) auditProofCount++; else origins.fault('COUNTER_OVERFLOW');
        auditProofs.set(proof, receipt);
        if(pauseNoEmission?.ticket===ticket&&preBegin?.operation===pauseNoEmission.key&&
           preBegin.portCurrent===pauseNoEmission.portCurrent&&
           ['NO_EMISSION_COMMITTED','POST_BEGIN_NO_FETCH'].includes(preBegin.outcome))pauseNoEmission.proof=proof;
        if((preBegin||alignment||discarded)&&activity&&!retirementAudit){
            retirementAudit={proof,activity};deferred=true;
        }else if(preBegin||alignment||discarded)readExit.fault();
        try {
            const returned = observeSource(() => audit.receive(event, proof));
            if (returned !== null && ['object', 'function'].includes(typeof returned)) { readExit.fault(); receipt.state = 'UNKNOWN'; origins.fault('PARSER_AUDIT_INCOMPLETE'); }
        }
        catch (_) { receipt.state = 'FAILED'; origins.fault('PARSER_AUDIT_RECEIVER_THROWN'); }
        finally {
            if (receipt.state === 'PENDING') receipt.state = (preBegin||alignment||discarded||complete && outcome === 'ACCEPTED') &&
                origins.status().state === 'OBSERVING' && origin === origins.acceptedOrigin(ticket)
                ? 'FINAL_DELIVERED' : 'UNKNOWN';
        }
        const settled=audit.settlement;
        if(activity&&receipt.state==='FINAL_DELIVERED'&&outcome==='ACCEPTED'&&settled?.ticket===ticket&&
           settled.owner===originOwner&&settled.binding===binding&&settled.portCurrent()&&!revoked)
            cadencePredecessor=Object.freeze({...settled,earlySequential:ticket.cadenceShortened===true});
        } finally { if (activity&&!deferred) readExit.producers.AUDIT_FINALIZER.complete(activity); }
    }

    function captureOrigin(ticket, originalBinding, messages) {
        if (!origins) return null;
        try {
            const occurrences = origins.accept(ticket, originalBinding, messages);
            const audit = parserAudits.get(ticket);
            if (audit && occurrences) audit.occurrences = Object.freeze(occurrences.slice());
            return occurrences;
        }
        catch (_) { origins.fault('ORIGIN_INCOMPLETE'); return null; }
    }

    function retirePresentation() {
        if (!pendingView || !pendingScope) return;
        const old = pendingScope; pendingScope = null; pendingProductLease = null;
        pendingDelivery = true;
        try { pendingView.terminal(old); } catch { pendingFault = true; }
        finally { pendingDelivery = false; }
    }
    function publishBatch(messages, occurrences = null) {
        if (revoked || transportFence || phase === 'TERMINAL') return;
        if (!liveCommitCurrent()) return;
        if (replay && !replay.check('SEQUENTIAL_RESPONSE')) return;
        if (pendingView && !pendingScope && (!origins || messages.length > 0)) {
            try { pendingScope = pendingView.open(); } catch { pendingFault = true; }
            if (!pendingScope) pendingFault = true;
        }
        if (phase === 'TERMINAL') { retirePresentation(); return; }
        if (pendingScope && !pendingProductLease && typeof pendingView.productLease === 'function') {
            try { pendingProductLease = pendingView.productLease(pendingScope); } catch { pendingFault = true; }
        }
        if (!liveCommitCurrent()) return;
        // Opaque in-process scope only; M3b owns actual renderer ingestion.
        if (origins) {
            let handle = null;
            try {
                if (origins.isDelivering()) origins.fault('REENTRANT_DELIVERY');
                else if (messages.length > 0 && !origins.isExhausted()) handle = origins.associate(messages, occurrences, pendingView?.lease(pendingScope), pendingView?.resolveLease);
            }
            catch (_) { origins.fault('ASSOCIATION_UNKNOWN'); }
            if (replay && !replay.check('SEQUENTIAL_RESPONSE')) return;
            if (!liveCommitCurrent()) return;
            origins.deliver(() => {
                if (!liveCommitCurrent()) return;
                sourceCallback(() => onBatch(messages, pendingScope, handle, pendingProductLease));
            });
        } else {
            if (replay && !replay.check('SEQUENTIAL_RESPONSE')) return;
            if (pendingScopePort) sourceCallback(() => onBatch(messages, pendingScope, null, pendingProductLease));
            else sourceCallback(() => onBatch(messages));
        }
        liveCommitCurrent();
    }

    function clearTimer(kind) {
        const timer = kind === 'deadline' ? deadlineTimer : readTimer;
        if (kind === 'deadline') deadlineTimer = null; else readTimer = null;
        if (timer !== null) { try { timers.clearTimeout(timer); } catch { /* Never grants work. */ } }
    }
    function markLiveNavigation(ticket){
        if(!privateLive||!ticket||ticket.accepted||!parserAudits.get(ticket)?.preBeginRegistered||
           ticket.liveNavigation||!privateLive.navigationChanged())return false;
        ticket.liveNavigation=true;
        if(ticket.dispatch?.portCurrent()&&!ticket.controller.signal.aborted){
            let at;
            try{at=clock.now();}catch{}
            if(Number.isFinite(at)&&Number.isFinite(at+15000)&&(lastNow===null||at>=lastNow)){
                lastNow=at;
                ticket.liveDeadline=at+15000;
                try{ticket.liveDrainTimer=timers.setTimeout(()=>{
                    if(flight===ticket&&ticket.liveNavigation){
                        ticket.liveDeadline=undefined;
                        ticket.controller.abort();
                    }
                },15000);}catch{ticket.liveDeadline=undefined;}
            }
        }
        return true;
    }
    function observeLiveNavigation(){
        if(!revoked&&markLiveNavigation(flight))terminal('LIVE_NAVIGATION_RETIREMENT');
    }
    function withinLiveDeadline(ticket){
        const at=time();
        return Number.isFinite(ticket.liveDeadline)&&at!==null&&at<ticket.liveDeadline;
    }
    function terminal(code) {
        if (phase === 'TERMINAL') return false;
        if(privateReplay){try{dReport?.('D16_RETIREMENT_CALLER','PASS','OWNER_TERMINAL');}catch{}}
        const h1Owner=privateReplay?.h1??privateLive?.h1;
        if(h1Owner){
            const h1Reason=["CURRENTNESS_INVALID","CANCELLED","READ_INVALIDATED","REPLAY_TIMEOUT","REPLAY_NAVIGATION_DRAIN","REPLAY_PAUSED_IN_FLIGHT","REPLAY_READ_FAILED","REPLAY_POLICY_DENIED","REPLAY_ASSOCIATION_INVALID","REPLAY_TRANSITION_INVALID","REPLAY_ALIGNMENT_INVALID","REPLAY_ALIGNMENT_HOLD","REPLAY_FOREGROUND_INVALID","REPLAY_FOREGROUND_SEEK","REPLAY_SEEK_BEFORE_ADMISSION","REPLAY_TEMPORAL_INVALID","REPLAY_MEDIA_INVALID","REPLAY_AUTHORITY_INVALID","REPLAY_GRANT_INVALID","REPLAY_RESPONSE_INVALID","REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE","REPLAY_COVERAGE_RESPONSE_INVALID","REPLAY_NO_FRESH_CHAIN","REPLAY_CADENCE_INVALID","REPLAY_PAUSE_CLOSURE_INVALID","HTTP_ERROR","CLOCK_INVALID","TIMER_FAILED","INVALID_REQUEST","INVALID_RESPONSE","READ_FAILED","DEADLINE_EXPIRED","BOOTSTRAP_INVALID","DELIVERY_LOST","CURSOR_UNAVAILABLE","CURSOR_SPENT_HIDDEN","MEDIA_UNAVAILABLE","CURSOR_REPEATED"].includes(code)?code:"OWNER_TERMINAL_UNKNOWN";
            h1Owner('FIRST_FAILURE',h1Reason);
            h1Owner('OWNER_TERMINAL',h1Reason);
        }
        if(['CURRENTNESS_INVALID','CANCELLED','READ_INVALIDATED'].includes(code))markLiveNavigation(flight);
        revoked = true;
        pauseNoEmission=null;cadencePredecessor=null;
        notifyParentRevocation();
        const activity = readExit.producers.SOURCE_CALLBACK.begin(readRoot || terminalActivity);
        const previousTerminal = terminalActivity; terminalActivity = activity;
        readExit.seal();
        terminalizing = true;
        try {
        phase = 'TERMINAL'; reason = code;
        if(sourceProfile==='D_DEV' && ['INVALID_RESPONSE','CURSOR_REPEATED','READ_INVALIDATED'].includes(code))
            dReport?.('RESPONSE_ACCEPT','DENIED_POLICY',code);
        if(sourceProfile==='D_DEV' && ['CURRENTNESS_INVALID','DEADLINE_EXPIRED','MEDIA_UNAVAILABLE','CURSOR_SPENT_HIDDEN','CURSOR_UNAVAILABLE','INVALID_REQUEST'].includes(code))
            dReport?.('OWNER_ADMISSION','DENIED_POLICY',code);
        if(sourceProfile==='D_DEV' && ['CLOCK_INVALID','TIMER_FAILED'].includes(code))
            dReport?.('OWNER_ADMISSION','ERROR_UNEXPECTED',code);
        if(dReadyWaiter){const w=dReadyWaiter;dReadyWaiter=null;w.resolve(false);}
        if (bootstrap !== 'ACCEPTED') bootstrap = 'FAILED';
        if (permit !== 'CONSUMED') permit = 'INVALID';
        if (cursor) { cursor.state = 'INVALID'; cursor.value = null; }
        bootstrapChannel = null;
        context = null; spent.clear();
        notifyRevocation();
        clearTimer('deadline'); clearTimer('read');
        if (replay) replay.stop();
        retirePresentation();
        if (flight) {
            flight.valid=false;
            if(code!=='REPLAY_NAVIGATION_DRAIN')flight.drain=null;
            if(!flight.drain&&!Number.isFinite(flight.liveDeadline))try { flight.controller.abort(); } catch { /* Remains invalid. */ }
        }
        if (flight && !privateReplay && !flight.liveNavigation) finishParserAudit(flight);
        terminalFinalized = true;
        if (diagnostic) {
            if (code === 'DEADLINE_EXPIRED') diagnostic.record('O_BOOTSTRAP_DEADLINE');
            else if (code === 'CURRENTNESS_INVALID') diagnostic.record('O_CURRENTNESS_DENIED');
            else if (code === 'REPLAY_POLICY_DENIED') diagnostic.record('O_POLICY_DENIED');
            diagnostic.complete();
        }
        return true;
        } finally {
            terminalizing = false; terminalActivity = previousTerminal;
            if (activity) readExit.producers.SOURCE_CALLBACK.complete(activity);
        }
    }
    function time() {
        let value;
        try { value = clock.now(); } catch { terminal('CLOCK_INVALID'); return null; }
        if (!Number.isFinite(value) || (lastNow !== null && value < lastNow)) { terminal('CLOCK_INVALID'); return null; }
        lastNow = value;
        return value;
    }
    let gapSuspended=false,gapSeen=false,gapInvalidated=false;
    function canResumeGap(){
        return !revoked&&phase!=='TERMINAL'&&bootstrap==='ACCEPTED'&&!flight&&!pendingDelivery&&
            !observingSource&&cursor?.state==='UNUSED'&&!spent.has(cursor.value);
    }
    function facts(resumeGap = false) {
        if (revoked || transportFence) return null;
        observeLiveNavigation();
        if(revoked)return null;
        if(privateReplay?.navigationChanged()&&flight){
            if(markReplayDrain(flight,'NAVIGATION')){
                terminal('REPLAY_NAVIGATION_DRAIN');return null;
            }
            flight.fetchNavigation=true;
        }
        if(sourceProfile==='D_DEV'&&!privateReplay&&dObservation){
            const observation=gapInvalidated?'INVALID':dObservation();
            if(observation==='GAP'||gapSeen&&observation!=='INVALID'){
                if(!canResumeGap()){
                    dReport?.('SOURCE_READY','DENIED_POLICY','CURSOR_UNAVAILABLE_AFTER_GAP');
                    terminal('CURRENTNESS_INVALID');
                    return null;
                }
                if(!gapSuspended){
                    gapSuspended=true;
                    clearTimer('read');
                    phase='PAUSED';
                    dReport?.('SOURCE_READY','WAIT_EXPECTED','OBSERVATION_SUSPENDED');
                }
                if(observation==='GAP')return null;
            }
            if(observation==='INVALID'){
                if(gapSuspended)dReport?.('SOURCE_READY','DENIED_POLICY','OBSERVATION_TERMINATED');
                terminal('CURRENTNESS_INVALID');
                return null;
            }
            if(gapSuspended&&(observation!=='READY'||!resumeGap))return null;
        }
        let f;
        let factsFailure = 'READ_FACTS_OTHER_THROW';
        try { f = privateReplay ? readFacts(reason => { factsFailure = reason; }) : readFacts(); } catch {
            if(privateReplay?.h1){privateReplay.h1('FIRST_FAILURE','READ_FACTS_THROW');privateReplay.h1('OWNER_FACTS',factsFailure);}
            terminal('CURRENTNESS_INVALID'); return null;
        }
        if (revoked || phase === 'TERMINAL') return null;
        if (!f || !Object.keys(binding).every(k => f[k] === binding[k]) || f.owned !== true || (!privateReplay && f.capability !== true) ||
            !associationCurrent(f) ||
            f.clockCurrent !== true || !['visible', 'ready', 'adActive', 'seeking'].every(k => typeof f[k] === 'boolean')) {
            if(privateReplay?.h1){privateReplay.h1('FIRST_FAILURE','OWNER_FACTS_INVALID');privateReplay.h1('OWNER_FACTS','OWNER_FACTS_INVALID');}
            terminal('CURRENTNESS_INVALID'); return null;
        }
        if(gapSuspended){
            if(!eligible(f))return null;
            if(!canResumeGap()){terminal('CURRENTNESS_INVALID');return null;}
            gapSuspended=false;
            gapSeen=false;
            dReport?.('SOURCE_READY','PASS','OBSERVATION_RESUMED');
        }
        return f;
    }
    function associationCurrent(f) {
        if (sourceProfile==='D_DEV'&&binding.mode==='replay') return privateReplay?.validate(f,originOwner)===true;
        if (!nativeFacts) return true;
        if (binding.mode === 'live') return f?.parentTargetEvidence?.state === 'KNOWN' &&
            f.parentTargetEvidence.basis === 'ORIGINAL_TOP_ROUTE_MATCH' &&
            (f.childAssociationEvidence?.state === 'V_MATCH' ||
                (liveAssociationPolicy === 'ACCEPTED_LIVE_ZERO_V' &&
                    f.childAssociationEvidence?.state === 'LIVE_ZERO_V_STRUCTURAL_UNVERIFIED' &&
                    f.childAssociationEvidence.childTargetIdentity === 'UNVERIFIED'));
        return f?.parentTargetEvidence?.state === 'KNOWN' &&
            f.parentTargetEvidence.basis === 'ORIGINAL_TOP_ROUTE_MATCH' &&
            (f.childAssociationEvidence?.state === 'V_MATCH' ||
                (replayAssociationPolicy === 'ACCEPTED_Z' && f.childAssociationEvidence?.state === 'Z_STRUCTURAL_UNVERIFIED' &&
                    f.childAssociationEvidence.childTargetIdentity === 'UNVERIFIED'));
    }
    const eligible = f => f && f.visible && f.ready && !f.adActive && !f.seeking;
    function liveCommitCurrent() {
        if (revoked || phase === 'TERMINAL') return false;
        if (binding.mode !== 'live') return true;
        const f = facts();
        if (!f) return false;
        if (!f.visible && f.ready && !f.adActive && !f.seeking && cursor?.state === 'UNUSED') {
            clearTimer('read'); phase = 'HIDDEN'; return false;
        }
        if (!eligible(f)) { if(sourceProfile==='D_DEV'&&f&&(f.adActive||!f.ready)){clearTimer('read');phase='PAUSED';return false;} terminal('READ_INVALIDATED'); return false; }
        return !revoked && phase !== 'TERMINAL';
    }
    function isProductPresentationCurrent(value) {
        if (revoked || (!nativeFacts && sourceProfile!=='D_DEV') || phase === 'TERMINAL' || bootstrap !== 'ACCEPTED' || checkingPresentation ||
            !pendingScope || !pendingView || typeof pendingView.resolveProductLease !== 'function') return false;
        checkingPresentation = true;
        try {
            const association = pendingView.resolveProductLease(value);
            if (!association || association.document !== document || association.scope !== pendingScope) return false;
            const f = facts();
            return !revoked && phase !== 'TERMINAL' && eligible(f) && (!privateReplay || f.paused===false&&!pauseNoEmission) && association.scope === pendingScope &&
                pendingView.resolveProductLease(value) === association && (!replay || replay.projectionCurrent(f));
        } catch (_) { return false; }
        finally { checkingPresentation = false; }
    }
    function admissionWindow() {
        if (revoked || phase === 'TERMINAL' || bootstrap !== 'PENDING' || permit !== 'CONSUMED') return false;
        const f = facts(), originalNow = replay ? null : time();
        if (!eligible(f)) { terminal('CURRENTNESS_INVALID'); return false; }
        if (replay && !replay.check('BOOTSTRAP')) return false;
        const now = replay ? time() : originalNow;
        if (now === null || t0 === null || now - t0 < 0 || now - t0 >= 5000) {
            terminal('DEADLINE_EXPIRED'); return false;
        }
        return !revoked && phase !== 'TERMINAL' && bootstrap === 'PENDING' && permit === 'CONSUMED';
    }
    function deadline() {
        deadlineTimer = null;
        if (!admissionWindow()) return;
        try { deadlineTimer = timers.setTimeout(deadline, 5000 - (lastNow - t0)); }
        catch { terminal('TIMER_FAILED'); }
    }
    function armRead() {
        if (revoked || phase === 'TERMINAL' || readTimer !== null || flight) return;
        if (replay) { replay.arm(); return; }
        const now = time();
        if (now === null || !cursor || cursor.state !== 'UNUSED') { terminal('CURSOR_UNAVAILABLE'); return; }
        try { readTimer = timers.setTimeout(read, Math.max(0, cursor.notBefore - now)); }
        catch { terminal('TIMER_FAILED'); }
    }
    function synchronize() {
        if (revoked || transportFence) return false;
        if (observingSource) { origins.fault('REENTRANT_OBSERVATION'); return false; }
        if (phase === 'TERMINAL') return false;
        const f = facts(true);
        if (!f) return false;
        if (bootstrap !== 'ACCEPTED') {
            if (permit === 'CONSUMED' && !eligible(f)) terminal('CURRENTNESS_INVALID');
            return false;
        }
        if(sourceProfile==='D_DEV'&&dReadyWaiter){if(!f.adActive&&f.ready){const w=dReadyWaiter;dReadyWaiter=null;phase='READING';w.resolve(true);}return false;}
        if (replay) return replay.sync(f);
        if(sourceProfile==='D_DEV'&&(f.adActive||!f.ready||liveReadReplaced&&f.paused)){clearTimer('read');phase='PAUSED';return false;}
        if (f.adActive || f.seeking || !f.ready) { terminal('MEDIA_UNAVAILABLE'); return false; }
        if (!f.visible) {
            clearTimer('read');
            if ((flight && !flight.accepted) || !cursor || cursor.state !== 'UNUSED') terminal('CURSOR_SPENT_HIDDEN');
            else phase = 'HIDDEN';
            return false;
        }
        if (flight) return false;
        if (!cursor || cursor.state !== 'UNUSED' || spent.has(cursor.value)) { terminal('CURSOR_UNAVAILABLE'); return false; }
        phase = 'READY'; armRead(); return phase !== 'TERMINAL';
    }
    async function read() {
        if (revoked || transportFence || !readExit.open()) return;
        const root = readExit.producers.READ_ROOT.begin();
        if (!root) readExit.fault();
        const previousRoot = readRoot; readRoot = root;
        try {
        readTimer = null;
        if (replay) { await replay.read(); return; }
        if (!synchronize() || flight || phase === 'TERMINAL') return;
        // synchronize may have armed a timer; this opportunity owns the read.
        clearTimer('read');
        const now = time();
        if (now === null) return;
        if (phase === 'TERMINAL' || flight || !cursor || cursor.state !== 'UNUSED' || spent.has(cursor.value)) return;
        if (now < cursor.notBefore) { armRead(); return; }
        const current = cursor;
        // Consume before constructing a controller/body or attempting transport.
        current.state = 'CONSUMED'; spent.add(current.value);
        const ticket = { id: ++nextTicket, valid: true, accepted: false, controller: null };
        flight = ticket; phase = 'READING'; attempts++;
        beginParserAudit(ticket, binding);
        try {
            ticket.controller = new Controller();
            const body = core.buildLiveChatReadRequest(context, current.value);
            if (!body) { terminal('INVALID_REQUEST'); return; }
            const encoded = sourceProfile==='D_DEV' ? body : JSON.stringify(body);
            const request = {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: encoded, credentials: 'omit', signal: requestSignal(ticket, ticket.controller.signal),
                ...(privateLive?{retirement:createRetirementBinding(ticket,null)}:{})
            };
            if (!currentFlight(ticket)) return;
            if(sourceProfile==='D_DEV'&&!await waitDReady(ticket))return;
            const response = await transport('/youtubei/v1/live_chat/get_live_chat?prettyPrint=false', request);
            if(sourceProfile==='D_DEV'&&!await waitDReady(ticket)){const discarded=readExit.producers.BODY_PARSE.begin(root);try{await response.json();}finally{if(discarded)readExit.producers.BODY_PARSE.complete(discarded);}return;}
            if (!currentFlight(ticket)) return;
            if (!core.isSuccessfulHttpStatus(response.status)) { terminal('HTTP_ERROR'); return; }
            const bodyActivity = readExit.producers.BODY_PARSE.begin(readRoot);
            if (!bodyActivity) readExit.fault();
            try {
            const payload = await response.json();
            if(sourceProfile==='D_DEV'&&!await waitDReady(ticket))return;
            if (!currentFlight(ticket)) return;
            const validation = core.validateLiveChatReadResponse(payload);
            if (!validation.ok) { terminal('INVALID_RESPONSE'); return; }
            const messageKeys = ['id', 'authorName', 'message', 'timestampUsec', 'authorPhoto', 'authorBadges',
                'badges', 'messageType', 'authorRole', 'messageRuns', 'authorExternalChannelId',
                'purchaseAmountText', 'sticker', 'colors', 'replayOffsetMsec'];
            const messages = parseResponse(ticket, payload, 'live', sourceProfile === 'D_DEV')
                .map(message => Object.fromEntries(messageKeys.map(key => [key, message[key]])));
            const next = validation.continuationInfo.continuation;
            // Final actual media/currentness check after parsing, before commit.
            if (!currentFlight(ticket)) return;
            const acceptedAt = time();
            if (acceptedAt === null || phase === 'TERMINAL') return;
            if (!currentFlight(ticket)) return;
            if (spent.has(next)) { terminal('CURSOR_REPEATED'); return; }
            const notBefore = acceptedAt + validation.effectiveDelayMs;
            if (!Number.isFinite(notBefore) || notBefore <= acceptedAt) { terminal('CLOCK_INVALID'); return; }
            cursor = { state: 'UNUSED', value: next, notBefore };
            ticket.accepted = true;
            accepted++;
            if(sourceProfile==='D_DEV')dReport?.('RESPONSE_ACCEPT','PASS');
            const occurrences = captureOrigin(ticket, binding, messages);
            if (!liveCommitCurrent()) return;
            origins?.liveHandoff(occurrences);
            if (!liveCommitCurrent()) return;
            publishBatch(messages, occurrences); // Private future Presentation port; never raw cursor/context.
            } finally { if (bodyActivity) readExit.producers.BODY_PARSE.complete(bodyActivity); }
        } catch (error) { if(sourceProfile==='D_DEV'&&error?.localBodySettled===false)readExit.fault(); if (phase !== 'TERMINAL') terminal('READ_FAILED'); }
        finally {
            // Abort does not release flight ownership early; late finally cannot
            // unlock another ticket. This owner never starts an overlapping read.
            if(ticket.liveDrainTimer!==undefined)try{timers.clearTimeout(ticket.liveDrainTimer);}catch{}
            if (flight === ticket) flight = null;
            if (phase !== 'TERMINAL') synchronize();
            finishParserAudit(ticket);
        }
        } finally {
            readRoot = previousRoot;
            // Callback-free tail after the entire original finally/audit path.
            if (root) readExit.producers.READ_ROOT.complete(root);
            if(pauseNoEmission&&!flight)wakeAfterPauseClose(pauseNoEmission);
        }
    }
    function currentFlight(ticket, path) {
        if (revoked || phase === 'TERMINAL' || flight !== ticket || !ticket.valid || ticket.controller.signal.aborted) return false;
        if (!core.canScheduleNextRead({ generation: ticket.id, currentGeneration: nextTicket,
            revision: binding.revision, currentRevision: binding.revision,
            aborted: ticket.controller.signal.aborted, validationOk: true })) return false;
        const f = facts();
        if (replay && (nativeFacts || privateReplay) && f && !replay.observe(f)) return false;
        if (!eligible(f)) { terminal('READ_INVALIDATED'); return false; }
        if (replay && !replay.check(path || ticket.kind + '_RESPONSE')) return false;
        if (replay && !replay.current(f) && (path||!privateReplay||!replay.pausedResponse(ticket,f))) { terminal('READ_INVALIDATED'); return false; }
        return !revoked && phase !== 'TERMINAL';
    }
    function openBootstrap(channel) {
        if (revoked || phase === 'TERMINAL' || bootstrap !== 'CREATED' || !channel || typeof channel !== 'object') return null;
        const f = facts();
        if (!eligible(f)) {
            // Only existing local results: no repeated facts/media/clock evaluation.
            const detail = f === null && phase === 'TERMINAL' ? 'O_PREPERMIT_V1_FACTS_TERMINAL' :
                f !== null && phase !== 'TERMINAL' ? 'O_PREPERMIT_V1_MEDIA_INELIGIBLE' : 'O_PREPERMIT_V1_UNCLASSIFIED';
            diagnostic?.record('O_PREPERMIT_WAIT');
            try { diagnostic?.record(detail); } catch (_) { /* Diagnostic failure grants no Product work. */ }
            return null;
        } // Pre-permit WAIT; no election/clock consumed.
        if (replay && !replay.check('BOOTSTRAP')) return null;
        if (revoked || phase === 'TERMINAL' || bootstrap !== 'CREATED') return null;
        bootstrapChannel = channel; bootstrap = 'RESERVED';
        diagnostic?.block(); diagnostic?.record('O_BOOTSTRAP_RESERVED');
        const original = channel;
        let modeTaken = false, takingMode = false;
        return Object.freeze({ operationId,
            takeModeCorroboration() {
                if (revoked || modeTaken || takingMode || (!nativeFacts && sourceProfile!=='D_DEV') || bootstrapChannel !== original ||
                    permit !== 'CONSUMED' || bootstrap !== 'PENDING') return null;
                // Lock before currentness callbacks; spend only after the
                // original admission checks. Native retains the held child.
                takingMode = true;
                try {
                    if (!admissionWindow() || phase === 'TERMINAL' || bootstrapChannel !== original ||
                        bootstrap !== 'PENDING') return null;
                    modeTaken = true;
                    return binding.mode;
                } finally { takingMode = false; }
            },
            consumePermit(request) {
                if (revoked || phase === 'TERMINAL' || bootstrapChannel !== original || bootstrap !== 'RESERVED' ||
                    permit !== 'UNUSED') return null;
                if (!request || request.operationId !== operationId ||
                    !request.route || !['tabId', 'frameId', 'documentId'].every(k => request.route[k] === route[k])) return null;
                if (!eligible(facts())) { terminal('CURRENTNESS_INVALID'); return false; }
                if (replay && !replay.check('BOOTSTRAP')) return false;
                const now = time(); if (now === null) return false;
                if (revoked || phase === 'TERMINAL' || bootstrap !== 'RESERVED' || permit !== 'UNUSED' || bootstrapChannel !== original) return null;
                // One atomic owner transition, before returning the private grant.
                permit = 'CONSUMED'; t0 = now; bootstrap = 'PENDING';
                diagnostic?.record('O_PERMIT_CONSUMED');
                try { deadlineTimer = timers.setTimeout(deadline, 5000); }
                catch { terminal('TIMER_FAILED'); return false; }
                return phase !== 'TERMINAL';
            },
            receive(raw) {
                if (bootstrapChannel !== original || !admissionWindow()) return false;
                const checked = validateEnvelope(raw);
                let rejection = 1;
                if (!checked.valid || (rejection = 2, checked.value.operationId !== operationId) ||
                    (rejection = 3, !['tabId', 'frameId', 'documentId'].every(k => checked.value.route[k] === route[k])) ||
                    (rejection = 4, checked.value.result.status !== 'OK') || (rejection = 5, checked.value.result.mode !== binding.mode) ||
                    (rejection = 6, checked.value.result.targetId !== binding.targetId)) {
                    if (rejection === 4) diagnostic?.record('O_BOOTSTRAP_V2_RESULT_ERROR', checked.value.result.stage, checked.value.result.code);
                    else diagnostic?.record(rejection === 1 ? 'O_BOOTSTRAP_V2_SCHEMA_INVALID' : rejection === 2 ?
                        'O_BOOTSTRAP_V2_OPERATION_MISMATCH' : rejection === 3 ? 'O_BOOTSTRAP_V2_ROUTE_MISMATCH' :
                        rejection === 5 ?
                        'O_BOOTSTRAP_V2_MODE_MISMATCH' : 'O_BOOTSTRAP_V2_TARGET_MISMATCH');
                    terminal('BOOTSTRAP_INVALID'); return false;
                }
                const result = checked.value.result;
                if (!admissionWindow()) return false;
                // No yield/callback between final elapsed/currentness check and commit.
                bootstrap = 'ACCEPTED'; phase = 'READY'; context = result.context;
                if (replay) replay.admit(result.continuation);
                else cursor = { state: 'UNUSED', value: result.continuation, notBefore: lastNow };
                clearTimer('deadline'); if (phase !== 'TERMINAL') armRead();
                return phase !== 'TERMINAL';
            },
            lost() { if (bootstrapChannel === original && bootstrap !== 'ACCEPTED') terminal('DELIVERY_LOST'); }
        });
    }
    if (terminalNotice !== null) {
        // Closed private composition only. Capture methods once, and enroll
        // before Scope/provenance callbacks can retire the constructing Bridge.
        try {
            const bind = terminalNotice.bind, revoke = terminalNotice.revoke;
            if (typeof bind !== 'function' || typeof revoke !== 'function' ||
                bind.call(terminalNotice, originOwner, document, route) !== true) throw Error('TERMINAL_LINK_INVALID');
            terminalNotifier = () => revoke.call(terminalNotice, originOwner);
        } catch {
            readExit.fault(); terminal('CURRENTNESS_INVALID'); return null;
        }
    }
    if (binding.mode === 'replay') replay = createReplayCore();
    if (pendingScopePort) {
        try {
            const connected = pendingScopePort.connect(binding, route);
            if (!connected || !['open', 'terminal', 'status'].every(key => typeof connected[key] === 'function')) pendingFault = true;
            else { pendingView = connected; if (!origins) {
                pendingScope = pendingView.open();
                if (pendingScope && typeof pendingView.productLease === 'function')
                    pendingProductLease = pendingView.productLease(pendingScope);
            } }
            if (!origins && !pendingScope) pendingFault = true;
        } catch { pendingFault = true; }
    }
    if (origins) {
        try { provenance.connect(Object.freeze({
            recognizeBatch: origins.recognizeBatch, recognizeOccurrence: origins.lookup, claimBatch: origins.claimBatch,
            recognizeAuditProof, isProofDelivering: () => observingSource,
            isProvenanceDelivering: () => origins.isDelivering(),
            recognizeTemporalTransitionProof: origins.recognizeTransitionProof,
            proofCoverage: () => Object.freeze({ audit: auditProofCount, ...origins.proofCoverage() }),
            localReadActivities,
            fenceClosedReplayTransport,
            transportFenced,
            retireLiveFencedPresentation(token) {
                if (!privateLive || !transportFenced(token)) return;
                retirePresentation();
            },
            abandonLiveFence() {
                if (privateLive && transportFence) terminal('CURRENTNESS_INVALID');
            },
            resumeFencedTransport(token) {
                if (!transportFenced(token) || (privateLive ? !canFenceLiveTransport() : !replay.canFenceTransport())) return false;
                if (privateLive) liveReadReplaced = true;
                transportFence = null;
                return true;
            },
            localReadExit: readExit.consumer,
            readLifetime: () => Object.freeze({ owner: originOwner, document, binding, phase,
                inFlight: flight !== null || retirementAudit!==null, delivering: observingSource || origins.isDelivering(),
                readTimerPending: readTimer !== null, deadlinePending: deadlineTimer !== null,
                bootstrapPending: bootstrapChannel !== null, pendingFault, pendingDelivery, terminalizing, terminalFinalized }),
            ...(privateReplay||privateLive?{
                abortDisconnectedRead(){
                    if(flight?.dispatch)flight.controller.abort();
                }
            }:{}),
            enableRetirement(){
                const port=origins.enableRetirement();
                if(privateReplay||privateLive)replayRetirementPort=port;
                return port;
            },
            ...(privateReplay||privateLive?{finishRetirementAudit}:{}),
            ...(privateLive?{observeLiveNavigation}:{}),
            observationStatus: origins.status, onFault: origins.fault,
            isCurrent(identity) {
                if (gapSuspended || gapSeen || revoked || phase === 'TERMINAL' || !identity || identity.document !== document ||
                    !pendingView?.resolveLease(identity.lease)) return false;
                try {
                    const f = readFacts();
                    if (revoked || phase === 'TERMINAL' || !f) return false;
                    return Object.keys(binding).every(key => f[key] === binding[key]) &&
                        f.owned === true && (privateReplay ? eligible(f)&&!f.paused&&!f.ended&&!pauseNoEmission : f.capability === true) &&
                        f.clockCurrent === true && associationCurrent(f) &&
                        (!replay || replay.projectionCurrent(f));
                } catch (_) { return false; }
            }
        })); } catch (_) { origins.fault('COMPOSITION_FAILED'); }
    }
    // Private capability only. No public message parser or page-visible export.
    return Object.freeze({ openBootstrap, synchronize, isProductPresentationCurrent,
        ...(sourceProfile==='D_DEV' ? {noteDObservation(value){
            if(revoked||phase==='TERMINAL')return;
            if(value==='GAP')gapSeen=true;
            else if(value==='INVALID'&&(gapSeen||gapSuspended))gapInvalidated=true;
        }, allowDRead:()=>!revoked&&!transportFence&&phase!=='TERMINAL'&&!gapSuspended&&!gapSeen&&!gapInvalidated,
            allowDScheduler:()=>!transportFence&&!pauseNoEmission&&!gapSeen&&!gapSuspended&&!gapInvalidated&&dObservation?.()==='READY'&&!revoked&&phase!=='TERMINAL'} : {}), localReadExit: readExit.consumer, cancel: () => {
        revoked = true;
        notifyParentRevocation();
        if (observingSource) { notifyRevocation(); origins.fault('REENTRANT_OBSERVATION'); return false; }
        return terminal('CANCELLED');
    },
        status: () => Object.freeze({ phase, bootstrap, permit, cursor: cursor?.state || 'MISSING',
            inFlight: flight !== null, attempts, accepted, reason, ...(replay ? replay.status() : {}),
            ...(pendingScopePort ? { pendingScopeFault: pendingFault, pendingScopes: pendingView?.status() || null } : {}) }) });

    function createReplayCore() {
        const b = Object.freeze({ lifecycleId: binding.lifecycle, revision: binding.revision,
            targetId: binding.targetId, generation: binding.generation });
        const policyContext = control.createOwnerPolicyContext({ owner: originOwner, binding: b,
            validate(path, stage) {
                if (revoked || phase === 'TERMINAL') return false;
                const f = facts();
                return phase !== 'TERMINAL' && bootstrap === 'ACCEPTED' && f !== null &&
                    (stage === 'INSPECT' || eligible(f)) &&
                    (!['AUTHORIZE', 'CLAIM', 'CONSUME'].includes(stage) || !f.paused&&!pauseNoEmission) &&
                    associationCurrent(f) && capability(path, f);
            } });
        if (!policyContext) throw new Error('POLICY_CONTEXT_UNAVAILABLE');
        let state = control.createReplayState('STOPPED'), registry = control.createConsumedAuthorityRegistry(policyContext);
        let authority = null, seekAuthority = null, grant = null, kind = 'BOOTSTRAP', due = 0;
        let pendingOrigins = [], replaySeekEvidence = false, seekAuthorityToken = null;
        let pending = [], start = null, initialTarget = null, alignmentUsed = false, paused = false, deferred = false;
        let wake = null, suppression = 'CLEAR', runway = 'UNKNOWN', episode = false, budget = 0, early = false, resumeRead = false;
        let dropped = 0, bridged = 0, consumedCount = 0;
        let recovery = null, lastReanchor = 'NONE', seekObserved = false, seekEpoch = 0;
        let suspensionCandidate = null;
        let foregroundActive = false, foregroundResult = 'NOT_ATTEMPTED', lastRate = null;
        let coverageEpisode = core.transitionReplayCoverageHoleEpisode(null, 'INVALIDATED');
        let replaced = 0;
        let episodeSerial=0, recoveredRunway=null;
        function invalidate(value) { if (value) control.invalidateAuthority(value); }
        function event(name, input = {}) {
            const step = control.reduceReplayControlState(state, name, input);
            if (step.failure === 'FORBIDDEN_EVENT') { terminal('REPLAY_TRANSITION_INVALID'); return false; }
            state = step.nextState;
            if(privateReplay&&flight&&!flight.valid&&!flight.accepted&&!revoked&&
               step.pendingAction==='CLEAR'&&state.phase!=='STOPPED'&&
               ['SEEK_STARTED','AD_ENTER','HIDDEN_ENTER'].includes(name)&&associationCurrent(facts())){
                const audit=parserAudits.get(flight);
                if(audit?.preBeginRegistered&&!audit.preBeginInterruption) audit.preBeginInterruption=name;
            }
            return true;
        }
        function make(type, token) {
            return control.createReplayAuthority({ kind: type, opaqueToken: token, binding: b,
                policyContext,
                provenance: type === 'BOOTSTRAP' ? 'ADAPTER_BOOTSTRAP' : type === 'REANCHOR' ? 'ADAPTER_REANCHOR' : 'SEQUENTIAL_RESPONSE' }).authority;
        }
        function available(value, type) {
            return control.inspectAuthorityRequestEligibility({ authority: value, expectedKind: type,
                currentBinding: b, consumedRegistry: registry }).ok;
        }
        function capability(path, f) {
            if (!f || !associationCurrent(f)) return false;
            if (privateReplay) {
                const timing = Number.isFinite(f.duration) && f.duration > 0 &&
                    core.validatePlayerSeekOffset(f.currentTime,f.duration)!==null &&
                    Number.isFinite(f.playbackRate) && f.playbackRate>0 && typeof f.ended==='boolean';
                const snapshot = control.createCapabilitySnapshot({binding:b,evidenceEpoch:b.revision,capabilities:{
                    bootstrapRead: typeof core.buildLiveChatReadRequest==='function'?'SUPPORTED':'UNKNOWN',
                    sequentialRead: typeof core.classifySequentialContinuationProgress==='function' &&
                        typeof core.extractReplayContinuationInfo==='function'?'SUPPORTED':'UNKNOWN',
                    reanchorRead: timing && replaySeekEvidence?'SUPPORTED':'UNKNOWN',
                    targetIdentity: f.targetId===binding.targetId?'SUPPORTED':'UNKNOWN',
                    mainContentOwnership: f.owned===true?'SUPPORTED':'UNKNOWN',
                    playerTiming: timing?'SUPPORTED':'UNKNOWN',
                    replayMessages: typeof core.validateReplayChatReadResponse==='function' &&
                        typeof core.extractReplayChatMessagesFromResponse==='function'?'SUPPORTED':'UNKNOWN'
                }}).snapshot;
                return control.canUseCapabilityPath(path,snapshot,b).allowed;
            }
            const snapshot = control.createCapabilitySnapshot({ binding: b, evidenceEpoch: binding.revision,
                capabilities: { bootstrapRead: f.capability ? 'SUPPORTED' : 'UNKNOWN',
                    sequentialRead: f.capability ? 'SUPPORTED' : 'UNKNOWN', reanchorRead: f.capability ? 'SUPPORTED' : 'UNKNOWN',
                    targetIdentity: (!nativeFacts || f.parentTargetEvidence?.basis === 'ORIGINAL_TOP_ROUTE_MATCH') ? 'SUPPORTED' : 'UNKNOWN',
                    mainContentOwnership: f.owned ? 'SUPPORTED' : 'UNKNOWN',
                    playerTiming: core.validatePlayerSeekOffset(f.currentTime, f.duration) !== null ? 'SUPPORTED' : 'UNKNOWN',
                    replayMessages: 'SUPPORTED' } }).snapshot;
            return control.canUseCapabilityPath(path, snapshot, b).allowed;
        }
        function check(path) {
            if (revoked || phase === 'TERMINAL') return null;
            if (!control.isOwnerPolicyContextCurrent(policyContext)) { terminal('REPLAY_POLICY_DENIED'); return null; }
            const f = facts();
            if (!f || !associationCurrent(f) || !capability(path, f) || phase === 'TERMINAL') {
                terminal('REPLAY_POLICY_DENIED'); return null;
            }
            return f;
        }
        function authorize(value, type, f) {
            if (revoked || !capability(type, f)) return null;
            const result = control.authorizeAuthorityRequest({ authority: value, expectedKind: type,
                currentBinding: b, consumedRegistry: registry });
            consumedCount = registry.diagnostic().consumedCount;
            return result.ok ? result.grant : null;
        }
        function cancelWake() {
            const timer = wake; wake = null;
            if (timer !== null) { try { timers.clearTimeout(timer); } catch { /* Callback remains fenced. */ } }
        }
        function abortActive(interruption) {
            clearTimer('read'); cancelWake();
            if (authority !== seekAuthority) invalidate(authority);
            authority = null; grant = null;
            if (flight && !flight.accepted) {
                const drain=markReplayDrain(flight,interruption);
                flight.valid = false;
                if(!drain)try { flight.controller.abort(); } catch { /* Ticket remains invalid. */ }
            }
            // The flight lock is retained until its own finalizer. Nothing can
            // restore a consumed grant or start a parallel recovery request.
        }
        function clearPending() {
            recoveredRunway=null;
            retirePresentation();
            const removedOrigins = pendingOrigins;
            pendingOrigins = [];
            replaced += pending.length; pending = []; paused = false; deferred = false;
            if (origins && removedOrigins?.length) origins.discard(removedOrigins, 'TEMPORAL_REPLACED');
            early = false; resumeRead = false; episode = false; budget = 0; suppression = 'CLEAR'; runway = 'UNKNOWN';
            coverageEpisode = core.transitionReplayCoverageHoleEpisode(coverageEpisode, 'INVALIDATED');
        }
        function queueRecovery(reason, f) {
            if (recovery || kind === 'REANCHOR') return false;
            if (!available(seekAuthority, 'REANCHOR') || !capability('REANCHOR', f)) {
                terminal('REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE'); return false;
            }
            invalidate(authority); authority = seekAuthority; grant = null;
            recovery = Object.freeze({ reason, epoch: seekEpoch, video: binding.video });
            kind = 'REANCHOR'; due = time();
            if (reason !== 'COVERAGE_HOLE') clearPending();
            return phase !== 'TERMINAL';
        }
        function deferRecoveryInspection(f) {
            // observe() receives facts already bound to this Owner and its original private Port.
            // Keeping the reference does not prove eligibility or change its state.
            return !!privateReplay && f.mediaWaiting === true && f.ended === false &&
                !f.seeking && !seekObserved && !foregroundActive && !!seekAuthority &&
                control.isOwnerPolicyContextCurrent(policyContext);
        }
        function canHoldSuspension(f) {
            return !!privateReplay && !pauseNoEmission && !recovery && kind !== 'REANCHOR' && !foregroundActive &&
                f.ended === false && !f.seeking && !seekObserved &&
                (f.ready === true || f.mediaWaiting === true) &&
                control.isOwnerPolicyContextCurrent(policyContext);
        }
        function holdsSuspension(f) {
            return suspensionCandidate !== null && suspensionCandidate === seekAuthority && canHoldSuspension(f);
        }
        function suspend(reason, f) {
            if (state.phase === 'SUSPENDED' && state.suspendedReason === reason) return false;
            const suspended = state.phase === 'SUSPENDED' && ['AD', 'HIDDEN'].includes(state.suspendedReason);
            const retain = (suspended && holdsSuspension(f)) || deferRecoveryInspection(f) ||
                (available(seekAuthority, 'REANCHOR') && !f.seeking && !foregroundActive);
            if (retain && (suspended ? holdsSuspension(f) : canHoldSuspension(f))) suspensionCandidate = seekAuthority;
            else suspensionCandidate = null;
            abortActive(reason==='HIDDEN'?'HIDDEN_ENTER':'AD_ENTER'); clearPending(); recovery = null; kind = 'SEQUENTIAL';
            if (!retain) { invalidate(seekAuthority); seekAuthority = null; }
            if (foregroundActive) { foregroundActive = false; foregroundResult = reason === 'AD' ? 'AD_ACTIVE' : 'REHIDDEN_ABORTED'; }
            seekObserved = false;
            if (!event(reason === 'HIDDEN' ? 'HIDDEN_ENTER' : 'AD_ENTER', {
                privateReplayRetainsReanchor: !!privateReplay && retain && seekAuthority !== null
            })) return false;
            phase = reason === 'HIDDEN' ? 'HIDDEN' : 'AD'; return false;
        }
        function observe(f) {
            if (!nativeFacts && !privateReplay) return true;
            if (!f || phase === 'TERMINAL') return false;
            if (lastRate !== null && lastRate !== f.playbackRate) event('PLAYBACK_RATE_CHANGED');
            lastRate = f.playbackRate;
            // Hidden dominates ad; arrival of a public notification never
            // supplies either fact, the seek epoch, or an Authority grant.
            if (!f.visible) {
                if (f.seeking) { suspensionCandidate = null; invalidate(seekAuthority); seekAuthority = null; }
                return suspend('HIDDEN', f);
            }
            if (f.adActive) {
                if (state.phase === 'SUSPENDED' && state.suspendedReason === 'HIDDEN') {
                    if (holdsSuspension(f)) return false;
                    suspensionCandidate = null;
                    invalidate(seekAuthority); seekAuthority = null;
                    event('VISIBLE_ENTER', { adActive: true, recoveryEligible: false });
                    phase = 'AD'; return false;
                }
                return suspend('AD', f);
            }
            if (f.seeking) {
                suspensionCandidate = null;
                if (state.phase === 'SUSPENDED' && state.suspendedReason === 'HIDDEN') {
                    terminal('REPLAY_FOREGROUND_SEEK'); return false;
                }
                if (!seekObserved) {
                    seekObserved = true; seekEpoch++;
                    if (foregroundActive) { invalidate(seekAuthority); seekAuthority = null; }
                    abortActive('SEEK_STARTED'); clearPending(); recovery = null; kind = 'SEQUENTIAL';
                    if (foregroundActive) { foregroundActive = false; foregroundResult = 'SEEK_ABORTED'; }
                    if (!event('SEEK_STARTED')) return false;
                    if (state.phase === 'STOPPED') { terminal('REPLAY_SEEK_BEFORE_ADMISSION'); return false; }
                }
                phase = 'SEEKING'; return false;
            }
            if (suspensionCandidate) {
                if (flight) return false;
                if (f.ended !== false || (!f.ready && f.mediaWaiting !== true)) {
                    terminal('REPLAY_MEDIA_INVALID'); return false;
                }
            }
            if (state.phase === 'SUSPENDED' && state.suspendedReason === 'HIDDEN') {
                if (flight) return false;
                if ((holdsSuspension(f) && f.paused === true && (validMedia(f) || f.mediaWaiting === true)) ||
                    (!f.paused && deferRecoveryInspection(f))) {
                    phase = 'WAITING_MEDIA';
                    return false;
                }
                const valid = available(seekAuthority, 'REANCHOR');
                const decision = control.evaluateForegroundRecoveryEligibility({
                    visible: f.visible, replayTarget: binding.mode === 'replay', lifecycleCurrent: true,
                    revisionCurrent: true, targetCurrent: true, authorityAvailable: Boolean(seekAuthority),
                    authorityUnused: valid, authorityBindingCurrent: valid, authorityUnconsumed: valid,
                    noAd: !f.adActive, noSeek: !seekObserved, ownershipCurrent: f.owned && !f.paused && !f.ended,
                    playerTimingValid: core.validatePlayerSeekOffset(f.currentTime, f.duration) !== null,
                    noRequestConflict: !flight, capabilityAllowed: capability('REANCHOR', f), controlSuspendedHidden: true
                });
                if (!decision.allowed) { foregroundResult = 'PRECONDITION_FAILED'; terminal('REPLAY_FOREGROUND_INVALID'); return false; }
                suspensionCandidate = null;
                if (!event('VISIBLE_ENTER', { adActive: false, recoveryEligible: true })) return false;
                foregroundActive = true; foregroundResult = 'STARTED';
                if (!queueRecovery('FOREGROUND', f)) return false;
            } else if (state.phase === 'SUSPENDED' && state.suspendedReason === 'AD') {
                if (privateReplay && f.mediaWaiting === true && f.visible === true &&
                    f.adActive === false && f.seeking === false) {
                    phase = 'WAITING_MEDIA';
                    return false;
                }
                if (holdsSuspension(f) && f.paused === true) {
                    if (!validMedia(f)) { terminal('REPLAY_MEDIA_INVALID'); return false; }
                    phase = 'WAITING_MEDIA';
                    return false;
                }
                suspensionCandidate = null;
                if (!event('AD_EXIT_READY', { hidden: false })) return false;
                if (!seekObserved && !queueRecovery('AD_EXIT', f)) return false;
            }
            if (seekObserved) {
                seekObserved = false;
                if (!event('SEEK_COMPLETED') || !queueRecovery('SEEK', f)) return false;
            }
            // Known unready media waits without treating a historical readiness
            // sample as permanent authorization. Revalidated again at dispatch.
            if (!f.ready || f.ended) { clearTimer('read'); cancelWake(); phase = 'WAITING_MEDIA'; return false; }
            return true;
        }
        function flush(f, recoveredResponse) {
            if (!check('SEQUENTIAL_RESPONSE')) return null;
            let trace = null;
            const selection = origins && !origins.isExhausted() && typeof core.selectReplayTemporalWithTrace === 'function'
                ? core.selectReplayTemporalWithTrace(pending, f.currentTime, start, 100, trace = core.createReplayTemporalTrace({ reasons: true }))
                : core.selectBoundedReplayDueMessages(pending, f.currentTime, start, 100);
            let slots = null;
            if (origins && trace) {
                try { slots = origins.temporal(pendingOrigins, trace.snapshot()); }
                catch (_) { origins.fault('TEMPORAL_INCOMPLETE'); }
            }
            if (origins && !trace) origins.fault('TEMPORAL_OBSERVER_MISSING');
            if (!check('SEQUENTIAL_RESPONSE')) return null;
            pendingOrigins = slots?.pending || null;
            if (!selection) { terminal('REPLAY_TEMPORAL_INVALID'); return null; }
            pending = selection.pending; dropped += selection.capacityDropped;
            const schedulerKnown = Number.isInteger(f.schedulerPendingCount) && f.schedulerPendingCount >= 0;
            runway = selection.due.length > 0 || (schedulerKnown && f.schedulerPendingCount > 0)
                ? core.transitionReplayRunwayDepletionEpisode(runway, 'RUNWAY_POSITIVE')
                : schedulerKnown ? core.transitionReplayRunwayDepletionEpisode(runway, 'RUNWAY_DEPLETED') : 'UNKNOWN';
            if (pending.length <= 50) { suppression = 'CLEAR'; episode = false; budget = 0; }
            if (selection.due.length) { bridged += selection.due.length; publishBatch(selection.due, slots?.due); }
            if(privateReplay){
                const at=f.currentTime;
                if(!schedulerKnown||!Number.isFinite(at)||origins.status().state!=='OBSERVING'||
                   phase==='TERMINAL'||recoveredRunway&&at<recoveredRunway.last)recoveredRunway=null;
                else if(recoveredResponse&&trace?.snapshot().state==='COMPLETE'&&
                        selection.due.some(message=>recoveredResponse.messages.includes(message)&&
                            core.classifyReplayMessageRelation(message.replayOffsetMsec,at)==='CURRENT_WINDOW')){
                    recoveredRunway={ticket:recoveredResponse.ticket,at,last:at,depleted:false,
                        state:core.transitionReplayRunwayDepletionEpisode('UNKNOWN','RUNWAY_POSITIVE'),
                        episode:undefined,consumer:null};
                }else if(recoveredRunway){
                    recoveredRunway.last=at;
                    recoveredRunway.depleted=at>recoveredRunway.at&&selection.due.length===0&&f.schedulerPendingCount===0&&
                       (selection.pending.length===0||core.hasReplayCurrentWindowCoverageHole({
                           pendingMessages:selection.pending,currentTimeSeconds:at,dueCount:0,schedulerPendingCount:0}));
                    if(recoveredRunway.depleted&&recoveredRunway.state==='POSITIVE'&&episodeSerial<Number.MAX_SAFE_INTEGER){
                        recoveredRunway.state=core.transitionReplayRunwayDepletionEpisode(recoveredRunway.state,'RUNWAY_DEPLETED');
                        if(recoveredRunway.state==='DEPLETED_AVAILABLE'){
                            recoveredRunway.episode=++episodeSerial;
                            if(flight?.valid&&!flight.dispatch&&flight.cadencePrevious?.ticket===recoveredRunway.ticket)
                                flight.wakeForEpisode?.();
                        }
                    }
                }
            }
            cancelWake();
            const delay = core.getReplayTemporalWakeDelayMs(pending, f.currentTime, start, f.playbackRate);
            if (delay !== null && phase !== 'TERMINAL') {
                const armedTime = f.currentTime;
                try { wake = timers.setTimeout(() => {
                    wake = null; const current = facts();
                    if (phase !== 'TERMINAL' && current && core.canRunReplayTemporalWakeup({
                        sequenceCurrent: true, generationCurrent: true, revisionCurrent: true, lifecycleCurrent: true,
                        targetCurrent: true, modeReplay: binding.mode === 'replay', visible: current.visible,
                        navigationPending: false, adActive: current.adActive, seekActive: current.seeking,
                        reanchorActive: kind === 'REANCHOR', diagnosticLock: false,
                        controlSuspended: state.phase === 'SUSPENDED', videoCurrent: current.video === binding.video,
                        mediaPaused: current.paused, mediaEnded: current.ended, mediaSeeking: current.seeking,
                        playerTimingValid: core.validatePlayerSeekOffset(current.currentTime, current.duration) !== null,
                        mediaTimeAdvanced: current.currentTime > armedTime })) synchronize();
                }, delay); } catch { terminal('TIMER_FAILED'); }
            }
            return selection;
        }
        function validMedia(f) {
            return eligible(f) && typeof f.paused === 'boolean' && f.ended === false &&
                core.validatePlayerSeekOffset(f.currentTime, f.duration) !== null &&
                Number.isFinite(f.playbackRate) && f.playbackRate > 0;
        }
        function pausedResponse(ticket,f) {
            return state.phase==='READING'&&ticket?.dispatch?.portCurrent()===true&&
                pausedSequential(ticket,f,true)&&withinReplayDeadline(ticket);
        }
        function sync(f) {
            if (phase === 'TERMINAL') return false;
            if(pauseNoEmission){
                const row=pauseNoEmission;
                if(!row.portCurrent()||!associationCurrent(f))return terminal('REPLAY_PAUSE_CLOSURE_INVALID');
                const exit=readExit.consumer.status();
                if(exit.state==='FAULTED'||!flight&&!row.proof)return terminal('REPLAY_PAUSE_CLOSURE_INVALID');
                if(f.seeking||f.adActive||!f.visible){
                    row.superseded=true;
                    observe(f);
                    return false;
                }
                if(f.paused||!f.ready||f.ended)return false;
                if(!row.ack||flight||exit.counts.READ_ROOT||exit.counts.BODY_PARSE||
                   exit.counts.AUDIT_FINALIZER||exit.executing||retirementAudit)return false;
                pauseNoEmission=null; // Disposition is one-use, even on denial.
                if(!validMedia(f))return terminal('REPLAY_MEDIA_INVALID');
                if(!observe(f))return false;
                if(!row.superseded&&!queueRecovery('PAUSE_NO_EMISSION',f))return false;
                if(kind!=='REANCHOR')return terminal('REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE');
                phase='READY';armRead();return true;
            }
            if (!observe(f)) return false;
            if (!validMedia(f)) { terminal('REPLAY_MEDIA_INVALID'); return false; }
            if (f.paused) {
                clearTimer('read'); cancelWake();
                if (flight && !flight.accepted) {
                    if (privateReplay && (canPauseSequential(flight,f)||pausedResponse(flight,f)||
                        flight.holdPauseCollision?.()===true)) {
                        if(parserAudits.get(flight)?.claimStatus==='PENDING')flight.pauseDuringClaim=true;
                        if(flight.dispatch)flight.pauseDrain=true;
                        // The authorized CP flight stays READING. No promotion or new grant
                        // is possible while paused, and resume uses the same accounting row.
                        phase='PAUSED';
                    } else terminal('REPLAY_PAUSED_IN_FLIGHT');
                    return false;
                }
                if (state.phase !== 'SUSPENDED') event('MEDIA_PAUSE', { initialBootstrap: state.phase === 'BOOTSTRAPPING' });
                phase = 'PAUSED'; return false;
            }
            if (state.phase === 'SUSPENDED' && state.suspendedReason === 'MEDIA_PAUSED') event('MEDIA_PLAY');
            if(privateReplay&&flight&&phase==='PAUSED')phase='READING';
            const selection = start !== null ? flush(f) : null;
            if (start !== null && !selection) return false;
            if (phase === 'TERMINAL') return false;
            if (flight) return false;
            if (kind === 'REANCHOR') { phase = 'READY'; armRead(); return true; }
            if ((nativeFacts || privateReplay) && state.phase === 'READING' && !paused && !resumeRead) {
                const hole = core.hasReplayCurrentWindowCoverageHole({ pendingMessages: pending,
                    currentTimeSeconds: f.currentTime, dueCount: selection?.due.length || 0, schedulerPendingCount: f.schedulerPendingCount });
                coverageEpisode = core.transitionReplayCoverageHoleEpisode(coverageEpisode, hole ? 'HOLE_OBSERVED' : 'HOLE_CLEARED');
                const valid = available(seekAuthority, 'REANCHOR');
                const repair = core.evaluateReplayCoverageHoleRepair({ semanticHole: hole, episodeSpent: coverageEpisode.spent,
                    authorityAvailable: Boolean(seekAuthority), authorityCurrent: valid, authorityUnused: valid,
                    capabilityAllowed: capability('REANCHOR', f), requestInFlight: false, reanchorActive: false,
                    lifecycleCurrent: true, revisionCurrent: true, targetCurrent: true, generationCurrent: true,
                    playerTimingValid: core.validatePlayerSeekOffset(f.currentTime, f.duration) !== null,
                    mainContentOwnershipValid: f.owned, visible: f.visible, seekActive: f.seeking, adActive: f.adActive, navigationPending: false });
                if (repair.eligible && queueRecovery('COVERAGE_HOLE', f)) {
                    coverageEpisode = core.transitionReplayCoverageHoleEpisode(coverageEpisode, 'AUTHORIZED');
                    phase = 'READY'; armRead(); return true;
                }
            }
            if (!grant && !available(authority, kind)) { terminal('REPLAY_AUTHORITY_INVALID'); return false; }
            if (paused) {
                const a = { paused: true, pendingCount: pending.length, maximumPending: 100,
                    authorityAvailable: Boolean(authority), authorityCurrent: available(authority, 'SEQUENTIAL'),
                    authorityUnused: available(authority, 'SEQUENTIAL') };
                if (core.evaluateReplayNormalResume(a).eligible) {
                    event('BUFFER_LOW_WATERMARK'); paused = false; resumeRead = true;
                } else {
                    const e = core.evaluateReplayBufferEarlyResume({ ...a, pauseReason: 'COUNT_PRESSURE',
                        dueCount: selection?.due.length || 0, schedulerPendingCount: f.schedulerPendingCount,
                        nearestFutureClass: core.classifyNearestReplayFuture(pending, f.currentTime),
                        requestInFlight: false, activeLoop: false, locked: false,
                        suppressed: runway !== 'DEPLETED_AVAILABLE',
                        authorityAvailable: a.authorityAvailable && capability('EARLY_RESUME', f) });
                    if (!e.eligible) { phase = 'BUFFER_PAUSED'; return false; }
                    event('EARLY_RESUME_ELIGIBLE'); paused = false; early = true; resumeRead = true; episode = true; budget = 1;
                    suppression = core.transitionReplayEarlyResumeSuppression(suppression, 'EARLY_RESUME_STARTED');
                    runway = core.transitionReplayRunwayDepletionEpisode(runway, 'EARLY_RESUME_STARTED');
                }
            }
            if (kind !== 'BOOTSTRAP' && !resumeRead) {
                const decision = core.evaluateReplayReadAheadCadence({ deferred,
                    horizon: core.classifyReplayReadAheadHorizon(pending, f.currentTime),
                    authorityAvailable: Boolean(authority || grant), authorityCurrent: true, authorityUnused: true,
                    capabilityAllowed: capability('SEQUENTIAL', f), requestInFlight: false, activeLoop: false,
                    lifecycleCurrent: true, targetCurrent: true, videoCurrent: true, visible: f.visible,
                    adActive: f.adActive, seekActive: f.seeking, navigationPending: false });
                if (decision.action === 'DEFER' || decision.action === 'WAIT' || decision.action === 'HOLD') {
                    deferred = true; phase = 'READ_AHEAD_DEFERRED'; clearTimer('read'); return false;
                }
                deferred = false;
            }
            phase = 'READY'; armRead(); return true;
        }
        function retainReplaySeek(ticket, token, next, response) {
            if(!privateReplay||(ticket.kind==='BOOTSTRAP'?ticket.accepted:!ticket.accepted)||
               !token||token===next||registry.has(token)||seekAuthority&&seekAuthorityToken===token)return;
            const continuations=response.continuationContents.liveChatContinuation.continuations;
            if(continuations.filter(entry=>Object.hasOwn(entry??{},'playerSeekContinuationData')).length!==1)return;
            const {utf8Bytes}=require('./bootstrap-contract.js');
            const {B2_POLICY}=require('./dev-d-body-guard.js');
            const bytes=utf8Bytes(token);
            if(bytes===null||bytes>B2_POLICY.continuation)return;
            const settlement=parserAudits.get(ticket)?.settlement;
            if(settlement?.ticket!==ticket||settlement.owner!==originOwner||settlement.binding!==binding||
               !settlement.portCurrent()||!currentFlight(ticket))return;
            const media=facts();
            if(ticket.kind==='BOOTSTRAP'?media?.paused!==false:media?.paused!==false&&!pausedResponse(ticket,media))return;

            const previousEvidence=replaySeekEvidence;
            replaySeekEvidence=true;
            const candidate=make('REANCHOR',token);
            if(!candidate||!available(candidate,'REANCHOR')||!currentFlight(ticket)){
                replaySeekEvidence=previousEvidence;
                invalidate(candidate);
                return;
            }
            invalidate(seekAuthority);
            seekAuthority=candidate;
            seekAuthorityToken=token;
        }
        async function executeReplay() {
            if (revoked) return;
            const f = facts();
            if (!f || !sync(f) || flight || phase === 'TERMINAL') return;
            clearTimer('read'); const now = time(); if (now === null) return;
            if (now < due) { armRead(); return; }
            const type = kind;
            const recoveryReason = type === 'REANCHOR' ? (recovery?.reason || 'INITIAL_ALIGNMENT') : null;
            const requestGrant = grant || authorize(authority, type, f);
            grant = null;
            if (!requestGrant) { diagnostic?.record('O_GRANT_DENIED'); terminal('REPLAY_AUTHORITY_INVALID'); return; }
            const claimFacts = facts();
            if (!claimFacts || !observe(claimFacts) || !validMedia(claimFacts) || claimFacts.paused) return;
            if (!event(type === 'BOOTSTRAP' ? 'BOOTSTRAP_AUTHORIZED' : type === 'REANCHOR' ? 'REANCHOR_AUTHORIZED' : 'SEQUENTIAL_AUTHORIZED',
                { preservePending: recoveryReason === 'COVERAGE_HOLE' })) return;
            if (revoked) return;
            const claimed = control.claimAuthorityRequestGrant(requestGrant, type);
            if (!claimed.ok) { diagnostic?.record('O_GRANT_DENIED'); terminal('REPLAY_GRANT_INVALID'); return; }
            authority = null;
            const ticket = { id: ++nextTicket, valid: true, accepted: false, controller: null, early, kind: type };
            const previous=cadencePredecessor;
            cadencePredecessor=null;
            if(privateReplay&&previous?.ticket.id===ticket.id-1&&previous.owner===originOwner&&
               previous.binding===binding&&previous.portCurrent()&&
               (type==='REANCHOR'||type==='SEQUENTIAL'))
                ticket.cadencePrevious=previous;
            early = false; resumeRead = false;
            flight = ticket; phase = 'READING'; attempts++;
            beginParserAudit(ticket, b);
            if (recoveryReason) lastReanchor = recoveryReason;
            let timeout = null;
            try {
                ticket.controller = new Controller();
                const current = facts();
                if (!validMedia(current) || current.paused || phase === 'TERMINAL') { terminal('REPLAY_MEDIA_INVALID'); return; }
                let offset = null;
                if (type === 'BOOTSTRAP') { start = current.currentTime; initialTarget = core.validatePlayerSeekOffset(current.currentTime, current.duration); }
                if (type === 'REANCHOR') offset = core.validatePlayerSeekOffset(current.currentTime, current.duration);
                const body = core.buildLiveChatReadRequest(context, claimed.opaqueToken);
                if (!body) { terminal('INVALID_REQUEST'); return; }
                if (offset !== null) body.currentPlayerState = { playerOffsetMs: offset };
                const startTimeout=()=>{
                    const at=privateReplay?time():null;
                    if(privateReplay&&at===null)throw Error('REPLAY_TIMEOUT');
                    ticket.deadline=at===null?null:at+15000;
                    timeout=timers.setTimeout(()=>{
                        if(flight!==ticket)return;
                        if(!privateReplay){terminal('REPLAY_TIMEOUT');return;}
                        ticket.deadlineExpired=true;
                        // The original header-only behavior remains for uninterrupted ordinary READs.
                        if(!ticket.headers||type==='REANCHOR'||ticket.drain||ticket.pauseDrain){
                            ticket.controller.abort();
                            terminal('REPLAY_TIMEOUT');
                        }
                    },15000);
                };
                if (!privateReplay) startTimeout();
                diagnostic?.record('O_READ_CALL_REACHED');
                const request = {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: privateReplay ? body : JSON.stringify(body),
                    ...(privateReplay?{retirement:createRetirementBinding(ticket,{token:claimed.opaqueToken,registry}),startReplayTimeout(){
                        if (timeout!==null||!currentFlight(ticket,type)) throw Error('D_SOURCE_EFFECT_DENIED');
                        startTimeout();
                    }}:{}),
                    credentials: 'omit', signal: requestSignal(ticket, ticket.controller.signal) };
                if (!currentFlight(ticket, type)) return;
                const response = await transport('/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false', request);
                ticket.headers=true;
                if (!privateReplay&&type !== 'REANCHOR') { timers.clearTimeout(timeout); timeout = null; }
                if (!currentFlight(ticket)) {
                    if (privateReplay && core.isSuccessfulHttpStatus(response.status)) {
                        const discarded=readExit.producers.BODY_PARSE.begin(readRoot);
                        if (!discarded) readExit.fault();
                        try { await response.json(); }
                        finally { if (discarded) readExit.producers.BODY_PARSE.complete(discarded); }
                    }
                    return;
                }
                if (!core.isSuccessfulHttpStatus(response.status)) { terminal('HTTP_ERROR'); return; }
                const bodyActivity = readExit.producers.BODY_PARSE.begin(readRoot);
                if (!bodyActivity) readExit.fault();
                try {
                const payload = await response.json();
                if (!currentFlight(ticket)) return;
                const validation = core.validateReplayChatReadResponse(payload, offset === null
                    ? { requestContinuation: claimed.opaqueToken, consumedContinuations: registry } : null);
                if (!validation.ok) { terminal('REPLAY_RESPONSE_INVALID'); return; }
                const messages = parseResponse(ticket, payload, 'replay');
                const token = core.extractPlayerSeekContinuation(payload);
                if (!currentFlight(ticket)) return;
                if (type === 'REANCHOR') {
                    const relation = core.summarizePlayerSeekDiagnosticResponse(payload, offset).responseOffsetRelation;
                    if (!['CROSSES_TARGET', 'ALL_NEAR_OR_AFTER_TARGET'].includes(relation)) { terminal('REPLAY_ALIGNMENT_INVALID'); return; }
                    if (recoveryReason === 'COVERAGE_HOLE' && !['SUCCESS', 'NO_PROGRESS'].includes(
                        core.classifyReplayCoverageHoleRepairResult(messages, facts()?.currentTime))) {
                        terminal('REPLAY_COVERAGE_RESPONSE_INVALID'); return;
                    }
                }
                if (token && !privateReplay && (!ticket.pauseDrain || facts()?.paused === false)) {
                    if (!currentFlight(ticket)) return;
                    if (privateReplay) replaySeekEvidence = true;
                    invalidate(seekAuthority); seekAuthority = make('REANCHOR', token);
                    seekAuthorityToken = seekAuthority ? token : null;
                    if (!currentFlight(ticket)) return;
                }
                if (type === 'BOOTSTRAP') {
                    retainReplaySeek(ticket,token,validation.continuationInfo.continuation,payload);
                    const alignment = control.evaluateInitialReplayAlignment({ targetOffsetMsec: initialTarget,
                        coverage: core.classifyReplayInitialStartupCoverage(messages, initialTarget),
                        reanchorEligible: available(seekAuthority, 'REANCHOR'), attempted: alignmentUsed });
                    if (alignment.action !== 'COMMIT_BOOTSTRAP') {
                        if (!currentFlight(ticket)) return;
                        const transitioned = event('INITIAL_ALIGNMENT_REQUIRED');
                        if (privateReplay&&!transitioned) return;
                        if (!currentFlight(ticket)) return;
                        if (alignment.action !== 'ALIGN_ONCE' || alignmentUsed) { terminal('REPLAY_ALIGNMENT_HOLD'); return; }
                        if (privateReplay) {
                            const audit = parserAudits.get(ticket);
                            if(audit)audit.alignmentRequired=true;
                            if (audit?.settlement?.portCurrent() && audit.observed &&
                                audit.parser?.state === 'COMPLETE' && audit.parser.normalizedOutputs === messages.length) {
                                audit.alignment = Object.freeze({...audit.settlement, normalizedOutputs: messages.length});
                            }
                        }
                        alignmentUsed = true; authority = seekAuthority; kind = 'REANCHOR'; due = time();
                        return;
                    }
                }
                const next = validation.continuationInfo.continuation;
                if (core.classifySequentialContinuationProgress(claimed.opaqueToken, next, registry) !== 'ADVANCED') {
                    terminal('REPLAY_NO_FRESH_CHAIN'); return;
                }
                if (!currentFlight(ticket)) return;
                const fresh = make('SEQUENTIAL', next);
                if (!fresh || !currentFlight(ticket)) { terminal('REPLAY_NO_FRESH_CHAIN'); return; }
                if (type === 'REANCHOR') {
                    grant = authorize(fresh, 'SEQUENTIAL', facts());
                    if (!grant) { terminal('REPLAY_NO_FRESH_CHAIN'); return; }
                    if (!currentFlight(ticket)) return;
                    if (recoveryReason !== 'COVERAGE_HOLE') { clearPending(); start = offset / 1000; }
                    if (!currentFlight(ticket)) return;
                    resumeRead = true;
                }
                if (!event(type === 'BOOTSTRAP' ? 'BOOTSTRAP_SUCCEEDED' : type === 'REANCHOR' ? 'REANCHOR_SUCCEEDED' : 'SEQUENTIAL_SUCCEEDED')) return;
                if (!currentFlight(ticket)) return;
                authority = fresh; kind = 'SEQUENTIAL'; pending = pending.concat(messages);
                recovery = null;
                if (recoveryReason === 'FOREGROUND') { foregroundActive = false; foregroundResult = 'SUCCESS'; }
                accepted++; ticket.accepted = true;
                if (origins) {
                    const occurrences = captureOrigin(ticket, b, messages);
                    if (!currentFlight(ticket)) return;
                    pendingOrigins = pendingOrigins && occurrences ? pendingOrigins.concat(occurrences) : null;
                }
                if(type!=='BOOTSTRAP')retainReplaySeek(ticket,token,next,payload);
                const updated = facts(); if (!updated || (!privateReplay||!updated.paused)&&!flush(updated,{ticket,messages}) || phase === 'TERMINAL') return;
                if ((ticket.early && episode && budget === 1) || pending.length >= 100) {
                    event(ticket.early ? 'EARLY_RESUME_COMPLETED' : 'BUFFER_HIGH_WATERMARK');
                    paused = true; episode = true;
                }
                const delay = type === 'REANCHOR' ? 0 : core.getReplayCoverageAwareReadDelayMs(validation.effectiveDelayMs, pending, updated.currentTime);
                const at = time();
                if (at === null || !Number.isFinite(delay)) { terminal('REPLAY_CADENCE_INVALID'); return; }
                ticket.cadenceShortened=type!=='REANCHOR'&&delay<validation.effectiveDelayMs;
                due = at + delay;
                } finally { if (bodyActivity) readExit.producers.BODY_PARSE.complete(bodyActivity); }
            } catch (error) { if(error?.localBodySettled===false)readExit.fault(); if (phase !== 'TERMINAL' && ticket.valid) terminal('REPLAY_READ_FAILED'); }
            finally {
                if (timeout !== null) { try { timers.clearTimeout(timeout); } catch { terminal('TIMER_FAILED'); } }
                if (flight === ticket) flight = null;
                if (phase !== 'TERMINAL'&&!pauseNoEmission) synchronize();
                finishParserAudit(ticket);
                const flushed = diagnostic?.flush();
                if (flushed !== null && ['object', 'function'].includes(typeof flushed)) readExit.fault();
            }
        }
        return {
            check,
            projectionCurrent: f => control.isOwnerPolicyContextCurrent(policyContext) &&
                associationCurrent(f) && capability('SEQUENTIAL_RESPONSE', f),
            admit(token) { event('LIFECYCLE_START'); authority = make('BOOTSTRAP', token); kind = 'BOOTSTRAP'; due = lastNow;
                if (!authority) terminal('REPLAY_AUTHORITY_INVALID'); },
            arm() { const at = time(); if (at !== null && phase !== 'TERMINAL') {
                try { readTimer = timers.setTimeout(read, Math.max(0, due - at)); } catch { terminal('TIMER_FAILED'); }
            } },
            read: executeReplay, sync, observe, pausedResponse,
            cadenceEpisode(ticket,previous){
                const row=recoveredRunway;
                if(row?.ticket!==previous.ticket||!row.depleted||!row.episode)return;
                if(row.consumer===ticket)return row.episode;
                if(row.state!=='DEPLETED_AVAILABLE')return;
                row.state=core.transitionReplayRunwayDepletionEpisode(row.state,'EARLY_RESUME_STARTED');
                row.consumer=ticket;
                return row.episode;
            },
            canFenceTransport(){
                const denied=reason=>{dReport?.('R7_LOCAL','DENIED_POLICY',reason);return false;};
                if (!privateReplay || !['AD', 'HIDDEN'].includes(phase) || state.phase !== 'SUSPENDED' ||
                    state.suspendedReason !== phase) return denied('R7_AD_WAIT_INELIGIBLE');
                if (!suspensionCandidate || suspensionCandidate !== seekAuthority) return denied('R7_RETAINED_AUTHORITY_MISMATCH');
                if (recovery || foregroundActive || seekObserved) return denied('R7_RECOVERY_INTENT_CONFLICT');
                if (flight || retirementAudit || pauseNoEmission || grant || authority || readTimer !== null || wake !== null)
                    return denied('R7_READ_OR_GRANT_PENDING');
                if (pendingDelivery || pendingFault || observingSource || origins.isDelivering()) return denied('R7_OWNER_PRODUCER_PENDING');
                if (!control.isOwnerPolicyContextCurrent(policyContext)) return denied('R7_OWNER_POLICY_STALE');
                const witness = control.authorityDiagnostic(seekAuthority,b);
                if (witness.authorityCurrent !== true) return denied('R7_AUTHORITY_NOT_CURRENT');
                if (witness.authorityState !== 'OBSERVED_UNUSED') return denied('R7_AUTHORITY_NOT_OBSERVED_UNUSED');
                if (typeof seekAuthorityToken !== 'string') return denied('R7_AUTHORITY_TOKEN_UNAVAILABLE');
                if (registry.has(seekAuthorityToken)) return denied('R7_AUTHORITY_CONSUMED');
                return true;
            },
            current: f => validMedia(f) && !f.paused,
            stop() { control.invalidateOwnerPolicyContext(policyContext);
                cancelWake(); invalidate(authority); invalidate(seekAuthority); authority = null; seekAuthority = null;
                grant = null; registry = null; seekAuthorityToken = null;
                const removedOrigins = pendingOrigins;
                pendingOrigins = []; pending = []; recovery = null; suspensionCandidate = null; foregroundActive = false;
                if (origins && removedOrigins?.length) origins.discard(removedOrigins, 'OWNER_TERMINAL');
                state = control.createReplayState('STOPPED'); },
            status: () => ({ replayPhase: state.phase, pending: pending.length, alignmentUsed, readAheadDeferred: deferred,
                earlyResumeBudgetUsed: budget, consumedAuthorities: consumedCount, temporalDropped: dropped, temporalBridged: bridged,
                suspendedReason: state.suspendedReason || 'NONE', recovery: recovery?.reason || 'NONE', lastReanchor,
                seekEpoch, foregroundActive, foregroundResult, temporalReplaced: replaced,
                coverageEpisodeSpent: coverageEpisode.spent })
        };
    }
}

module.exports = Object.freeze({ createLiveAcquisitionOwner, createDevSuccessorOwner });
})();
