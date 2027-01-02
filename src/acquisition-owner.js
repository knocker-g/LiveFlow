'use strict';

(function () {
const { validateEnvelope } = require('./bootstrap-contract.js');
const { createEpochExitController } = require('./epoch-exit-controller.js');

// When the shared read slot can be free, as far as this Document knows. Another tab is not seen; the claim stays the only decision.
const documentSlots = new WeakMap();

function createSuccessorOwner(config, ticket) {
    const association = require('./read-authority.js').consume(ticket, config);
    if (!association) return null;
    const privateReplay = association.domain==='D_PRIVATE_REPLAY'?association:null;
    return constructAcquisitionEpoch({...config, privateReplay,privateLive:association.domain==='D_PRIVATE_LIVE_RETIREMENT'?association:null,
        ...(privateReplay?{readFacts:privateReplay.readFacts}:{})});
}
function constructAcquisitionEpoch({ document, route, readFacts, clock, timers, transport,
    core, control, entropy, AbortController: Controller, onBatch, onPins = null, pendingScopePort, provenance, terminalNotice = null,
    sourceObservation, privateReplay = null, privateLive = null }) {
    let initial, operationId;
    try {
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
        if (initial.mode==='replay'&&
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
            'classifyReplayInitialStartupCoverage', 'canUseFirstReplayAnswer', 'summarizePlayerSeekResponse',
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
    let readyWaiter=null;
    async function waitReady(ticket){const f=facts();if(!f||revoked||phase==='TERMINAL'||flight!==ticket)return false;if(privateLive)liveWindow(f);if(revoked||phase==='TERMINAL')return false;if(!f.adActive&&f.ready)return true;phase='PAUSED';return new Promise(resolve=>{readyWaiter={ticket,resolve};});}
    // Document-lifetime private exact membership, not a persisted/public token log.
    // No eviction: forgetting a spent value could authorize its later reuse.
function reloadDelay(eligible, previous) {
    if (!eligible || !Number.isSafeInteger(previous) || previous < 0 || previous > 2147483647) return null;
    return Math.max(1000, previous);
}
    let lastExplicit = null;
    const spent = new Set();
    const originOwner = Object.freeze({});
    const readExit = createEpochExitController({ source: originOwner, document });
    let readRoot = null, terminalActivity = null, drainActivity = null, callbackActivity = null, presentationRoot = null;
    const localReadActivities = Object.freeze({
        beginPresentation() { if (presentationRoot) return false; presentationRoot = readExit.producers.SOURCE_CALLBACK.begin(); return Boolean(presentationRoot); },
        endPresentation() { const token=presentationRoot; presentationRoot=null; return token ? readExit.producers.SOURCE_CALLBACK.complete(token) : false; },
        registerCallback() {
            const token = readExit.producers.SOURCE_CALLBACK.begin(readRoot || terminalActivity || drainActivity || callbackActivity || presentationRoot);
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
            const token = readExit.producers.DEFERRED_DRAIN.begin(readRoot || terminalActivity || drainActivity || callbackActivity || presentationRoot);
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
        const token = readExit.producers.SOURCE_CALLBACK.begin(readRoot || terminalActivity || drainActivity || callbackActivity || presentationRoot);
        if (!token) readExit.fault();
        return readExit.run(token, operation);
    }
    let observingSource = false, revoked = false;
    let transportFence = null;
    const transportFenced = token => !!token && transportFence === token && !revoked && phase === token.suspension;
    let liveReadReplaced = false;
    function canFenceLiveTransport() {
        return !!privateLive && (phase === 'HIDDEN' || phase === 'LIVE_AD' || phase === 'LIVE_PAUSE') && accepted > 0 && canResumeGap() &&
            !retirementAudit && !pendingFault && !readyWaiter && !gapSeen && !gapSuspended &&
            !gapInvalidated && !terminalizing && !origins.isDelivering() && readTimer === null;
    }
    function fenceClosedReplayTransport(channel) {
        if (transportFence) return null;
        if ((!privateReplay && !privateLive) || revoked || phase === 'TERMINAL') return null;
        if (bootstrap !== 'ACCEPTED' || permit !== 'CONSUMED') return null;
        if (channel?.closed !== true || !(privateReplay ?? privateLive).isOriginalTransport(channel)) return null;
        if(privateLive&&(phase==='HIDDEN'||phase==='LIVE_PAUSE')&&!flight)clearTimer('read');
        if (privateLive) {
            if (phase === 'LIVE_PAUSE' && !privateLive.pauseCurrent()) return null;
            if (phase !== 'HIDDEN' && phase !== 'LIVE_AD' && phase !== 'LIVE_PAUSE')
                return null;
            if (!canFenceLiveTransport()) return null;
        } else if (!replay.canFenceTransport()) return null;
        replay?.dropSpares?.();
        transportFence = Object.freeze({ suspension: phase });
        // The completed bootstrap receiver is disabled through its existing channel check.
        // The original receipt, captured channel identity and consumed permit remain intact.
        bootstrapChannel = null;
        return transportFence;
    }
    let terminalNotifier = null, revocationNotified = false, fenceAbandoned = false;
    function notifyRevocation() {
        if (!terminalNotifier || revocationNotified) return;
        // Spend before the callback: synchronous reentry cannot notify twice.
        // This is a local request, never proof of peer observation or READ exit.
        revocationNotified = true;
        const activity = readExit.producers.SOURCE_CALLBACK.begin(readRoot || terminalActivity || drainActivity || callbackActivity || presentationRoot);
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
        if(!['PRE_BEGIN_NO_EMISSION_PROVEN','POST_BEGIN_NO_FETCH_PROVEN','BEGIN_UNCOMMITTED_NO_EMISSION_PROVEN','INITIAL_ALIGNMENT_DISCARDED','REPLAY_SETTLED_DISCARDED','LIVE_SETTLED_DISCARDED','REPLAY_REJECTED_DISCARDED','READ_FAILED_DISCARDED'].includes(auditProofs.get(proof)?.kind))return false;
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
        {const e=auditProofs.get(proof)?.event;if(e?.preBegin&&privateReplay)replay?.unsentClosed?.(e.ticket,accepted===true&&completed);}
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
             record.kind==='REPLAY_REJECTED_DISCARDED' ? record.event.rejected.portCurrent() :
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
function reloadReason(body, consumed) {
    const chat=body?.continuationContents?.liveChatContinuation;
    if (!chat || (Object.hasOwn(chat,'actions') && !Array.isArray(chat.actions))) return 'RELOAD_ACTIONS_INVALID';
    const list=chat.continuations;
    if (!Array.isArray(list)||list.length!==1) return 'RELOAD_COUNT';
    const outer=list[0], data=outer?.reloadContinuationData;
    const plain=x=>x!==null && typeof x==='object' && !Array.isArray(x);
    const allowed=(x,key)=>plain(x)&&Object.hasOwn(x,key)&&Object.keys(x).every(k=>k===key||
        (k==='clickTrackingParams'&&typeof x[k]==='string'));
    if (!allowed(outer,'reloadContinuationData')) return 'RELOAD_OUTER';
    if (!allowed(data,'continuation')) return 'RELOAD_INNER';
    if (typeof data.continuation!=='string'||!data.continuation.trim()) return 'RELOAD_INVALID';
    if (consumed.has(data.continuation)) return 'RELOAD_SPENT';
    return null;
}
    function createRetirementBinding(ticket,request) {
        let fetchGate='READY';
        const epochId=(privateReplay??privateLive).operationId;
        const validateSettlement=privateLive?payload=>ticket.reloadValidation?.body.deref()===payload || core.validateLiveChatReadResponse(payload).ok:payload=>core.validateReplayChatReadResponse(payload,ticket.kind==='REANCHOR'?null:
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
                if(privateLive&&hiddenRead)return {background:true};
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
                key=operation; audit.operation=operation; audit.epoch=epoch; audit.preBeginRegistered=true; audit.claimPortCurrent=portCurrent; ticket.wakeForEpisode=wakeForEpisode; return true;
            },
            retired,
            noteClaim(status){
                if(key!==null&&flight===ticket&&parserAudits.get(ticket)===audit){
                    audit.claimStatus=status;
                    if(status==='COMMITTED'&&privateReplay)replay?.noteClaimed?.(ticket);
                    if(status==='NO_DEBIT')ticket.pauseDuringClaim=false;
                }
            },
            liveHold(beforeBegin=false){
                if(!privateLive||flight!==ticket||!ticket.valid||revoked||ticket.dispatch)return false;
                const f=facts();
                if(beforeBegin&&f?.visible===false&&privateLive.parkableLivePause(f)&&
                   audit.claimStatus==='COMMITTED'&&fetchGate==='READY'&&!audit.beginUnresolved&&
                   !audit.preBeginInterruption)audit.preBeginInterruption='LIVE_BG_PAUSE';
                return !!f&&f.visible&&!f.adActive&&f.ended!==true&&(f.paused===true||f.seeking===true);
            },
            pauseWait(){
                if(privateReplay&&ticket.kind==='REANCHOR'&&flight===ticket&&ticket.valid&&facts()?.paused===true)synchronize();
                return !privateLive&&(canPauseSequential(ticket,facts())||replay?.bootstrapHeld?.(ticket)===true);
            },
            settling(){return !!privateReplay&&replay?.settling?.(ticket)===true;},
            // Where the request asks for now, when it was held while it waited. null: it must not go out.
            aim(){return privateReplay&&ticket.kind==='REANCHOR'&&flight===ticket?replay?.aim?.(ticket):undefined;},
            rejectPausedReservation(){
                if(privateReplay&&ticket.kind==='REANCHOR'&&flight===ticket&&ticket.valid&&fetchGate==='READY'&&facts()?.paused===true)synchronize();
                if(fetchGate==='READY')pauseCollision(ticket,key,audit);
                if(pausedSequential(ticket,facts()))terminal('REPLAY_PAUSED_IN_FLIGHT');
            },
            enterInvocation(operation,epoch){
                if(fetchGate!=='READY'||flight!==ticket||!ticket.valid||revoked||key!==operation||
                   epoch!==epochId||audit.claimPortCurrent?.()!==true)throw Error('READ_INVOCATION_DENIED');
                fetchGate='INVOKED';ticket.invoked=true;
                // It stood still on the way: whether it is asked for late is told by the time at which it goes out.
                if(ticket.stood)noteLate(ticket);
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
                if(flight===ticket&&ticket.valid&&!revoked&&key===operation&&epoch===epochId&&portCurrent()){
                    if(privateLive)keepDisplay(ticket);
                    ticket.dispatch=Object.freeze({operation,epoch,portCurrent});
                }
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
            resolveMissing(body,info,operation,epoch,channel){
                const why=reloadReason(body,spent);
                const valid=!why&&this.completeOnly(body,operation,epoch,channel);
                const delay=reloadDelay(valid,lastExplicit);
                if(delay===null){
                    return {localOnly:valid,delay:null};
                }
                // Validate the effective timing view without changing the response or its metadata.
                const cc=body.continuationContents, chat=cc.liveChatContinuation;
                const view={...body,continuationContents:{...cc,liveChatContinuation:{...chat,
                    continuations:[{reloadContinuationData:{...chat.continuations[0].reloadContinuationData,timeoutMs:delay}}]}}};
                const check=core.validateLiveChatReadResponse(view);
                if(!check.ok||check.continuationInfo.continuation!==info.continuation||check.effectiveDelayMs!==delay)
                    return {localOnly:false,delay:null};
                ticket.reloadValidation={body:new WeakRef(body),check};
                return {localOnly:false,delay};
            },
            completeOnly(payload,operation,epoch,channel){
                const sent=ticket.dispatch;
                return privateLive&&fetchGate==='INVOKED'&&flight===ticket&&ticket.valid&&!revoked&&!ticket.liveNavigation&&
                    key===operation&&sent?.operation===operation&&epoch===epochId&&sent.epoch===epoch&&
                    sent.portCurrent===channel&&channel()&&currentFlight(ticket)&&!ticket.liveNavigation;
            },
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
                try{
                    const at=clock.now(),checked=privateLive?ticket.reloadValidation?.body.deref()===payload?ticket.reloadValidation.check:core.validateLiveChatReadResponse(payload):
                        core.validateReplayChatReadResponse(payload,null);
                    if(checked.ok&&Number.isFinite(at)&&Number.isFinite(checked.effectiveDelayMs))documentSlots.set(document,at+checked.effectiveDelayMs);
                    else documentSlots.delete(document);
                }catch{documentSlots.delete(document);}
                if(privateLive){
                    if(retired()&&key===operation&&ticket.dispatch?.operation===operation&&ticket.dispatch.epoch===epoch&&
                       epoch===epochId&&ticket.dispatch.portCurrent===portCurrent&&portCurrent()&&
                       !ticket.controller.signal.aborted&&withinLiveDeadline(ticket)&&validateSettlement(payload))
                        audit.discarded=Object.freeze({ticket,owner:originOwner,binding,operation,epoch,portCurrent,reason:'LIVE_NAVIGATION'});
                    return;
                }
                if(privateReplay&&flight===ticket&&key===operation)replay?.noteSettled?.(ticket,payload);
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
                const paused=privateLive&&audit.preBeginInterruption==='LIVE_BG_PAUSE';
                if(paused&&(!beginObligationCurrent(operation,epoch,portCurrent)||!portCurrent()||
                   audit.claimStatus!=='COMMITTED'||outcome!=='NO_EMISSION_COMMITTED'||ticket.dispatch||
                   audit.beginUnresolved||fetchGate!=='READY'||audit.preBegin)){
                    return;
                }
                if((!paused&&!retired())||operation!==key||key===null||epoch!==epochId||
                   !['NO_DEBIT','NO_EMISSION_COMMITTED'].includes(outcome)||
                   pauseNoEmission?.ticket===ticket&&outcome!=='NO_EMISSION_COMMITTED'||audit.preBegin||
                   audit.observed||audit.trace||audit.parser||ticket.accepted||origins.acceptedOrigin(ticket)!==null) return;
                audit.preBegin=Object.freeze({ticket,owner:originOwner,binding,operation,epoch,outcome,portCurrent,interruption:paused?'LIVE_BG_PAUSE':privateLive?'LIVE_NAVIGATION':audit.preBeginInterruption??null});
            }
        });
    }
    function requestSignal(ticket, signal) {
        const audit = parserAudits.get(ticket);
        if (audit) audit.signal = signal;
        return signal;
    }
    function parseResponse(ticket, payload, mode, countOmittedLiveActions = false) {
        const pins = typeof onPins === 'function' && typeof core.collectPins === 'function' ? core.collectPins(ticket.pins = []) : null;
        const ordinary = mode === 'live' ? core.extractChatMessagesFromResponse : core.extractReplayChatMessagesFromResponse;
        const audit = parserAudits.get(ticket);
        if (!audit) return ordinary.call(core, payload, pins);
        const create = mode === 'live' ? core.createLiveParserTrace : core.createReplayParserTrace;
        const parse = mode === 'live' ? core.extractLiveChatMessagesWithTrace : core.extractReplayChatMessagesWithTrace;
        try {
            if (typeof create === 'function' && typeof parse === 'function') audit.trace = create.call(core, { slots: true, countOmittedLiveActions });
        } catch (_) { origins.fault('PARSER_AUDIT_INCOMPLETE'); }
        if (!audit.trace) { origins.fault('PARSER_AUDIT_INCOMPLETE'); return ordinary.call(core, payload, pins); }
        audit.observed = true;
        // The actual parser is executed once. Its original exception escapes to
        // the unchanged Owner failure handler, never to a fallback parser.
        try { return parse.call(core, payload, audit.trace, pins); }
        finally {
            try { audit.parser = audit.trace.snapshot(); }
            catch (_) { origins.fault('PARSER_AUDIT_INCOMPLETE'); }
        }
    }
    // What an accepted answer told about the pinned message. It passes beside the comments: no occurrence, no disposition, no result.
    // Whoever takes it can change nothing here, also not by failing.
    function publishPins(ticket, messages, first, target = null, due = null) {
        if (!ticket.pins || revoked || phase === 'TERMINAL') return;
        const offsets = messages.map(message => message.replayOffsetMsec).filter(Number.isFinite), least = Math.min(target ?? Infinity, ...offsets);
        try {
            onPins({ source: originOwner, target: binding.targetId, mode: binding.mode, first, late: ticket.late === true, due, events: ticket.pins, messages: binding.mode === 'live' ? messages : null, latest: Math.max(0, ...messages.map(message => Number(message.timestampUsec) || 0)),
                from: Number.isFinite(least) ? least : null, to: offsets.length ? Math.max(...offsets) : null });
        } catch { /* It is only shown. */ }
        ticket.pins = null;
    }
    function noteLate(ticket) { try { ticket.late = !(clock.now() - ticket.notBefore <= 3000); } catch { ticket.late = true; } }
    function endPins() { try { if (typeof onPins === 'function') onPins({ source: originOwner, ended: true }); } catch { /* It is only shown. */ } }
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
        const preBegin=(privateReplay||ticket.liveNavigation||privateLive&&audit.preBegin?.interruption==='LIVE_BG_PAUSE')&&(revoked||pauseNoEmission?.ticket===ticket&&audit.preBegin?.operation===pauseNoEmission.key||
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
        const rejected=privateReplay&&!preBegin&&!alignment&&!discarded&&audit.rejected?.ticket===ticket&&complete&&revoked&&
            reason===audit.rejected.reason&&["REPLAY_NO_FRESH_CHAIN","REPLAY_ALIGNMENT_INVALID","REPLAY_COVERAGE_RESPONSE_INVALID"].includes(reason)&&!ticket.accepted&&origin===null&&
            audit.occurrences===null&&audit.observed&&audit.parser.unknownTail===false&&
            audit.rejected.normalizedOutputs===audit.parser.normalizedOutputs&&audit.rejected.portCurrent() ? audit.rejected : null;
        // Ended for good without an answer: never handed to the network, or given up by the browser, with nothing of it open here.
        const failed=(privateReplay||privateLive)&&revoked&&phase==='TERMINAL'&&!preBegin&&!alignment&&!discarded&&!rejected&&
            audit.preBeginRegistered&&['NONE','ENDED'].includes(ticket.request)&&!ticket.accepted&&!audit.observed&&!audit.trace&&
            !audit.parser&&origin===null&&audit.occurrences===null
                ? Object.freeze({ticket,owner:originOwner,binding,operation:audit.operation,epoch:audit.epoch}) : null;
        if (!complete&&!preBegin&&!discarded&&!failed) {
            origins.fault('PARSER_AUDIT_INCOMPLETE');
            if (audit.beginUnresolved||(privateReplay&&audit.preBeginRegistered)) readExit.fault();
        }
        const outcome = preBegin?(preBegin.outcome==='BEGIN_UNCOMMITTED_NO_EMISSION_PROVEN'?'BEGIN_UNCOMMITTED_NO_EMISSION_PROVEN':preBegin.outcome==='POST_BEGIN_NO_FETCH'?'POST_BEGIN_NO_FETCH_PROVEN':'PRE_BEGIN_NO_EMISSION_PROVEN'):alignment?'INITIAL_ALIGNMENT_DISCARDED':rejected?'REPLAY_REJECTED_DISCARDED':failed?'READ_FAILED_DISCARDED':discarded?(ticket.liveNavigation?'LIVE_SETTLED_DISCARDED':'REPLAY_SETTLED_DISCARDED'):ticket.accepted ? 'ACCEPTED'
            : ['READ_INVALIDATED', 'CURRENTNESS_INVALID'].includes(reason) ? 'STALE'
            : ['CANCELLED', 'CURSOR_SPENT_HIDDEN', 'REPLAY_TIMEOUT'].includes(reason) ? 'ABORTED'
            : 'NOT_ACCEPTED';
        const event = Object.freeze({ ticket, signal: audit.signal,
            owner: originOwner, document, binding, authorityBinding: audit.authorityBinding,
            acceptedOrigin: origin, occurrences: audit.occurrences, outcome, reason: ticket.accepted ? 'NONE' : reason,
            parser: audit.parser, parserObserved: audit.observed,
            coverage: failed?'ENDED_WITHOUT_ANSWER':discarded?'SETTLED_WITHOUT_PARSER':preBegin?'RETIREMENT_ONLY':complete ? 'COMPLETE' : 'INCOMPLETE',
            ...(preBegin?{preBegin}:alignment?{alignment}:rejected?{rejected}:discarded?{discarded}:failed?{failed}:{}) });
        const proof = Object.freeze({}), receipt = { kind: preBegin||alignment||rejected||discarded||failed?outcome:'AUDIT', state: 'PENDING', event };
        if (auditProofCount < Number.MAX_SAFE_INTEGER) auditProofCount++; else origins.fault('COUNTER_OVERFLOW');
        auditProofs.set(proof, receipt);
        if(pauseNoEmission?.ticket===ticket&&preBegin?.operation===pauseNoEmission.key&&
           preBegin.portCurrent===pauseNoEmission.portCurrent&&
           ['NO_EMISSION_COMMITTED','POST_BEGIN_NO_FETCH'].includes(preBegin.outcome))pauseNoEmission.proof=proof;
        if((preBegin||alignment||rejected||discarded||failed)&&activity&&!retirementAudit){
            retirementAudit={proof,activity};deferred=true;
        }else if(preBegin||alignment||rejected||discarded||failed)readExit.fault();
        if(failed)try{(privateReplay??privateLive).failed?.(ticket.invoked?ticket.token:undefined);}catch{}
        try {
            const returned = observeSource(() => audit.receive(event, proof));
            if (returned !== null && ['object', 'function'].includes(typeof returned)) { readExit.fault(); receipt.state = 'UNKNOWN'; origins.fault('PARSER_AUDIT_INCOMPLETE'); }
        }
        catch (_) { receipt.state = 'FAILED'; origins.fault('PARSER_AUDIT_RECEIVER_THROWN'); }
        finally {
            if (receipt.state === 'PENDING') receipt.state = (preBegin||alignment||rejected||discarded||failed||complete && outcome === 'ACCEPTED') &&
                origins.status().state === 'OBSERVING' && origin === origins.acceptedOrigin(ticket)
                ? 'FINAL_DELIVERED' : 'UNKNOWN';
        }
        const settled=audit.settlement;
        if(activity&&receipt.state==='FINAL_DELIVERED'&&outcome==='ACCEPTED'&&settled?.ticket===ticket&&
           settled.owner===originOwner&&settled.binding===binding&&settled.portCurrent()&&!revoked)
            cadencePredecessor=Object.freeze({...settled,earlySequential:ticket.cadenceShortened===true});
        if(privateReplay&&!preBegin)replay?.unsentClosed?.(ticket,false);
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
        (privateReplay??privateLive)?.ended?.(code);
        if(['CURRENTNESS_INVALID','CANCELLED','READ_INVALIDATED'].includes(code))markLiveNavigation(flight);
        revoked = true;
        pauseNoEmission=null;cadencePredecessor=null;
        const activity = readExit.producers.SOURCE_CALLBACK.begin(readRoot || terminalActivity);
        const previousTerminal = terminalActivity; terminalActivity = activity;
        readExit.seal();
        terminalizing = true;
        try {
        phase = 'TERMINAL'; reason = code;
        if(readyWaiter){const w=readyWaiter;readyWaiter=null;w.resolve(false);}
        if (bootstrap !== 'ACCEPTED') bootstrap = 'FAILED';
        if (permit !== 'CONSUMED') permit = 'INVALID';
        if (cursor) { cursor.state = 'INVALID'; cursor.value = null; }
        bootstrapChannel = null;
        context = null; spent.clear();
        notifyRevocation();
        clearTimer('deadline'); clearTimer('read');
        endPins();
        if (replay) replay.stop();
        retirePresentation();
        if (flight) {
            const ownerEnd=['REPLAY_SEEK_BEFORE_ADMISSION','REPLAY_PAUSED_IN_FLIGHT','REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE',
                'REPLAY_FOREGROUND_INVALID','REPLAY_FOREGROUND_SEEK'].includes(code)&&(flight.drain||code==='REPLAY_PAUSED_IN_FLIGHT')&&markReplayDrain(flight,flight.drain||'MEDIA_PAUSE');
            flight.valid=false;
            if(code!=='REPLAY_NAVIGATION_DRAIN'&&!ownerEnd)flight.drain=null;
            if(!flight.drain&&!Number.isFinite(flight.liveDeadline))try { flight.controller.abort(); } catch { /* Remains invalid. */ }
        }
        // A live request that is still open is judged at its own end.
        if (flight && !privateReplay && !flight.liveNavigation && flight.request!=='OPEN') finishParserAudit(flight);
        terminalFinalized = true;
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
        if(!privateReplay){
            const observation=gapInvalidated?'INVALID':sourceObservation();
            if(observation==='GAP'||gapSeen&&observation!=='INVALID'){
                if(!canResumeGap()){
                    terminal('CURRENTNESS_INVALID');
                    return null;
                }
                if(!gapSuspended){
                    gapSuspended=true;
                    clearTimer('read');
                    phase='PAUSED';
                }
                if(observation==='GAP')return null;
            }
            if(observation==='INVALID'){
                terminal('CURRENTNESS_INVALID');
                return null;
            }
            if(gapSuspended&&(observation!=='READY'||!resumeGap))return null;
        }
        let f;
        try { f = privateReplay ? readFacts() : readFacts(); } catch {
            terminal('CURRENTNESS_INVALID'); return null;
        }
        if (revoked || phase === 'TERMINAL') return null;
        if (!f || !Object.keys(binding).every(k => f[k] === binding[k]) || f.owned !== true || (!privateReplay && f.capability !== true) ||
            !associationCurrent(f) ||
            f.clockCurrent !== true || !['visible', 'ready', 'adActive', 'seeking'].every(k => typeof f[k] === 'boolean')) {
            terminal('CURRENTNESS_INVALID'); return null;
        }
        if(gapSuspended){
            if(!eligible(f))return null;
            if(!canResumeGap()){terminal('CURRENTNESS_INVALID');return null;}
            gapSuspended=false;
            gapSeen=false;
        }
        return f;
    }
    function associationCurrent(f) {
        if (binding.mode==='replay') return privateReplay?.validate(f,originOwner)===true;
        return true;
    }
    // Only positive playback closes a pause episode. The existing owner clock
    // is checked both at scheduling and by the transport before effects.
    let pausedAt=null, resumePending=false, holdState='PLAY';
    // gaps counts observed pause, hidden and ad intervals. A response dispatched
    // after the latest one drains its backlog, so only that dispatch can close it.
    let gaps=0, drainedGaps=0;
    function keepDisplay(ticket){
        if(ticket.presentationExpired&&!ticket.expiryFixed&&holdState==='PLAY'&&(accepted===0||gaps===drainedGaps)){
            ticket.presentationExpired=false;
        }
        ticket.gaps=gaps;
    }
    function liveWindow(f){
        if(!privateLive||bootstrap!=='ACCEPTED'||!f)return false;
        const interrupt=f.paused===true||f.seeking===true;
        if(interrupt||!f.visible||f.adActive){
            if(f.paused===true||!f.visible||f.adActive)gaps++;
            if(flight){
                flight.presentationExpired=true;
                if(flight.dispatch||f.paused===true||!f.visible)flight.expiryFixed=true;
            }
            if(interrupt)resumePending=true;
        }
        const timing=Number.isFinite(f.position)&&f.position>=0&&Number.isFinite(f.rate)&&f.rate>0;
        const main=f.visible===true&&f.ready===true&&f.adActive===false&&f.ended===false&&timing;
        if(main&&f.paused===false&&f.seeking===false){
            pausedAt=null;holdState='PLAY';return false;
        }
        if(f.paused===true&&!f.adActive&&pausedAt===null){
            pausedAt=time();
            if(pausedAt===null)return false;
        }
        if(!interrupt||!main||typeof f.paused!=='boolean'||typeof f.seeking!=='boolean'){
            holdState='WAIT';return false;
        }
        if(pausedAt!==null){
            const now=time();
            if(now===null){holdState='WAIT';return false;}
        }
        holdState=f.seeking?'SEEK_READ':'PAUSE_READ';
        return true;
    }
    let wasHidden=false, hiddenRead=false;
    const playingHidden=f=>privateLive&&bootstrap==='ACCEPTED'&&f&&!f.visible&&f.ready&&!f.adActive&&!f.seeking&&
        f.paused===false&&Number.isFinite(f.rate)&&f.rate>0&&Number.isFinite(f.position)&&f.position>=0;
    const mediaGap=f=>privateLive&&f&&f.visible&&(f.seeking||!f.ready)&&f.ended!==true&&!f.adActive;
    // Only an already pending Live admission can wait through an ad.
    // Never treat the ad as eligible or restart the original deadline.
    const pendingAd=f=>privateLive&&bootstrap==='PENDING'&&permit==='CONSUMED'&&
        f&&f.visible&&f.adActive&&!f.seeking;
    const eligible = f => f && f.visible && f.ready && !f.adActive && !f.seeking;
    function liveCommitCurrent() {
        if (revoked || phase === 'TERMINAL') return false;
        if (binding.mode !== 'live') return true;
        const f = facts();
        if (!f) return false;
        if (!f.visible && f.ready && !f.adActive && !f.seeking && cursor?.state === 'UNUSED') {
            clearTimer('read'); phase = 'HIDDEN'; return false;
        }
        if (!eligible(f)) { if(f&&(f.adActive||!f.ready)){clearTimer('read');phase='PAUSED';return false;} terminal('READ_INVALIDATED'); return false; }
        return !revoked && phase !== 'TERMINAL';
    }
    function isProductPresentationCurrent(value) {
        if (revoked || phase === 'TERMINAL' || bootstrap !== 'ACCEPTED' || checkingPresentation ||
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
        if (!eligible(f)) { if(mediaGap(f)&&f.seeking&&originalNow!==null&&t0!==null&&originalNow-t0>=5000){terminal('DEADLINE_EXPIRED');return false;} if(mediaGap(f)&&originalNow!==null&&t0!==null&&originalNow-t0>=0&&originalNow-t0<5000){return false;} terminal('CURRENTNESS_INVALID'); return false; }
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
    function synchronize(){
        try{return syncOwner();}finally{}
    }
    function syncOwner() {
        if (revoked || transportFence) return false;
        if (observingSource) { origins.fault('REENTRANT_OBSERVATION'); return false; }
        if (phase === 'TERMINAL') return false;
        const f = facts(true);
        if(privateLive){}
        if (!f) return false;
        if (bootstrap !== 'ACCEPTED') {
            if(permit==='CONSUMED'&&!eligible(f)){if(pendingAd(f)){}else if(mediaGap(f)){}else{terminal('CURRENTNESS_INVALID');}}
            return false;
        }
        if(privateLive){
            hiddenRead=!f.visible;
            if(f.ended===true&&!f.adActive){terminal('MEDIA_UNAVAILABLE');return false;}
            if(!f.visible){
                wasHidden=true;
            }else if(wasHidden){wasHidden=false;}
        }
        const continuing=liveWindow(f);
        if(revoked||phase==='TERMINAL')return false;
        if(readyWaiter){if(!f.adActive&&f.ready){const w=readyWaiter;readyWaiter=null;phase='READING';w.resolve(true);}return false;}
        if (replay) return replay.sync(f);
        if(flight&&(f.adActive||f.paused||f.seeking||!f.ready))flight.stood=true;
        if(continuing){
            phase=f.seeking?'PAUSED':'LIVE_PAUSE';
            if(flight)return false;
            if(!cursor||cursor.state!=='UNUSED'||spent.has(cursor.value)){terminal('CURSOR_UNAVAILABLE');return false;}
            armRead();return phase!=='TERMINAL';
        }
        if((f.adActive||!f.ready||privateLive&&f.seeking||(liveReadReplaced||privateLive)&&f.paused)){
            clearTimer('read');
            phase = privateLive && f.adActive === true && !f.seeking ? 'LIVE_AD' :
                privateLive && privateLive.parkableLivePause(f) ? 'LIVE_PAUSE' : 'PAUSED';
            return false;
        }
        if (f.adActive || f.seeking || !f.ready) { terminal('MEDIA_UNAVAILABLE'); return false; }
        if(!f.visible&&playingHidden(f)){
            if(flight)return false;
            if(!cursor||cursor.state!=='UNUSED'||spent.has(cursor.value)){terminal('CURSOR_UNAVAILABLE');return false;}
            phase='HIDDEN';armRead();return phase!=='TERMINAL';
        }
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
        const ticket = { id: ++nextTicket, valid: true, accepted: false, controller: null, request: 'NONE', token: current.value };
        flight = ticket; phase = 'READING'; attempts++;
        beginParserAudit(ticket, binding);
        try {
            ticket.controller = new Controller();
            const body = core.buildLiveChatReadRequest(context, current.value);
            if (!body) { terminal('INVALID_REQUEST'); return; }
            const encoded = body;
            const request = {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: encoded, credentials: 'omit', signal: requestSignal(ticket, ticket.controller.signal),
                ...(privateLive?{retirement:createRetirementBinding(ticket,null)}:{})
            };
            if (!currentFlight(ticket)) return;
            if(!await waitReady(ticket))return;
            if (privateLive) ticket.request = 'OPEN';
            // Asked for clearly after its time: hidden, an advertisement, a long pause. Only the pinned message looks at this.
            ticket.notBefore = current.notBefore; noteLate(ticket);
            const response = await transport('/youtubei/v1/live_chat/get_live_chat?prettyPrint=false', request);
            if (response.failure) ticket.request = 'ENDED';
            if(!await waitReady(ticket)){const discarded=readExit.producers.BODY_PARSE.begin(root);try{await response.json();ticket.request='ENDED';}finally{if(discarded)readExit.producers.BODY_PARSE.complete(discarded);}return;}
            if (!currentFlight(ticket)) return;
            if (!core.isSuccessfulHttpStatus(response.status)) { terminal(httpEnd(response)); return; }
            const bodyActivity = readExit.producers.BODY_PARSE.begin(readRoot);
            if (!bodyActivity) readExit.fault();
            try {
            const payload = await response.json();
            ticket.request = 'ENDED';
            if(!await waitReady(ticket))return;
            if (!currentFlight(ticket)) return;
            const validation = ticket.reloadValidation?.body.deref()===payload
                ? ticket.reloadValidation.check : core.validateLiveChatReadResponse(payload);
            if (!validation.ok) { terminal('INVALID_RESPONSE'); return; }
            const messageKeys = ['id', 'authorName', 'message', 'timestampUsec', 'authorPhoto', 'authorBadges',
                'badges', 'messageType', 'authorRole', 'messageRuns', 'authorExternalChannelId',
                'purchaseAmountText', 'sticker', 'colors', 'replayOffsetMsec'];
            const messages = parseResponse(ticket, origins && typeof core.fitLiveAnswer === 'function'
                ? core.fitLiveAnswer(payload, 1024 - origins.status().occurrences) : payload, 'live', true)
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
            if(privateLive)lastExplicit = ticket.reloadValidation || payload.continuationContents.liveChatContinuation.continuations.length!==1 ? null : validation.continuationInfo.timeoutMs;
            cursor = { state: 'UNUSED', value: next, notBefore };
            ticket.accepted = true;
            accepted++;
            if(privateLive&&ticket.gaps!==undefined)drainedGaps=ticket.gaps;
            const occurrences = captureOrigin(ticket, binding, messages);
            publishPins(ticket, messages, accepted === 1, null, validation.effectiveDelayMs);
            if(privateLive&&facts()?.visible===false){
                if(!revoked&&phase!=='TERMINAL'){
                    origins?.discard(occurrences,'TEMPORAL_REPLACED');
                }
                return;
            }
            if(privateLive){
                if(ticket.presentationExpired){
                    origins?.discard(occurrences,'TEMPORAL_REPLACED');return;
                }
            }
            if (!liveCommitCurrent()) return;
            origins?.liveHandoff(occurrences);
            if (!liveCommitCurrent()) return;
            if(privateLive&&resumePending){resumePending=false;}
            publishBatch(messages, occurrences); // Private future Presentation port; never raw cursor/context.
            } finally { if (bodyActivity) readExit.producers.BODY_PARSE.complete(bodyActivity); }
        } catch (error) { if(error?.localBodySettled===false)readExit.fault();else ticket.request='ENDED'; if (phase !== 'TERMINAL') terminal(error?.cut===true?'READ_CUT':'READ_FAILED'); }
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
    // Whether a later, separate READ makes sense: a busy server gets over it, a refusal does not.
    const httpEnd = response => ({RATE_LIMITED:'HTTP_BUSY',SERVER_ERROR:'HTTP_BUSY',DENIED:'HTTP_DENIED'})[response.failure] ?? 'HTTP_ERROR';
    function currentFlight(ticket, path) {
        if (revoked || phase === 'TERMINAL' || flight !== ticket || !ticket.valid || ticket.controller.signal.aborted) return false;
        if (!core.canScheduleNextRead({ generation: ticket.id, currentGeneration: nextTicket,
            revision: binding.revision, currentRevision: binding.revision,
            aborted: ticket.controller.signal.aborted, validationOk: true })) return false;
        const f = facts();
        if (replay && (privateReplay) && f && !replay.observe(f)) return false;
        if(privateLive&&f)liveWindow(f);
        if (!eligible(f)&&!(privateLive&&f?.visible&&f.ready&&!f.adActive&&f.seeking&&f.ended===false)&&!playingHidden(f)&&!(privateLive&&f&&!f.visible&&f.ready&&!f.seeking&&!f.adActive&&f.paused&&ticket.dispatch)) { terminal('READ_INVALIDATED'); return false; }
        if (replay && !replay.check(path || ticket.kind + '_RESPONSE')) return false;
        if (replay && !replay.current(f) && (path||!privateReplay||!replay.pausedResponse(ticket,f))) { terminal('READ_INVALIDATED'); return false; }
        return !revoked && phase !== 'TERMINAL';
    }
    function openBootstrap(channel) {
        if (revoked || phase === 'TERMINAL' || bootstrap !== 'CREATED' || !channel || typeof channel !== 'object') return null;
        const f = facts();
        if (!eligible(f)) {
            // Only existing local results: no repeated facts/media/clock evaluation.
            return null;
        } // Pre-permit WAIT; no election/clock consumed.
        if (replay && !replay.check('BOOTSTRAP')) return null;
        if (revoked || phase === 'TERMINAL' || bootstrap !== 'CREATED') return null;
        bootstrapChannel = channel; bootstrap = 'RESERVED';
                const original = channel;
        let modeTaken = false, takingMode = false;
        return Object.freeze({ operationId,
            waitingForLiveMedia(){
                if(!privateLive||revoked||phase==='TERMINAL'||bootstrapChannel!==original||bootstrap!=='PENDING')return false;
                const sample=facts();
                if(!mediaGap(sample)&&!pendingAd(sample))return false;
                const at=time();
                if(at===null||at<t0||at-t0>=5000)return false;
                return true;
            },
            takeModeCorroboration() {
                if ((revoked || modeTaken || takingMode) || bootstrapChannel !== original ||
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
                const permitFacts=facts();
                if(mediaGap(permitFacts)){return 'WAIT_MEDIA';}
                if (!eligible(permitFacts)) { terminal('CURRENTNESS_INVALID'); return false; }
                if (replay && !replay.check('BOOTSTRAP')) return false;
                const now = time(); if (now === null) return false;
                if (revoked || phase === 'TERMINAL' || bootstrap !== 'RESERVED' || permit !== 'UNUSED' || bootstrapChannel !== original) return null;
                // One atomic owner transition, before returning the private grant.
                permit = 'CONSUMED'; t0 = now; bootstrap = 'PENDING';
                try { deadlineTimer = timers.setTimeout(deadline, 5000); }
                catch { terminal('TIMER_FAILED'); return false; }
                return phase !== 'TERMINAL';
            },
            receive(raw) {
                if (bootstrapChannel !== original || !admissionWindow()) return false;
                const checked = validateEnvelope(raw);
                if (!checked.valid || checked.value.operationId !== operationId ||
                    !['tabId', 'frameId', 'documentId'].every(k => checked.value.route[k] === route[k]) ||
                    checked.value.result.status !== 'OK' || checked.value.result.mode !== binding.mode ||
                    checked.value.result.targetId !== binding.targetId) {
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
            abandonLiveFence(coordinator) {
                // Reacquire the cleanup-only presentation root before terminal seals readExit. That cleanup ends this owner first, so it
                // is told the reason: the connection was lost, and nobody cancelled.
                fenceAbandoned = !!privateLive && !!transportFence;
                if (privateLive && (transportFence?.suspension === 'LIVE_AD' || transportFence?.suspension === 'LIVE_PAUSE')) coordinator?.begin();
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
            ...(privateLive?{observeLiveNavigation,
                expireDisplay(){if(flight?.dispatch)flight.presentationExpired=true;},
                interruptedRead:f=>!revoked&&!transportFence&&phase!=='TERMINAL'&&!gapSuspended&&!gapSeen&&!gapInvalidated&&
                    !!flight&&flight.valid&&!flight.controller.signal.aborted&&liveWindow(f)
            }:{}),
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
        ...({noteObservation(value){
            if(revoked||phase==='TERMINAL')return;
            if(value==='GAP')gapSeen=true;
            else if(value==='INVALID'&&(gapSeen||gapSuspended))gapInvalidated=true;
        }, allowRead:()=>!revoked&&!transportFence&&phase!=='TERMINAL'&&!gapSuspended&&!gapSeen&&!gapInvalidated,
            allowScheduler:()=>!transportFence&&!pauseNoEmission&&!gapSeen&&!gapSuspended&&!gapInvalidated&&sourceObservation()==='READY'&&!revoked&&phase!=='TERMINAL'}), localReadExit: readExit.consumer, cancel: () => {
        revoked = true;
        if (observingSource) { notifyRevocation(); origins.fault('REENTRANT_OBSERVATION'); return false; }
        return terminal(fenceAbandoned ? 'CURRENTNESS_INVALID' : 'CANCELLED');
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
        let slot = null; const spares = [];
        let suspensionCandidate = null, adSeekPending = false, adSeekSince = null, pausedRecovery = null, awaiting = null, replacedOps = 0;
        let heldEnd = null, heldFrom = null, behind = false, behindCount = 0;
        let coverEnd = null, spentWindow = null;
        // ahead: the comments that were read ahead of a seek, kept only while it lasts. bridging: they are used again until the answer for the new position.
        // shownTo: the last offset that was handed on meanwhile. coverFrom: where a first answer begins that did not reach the start. gaps: the last offsets before comments that were dropped for the limit.
        let ahead = null, bridging = false, shownTo = null, coverFrom = null, gaps = [];
        // main: the last known position of the content. move: a change of it that no recovery has answered yet.
        // playMs counts the time outside ads. adSince: an ad was seen since the last recovery.
        let main = null, other = null, move = null, adSince = false, playMs = 0, trackedAt = null, trackedAd = false, wasSeeking = false;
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
        function mediaTimed(f) {
            return !!f && Number.isFinite(f.duration) && f.duration > 0 && core.validatePlayerSeekOffset(f.currentTime, f.duration) !== null &&
                Number.isFinite(f.playbackRate) && f.playbackRate > 0 && typeof f.ended === 'boolean';
        }
        // Reads the record only. It allows keeping, never using: every use still passes the full inspection.
        function unusedNow(value, token) {
            if (!value || typeof token !== 'string' || revoked || phase === 'TERMINAL' || !registry || registry.ever(token) ||
                !control.isOwnerPolicyContextCurrent(policyContext)) return false;
            const record = control.authoritySnapshot(value, b);
            return record.authorityCurrent === true && record.authorityState === 'OBSERVED_UNUSED' && record.authorityKind === 'REANCHOR';
        }
        function retained() { return privateReplay ? unusedNow(seekAuthority, seekAuthorityToken) : available(seekAuthority, 'REANCHOR'); }
        function dropSpares() { for (const s of spares.splice(0)) invalidate(s.authority); }
        // The authority that is replaced: kept as the spare when it is unused, ended otherwise.
        function shelve() {
            if (privateReplay && retained()) {
                spares.push({ authority: seekAuthority, token: seekAuthorityToken });
                while (spares.length > 8) invalidate(spares.shift().authority);
            } else invalidate(seekAuthority);
            seekAuthority = null; seekAuthorityToken = null;
        }
        function hasSpare() { return spares.some(s => unusedNow(s.authority, s.token)); }
        function promoteSpare() {
            if (!privateReplay || retained()) return false;
            while (spares.length) {
                const s = spares.pop();
                if (!unusedNow(s.authority, s.token)) { invalidate(s.authority); continue; }
                seekAuthority = s.authority; seekAuthorityToken = s.token;
                return true;
            }
            return false;
        }
        // A consumed recovery request that has not been handed to the network. Whether it really was not is proven later.
        function unsentConsumed(ticket) {
            return !!privateReplay && ticket?.kind === 'REANCHOR' && ticket.valid && !ticket.accepted && !ticket.dispatch && !ticket.invoked &&
                parserAudits.get(ticket)?.preBeginRegistered === true && hasSpare();
        }
        // An interrupted request without a dispatch that only waits for its own closing.
        function closingFlight() {
            return !!privateReplay && !!flight && !flight.valid && !flight.accepted && !flight.dispatch && !!parserAudits.get(flight)?.preBeginInterruption;
        }
        function awaitUnsent(ticket, reason) {
            awaiting = { ticket, reason, at: time(), token: null, unsent: 'PENDING' };
        }
        function unsentClosed(ticket, proven) {
            if (awaiting?.ticket !== ticket || awaiting.unsent !== 'PENDING' || revoked) return;
            awaiting.unsent = proven ? 'PROVEN' : 'FAILED';
            void Promise.resolve().then(() => { if (!revoked && !flight && phase !== 'TERMINAL') synchronize(); });
        }
        function releaseOnPause(f) {
            if (!privateReplay || !flight || !f || !associationCurrent(f)) return false;
            if (!flight.valid) return closingFlight() && (retained() || awaiting !== null);
            if (state.phase !== 'REANCHORING' || !unsentConsumed(flight)) return false;
            const ticket = flight, reason = recovery?.reason || 'SEEK';
            parserAudits.get(ticket).preBeginInterruption ??= 'MEDIA_PAUSE';
            ticket.valid = false; recovery = null; kind = 'SEQUENTIAL'; authority = null; grant = null;
            try { ticket.controller.abort(); } catch { /* Ticket remains invalid. */ }
            awaitUnsent(ticket, reason);
            return true;
        }
        // ---- SLOT. What this owner knows of the shared read slot: its own last settlement. Another tab is not seen here;
        // the claim in the Worker stays the only decision.
        function noteClaimed(ticket) {
            const now = time();
            if (slot && now !== null && now < slot.free) { slot.early = true; ticket.slotEarly = true; }
        }
        function noteSettled(ticket, payload) {
            try {
                const valid = core.validateReplayChatReadResponse(payload, null), now = time();
                if (!valid.ok || now === null || !Number.isFinite(valid.effectiveDelayMs)) return;
                const free = now + valid.effectiveDelayMs;
                slot = slot?.early && ticket.slotEarly ? { free: Math.max(slot.free, free), early: true } : { free, early: false };
            } catch { slot = null; }
        }
        // The time until the slot can be free, or null. The one early read after an ordinary answer is not held back.
        function slotDue(now) {
            if (!privateReplay || !slot || !recovery || recovery.reason === 'COVERAGE_HOLE' || !(slot.free > now)) return null;
            const p = cadencePredecessor;
            if (recovery.reason !== 'INITIAL_ALIGNMENT' && !slot.early && p?.ticket.id === nextTicket && p.owner === originOwner && p.binding === binding && p.portCurrent()) return null;
            return Math.min(slot.free, now + 60000);
        }
        // The first authority, never consumed and with nothing sent.
        function bootstrapUnused() {
            return !!privateReplay && kind === 'BOOTSTRAP' && !!authority && !grant && !flight && !seekAuthority && attempts === 0 &&
                !revoked && phase !== 'TERMINAL' && state.phase === 'BOOTSTRAPPING';
        }
        // The first request while it only waits for the shared slot: nothing was sent, and it names no position. An interruption
        // leaves it as it is. It is not claimed again before the video plays on, and then it starts at the position of that time.
        function bootstrapWaiting() {
            return !!privateReplay && flight?.kind === 'BOOTSTRAP' && flight.valid && !flight.accepted && !flight.dispatch && !flight.invoked &&
                !flight.controller?.signal.aborted && !revoked && phase !== 'TERMINAL' && state.phase === 'BOOTSTRAPPING' &&
                ['PENDING', 'NO_DEBIT'].includes(parserAudits.get(flight)?.claimStatus);
        }
        // A recovery request that only waits for the shared slot, when nothing unused is left to recover with after it. Nothing was sent.
        // An interruption leaves it too. It is not claimed again before the video plays on, and then it asks for the position of that time.
        function reanchorWaiting() {
            return !!privateReplay && flight?.kind === 'REANCHOR' && flight.valid && !flight.accepted && !flight.dispatch && !flight.invoked &&
                !flight.controller?.signal.aborted && !revoked && phase !== 'TERMINAL' && state.phase === 'REANCHORING' && recovery !== null &&
                ['PENDING', 'NO_DEBIT'].includes(parserAudits.get(flight)?.claimStatus) && !retained() && !hasSpare();
        }
        function requestWaiting() { return bootstrapWaiting() || reanchorWaiting(); }
        function holdRequest(f) {
            const first = !flight.held;
            flight.held = true; flight.calm = null; clearTimer('read'); cancelWake();
            if (flight.kind !== 'REANCHOR' || f.visible && !f.adActive && !f.seeking) return;
            const sought = f.visible && !f.adActive && f.seeking;
            if (sought && !flight.sought) seekEpoch++;
            flight.sought = sought;
            const reason = sought || recovery.reason === 'SEEK' ? 'SEEK' : f.adActive ? 'AD_EXIT' : recovery.reason === 'AD_EXIT' ? 'AD_EXIT' : 'FOREGROUND';
            if (foregroundActive) { foregroundActive = false; foregroundResult = sought ? 'SEEK_ABORTED' : f.adActive ? 'AD_ACTIVE' : 'REHIDDEN_ABORTED'; }
            if (first || recovery.reason !== reason) clearPending();
            recovery = Object.freeze({ reason, epoch: seekEpoch, video: binding.video, after: null });
        }
        // Whether a held request still has to rest after the interruption.
        function settling(ticket) {
            if (ticket !== flight || !flight?.held) return false;
            const f = facts();
            if (!f || ticket !== flight) return false;
            if (requestWaiting() && !interrupted(f)) restartHeld(f);
            return flight?.held === true && requestWaiting();
        }
        // The position of a request that was held, as it is when its turn has come. undefined: it was not held, and keeps the one it has.
        function aim(ticket) {
            if (!ticket.aims) return undefined;
            const f = facts(), at = f && ticket === flight && ticket.valid && !interrupted(f) ? core.validatePlayerSeekOffset(f.currentTime, f.duration) : null;
            if (at === null || !recovery || phase === 'TERMINAL') return null;
            ticket.aims = false; lastReanchor = recovery.reason;
            ticket.moved = movedFor(recovery.reason, f.currentTime); ticket.movedEpoch = seekEpoch;
            ticket.aimed?.(at, recovery.reason);
            return at;
        }
        function interrupted(f) { return !f.visible || f.adActive || f.seeking || f.paused; }
        function bootstrapHeld(ticket) {
            if (ticket !== flight || !requestWaiting()) return false;
            const f = facts();
            if (!f || !requestWaiting() || !associationCurrent(f) || !interrupted(f)) return false;
            holdRequest(f);
            return true;
        }
        function restartHeld(f) {
            if (!flight?.held || interrupted(f) || !f.ready || f.ended) return;
            const at = core.validatePlayerSeekOffset(f.currentTime, f.duration);
            const now = time();
            if (at === null || now === null) return;
            // As after any seek, 1500 ms must pass without another interruption before its turn is asked for.
            flight.calm ??= now;
            if (now - flight.calm < 1500) return;
            if (flight.kind === 'REANCHOR') { flight.held = flight.sought = false; flight.aims = true; phase = 'READING'; return; }
            flight.held = false; start = f.currentTime; initialTarget = at; flight.sentAt = time(); phase = 'READING';
        }
        let asking = false;
        function available(value, type) {
            // While the media time is not known nothing can be used, and asking would end the policy context.
            // Reading the facts can end the owner, which must not ask again.
            if (privateReplay) {
                if (asking || !value || phase === 'TERMINAL') return false;
                asking = true;
                try { if (!mediaTimed(facts())) return false; } finally { asking = false; }
            }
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
                    targetIdentity: 'SUPPORTED',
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
        function authorize(value, type, f, generation = null) {
            if (revoked || !capability(type, f)) return null;
            const result = control.authorizeAuthorityRequest({ authority: value, expectedKind: type,
                currentBinding: b, consumedRegistry: registry, generation });
            consumedCount = registry.snapshot().consumedCount;
            return result.ok ? result.grant : null;
        }
        // After the ad, a seek that never reports its end cannot hold the authority. 5000 ms after the end of the ad
        // the kept authority ends, and the seek then stops safely when its recovery would need it. While the ad lasts nothing is read,
        // so the wait is counted from the first sight of the ended ad. Returns true when the wait is over.
        // A recovery after the background that is still only reserved: the authority is unused and nothing was sent.
        // A seek or an ad in this wait then keeps it as after any other unsent reservation, instead of ending it.
        function unsentForeground() {
            return foregroundActive && recovery?.reason === 'FOREGROUND' && kind === 'REANCHOR' && !flight && !!seekAuthority &&
                authority === seekAuthority && retained();
        }
        // A recovery reserved and not sent: the same unused authority of the current owner, document, source and video,
        // no request, grant, flight or open pause row, and the policy context still current. Anything else is not held.
        function unsentReservation(f) {
            return kind === 'REANCHOR' && !!recovery && (!flight || drainingRecovery() || closingFlight()) && !grant && !pauseNoEmission && !revoked && phase !== 'TERMINAL' &&
                !!seekAuthority && authority === seekAuthority && retained() &&
                recovery.video === binding.video && !!f && associationCurrent(f) && control.isOwnerPolicyContextCurrent(policyContext);
        }
        // Ends the reservation and its timer and keeps the unused authority. Nothing is sent, used, reissued or extended here.
        function holdReservation() {
            const reason = recovery.reason;
            clearTimer('read'); cancelWake();
            recovery = null; kind = 'SEQUENTIAL'; authority = null; grant = null;
            if (foregroundActive) { foregroundActive = false; foregroundResult = 'PAUSE_HELD'; }
            return reason;
        }
        // A dispatched request without an answer that the existing drain keeps to its own end within its original deadline.
        function drainingRecovery() {
            return !!privateReplay && !!flight && !flight.valid && !!flight.drain && !flight.accepted &&
                flight.dispatch?.portCurrent() === true && !flight.controller.signal.aborted && withinReplayDeadline(flight) &&
                !revoked && phase !== 'TERMINAL' && control.isOwnerPolicyContextCurrent(policyContext);
        }
        // The one latest recovery. A later operation replaces its reason and time; nothing is queued or sent here.
        function awaitRecovery(reason) {
            if (awaiting && (awaiting.unsent || !flight && typeof awaiting.token === 'string') && !revoked && phase !== 'TERMINAL') { awaiting.reason = reason; awaiting.at = time(); }
            else if (!drainingRecovery()) return false;
            else if (awaiting && awaiting.ticket === flight) { awaiting.reason = reason; awaiting.at = time(); }
            else awaiting = { ticket: flight, reason, at: time(), token: null };
            if (replacedOps < 1000000) replacedOps++;
            return true;
        }
        function recoverOrAwait(reason, f) {
            if (!retained() && !recovery && kind !== 'REANCHOR' && !!f && associationCurrent(f) &&
                (awaiting !== null || drainingRecovery()) && awaitRecovery(reason)) { clearPending(); return true; }
            return queueRecovery(reason, f);
        }
        // A pause while a recovery is dispatched and unanswered: the same drain as a seek. Not dispatched: no answer can come, still a stop.
        function drainOnPause(f) {
            if (!privateReplay || !flight || flight.accepted || !f || !associationCurrent(f)) return false;
            if (!flight.valid) return !!flight.drain && drainingRecovery();
            if (!(flight.kind === 'REANCHOR' && state.phase === 'REANCHORING' || flight.kind === 'BOOTSTRAP' && state.phase === 'BOOTSTRAPPING') ||
                !markReplayDrain(flight, 'MEDIA_PAUSE')) return false;
            const reason = recovery?.reason || 'SEEK';
            flight.valid = false; recovery = null; kind = 'SEQUENTIAL'; authority = null; grant = null;
            return awaitRecovery(reason);
        }
        // The next authority from the drained answer only: its continuation is kept for the one latest recovery. Nothing is created here.
        function adoptDrainedAuthority(ticket, payload) {
            try {
                if (!privateReplay || awaiting?.ticket !== ticket || flight !== ticket || ticket.valid || !ticket.drain || ticket.accepted ||
                    revoked || phase === 'TERMINAL' || ticket.controller.signal.aborted || !withinReplayDeadline(ticket) ||
                    ticket.dispatch?.portCurrent() !== true || !control.isOwnerPolicyContextCurrent(policyContext)) return;
                const proof = parserAudits.get(ticket)?.discarded;
                if (proof?.ticket !== ticket || proof.owner !== originOwner || proof.binding !== binding || proof.portCurrent() !== true) return;
                const valid = core.validateReplayChatReadResponse(payload, null);
                if (!valid.ok) return;
                const list = payload.continuationContents.liveChatContinuation.continuations;
                if (!Array.isArray(list) || list.filter(entry => Object.hasOwn(entry ?? {}, 'playerSeekContinuationData')).length !== 1) return;
                const token = core.extractPlayerSeekContinuation(payload);
                const {utf8Bytes} = require('./bootstrap-contract.js');
                const {READ_REQUEST_POLICY} = require('./request-body-guard.js');
                const bytes = typeof token === 'string' ? utf8Bytes(token) : null;
                if (bytes === null || bytes > READ_REQUEST_POLICY.continuation || registry.ever(token) || token === seekAuthorityToken ||
                    token === valid.continuationInfo?.continuation) return;
                awaiting.token = token; if (ticket.kind === 'BOOTSTRAP') replaySeekEvidence = true;
            } catch { /* No authority. */ }
        }
        // The one creation, at the final position. Every condition of the policy for creation is checked first; when one is not met
        // (a pause, an ad, the background, a seek) the continuation stays kept and nothing is created or sent.
        function adoptHeld(f) {
            try {
                if (awaiting?.unsent) {
                    if (awaiting.unsent === 'PENDING') return 'WAIT';
                    if (awaiting.unsent !== 'PROVEN' || flight || revoked || phase === 'TERMINAL' || bootstrap !== 'ACCEPTED' ||
                        !control.isOwnerPolicyContextCurrent(policyContext)) return 'NONE';
                    if (!f || f.paused || f.adActive || f.seeking || !f.visible || !eligible(f) || !associationCurrent(f) ||
                        f.video !== binding.video || !capability('REANCHOR', f)) return 'WAIT';
                    return promoteSpare() ? 'ADOPTED' : 'NONE';
                }
                const token = awaiting?.token;
                if (typeof token !== 'string' || flight || revoked || phase === 'TERMINAL' || bootstrap !== 'ACCEPTED' ||
                    !control.isOwnerPolicyContextCurrent(policyContext)) return 'NONE';
                if (!f || f.paused || f.adActive || f.seeking || !f.visible || !eligible(f) || !associationCurrent(f) ||
                    f.video !== binding.video || !capability('REANCHOR', f)) return 'WAIT';
                awaiting.token = null;
                if (registry.ever(token) || token === seekAuthorityToken) return 'NONE';
                const candidate = make('REANCHOR', token);
                if (!candidate || !available(candidate, 'REANCHOR')) { invalidate(candidate); return 'NONE'; }
                shelve(); seekAuthority = candidate; seekAuthorityToken = token; replaySeekEvidence = true;
                return 'ADOPTED';
            } catch { return 'NONE'; }
        }
        function adSeekExpire() {
            const now = time();
            if (now === null) return true;
            if (adSeekSince === null) { adSeekSince = now; return false; }
            if (now - adSeekSince < 5000) return false;
            adSeekPending = false; adSeekSince = null; suspensionCandidate = null;
            if (seekAuthority && !(privateReplay && retained())) { const kept = seekAuthority; seekAuthority = null; invalidate(kept); }
            return true;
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
                const drain=markReplayDrain(flight,interruption), unsent = !drain && unsentConsumed(flight);
                flight.valid = false;
                if(!drain){
                    try { flight.controller.abort(); } catch { /* Ticket remains invalid. */ }
                    if (unsent && !retained()) awaitUnsent(flight, interruption === 'AD_ENTER' ? 'AD_EXIT' : interruption === 'HIDDEN_ENTER' ? 'FOREGROUND' : 'SEEK');
                }
                else if (!retained()) awaitRecovery(interruption === 'AD_ENTER' ? 'AD_EXIT' : interruption === 'HIDDEN_ENTER' ? 'FOREGROUND' : 'SEEK');
            }
            // The flight lock is retained until its own finalizer. Nothing can
            // restore a consumed grant or start a parallel recovery request.
        }
        // Only comments of an ordinary stretch without any move of the position, and never what a recovery has already replaced.
        function holdsStretch(f) {
            return !!privateReplay && !seekObserved && !f.seeking && !move && Array.isArray(pending) && (Number.isFinite(heldEnd) ||
                ['READING', 'BUFFER_PAUSED'].includes(state.phase) && kind === 'SEQUENTIAL' && (!flight || flight.kind === 'SEQUENTIAL') &&
                pending.length > 0 && Number.isFinite(coverEnd));
        }
        // What was read ahead, taken out at the start of a seek. Only from an ordinary stretch that is known, or from one that is already used again.
        function setAhead() {
            if (!privateReplay || !origins || !main || other || Number.isFinite(heldEnd) || !Array.isArray(pending) || !pending.length ||
                !Array.isArray(pendingOrigins) || pendingOrigins.length !== pending.length || !Number.isFinite(coverEnd) ||
                !(bridging || kind === 'SEQUENTIAL' && ['READING', 'BUFFER_PAUSED'].includes(state.phase))) return;
            const from = main.at * 1000;
            ahead = { pending, origins: pendingOrigins, from: Math.max(from, coverFrom ?? 0), end: Math.min(coverEnd, ...gaps.filter(at => at >= from)), gaps, coverFrom };
            pending = []; pendingOrigins = [];
        }
        function dropAhead(old, reason = 'TEMPORAL_REPLACED') {
            if (!old) return;
            replaced += old.pending.length;
            origins.discard(old.origins, reason);
        }
        // Forward into what was already read without a gap: these comments are shown at their times until the answer for the new position.
        // Only the display goes on. The read for the new position is the same, at the same time.
        function useAhead(old, f) {
            const at = f.currentTime * 1000;
            if (!old || pending.length || recovery?.reason !== 'SEEK' || awaiting !== null || !Number.isFinite(at) || at < old.from || at >= old.end) { dropAhead(old); return; }
            const past = old.pending.map(message => !(message.replayOffsetMsec >= at));
            dropAhead({ pending: old.pending.filter((_, i) => past[i]), origins: old.origins.filter((_, i) => past[i]) });
            pending = old.pending.filter((_, i) => !past[i]); pendingOrigins = old.origins.filter((_, i) => !past[i]);
            ({ gaps, coverFrom } = old); bridging = true;
        }
        // seeking: what was read ahead stays set aside. joining: what was already handed on for the new position stays with the display.
        function clearPending(keep = false, { seeking = false, joining = false } = {}) {
            recoveredRunway=null;
            if (!joining) retirePresentation();
            if (!seeking) { const old = ahead; ahead = null; dropAhead(old); }
            bridging = false; shownTo = null;
            paused = false; deferred = false; behind = false;
            if (keep) { heldFrom = main?.at ?? null; if (heldEnd === null) { heldEnd = coverEnd; } }
            else {
            const removedOrigins = pendingOrigins;
            pendingOrigins = []; heldEnd = null; heldFrom = null; gaps = []; coverFrom = null;
            replaced += pending.length; pending = [];
            if (origins && removedOrigins?.length) origins.discard(removedOrigins, 'TEMPORAL_REPLACED');
            }
            early = false; resumeRead = false; episode = false; budget = 0; suppression = 'CLEAR'; runway = 'UNKNOWN';
            coverageEpisode = core.transitionReplayCoverageHoleEpisode(coverageEpisode, 'INVALIDATED');
        }
        // The last offset of a list of comments, or null when there is none.
        function lastOffset(list) {
            let end = null;
            for (const m of Array.isArray(list) ? list : []) if (Number.isFinite(m?.replayOffsetMsec) && (end === null || m.replayOffsetMsec > end)) end = m.replayOffsetMsec;
            return end;
        }
        // A refused answer that was settled on the current port and parsed completely, before any comment was taken.
        function rejectAudit(ticket, messages, code) {
            if (!privateReplay || !Array.isArray(messages)) return;
            const audit = parserAudits.get(ticket);
            if (audit && !audit.rejected && audit.settlement?.ticket === ticket && audit.settlement.portCurrent() && audit.observed &&
                audit.parser?.state === 'COMPLETE' && audit.parser.unknownTail === false && audit.parser.normalizedOutputs === messages.length &&
                !ticket.accepted && audit.occurrences === null)
                audit.rejected = Object.freeze({ ...audit.settlement, normalizedOutputs: messages.length, reason: code });
        }
        // An answer with no chat action at all: a stretch without comments, not a misplaced answer.
        function quietAnswer(payload, messages) {
            const actions = payload?.continuationContents?.liveChatContinuation?.actions;
            return Array.isArray(actions) && actions.length === 0 && Array.isArray(messages) && messages.length === 0;
        }
        // Whether a position cannot be reached from a known one by playing on.
        function displaced(from, at, below, above, still = from.paused) {
            return at < from.at - below || at > from.at + (still ? 0 : (playMs - from.ms) / 1000 * Math.max(from.rate, lastRate ?? 1)) + above;
        }
        // Whether the video did no more than play on since the first read was sent: a jump to the place of the last visit may come without a seek.
        function playedOn(ticket) {
            const f = facts(), now = time();
            return !!f && now !== null && Number.isFinite(ticket.sentAt) && !f.seeking && !seekObserved && !move && f.currentTime >= start &&
                f.currentTime <= start + (now - ticket.sentAt) / 1000 * Math.max(f.playbackRate, lastRate ?? 1) + 1;
        }
        // Reads the state of the owned video only. It decides nothing here and sends nothing.
        function trackPosition(f) {
            if (!privateReplay) return;
            const at = f.currentTime, now = time();
            if (now === null || !Number.isFinite(at)) return;
            if (trackedAt !== null && !trackedAd && !f.adActive) playMs += now - trackedAt;
            trackedAt = now; trackedAd = f.adActive;
            if (f.adActive) {
                // The video shows the time of the ad. Only that a seek was seen is kept, with the position before the ad.
                adSince = true; other = null; wasSeeking = false;
                if (f.seeking && !move && main) move = Object.freeze({ base: main });
                return;
            }
            const rate = Number.isFinite(f.playbackRate) && f.playbackRate > 0 ? f.playbackRate : 1;
            const here = Object.freeze({ at, ms: playMs, paused: f.paused === true, rate });
            if (f.seeking || wasSeeking) {
                // A new object for each change: an answer to an older one opens nothing.
                if (main && displaced(main, at, 0.001, main.paused ? 0.001 : 0.1)) move = Object.freeze({ base: move?.base ?? main });
                wasSeeking = f.seeking;
                if (f.seeking || f.ready !== true) return;
                main = here; other = null; return;
            }
            if (f.ready !== true || f.ended !== false) return;
            // A jump without a seek is not a proof. It is taken over as the known position after one second of playing on from it.
            if (main && displaced(main, at, 0.5, 1, false)) {
                if (!other || displaced(other, at, 0.5, 1, false)) other = here;
                else if (playMs - other.ms >= 1000) { main = here; other = null; }
                return;
            }
            main = here; other = null;
        }
        // The change of the position that this recovery request answers, or null. After an ad the target must differ from the position
        // before it, since the changes seen around an ad may be those of the ad.
        function movedFor(reason, at) {
            if (!move || !["SEEK","AD_EXIT","FOREGROUND"].includes(reason)) return null;
            if (adSince && !displaced(move.base, at, 1, 1, false)) return null;
            return move;
        }
        // Everything the new generation needs, checked at the answer. Nothing is switched here.
        function openGeneration(ticket, requestGrant) {
            const proof = parserAudits.get(ticket)?.settlement;
            if (ticket.moved !== move || ticket.movedEpoch !== seekEpoch || flight !== ticket || !ticket.valid ||
                proof?.ticket !== ticket || proof.owner !== originOwner || proof.binding !== binding || proof.portCurrent() !== true) return null;
            return control.prepareReplayGeneration({ grant: requestGrant, currentBinding: b, consumedRegistry: registry });
        }
        // The one recovery after a spent sequential read waits until the position has passed the window that was already read.
        // Only the time of its single use moves; its authority, its checks before sending and its one use are unchanged.
        function deferDue(f) {
            const after = recovery?.after;
            if (kind !== 'REANCHOR' || !Number.isFinite(after) || flight || !f || !Number.isFinite(f.currentTime) ||
                !Number.isFinite(f.playbackRate) || f.playbackRate <= 0) return false;
            const left = after - f.currentTime * 1000, now = time();
            if (!(left > 0) || now === null) return false;
            due = Math.max(due ?? now, now + Math.min(left / f.playbackRate, 60000));
            return true;
        }
        function queueRecovery(reason, f, resume = false, from = null) {
            if (recovery || kind === 'REANCHOR') { return false; }
            promoteSpare();
            if (!available(seekAuthority, 'REANCHOR') || !capability('REANCHOR', f)) {
                terminal('REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE'); return false;
            }
            invalidate(authority); authority = seekAuthority; grant = null;
            const back = Number.isFinite(heldFrom) && Number.isFinite(f?.currentTime) && f.currentTime < heldFrom - 2;
            const spent = Number.isFinite(heldEnd) && !back ? heldEnd : spentWindow;
            const after = reason !== 'SEEK' && !(move && !adSince && ["SEEK","AD_EXIT","FOREGROUND"].includes(reason)) && Number.isFinite(spent) && Number.isFinite(f?.currentTime) &&
                spent + 250 > f.currentTime * 1000 ? spent + 250 : null;
            recovery = Object.freeze({ reason, epoch: seekEpoch, video: binding.video, after });
            // Only the time of the first use moves. The authority, its checks before sending and its one use are unchanged;
            // a seek during the wait aborts the unsent reservation and the next completed seek reserves the same unused authority.
            const settle = resume || ['SEEK', 'AD_EXIT', 'FOREGROUND'].includes(reason);
            kind = 'REANCHOR'; due = time(); if (settle && due !== null) due = Number.isFinite(from) ? Math.max(due, from + 1500) : due + 1500;
            awaiting = null;
            const deferred = after !== null && deferDue(f);
            if (deferred && Number.isFinite(heldEnd) && !back && ['AD_EXIT', 'FOREGROUND'].includes(reason)) start = f.currentTime;
            if (reason !== 'COVERAGE_HOLE' && !deferred) clearPending();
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
            if (unsentReservation(f)) holdReservation();
            pausedRecovery = null;
            const suspended = state.phase === 'SUSPENDED' && ['AD', 'HIDDEN'].includes(state.suspendedReason), keep = holdsStretch(f);
            const retain = privateReplay ? retained() : (suspended && holdsSuspension(f)) || deferRecoveryInspection(f) ||
                (available(seekAuthority, 'REANCHOR') && !f.seeking && (!foregroundActive || unsentForeground()));
            if (retain && (privateReplay ? f.ended === false && !pauseNoEmission : suspended ? holdsSuspension(f) : canHoldSuspension(f))) suspensionCandidate = seekAuthority;
            else suspensionCandidate = null;
            abortActive(reason==='HIDDEN'?'HIDDEN_ENTER':'AD_ENTER'); clearPending(keep); recovery = null; kind = 'SEQUENTIAL';
            if (!retain) { if (seekAuthority) { invalidate(seekAuthority); seekAuthority = null; } }
            if (foregroundActive) { foregroundActive = false; foregroundResult = reason === 'AD' ? 'AD_ACTIVE' : 'REHIDDEN_ABORTED'; }
            seekObserved = false;
            if (!event(reason === 'HIDDEN' ? 'HIDDEN_ENTER' : 'AD_ENTER', {
                privateReplayRetainsReanchor: !!privateReplay && retain && seekAuthority !== null
            })) return false;
            phase = reason === 'HIDDEN' ? 'HIDDEN' : 'AD'; return false;
        }
        function observe(f) {
            if (!privateReplay) return true;
            if (!f || phase === 'TERMINAL') return false;
            trackPosition(f);
            if (phase === 'TERMINAL') return false;
            if (bootstrapUnused() && (!f.visible || f.adActive || f.seeking)) {
                clearTimer('read'); cancelWake();
                phase = !f.visible ? 'HIDDEN' : f.adActive ? 'AD' : 'SEEKING';
                return false;
            }
            if (requestWaiting() && (!f.visible || f.adActive || f.seeking)) {
                holdRequest(f);
                phase = !f.visible ? 'HIDDEN' : f.adActive ? 'AD' : 'SEEKING';
                return false;
            }
            restartHeld(f);
            if (lastRate !== null && lastRate !== f.playbackRate) {
                event('PLAYBACK_RATE_CHANGED');
                if (Number.isFinite(recovery?.after) && !flight) { clearTimer('read'); due = time(); deferDue(f); }
            }
            lastRate = f.playbackRate;
            // Hidden dominates ad; arrival of a public notification never
            // supplies either fact, the seek epoch, or an Authority grant.
            if (!f.visible) {
                adSeekPending = false; adSeekSince = null;
                if (f.seeking && !retained()) { suspensionCandidate = null; if (seekAuthority) { invalidate(seekAuthority); seekAuthority = null; } }
                return suspend('HIDDEN', f);
            }
            if (f.adActive) {
                // Reading and drawing stop at once; what to keep is decided when the seek of the ad has settled.
                if (f.seeking && state.phase !== 'SUSPENDED') {
                    if (unsentForeground()) { foregroundActive = false; foregroundResult = 'AD_ACTIVE'; }
                    abortActive('AD_ENTER'); clearPending(); recovery = null; kind = 'SEQUENTIAL'; phase = 'AD';
                    if (!adSeekPending) { adSeekPending = true; }
                    adSeekSince = null;
                    return false;
                }
                if (adSeekPending) { adSeekPending = false; adSeekSince = null; }
                if (state.phase === 'SUSPENDED' && state.suspendedReason === 'HIDDEN') {
                    if (holdsSuspension(f) || privateReplay && (retained() || awaiting !== null)) return false;
                    suspensionCandidate = null;
                    if (seekAuthority) { invalidate(seekAuthority); seekAuthority = null; }
                    event('VISIBLE_ENTER', { adActive: true, recoveryEligible: false });
                    phase = 'AD'; return false;
                }
                return suspend('AD', f);
            }
            if (adSeekPending) {
                // The ad ended before its seek settled. When it settles the ad is entered with the usual retention rule,
                // and its exit below goes through the usual recovery.
                if (f.seeking ? adSeekExpire() && phase !== 'TERMINAL' : true) {
                    if (adSeekPending) {
                        adSeekPending = false; adSeekSince = null;
                        if (state.phase !== 'SUSPENDED') suspend('AD', f);
                    }
                    if (phase === 'TERMINAL') return false;
                } else return false;
            }
            if (f.seeking) {
                if (state.phase === 'SUSPENDED' && state.suspendedReason === 'HIDDEN' && privateReplay && (retained() || awaiting !== null)) {
                    phase = 'SEEKING'; return false;
                }
                suspensionCandidate = null;
                if (state.phase === 'SUSPENDED' && state.suspendedReason === 'HIDDEN') {
                    terminal('REPLAY_FOREGROUND_SEEK'); return false;
                }
                if (!seekObserved) {
                    seekObserved = true; seekEpoch++;
                    if (foregroundActive && !unsentForeground()) { if (seekAuthority) { invalidate(seekAuthority); seekAuthority = null; } }
                    setAhead(); abortActive('SEEK_STARTED'); clearPending(false, { seeking: true }); recovery = null; kind = 'SEQUENTIAL';
                    if (foregroundActive) { foregroundActive = false; foregroundResult = 'SEEK_ABORTED'; }
                    pausedRecovery = null;
                    if (!event('SEEK_STARTED', { retainsUnusedReanchor: !flight && retained(), awaitingRecovery: awaiting !== null })) return false;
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
                if (((holdsSuspension(f) || privateReplay && (retained() || awaiting !== null)) && (f.paused === true && validMedia(f) || f.mediaWaiting === true && f.ended === false)) ||
                    (!f.paused && deferRecoveryInspection(f))) {
                    phase = 'WAITING_MEDIA';
                    return false;
                }
                if (awaiting !== null && !available(seekAuthority, 'REANCHOR') && adoptHeld(f) === 'WAIT') return false;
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
                if (!seekObserved && !recoverOrAwait('AD_EXIT', f)) return false;
            }
            if (seekObserved && privateReplay && f.mediaWaiting === true && f.ended === false && (retained() || awaiting !== null)) {
                phase = 'WAITING_MEDIA'; return false;
            }
            if (seekObserved) {
                seekObserved = false;
                const old = ahead; ahead = null;
                if (!event('SEEK_COMPLETED', { retainsUnusedReanchor: !flight && retained() }) || !recoverOrAwait('SEEK', f)) { dropAhead(old); return false; }
                useAhead(old, f);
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
            gaps = gaps.filter(at => at >= f.currentTime * 1000); if (selection.capacityDropped) gaps.push(lastOffset(pending) ?? 0);
            if (bridging && selection.due.length) shownTo = Math.max(shownTo ?? 0, lastOffset(selection.due));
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
                        reanchorActive: kind === 'REANCHOR' && !Number.isFinite(recovery?.after) && !bridging, singleFlightLock: false,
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
                spentWindow=coverEnd;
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
                if (requestWaiting()) { holdRequest(f); phase = 'PAUSED'; return false; }
                if (flight && !flight.accepted) {
                    if (privateReplay && (canPauseSequential(flight,f)||pausedResponse(flight,f)||
                        flight.holdPauseCollision?.()===true)) {
                        if(parserAudits.get(flight)?.claimStatus==='PENDING')flight.pauseDuringClaim=true;
                        if(flight.dispatch)flight.pauseDrain=true;
                        // The authorized CP flight stays READING. No promotion or new grant
                        // is possible while paused, and resume uses the same accounting row.
                        phase='PAUSED';
                        return false;
                    }
                    if (!drainOnPause(f) && !releaseOnPause(f)) { terminal('REPLAY_PAUSED_IN_FLIGHT'); return false; }
                }
                if (state.phase === 'REANCHORING' && unsentReservation(f)) {
                    const reason = holdReservation();
                    if (!event('MEDIA_PAUSE', { unsentReservation: true })) return false;
                    pausedRecovery = reason;
                } else if (['BOOTSTRAPPING', 'REANCHORING'].includes(state.phase) && awaiting !== null) {
                    if (!event('MEDIA_PAUSE', { awaitingRecovery: true })) return false;
                } else if (state.phase !== 'SUSPENDED') event('MEDIA_PAUSE', { initialBootstrap: state.phase === 'BOOTSTRAPPING' });
                phase = 'PAUSED'; return false;
            }
            if (state.phase === 'SUSPENDED' && state.suspendedReason === 'MEDIA_PAUSED') {
                if (!event('MEDIA_PLAY')) return false;
                deferDue(f);
                if (state.phase === 'REANCHORING') {
                    // The held authority is checked again now and its one use waits 1500 ms at this position.
                    const reason = pausedRecovery; pausedRecovery = null;
                    if (reason === null && awaiting === null) { terminal('REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE'); return false; }
                    if (reason === null) awaiting.at = time();
                    else {
                        if (reason === 'FOREGROUND') { foregroundActive = true; foregroundResult = 'STARTED'; }
                        if (!queueRecovery(reason, f, true)) return false;
                    }
                }
            }
            if(privateReplay&&flight&&phase==='PAUSED')phase='READING';
            const selection = start !== null ? flush(f) : null;
            if (start !== null && !selection) return false;
            if (phase === 'TERMINAL') return false;
            if (flight) return false;
            if (awaiting !== null) {
                if (!available(seekAuthority, 'REANCHOR') && adoptHeld(f) === 'WAIT') return false;
                const wait = awaiting; awaiting = null; promoteSpare();
                if (!available(seekAuthority, 'REANCHOR')) { terminal('REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE'); return false; }
                if (!queueRecovery(wait.reason, f, true, wait.at)) return false;
            }
            if (behind) { behind = false; if (!queueRecovery('STRETCH', f)) return false; }
            if (kind === 'REANCHOR') { phase = 'READY'; armRead(); return true; }
            if ((privateReplay) && state.phase === 'READING' && !paused && !resumeRead) {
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
                // After a recovery the next read is already permitted: its grant, made once and not claimed yet, stands for the authority.
                const ready = Boolean(grant) || available(authority, 'SEQUENTIAL');
                const a = { paused: true, pendingCount: pending.length, maximumPending: 100,
                    authorityAvailable: Boolean(authority), authorityCurrent: ready, authorityUnused: ready };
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
               !token||token===next||registry.ever(token)||seekAuthority&&seekAuthorityToken===token)return;
            const continuations=response.continuationContents.liveChatContinuation.continuations;
            if(continuations.filter(entry=>Object.hasOwn(entry??{},'playerSeekContinuationData')).length!==1)return;
            const {utf8Bytes}=require('./bootstrap-contract.js');
            const {READ_REQUEST_POLICY}=require('./request-body-guard.js');
            const bytes=utf8Bytes(token);
            if(bytes===null||bytes>READ_REQUEST_POLICY.continuation)return;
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
            shelve();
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
            { const free = type === 'REANCHOR' && !grant ? slotDue(now) : null;
              if (free !== null) { due = free; armRead(); return; } }
            const free = documentSlots.get(document);
            if (bootstrapUnused() && free > now) { due = Math.min(free, now + 60000); armRead(); return; }
            let recoveryReason = type === 'REANCHOR' ? (recovery?.reason || 'INITIAL_ALIGNMENT') : null;
            const requestGrant = grant || authorize(authority, type, f);
            grant = null;
            if (!requestGrant) { terminal('REPLAY_AUTHORITY_INVALID'); return; }
            const claimFacts = facts();
            if (!claimFacts || !observe(claimFacts) || !validMedia(claimFacts) || claimFacts.paused) return;
            if (!event(type === 'BOOTSTRAP' ? 'BOOTSTRAP_AUTHORIZED' : type === 'REANCHOR' ? 'REANCHOR_AUTHORIZED' : 'SEQUENTIAL_AUTHORIZED',
                { preservePending: recoveryReason === 'COVERAGE_HOLE' })) return;
            if (revoked) return;
            const claimed = control.claimAuthorityRequestGrant(requestGrant, type);
            if (!claimed.ok) { terminal('REPLAY_GRANT_INVALID'); return; }
            authority = null;
            const ticket = { id: ++nextTicket, valid: true, accepted: false, controller: null, early, kind: type, request: 'NONE', token: claimed.opaqueToken };
            const previous=cadencePredecessor;
            cadencePredecessor=null;
            // That read is over and asks for no turn any more. Otherwise each would keep the one before it, back to the first.
            if(previous)previous.ticket.cadencePrevious=null;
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
                if (type === 'BOOTSTRAP') { start = current.currentTime; initialTarget = core.validatePlayerSeekOffset(current.currentTime, current.duration); ticket.sentAt = time(); }
                if (type === 'REANCHOR') {
                    offset = core.validatePlayerSeekOffset(current.currentTime, current.duration);
                    ticket.moved = movedFor(recoveryReason, current.currentTime); ticket.movedEpoch = seekEpoch;
                    ticket.aimed = (at, reason) => { offset = at; recoveryReason = reason; };
                }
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
                const request = {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: privateReplay ? body : JSON.stringify(body),
                    ...(privateReplay?{retirement:createRetirementBinding(ticket,{token:claimed.opaqueToken,registry}),startReplayTimeout(){
                        if (timeout!==null||!currentFlight(ticket,type)) throw Error('D_SOURCE_EFFECT_DENIED');
                        startTimeout();
                    }}:{}),
                    credentials: 'omit', signal: requestSignal(ticket, ticket.controller.signal) };
                if (!currentFlight(ticket, type)) return;
                if (privateReplay) ticket.request = 'OPEN';
                const response = await transport('/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false', request);
                if (response.failure) ticket.request = 'ENDED';
                ticket.headers=true;
                if (!privateReplay&&type !== 'REANCHOR') { timers.clearTimeout(timeout); timeout = null; }
                if (!currentFlight(ticket)) {
                    if (privateReplay && core.isSuccessfulHttpStatus(response.status)) {
                        const discarded=readExit.producers.BODY_PARSE.begin(readRoot);
                        if (!discarded) readExit.fault();
                        try { const drained = await response.json(); ticket.request = 'ENDED'; adoptDrainedAuthority(ticket, drained); }
                        finally { if (discarded) readExit.producers.BODY_PARSE.complete(discarded); }
                    }
                    return;
                }
                if (!core.isSuccessfulHttpStatus(response.status)) { terminal(httpEnd(response)); return; }
                const bodyActivity = readExit.producers.BODY_PARSE.begin(readRoot);
                if (!bodyActivity) readExit.fault();
                try {
                const payload = await response.json();
                ticket.request = 'ENDED';
                if (!currentFlight(ticket)) return;
                const validation = core.validateReplayChatReadResponse(payload, offset === null
                    ? { requestContinuation: claimed.opaqueToken, consumedContinuations: registry } : null);
                if (!validation.ok) { terminal('REPLAY_RESPONSE_INVALID'); return; }
                // No more than the accounting can hold. Almost every answer is far below that.
                const fitted = origins && typeof core.fitReplayAnswer === 'function'
                    ? core.fitReplayAnswer(payload, 1024 - origins.status().occurrences, facts()?.currentTime) : null;
                const messages = parseResponse(ticket, fitted?.response ?? payload, 'replay');
                const token = core.extractPlayerSeekContinuation(payload);
                if (!currentFlight(ticket)) return;
                if (type === 'REANCHOR') {
                    const relation = core.summarizePlayerSeekResponse(payload, offset).responseOffsetRelation;
                    if (!['CROSSES_TARGET', 'ALL_NEAR_OR_AFTER_TARGET'].includes(relation) &&
                        !(relation === 'NO_TIMESTAMPED_ACTIONS' && quietAnswer(payload, messages))) {
                        rejectAudit(ticket, messages, 'REPLAY_ALIGNMENT_INVALID'); terminal('REPLAY_ALIGNMENT_INVALID'); return;
                    }
                    if (recoveryReason === 'COVERAGE_HOLE' && !['SUCCESS', 'NO_PROGRESS'].includes(
                        core.classifyReplayCoverageHoleRepairResult(messages, facts()?.currentTime)) && !quietAnswer(payload, messages)) {
                        rejectAudit(ticket, messages, 'REPLAY_COVERAGE_RESPONSE_INVALID'); terminal('REPLAY_COVERAGE_RESPONSE_INVALID'); return;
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
                        coverage: core.canUseFirstReplayAnswer(payload, messages, initialTarget, validation.continuationInfo.timeoutMs) && playedOn(ticket)
                            ? 'ALIGNED' : core.classifyReplayInitialStartupCoverage(messages, initialTarget),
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
                        if (privateReplay) recovery = Object.freeze({ reason: 'INITIAL_ALIGNMENT', epoch: seekEpoch, video: binding.video, after: null });
                        return;
                    }
                }
                const next = validation.continuationInfo.continuation;
                const opening = ticket.moved ? openGeneration(ticket, requestGrant) : null;
                if (ticket.moved && !opening) {
                    rejectAudit(ticket, messages, 'REPLAY_NO_FRESH_CHAIN');
                    terminal('REPLAY_NO_FRESH_CHAIN'); return;
                }
                const progress = core.classifySequentialContinuationProgress(claimed.opaqueToken, next, opening ?? registry);
                const wait = progress === 'RETURNED_TO_SEEN' && !!privateReplay && type === 'REANCHOR' && !opening && behindCount < 8 &&
                    (typeof token === 'string' && token !== next && token !== seekAuthorityToken && !registry.ever(token) || hasSpare());
                if (progress !== 'ADVANCED' && !wait) {
                    rejectAudit(ticket, messages, 'REPLAY_NO_FRESH_CHAIN');
                    terminal('REPLAY_NO_FRESH_CHAIN'); return;
                }
                if (!currentFlight(ticket)) return;
                const fresh = wait ? null : make('SEQUENTIAL', next);
                if (!fresh && !wait || !currentFlight(ticket)) { terminal('REPLAY_NO_FRESH_CHAIN'); return; }
                if (type === 'REANCHOR') {
                    if (recoveryReason !== 'COVERAGE_HOLE') {
                        // What was handed on since the seek is not taken from this answer again.
                        const to = bridging ? shownTo : null;
                        clearPending(false, { joining: bridging }); start = Math.max(offset, to === null ? 0 : to + 250.5) / 1000;
                    }
                    if (!currentFlight(ticket)) return;
                    grant = wait ? null : authorize(fresh, 'SEQUENTIAL', facts(), opening);
                    if (!grant && !wait) { rejectAudit(ticket, messages, 'REPLAY_NO_FRESH_CHAIN'); terminal('REPLAY_NO_FRESH_CHAIN'); return; }
                    if (!currentFlight(ticket)) return;
                    move = null; adSince = false;
                    resumeRead = !wait;
                }
                if (!event(type === 'BOOTSTRAP' ? 'BOOTSTRAP_SUCCEEDED' : type === 'REANCHOR' ? 'REANCHOR_SUCCEEDED' : 'SEQUENTIAL_SUCCEEDED')) return;
                if (!currentFlight(ticket)) return;
                authority = fresh; kind = 'SEQUENTIAL'; pending = pending.concat(messages);
                coverEnd = lastOffset(messages) ?? (type === 'REANCHOR' ? null : coverEnd);
                if (fitted?.left) {
                    // What was left out counts as dropped. The answer still reached as far as it did.
                    dropped += fitted.left; coverEnd = Math.max(coverEnd ?? 0, fitted.end);
                    if (fitted.gap !== null) gaps.push(fitted.gap);
                }
                spentWindow = null; behindCount = !wait ? 0 : recoveryReason === 'STRETCH' ? behindCount + 1 : 1;
                recovery = null;
                if (recoveryReason === 'FOREGROUND') { foregroundActive = false; foregroundResult = 'SUCCESS'; }
                accepted++; ticket.accepted = true;
                if (type === 'BOOTSTRAP') coverFrom = messages.length ? Math.min(...messages.map(message => message.replayOffsetMsec)) : null;
                publishPins(ticket, messages, type !== 'SEQUENTIAL', type === 'BOOTSTRAP' ? initialTarget : offset);
                if (origins) {
                    const occurrences = captureOrigin(ticket, b, messages);
                    if (!currentFlight(ticket)) return;
                    pendingOrigins = pendingOrigins && occurrences ? pendingOrigins.concat(occurrences) : null;
                }
                if(type!=='BOOTSTRAP'){retainReplaySeek(ticket,token,next,payload);if(phase!=='TERMINAL')promoteSpare();}
                const updated = facts(); if (!updated || (!privateReplay||!updated.paused)&&!flush(updated,{ticket,messages}) || phase === 'TERMINAL') return;
                if (wait) {
                    // At least 5 s of media time further, also when the answer had no comment ahead.
                    heldEnd = Math.max(coverEnd ?? 0, updated.currentTime * 1000 + 5000); behind = true;
                } else if ((ticket.early && episode && budget === 1) || pending.length >= 100) {
                    event(ticket.early ? 'EARLY_RESUME_COMPLETED' : 'BUFFER_HIGH_WATERMARK');
                    paused = true; episode = true;
                }
                const delay = type === 'REANCHOR' ? 0 : core.getReplayCoverageAwareReadDelayMs(validation.effectiveDelayMs, pending, updated.currentTime);
                const at = time();
                if (at === null || !Number.isFinite(delay)) { terminal('REPLAY_CADENCE_INVALID'); return; }
                ticket.cadenceShortened=type!=='REANCHOR'&&delay<validation.effectiveDelayMs;
                due = at + delay;
                } finally { if (bodyActivity) readExit.producers.BODY_PARSE.complete(bodyActivity); }
            } catch (error) { if(error?.localBodySettled===false)readExit.fault();else ticket.request='ENDED'; if (phase !== 'TERMINAL' && ticket.valid) terminal(error?.cut===true?'REPLAY_READ_CUT':'REPLAY_READ_FAILED'); }
            finally {
                if (timeout !== null) { try { timers.clearTimeout(timeout); } catch { terminal('TIMER_FAILED'); } }
                if (flight === ticket) flight = null;
                if (phase !== 'TERMINAL'&&!pauseNoEmission) synchronize();
                finishParserAudit(ticket);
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
            read: executeReplay, sync, observe, pausedResponse, unsentClosed, bootstrapHeld, settling, aim, noteClaimed, noteSettled, dropSpares,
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
                if (!privateReplay || !['AD', 'HIDDEN'].includes(phase) || state.phase !== 'SUSPENDED' ||
                    state.suspendedReason !== phase) return false;
                if (!suspensionCandidate || suspensionCandidate !== seekAuthority) return false;
                if (recovery || foregroundActive || seekObserved) return false;
                if (flight || retirementAudit || pauseNoEmission || grant || authority || readTimer !== null || wake !== null)
                    return false;
                if (pendingDelivery || pendingFault || observingSource || origins.isDelivering()) return false;
                if (!control.isOwnerPolicyContextCurrent(policyContext)) return false;
                const witness = control.authoritySnapshot(seekAuthority,b);
                if (witness.authorityCurrent !== true) return false;
                if (witness.authorityState !== 'OBSERVED_UNUSED') return false;
                if (typeof seekAuthorityToken !== 'string') return false;
                if (registry.ever(seekAuthorityToken)) return false;
                return true;
            },
            current: f => validMedia(f) && !f.paused,
            stop() { control.invalidateOwnerPolicyContext(policyContext);
                cancelWake(); invalidate(authority); invalidate(seekAuthority); authority = null; seekAuthority = null;
                dropSpares(); slot = null; grant = null; registry = null; seekAuthorityToken = null;
                const removedOrigins = pendingOrigins, old = ahead; ahead = null; bridging = false; dropAhead(old, 'OWNER_TERMINAL');
                pendingOrigins = []; pending = []; recovery = null; suspensionCandidate = null; foregroundActive = false;
                adSeekPending = false; adSeekSince = null; pausedRecovery = null; awaiting = null; spentWindow = null;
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

module.exports = Object.freeze({ createSuccessorOwner });
})();
