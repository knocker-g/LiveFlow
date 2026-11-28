(function(){"use strict";
const factories={
"src/acquisition-owner.js":function(module,exports,require){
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
    if (require('./dev-b-authority.js').consume(ticket, config) !== true) return null;
    return constructAcquisitionEpoch({...config,sourceProfile:'D_DEV',replayAssociationPolicy:'STRICT_V',liveAssociationPolicy:'STRICT_V'});
}
function constructAcquisitionEpoch({ document, route, readFacts, clock, timers, transport,
    core, control, entropy, AbortController: Controller, onBatch, nativeFacts, readPendingCount, pendingScopePort, provenance, terminalNotice = null,
    replayAssociationPolicy = 'STRICT_V', liveAssociationPolicy = 'STRICT_V', diagnostic = null, gateA = null , sourceProfile = null, dReport = null }) {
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
    let auditProofCount = 0;
    const recognizeAuditProof = proof => {
        const record = auditProofs.get(proof);
        return record ? Object.freeze({ ...record }) : null;
    };
    function beginParserAudit(ticket, authorityBinding) {
        if (!origins) return;
        try {
            const receive = provenance.onParserAudit;
            if (typeof receive === 'function') parserAudits.set(ticket,
                { authorityBinding, receive, signal: null, trace: null, parser: null, observed: false, occurrences: null });
        } catch (_) { origins.fault('PARSER_AUDIT_INCOMPLETE'); }
    }
    function requestSignal(ticket, signal) {
        const audit = parserAudits.get(ticket);
        if (audit) audit.signal = signal;
        return signal;
    }
    function parseResponse(ticket, payload, mode) {
        const ordinary = mode === 'live' ? core.extractChatMessagesFromResponse : core.extractReplayChatMessagesFromResponse;
        const audit = parserAudits.get(ticket);
        if (!audit) return ordinary.call(core, payload);
        const create = mode === 'live' ? core.createLiveParserTrace : core.createReplayParserTrace;
        const parse = mode === 'live' ? core.extractLiveChatMessagesWithTrace : core.extractReplayChatMessagesWithTrace;
        try {
            if (typeof create === 'function' && typeof parse === 'function') audit.trace = create.call(core, { slots: true });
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
        try {
        parserAudits.delete(ticket);
        if (!audit.parser && audit.trace) {
            try { audit.parser = audit.trace.snapshot(); }
            catch (_) { origins.fault('PARSER_AUDIT_INCOMPLETE'); }
        }
        const origin = origins.acceptedOrigin(ticket);
        const complete = audit.parser?.state === 'COMPLETE' && (!ticket.accepted ||
            (origin !== null && audit.occurrences?.length === audit.parser.normalizedOutputs));
        if (!complete) origins.fault('PARSER_AUDIT_INCOMPLETE');
        const outcome = ticket.accepted ? 'ACCEPTED'
            : ['READ_INVALIDATED', 'CURRENTNESS_INVALID'].includes(reason) ? 'STALE'
            : ['CANCELLED', 'CURSOR_SPENT_HIDDEN', 'REPLAY_TIMEOUT'].includes(reason) ? 'ABORTED'
            : 'NOT_ACCEPTED';
        const event = Object.freeze({ ticket, signal: audit.signal,
            owner: originOwner, document, binding, authorityBinding: audit.authorityBinding,
            acceptedOrigin: origin, occurrences: audit.occurrences, outcome, reason: ticket.accepted ? 'NONE' : reason,
            parser: audit.parser, parserObserved: audit.observed,
            coverage: complete ? 'COMPLETE' : 'INCOMPLETE' });
        const proof = Object.freeze({}), receipt = { kind: 'AUDIT', state: 'PENDING', event };
        if (auditProofCount < Number.MAX_SAFE_INTEGER) auditProofCount++; else origins.fault('COUNTER_OVERFLOW');
        auditProofs.set(proof, receipt);
        try {
            const returned = observeSource(() => audit.receive(event, proof));
            if (returned !== null && ['object', 'function'].includes(typeof returned)) { readExit.fault(); receipt.state = 'UNKNOWN'; origins.fault('PARSER_AUDIT_INCOMPLETE'); }
        }
        catch (_) { receipt.state = 'FAILED'; origins.fault('PARSER_AUDIT_RECEIVER_THROWN'); }
        finally {
            if (receipt.state === 'PENDING') receipt.state = complete && outcome === 'ACCEPTED' &&
                origins.status().state === 'OBSERVING' && origin === origins.acceptedOrigin(ticket)
                ? 'FINAL_DELIVERED' : 'UNKNOWN';
        }
        } finally { if (activity) readExit.producers.AUDIT_FINALIZER.complete(activity); }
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
        if (revoked || phase === 'TERMINAL') return;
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
    function terminal(code) {
        if (phase === 'TERMINAL') return false;
        revoked = true;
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
        if (flight) { flight.valid = false; try { flight.controller.abort(); } catch { /* Remains invalid. */ } }
        if (flight) finishParserAudit(flight);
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
    function facts() {
        if (revoked) return null;
        let f;
        try { f = readFacts(); } catch { terminal('CURRENTNESS_INVALID'); return null; }
        if (revoked || phase === 'TERMINAL') return null;
        if (!f || !Object.keys(binding).every(k => f[k] === binding[k]) || f.owned !== true || f.capability !== true ||
            !associationCurrent(f) ||
            f.clockCurrent !== true || !['visible', 'ready', 'adActive', 'seeking'].every(k => typeof f[k] === 'boolean')) {
            terminal('CURRENTNESS_INVALID'); return null;
        }
        return f;
    }
    function associationCurrent(f) {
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
            return !revoked && phase !== 'TERMINAL' && eligible(f) && association.scope === pendingScope &&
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
        if (revoked) return false;
        if (observingSource) { origins.fault('REENTRANT_OBSERVATION'); return false; }
        if (phase === 'TERMINAL') return false;
        const f = facts();
        if (!f) return false;
        if (bootstrap !== 'ACCEPTED') {
            if (permit === 'CONSUMED' && !eligible(f)) terminal('CURRENTNESS_INVALID');
            return false;
        }
        if(sourceProfile==='D_DEV'&&dReadyWaiter){if(!f.adActive&&f.ready){const w=dReadyWaiter;dReadyWaiter=null;phase='READING';w.resolve(true);}return false;}
        if (replay) return replay.sync(f);
        if(sourceProfile==='D_DEV'&&(f.adActive||!f.ready)){clearTimer('read');phase='PAUSED';return false;}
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
        if (revoked || !readExit.open()) return;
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
                body: encoded, credentials: 'omit', signal: requestSignal(ticket, ticket.controller.signal)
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
            const messages = parseResponse(ticket, payload, 'live')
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
            if (flight === ticket) flight = null;
            if (phase !== 'TERMINAL') synchronize();
            finishParserAudit(ticket);
        }
        } finally {
            readRoot = previousRoot;
            // Callback-free tail after the entire original finally/audit path.
            if (root) readExit.producers.READ_ROOT.complete(root);
        }
    }
    function currentFlight(ticket, path) {
        if (revoked || phase === 'TERMINAL' || flight !== ticket || !ticket.valid || ticket.controller.signal.aborted) return false;
        if (!core.canScheduleNextRead({ generation: ticket.id, currentGeneration: nextTicket,
            revision: binding.revision, currentRevision: binding.revision,
            aborted: ticket.controller.signal.aborted, validationOk: true })) return false;
        const f = facts();
        if (replay && nativeFacts && f && !replay.observe(f)) return false;
        if (!eligible(f)) { terminal('READ_INVALIDATED'); return false; }
        if (replay && !replay.check(path || ticket.kind + '_RESPONSE')) return false;
        if (replay && !replay.current(f)) { terminal('READ_INVALIDATED'); return false; }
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
            recognizeTemporalTransitionProof: origins.recognizeTransitionProof,
            proofCoverage: () => Object.freeze({ audit: auditProofCount, ...origins.proofCoverage() }),
            localReadActivities,
            localReadExit: readExit.consumer,
            readLifetime: () => Object.freeze({ owner: originOwner, document, binding, phase,
                inFlight: flight !== null, delivering: observingSource || origins.isDelivering(),
                readTimerPending: readTimer !== null, deadlinePending: deadlineTimer !== null,
                bootstrapPending: bootstrapChannel !== null, pendingFault, pendingDelivery, terminalizing, terminalFinalized }),
            enableRetirement: origins.enableRetirement,
            observationStatus: origins.status, onFault: origins.fault,
            isCurrent(identity) {
                if (revoked || phase === 'TERMINAL' || !identity || identity.document !== document ||
                    !pendingView?.resolveLease(identity.lease)) return false;
                try {
                    const f = readFacts();
                    if (revoked || phase === 'TERMINAL' || !f) return false;
                    return Object.keys(binding).every(key => f[key] === binding[key]) &&
                        f.owned === true && f.capability === true && f.clockCurrent === true && associationCurrent(f) &&
                        (!replay || replay.projectionCurrent(f));
                } catch (_) { return false; }
            }
        })); } catch (_) { origins.fault('COMPOSITION_FAILED'); }
    }
    // Private capability only. No public message parser or page-visible export.
    return Object.freeze({ openBootstrap, synchronize, isProductPresentationCurrent, localReadExit: readExit.consumer, cancel: () => {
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
                    (!['AUTHORIZE', 'CLAIM', 'CONSUME'].includes(stage) || !f.paused) &&
                    associationCurrent(f) && capability(path, f);
            } });
        if (!policyContext) throw new Error('POLICY_CONTEXT_UNAVAILABLE');
        let state = control.createReplayState('STOPPED'), registry = control.createConsumedAuthorityRegistry(policyContext);
        let authority = null, seekAuthority = null, grant = null, kind = 'BOOTSTRAP', due = 0;
        let pendingOrigins = [];
        let pending = [], start = null, initialTarget = null, alignmentUsed = false, paused = false, deferred = false;
        let wake = null, suppression = 'CLEAR', runway = 'UNKNOWN', episode = false, budget = 0, early = false, resumeRead = false;
        let dropped = 0, bridged = 0, consumedCount = 0;
        let recovery = null, lastReanchor = 'NONE', seekObserved = false, seekEpoch = 0;
        let foregroundActive = false, foregroundResult = 'NOT_ATTEMPTED', lastRate = null;
        let coverageEpisode = core.transitionReplayCoverageHoleEpisode(null, 'INVALIDATED');
        let replaced = 0;
        function invalidate(value) { if (value) control.invalidateAuthority(value); }
        function event(name, input = {}) {
            const step = control.reduceReplayControlState(state, name, input);
            if (step.failure === 'FORBIDDEN_EVENT') { terminal('REPLAY_TRANSITION_INVALID'); return false; }
            state = step.nextState; return true;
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
        function abortActive() {
            clearTimer('read'); cancelWake();
            if (authority !== seekAuthority) invalidate(authority);
            authority = null; grant = null;
            if (flight && !flight.accepted) {
                flight.valid = false;
                try { flight.controller.abort(); } catch { /* Ticket remains invalid. */ }
            }
            // The flight lock is retained until its own finalizer. Nothing can
            // restore a consumed grant or start a parallel recovery request.
        }
        function clearPending() {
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
        function suspend(reason, f) {
            if (state.phase === 'SUSPENDED' && state.suspendedReason === reason) return false;
            const retain = available(seekAuthority, 'REANCHOR') && !f.seeking && !foregroundActive;
            abortActive(); clearPending(); recovery = null; kind = 'SEQUENTIAL';
            if (!retain) { invalidate(seekAuthority); seekAuthority = null; }
            if (foregroundActive) { foregroundActive = false; foregroundResult = reason === 'AD' ? 'AD_ACTIVE' : 'REHIDDEN_ABORTED'; }
            seekObserved = false;
            if (!event(reason === 'HIDDEN' ? 'HIDDEN_ENTER' : 'AD_ENTER')) return false;
            phase = reason === 'HIDDEN' ? 'HIDDEN' : 'AD'; return false;
        }
        function observe(f) {
            if (!nativeFacts) return true;
            if (!f || phase === 'TERMINAL') return false;
            if (lastRate !== null && lastRate !== f.playbackRate) event('PLAYBACK_RATE_CHANGED');
            lastRate = f.playbackRate;
            // Hidden dominates ad; arrival of a public notification never
            // supplies either fact, the seek epoch, or an Authority grant.
            if (!f.visible) {
                if (f.seeking) { invalidate(seekAuthority); seekAuthority = null; }
                return suspend('HIDDEN', f);
            }
            if (f.adActive) {
                if (state.phase === 'SUSPENDED' && state.suspendedReason === 'HIDDEN') {
                    invalidate(seekAuthority); seekAuthority = null;
                    event('VISIBLE_ENTER', { adActive: true, recoveryEligible: false });
                    phase = 'AD'; return false;
                }
                return suspend('AD', f);
            }
            if (f.seeking) {
                if (state.phase === 'SUSPENDED' && state.suspendedReason === 'HIDDEN') {
                    terminal('REPLAY_FOREGROUND_SEEK'); return false;
                }
                if (!seekObserved) {
                    seekObserved = true; seekEpoch++;
                    if (foregroundActive) { invalidate(seekAuthority); seekAuthority = null; }
                    abortActive(); clearPending(); recovery = null; kind = 'SEQUENTIAL';
                    if (foregroundActive) { foregroundActive = false; foregroundResult = 'SEEK_ABORTED'; }
                    if (!event('SEEK_STARTED')) return false;
                    if (state.phase === 'STOPPED') { terminal('REPLAY_SEEK_BEFORE_ADMISSION'); return false; }
                }
                phase = 'SEEKING'; return false;
            }
            if (state.phase === 'SUSPENDED' && state.suspendedReason === 'HIDDEN') {
                if (flight) return false;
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
                if (!event('VISIBLE_ENTER', { adActive: false, recoveryEligible: true })) return false;
                foregroundActive = true; foregroundResult = 'STARTED';
                if (!queueRecovery('FOREGROUND', f)) return false;
            } else if (state.phase === 'SUSPENDED' && state.suspendedReason === 'AD') {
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
        function flush(f) {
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
        function sync(f) {
            if (phase === 'TERMINAL') return false;
            if (!observe(f)) return false;
            if (!validMedia(f)) { terminal('REPLAY_MEDIA_INVALID'); return false; }
            if (f.paused) {
                clearTimer('read'); cancelWake();
                if (flight && !flight.accepted) { terminal('REPLAY_PAUSED_IN_FLIGHT'); return false; }
                if (state.phase !== 'SUSPENDED') event('MEDIA_PAUSE', { initialBootstrap: state.phase === 'BOOTSTRAPPING' });
                phase = 'PAUSED'; return false;
            }
            if (state.phase === 'SUSPENDED' && state.suspendedReason === 'MEDIA_PAUSED') event('MEDIA_PLAY');
            const selection = start !== null ? flush(f) : null;
            if (start !== null && !selection) return false;
            if (phase === 'TERMINAL') return false;
            if (flight) return false;
            if (kind === 'REANCHOR') { phase = 'READY'; armRead(); return true; }
            if (nativeFacts && state.phase === 'READING' && !paused && !resumeRead) {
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
                if (offset !== null) body.currentPlayerState = { playerOffsetMs: offset };
                timeout = timers.setTimeout(() => { if (flight === ticket) terminal('REPLAY_TIMEOUT'); }, 15000);
                diagnostic?.record('O_READ_CALL_REACHED');
                const request = {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
                    credentials: 'omit', signal: requestSignal(ticket, ticket.controller.signal) };
                if (!currentFlight(ticket, type)) return;
                const response = await transport('/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false', request);
                if (type !== 'REANCHOR') { timers.clearTimeout(timeout); timeout = null; }
                if (!currentFlight(ticket)) return;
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
                if (token) {
                    if (!currentFlight(ticket)) return;
                    invalidate(seekAuthority); seekAuthority = make('REANCHOR', token);
                    if (!currentFlight(ticket)) return;
                }
                if (type === 'BOOTSTRAP') {
                    const alignment = control.evaluateInitialReplayAlignment({ targetOffsetMsec: initialTarget,
                        coverage: core.classifyReplayInitialStartupCoverage(messages, initialTarget),
                        reanchorEligible: available(seekAuthority, 'REANCHOR'), attempted: alignmentUsed });
                    if (alignment.action !== 'COMMIT_BOOTSTRAP') {
                        if (!currentFlight(ticket)) return;
                        event('INITIAL_ALIGNMENT_REQUIRED');
                        if (!currentFlight(ticket)) return;
                        if (alignment.action !== 'ALIGN_ONCE' || alignmentUsed) { terminal('REPLAY_ALIGNMENT_HOLD'); return; }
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
                const updated = facts(); if (!updated || !flush(updated) || phase === 'TERMINAL') return;
                if ((ticket.early && episode && budget === 1) || pending.length >= 100) {
                    event(ticket.early ? 'EARLY_RESUME_COMPLETED' : 'BUFFER_HIGH_WATERMARK');
                    paused = true; episode = true;
                }
                const delay = type === 'REANCHOR' ? 0 : core.getReplayCoverageAwareReadDelayMs(validation.effectiveDelayMs, pending, updated.currentTime);
                const at = time();
                if (at === null || !Number.isFinite(delay)) { terminal('REPLAY_CADENCE_INVALID'); return; }
                due = at + delay;
                } finally { if (bodyActivity) readExit.producers.BODY_PARSE.complete(bodyActivity); }
            } catch (error) { if(error?.localBodySettled===false)readExit.fault(); if (phase !== 'TERMINAL' && ticket.valid) terminal('REPLAY_READ_FAILED'); }
            finally {
                if (timeout !== null) { try { timers.clearTimeout(timeout); } catch { terminal('TIMER_FAILED'); } }
                if (flight === ticket) flight = null;
                if (phase !== 'TERMINAL') synchronize();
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
            read: executeReplay, sync, observe,
            current: f => validMedia(f) && !f.paused,
            stop() { control.invalidateOwnerPolicyContext(policyContext);
                cancelWake(); invalidate(authority); invalidate(seekAuthority); authority = null; seekAuthority = null;
                grant = null; registry = null;
                const removedOrigins = pendingOrigins;
                pendingOrigins = []; pending = []; recovery = null; foregroundActive = false;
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

},
"src/bootstrap-contract.js":function(module,exports,require){
'use strict';

// Dormant private-side validation. This module grants no acquisition authority.
const FIELDS = Object.freeze([
    'clientName', 'clientVersion', 'hl', 'gl', 'visitorData', 'userInterfaceTheme',
    'timeZone', 'utcOffsetMinutes', 'platform', 'clientFormFactor', 'browserName',
    'browserVersion', 'osName', 'osVersion', 'screenDensityFloat',
    'screenHeightPoints', 'screenPixelDensity', 'screenWidthPoints'
]);
const MAIN_ERRORS = Object.freeze(['ABSENT_CONTEXT', 'INVALID_SOURCE', 'ACCESSOR_FORBIDDEN',
    'PROTOTYPE_EXHAUSTED', 'INVALID_CONTEXT', 'INVALID_CONTINUATION', 'INVALID_TARGET',
    'INVALID_MODE', 'INVALID_STRING', 'PRECHECK_LIMIT', 'EXTRACTION_EXCEPTION']);
const ERRORS = Object.freeze({ MAIN: MAIN_ERRORS,
    COORDINATOR: ['PERMIT_DENIED', 'DOCUMENT_UNAVAILABLE', 'INJECTION_FAILED', 'RESULT_INVALID', 'RESULT_ROUTE_MISMATCH'],
    OWNER: ['INVALID_RESULT', 'FIELD_TYPE_INVALID', 'INVALID_STRING', 'FIELD_LIMIT',
        'CONTEXT_LIMIT', 'DTO_LIMIT', 'CURRENTNESS_INVALID', 'DEADLINE_EXPIRED', 'DELIVERY_LOST'] });
const LIMITS = Object.freeze({ ordinary: 1024, visitorData: 8192, continuation: 32768,
    targetId: 1024, context: 24576, envelope: 65536 });

function utf8Bytes(value) {
    if (typeof value !== 'string') return null;
    let bytes = 0;
    for (let i = 0; i < value.length; i++) {
        const c = value.charCodeAt(i);
        if (c >= 0xd800 && c <= 0xdbff) {
            const next = value.charCodeAt(++i);
            if (!(next >= 0xdc00 && next <= 0xdfff)) return null;
            bytes += 4;
        } else if (c >= 0xdc00 && c <= 0xdfff) return null;
        else bytes += c < 0x80 ? 1 : c < 0x800 ? 2 : 3;
    }
    return bytes;
}

function fail(code) { throw code; }
function record(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail('INVALID_RESULT');
    return value;
}
function data(value, key) {
    const d = Object.getOwnPropertyDescriptor(record(value), key);
    if (!d || !Object.hasOwn(d, 'value')) fail('INVALID_RESULT');
    return d.value;
}
function exact(value, keys) {
    record(value);
    const actual = Reflect.ownKeys(value);
    if (actual.length !== keys.length || actual.some(key => !keys.includes(key))) fail('INVALID_RESULT');
    for (const key of keys) data(value, key);
}
function string(value, cap, nonempty = false) {
    const n = utf8Bytes(value);
    if (n === null) fail('INVALID_STRING');
    if (nonempty && !value.length) fail('INVALID_RESULT');
    if (n > cap) fail('FIELD_LIMIT');
    return value;
}
function field(key, value) {
    if (typeof value === 'string') {
        if (!value.length) fail('FIELD_TYPE_INVALID');
        if (['utcOffsetMinutes', 'screenDensityFloat', 'screenHeightPoints', 'screenPixelDensity', 'screenWidthPoints'].includes(key)) fail('FIELD_TYPE_INVALID');
        return string(value, key === 'visitorData' ? LIMITS.visitorData : LIMITS.ordinary);
    }
    const integer = key === 'clientName' || key === 'utcOffsetMinutes' || key === 'screenHeightPoints' || key === 'screenWidthPoints';
    const density = key === 'screenDensityFloat' || key === 'screenPixelDensity';
    if (typeof value !== 'number' || !(integer ? Number.isSafeInteger(value) : density && Number.isFinite(value)) ||
        (key !== 'clientName' && key !== 'utcOffsetMinutes' && value < 0)) fail('FIELD_TYPE_INVALID');
    return value;
}
function contextProjection(value) {
    exact(value, ['client']);
    const client = data(value, 'client');
    record(client);
    const keys = Reflect.ownKeys(client);
    if (!keys.length || keys.some(key => !FIELDS.includes(key))) fail('INVALID_RESULT');
    const result = { client: Object.create(null) };
    for (const key of FIELDS) if (keys.includes(key)) result.client[key] = field(key, data(client, key));
    if (utf8Bytes(JSON.stringify(result)) > LIMITS.context) fail('CONTEXT_LIMIT');
    return result;
}
function success(value) {
    exact(value, ['status', 'source', 'targetId', 'mode', 'continuation', 'context']);
    const status = data(value, 'status'), source = data(value, 'source'), mode = data(value, 'mode');
    if (status !== 'OK' || !['C1', 'C2', 'C3'].includes(source) || !['live', 'replay'].includes(mode)) fail('INVALID_RESULT');
    return { status: 'OK', source,
        targetId: string(data(value, 'targetId'), LIMITS.targetId, true), mode,
        continuation: string(data(value, 'continuation'), LIMITS.continuation, true),
        context: contextProjection(data(value, 'context')) };
}
function attempt(project) {
    try { return { valid: true, value: project() }; }
    catch (code) { return { valid: false, code: ERRORS.OWNER.includes(code) ? code : 'INVALID_RESULT' }; }
}
function validateMainResult(value) {
    // `valid` means schema/budget validity only, including well-shaped ERRORs.
    // It is not source authentication, currentness, a permit or admission.
    return attempt(() => {
        if (data(value, 'status') === 'OK') return success(value);
        exact(value, ['status', 'code']);
        const status = data(value, 'status'), code = data(value, 'code');
        if (status !== 'ERROR' || !MAIN_ERRORS.includes(code)) fail('INVALID_RESULT');
        return { status: 'ERROR', code };
    });
}
function validateEnvelope(value, diagnosticTrace = undefined) {
    // Actual private sender/route equality, deadline and terminal CAS belong to
    // the future owner. A schema-valid OWNER tag is not courier authorization.
    return attempt(() => {
        exact(value, ['version', 'operationId', 'route', 'result']);
        const operationId = data(value, 'operationId');
        if (data(value, 'version') !== 1 || typeof operationId !== 'string' || !/^[0-9a-f]{32}$/.test(operationId)) fail('INVALID_RESULT');
        const route = data(value, 'route');
        exact(route, ['tabId', 'frameId', 'documentId']);
        const tabId = data(route, 'tabId'), documentId = data(route, 'documentId');
        // Optional private per-call numeric scratch cell; never an admission input.
        // Keep the original upfront tab/document reads and operand short-circuit.
        if (!Number.isSafeInteger(tabId) || tabId < 0) {
            try { if (diagnosticTrace) diagnosticTrace[0] = 1; } catch (_) { /* Evidence only. */ }
            fail('INVALID_RESULT');
        }
        if (data(route, 'frameId') !== 0) {
            try { if (diagnosticTrace) diagnosticTrace[0] = 2; } catch (_) { /* Evidence only. */ }
            fail('INVALID_RESULT');
        }
        if (typeof documentId !== 'string') {
            try { if (diagnosticTrace) {
                diagnosticTrace[0] = 3;
                diagnosticTrace[1] = documentId === undefined ? 1 : documentId === null ? 2 : 3;
            } } catch (_) { /* Evidence only. */ }
            fail('INVALID_RESULT');
        }
        if (!(/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(documentId) ||
            (/^[0-9A-Fa-f]{32}$/.test(documentId) && !/^0{32}$/.test(documentId)))) {
            try { if (diagnosticTrace) { diagnosticTrace[0] = 3; diagnosticTrace[1] = 4; } } catch (_) { /* Evidence only. */ }
            fail('INVALID_RESULT');
        }
        const raw = data(value, 'result');
        let result;
        if (data(raw, 'status') === 'OK') result = success(raw);
        else {
            exact(raw, ['status', 'stage', 'code']);
            const stage = data(raw, 'stage'), code = data(raw, 'code');
            if (data(raw, 'status') !== 'ERROR' || typeof stage !== 'string' || typeof code !== 'string' ||
                !Object.hasOwn(ERRORS, stage) || !ERRORS[stage].includes(code)) fail('INVALID_RESULT');
            result = { status: 'ERROR', stage, code };
        }
        const projected = { version: 1, operationId, route: { tabId, frameId: 0, documentId }, result };
        if (utf8Bytes(JSON.stringify(projected)) > LIMITS.envelope) fail('DTO_LIMIT');
        return projected;
    });
}

module.exports = Object.freeze({ FIELDS, MAIN_ERRORS, LIMITS, utf8Bytes, validateMainResult, validateEnvelope });

},
"src/bootstrap-coordinator.js":function(module,exports,require){
'use strict';

const extractBootstrap = require('./bootstrap-extractor.js');
const { validateMainResult, validateEnvelope } = require('./bootstrap-contract.js');

// Dormant private-channel adapter, not a runtime listener or acquisition owner.
// consumePermit is a private harness port until M2 supplies the real owner.
// Only true/false recognizes the original operation (grant/denial). Anything
// else, including a lost reply, is unrecognized: no reflected application DTO.
// A valid route/schema or operationId is correlation, never READ authority.
function createBootstrapCourier({ scripting, extensionId, channel, operationId, consumePermit, nativeMode, trace = () => {} }) {
    let started = false, active = true, subscribed = false;
    let port = channel, permit = consumePermit, execute = null, route = null;
    const outcome = status => Object.freeze({ status });

    function release() {
        active = false;
        if (subscribed) {
            subscribed = false;
            try { port.onDisconnect.removeListener(interrupt); } catch { /* No retry or raw error. */ }
        }
        port = null; permit = null; execute = null;
    }
    function interrupt() { release(); }

    // Browser MessageSender only; no payload-selected route, URL or function.
    try {
        const sender = port.sender;
        const candidate = { tabId: sender.tab.id, frameId: sender.frameId, documentId: sender.documentId };
        const checked = validateEnvelope({ version: 1, operationId, route: candidate,
            result: { status: 'ERROR', stage: 'COORDINATOR', code: 'PERMIT_DENIED' } });
        if (typeof extensionId === 'string' && /^[a-p]{32}$/.test(extensionId) && sender.id === extensionId &&
            checked.valid && typeof permit === 'function' && typeof port.postMessage === 'function' &&
            typeof port.onDisconnect.addListener === 'function' && typeof port.onDisconnect.removeListener === 'function' &&
            typeof scripting.executeScript === 'function') {
            route = Object.freeze(checked.value.route);
            execute = scripting.executeScript.bind(scripting);
            // Observe the original channel as soon as this operation is bound,
            // including a disconnect before dispatch is called.
            subscribed = true;
            port.onDisconnect.addListener(interrupt);
        }
    } catch { release(); /* No reflection for unrouteable/unavailable input. */ }

    function envelope(result) {
        return validateEnvelope({ version: 1, operationId, route, result });
    }
    function error(code) {
        return { status: 'ERROR', stage: 'COORDINATOR', code };
    }
    function deliver(result) {
        if (!active) return outcome('INTERRUPTED');
        let checked = envelope(result);
        // Owner validation failures must not be asserted by this courier.
        if (!checked.valid) checked = envelope(error('RESULT_INVALID'));
        if (!checked.valid) return outcome('DROPPED');
        // Terminal before calling the original channel (including reentrancy).
        const destination = port;
        release();
        try {
            destination.postMessage(checked.value);
            return outcome('DELIVERED'); // Sent, NOT an owner admission/receipt ACK.
        } catch { return outcome('INTERRUPTED'); }
    }
    function inspect(results) {
        if (!Array.isArray(results) || results.length !== 1) return error('RESULT_INVALID');
        const item = results[0];
        if (!item || typeof item !== 'object') return error('RESULT_INVALID');
        if (item.frameId !== route.frameId || item.documentId !== route.documentId) return error('RESULT_ROUTE_MISMATCH');
        const checked = validateMainResult(item.result);
        if (!checked.valid) return error('RESULT_INVALID');
        return checked.value.status === 'OK' ? checked.value
            : { status: 'ERROR', stage: 'MAIN', code: checked.value.code };
    }
    async function dispatch() {
        if (started) return outcome('IGNORED');
        started = true;
        if (!active || !route || !execute || (nativeMode !== undefined && nativeMode !== 'live' && nativeMode !== 'replay')) {
            trace('MAIN_EXTRACT','DENIED_POLICY','DOCUMENT_UNAVAILABLE');
            release(); return outcome('DROPPED');
        }
        try {
            let granted;
            try { granted = await permit(Object.freeze({ operationId, route })); }
            catch { return outcome('INTERRUPTED'); }
            if (!active) return outcome('INTERRUPTED');
            if (granted !== true && granted !== false) return outcome('DROPPED');
            if (granted === false) return deliver(error('PERMIT_DENIED'));
            let results;
            trace('MAIN_EXTRACT','STARTED','EXTRACT_REQUESTED');
            try {
                results = await execute({ target: { tabId: route.tabId, documentIds: [route.documentId] },
                    world: 'MAIN', func: extractBootstrap,
                    ...(nativeMode === undefined ? {} : { args: [nativeMode] }) });
            } catch { trace('MAIN_EXTRACT','ERROR_UNEXPECTED','INJECTION_FAILED'); return deliver(error('INJECTION_FAILED')); }
            if (!active) return outcome('INTERRUPTED');
            trace('MAIN_EXTRACT','PASS','EXTRACT_RETURNED');
            const checked = inspect(results);
            trace('MAIN_EXTRACT',checked.status==='OK'?'PASS':checked.code==='EXTRACTION_EXCEPTION'?'ERROR_UNEXPECTED':'DENIED_POLICY',
                checked.status==='OK'?'EXTRACT_VALID':checked.code);
            return deliver(checked);
        } catch { return deliver(error('RESULT_INVALID')); }
        finally { release(); }
    }
    return Object.freeze({ dispatch, interrupt });
}

module.exports = Object.freeze({ createBootstrapCourier });

},
"src/bootstrap-extractor.js":function(module,exports,require){
'use strict';

(function () {
// Dormant, fixed MAIN function. Self-contained for later packaged injection.
// MAIN is hostile: descriptor/prototype traps and replaced intrinsics can run code.
function extractBootstrap(nativeMode) {
    const fields = ['clientName', 'clientVersion', 'hl', 'gl', 'visitorData', 'userInterfaceTheme',
        'timeZone', 'utcOffsetMinutes', 'platform', 'clientFormFactor', 'browserName',
        'browserVersion', 'osName', 'osVersion', 'screenDensityFloat',
        'screenHeightPoints', 'screenPixelDensity', 'screenWidthPoints'];
    const stop = code => { throw code; };
    const object = value => value !== null && typeof value === 'object';
    function lookup(value, key, max = 2, watchData = false, initialC1 = false) {
        if (!object(value)) stop('INVALID_SOURCE');
        let node = value;
        for (let depth = 0; depth <= max; depth++) {
            const d = Object.getOwnPropertyDescriptor(node, key);
            if (d) {
                if (Object.prototype.hasOwnProperty.call(d, 'value')) return initialC1 ? { state: 'FOUND', value: d.value } : { present: true, value: d.value };
                if (watchData && depth === 1 && typeof d.get === 'function') return { present: true, value: d.get.call(value) };
                stop('ACCESSOR_FORBIDDEN');
            }
            node = Object.getPrototypeOf(node);
            if (node === null) return initialC1 ? { state: 'ABSENT' } : { present: false };
        }
        // Approved H3/H5 exception: only the first optional C1 selection may
        // advance on normal bound completion. Exceptions still propagate.
        if (initialC1) return { state: 'C1_BOUNDED_UNRESOLVED' };
        stop('PROTOTYPE_EXHAUSTED');
    }
    function required(value, key) {
        const result = lookup(value, key);
        if (!result.present) stop('INVALID_SOURCE');
        return result.value;
    }
    function text(value, cap, code, nonempty = false) {
        if (typeof value !== 'string' || (nonempty && !value.length)) stop(code);
        if (value.length > cap) stop('PRECHECK_LIMIT');
        // Fixed code-unit walk, no page TextEncoder or source serialization.
        let bytes = 0;
        for (let i = 0; i < value.length; i++) {
            const c = value.charCodeAt(i);
            if (c >= 0xd800 && c <= 0xdbff) {
                const next = value.charCodeAt(++i);
                if (!(next >= 0xdc00 && next <= 0xdfff)) stop('INVALID_STRING');
                bytes += 4;
            } else if (c >= 0xdc00 && c <= 0xdfff) stop('INVALID_STRING');
            else bytes += c < 128 ? 1 : c < 2048 ? 2 : 3;
        }
        if (bytes > cap) stop('PRECHECK_LIMIT');
        return value;
    }
    function leaf(key, value) {
        if (value === null || value === undefined || value === '') return { keep: false };
        const integer = key === 'clientName' || key === 'utcOffsetMinutes' || key === 'screenHeightPoints' || key === 'screenWidthPoints';
        const density = key === 'screenDensityFloat' || key === 'screenPixelDensity';
        if (typeof value === 'string' && (!integer || key === 'clientName') && !density) {
            return { keep: true, value: text(value, key === 'visitorData' ? 8192 : 1024, 'INVALID_CONTEXT') };
        }
        if (typeof value !== 'number' || !(integer ? Number.isSafeInteger(value) : density && Number.isFinite(value)) ||
            (key !== 'clientName' && key !== 'utcOffsetMinutes' && value < 0)) stop('INVALID_CONTEXT');
        return { keep: true, value };
    }
    function project(source, scalar = false) {
        if (!object(source)) stop('INVALID_CONTEXT');
        let selected = source;
        if (!scalar) {
            const client = lookup(source, 'client');
            if (client.present && object(client.value)) selected = client.value;
        }
        const client = Object.create(null);
        let count = 0, present = 0;
        const scalarKeys = ['INNERTUBE_CONTEXT_CLIENT_NAME', 'INNERTUBE_CONTEXT_CLIENT_VERSION', 'HL', 'GL', 'VISITOR_DATA'];
        const length = scalar ? 5 : fields.length;
        for (let i = 0; i < length; i++) {
            const d = lookup(selected, scalar ? scalarKeys[i] : fields[i]);
            if (!d.present) continue;
            present++;
            const result = leaf(fields[i], d.value);
            if (result.keep) { client[fields[i]] = result.value; count++; }
        }
        if (!count) {
            if (scalar && !present) return null;
            stop('INVALID_CONTEXT');
        }
        const context = Object.create(null);
        context.client = client;
        return context;
    }
    function selectContext() {
        const c1 = lookup(window, 'INNERTUBE_CONTEXT', 2, false, true);
        if (c1.state === 'FOUND') return { source: 'C1', context: project(c1.value) };
        if (c1.state !== 'ABSENT' && c1.state !== 'C1_BOUNDED_UNRESOLVED') stop('INVALID_SOURCE');
        const ytcfg = lookup(window, 'ytcfg');
        if (!ytcfg.present) stop('ABSENT_CONTEXT');
        if (!object(ytcfg.value)) stop('INVALID_SOURCE');
        const data = lookup(ytcfg.value, 'data_');
        if (!data.present) stop('ABSENT_CONTEXT');
        if (!object(data.value)) stop('INVALID_SOURCE');
        const c2 = lookup(data.value, 'INNERTUBE_CONTEXT');
        if (c2.present) return { source: 'C2', context: project(c2.value) };
        const c3 = project(data.value, true);
        if (!c3) stop('ABSENT_CONTEXT');
        return { source: 'C3', context: c3 };
    }
    try {
        const currentDocument = document;
        const root = currentDocument.querySelector('ytd-watch-flexy');
        if (!root || root.ownerDocument !== currentDocument || !root.isConnected) stop('INVALID_SOURCE');
        const snapshot = lookup(root, 'data', 1, true);
        if (!snapshot.present) stop('INVALID_SOURCE');
        const watch = snapshot.value;
        const endpoint = required(required(watch, 'currentVideoEndpoint'), 'watchEndpoint');
        const targetId = text(required(endpoint, 'videoId'), 1024, 'INVALID_TARGET', true);
        const contents = required(required(watch, 'contents'), 'twoColumnWatchNextResults');
        const renderer = required(required(contents, 'conversationBar'), 'liveChatRenderer');
        // One original bounded descriptor walk. Only genuine absence can use
        // the original operation's private Native corroboration argument.
        const mode = lookup(renderer, 'isReplay');
        if (!mode.present && nativeMode !== 'live' && nativeMode !== 'replay') stop('INVALID_SOURCE');
        const replay = mode.present ? mode.value : nativeMode === 'replay';
        if (replay !== true && replay !== false) stop('INVALID_MODE');
        const continuations = required(renderer, 'continuations');
        const token = required(required(required(continuations, '0'), 'reloadContinuationData'), 'continuation');
        const continuation = text(token, 32768, 'INVALID_CONTINUATION', true);
        const chosen = selectContext();
        if (document !== currentDocument || currentDocument.querySelector('ytd-watch-flexy') !== root ||
            root.ownerDocument !== currentDocument || !root.isConnected) stop('INVALID_SOURCE');
        const result = Object.create(null);
        result.status = 'OK'; result.source = chosen.source; result.targetId = targetId;
        result.mode = replay ? 'replay' : 'live'; result.continuation = continuation; result.context = chosen.context;
        return result;
    } catch (code) {
        const codes = ['ABSENT_CONTEXT', 'INVALID_SOURCE', 'ACCESSOR_FORBIDDEN', 'PROTOTYPE_EXHAUSTED',
            'INVALID_CONTEXT', 'INVALID_CONTINUATION', 'INVALID_TARGET', 'INVALID_MODE',
            'INVALID_STRING', 'PRECHECK_LIMIT', 'EXTRACTION_EXCEPTION'];
        const result = Object.create(null);
        result.status = 'ERROR';
        result.code = typeof code === 'string' && codes.includes(code) ? code : 'EXTRACTION_EXCEPTION';
        return result;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = extractBootstrap;
})();

},
"src/bridge-admission.js":function(module,exports,require){
'use strict';

// Dormant in-process observation only. No public channel or Scope completion API.
const pending = require('./pending-selection.js');

function createBridgeAdmissionObserver({ runtime, pendingOwner }) {
    const owner = pending.clonePendingOwner(pendingOwner);
    if (!owner || (runtime !== null && typeof runtime?.enqueue !== 'function')) return null;
    const observations = new WeakMap(), faults = new Set();
    const counts = { attempts: 0, admitted: 0, rejected: 0, unknown: 0 };
    function increment(key) {
        if (counts[key] >= Number.MAX_SAFE_INTEGER) faults.add('COUNTER_OVERFLOW');
        else counts[key]++;
    }
    function snapshot() {
        try {
            if (typeof runtime?.queue?.snapshot !== 'function' || typeof runtime?.status !== 'function' ||
                typeof runtime?.queue?.successfulLaunchSequence !== 'function') return null;
            const items = runtime.queue.snapshot(), state = runtime.status().state;
            const credit = runtime.queue.successfulLaunchSequence();
            if (!Array.isArray(items) || !['IDLE', 'ARMED'].includes(state) || !Number.isSafeInteger(credit) || credit < 0 ||
                items.some(item => !item || !Object.isFrozen(item) || !pending.clonePendingOwner(item.pendingOwner))) return null;
            return { items: items.slice(), credit };
        } catch (_) { return null; }
    }
    function publish(record, status, reason, returned, addedOwned = null) {
        record.receipt = Object.freeze({ status, reason, returned, addedOwned,
            projection: status === 'UNKNOWN' ? null : Object.freeze({
                enqueued: status === 'ADMITTED' ? 1 : 0,
                bridgeAdmissionRejected: status === 'VERIFIED_NO_ADMISSION' ? 1 : 0,
                pendingExplicitDrop: 0 }) });
        increment(status === 'ADMITTED' ? 'admitted' : status === 'VERIFIED_NO_ADMISSION' ? 'rejected' : 'unknown');
        if (status === 'UNKNOWN') faults.add(reason);
    }
    function enqueue(occurrence, payload, options) {
        if (!occurrence || typeof occurrence !== 'object' || observations.has(occurrence)) {
            faults.add('INVALID_OR_DUPLICATE_OCCURRENCE');
            throw new TypeError('INVALID_OR_DUPLICATE_OCCURRENCE');
        }
        const record = { receipt: null };
        observations.set(occurrence, record); increment('attempts');
        if (runtime === null) {
            publish(record, 'VERIFIED_NO_ADMISSION', 'RUNTIME_UNAVAILABLE', false, 0);
            // Arithmetic disposition is known, but no Runtime collector exists.
            faults.add('RUNTIME_UNAVAILABLE');
            return false;
        }
        const before = snapshot();
        let returned;
        try { returned = runtime.enqueue(payload, options); }
        catch (error) {
            const after = snapshot();
            let added = null;
            try {
                if (before && after) added = after.items.filter(item => !before.items.includes(item) && pending.samePendingOwner(item.pendingOwner, owner)).length;
            } catch (_) { /* Incomplete observation must not replace the original exception. */ }
            publish(record, 'UNKNOWN', 'ENQUEUE_THROWN', null, added);
            throw error; // Preserve the original exception, including partial mutation.
        }
        const after = snapshot();
        try {
            if (!before || !after || !pending.samePendingOwner(payload?.pendingOwner, owner)) {
                publish(record, 'UNKNOWN', 'QUEUE_EVIDENCE_UNAVAILABLE', typeof returned === 'boolean' ? returned : null);
                return returned;
            }
            const added = after.items.filter(item => !before.items.includes(item));
            const addedOwned = added.filter(item => pending.samePendingOwner(item.pendingOwner, owner));
            const unchanged = before.credit === after.credit && before.items.length === after.items.length &&
                before.items.every((item, index) => item === after.items[index]);
            if (returned === false && unchanged && addedOwned.length === 0) {
                publish(record, 'VERIFIED_NO_ADMISSION', 'ENQUEUE_DECLINED_NO_ADMISSION', false, 0);
            } else if (returned === true && added.length === 1 && addedOwned.length === 1 &&
                addedOwned[0].payload === payload && before.credit === after.credit && after.items.length === before.items.length + 1 &&
                before.items.every((item, index) => item === after.items[index])) {
                publish(record, 'ADMITTED', 'SUCCESSFUL_ENQUEUE', true, 1);
            } else {
                // A real immediate capacity removal, unusual return, or contradictory
                // result needs its own actual producer. Never reinterpret it as rejection.
                publish(record, 'UNKNOWN', 'ADMISSION_EVIDENCE_INCONSISTENT', typeof returned === 'boolean' ? returned : null, addedOwned.length);
            }
        } catch (_) {
            // Observing a payload/queue descriptor must not replace the actual
            // enqueue return with an instrumentation exception.
            publish(record, 'UNKNOWN', 'ADMISSION_METADATA_UNKNOWN', typeof returned === 'boolean' ? returned : null);
        }
        return returned;
    }
    return Object.freeze({
        enqueue,
        receipt: occurrence => observations.get(occurrence)?.receipt || null,
        status: () => Object.freeze({ ...counts, state: faults.size ? 'UNKNOWN' : 'OBSERVING',
            faults: Object.freeze([...faults]), scopeClosure: 'NOT_IMPLEMENTED' })
    });
}

module.exports = Object.freeze({ createBridgeAdmissionObserver });

},
"src/chat-frame-role-core.js":function(module,exports,require){
(function (global) {
    function classifyChatFramePath(pathname) {
        if (pathname === '/live_chat') return 'LIVE_CHAT';
        if (pathname === '/live_chat_replay') return 'REPLAY_CHAT';
        return 'UNSUPPORTED';
    }

    const api = Object.freeze({ classifyChatFramePath });
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    global.LiveFlowChatFrameRoleCore = api;
})(typeof window !== 'undefined' ? window : globalThis);

},
"src/chat-read-core.js":function(module,exports,require){
(function (global) {
    const LIVEFLOW_MIN_READ_DELAY_MS = 1000;
    const LIVEFLOW_MAX_TIMER_DELAY_MS = 2147483647;
    const SUPPORTED_CONTINUATION_TYPES = [
        'nextContinuationData',
        'invalidationContinuationData',
        'timedContinuationData',
        'reloadContinuationData'
    ];
    const MAX_AUTHOR_NAME_LENGTH = 100;
    const MAX_AMOUNT_TEXT_LENGTH = 64;
    const MAX_IMAGE_ALT_LENGTH = 160;

    function normalizeDisplayText(value, maxLength) {
        return typeof value === 'string' ? value.slice(0, maxLength) : '';
    }

    function normalizeAuthorRole(authorBadges) {
        if (!Array.isArray(authorBadges)) return 'guest';
        const roles = new Set();
        for (const entry of authorBadges) {
            const badge = entry?.liveChatAuthorBadgeRenderer;
            if (!badge || typeof badge !== 'object') continue;
            const iconType = badge.icon?.iconType;
            if (iconType === 'OWNER') roles.add('owner');
            else if (iconType === 'MODERATOR') roles.add('moderator');
            // A custom author badge thumbnail is the membership discriminator, not its URL or tooltip.
            else if (badge.icon === undefined && normalizeThumbnailImage(badge.customThumbnail)) roles.add('member');
        }
        // The existing single-role schema cannot express conflicting role evidence safely.
        return roles.size === 1 ? roles.values().next().value : 'guest';
    }

    class ChatMessage {
        constructor({ id, authorName, message, timestampUsec, authorPhoto, authorBadges, badges, messageType, authorRole, messageRuns, authorExternalChannelId, purchaseAmountText, sticker, colors }) {
            this.id = id || '';
            this.authorName = authorName || '';
            this.message = message || '';
            this.timestampUsec = timestampUsec || '';
            this.authorPhoto = authorPhoto || '';
            this.authorBadges = Array.isArray(authorBadges) ? authorBadges : Array.isArray(badges) ? badges : [];
            this.badges = this.authorBadges;
            this.messageType = messageType || 'text';
            this.authorRole = ['guest', 'member', 'moderator', 'owner'].includes(authorRole) ? authorRole : 'guest';
            this.messageRuns = Array.isArray(messageRuns) ? messageRuns : [];
            this.authorExternalChannelId = authorExternalChannelId || '';
            this.purchaseAmountText = purchaseAmountText || '';
            this.sticker = sticker && typeof sticker === 'object' ? sticker : null;
            this.colors = colors && typeof colors === 'object' ? colors : {};
        }

        static fromRenderer(renderer, messageType = 'text') {
            if (!renderer) {
                return new ChatMessage({});
            }

            const authorName = normalizeDisplayText(renderer.authorName?.simpleText ||
                renderer.authorName?.runs?.map((run) => run.text).join('') ||
                '', MAX_AUTHOR_NAME_LENGTH);

            const sourceRuns = Array.isArray(renderer.message?.runs)
                ? renderer.message.runs
                : [];
            const messageRuns = normalizeMessageRuns(sourceRuns);
            const messageText = messageRuns.map((run) => run.type === 'text' ? run.text : run.alt).join('');

            const firstThumbnail = normalizeThumbnailImage(renderer.authorPhoto);

            const badges = Array.isArray(renderer.authorBadges)
                ? renderer.authorBadges.map((badge) => badge?.liveChatAuthorBadgeRenderer?.tooltip || badge?.tooltip || 'badge')
                : [];

            return new ChatMessage({
                id: renderer.id || '',
                authorName,
                message: messageText,
                timestampUsec: renderer.timestampUsec || '',
                authorPhoto: firstThumbnail,
                authorBadges: badges,
                messageType,
                authorRole: normalizeAuthorRole(renderer.authorBadges),
                messageRuns,
                authorExternalChannelId: renderer.authorExternalChannelId || '',
                purchaseAmountText: normalizeDisplayText(renderer.purchaseAmountText?.simpleText, MAX_AMOUNT_TEXT_LENGTH),
                sticker: messageType === 'superSticker' ? normalizeSticker(renderer.sticker) : null,
                colors: normalizeObservedColors(renderer)
            });
        }
    }

    function normalizeReadImageUrl(value) {
        if (typeof value !== 'string' || !value) return '';
        try {
            const url = new URL(value);
            return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
        } catch {
            return '';
        }
    }

    function getAccessibilityLabel(value) {
        const label = value?.accessibilityData?.label;
        return normalizeDisplayText(label, MAX_IMAGE_ALT_LENGTH);
    }

    function normalizeThumbnailImage(value) {
        const thumbnails = Array.isArray(value?.thumbnails) ? value.thumbnails : [];
        for (const thumbnail of thumbnails) {
            const url = normalizeReadImageUrl(thumbnail?.url);
            if (url) return url;
        }
        return '';
    }

    function normalizeMessageRuns(runs) {
        if (!Array.isArray(runs)) return [];
        const normalized = [];
        for (const run of runs) {
            if (typeof run?.text === 'string' && run.text) {
                normalized.push({ type: 'text', text: run.text });
                continue;
            }
            if (!run?.emoji || typeof run.emoji !== 'object') continue;
            const url = normalizeThumbnailImage(run.emoji.image);
            if (!url) continue;
            const accessibilityAlt = getAccessibilityLabel(run.emoji.image?.accessibility);
            const shortcut = Array.isArray(run.emoji.shortcuts) && typeof run.emoji.shortcuts[0] === 'string'
                ? normalizeDisplayText(run.emoji.shortcuts[0], MAX_IMAGE_ALT_LENGTH)
                : '';
            normalized.push({ type: 'image', url, alt: accessibilityAlt || shortcut, isCustomEmoji: run.emoji.isCustomEmoji === true });
        }
        return normalized;
    }

    function normalizeSticker(sticker) {
        if (!sticker || typeof sticker !== 'object') return null;
        const url = normalizeThumbnailImage(sticker);
        if (!url) return null;
        return { url, alt: getAccessibilityLabel(sticker.accessibility) };
    }

    function normalizeObservedColors(renderer) {
        const keys = ['headerBackgroundColor', 'headerTextColor', 'bodyBackgroundColor', 'bodyTextColor', 'authorNameTextColor', 'moneyChipBackgroundColor', 'moneyChipTextColor', 'backgroundColor'];
        const colors = {};
        for (const key of keys) {
            if (typeof renderer?.[key] === 'number' && Number.isInteger(renderer[key])) colors[key] = renderer[key];
        }
        return colors;
    }

    function parseChatAction(action) {
        const item = action?.addChatItemAction?.item;
        if (!item || typeof item !== 'object') return [];
        if (item.liveChatTextMessageRenderer) return [ChatMessage.fromRenderer(item.liveChatTextMessageRenderer, 'text')];
        // Membership milestone bodies share NORMAL text semantics; headers are metadata.
        if (item.liveChatMembershipItemRenderer) return [ChatMessage.fromRenderer(item.liveChatMembershipItemRenderer, 'text')];
        if (item.liveChatPaidMessageRenderer) return [ChatMessage.fromRenderer(item.liveChatPaidMessageRenderer, 'superChat')];
        if (item.liveChatPaidStickerRenderer) return [ChatMessage.fromRenderer(item.liveChatPaidStickerRenderer, 'superSticker')];
        return [];
    }

    function extractChatMessages(response, trace) {
        const source = response?.continuationContents?.liveChatContinuation?.actions;
        const actions = source || [];
        if (trace?.mode === 'live') {
            if (!Array.isArray(source)) failTrace(trace, 'MISSING_ACTIONS');
            else trace.outerActionCount = observeTraceLength(trace, actions);
        }
        let visited = 0;
        const messages = actions.flatMap((action, index) => {
            if (trace) {
                incrementTrace(trace, 'visitedLeafActions'); visited++;
                if (trace.mode === 'live') incrementTrace(trace, 'visitedOuterActions');
                observeTraceIndex(trace, actions, index);
            }
            const slot = trace?.slots ? beginParserSlot(trace, index) : null;
            const result = parseChatAction(action);
            if (trace) {
                incrementTrace(trace, 'completedLeafActions');
                if (result.length) incrementTrace(trace, 'normalizedOutputs', result.length);
                else incrementTrace(trace, 'noMessageActions');
                if (result.length > 1) failTrace(trace, 'OUTPUT_ARITY');
            }
            if (slot) {
                slot.state = result.length ? 'OUTPUT' : 'NO_OUTPUT';
                slot.outputCount = result.length;
            }
            return result;
        });
        if (trace && visited !== observeTraceLength(trace, actions)) failTrace(trace, 'NON_DENSE_ACTIONS');
        return messages;
    }

    function extractChatMessagesFromResponse(response) {
        return extractChatMessages(response, null);
    }

    function extractContinuationFromResponse(response) {
        return extractContinuationInfoFromResponse(response)?.continuation || null;
    }

    function extractContinuationInfoFromResponse(response) {
        const continuations = response?.continuationContents?.liveChatContinuation?.continuations || [];
        for (const type of SUPPORTED_CONTINUATION_TYPES) {
            for (const continuation of continuations) {
                const data = continuation?.[type];
                if (data?.continuation) {
                    const timeoutMs = typeof data.timeoutMs === 'number' && Number.isFinite(data.timeoutMs) && data.timeoutMs >= 0
                        ? data.timeoutMs
                        : null;
                    return { continuation: data.continuation, timeoutMs, type };
                }
            }
        }

        return null;
    }

    function getContinuationTypes(response) {
        const continuations = response?.continuationContents?.liveChatContinuation?.continuations || [];
        return SUPPORTED_CONTINUATION_TYPES.filter((type) => continuations.some((continuation) => Boolean(continuation?.[type])));
    }

    function extractInitialLiveChatContinuation(initialData) {
        const continuation = initialData
            ?.contents
            ?.twoColumnWatchNextResults
            ?.conversationBar
            ?.liveChatRenderer
            ?.continuations?.[0]
            ?.reloadContinuationData
            ?.continuation;

        return typeof continuation === 'string' && continuation ? continuation : '';
    }

    function classifyInitialChatMode(initialData) {
        const renderer = initialData
            ?.contents
            ?.twoColumnWatchNextResults
            ?.conversationBar
            ?.liveChatRenderer;
        if (!renderer || typeof renderer !== 'object') return 'unknown';
        if (renderer.isReplay === true) return 'replay';
        if (renderer.isReplay === false) return 'live';
        return 'unknown';
    }

    function classifySameTargetChatModeTransition(input = {}) {
        const previousMode = ['live', 'replay'].includes(input.previousMode) ? input.previousMode : 'unknown';
        const nextMode = ['live', 'replay'].includes(input.nextMode) ? input.nextMode : 'unknown';
        const previousTargetIdentity = typeof input.previousTargetIdentity === 'string' ? input.previousTargetIdentity : '';
        const nextTargetIdentity = typeof input.nextTargetIdentity === 'string' ? input.nextTargetIdentity : '';
        if (previousMode === 'live' && nextMode === 'replay' && previousTargetIdentity.length > 0 &&
            previousTargetIdentity === nextTargetIdentity) return 'LIVE_TO_REPLAY';
        return 'NONE';
    }

    function computeReplayAccountingLoss(input = {}) {
        const keys = ['bridged', 'enqueued', 'selected', 'stale', 'pending', 'displayed'];
        if (keys.some((key) => !Number.isInteger(input[key]) || input[key] < 0)) {
            return Object.freeze({ bridge: 0, scheduler: 0, display: 0, total: 0, valid: false });
        }
        const bridge = Math.max(0, input.bridged - input.enqueued);
        const scheduler = Math.max(0, input.enqueued - input.selected - input.stale - input.pending);
        const display = Math.max(0, input.selected - input.displayed);
        return Object.freeze({ bridge, scheduler, display, total: bridge + scheduler + display, valid: true });
    }

    const REPLAY_BLANK_CAUSES = Object.freeze([
        'SOURCE_SPARSE', 'ACQUISITION_GAP', 'BEFORE_START_FILTER', 'STALE_DROP', 'CAPACITY_DROP',
        'PENDING_NOT_PROMOTED', 'SCHEDULER_BLOCKED', 'SCHEDULER_DROP', 'RENDERER_NOT_DISPLAYED',
        'LIFECYCLE_DISCARD', 'UNACCOUNTED_LOSS', 'UNKNOWN'
    ]);

    function nonnegativeInteger(value) {
        return Number.isInteger(value) && value >= 0 ? value : null;
    }

    function conserveReplayBoundary(input, forwarded = 0, explicitRemoval = 0, retained = 0) {
        const values = [input, forwarded, explicitRemoval, retained].map(nonnegativeInteger);
        if (values.some((value) => value === null)) {
            return Object.freeze({ input: 0, forwarded: 0, explicitRemoval: 0, retained: 0, lost: 0, overflow: 0, valid: false });
        }
        const accounted = values[1] + values[2] + values[3];
        return Object.freeze({
            input: values[0], forwarded: values[1], explicitRemoval: values[2], retained: values[3],
            lost: Math.max(0, values[0] - accounted), overflow: Math.max(0, accounted - values[0]),
            valid: accounted === values[0]
        });
    }

    function computeReplayAccountingLedger(input = {}) {
        const count = (key) => nonnegativeInteger(input[key]) ?? 0;
        const parser = conserveReplayBoundary(count('receivedActions'), count('parsed'), count('parseFailed'), count('parserRetained'));
        const classification = conserveReplayBoundary(count('parsed'), count('displayable'),
            count('invalid') + count('unsupported'), count('classificationRetained'));
        const temporal = conserveReplayBoundary(count('displayable'), count('dueClassified') + count('futureClassified'),
            count('beforeStartFiltered') + count('temporalInvalid') + count('exactIdDeduped') + count('temporalDiscarded'), count('temporalRetained'));
        const dueBridge = conserveReplayBoundary(count('dueClassified'), count('dueBridged'),
            count('dueDropped'), count('dueRetained'));
        const future = conserveReplayBoundary(count('futureClassified'), count('futurePromoted'),
            count('capacityDropped'), count('futureQueued'));
        const bridge = conserveReplayBoundary(count('dueBridged'), count('enqueued'),
            count('bridgeDeduped') + count('bridgeFiltered') + count('lifecycleDiscarded') + count('generationDiscarded') +
                count('bridgeAdmissionRejected'),
            count('bridgeRetained'));
        const pending = conserveReplayBoundary(count('enqueued'), count('schedulerEligible'),
            count('pendingExplicitDrop'), count('pendingRetained'));
        const scheduler = conserveReplayBoundary(count('schedulerEligible'), count('selected'),
            count('staleDropped') + count('schedulerExplicitDrop'), count('schedulerRetained'));
        const launch = conserveReplayBoundary(count('selected'), count('launched'),
            count('launchRejected'), count('launchRetained'));
        const renderer = conserveReplayBoundary(count('launched'), count('displayed'),
            count('rendererDropped'), count('rendererRetained'));
        const stages = Object.freeze({ parser, classification, temporal, dueBridge, future, bridge, pending, scheduler, launch, renderer });
        const lostUnaccounted = Object.values(stages).reduce((sum, stage) => sum + stage.lost, 0);
        const overflowUnaccounted = Object.values(stages).reduce((sum, stage) => sum + stage.overflow, 0);
        return Object.freeze({ stages, lostUnaccounted, overflowUnaccounted,
            valid: Object.values(stages).every((stage) => stage.valid) });
    }

    function classifyReplayCount(value) {
        if (!Number.isInteger(value) || value < 0) return 'UNKNOWN';
        if (value === 0) return 'ZERO';
        if (value <= 2) return 'FEW';
        if (value <= 10) return 'SOME';
        return 'MANY';
    }

    function classifyReplayBlankCause(input = {}) {
        const count = (key) => nonnegativeInteger(input[key]) ?? 0;
        if (count('lostUnaccounted') > 0 || input.conservationValid === false) return 'UNACCOUNTED_LOSS';
        if (count('lifecycleDiscarded') + count('generationDiscarded') > 0) return 'LIFECYCLE_DISCARD';
        if (count('currentWindowDisplayed') > 0) return 'UNKNOWN';
        if (count('rendererDropped') + count('launchRejected') > 0 || count('selected') > count('launched')) return 'RENDERER_NOT_DISPLAYED';
        if (count('schedulerExplicitDrop') > 0) return 'SCHEDULER_DROP';
        if (count('staleDropped') > 0) return 'STALE_DROP';
        if (count('schedulerRetained') > 0 || count('schedulerBlocked') > 0) return 'SCHEDULER_BLOCKED';
        if (count('capacityDropped') > 0 && count('currentWindowDue') === 0) return 'CAPACITY_DROP';
        if (count('currentWindowDisplayable') > 0 && count('currentWindowDue') === 0 && count('futureQueued') > 0) return 'PENDING_NOT_PROMOTED';
        if (count('beforeStartFiltered') > 0 && count('currentWindowInput') > 0 && count('currentWindowDue') === 0) return 'BEFORE_START_FILTER';
        if (count('currentWindowInput') === 0 && input.sourceSparse === true) return 'SOURCE_SPARSE';
        if (count('currentWindowInput') === 0 && (input.acquisitionForward === true || input.coverageGap === true)) return 'ACQUISITION_GAP';
        return 'UNKNOWN';
    }

    function compareReplayPipelinePaths(normal = {}, seek = {}) {
        const keys = ['currentWindowInput', 'currentWindowDisplayable', 'currentWindowDue', 'currentWindowEnqueued',
            'currentWindowSelected', 'currentWindowDisplayed'];
        const firstDifference = keys.find((key) => (nonnegativeInteger(normal[key]) ?? 0) !== (nonnegativeInteger(seek[key]) ?? 0)) || 'NONE';
        return Object.freeze({ firstDifference, equal: firstDifference === 'NONE' });
    }

    const REPLAY_RUNTIME_EPISODE_STATES = Object.freeze(['IDLE', 'SUSPECTED', 'CONFIRMED', 'RECOVERED']);

    function classifyReplayActivity(value) {
        if (!Number.isInteger(value) || value < 0) return 'UNKNOWN';
        if (value <= 2) return 'LOW';
        if (value <= 10) return 'MEDIUM';
        if (value <= 30) return 'HIGH';
        return 'BURST';
    }

    function classifyReplayRatio(numerator, denominator) {
        if (!Number.isInteger(numerator) || numerator < 0 || !Number.isInteger(denominator) || denominator <= 0) return 'UNKNOWN';
        const ratio = numerator / denominator;
        if (ratio >= 0.9) return 'PRESERVED';
        if (ratio >= 0.5) return 'REDUCED';
        return 'SEVERELY_REDUCED';
    }

    function firstReplayMissingBoundary(snapshot = {}) {
        const stages = [
            ['INPUT', 'currentWindowInput'], ['DISPLAYABLE', 'currentWindowDisplayable'], ['DUE', 'currentWindowDue'],
            ['ENQUEUED', 'currentWindowEnqueued'], ['SELECTED', 'currentWindowSelected'], ['DISPLAYED', 'currentWindowDisplayed']
        ];
        for (let index = 1; index < stages.length; index += 1) {
            const prior = nonnegativeInteger(snapshot[stages[index - 1][1]]) ?? 0;
            const current = nonnegativeInteger(snapshot[stages[index][1]]) ?? 0;
            if (prior > 0 && current === 0) return stages[index][0];
        }
        return 'NONE';
    }

    function dominantReplayDropReason(snapshot = {}) {
        const reasons = {
            STALE: nonnegativeInteger(snapshot.staleDropped) ?? 0,
            CAPACITY: nonnegativeInteger(snapshot.capacityDropped) ?? 0,
            COLLISION: nonnegativeInteger(snapshot.collisionDropped) ?? 0,
            READABILITY: nonnegativeInteger(snapshot.readabilityDropped) ?? 0,
            DENSITY: nonnegativeInteger(snapshot.densityDropped) ?? 0,
            SUBTITLE: nonnegativeInteger(snapshot.subtitleDropped) ?? 0,
            HARD_SAFETY: nonnegativeInteger(snapshot.hardSafetyDropped) ?? 0,
            LIFECYCLE: nonnegativeInteger(snapshot.lifecycleDiscarded) ?? 0,
            UNACCOUNTED: nonnegativeInteger(snapshot.lostUnaccounted) ?? 0
        };
        const maximum = Math.max(...Object.values(reasons));
        if (maximum === 0) return 'NONE';
        return Object.keys(reasons).find((key) => reasons[key] === maximum) || 'OTHER';
    }

    function createReplayRuntimeObserver({ maximumEpisodes = 8, report } = {}) {
        const limit = Number.isInteger(maximumEpisodes) && maximumEpisodes > 0 ? Math.min(maximumEpisodes, 32) : 8;
        let state = 'IDLE';
        let consecutiveMissing = 0;
        let prior = null;
        let active = null;
        let accountingWarningActive = false;
        let densityWarningActive = false;
        let normalShape = null;
        let seekShape = null;
        const history = [];

        const number = (snapshot, key) => nonnegativeInteger(snapshot?.[key]) ?? 0;
        function delta(snapshot, key) { return Math.max(0, number(snapshot, key) - number(prior, key)); }
        function boundedShape(snapshot) {
            return Object.freeze({
                currentWindowInput: number(snapshot, 'currentWindowInput'),
                currentWindowDisplayable: number(snapshot, 'currentWindowDisplayable'),
                currentWindowDue: number(snapshot, 'currentWindowDue'),
                currentWindowEnqueued: number(snapshot, 'currentWindowEnqueued'),
                currentWindowSelected: number(snapshot, 'currentWindowSelected'),
                currentWindowDisplayed: number(snapshot, 'currentWindowDisplayed')
            });
        }
        function boundedPreEvidence(snapshot) {
            if (!snapshot) return Object.freeze({ observed: false });
            return Object.freeze({ observed: true,
                inputClass: classifyReplayCount(number(snapshot, 'currentWindowInput')),
                displayableClass: classifyReplayCount(number(snapshot, 'currentWindowDisplayable')),
                dueClass: classifyReplayCount(number(snapshot, 'currentWindowDue')),
                selectedClass: classifyReplayCount(number(snapshot, 'currentWindowSelected')),
                displayedClass: classifyReplayCount(number(snapshot, 'currentWindowDisplayed')),
                schedulerState: ['IDLE', 'ARMED', 'EVALUATING'].includes(snapshot.schedulerState) ? snapshot.schedulerState : 'UNKNOWN' });
        }
        function emit(type, episode) {
            if (typeof report !== 'function') return;
            try { report(Object.freeze({ type, episode })); } catch {}
        }
        function retain(episode) {
            history.push(Object.freeze(episode));
            if (history.length > limit) history.splice(0, history.length - limit);
        }
        function observe(snapshot = {}, trigger = 'UNKNOWN') {
            const current = boundedShape(snapshot);
            const displayableDelta = delta(snapshot, 'currentWindowDisplayable');
            const displayedDelta = delta(snapshot, 'currentWindowDisplayed');
            const acquisitionGapNow = snapshot.acquisitionForward === true && snapshot.coverageGap === true && displayedDelta === 0;
            const sourceSparseNow = snapshot.sourceSparse === true && displayedDelta === 0;
            const missingNow = (displayableDelta > 0 && displayedDelta === 0) || acquisitionGapNow || sourceSparseNow;
            const recoveryNow = displayedDelta > 0;
            const causeInput = { ...snapshot,
                currentWindowInput: delta(snapshot, 'currentWindowInput'),
                currentWindowDisplayable: displayableDelta,
                currentWindowDue: delta(snapshot, 'currentWindowDue'),
                currentWindowEnqueued: delta(snapshot, 'currentWindowEnqueued'),
                currentWindowSelected: delta(snapshot, 'currentWindowSelected'),
                currentWindowDisplayed: displayedDelta,
                lostUnaccounted: delta(snapshot, 'lostUnaccounted'),
                lifecycleDiscarded: delta(snapshot, 'lifecycleDiscarded'),
                generationDiscarded: delta(snapshot, 'generationDiscarded'),
                rendererDropped: delta(snapshot, 'rendererDropped'),
                launchRejected: delta(snapshot, 'launchRejected'),
                selected: Number.isInteger(snapshot.schedulerSelected)
                    ? delta(snapshot, 'schedulerSelected') : delta(snapshot, 'selected'),
                launched: delta(snapshot, 'launched'),
                schedulerExplicitDrop: delta(snapshot, 'schedulerExplicitDrop'),
                staleDropped: delta(snapshot, 'staleDropped'),
                schedulerBlocked: delta(snapshot, 'schedulerBlocked'),
                capacityDropped: delta(snapshot, 'capacityDropped'),
                beforeStartFiltered: delta(snapshot, 'beforeStartFiltered') };

            if (active) active = { ...active,
                seekIntervened: active.seekIntervened || snapshot.seekActive === true,
                adIntervened: active.adIntervened || snapshot.adActive === true,
                lifecycleIntervened: active.lifecycleIntervened || snapshot.lifecycleChanged === true };
            if (snapshot.lifecycleChanged === true) { normalShape = null; seekShape = null; }
            else if (snapshot.path === 'NORMAL') normalShape = current;
            else if (snapshot.path === 'SEEK') seekShape = current;

            if (missingNow) {
                consecutiveMissing += 1;
                if (state === 'IDLE' || state === 'RECOVERED') {
                    state = 'SUSPECTED';
                    active = { state, observations: consecutiveMissing, firstMissingBoundary: firstReplayMissingBoundary(causeInput),
                        blankCause: classifyReplayBlankCause(causeInput), confidence: 'SUPPORTED', startTrigger: trigger,
                        preEpisodeEvidence: boundedPreEvidence(prior),
                        seekIntervened: snapshot.seekActive === true, adIntervened: snapshot.adActive === true,
                        lifecycleIntervened: snapshot.lifecycleChanged === true };
                } else if (state === 'SUSPECTED' && consecutiveMissing >= 2) {
                    state = 'CONFIRMED';
                    active = { ...active, state, observations: consecutiveMissing,
                        blankCause: classifyReplayBlankCause(causeInput), confidence: 'CONFIRMED', accounting: current };
                    emit('BLANK_CONFIRMED', Object.freeze(active));
                } else if (active) active = { ...active, observations: consecutiveMissing };
            } else if (recoveryNow && (state === 'SUSPECTED' || state === 'CONFIRMED')) {
                const recovered = { ...active, state: 'RECOVERED', recoveryBoundary: 'DISPLAYED', recoveryTrigger: trigger,
                    displayedResumed: true, seekIntervened: active?.seekIntervened || snapshot.seekActive === true,
                    adIntervened: active?.adIntervened || snapshot.adActive === true,
                    lifecycleIntervened: active?.lifecycleIntervened || snapshot.lifecycleChanged === true };
                state = 'RECOVERED';
                active = recovered;
                retain(recovered);
                emit('BLANK_RECOVERED', recovered);
                consecutiveMissing = 0;
            } else if (!missingNow && state === 'SUSPECTED') {
                state = 'IDLE'; active = null; consecutiveMissing = 0;
            }

            const displayable = delta(snapshot, 'displayable');
            const selected = delta(snapshot, 'schedulerSelected');
            const launched = delta(snapshot, 'launched');
            const displayed = delta(snapshot, 'displayed');
            const dropReasons = Object.freeze({
                stale: delta(snapshot, 'staleDropped'), capacity: delta(snapshot, 'capacityDropped'),
                collision: delta(snapshot, 'collisionDropped'), readability: delta(snapshot, 'readabilityDropped'),
                density: delta(snapshot, 'densityDropped'), subtitle: delta(snapshot, 'subtitleDropped'),
                hardSafety: delta(snapshot, 'hardSafetyDropped'), lifecycle: delta(snapshot, 'lifecycleDiscarded')
            });
            const explicitDrop = Object.values(dropReasons).reduce((sum, value) => sum + value, 0);
            const densityDropShape = { staleDropped: dropReasons.stale, capacityDropped: dropReasons.capacity,
                collisionDropped: dropReasons.collision, readabilityDropped: dropReasons.readability,
                densityDropped: dropReasons.density, subtitleDropped: dropReasons.subtitle,
                hardSafetyDropped: dropReasons.hardSafety, lifecycleDiscarded: dropReasons.lifecycle,
                lostUnaccounted: delta(snapshot, 'lostUnaccounted') };
            const density = Object.freeze({
                inputActivity: classifyReplayActivity(displayable), displayable, selected, launched, displayed,
                explicitDrop, retained: number(snapshot, 'futureQueued') + number(snapshot, 'schedulerRetained'),
                lost: densityDropShape.lostUnaccounted, dropReasons,
                dominantDropReason: dominantReplayDropReason(densityDropShape),
                displayableToSelectedClass: classifyReplayRatio(selected, displayable),
                displayableToDisplayedClass: classifyReplayRatio(displayed, displayable),
                launchedToDisplayedClass: classifyReplayRatio(displayed, launched),
                densityFidelityClass: classifyReplayRatio(displayed, displayable)
            });
            if (density.lost > 0 && !accountingWarningActive) emit('ACCOUNTING_WARNING', density);
            accountingWarningActive = density.lost > 0;
            const densityWarning = ['HIGH', 'BURST'].includes(density.inputActivity) &&
                ['REDUCED', 'SEVERELY_REDUCED'].includes(density.densityFidelityClass);
            if (densityWarning && !densityWarningActive) emit('DENSITY_WARNING', density);
            densityWarningActive = densityWarning;
            prior = Object.freeze({ ...snapshot });
            return Object.freeze({ state, activeEpisode: active ? Object.freeze({ ...active }) : null, density,
                differential: normalShape && seekShape ? compareReplayPipelinePaths(normalShape, seekShape) : null });
        }
        return Object.freeze({
            observe,
            status: () => Object.freeze({ state, activeEpisode: active ? Object.freeze({ ...active }) : null,
                recentEpisodeCount: history.length,
                differential: normalShape && seekShape ? compareReplayPipelinePaths(normalShape, seekShape) : null }),
            recentEpisodes: () => Object.freeze(history.slice()),
            printSummary: () => Object.freeze({ state, activeEpisode: active ? Object.freeze({ ...active }) : null,
                recentEpisodes: Object.freeze(history.slice()), differential: normalShape && seekShape ? compareReplayPipelinePaths(normalShape, seekShape) : null })
        });
    }

    function normalizeInternalApiContext(source) {
        if (!source || typeof source !== 'object') {
            return null;
        }

        const sourceClient = source.client && typeof source.client === 'object'
            ? source.client
            : source;
        const clientKeys = [
            'clientName',
            'clientVersion',
            'hl',
            'gl',
            'visitorData',
            'userInterfaceTheme',
            'timeZone',
            'utcOffsetMinutes',
            'platform',
            'clientFormFactor',
            'browserName',
            'browserVersion',
            'osName',
            'osVersion',
            'screenDensityFloat',
            'screenHeightPoints',
            'screenPixelDensity',
            'screenWidthPoints'
        ];
        const client = {};

        for (const key of clientKeys) {
            const value = sourceClient[key];
            if (value !== undefined && value !== null && value !== '') {
                client[key] = value;
            }
        }

        return Object.keys(client).length > 0 ? { client } : null;
    }

    function buildLiveChatReadRequest(context, continuation) {
        if (!context || typeof context !== 'object' || !continuation) {
            return null;
        }

        return {
            context,
            continuation
        };
    }

    function summarizeLiveChatResponse(response) {
        const liveChatContinuation = response?.continuationContents?.liveChatContinuation;
        const actions = liveChatContinuation?.actions;
        const continuations = liveChatContinuation?.continuations;

        return {
            liveChatContinuation: Boolean(liveChatContinuation),
            actions: Array.isArray(actions),
            actionCount: Array.isArray(actions) ? actions.length : 0,
            continuations: Array.isArray(continuations),
            nextContinuationAvailable: Array.isArray(continuations) && Boolean(extractContinuationFromResponse(response)),
            continuationTypes: getContinuationTypes(response)
        };
    }

    function canAttemptOneShotRead(pageRevision, attemptedRevision) {
        return Number.isInteger(pageRevision) && pageRevision !== attemptedRevision;
    }

    function getPageRevisionState(currentKey, currentRevision, nextKey) {
        if (currentKey === nextKey) {
            return { key: currentKey, revision: currentRevision, changed: false };
        }

        return { key: nextKey, revision: currentRevision + 1, changed: true };
    }

    function canIssueSecondRead({ firstOk, responseParsed, hasNextContinuation, responseRevision, currentRevision, readCount }) {
        return firstOk === true &&
            responseParsed === true &&
            hasNextContinuation === true &&
            responseRevision === currentRevision &&
            readCount < 2;
    }

    function getReadDelayMs(timeoutMs) {
        if (typeof timeoutMs !== 'number' ||
            !Number.isFinite(timeoutMs) ||
            timeoutMs < 0 ||
            timeoutMs > LIVEFLOW_MAX_TIMER_DELAY_MS) {
            return null;
        }

        return Math.max(timeoutMs, LIVEFLOW_MIN_READ_DELAY_MS);
    }

    function getReplayCoverageAwareReadDelayMs(serverDelayMs, messages, currentTimeSeconds) {
        const advisoryDelayMs = getReadDelayMs(serverDelayMs);
        if (advisoryDelayMs === null || !Array.isArray(messages) || !Number.isFinite(currentTimeSeconds) || currentTimeSeconds < 0) {
            return null;
        }
        const currentOffsetMsec = currentTimeSeconds * 1000;
        let latestFutureOffsetMsec = currentOffsetMsec;
        for (const message of messages) {
            if (!Number.isFinite(message?.replayOffsetMsec)) return null;
            if (message.replayOffsetMsec > latestFutureOffsetMsec) latestFutureOffsetMsec = message.replayOffsetMsec;
        }
        const runwayMs = Math.max(0, latestFutureOffsetMsec - currentOffsetMsec);
        const runwayReadDelayMs = Math.max(LIVEFLOW_MIN_READ_DELAY_MS, runwayMs - LIVEFLOW_MIN_READ_DELAY_MS);
        return Math.min(advisoryDelayMs, runwayReadDelayMs);
    }

    function validateLiveChatReadResponse(response) {
        if (!response || typeof response !== 'object' || Array.isArray(response)) {
            return { ok: false, errorType: 'unexpected_response_shape' };
        }
        const liveChatContinuation = response.continuationContents?.liveChatContinuation;
        if (!liveChatContinuation || typeof liveChatContinuation !== 'object' || Array.isArray(liveChatContinuation)) {
            return { ok: false, errorType: 'missing_live_chat_continuation' };
        }
        if (!Array.isArray(liveChatContinuation.continuations)) {
            return { ok: false, errorType: 'missing_continuation' };
        }
        const continuationInfo = extractContinuationInfoFromResponse(response);
        if (!continuationInfo) {
            const hasUnknownType = liveChatContinuation.continuations.some((entry) =>
                entry && typeof entry === 'object' && Object.keys(entry).some((key) => !SUPPORTED_CONTINUATION_TYPES.includes(key))
            );
            return { ok: false, errorType: hasUnknownType ? 'unknown_continuation_type' : 'missing_continuation' };
        }
        if (typeof continuationInfo.continuation !== 'string' || !continuationInfo.continuation) {
            return { ok: false, errorType: 'missing_continuation' };
        }
        const effectiveDelayMs = getReadDelayMs(continuationInfo.timeoutMs);
        if (effectiveDelayMs === null) {
            return { ok: false, errorType: 'invalid_timeout' };
        }
        return { ok: true, continuationInfo, effectiveDelayMs };
    }

    function isSuccessfulHttpStatus(status) {
        return Number.isInteger(status) && status >= 200 && status < 300;
    }

    function canStartReadLoop({ activeLoopGeneration, requestInFlight, hasContinuation, hasContext, hidden }) {
        return activeLoopGeneration === 0 &&
            requestInFlight === false &&
            hasContinuation === true &&
            hasContext === true &&
            hidden === false;
    }

    function canScheduleNextRead({ generation, currentGeneration, revision, currentRevision, aborted, validationOk }) {
        return generation === currentGeneration &&
            revision === currentRevision &&
            aborted === false &&
            validationOk === true;
    }

    function extractWatchTargetIdentity(urlValue) {
        try {
            const url = new URL(urlValue, 'https://www.youtube.com');
            if (!/(^|\.)youtube\.com$/i.test(url.hostname)) return '';
            if (url.pathname === '/watch') return url.searchParams.get('v') || '';
            const liveMatch = url.pathname.match(/^\/live\/([^/?#]+)/);
            return liveMatch?.[1] || '';
        } catch (error) {
            return '';
        }
    }

    function evaluateBootstrapTarget(targetIdentity, authoritativeIdentity, supportingIdentities = []) {
        const targetKnown = typeof targetIdentity === 'string' && targetIdentity.length > 0;
        const authoritativeKnown = typeof authoritativeIdentity === 'string' && authoritativeIdentity.length > 0;
        const supporting = Array.isArray(supportingIdentities)
            ? supportingIdentities.filter((value) => typeof value === 'string' && value.length > 0)
            : [];
        return {
            available: targetKnown && authoritativeKnown,
            matched: targetKnown && authoritativeKnown && authoritativeIdentity === targetIdentity,
            supportingCandidateCount: supporting.length,
            supportingMatchCount: targetKnown
                ? supporting.filter((candidate) => candidate === targetIdentity).length
                : 0
        };
    }

    function canEstablishPageLifecycle({ navigationPending, pageDataUpdated, navigationTargetMatched, pageTargetChanged, bootstrapTargetMatched, pageStateUsable }) {
        if (navigationPending === true && pageDataUpdated !== true) return { ok: false, reason: 'NAVIGATION_PENDING' };
        if (navigationPending === true && navigationTargetMatched !== true) return { ok: false, reason: 'NAVIGATION_TARGET_MISMATCH' };
        if (navigationPending === true && pageTargetChanged !== true) return { ok: false, reason: 'TARGET_UNCHANGED' };
        if (bootstrapTargetMatched !== true) return { ok: false, reason: 'BOOTSTRAP_TARGET_MISMATCH' };
        if (pageStateUsable !== true) return { ok: false, reason: 'PAGE_STATE_STALE' };
        return { ok: true, reason: 'NONE' };
    }

    function canReevaluatePageLifecycle({ navigationPending, pageDataUpdatedSeen, pageDataUpdated, navigationFinished, ownershipMutation }) {
        if (navigationPending !== true) return true;
        if (pageDataUpdated === true) return true;
        if (navigationFinished === true && pageDataUpdatedSeen === true) return true;
        return ownershipMutation === true && pageDataUpdatedSeen === true;
    }

    function canSignalOwnershipReevaluation({ navigationPending, pageEstablished, pageDataUpdatedSeen } = {}) {
        if (navigationPending === true) return pageDataUpdatedSeen === true;
        return pageEstablished !== true;
    }

    function parseReplayOffsetMsec(value) {
        if (typeof value !== 'string' || !/^(?:0|[1-9]\d*)$/.test(value)) return null;
        const number = Number(value);
        return Number.isSafeInteger(number) && number >= 0 ? number : null;
    }

    function extractReplayMessages(response, trace) {
        const actions = response?.continuationContents?.liveChatContinuation?.actions;
        if (trace) {
            if (!Array.isArray(actions)) failTrace(trace, 'MISSING_ACTIONS');
            else trace.outerActionCount = observeTraceLength(trace, actions);
        }
        if (!Array.isArray(actions)) return [];
        const messages = actions.flatMap((entry, index) => {
            if (trace) {
                incrementTrace(trace, 'visitedOuterActions');
                observeTraceIndex(trace, actions, index);
                if (trace.slots) trace.currentOuter = index;
            }
            const replay = entry?.replayChatItemAction;
            const offsetMsec = parseReplayOffsetMsec(replay?.videoOffsetTimeMsec);
            if (offsetMsec === null || !Array.isArray(replay.actions)) {
                if (trace) incrementTrace(trace, 'rejectedEnvelopes');
                return [];
            }
            if (trace) incrementTrace(trace, 'expandedEnvelopes');
            const nested = { continuationContents: { liveChatContinuation: { actions: replay.actions } } };
            return extractChatMessages(nested, trace).map((message) => ({ ...message, replayOffsetMsec: offsetMsec }));
        });
        if (trace && (trace.visitedOuterActions !== trace.outerActionCount || observeTraceLength(trace, messages) !== trace.normalizedOutputs)) {
            failTrace(trace, 'INCOMPLETE_TRAVERSAL');
        }
        return messages;
    }

    function extractReplayChatMessagesFromResponse(response) {
        return extractReplayMessages(response, null);
    }

    // CommonJS-only private observation. No raw data or trace setters are exported
    // to the page API, and ordinary parser callers install no observation.
    const replayParserTraces = new WeakMap();
    function failTrace(trace, reason) { if (!trace.reason) trace.reason = reason; }
    function observeTraceLength(trace, actions) {
        try {
            const length = actions.length;
            if (Number.isSafeInteger(length) && length >= 0) return length;
        } catch (_) { /* Observation cannot replace a parser return or exception. */ }
        failTrace(trace, 'ACTION_METADATA_UNKNOWN'); return null;
    }
    function observeTraceIndex(trace, actions, index) {
        try { if (!Object.hasOwn(actions, index)) failTrace(trace, 'NON_DENSE_ACTIONS'); }
        catch (_) { failTrace(trace, 'ACTION_METADATA_UNKNOWN'); }
    }
    function incrementTrace(trace, key, amount = 1) {
        if (!Number.isSafeInteger(trace[key]) || !Number.isSafeInteger(amount) || amount < 0 ||
            !Number.isSafeInteger(trace[key] + amount)) failTrace(trace, 'COUNTER_OVERFLOW');
        else trace[key] += amount;
    }
    function beginParserSlot(trace, leafIndex) {
        if (trace.slots.length >= 1024) { failTrace(trace, 'TRACE_CAPACITY'); return null; }
        const slot = { outerIndex: trace.mode === 'live' ? leafIndex : trace.currentOuter,
            leafIndex, outputStart: trace.normalizedOutputs, outputCount: null, state: 'UNKNOWN' };
        trace.slots.push(slot);
        return slot;
    }
    function createReplayParserTrace(options) {
        const trace = { state: 'READY', reason: null, outerActionCount: null, visitedOuterActions: 0,
            expandedEnvelopes: 0, rejectedEnvelopes: 0, visitedLeafActions: 0,
            completedLeafActions: 0, normalizedOutputs: 0, noMessageActions: 0 };
        if (options?.slots === true) { trace.mode = 'replay'; trace.slots = []; trace.currentOuter = null; }
        const handle = Object.freeze({ snapshot: () => Object.freeze({ ...trace,
            ...(trace.slots ? { slots: Object.freeze(trace.slots.map(slot => Object.freeze({ ...slot }))) } : {}),
            unknownTail: trace.state !== 'COMPLETE', projection: trace.state === 'COMPLETE'
                ? Object.freeze({ receivedActions: trace.visitedLeafActions, parsed: trace.normalizedOutputs,
                    parseFailed: trace.noMessageActions, parserRetained: 0 }) : null }) });
        replayParserTraces.set(handle, trace);
        return handle;
    }
    function createLiveParserTrace() {
        const handle = createReplayParserTrace({ slots: true });
        replayParserTraces.get(handle).mode = 'live';
        return handle;
    }
    function extractLiveChatMessagesWithTrace(response, handle) {
        const trace = replayParserTraces.get(handle);
        if (!trace || trace.mode !== 'live') throw new TypeError('INVALID_PARSER_TRACE');
        if (trace.state !== 'READY') {
            failTrace(trace, 'TRACE_REUSED'); trace.state = 'UNKNOWN';
            throw new TypeError('PARSER_TRACE_REUSED');
        }
        trace.state = 'RUNNING';
        try {
            const messages = extractChatMessages(response, trace);
            if (trace.visitedLeafActions !== trace.completedLeafActions ||
                trace.completedLeafActions !== trace.normalizedOutputs + trace.noMessageActions) failTrace(trace, 'INCOMPLETE_TRAVERSAL');
            trace.state = trace.reason ? 'UNKNOWN' : 'COMPLETE';
            return messages;
        } catch (error) {
            failTrace(trace, 'PARSER_THROWN'); trace.state = 'UNKNOWN'; throw error;
        }
    }
    function extractReplayChatMessagesWithTrace(response, handle) {
        const trace = replayParserTraces.get(handle);
        if (!trace) throw new TypeError('INVALID_PARSER_TRACE');
        if (trace.state !== 'READY') {
            failTrace(trace, 'TRACE_REUSED'); trace.state = 'UNKNOWN';
            throw new TypeError('PARSER_TRACE_REUSED');
        }
        trace.state = 'RUNNING';
        try {
            const messages = extractReplayMessages(response, trace);
            if (trace.visitedLeafActions !== trace.completedLeafActions ||
                trace.completedLeafActions !== trace.normalizedOutputs + trace.noMessageActions ||
                trace.visitedOuterActions !== trace.expandedEnvelopes + trace.rejectedEnvelopes) {
                failTrace(trace, 'INCOMPLETE_TRAVERSAL');
            }
            trace.state = trace.reason ? 'UNKNOWN' : 'COMPLETE';
            return messages;
        } catch (error) {
            failTrace(trace, 'PARSER_THROWN'); trace.state = 'UNKNOWN';
            throw error;
        }
    }

    function extractReplayContinuationInfo(response) {
        const continuations = response?.continuationContents?.liveChatContinuation?.continuations;
        if (!Array.isArray(continuations)) return null;
        for (const entry of continuations) {
            const data = entry?.liveChatReplayContinuationData;
            if (!data || typeof data.continuation !== 'string' || !data.continuation) continue;
            if (typeof data.timeUntilLastMessageMsec !== 'number' || !Number.isFinite(data.timeUntilLastMessageMsec) ||
                data.timeUntilLastMessageMsec < 0 || data.timeUntilLastMessageMsec > LIVEFLOW_MAX_TIMER_DELAY_MS) return null;
            return { continuation: data.continuation, timeoutMs: data.timeUntilLastMessageMsec, type: 'liveChatReplayContinuationData' };
        }
        return null;
    }

    function selectReplaySequentialContinuationInfo(response, requestContinuation, consumedContinuations) {
        const continuations = response?.continuationContents?.liveChatContinuation?.continuations;
        if (!Array.isArray(continuations)) return { info: null, state: 'INVALID' };
        const candidates = [];
        const identities = new Set();
        for (const entry of continuations) {
            const data = entry?.liveChatReplayContinuationData;
            if (!data) continue;
            if (typeof data.continuation !== 'string' || !data.continuation ||
                typeof data.timeUntilLastMessageMsec !== 'number' || !Number.isFinite(data.timeUntilLastMessageMsec) ||
                data.timeUntilLastMessageMsec < 0 || data.timeUntilLastMessageMsec > LIVEFLOW_MAX_TIMER_DELAY_MS) {
                return { info: null, state: 'INVALID' };
            }
            if (identities.has(data.continuation)) continue;
            identities.add(data.continuation);
            candidates.push({ continuation: data.continuation, timeoutMs: data.timeUntilLastMessageMsec, type: 'liveChatReplayContinuationData' });
        }
        if (candidates.length === 0) return { info: null, state: 'INVALID' };
        const consumed = consumedContinuations && typeof consumedContinuations.has === 'function'
            ? consumedContinuations : new Set();
        const unused = candidates.filter((candidate) => !consumed.has(candidate.continuation));
        if (unused.length === 1) {
            return { info: unused[0], state: candidates.length === 1 ? 'SINGLE_UNUSED' : 'SELECTED_UNUSED_AMONG_CONSUMED' };
        }
        if (unused.length > 1) return { info: null, state: 'AMBIGUOUS_UNUSED' };
        const repeated = candidates.find((candidate) => candidate.continuation === requestContinuation);
        return { info: repeated || candidates[0], state: repeated ? 'ONLY_REPEATED' : 'ONLY_CONSUMED' };
    }

    function classifyPlayerSeekContinuationPresence(response) {
        try {
            const liveChat = response?.continuationContents?.liveChatContinuation;
            if (!liveChat || typeof liveChat !== 'object' || !Array.isArray(liveChat.continuations)) return 'INVALID_RESPONSE';
            return liveChat.continuations.some((entry) =>
                typeof entry?.playerSeekContinuationData?.continuation === 'string' &&
                entry.playerSeekContinuationData.continuation.length > 0
            ) ? 'PRESENT' : 'ABSENT';
        } catch {
            return 'UNKNOWN';
        }
    }

    function extractPlayerSeekContinuation(response) {
        const continuations = response?.continuationContents?.liveChatContinuation?.continuations;
        if (!Array.isArray(continuations)) return '';
        for (const entry of continuations) {
            const continuation = entry?.playerSeekContinuationData?.continuation;
            if (typeof continuation === 'string' && continuation.length > 0) return continuation;
        }
        return '';
    }

    function validatePlayerSeekOffset(currentTimeSeconds, durationSeconds) {
        if (!Number.isFinite(currentTimeSeconds) || currentTimeSeconds < 0) return null;
        if (Number.isFinite(durationSeconds) && (durationSeconds < 0 || currentTimeSeconds > durationSeconds)) return null;
        const offsetMsec = Math.floor(currentTimeSeconds * 1000);
        return Number.isSafeInteger(offsetMsec) && offsetMsec >= 0 ? offsetMsec : null;
    }

    function getPlayerSeekDiagnosticNotSentReason({ armed, ready, consumed, inFlight, productionRequestInFlight, diagnosticLocked,
        mode, runtimeEnabled, hidden, navigationPending, armedLifecycleGeneration, currentLifecycleGeneration,
        armedRevision, currentRevision, targetMatches, targetCurrent, videoPresent, seeking, offsetValid } = {}) {
        if (consumed === true) return 'AUTHORITY_CONSUMED';
        if (inFlight === true || diagnosticLocked === true) return 'DIAGNOSTIC_IN_FLIGHT';
        if (armed !== true) return 'NOT_ARMED';
        if (ready !== true) return 'NOT_READY';
        if (armedLifecycleGeneration !== currentLifecycleGeneration || armedRevision !== currentRevision || navigationPending === true) return 'STALE_LIFECYCLE';
        if (targetMatches !== true || targetCurrent !== true) return 'STALE_TARGET';
        if (mode !== 'replay') return 'NOT_REPLAY';
        if (runtimeEnabled !== true || hidden === true) return 'RUNTIME_UNAVAILABLE';
        if (productionRequestInFlight === true) return 'PRODUCTION_IN_FLIGHT';
        if (videoPresent !== true) return 'NO_CURRENT_VIDEO';
        if (seeking === true) return 'SEEKING';
        if (offsetValid !== true) return 'INVALID_OFFSET';
        return 'NONE';
    }

    function canRunPlayerSeekDiagnostic(state = {}) {
        return getPlayerSeekDiagnosticNotSentReason(state) === 'NONE';
    }

    function summarizePlayerSeekDiagnosticResponse(response, targetOffsetMsec, toleranceMsec = 2000) {
        const liveChat = response?.continuationContents?.liveChatContinuation;
        const actions = liveChat?.actions;
        const continuations = liveChat?.continuations;
        if (!Array.isArray(actions) || !Array.isArray(continuations)) {
            return { replayShapeObserved: false, responseOffsetRelation: 'UNKNOWN', continuationShapeObserved: false };
        }
        let minimumOffset = null;
        let maximumOffset = null;
        for (const action of actions) {
            const parsed = parseReplayOffsetMsec(action?.replayChatItemAction?.videoOffsetTimeMsec);
            if (parsed !== null) {
                minimumOffset = minimumOffset === null ? parsed : Math.min(minimumOffset, parsed);
                maximumOffset = maximumOffset === null ? parsed : Math.max(maximumOffset, parsed);
            }
        }
        const continuationShapeObserved = continuations.some((entry) =>
            typeof entry?.liveChatReplayContinuationData?.continuation === 'string' &&
            entry.liveChatReplayContinuationData.continuation.length > 0
        );
        let responseOffsetRelation = 'UNKNOWN';
        if (Number.isSafeInteger(targetOffsetMsec) && targetOffsetMsec >= 0 && Number.isFinite(toleranceMsec) && toleranceMsec >= 0) {
            if (minimumOffset === null || maximumOffset === null) responseOffsetRelation = 'NO_TIMESTAMPED_ACTIONS';
            else {
                const lowerBound = targetOffsetMsec - toleranceMsec;
                responseOffsetRelation = maximumOffset < lowerBound
                    ? 'ALL_BEFORE_TARGET'
                    : minimumOffset < lowerBound
                        ? 'CROSSES_TARGET'
                        : 'ALL_NEAR_OR_AFTER_TARGET';
            }
        }
        return { replayShapeObserved: true, responseOffsetRelation, continuationShapeObserved };
    }

    function classifyReplayReanchorCoverage(response, targetOffsetMsec, nearAfterMsec = 10000, toleranceMsec = 2000) {
        if (!Number.isSafeInteger(targetOffsetMsec) || targetOffsetMsec < 0 || !Number.isFinite(nearAfterMsec) || nearAfterMsec < 0 ||
            !Number.isFinite(toleranceMsec) || toleranceMsec < 0) return 'UNKNOWN';
        const actions = response?.continuationContents?.liveChatContinuation?.actions;
        if (!Array.isArray(actions)) return 'UNKNOWN';
        const offsets = actions.map((action) => parseReplayOffsetMsec(action?.replayChatItemAction?.videoOffsetTimeMsec))
            .filter((value) => value !== null);
        if (offsets.length === 0) return 'NO_TIMESTAMPED_ACTIONS';
        const minimum = Math.min(...offsets);
        const maximum = Math.max(...offsets);
        const lowerBound = targetOffsetMsec - toleranceMsec;
        if (maximum < lowerBound) return 'UNKNOWN';
        if (minimum < lowerBound) return 'CROSSES_TARGET';
        return minimum <= targetOffsetMsec + nearAfterMsec ? 'NEAR_AFTER_TARGET' : 'FAR_AFTER_TARGET';
    }

    function classifyDiagnosticGapMsec(gapMsec) {
        if (!Number.isFinite(gapMsec) || gapMsec < 0) return 'UNKNOWN';
        if (gapMsec <= 2000) return 'IMMEDIATE';
        if (gapMsec <= 10000) return 'SHORT_GAP';
        if (gapMsec <= 30000) return 'MEDIUM_GAP';
        if (gapMsec <= 120000) return 'LONG_GAP';
        return 'VERY_LONG_GAP';
    }

    function summarizeReplayTargetHole(response, targetOffsetMsec) {
        if (!Number.isSafeInteger(targetOffsetMsec) || targetOffsetMsec < 0) {
            return { nearestBeforeTargetClass: 'UNKNOWN', nearestAfterTargetClass: 'UNKNOWN', targetBracketGapClass: 'UNKNOWN', currentWindowState: 'UNKNOWN' };
        }
        const actions = response?.continuationContents?.liveChatContinuation?.actions;
        if (!Array.isArray(actions)) {
            return { nearestBeforeTargetClass: 'UNKNOWN', nearestAfterTargetClass: 'UNKNOWN', targetBracketGapClass: 'UNKNOWN', currentWindowState: 'UNKNOWN' };
        }
        const offsets = actions.map((action) => parseReplayOffsetMsec(action?.replayChatItemAction?.videoOffsetTimeMsec))
            .filter((value) => value !== null);
        const before = offsets.filter((value) => value < targetOffsetMsec);
        const after = offsets.filter((value) => value >= targetOffsetMsec);
        const nearestBefore = before.length ? Math.max(...before) : null;
        const nearestAfter = after.length ? Math.min(...after) : null;
        const nearestBeforeTargetClass = nearestBefore === null ? 'NONE' : classifyDiagnosticGapMsec(targetOffsetMsec - nearestBefore);
        const nearestAfterTargetClass = nearestAfter === null ? 'NONE' : classifyDiagnosticGapMsec(nearestAfter - targetOffsetMsec);
        let targetBracketGapClass = 'NONE';
        if (nearestBefore !== null && nearestAfter !== null) {
            const bracketGap = nearestAfter - nearestBefore;
            targetBracketGapClass = bracketGap <= 4000 ? 'TIGHT' : bracketGap <= 20000 ? 'SMALL' :
                bracketGap <= 60000 ? 'MEDIUM' : bracketGap <= 240000 ? 'LARGE' : 'VERY_LARGE';
        }
        const near = new Set(['IMMEDIATE', 'SHORT_GAP']);
        let currentWindowState = 'UNKNOWN';
        if (nearestBefore !== null && nearestAfter !== null) {
            if (near.has(nearestBeforeTargetClass) || near.has(nearestAfterTargetClass)) currentWindowState = 'CONFIRMED_NEAR';
            else if (targetBracketGapClass === 'TIGHT' || targetBracketGapClass === 'SMALL') currentWindowState = 'CROSSES_WITH_SMALL_GAP';
            else currentWindowState = 'CROSSES_WITH_LARGE_GAP';
        } else if (nearestAfter !== null) {
            currentWindowState = near.has(nearestAfterTargetClass) ? 'AFTER_NEAR' : 'AFTER_FAR';
        }
        return { nearestBeforeTargetClass, nearestAfterTargetClass, targetBracketGapClass, currentWindowState };
    }

    function summarizeReplayDisplayableTargetHole(messages, targetOffsetMsec) {
        if (!Array.isArray(messages) || !Number.isSafeInteger(targetOffsetMsec) || targetOffsetMsec < 0) {
            return { nearestBeforeTargetClass: 'UNKNOWN', nearestAfterTargetClass: 'UNKNOWN', targetBracketGapClass: 'UNKNOWN', currentWindowState: 'UNKNOWN' };
        }
        const offsets = messages.map((message) => Number.isFinite(message?.replayOffsetMsec) ? String(message.replayOffsetMsec) : null)
            .filter((value) => value !== null);
        if (offsets.length === 0) {
            return { nearestBeforeTargetClass: 'NONE', nearestAfterTargetClass: 'NONE', targetBracketGapClass: 'NONE', currentWindowState: 'NONE' };
        }
        const response = { continuationContents: { liveChatContinuation: { actions: offsets.map((videoOffsetTimeMsec) => ({ replayChatItemAction: { videoOffsetTimeMsec } })) } } };
        return summarizeReplayTargetHole(response, targetOffsetMsec);
    }

    function summarizeReplayDisplayableAccounting(messages, targetOffsetMsec, toleranceMsec = 250) {
        if (!Array.isArray(messages) || !Number.isSafeInteger(targetOffsetMsec) || targetOffsetMsec < 0 ||
            !Number.isFinite(toleranceMsec) || toleranceMsec < 0) return null;
        let before = 0;
        let due = 0;
        let future = 0;
        for (const message of messages) {
            const offset = message?.replayOffsetMsec;
            if (!Number.isFinite(offset)) continue;
            if (offset < targetOffsetMsec - toleranceMsec) before += 1;
            else if (offset <= targetOffsetMsec + toleranceMsec) due += 1;
            else future += 1;
        }
        return { count: before + due + future, before, due, future };
    }

    function classifyReplayInitialStartupCoverage(messages, targetOffsetMsec) {
        if (!Array.isArray(messages) || !Number.isSafeInteger(targetOffsetMsec) || targetOffsetMsec < 0) return 'UNKNOWN';
        if (targetOffsetMsec === 0) return 'ALIGNED';
        const offsets = messages.map((message) => message?.replayOffsetMsec).filter(Number.isFinite);
        if (offsets.length === 0) return 'UNKNOWN';
        const earliest = Math.min(...offsets);
        const latest = Math.max(...offsets);
        return earliest <= targetOffsetMsec && targetOffsetMsec <= latest ? 'ALIGNED' : 'OUTSIDE';
    }

    function countReplayTimestampedActions(response) {
        const actions = response?.continuationContents?.liveChatContinuation?.actions;
        if (!Array.isArray(actions)) return 0;
        return actions.reduce((count, action) => count + (parseReplayOffsetMsec(action?.replayChatItemAction?.videoOffsetTimeMsec) === null ? 0 : 1), 0);
    }

    function classifySequentialContinuationProgress(requestContinuation, nextContinuation, seenContinuations) {
        if (typeof nextContinuation !== 'string' || !nextContinuation) return 'MISSING';
        if (typeof requestContinuation !== 'string' || !requestContinuation || !seenContinuations || typeof seenContinuations.has !== 'function') return 'UNKNOWN';
        if (nextContinuation === requestContinuation) return 'REPEATED';
        if (seenContinuations.has(nextContinuation)) return 'RETURNED_TO_SEEN';
        return 'ADVANCED';
    }

    function classifyReplayTemporalProgress(previousMessages, currentMessages) {
        const range = (messages) => {
            const offsets = (messages || []).map((message) => message?.replayOffsetMsec).filter(Number.isFinite);
            return offsets.length ? { minimum: Math.min(...offsets), maximum: Math.max(...offsets) } : null;
        };
        const previous = range(previousMessages);
        const current = range(currentMessages);
        if (!previous || !current) return { direction: 'UNKNOWN', coverage: 'UNKNOWN' };
        const direction = current.maximum > previous.maximum ? 'FORWARD' : current.maximum < previous.maximum ? 'BACKWARD' : 'STALLED';
        const coverage = current.minimum > previous.maximum ? 'NEWER_THAN_PRIOR' : current.maximum < previous.minimum ? 'OLDER_THAN_PRIOR' :
            current.minimum === previous.minimum && current.maximum === previous.maximum ? 'SAME_WINDOW' : 'OVERLAPS_PRIOR';
        return { direction, coverage };
    }

    function classifyReplayMessageRelation(offsetMsec, currentTimeSeconds, toleranceMsec = 250, nearFutureMsec = 10000) {
        if (!Number.isFinite(offsetMsec) || !Number.isFinite(currentTimeSeconds) || currentTimeSeconds < 0 ||
            !Number.isFinite(toleranceMsec) || toleranceMsec < 0 || !Number.isFinite(nearFutureMsec) || nearFutureMsec < toleranceMsec) return 'UNKNOWN';
        const nowMsec = currentTimeSeconds * 1000;
        if (offsetMsec < nowMsec - toleranceMsec) return 'BEFORE_CURRENT';
        if (offsetMsec <= nowMsec + toleranceMsec) return 'CURRENT_WINDOW';
        if (offsetMsec <= nowMsec + nearFutureMsec) return 'NEAR_FUTURE';
        return 'FAR_FUTURE';
    }

    function classifyReplayReadAheadHorizon(messages, currentTimeSeconds) {
        if (!Array.isArray(messages) || !Number.isFinite(currentTimeSeconds) || currentTimeSeconds < 0) return 'UNKNOWN';
        const offsets = messages.map((message) => message?.replayOffsetMsec);
        if (offsets.some((offset) => !Number.isFinite(offset))) return 'UNKNOWN';
        if (offsets.length === 0) return 'RESUME_WATER';
        const relation = classifyReplayMessageRelation(Math.max(...offsets), currentTimeSeconds);
        if (relation === 'FAR_FUTURE') return 'HIGH_WATER';
        if (['BEFORE_CURRENT', 'CURRENT_WINDOW', 'NEAR_FUTURE'].includes(relation)) return 'RESUME_WATER';
        return 'UNKNOWN';
    }

    function evaluateReplayReadAheadCadence(input = {}) {
        const required = ['deferred', 'authorityAvailable', 'authorityCurrent', 'authorityUnused', 'capabilityAllowed',
            'requestInFlight', 'activeLoop', 'lifecycleCurrent', 'targetCurrent', 'videoCurrent', 'visible',
            'adActive', 'seekActive', 'navigationPending'];
        if (required.some((key) => typeof input[key] !== 'boolean') ||
            !['HIGH_WATER', 'RESUME_WATER'].includes(input.horizon)) {
            return Object.freeze({ action: 'HOLD', reason: 'UNKNOWN' });
        }
        if (input.deferred !== true) return Object.freeze(input.horizon === 'HIGH_WATER'
            ? { action: 'DEFER', reason: 'HIGH_WATER' }
            : { action: 'ALLOW', reason: 'BELOW_HIGH_WATER' });
        if (input.horizon === 'HIGH_WATER') return Object.freeze({ action: 'WAIT', reason: 'HIGH_WATER' });
        const reason = !input.authorityAvailable ? 'AUTHORITY_MISSING' :
            (!input.authorityCurrent || !input.authorityUnused) ? 'AUTHORITY_INVALID' :
            !input.capabilityAllowed ? 'CAPABILITY' : input.requestInFlight || input.activeLoop ? 'REQUEST_ACTIVE' :
            !input.lifecycleCurrent ? 'LIFECYCLE' : !input.targetCurrent ? 'TARGET' : !input.videoCurrent ? 'OWNERSHIP' :
            !input.visible ? 'HIDDEN' : input.adActive ? 'AD' : input.seekActive ? 'SEEK' :
            input.navigationPending ? 'NAVIGATION' : 'HORIZON_RECOVERED';
        return Object.freeze(reason === 'HORIZON_RECOVERED'
            ? { action: 'RESUME', reason }
            : { action: 'HOLD', reason });
    }

    function hasReplayCurrentWindowCoverageHole(input = {}) {
        const messages = input.pendingMessages;
        if (!Array.isArray(messages) || messages.length === 0 || !Number.isFinite(input.currentTimeSeconds) ||
            !Number.isInteger(input.dueCount) || input.dueCount < 0 ||
            !Number.isInteger(input.schedulerPendingCount) || input.schedulerPendingCount < 0) return false;
        if (input.dueCount > 0 || input.schedulerPendingCount > 0) return false;
        return messages.every((message) =>
            classifyReplayMessageRelation(message?.replayOffsetMsec, input.currentTimeSeconds) === 'FAR_FUTURE'
        );
    }

    function evaluateReplayCoverageHoleRepair(input = {}) {
        const required = ['semanticHole', 'episodeSpent', 'authorityAvailable', 'authorityCurrent', 'authorityUnused',
            'capabilityAllowed', 'requestInFlight', 'reanchorActive', 'lifecycleCurrent', 'revisionCurrent',
            'targetCurrent', 'generationCurrent', 'playerTimingValid', 'mainContentOwnershipValid', 'visible',
            'seekActive', 'adActive', 'navigationPending'];
        if (required.some((key) => typeof input[key] !== 'boolean'))
            return Object.freeze({ eligible: false, decision: 'UNKNOWN' });
        const decision = !input.semanticHole ? 'NO_HOLE' : input.episodeSpent ? 'SPENT' :
            !input.authorityAvailable ? 'AUTHORITY_MISSING' : (!input.authorityCurrent || !input.authorityUnused) ? 'AUTHORITY_INVALID' :
            !input.capabilityAllowed ? 'CAPABILITY' : (input.requestInFlight || input.reanchorActive) ? 'REQUEST_ACTIVE' :
            !input.lifecycleCurrent ? 'LIFECYCLE' : !input.revisionCurrent ? 'REVISION' : !input.targetCurrent ? 'TARGET' :
            !input.generationCurrent ? 'GENERATION' : !input.playerTimingValid ? 'PLAYER_TIMING' :
            !input.mainContentOwnershipValid ? 'OWNERSHIP' : !input.visible ? 'HIDDEN' : input.seekActive ? 'SEEK' :
            input.adActive ? 'AD' : input.navigationPending ? 'NAVIGATION' : 'AUTHORIZE';
        return Object.freeze({ eligible: decision === 'AUTHORIZE', decision });
    }

    function transitionReplayCoverageHoleEpisode(state, event) {
        const current = state && typeof state.active === 'boolean' && typeof state.spent === 'boolean'
            ? state : { active: false, spent: false };
        if (event === 'HOLE_CLEARED' || event === 'INVALIDATED') return Object.freeze({ active: false, spent: false });
        if (event === 'HOLE_OBSERVED') return Object.freeze({ active: true, spent: current.active ? current.spent : false });
        if (event === 'AUTHORIZED' && current.active && !current.spent) return Object.freeze({ active: true, spent: true });
        return Object.freeze({ active: current.active, spent: current.spent });
    }

    function classifyReplayCoverageHoleRepairResult(messages, currentTimeSeconds) {
        if (!Array.isArray(messages) || messages.length === 0 || !Number.isFinite(currentTimeSeconds)) return 'INVALID';
        const relations = messages.map((message) => classifyReplayMessageRelation(message?.replayOffsetMsec, currentTimeSeconds));
        if (relations.some((relation) => relation === 'CURRENT_WINDOW' || relation === 'NEAR_FUTURE')) return 'SUCCESS';
        if (relations.every((relation) => relation === 'FAR_FUTURE')) return 'NO_PROGRESS';
        return 'INVALID';
    }

    function summarizeReplayResponseTemporalShape(messages, currentTimeSeconds, previousMessages = null) {
        if (!Array.isArray(messages) || !Number.isFinite(currentTimeSeconds)) return Object.freeze({
            responseFirstMessageRelation: 'UNKNOWN', responseLastMessageRelation: 'UNKNOWN',
            responseCoverageProgress: 'UNKNOWN', acquisitionLeadClass: 'UNKNOWN'
        });
        const offsets = messages.map((message) => message?.replayOffsetMsec).filter(Number.isFinite);
        if (offsets.length === 0) return Object.freeze({
            responseFirstMessageRelation: 'EMPTY', responseLastMessageRelation: 'EMPTY',
            responseCoverageProgress: 'UNKNOWN', acquisitionLeadClass: 'NONE'
        });
        const minimum = Math.min(...offsets);
        const maximum = Math.max(...offsets);
        const previousOffsets = Array.isArray(previousMessages)
            ? previousMessages.map((message) => message?.replayOffsetMsec).filter(Number.isFinite) : [];
        let responseCoverageProgress = 'UNKNOWN';
        if (previousOffsets.length > 0) {
            const previousMinimum = Math.min(...previousOffsets);
            const previousMaximum = Math.max(...previousOffsets);
            responseCoverageProgress = minimum > previousMaximum ? 'NEWER' : maximum < previousMinimum ? 'OLDER' :
                minimum === previousMinimum && maximum === previousMaximum ? 'SAME' :
                    minimum < previousMinimum && maximum > previousMaximum ? 'MIXED' : 'OVERLAP';
        }
        const nowMsec = currentTimeSeconds * 1000;
        return Object.freeze({
            responseFirstMessageRelation: classifyReplayMessageRelation(offsets[0], currentTimeSeconds),
            responseLastMessageRelation: classifyReplayMessageRelation(offsets[offsets.length - 1], currentTimeSeconds),
            responseCoverageProgress,
            acquisitionLeadClass: maximum <= nowMsec ? 'NONE' : classifyDiagnosticGapMsec(maximum - nowMsec)
        });
    }

    function createReplayGapEvidenceState() {
        return Object.freeze({
            observationPasses: 0,
            filteredBeforeStart: false,
            bridgedDue: false,
            capacityDropped: false,
            exactIdDeduped: false,
            retained: false,
            unknownDisposition: false
        });
    }

    function createReplayGapPersistenceState() {
        return Object.freeze({ acquisitionLeadConsecutive: 0, farFutureResponseConsecutive: 0 });
    }

    function updateReplayGapPersistenceState(state, responseShape) {
        if (!state || typeof state !== 'object' || !responseShape || typeof responseShape !== 'object')
            return createReplayGapPersistenceState();
        const leadFar = ['LONG_GAP', 'VERY_LONG_GAP'].includes(responseShape.acquisitionLeadClass);
        const responseFar = responseShape.responseFirstMessageRelation === 'FAR_FUTURE' &&
            responseShape.responseLastMessageRelation === 'FAR_FUTURE';
        return Object.freeze({
            acquisitionLeadConsecutive: leadFar
                ? Math.min(255, Number.isInteger(state.acquisitionLeadConsecutive) ? state.acquisitionLeadConsecutive + 1 : 1) : 0,
            farFutureResponseConsecutive: responseFar
                ? Math.min(255, Number.isInteger(state.farFutureResponseConsecutive) ? state.farFutureResponseConsecutive + 1 : 1) : 0
        });
    }

    function evaluateReplayTemporalLeadShadow(holdActive, input = {}) {
        const booleans = ['normalSequentialContext', 'lifecycleCurrent', 'targetCurrent', 'videoCurrent', 'visible',
            'adActive', 'seekActive', 'navigationPending', 'reanchorActive', 'temporalFactsKnown',
            'retainedFutureAvailable', 'acquisitionLeadPersistent', 'responseFarFuturePersistent'];
        const factsKnown = booleans.every((key) => typeof input[key] === 'boolean') &&
            Number.isInteger(input.pendingCount) && input.pendingCount >= 0 &&
            typeof input.acquisitionLeadClass === 'string' && typeof input.retainedNearestDistanceClass === 'string';
        const base = {
            shadowHoldWouldEnter: false, shadowHoldActive: holdActive === true, shadowHoldWouldResume: false,
            shadowDecision: 'NO_CHANGE', shadowBlockedReason: 'NONE', shadowEntryReason: 'NONE', shadowResumeReason: 'NONE'
        };
        if (!factsKnown || input.temporalFactsKnown !== true) {
            return Object.freeze({ ...base, shadowHoldActive: false, shadowHoldWouldResume: holdActive === true,
                shadowDecision: holdActive === true ? 'WOULD_RELEASE_UNKNOWN' : 'NO_HOLD', shadowBlockedReason: 'UNKNOWN',
                shadowResumeReason: holdActive === true ? 'UNKNOWN' : 'NONE' });
        }
        const environmentCurrent = input.normalSequentialContext && input.lifecycleCurrent && input.targetCurrent && input.videoCurrent &&
            input.visible && !input.adActive && !input.seekActive && !input.navigationPending && !input.reanchorActive;
        if (holdActive === true) {
            const resumeReason = !environmentCurrent ? 'ENVIRONMENT_CHANGED' : !input.retainedFutureAvailable ? 'FUTURE_NONE' :
                input.pendingCount <= 50 ? 'LOW_WATERMARK' :
                    ['IMMEDIATE', 'SHORT_GAP'].includes(input.retainedNearestDistanceClass) ? 'NEAR_COVERAGE' :
                        (!input.acquisitionLeadPersistent || !input.responseFarFuturePersistent) ? 'ENTRY_FACTS_CLEARED' : 'NONE';
            if (resumeReason !== 'NONE') return Object.freeze({ ...base, shadowHoldActive: false, shadowHoldWouldResume: true,
                shadowDecision: 'WOULD_RESUME', shadowResumeReason: resumeReason });
            return Object.freeze({ ...base, shadowHoldActive: true, shadowDecision: 'WOULD_HOLD' });
        }
        const entry = environmentCurrent && input.retainedFutureAvailable && input.pendingCount > 50 &&
            input.acquisitionLeadPersistent && input.responseFarFuturePersistent &&
            ['LONG_GAP', 'VERY_LONG_GAP'].includes(input.acquisitionLeadClass) &&
            ['MEDIUM_GAP', 'LONG_GAP', 'VERY_LONG_GAP'].includes(input.retainedNearestDistanceClass);
        const blockedReason = !environmentCurrent ? 'ENVIRONMENT' : !input.retainedFutureAvailable ? 'NO_FUTURE' :
            input.pendingCount <= 50 ? 'LOW_WATERMARK' : !input.acquisitionLeadPersistent ? 'LEAD_NOT_PERSISTENT' :
                !input.responseFarFuturePersistent ? 'RESPONSE_NOT_PERSISTENT' :
                    !['LONG_GAP', 'VERY_LONG_GAP'].includes(input.acquisitionLeadClass) ? 'LEAD_NOT_FAR' :
                        !['MEDIUM_GAP', 'LONG_GAP', 'VERY_LONG_GAP'].includes(input.retainedNearestDistanceClass) ? 'NEAR_COVERAGE' : 'NONE';
        return Object.freeze({ ...base, shadowHoldWouldEnter: entry, shadowHoldActive: entry,
            shadowDecision: entry ? 'WOULD_ENTER' : 'NO_HOLD', shadowBlockedReason: blockedReason,
            shadowEntryReason: entry ? 'PERSISTENT_FAR_LEAD_WITH_COVERAGE' : 'NONE' });
    }

    function updateReplayGapEvidence(state, observations, currentTimeSeconds, nearBandMsec = 10000) {
        if (!state || typeof state !== 'object' || !Array.isArray(observations) || !Number.isFinite(currentTimeSeconds) ||
            !Number.isFinite(nearBandMsec) || nearBandMsec < 0)
            return createReplayGapEvidenceState();
        const next = {
            observationPasses: Math.min(255, Number.isInteger(state.observationPasses) ? state.observationPasses + 1 : 1),
            filteredBeforeStart: state.filteredBeforeStart === true,
            bridgedDue: state.bridgedDue === true,
            capacityDropped: state.capacityDropped === true,
            exactIdDeduped: state.exactIdDeduped === true,
            retained: state.retained === true,
            unknownDisposition: state.unknownDisposition === true
        };
        for (const observation of observations) {
            const offsetMsec = observation?.replayOffsetMsec;
            if (!Number.isFinite(offsetMsec) || Math.abs(offsetMsec - currentTimeSeconds * 1000) > nearBandMsec) continue;
            if (observation?.disposition === 'FILTERED_BEFORE_START') next.filteredBeforeStart = true;
            else if (observation?.disposition === 'BRIDGED_DUE') next.bridgedDue = true;
            else if (observation?.disposition === 'CAPACITY_DROPPED') next.capacityDropped = true;
            else if (observation?.disposition === 'EXACT_ID_DEDUPED') next.exactIdDeduped = true;
            else if (observation?.disposition === 'RETAINED') next.retained = true;
            else next.unknownDisposition = true;
        }
        return Object.freeze(next);
    }

    function summarizeReplayGapOrigin(state) {
        if (!state || typeof state !== 'object' || !Number.isInteger(state.observationPasses)) return Object.freeze({
            gapBandObserved: false, gapBandObservedDisposition: 'UNKNOWN', gapOriginClass: 'UNKNOWN'
        });
        if (state.observationPasses === 0) return Object.freeze({
            gapBandObserved: false, gapBandObservedDisposition: 'UNKNOWN', gapOriginClass: 'UNKNOWN'
        });
        const dispositions = new Set();
        if (state.filteredBeforeStart === true) dispositions.add('FILTERED_BEFORE_START');
        if (state.bridgedDue === true) dispositions.add('BRIDGED_DUE');
        if (state.capacityDropped === true) dispositions.add('CAPACITY_DROPPED');
        if (state.exactIdDeduped === true) dispositions.add('EXACT_ID_DEDUPED');
        if (state.retained === true) dispositions.add('RETAINED');
        if (state.unknownDisposition === true) dispositions.add('UNKNOWN');
        if (dispositions.size === 0) return Object.freeze({
            gapBandObserved: false, gapBandObservedDisposition: 'NEVER_OBSERVED', gapOriginClass: 'SOURCE_OR_UNOBSERVED'
        });
        if (dispositions.size > 1) return Object.freeze({
            gapBandObserved: true, gapBandObservedDisposition: 'UNKNOWN', gapOriginClass: 'MIXED'
        });
        const disposition = [...dispositions][0];
        const origin = {
            FILTERED_BEFORE_START: 'FILTERED', BRIDGED_DUE: 'ALREADY_BRIDGED', CAPACITY_DROPPED: 'CAPACITY',
            EXACT_ID_DEDUPED: 'DEDUPE', RETAINED: 'RETAINED'
        }[disposition] || 'UNKNOWN';
        return Object.freeze({ gapBandObserved: true, gapBandObservedDisposition: disposition, gapOriginClass: origin });
    }

    function isNearestReplayFuturePreserved(allFuture, retainedFuture) {
        if (!Array.isArray(allFuture) || !Array.isArray(retainedFuture)) return 'UNKNOWN';
        const allOffsets = allFuture.map((message) => message?.replayOffsetMsec).filter(Number.isFinite);
        if (allOffsets.length === 0) return 'UNKNOWN';
        const retainedOffsets = retainedFuture.map((message) => message?.replayOffsetMsec).filter(Number.isFinite);
        if (retainedOffsets.length === 0) return false;
        return Math.min(...allOffsets) === Math.min(...retainedOffsets);
    }

    function classifyNearestReplayFuture(messages, currentTimeSeconds) {
        if (!Array.isArray(messages) || !Number.isFinite(currentTimeSeconds)) return 'UNKNOWN';
        if (messages.length === 0) return 'NONE';
        let nearest = Infinity;
        for (const message of messages) {
            if (!Number.isFinite(message?.replayOffsetMsec)) return 'UNKNOWN';
            nearest = Math.min(nearest, message.replayOffsetMsec);
        }
        const gapMsec = Math.max(0, nearest - currentTimeSeconds * 1000);
        if (gapMsec <= 2000) return 'IMMEDIATE';
        if (gapMsec <= 10000) return 'SHORT_GAP';
        if (gapMsec <= 30000) return 'MEDIUM_GAP';
        if (gapMsec <= 120000) return 'LONG_GAP';
        return 'VERY_LONG_GAP';
    }

    function getReplayTemporalWakeDelayMs(messages, currentTimeSeconds, startTimeSeconds, playbackRate = 1, toleranceMsec = 250) {
        if (!Array.isArray(messages) || !Number.isFinite(currentTimeSeconds) || !Number.isFinite(startTimeSeconds) ||
            !Number.isFinite(playbackRate) || playbackRate <= 0 || !Number.isFinite(toleranceMsec) || toleranceMsec < 0) return null;
        const startMsec = startTimeSeconds * 1000;
        const currentMsec = currentTimeSeconds * 1000;
        let earliestFuture = Infinity;
        for (const message of messages) {
            const offset = message?.replayOffsetMsec;
            if (!Number.isFinite(offset) || offset < startMsec - toleranceMsec) continue;
            if (offset > currentMsec + toleranceMsec) earliestFuture = Math.min(earliestFuture, offset);
        }
        if (!Number.isFinite(earliestFuture)) return null;
        return Math.max(0, Math.ceil((earliestFuture - currentMsec - toleranceMsec) / playbackRate));
    }

    function canRunReplayTemporalWakeup(input = {}) {
        return input.sequenceCurrent === true && input.generationCurrent === true && input.revisionCurrent === true &&
            input.lifecycleCurrent === true && input.targetCurrent === true && input.modeReplay === true &&
            input.visible === true && input.navigationPending === false && input.adActive === false &&
            input.seekActive === false && input.reanchorActive === false && input.diagnosticLock === false &&
            input.controlSuspended === false && input.videoCurrent === true && input.mediaPaused === false &&
            input.mediaEnded === false && input.mediaSeeking === false && input.playerTimingValid === true &&
            input.mediaTimeAdvanced === true;
    }

    function classifyReplayBufferPauseState({ paused, pendingCount, nearestFutureClass, maximumPending = 100 } = {}) {
        const validClass = ['NONE', 'IMMEDIATE', 'SHORT_GAP', 'MEDIUM_GAP', 'LONG_GAP', 'VERY_LONG_GAP', 'UNKNOWN']
            .includes(nearestFutureClass);
        if (paused !== true || !Number.isInteger(pendingCount) || pendingCount < 0 ||
            !Number.isInteger(maximumPending) || maximumPending <= 0 || !validClass) {
            return Object.freeze({ temporalState: 'UNKNOWN', futureGapWhilePaused: false, resumeBlockedByCount: false });
        }
        const temporalState = pendingCount === 0 || nearestFutureClass === 'NONE' ? 'EMPTY'
            : ['IMMEDIATE', 'SHORT_GAP'].includes(nearestFutureClass) ? 'NEAR_FUTURE_AVAILABLE'
                : ['MEDIUM_GAP', 'LONG_GAP', 'VERY_LONG_GAP'].includes(nearestFutureClass) ? 'ONLY_FAR_FUTURE'
                    : 'UNKNOWN';
        return Object.freeze({
            temporalState,
            futureGapWhilePaused: pendingCount > 0 && temporalState === 'ONLY_FAR_FUTURE',
            resumeBlockedByCount: pendingCount > Math.floor(maximumPending / 2)
        });
    }

    function evaluateReplayBufferEarlyResume({
        paused, pauseReason, pendingCount, maximumPending = 100, dueCount,
        schedulerPendingCount, nearestFutureClass, authorityAvailable, authorityCurrent,
        authorityUnused, requestInFlight, activeLoop, locked, suppressed
    } = {}) {
        if (paused !== true) return Object.freeze({ eligible: false, decision: 'NOT_PAUSED' });
        if (pauseReason !== 'COUNT_PRESSURE') return Object.freeze({ eligible: false, decision: 'UNKNOWN' });
        if (!Number.isInteger(pendingCount) || !Number.isInteger(maximumPending) || maximumPending <= 0)
            return Object.freeze({ eligible: false, decision: 'UNKNOWN' });
        if (pendingCount <= Math.floor(maximumPending / 2) || pendingCount >= maximumPending)
            return Object.freeze({ eligible: false, decision: 'COUNT_NOT_IN_RANGE' });
        if (!Number.isInteger(dueCount) || dueCount < 0) return Object.freeze({ eligible: false, decision: 'UNKNOWN' });
        if (dueCount > 0) return Object.freeze({ eligible: false, decision: 'DUE_PRESENT' });
        if (!Number.isInteger(schedulerPendingCount) || schedulerPendingCount < 0)
            return Object.freeze({ eligible: false, decision: 'UNKNOWN' });
        if (schedulerPendingCount > 0) return Object.freeze({ eligible: false, decision: 'SCHEDULER_PENDING' });
        if (!['MEDIUM_GAP', 'LONG_GAP', 'VERY_LONG_GAP'].includes(nearestFutureClass))
            return Object.freeze({ eligible: false, decision: nearestFutureClass === 'UNKNOWN' ? 'UNKNOWN' : 'NEAR_FUTURE' });
        if (authorityAvailable !== true) return Object.freeze({ eligible: false, decision: 'AUTHORITY_UNAVAILABLE' });
        if (authorityCurrent !== true || authorityUnused !== true)
            return Object.freeze({ eligible: false, decision: 'AUTHORITY_INVALID' });
        if (requestInFlight === true || activeLoop === true)
            return Object.freeze({ eligible: false, decision: 'REQUEST_IN_FLIGHT' });
        if (locked === true) return Object.freeze({ eligible: false, decision: 'LOCKED' });
        if (suppressed === true) return Object.freeze({ eligible: false, decision: 'SUPPRESSED' });
        return Object.freeze({ eligible: true, decision: 'ELIGIBLE' });
    }

    function evaluateReplayNormalResume({
        paused, pendingCount, maximumPending = 100,
        authorityAvailable, authorityCurrent, authorityUnused
    } = {}) {
        if (paused !== true) return Object.freeze({ eligible: false, reason: 'NOT_PAUSED' });
        if (!Number.isInteger(pendingCount) || pendingCount < 0 ||
            !Number.isInteger(maximumPending) || maximumPending <= 0) {
            return Object.freeze({ eligible: false, reason: 'UNKNOWN' });
        }
        if (pendingCount > Math.floor(maximumPending / 2)) {
            return Object.freeze({ eligible: false, reason: 'ABOVE_LOW_WATERMARK' });
        }
        if (authorityAvailable !== true) return Object.freeze({ eligible: false, reason: 'AUTHORITY_UNAVAILABLE' });
        if (authorityCurrent !== true || authorityUnused !== true) {
            return Object.freeze({ eligible: false, reason: 'AUTHORITY_INVALID' });
        }
        return Object.freeze({ eligible: true, reason: 'ELIGIBLE' });
    }

    function transitionReplayEarlyResumeSuppression(state, event) {
        if (!['CLEAR', 'USED_WAITING_FOR_LOW_WATERMARK'].includes(state)) return 'UNKNOWN';
        if (event === 'INVALIDATE') return 'CLEAR';
        if (event === 'EARLY_RESUME_STARTED') return 'USED_WAITING_FOR_LOW_WATERMARK';
        if (event === 'LOW_WATERMARK_REACHED') return 'CLEAR';
        if (event === 'COUNT_PRESSURE_PAUSED') return state;
        return 'UNKNOWN';
    }

    function transitionReplayRunwayDepletionEpisode(state = 'UNKNOWN', event) {
        const states = ['UNKNOWN', 'POSITIVE', 'DEPLETED_AVAILABLE', 'DEPLETED_SPENT'];
        if (!states.includes(state)) return 'UNKNOWN';
        if (event === 'INVALIDATE') return 'UNKNOWN';
        if (event === 'RUNWAY_POSITIVE') return 'POSITIVE';
        if (event === 'RUNWAY_DEPLETED') {
            if (state === 'POSITIVE') return 'DEPLETED_AVAILABLE';
            return state;
        }
        if (event === 'EARLY_RESUME_STARTED') {
            return state === 'DEPLETED_AVAILABLE' ? 'DEPLETED_SPENT' : state;
        }
        return 'UNKNOWN';
    }

    function classifyReplayDiagnosticCount(count, kind = 'TOTAL', maximumPending = 100) {
        if (!Number.isInteger(count) || count < 0 || !Number.isInteger(maximumPending) || maximumPending <= 0) return 'UNKNOWN';
        if (kind === 'TOTAL') {
            if (count === 0) return 'EMPTY';
            if (count <= Math.floor(maximumPending / 2)) return 'LOW_WATERMARK_OR_LESS';
            if (count < maximumPending) return 'PRESSURE_WINDOW';
            return 'CAPACITY';
        }
        if (count === 0) return 'ZERO';
        if (count === 1) return 'ONE';
        if (count <= 5) return 'FEW';
        return 'MANY';
    }

    function summarizeReplayTemporalAvailability(messages, currentTimeSeconds, dueCount = 0, maximumPending = 100) {
        if (!Array.isArray(messages) || !Number.isFinite(currentTimeSeconds) || !Number.isInteger(dueCount) || dueCount < 0)
            return Object.freeze({ known: false, totalPendingClass: 'UNKNOWN', dueCountClass: 'UNKNOWN', nearFutureCountClass: 'UNKNOWN', nearestFutureClass: 'UNKNOWN' });
        let nearFutureCount = 0;
        for (const message of messages) {
            if (!Number.isFinite(message?.replayOffsetMsec))
                return Object.freeze({ known: false, totalPendingClass: 'UNKNOWN', dueCountClass: 'UNKNOWN', nearFutureCountClass: 'UNKNOWN', nearestFutureClass: 'UNKNOWN' });
            const gap = message.replayOffsetMsec - currentTimeSeconds * 1000;
            if (gap >= 0 && gap <= 10000) nearFutureCount += 1;
        }
        return Object.freeze({
            known: true,
            totalPendingClass: classifyReplayDiagnosticCount(messages.length, 'TOTAL', maximumPending),
            dueCountClass: classifyReplayDiagnosticCount(dueCount, 'ITEMS', maximumPending),
            nearFutureCountClass: classifyReplayDiagnosticCount(nearFutureCount, 'ITEMS', maximumPending),
            nearestFutureClass: classifyNearestReplayFuture(messages, currentTimeSeconds)
        });
    }

    function compareReplayTemporalCoverage(before, after) {
        if (!before?.known || !after?.known) return 'UNKNOWN';
        if (before.dueCountClass === 'ZERO' && after.dueCountClass !== 'ZERO') return 'DUE_APPEARED';
        const countRank = { ZERO: 0, ONE: 1, FEW: 2, MANY: 3 };
        if ((countRank[after.nearFutureCountClass] ?? -1) > (countRank[before.nearFutureCountClass] ?? -1)) return 'NEAR_FUTURE_IMPROVED';
        const distanceRank = { IMMEDIATE: 0, SHORT_GAP: 1, MEDIUM_GAP: 2, LONG_GAP: 3, VERY_LONG_GAP: 4, NONE: 5 };
        if ((distanceRank[after.nearestFutureClass] ?? 99) < (distanceRank[before.nearestFutureClass] ?? 99)) return 'NEAREST_MOVED_CLOSER';
        if (after.nearestFutureClass === before.nearestFutureClass && after.nearFutureCountClass === before.nearFutureCountClass &&
            after.dueCountClass === before.dueCountClass) return 'NO_CHANGE';
        return 'COVERAGE_WORSENED';
    }

    function evaluateReplayTemporalStarvation(input = {}) {
        const requiredBooleans = ['bufferPaused', 'schedulerPending', 'schedulerLaunchable', 'savedSequentialAvailable',
            'savedSequentialCurrent', 'savedSequentialUnused', 'requestActive', 'lifecycleCurrent', 'visible', 'adActive',
            'seekActive', 'navigationPending'];
        if (requiredBooleans.some((key) => typeof input[key] !== 'boolean') || !Number.isInteger(input.pendingCount) ||
            !Number.isInteger(input.maximumPending) || input.maximumPending <= 0 || !Number.isInteger(input.dueCount)) {
            return Object.freeze({ known: false, observed: false, hypotheticalEligible: false, blockedReason: 'UNKNOWN' });
        }
        const blocked = input.bufferPaused !== true ? 'NOT_PAUSED' : input.pauseReason !== 'COUNT_PRESSURE' ? 'PAUSE_REASON' :
            input.pendingCount <= Math.floor(input.maximumPending / 2) ? 'LOW_WATERMARK' : input.dueCount > 0 ? 'DUE_PRESENT' :
            input.schedulerPending ? 'SCHEDULER_PENDING' : input.schedulerLaunchable ? 'SCHEDULER_LAUNCHABLE' :
            !['MEDIUM_GAP', 'LONG_GAP', 'VERY_LONG_GAP'].includes(input.nearestFutureClass) ? 'NEAR_FUTURE' :
            !input.savedSequentialAvailable ? 'AUTHORITY_UNAVAILABLE' : (!input.savedSequentialCurrent || !input.savedSequentialUnused) ? 'AUTHORITY_INVALID' :
            input.requestActive ? 'REQUEST_ACTIVE' : !input.lifecycleCurrent ? 'STALE_LIFECYCLE' : !input.visible ? 'HIDDEN' :
            input.adActive ? 'AD' : input.seekActive ? 'SEEK' : input.navigationPending ? 'NAVIGATION' : 'ELIGIBLE';
        const observed = blocked === 'ELIGIBLE';
        return Object.freeze({ known: true, observed, hypotheticalEligible: observed, blockedReason: blocked });
    }

    function mergeReplayTemporalEpisodeHistory(history = {}, observation = {}) {
        const completed = history.earlyResumeCompleted === true || observation.earlyResumeCompleted === true;
        const started = completed || history.earlyResumeStarted === true || observation.earlyResumeStarted === true;
        const attempted = started || history.earlyResumeAttempted === true || observation.earlyResumeAttempted === true;
        const observedResult = typeof observation.earlyResumeProgressResult === 'string'
            ? observation.earlyResumeProgressResult : 'UNKNOWN';
        const retainedResult = observedResult !== 'UNKNOWN' ? observedResult :
            typeof history.earlyResumeProgressResult === 'string' ? history.earlyResumeProgressResult : 'UNKNOWN';
        return Object.freeze({
            earlyResumeAttempted: attempted,
            earlyResumeStarted: started,
            earlyResumeCompleted: completed,
            earlyResumeProgressResult: retainedResult,
            earlyResumeBudgetUsed: started ? 1 : 0,
            hypotheticalRescueBudgetRemaining: started ? 1 : 2
        });
    }

    function evaluateReplayHypotheticalRescue(input = {}) {
        const booleans = ['episodeActive', 'bufferPausedNow', 'episodeEarlyResumeStarted', 'schedulerPending',
            'schedulerLaunchable', 'savedSequentialAvailable', 'savedSequentialCurrent', 'savedSequentialUnused',
            'requestActive', 'lifecycleCurrent', 'visible', 'adActive', 'seekActive', 'navigationPending'];
        if (booleans.some((key) => typeof input[key] !== 'boolean') || !Number.isInteger(input.budgetRemaining) ||
            !Number.isInteger(input.dueCount) || input.dueCount < 0) {
            return Object.freeze({ known: false, eligible: false, blockedReason: 'UNKNOWN' });
        }
        const reason = !input.episodeActive ? 'NOT_IN_EPISODE' : !input.bufferPausedNow ? 'NOT_PAUSED' :
            input.pauseReason !== 'COUNT_PRESSURE' ? 'WRONG_PAUSE_REASON' : !input.episodeEarlyResumeStarted ? 'EARLY_RESUME_NOT_USED' :
            input.budgetRemaining <= 0 ? 'BUDGET_EXHAUSTED' : input.dueCount > 0 ? 'DUE_PRESENT' :
            input.schedulerPending ? 'SCHEDULER_PENDING' : input.schedulerLaunchable ? 'SCHEDULER_LAUNCHABLE' :
            !input.savedSequentialAvailable ? 'NO_SAVED_SEQUENTIAL' : (!input.savedSequentialCurrent || !input.savedSequentialUnused) ? 'SAVED_SEQUENTIAL_INVALID' :
            input.requestActive ? 'REQUEST_ACTIVE' : !input.lifecycleCurrent ? 'STALE_LIFECYCLE' : !input.visible ? 'HIDDEN' :
            input.adActive ? 'AD' : input.seekActive ? 'SEEK' : input.navigationPending ? 'NAVIGATION' :
            !['MEDIUM_GAP', 'LONG_GAP', 'VERY_LONG_GAP'].includes(input.nearestFutureClass) ? 'TEMPORAL_COVERAGE_NOT_STARVED' : 'ELIGIBLE';
        return Object.freeze({ known: true, eligible: reason === 'ELIGIBLE', blockedReason: reason });
    }

    function authorizeReplayReadStart({
        lifecycleGeneration, bootstrapConsumedLifecycleGeneration,
        continuationOverride = '', continuationSource = 'INITIAL_WATCH',
        bufferPaused = false, savedSequentialAvailable = false
    } = {}) {
        const hasOverride = typeof continuationOverride === 'string' && continuationOverride.length > 0;
        if (hasOverride) {
            if (!['BUFFER_RESUME', 'BUFFER_EARLY_RESUME', 'PLAYER_SEEK_HANDOFF'].includes(continuationSource)) {
                return Object.freeze({ allowed: false, authorityKind: 'NONE', source: 'NONE', reason: 'INVALID_SEQUENTIAL_SOURCE' });
            }
            return Object.freeze({ allowed: true, authorityKind: 'SEQUENTIAL', source: continuationSource, reason: 'NONE' });
        }
        if (bufferPaused === true || savedSequentialAvailable === true) {
            return Object.freeze({ allowed: false, authorityKind: 'NONE', source: 'NONE', reason: 'BUFFER_REQUIRES_SAVED_SEQUENTIAL' });
        }
        if (Number.isInteger(lifecycleGeneration) && lifecycleGeneration === bootstrapConsumedLifecycleGeneration) {
            return Object.freeze({ allowed: false, authorityKind: 'NONE', source: 'NONE', reason: 'BOOTSTRAP_CONSUMED' });
        }
        return Object.freeze({ allowed: true, authorityKind: 'BOOTSTRAP', source: 'INITIAL_WATCH', reason: 'NONE' });
    }

    function countNewReplayMessageIdentities(items, seen) {
        if (!Array.isArray(items) || !seen || typeof seen.has !== 'function' || typeof seen.add !== 'function') return 0;
        let count = 0;
        for (const item of items) {
            const identity = typeof item?.id === 'string' && item.id.length > 0 ? item.id : null;
            if (identity === null || seen.has(identity)) continue;
            seen.add(identity);
            count += 1;
        }
        return count;
    }

    function finalizePlayerSeekDiagnosticState(state) {
        if (state && typeof state === 'object') state.inFlight = false;
        return state;
    }

    function canAcceptReplaySchemaDiagnostic({ armed, observed, mode, armedLifecycleGeneration, currentLifecycleGeneration, armedRevision, currentRevision, responseRevision, armedTargetIdentity, currentTargetIdentity, readGeneration, currentReadGeneration, aborted, navigationPending, targetCurrent } = {}) {
        return armed === true && observed !== true && mode === 'replay' &&
            armedLifecycleGeneration === currentLifecycleGeneration &&
            armedRevision === currentRevision && responseRevision === currentRevision &&
            typeof armedTargetIdentity === 'string' && armedTargetIdentity.length > 0 && armedTargetIdentity === currentTargetIdentity &&
            readGeneration === currentReadGeneration && aborted !== true && navigationPending === false && targetCurrent === true;
    }

    function validateReplayChatReadResponse(response, sequentialAuthority = null) {
        const liveChat = response?.continuationContents?.liveChatContinuation;
        if (!liveChat || typeof liveChat !== 'object' || !Array.isArray(liveChat.actions)) return { ok: false, errorType: 'missing_replay_actions' };
        const selection = sequentialAuthority
            ? selectReplaySequentialContinuationInfo(response, sequentialAuthority.requestContinuation, sequentialAuthority.consumedContinuations)
            : { info: extractReplayContinuationInfo(response), state: 'SINGLE_UNUSED' };
        if (!selection.info) return { ok: false, errorType: selection.state === 'AMBIGUOUS_UNUSED' ? 'ambiguous_replay_continuation' : 'invalid_replay_continuation', continuationCandidateState: selection.state };
        return { ok: true, continuationInfo: selection.info, continuationCandidateState: selection.state,
            effectiveDelayMs: Math.max(selection.info.timeoutMs, LIVEFLOW_MIN_READ_DELAY_MS) };
    }

    function selectReplayDueMessages(messages, currentTimeSeconds, startTimeSeconds, toleranceMsec = 250, trace = null) {
        trace = temporalTraceStates.has(trace) ? trace : null;
        if (!Array.isArray(messages) || !Number.isFinite(currentTimeSeconds) || !Number.isFinite(startTimeSeconds)) return { due: [], pending: [] };
        const now = currentTimeSeconds * 1000;
        const start = startTimeSeconds * 1000;
        const due = [];
        const pending = [];
        let slot = 0;
        for (const message of messages) {
            const inputIndex = trace ? trace.unique[slot++] : null;
            const offset = message?.replayOffsetMsec;
            const finiteOffset = Number.isFinite(offset);
            if (!finiteOffset || offset < start - toleranceMsec) {
                if (trace) trace.mark(inputIndex, 'FILTERED', finiteOffset ? 'BEFORE_START' : 'INVALID');
                continue;
            }
            if (offset <= now + toleranceMsec) {
                due.push(message); if (trace) { trace.due.push(inputIndex); trace.mark(inputIndex, 'DUE'); }
            } else {
                pending.push(message); if (trace) trace.pending.push(inputIndex);
            }
        }
        return { due, pending };
    }

    const temporalTraces = new WeakMap();
    const temporalTraceStates = new WeakSet();
    function createReplayTemporalTrace(options) {
        const state = { state: 'READY', slots: [], unique: [], due: [], pending: [], retained: [], reason: 'NONE' };
        if (options?.reasons === true) state.reasons = [];
        state.mark = (index, outcome, reason = 'NONE') => {
            if (index >= 1024 || !Number.isSafeInteger(index) || index < 0) {
                state.state = 'UNKNOWN'; state.reason = 'TRACE_OVERFLOW'; return;
            }
            state.slots[index] = outcome;
            if (state.reasons) state.reasons[index] = reason;
        };
        const handle = Object.freeze({ snapshot: () => Object.freeze({ state: state.state, reason: state.reason,
            slots: Object.freeze(state.slots.slice()), due: Object.freeze(state.due.slice()),
            pending: Object.freeze(state.retained.slice()),
            ...(state.reasons ? { reasons: Object.freeze(state.reasons.slice()) } : {}) }) });
        temporalTraces.set(handle, state); temporalTraceStates.add(state); return handle;
    }
    function selectReplayTemporalWithTrace(messages, currentTime, startTime, maximum, handle, tolerance = 250) {
        const trace = temporalTraces.get(handle);
        if (!trace || trace.state !== 'READY') throw new TypeError('INVALID_TEMPORAL_TRACE');
        trace.state = 'RUNNING';
        try {
            const result = selectBoundedReplayDueMessages(messages, currentTime, startTime, maximum, tolerance, trace);
            if (result && trace.state === 'RUNNING') trace.state = 'COMPLETE';
            else if (!result) { trace.state = 'UNKNOWN'; trace.reason = 'INVALID_SELECTION'; }
            return result;
        } catch (error) { trace.state = 'UNKNOWN'; trace.reason = 'SELECTION_THROWN'; throw error; }
    }
    function selectBoundedReplayDueMessages(messages, currentTimeSeconds, startTimeSeconds, maximumPending, toleranceMsec = 250, trace = null) {
        trace = temporalTraceStates.has(trace) ? trace : null;
        if (!Array.isArray(messages) || !Number.isFinite(currentTimeSeconds) || !Number.isFinite(startTimeSeconds) ||
            !Number.isInteger(maximumPending) || maximumPending < 0) return null;
        const seenIds = new Set();
        const deduplicatedItems = [];
        const uniqueMessages = messages.filter((message, inputIndex) => {
            if (trace && inputIndex >= 1024) { trace.state = 'UNKNOWN'; trace.reason = 'TRACE_OVERFLOW'; trace = null; }
            const id = typeof message?.id === 'string' && message.id.length > 0 ? message.id : null;
            if (id === null) { if (trace) trace.unique.push(inputIndex); return true; }
            if (seenIds.has(id)) {
                deduplicatedItems.push(message);
                if (trace) trace.mark(inputIndex, 'DEDUPLICATED');
                return false;
            }
            seenIds.add(id);
            if (trace) trace.unique.push(inputIndex);
            return true;
        });
        const selection = selectReplayDueMessages(uniqueMessages, currentTimeSeconds, startTimeSeconds, toleranceMsec, trace);
        const orderedSlots = trace ? selection.pending.map((message, index) => ({ message, inputIndex: trace.pending[index] }))
            : selection.pending.slice();
        orderedSlots.sort((left, right) => {
            const a = trace ? left.message : left, b = trace ? right.message : right;
            return a.replayOffsetMsec - b.replayOffsetMsec;
        });
        const orderedPending = trace ? orderedSlots.map(item => item.message) : orderedSlots;
        if (trace) orderedSlots.forEach((item, index) => {
            trace.mark(item.inputIndex, index < maximumPending ? 'FUTURE' : 'CAPACITY_DROPPED');
            if (index < maximumPending) trace.retained.push(item.inputIndex);
        });
        const pending = orderedPending.slice(0, maximumPending);
        return {
            due: selection.due,
            pending,
            filtered: uniqueMessages.filter((message) => !selection.due.includes(message) && !selection.pending.includes(message)),
            deduplicatedItems,
            capacityDroppedItems: orderedPending.slice(maximumPending),
            capacitySelectionNearestPreserved: isNearestReplayFuturePreserved(orderedPending, pending),
            filteredCount: uniqueMessages.length - selection.due.length - selection.pending.length,
            deduplicatedCount: messages.length - uniqueMessages.length,
            capacityDropped: orderedPending.length - pending.length
        };
    }

    function replayBatchIsEntirelyStale(messages, startTimeSeconds, toleranceMsec = 250) {
        return Array.isArray(messages) && messages.length > 0 && Number.isFinite(startTimeSeconds) &&
            messages.every((message) => Number.isFinite(message?.replayOffsetMsec) && message.replayOffsetMsec < startTimeSeconds * 1000 - toleranceMsec);
    }

    function canRestartReplayAtCurrentPosition({ mode, userEnabled, hidden, videoPresent, paused, seeking, ended, currentTime } = {}) {
        return mode === 'replay' && userEnabled === true && hidden === false && videoPresent === true &&
            paused === false && seeking === false && ended === false && Number.isFinite(currentTime) && currentTime >= 0;
    }

    function canResumeReadAfterVisibility({ visibilityState, userEnabled, stopReason, requestedLifecycleGeneration, currentLifecycleGeneration, navigationPending, targetMatched, continuationAvailable, contextAvailable, watchRootCurrent, activeLoopGeneration, requestInFlight } = {}) {
        return visibilityState === 'visible' &&
            userEnabled === true &&
            stopReason === 'visibility-hidden' &&
            requestedLifecycleGeneration === currentLifecycleGeneration &&
            navigationPending === false &&
            targetMatched === true &&
            continuationAvailable === true &&
            contextAvailable === true &&
            watchRootCurrent === true &&
            activeLoopGeneration === 0 &&
            requestInFlight === false;
    }

    const api = {
        LIVEFLOW_MIN_READ_DELAY_MS,
        LIVEFLOW_MAX_TIMER_DELAY_MS,
        ChatMessage,
        normalizeReadImageUrl,
        normalizeMessageRuns,
        normalizeSticker,
        extractChatMessagesFromResponse,
        parseReplayOffsetMsec,
        extractReplayChatMessagesFromResponse,
        extractReplayContinuationInfo,
        selectReplaySequentialContinuationInfo,
        classifyPlayerSeekContinuationPresence,
        extractPlayerSeekContinuation,
        validatePlayerSeekOffset,
        canRunPlayerSeekDiagnostic,
        getPlayerSeekDiagnosticNotSentReason,
        summarizePlayerSeekDiagnosticResponse,
        classifyReplayReanchorCoverage,
        summarizeReplayTargetHole,
        summarizeReplayDisplayableTargetHole,
        summarizeReplayDisplayableAccounting,
        classifyReplayInitialStartupCoverage,
        countReplayTimestampedActions,
        classifySequentialContinuationProgress,
        classifyReplayTemporalProgress,
        classifyReplayMessageRelation,
        classifyReplayReadAheadHorizon,
        evaluateReplayReadAheadCadence,
        hasReplayCurrentWindowCoverageHole,
        evaluateReplayCoverageHoleRepair,
        transitionReplayCoverageHoleEpisode,
        classifyReplayCoverageHoleRepairResult,
        summarizeReplayResponseTemporalShape,
        createReplayGapEvidenceState,
        createReplayGapPersistenceState,
        updateReplayGapPersistenceState,
        evaluateReplayTemporalLeadShadow,
        updateReplayGapEvidence,
        summarizeReplayGapOrigin,
        isNearestReplayFuturePreserved,
        classifyNearestReplayFuture,
        getReplayTemporalWakeDelayMs,
        canRunReplayTemporalWakeup,
        classifyReplayBufferPauseState,
        evaluateReplayBufferEarlyResume,
        evaluateReplayNormalResume,
        transitionReplayEarlyResumeSuppression,
        transitionReplayRunwayDepletionEpisode,
        classifyReplayDiagnosticCount,
        summarizeReplayTemporalAvailability,
        compareReplayTemporalCoverage,
        evaluateReplayTemporalStarvation,
        mergeReplayTemporalEpisodeHistory,
        evaluateReplayHypotheticalRescue,
        authorizeReplayReadStart,
        countNewReplayMessageIdentities,
        finalizePlayerSeekDiagnosticState,
        canAcceptReplaySchemaDiagnostic,
        validateReplayChatReadResponse,
        selectReplayDueMessages,
        selectBoundedReplayDueMessages,
        replayBatchIsEntirelyStale,
        canRestartReplayAtCurrentPosition,
        extractContinuationFromResponse,
        extractContinuationInfoFromResponse,
        getContinuationTypes,
        extractInitialLiveChatContinuation,
        classifyInitialChatMode,
        classifySameTargetChatModeTransition,
        computeReplayAccountingLoss,
        REPLAY_BLANK_CAUSES,
        conserveReplayBoundary,
        computeReplayAccountingLedger,
        classifyReplayCount,
        classifyReplayBlankCause,
        compareReplayPipelinePaths,
        REPLAY_RUNTIME_EPISODE_STATES,
        classifyReplayActivity,
        classifyReplayRatio,
        firstReplayMissingBoundary,
        dominantReplayDropReason,
        createReplayRuntimeObserver,
        normalizeInternalApiContext,
        buildLiveChatReadRequest,
        summarizeLiveChatResponse,
        canAttemptOneShotRead,
        getPageRevisionState,
        canIssueSecondRead,
        getReadDelayMs,
        getReplayCoverageAwareReadDelayMs,
        validateLiveChatReadResponse,
        isSuccessfulHttpStatus,
        canStartReadLoop,
        canScheduleNextRead,
        extractWatchTargetIdentity,
        evaluateBootstrapTarget,
        canEstablishPageLifecycle,
        canReevaluatePageLifecycle,
        canSignalOwnershipReevaluation,
        canResumeReadAfterVisibility
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = { ...api, createReplayParserTrace, extractReplayChatMessagesWithTrace, createLiveParserTrace, extractLiveChatMessagesWithTrace, createReplayTemporalTrace, selectReplayTemporalWithTrace };
    }
    global.LiveFlowChatReadCore = api;
})(typeof window !== 'undefined' ? window : globalThis);

},
"src/d1-console.js":function(module,exports,require){
'use strict';

const stages = new Set(('CONTENT_START WORKER_START PORT_CONNECT ROUTE_VALIDATE GENERATION BOOTSTRAP ' +
    'OWNER_ADMISSION BODY_GUARD ACCOUNTING READ_DISPATCH RESPONSE_ACCEPT RENDERER_HANDOFF ' +
    'WATCH_CANDIDATES PLAYER_CANDIDATES SOURCE_READY SOURCE_ESTABLISH D_DATA D_RESULT DATA_STORE MAIN_EXTRACT READ_BEGIN READ_SETTLEMENT UI BAR ANIMATION').split(' '));
const levels = Object.freeze({
    STARTED: 'info', PASS: 'info', WAIT_EXPECTED: 'info',
    DENIED_POLICY: 'warn', ERROR_UNEXPECTED: 'error', UNKNOWN: 'warn'
});
const reasons = new Set((
    'DATA_REQUEST_PENDING DATA_SCHEMA_INVALID NONE STARTUP_EXCEPTION RESPONSE_POLICY_UNQUALIFIED MANIFEST_DENIED WORKER_API_UNAVAILABLE ' +
    'PORT_CONNECT_EXCEPTION PORT_DISCONNECTED CHANNEL_UNAVAILABLE SENDER_DENIED ROUTE_MISMATCH ' +
    'DATA_ROUTE_MISMATCH DATA_UNAVAILABLE DATA_REQUEST_DENIED DATA_SEND_EXCEPTION DATA_REPLY_EXCEPTION ' +
    'NONWATCH WAIT WAIT_L1 WAIT_LOCAL_TRANSPORT SOURCE_OBSERVATION_UNKNOWN WATCH_NOT_UNIQUE PLAYER_NOT_UNIQUE VIDEO_NOT_UNIQUE ' +
    'OWNERSHIP MINIPLAYER ATTEMPT_SPENT_DENY STALE_DENY MODE_NOT_LIVE ' +
    'SOURCE_ESTABLISHMENT_DENIED ADMISSION_DENIED UNKNOWN_DENY INVALID_SOURCE ACCESSOR_FORBIDDEN ' +
    'PROTOTYPE_EXHAUSTED INVALID_CONTEXT INVALID_CONTINUATION INVALID_TARGET INVALID_MODE ' +
    'INVALID_STRING PRECHECK_LIMIT EXTRACTION_EXCEPTION ABSENT_CONTEXT INJECTION_FAILED RESULT_INVALID ' +
    'RESULT_ROUTE_MISMATCH PERMIT_DENIED DROPPED INTERRUPTED IGNORED DATA_RESERVE_EXCEPTION ' +
    'ALREADY_SPENT NO_DEBIT ACCOUNT_EXCEPTION ACCOUNT_SCHEMA_DENIED ACCOUNT_SEND_EXCEPTION ' +
    'ASSEMBLY_EXCEPTION TICKET_DENIED SCOPE_CONSTRUCTION_DENIED OWNER_CONSTRUCTION_DENIED OWNER_CONSTRUCTION_EXCEPTION BOOTSTRAP_INVALID DELIVERY_LOST DOCUMENT_UNAVAILABLE ' +
    'FIXED_READ_ONLY BODY_INVALID REQUEST_POLICY_UNQUALIFIED POLICY SCHEMA CONTEXT SCALAR CONTINUATION ' +
    'OFFSET SERIALIZATION CONTEXT_SIZE BODY_SIZE DISPATCH_COMMIT_UNKNOWN FETCH_FAILED ' +
    'HTTP_ERROR ERROR_BODY_CANCELLATION_UNKNOWN RESPONSE_BODY_LIMIT BODY_ABORTED BODY_STREAM_UNAVAILABLE ' +
    'BODY_PROTOCOL BODY_CHUNK_INVALID INVALID_UTF8 INVALID_JSON RESPONSE_BODY_INVALID ' +
    'RESPONSE_CONTINUATION_UNKNOWN SETTLEMENT_UNKNOWN INVALID_RESPONSE CURSOR_REPEATED ' +
    'READ_INVALIDATED CURRENTNESS_INVALID CLOCK_INVALID DEADLINE_EXPIRED TIMER_FAILED CURSOR_UNAVAILABLE ' +
    'MEDIA_UNAVAILABLE CURSOR_SPENT_HIDDEN INVALID_REQUEST READ_FAILED HANDOFF_EXCEPTION ' +
    'ZERO ONE MULTIPLE_SAME_DOCUMENT_CONNECTED IS_FIRST_CONTINUATION_MISSING IS_VIDEO_ENDPOINT_MISSING IS_WATCH_ENDPOINT_MISSING IS_VIDEO_ID_MISSING IS_CONTENTS_MISSING IS_WATCH_NEXT_MISSING IS_CONVERSATION_BAR_MISSING IS_CHAT_RENDERER_MISSING IS_CONTINUATIONS_MISSING IS_RELOAD_SEED_MISSING IS_CONTINUATION_MISSING IS_LOOKUP_NON_OBJECT IS_CONTEXT_SELECTION_STATE IS_YTCFG_NOT_OBJECT IS_YTCFG_DATA_NOT_OBJECT IS_WATCH_ROOT_ABSENT IS_WATCH_ROOT_WRONG_DOCUMENT IS_WATCH_ROOT_DISCONNECTED IS_WATCH_DATA_MISSING IS_MODE_MISSING IS_DOCUMENT_CHANGED IS_WATCH_ROOT_CHANGED IS_WATCH_ROOT_OWNER_CHANGED IS_WATCH_ROOT_DETACHED EXTRACT_RESULT_ABSENT DATA_TARGET_MISMATCH ENTRY_SETUP_FAILED AD_WAIT MEDIA_NOT_READY MEDIA_READY WATCH_NOT_MOUNTED PLAYER_NOT_MOUNTED SOURCE_NOT_READY SOURCE_NOT_ESTABLISHED BEFORE_DATA_NOT_READY ATTEMPT_ALREADY_USED ATTEMPT_RESERVED DATA_PREPARE DATA_PREPARE_FAILED DATA_SENT DATA_RECEIVED DATA_PORT_CLOSED DATA_ID_REUSED DATA_ROUTE_VERIFIED DATA_COMMITTED STORE_OPEN_FAILED STORE_TRANSACTION_FAILED STORE_DURABILITY_UNAVAILABLE STORE_ROUTE_INVALID STORE_METADATA_INVALID STORE_DUPLICATE DATA_RECORD_ABSENT DATA_RECORD_MISMATCH EXTRACT_REQUESTED EXTRACT_RETURNED EXTRACT_VALID RESULT_GENERATED RESULT_NULL RESULT_SENT RESULT_SEND_FAILED RESULT_RECEIVED RESULT_VALID RESULT_SCHEMA_INVALID RESULT_ORPHAN RESULT_DISCONNECTED DATA_UNUSABLE DOCUMENT_CHANGED WATCH_CHANGED PLAYER_CHANGED VIDEO_CHANGED TARGET_CHANGED SOURCE_NO_LONGER_READY BEGIN_COMMITTED BEGIN_NOT_REACHED BEGIN_RESULT_UNKNOWN POST_BEGIN_UNKNOWN SHELL_START SHELL_RETURNED BAR_MEDIA_UNAVAILABLE BAR_WATCH_MISMATCH BAR_PLACEMENT_UNAVAILABLE BAR_INSERT_REQUESTED BAR_ATTACHED ANIMATE_REQUESTED'
).split(' '));

function createD1Console(realm, actor) {
    const ordinals = new WeakMap(), lastReadiness = new WeakMap();
    let nextOrdinal = 0;
    const unscoped = new Set(), scopes = new WeakMap();
    return function report(stage, result, reason = 'NONE', scope) {
        try {
            if (!stages.has(stage) || !Object.hasOwn(levels, result) || !reasons.has(reason)) return;
            let seen = unscoped;
            if (scope && typeof scope === 'object') {
                seen = scopes.get(scope);
                if (!seen) scopes.set(scope, seen = new Set());
            }
            const key = stage + '/' + result + '/' + reason;
            if (stage==='SOURCE_READY' && scope && typeof scope==='object') {
                if(lastReadiness.get(scope)===key)return;
                lastReadiness.set(scope,key);
            } else {
                if (seen.has(key)) return;
                seen.add(key);
            }
            const sink = realm.console;
            let ordinal='UNKNOWN';
            if(scope&&typeof scope==='object'){
                if(!ordinals.has(scope))ordinals.set(scope,++nextOrdinal);
                ordinal=ordinals.get(scope);
            }
            sink?.[levels[result]]?.('LF_D1', actor, stage, result, reason, ordinal, 'CROSS_CONTEXT_UNKNOWN');
        } catch { /* The observer has no effect on the state machine. */ }
    };
}
module.exports = Object.freeze({ createD1Console });

},
"src/dev-b-authority.js":function(module,exports,require){
'use strict';
// Isolated DEV admission domain. Never imports/recognizes Native admission samples.
// Sender transport and DATA receipts are separate from PAGE_OBSERVED video semantics.
const {captureNativeAccess}=require('./native-facts.js');
const {validateEnvelope}=require('./bootstrap-contract.js');
const {createBootstrapCourier}=require('./bootstrap-coordinator.js');
// Same strict URL predicate as production-content.js:22; not an authority oracle.
function targetFromURL(raw){try{const u=new URL(raw);if(u.protocol!=='https:'||!['www.youtube.com','youtube.com'].includes(u.hostname)||u.port||u.username||u.password)return null;if(u.pathname==='/watch'){const v=u.searchParams.getAll('v');return v.length===1&&v[0]?v[0]:null;}const m=/^\/live\/([^/]+)$/.exec(u.pathname);return m?decodeURIComponent(m[1]):null;}catch{return null;}}
const candidates=new WeakMap(),tickets=new WeakMap(),samples=new WeakMap(),dataReceipts=new WeakMap();
const installedWorkers=new WeakSet(),contentChannels=new WeakMap();
let generation=0;
function inspectSender(sender,extensionId){
 try{const route={tabId:sender.tab.id,frameId:sender.frameId,documentId:sender.documentId};
  const u=new URL(sender.url);if(sender.id!==extensionId||route.frameId!==0||u.protocol!=='https:'||!['www.youtube.com','youtube.com'].includes(u.hostname)||u.port||u.username||u.password)return null;
  const c=validateEnvelope({version:1,operationId:'0'.repeat(32),route,result:{status:'ERROR',stage:'COORDINATOR',code:'PERMIT_DENIED'}});
  return c.valid?Object.freeze(c.value.route):null;
 }catch{return null;}
}
function observe(realm,route,snapshot){
 let reason='SOURCE_OBSERVATION_UNKNOWN';
 try{const n=captureNativeAccess(realm),d=realm.document,targetId=targetFromURL(n.url(d));if(snapshot)snapshot.target=targetId; if(!targetId)return {state:'NONWATCH'};
  function one(receiver,selector,top=false){
   const list=top?n.queryDocument(receiver,selector):n.query(receiver,selector);
   const count=n.length(list), isVideo=selector.startsWith('video');
   if(snapshot&&!isVideo){
    // Native queries synchronously enumerate descendants of the Document or its
    // just-selected Watch. Multiple matches are connected to this Document at query time.
    snapshot[top?'watch':'player']=count===0?'ZERO':count===1?'ONE':'MULTIPLE_SAME_DOCUMENT_CONNECTED';
   }
   if(count!==1){reason=top?'WATCH_NOT_UNIQUE':isVideo?'VIDEO_NOT_UNIQUE':'PLAYER_NOT_UNIQUE';throw Error('AMBIGUOUS');}
   return n.item(list,0);
  }
  const watch=one(d,'ytd-watch-flexy',true),player=one(watch,'#movie_player, .html5-video-player'),video=one(player,'video.html5-main-video, video');
  for(const [x,parent]of [[watch,d],[player,watch],[video,player]])if(n.connected(x)!==true||n.ownerDocument(x)!==d||!n.contains(parent,x)){reason='OWNERSHIP';throw Error('OWNERSHIP');}
  if(n.closest(player,'ytd-miniplayer')||n.closest(video,'ytd-miniplayer')){reason='MINIPLAYER';throw Error('MINIPLAYER');}
  const ad=n.hasClass(player,'ad-showing')||n.hasClass(player,'ad-interrupting'),ready=n.readyState(video)>=2&&!n.ended(video);
  if(snapshot)snapshot.readiness=ad?'AD_WAIT':!ready?'MEDIA_NOT_READY':'MEDIA_READY';
  const value={document:d,watch,player,video,targetId,route,native:n,visible:!n.hidden(d),ready,adActive:ad,seeking:n.seeking(video),paused:n.paused(video),position:n.position(video),rate:n.rate(video)};
  return {state:ad||!ready?'WAIT':'READY',value};
 }catch{return {state:'UNKNOWN',reason};}
}
function admit({realm,route,result,operationId,previous=null,coordinator=null,receipt=null}){
 const data=dataReceipts.get(result);if(!data||data.operationId!==operationId||!['tabId','frameId','documentId'].every(k=>data.route[k]===route[k]))return null;
 if(previous){const old=candidates.get(previous),proof=coordinator?.recognize(receipt);if(!old||old.live||proof?.identity?.document!==old.document||proof.identity.owner!==old.owner)return null;}
 const s=observe(realm,route);if(s.state!=='READY'||result?.status!=='OK'||result.targetId!==s.value.targetId||result.mode!=='live')return null;
 const c=Object.freeze({}),v={...s.value,realm,result:Object.freeze(result),operationId,epoch:++generation,live:true,owner:null,claimed:false};
 v.adapter=Object.freeze({readFacts(){const x=sample(c);return x;}});candidates.set(c,v);return c;
}
function current(c){const v=candidates.get(c);if(!v||!v.live||v.realm.document!==v.document)return false;const s=observe(v.realm,v.route);return ['READY','WAIT'].includes(s.state)&&['document','watch','player','video','targetId'].every(k=>s.value[k]===v[k]);}
function sample(c){const v=candidates.get(c);if(!v||!current(c))return null;const s=observe(v.realm,v.route);if(!['READY','WAIT'].includes(s.state))return null;const values={...s.value,mode:'live'};const facts=Object.fromEntries(Object.entries(values).filter(([k])=>!['native','route'].includes(k)).map(([k,value])=>[k,Object.freeze({state:'KNOWN',basis:k==='targetId'?'PAGE_OBSERVED':'ISOLATED_TOP_OBSERVATION',value})]));const x=Object.freeze({domain:'D_SECURE_UI_INDEPENDENT',facts:Object.freeze(facts)});samples.set(x,v.adapter);return x;}
function recognizeSample(adapter,x){return !!x&&samples.get(x)===adapter;}
function inspect(c){const v=candidates.get(c);return v&&current(c)?Object.freeze({document:v.document,route:v.route,targetId:v.targetId,mode:'live',operationId:v.operationId,adapter:v.adapter,epoch:v.epoch}):null;}
function mint(c){const v=candidates.get(c);if(!v||v.claimed||!current(c))return null;v.claimed=true;const t=Object.freeze({});tickets.set(t,{v,c,used:false});return t;}
function consume(t,config){const x=tickets.get(t);if(!x||x.used)return false;x.used=true;return current(x.c)&&config.document===x.v.document&&!config.nativeFacts&&['tabId','frameId','documentId'].every(k=>config.route?.[k]===x.v.route[k]);}
function ownerFacts(c,pending){const v=candidates.get(c),x=sample(c);if(!v||!x)throw Error('SOURCE_STALE');const f=Object.fromEntries(Object.entries(x.facts).map(([k,z])=>[k,z.value]));return {...f,lifecycle:v.epoch,revision:v.epoch,generation:v.epoch,currentTime:f.position,playbackRate:f.rate,owned:true,capability:true,clockCurrent:Number.isFinite(v.realm.performance.now()),schedulerPendingCount:pending()};}
function envelope(c,operationId){const v=candidates.get(c);if(!v||!current(c))return null;const {operationId:unused,...result}=v.result;return {version:1,operationId,route:v.route,result};}
function retire(c){const v=candidates.get(c);if(v)v.live=false;}
function bindOwner(c,owner){const v=candidates.get(c);if(!v||v.owner)return false;v.owner=owner;return true;}
function createDataOperation({api,channel,operationId,reserve,report=()=>{},scope={}}){
 const route=inspectSender(channel?.sender,api?.runtime?.id);if(!route||channel.name!=='lf-d-secure-data-v1'||!/^[a-f0-9]{32}$/.test(operationId))return null;
 let used=false,answer=null,sawEnvelope=false;
 report('D_DATA','PASS','DATA_ROUTE_VERIFIED',scope);
 const privateChannel={sender:channel.sender,onDisconnect:channel.onDisconnect,postMessage(packet){sawEnvelope=true;const c=validateEnvelope(packet);
  if(!c.valid||packet.operationId!==operationId||!['tabId','frameId','documentId'].every(k=>packet.route[k]===route[k])){report('BOOTSTRAP','DENIED_POLICY','DATA_ROUTE_MISMATCH',scope);return;}
  if(packet.result.status!=='OK'){const {code}=c.value.result;report('BOOTSTRAP',code==='INJECTION_FAILED'||code==='EXTRACTION_EXCEPTION'?'ERROR_UNEXPECTED':'DENIED_POLICY',code,scope);return;}
  report('BOOTSTRAP','PASS','NONE',scope);answer=Object.freeze(c.value.result);dataReceipts.set(answer,{operationId,route});}};
 const courier=createBootstrapCourier({scripting:api.scripting,extensionId:api.runtime.id,channel:privateChannel,operationId,trace:(stage,outcome,why)=>report(stage,outcome,why,scope),
  async consumePermit(){if(used)return false;used=true;try{const verdict=await reserve({kind:'DATA_ONLY',operationId,route},(stage,outcome,why)=>report(stage,outcome,why,scope));
   if(verdict!=='COMMITTED')report('ACCOUNTING',verdict==='UNKNOWN_DENY'?'UNKNOWN':'DENIED_POLICY',verdict,scope);
   if(verdict==='COMMITTED')report('DATA_STORE','PASS','DATA_COMMITTED',scope);
    return verdict==='COMMITTED';}catch{report('ACCOUNTING','ERROR_UNEXPECTED','DATA_RESERVE_EXCEPTION',scope);return false;}}});
 return Object.freeze({async run(){report('BOOTSTRAP','STARTED','NONE',scope);const outcome=await courier.dispatch();
  if(!sawEnvelope&&!answer)report('BOOTSTRAP','UNKNOWN',outcome.status,scope);return answer;},route});
}
function installDataWorker(api,reserve,accountingStore=null,wakeHost=null,report=()=>{}){
 if(installedWorkers.has(api))return false;installedWorkers.add(api);
 const ports=new Set();let wakeTimer=null,wakeAt=Infinity;
 async function planWake(){if(!wakeHost||!accountingStore?.nextWakeDelay)return;let delay;try{delay=await accountingStore.nextWakeDelay();}catch{return;}if(typeof delay!=='number'||!Number.isFinite(delay)||delay<0)return;const at=wakeHost.now()+delay;if(wakeTimer!==null&&wakeAt<=at)return;if(wakeTimer!==null)wakeHost.clear(wakeTimer);wakeAt=at;wakeTimer=wakeHost.set(()=>{wakeTimer=null;wakeAt=Infinity;for(const p of ports)try{p.postMessage({kind:'D_BUDGET_WAKE'});}catch{}},delay);}
 api.runtime.onConnect.addListener(port=>{
  if(port.name!=='lf-d-secure-data-v1')return;
  const route=inspectSender(port.sender,api.runtime.id);if(!route){report('ROUTE_VALIDATE','DENIED_POLICY','SENDER_DENIED');port.disconnect();return;}
  report('ROUTE_VALIDATE','PASS','NONE',port);
  ports.add(port);let closed=false,pending=false;const spent=new Set();port.onDisconnect.addListener(()=>{closed=true;ports.delete(port);});
  port.onMessage.addListener(async request=>{
   if(request?.kind==='D_ACCOUNT'){
    if(closed||!accountingStore||!Number.isSafeInteger(request.requestId)||request.requestId<1||
     !/^[a-f0-9]{32}$/.test(request.generation)||typeof request.operation!=='string'||!request.operation.length||request.operation.length>256||
     !['CLAIM','SETTLE','BEGIN','NO_EMISSION','UNKNOWN'].includes(request.action)||Reflect.ownKeys(request).some(k=>!['kind','requestId','generation','operation','action','delay'].includes(k))){report('ACCOUNTING','DENIED_POLICY','ACCOUNT_SCHEMA_DENIED',port);return;}
    let status='UNKNOWN_DENY';try{const bound=accountingStore.bound(route,request.generation);
     if(bound){const methods={CLAIM:()=>bound.claim({key:request.operation}),SETTLE:()=>bound.settle({key:request.operation,delay:request.delay}),BEGIN:()=>bound.beforeDispatch({key:request.operation}),NO_EMISSION:()=>bound.noEmission({key:request.operation}),UNKNOWN:()=>bound.unknown(request.operation)};status=await methods[request.action]();}
    }catch{report('ACCOUNTING','ERROR_UNEXPECTED','ACCOUNT_EXCEPTION',port);}
    if(status==='UNKNOWN_DENY'||status==='ALREADY_SPENT')report('ACCOUNTING',status==='UNKNOWN_DENY'?'UNKNOWN':'DENIED_POLICY',status,port);
    if(!closed)port.postMessage({kind:'D_ACCOUNT_RESULT',requestId:request.requestId,status});
    if(status==='NO_DEBIT'||status==='COMMITTED'&&['SETTLE','NO_EMISSION'].includes(request.action))void planWake().catch(()=>{});return;
   }
   if(closed||pending||!request||Reflect.ownKeys(request).length!==2||request.kind!=='D_DATA'||!/^[a-f0-9]{32}$/.test(request.operationId)||spent.has(request.operationId)){report('D_DATA','DENIED_POLICY',closed?'DATA_PORT_CLOSED':pending?'DATA_REQUEST_PENDING':spent.has(request?.operationId)?'DATA_ID_REUSED':'DATA_SCHEMA_INVALID');report('BOOTSTRAP','DENIED_POLICY','DATA_REQUEST_DENIED',port);return;}
   const operationId=request.operationId,scope={};spent.add(operationId);pending=true;
   report('D_DATA','STARTED','DATA_RECEIVED',scope);
   function reply(result){
    report('D_RESULT',result?'PASS':'UNKNOWN',result?'RESULT_GENERATED':'RESULT_NULL',scope);
    if(closed){report('D_RESULT','UNKNOWN','RESULT_DISCONNECTED',scope);return;}
    try{port.postMessage({kind:'D_RESULT',operationId,route,result});report('D_RESULT','PASS','RESULT_SENT',scope);}
    catch(error){report('D_RESULT','ERROR_UNEXPECTED','RESULT_SEND_FAILED',scope);throw error;}
   }
   try{const op=createDataOperation({api,channel:port,operationId,reserve,report,scope});
    if(!op)report('ROUTE_VALIDATE','DENIED_POLICY','SENDER_DENIED',scope);const result=op?await op.run():null;
    reply(result);
   }catch{report('BOOTSTRAP','ERROR_UNEXPECTED','DATA_REPLY_EXCEPTION',scope);if(!closed)reply(null);}finally{pending=false;}
  });
  port.postMessage({kind:'D_ROUTE',route});
 });return true;
}
function connectDataChannel(api,document,report=()=>{}){
 if(contentChannels.has(document))return contentChannels.get(document);
 const promise=new Promise(resolve=>{
  report('PORT_CONNECT','STARTED');
  let port;try{port=api.runtime.connect({name:'lf-d-secure-data-v1'});}catch(error){report('PORT_CONNECT','ERROR_UNEXPECTED','PORT_CONNECT_EXCEPTION');throw error;}
  const pending=new Map(),used=new Set(),accounts=new Map(),wakeListeners=new Set();let route=null,closed=false,accountSequence=0;
  function account(generation,action,operation,delay){if(closed||!route)return Promise.resolve('UNKNOWN_DENY');return new Promise(done=>{const requestId=++accountSequence;accounts.set(requestId,done);try{port.postMessage({kind:'D_ACCOUNT',requestId,generation,action,operation,...(action==='SETTLE'?{delay}:{})});}catch{report('ACCOUNTING','ERROR_UNEXPECTED','ACCOUNT_SEND_EXCEPTION');accounts.delete(requestId);done('UNKNOWN_DENY');}});}
  port.onDisconnect.addListener(()=>{report('PORT_CONNECT','UNKNOWN','PORT_DISCONNECTED');closed=true;for(const r of accounts.values())r('UNKNOWN_DENY');accounts.clear();for(const {done,scope} of pending.values()){report('D_RESULT','UNKNOWN','RESULT_DISCONNECTED',scope);done(null);}pending.clear();if(!route)resolve(null);});
  port.onMessage.addListener(packet=>{
   if(closed)return;
   if(packet?.kind==='D_BUDGET_WAKE'){if(route)for(const f of wakeListeners)try{f();}catch{}return;}
   if(packet?.kind==='D_ACCOUNT_RESULT'){const done=accounts.get(packet.requestId);if(done){accounts.delete(packet.requestId);done(['COMMITTED','NO_DEBIT','ALREADY_SPENT'].includes(packet.status)?packet.status:'UNKNOWN_DENY');}return;}
   if(!route){if(packet?.kind!=='D_ROUTE')return;const c=validateEnvelope({version:1,operationId:'0'.repeat(32),route:packet.route,result:{status:'ERROR',stage:'COORDINATOR',code:'PERMIT_DENIED'}});if(!c.valid||c.value.route.frameId!==0){report('ROUTE_VALIDATE','DENIED_POLICY','ROUTE_MISMATCH');port.disconnect();return;}route=Object.freeze(c.value.route);
    report('PORT_CONNECT','PASS');report('ROUTE_VALIDATE','PASS');
    resolve(Object.freeze({route,onWake(f){if(typeof f!=='function')return ()=>{};wakeListeners.add(f);return ()=>wakeListeners.delete(f);},bound(generation){return Object.freeze({claim:({key})=>account(generation,'CLAIM',key),settle:({key,delay})=>account(generation,'SETTLE',key,delay),beforeDispatch:({key})=>account(generation,'BEGIN',key),noEmission:({key})=>account(generation,'NO_EMISSION',key),unknown:key=>account(generation,'UNKNOWN',key)});},request(operationId,scope){report('D_DATA','STARTED','DATA_PREPARE',scope);if(closed||used.has(operationId)){report('D_DATA','DENIED_POLICY',closed?'DATA_PORT_CLOSED':'DATA_ID_REUSED',scope);return Promise.resolve(null);}used.add(operationId);return new Promise(done=>{pending.set(operationId,{done,scope});try{port.postMessage({kind:'D_DATA',operationId});report('D_DATA','PASS','DATA_SENT',scope);}catch{report('D_DATA','ERROR_UNEXPECTED','DATA_SEND_EXCEPTION',scope);pending.delete(operationId);done(null);}});}}));return;
   }
   if(packet?.kind!=='D_RESULT')return;
   const entry=pending.get(packet.operationId);if(!entry){report('D_RESULT','DENIED_POLICY','RESULT_ORPHAN');return;}
   const {done,scope}=entry;pending.delete(packet.operationId);report('D_RESULT','STARTED','RESULT_RECEIVED',scope);
   const c=validateEnvelope({version:1,operationId:packet.operationId,route:packet.route,result:packet.result});
   if(!c.valid||!['tabId','frameId','documentId'].every(k=>route[k]===c.value.route[k])||c.value.result.status!=='OK'){const why=packet.result===null?'RESULT_NULL':!c.valid?'RESULT_SCHEMA_INVALID':!['tabId','frameId','documentId'].every(k=>route[k]===c.value.route[k])?'RESULT_ROUTE_MISMATCH':c.value.result.code;
    report('D_RESULT',why==='RESULT_NULL'?'UNKNOWN':'DENIED_POLICY',why,scope);report('BOOTSTRAP','UNKNOWN','DATA_UNAVAILABLE',scope);done(null);return;}
   report('D_RESULT','PASS','RESULT_VALID',scope);
   const result=Object.freeze(c.value.result);dataReceipts.set(result,{operationId:packet.operationId,route});done(result);
  });
 });contentChannels.set(document,promise);return promise;
}
function installPersistentDataWorker(api,{indexedDB,workerGlobal=globalThis,report=()=>{}}){
 report('WORKER_START','STARTED');
 try{
 if(typeof workerGlobal.performance?.now!=='function'||typeof workerGlobal.crypto?.randomUUID!=='function'||typeof workerGlobal.setTimeout!=='function'||typeof workerGlobal.clearTimeout!=='function'||!indexedDB||typeof indexedDB.open!=='function'){report('WORKER_START','DENIED_POLICY','WORKER_API_UNAVAILABLE');return false;}
 // Capture trusted Worker intrinsics once, never Content/page or wall time.
 const now=workerGlobal.performance.now.bind(workerGlobal.performance),incarnation=workerGlobal.crypto.randomUUID();
 const store=require("./persistent-store.js").createPersistentStore({indexedDB,now,incarnation,report});
 const installed=installDataWorker(api,(request,trace)=>store.data(request,trace),store,{now,set:workerGlobal.setTimeout.bind(workerGlobal),clear:workerGlobal.clearTimeout.bind(workerGlobal)},report);
 if(installed)report('WORKER_START','PASS');return installed;
 }catch(error){report('WORKER_START','ERROR_UNEXPECTED','STARTUP_EXCEPTION');throw error;}
}
module.exports=Object.freeze({inspectSender,observe,admit,current,inspect,mint,consume,ownerFacts,recognizeSample,envelope,retire,bindOwner,createDataOperation,installDataWorker,installPersistentDataWorker,connectDataChannel});

},
"src/dev-b-transport.js":function(module,exports,require){
'use strict';
const endpoints=new Set(['/youtubei/v1/live_chat/get_live_chat?prettyPrint=false','/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false']);
function createTransport(realm){let active=0,max=0,unknown=false;const counts={A:0,B:0};
 function send(epoch,url,init){if(!Object.hasOwn(counts,epoch)||!endpoints.has(url)||init?.method!=='POST'||init.credentials!=='omit'||typeof init.body!=='string'||active!==0){unknown=true;return Promise.reject(Error('FIXED_READ_OR_OVERLAP_DENIED'));}
   counts[epoch]++;active++;max=Math.max(max,active);let settled=false;
   function done(){if(!settled){settled=true;active--;}}
   let pending;try{pending=realm.fetch(url,init);}catch(e){done();throw e;}
   return Promise.resolve(pending).then(response=>{
     if(!(response.status>=200&&response.status<300)){unknown=true;return response;} // Unconsumed error body is not a completion receipt.
     let used=false;return Object.freeze({status:response.status,json(){if(used){unknown=true;throw Error('BODY_ALREADY_USED');}used=true;
       try{return Promise.resolve(response.json()).finally(done);}catch(e){done();throw e;}}});
   },e=>{done();throw e;});
 }
 return Object.freeze({send,status:()=>Object.freeze({...counts,active,max,unknown})});
}
module.exports=Object.freeze({createTransport});

},
"src/dev-d-accounting.js":function(module,exports,require){
'use strict';
// DEV bridge at the existing Owner transport entry. No default grant/DB/provision.
// Store is a required separate qualification gate; test stores are never Host proof.
const {createBodyGuard,FIXTURE_POLICY,B2_POLICY}=require("./dev-d-body-guard.js");
const core=require('./chat-read-core.js');
const {createTransport}=require('./dev-b-transport.js');
const {readBoundedJSON,cancelBody,validResponsePolicy}=require("./response-body.js");
function createAccounting({store,now,responsePolicy=null,onMeasurement=null,requestPolicy=FIXTURE_POLICY,report=()=>{}}){
 const attempted=new Set(),waiting=new Map(),monitors=new Map(),unsettledBodies=new Set(),errorBodiesSettled=new Set();let dispatches=0,denied=0;
 async function hold(key,current,eligible,begun){if(!current()){if(begun)await store.unknown(key);else await store.noEmission?.({key});return false;}if(eligible())return true;return new Promise(resolve=>waiting.set(key,{current,eligible,committed:true,begun,resolve}));}
 async function reserve(key,current,eligible){if(attempted.has(key)){report('ACCOUNTING','DENIED_POLICY','ALREADY_SPENT');return false;}attempted.add(key);
  try{const a=await store.claim({key,now:now()});if(a==='COMMITTED'&&!current()){await store.noEmission?.({key});return false;}if(a==='COMMITTED'&&current()&&eligible())return true;if(!['COMMITTED','NO_DEBIT'].includes(a)){report('ACCOUNTING',a==='ALREADY_SPENT'?'DENIED_POLICY':'UNKNOWN',a==='ALREADY_SPENT'?a:'UNKNOWN_DENY');return false;}
   if(a==='NO_DEBIT')report('ACCOUNTING','WAIT_EXPECTED','NO_DEBIT');
   return await new Promise(resolve=>waiting.set(key,{current,eligible,committed:a==='COMMITTED',resolve}));
  }catch{report('ACCOUNTING','ERROR_UNEXPECTED','ACCOUNT_EXCEPTION');return false;}
 }
 async function wake(){for(const[key,w]of waiting){if(!w.current()){waiting.delete(key);if(w.committed){if(w.begun)await store.unknown(key);else await store.noEmission?.({key});}w.resolve(false);continue;}if(!w.eligible())continue;if(w.committed){waiting.delete(key);w.resolve(true);continue;}let a;try{a=await store.claim({key,now:now()});}catch{report('ACCOUNTING','ERROR_UNEXPECTED','ACCOUNT_EXCEPTION');a='UNKNOWN_DENY';}if(a!=='NO_DEBIT'){if(a!=='COMMITTED')report('ACCOUNTING',a==='ALREADY_SPENT'?'DENIED_POLICY':'UNKNOWN',a==='ALREADY_SPENT'?a:'UNKNOWN_DENY');}if(a!=='NO_DEBIT'){waiting.delete(key);if(a==='COMMITTED'&&!w.current())await store.noEmission?.({key});w.resolve(a==='COMMITTED'&&w.current());}}}
 function transport({epoch,current,eligible=()=>true,send}){if(monitors.has(epoch))throw Error('DUPLICATE_EPOCH_TRANSPORT');let serial=0;const measurements=new WeakMap();const guard=createBodyGuard(),monitor=createTransport({fetch:async(url,init)=>{
   report('READ_DISPATCH','PASS');
   const raw=await send(url,init);
   if(!(raw.status>=200&&raw.status<300)){report('RESPONSE_ACCEPT','DENIED_POLICY','HTTP_ERROR');if(!await cancelBody(raw)){report('RESPONSE_ACCEPT','UNKNOWN','ERROR_BODY_CANCELLATION_UNKNOWN');unsettledBodies.add(epoch);throw Object.assign(Error('ERROR_BODY_CANCELLATION_UNKNOWN'),{localBodySettled:false});}errorBodiesSettled.add(epoch);return {status:raw.status};}
   function remember(m){measurements.set(init,{bytes:m.bytes,contentLengthPresent:m.contentLengthPresent,contentLengthValue:m.contentLengthValue,code:m.code});}
   return {status:raw.status,async json(){try{const result=await readBoundedJSON(raw,responsePolicy,{signal:init.signal});remember(result);return result.payload;}catch(e){remember(e);
    const code=e.code;report('RESPONSE_ACCEPT',code==='RESPONSE_BODY_INVALID'||code==='BODY_PROTOCOL'||code==='BODY_STREAM_UNAVAILABLE'||code==='BODY_CHUNK_INVALID'?'ERROR_UNEXPECTED':'DENIED_POLICY',code);
    if(e.localBodySettled!==true)unsettledBodies.add(epoch);throw e;}}};
  }});monitors.set(epoch,monitor);return async(url,init)=>{
  if(!['/youtubei/v1/live_chat/get_live_chat?prettyPrint=false','/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false'].includes(url)||init?.method!=='POST'||init.credentials!=='omit'){report('BODY_GUARD','DENIED_POLICY','FIXED_READ_ONLY');throw Error('FIXED_READ_ONLY');}
  let body;
  if(requestPolicy===B2_POLICY){
   body=init.body;
   if(!body||typeof body!=='object'||Array.isArray(body)||
      Reflect.ownKeys(body).some(k=>!['context','continuation','currentPlayerState'].includes(k))){report('BODY_GUARD','DENIED_POLICY','BODY_INVALID');throw Error('BODY_INVALID');}
  }else if(requestPolicy===FIXTURE_POLICY){
   try{body=JSON.parse(init.body);}catch{report('BODY_GUARD','DENIED_POLICY','BODY_INVALID');throw Error('BODY_INVALID');}
  }else {report('BODY_GUARD','DENIED_POLICY','REQUEST_POLICY_UNQUALIFIED');throw Error('REQUEST_POLICY_UNQUALIFIED');}
  const replay=url.includes('_replay'), player=body?.currentPlayerState;
  if(requestPolicy===B2_POLICY&&Object.hasOwn(body,'currentPlayerState')&&
     (!replay||!player||typeof player!=='object'||Reflect.ownKeys(player).length!==1||!Object.hasOwn(player,'playerOffsetMs'))){report('BODY_GUARD','DENIED_POLICY','BODY_INVALID');throw Error('BODY_INVALID');}
  const mode=player?'REANCHOR':replay?'REPLAY':'LIVE';
  const encoded=guard.validateAndEncodeChatRequest({kind:mode,context:body?.context,continuation:body?.continuation,playerOffsetMs:player?.playerOffsetMs,policy:requestPolicy});
  if(!validResponsePolicy(responsePolicy)){report('BODY_GUARD','DENIED_POLICY','RESPONSE_POLICY_UNQUALIFIED');throw Error('RESPONSE_POLICY_UNQUALIFIED');}
  if(encoded.ok)report('BODY_GUARD','PASS');else report('BODY_GUARD','DENIED_POLICY',encoded.reason);
  const key=epoch+':READ:'+ ++serial;if(!encoded.ok||!await reserve(key,current,eligible)){report('READ_BEGIN','DENIED_POLICY','BEGIN_NOT_REACHED');denied++;throw Error('READ_DENIED_NO_REFUND');}
  if(!await hold(key,current,eligible,false)){report('READ_BEGIN','DENIED_POLICY','BEGIN_NOT_REACHED');denied++;throw Error('READ_DENIED_NO_REFUND');}
  if(store.beforeDispatch&&await store.beforeDispatch({key})!=='COMMITTED'){report('READ_BEGIN','UNKNOWN','BEGIN_RESULT_UNKNOWN');report('ACCOUNTING','UNKNOWN','DISPATCH_COMMIT_UNKNOWN');denied++;throw Error('DISPATCH_COMMIT_UNKNOWN');}
  if(store.beforeDispatch)report('READ_BEGIN','PASS','BEGIN_COMMITTED');
  if(!await hold(key,current,eligible,!!store.beforeDispatch)){if(store.beforeDispatch)report('READ_SETTLEMENT','UNKNOWN','POST_BEGIN_UNKNOWN');denied++;throw Error('READ_DENIED_AFTER_DISPATCH_MARK');}
  report('ACCOUNTING','PASS');
  dispatches++;let response;const dispatchInit={...init,body:encoded.encodedBody};
  let reported=false;function reportMeasurement(completed){if(reported)return;reported=true;const m=measurements.get(dispatchInit);measurements.delete(dispatchInit);if(typeof onMeasurement!=='function'||!m)return;
   // Private fixed scalars only; never forward the result/error/payload or operation identity.
   let outcome=m.code==='RESPONSE_BODY_LIMIT'?'LIMIT':m.code==='BODY_ABORTED'?'ABORT':m.code==='INVALID_UTF8'?'INVALID_UTF8':m.code==='INVALID_JSON'?'INVALID_JSON':m.code?'STREAM_ERROR':'EOF';
   if(outcome==='EOF'){let live=false;try{live=current()===true;}catch{}outcome=!live?'STALE':completed?'EOF':'UNKNOWN';}
   const receipt=Object.freeze({mode,decodedBytes:m.bytes,contentLengthPresent:m.contentLengthPresent===true,...(Number.isSafeInteger(m.contentLengthValue)&&m.contentLengthValue>=0?{contentLengthValue:m.contentLengthValue}:{}),outcome,localSettlement:completed?'LOCAL_SETTLED_REMOTE_UNKNOWN':'EMISSION_UNKNOWN'});
   try{const result=onMeasurement(receipt);if(result&&typeof result.then==='function')Promise.resolve(result).catch(()=>{});}catch{}
  }
  try{response=await monitor.send('A',url,dispatchInit);}catch(e){report('READ_DISPATCH','ERROR_UNEXPECTED','FETCH_FAILED');if(store.beforeDispatch)report('READ_SETTLEMENT','UNKNOWN','POST_BEGIN_UNKNOWN');try{await store.unknown(key);}catch{}throw e;}
  // Keep the global local-flight accounting through actual body parsing. Abort is not remote completion.
  let used=false;return Object.freeze({status:response.status,async json(){if(used)throw Error('BODY_ALREADY_CONSUMED');used=true;try{const payload=await response.json(),info=url.includes('_replay')?core.extractReplayContinuationInfo(payload):core.extractContinuationInfoFromResponse(payload);if(!info){report('RESPONSE_ACCEPT','DENIED_POLICY','RESPONSE_CONTINUATION_UNKNOWN');throw Error('RESPONSE_CONTINUATION_UNKNOWN');}const settled=await store.settle({key,now:now(),delay:body.currentPlayerState?0:info.timeoutMs});if(settled!==undefined&&settled!=='COMMITTED'){report('ACCOUNTING','UNKNOWN','SETTLEMENT_UNKNOWN');throw Error('SETTLEMENT_UNKNOWN');}reportMeasurement(true);return payload;}catch(e){if(store.beforeDispatch)report('READ_SETTLEMENT','UNKNOWN','POST_BEGIN_UNKNOWN');try{await store.unknown(key);}finally{reportMeasurement(false);}throw e;}}});
 };}
 return Object.freeze({transport,wake,canRetire(epoch){const m=monitors.get(epoch)?.status();return !!m&&(!m.active&&!m.unknown||errorBodiesSettled.has(epoch))&&!unsettledBodies.has(epoch)&&![...waiting.keys()].some(k=>k.startsWith(epoch+':READ:'));},status:()=>Object.freeze({dispatches,denied,waiting:waiting.size,attempted:attempted.size})});
}
module.exports={createAccounting,B2_POLICY};

},
"src/dev-d-body-guard.js":function(module,exports,require){
'use strict';
// PROPOSED DEV ONLY. These policy values confer no Product authority.
const { FIELDS, utf8Bytes } = require('./bootstrap-contract.js');
const core = require('./chat-read-core.js');
const FIXTURE_POLICY = Object.freeze({ label: 'SYNTHETIC_NOT_PRODUCT', ordinary: 256,
    visitorData: 512, continuation: 1024, body: 2048 });
const B2_POLICY = Object.freeze({ label: 'B2_TEMPORARY_ISOLATED', ordinary: 24576,
    visitorData: 24576, context: 24576, continuation: 32768, body: 221214, reanchorBody: 221271 });
const IMAGE_POLICY = Object.freeze({ label: 'SYNTHETIC_NOT_YOUTUBE',
    origins: Object.freeze(['https://images.fixture.invalid']) });
function record(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('SCHEMA');
    return v;
}
function values(v, allowed) {
    record(v); const out = {};
    for (const key of Reflect.ownKeys(v)) {
        const d = Object.getOwnPropertyDescriptor(v, key);
        if (typeof key !== 'string' || !allowed.includes(key) || !d || !Object.hasOwn(d, 'value')) throw Error('SCHEMA');
        out[key] = d.value;
    }
    return out;
}
function createBodyGuard({ serialize = JSON.stringify, bypassBodySize = false } = {}) {
    const stats = { serializations: 0 };
    function validateAndEncodeChatRequest({ kind, context, continuation, playerOffsetMs, policy }) {
        try {
            if (!['LIVE', 'REPLAY', 'REANCHOR'].includes(kind) || !policy || ![FIXTURE_POLICY.label, B2_POLICY.label].includes(policy.label)) throw Error('POLICY');
            for (const key of ['ordinary', 'visitorData', 'continuation', 'body'])
                if (!Number.isSafeInteger(policy[key]) || policy[key] < 1) throw Error('POLICY');
            if (policy.label === B2_POLICY.label &&
                ![policy.context, policy.reanchorBody].every(n => Number.isSafeInteger(n) && n > 0)) throw Error('POLICY');
            const ctx = values(context, ['client']);
            const client = values(ctx.client, FIELDS);
            if (!Object.keys(client).length) throw Error('CONTEXT');
            for (const [key, value] of Object.entries(client)) {
                if (typeof value === 'string') {
                    const n = utf8Bytes(value);
                    if (!value.length || n === null || n > policy[key === 'visitorData' ? 'visitorData' : 'ordinary'] ||
                        ['utcOffsetMinutes', 'screenDensityFloat', 'screenHeightPoints', 'screenPixelDensity', 'screenWidthPoints'].includes(key)) throw Error('SCALAR');
                } else {
                    const integer = ['clientName', 'utcOffsetMinutes', 'screenHeightPoints', 'screenWidthPoints'].includes(key);
                    const density = ['screenDensityFloat', 'screenPixelDensity'].includes(key);
                    if (typeof value !== 'number' || !(integer ? Number.isSafeInteger(value) : density && Number.isFinite(value)) ||
                        (!['clientName', 'utcOffsetMinutes'].includes(key) && value < 0)) throw Error('SCALAR');
                }
            }
            const tokenBytes = utf8Bytes(continuation);
            if (tokenBytes === null || !continuation.length || tokenBytes > policy.continuation) throw Error('CONTINUATION');
            if (playerOffsetMs !== undefined && kind !== 'REANCHOR') throw Error('OFFSET');
            if (kind === 'REANCHOR' && (!Number.isSafeInteger(playerOffsetMs) || playerOffsetMs < 0)) throw Error('OFFSET');
            const body = core.buildLiveChatReadRequest({ client }, continuation);
            if (kind === 'REANCHOR') body.currentPlayerState = { playerOffsetMs };
            let encodedBody;
            stats.serializations++;
            try { encodedBody = serialize(body); } catch { throw Error('SERIALIZATION'); }
            // Count Context from the one fixed-schema wire serialization.
            const prefix = '{"context":';
            const end = encodedBody?.indexOf(',"continuation":', prefix.length);
            if (!encodedBody?.startsWith(prefix) || !(end > prefix.length)) throw Error('SERIALIZATION');
            const contextBytes = utf8Bytes(encodedBody.slice(prefix.length, end));
            if (contextBytes === null || contextBytes > (policy.context ?? policy.ordinary)) throw Error('CONTEXT_SIZE');
            const n = utf8Bytes(encodedBody);
            const maxBody = (kind === 'REANCHOR' && policy.reanchorBody) ? policy.reanchorBody : policy.body;
            if (n === null || ((policy.label === B2_POLICY.label || !bypassBodySize) && n > maxBody)) throw Error('BODY_SIZE');
            return Object.freeze({ ok: true, encodedBody, utf8Bytes: n });
        } catch (e) { return Object.freeze({ ok: false, reason: e.message }); }
    }
    return { validateAndEncodeChatRequest, stats };
}
function approveImageURL(rawURL, reviewedPolicy = IMAGE_POLICY) {
    if (typeof rawURL !== 'string' || !rawURL || !reviewedPolicy || reviewedPolicy.label !== 'SYNTHETIC_NOT_YOUTUBE') return null;
    try {
        const url = new URL(rawURL);
        if (url.protocol !== 'https:' || url.username || url.password || !reviewedPolicy.origins.includes(url.origin)) return null;
        return url.href;
    } catch { return null; }
}
module.exports = { createBodyGuard, approveImageURL, FIXTURE_POLICY, B2_POLICY, IMAGE_POLICY };

},
"src/dev-d-client.js":function(module,exports,require){
﻿'use strict';
// Explicit isolated D startup only. Existing shell/Owner/Scope/Renderer are reused.
const authority=require('./dev-b-authority.js');
const {createAccounting,B2_POLICY}=require('./dev-d-accounting.js');
const {createReconciler,createNavigationReadiness}=require('./dev-d-reconcile.js');
const {exactManifest}=require('./production-manifest.js');
const responsePolicy=require('./dev-d-response-policy.js');
const {validResponsePolicy}=require("./response-body.js");
const installations=new WeakMap();
function startD({api,realm,startContent,createBridge,b2=false,measure=false,report=()=>{}}){
 report('CONTENT_START','STARTED');
 if(!validResponsePolicy(responsePolicy)||(b2&&(!B2_POLICY||responsePolicy.maxBytes!==1048576))){report('CONTENT_START','DENIED_POLICY','RESPONSE_POLICY_UNQUALIFIED');return null;}
 const document=realm.document;if(installations.has(document))return installations.get(document);
 const installationKey=Symbol.for('LiveFlow.DSecureV1.ISOLATED.installation');
 try{if(Object.getOwnPropertyDescriptor(realm,installationKey)||!exactManifest(api.runtime.getManifest())){report('CONTENT_START','DENIED_POLICY','MANIFEST_DENIED');return null;}Object.defineProperty(realm,installationKey,{value:document,configurable:false,writable:false});}catch{report('CONTENT_START','ERROR_UNEXPECTED','STARTUP_EXCEPTION');return null;}
 let stopped=false,queued=false,running=false,again=false,reconciler=null,channel=null,current=null,removeWake=null;
 const navigation=createNavigationReadiness(authority,realm);
 const records=new WeakMap(),listeners=[];let observer=null;
 let measurementReceipt=null;
 const onMeasurement=b2&&measure ? receipt=>{if(measurementReceipt===null)measurementReceipt=receipt;} : null;
 function wake(){if(stopped)return;if(running){again=true;return;}if(queued)return;queued=true;realm.queueMicrotask(()=>{queued=false;void advance();});}
 function dispose(){if(stopped)return;stopped=true;removeWake?.();observer?.disconnect();for(const remove of listeners)remove();current?.coordinator?.begin();}
 async function advance(){if(stopped||running)return;running=true;try{
  if(realm.document!==document){dispose();return;}
  if(!channel)channel=await authority.connectDataChannel(api,document,report);if(stopped||!channel){if(!stopped)report('PORT_CONNECT','UNKNOWN','CHANNEL_UNAVAILABLE');return;}
  if(!reconciler){removeWake=channel.onWake(wake);reconciler=createReconciler({authority,realm,dataChannel:channel,navigation,report,retirement:c=>records.get(c)?.coordinator,readSettled:c=>{const r=records.get(c);return !!r&&r.accounting.canRetire(r.key);}});}
  if(current){await current.accounting.wake();current.bridge?.synchronize();}
  const next=await reconciler.step();if(stopped||next.state!=='ADMITTED')return;
  const candidate=next.candidate,info=authority.inspect(candidate);if(!info)return;
  const diagnose=(stage,result,reason)=>report(stage,result,reason,next.d4Scope??candidate);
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
  diagnose('UI','STARTED','SHELL_START');
  startContent({createBridge(){const bridge=createBridge({api,realm,dev,successor:{candidate,localTicket,ack:null}});record.bridge=bridge;
    const observer=bridge.rendererObserver;return Object.freeze({...bridge,rendererObserver:Object.freeze({...observer,onTerminal(...a){try{return observer.onTerminal(...a);}finally{wake();}},onFault(...a){try{return observer.onFault(...a);}finally{wake();}}})});},devLife:Object.freeze({capture:s=>{record.shell=s;},navigation:wake,diagnose})});
  diagnose('UI','PASS','SHELL_RETURNED');
 }catch{
  report('CONTENT_START','ERROR_UNEXPECTED','ASSEMBLY_EXCEPTION',current?.candidate);
  /* Unknown assembly is denial, never Original fallback or a retry. */
  dispose();
 }finally{running=false;if(again&&!stopped){again=false;wake();}}}
 function listen(target,type,callback=wake){target.addEventListener(type,callback,true);listeners.push(()=>target.removeEventListener(type,callback,true));}
 for(const event of ['yt-navigate-start','yt-navigate-finish','yt-page-data-updated'])listen(realm,event,()=>{navigation.hint(event);wake();});
 listen(realm,'visibilitychange');
 for(const event of ['loadeddata','canplay','playing','pause','seeking','seeked','ratechange'])listen(document,event);
 realm.addEventListener('pagehide',dispose,{once:true});
 try{observer=new realm.MutationObserver(wake);observer.observe(document.documentElement||document,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});}catch{}
 report('CONTENT_START','PASS');
 const client=Object.freeze({wake,dispose,measurementReceipt:()=>measurementReceipt,localState:()=>Object.freeze({stopped,mounted:!!current?.coordinator})});installations.set(document,client);wake();return client;
}
module.exports=Object.freeze({startD});

},
"src/dev-d-reconcile.js":function(module,exports,require){
'use strict';
const core=require('./chat-read-core.js');
// DEV private orchestration only. Hints resample native top refs, never carry authority.
// Source: old respond/invalidate lifecycle; fixed Courier and actual new-domain issuer.
function createNavigationReadiness(authority, realm) {
    let current;
    function sample(target, hint) {
        if (target === undefined) return null;
        if (!current || current.target !== target) {
            current = {target, pending: !!current, pageDataUpdated: false, navigationFinished: false};
        }
        if (current.pending && target !== null) {
            if (hint === 'yt-page-data-updated') current.pageDataUpdated = true;
            if (hint === 'yt-navigate-finish') current.navigationFinished = true;
        }
        return current;
    }
    function hint(type) {
        const snapshot = {};
        authority.observe(realm, undefined, snapshot);
        sample(snapshot.target, type);
    }
    hint();
    return {sample, hint};
}
function createReconciler({authority,realm,dataChannel,retirement,readSettled,navigation,report=()=>{}}){
 const route=dataChannel?.route;if(!route||typeof dataChannel.request!=='function')throw Error('BROWSER_ROUTE_DENIED');
 let active=null,activeNavigation=null,pending=null,attempt=null, observedTarget, routeScope={};
 const attemptScopes=new WeakMap();
 let lastSnapshot;
 function observeWithSnapshot(){
  const snapshot={};lastSnapshot=snapshot;
  const observed=authority.observe(realm,route,snapshot);
  // Report after observation, so no console call can interleave the queries.
  if(snapshot.target!==observedTarget){observedTarget=snapshot.target;routeScope={};}
  const scope=active&&observed.value?.targetId===observedTarget&&authorityScope(active)||routeScope;
  const why=snapshot.watch==='ZERO'?'WATCH_NOT_MOUNTED':snapshot.player==='ZERO'?'PLAYER_NOT_MOUNTED':
   snapshot.readiness??observed.reason??'SOURCE_NOT_READY';
  report('SOURCE_READY',observed.state==='READY'?'PASS':
   observed.state==='WAIT'||snapshot.watch==='ZERO'||snapshot.player==='ZERO'?'WAIT_EXPECTED':'UNKNOWN',why,scope);
  if(snapshot.watch)report('WATCH_CANDIDATES',snapshot.watch==='ONE'?'PASS':'UNKNOWN',snapshot.watch,scope);
  if(snapshot.player)report('PLAYER_CANDIDATES',snapshot.player==='ONE'?'PASS':'UNKNOWN',snapshot.player,scope);
  return observed;
 }
 function authorityScope(candidate){return attemptScopes.get(candidate);}
 async function step(){
  const observed=observeWithSnapshot();
  const navigationState=navigation.sample(lastSnapshot.target);
  if(active&&activeNavigation===navigationState&&authority.current(active)){
   if(observed.state==='WAIT')report('GENERATION','WAIT_EXPECTED','WAIT',active);
   return {state:observed.state==='WAIT'?'WAIT':'ACTIVE',candidate:active};
  }
  let receipt=null,coordinator=null;
  if(active){coordinator=retirement(active);if(!coordinator){report('GENERATION','UNKNOWN','UNKNOWN_DENY',active);return {state:'UNKNOWN_DENY'};}coordinator.begin();receipt=coordinator.receipt();if(!receipt){report('GENERATION','WAIT_EXPECTED','WAIT_L1',active);return {state:'WAIT_L1'};}if(readSettled?.(active)!==true){report('GENERATION','WAIT_EXPECTED','WAIT_LOCAL_TRANSPORT',active);return {state:'WAIT_LOCAL_TRANSPORT'};}authority.retire(active);}
  if(observed.state!=='READY'){
   const status=observed.state==='WAIT'||observed.state==='NONWATCH'||observed.reason==='WATCH_NOT_UNIQUE'&&lastSnapshot.watch==='ZERO'||observed.reason==='PLAYER_NOT_UNIQUE'&&lastSnapshot.player==='ZERO'?'WAIT_EXPECTED':'UNKNOWN';
   report('D_DATA',status,'BEFORE_DATA_NOT_READY',routeScope);
   if(!active)report('UI',status,'SOURCE_NOT_ESTABLISHED',routeScope);
   report('GENERATION',observed.state==='UNKNOWN'?'UNKNOWN':'WAIT_EXPECTED',observed.reason??observed.state,active);
   return {state:observed.state};
  }
  // Both hints are scoped to an observed route. They make a single
  // DATA attempt eligible for verification without vouching for MAIN data.
  if (!navigationState || (navigationState.pending &&
      (!navigationState.navigationFinished || !core.canReevaluatePageLifecycle({
          navigationPending: navigationState.pending,
          pageDataUpdatedSeen: navigationState.pageDataUpdated,
          navigationFinished: navigationState.navigationFinished
      })))) return {state:'WAIT_SOURCE'};
  if(pending)return pending;
  const identity=observed.value;
  if(attempt&&['document','watch','video','targetId'].every(k=>attempt[k]===identity[k])){report('D_DATA','DENIED_POLICY','ATTEMPT_ALREADY_USED',attempt);report('GENERATION','DENIED_POLICY','ATTEMPT_SPENT_DENY',attempt);return {state:'ATTEMPT_SPENT_DENY'};}
  attempt=identity;
  report('SOURCE_ESTABLISH','STARTED','ATTEMPT_RESERVED',identity);
  pending=(async()=>{
   let operationId;try{const bytes=new Uint8Array(16);realm.crypto.getRandomValues(bytes);operationId=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}catch(error){report('D_DATA','ERROR_UNEXPECTED','DATA_PREPARE_FAILED',identity);throw error;}
   const result=await dataChannel.request(operationId,identity),latest=observeWithSnapshot();
   if(navigation.sample(lastSnapshot.target)!==navigationState||latest.state!=='READY'||!['document','watch','player','video','targetId'].every(k=>latest.value[k]===identity[k])){const fields={document:'DOCUMENT_CHANGED',watch:'WATCH_CHANGED',player:'PLAYER_CHANGED',video:'VIDEO_CHANGED',targetId:'TARGET_CHANGED'};const field=Object.keys(fields).find(k=>latest.value&&latest.value[k]!==identity[k]);report('SOURCE_ESTABLISH','DENIED_POLICY',fields[field]??'SOURCE_NO_LONGER_READY',identity);report('GENERATION','DENIED_POLICY','STALE_DENY',identity);return {state:'STALE_DENY'};}
   // Actual old-D lifecycle predicate, retained in current chat-read-core.
   const old=active&&authority.inspect(active);
   const established=core.canEstablishPageLifecycle({navigationPending:navigationState.pending,pageDataUpdated:navigationState.pageDataUpdated,
    navigationTargetMatched:result?.targetId===latest.value.targetId,pageTargetChanged:!old||old.targetId!==latest.value.targetId,
    bootstrapTargetMatched:result?.targetId===latest.value.targetId,pageStateUsable:!!result?.continuation&&!!result?.context&&result?.mode==='live'});
   if(!established.ok){report('SOURCE_ESTABLISH','DENIED_POLICY',!result||!result.continuation||!result.context?'DATA_UNUSABLE':result.mode!=='live'?'MODE_NOT_LIVE':result.targetId!==latest.value.targetId?'DATA_TARGET_MISMATCH':'SOURCE_ESTABLISHMENT_DENIED',identity);report('UI','WAIT_EXPECTED','SOURCE_NOT_ESTABLISHED',identity);report('GENERATION','DENIED_POLICY',result?.mode==='replay'?'MODE_NOT_LIVE':'SOURCE_ESTABLISHMENT_DENIED',identity);return {state:'SOURCE_ESTABLISHMENT_DENIED'};}
   const c=authority.admit({realm,route,result,operationId,previous:active,coordinator,receipt});
   if(!c){report('GENERATION','DENIED_POLICY','ADMISSION_DENIED',identity);return {state:'ADMISSION_DENIED'};}attemptScopes.set(c,identity);report('SOURCE_ESTABLISH','PASS','NONE',identity);report('GENERATION','PASS','NONE',identity);active=c;activeNavigation=navigationState;navigationState.pending=false;return {state:'ADMITTED',candidate:c,d4Scope:identity};
  })();try{return await pending;}finally{pending=null;}
 }
 return Object.freeze({step,route});
}
module.exports={createReconciler,createNavigationReadiness};

},
"src/dev-d-response-policy.js":function(module,exports,require){
module.exports=Object.freeze({"maxBytes":1048576,"basis":"B2_TEMPORARY_ISOLATED"});
},
"src/dev-full-l1.js":function(module,exports,require){
'use strict';
// DEV-private composition. Inputs must be captured from the actual Original
// factories before use. No page/message parser, issuer, transport, or timers.
function createFullL1({ owner, ownerPort, scopeView, scopeBinding, document, route,
 renderer, rendererEpoch, closeBridge, rendererState, queue }) {
 const initial=ownerPort?.readLifetime?.();
 if(!initial || !initial.owner || initial.document!==document || initial.binding!==scopeBinding ||
 scopeBinding.document!==document || renderer.ownsEpoch(rendererEpoch)!==true || !route ||
 typeof closeBridge!=='function' || typeof queue!=='function')return null;
 const identity=Object.freeze({owner:initial.owner,document,binding:initial.binding,rendererEpoch,
   route:Object.freeze({...route})});
 if(ownerPort.localReadActivities?.beginDevPresentation()!==true)return null;
 let state='OPEN',busy=false,receipt=null,localReceipt=null,reason='NONE',visualCleaned=false,presentationEnded=false;
 const issued=new WeakMap(), capturedLeases=new Map();
 function bindLease(lease){
   if(state!=='OPEN')return false;
   const a=scopeView.resolveProductLease(lease);
   if(!a || a.document!==document || !a.scope || !a.pendingOwner)return false;
   if(a.pendingOwner.document!==route.documentId || a.pendingOwner.target!==scopeBinding.targetId)return false;
   capturedLeases.set(lease,a);return true;
 }
 function fail(r){state='UNKNOWN_DENY';reason=r;return false;}
 function begin(){
   if(state==='CLOSED'||state==='EXITING')return true;
   if(state!=='OPEN'||busy)return false;
   state='EXITING';busy=true;
   try{closeBridge();
     // Cancel requests do not certify completion. Actual renderer finished
     // handlers must remove their original records before final visual disposal.
     for(const value of rendererState.activeDanmaku.values())value.animation?.cancel();
     return true;}
   catch{return fail('TEARDOWN_FAILED');}finally{busy=false;}
 }
 function inspect(){
   if(state==='CLOSED')return Object.freeze({state,reason,identity});
   if(state!=='EXITING'||busy)return Object.freeze({state,reason,identity});
   busy=true;
   try{
     const life=ownerPort.readLifetime();
     if(life.owner!==identity.owner||life.document!==document||life.binding!==identity.binding||!renderer.ownsEpoch(rendererEpoch)){
       fail('IDENTITY_UNKNOWN');return Object.freeze({state,reason,identity});}
     if(life.phase!=='TERMINAL'||!life.terminalFinalized||life.inFlight||life.delivering||life.readTimerPending||
       life.deadlinePending||life.bootstrapPending||life.pendingDelivery||life.terminalizing)return Object.freeze({state,reason:'OWNER_PENDING',identity});
     const read=owner.localReadExit.status();
     if(read.state==='FAULTED'){fail('READ_ACCOUNTING_UNKNOWN');return Object.freeze({state,reason,identity});}
     const native=renderer.observationStatus();
     if([...rendererState.activeDanmaku.values()].some(v=>v.productAttempt?.cleanupThrew||v.productAttempt?.native==='UNKNOWN')){
       fail('NATIVE_OR_CLEANUP_UNKNOWN');return Object.freeze({state,reason,identity});}
     if(native.state!=='OBSERVING'){fail('RENDERER_UNKNOWN');return Object.freeze({state,reason,identity});}
     if(native.unresolved||rendererState.activeDanmaku.size||renderer.isProofDelivering())return Object.freeze({state,reason:'NATIVE_SETTLEMENT_PENDING',identity});
     if(!visualCleaned){renderer.cleanupOverlay();visualCleaned=true;}
     const scope=scopeView.status(),items=queue();
     const zero=!capturedLeases.size&&scopeView.devSealNeverIssued?.(identity,life,read);
     const zeroProof=zero&&scopeView.devRecognizeZero(zero);
     const neverIssued=zeroProof?.identity===identity&&zeroProof.kind==='NEVER_ISSUED_TERMINAL';
     if(life.pendingFault||scope.collectorFault||scope.discardedIncomplete!==0||!Array.isArray(items)||(!capturedLeases.size&&!neverIssued)){fail('SCOPE_BINDING_UNKNOWN');return Object.freeze({state,reason,identity});}
     if(items.length || (!neverIssued&&(scope.incomplete || !scope.scopes.length)) || scope.scopes.some(s=>!s.terminal||s.state!=='CLOSED'||s.accounting!=='PRIVATE_COMPLETE'||!['VERIFIED','EMPTY_VERIFIED'].includes(s.pendingProof)))
       return Object.freeze({state,reason:'SCOPE_PENDING',identity});
     for(const [lease,a]of capturedLeases)if(scopeView.resolveProductLease(lease)!==null ||
       owner.isProductPresentationCurrent(lease)!==false || a.document!==document){fail('COMMIT_RIGHTS_REMAIN');return Object.freeze({state,reason,identity});}
     if(!presentationEnded){if(ownerPort.localReadActivities.endDevPresentation()!==true){fail('PRESENTATION_ROOT_UNKNOWN');return Object.freeze({state,reason,identity});}presentationEnded=true;}
     if(!localReceipt){localReceipt=owner.localReadExit.takeReceipt();if(!localReceipt)return Object.freeze({state,reason:'READ_PENDING',identity});
       if(!owner.localReadExit.consumeReceipt(localReceipt)){fail('READ_RECEIPT_UNKNOWN');return Object.freeze({state,reason,identity});}}
     const rs=renderer.observationStatus();
     if(rs.state!=='OBSERVING'){fail('RENDERER_UNKNOWN');return Object.freeze({state,reason,identity});}
     if(rs.unresolved!==0||renderer.isProofDelivering()||rendererState.activeDanmaku.size||rendererState.overlayRoot||
       rendererState.overlaySurface||rendererState.phase3Runtime||rendererState.laneStates.length)
       return Object.freeze({state,reason:'RENDERER_PENDING',identity});
     const tail=owner.localReadExit.status();
     if(tail.state!=='RECEIPT_CONSUMED'||tail.executing||Object.values(tail.counts).some(n=>n!==0)){
       fail('CALLBACK_ACCOUNTING_UNKNOWN');return Object.freeze({state,reason,identity});}
     receipt=Object.freeze({});issued.set(receipt,Object.freeze({identity,kind:'DEV_FULL_LOCAL_L1',localReadSettled:true,
       scopeRetired:true,rendererCleaned:true,commitRightsRevoked:true,remotePhysicalCompletion:'NOT_PROVEN'}));
     state='CLOSED';reason='COMPLETE';return Object.freeze({state,reason,identity});
   }catch{fail('INSPECTION_UNKNOWN');return Object.freeze({state,reason,identity});}finally{busy=false;}
 }
 return Object.freeze({bindLease,begin,inspect,receipt(){inspect();return state==='CLOSED'?receipt:null;},
   recognize:r=>issued.get(r)||null,identity});
}
module.exports=Object.freeze({createFullL1});

},
"src/diagnostic-scope-core.js":function(module,exports,require){
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.LiveFlowDiagnosticScopeCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';
    // Diagnostic transport only. Never gates a read, launch or lifecycle transition.
    function createScopes(lifecycle, value, apply, { maximumBuffered = 64, maximumArchives = 8,
        closureValid = () => true, closureReady = () => true } = {}) {
        let epoch = 0, discardedIncomplete = 0;
        const scopes = new Map();
        const make = (generation, data) => ({ epoch, lifecycle: generation, value: data,
            sequence: 0, terminal: false, waiting: false, fault: false, buffer: new Map() });
        scopes.set(epoch, make(lifecycle, value));
        function complete(s) { return s.terminal && !s.waiting && !s.fault && s.buffer.size === 0; }
        function reconcile() {
            for (const s of scopes.values()) if (s.waiting && closureReady(s.value)) {
                s.waiting = false;
                if (!closureValid(s.value)) s.fault = true;
            }
        }
        function open(generation, data) {
            epoch += 1;
            scopes.set(epoch, make(generation, data));
            while (scopes.size > maximumArchives + 1) {
                const [id, old] = scopes.entries().next().value;
                if (!complete(old)) discardedIncomplete += 1;
                scopes.delete(id);
            }
            return epoch;
        }
        function receive(message) {
            const s = scopes.get(message.diagnosticScopeEpoch);
            const seq = message.diagnosticSequence;
            if (!s || message.pageLifecycleGeneration !== s.lifecycle ||
                !Number.isSafeInteger(seq) || seq < 1) return false;
            if (seq <= s.sequence || s.buffer.has(seq)) return false;
            if (s.terminal) {
                // A CLOSED terminal archive is immutable; report late transport faults outside it.
                if (complete(s)) discardedIncomplete += 1;
                else s.fault = true;
                return false;
            }
            if (s.buffer.size >= maximumBuffered || seq > s.sequence + maximumBuffered) {
                s.fault = true; return false;
            }
            s.buffer.set(seq, message);
            let applied = false;
            while (s.buffer.has(s.sequence + 1) && !s.terminal) {
                const next = s.buffer.get(s.sequence + 1);
                s.buffer.delete(++s.sequence);
                apply(s.value, next);
                if (next.diagnosticIncomplete === true) s.fault = true;
                if (next.diagnosticTerminal === true) {
                    s.terminal = true;
                    s.waiting = !closureReady(s.value);
                    if (!s.waiting && !closureValid(s.value)) s.fault = true;
                }
                applied = true;
            }
            if (s.terminal && s.buffer.size) s.fault = true;
            return applied && s.epoch === epoch;
        }
        function status() {
            return { epoch, discardedIncomplete,
                incomplete: discardedIncomplete > 0 || [...scopes.values()].some(s =>
                    s.fault || s.waiting || !closureReady(s.value) || s.buffer.size > 0 || s.sequence === 0 || (s.epoch !== epoch && !complete(s))),
                scopes: [...scopes.values()].map(s => ({ epoch: s.epoch, lifecycle: s.lifecycle,
                    sequence: s.sequence, buffered: s.buffer.size,
                    state: s.fault || s.waiting || !closureReady(s.value) || s.buffer.size || s.sequence === 0 || (s.epoch !== epoch && !complete(s)) ? 'INCOMPLETE' :
                        s.terminal ? 'CLOSED' : 'OPEN', value: s.value })) };
        }
        return Object.freeze({ open, receive, reconcile, status, currentEpoch: () => epoch,
            currentLifecycle: () => scopes.get(epoch).lifecycle });
    }
    return Object.freeze({ createScopes });
});

},
"src/epoch-exit-controller.js":function(module,exports,require){
'use strict';

// Extension-private local READ accounting. Never an acquisition authority.
function createEpochExitController({ source, document }) {
    if (!source || typeof source !== 'object' || !document || typeof document !== 'object') return null;
    const kinds = Object.freeze(['READ_ROOT', 'BODY_PARSE', 'AUDIT_FINALIZER', 'SOURCE_CALLBACK', 'DEFERRED_DRAIN']);
    const live = new Map(), running = new Set(), issued = new WeakSet(), receipts = new WeakMap();
    const counts = Object.fromEntries(kinds.map(kind => [kind, 0]));
    let state = 'OPEN', depth = 0, sealed = false;
    let completionListener=null;
    function progress(){try{if(completionListener&&state!=='OPEN')queueMicrotask(()=>{try{completionListener?.();}catch{}});}catch{}}
    function fault() { state = 'FAULTED'; return false; }
    function settle() {
        if (state === 'EXITING' && live.size === 0 && depth === 0) state = 'QUIESCENT';
    }
    function begin(kind, parent = null) {
        if (state === 'FAULTED' || !Object.hasOwn(counts, kind)) { fault(); return null; }
        // Only an outstanding original producer can own completion work after seal.
        if (state !== 'OPEN' && (state !== 'EXITING' || !live.has(parent) || kind === 'READ_ROOT')) return null;
        if (!Number.isSafeInteger(counts[kind] + 1) || !Number.isSafeInteger(live.size + 1)) { fault(); return null; }
        const token = Object.freeze({}); issued.add(token); live.set(token, kind); counts[kind]++;
        return token;
    }
    function complete(token, expectedKind) {
        const kind = live.get(token);
        if (!kind || kind !== expectedKind || !issued.has(token) || running.has(token) || counts[kind] < 1) return fault();
        live.delete(token); counts[kind]--; settle(); progress(); return state !== 'FAULTED';
    }
    const producers = Object.freeze(Object.fromEntries(kinds.map(kind => [kind, Object.freeze({
        begin: parent => begin(kind, parent), complete: token => complete(token, kind)
    })])));
    function seal() {
        sealed = true;
        if (state !== 'OPEN') return false;
        state = 'SEALING';
        // No callback, cancellation or external operation in this transition.
        state = 'EXITING'; settle(); return true;
    }
    const consumer = Object.freeze({
        subscribeCompletion(f){if(completionListener||typeof f!=='function')return false;completionListener=f;return true;},
        status: () => Object.freeze({ kind: 'LOCAL_READ_EXIT_ONLY', state, counts: Object.freeze({ ...counts }), executing: depth }),
        takeReceipt() {
            settle();
            if (state !== 'QUIESCENT' || live.size || depth) return null;
            const receipt = Object.freeze({});
            receipts.set(receipt, { source, document, consumed: false }); state = 'RECEIPT_READY';
            return receipt;
        },
        consumeReceipt(receipt) {
            const value = receipts.get(receipt);
            if (state !== 'RECEIPT_READY' || !value || value.consumed || value.source !== source || value.document !== document) return false;
            value.consumed = true; state = 'RECEIPT_CONSUMED'; return true;
        }
    });
    return Object.freeze({ producers, consumer, seal, fault,
        // Accounting faults prohibit receipts, never silently suppress Product READs.
        open: () => !sealed,
        run(token, operation) {
            if (typeof operation !== 'function') { fault(); return; }
            if (token === null) { fault(); return operation(); }
            if (!live.has(token) || running.has(token)) { fault(); return; }
            const kind = live.get(token);
            if (!Number.isSafeInteger(depth + 1)) { fault(); return; }
            depth++; running.add(token);
            try {
                const returned = operation();
                // No then getter is read or callback awaited. Unknown async work
                // poisons exit proof while preserving the original return value.
                if (returned !== null && ['object', 'function'].includes(typeof returned)) fault();
                return returned;
            }
            finally { depth--; running.delete(token); complete(token, kind); }
        }
    });
}
module.exports = Object.freeze({ createEpochExitController });

},
"src/geometry-adapter.js":function(module,exports,require){
(function (global) {
    const GEOMETRY_STATES = Object.freeze({
        KNOWN_EMPTY: 'KNOWN_EMPTY',
        KNOWN_PRESENT: 'KNOWN_PRESENT',
        UNKNOWN: 'UNKNOWN'
    });
    const DIRTY_SIGNALS = Object.freeze({
        MUTATION: 'MUTATION',
        RESIZE: 'RESIZE',
        FULLSCREEN: 'FULLSCREEN',
        VIDEO_GEOMETRY: 'VIDEO_GEOMETRY',
        FONT_METRICS: 'FONT_METRICS'
    });

    function validRect(rect) {
        return rect && ['x', 'y', 'width', 'height'].every((key) => Number.isFinite(rect[key])) &&
            rect.width > 0 && rect.height > 0;
    }

    function intersectRect(left, right) {
        if (!validRect(left) || !validRect(right)) return null;
        const x = Math.max(left.x, right.x);
        const y = Math.max(left.y, right.y);
        const edgeX = Math.min(left.x + left.width, right.x + right.width);
        const edgeY = Math.min(left.y + left.height, right.y + right.height);
        if (edgeX <= x || edgeY <= y) return null;
        return { x, y, width: edgeX - x, height: edgeY - y };
    }

    function applyMargin(rect, videoRect, margin) {
        if (!validRect(rect) || !validRect(videoRect) || !Number.isFinite(margin) || margin < 0) return null;
        return intersectRect({
            x: rect.x - margin,
            y: rect.y - margin,
            width: rect.width + margin * 2,
            height: rect.height + margin * 2
        }, videoRect);
    }

    function sortRegions(regions) {
        return regions.slice().sort((a, b) => a.x - b.x || a.y - b.y || a.width - b.width || a.height - b.height);
    }

    function computeSubtitleGeometry({ candidates, videoRect, safetyMargin, transitioning = false, capabilityAvailable = true } = {}) {
        if (transitioning || !capabilityAvailable || !validRect(videoRect) || !Array.isArray(candidates) ||
            !Number.isFinite(safetyMargin) || safetyMargin < 0) {
            return Object.freeze({ state: GEOMETRY_STATES.UNKNOWN, exclusionRegions: Object.freeze([]), capabilityAvailable: capabilityAvailable === true });
        }
        const regions = [];
        for (const candidate of candidates) {
            if (!candidate || candidate.visible !== true) continue;
            if (!candidate.rect || !['x', 'y', 'width', 'height'].every((key) => Number.isFinite(candidate.rect[key]))) {
                return Object.freeze({ state: GEOMETRY_STATES.UNKNOWN, exclusionRegions: Object.freeze([]), capabilityAvailable: true });
            }
            if (candidate.rect.width <= 0 || candidate.rect.height <= 0) continue;
            const intersection = intersectRect(candidate.rect, videoRect);
            if (!intersection) continue;
            const expanded = applyMargin(intersection, videoRect, safetyMargin);
            if (expanded) regions.push(Object.freeze(expanded));
        }
        const normalized = Object.freeze(sortRegions(regions));
        return Object.freeze({
            state: normalized.length ? GEOMETRY_STATES.KNOWN_PRESENT : GEOMETRY_STATES.KNOWN_EMPTY,
            exclusionRegions: normalized,
            capabilityAvailable: true
        });
    }

    function normalizeCandidateGeometry({ renderedRect, videoRect, actualVelocity, footprint } = {}) {
        if (!validRect(renderedRect) || !validRect(videoRect) || !Number.isFinite(actualVelocity) || actualVelocity <= 0 ||
            !footprint || typeof footprint !== 'object') {
            return Object.freeze({ state: GEOMETRY_STATES.UNKNOWN, safe: false, rectangle: null, footprint: footprint || null });
        }
        const rectangle = intersectRect(renderedRect, videoRect);
        if (!rectangle) return Object.freeze({ state: GEOMETRY_STATES.UNKNOWN, safe: false, rectangle: null, footprint });
        if (renderedRect.y < videoRect.y || renderedRect.y + renderedRect.height > videoRect.y + videoRect.height) {
            return Object.freeze({ state: GEOMETRY_STATES.KNOWN_PRESENT, safe: false, rectangle: null, footprint });
        }
        return Object.freeze({
            state: GEOMETRY_STATES.KNOWN_PRESENT,
            safe: true,
            rectangle: Object.freeze({ ...renderedRect, velocity: actualVelocity }),
            footprint
        });
    }

    function generateDensityLaneCandidates({ videoRect, renderedWidth, renderedHeight, actualVelocity, footprint,
        lineHeight, laneGap, densityPolicy, laneBandFractions, interleavedAnchorStride, exclusionRegions,
        special = false } = {}) {
        const densityLevels = ['NORMAL', 'COMPACT', 'DENSE', 'MAX_READABLE'];
        const bandClasses = ['UPPER', 'UPPER_TO_MID', 'BROAD', 'FULL_SAFE'];
        if (!validRect(videoRect) || ![renderedWidth, renderedHeight, actualVelocity, lineHeight, laneGap].every(Number.isFinite) ||
            renderedWidth <= 0 || renderedHeight <= 0 || actualVelocity <= 0 || lineHeight <= 0 || laneGap < 0 ||
            !footprint || !densityPolicy || !densityLevels.includes(densityPolicy.density) ||
            !bandClasses.includes(densityPolicy.laneBandClass) || !laneBandFractions || !interleavedAnchorStride ||
            !bandClasses.every((name) => Number.isFinite(laneBandFractions[name]) && laneBandFractions[name] > 0 && laneBandFractions[name] <= 1) ||
            !densityLevels.every((name) => Number.isInteger(interleavedAnchorStride[name]) && interleavedAnchorStride[name] >= 0) ||
            !Array.isArray(exclusionRegions) || !exclusionRegions.every(validRect)) return null;

        const lanePitch = lineHeight + laneGap;
        const laneCount = Math.floor(videoRect.height / lanePitch);
        if (laneCount <= 0) return Object.freeze({ candidates: Object.freeze([]), baseCandidates: Object.freeze([]),
            interleavedCandidates: Object.freeze([]), expansionCandidates: Object.freeze([]), excludedCount: 0 });
        const densityIndex = densityLevels.indexOf(densityPolicy.density);
        const bandCount = Math.min(laneCount, Math.max(1, Math.ceil(laneCount * laneBandFractions[densityPolicy.laneBandClass])));
        const nextBandCount = densityIndex > 0 && densityIndex < densityLevels.length - 1
            ? Math.min(laneCount, Math.max(1, Math.ceil(laneCount * laneBandFractions[bandClasses[densityIndex + 1]])))
            : bandCount;
        let excludedCount = 0;

        function candidateAt(lane) {
            const normalized = normalizeCandidateGeometry({
                renderedRect: {
                    x: videoRect.x + videoRect.width - renderedWidth,
                    y: videoRect.y + lane * lanePitch,
                    width: renderedWidth,
                    height: renderedHeight
                },
                videoRect,
                actualVelocity,
                footprint
            });
            if (!normalized.safe) return null;
            const clearanceRectangle = { x: videoRect.x, y: normalized.rectangle.y, width: videoRect.width, height: renderedHeight };
            const outsideExclusions = exclusionRegions.every((region) => !(clearanceRectangle.x < region.x + region.width &&
                region.x < clearanceRectangle.x + clearanceRectangle.width &&
                normalized.rectangle.y < region.y + region.height && region.y < normalized.rectangle.y + normalized.rectangle.height));
            if (!outsideExclusions) {
                excludedCount += 1;
                return null;
            }
            const rectangle = Object.freeze({ ...normalized.rectangle, x: videoRect.x + videoRect.width,
                width: renderedWidth, exitX: videoRect.x, surfaceRight: videoRect.x + videoRect.width,
                semanticClass: special ? 'SPECIAL' : 'NORMAL' });
            return Object.freeze({ rectangle, clearanceRectangle: Object.freeze(clearanceRectangle), lane, anchorIndex: Math.round(lane * 2), laneSpan: 1,
                interleaved: lane % 1 !== 0 });
        }

        const baseCandidates = [];
        for (let lane = 0; lane < bandCount; lane += 1) {
            const candidate = candidateAt(lane);
            if (candidate) baseCandidates.push(candidate);
        }
        const expansionCandidates = [];
        for (let lane = bandCount; lane < nextBandCount; lane += 1) {
            const candidate = candidateAt(lane);
            if (candidate) expansionCandidates.push(candidate);
        }
        const interleavedCandidates = [];
        const stride = special ? 0 : interleavedAnchorStride[densityPolicy.density];
        if (stride > 0) {
            for (let lane = 0; lane + 1 < bandCount; lane += stride) {
                const candidate = candidateAt(lane + 0.5);
                if (candidate) interleavedCandidates.push(candidate);
            }
        }
        return Object.freeze({
            candidates: Object.freeze([...baseCandidates, ...interleavedCandidates, ...expansionCandidates]),
            baseCandidates: Object.freeze(baseCandidates),
            interleavedCandidates: Object.freeze(interleavedCandidates),
            expansionCandidates: Object.freeze(expansionCandidates),
            excludedCount
        });
    }

    function equivalentGeometry(left, right, epsilon) {
        if (!left || !right || left.state !== right.state || left.capabilityAvailable !== right.capabilityAvailable) return false;
        if (left.exclusionRegions.length !== right.exclusionRegions.length) return false;
        for (let index = 0; index < left.exclusionRegions.length; index += 1) {
            const a = left.exclusionRegions[index];
            const b = right.exclusionRegions[index];
            if (['x', 'y', 'width', 'height'].some((key) => Math.abs(a[key] - b[key]) > epsilon)) return false;
        }
        return true;
    }

    function normalizeGeometryState(next) {
        const capabilityAvailable = next?.capabilityAvailable === true;
        const regions = Array.isArray(next?.exclusionRegions) ? sortRegions(next.exclusionRegions) : [];
        const structurallyValid = Object.values(GEOMETRY_STATES).includes(next?.state) &&
            regions.every(validRect) &&
            (next.state !== GEOMETRY_STATES.KNOWN_EMPTY || regions.length === 0) &&
            (next.state !== GEOMETRY_STATES.KNOWN_PRESENT || regions.length > 0) &&
            (next.state !== GEOMETRY_STATES.UNKNOWN || regions.length === 0);
        if (!structurallyValid) {
            return Object.freeze({ state: GEOMETRY_STATES.UNKNOWN, exclusionRegions: Object.freeze([]), capabilityAvailable });
        }
        return Object.freeze({ state: next.state, exclusionRegions: Object.freeze(regions), capabilityAvailable });
    }

    function createGeometryAuthority({ epsilon } = {}) {
        if (!Number.isFinite(epsilon) || epsilon < 0) return null;
        let revision = 0;
        let geometry = Object.freeze({ state: GEOMETRY_STATES.UNKNOWN, exclusionRegions: Object.freeze([]), capabilityAvailable: true });
        function update(next) {
            const normalized = normalizeGeometryState(next);
            if (equivalentGeometry(geometry, normalized, epsilon)) return false;
            geometry = normalized;
            revision += 1;
            return true;
        }
        return Object.freeze({
            update,
            advanceRevision() {
                revision += 1;
                return revision;
            },
            snapshot: () => Object.freeze({ revision, geometry }),
            revision: () => revision
        });
    }

    function createSubtitleGeometryAdapter({ authority, readGeometry } = {}) {
        if (!authority || typeof authority.update !== 'function' || typeof authority.snapshot !== 'function' || typeof readGeometry !== 'function') return null;
        let dirty = true;
        let lastDirtySignal = null;
        let forceRevision = false;
        function markDirty(signal) {
            if (!Object.values(DIRTY_SIGNALS).includes(signal)) return false;
            dirty = true;
            lastDirtySignal = signal;
            if (signal === DIRTY_SIGNALS.FONT_METRICS) forceRevision = true;
            return true;
        }
        function refresh() {
            if (!dirty) return Object.freeze({ refreshed: false, changed: false, ...authority.snapshot() });
            const next = readGeometry();
            let changed = authority.update(next);
            if (forceRevision && !changed && typeof authority.advanceRevision === 'function') {
                authority.advanceRevision();
                changed = true;
            }
            forceRevision = false;
            dirty = false;
            return Object.freeze({ refreshed: true, changed, ...authority.snapshot() });
        }
        return Object.freeze({
            markDirty,
            refresh,
            status: () => Object.freeze({ dirty, lastDirtySignal, ...authority.snapshot(), globalStopRequired: false })
        });
    }

    const api = {
        GEOMETRY_STATES,
        DIRTY_SIGNALS,
        intersectRect,
        computeSubtitleGeometry,
        normalizeCandidateGeometry,
        generateDensityLaneCandidates,
        createGeometryAuthority,
        createSubtitleGeometryAdapter
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    global.LiveFlowGeometryAdapter = api;
})(typeof window !== 'undefined' ? window : globalThis);

},
"src/native-facts.js":function(module,exports,require){
'use strict';

(function () {
const nativeAdapters = new WeakMap();
const nativeSamples = new WeakMap();
// Construct only in the extension's ISOLATED realm. Never pass page constructors.
// Capture native prototype operations once; observed elements' own expandos and
// getters are never consulted. No runtime work occurs on module import.
function captureNativeAccess(realm) {
    const get = (type, key) => {
        const descriptor = Object.getOwnPropertyDescriptor(realm[type].prototype, key);
        if (!descriptor || typeof descriptor.get !== 'function') throw new TypeError('NATIVE_ACCESS_UNAVAILABLE');
        return receiver => Reflect.apply(descriptor.get, receiver, []);
    };
    const method = (type, key) => {
        const descriptor = Object.getOwnPropertyDescriptor(realm[type].prototype, key);
        if (!descriptor || typeof descriptor.value !== 'function') throw new TypeError('NATIVE_ACCESS_UNAVAILABLE');
        return (receiver, ...args) => Reflect.apply(descriptor.value, receiver, args);
    };
    const query = method('Element', 'querySelectorAll');
    const queryDocument = method('Document', 'querySelectorAll');
    const length = get('NodeList', 'length'), item = method('NodeList', 'item');
    const contains = method('DOMTokenList', 'contains'), classList = get('Element', 'classList');
    return Object.freeze({
        url: get('Document', 'URL'), hidden: get('Document', 'hidden'),
        visibility: get('Document', 'visibilityState'), ownerDocument: get('Node', 'ownerDocument'),
        connected: get('Node', 'isConnected'), contains: method('Node', 'contains'),
        closest: method('Element', 'closest'), child: get('HTMLIFrameElement', 'contentDocument'),
        queryDocument, query, length, item,
        hasClass: (element, name) => contains(classList(element), name),
        readyState: get('HTMLMediaElement', 'readyState'), ended: get('HTMLMediaElement', 'ended'),
        seeking: get('HTMLMediaElement', 'seeking'), paused: get('HTMLMediaElement', 'paused'),
        position: get('HTMLMediaElement', 'currentTime'), rate: get('HTMLMediaElement', 'playbackRate')
    });
}

// All dependencies and results are extension-private. readDocument/readRoute
// originate in the private browser-routed owner, never a message payload.
// This adapter observes facts; it has no Authority, executor or event listener.
function createNativeFactsAdapter({ document, route, targetId, mode, native,
    readDocument, readRoute, classifyChatFramePath, discoverMode = false }) {
    const validRoute = r => {
        let documentId;
        return r && Number.isSafeInteger(r.tabId) && r.tabId >= 0 && r.frameId === 0 &&
            typeof r.documentId === 'string' && (documentId = r.documentId,
                /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(documentId) ||
                (typeof documentId === 'string' && /^[0-9A-Fa-f]{32}$/.test(documentId) && !/^0{32}$/.test(documentId)));
    };
    if (!document || !validRoute(route) || typeof targetId !== 'string' || !targetId ||
        (!['live', 'replay'].includes(mode) && !(discoverMode === true && mode === null)) || !native || typeof readDocument !== 'function' ||
        typeof readRoute !== 'function' || typeof classifyChatFramePath !== 'function') return null;
    const originalRoute = Object.freeze({ tabId: route.tabId, frameId: 0, documentId: route.documentId });
    let held = null, terminal = null, observing = false, heldMode = null;
    const names = ['document', 'targetId', 'mode', 'watch', 'player', 'video', 'frame', 'childDocument',
        'visible', 'readyState', 'ended', 'ready', 'adActive', 'seeking', 'paused', 'position', 'rate'];
    const known = (value, basis) => Object.freeze({ state: 'KNOWN', value, basis });
    function denied(reason, fatal = false) {
        if (fatal && !terminal) terminal = reason;
        const facts = Object.fromEntries(names.map(k => [k, Object.freeze({ state: 'UNKNOWN', reason: terminal || reason })]));
        return Object.freeze({ outcome: terminal ? 'TERMINAL' : 'UNKNOWN', reason: terminal || reason, facts: Object.freeze(facts) });
    }
    function fail(reason, fatal = false) { throw { nativeFactsFailure: true, reason, fatal }; }
    function routeCurrent() {
        const r = readRoute();
        return readDocument() === document && validRoute(r) &&
            r.tabId === originalRoute.tabId && r.frameId === 0 && r.documentId === originalRoute.documentId;
    }
    function list(receiver, selector, top = false) {
        const nodes = top ? native.queryDocument(receiver, selector) : native.query(receiver, selector);
        const count = native.length(nodes);
        if (!Number.isSafeInteger(count) || count < 0) fail('INVALID_COLLECTION');
        return { count, at: i => native.item(nodes, i) };
    }
    function unique(receiver, selector, top, reason, max = 1) {
        const nodes = list(receiver, selector, top);
        if (nodes.count === 0) fail(reason + '_MISSING');
        if (nodes.count > max || nodes.count !== 1) fail(reason + '_AMBIGUOUS');
        return nodes.at(0);
    }
    function owned(element, parent) {
        return element && native.connected(element) === true && native.ownerDocument(element) === document &&
            native.contains(parent, element) === true;
    }
    function topURL() {
        const raw = native.url(document);
        if (typeof raw !== 'string') fail('DOCUMENT_URL_UNKNOWN');
        const url = new URL(raw);
        if (url.protocol !== 'https:' || !['www.youtube.com', 'youtube.com'].includes(url.hostname) ||
            url.port || url.username || url.password) fail('DOCUMENT_URL_UNKNOWN');
        let target;
        if (url.pathname === '/watch') {
            const values = url.searchParams.getAll('v');
            if (values.length !== 1 || !values[0]) fail('TARGET_UNKNOWN');
            target = values[0];
        } else {
            const match = /^\/live\/([^/]+)$/.exec(url.pathname);
            if (!match) fail('TARGET_UNKNOWN');
            target = decodeURIComponent(match[1]);
        }
        if (target !== targetId) fail('TARGET_CHANGED', true);
        return { url, raw };
    }
    function selection(top) {
        if (held && (!owned(held.watch, document) || !owned(held.player, held.watch) ||
            !owned(held.video, held.player) || !owned(held.frame, held.watch))) fail('OWNER_BINDING_LOST', true);
        const watch = unique(document, 'ytd-watch-flexy', true, 'WATCH');
        const player = unique(watch, '#movie_player, .html5-video-player', false, 'PLAYER');
        const video = unique(player, 'video.html5-main-video, video', false, 'VIDEO');
        const frame = unique(watch, 'ytd-live-chat-frame iframe', false, 'FRAME', 8);
        if (!owned(watch, document) || !owned(player, watch) || !owned(video, player) || !owned(frame, watch) ||
            native.closest(video, 'ytd-miniplayer, #miniplayer') !== null || native.hasClass(player, 'ytp-player-minimized')) fail('OWNERSHIP_UNKNOWN');
        if (held && ['watch', 'player', 'video', 'frame'].some(k => ({ watch, player, video, frame })[k] !== held[k])) fail('OWNER_REPLACED', true);
        const child = native.child(frame);
        if (!child) fail('CHILD_INACCESSIBLE');
        if (held && child !== held.child) fail('CHILD_REPLACED', true);
        const raw = native.url(child);
        if (typeof raw !== 'string') fail('CHILD_URL_UNKNOWN');
        const url = new URL(raw);
        if (url.protocol !== 'https:' || url.origin !== top.url.origin || url.username || url.password) fail('CHILD_ORIGIN_UNKNOWN');
        const role = classifyChatFramePath(url.pathname);
        if (!['LIVE_CHAT', 'REPLAY_CHAT'].includes(role)) fail('MODE_UNKNOWN');
        const values = url.searchParams.getAll('v');
        const structuralReplay = values.length === 0 && role === 'REPLAY_CHAT';
        const structuralLive = values.length === 0 && role === 'LIVE_CHAT';
        if (!structuralReplay && !structuralLive && (values.length !== 1 || !values[0] || values[0] !== targetId)) fail('CHILD_TARGET_UNKNOWN');
        const observedMode = role === 'LIVE_CHAT' ? 'live' : 'replay';
        if ((mode !== null && observedMode !== mode) || (heldMode !== null && observedMode !== heldMode)) fail('MODE_CHANGED', true);
        return { watch, player, video, frame, child, raw, observedMode, structuralReplay, structuralLive };
    }
    function readFacts() {
        if (terminal) return denied(terminal);
        if (observing) return denied('REENTRANT_OBSERVATION', true);
        observing = true;
        try {
            if (!routeCurrent()) fail('DOCUMENT_CHANGED', true);
            const top = topURL(), s = selection(top), v = s.video;
            const hidden = native.hidden(document), visibility = native.visibility(document);
            const readyState = native.readyState(v), ended = native.ended(v), seeking = native.seeking(v);
            const paused = native.paused(v), position = native.position(v), rate = native.rate(v);
            const adShowing = native.hasClass(s.player, 'ad-showing');
            const adInterrupting = native.hasClass(s.player, 'ad-interrupting');
            if (typeof hidden !== 'boolean' || !['visible', 'hidden'].includes(visibility) || hidden !== (visibility === 'hidden') ||
                !Number.isInteger(readyState) || readyState < 0 || readyState > 4 ||
                ![ended, seeking, paused, adShowing, adInterrupting].every(x => typeof x === 'boolean') ||
                !Number.isFinite(position) || position < 0 || !Number.isFinite(rate) || rate <= 0) fail('MEDIA_UNKNOWN');
            if (!routeCurrent()) fail('DOCUMENT_CHANGED', true);
            const endTop = topURL(), end = selection(endTop);
            if (top.raw !== endTop.raw || s.raw !== end.raw ||
                s.structuralReplay !== end.structuralReplay ||
                s.structuralLive !== end.structuralLive ||
                ['watch', 'player', 'video', 'frame', 'child'].some(k => s[k] !== end[k])) fail('OBSERVATION_CHANGED', true);
            if (terminal) return denied(terminal);
            if (!held) held = Object.freeze({ watch: s.watch, player: s.player, video: v, frame: s.frame, child: s.child });
            if (heldMode === null) heldMode = s.observedMode;
            const facts = {
                document: known(document, 'BROWSER_DOCUMENT'), targetId: known(targetId, 'TOP_DOCUMENT_URL'),
                mode: known(s.observedMode, 'CHILD_DOCUMENT_PATH'), watch: known(s.watch, 'OWNED_DOM'),
                player: known(s.player, 'OWNED_DOM'), video: known(v, 'OWNED_DOM'), frame: known(s.frame, 'OWNED_DOM'),
                childDocument: known(s.child, 'NATIVE_CONTENT_DOCUMENT'), visible: known(!hidden, 'NATIVE_VISIBILITY'),
                readyState: known(readyState, 'NATIVE_MEDIA'), ended: known(ended, 'NATIVE_MEDIA'),
                ready: known(readyState >= 2 && !ended && !seeking, 'MEDIA_READINESS'),
                adActive: known(adShowing || adInterrupting, 'PLAYER_CLASS_INDICATOR'),
                seeking: known(seeking, 'NATIVE_MEDIA'), paused: known(paused, 'NATIVE_MEDIA'),
                position: known(position, 'NATIVE_MEDIA'), rate: known(rate, 'NATIVE_MEDIA')
            };
            const wait = hidden || readyState < 2 || ended || seeking || adShowing || adInterrupting;
            const sample = Object.freeze({
                outcome: s.structuralLive ? 'LIVE_ZERO_V_STRUCTURAL_UNVERIFIED' :
                    s.structuralReplay ? 'STRUCTURALLY_ASSOCIATED_TARGET_UNVERIFIED' : wait ? 'WAIT' : 'KNOWN',
                reason: wait ? 'MEDIA_NOT_ELIGIBLE' : 'NONE', facts: Object.freeze(facts),
                parentTargetEvidence: Object.freeze({ state: 'KNOWN', basis: 'ORIGINAL_TOP_ROUTE_MATCH' }),
                childAssociationEvidence: Object.freeze({ state: s.structuralLive ? 'LIVE_ZERO_V_STRUCTURAL_UNVERIFIED' :
                    s.structuralReplay ? 'Z_STRUCTURAL_UNVERIFIED' : 'V_MATCH',
                    childTargetIdentity: s.structuralReplay || s.structuralLive ? 'UNVERIFIED' : 'URL_V_MATCH' }),
                readiness: wait ? 'WAIT' : 'READY'
            });
            nativeSamples.set(sample, adapter);
            return sample;
        } catch (error) {
            return denied(error && error.nativeFactsFailure === true ? error.reason : 'NATIVE_ACCESS_FAILED',
                error && error.nativeFactsFailure === true && error.fatal === true);
        } finally { observing = false; }
    }
    const adapter = Object.freeze({ readFacts });
    nativeAdapters.set(adapter, { document, route: originalRoute }); return adapter;
}

if (typeof module !== 'undefined' && module.exports) module.exports = Object.freeze({ captureNativeAccess, createNativeFactsAdapter,
    inspectNativeAdmission(adapter, sample, policy, livePolicy = 'STRICT_V') {
        if (!sample || nativeSamples.get(sample) !== adapter || sample.parentTargetEvidence?.state !== 'KNOWN') return null;
        const association = sample.childAssociationEvidence?.state;
        if (association !== 'V_MATCH' && !(association === 'Z_STRUCTURAL_UNVERIFIED' &&
            policy === 'ACCEPTED_Z' && sample.facts.mode?.value === 'replay' &&
            sample.outcome === 'STRUCTURALLY_ASSOCIATED_TARGET_UNVERIFIED') &&
            !(association === 'LIVE_ZERO_V_STRUCTURAL_UNVERIFIED' && livePolicy === 'ACCEPTED_LIVE_ZERO_V' &&
                sample.facts.mode?.value === 'live' && sample.outcome === 'LIVE_ZERO_V_STRUCTURAL_UNVERIFIED')) return null;
        return Object.freeze({ parentTargetEvidence: sample.parentTargetEvidence,
            childAssociationEvidence: sample.childAssociationEvidence, readiness: sample.readiness });
    },
    recognizeNativeFactsAdapter(adapter, document, route) {
        const original = nativeAdapters.get(adapter);
        return Boolean(original && original.document === document && route &&
            ['tabId','frameId','documentId'].every(key => original.route[key] === route[key]));
    } });
})();

},
"src/normal-overlap-policy.js":function(module,exports,require){
(function (global) {
    const foundations = typeof module !== 'undefined' && module.exports ? require('./scheduler-foundations.js') : global.LiveFlowSchedulerFoundations;
    const C = Object.freeze({ maximumVerticalFraction: .5, maximumHorizontalFraction: .35,
        maximumPairAreaFraction: .18, maximumDuration: 1.4, maximumCatchUpRatio: 1,
        minimumVisibleFraction: .65, minimumClippedVisibleFraction: .5, maximumNeighbours: 2 });
    const valid = r => r && ['x', 'y', 'width', 'height', 'velocity', 'exitX', 'surfaceRight'].every(k => Number.isFinite(r[k])) &&
        r.width > 0 && r.height > 0 && r.velocity > 0 && r.surfaceRight > r.exitX &&
        (r.occlusionEpisodes === undefined || (Array.isArray(r.occlusionEpisodes) && r.occlusionEpisodes.every(i =>
            Array.isArray(i) && i.length === 2 && i.every(Number.isFinite) && i[1] >= i[0])));
    const vertical = (a, b) => Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
    const exit = r => Math.max(0, (r.x + r.width - r.exitX) / r.velocity);
    const left = (r, t) => r.x - r.velocity * t;
    const visibleWidth = (r, t) => Math.max(0, Math.min(r.surfaceRight, left(r, t) + r.width) - Math.max(r.exitX, left(r, t)));
    const intersection = (a, b, t, clipped = false) => Math.max(0,
        Math.min(left(a, t) + a.width, left(b, t) + b.width, clipped ? a.surfaceRight : Infinity) -
        Math.max(left(a, t), left(b, t), clipped ? a.exitX : -Infinity));

    function pair(a, b) {
        const horizon = Math.min(exit(a), exit(b));
        const delta = a.x - b.x, closing = a.velocity - b.velocity;
        let start = 0, end = horizon;
        if (closing === 0) { if (delta >= b.width || delta <= -a.width) end = 0; }
        else {
            const times = [(delta - b.width) / closing, (delta + a.width) / closing];
            start = Math.max(0, Math.min(...times)); end = Math.min(horizon, Math.max(...times));
        }
        const edges = [0, horizon, start, end];
        if (closing !== 0) edges.push(delta / closing, (delta + a.width - b.width) / closing);
        for (const r of [a, b]) for (const x of [r.exitX, r.surfaceRight]) {
            edges.push((r.x - x) / r.velocity, (r.x + r.width - x) / r.velocity);
        }
        const times = [...new Set(edges.filter(t => t >= 0 && t <= horizon))].sort((a, b) => a - b);
        const maximumDepth = Math.max(0, ...times.map(t => intersection(a, b, t)));
        const visibleStart = Math.max(start, 0, (a.x - a.surfaceRight) / a.velocity, (b.x - b.surfaceRight) / b.velocity);
        return { times, horizon, start: visibleStart, end, maximumDepth, duration: Math.max(0, end - visibleStart) };
    }

    function mergeIntervals(intervals) {
        const merged = [];
        for (const interval of intervals.sort((a, b) => a[0] - b[0])) {
            const last = merged[merged.length - 1];
            if (last && interval[0] <= last[1]) last[1] = Math.max(last[1], interval[1]);
            else merged.push([...interval]);
        }
        return merged;
    }

    function episodeIntervals(subject, neighbours, at) {
        return mergeIntervals([...(subject.occlusionEpisodes || []).filter(i => i[1] >= at).map(i => [...i]),
            ...neighbours.filter(r => vertical(subject, r) > 0).map(r => pair(subject, r))
                .filter(p => p.end > p.start).map(p => [at + p.start, at + p.end])]);
    }

    function recordEpisodes(candidate, active, at) {
        const objects = [candidate, ...active];
        return objects.map(subject => subject.semanticClass === 'NORMAL'
            ? Object.freeze(episodeIntervals(subject, objects.filter(r => r !== subject), at).map(i => Object.freeze(i)))
            : Object.freeze([]));
    }

    function aggregate(subject, neighbours, policy, at) {
        const related = neighbours.filter(r => vertical(subject, r) > 0).map(r => ({ r, p: pair(subject, r) }));
        if (!subject.occlusionHistoryKnown && related.some(({ r }) => intersection(subject, r, 0, true) > 0)) return 'OVERLAP_HISTORY_UNKNOWN';
        const intervals = episodeIntervals(subject, neighbours, at);
        let start = null, end = null;
        for (const interval of intervals) {
            if (start === null || interval[0] > end) { start = interval[0]; end = interval[1]; }
            else end = Math.max(end, interval[1]);
            if (end - start > policy.maximumDuration) return 'AGGREGATE_OVERLAP_DURATION';
        }
        const times = [...new Set([0, exit(subject), ...related.flatMap(({ p }) => p.times)])].filter(t => t <= exit(subject)).sort((a, b) => a - b);
        function values(t) {
            return { width: visibleWidth(subject, t), area: related.reduce((sum, { r }) =>
                sum + intersection(subject, r, t, true) * vertical(subject, r), 0) };
        }
        for (let i = 1; i < times.length; i++) {
            const lo = times[i - 1], hi = times[i], mid = (lo + hi) / 2;
            const v = values(mid);
            if (v.width <= 0) continue; // entry has its own future intervals; exit has none
            const count = related.filter(({ r }) => intersection(subject, r, mid, true) > 0).length;
            if (count > policy.maximumNeighbours) return 'OVERLAP_CONCURRENCY';
            const full = v.width >= subject.width;
            const floor = full ? policy.minimumVisibleFraction : policy.minimumClippedVisibleFraction;
            for (const t of [lo, mid, hi]) {
                const value = values(t);
                // Both numerator and denominator are affine on this segment; at a zero-width edge,
                // their one-sided ratio equals the interior ratio. This is not a sampled trajectory proof.
                const fraction = value.width > 0 ? value.area / (value.width * subject.height) : v.area / (v.width * subject.height);
                if (1 - fraction < floor - 1e-10) return 'AGGREGATE_VISIBILITY';
                if (value.width >= subject.width && 1 - fraction < policy.minimumVisibleFraction - 1e-10) return 'AGGREGATE_VISIBILITY';
            }
        }
        return null;
    }

    function prove(candidate, active, allowance, policy = C, relax = true) {
        const strict = () => foundations.proveBoundedCollisionSafe(candidate, active, allowance);
        if (!policy) return strict();
        const canRelax = relax && candidate?.semanticClass === 'NORMAL';
        if (!canRelax) { const result = strict(); if (!result.safe) return result; }
        if (!Object.values(policy).every(Number.isFinite) || !Object.keys(C).every(k => Number.isFinite(policy[k])) ||
            !Number.isInteger(policy.maximumNeighbours) || policy.maximumNeighbours < 1 || policy.maximumDuration < 0 || policy.maximumCatchUpRatio < 0 ||
            ['maximumVerticalFraction', 'maximumHorizontalFraction', 'maximumPairAreaFraction', 'minimumVisibleFraction', 'minimumClippedVisibleFraction'].some(k => policy[k] < 0 || policy[k] > 1)) {
            return Object.freeze({ safe: false, reason: 'INVALID_OVERLAP_POLICY' });
        }
        if (!valid(candidate) || !Array.isArray(active) || active.some(r => !valid(r) || r.exitX !== candidate.exitX || r.surfaceRight !== candidate.surfaceRight)) {
            return Object.freeze({ safe: false, reason: 'INVALID_OVERLAP_GEOMETRY' });
        }
        const affected = [];
        const at = Number.isFinite(candidate.snapshotAt) ? candidate.snapshotAt : 0;
        for (const a of active) {
            const v = vertical(candidate, a);
            if (!v) continue;
            const p = pair(candidate, a);
            const shallow = canRelax && a.semanticClass === 'NORMAL' && v / candidate.height <= policy.maximumVerticalFraction && v / a.height <= policy.maximumVerticalFraction;
            if (!shallow) {
                const result = foundations.proveBoundedCollisionSafe(candidate, [a], allowance);
                if (!result.safe) return result;
            } else {
                if (p.maximumDepth / candidate.width > policy.maximumHorizontalFraction || p.maximumDepth / a.width > policy.maximumHorizontalFraction ||
                    p.maximumDepth * v / (candidate.width * candidate.height) > policy.maximumPairAreaFraction ||
                    p.maximumDepth * v / (a.width * a.height) > policy.maximumPairAreaFraction) return Object.freeze({ safe: false, reason: 'NORMAL_OVERLAP_DEPTH' });
                if (p.duration > policy.maximumDuration) return Object.freeze({ safe: false, reason: 'NORMAL_OVERLAP_DURATION' });
                if (Math.max(0, candidate.velocity - a.velocity) * p.horizon / candidate.width > policy.maximumCatchUpRatio) return Object.freeze({ safe: false, reason: 'NORMAL_CATCH_UP' });
            }
            if (p.duration > 0 && a.semanticClass === 'NORMAL') affected.push(a);
        }
        const objects = [candidate, ...active];
        for (const subject of [...(candidate.semanticClass === 'NORMAL' ? [candidate] : []), ...affected]) {
            const reason = aggregate(subject, objects.filter(r => r !== subject), policy, at);
            if (reason) return Object.freeze({ safe: false, reason });
        }
        return Object.freeze({ safe: true, reason: 'SAFE' });
    }
    function historyKnown(subject, neighbours) {
        return subject.occlusionHistoryKnown === true || !neighbours.some(r => vertical(subject, r) > 0 && intersection(subject, r, 0, true) > 0);
    }
    const api = Object.freeze({ C, prove, recordEpisodes, historyKnown });
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    global.LiveFlowNormalOverlapPolicy = api;
})(typeof window !== 'undefined' ? window : globalThis);

},
"src/occurrence-provenance.js":function(module,exports,require){
'use strict';

// Dormant private metadata only. None of these handles grants Product authority.
function createOccurrenceProvenance({ owner, document, binding, observe, observeTransition }) {
    const origins = new Set(), records = new Map(), batches = new WeakMap(), batchClaims = new WeakMap();
    const acceptedOrigins = new WeakMap();
    const originEntries = new WeakMap(), temporalProofs = new WeakMap();
    const acceptedTickets = new WeakSet();
    const transitionProofs = new WeakMap();
    let notifyingTransition = false;
    let transitionCount = 0, temporalCount = 0;
    let retirement = null, notifyingTemporal = false, faultVersion = 0, acceptanceStarted = false;
    const faults = new Set();
    const faultCodes = new Set(['REGISTRY_OVERFLOW', 'COUNTER_OVERFLOW', 'INVALID_DISCARD', 'MISSING_ORIGIN',
        'RECEIVER_THROWN', 'TEMPORAL_INCOMPLETE', 'INVALID_ASSOCIATION', 'REENTRANT_DELIVERY',
        'REENTRANT_OBSERVATION', 'ORIGIN_INCOMPLETE', 'ASSOCIATION_UNKNOWN', 'COMPOSITION_FAILED',
        'TEMPORAL_OBSERVER_MISSING', 'ADMISSION_METADATA_UNKNOWN', 'ADMISSION_OBSERVER_UNAVAILABLE',
        'DUPLICATE_DISPOSITION', 'INCOMPLETE_DISPOSITION', 'INTERRUPTED_BATCH', 'INVALID_OR_REUSED_BATCH',
        'INVALID_ORIGIN', 'INVALID_REGISTRATION', 'MISSING_RECEIVER', 'PROCESSING_THROWN', 'PARSER_AUDIT_INCOMPLETE',
        'PARSER_AUDIT_RECEIVER_THROWN',
        'REENTRANT_PROCESSING', 'REGISTRATION_UNKNOWN', 'STALE_BATCH']);
    for (const code of ['LATE_INSTALL', 'REENTRANT', 'SOURCE_UNKNOWN', 'FORGED_PROOF', 'UNFINALIZED_PROOF',
        'REUSED_PROOF', 'AUDIT_UNKNOWN', 'ASSOCIATION_UNKNOWN', 'DUPLICATE', 'CONTENT_UNKNOWN', 'ITEM_UNKNOWN',
        'ITEM_GAP', 'ATTEMPT_UNKNOWN', 'RENDERER_UNKNOWN', 'NATIVE_UNKNOWN', 'TEMPORAL_UNKNOWN',
        'METADATA_FAILED', 'COUNTER_OVERFLOW', 'MISSING_RECEIVER', 'REUSED_ORIGIN', 'ASYNC_RECEIVER']) faultCodes.add('RETIREMENT_' + code);
    const dispositions = { DEDUPLICATED: 0, FILTERED: 0, CAPACITY_DROPPED: 0, TEMPORAL_REPLACED: 0, OWNER_TERMINAL: 0 };
    let exhausted = false, delivering = false;
    function fault(reason) {
        faults.add(faultCodes.has(reason) ? reason : 'UNKNOWN_FAULT');
        if (faultVersion < Number.MAX_SAFE_INTEGER) faultVersion++; else faults.add('COUNTER_OVERFLOW');
    }
    function overflow() { exhausted = true; fault('REGISTRY_OVERFLOW'); }
    function accept(ticket, authorityBinding, messages) {
        acceptanceStarted = true;
        if (exhausted) return null;
        if (retirement && (!ticket || typeof ticket !== 'object' || acceptedTickets.has(ticket))) { fault('RETIREMENT_REUSED_ORIGIN'); return null; }
        if (origins.size >= 64 || messages.length > 1024 - records.size) { overflow(); return null; }
        if (retirement) acceptedTickets.add(ticket);
        const origin = Object.freeze({ owner, document, binding, authorityBinding, ticket,
            response: Object.freeze({}) });
        const entry = { origin, remaining: messages.length, outputCount: messages.length, audit: false, blocked: false };
        origins.add(entry);
        originEntries.set(origin, entry);
        acceptedOrigins.set(ticket, origin);
        return messages.map((message, position) => {
            const occurrence = Object.freeze({});
            records.set(occurrence, { origin, message, position, association: null, residence: 'ACCEPTED', entry, handle: occurrence });
            return occurrence;
        });
    }
    function lookup(occurrence) {
        const r = records.get(occurrence);
        return r ? Object.freeze({ origin: r.origin, message: r.message, position: r.position,
            association: r.association || 'KNOWN_UNASSIGNED', residence: r.residence }) : null;
    }
    function transition(changes, version) {
        if (typeof observeTransition !== 'function') return;
        const proof = Object.freeze({});
        const event = Object.freeze({ owner, document, binding, changes: Object.freeze(changes) });
        const receipt = { kind: 'TEMPORAL_TRANSITION', state: 'PENDING', event };
        if (transitionCount < Number.MAX_SAFE_INTEGER) transitionCount++; else fault('COUNTER_OVERFLOW');
        transitionProofs.set(proof, receipt);
        if (notifyingTransition) { fault('REENTRANT_OBSERVATION'); receipt.state = 'UNKNOWN'; return; }
        notifyingTransition = true;
        try {
            const value = observeTransition(event, proof);
            if (value !== null && ['object', 'function'].includes(typeof value)) { receipt.state = 'UNKNOWN'; fault('TEMPORAL_INCOMPLETE'); }
        } catch (_) { receipt.state = 'FAILED'; fault('RECEIVER_THROWN'); }
        finally {
            notifyingTransition = false;
            if (receipt.state === 'PENDING') receipt.state = version === faultVersion && !faults.size ? 'FINAL_DELIVERED' : 'UNKNOWN';
        }
    }
    function discard(occurrences, reason, inSelection = false) {
        if (!occurrences) { fault('MISSING_ORIGIN'); return; }
        for (const handle of occurrences) {
            const r = records.get(handle);
            if (!r || r.association) { fault('INVALID_DISCARD'); continue; }
            if (!Object.hasOwn(dispositions, reason)) { fault('INVALID_DISCARD'); continue; }
            if (retirement && r.temporalProof) { fault('RETIREMENT_DUPLICATE'); continue; }
            const previous = r.residence, version = faultVersion;
            r.residence = reason;
            if (dispositions[reason] === Number.MAX_SAFE_INTEGER) fault('COUNTER_OVERFLOW');
            else dispositions[reason]++;
            if (!retirement) {
                records.delete(handle);
                if (--r.entry.remaining === 0) origins.delete(r.entry);
                try { observe?.(Object.freeze({ occurrence: handle, origin: r.origin, position: r.position, disposition: reason })); }
                catch (_) { fault('RECEIVER_THROWN'); }
            } else {
                const event = Object.freeze({ occurrence: handle, origin: r.origin, position: r.position, disposition: reason });
                const proof = Object.freeze({}), receipt = { kind: 'TEMPORAL', state: 'PENDING', event };
                if (temporalCount < Number.MAX_SAFE_INTEGER) temporalCount++; else fault('COUNTER_OVERFLOW');
                temporalProofs.set(proof, receipt); r.temporalProof = proof;
                const version = faultVersion; notifyingTemporal = true;
                try {
                    if (typeof observe !== 'function') fault('RETIREMENT_MISSING_RECEIVER');
                    else {
                        const returned = observe(event, proof);
                        if (returned !== null && ['object', 'function'].includes(typeof returned)) fault('RETIREMENT_ASYNC_RECEIVER');
                    }
                } catch (_) { receipt.state = 'FAILED'; r.blocked = true; fault('RECEIVER_THROWN'); }
                finally {
                    notifyingTemporal = false;
                    if (receipt.state === 'PENDING') receipt.state = version === faultVersion ? 'FINAL_DELIVERED' : 'UNKNOWN';
                }
            }
            if (!inSelection && typeof observeTransition === 'function') transition([Object.freeze({
                occurrence: handle, origin: r.origin, sourceSlot: null, from: previous, to: reason, reason: 'DISPOSAL'
            })], version);
        }
    }
    function temporal(occurrences, trace) {
        if (notifyingTransition) fault('REENTRANT_OBSERVATION');
        if (!occurrences || trace.state !== 'COMPLETE' || trace.slots.length !== occurrences.length ||
            new Set(occurrences).size !== occurrences.length ||
            Array.from({ length: occurrences.length }, (_, i) => !Object.hasOwn(trace.slots, i)).some(Boolean)) {
            fault('TEMPORAL_INCOMPLETE'); return null;
        }
        const changes = typeof observeTransition === 'function' ? [] : null, version = faultVersion;
        trace.slots.forEach((outcome, index) => {
            const r = records.get(occurrences[index]);
            if (!r) { fault('MISSING_ORIGIN'); return; }
            if (changes) changes.push(Object.freeze({ occurrence: occurrences[index], origin: r.origin, sourceSlot: index,
                from: r.residence, to: outcome, reason: trace.reasons?.[index] || 'UNKNOWN' }));
            if (['DEDUPLICATED', 'FILTERED', 'CAPACITY_DROPPED'].includes(outcome)) discard([occurrences[index]], outcome, true);
            else r.residence = outcome;
        });
        if (changes) transition(changes, version);
        return { due: trace.due.map(i => occurrences[i]), pending: trace.pending.map(i => occurrences[i]) };
    }
    function liveHandoff(occurrences) {
        if (typeof observeTransition !== 'function') return;
        if (!occurrences) { fault('MISSING_ORIGIN'); return; }
        const version = faultVersion, changes = [];
        for (let index = 0; index < occurrences.length; index++) {
            const r = records.get(occurrences[index]);
            if (!r || r.residence !== 'ACCEPTED') { fault('TEMPORAL_INCOMPLETE'); continue; }
            changes.push(Object.freeze({ occurrence: occurrences[index], origin: r.origin, sourceSlot: index,
                from: r.residence, to: 'DUE', reason: 'LIVE_HANDOFF' }));
            r.residence = 'DUE';
        }
        transition(changes, version);
    }
    function associate(messages, occurrences, lease, resolveLease) {
        if (exhausted) return null;
        let association;
        try { association = resolveLease?.(lease); } catch (_) { /* Unknown remains unknown. */ }
        if (!association || association.document !== document || !occurrences || messages.length !== occurrences.length ||
            new Set(occurrences).size !== occurrences.length) { fault('INVALID_ASSOCIATION'); return null; }
        for (let i = 0; i < occurrences.length; i++) {
            const r = records.get(occurrences[i]);
            if (!r || r.message !== messages[i] || r.association || r.temporalProof) { fault('INVALID_ASSOCIATION'); return null; }
        }
        for (const handle of occurrences) records.get(handle).association = association;
        const handle = Object.freeze({});
        const identity = Object.freeze({ document, targetId: binding.targetId, lifecycle: binding.lifecycle,
            revision: binding.revision, scope: association.scope, pendingOwner: association.pendingOwner,
            messages: Object.freeze(messages.slice()), occurrences: Object.freeze(occurrences.slice()), lease });
        batches.set(handle, identity); batchClaims.set(identity, false); return handle;
    }
    function enableRetirement() {
        if (retirement || acceptanceStarted || origins.size || records.size || delivering) { fault('RETIREMENT_LATE_INSTALL'); return null; }
        const sources = new Map(), consumed = new WeakSet(), items = new WeakMap(), attempts = new WeakMap();
        let busy = false, retiredOccurrences = 0, retiredOrigins = 0;
        const terminalContent = new Set(['EXACT_ID_DUPLICATE', 'DISPLAY_SUPPRESSED', 'MEDIA_SUPPRESSED',
            'LIVE_RESUME_SUPPRESSED', 'VISIBILITY_FILTERED', 'ADMISSION_REJECTED']);
        function blocked() {
            if (busy || delivering || notifyingTemporal || notifyingTransition) { fault('RETIREMENT_REENTRANT'); return true; }
            try {
                if ([...sources.values()].some(source => source.isDelivering())) { fault('RETIREMENT_REENTRANT'); return true; }
            } catch (_) { fault('RETIREMENT_SOURCE_UNKNOWN'); return true; }
            return false;
        }
        function state(r) {
            return r.obligations || (r.obligations = { content: null, temporalTerminal: false, item: null, sequence: 0, removed: false,
                attempt: null, selected: null, confirmed: false, commit: null, commitProof: null, native: false,
                noRender: false, rejected: false, done: false });
        }
        function fail(r, reason) { if (r) r.blocked = true; fault(reason); return false; }
        function releaseOrigin(entry) {
            if (entry.remaining !== 0 || !entry.audit || entry.blocked || !origins.has(entry)) return false;
            if (retiredOrigins === Number.MAX_SAFE_INTEGER) return fail(null, 'RETIREMENT_COUNTER_OVERFLOW');
            origins.delete(entry); originEntries.delete(entry.origin); acceptedOrigins.delete(entry.origin.ticket); retiredOrigins++;
            return true;
        }
        function reconcile(o) {
            if (o.attempt && o.noRender && o.rejected && !o.commit) {
                attempts.delete(o.attempt); o.attempt = null; o.noRender = false; o.rejected = false;
            }
            o.done = Boolean(o.temporalTerminal || o.content === 'TERMINAL' || (o.content === 'ADMITTED' && o.removed &&
                (!o.attempt || (o.confirmed && o.commit && o.native))));
        }
        function consume(kind, proof) {
            if (blocked()) return false;
            let receipt;
            try {
                receipt = kind === 'temporal' ? temporalProofs.get(proof) : sources.get(kind)?.recognize(proof);
            } catch (_) { return fail(null, 'RETIREMENT_SOURCE_UNKNOWN'); }
            if (!receipt) return fail(null, 'RETIREMENT_FORGED_PROOF');
            if (receipt.state !== 'FINAL_DELIVERED') return fail(null, 'RETIREMENT_UNFINALIZED_PROOF');
            if (consumed.has(proof)) return fail(null, 'RETIREMENT_REUSED_PROOF');
            busy = true;
            let subject = null;
            try {
                let r, o;
                if (kind === 'audit' && receipt.kind === 'AUDIT') {
                    const e = receipt.event, entry = originEntries.get(e.acceptedOrigin);
                    if (!entry || e.ticket !== entry.origin.ticket || e.owner !== owner || e.document !== document ||
                        e.binding !== entry.origin.binding || e.authorityBinding !== entry.origin.authorityBinding ||
                        e.outcome !== 'ACCEPTED' || e.coverage !== 'COMPLETE' || e.parser?.state !== 'COMPLETE' ||
                        e.parser.normalizedOutputs !== entry.outputCount || e.occurrences?.length !== entry.outputCount || entry.audit)
                        return fail(null, 'RETIREMENT_AUDIT_UNKNOWN');
                    for (let i = 0; i < e.occurrences.length; i++) {
                        const original = records.get(e.occurrences[i]);
                        if (!original || original.entry !== entry || original.position !== i) return fail(null, 'RETIREMENT_AUDIT_UNKNOWN');
                    }
                    entry.audit = true; consumed.add(proof); releaseOrigin(entry); return true;
                }
                if (kind === 'content' && receipt.kind === 'CONTENT') {
                    const e = receipt.event, identity = receipt.identity;
                    r = records.get(e.occurrence);
                    subject = r;
                    if (!r || !r.association || !batchClaims.has(identity) || batchClaims.get(identity) !== true ||
                        !identity.occurrences.includes(e.occurrence) || identity.scope !== r.association.scope ||
                        identity.pendingOwner !== r.association.pendingOwner) return fail(r, 'RETIREMENT_ASSOCIATION_UNKNOWN');
                    o = state(r);
                    if (o.content) return fail(r, 'RETIREMENT_DUPLICATE');
                    if (terminalContent.has(e.disposition) && e.item === null) o.content = 'TERMINAL';
                    else if (e.disposition === 'ADMITTED' && e.item && !items.has(e.item)) {
                        o.content = 'ADMITTED'; o.item = e.item; items.set(e.item, r);
                    } else return fail(r, 'RETIREMENT_CONTENT_UNKNOWN');
                } else if (kind === 'item' && receipt.kind === 'ITEM') {
                    const e = receipt.event; r = items.get(e.item);
                    subject = r;
                    if (!r || !records.has(r.handle)) return fail(r, 'RETIREMENT_ITEM_UNKNOWN');
                    o = state(r);
                    if (receipt.sequence !== o.sequence + 1) return fail(r, 'RETIREMENT_ITEM_GAP');
                    if (e.type === 'SELECTED') o.selected = e.attempt;
                    else if (e.type === 'SELECTION_INVALIDATED') {
                        if (o.selected !== e.attempt) return fail(r, 'RETIREMENT_ATTEMPT_UNKNOWN');
                        o.selected = null;
                    } else if (e.type === 'LAUNCH_REQUESTED') {
                        if (!e.attempt || o.selected !== e.attempt || (o.attempt && o.attempt !== e.attempt)) return fail(r, 'RETIREMENT_ATTEMPT_UNKNOWN');
                        o.attempt = e.attempt; attempts.set(e.attempt, r);
                    } else if (e.type === 'LAUNCH_REJECTED') {
                        if (o.attempt !== e.attempt || o.commit) return fail(r, 'RETIREMENT_ATTEMPT_UNKNOWN');
                        o.rejected = true;
                    } else if (e.type === 'ITEM_REMOVED') {
                        if (o.removed) return fail(r, 'RETIREMENT_DUPLICATE');
                        if (!['PRUNE_STALE', 'HARD_COUNT', 'SATURATION', 'STRUCTURAL', 'PENDING_OWNER', 'CONFIRMED_LAUNCH'].includes(e.source)) return fail(r, 'RETIREMENT_ITEM_UNKNOWN');
                        if (e.source === 'CONFIRMED_LAUNCH' && o.attempt !== e.attempt) return fail(r, 'RETIREMENT_ATTEMPT_UNKNOWN');
                        o.removed = true;
                    } else if (e.type === 'LAUNCH_CONFIRMED') {
                        if (!o.removed || o.attempt !== e.attempt || o.noRender) return fail(r, 'RETIREMENT_ATTEMPT_UNKNOWN');
                        o.confirmed = true;
                    } else return fail(r, 'RETIREMENT_ITEM_UNKNOWN');
                    o.sequence = receipt.sequence;
                } else if (kind === 'renderer' && /^RENDER_/.test(receipt.kind)) {
                    const id = receipt.identity; r = attempts.get(id?.attempt);
                    subject = r;
                    if (!r || !r.association || id.scope !== r.association.scope || id.pendingOwner !== r.association.pendingOwner)
                        return fail(r, 'RETIREMENT_RENDERER_UNKNOWN');
                    o = state(r);
                    if (receipt.kind === 'RENDER_COMMIT') {
                        if (o.commit || !id.token) return fail(r, 'RETIREMENT_DUPLICATE');
                        o.commit = id; o.commitProof = proof;
                    } else if (receipt.kind === 'RENDER_TERMINAL') {
                        if (o.native || id !== o.commit || receipt.commitProof !== o.commitProof || receipt.cleanup !== true ||
                            !['FINISHED', 'REJECTED'].includes(receipt.settlement)) return fail(r, 'RETIREMENT_NATIVE_UNKNOWN');
                        o.native = true;
                    } else if (receipt.kind === 'RENDER_RESULT') {
                        if (!receipt.created && ['drop', 'defer'].includes(receipt.status) && !o.commit) o.noRender = true;
                        else if (!receipt.created || receipt.status !== 'rendered') return fail(r, 'RETIREMENT_RENDERER_UNKNOWN');
                    } else return fail(r, 'RETIREMENT_RENDERER_UNKNOWN');
                } else if (kind === 'temporal' && receipt.kind === 'TEMPORAL') {
                    r = records.get(receipt.event.occurrence);
                    subject = r;
                    if (!r || r.association || r.temporalProof !== proof) return fail(r, 'RETIREMENT_TEMPORAL_UNKNOWN');
                    o = state(r); o.temporalTerminal = true;
                } else return fail(null, 'RETIREMENT_SOURCE_UNKNOWN');
                reconcile(o); consumed.add(proof); return true;
            } catch (_) { return fail(subject, 'RETIREMENT_METADATA_FAILED'); }
            finally { busy = false; }
        }
        retirement = Object.freeze({
            bindSource(kind, source) {
                if (blocked()) return false;
                try {
                    if (!['audit', 'content', 'item', 'renderer'].includes(kind) || sources.has(kind) ||
                        typeof source?.recognize !== 'function' || typeof source?.isDelivering !== 'function') return fail(null, 'RETIREMENT_SOURCE_UNKNOWN');
                    sources.set(kind, Object.freeze({ recognize: source.recognize, isDelivering: source.isDelivering })); return true;
                } catch (_) { return fail(null, 'RETIREMENT_SOURCE_UNKNOWN'); }
            },
            consume,
            retire(handle) {
                if (blocked()) return false;
                const r = records.get(handle);
                if (!r) return fail(null, 'RETIREMENT_UNKNOWN_RECORD');
                const o = state(r);
                if (r.blocked || r.entry.blocked || !r.entry.audit || !o.done) return false;
                if (retiredOccurrences === Number.MAX_SAFE_INTEGER) return fail(r, 'RETIREMENT_COUNTER_OVERFLOW');
                records.delete(handle); if (o.item) items.delete(o.item); if (o.attempt) attempts.delete(o.attempt);
                r.entry.remaining--; retiredOccurrences++; releaseOrigin(r.entry); return true;
            },
            obligations(handle) {
                const r = records.get(handle); if (!r) return null;
                const o = state(r);
                return Object.freeze({ audit: r.entry.audit, associated: Boolean(r.association), content: o.content, temporalTerminal: o.temporalTerminal,
                    pending: Boolean(o.item) && !o.removed, attempt: Boolean(o.attempt), committed: Boolean(o.commit),
                    native: o.native, complete: o.done && r.entry.audit && !r.blocked && !r.entry.blocked });
            },
            status: () => Object.freeze({ state: faults.size ? 'UNKNOWN' : 'OBSERVING', retiredOccurrences, retiredOrigins }),
            recognizeTemporalProof(proof) { const r = temporalProofs.get(proof); return r ? Object.freeze({ ...r }) : null; }
        });
        return retirement;
    }
    function deliver(callback) {
        if (delivering) { fault('REENTRANT_DELIVERY'); return callback(); }
        delivering = true;
        try { return callback(); } finally { delivering = false; }
    }
    return Object.freeze({ accept, temporal, liveHandoff, discard, associate, lookup, deliver, fault, enableRetirement,
        recognizeTransitionProof(proof) { const r = transitionProofs.get(proof); return r ? Object.freeze({ ...r }) : null; },
        proofCoverage: () => Object.freeze({ transition: transitionCount, temporal: temporalCount }),
        acceptedOrigin: ticket => acceptedOrigins.get(ticket) || null,
        isDelivering: () => delivering,
        isExhausted: () => exhausted,
        recognizeBatch: handle => batches.get(handle) || null,
        claimBatch(identity) {
            if (!batchClaims.has(identity) || batchClaims.get(identity)) { fault('INVALID_OR_REUSED_BATCH'); return false; }
            batchClaims.set(identity, true); return true;
        },
        status: () => Object.freeze({ state: faults.size ? 'UNKNOWN' : 'OBSERVING',
            faults: Object.freeze([...faults]), origins: origins.size, occurrences: records.size, exhausted,
            unauditedOrigins: [...origins].filter(entry => !entry.audit).length,
            dispositions: Object.freeze({ ...dispositions }) }) });
}
module.exports = Object.freeze({ createOccurrenceProvenance });

},
"src/opportunity-aware-density.js":function(module,exports,require){
(function (global) {
    const commonJS = typeof module !== 'undefined' && module.exports;
    const foundations = commonJS ? require('./scheduler-foundations.js') : global.LiveFlowSchedulerFoundations;
    const overlap = commonJS ? require('./normal-overlap-policy.js') : global.LiveFlowNormalOverlapPolicy;
    const core = commonJS ? require('./overlay-core.js') : global.LiveFlowOverlayCore;
    const intersects = (a, b) => a.y < b.y + b.height && b.y < a.y + a.height;

    // Reorder only; the Runtime and Renderer still own launch safety/currentness.
    function select({ candidates, active, density, config }) {
        if (!['DENSE', 'MAX_READABLE'].includes(density) || candidates.length > core.DANMAKU_MAX_LANES * 2 ||
            active.length > core.DANMAKU_MAX_ACTIVE_COMMENTS || !config.normalOverlapPolicy ||
            candidates.some(c => c.rectangle.semanticClass !== 'NORMAL')) return { candidates };
        const allowance = config.collisionAllowances[foundations.getDensityVisualPolicy(density).collisionAllowanceClass];
        const proofs = candidates.map(candidate => ({ candidate,
            result: overlap.prove(candidate.rectangle, active, allowance, config.normalOverlapPolicy) }));
        const safeBase = proofs.filter(p => p.result.safe && !p.candidate.interleaved);
        const safeHalf = proofs.filter(p => p.result.safe && p.candidate.interleaved);
        const cost = candidate => safeBase.filter(p => intersects(candidate.rectangle, p.candidate.rectangle)).length;
        const base = safeBase[0]?.candidate;
        const eligible = base ? safeHalf.filter(p => cost(p.candidate) <= cost(base)) : safeHalf;
        const preferred = eligible[0]?.candidate || base;
        const rest = candidates.filter(c => c !== preferred);
        return { candidates: preferred ? [preferred, ...rest.filter(c => !c.interleaved), ...rest.filter(c => c.interleaved)] : candidates };
    }

    const api = Object.freeze({ select });
    if (commonJS) module.exports = api;
    global.LiveFlowOpportunityAwareDensity = api;
})(typeof window !== 'undefined' ? window : globalThis);

},
"src/overlay-core.js":function(module,exports,require){
(function (global) {
    const MAX_VISIBLE_MESSAGES = 20;
    const DANMAKU_FONT_SIZE_PX = 24;
    const DANMAKU_LINE_HEIGHT_PX = 32;
    const DANMAKU_LANE_GAP_PX = 4;
    const DANMAKU_HORIZONTAL_GAP_PX = 24;
    const DANMAKU_SPEED_PX_PER_SECOND = 120;
    const DANMAKU_MAX_ACTIVE_COMMENTS = 40;
    const DANMAKU_MAX_LANES = 20;
    const DANMAKU_MAX_MESSAGE_LENGTH = 300;
    const MIN_PLAYABLE_READY_STATE = 2;
    const DANMAKU_TARGET_DURATION_MS = 8000;
    const DANMAKU_MIN_SPEED_PX_PER_SECOND = 120;
    const DANMAKU_MAX_SPEED_PX_PER_SECOND = 240;
    const DANMAKU_MAX_BATCH_SPREAD_MS = 800;
    const DANMAKU_BATCH_STAGGER_MS = 50;
    const DANMAKU_MAX_PENDING_COMMENTS = 40;
    const DANMAKU_MAX_RENDER_QUEUE = 150;
    const DANMAKU_ENTRY_CLEAR_FRACTION = 0.25;
    const DANMAKU_MIN_LAUNCH_CADENCE_MS = 80;
    const DANMAKU_DEFAULT_LAUNCH_CADENCE_MS = 120;
    const DANMAKU_MIN_TIMESTAMP_GAP_MS = 100;
    const DANMAKU_MAX_TIMESTAMP_GAP_MS = 450;
    const DANMAKU_MIN_TARGET_DURATION_MS = 6400;

    function segmentGraphemes(value) {
        if (typeof value !== 'string' || value.length === 0) return Object.freeze([]);
        if (typeof Intl?.Segmenter === 'function') {
            const segmenter = new Intl.Segmenter('und', { granularity: 'grapheme' });
            return Object.freeze(Array.from(segmenter.segment(value), ({ segment }) => segment));
        }
        // Chrome supports Intl.Segmenter; this fallback keeps code points intact without UTF-16 splitting.
        return Object.freeze(Array.from(value));
    }

    function createRenderedTextMetrics(text, renderedWidth) {
        if (typeof text !== 'string' || !Number.isFinite(renderedWidth) || renderedWidth <= 0) return null;
        return Object.freeze({ text, graphemeCount: segmentGraphemes(text).length, renderedWidth });
    }

    function mergeMessagesById(currentMessages, incomingMessages, maxMessages = 500) {
        const messages = Array.isArray(currentMessages) ? currentMessages.slice() : [];
        const ids = new Set(messages.map((message) => message?.id).filter(Boolean));

        (Array.isArray(incomingMessages) ? incomingMessages : []).forEach((message) => {
            if (!message || (message.id && ids.has(message.id))) return;
            if (message.id) ids.add(message.id);
            messages.push(message);
        });

        return messages.slice(-maxMessages);
    }

    function getVisibleMessages(messages, limit = MAX_VISIBLE_MESSAGES) {
        if (!Array.isArray(messages) || limit <= 0) return [];
        return messages.filter((message) => message && typeof message.message === 'string' && message.message.trim()).slice(-limit);
    }

    function formatMessageText(message) {
        if (!message || typeof message.message !== 'string' || !message.message.trim()) return '';
        const author = typeof message.authorName === 'string' ? message.authorName.trim() : '';
        return author ? `${author}: ${message.message}` : message.message;
    }

    function normalizeDanmakuMessage(message) {
        if (!message || !['text', 'superChat', 'superSticker'].includes(message.messageType) || typeof message.message !== 'string') return null;
        const text = message.message;
        const visibleText = text.trim();
        const purchaseAmountText = typeof message.purchaseAmountText === 'string' ? message.purchaseAmountText.trim() : '';
        const sticker = message.messageType === 'superSticker' && message.sticker
            ? { url: normalizeImageUrl(message.sticker.url), alt: typeof message.sticker.alt === 'string' ? message.sticker.alt : '' }
            : null;
        const role = ['guest', 'member', 'moderator', 'owner'].includes(message.authorRole) ? message.authorRole : 'guest';
        const messageRuns = Array.isArray(message.messageRuns)
            ? message.messageRuns.flatMap((run) => {
                if (run?.type === 'text' && typeof run.text === 'string' && run.text) return [{ type: 'text', text: run.text }];
                if (run?.type !== 'image') return [];
                const url = normalizeImageUrl(run.url);
                return url ? [{ type: 'image', url, alt: typeof run.alt === 'string' ? run.alt : '', isCustomEmoji: run.isCustomEmoji === true }] : [];
            })
            : visibleText ? [{ type: 'text', text }] : [];
        if ((!visibleText && messageRuns.length === 0 && !purchaseAmountText && !sticker?.url) ||
            segmentGraphemes(text).length > DANMAKU_MAX_MESSAGE_LENGTH) return null;
        const normalized = {
            id: typeof message.id === 'string' ? message.id : '',
            text,
            authorName: typeof message.authorName === 'string' ? message.authorName.trim() : '',
            authorPhoto: normalizeImageUrl(message.authorPhoto),
            authorRole: role,
            timestampUsec: typeof message.timestampUsec === 'string' ? message.timestampUsec : '',
            laneSpan: getDanmakuLaneSpan(message),
            messageRuns
        };
        if (message.messageType !== 'text') {
            normalized.messageType = message.messageType;
            normalized.purchaseAmountText = purchaseAmountText;
            normalized.colors = normalizeMessageColors(message.colors);
            normalized.sticker = sticker?.url ? sticker : null;
        }
        return normalized;
    }

    function getDanmakuLaneSpan(message) {
        return 1;
    }

    function normalizeImageUrl(value) {
        if (typeof value !== 'string' || !value) return '';
        try {
            const url = new URL(value);
            return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
        } catch {
            return '';
        }
    }

    function isMessageVisibleForSettings(message, settings = {}) {
        if (!message) return false;
        return ['text', 'superChat', 'superSticker'].includes(message.messageType);
    }

    function shouldRenderAvatar(message, settings = {}) {
        return settings.showAvatars !== false && Boolean(normalizeImageUrl(message?.authorPhoto));
    }

    function getRenderableMessageRuns(message, settings = {}) {
        const runs = Array.isArray(message?.messageRuns) ? message.messageRuns : [];
        return runs.flatMap((run) => {
            if (run?.type === 'text' && typeof run.text === 'string' && run.text) return [{ type: 'text', text: run.text }];
            if (run?.type !== 'image') return [];
            const url = normalizeImageUrl(run.url);
            if (!url) return [];
            const alt = typeof run.alt === 'string' ? run.alt : '';
            return settings.emojiImages === false
                ? alt ? [{ type: 'text', text: alt }] : []
                : [{ type: 'image', url, alt, isCustomEmoji: run.isCustomEmoji === true }];
        });
    }

    function normalizeYouTubeColor(value) {
        if (typeof value !== 'number' || !Number.isInteger(value) || value < -2147483648 || value > 4294967295) return '';
        const color = value >>> 0;
        const alphaByte = (color >>> 24) & 255;
        if (alphaByte === 0) return '';
        const alpha = alphaByte / 255;
        const red = (color >>> 16) & 255;
        const green = (color >>> 8) & 255;
        const blue = color & 255;
        return `rgba(${red}, ${green}, ${blue}, ${Number(alpha.toFixed(3))})`;
    }

    function normalizeMessageColors(colors) {
        if (!colors || typeof colors !== 'object' || Array.isArray(colors)) return {};
        const normalized = {};
        for (const [key, value] of Object.entries(colors)) {
            const color = normalizeYouTubeColor(value);
            if (color) normalized[key] = color;
        }
        return normalized;
    }

    function withCssColorAlpha(value, alpha = 0.8) {
        if (typeof value !== 'string' || !Number.isFinite(alpha) || alpha < 0 || alpha > 1) return '';
        const match = value.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i);
        if (!match) return '';
        const channels = match.slice(1, 4).map(Number);
        if (channels.some((channel) => channel < 0 || channel > 255)) return '';
        return `rgba(${channels.join(', ')}, ${alpha})`;
    }

    function calculateLaneCount(overlayHeight, lineHeight = DANMAKU_LINE_HEIGHT_PX, laneGap = DANMAKU_LANE_GAP_PX, maxLanes = DANMAKU_MAX_LANES) {
        if (![overlayHeight, lineHeight, laneGap, maxLanes].every((value) => typeof value === 'number' && Number.isFinite(value))) return 0;
        if (overlayHeight <= 0 || lineHeight <= 0 || laneGap < 0 || maxLanes <= 0) return 0;
        return Math.max(0, Math.min(Math.floor(overlayHeight / (lineHeight + laneGap)), Math.floor(maxLanes)));
    }

    function selectAvailableLane(laneAvailableAt, laneCount, nowMs) {
        if (!Array.isArray(laneAvailableAt) || !Number.isFinite(nowMs) || laneCount <= 0) return -1;
        const limit = Math.min(Math.floor(laneCount), laneAvailableAt.length);
        for (let index = 0; index < limit; index += 1) {
            const availableAt = laneAvailableAt[index];
            if (!Number.isFinite(availableAt) || availableAt <= nowMs) return index;
        }
        return -1;
    }

    function calculateDanmakuMotion({ overlayWidth, commentWidth, speed = DANMAKU_SPEED_PX_PER_SECOND, horizontalGap = DANMAKU_HORIZONTAL_GAP_PX, startTimeMs } = {}) {
        if (![overlayWidth, commentWidth, speed, horizontalGap, startTimeMs].every((value) => typeof value === 'number' && Number.isFinite(value))) return null;
        if (overlayWidth <= 0 || commentWidth <= 0 || speed <= 0 || horizontalGap < 0 || startTimeMs < 0) return null;
        const pixelsPerMs = speed / 1000;
        return {
            durationMs: Math.ceil((overlayWidth + commentWidth) / pixelsPerMs),
            laneAvailableAtMs: startTimeMs + Math.ceil((commentWidth + horizontalGap) / pixelsPerMs),
            startX: overlayWidth,
            endX: -commentWidth
        };
    }

    function calculateDanmakuSpeed({ overlayWidth, commentWidth, targetDurationMs = DANMAKU_TARGET_DURATION_MS, minSpeed = DANMAKU_MIN_SPEED_PX_PER_SECOND, maxSpeed = DANMAKU_MAX_SPEED_PX_PER_SECOND } = {}) {
        const values = [overlayWidth, commentWidth, targetDurationMs, minSpeed, maxSpeed];
        if (!values.every((value) => typeof value === 'number' && Number.isFinite(value))) return null;
        if (overlayWidth <= 0 || commentWidth <= 0 || targetDurationMs <= 0 || minSpeed <= 0 || maxSpeed < minSpeed) return null;
        const targetSpeed = (overlayWidth + commentWidth) / (targetDurationMs / 1000);
        return Math.min(Math.max(targetSpeed, minSpeed), maxSpeed);
    }

    function calculateCompensatedDanmakuDuration(overlayWidth, commentWidth, baseDurationMs = DANMAKU_TARGET_DURATION_MS, minimumDurationMs = DANMAKU_MIN_TARGET_DURATION_MS) {
        if (![overlayWidth, commentWidth, baseDurationMs, minimumDurationMs].every(Number.isFinite) ||
            overlayWidth <= 0 || commentWidth <= 0 || baseDurationMs <= 0 || minimumDurationMs <= 0 || minimumDurationMs > baseDurationMs) return null;
        const widthRatio = commentWidth / overlayWidth;
        const compensation = Math.min(1, Math.max(0, (widthRatio - 0.25) / 1.25));
        return Math.round(baseDurationMs - (baseDurationMs - minimumDurationMs) * compensation);
    }

    function calculateReplayPlaybackRateFactor(playbackRate) {
        return typeof playbackRate === 'number' && Number.isFinite(playbackRate) && playbackRate > 0
            ? 1 / playbackRate : null;
    }

    function isLaneCollisionSafe(previous, next, nowMs, horizontalGap = DANMAKU_HORIZONTAL_GAP_PX) {
        if (!previous) return true;
        const values = [
            previous.startTimeMs, previous.startX, previous.commentWidth, previous.speed, previous.endTimeMs,
            next?.startX, next?.speed, nowMs, horizontalGap
        ];
        if (!values.every((value) => typeof value === 'number' && Number.isFinite(value))) return false;
        if (previous.commentWidth <= 0 || previous.speed <= 0 || next.speed <= 0 || horizontalGap < 0) return false;
        if (nowMs >= previous.endTimeMs) return true;

        const elapsedSeconds = Math.max(0, nowMs - previous.startTimeMs) / 1000;
        const previousRight = previous.startX - previous.speed * elapsedSeconds + previous.commentWidth;
        const initialDistance = next.startX - previousRight;
        if (initialDistance < horizontalGap) return false;
        if (next.speed <= previous.speed) return true;

        const previousRemainingSeconds = Math.max(0, previousRight / previous.speed);
        return initialDistance - (next.speed - previous.speed) * previousRemainingSeconds >= horizontalGap;
    }

    function selectCollisionSafeLane(laneStates, laneCount, next, nowMs, horizontalGap = DANMAKU_HORIZONTAL_GAP_PX) {
        if (!Array.isArray(laneStates) || !Number.isInteger(laneCount) || laneCount <= 0) return -1;
        const limit = Math.min(laneCount, laneStates.length);
        for (let index = 0; index < limit; index += 1) {
            if (isLaneCollisionSafe(laneStates[index], next, nowMs, horizontalGap)) return index;
        }
        return -1;
    }

    function parseTimestampUsec(value) {
        if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
        try { return BigInt(value); } catch (error) { return null; }
    }

    function planDanmakuBatch(messages, maxItems = DANMAKU_MAX_PENDING_COMMENTS, maxSpreadMs = DANMAKU_MAX_BATCH_SPREAD_MS, staggerMs = DANMAKU_BATCH_STAGGER_MS) {
        if (!Array.isArray(messages) || !Number.isInteger(maxItems) || maxItems <= 0 || !Number.isFinite(maxSpreadMs) || maxSpreadMs < 0 || !Number.isFinite(staggerMs) || staggerMs < 0) return [];
        const selected = messages.slice(-maxItems);
        const timestamps = selected.map((message) => parseTimestampUsec(message?.timestampUsec));
        const valid = timestamps.filter((value) => value !== null);
        const oldest = valid.length > 0 ? valid.reduce((minimum, value) => value < minimum ? value : minimum) : null;
        let previousRawDelay = 0;
        let previousTimestamp = null;
        const rawPlan = selected.map((message, index) => {
            const timestamp = timestamps[index];
            let rawDelay = 0;
            if (index > 0) {
                const parsedTimestampDelay = timestamp !== null && oldest !== null
                    ? Number(timestamp - oldest) / 1000
                    : null;
                const timestampDelay = Number.isFinite(parsedTimestampDelay) ? parsedTimestampDelay : null;
                rawDelay = timestampDelay !== null && previousTimestamp !== null && timestamp > previousTimestamp
                    ? Math.max(timestampDelay, previousRawDelay)
                    : previousRawDelay + staggerMs;
            }
            previousRawDelay = Math.max(0, rawDelay);
            previousTimestamp = timestamp;
            return { message, rawDelayMs: previousRawDelay };
        });
        const actualSpreadMs = rawPlan.at(-1)?.rawDelayMs || 0;
        const scale = actualSpreadMs > maxSpreadMs && actualSpreadMs > 0 ? maxSpreadMs / actualSpreadMs : 1;
        return rawPlan.map(({ message, rawDelayMs }) => ({
            message,
            delayMs: Math.min(maxSpreadMs, Math.max(0, Math.floor(rawDelayMs * scale)))
        }));
    }

    function isRendererTargetCurrent({ scheduledGeneration, currentGeneration, scheduledVideo, currentVideo, currentPlayerOwnsVideo } = {}) {
        return Number.isInteger(scheduledGeneration) &&
            scheduledGeneration === currentGeneration &&
            Boolean(scheduledVideo) &&
            scheduledVideo === currentVideo &&
            currentPlayerOwnsVideo === true;
    }

    function isEffectiveDisplayActive({ userEnabled, nativeChatVisible } = {}) {
        return userEnabled === true;
    }

    function calculateLaneSafeAtMs(previous, next, overlayWidth, nowMs, horizontalGap = DANMAKU_HORIZONTAL_GAP_PX, clearFraction = DANMAKU_ENTRY_CLEAR_FRACTION) {
        if (!previous) return nowMs;
        const values = [
            previous.startTimeMs, previous.startX, previous.commentWidth, previous.speed, previous.endTimeMs,
            next?.startX, next?.speed, overlayWidth, nowMs, horizontalGap, clearFraction
        ];
        if (!values.every((value) => typeof value === 'number' && Number.isFinite(value))) return null;
        if (previous.commentWidth <= 0 || previous.speed <= 0 || next.speed <= 0 || overlayWidth <= 0 || horizontalGap < 0 || clearFraction <= 0 || clearFraction >= 1) return null;
        if (nowMs >= previous.endTimeMs) return nowMs;

        const quarterClearRight = overlayWidth * (1 - clearFraction);
        const entryGapRight = next.startX - horizontalGap;
        const futureCollisionRight = next.speed > previous.speed
            ? (next.startX - horizontalGap) * previous.speed / next.speed
            : Infinity;
        const requiredPreviousRight = Math.min(quarterClearRight, entryGapRight, futureCollisionRight);
        const travelPx = Math.max(0, previous.startX + previous.commentWidth - requiredPreviousRight);
        const safeAtMs = previous.startTimeMs + Math.ceil(travelPx / previous.speed * 1000);
        return Math.min(previous.endTimeMs, Math.max(nowMs, safeAtMs));
    }

    function findNextLaneSpanAvailability(laneStates, laneCount, next, overlayWidth, nowMs, laneSpan = 1, horizontalGap = DANMAKU_HORIZONTAL_GAP_PX) {
        if (!Array.isArray(laneStates) || !Number.isInteger(laneCount) || laneCount <= 0 ||
            !Number.isInteger(laneSpan) || laneSpan <= 0 || laneSpan > laneCount) return { lane: -1, nextSafeAtMs: null };
        let nextSafeAtMs = null;
        const limit = Math.min(laneCount, laneStates.length) - laneSpan + 1;
        for (let startLane = 0; startLane < limit; startLane += 1) {
            let candidateSafeAtMs = nowMs;
            let valid = true;
            for (let offset = 0; offset < laneSpan; offset += 1) {
                const lane = laneStates[startLane + offset];
                const safeAtMs = calculateLaneSafeAtMs(lane, next, overlayWidth, nowMs, horizontalGap);
                if (safeAtMs === null) { valid = false; break; }
                candidateSafeAtMs = Math.max(candidateSafeAtMs, safeAtMs);
            }
            if (!valid) continue;
            const collisionSafe = candidateSafeAtMs <= nowMs && Array.from({ length: laneSpan }, (_, offset) =>
                isLaneCollisionSafe(laneStates[startLane + offset], next, nowMs, horizontalGap)).every(Boolean);
            if (collisionSafe) return { lane: startLane, nextSafeAtMs: nowMs };
            if (nextSafeAtMs === null || candidateSafeAtMs < nextSafeAtMs) nextSafeAtMs = candidateSafeAtMs;
        }
        return { lane: -1, nextSafeAtMs };
    }

    function findNextLaneAvailability(laneStates, laneCount, next, overlayWidth, nowMs, horizontalGap = DANMAKU_HORIZONTAL_GAP_PX) {
        return findNextLaneSpanAvailability(laneStates, laneCount, next, overlayWidth, nowMs, 1, horizontalGap);
    }

    function reserveLaneSpan(laneStates, startLane, laneSpan, reservation) {
        if (!Array.isArray(laneStates) || !Number.isInteger(startLane) || !Number.isInteger(laneSpan) || laneSpan <= 0 ||
            startLane < 0 || startLane + laneSpan > laneStates.length || !reservation) return false;
        for (let offset = 0; offset < laneSpan; offset += 1) laneStates[startLane + offset] = reservation;
        return true;
    }

    function releaseLaneReservation(laneStates, token) {
        if (!Array.isArray(laneStates) || !token) return 0;
        let released = 0;
        for (let index = 0; index < laneStates.length; index += 1) {
            if (laneStates[index]?.token !== token) continue;
            laneStates[index] = null;
            released += 1;
        }
        return released;
    }

    function getDisplayStateTransition(currentState = {}, nextState = {}) {
        const resolved = {
            userEnabled: typeof nextState.userEnabled === 'boolean' ? nextState.userEnabled : currentState.userEnabled === true,
            nativeChatVisible: typeof nextState.nativeChatVisible === 'boolean' ? nextState.nativeChatVisible : currentState.nativeChatVisible !== false
        };
        const wasActive = isEffectiveDisplayActive(currentState);
        const effectiveActive = isEffectiveDisplayActive(resolved);
        return { ...resolved, effectiveActive, cleanupRequired: wasActive && !effectiveActive };
    }

    function reduceDisplayState(currentState = {}, action = {}, settings = {}) {
        const state = {
            userEnabled: currentState.userEnabled === true,
            nativeChatVisible: currentState.nativeChatVisible === true,
            nativeChatKnown: currentState.nativeChatKnown === true
        };
        const result = {
            ...state,
            effectiveActive: isEffectiveDisplayActive(state),
            changed: false,
            cleanupRequired: false,
            requestNativeChatOpen: false
        };

        if (action.type === 'native-chat-visibility' && typeof action.value === 'boolean') {
            const closedTransition = state.nativeChatKnown && state.nativeChatVisible && !action.value;
            result.nativeChatVisible = action.value;
            result.nativeChatKnown = true;
            if (closedTransition && settings.autoEnableLiveFlowWhenNativeChatClosed === true && !state.userEnabled) {
                result.userEnabled = true;
            }
        } else if (action.type === 'set-user-enabled' && typeof action.value === 'boolean') {
            result.userEnabled = action.value;
            result.requestNativeChatOpen = state.userEnabled && !action.value &&
                state.nativeChatKnown && !state.nativeChatVisible &&
                settings.autoOpenNativeChatWhenLiveFlowDisabled === true;
        } else if (action.type === 'reset-native-chat') {
            result.nativeChatVisible = true;
            result.nativeChatKnown = false;
        } else {
            return result;
        }

        result.effectiveActive = isEffectiveDisplayActive(result);
        result.changed = result.userEnabled !== state.userEnabled ||
            result.nativeChatVisible !== state.nativeChatVisible ||
            result.nativeChatKnown !== state.nativeChatKnown;
        result.cleanupRequired = isEffectiveDisplayActive(state) && !result.effectiveActive;
        return result;
    }

    function getLocalizedMessage(i18n, key, fallback = '') {
        const safeFallback = typeof fallback === 'string' ? fallback : '';
        if (!i18n || typeof i18n.getMessage !== 'function' || typeof key !== 'string' || !key) return safeFallback;
        try {
            const message = i18n.getMessage(key);
            return typeof message === 'string' && message.trim() ? message : safeFallback;
        } catch {
            return safeFallback;
        }
    }

    function calculateTimestampVisualGap(previousTimestampUsec, timestampUsec, fallbackMs = DANMAKU_DEFAULT_LAUNCH_CADENCE_MS,
        minimumMs = DANMAKU_MIN_TIMESTAMP_GAP_MS, maximumMs = DANMAKU_MAX_TIMESTAMP_GAP_MS) {
        if (![fallbackMs, minimumMs, maximumMs].every(Number.isFinite) || minimumMs <= 0 || maximumMs < minimumMs) return null;
        const previous = parseTimestampUsec(previousTimestampUsec);
        const current = parseTimestampUsec(timestampUsec);
        if (previous === null || current === null || current <= previous) return Math.min(maximumMs, Math.max(minimumMs, fallbackMs));
        const deltaMs = Number(current - previous) / 1000;
        return Number.isFinite(deltaMs) ? Math.min(maximumMs, Math.max(minimumMs, deltaMs)) : Math.min(maximumMs, Math.max(minimumMs, fallbackMs));
    }

    function planContinuousDanmakuLaunch(messages, nowMs, lastLaunchAtMs = 0, maxItems = DANMAKU_MAX_PENDING_COMMENTS,
        cadenceMs = DANMAKU_DEFAULT_LAUNCH_CADENCE_MS, previousTimestampUsec = '') {
        if (!Array.isArray(messages) || !Number.isFinite(nowMs) || nowMs < 0 || !Number.isFinite(lastLaunchAtMs) ||
            !Number.isInteger(maxItems) || maxItems <= 0 || !Number.isFinite(cadenceMs) || cadenceMs < 0) {
            return { plan: [], nextLaunchAtMs: Math.max(0, Number.isFinite(nowMs) ? nowMs : 0) };
        }
        const selected = messages.slice(-maxItems);
        let launchAtMs = lastLaunchAtMs > 0 ? lastLaunchAtMs : nowMs;
        let lastTimestampUsec = previousTimestampUsec;
        const plan = selected.map((message, index) => {
            if (lastLaunchAtMs > 0 || index > 0) {
                launchAtMs = Math.max(nowMs, launchAtMs + calculateTimestampVisualGap(lastTimestampUsec, message?.timestampUsec, cadenceMs));
            }
            const entry = { message, notBeforeMs: launchAtMs };
            if (parseTimestampUsec(message?.timestampUsec) !== null) lastTimestampUsec = message.timestampUsec;
            return entry;
        });
        return { plan, nextLaunchAtMs: launchAtMs, lastTimestampUsec };
    }

    function calculateDanmakuLaunchCadence(queueDepth, maxWindowMs = DANMAKU_MAX_BATCH_SPREAD_MS, baselineMs = DANMAKU_DEFAULT_LAUNCH_CADENCE_MS, minimumMs = DANMAKU_MIN_LAUNCH_CADENCE_MS) {
        if (!Number.isInteger(queueDepth) || queueDepth <= 0 || ![maxWindowMs, baselineMs, minimumMs].every(Number.isFinite) ||
            maxWindowMs < 0 || baselineMs <= 0 || minimumMs <= 0 || minimumMs > baselineMs) return null;
        return Math.max(minimumMs, Math.min(baselineMs, Math.floor(maxWindowMs / Math.max(1, queueDepth - 1))));
    }

    function getManagementBarViewModel({ userEnabled, readState, enabledLabel = 'LiveFlow ON', disabledLabel = 'LiveFlow OFF' } = {}) {
        const enabled = userEnabled === true;
        const normalizedReadState = ['idle', 'active', 'stopped'].includes(readState) ? readState : 'idle';
        return {
            enabled,
            statusShape: enabled ? 'playing' : 'stopped',
            toggleLabel: enabled ? enabledLabel : disabledLabel,
            togglePressed: enabled,
            readState: normalizedReadState
        };
    }

    function selectFirstUsableNativeChatButton(candidates) {
        if (!Array.isArray(candidates)) return null;
        for (const candidate of candidates) {
            if (candidate?.element && hasPositiveNativeChatCandidateGeometry(candidate) &&
                getNativeChatOpenCandidateRejectionReason(candidate) === 'none') return candidate.element;
        }
        const zeroGeometryExceptions = candidates.filter((candidate) =>
            candidate?.element && !hasPositiveNativeChatCandidateGeometry(candidate) &&
            isChatOwnedZeroGeometryReopenCandidate(candidate) &&
            getNativeChatOpenCandidateRejectionReason(candidate) === 'none'
        );
        return zeroGeometryExceptions.length === 1 ? zeroGeometryExceptions[0].element : null;
    }

    function hasPositiveNativeChatCandidateGeometry(candidate = {}) {
        return typeof candidate.width === 'number' && Number.isFinite(candidate.width) && candidate.width > 0 &&
            typeof candidate.height === 'number' && Number.isFinite(candidate.height) && candidate.height > 0;
    }

    function isChatOwnedZeroGeometryReopenCandidate(candidate = {}) {
        return candidate.nativeChatClosed === true &&
            candidate.belongsToCurrentWatchRoot === true &&
            candidate.insideChatContainer === true &&
            candidate.insideLiveChatFrame === true &&
            candidate.descendantOfShowHideButton === true &&
            candidate.actualButton === true &&
            candidate.hiddenAttribute !== true;
    }

    function getNativeChatOpenCandidateRejectionReason(candidate = {}) {
        if (candidate.belongsToCurrentWatchRoot !== true) return 'wrong-watch-ownership';
        if (candidate.associatedWithNativeChat !== true) return 'not-chat-associated';
        if (candidate.hiddenAttribute === true) return 'hidden';
        if (candidate.disabled === true || candidate.ariaDisabled === 'true') return 'disabled';
        if (candidate.display === 'none') return 'display-none';
        if (candidate.visibility === 'hidden' || candidate.visibility === 'collapse') return 'visibility-hidden';
        if (!hasPositiveNativeChatCandidateGeometry(candidate) && !isChatOwnedZeroGeometryReopenCandidate(candidate)) {
            return 'zero-or-invalid-geometry';
        }
        return 'none';
    }

    function isChatStackedBelowPlayer(playerRect, chatRect) {
        if (!playerRect || !chatRect) return false;
        const values = [
            playerRect.left, playerRect.top, playerRect.width, playerRect.height,
            chatRect.left, chatRect.top, chatRect.width, chatRect.height
        ];
        if (!values.every((value) => typeof value === 'number' && Number.isFinite(value))) return false;
        if (playerRect.width <= 0 || playerRect.height <= 0 || chatRect.width <= 0 || chatRect.height <= 0) return false;
        const horizontalOverlap = Math.min(playerRect.left + playerRect.width, chatRect.left + chatRect.width) -
            Math.max(playerRect.left, chatRect.left);
        return horizontalOverlap > 0 && chatRect.top >= playerRect.top + playerRect.height - 1;
    }

    function isNativeChatOpenButtonUsable({ belongsToCurrentWatchRoot, disabled, ariaDisabled, display, visibility, width, height } = {}) {
        return belongsToCurrentWatchRoot === true &&
            disabled !== true &&
            ariaDisabled !== 'true' &&
            display !== 'none' &&
            visibility !== 'hidden' &&
            visibility !== 'collapse' &&
            typeof width === 'number' && Number.isFinite(width) && width > 0 &&
            typeof height === 'number' && Number.isFinite(height) && height > 0;
    }

    function isNativeChatFrameVisible({
        belongsToCurrentWatchRoot,
        hiddenAttribute,
        collapsed,
        display,
        visibility,
        width,
        height
    } = {}) {
        if (belongsToCurrentWatchRoot !== true) return false;
        if (hiddenAttribute === true || collapsed === true) return false;
        if (display === 'none' || visibility === 'hidden' || visibility === 'collapse') return false;
        if (![width, height].every((value) => typeof value === 'number' && Number.isFinite(value))) return true;
        return width > 0 && height > 0;
    }

    function canRenderDanmaku(message, activeCount, maxActive = DANMAKU_MAX_ACTIVE_COMMENTS) {
        if (!Number.isInteger(activeCount) || !Number.isInteger(maxActive) || activeCount < 0 || maxActive <= 0 || activeCount >= maxActive) return false;
        return normalizeDanmakuMessage(message) !== null;
    }

    function isPlaybackEligible(video) {
        return Boolean(video) &&
            video.paused === false &&
            video.ended === false &&
            typeof video.readyState === 'number' &&
            Number.isFinite(video.readyState) &&
            video.readyState >= MIN_PLAYABLE_READY_STATE;
    }

    function isMainContentPlaybackEligible(player, video) {
        return isPlaybackEligible(video) &&
            player?.classList?.contains?.('ad-showing') !== true &&
            player?.classList?.contains?.('ad-interrupting') !== true;
    }

    function classifyLiveEdgeProximity({ currentTime, seekable, buffered } = {}) {
        if (!Number.isFinite(currentTime) || currentTime < 0 || !Array.isArray(seekable) || !Array.isArray(buffered) ||
            seekable.length === 0 || buffered.length === 0) return 'UNKNOWN';
        const validRange = (range) => range && Number.isFinite(range.start) && Number.isFinite(range.end) &&
            range.start >= 0 && range.end >= range.start;
        if (!seekable.every(validRange) || !buffered.every(validRange)) return 'UNKNOWN';
        const currentSeekable = seekable.find((range) => range.start <= currentTime && currentTime <= range.end);
        const currentBuffer = buffered.find((range) => range.start <= currentTime && currentTime <= range.end);
        if (!currentSeekable || !currentBuffer) return 'UNKNOWN';
        const liveEdge = seekable[seekable.length - 1].end;
        return currentBuffer.end >= liveEdge ? 'NEAR_LIVE_EDGE' : 'BEHIND_LIVE';
    }

    function reduceLivePresentationResumeGate(active, event, proximity = 'UNKNOWN') {
        if (event === 'PAUSE' || event === 'SEEKING') {
            return Object.freeze({ active: true, allowLaunch: false, reason: 'MEDIA_PAUSED' });
        }
        if (event !== 'BATCH') return Object.freeze({ active: active === true, allowLaunch: false, reason: 'UNKNOWN' });
        if (active !== true) return Object.freeze({ active: false, allowLaunch: true, reason: 'CURRENT' });
        if (proximity === 'NEAR_LIVE_EDGE') return Object.freeze({ active: false, allowLaunch: true, reason: 'CURRENT' });
        if (proximity === 'BEHIND_LIVE') return Object.freeze({ active: true, allowLaunch: false, reason: 'BEHIND_LIVE' });
        return Object.freeze({ active: true, allowLaunch: false, reason: 'UNKNOWN' });
    }

    function computeLivePresentationAccounting(input = {}) {
        const count = (key) => Number.isInteger(input[key]) && input[key] >= 0 ? input[key] : 0;
        const total = count('input');
        const accounted = count('enqueued') + count('visibilityFiltered') + count('enqueueRejected') +
            count('lifecycleSuppressed');
        return Object.freeze({ input: total, accounted, lostUnaccounted: Math.max(0, total - accounted),
            valid: accounted <= total });
    }

    function calculateVideoSurfaceRect(playerRect, videoRect) {
        if (!playerRect || !videoRect) return null;
        const values = [
            playerRect.left, playerRect.top, playerRect.width, playerRect.height,
            videoRect.left, videoRect.top, videoRect.width, videoRect.height
        ];
        if (!values.every((value) => typeof value === 'number' && Number.isFinite(value))) return null;
        if (playerRect.width <= 0 || playerRect.height <= 0 || videoRect.width <= 0 || videoRect.height <= 0) return null;

        const left = Math.max(0, videoRect.left - playerRect.left);
        const top = Math.max(0, videoRect.top - playerRect.top);
        const right = Math.min(playerRect.width, videoRect.left - playerRect.left + videoRect.width);
        const bottom = Math.min(playerRect.height, videoRect.top - playerRect.top + videoRect.height);
        const width = right - left;
        const height = bottom - top;
        if (width <= 0 || height <= 0) return null;
        return { left, top, width, height };
    }

    const api = {
        MAX_VISIBLE_MESSAGES,
        DANMAKU_FONT_SIZE_PX,
        DANMAKU_LINE_HEIGHT_PX,
        DANMAKU_LANE_GAP_PX,
        DANMAKU_HORIZONTAL_GAP_PX,
        DANMAKU_SPEED_PX_PER_SECOND,
        DANMAKU_MAX_ACTIVE_COMMENTS,
        DANMAKU_MAX_LANES,
        DANMAKU_MAX_MESSAGE_LENGTH,
        MIN_PLAYABLE_READY_STATE,
        DANMAKU_TARGET_DURATION_MS,
        DANMAKU_MIN_SPEED_PX_PER_SECOND,
        DANMAKU_MAX_SPEED_PX_PER_SECOND,
        DANMAKU_MAX_BATCH_SPREAD_MS,
        DANMAKU_BATCH_STAGGER_MS,
        DANMAKU_MAX_PENDING_COMMENTS,
        DANMAKU_MAX_RENDER_QUEUE,
        DANMAKU_ENTRY_CLEAR_FRACTION,
        DANMAKU_MIN_LAUNCH_CADENCE_MS,
        DANMAKU_DEFAULT_LAUNCH_CADENCE_MS,
        DANMAKU_MIN_TIMESTAMP_GAP_MS,
        DANMAKU_MAX_TIMESTAMP_GAP_MS,
        DANMAKU_MIN_TARGET_DURATION_MS,
        mergeMessagesById,
        getVisibleMessages,
        formatMessageText,
        normalizeDanmakuMessage,
        segmentGraphemes,
        createRenderedTextMetrics,
        getDanmakuLaneSpan,
        normalizeImageUrl,
        isMessageVisibleForSettings,
        shouldRenderAvatar,
        getRenderableMessageRuns,
        normalizeYouTubeColor,
        normalizeMessageColors,
        withCssColorAlpha,
        calculateLaneCount,
        selectAvailableLane,
        calculateDanmakuMotion,
        calculateDanmakuSpeed,
        calculateCompensatedDanmakuDuration,
        calculateReplayPlaybackRateFactor,
        isLaneCollisionSafe,
        selectCollisionSafeLane,
        calculateLaneSafeAtMs,
        findNextLaneAvailability,
        findNextLaneSpanAvailability,
        reserveLaneSpan,
        releaseLaneReservation,
        planDanmakuBatch,
        planContinuousDanmakuLaunch,
        calculateDanmakuLaunchCadence,
        calculateTimestampVisualGap,
        isRendererTargetCurrent,
        isEffectiveDisplayActive,
        getDisplayStateTransition,
        reduceDisplayState,
        getLocalizedMessage,
        getManagementBarViewModel,
        isChatStackedBelowPlayer,
        isNativeChatOpenButtonUsable,
        selectFirstUsableNativeChatButton,
        hasPositiveNativeChatCandidateGeometry,
        isChatOwnedZeroGeometryReopenCandidate,
        getNativeChatOpenCandidateRejectionReason,
        isNativeChatFrameVisible,
        canRenderDanmaku,
        isPlaybackEligible,
        isMainContentPlaybackEligible,
        classifyLiveEdgeProximity,
        reduceLivePresentationResumeGate,
        computeLivePresentationAccounting,
        calculateVideoSurfaceRect
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    global.LiveFlowOverlayCore = api;
})(typeof window !== 'undefined' ? window : globalThis);

},
"src/owner-terminal-link.js":function(module,exports,require){
'use strict';

// ISOLATED-private denial capability. It cannot create or restore acquisition.
function createOwnerTerminalLink({ document, route, port }) {
    if (!document || typeof document !== 'object' || !route || !port ||
        typeof port.disconnect !== 'function') throw Error('MISSING_ORIGINAL_BINDING');
    const originalDocument = document;
    const originalRoute = Object.freeze({ tabId: route.tabId, frameId: route.frameId, documentId: route.documentId });
    const originalPort = port, disconnect = port.disconnect;
    let source = null, spent = false;
    const producer = Object.freeze({
        bind(owner, ownerDocument, ownerRoute) {
            if (source || spent || !owner || typeof owner !== 'object' || ownerDocument !== originalDocument ||
                !ownerRoute || !['tabId', 'frameId', 'documentId'].every(key => ownerRoute[key] === originalRoute[key])) return false;
            source = owner;
            return true;
        },
        revoke(owner) {
            if (!source || source !== owner || spent) return false;
            spent = true;
            // A void native return means only that the local request returned.
            // Throw/nonvoid is UNKNOWN; never await it, retry it, or refund it.
            try { return disconnect.call(originalPort) === undefined; }
            catch { return false; }
        }
    });
    return Object.freeze({ producer });
}

module.exports = Object.freeze({ createOwnerTerminalLink });

},
"src/pending-selection.js":function(module,exports,require){
(function (global) {
    const foundations = typeof module !== 'undefined' && module.exports
        ? require('./scheduler-foundations.js')
        : global.LiveFlowSchedulerFoundations;

    const SEMANTIC_CLASSES = Object.freeze({ SPECIAL: 'SPECIAL', NORMAL: 'NORMAL' });
    const privateQueues = new WeakMap();

    function clonePendingOwner(value) {
        if (!value || typeof value.document !== 'string' || value.document.length < 1 || value.document.length > 128 ||
            typeof value.target !== 'string' || value.target.length < 1 || value.target.length > 256 ||
            !Number.isSafeInteger(value.stream) || value.stream < 1 ||
            !Number.isSafeInteger(value.lifecycle) || value.lifecycle < 0 ||
            !Number.isSafeInteger(value.revision) || value.revision < 0) return null;
        return Object.freeze({ document: value.document, stream: value.stream, target: value.target,
            lifecycle: value.lifecycle, revision: value.revision });
    }

    function samePendingOwner(a, b) {
        return Boolean(a && b && ['document', 'stream', 'target', 'lifecycle', 'revision'].every(key => a[key] === b[key]));
    }

    function classifySemanticClass(item) {
        return item?.rendererType === 'liveChatPaidMessageRenderer' ||
            item?.rendererType === 'liveChatPaidStickerRenderer'
            ? SEMANTIC_CLASSES.SPECIAL
            : SEMANTIC_CLASSES.NORMAL;
    }

    function createPendingItem({ id, enqueuedAt, rendererType, payload, footprint } = {}) {
        if ((typeof id !== 'string' && typeof id !== 'number') || !Number.isFinite(enqueuedAt) ||
            !footprint || typeof footprint !== 'object') return null;
        return Object.freeze({
            id,
            enqueuedAt,
            rendererType,
            semanticClass: classifySemanticClass({ rendererType }),
            payload,
            pendingOwner: clonePendingOwner(payload?.pendingOwner),
            footprint: Object.freeze({ ...footprint })
        });
    }

    function createSpecialPreferencePolicy() {
        return Object.freeze({
            select(candidates) {
                if (!Array.isArray(candidates) || candidates.length === 0) return null;
                return candidates.find((candidate) => candidate.item.semanticClass === SEMANTIC_CLASSES.SPECIAL) || candidates[0];
            }
        });
    }

    function createFifoPolicy() {
        return Object.freeze({
            select(candidates) {
                if (!Array.isArray(candidates) || candidates.length === 0) return null;
                return candidates.reduce((oldest, candidate) => candidate.index < oldest.index ? candidate : oldest);
            }
        });
    }

    function createPendingQueue(privateOptions = undefined) {
        const itemObserver = privateQueues.get(privateOptions);
        const items = [];
        let successfulLaunchSequence = 0;
        let scanRotationCursor = 0;
        let selectionNonce = 0;

        function enqueue(item) {
            if (itemObserver) itemObserver.assertMutable();
            if (!item || !Number.isFinite(item.enqueuedAt) || !SEMANTIC_CLASSES[item.semanticClass]) return false;
            items.push(item);
            return true;
        }

        function pruneStale(now, maxPendingAge) {
            if (itemObserver) itemObserver.assertMutable();
            if (!Number.isFinite(now) || !Number.isFinite(maxPendingAge) || maxPendingAge < 0) return Object.freeze([]);
            const dropped = [];
            while (items.length && now - items[0].enqueuedAt > maxPendingAge) {
                dropped.push(items.shift());
                if (itemObserver) itemObserver.deliverItem(dropped[dropped.length - 1], 'ITEM_REMOVED', 'PRUNE_STALE');
            }
            return Object.freeze(dropped);
        }

        function enforceHardCount(maxPendingCount) {
            if (itemObserver) itemObserver.assertMutable();
            if (!Number.isInteger(maxPendingCount) || maxPendingCount < 0) return Object.freeze([]);
            const dropped = [];
            while (items.length > maxPendingCount) {
                dropped.push(items.shift());
                if (itemObserver) itemObserver.deliverItem(dropped[dropped.length - 1], 'ITEM_REMOVED', 'HARD_COUNT');
            }
            return Object.freeze(dropped);
        }

        function relieveSaturation(maxDrops = 1) {
            if (itemObserver) itemObserver.assertMutable();
            if (!Number.isInteger(maxDrops) || maxDrops <= 0) return Object.freeze([]);
            const dropped = [];
            while (dropped.length < maxDrops) {
                // Retention is separate from launch selection: ordinary NORMAL is relieved first.
                let index = items.findIndex((item) => item.semanticClass === SEMANTIC_CLASSES.NORMAL &&
                    !['owner', 'moderator'].includes(item.payload?.message?.authorRole));
                if (index < 0) index = items.findIndex((item) => item.semanticClass === SEMANTIC_CLASSES.NORMAL);
                if (index < 0) break;
                dropped.push(items.splice(index, 1)[0]);
                if (itemObserver) itemObserver.deliverItem(dropped[dropped.length - 1], 'ITEM_REMOVED', 'SATURATION');
            }
            return Object.freeze(dropped);
        }

        function evaluate({ scanDepth, cohortMaximumItems, cohortMaximumSpan, isSafe, policy, onDiscard } = {}) {
            if (itemObserver) itemObserver.assertMutable();
            if (!Number.isInteger(scanDepth) || scanDepth <= 0 ||
                !Number.isInteger(cohortMaximumItems) || cohortMaximumItems <= 0 ||
                !Number.isFinite(cohortMaximumSpan) || cohortMaximumSpan < 0 ||
                typeof isSafe !== 'function' || !policy || typeof policy.select !== 'function' || items.length === 0) return null;

            const traversed = foundations.rotatingModularStride(items.length, Math.min(scanDepth, 5), successfulLaunchSequence + scanRotationCursor);
            const cohortIndexes = new Set(foundations.temporalCohort(items, {
                maximumItems: cohortMaximumItems,
                maximumSpan: cohortMaximumSpan
            }).map(({ index }) => index));
            const safeCandidates = [];
            const structurallyDiscarded = [];
            const inspected = new Set();
            function examine(index) {
                inspected.add(index);
                const item = items[index];
                const verdict = isSafe(item);
                if (verdict === true) safeCandidates.push(Object.freeze({ index, item, inTemporalCohort: cohortIndexes.has(index) }));
                else if (verdict?.discard === true) structurallyDiscarded.push({ item,
                    reason: verdict.reason === 'UNREPRESENTABLE_SPECIAL' ? verdict.reason : 'UNKNOWN' });
            }
            for (const index of traversed) examine(index);
            if (!safeCandidates.some(({ item, inTemporalCohort }) =>
                inTemporalCohort && item.semanticClass === SEMANTIC_CLASSES.SPECIAL)) {
                let supplementaryCount = 0;
                // Complete only the existing cohort's SPECIAL candidates, in enqueue order.
                // Queue removals remain deferred until both passes have finished.
                for (const index of cohortIndexes) {
                    if (supplementaryCount >= 5 || inspected.size >= 10) break;
                    if (inspected.has(index) || items[index].semanticClass !== SEMANTIC_CLASSES.SPECIAL) continue;
                    supplementaryCount += 1;
                    examine(index);
                    if (safeCandidates.some((candidate) => candidate.index === index)) break;
                }
            }
            if (structurallyDiscarded.length > 0) {
                const reasons = new Map();
                for (const { item, reason } of structurallyDiscarded) {
                    const index = items.indexOf(item);
                    if (index >= 0) {
                        items.splice(index, 1); reasons.set(reason, (reasons.get(reason) || 0) + 1);
                        if (itemObserver) itemObserver.deliverItem(item, 'ITEM_REMOVED', 'STRUCTURAL', null, reason);
                    }
                }
                // Publish actual terminal removals only after queue ownership has changed.
                if (typeof onDiscard === 'function') for (const [reason, count] of reasons) {
                    try { onDiscard(Object.freeze({ reason, count, pendingCount: items.length })); } catch {}
                }
            }
            if (safeCandidates.length === 0) {
                scanRotationCursor += 1;
                return null;
            }
            const cohortSafe = safeCandidates.filter((candidate) => candidate.inTemporalCohort);
            const selected = cohortSafe.length ? policy.select(cohortSafe) : createFifoPolicy().select(safeCandidates);
            if (!selected || !safeCandidates.includes(selected)) return null;
            selectionNonce += 1;
            return Object.freeze({
                token: Object.freeze({ nonce: selectionNonce, sequence: successfulLaunchSequence, item: selected.item }),
                item: selected.item,
                index: selected.index,
                inspectedCount: inspected.size
            });
        }

        function confirmSuccessfulLaunch(token) {
            if (itemObserver) itemObserver.assertMutable();
            if (!token || token.sequence !== successfulLaunchSequence || token.nonce !== selectionNonce) return false;
            const index = items.indexOf(token.item);
            if (index < 0) return false;
            const removed = items.splice(index, 1);
            successfulLaunchSequence += 1;
            scanRotationCursor = 0;
            if (itemObserver) itemObserver.deliverItem(removed[0], 'ITEM_REMOVED', 'CONFIRMED_LAUNCH', token);
            return true;
        }

        function removePendingOwner(binding) {
            if (itemObserver) itemObserver.assertMutable();
            const owner = clonePendingOwner(binding);
            if (!owner || items.some(item => !item.pendingOwner)) {
                return Object.freeze({ status: 'NOT_APPLIED_UNKNOWN', removed: Object.freeze([]) });
            }
            const removed = items.filter(item => samePendingOwner(item.pendingOwner, owner));
            if (removed.length) {
                for (let i = items.length - 1; i >= 0; i--) {
                    if (samePendingOwner(items[i].pendingOwner, owner)) items.splice(i, 1);
                }
                // Invalidate every outstanding selection; survivor order and launch credit remain unchanged.
                selectionNonce += 1;
            }
            if (itemObserver) for (const item of removed) itemObserver.deliverItem(item, 'ITEM_REMOVED', 'PENDING_OWNER');
            return Object.freeze({ status: removed.length ? 'APPLIED' : 'STALE_OR_NOT_FOUND',
                removed: Object.freeze(removed) });
        }

        return Object.freeze({
            enqueue,
            pruneStale,
            enforceHardCount,
            relieveSaturation,
            evaluate,
            confirmSuccessfulLaunch,
            removePendingOwner,
            snapshot: () => Object.freeze(items.slice()),
            successfulLaunchSequence: () => successfulLaunchSequence
        });
    }

    const api = {
        SEMANTIC_CLASSES,
        clonePendingOwner,
        samePendingOwner,
        classifySemanticClass,
        createPendingItem,
        createSpecialPreferencePolicy,
        createFifoPolicy,
        createPendingQueue
    };
    function createPrivatePendingQueue(observer) {
        const options = {};
        privateQueues.set(options, observer);
        return createPendingQueue(options);
    }
    if (typeof module !== 'undefined' && module.exports) module.exports = { ...api, createPrivatePendingQueue };
    global.LiveFlowPendingSelection = api;
})(typeof window !== 'undefined' ? window : globalThis);

},
"src/persistent-store.js":function(module,exports,require){
﻿'use strict';
// Isolated DEV Worker accounting. No refund, authority mint, expiry, or network.
const DB='liveflow-d-secure-v1-accounting',STORE='operations',GLOBAL='@global';
const same=(a,b)=>a&&b&&['tabId','frameId','documentId'].every(k=>a[k]===b[k]);
const routeOK=r=>r&&Number.isSafeInteger(r.tabId)&&r.tabId>=0&&r.frameId===0&&typeof r.documentId==='string'&&/^(?:[a-f\d]{32}|[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})$/i.test(r.documentId);
const opOK=s=>typeof s==='string'&&/^[a-f\d]{32}$/.test(s);
function createPersistentStore({indexedDB,now,incarnation=globalThis.crypto?.randomUUID?.(),report=()=>{}}){
 let lastTime=-1,clockFault=false;const resumedDelays=new Map();
 async function open(){return new Promise((resolve,reject)=>{let q;try{q=indexedDB.open(DB,1);}catch(e){reject(e);return;}q.onupgradeneeded=e=>{if(e.oldVersion!==0){q.transaction.abort();return;}q.result.createObjectStore(STORE).put({version:1,clockDomain:'WORKER_MONOTONIC_V1',active:null,schedule:null},GLOBAL);};q.onerror=q.onblocked=()=>reject(Error('DB_UNKNOWN'));q.onsuccess=()=>{const db=q.result;db.onversionchange=()=>db.close();if(db.version!==1||!db.objectStoreNames.contains(STORE)){db.close();reject(Error('SCHEMA_UNKNOWN'));return;}resolve(db);};});}
 async function transact(keys,change,trace=()=>{}){let opened=false;try{const db=await open();opened=true;return await new Promise(resolve=>{let answer='UNKNOWN_DENY',tx;try{tx=db.transaction(STORE,'readwrite',{durability:'strict'});tx.oncomplete=()=>{db.close();resolve(answer);};tx.onabort=tx.onerror=()=>{trace('DATA_STORE','ERROR_UNEXPECTED','STORE_TRANSACTION_FAILED');db.close();resolve('UNKNOWN_DENY');};if(tx.durability!=='strict'){trace('DATA_STORE','DENIED_POLICY','STORE_DURABILITY_UNAVAILABLE');tx.abort();return;}const s=tx.objectStore(STORE),rows=new Map();let remaining=keys.length;for(const key of keys){const get=s.get(key);get.onsuccess=()=>{rows.set(key,get.result);if(--remaining===0)try{answer=change(rows,(k,v)=>s.put(v,k));}catch{tx.abort();}};}}catch{trace('DATA_STORE','ERROR_UNEXPECTED','STORE_TRANSACTION_FAILED');db.close();resolve('UNKNOWN_DENY');}});}catch{trace('DATA_STORE','ERROR_UNEXPECTED',opened?'STORE_TRANSACTION_FAILED':'STORE_OPEN_FAILED');return 'UNKNOWN_DENY';}}
 const key=(r,g,o)=>JSON.stringify([r.tabId,r.frameId,r.documentId,g,o]);
 function clock(g){let t;try{t=now();}catch{clockFault=true;return null;}if(clockFault||typeof incarnation!=='string'||!incarnation||!Number.isFinite(t)||t<0||t<lastTime||g?.version!==1||g.clockDomain!=='WORKER_MONOTONIC_V1'||!(g.active===null||typeof g.active==='string')||!(g.schedule===null||g.schedule&&typeof g.schedule.id==='string'&&typeof g.schedule.incarnation==='string'&&Number.isFinite(g.schedule.at)&&g.schedule.at>=0&&Number.isSafeInteger(g.schedule.delay)&&g.schedule.delay>=0)){clockFault=true;return null;}lastTime=t;return t;}
 function ready(g,t){const s=g.schedule;if(!s)return true;if(s.incarnation===incarnation)return t-s.at>=s.delay;
  // A new lifetime cannot interpret old performance timestamps. Re-observe the
  // full RESPONSE-derived delay on this lifetime, never release an active slot.
  if(!resumedDelays.has(s.id))resumedDelays.set(s.id,t);return t-resumedDelays.get(s.id)>=s.delay;
 }
 async function data({route,operationId},trace=()=>{}){if(!routeOK(route)||!opOK(operationId)){trace('DATA_STORE','DENIED_POLICY','STORE_ROUTE_INVALID');return 'UNKNOWN_DENY';}const k=key(route,operationId,'DATA');return transact([GLOBAL,k],(rows,put)=>{if(clock(rows.get(GLOBAL))===null){trace('DATA_STORE','UNKNOWN','STORE_METADATA_INVALID');return 'UNKNOWN_DENY';}if(rows.get(k)!==undefined){trace('DATA_STORE','DENIED_POLICY','STORE_DUPLICATE');return 'ALREADY_SPENT';}put(k,{version:1,kind:'DATA',route:{...route},generation:operationId,state:'SPENT'});return 'COMMITTED';},trace);}
 function bound(route,generation){if(!routeOK(route)||!opOK(generation))return null;
  const valid=r=>r?.version===1&&r.kind==='READ'&&r.state==='SPENT'&&r.generation===generation&&same(r.route,route);
  function operationKey(operation){return typeof operation==='string'&&operation.length>0&&operation.length<=256?key(route,generation,operation):null;}
  async function finish(operation,action,delay){const k=operationKey(operation);if(!k)return 'UNKNOWN_DENY';return transact([GLOBAL,k],(rows,put)=>{const g=rows.get(GLOBAL),t=clock(g),row=rows.get(k);if(t===null||!valid(row)||g.active!==k)return 'UNKNOWN_DENY';
   if(action==='BEGIN'){if(row.stage!=='RESERVED'||row.incarnation!==incarnation)return 'ALREADY_SPENT';put(k,{...row,stage:'DISPATCHING',classification:'EMISSION_UNKNOWN'});return 'COMMITTED';}
   if(action==='NO_EMISSION'){if(row.stage!=='RESERVED')return 'UNKNOWN_DENY';put(k,{...row,stage:'CLOSED',classification:'NO_EMISSION_PROVEN'});put(GLOBAL,{...g,active:null});return 'COMMITTED';}
   if(action==='SETTLE'){if(row.stage!=='DISPATCHING'||!Number.isSafeInteger(delay)||delay<0)return 'UNKNOWN_DENY';put(k,{...row,stage:'CLOSED',classification:'LOCAL_SETTLED_REMOTE_UNKNOWN'});put(GLOBAL,{...g,active:null,schedule:{id:k,incarnation,at:t,delay}});return 'COMMITTED';}
   if(action==='UNKNOWN'){if(row.stage==='DISPATCHING'||row.stage==='UNKNOWN')report('READ_SETTLEMENT','UNKNOWN','POST_BEGIN_UNKNOWN');put(k,{...row,stage:'UNKNOWN',classification:'EMISSION_UNKNOWN'});return 'UNKNOWN_DENY';}
   return 'UNKNOWN_DENY';
  });}
  return Object.freeze({
   async claim({key:operation}){const k=operationKey(operation);if(!k)return 'UNKNOWN_DENY';const d=key(route,generation,'DATA');return transact([GLOBAL,d,k],(rows,put)=>{const g=rows.get(GLOBAL),t=clock(g),data=rows.get(d);if(t===null||data?.version!==1||data.kind!=='DATA'||data.state!=='SPENT'||data.generation!==generation||!same(data.route,route)){report('DATA_STORE','UNKNOWN',t===null?'STORE_METADATA_INVALID':data===undefined?'DATA_RECORD_ABSENT':'DATA_RECORD_MISMATCH');return 'UNKNOWN_DENY';}if(rows.get(k)!==undefined)return 'ALREADY_SPENT';if(g.active!==null||!ready(g,t))return 'NO_DEBIT';put(k,{version:1,kind:'READ',route:{...route},generation,state:'SPENT',stage:'RESERVED',incarnation,classification:'LOCAL_FLIGHT_ACTIVE'});put(GLOBAL,{...g,active:k});return 'COMMITTED';});},
   beforeDispatch:({key})=>finish(key,'BEGIN'),noEmission:({key})=>finish(key,'NO_EMISSION'),
   settle:({key,delay})=>finish(key,'SETTLE',delay),unknown:operation=>finish(operation,'UNKNOWN'),
   async classify(operation){const k=operationKey(operation);if(!k)return 'EMISSION_UNKNOWN';return transact([k],rows=>{const row=rows.get(k);return valid(row)&&['NO_EMISSION_PROVEN','LOCAL_FLIGHT_ACTIVE','LOCAL_SETTLED_REMOTE_UNKNOWN','EMISSION_UNKNOWN'].includes(row.classification)?row.classification:'EMISSION_UNKNOWN';});}
  });
 }
 async function nextWakeDelay(){return transact([GLOBAL],rows=>{const g=rows.get(GLOBAL),t=clock(g);if(t===null||g.active!==null)return null;if(!g.schedule)return 0;const s=g.schedule;if(s.incarnation===incarnation)return Math.max(0,s.delay-(t-s.at));if(!resumedDelays.has(s.id))resumedDelays.set(s.id,t);return Math.max(0,s.delay-(t-resumedDelays.get(s.id)));});}
 return Object.freeze({data,bound,nextWakeDelay});
}
module.exports=Object.freeze({createPersistentStore,DB,STORE});

},
"src/phase5-tuning.js":function(module,exports,require){
(function (global) {
    const overlap = typeof module !== 'undefined' && module.exports ? require('./normal-overlap-policy.js') : global.LiveFlowNormalOverlapPolicy;
    const BASELINE = Object.freeze({
        fontSize: 24, lineHeight: 32, laneGap: 4,
        laneBandFractions: Object.freeze({ UPPER: 0.25, UPPER_TO_MID: 0.5, BROAD: 0.75, FULL_SAFE: 1 }),
        collisionAllowances: Object.freeze({
            CONSERVATIVE: Object.freeze({ nominalGap: 24, hardMinimumSeparation: -24, maxCatchUpRatio: 0.15, maxOverlapDuration: 0.15, maxOverlapDepthRatio: 0.08, minimumVisibleFraction: 0.92 }),
            LIMITED_CATCH_UP: Object.freeze({ nominalGap: 24, hardMinimumSeparation: -24, maxCatchUpRatio: 0.3, maxOverlapDuration: 0.3, maxOverlapDepthRatio: 0.12, minimumVisibleFraction: 0.88 }),
            BOUNDED_OVERLAP: Object.freeze({ nominalGap: 24, hardMinimumSeparation: -24, maxCatchUpRatio: 0.5, maxOverlapDuration: 0.5, maxOverlapDepthRatio: 0.18, minimumVisibleFraction: 0.82 }),
            MAXIMUM_READABLE_RESCUE: Object.freeze({ nominalGap: 24, hardMinimumSeparation: -24, maxCatchUpRatio: 0.7, maxOverlapDuration: 0.7, maxOverlapDepthRatio: 0.24, minimumVisibleFraction: 0.76 })
        }),
        minimumSpeed: 120, maximumSpeed: 240,
        lengthVelocity: Object.freeze({ mediumWidthRatio: 0.25, longWidthRatio: 0.6, veryLongWidthRatio: 1, mediumMultiplier: 1, longMultiplier: 1, veryLongMultiplier: 1 }),
        specialMaximumWidthFraction: 0.9, specialMaximumWidthPx: 960, specialMinimumBodyFontSize: 12
    });

    const CURRENT = Object.freeze({
        fontSize: 28, lineHeight: 32, laneGap: 0,
        laneBandFractions: Object.freeze({ UPPER: 0.25, UPPER_TO_MID: 0.55, BROAD: 0.95, FULL_SAFE: 1 }),
        interleavedAnchorStride: Object.freeze({ NORMAL: 0, COMPACT: 0, DENSE: 1, MAX_READABLE: 1 }),
        collisionAllowances: Object.freeze({
            CONSERVATIVE: Object.freeze({ nominalGap: 24, hardMinimumSeparation: -24, maxCatchUpRatio: 0.15, maxOverlapDuration: 0.15, maxOverlapDepthRatio: 0.08, minimumVisibleFraction: 0.92 }),
            LIMITED_CATCH_UP: Object.freeze({ nominalGap: 16, hardMinimumSeparation: -24, maxCatchUpRatio: 0.72, maxOverlapDuration: 0.65, maxOverlapDepthRatio: 0.25, minimumVisibleFraction: 0.75 }),
            BOUNDED_OVERLAP: Object.freeze({ nominalGap: 4, hardMinimumSeparation: -24, maxCatchUpRatio: 0.95, maxOverlapDuration: 1.4, maxOverlapDepthRatio: 0.32, minimumVisibleFraction: 0.68 }),
            MAXIMUM_READABLE_RESCUE: Object.freeze({ nominalGap: 0, hardMinimumSeparation: -24, maxCatchUpRatio: 1, maxOverlapDuration: 1.4, maxOverlapDepthRatio: 0.4, minimumVisibleFraction: 0.6 })
        }),
        minimumSpeed: 132, maximumSpeed: 340,
        lengthVelocity: Object.freeze({ mediumWidthRatio: 0.25, longWidthRatio: 0.6, veryLongWidthRatio: 1, shortMultiplier: 1.08, mediumMultiplier: 1.1, longMultiplier: 1.24, veryLongMultiplier: 1.45, extremeMultiplier: 1.62 }),
        specialMaximumWidthFraction: 0.98, specialMaximumWidthPx: 1400, specialMinimumBodyFontSize: 10.5,
        normalOverlapPolicy: overlap.C
    });

    function applyLengthAwareVelocity(baseVelocity, measuredWidth, surfaceWidth, policy, maximumSpeed) {
        if (![baseVelocity, measuredWidth, surfaceWidth, maximumSpeed].every(Number.isFinite) || baseVelocity <= 0 || measuredWidth <= 0 || surfaceWidth <= 0 || maximumSpeed <= 0 || !policy) return null;
        const ratio = measuredWidth / surfaceWidth;
        let multiplier = policy.shortMultiplier || 1;
        if (ratio >= policy.veryLongWidthRatio * 1.5) multiplier = policy.extremeMultiplier || policy.veryLongMultiplier;
        else if (ratio >= policy.veryLongWidthRatio) multiplier = policy.veryLongMultiplier;
        else if (ratio >= policy.longWidthRatio) multiplier = policy.longMultiplier;
        else if (ratio >= policy.mediumWidthRatio) multiplier = policy.mediumMultiplier;
        return Math.min(maximumSpeed, baseVelocity * multiplier);
    }

    function stableOrigin(value, count) {
        if (!Number.isInteger(count) || count <= 0) return 0;
        const text = typeof value === 'string' ? value : '';
        let hash = 0;
        for (let index = 0; index < text.length; index += 1) hash = (hash * 33 + text.charCodeAt(index)) >>> 0;
        return hash % count;
    }

    function rankLanePlacements(candidates, activeComments, preferredSeed = '') {
        if (!Array.isArray(candidates) || !Array.isArray(activeComments)) return Object.freeze([]);
        const activeByAnchor = new Map();
        for (const active of activeComments) {
            if (!Number.isInteger(active?.anchorIndex) || !Number.isFinite(active.x) || !Number.isFinite(active.width)) continue;
            const current = activeByAnchor.get(active.anchorIndex);
            if (!current || active.x + active.width > current.x + current.width) activeByAnchor.set(active.anchorIndex, active);
        }
        const origin = stableOrigin(preferredSeed, Math.max(1, candidates.length));
        return Object.freeze(candidates.map((candidate, ordinal) => {
            const active = activeByAnchor.get(candidate.anchorIndex);
            const gap = active && Number.isFinite(candidate.rectangle?.x) ? candidate.rectangle.x - (active.x + active.width) : Infinity;
            return { candidate, ordinal, fillBehind: Number.isFinite(gap) && gap >= 0, residualGap: gap,
                phaseDistance: (ordinal - origin + candidates.length) % Math.max(1, candidates.length) };
        }).sort((left, right) => Number(right.fillBehind) - Number(left.fillBehind) ||
            left.residualGap - right.residualGap || left.phaseDistance - right.phaseDistance || left.ordinal - right.ordinal)
            .map(({ candidate }) => candidate));
    }

    function rankDensityRescuePlacements(primaryCandidates, secondaryCandidates, expansionCandidates, activeComments, preferredSeed, density, preferInterleaved = false) {
        const primary = rankLanePlacements(primaryCandidates, activeComments, preferredSeed);
        const secondary = rankLanePlacements(secondaryCandidates, activeComments, preferredSeed);
        const expansion = rankLanePlacements(expansionCandidates, activeComments, preferredSeed);
        if (preferInterleaved && ['DENSE', 'MAX_READABLE'].includes(density)) return Object.freeze([
            ...secondary, ...primary, ...expansion
        ]);
        if (density === 'COMPACT') return Object.freeze([...primary, ...secondary, ...expansion]);
        if (density === 'DENSE') return Object.freeze([
            ...rankLanePlacements([...primaryCandidates, ...secondaryCandidates], activeComments, preferredSeed),
            ...expansion
        ]);
        return rankLanePlacements([...primaryCandidates, ...secondaryCandidates, ...expansionCandidates], activeComments, preferredSeed);
    }

    function buildSyntheticTuningMatrix(config, { surfaceWidth = 1280, surfaceHeight = 360, captionReserve = 2 } = {}) {
        if (!config || !Number.isFinite(surfaceWidth) || !Number.isFinite(surfaceHeight) || surfaceWidth <= 0 || surfaceHeight <= 0) return null;
        const safeLanes = Math.max(0, Math.floor(surfaceHeight / (config.lineHeight + config.laneGap)) - captionReserve);
        const scenarios = [
            ['low', 'NORMAL', 'UPPER', 'CONSERVATIVE', 8],
            ['medium', 'COMPACT', 'UPPER_TO_MID', 'LIMITED_CATCH_UP', 18],
            ['high', 'DENSE', 'BROAD', 'BOUNDED_OVERLAP', 36],
            ['burst', 'MAX_READABLE', 'FULL_SAFE', 'MAXIMUM_READABLE_RESCUE', 60]
        ].map(([name, density, band, allowanceName, arrivals]) => {
            const lanes = Math.min(safeLanes, Math.max(1, Math.ceil(safeLanes * config.laneBandFractions[band])));
            const allowance = config.collisionAllowances[allowanceName];
            const stride = config.interleavedAnchorStride?.[density] || 0;
            const interleavedLaneUsage = stride > 0 ? Math.floor(Math.max(0, lanes - 1) / stride) : 0;
            const anchors = lanes + interleavedLaneUsage;
            const rescueCapacity = Math.floor(anchors * 2 * (1 + allowance.maxCatchUpRatio * 0.5 + allowance.maxOverlapDepthRatio));
            const launchCount = Math.min(arrivals, rescueCapacity);
            const rejected = Math.max(0, arrivals - launchCount);
            const noSafeLaneCount = Math.max(0, rejected - Math.ceil(anchors / 2));
            const collisionBlockedCount = rejected - noSafeLaneCount;
            const fillBehindSuccessCount = Math.min(launchCount, Math.floor(launchCount * Math.min(0.8, allowance.maxCatchUpRatio + 0.1)));
            return Object.freeze({ name, arrivals, launchCount, staleDropCount: noSafeLaneCount,
                collisionBlockedCount, noSafeLaneCount, laneUsageSpread: lanes / Math.max(1, safeLanes), interleavedLaneUsage,
                fillBehindSuccessCount, verticalExpansionCount: launchCount - fillBehindSuccessCount,
                averageTrailingGapUtilization: launchCount ? fillBehindSuccessCount / launchCount : 0 });
        });
        const widths = Object.freeze({ short: 160, medium: 360, long: 720, veryLong: 1100 });
        const occupancy = Object.fromEntries(Object.entries(widths).map(([name, width]) => {
            const base = Math.min(config.maximumSpeed, Math.max(config.minimumSpeed, (surfaceWidth + width) / 10));
            const velocity = applyLengthAwareVelocity(base, width, surfaceWidth, config.lengthVelocity, config.maximumSpeed);
            return [name, Object.freeze({ velocity, relativeOccupancy: (surfaceWidth + width) / velocity })];
        }));
        const specialWidths = [320, 1200, 2100];
        const maximumWidth = Math.min(surfaceWidth * config.specialMaximumWidthFraction, config.specialMaximumWidthPx);
        const minimumScale = config.specialMinimumBodyFontSize / config.fontSize;
        const unrepresentableSpecialCount = specialWidths.filter((width) => width * minimumScale > maximumWidth).length;
        const high = scenarios.find(({ name }) => name === 'high');
        const longOccupancy = occupancy.long.relativeOccupancy;
        const baselineOccupancy = 10;
        const longNormalLaunchRate = Math.min(1, high.launchCount / high.arrivals * baselineOccupancy / longOccupancy);
        const longSpecialLaunchRate = Math.max(0, longNormalLaunchRate * (1 - unrepresentableSpecialCount / specialWidths.length));
        return Object.freeze({ scenarios: Object.freeze(scenarios), occupancy: Object.freeze(occupancy),
            unrepresentableSpecialCount, longNormalLaunchRate, longSpecialLaunchRate,
            longDropCauses: Object.freeze({ UNREPRESENTABLE: unrepresentableSpecialCount, STALE: high.staleDropCount,
                COLLISION_BLOCKED: high.collisionBlockedCount, NO_SAFE_LANE: high.noSafeLaneCount, OTHER: 0 }) });
    }

    const api = Object.freeze({ BASELINE, CURRENT, applyLengthAwareVelocity, rankLanePlacements, rankDensityRescuePlacements, buildSyntheticTuningMatrix });
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    global.LiveFlowPhase5Tuning = api;
})(typeof window !== 'undefined' ? window : globalThis);

},
"src/private-lifetime.js":function(module,exports,require){
'use strict';

// Dormant diagnostic lifetime only. Never authorizes or cancels Product work.
function createPrivateLifetime({ collector, ownerPort, pendingView }) {
    if (typeof collector?.connectLifetime !== 'function' || typeof ownerPort?.readLifetime !== 'function' ||
        typeof pendingView?.connectLifetime !== 'function') return null;
    const evidence = collector.connectLifetime();
    if (!evidence) return null;
    const certificates = new WeakMap(), closedScopes = new WeakMap();
    let ownerClosed = null, busy = false, fault = false;
    const readCertificate = certificate => certificates.get(certificate) || null;
    const pending = pendingView.connectLifetime(readCertificate);
    if (!pending) return null;
    const state = (kind, value, reason, extra = {}) => Object.freeze({ kind, state: value, reason, ...extra });
    function ownerSource(domain) {
        let source;
        try { source = ownerPort.readLifetime(); } catch (_) { return null; }
        if (!source || !domain || typeof source.phase !== 'string' || source.phase.length === 0 ||
            source.owner !== domain.owner || source.document !== domain.document ||
            source.binding !== domain.binding || !['inFlight','delivering','readTimerPending','deadlinePending','bootstrapPending','pendingFault',
                'pendingDelivery','terminalizing','terminalFinalized']
                .every(key => typeof source[key] === 'boolean')) return null;
        return source;
    }
    function clearStock(projection) {
        return projection.ledger?.valid === true && projection.ledger.lostUnaccounted === 0 && projection.ledger.overflowUnaccounted === 0 &&
            ['temporalRetained','dueRetained','futureQueued','bridgeRetained','pendingRetained',
                'schedulerRetained','launchRetained','rendererRetained'].every(key => projection.observedCounts[key] === 0);
    }
    function scope(handle) {
        const source = pending.inspect(handle);
        if (!source) return state('SCOPE', 'UNKNOWN', 'UNRECOGNIZED_SCOPE');
        const closed = closedScopes.get(handle);
        if (!source.retained) return state('SCOPE', closed ? 'EVICTED_CLOSED' : 'EVICTED_INCOMPLETE', 'ARCHIVE_EVICTED',
            { scope: handle, certificate: closed?.certificate || null });
        if (closed) return closed;
        if (busy || evidence.isDelivering()) return state('SCOPE', 'WAITING', 'SOURCE_DELIVERY_PENDING', { scope: handle });
        busy = true;
        try {
            const candidate = evidence.scope(handle);
            if (evidence.recognize(candidate) !== candidate || !candidate.known || !candidate.covered || fault || source.sourceFault)
                return state('SCOPE', 'INCOMPLETE', 'SOURCE_EVIDENCE_INCOMPLETE', { scope: handle });
            const original = pending.recognizeOriginalLease(candidate.lease);
            const lifecycle = ownerSource(candidate.domain);
            if (!lifecycle || original !== candidate.association || original.scope !== handle ||
                original.document !== source.original.document || original.pendingOwner !== source.pendingOwner ||
                candidate.domain.document !== source.original.document ||
                candidate.domain.binding.targetId !== source.original.targetId ||
                candidate.domain.binding.lifecycle !== source.original.lifecycle ||
                candidate.domain.binding.revision !== source.original.revision)
                return state('SCOPE', 'INCOMPLETE', 'ORIGINAL_BINDING_UNKNOWN', { scope: handle });
            if (lifecycle.pendingFault) return state('SCOPE', 'INCOMPLETE', 'OWNER_PENDING_FAULT', { scope: handle });
            if (lifecycle.pendingDelivery || lifecycle.terminalizing)
                return state('SCOPE', 'WAITING', 'SOURCE_FINALIZATION_PENDING', { scope: handle });
            if (lifecycle.phase === 'TERMINAL' && !lifecycle.terminalFinalized)
                return state('SCOPE', 'INCOMPLETE', 'OWNER_TERMINAL_FAILURE', { scope: handle });
            if (!source.terminal) return state('SCOPE', 'OPEN', 'SCOPE_NOT_TERMINAL', { scope: handle });
            if (!source.pendingFinalized || !source.pendingProof)
                return state('SCOPE', 'WAITING', 'PENDING_REMOVAL_UNRESOLVED', { scope: handle });
            if (!source.removalReady || !['VERIFIED','EMPTY_VERIFIED'].includes(source.pendingProof.proof))
                return state('SCOPE', 'INCOMPLETE', 'PENDING_REMOVAL_INCOMPLETE', { scope: handle });
            if (!candidate.terminalComplete || !clearStock(candidate.projection))
                return state('SCOPE', 'WAITING', 'ORIGINAL_TERMINAL_OBLIGATIONS_REMAIN', { scope: handle, unresolved: candidate.unresolved });
            const certificate = Object.freeze({});
            certificates.set(certificate, Object.freeze({ scope: handle, document: original.document,
                pendingOwner: original.pendingOwner, owner: candidate.domain.owner, valid: true,
                sourceCandidate: candidate, pendingProof: source.pendingProof }));
            if (!pending.commit(handle, certificate)) return state('SCOPE', 'INCOMPLETE', 'SOURCE_CLOSE_REJECTED', { scope: handle });
            const closedState = state('SCOPE', 'CLOSED', 'SOURCE_QUALIFIED_COMPLETE', { scope: handle, certificate,
                pendingProof: source.pendingProof.proof, ledger: candidate.projection.ledger });
            closedScopes.set(handle, closedState); return closedState;
        } catch (_) { fault = true; return state('SCOPE', 'INCOMPLETE', 'LIFETIME_FAULT', { scope: handle }); }
        finally { busy = false; }
    }
    function owner() {
        if (ownerClosed) return ownerClosed;
        if (busy || evidence.isDelivering()) return state('OWNER', 'WAITING', 'SOURCE_DELIVERY_PENDING');
        try {
            const candidate = evidence.owner(), lifecycle = ownerSource(candidate.domain);
            if (evidence.recognize(candidate) !== candidate || !lifecycle) return state('OWNER', 'INCOMPLETE', 'OWNER_BINDING_UNKNOWN');
            if (lifecycle.phase === 'TERMINAL' &&
                (lifecycle.inFlight || lifecycle.delivering || lifecycle.readTimerPending || lifecycle.deadlinePending || lifecycle.bootstrapPending ||
                    lifecycle.pendingDelivery || lifecycle.terminalizing))
                return state('OWNER', 'WAITING', 'OWNER_FINALIZATION_PENDING');
            if (lifecycle.phase === 'TERMINAL' && !lifecycle.terminalFinalized) return state('OWNER', 'INCOMPLETE', 'OWNER_TERMINAL_FAILURE');
            if (fault || lifecycle.pendingFault || !candidate.covered) return state('OWNER', 'INCOMPLETE', 'OWNER_EVIDENCE_INCOMPLETE');
            const archive = pending.archiveStatus();
            if (archive.sourceFault || archive.discardedIncomplete !== 0) return state('OWNER', 'INCOMPLETE', 'INCOMPLETE_ARCHIVE_HISTORY');
            if (lifecycle.phase !== 'TERMINAL') return state('OWNER', lifecycle.inFlight ? 'WAITING' : 'OPEN', 'OWNER_NOT_TERMINAL');
            for (const handle of pending.list()) {
                const original = scope(handle);
                if (!['CLOSED','EVICTED_CLOSED'].includes(original.state))
                    return state('OWNER', original.state === 'INCOMPLETE' || original.state === 'EVICTED_INCOMPLETE' ? 'INCOMPLETE' : 'WAITING', 'ORIGINAL_SCOPE_UNRESOLVED');
            }
            if (!candidate.terminalComplete || !clearStock(candidate.projection)) return state('OWNER', 'WAITING', 'OWNER_TERMINAL_OBLIGATIONS_REMAIN');
            const certificate = Object.freeze({});
            certificates.set(certificate, Object.freeze({ owner: candidate.domain.owner, document: candidate.domain.document,
                scope: null, pendingOwner: null, valid: true, sourceCandidate: candidate }));
            ownerClosed = state('OWNER', 'CLOSED', 'SOURCE_QUALIFIED_COMPLETE', { certificate, ledger: candidate.projection.ledger });
            return ownerClosed;
        } catch (_) { fault = true; return state('OWNER', 'INCOMPLETE', 'LIFETIME_FAULT'); }
    }
    function archives() {
        const entries = pending.list().filter(handle => pending.inspect(handle)?.retained).map(scope);
        const history = pending.archiveStatus();
        return Object.freeze({ entries: Object.freeze(entries), discardedIncomplete: history.discardedIncomplete,
            incomplete: fault || history.sourceFault || history.discardedIncomplete > 0 });
    }
    return Object.freeze({ scope, owner, archives, recognizeCertificate: readCertificate });
}
module.exports = Object.freeze({ createPrivateLifetime });

},
"src/private-pending-scope.js":function(module,exports,require){
'use strict';

(function () {
// Dormant extension-private composition. Dependencies are the actual existing
// pending-selection, scheduler-runtime and diagnostic-scope-core implementations.
// No browser listener, public ACK parser or renderer teardown is registered here.
function createPrivatePendingScope({ document, route, targetId, lifecycle, revision,
    pending, scopeCore, createRuntime, runtimeOptions, runtimeGenerations = false, readRuntimeCoverage,
    terminalPath = 'LEGACY' }) {
    let documentId;
    if (!['LEGACY', 'DEFERRED_PRIVATE'].includes(terminalPath) ||
        !document || typeof document !== 'object' || !route || route.frameId !== 0 ||
        !Number.isSafeInteger(route.tabId) || route.tabId < 0 || typeof route.documentId !== 'string' ||
        !(documentId = route.documentId,
            /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(documentId) ||
            (typeof documentId === 'string' && /^[0-9A-Fa-f]{32}$/.test(documentId) && !/^0{32}$/.test(documentId))) ||
        ![lifecycle, revision].every(n => Number.isSafeInteger(n) && n >= 0) ||
        typeof targetId !== 'string' || typeof pending?.clonePendingOwner !== 'function' ||
        typeof pending.samePendingOwner !== 'function' || typeof scopeCore?.createScopes !== 'function' ||
        typeof createRuntime !== 'function') return null;
    const original = Object.freeze({ document, documentId: route.documentId, tabId: route.tabId,
        targetId, lifecycle, revision, terminalPath });
    const records = new Map(), operations = new Map();
    let runtime, scopes = null, connected = false, stream = 0, current = null, applying = null, collectorFault = false;
    let lifetimeReader = null;
    let productDepth = 0, productTerminal = false, draining = false, resuming = false, mutationUnknown = false, receiving = false;
    const productMutationFence = Object.freeze({
        // Immutable original producer choice, established before createRuntime.
        // This is not terminal-time activation or diagnostic participation.
        participates: () => original.terminalPath === 'DEFERRED_PRIVATE',
        enter() { if (!Number.isSafeInteger(++productDepth)) mutationUnknown = true; },
        leave() {
            if (productDepth < 1) { mutationUnknown = true; return; }
            productDepth--;
            if (productDepth || draining || resuming || mutationUnknown) return;
            let firstError, failed = false;
            // A presentation clear may itself cause a genuine terminal request.
            // The second terminal pass visits only unattempted queued work.
            for (const drain of [drainTerminalRemovals, drainPresentationClears, drainTerminalRemovals]) {
                try { drain(); } catch (error) { if (!failed) { firstError = error; failed = true; } }
            }
            if (failed) throw firstError;
            if (typeof runtime?.resumeArms === 'function') {
                resuming = true;
                try { runtime.resumeArms(); }
                finally { resuming = false; }
            }
        },
        active: () => productTerminal,
        quiescent: () => productDepth === 0 && !mutationUnknown,
        presentationBlocked: () => mutationUnknown || [...records.values()].some(record =>
            record.presentationClear && !['APPLIED', 'STALE_OR_NOT_FOUND', 'SUPERSEDED_BY_TERMINAL'].includes(record.presentationClear.result?.status)),
        mayArm: () => !mutationUnknown && !draining && ![...operations.values()].some(op =>
            op.queued || (op.product && op.result && !['APPLIED', 'STALE_OR_NOT_FOUND'].includes(op.result.status)))
    });
    const countValid = n => Number.isSafeInteger(n) && n >= 0;
    const sameItems = (a, b) => a.length === b.length && a.every((item, i) => item === b[i]);
    function observe(event) {
        if (event.type === 'PENDING_OWNER_REMOVED') {
            if (!applying || !pending.samePendingOwner(event.pendingOwner, applying.record.binding) ||
                event.reason !== 'FAIL_CLOSED' || !countValid(event.count) || event.count < 1 || (!runtimeGenerations && applying.events !== 0)) {
                collectorFault = true;
            } else { applying.events++; applying.observed += event.count; if (!countValid(applying.observed)) collectorFault = true; }
        }
        try { if (typeof runtimeOptions?.observe === 'function') runtimeOptions.observe(event); }
        catch { collectorFault = true; }
    }
    try { runtime = createRuntime({ ...runtimeOptions, observe, productMutationFence }); }
    catch { return null; }
    if (!runtime || typeof runtime.removePendingOwner !== 'function' || !runtime.queue ||
        typeof runtime.queue.snapshot !== 'function' || typeof runtime.status !== 'function') return null;

    function matching(items, binding) { return items.filter(item => pending.samePendingOwner(item.pendingOwner, binding)); }
    function scopeEvent(record, kind) {
        scopes.receive({ diagnosticScopeEpoch: record.epoch, pageLifecycleGeneration: original.lifecycle,
            diagnosticSequence: ++record.sequence, diagnosticTerminal: kind === 'TERMINAL', kind });
    }
    let devIssueAttempted=false,devIssuanceClosed=false,devBinding=null,devZero=null;
    const devReceipts=new WeakMap();
    function open() {
        if(devIssuanceClosed)return null;
        devIssueAttempted=true;
        if (arguments.length || !connected || current || records.size >= 64) { collectorFault = true; return null; }
        const binding = pending.clonePendingOwner({ document: original.documentId, target: original.targetId,
            lifecycle: original.lifecycle, revision: original.revision, stream: ++stream });
        if (!binding) { collectorFault = true; return null; }
        const handle = Object.freeze({});
        const record = { binding, terminalPath: original.terminalPath, epoch: 0, sequence: 0, terminal: false, operation: null,
            proof: 'UNKNOWN', removed: 0, observed: 0, removalReady: false, accounting: null };
        if (!scopes) {
            scopes = scopeCore.createScopes(original.lifecycle, record, () => {}, {
                maximumBuffered: 64, maximumArchives: 8,
                // M3a proves pending removal only. No fabricated ten-stage
                // ledger can make this terminal archive CLOSED before M3b.
                closureReady: r => r.sealed === true || (r.removalReady && r.accounting !== null && !collectorFault),
                closureValid: r => r.sealed === true || (r.removalReady && r.accounting?.valid === true && !collectorFault)
            });
        } else record.epoch = scopes.open(original.lifecycle, record);
        records.set(handle, record); current = handle; scopeEvent(record, 'OPEN');
        return handle;
    }
    function retire(handle) {
        const record = records.get(handle);
        if (!record) return null;
        if (record.operation) return record.operation;
        if (operations.size >= 64) { collectorFault = true; return null; }
        const token = Object.freeze({});
        record.terminal = true; record.operation = token;
        if (current === handle) current = null;
        operations.set(token, { record, result: null, events: 0, observed: 0, running: false });
        return token;
    }
    function remove(token, privateRemoval = false) {
        const operation = operations.get(token);
        if (!operation) return Object.freeze({ status: 'NOT_APPLIED_UNKNOWN', count: 0, proof: 'UNKNOWN' });
        if (operation.result) return Object.freeze({ status: 'DUPLICATE', originalStatus: operation.result.status,
            count: 0, originalCount: operation.result.count, proof: operation.result.proof });
        if (operation.running) return Object.freeze({ status: 'IN_PROGRESS', count: 0, proof: 'UNKNOWN' });
        if (applying) {
            operation.result = Object.freeze({ status: 'FAILED', count: 0, proof: 'INCOMPLETE' });
            operation.record.proof = 'INCOMPLETE';
            scopeEvent(operation.record, 'TERMINAL');
            return operation.result;
        }
        const record = operation.record;
        let result = { status: 'FAILED', count: null }, proof = 'INCOMPLETE', cleanupError, cleanupThrew = false;
        operation.running = true; applying = operation;
        try {
            const before = runtime.queue.snapshot(), selected = matching(before, record.binding);
            const credit = runtime.queue.successfulLaunchSequence();
            result = runtime.removePendingOwner(record.binding);
            const after = runtime.queue.snapshot(), expected = before.filter(item => !selected.includes(item));
            const positive = result?.status === 'APPLIED' && result.count > 0 && result.count === selected.length &&
                (runtimeGenerations ? operation.events > 0 : operation.events === 1) && operation.observed === result.count;
            const empty = result?.status === 'STALE_OR_NOT_FOUND' && result.count === 0 && selected.length === 0 &&
                operation.events === 0 && operation.observed === 0;
            if (runtimeGenerations && (typeof readRuntimeCoverage !== 'function' || readRuntimeCoverage() !== true)) collectorFault = true;
            if (countValid(result?.count) && (positive || empty) && !collectorFault &&
                matching(after, record.binding).length === 0 && sameItems(after, expected) &&
                runtime.queue.successfulLaunchSequence() === credit) {
                proof = positive ? 'VERIFIED' : 'EMPTY_VERIFIED';
                record.removalReady = true; record.removed = result.count; record.observed = operation.observed;
            }
        } catch (error) { collectorFault = true; result = { status: 'FAILED', count: null };
            cleanupError = error; cleanupThrew = true; }
        finally { applying = null; operation.running = false; }
        operation.result = Object.freeze({ status: typeof result?.status === 'string' ? result.status : 'FAILED',
            count: countValid(result?.count) ? result.count : null, proof });
        record.removed = operation.result.count; record.observed = operation.observed;
        record.proof = proof;
        scopeEvent(record, 'TERMINAL'); scopes.reconcile();
        if (privateRemoval && cleanupThrew) throw cleanupError;
        return operation.result;
    }
    function terminal(handle) { const token = retire(handle); return remove(token); }
    function requestTerminal(handle) {
        if (original.terminalPath !== 'DEFERRED_PRIVATE') return Object.freeze({ status: 'NOT_APPLIED_UNKNOWN' });
        productTerminal = true;
        const token = retire(handle), operation = operations.get(token);
        if (!operation) return Object.freeze({ status: 'NOT_APPLIED_UNKNOWN' });
        if (operation.result || operation.running) return remove(token);
        operation.product = true; operation.queued = true;
        if (productDepth || draining || mutationUnknown || typeof runtime.mutationQuiescent !== 'function' ||
            !runtime.mutationQuiescent()) return Object.freeze({ status: 'DEFERRED' });
        drainTerminalRemovals();
        return operation.result || Object.freeze({ status: 'DEFERRED' });
    }
    function drainTerminalRemovals() {
        if (!productTerminal || productDepth || draining || mutationUnknown ||
            typeof runtime?.mutationQuiescent !== 'function' || !runtime.mutationQuiescent()) return;
        draining = true;
        let firstError, threw = false;
        try {
            // One forward pass in creation order over the existing bounded Map.
            // Reentrant appended intents remain bounded by retire's 64 limit.
            // No recursive rescan; a failed physical attempt remains final.
            for (const [token, operation] of operations) {
                if (!operation.queued || operation.result || operation.running) continue;
                operation.queued = false; operation.physicalAttempted = true;
                try { remove(token, true); }
                catch (error) { if (!threw) { firstError = error; threw = true; } }
            }
        } finally { draining = false; }
        if (threw) throw firstError;
    }
    function status() {
        const state = scopes?.status();
        return Object.freeze({ collectorFault, accounting: lifetimeReader ? 'PRIVATE_SCOPE_PROOF' : 'UNKNOWN',
            incomplete: lifetimeReader ? !state || state.incomplete || collectorFault : true,
            discardedIncomplete: state?.discardedIncomplete || 0,
            scopes: Object.freeze((state?.scopes || []).map(s => Object.freeze({ epoch: s.epoch, lifecycle: s.lifecycle,
                stream: s.value.binding.stream, state: s.state, terminal: s.value.terminal,
                pendingProof: s.value.proof, removed: s.value.removed, observed: s.value.observed,
                accounting: lifetimeReader && s.value.sealed === true ? 'PRIVATE_COMPLETE' : 'UNKNOWN' }))) });
    }
    const leases = new WeakMap();
    function lease(handle) {
        const record = records.get(handle);
        if (!record || record.terminal || current !== handle || collectorFault) return null;
        const value = Object.freeze({});
        leases.set(value, { record, association: Object.freeze({ document: original.document,
            scope: handle, pendingOwner: record.binding }) });
        return value;
    }
    function resolveLease(value) {
        const entry = leases.get(value);
        return entry && entry.kind !== 'PRODUCT' && !entry.record.terminal && records.get(current) === entry.record && !collectorFault
            ? entry.association : null;
    }
    function productLease(handle) {
        const record = records.get(handle);
        if (!connected || !record || record.terminal || current !== handle) return null;
        if (!record.productLease) {
            const value = Object.freeze({});
            leases.set(value, { kind: 'PRODUCT', record, association: Object.freeze({
                document: original.document, scope: handle, pendingOwner: record.binding }) });
            record.productLease = value;
        }
        return record.productLease;
    }
    function resolveProductLease(value) {
        const entry = leases.get(value);
        return connected && entry?.kind === 'PRODUCT' && !entry.record.terminal &&
            current === entry.association.scope && records.get(current) === entry.record
            ? entry.association : null;
    }
    function presentationWorkAllowed(value) {
        return Boolean(resolveProductLease(value)) && !productMutationFence.presentationBlocked();
    }
    function withProductReceiver(value, operation) {
        if (receiving || typeof operation !== 'function' || !presentationWorkAllowed(value)) return;
        receiving = true;
        productMutationFence.enter();
        let threw = false;
        try { return operation(); }
        catch (error) { threw = true; throw error; }
        finally { receiving = false; try { productMutationFence.leave(); } catch (error) { if (!threw) throw error; } }
    }
    function presentationCleanupStatus(value) {
        const entry = leases.get(value), operation = entry?.kind === 'PRODUCT' && entry.record.presentationClear;
        return operation?.result || Object.freeze({ status: operation ? 'DEFERRED' : 'NOT_APPLIED_UNKNOWN' });
    }
    function withPresentationCleanup(value, visualCleanup) {
        const association = resolveProductLease(value), record = association && records.get(association.scope);
        if (original.terminalPath !== 'DEFERRED_PRIVATE' || !record || typeof visualCleanup !== 'function')
            return Object.freeze({ status: 'NOT_APPLIED_UNKNOWN' });
        const previous = record.presentationClear;
        if (previous && (!previous.result || previous.result.status === 'FAILED')) return presentationCleanupStatus(value);
        const operation = { running: false, ready: false, attempted: false, result: null };
        record.presentationClear = operation;
        productMutationFence.enter();
        let threw = false;
        try { visualCleanup(); operation.ready = true; }
        catch (error) { threw = true; operation.result = Object.freeze({ status: 'FAILED' }); throw error; }
        finally { try { productMutationFence.leave(); } catch (error) { if (!threw) throw error; } }
        return presentationCleanupStatus(value);
    }
    function drainPresentationClears() {
        if (productDepth || draining || resuming || mutationUnknown ||
            typeof runtime?.mutationQuiescent !== 'function' || !runtime.mutationQuiescent()) return;
        draining = true;
        let firstError, threw = false;
        try {
            for (const record of records.values()) {
                const operation = record.presentationClear;
                if (!operation || operation.result || !operation.ready || operation.running || operation.attempted) continue;
                if (record.terminal) {
                    operation.result = Object.freeze({ status: 'SUPERSEDED_BY_TERMINAL' }); continue;
                }
                operation.running = true; operation.attempted = true;
                try {
                    const result = runtime.removePendingOwner(record.binding);
                    operation.result = ['APPLIED', 'STALE_OR_NOT_FOUND'].includes(result?.status) &&
                        Number.isSafeInteger(result.count) && result.count >= 0
                        ? Object.freeze({ status: result.status, count: result.count }) : Object.freeze({ status: 'FAILED' });
                } catch (error) {
                    operation.result = Object.freeze({ status: 'FAILED' });
                    if (!threw) { firstError = error; threw = true; }
                } finally { operation.running = false; }
            }
        } finally { draining = false; }
        if (threw) throw firstError;
    }
    function connectLifetime(recognize) {
        if (lifetimeReader || records.size || operations.size || typeof recognize !== 'function') return null;
        lifetimeReader = recognize;
        function inspect(handle) {
            const record = records.get(handle);
            if (!record) return null;
            const state = scopes.status(), operation = operations.get(record.operation);
            return Object.freeze({ original, scope: handle, pendingOwner: record.binding, terminal: record.terminal,
                retained: state.scopes.some(s => s.epoch === record.epoch), sourceFault: collectorFault,
                pendingProof: operation?.result || null, pendingFinalized: operation?.running === false && applying === null,
                removalReady: record.removalReady, sealed: record.certificate || null });
        }
        return Object.freeze({ inspect,
            list: () => Object.freeze([...records.keys()]),
            archiveStatus() {
                if (!scopes) return Object.freeze({ discardedIncomplete: 0, sourceFault: collectorFault });
                const count = scopes.status().discardedIncomplete;
                const known = Number.isSafeInteger(count) && count >= 0;
                return Object.freeze({ discardedIncomplete: known ? count : null, sourceFault: collectorFault || !known });
            },
            recognizeOriginalLease(value) {
                const entry = leases.get(value);
                return entry?.kind !== 'PRODUCT' ? entry?.association || null : null;
            },
            commit(handle, certificate) {
                const record = records.get(handle), source = inspect(handle);
                if (!record || !source?.retained) return false;
                if (record.sealed) return record.certificate === certificate;
                let evidence;
                try { evidence = lifetimeReader(certificate); } catch (_) { return false; }
                if (!evidence || evidence.scope !== handle || evidence.document !== original.document ||
                    evidence.pendingOwner !== record.binding || evidence.valid !== true || !record.terminal ||
                    !record.removalReady || !source.pendingFinalized || collectorFault ||
                    !['VERIFIED','EMPTY_VERIFIED'].includes(source.pendingProof?.proof)) return false;
                record.accounting = Object.freeze({ valid: true, certificate });
                scopes.reconcile();
                if (!scopes.status().scopes.some(s => s.epoch === record.epoch && s.state === 'CLOSED')) return false;
                record.sealed = true; record.certificate = certificate;
                return true;
            }
        });
    }
    const view = Object.freeze({
        devSealNeverIssued(identity,life,read) {
            if(devZero)return devReceipts.get(devZero)?.identity===identity?devZero:null;
            if(!connected||!identity||identity.binding!==devBinding||identity.document!==original.document||
                life.owner!==identity.owner||life.binding!==devBinding||life.document!==original.document||
                life.phase!=='TERMINAL'||!life.terminalFinalized||life.inFlight||life.delivering||life.pendingFault||
                life.pendingDelivery||life.terminalizing||life.bootstrapPending||life.readTimerPending||life.deadlinePending||
                devIssueAttempted||scopes!==null||records.size||operations.size||current||applying||collectorFault||
                productDepth||draining||resuming||receiving||mutationUnknown||!runtime.mutationQuiescent()||
                read.state==='FAULTED'||read.executing||!read.counts||
                Object.entries(read.counts).some(([k,n])=>n!==(k==='SOURCE_CALLBACK'?1:0)))return null;
            devIssuanceClosed=true;
            devZero=Object.freeze({});devReceipts.set(devZero,Object.freeze({identity,kind:'NEVER_ISSUED_TERMINAL'}));
            return devZero;
        },
        devRecognizeZero:r=>devReceipts.get(r)||null,
        open, retire, remove, terminal, status, lease, resolveLease,
        productLease, resolveProductLease, connectLifetime, requestTerminal, drainTerminalRemovals,
        presentationWorkAllowed, withProductReceiver, withPresentationCleanup, presentationCleanupStatus });
    return Object.freeze({
        connect(binding, browserRoute) {
            if (connected || !binding || binding.document !== original.document || binding.targetId !== original.targetId ||
                binding.lifecycle !== original.lifecycle || binding.revision !== original.revision ||
                !browserRoute || browserRoute.documentId !== original.documentId || browserRoute.tabId !== original.tabId || browserRoute.frameId !== 0) return null;
            devBinding=binding; connected = true; return view;
        },
        presentation: Object.freeze({
            enqueue(handle, payload, options) {
                const record = records.get(handle);
                if (!record || record.terminal || current !== handle || productMutationFence.presentationBlocked()) return false;
                productMutationFence.enter();
                let threw = false;
                try { return runtime.enqueue({ ...payload, pendingOwner: record.binding }, options); }
                catch (error) { threw = true; throw error; }
                finally { try { productMutationFence.leave(); } catch (error) { if (!threw) throw error; } }
            },
            pendingCount(handle) {
                const record = records.get(handle);
                if (!record || collectorFault) return null;
                try {
                    const items = runtime.queue.snapshot();
                    if (items.some(item => !pending.clonePendingOwner(item.pendingOwner))) return null;
                    return matching(items, record.binding).length;
                } catch { return null; }
            }
        })
    });
}

if (typeof module !== 'undefined' && module.exports) module.exports = Object.freeze({ createPrivatePendingScope });
})();

},
"src/production-content.js":function(module,exports,require){
'use strict';

const core = require('./chat-read-core.js');
const control = require('./replay-control-plane-core.js');
const pending = require('./pending-selection.js');
const scopeCore = require('./diagnostic-scope-core.js');
const factsCore = require('./native-facts.js');
const frameCore = require('./chat-frame-role-core.js');
const { createLiveAcquisitionOwner, createDevSuccessorOwner } = require('./acquisition-owner.js');
const devAuthority = require('./dev-b-authority.js');
const { createFullL1 } = require('./dev-full-l1.js');
const { createOwnerTerminalLink } = require('./owner-terminal-link.js');
const { createPrivatePendingScope } = require('./private-pending-scope.js');
const { createTenStageCollector } = require('./ten-stage-collector.js');
const { createPrivateLifetime } = require('./private-lifetime.js');
const { createRuntimeSourceRegistry } = require('./runtime-source-registry.js');
const { exactManifest } = require('./production-manifest.js');
const PORT_NAME = 'liveflow-bootstrap-private-v1';
const installedDocuments = new WeakSet();
const installationKey = Symbol.for('LiveFlow.ISOLATED.documentInstallation');
const replayAssociationPolicy = 'ACCEPTED_Z';
const liveAssociationPolicy = 'ACCEPTED_LIVE_ZERO_V';

function targetFromURL(raw) {
    try {
        const url = new URL(raw);
        if (url.protocol !== 'https:' || !['www.youtube.com','youtube.com'].includes(url.hostname) || url.port || url.username || url.password) return null;
        if (url.pathname === '/watch') { const values = url.searchParams.getAll('v'); return values.length === 1 && values[0] ? values[0] : null; }
        const match = /^\/live\/([^/]+)$/.exec(url.pathname); return match ? decodeURIComponent(match[1]) : null;
    } catch (_) { return null; }
}

function createProductionBridge({ api, realm, diagnostic = null, gateA = null, successor = null, dev = null }) {
    let self, devClosure = null;
    // Renderer resource namespace only; never an acquisition/epoch issuer.
    const rendererEpoch = Object.freeze({});
    let hooks, owner = null, port = null, bootstrap = null, ownerPort = null, view = null;
    let registry = null, collector = null, lifetime = null, nativeAdapter = null;
    let pendingObserver = null;
    let productFence = null, productLease = null;
    let route = null, target = null, failed = false, connecting = false, diagnosticActive = false, retired = false;
    let request = null, lastMedia = null, lastGeometry = null;
    let parentWitness = null, parentInvalid = false, parentEnabled = false;
    try { parentEnabled = gateA?.enabled === true; } catch (_) { /* Default OFF. */ }
    function parentCall(kind, value) {
        try { const result = parentWitness?.[kind](value); if (result && typeof result.catch === 'function') result.catch(() => {}); }
        catch (_) { /* Transport/storage failure never gates Original. */ }
    }
    const parentGate = parentEnabled ? Object.freeze({ enabled: true,
        bind(snapshot) { try { parentWitness = gateA.createWitness(snapshot); if (parentInvalid) parentCall('retire'); } catch (_) {} },
        invalidate() { parentInvalid = true; parentCall('retire'); }
    }) : null;
    let drainQueued = false, mediaObserver = null;
    const readCallbacks = new Map();
    function scheduleReadCallback(callback, delay) {
        const activities = ownerPort.localReadActivities;
        const record = { token: activities.registerCallback(), entered: false, cancelled: false };
        let handle;
        try {
            handle = realm.setTimeout(() => {
                if (record.cancelled) return;
                record.entered = true;
                let returned;
                try {
                    activities.runCallback(record.token, () => {
                        drain();
                        try { returned = callback(); }
                        finally {
                            drain();
                            const flushed = diagnostic?.flush();
                            if (flushed !== null && ['object', 'function'].includes(typeof flushed)) activities.fail();
                        }
                    });
                    // The only async callback here is original read(), whose
                    // separate READ_ROOT owns its entire Promise lifecycle.
                    return returned;
                } finally { if (readCallbacks.get(handle) === record) readCallbacks.delete(handle); }
            }, delay);
            readCallbacks.set(handle, record);
            return handle;
        } catch (error) { activities.completeCallback(record.token); throw error; }
    }
    function clearReadCallback(handle) {
        // If native cancellation throws, retain the obligation; do not invent exit.
        realm.clearTimeout(handle);
        const record = readCallbacks.get(handle);
        if (record && !record.entered && !record.cancelled) {
            record.cancelled = true; readCallbacks.delete(handle);
            ownerPort.localReadActivities.completeCallback(record.token);
        }
    }
    const originalItems = new WeakMap(), attemptBindings = new WeakMap();
    const noQueue = Object.freeze([]);
    const fault = () => { diagnosticActive = false; registry?.disable(); };
    function requestDrain() {
        if (!diagnosticActive || drainQueued || typeof realm.queueMicrotask !== 'function') return;
        const activities = ownerPort?.localReadActivities;
        const activity = activities?.registerDrain();
        drainQueued = true;
        try {
            realm.queueMicrotask(() => activities.runDrain(activity, () => { drainQueued = false; drain(); }));
        } catch (error) { activities?.fail(); throw error; }
    }
    function proof(kind, value) { if (diagnosticActive) { collector.observe(kind, value); requestDrain(); } }
    function drain() {
        if (ownerPort?.isProofDelivering() || hooks?.content.isProofDelivering() || hooks?.renderer.isProofDelivering()) return;
        if (!diagnosticActive) return;
        try {
            registry.drain();
            for (const identity of registry.sources()) if (registry.generation(identity)?.phase === 'FINALIZED') registry.release(identity);
            lifetime.archives(); lifetime.owner();
        } catch (_) { fault(); }
    }
    const privateEntry = Object.freeze({
        // B1 observes established Product invalidation only. It does not sample
        // Native Facts, cancel an Owner, or interpret diagnostic retirement.
        isProductInvalidated: lease => owner?.status().phase === 'TERMINAL' ||
            !view?.resolveProductLease(lease),
        resolveProductLease: lease => view?.resolveProductLease(lease) || null,
        isProductCurrent(lease) {
            const association = view?.resolveProductLease(lease);
            return Boolean(association && view.presentationWorkAllowed(lease) &&
                owner?.isProductPresentationCurrent(lease) === true &&
                view.resolveProductLease(lease) === association && view.presentationWorkAllowed(lease));
        },
        withProductReceiver: (lease, operation) => view?.withProductReceiver(lease, operation),
        withPresentationCleanup: (lease, operation) => view?.withPresentationCleanup(lease, operation) ||
            Object.freeze({ status: 'NOT_APPLIED_UNKNOWN' }),
        recognizeBatch: handle => ownerPort?.recognizeBatch(handle) || null,
        recognizeOccurrence: value => ownerPort?.recognizeOccurrence(value) || null,
        claimBatch: handle => ownerPort?.claimBatch(handle) === true,
        isCurrent: identity => ownerPort?.isCurrent(identity) === true,
        onDisposition(identity, event, value) {
            if (event.item) originalItems.set(event.item, { source: ownerPort.recognizeOccurrence(event.occurrence), proof: value, identity });
            if (diagnosticActive) registry.observeContent(value);
        }
    });
    const rendererObserver = Object.freeze({
        onCommit(_identity, value) { if (diagnosticActive) registry.observeRenderer(value); },
        onTerminal(_identity, _outcome, _cancel, value) { if (diagnosticActive) registry.observeRenderer(value); },
        onFault() { fault(); }
    });
    function createRuntime(options) {
        if (!registry) return null;
        const schedule = options.scheduleOneShot;
        if (!productFence || productFence.participates() !== true) return null;
        const actualOptions = { ...options, productMutationFence: productFence, prepareLaunch,
            observe(event) { pendingObserver?.(event); options.observe?.(event); }, scheduleOneShot(callback, delay) {
            return schedule((...args) => { drain(); try { return callback(...args); } finally { drain(); } }, delay);
        } };
        drain();
        const result = registry.create(actualOptions);
        return result?.runtime || null;
    }
    function connectOwner(portValue) {
        ownerPort = portValue;
        registry = createRuntimeSourceRegistry({ owner: portValue.readLifetime().owner,
            onProof(kind, value) {
                if (kind === 'item') {
                    const event = registry.itemSource.recognize(value)?.event;
                    if (event?.type === 'LAUNCH_REQUESTED') {
                        const original = originalItems.get(event.item);
                        request = event;
                        if (original && hooks.content.recognizeProof(original.proof)?.state === 'FINAL_DELIVERED')
                            attemptBindings.set(event.attempt, original);
                    }
                }
                proof(kind, value);
            } });
        const retirement = portValue.enableRetirement();
        if (!registry || !retirement) { fault(); return; }
        const contentSource = { recognize: hooks.content.recognizeProof, isDelivering: hooks.content.isProofDelivering,
            status: hooks.content.observationStatus, coverage: hooks.content.proofCoverage };
        const rendererSource = { recognize: hooks.renderer.recognizeProof, isDelivering: hooks.renderer.isProofDelivering,
            status: hooks.renderer.observationStatus, coverage: hooks.renderer.proofCoverage };
        for (const [kind, source] of [['audit',{ recognize: portValue.recognizeAuditProof, isDelivering: portValue.isProofDelivering }],
            ['content',contentSource],['item',registry.itemSource],['renderer',rendererSource]])
            if (!retirement.bindSource(kind, source)) { fault(); return; }
        collector = createTenStageCollector({ core, ownerPort: portValue, retirement });
        for (const [kind, source] of [['content',contentSource],['item',registry.itemSource],
            ['evaluation',registry.evaluationSource],['renderer',rendererSource]])
            if (!collector.bindSource(kind, source)) { fault(); return; }
        lifetime = createPrivateLifetime({ collector, ownerPort: portValue, pendingView: view });
        if (!lifetime || !registry.connect({ content: hooks.content, renderer: hooks.renderer, collector })) { fault(); return; }
        diagnosticActive = true;
    }
    function construct() {
        if (retired || owner || failed || !route || !hooks) return;
        try {
            if (!nativeAdapter) nativeAdapter = factsCore.createNativeFactsAdapter({ document: hooks.document, route,
                targetId: target, mode: null, discoverMode: true, native: factsCore.captureNativeAccess(realm),
                readDocument: () => hooks.document, readRoute: () => route,
                classifyChatFramePath: frameCore.classifyChatFramePath });
            const sample = nativeAdapter?.readFacts();
            if (retired) return;
            if (!(successor ? devAuthority.recognizeSample(nativeAdapter,sample) : factsCore.inspectNativeAdmission(nativeAdapter, sample, replayAssociationPolicy, liveAssociationPolicy))) { diagnostic?.record('C_ADMISSION_DENIED'); return; }
            diagnostic?.record('C_ADMISSION_ACCEPTED');
            const mode = sample.facts.mode.value;
            hooks.setBinding(mode);
            if (retired) return;
            const sourceRuntime = Object.freeze({
                queue: Object.freeze({ snapshot: () => registry?.pendingRuntime.queue.snapshot() || noQueue,
                    successfulLaunchSequence: () => registry?.pendingRuntime.queue.successfulLaunchSequence() || 0 }),
                status: () => registry?.pendingRuntime.status() || { state: 'IDLE', pendingCount: 0 },
                mutationQuiescent: () => registry?.pendingRuntime.mutationQuiescent() === true,
                resumeArms: () => registry?.pendingRuntime.resumeArms(),
                enqueue: (...args) => registry?.pendingRuntime.enqueue(...args) === true,
                removePendingOwner: (...args) => registry ? registry.pendingRuntime.removePendingOwner(...args) : { status: 'FAILED', count: null }
            });
            const scopePort = createPrivatePendingScope({ document: hooks.document, route, targetId: target, lifecycle: successor?devAuthority.inspect(successor.candidate).epoch:0, revision: successor?devAuthority.inspect(successor.candidate).epoch:0,
                pending, scopeCore, terminalPath: 'DEFERRED_PRIVATE', runtimeGenerations: true,
                readRuntimeCoverage: () => registry?.status().state === 'OBSERVING',
                createRuntime: settings => { pendingObserver = settings.observe; productFence = settings.productMutationFence; return sourceRuntime; } });
            if (retired) return;
            if (!scopePort) { if(successor)dev?.diagnose?.('OWNER_ADMISSION','DENIED_POLICY','SCOPE_CONSTRUCTION_DENIED'); failed = true; return; }
            const terminalLink = createOwnerTerminalLink({ document: hooks.document, route, port });
            const factory = successor ? config => createDevSuccessorOwner(config, successor.localTicket) : createLiveAcquisitionOwner;
            owner = factory({ dReport: successor?dev?.diagnose:null, gateA: parentGate, terminalNotice: terminalLink.producer, diagnostic, document: hooks.document, route, nativeFacts: successor?null:{ adapter: nativeAdapter }, readFacts: successor?()=>devAuthority.ownerFacts(successor.candidate,()=>sourceRuntime.status().pendingCount):undefined, replayAssociationPolicy, liveAssociationPolicy,
                clock: { now: () => hooks.performance.now() }, timers: { setTimeout: scheduleReadCallback, clearTimeout: clearReadCallback },
                entropy: bytes => realm.crypto.getRandomValues(bytes), AbortController: realm.AbortController,
                transport: (url, init) => dev ? dev.transport(successor ? 'B' : 'A', url, init) : realm.fetch(url, init), core, control,
                readPendingCount: () => sourceRuntime.status().pendingCount,
                pendingScopePort: { connect(binding, value) {
                    view = scopePort.connect(binding,value);
                    return view && Object.freeze({ ...view, terminal: view.requestTerminal });
                } },
                provenance: { connect: connectOwner, onParserAudit: (_event,value) => proof('audit',value),
                    onTemporalTransition: (_event,value) => proof('transition',value), onDisposition: (_event,value) => proof('temporal',value) },
                onBatch(messages, scope, handle, lease) {
                    productLease = lease;
                    devClosure?.bindLease(lease);
                    const association = view?.resolveLease(view.lease(scope));
                    
                    try {
                        hooks.onBatch(messages, scope, handle, association?.pendingOwner, lease);
                        // This records the handoff call, before any visual Host proof.
                        if(successor)dev?.diagnose?.('RENDERER_HANDOFF','PASS');
                    } catch(error) {
                        if(successor)dev?.diagnose?.('RENDERER_HANDOFF','ERROR_UNEXPECTED','HANDOFF_EXCEPTION');
                        throw error;
                    }
                } });
            if (retired) { owner?.cancel(); return; }
            if (!owner) { if(successor)dev?.diagnose?.('OWNER_ADMISSION','DENIED_POLICY','OWNER_CONSTRUCTION_DENIED'); failed = true; diagnostic?.record('C_OWNER_NULL'); return; }
            diagnostic?.record('C_OWNER_CREATED');
            lastMedia = sampleMedia(sample);
            lastGeometry = geometryValues(sample);
            if (dev) {
                if (hooks.renderer.devDocument() !== hooks.document) throw Error('RENDERER_DOCUMENT_MISMATCH');
                devClosure = createFullL1({ owner, ownerPort, scopeView:view, scopeBinding:ownerPort.readLifetime().binding, document:hooks.document, route, renderer:hooks.renderer, rendererEpoch, closeBridge:()=>{dev.disposeA(); self.retire();}, rendererState:hooks.renderer.devState(), queue:()=>registry.pendingRuntime.queue.snapshot() });
                if(successor)devAuthority.bindOwner(successor.candidate,ownerPort.readLifetime().owner);
                dev.bindA(self, devClosure, ownerPort, route);
            }
            if (retired) return;
            if (typeof realm.MutationObserver === 'function') {
                mediaObserver = new realm.MutationObserver(() => synchronize());
                if (retired) { mediaObserver.disconnect(); return; }
                mediaObserver.observe(sample.facts.player.value,{attributes:true,attributeFilter:['class']});
            }
        } catch (_) { if(successor)dev?.diagnose?.('OWNER_ADMISSION','ERROR_UNEXPECTED','OWNER_CONSTRUCTION_EXCEPTION'); failed = true; fault(); diagnostic?.record('C_CONSTRUCT_THROW'); }
    }
    function sampleMedia(sample) {
        const facts = sample?.facts;
        if (!facts || !(successor ? devAuthority.recognizeSample(nativeAdapter,sample) : factsCore.inspectNativeAdmission(nativeAdapter, sample, replayAssociationPolicy, liveAssociationPolicy))) return null;
        const fields = successor?['video','mode','visible','ready','adActive','seeking','paused','rate']:['video','childDocument','mode','visible','ready','adActive','seeking','paused','rate'];
        if (fields.some(key => facts[key]?.state !== 'KNOWN')) return null;
        return fields.map(key => facts[key].value);
    }
    function dispatch() {
        if (retired) return;
        construct();
        if (retired || !owner || failed || bootstrap) { diagnostic?.flush(); return; }
        if (!hooks.enabled()) return;
        if (retired) return;
        bootstrap = owner.openBootstrap(port);
        if (retired || !bootstrap) { diagnostic?.flush(); return; }
        const permit = bootstrap.consumePermit({ operationId: bootstrap.operationId, route });
        if (retired) return;
        if (permit !== true) { failed = true; return; }
        const nativeMode = bootstrap.takeModeCorroboration();
        if (retired) return;
        if (nativeMode !== 'live' && nativeMode !== 'replay') { bootstrap.lost(); failed = true; return; }
        try { port.postMessage({ kind: 'EXTRACT_V2', operationId: bootstrap.operationId, nativeMode }); diagnostic?.record('C_EXTRACT_POSTED'); }
        catch (_) { bootstrap.lost(); failed = true; diagnostic?.record('C_EXTRACT_POST_FAILED'); diagnostic?.flush(); }
    }
    function start() {
        if (retired || failed || !hooks) return;
        if (successor) {
            if (connecting) { synchronize(); return; }
            const info=devAuthority.inspect(successor.candidate); if (!info) { failed=true; return; }
            connecting=true; route=info.route; target=info.targetId; nativeAdapter=info.adapter;
            port=Object.freeze({ disconnect() { devAuthority.retire(successor.candidate); },
                postMessage(request) {
                    if (request.kind!=='EXTRACT_V2') throw Error('S1_FIXED_OPERATION_ONLY');
                    const packet=devAuthority.envelope(successor.candidate,request.operationId);
                    if(!packet){dev?.diagnose?.('OWNER_ADMISSION','DENIED_POLICY','DELIVERY_LOST');bootstrap.lost();return;}
                    const accepted=bootstrap.receive(packet);dev?.diagnose?.('OWNER_ADMISSION',accepted?'PASS':'DENIED_POLICY',accepted?'NONE':'BOOTSTRAP_INVALID');if(accepted)hooks.setReadIndicatorState('active');drain();
                } });
            dispatch(); return;
        }
        if (owner) { synchronize(); return; }
        if (connecting) { if (route) dispatch(); return; }
        if (!targetFromURL(hooks.document.URL)) { failed = true; return; }
        if (retired) return;
        connecting = true;
        let diagnosticConnected = false;
        try {
            port = api.runtime.connect({ name: PORT_NAME });
            diagnosticConnected = true; diagnostic?.record('C_CONNECT_RETURNED');
            if (retired) return;
            port.onDisconnect.addListener(() => {
                bootstrap?.lost();
                if (!bootstrap || owner?.status().bootstrap !== 'ACCEPTED') { owner?.cancel(); failed = true; }
                drain(); diagnostic?.record('C_PORT_DISCONNECTED'); diagnostic?.fault(); diagnostic?.flush();
            });
            port.onMessage.addListener(message => {
                if (retired || failed) return;
                if (!route) {
                    let documentId;
                    if (message?.kind !== 'ROUTE' || message.targetId !== targetFromURL(hooks.document.URL) ||
                        message.route?.frameId !== 0 || !Number.isSafeInteger(message.route?.tabId) ||
                        !(documentId = message.route?.documentId || '',
                            /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(documentId) ||
                            (typeof documentId === 'string' && /^[0-9A-Fa-f]{32}$/.test(documentId) && !/^0{32}$/.test(documentId)))) { failed = true; diagnostic?.record('C_ROUTE_REJECTED'); diagnostic?.flush(); return; }
                    diagnostic?.record('C_ROUTE_ACCEPTED');
                    if (retired) return;
                    route = Object.freeze({ ...message.route }); target = message.targetId; dispatch();
                } else if (bootstrap) {
                    diagnostic?.record('C_CANDIDATE_MESSAGE_SEEN');
                    const accepted = bootstrap.receive(message);
                    if (retired) return;
                    if (accepted && !parentInvalid) parentCall('finalSuccess', true);
                    if (accepted) hooks.setReadIndicatorState('active');
                    drain();
                    if (accepted) { diagnostic?.record('C_BOOTSTRAP_ACCEPTED_RETURN'); diagnostic?.complete(); }
                    diagnostic?.flush();
                }
            });
            diagnostic?.flush();
        } catch (_) { failed = true; if (!diagnosticConnected) diagnostic?.record('C_CONNECT_THROW'); else diagnostic?.fault(); diagnostic?.flush(); }
    }
    function synchronize() {
        if (retired || failed) return;
        if (!owner) { start(); return; }
        try {
            owner.synchronize();
            if (owner.status().phase === 'TERMINAL') mediaObserver?.disconnect();
            if (!bootstrap) dispatch();
        } finally { drain(); }
    }
    function mediaChanged() {
        synchronize();
        const value = sampleMedia(nativeAdapter?.readFacts());
        if (!value) return false;
        const changed = lastMedia && value.some((field,i) => field !== lastMedia[i]); lastMedia = value;
        return Boolean(changed);
    }
    function geometryChanged() {
        synchronize();
        const sample = nativeAdapter?.readFacts();
        if (!(successor ? devAuthority.recognizeSample(nativeAdapter,sample) : factsCore.inspectNativeAdmission(nativeAdapter, sample, replayAssociationPolicy, liveAssociationPolicy))) return false;
        const value = geometryValues(sample);
        if (!value) return false;
        const changed = lastGeometry && value.some((field,i) => field !== lastGeometry[i]); lastGeometry = value;
        return Boolean(changed);
    }
    function geometryValues(sample) {
        try {
            const values=[];
            for(const key of ['player','video']) {
                const rect=Reflect.apply(realm.Element.prototype.getBoundingClientRect,sample.facts[key].value,[]);
                values.push(rect.left,rect.top,rect.width,rect.height);
            }
            return values.every(Number.isFinite)?values:null;
        } catch (_) { return null; }
    }
    function prepareLaunch(entry, geometry) {
        if (!privateEntry.isProductCurrent(entry.productLease)) return null;
        const event = request, original = event && attemptBindings.get(event.attempt);
        let diagnosticLease = null;
        try {
            if (original && event.item.payload === entry) diagnosticLease = hooks.renderer.registerAttempt(
                original.source.association.scope, original.source.association.pendingOwner, event.attempt);
        } catch (_) { fault(); }
        const prepared = hooks.renderer.prepareDanmaku(entry.message, entry.generation, entry.video, geometry,
            entry.settingsSnapshot, diagnosticLease, entry.productLease);
        return prepared && Object.freeze({ ...prepared, start() { try { return prepared.start(); } finally { const proof=hooks.renderer.proofForAttempt(event?.attempt); if (proof) registry.observeRenderer(proof); } } });
    }
    return self = Object.freeze({ privateEntry, rendererObserver, createRuntime, start, synchronize, mediaChanged, geometryChanged,
        devIsSuccessor:!!successor, devMeta:()=>({owner,ownerPort,view,route,target,devClosure,renderer:hooks.renderer}),
        rendererEpoch,
        ownsRendererLease(epoch, lease, association) {
            return epoch === rendererEpoch && Boolean(association && view?.resolveProductLease(lease) === association);
        },
        cleanupPresentation(renderer) {
            if (productLease && view?.resolveProductLease(productLease) && owner?.status().phase !== 'TERMINAL')
                return renderer.cleanupPresentation(productLease);
            return renderer.cleanupOverlay();
        },
        bind(value) { if (hooks) throw new TypeError('ALREADY_BOUND'); hooks = value; },
        observeDetached(value) { if (diagnosticActive) { registry.observeDetached(value); requestDrain(); } },
        recognizeAttempt(scope, pendingOwner, attempt) {
            const original = attemptBindings.get(attempt);
            return original?.source?.association.scope === scope && original.source.association.pendingOwner === pendingOwner;
        },
        launch(entry, geometry, render) {
            // Product presentation requires the actual selected transaction;
            // this old Boolean adapter cannot stand in for queue confirmation.
            return false;
        },
        retire() {
            if (retired) return;
            // Permanent even before Owner construction; callbacks cannot revive it.
            retired = true;
            owner?.cancel(); mediaObserver?.disconnect(); drain();
        },
        navigationChanged() {
            synchronize();
            if (target && targetFromURL(hooks.document.URL)!==target) return true;
            const sample=nativeAdapter?.readFacts();
            return sample?.outcome==='TERMINAL' && ['TARGET_CHANGED','MODE_CHANGED','OWNER_REPLACED','CHILD_REPLACED',
                'OWNER_BINDING_LOST','DOCUMENT_CHANGED'].includes(sample.reason);
        },
        // Accessible only to private composition/tests, never assigned to a global.
        inspect() { drain(); return Object.freeze({ failed, diagnostics: diagnosticActive ? registry.status().state : 'UNKNOWN',
            owner: owner?.status().phase || 'NONE', lifetime: diagnosticActive ? lifetime.owner() : null }); }
    });
}

function startProduction(realm = globalThis, diagnostic = null, devEnabled = false) {
    diagnostic?.record('C_START_ENTER');
    const api = realm.chrome;
    if (!realm.document || installedDocuments.has(realm.document)) return false;
    installedDocuments.add(realm.document);
    // Fixed, non-enumerable tombstone in the extension ISOLATED global only.
    // It contains no owner/Authority/credential and survives bundle reinjection.
    // It denies duplicate installation; absence never grants READ authority.
    try {
        if (Object.getOwnPropertyDescriptor(realm,installationKey)) { diagnostic?.record('C_INSTALL_DENY'); diagnostic?.flush(); return false; }
        Object.defineProperty(realm,installationKey,{value:realm.document,enumerable:false,writable:false,configurable:false});
    } catch (_) { diagnostic?.record('C_INSTALL_DENY'); diagnostic?.flush(); return false; }
    try {
        if (!api?.runtime || typeof api.runtime.connect !== 'function' || typeof api.runtime.getManifest !== 'function' ||
            !exactManifest(api.runtime.getManifest())) { diagnostic?.record('C_API_DENY'); diagnostic?.flush(); return false; }
    } catch (_) { diagnostic?.record('C_API_DENY'); diagnostic?.flush(); return false; }
    const originalDocument = realm.document;
    function activate() {
    // Legacy browser policy modules keep their existing single-source APIs in the
    // extension ISOLATED world; no acquisition owner/global is assigned to MAIN.
    require('./settings-core.js'); require('./overlay-core.js'); require('./scheduler-foundations.js');
    require('./normal-overlap-policy.js'); require('./geometry-adapter.js'); require('./scheduler-runtime.js');
    require('./phase5-tuning.js'); require('./opportunity-aware-density.js');
    require('./youtube-chat.js').startContent({ createBridge: () => createProductionBridge({api,realm,diagnostic}) });
    diagnostic?.record('C_CONTENT_STARTED'); diagnostic?.flush();
    return true;
    }
    if (targetFromURL(originalDocument.URL)) return activate();
    diagnostic?.record('C_URL_DENY'); diagnostic?.flush();
    // Installation is not acquisition. Only a never-started Document can wait
    // for its first Watch route; events supply no target or READ authority.
    let dormant = true;
    let nativeURL;
    const signals = ['yt-navigate-finish', 'yt-page-data-updated'];
    function dispose() {
        dormant = false;
        for (const signal of signals) realm.removeEventListener(signal, wake);
        realm.removeEventListener('pagehide', dispose);
    }
    function wake() {
        if (!dormant) return;
        try {
            if (realm.document !== originalDocument) { dispose(); return; }
            const raw = Reflect.apply(nativeURL, originalDocument, []);
            const url = new URL(raw);
            if (url.protocol !== 'https:' || !['www.youtube.com', 'youtube.com'].includes(url.hostname) ||
                url.port || url.username || url.password) { dispose(); return; }
            if (!targetFromURL(raw)) {
                if (url.pathname === '/watch' || url.pathname.startsWith('/live/')) dispose();
                return;
            }
            // Latch and remove dormant listeners before original startup can
            // call external code. All Native/Worker/Owner gates remain original.
            dispose();
        } catch (_) { dispose(); return; }
        // Original startup exceptions retain their original propagation.
        return activate();
    }
    try {
        nativeURL = Object.getOwnPropertyDescriptor(realm.Document.prototype, 'URL')?.get;
        const url = new URL(Reflect.apply(nativeURL, originalDocument, []));
        if (url.protocol !== 'https:' || !['www.youtube.com', 'youtube.com'].includes(url.hostname) ||
            url.port || url.username || url.password || url.pathname === '/watch' || url.pathname.startsWith('/live/')) return false;
        for (const signal of signals) realm.addEventListener(signal, wake);
        realm.addEventListener('pagehide', dispose);
    } catch (_) { dispose(); }
    return false;
}
module.exports = Object.freeze({ createProductionBridge, startProduction, exactManifest, targetFromURL, PORT_NAME });

},
"src/production-entry.js":function(module,exports,require){
'use strict';
require('./settings-core.js');require('./overlay-core.js');require('./scheduler-foundations.js');require('./normal-overlap-policy.js');require('./geometry-adapter.js');require('./scheduler-runtime.js');require('./phase5-tuning.js');require('./opportunity-aware-density.js');
require('./dev-d-client.js').startD({report:require('./d1-console.js').createD1Console(globalThis,'CONTENT'),b2:true,measure:true,api:globalThis.chrome,realm:globalThis,startContent:require('./youtube-chat.js').startContent,createBridge:require('./production-content.js').createProductionBridge});
},
"src/production-manifest.js":function(module,exports,require){
'use strict';
const permissions = Object.freeze(['storage','scripting']);
const hosts = Object.freeze(['https://www.youtube.com/*','https://youtube.com/*']);
const background = Object.freeze({service_worker:'dist/worker.js'});
const scripts = Object.freeze([Object.freeze({matches:hosts,js:Object.freeze(['dist/content.js']),world:'ISOLATED',run_at:'document_idle'})]);
function exactManifest(manifest) {
    const keys=(value,expected)=>value && JSON.stringify(Object.keys(value).sort())===JSON.stringify([...expected].sort());
    const entry=manifest?.content_scripts?.[0];
    return Boolean(manifest?.manifest_version === 3 && !manifest.oauth2 && !manifest.externally_connectable &&
        !manifest.web_accessible_resources?.length && JSON.stringify(manifest.permissions) === JSON.stringify(permissions) &&
        JSON.stringify(manifest.host_permissions) === JSON.stringify(hosts) &&
        keys(manifest.background,['service_worker']) && manifest.background.service_worker===background.service_worker &&
        Array.isArray(manifest.content_scripts) && manifest.content_scripts.length===1 &&
        keys(entry,['matches','js','world','run_at']) && JSON.stringify(entry.matches)===JSON.stringify(hosts) &&
        JSON.stringify(entry.js)===JSON.stringify(scripts[0].js) && entry.world==='ISOLATED' && entry.run_at==='document_idle');
}
module.exports=Object.freeze({exactManifest});

},
"src/replay-control-plane-core.js":function(module,exports,require){
(function (global) {
    'use strict';

    const enumOf = (values) => Object.freeze(Object.fromEntries(values.map((value) => [value, value])));

    const AuthorityKind = enumOf(['BOOTSTRAP', 'SEQUENTIAL', 'REANCHOR']);
    const AuthorityState = enumOf(['OBSERVED_UNUSED', 'CONSUMED', 'INVALID']);
    const ReplayPhase = enumOf(['STOPPED', 'BOOTSTRAPPING', 'READING', 'BUFFER_PAUSED', 'REANCHORING', 'SUSPENDED']);
    const SuspendedReason = enumOf(['HIDDEN', 'AD', 'MEDIA_PAUSED']);
    const CapabilityState = enumOf(['SUPPORTED', 'UNSUPPORTED', 'UNKNOWN']);
    const policyContexts = new WeakMap(), ownerPolicyContexts = new WeakMap();
    function createOwnerPolicyContext({ owner, binding, validate } = {}) {
        if (!owner || typeof owner !== 'object' || ownerPolicyContexts.has(owner) ||
            !isAuthorityBinding(binding) || typeof validate !== 'function') return null;
        const context = Object.freeze({});
        policyContexts.set(context, { owner, binding: Object.freeze({ ...binding }), validate, active: true, checking: false });
        ownerPolicyContexts.set(owner, context);
        return context;
    }
    function invalidateOwnerPolicyContext(context) {
        const record = policyContexts.get(context);
        if (record) record.active = false;
    }
    function isOwnerPolicyContextCurrent(context) {
        return policyContexts.get(context)?.active === true;
    }
    function policyAllows(context, path, binding, stage) {
        if (context === null) return true; // Legacy handles cannot enter a policy-bound registry.
        const record = policyContexts.get(context);
        if (!record || !record.active || !authorityBindingsEqual(record.binding, binding)) return false;
        if (record.checking) { record.active = false; return false; }
        record.checking = true;
        try {
            const allowed = record.validate(path, stage) === true;
            if (!allowed) record.active = false;
            return allowed && record.active;
        } catch (_) { record.active = false; return false; }
        finally { record.checking = false; }
    }
    const CapabilityName = enumOf([
        'replayMessages', 'bootstrapRead', 'sequentialRead', 'reanchorRead',
        'playerTiming', 'targetIdentity', 'mainContentOwnership'
    ]);
    const ReplayEvent = enumOf([
        'LIFECYCLE_START', 'BOOTSTRAP_AUTHORIZED', 'BOOTSTRAP_SUCCEEDED', 'BOOTSTRAP_FAILED', 'INITIAL_ALIGNMENT_REQUIRED',
        'SEQUENTIAL_AUTHORIZED', 'SEQUENTIAL_SUCCEEDED', 'SEQUENTIAL_FAILED',
        'BUFFER_HIGH_WATERMARK', 'BUFFER_LOW_WATERMARK', 'EARLY_RESUME_ELIGIBLE', 'EARLY_RESUME_COMPLETED',
        'SEEK_STARTED', 'SEEK_COMPLETED', 'REANCHOR_AUTHORIZED', 'REANCHOR_SUCCEEDED', 'REANCHOR_FAILED',
        'HIDDEN_ENTER', 'VISIBLE_ENTER', 'AD_ENTER', 'AD_EXIT_READY', 'MEDIA_PAUSE', 'MEDIA_PLAY',
        'PLAYBACK_RATE_CHANGED', 'TARGET_CHANGED', 'NAVIGATION', 'DISABLE', 'GENERATION_INVALIDATED',
        'CAPABILITY_LOST', 'AUTHORITY_FAILURE'
    ]);
    const AuthorityAction = enumOf([
        'KEEP', 'INVALIDATE_ACTIVE', 'INVALIDATE_ALL', 'SAVE_SEQUENTIAL',
        'RESTORE_SAVED', 'ACCEPT_FRESH_SEQUENTIAL', 'RETAIN_ELIGIBLE_REANCHOR', 'NONE'
    ]);
    const PendingAction = enumOf(['KEEP', 'CLEAR', 'RECLASSIFY', 'NONE']);
    const RequestIntent = enumOf(['REQUEST_BOOTSTRAP', 'REQUEST_SEQUENTIAL', 'REQUEST_REANCHOR', 'NONE']);
    const TransitionFailure = enumOf(['NONE', 'NO_OP', 'FORBIDDEN_EVENT', 'CAPABILITY_REQUIRED_UNAVAILABLE', 'AUTHORITY_FAILURE']);
    const ShadowMismatch = enumOf([
        'NONE', 'PHASE_MISMATCH', 'FORBIDDEN_LEGACY_TRANSITION', 'AUTHORITY_KIND_MISMATCH',
        'CAPABILITY_PATH_MISMATCH', 'LEGACY_IMPLICIT_BOOTSTRAP', 'RAW_DEFERRED_START_PATH'
    ]);

    const enumValues = (value) => new Set(Object.values(value));
    const AUTHORITY_KINDS = enumValues(AuthorityKind);
    const AUTHORITY_STATES = enumValues(AuthorityState);
    const PHASES = enumValues(ReplayPhase);
    const SUSPEND_REASONS = enumValues(SuspendedReason);
    const CAPABILITY_STATES = enumValues(CapabilityState);
    const CAPABILITY_NAMES = Object.values(CapabilityName);
    const EVENTS = enumValues(ReplayEvent);
    const authorityRecords = new WeakMap();
    const consumedRegistryRecords = new WeakMap();
    const requestGrantRecords = new WeakMap();

    function validInteger(value) {
        return Number.isSafeInteger(value) && value >= 0;
    }

    function validTarget(value) {
        return typeof value === 'string' && value.length > 0 && value !== 'UNKNOWN';
    }

    function createAuthorityBinding(value = {}) {
        if (!validInteger(value.lifecycleId) || !validInteger(value.revision) ||
            !validTarget(value.targetId) || !validInteger(value.generation)) {
            return Object.freeze({ ok: false, binding: null, reason: 'AUTHORITY_BINDING_INVALID' });
        }
        return Object.freeze({
            ok: true,
            binding: Object.freeze({
                lifecycleId: value.lifecycleId,
                revision: value.revision,
                targetId: value.targetId,
                generation: value.generation
            }),
            reason: 'NONE'
        });
    }

    function isAuthorityBinding(value) {
        return Boolean(value && validInteger(value.lifecycleId) && validInteger(value.revision) &&
            validTarget(value.targetId) && validInteger(value.generation));
    }

    function authorityBindingsEqual(left, right) {
        return isAuthorityBinding(left) && isAuthorityBinding(right) &&
            left.lifecycleId === right.lifecycleId && left.revision === right.revision &&
            left.targetId === right.targetId && left.generation === right.generation;
    }

    function authorityDiagnostic(authority, currentBinding = null) {
        const record = authorityRecords.get(authority);
        if (!record) return Object.freeze({
            authorityKind: 'NONE', authorityState: 'INVALID', authorityProvenance: 'UNKNOWN',
            authorityCurrent: false, authorityBindingValid: false
        });
        return Object.freeze({
            authorityKind: record.kind,
            authorityState: record.state,
            authorityProvenance: record.provenance,
            authorityCurrent: currentBinding ? authorityBindingsEqual(record.binding, currentBinding) : false,
            authorityBindingValid: isAuthorityBinding(record.binding),
            lifecycleCurrent: Boolean(currentBinding && record.binding.lifecycleId === currentBinding.lifecycleId),
            revisionCurrent: Boolean(currentBinding && record.binding.revision === currentBinding.revision),
            subjectCurrent: Boolean(currentBinding && record.binding.targetId === currentBinding.targetId),
            generationCurrent: Boolean(currentBinding && record.binding.generation === currentBinding.generation)
        });
    }

    function createReplayAuthority({ kind, opaqueToken, binding, provenance, policyContext = null } = {}) {
        if (!AUTHORITY_KINDS.has(kind) || typeof opaqueToken !== 'string' || opaqueToken.length === 0 ||
            !isAuthorityBinding(binding) || typeof provenance !== 'string' || provenance.length === 0) {
            return Object.freeze({ ok: false, authority: null, reason: 'AUTHORITY_INVALID' });
        }
        if (!policyAllows(policyContext, kind, binding, 'CREATE')) return Object.freeze({ ok: false, authority: null, reason: 'POLICY_DENIED' });
        const authority = Object.freeze({
            diagnostic(currentBinding) { return authorityDiagnostic(authority, currentBinding); },
            toJSON() { return authorityDiagnostic(authority); }
        });
        authorityRecords.set(authority, {
            kind, opaqueToken, binding: Object.freeze({ ...binding }), provenance, state: AuthorityState.OBSERVED_UNUSED, policyContext
        });
        return Object.freeze({ ok: true, authority, reason: 'NONE' });
    }

    function transitionAuthority(authority, action, currentBinding) {
        const record = authorityRecords.get(authority);
        if (!record) return Object.freeze({ ok: false, reason: 'AUTHORITY_INVALID' });
        if (!authorityBindingsEqual(record.binding, currentBinding)) return Object.freeze({ ok: false, reason: 'AUTHORITY_STALE' });
        if (record.state !== AuthorityState.OBSERVED_UNUSED) {
            return Object.freeze({ ok: false, reason: record.state === AuthorityState.CONSUMED ? 'AUTHORITY_CONSUMED' : 'AUTHORITY_INVALID' });
        }
        if (action === 'CONSUME' && !policyAllows(record.policyContext, record.kind, currentBinding, 'CONSUME')) return Object.freeze({ ok: false, reason: 'POLICY_DENIED' });
        if (action === 'CONSUME') record.state = AuthorityState.CONSUMED;
        else if (action === 'INVALIDATE') record.state = AuthorityState.INVALID;
        else return Object.freeze({ ok: false, reason: 'AUTHORITY_INVALID_TRANSITION' });
        return Object.freeze({ ok: true, reason: 'NONE', diagnostic: authorityDiagnostic(authority, currentBinding) });
    }

    function invalidateAuthority(authority) {
        const record = authorityRecords.get(authority);
        if (!record) return Object.freeze({ ok: false, reason: 'AUTHORITY_INVALID' });
        if (record.state !== AuthorityState.OBSERVED_UNUSED) {
            return Object.freeze({ ok: false, reason: record.state === AuthorityState.CONSUMED ? 'AUTHORITY_CONSUMED' : 'AUTHORITY_INVALID' });
        }
        record.state = AuthorityState.INVALID;
        return Object.freeze({ ok: true, reason: 'NONE', diagnostic: authorityDiagnostic(authority) });
    }

    function createConsumedAuthorityRegistry(policyContext = null) {
        if (policyContext !== null && !policyContexts.has(policyContext)) return null;
        const registry = Object.freeze({
            has(opaqueToken) {
                const record = consumedRegistryRecords.get(registry);
                return typeof opaqueToken === 'string' && opaqueToken.length > 0 && record?.tokens.has(opaqueToken) === true;
            },
            diagnostic() {
                const record = consumedRegistryRecords.get(registry);
                return Object.freeze({ consumedCount: record?.tokens.size || 0 });
            }
        });
        consumedRegistryRecords.set(registry, { tokens: new Set(), policyContext });
        return registry;
    }

    function authorizeAuthorityRequest({ authority, expectedKind, currentBinding, consumedRegistry } = {}) {
        const record = authorityRecords.get(authority);
        const registry = consumedRegistryRecords.get(consumedRegistry);
        if (!record || !registry) return Object.freeze({ ok: false, grant: null, reason: 'AUTHORITY_INVALID' });
        if (record.policyContext !== registry.policyContext || !policyAllows(record.policyContext, expectedKind, currentBinding, 'AUTHORIZE'))
            return Object.freeze({ ok: false, grant: null, reason: 'POLICY_DENIED' });
        if (record.kind !== expectedKind) return Object.freeze({ ok: false, grant: null, reason: 'AUTHORITY_KIND_MISMATCH' });
        if (!authorityBindingsEqual(record.binding, currentBinding)) return Object.freeze({ ok: false, grant: null, reason: 'AUTHORITY_STALE' });
        if (record.state !== AuthorityState.OBSERVED_UNUSED) {
            return Object.freeze({ ok: false, grant: null, reason: record.state === AuthorityState.CONSUMED ? 'AUTHORITY_CONSUMED' : 'AUTHORITY_INVALID' });
        }
        if (registry.tokens.has(record.opaqueToken)) return Object.freeze({ ok: false, grant: null, reason: 'AUTHORITY_REPEATED' });
        record.state = AuthorityState.CONSUMED;
        registry.tokens.add(record.opaqueToken);
        const grant = Object.freeze({
            diagnostic() { return Object.freeze({ authorizedKind: record.kind, state: requestGrantRecords.get(grant)?.claimed ? 'CLAIMED' : 'AUTHORIZED' }); },
            toJSON() { return this.diagnostic(); }
        });
        requestGrantRecords.set(grant, { kind: record.kind, opaqueToken: record.opaqueToken, claimed: false,
            policyContext: record.policyContext, binding: record.binding });
        return Object.freeze({ ok: true, grant, reason: 'NONE' });
    }

    function inspectAuthorityRequestEligibility({ authority, expectedKind, currentBinding, consumedRegistry } = {}) {
        const record = authorityRecords.get(authority);
        const registry = consumedRegistryRecords.get(consumedRegistry);
        if (!record || !registry) return Object.freeze({ ok: false, reason: 'AUTHORITY_INVALID' });
        if (record.policyContext !== registry.policyContext || !policyAllows(record.policyContext, expectedKind, currentBinding, 'INSPECT'))
            return Object.freeze({ ok: false, reason: 'POLICY_DENIED' });
        if (record.kind !== expectedKind) return Object.freeze({ ok: false, reason: 'AUTHORITY_KIND_MISMATCH' });
        if (!authorityBindingsEqual(record.binding, currentBinding)) return Object.freeze({ ok: false, reason: 'AUTHORITY_STALE' });
        if (record.state !== AuthorityState.OBSERVED_UNUSED) {
            return Object.freeze({ ok: false, reason: record.state === AuthorityState.CONSUMED ? 'AUTHORITY_CONSUMED' : 'AUTHORITY_INVALID' });
        }
        if (registry.tokens.has(record.opaqueToken)) return Object.freeze({ ok: false, reason: 'AUTHORITY_REPEATED' });
        return Object.freeze({ ok: true, reason: 'NONE' });
    }

    function claimAuthorityRequestGrant(grant, expectedKind) {
        const record = requestGrantRecords.get(grant);
        if (!record || record.claimed || record.kind !== expectedKind) {
            return Object.freeze({ ok: false, opaqueToken: null, reason: !record ? 'GRANT_INVALID' : record.claimed ? 'GRANT_CONSUMED' : 'AUTHORITY_KIND_MISMATCH' });
        }
        if (!policyAllows(record.policyContext, expectedKind, record.binding, 'CLAIM')) return Object.freeze({ ok: false, opaqueToken: null, reason: 'POLICY_DENIED' });
        record.claimed = true;
        return Object.freeze({ ok: true, opaqueToken: record.opaqueToken, reason: 'NONE' });
    }

    function createCapabilitySnapshot({ binding, evidenceEpoch, capabilities = {} } = {}) {
        if (!isAuthorityBinding(binding) || !validInteger(evidenceEpoch) || !capabilities || typeof capabilities !== 'object') {
            return Object.freeze({ ok: false, snapshot: null, reason: 'CAPABILITY_SNAPSHOT_INVALID' });
        }
        const normalized = {};
        for (const name of CAPABILITY_NAMES) {
            const state = capabilities[name];
            normalized[name] = CAPABILITY_STATES.has(state) ? state : CapabilityState.UNKNOWN;
        }
        const snapshot = Object.freeze({
            binding: Object.freeze({ ...binding }),
            evidenceEpoch,
            capabilities: Object.freeze(normalized)
        });
        return Object.freeze({ ok: true, snapshot, reason: 'NONE' });
    }

    const PATH_DEPENDENCIES = Object.freeze({
        BOOTSTRAP: Object.freeze(['bootstrapRead', 'targetIdentity', 'mainContentOwnership', 'playerTiming']),
        BOOTSTRAP_RESPONSE: Object.freeze(['replayMessages', 'sequentialRead']),
        SEQUENTIAL: Object.freeze(['sequentialRead', 'targetIdentity', 'mainContentOwnership', 'playerTiming']),
        SEQUENTIAL_RESPONSE: Object.freeze(['replayMessages', 'sequentialRead']),
        BUFFER_RESUME: Object.freeze(['sequentialRead', 'targetIdentity', 'mainContentOwnership', 'playerTiming']),
        EARLY_RESUME: Object.freeze(['sequentialRead', 'targetIdentity', 'mainContentOwnership', 'playerTiming']),
        REANCHOR: Object.freeze(['reanchorRead', 'targetIdentity', 'mainContentOwnership', 'playerTiming']),
        REANCHOR_RESPONSE: Object.freeze(['replayMessages', 'sequentialRead']),
        HIDDEN_RECOVERY: Object.freeze(['reanchorRead', 'targetIdentity', 'mainContentOwnership', 'playerTiming']),
        AD_RECOVERY: Object.freeze(['reanchorRead', 'targetIdentity', 'mainContentOwnership', 'playerTiming']),
        MEDIA_PAUSED_RESUME: Object.freeze(['targetIdentity', 'mainContentOwnership', 'playerTiming', 'sequentialRead'])
    });

    function canUseCapabilityPath(path, snapshot, currentBinding = null) {
        const required = PATH_DEPENDENCIES[path];
        if (!required || !snapshot || !isAuthorityBinding(snapshot.binding) ||
            (currentBinding && !authorityBindingsEqual(snapshot.binding, currentBinding))) {
            return Object.freeze({ allowed: false, reason: 'CAPABILITY_SNAPSHOT_INVALID', unavailable: Object.freeze([]) });
        }
        const unavailable = required.filter((name) => snapshot.capabilities?.[name] !== CapabilityState.SUPPORTED)
            .map((name) => Object.freeze({ name, state: CAPABILITY_STATES.has(snapshot.capabilities?.[name]) ? snapshot.capabilities[name] : CapabilityState.UNKNOWN }));
        return Object.freeze({
            allowed: unavailable.length === 0,
            reason: unavailable.length === 0 ? 'NONE' : 'CAPABILITY_REQUIRED_UNAVAILABLE',
            unavailable: Object.freeze(unavailable)
        });
    }

    function classifyForegroundHiddenDurationMs(elapsedMs) {
        if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return 'UNKNOWN';
        if (elapsedMs <= 5000) return 'VERY_SHORT';
        if (elapsedMs <= 30000) return 'SHORT';
        if (elapsedMs <= 120000) return 'MEDIUM';
        return 'LONG';
    }

    function evaluateForegroundRetainedDiagnosticEligibility(facts = {}) {
        const required = ['armed', 'captured', 'hiddenObserved', 'visibleObserved', 'bindingCurrent',
            'ownershipCurrent', 'capabilityAllowed', 'documentVisible', 'noAd', 'noSeek', 'noNavigation',
            'noReadRequest', 'noReanchorRequest', 'noDiagnosticConflict', 'noDiagnosticRequest',
            'controlStopped', 'tokenAvailable', 'contextAvailable'];
        if (facts.terminal === true || facts.requestCount !== 0) return Object.freeze({ allowed: false, reason: 'ALREADY_CONSUMED' });
        if (required.some((name) => facts[name] !== true)) {
            return Object.freeze({ allowed: false, reason: facts.bindingCurrent === false ? 'STALE_BINDING' : 'VISIBLE_PRECONDITION_FAILED' });
        }
        return Object.freeze({ allowed: true, reason: 'NONE' });
    }

    function evaluateForegroundRecoveryEligibility(facts = {}) {
        const requiredTrue = [
            'visible', 'replayTarget', 'lifecycleCurrent', 'revisionCurrent', 'targetCurrent',
            'authorityAvailable', 'authorityUnused', 'authorityBindingCurrent', 'authorityUnconsumed',
            'noAd', 'noSeek', 'ownershipCurrent', 'playerTimingValid', 'noRequestConflict',
            'capabilityAllowed', 'controlSuspendedHidden'
        ];
        for (const key of requiredTrue) {
            if (facts[key] !== true) return Object.freeze({ allowed: false, reason: key });
        }
        return Object.freeze({ allowed: true, reason: 'ELIGIBLE' });
    }

    function createReplayState(phase = ReplayPhase.STOPPED, suspendedReason = null, resumeTarget = null) {
        if (!PHASES.has(phase)) return null;
        if (phase !== ReplayPhase.SUSPENDED) {
            if (suspendedReason !== null || resumeTarget !== null) return null;
            return Object.freeze({ phase });
        }
        if (!SUSPEND_REASONS.has(suspendedReason)) return null;
        if (suspendedReason === SuspendedReason.MEDIA_PAUSED) {
            if (![ReplayPhase.READING, ReplayPhase.BUFFER_PAUSED].includes(resumeTarget)) return null;
            return Object.freeze({ phase, suspendedReason, resumeTarget });
        }
        if (resumeTarget !== null) return null;
        return Object.freeze({ phase, suspendedReason });
    }

    function result(nextState, authorityAction = 'NONE', pendingAction = 'NONE', requestIntent = 'NONE', failure = 'NONE') {
        return Object.freeze({ nextState, authorityAction, pendingAction, requestIntent, failure });
    }

    function noOp(state) {
        return result(state, AuthorityAction.KEEP, PendingAction.KEEP, RequestIntent.NONE, TransitionFailure.NO_OP);
    }

    function stopped(failure = TransitionFailure.NONE) {
        return result(createReplayState(ReplayPhase.STOPPED), AuthorityAction.INVALIDATE_ALL, PendingAction.CLEAR, RequestIntent.NONE, failure);
    }

    function reduceReplayControlState(state, event, facts = {}) {
        if (!state || !PHASES.has(state.phase) || !EVENTS.has(event)) {
            return stopped(TransitionFailure.FORBIDDEN_EVENT);
        }
        if (event === ReplayEvent.PLAYBACK_RATE_CHANGED) return noOp(state);
        if (['NAVIGATION', 'TARGET_CHANGED', 'DISABLE', 'GENERATION_INVALIDATED'].includes(event)) {
            return stopped(TransitionFailure.NONE);
        }
        if (event === ReplayEvent.CAPABILITY_LOST) {
            return facts.optional === true ? noOp(state) : stopped(TransitionFailure.CAPABILITY_REQUIRED_UNAVAILABLE);
        }
        if (event === ReplayEvent.AUTHORITY_FAILURE) return stopped(TransitionFailure.AUTHORITY_FAILURE);
        if (event === ReplayEvent.HIDDEN_ENTER) {
            if (state.phase === ReplayPhase.STOPPED) return noOp(state);
            return result(createReplayState(ReplayPhase.SUSPENDED, SuspendedReason.HIDDEN), AuthorityAction.RETAIN_ELIGIBLE_REANCHOR, PendingAction.CLEAR);
        }
        if (event === ReplayEvent.AD_ENTER) {
            if (state.phase === ReplayPhase.STOPPED) return noOp(state);
            if (state.phase === ReplayPhase.SUSPENDED && state.suspendedReason === SuspendedReason.HIDDEN) return noOp(state);
            return result(createReplayState(ReplayPhase.SUSPENDED, SuspendedReason.AD), AuthorityAction.INVALIDATE_ALL, PendingAction.CLEAR);
        }

        switch (state.phase) {
        case ReplayPhase.STOPPED:
            if (event === ReplayEvent.LIFECYCLE_START) return result(createReplayState(ReplayPhase.BOOTSTRAPPING), AuthorityAction.NONE, PendingAction.CLEAR);
            return event === ReplayEvent.DISABLE ? stopped() : result(state, AuthorityAction.NONE, PendingAction.NONE, RequestIntent.NONE, TransitionFailure.FORBIDDEN_EVENT);
        case ReplayPhase.BOOTSTRAPPING:
            // Initial paused media holds the original unused bootstrap, not a saved SEQUENTIAL/grant.
            // MEDIA_PLAY only permits fresh readiness revalidation; authorization remains separate.
            if (['MEDIA_PAUSE', 'MEDIA_PLAY'].includes(event) && facts.initialBootstrap === true) return noOp(state);
            if (event === ReplayEvent.BOOTSTRAP_AUTHORIZED) return result(state, AuthorityAction.KEEP, PendingAction.KEEP, RequestIntent.REQUEST_BOOTSTRAP);
            if (event === ReplayEvent.BOOTSTRAP_SUCCEEDED) return result(createReplayState(ReplayPhase.READING), AuthorityAction.ACCEPT_FRESH_SEQUENTIAL, PendingAction.RECLASSIFY);
            if (event === ReplayEvent.INITIAL_ALIGNMENT_REQUIRED) return result(createReplayState(ReplayPhase.REANCHORING), AuthorityAction.INVALIDATE_ACTIVE, PendingAction.CLEAR);
            if (['BOOTSTRAP_FAILED', 'SEEK_STARTED', 'SEEK_COMPLETED'].includes(event)) return stopped();
            break;
        case ReplayPhase.READING:
            if (event === ReplayEvent.SEQUENTIAL_AUTHORIZED) return result(state, AuthorityAction.KEEP, PendingAction.KEEP, RequestIntent.REQUEST_SEQUENTIAL);
            if (event === ReplayEvent.SEQUENTIAL_SUCCEEDED) return result(state, AuthorityAction.ACCEPT_FRESH_SEQUENTIAL, PendingAction.RECLASSIFY);
            if (event === ReplayEvent.BUFFER_HIGH_WATERMARK) return result(createReplayState(ReplayPhase.BUFFER_PAUSED), AuthorityAction.SAVE_SEQUENTIAL, PendingAction.KEEP);
            if (event === ReplayEvent.EARLY_RESUME_COMPLETED) return result(createReplayState(ReplayPhase.BUFFER_PAUSED), AuthorityAction.SAVE_SEQUENTIAL, PendingAction.KEEP);
            if (['SEEK_STARTED', 'SEEK_COMPLETED'].includes(event)) return result(createReplayState(ReplayPhase.REANCHORING), AuthorityAction.INVALIDATE_ACTIVE, PendingAction.CLEAR);
            if (event === ReplayEvent.REANCHOR_AUTHORIZED) return result(createReplayState(ReplayPhase.REANCHORING), AuthorityAction.INVALIDATE_ACTIVE,
                facts.preservePending === true ? PendingAction.KEEP : PendingAction.CLEAR, RequestIntent.REQUEST_REANCHOR);
            if (event === ReplayEvent.MEDIA_PAUSE) return result(createReplayState(ReplayPhase.SUSPENDED, SuspendedReason.MEDIA_PAUSED, ReplayPhase.READING), AuthorityAction.KEEP, PendingAction.KEEP);
            if (event === ReplayEvent.SEQUENTIAL_FAILED) return stopped();
            break;
        case ReplayPhase.BUFFER_PAUSED:
            if ([ReplayEvent.BUFFER_LOW_WATERMARK, ReplayEvent.EARLY_RESUME_ELIGIBLE].includes(event)) {
                return result(createReplayState(ReplayPhase.READING), AuthorityAction.RESTORE_SAVED, PendingAction.KEEP, RequestIntent.REQUEST_SEQUENTIAL);
            }
            if (['SEEK_STARTED', 'SEEK_COMPLETED'].includes(event)) return result(createReplayState(ReplayPhase.REANCHORING), AuthorityAction.INVALIDATE_ALL, PendingAction.CLEAR);
            if (event === ReplayEvent.MEDIA_PAUSE) return result(createReplayState(ReplayPhase.SUSPENDED, SuspendedReason.MEDIA_PAUSED, ReplayPhase.BUFFER_PAUSED), AuthorityAction.KEEP, PendingAction.KEEP);
            if (event === ReplayEvent.SEQUENTIAL_FAILED) return stopped();
            break;
        case ReplayPhase.REANCHORING:
            if (event === ReplayEvent.REANCHOR_AUTHORIZED) return result(state, AuthorityAction.KEEP, PendingAction.CLEAR, RequestIntent.REQUEST_REANCHOR);
            if (event === ReplayEvent.REANCHOR_SUCCEEDED) return result(createReplayState(ReplayPhase.READING), AuthorityAction.ACCEPT_FRESH_SEQUENTIAL, PendingAction.RECLASSIFY);
            if (event === ReplayEvent.SEEK_STARTED || event === ReplayEvent.SEEK_COMPLETED) return result(state, AuthorityAction.INVALIDATE_ACTIVE, PendingAction.CLEAR);
            if (event === ReplayEvent.REANCHOR_FAILED) return stopped();
            break;
        case ReplayPhase.SUSPENDED:
            if (state.suspendedReason === SuspendedReason.HIDDEN) {
                if (event === ReplayEvent.VISIBLE_ENTER) {
                    return facts.adActive === true
                        ? result(createReplayState(ReplayPhase.SUSPENDED, SuspendedReason.AD), AuthorityAction.INVALIDATE_ALL, PendingAction.CLEAR)
                        : facts.recoveryEligible === true
                            ? result(createReplayState(ReplayPhase.REANCHORING), AuthorityAction.KEEP, PendingAction.CLEAR)
                            : stopped(TransitionFailure.AUTHORITY_FAILURE);
                }
                if (['MEDIA_PAUSE', 'SEEK_STARTED', 'SEEK_COMPLETED'].includes(event)) return noOp(state);
            } else if (state.suspendedReason === SuspendedReason.AD) {
                if (event === ReplayEvent.AD_EXIT_READY) {
                    return facts.hidden === true
                        ? result(createReplayState(ReplayPhase.SUSPENDED, SuspendedReason.HIDDEN), AuthorityAction.INVALIDATE_ALL, PendingAction.CLEAR)
                        : result(createReplayState(ReplayPhase.REANCHORING), AuthorityAction.INVALIDATE_ACTIVE, PendingAction.CLEAR);
                }
                if (['MEDIA_PAUSE', 'SEEK_STARTED', 'SEEK_COMPLETED'].includes(event)) return noOp(state);
            } else if (state.suspendedReason === SuspendedReason.MEDIA_PAUSED) {
                if (event === ReplayEvent.MEDIA_PLAY) return result(createReplayState(state.resumeTarget), AuthorityAction.KEEP, PendingAction.KEEP);
                if (event === ReplayEvent.SEEK_STARTED || event === ReplayEvent.SEEK_COMPLETED) return result(createReplayState(ReplayPhase.REANCHORING), AuthorityAction.INVALIDATE_ALL, PendingAction.CLEAR);
            }
            break;
        }
        return result(state, AuthorityAction.NONE, PendingAction.NONE, RequestIntent.NONE, TransitionFailure.FORBIDDEN_EVENT);
    }

    function evaluateInitialReplayAlignment({ targetOffsetMsec, coverage, reanchorEligible, attempted } = {}) {
        if (!Number.isSafeInteger(targetOffsetMsec) || targetOffsetMsec < 0) {
            return Object.freeze({ action: 'HOLD', reason: 'PLAYER_TIMING_UNKNOWN' });
        }
        if (targetOffsetMsec === 0 || coverage === 'ALIGNED') {
            return Object.freeze({ action: 'COMMIT_BOOTSTRAP', reason: 'ALIGNED' });
        }
        if (coverage !== 'OUTSIDE' && coverage !== 'UNKNOWN') {
            return Object.freeze({ action: 'HOLD', reason: 'COVERAGE_UNKNOWN' });
        }
        if (attempted === true) return Object.freeze({ action: 'HOLD', reason: 'ATTEMPT_USED' });
        if (reanchorEligible !== true) return Object.freeze({ action: 'HOLD', reason: 'AUTHORITY_UNAVAILABLE' });
        return Object.freeze({ action: 'ALIGN_ONCE', reason: coverage });
    }

    function retainSequentialAuthorityForMediaPause(savedAuthority, observedAuthority) {
        return savedAuthority || observedAuthority || null;
    }

    function createShadowController(initialState = createReplayState(ReplayPhase.STOPPED)) {
        let state = initialState || createReplayState(ReplayPhase.STOPPED);
        let transitionCount = 0;
        let mismatchCount = 0;
        let latestMismatch = ShadowMismatch.NONE;
        function dispatch(event, facts = {}, legacyPhase = null) {
            const transition = reduceReplayControlState(state, event, facts);
            transitionCount += 1;
            if (transition.failure !== TransitionFailure.FORBIDDEN_EVENT) state = transition.nextState;
            if (legacyPhase && PHASES.has(legacyPhase) && legacyPhase !== state.phase) {
                latestMismatch = ShadowMismatch.PHASE_MISMATCH;
                mismatchCount += 1;
            } else if (transition.failure === TransitionFailure.FORBIDDEN_EVENT) {
                latestMismatch = ShadowMismatch.FORBIDDEN_LEGACY_TRANSITION;
                mismatchCount += 1;
            } else latestMismatch = ShadowMismatch.NONE;
            return status();
        }
        function status() {
            return Object.freeze({
                shadowPhase: state.phase,
                shadowSuspendedReason: state.suspendedReason || 'NONE',
                shadowResumeTarget: state.resumeTarget || 'NONE',
                transitionCount,
                mismatchCount,
                latestMismatch
            });
        }
        function compareCapability(path, snapshot, currentBinding, legacyAllowed) {
            const evaluation = canUseCapabilityPath(path, snapshot, currentBinding);
            if (evaluation.allowed !== (legacyAllowed === true)) {
                latestMismatch = ShadowMismatch.CAPABILITY_PATH_MISMATCH;
                mismatchCount += 1;
            }
            return Object.freeze({ shadowAllowed: evaluation.allowed, legacyAllowed: legacyAllowed === true });
        }
        return Object.freeze({ dispatch, status, compareCapability });
    }

    const api = Object.freeze({
        AuthorityKind, AuthorityState, ReplayPhase, SuspendedReason, CapabilityState, CapabilityName,
        ReplayEvent, AuthorityAction, PendingAction, RequestIntent, TransitionFailure, ShadowMismatch,
        PATH_DEPENDENCIES, createAuthorityBinding, isAuthorityBinding, authorityBindingsEqual,
        createReplayAuthority, transitionAuthority, invalidateAuthority, authorityDiagnostic,
        createOwnerPolicyContext, invalidateOwnerPolicyContext, isOwnerPolicyContextCurrent,
        createConsumedAuthorityRegistry, authorizeAuthorityRequest, inspectAuthorityRequestEligibility, claimAuthorityRequestGrant,
        createCapabilitySnapshot, canUseCapabilityPath, classifyForegroundHiddenDurationMs,
        evaluateForegroundRetainedDiagnosticEligibility,
        evaluateForegroundRecoveryEligibility,
        createReplayState, reduceReplayControlState, evaluateInitialReplayAlignment,
        retainSequentialAuthorityForMediaPause, createShadowController
    });

    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    global.LiveFlowReplayControlPlaneCore = api;
})(typeof window !== 'undefined' ? window : globalThis);

},
"src/response-body.js":function(module,exports,require){
﻿'use strict';
// Private response stream boundary. No numeric Host default, network or retry.
function validResponsePolicy(p){return p&&Number.isSafeInteger(p.maxBytes)&&p.maxBytes>0;}
function bodyError(code,localBodySettled,bytes){return Object.assign(Error(code),{code,localBodySettled,bytes});}
async function readBoundedJSON(response,policy,{signal,parse=JSON.parse}={}){
 if(!validResponsePolicy(policy))throw bodyError('RESPONSE_POLICY_UNQUALIFIED',false,0);
 let reader,bytes=0,eof=false,cancelPromise=null,aborted=false,abortWake;
 const abortNotice=new Promise(resolve=>{abortWake=resolve;}),sentinel={};
 let headerOversize=false,contentLengthPresent=false,contentLengthValue;try{const raw=response.headers?.get('content-length');contentLengthPresent=typeof raw==='string';if(contentLengthPresent&&/^\d+$/.test(raw.trim())){const n=Number(raw);if(Number.isSafeInteger(n)&&n>=0){contentLengthValue=n;headerOversize=n>policy.maxBytes;}}}catch{}
 const metadata=()=>Object.freeze({bytes,contentLengthPresent,...(contentLengthValue===undefined?{}:{contentLengthValue})});
 // Content-Length is advisory (may describe compressed bytes or be incorrect).
 // Only decoded stream bytes below decide admission; header never raises the cap.
 async function cancel(){if(!cancelPromise)cancelPromise=Promise.resolve().then(()=>reader.cancel());await cancelPromise;}
 const onAbort=()=>{aborted=true;void cancel().catch(()=>{});abortWake(sentinel);};
 try{
  if(!response.body||typeof response.body.getReader!=='function')throw bodyError('BODY_STREAM_UNAVAILABLE',response.body===null,bytes);
  reader=response.body.getReader();signal?.addEventListener('abort',onAbort,{once:true});if(signal?.aborted)onAbort();
  const decoder=new TextDecoder('utf-8',{fatal:true}),parts=[];
  for(;;){if(aborted)throw Error('BODY_ABORTED');const result=await Promise.race([reader.read(),abortNotice]);if(result===sentinel||aborted)throw Error('BODY_ABORTED');
   if(!result||typeof result.done!=='boolean')throw Error('BODY_PROTOCOL');if(result.done){eof=true;break;}
   const value=result.value;if(!ArrayBuffer.isView(value)||value.BYTES_PER_ELEMENT!==1)throw Error('BODY_CHUNK_INVALID');
   bytes+=value.byteLength;if(!Number.isSafeInteger(bytes)||bytes>policy.maxBytes)throw Error('RESPONSE_BODY_LIMIT');
   try{parts.push(decoder.decode(new Uint8Array(value.buffer,value.byteOffset,value.byteLength),{stream:true}));}catch{throw Error('INVALID_UTF8');}
  }
  try{parts.push(decoder.decode());}catch{throw Error('INVALID_UTF8');}if(aborted)throw Error('BODY_ABORTED');
  let payload;try{payload=parse(parts.join(''));}catch{throw Error('INVALID_JSON');}return Object.freeze({payload,...metadata(),headerOversize,localBodySettled:true});
 }catch(error){let settled=eof||error?.localBodySettled===true;if(reader&&!settled)try{await cancel();settled=true;}catch{}
  const codes=['BODY_STREAM_UNAVAILABLE','BODY_ABORTED','BODY_PROTOCOL','BODY_CHUNK_INVALID','RESPONSE_BODY_LIMIT','INVALID_UTF8','INVALID_JSON'];
  throw Object.assign(bodyError(codes.includes(error?.message)?error.message:'RESPONSE_BODY_INVALID',settled,bytes),metadata());
 }finally{try{signal?.removeEventListener('abort',onAbort);}catch{}try{reader?.releaseLock();}catch{}}
}
async function cancelBody(response){try{if(response.body===null)return true;if(!response.body||typeof response.body.cancel!=='function')return false;await response.body.cancel();return true;}catch{return false;}}
module.exports=Object.freeze({readBoundedJSON,cancelBody,validResponsePolicy});

},
"src/runtime-source-registry.js":function(module,exports,require){
'use strict';

const scheduler = require('./scheduler-runtime.js');
const pending = require('./pending-selection.js');
const MAX_RETAINED_RUNTIME_SOURCES_PER_OWNER = 64;

// Extension-private diagnostic ownership. No Product work is authorized here.
function createRuntimeSourceRegistry({ owner, onProof }) {
    if (!owner || typeof owner !== 'object' || typeof onProof !== 'function') return null;
    const retained = new Map(), runtimes = new WeakMap(), routes = new WeakMap();
    const seen = new WeakSet(), queued = new WeakSet(), items = new WeakMap(), attempts = new WeakMap();
    const faults = new Set(), events = [];
    let dependencies = null, busy = false, released = 0, current = null, productFence = null, privateParticipation = null;
    const totals = { item: 0, evaluation: 0 };
    const fault = reason => { faults.add(reason); };
    function enqueue(kind, proof, record) {
        if (faults.size) return;
        if (!proof || typeof proof !== 'object' || seen.has(proof) || queued.has(proof) || routes.has(proof)) { fault('DUPLICATE_PROOF'); return; }
        if (events.length >= 64 + 1024 * 10) { fault('PROOF_BUFFER_OVERFLOW'); return; }
        if (record) routes.set(proof, { record, kind });
        queued.add(proof); events.push({ kind, proof, record });
        if (['item','evaluation','renderer','content'].includes(kind)) onProof(kind, proof);
    }
    function create(options) {
        const offeredFence = options.productMutationFence;
        if (offeredFence) {
            const participates = typeof offeredFence.participates === 'function' ? offeredFence.participates() : null;
            if (participates !== true && participates !== false) throw new TypeError('ORIGINAL_PRODUCT_PARTICIPATION_UNKNOWN');
            if (privateParticipation !== null && privateParticipation !== participates) throw new TypeError('ORIGINAL_PRODUCT_PATH_MISMATCH');
            if (privateParticipation === null) privateParticipation = participates;
        } else if (privateParticipation === null) privateParticipation = false;
        if (options.productMutationFence && options.productMutationFence !== productFence) {
            if (current || privateParticipation === true) {
                if (productFence || current) throw new TypeError('ORIGINAL_PRODUCT_FENCE_MISMATCH');
            }
            productFence = options.productMutationFence;
        }
        if (productFence) options = { ...options, productMutationFence: productFence };
        // Only the existing current reference holds an untracked source. Never
        // overwrite queued/busy original Product work after diagnostic overflow.
        if (current && !runtimes.has(current) && privateParticipation === true &&
            (typeof productFence?.quiescent !== 'function' || productFence.quiescent() !== true ||
                typeof current.replacementReady !== 'function' || current.replacementReady() !== true))
            throw new TypeError('ORIGINAL_RUNTIME_NOT_QUIESCENT');
        let record = null;
        const tracked = faults.size === 0 && retained.size < MAX_RETAINED_RUNTIME_SOURCES_PER_OWNER;
        if (!tracked) {
            if (!faults.size) fault('RUNTIME_SOURCE_OVERFLOW');
            const runtime = scheduler.createSchedulerRuntime(options);
            if (runtime) current = runtime;
            return runtime ? Object.freeze({ runtime, tracked: false }) : null;
        }
        const source = scheduler.createPrivateSchedulerRuntime(options,
            (_item, _outcome, proof) => enqueue('evaluation', proof, record),
            (_event, proof) => enqueue('item', proof, record));
        if (!source) return null;
        const identity = scheduler.recognizePrivateRuntimeSource(source);
        if (!identity) { fault('SOURCE_IDENTITY'); return null; }
        record = { source, identity, owner, phase: 'ACTIVE', items: new Map(), scopes: new Set(),
            observed: { item: 0, evaluation: 0 }, detached: null, seal: null };
        source.watchSealedFault(() => fault('SOURCE_AFTER_SEAL'));
        retained.set(identity, record); runtimes.set(source.runtime, record);
        current = source.runtime;
        return Object.freeze({ runtime: source.runtime, tracked: true, identity });
    }
    function recognize(kind, proof) {
        const route = routes.get(proof), r = route?.record;
        if (!r || route.kind !== kind || r.phase === 'RELEASED' || retained.get(r.identity) !== r) return null;
        return kind === 'item' ? r.source.recognizeProof(proof) : r.source.recognizeEvaluationProof(proof);
    }
    function sourceStatus(kind) {
        let count = totals[kind];
        for (const r of retained.values()) {
            const s = r.source.observationStatus();
            if (s.state !== 'OBSERVING') fault('SOURCE_FAULT');
            count += kind === 'item' ? s.itemAttempts : s.attempts;
        }
        if (!Number.isSafeInteger(count)) fault('COUNTER_OVERFLOW');
        return Object.freeze({ state: faults.size ? 'UNKNOWN' : 'OBSERVING',
            itemAttempts: kind === 'item' ? count : undefined, attempts: kind === 'evaluation' ? count : undefined,
            faults: Object.freeze([...faults]) });
    }
    function router(kind) {
        return Object.freeze({ recognize: proof => recognize(kind, proof),
            isDelivering: () => [...retained.values()].some(r => r.source.isProofDelivering()),
            status: () => sourceStatus(kind),
            coverage: () => { const s = sourceStatus(kind); return kind === 'item' ? s.itemAttempts : s.attempts; } });
    }
    function connect(value) {
        if (dependencies || retained.size || events.length || !value ||
            typeof value.content?.recognizeProof !== 'function' || typeof value.renderer?.recognizeProof !== 'function' ||
            typeof value.renderer?.recognizeRuntimeProof !== 'function' || typeof value.collector?.wasConsumed !== 'function') return false;
        dependencies = Object.freeze({ ...value }); return true;
    }
    function locate(item) {
        let found = null;
        for (const r of retained.values()) if (r.source.ownsItem(item)) {
            if (found) { fault('ITEM_SOURCE_AMBIGUOUS'); return null; } found = r;
        }
        return found;
    }
    function consume(entry) {
        const { kind, proof } = entry;
        if (seen.has(proof)) throw Error('DUPLICATE_PROOF');
        let receipt;
        if (kind === 'detached') receipt = dependencies.renderer.recognizeRuntimeProof(proof);
        else if (kind === 'content') receipt = dependencies.content.recognizeProof(proof);
        else if (kind === 'renderer') receipt = dependencies.renderer.recognizeProof(proof);
        else receipt = recognize(kind, proof);
        if (receipt?.state !== 'FINAL_DELIVERED') throw Error('UNFINALIZED_PROOF');
        if (kind !== 'detached' && dependencies.collector.wasConsumed(proof) !== true) throw Error('COLLECTOR_CONSUMPTION_MISSING');
        seen.add(proof);
        if (kind === 'detached') {
            const r = runtimes.get(receipt.runtime);
            if (!r || r.phase !== 'ACTIVE' || receipt.kind !== 'RUNTIME_DETACHED') throw Error('DETACH_IDENTITY');
            r.detached = proof; r.phase = 'RETIRING';
            r.seal = r.source.seal();
            if (!r.seal) throw Error('SOURCE_SEAL_MISSING');
            return;
        }
        if (kind === 'content') {
            if (receipt.event.disposition !== 'ADMITTED') return;
            const { item, occurrence } = receipt.event, r = locate(item);
            if (!r || items.has(item) || !occurrence || !receipt.identity.scope || !receipt.identity.pendingOwner) throw Error('CONTENT_SOURCE_IDENTITY');
            const obligation = { item, occurrence, identity: receipt.identity, removed: false,
                attempt: null, rejected: false, confirmed: false, result: null, commit: null, native: false };
            r.scopes.add(receipt.identity.scope);
            r.items.set(item, obligation); items.set(item, { record: r, obligation }); return;
        }
        if (kind === 'renderer') {
            const original = attempts.get(receipt.identity?.attempt), o = original?.obligation;
            if (!o || receipt.identity.scope !== o.identity.scope || receipt.identity.pendingOwner !== o.identity.pendingOwner) throw Error('RENDERER_SOURCE_IDENTITY');
            if (receipt.kind === 'RENDER_COMMIT') {
                if (o.commit) throw Error('DUPLICATE_COMMIT'); o.commit = receipt.identity;
            } else if (receipt.kind === 'RENDER_TERMINAL') {
                if (o.native || receipt.identity !== o.commit || receipt.cleanup !== true ||
                    !['FINISHED','REJECTED'].includes(receipt.settlement)) throw Error('NATIVE_OBLIGATION');
                o.native = true;
            } else if (receipt.kind === 'RENDER_RESULT') o.result = receipt;
            else throw Error('RENDERER_PROOF_KIND');
            return;
        }
        const r = entry.record, original = items.get(receipt.event.item);
        if (!r || !original || original.record !== r) throw Error('ITEM_SOURCE_IDENTITY');
        r.observed[kind]++;
        const o = original.obligation, e = receipt.event;
        if (kind === 'evaluation') { if (e.outcome === 'THREW') throw Error('EVALUATION_FAULT'); return; }
        if (e.type === 'LAUNCH_REQUESTED') {
            if (o.attempt || !e.attempt) throw Error('ATTEMPT_IDENTITY');
            o.attempt = e.attempt; attempts.set(e.attempt, original);
        } else if (e.type === 'LAUNCH_REJECTED') o.rejected = true;
        else if (e.type === 'ITEM_REMOVED') { if (o.removed) throw Error('DUPLICATE_REMOVAL'); o.removed = true; }
        else if (e.type === 'LAUNCH_CONFIRMED') o.confirmed = true;
    }
    function terminal(o) {
        if (!o.removed) return false;
        if (!o.attempt) return true;
        if (o.commit) return o.confirmed && o.native;
        return o.rejected && o.result?.created === false && ['drop','defer'].includes(o.result.status);
    }
    function drain() {
        if (busy) { fault('REENTRANT'); return false; }
        if (!dependencies || dependencies.collector.isDelivering() || [...retained.values()].some(r => r.source.isProofDelivering()) ||
            dependencies.renderer.isProofDelivering() || dependencies.content.isProofDelivering()) return false;
        busy = true;
        try {
            // C1 is the sole actual proof consumer. This registry only reads its
            // certified producer receipts after consumption; no second C1-R call.
            const candidate = dependencies.collector.snapshot();
            if (candidate.faults.length) fault('COLLECTOR_SOURCE_FAULT');
            const batch = events.splice(0);
            batch.sort((a,b) => (a.kind === 'content' ? 0 : 1) - (b.kind === 'content' ? 0 : 1));
            for (const e of batch) { queued.delete(e.proof); try { consume(e); } catch (error) { fault(error.message); } }
            dependencies.collector.retireComplete();
            for (const r of retained.values()) {
                for (const [item, o] of r.items) if (terminal(o) && !dependencies.collector.retainsItem(item)) {
                    r.items.delete(item); items.delete(item); if (o.attempt) attempts.delete(o.attempt);
                }
                const s = r.source.observationStatus();
                if (s.state !== 'OBSERVING') fault('SOURCE_FAULT');
                if (r.phase === 'RETIRING' && !faults.size && r.source.recognizeSealProof(r.seal) &&
                    r.observed.item === s.itemAttempts && r.observed.evaluation === s.attempts &&
                    [...r.items.values()].every(terminal)) r.phase = 'FINALIZED';
            }
            return !faults.size;
        } catch (_) { fault('REGISTRY_DRAIN_FAILED'); return false; }
        finally { busy = false; }
    }
    function release(identity) {
        drain();
        const r = retained.get(identity);
        if (!r || r.phase !== 'FINALIZED' || !r.source.recognizeSealProof(r.seal)) return false;
        dependencies.collector.retireComplete();
        if ([...r.items.keys()].some(item => dependencies.collector.retainsItem(item))) return false;
        const s = r.source.observationStatus();
        totals.item += s.itemAttempts; totals.evaluation += s.attempts;
        if (![totals.item, totals.evaluation, released + 1].every(Number.isSafeInteger)) { fault('COUNTER_OVERFLOW'); return false; }
        for (const o of r.items.values()) { items.delete(o.item); if (o.attempt) attempts.delete(o.attempt); }
        if(current===r.source.runtime)current=null;
        r.items.clear(); r.scopes.clear(); runtimes.delete(r.source.runtime); r.source = null;
        r.phase = 'RELEASED'; retained.delete(identity); released++; return true;
    }
    function actualRuntimes() {
        const values = [...retained.values()].map(r => r.source.runtime);
        if (current && !values.includes(current)) values.push(current);
        return values;
    }
    const pendingRuntime = Object.freeze({
        mutationQuiescent: () => actualRuntimes().every(runtime =>
            typeof runtime.mutationQuiescent === 'function' && runtime.mutationQuiescent()),
        resumeArms() { for (const runtime of actualRuntimes()) runtime.resumeArms?.(); },
        queue: Object.freeze({
            snapshot: () => actualRuntimes().flatMap(runtime => runtime.queue.snapshot()),
            successfulLaunchSequence: () => {
                const value = actualRuntimes().reduce((n,r) => n + r.queue.successfulLaunchSequence(), 0);
                if (!Number.isSafeInteger(value)) { fault('COUNTER_OVERFLOW'); throw new TypeError('SOURCE_CREDIT_UNKNOWN'); }
                return value;
            }
        }),
        status: () => Object.freeze({ state: actualRuntimes().some(r => r.status().state === 'EVALUATING') ? 'EVALUATING' : 'IDLE',
            pendingCount: actualRuntimes().reduce((n,r) => n + r.queue.snapshot().length, 0) }),
        enqueue: (...args) => current ? current.enqueue(...args) : false,
        removePendingOwner(binding) {
            const sources = actualRuntimes();
            if (sources.some(r => r.status().state === 'EVALUATING')) return Object.freeze({ status: 'FAILED', count: 0 });
            let count = 0;
            for (const runtime of sources) {
                if (!runtime.queue.snapshot().some(item => pending.samePendingOwner(item.pendingOwner, binding))) continue;
                const result = runtime.removePendingOwner(binding);
                if (!['APPLIED','STALE_OR_NOT_FOUND'].includes(result.status) || !Number.isSafeInteger(result.count))
                    return Object.freeze({ status: 'FAILED', count: null });
                count += result.count;
                if (!Number.isSafeInteger(count)) { fault('COUNTER_OVERFLOW'); return Object.freeze({ status: 'FAILED', count: null }); }
            }
            return Object.freeze({ status: count ? 'APPLIED' : 'STALE_OR_NOT_FOUND', count });
        }
    });
    return Object.freeze({ create, connect, drain, release, pendingRuntime, itemSource: router('item'), evaluationSource: router('evaluation'),
        disable: () => fault('EXTERNAL_SOURCE_FAULT'),
        sources: () => Object.freeze([...retained.keys()]),
        observeContent: proof => enqueue('content', proof, null), observeRenderer: proof => enqueue('renderer', proof, null),
        observeDetached: proof => enqueue('detached', proof, null),
        status: () => Object.freeze({ state: faults.size ? 'UNKNOWN' : 'OBSERVING', retained: retained.size, released,
            maximum: MAX_RETAINED_RUNTIME_SOURCES_PER_OWNER, faults: Object.freeze([...faults]) }),
        generation: identity => { const r = retained.get(identity); return r ? Object.freeze({ phase: r.phase, owner: r.owner,
            source: r.identity, scopes: Object.freeze([...r.scopes]),
            unresolved: [...r.items.values()].filter(o => !terminal(o)).length }) : null; }
    });
}
module.exports = Object.freeze({ createRuntimeSourceRegistry, MAX_RETAINED_RUNTIME_SOURCES_PER_OWNER });

},
"src/scheduler-foundations.js":function(module,exports,require){
(function (global) {
    const DENSITY_LEVELS = Object.freeze(['NORMAL', 'COMPACT', 'DENSE', 'MAX_READABLE']);
    const SOURCE_ACTIVITY_BANDS = Object.freeze(['LOW', 'MEDIUM', 'HIGH', 'BURST']);
    const PROMOTION_PROVENANCE = Object.freeze(['SOURCE_ACTIVITY', 'PRESSURE_RESCUE', 'BOTH']);
    const LANE_BAND_CLASSES = Object.freeze(['UPPER', 'UPPER_TO_MID', 'BROAD', 'FULL_SAFE']);
    const COLLISION_ALLOWANCE_CLASSES = Object.freeze(['CONSERVATIVE', 'LIMITED_CATCH_UP', 'BOUNDED_OVERLAP', 'MAXIMUM_READABLE_RESCUE']);
    const SPECIAL_FIT_RESULTS = Object.freeze({ FIT: 'FIT', SCALED: 'SCALED', UNREPRESENTABLE: 'UNREPRESENTABLE_SPECIAL' });

    function clamp(value, minimum, maximum) {
        return Math.min(maximum, Math.max(minimum, value));
    }

    function computePressure({ pendingCount, oldestEligibleTemporalAge, pendingPressureCapacity, maxPendingAge } = {}) {
        if (![pendingCount, oldestEligibleTemporalAge, pendingPressureCapacity, maxPendingAge].every(Number.isFinite) ||
            pendingCount < 0 || oldestEligibleTemporalAge < 0 || pendingPressureCapacity <= 0 || maxPendingAge <= 0) return null;
        const Qc = clamp(pendingCount / pendingPressureCapacity, 0, 1);
        const Qa = clamp(oldestEligibleTemporalAge / maxPendingAge, 0, 1);
        return Object.freeze({ Qc, Qa, pressure: Math.max(Qc, Qa) });
    }

    function computePacing({ pressure, userBaseInterval, minimumInterval, maximumRescueFraction } = {}) {
        if (![pressure, userBaseInterval, minimumInterval, maximumRescueFraction].every(Number.isFinite) ||
            pressure < 0 || pressure > 1 || userBaseInterval <= 0 || minimumInterval <= 0 ||
            minimumInterval > userBaseInterval || maximumRescueFraction < 0 || maximumRescueFraction > 1) return null;
        const rescueIntensity = pressure;
        const requestedInterval = userBaseInterval * (1 - rescueIntensity * maximumRescueFraction);
        return Object.freeze({
            rescueIntensity,
            interval: clamp(requestedInterval, minimumInterval, userBaseInterval),
            credit: 0
        });
    }

    function validActivityBinding(binding) {
        return binding && binding.target !== undefined && binding.timeline !== undefined &&
            Number.isSafeInteger(binding.generation) && binding.generation >= 0;
    }

    function freezeActivityBinding(binding) {
        return Object.freeze({ target: binding.target, timeline: binding.timeline, generation: binding.generation });
    }

    function sameActivityBinding(left, right) {
        return validActivityBinding(left) && validActivityBinding(right) && left.target === right.target &&
            left.timeline === right.timeline && left.generation === right.generation;
    }

    function createSourceActivityState(binding, band = 'LOW', promotionEvidence = 0, releaseEvidence = 0) {
        if (!validActivityBinding(binding) || !SOURCE_ACTIVITY_BANDS.includes(band) ||
            !Number.isInteger(promotionEvidence) || promotionEvidence < 0 ||
            !Number.isInteger(releaseEvidence) || releaseEvidence < 0) return null;
        return Object.freeze({
            binding: freezeActivityBinding(binding),
            band,
            promotionEvidence,
            releaseEvidence
        });
    }

    function validActivityConfig({ bandThresholdsPerSecond, promotionResidence, releaseDwell } = {}) {
        return Array.isArray(bandThresholdsPerSecond) && bandThresholdsPerSecond.length === 3 &&
            bandThresholdsPerSecond.every((value, index) => Number.isFinite(value) && value > 0 &&
                (index === 0 || value > bandThresholdsPerSecond[index - 1])) &&
            Number.isInteger(promotionResidence) && promotionResidence > 0 &&
            Number.isInteger(releaseDwell) && releaseDwell > 0;
    }

    function sourceActivityBandForRate(rate, thresholds) {
        if (rate >= thresholds[2]) return 'BURST';
        if (rate >= thresholds[1]) return 'HIGH';
        if (rate >= thresholds[0]) return 'MEDIUM';
        return 'LOW';
    }

    function evaluateSourceActivity(state, snapshot, config) {
        if (!state || !validActivityBinding(state.binding) || !SOURCE_ACTIVITY_BANDS.includes(state.band) ||
            !snapshot || !validActivityBinding(snapshot.currentBinding) || !validActivityBinding(snapshot.eventBinding) ||
            !Number.isFinite(snapshot.windowStartMs) || !Number.isFinite(snapshot.windowEndMs) ||
            snapshot.windowEndMs <= snapshot.windowStartMs || !Array.isArray(snapshot.facts) ||
            !validActivityConfig(config)) return null;

        const bindingReset = !sameActivityBinding(state.binding, snapshot.currentBinding);
        const currentState = bindingReset ? createSourceActivityState(snapshot.currentBinding) : state;
        if (!sameActivityBinding(snapshot.eventBinding, snapshot.currentBinding)) {
            return Object.freeze({
                state: currentState,
                accepted: false,
                bindingReset,
                currentWindowCount: 0,
                observedRatePerSecond: 0,
                candidateBand: currentState.band,
                promoted: false,
                demoted: false
            });
        }

        const currentFacts = snapshot.facts.filter((fact) => fact && fact.displayable === true &&
            fact.temporalClass === 'CURRENT_WINDOW' && Number.isFinite(fact.mediaTimeMs) &&
            fact.mediaTimeMs >= snapshot.windowStartMs && fact.mediaTimeMs <= snapshot.windowEndMs);
        const observedRatePerSecond = currentFacts.length / ((snapshot.windowEndMs - snapshot.windowStartMs) / 1000);
        const candidateBand = sourceActivityBandForRate(observedRatePerSecond, config.bandThresholdsPerSecond);
        const currentIndex = SOURCE_ACTIVITY_BANDS.indexOf(currentState.band);
        const candidateIndex = SOURCE_ACTIVITY_BANDS.indexOf(candidateBand);
        let nextState = currentState;
        let promoted = false;
        let demoted = false;

        if (candidateIndex > currentIndex) {
            const promotionEvidence = currentState.promotionEvidence + 1;
            if (promotionEvidence >= config.promotionResidence) {
                nextState = createSourceActivityState(snapshot.currentBinding, SOURCE_ACTIVITY_BANDS[currentIndex + 1], 0, 0);
                promoted = true;
            } else {
                nextState = createSourceActivityState(snapshot.currentBinding, currentState.band, promotionEvidence, 0);
            }
        } else if (candidateIndex < currentIndex) {
            const releaseEvidence = currentState.releaseEvidence + 1;
            if (releaseEvidence >= config.releaseDwell) {
                nextState = createSourceActivityState(snapshot.currentBinding, SOURCE_ACTIVITY_BANDS[currentIndex - 1], 0, 0);
                demoted = true;
            } else {
                nextState = createSourceActivityState(snapshot.currentBinding, currentState.band, 0, releaseEvidence);
            }
        } else {
            nextState = createSourceActivityState(snapshot.currentBinding, currentState.band, 0, 0);
        }

        return Object.freeze({
            state: nextState,
            accepted: true,
            bindingReset,
            currentWindowCount: currentFacts.length,
            observedRatePerSecond,
            candidateBand,
            promoted,
            demoted
        });
    }

    function classifyPromotionProvenance({ sourceActivityPromotes, pressureRescuePromotes } = {}) {
        if (typeof sourceActivityPromotes !== 'boolean' || typeof pressureRescuePromotes !== 'boolean') return null;
        if (sourceActivityPromotes && pressureRescuePromotes) return 'BOTH';
        if (sourceActivityPromotes) return 'SOURCE_ACTIVITY';
        if (pressureRescuePromotes) return 'PRESSURE_RESCUE';
        return null;
    }

    function createDensityState(level = 'NORMAL', residence = 0, releaseEvidence = 0) {
        if (!DENSITY_LEVELS.includes(level) || !Number.isInteger(residence) || residence < 0 ||
            !Number.isInteger(releaseEvidence) || releaseEvidence < 0) return null;
        return Object.freeze({ level, residence, releaseEvidence });
    }

    function transitionDensity(state, pressure, { attackThresholds, releaseThresholds, minimumAttackResidence, releaseDwell } = {}) {
        if (!state || !DENSITY_LEVELS.includes(state.level) || !Number.isFinite(pressure) || pressure < 0 || pressure > 1 ||
            !Array.isArray(attackThresholds) || attackThresholds.length !== 3 ||
            !Array.isArray(releaseThresholds) || releaseThresholds.length !== 3 ||
            !attackThresholds.every(Number.isFinite) || !releaseThresholds.every(Number.isFinite) ||
            !Number.isInteger(minimumAttackResidence) || minimumAttackResidence < 0 ||
            !Number.isInteger(releaseDwell) || releaseDwell <= 0) return null;
        const index = DENSITY_LEVELS.indexOf(state.level);
        const residence = state.residence + 1;
        if (index < DENSITY_LEVELS.length - 1 && pressure >= attackThresholds[index] && residence >= minimumAttackResidence) {
            return createDensityState(DENSITY_LEVELS[index + 1], 0, 0);
        }
        const releaseEvidence = index > 0 && pressure <= releaseThresholds[index - 1] ? state.releaseEvidence + 1 : 0;
        if (index > 0 && residence >= minimumAttackResidence && releaseEvidence >= releaseDwell) {
            return createDensityState(DENSITY_LEVELS[index - 1], 0, 0);
        }
        return createDensityState(state.level, residence, releaseEvidence);
    }

    function transitionLowMediumDensity(state, { sourceActivityBand, pressure } = {}, config = {}) {
        const { attackThresholds, releaseThresholds, minimumAttackResidence, releaseDwell } = config;
        if (!state || !['NORMAL', 'COMPACT'].includes(state.level) ||
            !['LOW', 'MEDIUM'].includes(sourceActivityBand) || !Number.isFinite(pressure) || pressure < 0 || pressure > 1 ||
            !Array.isArray(attackThresholds) || attackThresholds.length !== 3 ||
            !Array.isArray(releaseThresholds) || releaseThresholds.length !== 3 ||
            !attackThresholds.every(Number.isFinite) || !releaseThresholds.every(Number.isFinite) ||
            !Number.isInteger(minimumAttackResidence) || minimumAttackResidence < 0 ||
            !Number.isInteger(releaseDwell) || releaseDwell <= 0) return null;

        const sourceActivityPromotes = state.level === 'NORMAL' && sourceActivityBand === 'MEDIUM';
        const pressureRescuePromotes = state.level === 'NORMAL' && pressure >= attackThresholds[0];
        const provenance = classifyPromotionProvenance({ sourceActivityPromotes, pressureRescuePromotes });
        const residence = state.residence + 1;

        if (provenance && residence >= minimumAttackResidence) {
            return Object.freeze({
                state: createDensityState('COMPACT', 0, 0),
                sourceActivityBand,
                pressure,
                provenance
            });
        }

        const releaseEligible = state.level === 'COMPACT' && sourceActivityBand === 'LOW' && pressure <= releaseThresholds[0];
        const releaseEvidence = releaseEligible ? state.releaseEvidence + 1 : 0;
        const release = releaseEligible && residence >= minimumAttackResidence && releaseEvidence >= releaseDwell;
        return Object.freeze({
            state: createDensityState(release ? 'NORMAL' : state.level, release ? 0 : residence, release ? 0 : releaseEvidence),
            sourceActivityBand,
            pressure,
            provenance: null
        });
    }

    function transitionPresentationDensity(state, { sourceActivityBand, pressure } = {}, config = {}) {
        const { attackThresholds, releaseThresholds, minimumAttackResidence, releaseDwell } = config;
        if (!state || !DENSITY_LEVELS.includes(state.level) || !SOURCE_ACTIVITY_BANDS.includes(sourceActivityBand) ||
            !Number.isFinite(pressure) || pressure < 0 || pressure > 1 ||
            !Array.isArray(attackThresholds) || attackThresholds.length !== 3 ||
            !Array.isArray(releaseThresholds) || releaseThresholds.length !== 3 ||
            !attackThresholds.every(Number.isFinite) || !releaseThresholds.every(Number.isFinite) ||
            !Number.isInteger(minimumAttackResidence) || minimumAttackResidence < 0 ||
            !Number.isInteger(releaseDwell) || releaseDwell <= 0) return null;

        const currentIndex = DENSITY_LEVELS.indexOf(state.level);
        const sourceIndex = SOURCE_ACTIVITY_BANDS.indexOf(sourceActivityBand);
        const sourceActivityPromotes = sourceIndex > currentIndex;
        const pressureRescuePromotes = currentIndex < DENSITY_LEVELS.length - 1 && pressure >= attackThresholds[currentIndex];
        const provenance = classifyPromotionProvenance({ sourceActivityPromotes, pressureRescuePromotes });
        const residence = state.residence + 1;

        if (provenance && residence >= minimumAttackResidence) {
            return Object.freeze({
                state: createDensityState(DENSITY_LEVELS[currentIndex + 1], 0, 0),
                sourceActivityBand,
                pressure,
                provenance
            });
        }

        const releaseEligible = currentIndex > 0 && sourceIndex < currentIndex && pressure <= releaseThresholds[currentIndex - 1];
        const releaseEvidence = releaseEligible ? state.releaseEvidence + 1 : 0;
        const release = releaseEligible && residence >= minimumAttackResidence && releaseEvidence >= releaseDwell;
        return Object.freeze({
            state: createDensityState(release ? DENSITY_LEVELS[currentIndex - 1] : state.level,
                release ? 0 : residence, release ? 0 : releaseEvidence),
            sourceActivityBand,
            pressure,
            provenance: null
        });
    }

    function getDensityVisualPolicy(level) {
        const index = DENSITY_LEVELS.indexOf(level);
        if (index < 0) return null;
        return Object.freeze({ density: level, expansionLevel: index, maximumExpansionLevel: DENSITY_LEVELS.length - 1,
            laneBandClass: LANE_BAND_CLASSES[index], collisionAllowanceClass: COLLISION_ALLOWANCE_CLASSES[index] });
    }

    function selectDensityLaneBand(safeLanes, densityPolicy, bandFractions) {
        if (!Array.isArray(safeLanes) || !densityPolicy || !LANE_BAND_CLASSES.includes(densityPolicy.laneBandClass) ||
            !bandFractions || !LANE_BAND_CLASSES.every((name) => Number.isFinite(bandFractions[name]) && bandFractions[name] > 0 && bandFractions[name] <= 1)) return Object.freeze([]);
        if (safeLanes.length === 0) return Object.freeze([]);
        const fraction = bandFractions[densityPolicy.laneBandClass];
        return Object.freeze(safeLanes.slice(0, Math.max(1, Math.ceil(safeLanes.length * fraction))));
    }

    function selectDensityRescueLaneExpansion(safeLanes, densityPolicy, bandFractions) {
        if (!Array.isArray(safeLanes) || !densityPolicy || !DENSITY_LEVELS.includes(densityPolicy.density) ||
            !bandFractions) return Object.freeze([]);
        const densityIndex = DENSITY_LEVELS.indexOf(densityPolicy.density);
        if (densityIndex <= 0 || densityIndex >= DENSITY_LEVELS.length - 1) return Object.freeze([]);
        const currentBand = selectDensityLaneBand(safeLanes, densityPolicy, bandFractions);
        const expandedPolicy = getDensityVisualPolicy(DENSITY_LEVELS[densityIndex + 1]);
        const expandedBand = selectDensityLaneBand(safeLanes, expandedPolicy, bandFractions);
        return Object.freeze(expandedBand.slice(currentBand.length));
    }

    function greatestCommonDivisor(a, b) {
        let left = Math.abs(a);
        let right = Math.abs(b);
        while (right) [left, right] = [right, left % right];
        return left;
    }

    function rotatingModularStride(count, scanDepth, successfulLaunchSequence) {
        if (!Number.isInteger(count) || count <= 0 || !Number.isInteger(scanDepth) || scanDepth <= 0 ||
            !Number.isSafeInteger(successfulLaunchSequence) || successfulLaunchSequence < 0) return Object.freeze([]);
        if (count === 1) return Object.freeze([0]);
        const boundedStrideCandidates = [5, 7, 11, 13, 17, 19, 23, 1];
        let stride = 1;
        for (let attempt = 0; attempt < boundedStrideCandidates.length; attempt += 1) {
            const candidate = boundedStrideCandidates[(successfulLaunchSequence + attempt) % boundedStrideCandidates.length];
            if (candidate < count && greatestCommonDivisor(candidate, count) === 1) {
                stride = candidate;
                break;
            }
        }
        const start = successfulLaunchSequence % count;
        const limit = Math.min(count, scanDepth);
        return Object.freeze(Array.from({ length: limit }, (_, step) => (start + step * stride) % count));
    }

    function finiteRectangle(rectangle) {
        return rectangle && ['x', 'y', 'width', 'height', 'velocity'].every((key) => Number.isFinite(rectangle[key])) &&
            rectangle.width > 0 && rectangle.height > 0 && rectangle.velocity > 0 &&
            (rectangle.exitX === undefined || Number.isFinite(rectangle.exitX));
    }

    function proveCollisionSafe(candidate, activeComments, horizontalGap) {
        if (!finiteRectangle(candidate) || !Array.isArray(activeComments) || !Number.isFinite(horizontalGap) || horizontalGap < 0) {
            return Object.freeze({ safe: false, reason: 'INVALID_GEOMETRY' });
        }
        for (const active of activeComments) {
            if (!finiteRectangle(active)) return Object.freeze({ safe: false, reason: 'INVALID_GEOMETRY' });
            const verticalOverlap = candidate.y < active.y + active.height && active.y < candidate.y + candidate.height;
            if (!verticalOverlap) continue;
            const initialGap = candidate.x - (active.x + active.width);
            if (initialGap < horizontalGap) return Object.freeze({ safe: false, reason: 'READABILITY_GAP' });
            const coexistence = Math.min(Math.max(0, (active.x + active.width - (active.exitX || 0)) / active.velocity),
                Math.max(0, (candidate.x + candidate.width - (candidate.exitX || 0)) / candidate.velocity));
            const finalGap = initialGap + (active.velocity - candidate.velocity) * coexistence;
            if (Math.min(initialGap, finalGap) < horizontalGap) return Object.freeze({ safe: false, reason: 'TRAJECTORY_COLLISION' });
        }
        return Object.freeze({ safe: true, reason: 'SAFE' });
    }

    function proveBoundedCollisionSafe(candidate, activeComments, allowance) {
        const required = ['nominalGap', 'hardMinimumSeparation', 'maxCatchUpRatio', 'maxOverlapDuration', 'maxOverlapDepthRatio', 'minimumVisibleFraction'];
        if (!finiteRectangle(candidate) || !Array.isArray(activeComments) || !allowance ||
            !required.every((key) => Number.isFinite(allowance[key])) || allowance.nominalGap < 0 ||
            allowance.hardMinimumSeparation > allowance.nominalGap || allowance.maxCatchUpRatio < 0 ||
            allowance.maxOverlapDuration < 0 || allowance.maxOverlapDepthRatio < 0 || allowance.maxOverlapDepthRatio > 1 ||
            allowance.minimumVisibleFraction < 0 || allowance.minimumVisibleFraction > 1) {
            return Object.freeze({ safe: false, reason: 'INVALID_GEOMETRY_OR_POLICY' });
        }
        for (const active of activeComments) {
            if (!finiteRectangle(active)) return Object.freeze({ safe: false, reason: 'INVALID_GEOMETRY_OR_POLICY' });
            const verticalOverlap = candidate.y < active.y + active.height && active.y < candidate.y + candidate.height;
            if (!verticalOverlap) continue;
            const initialGap = candidate.x - (active.x + active.width);
            const coexistence = Math.min(Math.max(0, (active.x + active.width - (active.exitX || 0)) / active.velocity),
                Math.max(0, (candidate.x + candidate.width - (candidate.exitX || 0)) / candidate.velocity));
            const relativeClosingVelocity = Math.max(0, candidate.velocity - active.velocity);
            const catchUpDistance = relativeClosingVelocity * coexistence;
            const minimumGap = initialGap - catchUpDistance;
            const overlapDepth = Math.max(0, -minimumGap);
            const overlapBasis = Math.min(candidate.width, active.width);
            const overlapDepthRatio = overlapBasis > 0 ? overlapDepth / overlapBasis : Infinity;
            const visibleFraction = 1 - Math.min(1, overlapDepthRatio);
            const catchUpRatio = catchUpDistance / candidate.width;
            const overlapStartsAt = relativeClosingVelocity > 0 ? Math.max(0, initialGap / relativeClosingVelocity) : Infinity;
            const openingVelocity = active.velocity - candidate.velocity;
            const overlapDuration = initialGap < 0
                ? (openingVelocity > 0 ? Math.min(coexistence, -initialGap / openingVelocity) : coexistence)
                : (minimumGap < 0 ? Math.max(0, coexistence - overlapStartsAt) : 0);
            if (initialGap >= allowance.nominalGap && minimumGap >= allowance.nominalGap) continue;
            if (minimumGap < allowance.hardMinimumSeparation) return Object.freeze({ safe: false, reason: 'HARD_READABILITY_FLOOR' });
            if (catchUpRatio > allowance.maxCatchUpRatio) return Object.freeze({ safe: false, reason: 'EXCESSIVE_CATCH_UP' });
            if (overlapDuration > allowance.maxOverlapDuration) return Object.freeze({ safe: false, reason: 'EXCESSIVE_OVERLAP_DURATION' });
            if (overlapDepthRatio > allowance.maxOverlapDepthRatio) return Object.freeze({ safe: false, reason: 'EXCESSIVE_OVERLAP_DEPTH' });
            if (visibleFraction < allowance.minimumVisibleFraction) return Object.freeze({ safe: false, reason: 'READABILITY_FLOOR' });
        }
        return Object.freeze({ safe: true, reason: 'SAFE' });
    }

    function isOutsideHardExclusions(rectangle, exclusionRegions) {
        if (!finiteRectangle(rectangle) || !Array.isArray(exclusionRegions) || exclusionRegions.some((region) =>
            !region || !['x', 'y', 'width', 'height'].every((key) => Number.isFinite(region[key])) || region.width <= 0 || region.height <= 0)) return false;
        return exclusionRegions.every((region) => !(rectangle.x < region.x + region.width && region.x < rectangle.x + rectangle.width &&
            rectangle.y < region.y + region.height && region.y < rectangle.y + rectangle.height));
    }

    function computeSpecialSingleLineFit({ headerNaturalWidth, bodyNaturalWidth, maximumWidth, baseBodyFontSize, minimumBodyFontSize } = {}) {
        if (![headerNaturalWidth, bodyNaturalWidth, maximumWidth, baseBodyFontSize, minimumBodyFontSize].every(Number.isFinite) ||
            headerNaturalWidth < 0 || bodyNaturalWidth < 0 || maximumWidth <= 0 || baseBodyFontSize <= 0 ||
            minimumBodyFontSize <= 0 || minimumBodyFontSize > baseBodyFontSize) return null;
        const fixed = Object.freeze({ headerLines: 1, bodyLines: 1, wrap: false, ellipsis: false, logicalLaneSpan: 1,
            footprintAuthority: 'POST_STYLE_TWO_LINE_RECTANGLE' });
        const minimumScale = minimumBodyFontSize / baseBodyFontSize;
        if (headerNaturalWidth > maximumWidth) return Object.freeze({ ...fixed, result: SPECIAL_FIT_RESULTS.UNREPRESENTABLE,
            bodyFontSize: minimumBodyFontSize, scale: minimumScale });
        if (bodyNaturalWidth <= maximumWidth) return Object.freeze({ ...fixed, result: SPECIAL_FIT_RESULTS.FIT,
            bodyFontSize: baseBodyFontSize, scale: 1 });
        const requestedScale = maximumWidth / bodyNaturalWidth;
        if (requestedScale < minimumScale) return Object.freeze({ ...fixed, result: SPECIAL_FIT_RESULTS.UNREPRESENTABLE,
            bodyFontSize: minimumBodyFontSize, scale: minimumScale });
        return Object.freeze({ ...fixed, result: SPECIAL_FIT_RESULTS.SCALED,
            bodyFontSize: baseBodyFontSize * requestedScale, scale: requestedScale });
    }

    function temporalCohort(items, { maximumItems, maximumSpan, timestamp = (item) => item?.enqueuedAt } = {}) {
        if (!Array.isArray(items) || !Number.isInteger(maximumItems) || maximumItems <= 0 ||
            !Number.isFinite(maximumSpan) || maximumSpan < 0 || typeof timestamp !== 'function') return Object.freeze([]);
        if (items.length === 0) return Object.freeze([]);
        const firstTime = timestamp(items[0]);
        if (!Number.isFinite(firstTime)) return Object.freeze([]);
        const cohort = [];
        for (let index = 0; index < items.length && cohort.length < maximumItems; index += 1) {
            const itemTime = timestamp(items[index]);
            if (!Number.isFinite(itemTime) || itemTime < firstTime || itemTime - firstTime > maximumSpan) break;
            cohort.push(Object.freeze({ index, item: items[index] }));
        }
        return Object.freeze(cohort);
    }

    function simulateClosedLoop({ steps, stepDuration, arrivalsAt, blockedUntil = () => -Infinity, config } = {}) {
        if (!Number.isInteger(steps) || steps <= 0 || !Number.isFinite(stepDuration) || stepDuration <= 0 ||
            typeof arrivalsAt !== 'function' || typeof blockedUntil !== 'function' || !config) return null;
        let queue = [];
        let density = createDensityState('NORMAL', config.density.minimumAttackResidence, 0);
        let successfulLaunchSequence = 0;
        let nextOpportunityAt = 0;
        let peakQueueDepth = 0;
        let staleDropCount = 0;
        let emergencyDropCount = 0;
        let maximumObservedPressure = 0;
        let maximumRescueIntensity = 0;
        let densityTransitions = 0;
        let previousDensity = density.level;
        let maximumLaunchedWait = 0;
        const trace = [];

        for (let step = 0; step < steps; step += 1) {
            const now = step * stepDuration;
            const arrivals = arrivalsAt(step, now);
            if (Array.isArray(arrivals)) queue.push(...arrivals.map((item, ordinal) => ({ ...item, enqueuedAt: now, simulationOrdinal: `${step}:${ordinal}` })));
            while (queue.length && now - queue[0].enqueuedAt > config.maxPendingAge) {
                queue.shift();
                staleDropCount += 1;
            }
            while (queue.length > config.maxPendingCount) {
                queue.shift();
                emergencyDropCount += 1;
            }
            const oldestAge = queue.length ? Math.max(0, now - queue[0].enqueuedAt) : 0;
            const pressure = computePressure({
                pendingCount: queue.length,
                oldestEligibleTemporalAge: oldestAge,
                pendingPressureCapacity: config.pendingPressureCapacity,
                maxPendingAge: config.maxPendingAge
            });
            const pacing = computePacing({ pressure: pressure.pressure, ...config.pacing });
            density = transitionDensity(density, pressure.pressure, config.density);
            if (density.level !== previousDensity) densityTransitions += 1;
            previousDensity = density.level;
            maximumObservedPressure = Math.max(maximumObservedPressure, pressure.pressure);
            maximumRescueIntensity = Math.max(maximumRescueIntensity, pacing.rescueIntensity);

            if (queue.length && now >= nextOpportunityAt) {
                const candidates = rotatingModularStride(queue.length, config.scanDepth, successfulLaunchSequence);
                const selected = candidates.find((index) => blockedUntil(queue[index], now) <= now);
                if (selected !== undefined) {
                    const [launched] = queue.splice(selected, 1);
                    maximumLaunchedWait = Math.max(maximumLaunchedWait, now - launched.enqueuedAt);
                    successfulLaunchSequence += 1;
                }
                nextOpportunityAt = now + pacing.interval;
            }
            peakQueueDepth = Math.max(peakQueueDepth, queue.length);
            trace.push(Object.freeze({
                currentQueueDepth: queue.length,
                oldestEligibleTemporalAge: oldestAge,
                Qc: pressure.Qc,
                Qa: pressure.Qa,
                pressure: pressure.pressure,
                density: density.level,
                successfulLaunchCount: successfulLaunchSequence,
                staleDropCount,
                emergencyDropCount
            }));
        }
        return Object.freeze({
            currentQueueDepth: queue.length,
            peakQueueDepth,
            successfulLaunchCount: successfulLaunchSequence,
            staleDropCount,
            emergencyDropCount,
            maximumObservedPressure,
            maximumRescueIntensity,
            densityTransitions,
            finalDensity: density.level,
            maximumLaunchedWait,
            trace: Object.freeze(trace)
        });
    }

    const api = {
        DENSITY_LEVELS,
        SOURCE_ACTIVITY_BANDS,
        PROMOTION_PROVENANCE,
        LANE_BAND_CLASSES,
        COLLISION_ALLOWANCE_CLASSES,
        SPECIAL_FIT_RESULTS,
        computePressure,
        computePacing,
        createSourceActivityState,
        evaluateSourceActivity,
        classifyPromotionProvenance,
        createDensityState,
        transitionDensity,
        transitionLowMediumDensity,
        transitionPresentationDensity,
        getDensityVisualPolicy,
        selectDensityLaneBand,
        selectDensityRescueLaneExpansion,
        rotatingModularStride,
        proveCollisionSafe,
        proveBoundedCollisionSafe,
        isOutsideHardExclusions,
        computeSpecialSingleLineFit,
        temporalCohort,
        simulateClosedLoop
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    global.LiveFlowSchedulerFoundations = api;
})(typeof window !== 'undefined' ? window : globalThis);

},
"src/scheduler-runtime.js":function(module,exports,require){
(function (global) {
    const foundations = typeof module !== 'undefined' && module.exports ? require('./scheduler-foundations.js') : global.LiveFlowSchedulerFoundations;
    const pending = typeof module !== 'undefined' && module.exports ? require('./pending-selection.js') : global.LiveFlowPendingSelection;
    const machine = typeof module !== 'undefined' && module.exports ? require('./scheduler-state-machine.js') : global.LiveFlowSchedulerStateMachine;
    const geometry = typeof module !== 'undefined' && module.exports ? require('./geometry-adapter.js') : global.LiveFlowGeometryAdapter;
    const normalOverlap = typeof module !== 'undefined' && module.exports ? require('./normal-overlap-policy.js') : global.LiveFlowNormalOverlapPolicy;
    const privateEvaluations = new WeakMap();
    const privateRuntimeSources = new WeakMap();

    function classifyLaunchGapClass(elapsedMsec) {
        if (!Number.isFinite(elapsedMsec) || elapsedMsec < 0) return 'NONE';
        if (elapsedMsec < 500) return 'SHORT';
        if (elapsedMsec <= 1500) return 'NOTICEABLE';
        return 'LONG';
    }

    function classifyLaunchGapCause({ pendingCount, nearestFutureClass = 'NONE', geometryBlocked = false,
        collisionBlocked = false, selectionNone = false, staleOnly = false } = {}) {
        if (geometryBlocked) return 'GEOMETRY';
        if (collisionBlocked) return 'COLLISION_BLOCKED';
        if (selectionNone) return 'SELECTION_NONE';
        if (staleOnly) return 'STALE_ONLY';
        if (Number.isInteger(pendingCount) && pendingCount > 0) return 'PACING';
        if (nearestFutureClass !== 'NONE' && nearestFutureClass !== 'UNKNOWN') return 'WAITING_FOR_FUTURE';
        return 'NO_DUE_COMMENT';
    }

    function createSchedulerRuntime(options = {}) {
        const { clock, scheduleOneShot, cancelOneShot, generation, geometryAdapter,
            sourceActivityBinding, sourceActivityTime, candidateProof, launch, config, observe } = options;
        const evaluationObserver = privateEvaluations.get(options);
        const itemObserver = evaluationObserver?.items || null;
        const fence = options.productMutationFence || null;
        if (options.prepareLaunch !== undefined && (typeof options.prepareLaunch !== 'function' ||
            !fence || typeof fence.participates !== 'function' || fence.participates() !== true)) return null;
        let mutationDepth = 0, productScheduler = null, productCleared = false;
        function productOperation(operation) {
            if (!fence) return operation();
            mutationDepth++; fence.enter();
            let primary, threw = false;
            try { return operation(); }
            catch (error) { primary = error; threw = true; throw error; }
            finally {
                mutationDepth--;
                try { fence.leave(); }
                catch (error) { if (!threw) throw error; }
            }
        }
        // The private diagnostic wrapper uses this same Product stack, outside
        // proof finalization/receiver return. Diagnostic health is never read.
        if (evaluationObserver) evaluationObserver.productOperation = productOperation;
        if (typeof clock !== 'function' || typeof scheduleOneShot !== 'function' || typeof cancelOneShot !== 'function' ||
            typeof generation !== 'function' || (config?.sourceActivity &&
                (typeof sourceActivityBinding !== 'function' || typeof sourceActivityTime !== 'function')) ||
            !geometryAdapter || typeof geometryAdapter.refresh !== 'function' ||
            typeof geometryAdapter.status !== 'function' || typeof candidateProof !== 'function' || typeof launch !== 'function' || !config) return null;
        const queue = itemObserver ? pending.createPrivatePendingQueue(itemObserver) : pending.createPendingQueue();
        const policy = pending.createSpecialPreferencePolicy();
        const launchProofs = new WeakMap();
        const itemDiagnosticState = new WeakMap();
        let physicalSaturationSeen = false;
        let sourceActivityState = null;
        let sourceActivityBindingReset = false;
        let sourceActivityFacts = [];
        let sourceActivityWindow = null;
        let sourceActivityFactsRevision = 0;
        let sourceActivityEvaluationKey = null;
        geometryAdapter.refresh();

        function sameActivityBinding(left, right) {
            return left && right && left.target === right.target && left.timeline === right.timeline &&
                left.generation === right.generation;
        }

        function observeSourceActivity({ eventBinding, mediaTimeMs, windowStartMs, windowEndMs, facts } = {}) {
            if (!config.sourceActivity || typeof sourceActivityBinding !== 'function') return null;
            const currentBinding = sourceActivityBinding();
            const ownershipReset = Boolean(sourceActivityState && !sameActivityBinding(sourceActivityState.binding, currentBinding));
            if (!sourceActivityState || ownershipReset) {
                sourceActivityState = foundations.createSourceActivityState(currentBinding);
                sourceActivityFacts = [];
                sourceActivityWindow = null;
                sourceActivityFactsRevision = 0;
                sourceActivityEvaluationKey = null;
            }
            if (!sourceActivityState) return null;
            const accepted = sameActivityBinding(eventBinding, currentBinding) && Array.isArray(facts) &&
                Number.isFinite(mediaTimeMs);
            if (accepted) {
                sourceActivityFacts.push(...facts.filter((fact) => fact && fact.displayable === true &&
                    fact.temporalClass === 'CURRENT_WINDOW' && Number.isFinite(fact.mediaTimeMs)));
                sourceActivityFacts = sourceActivityFacts.filter((fact) => fact.mediaTimeMs >= windowStartMs &&
                    fact.mediaTimeMs <= windowEndMs);
                sourceActivityWindow = Object.freeze({ currentBinding, eventBinding, mediaTimeMs, windowStartMs, windowEndMs });
                sourceActivityFactsRevision += 1;
            }
            sourceActivityBindingReset = ownershipReset;
            return Object.freeze({ accepted, bindingReset: ownershipReset,
                currentWindowCount: sourceActivityFacts.length });
        }

        function evaluateCurrentSourceActivity() {
            if (!sourceActivityState || !sourceActivityWindow) return sourceActivityState;
            const currentBinding = sourceActivityBinding();
            if (!sameActivityBinding(sourceActivityState.binding, currentBinding)) {
                sourceActivityState = foundations.createSourceActivityState(currentBinding);
                sourceActivityFacts = [];
                sourceActivityWindow = null;
                sourceActivityFactsRevision = 0;
                sourceActivityEvaluationKey = null;
                sourceActivityBindingReset = true;
                if (!sourceActivityState) return null;
                return sourceActivityState;
            }
            const currentMediaTimeMs = sourceActivityTime();
            if (!Number.isFinite(currentMediaTimeMs) || currentMediaTimeMs < sourceActivityWindow.mediaTimeMs) {
                return sourceActivityState;
            }
            const mediaTimeDelta = currentMediaTimeMs - sourceActivityWindow.mediaTimeMs;
            const currentWindow = Object.freeze({
                ...sourceActivityWindow,
                currentBinding,
                windowStartMs: sourceActivityWindow.windowStartMs + mediaTimeDelta,
                windowEndMs: sourceActivityWindow.windowEndMs + mediaTimeDelta
            });
            sourceActivityFacts = sourceActivityFacts.filter((fact) => fact.mediaTimeMs >= currentWindow.windowStartMs &&
                fact.mediaTimeMs <= currentWindow.windowEndMs);
            const evaluationKey = `${currentWindow.windowStartMs}:${currentWindow.windowEndMs}:${sourceActivityFactsRevision}`;
            if (evaluationKey === sourceActivityEvaluationKey) return sourceActivityState;
            sourceActivityEvaluationKey = evaluationKey;
            const evaluated = foundations.evaluateSourceActivity(sourceActivityState, {
                ...currentWindow,
                facts: sourceActivityFacts
            }, config.sourceActivity);
            if (!evaluated) return sourceActivityState;
            sourceActivityState = evaluated.state;
            sourceActivityBindingReset = sourceActivityBindingReset || evaluated.bindingReset;
            notify({ type: 'SOURCE_ACTIVITY_OBSERVED', sourceActivityBand: evaluated.state.band,
                accepted: evaluated.accepted, bindingReset: sourceActivityBindingReset });
            return sourceActivityState;
        }

        function notify(event) {
            if (typeof observe !== 'function') return;
            try { observe(Object.freeze(event)); } catch {}
        }

        function isSafe(item, densityLevel) {
            if (!evaluationObserver) return evaluateItem(item, densityLevel, null);
            const evaluation = { outcome: 'NOT_SAFE' };
            try {
                const result = evaluateItem(item, densityLevel, evaluation);
                if (result === true) evaluation.outcome = 'SAFE';
                else if (result?.discard === true) evaluation.outcome = 'UNREPRESENTABLE_SPECIAL';
                return result;
            } catch (error) {
                evaluation.outcome = 'THREW';
                throw error;
            } finally { evaluationObserver.deliver(item, evaluation.outcome); }
        }

        function evaluateItem(item, densityLevel, evaluation) {
            const itemState = itemDiagnosticState.get(item) || { evaluated: 0, collisionBlocked: false, safeSeen: false, alreadyStaleOnEnqueue: false };
            itemState.evaluated += 1;
            itemDiagnosticState.set(item, itemState);
            const refreshed = geometryAdapter.refresh();
            const geometryState = refreshed.geometry;
            if (geometryState?.state === geometry.GEOMETRY_STATES.UNKNOWN && geometryState.capabilityAvailable !== false) {
                if (evaluation) evaluation.outcome = 'GEOMETRY_UNKNOWN';
                notify({ type: 'GEOMETRY_UNKNOWN' });
                return false;
            }
            const densityPolicy = foundations.getDensityVisualPolicy(densityLevel);
            const allowanceClass = densityPolicy?.collisionAllowanceClass;
            const allowance = allowanceClass ? config.collisionAllowances?.[allowanceClass] : null;
            const proof = candidateProof(item, geometryState, densityPolicy);
            if (proof?.unrepresentableSpecial === true) {
                notify({ type: 'UNREPRESENTABLE_SPECIAL' });
                return Object.freeze({ discard: true, reason: 'UNREPRESENTABLE_SPECIAL' });
            }
            if (!Array.isArray(proof?.candidates) || !Array.isArray(proof.activeComments) || !allowance) {
                const reasonType = {
                    ACTIVE_DANMAKU_HORIZONTAL: 'COLLISION_ACTIVE_DANMAKU',
                    SUBTITLE_EXCLUSION: 'COLLISION_SUBTITLE',
                    CANDIDATE_GEOMETRY_INVALID: 'COLLISION_CANDIDATE_GEOMETRY',
                    NO_USABLE_LANE: 'COLLISION_NO_USABLE_LANE'
                }[proof?.blockedReason] || 'COLLISION_OTHER';
                notify({ type: reasonType });
                notify({ type: 'COLLISION_BLOCKED' });
                if (reasonType === 'COLLISION_ACTIVE_DANMAKU') itemState.collisionBlocked = true;
                return false;
            }
            let subtitleBlocked = 0;
            let collisionBlocked = 0;
            for (const candidate of proof.candidates) {
                if (!foundations.isOutsideHardExclusions({ ...candidate.rectangle, ...(candidate.clearanceRectangle || {}) }, geometryState.exclusionRegions)) {
                    subtitleBlocked += 1;
                    continue;
                }
                const collision = config.normalOverlapPolicy
                    ? normalOverlap.prove(candidate.rectangle, proof.activeComments, allowance, config.normalOverlapPolicy, ['DENSE', 'MAX_READABLE'].includes(densityLevel))
                    : foundations.proveBoundedCollisionSafe(candidate.rectangle, proof.activeComments, allowance);
                if (!collision.safe) {
                    collisionBlocked += 1;
                    continue;
                }
                launchProofs.set(item, Object.freeze({ ...candidate, density: densityLevel, geometryRevision: refreshed.revision }));
                itemState.safeSeen = true;
                return true;
            }
            if (subtitleBlocked === proof.candidates.length) notify({ type: 'COLLISION_SUBTITLE' });
            else if (collisionBlocked > 0) notify({ type: 'COLLISION_ACTIVE_DANMAKU' });
            else notify({ type: 'COLLISION_NO_USABLE_LANE' });
            if (proof.candidates.length > 0) {
                notify({ type: 'COLLISION_BLOCKED' });
                if (collisionBlocked > 0) itemState.collisionBlocked = true;
            }
            if (densityLevel === 'MAX_READABLE' && collisionBlocked === proof.candidates.length && collisionBlocked > 0) {
                physicalSaturationSeen = true;
            }
            return false;
        }

        const createScheduler = itemObserver ? options => machine.createPrivateScheduler(options, itemObserver) : machine.createScheduler;
        const scheduler = createScheduler({
            queue,
            clock,
            scheduleOneShot: fence ? (fn, delay) => scheduleOneShot((...args) => productOperation(() => fn(...args)), delay) : scheduleOneShot,
            cancelOneShot,
            generation,
            geometryRevision: () => geometryAdapter.status().revision,
            isSafe,
            launch: (item) => {
                const proof = launchProofs.get(item) || null;
                launchProofs.delete(item);
                return launch(item.payload, proof) === true;
            },
            ...(typeof options.prepareLaunch === 'function' ? { prepareLaunch(item) {
                const proof = launchProofs.get(item) || null;
                launchProofs.delete(item);
                return options.prepareLaunch(item.payload, proof);
            } } : {}),
            policy,
            config,
            ...(fence ? {
                onEvaluationExit: () => fence.active() ||
                    (typeof fence.presentationBlocked === 'function' && fence.participates() === true),
                mayArm: selection => {
                    if (typeof fence.presentationBlocked === 'function' && fence.participates() === true) {
                        if (fence.presentationBlocked() || !fence.mayArm()) return false;
                        // A selection is already inside its own genuine stack.
                        return selection === true || (mutationDepth === 0 && fence.quiescent());
                    }
                    return !fence.active() || (fence.mayArm() &&
                        (selection === true || (mutationDepth === 0 && fence.quiescent())));
                }
            } : {}),
            operations: {
                transitionDensity(state, pressure, densityConfig) {
                    const currentBinding = typeof sourceActivityBinding === 'function' ? sourceActivityBinding() : null;
                    if (!sourceActivityState && currentBinding) {
                        sourceActivityState = foundations.createSourceActivityState(currentBinding);
                    }
                    if (!sourceActivityState) return foundations.transitionDensity(state, pressure, densityConfig);
                    evaluateCurrentSourceActivity();
                    return foundations.transitionPresentationDensity(state, {
                        sourceActivityBand: sourceActivityState.band,
                        pressure
                    }, densityConfig);
                },
                classifyStale(item) {
                    const state = itemDiagnosticState.get(item);
                    if (state?.alreadyStaleOnEnqueue) return 'ALREADY_STALE_ON_ENQUEUE';
                    if (state?.collisionBlocked) return 'COLLISION_BLOCKED';
                    if (state?.safeSeen) return 'PACING_WAIT';
                    if (!state || state.evaluated === 0) return 'SELECTION_MISS';
                    return 'OTHER';
                },
                relieveSaturation({ density } = {}) {
                    if (density !== 'MAX_READABLE' || physicalSaturationSeen !== true) return Object.freeze([]);
                    physicalSaturationSeen = false;
                    const dropped = itemObserver ? itemObserver.inContext('RUNTIME_SATURATION', () => queue.relieveSaturation(1)) : queue.relieveSaturation(1);
                    for (const item of dropped) itemDiagnosticState.delete(item);
                    if (dropped.length > 0) notify({ type: 'CAPACITY_DROPPED', count: dropped.length,
                        semanticClass: 'NORMAL', reason: 'PHYSICAL_SATURATION' });
                    return dropped;
                }
            },
            observe(event) {
                if (event?.type === 'EVALUATING') physicalSaturationSeen = false;
                notify(event);
            }
        });
        productScheduler = scheduler;

        function enqueue(payload, { id, enqueuedAt, rendererType, footprint } = {}) {
            const item = pending.createPendingItem({ id, enqueuedAt, rendererType, payload, footprint });
            if (item && evaluationObserver?.own) evaluationObserver.own(item);
            if (!item || !scheduler.enqueue(item)) return false;
            itemDiagnosticState.set(item, {
                evaluated: 0,
                collisionBlocked: false,
                safeSeen: false,
                alreadyStaleOnEnqueue: clock() - enqueuedAt > config.maxPendingAge
            });
            const emergencyDropped = itemObserver ? itemObserver.inContext('RUNTIME_CAPACITY', () => queue.enforceHardCount(config.maxPendingCount)) : queue.enforceHardCount(config.maxPendingCount);
            for (const dropped of emergencyDropped) itemDiagnosticState.delete(dropped);
            if (emergencyDropped.length > 0) notify({ type: 'EMERGENCY_PENDING_DROPPED', count: emergencyDropped.length,
                reason: 'MAX_PENDING_COUNT' });
            return true;
        }

        function clear() {
            scheduler.stop();
            const cleared = itemObserver ? itemObserver.inContext('RUNTIME_CLEAR', () => queue.enforceHardCount(0)) : queue.enforceHardCount(0);
            for (const item of cleared) itemDiagnosticState.delete(item);
            if (cleared.length > 0) notify({ type: 'PENDING_CLEARED', count: cleared.length,
                pendingCount: 0, reason: 'LIFECYCLE_SUPPRESSED' });
        }

        function removePendingOwner(binding) {
            // Reentrant mutation during launch/evaluation cannot safely invalidate a selected item.
            if (scheduler.status().state === 'EVALUATING') return Object.freeze({ status: 'FAILED', count: 0 });
            const result = itemObserver ? itemObserver.inContext('RUNTIME_OWNER_REMOVAL', () => queue.removePendingOwner(binding)) : queue.removePendingOwner(binding);
            for (const item of result.removed) { itemDiagnosticState.delete(item); launchProofs.delete(item); }
            if (result.removed.length) {
                if (queue.snapshot().length === 0) scheduler.stop();
                notify({ type: 'PENDING_OWNER_REMOVED', count: result.removed.length,
                    pendingCount: queue.snapshot().length, reason: 'FAIL_CLOSED',
                    pendingOwner: pending.clonePendingOwner(binding) });
            }
            return Object.freeze({ status: result.status, count: result.removed.length });
        }

        const api = {
            enqueue,
            observeSourceActivity,
            clear,
            removePendingOwner,
            markGeometryDirty: geometryAdapter.markDirty,
            status: () => Object.freeze({ ...scheduler.status(), pendingCount: queue.snapshot().length,
                sourceActivityBand: sourceActivityState?.band || 'LOW', sourceActivityBindingReset }),
            queue
        };
        if (!fence) return Object.freeze(api);
        const readOnlyQueue = new Set(['snapshot', 'successfulLaunchSequence']);
        const productQueue = Object.freeze(Object.fromEntries(Object.entries(queue).map(([name, method]) =>
            [name, readOnlyQueue.has(name) ? method : (...args) => productOperation(() => {
                productCleared = false; return method(...args);
            })])));
        return Object.freeze({ ...Object.fromEntries(Object.entries(api).filter(([name]) => name !== 'queue').map(([name, method]) =>
            [name, name === 'status' ? method : (...args) => productOperation(() => {
                productCleared = false;
                const value = method(...args);
                if (name === 'clear') productCleared = true;
                return value;
            })])),
            queue: productQueue,
            mutationQuiescent: () => mutationDepth === 0,
            replacementReady: () => productCleared && mutationDepth === 0 && queue.snapshot().length === 0,
            resumeArms: () => productScheduler.resumeArm() });
    }

    // Extension-private construction only. The browser/global constructor cannot
    // install this observer through a page-visible options field or event API.
    function createPrivateSchedulerRuntime(options, onEvaluation, onItemEvent) {
        const faults = new Set();
        let delivering = false, attempts = 0;
        const observeItems = arguments.length >= 3;
        let itemAttempts = 0, context = 'DIRECT_QUEUE';
        const removedItems = new WeakSet();
        const itemProofs = new WeakMap(), itemSequences = new WeakMap();
        const evaluationProofs = new WeakMap();
        let proofDepth = 0, operationProofs = null;
        const sourceIdentity = Object.freeze({}), ownedItems = new WeakSet(), sealProofs = new WeakMap();
        const activeTimers = new Set();
        let sourceSealed = false, cleared = false, sealProof = null, sealedFaultReceiver = null;
        const sourceOperation = operation => {
            const product = privateEvaluations.get(configured)?.productOperation;
            return product ? product(operation) : operation();
        };
        function afterSeal() {
            faults.add('SOURCE_AFTER_SEAL');
            try { sealedFaultReceiver?.(); } catch (_) { faults.add('SEALED_FAULT_RECEIVER_THROWN'); }
        }
        function proofOperation(operation) {
            const outer = proofDepth === 0;
            if (outer) operationProofs = [];
            proofDepth++;
            let returned = false;
            try { const value = operation(); returned = true; return value; }
            catch (error) { faults.add('SOURCE_THROWN'); throw error; }
            finally {
                proofDepth--;
                if (outer) {
                    for (const receipt of operationProofs) if (receipt.state === 'PENDING')
                        receipt.state = returned && !faults.size ? 'FINAL_DELIVERED' : 'UNKNOWN';
                    operationProofs = null;
                }
            }
        }
        if (typeof onEvaluation !== 'function') faults.add('INVALID_OBSERVER');
        if (observeItems && typeof onItemEvent !== 'function') faults.add('INVALID_ITEM_OBSERVER');
        const items = observeItems ? Object.freeze({
            assertMutable() {
                if (delivering) { faults.add('OBSERVER_REENTRANT'); throw new TypeError('PRIVATE_OBSERVER_REENTRANCY'); }
            },
            sourceFault() { faults.add('SOURCE_THROWN'); },
            inContext(value, operation) {
                const before = context; context = value;
                try { return operation(); }
                catch (error) { faults.add('SOURCE_THROWN'); throw error; }
                finally { context = before; }
            },
            deliverItem(item, type, source, attempt = null, reason = null) {
                if (sourceSealed) { afterSeal(); return; }
                if (delivering) { faults.add('OBSERVER_REENTRANT'); return; }
                if (itemAttempts >= Number.MAX_SAFE_INTEGER) { faults.add('COUNTER_OVERFLOW'); return; }
                itemAttempts++;
                if (type.endsWith('THROWN') || type === 'LAUNCH_CONFIRMATION_REJECTED') faults.add('LAUNCH_INCOMPLETE');
                if (type === 'ITEM_REMOVED') {
                    if (removedItems.has(item)) { faults.add('DUPLICATE_ITEM_REMOVAL'); return; }
                    removedItems.add(item);
                }
                delivering = true;
                const sequence = (itemSequences.get(item) || 0) + 1;
                if (!Number.isSafeInteger(sequence)) { faults.add('COUNTER_OVERFLOW'); delivering = false; return; }
                itemSequences.set(item, sequence);
                const event = Object.freeze({ item, type, source, attempt, reason, operation: context });
                const proof = Object.freeze({}), receipt = { kind: 'ITEM', state: 'PENDING', event, sequence };
                itemProofs.set(proof, receipt);
                if (operationProofs && operationProofs.length < 1024) operationProofs.push(receipt);
                else { receipt.state = 'UNKNOWN'; faults.add('PROOF_BUFFER_EXHAUSTED'); }
                try {
                    if (typeof onItemEvent === 'function') {
                        const returned = onItemEvent(event, proof);
                        if (returned !== null && ['object', 'function'].includes(typeof returned)) { receipt.state = 'UNKNOWN'; faults.add('ITEM_OBSERVER_ASYNC'); }
                    }
                }
                catch (_) { receipt.state = 'FAILED'; faults.add('ITEM_OBSERVER_THROWN'); }
                finally {
                    delivering = false;
                }
            }
        }) : null;
        const configured = { ...options };
        if (observeItems) {
            const schedule = configured.scheduleOneShot;
            const cancel = configured.cancelOneShot;
            configured.scheduleOneShot = (callback, delay) => {
                const token = {};
                activeTimers.add(token);
                try { token.handle = schedule((...args) => {
                    activeTimers.delete(token);
                    if (sourceSealed) afterSeal();
                    return sourceOperation(() => proofOperation(() => callback(...args)));
                }, delay);
                    if (token.handle === null || token.handle === undefined ||
                        [...activeTimers].some(other => other !== token && other.handle === token.handle)) faults.add('TIMER_IDENTITY_UNKNOWN');
                    return token.handle;
                }
                catch (error) { activeTimers.delete(token); throw error; }
            };
            configured.cancelOneShot = handle => {
                const result = cancel(handle);
                for (const token of activeTimers) if (token.handle === handle) activeTimers.delete(token);
                return result;
            };
        }
        privateEvaluations.set(configured, {
            items,
            own: observeItems ? item => ownedItems.add(item) : null,
            deliver(item, outcome) {
                if (sourceSealed) { afterSeal(); return; }
                if (observeItems && outcome === 'THREW') faults.add('SOURCE_THROWN');
                if (delivering) { faults.add('OBSERVER_REENTRANT'); return; }
                if (attempts >= Number.MAX_SAFE_INTEGER) { faults.add('COUNTER_OVERFLOW'); return; }
                attempts++;
                delivering = true;
                const proof = observeItems ? Object.freeze({}) : undefined;
                const receipt = observeItems ? { kind: 'EVALUATION', state: 'PENDING', event: Object.freeze({ item, outcome }) } : null;
                if (receipt) {
                    evaluationProofs.set(proof, receipt);
                    if (operationProofs && operationProofs.length < 1024) operationProofs.push(receipt);
                    else { receipt.state = 'UNKNOWN'; faults.add('PROOF_BUFFER_EXHAUSTED'); }
                }
                try {
                    if (typeof onEvaluation === 'function') {
                        const returned = observeItems ? onEvaluation(item, outcome, proof) : onEvaluation(item, outcome);
                        if (receipt && returned !== null && ['object', 'function'].includes(typeof returned)) { receipt.state = 'UNKNOWN'; faults.add('OBSERVER_ASYNC'); }
                    }
                }
                catch (_) { if (receipt) receipt.state = 'FAILED'; faults.add('OBSERVER_THROWN'); }
                finally { delivering = false; }
            }
        });
        const runtime = createSchedulerRuntime(configured);
        if (!runtime) return null;
        function guard(method, readOnly, name) {
            return (...args) => {
                const invoke = () => {
                if (delivering && !readOnly) {
                    faults.add('OBSERVER_REENTRANT');
                    throw new TypeError('PRIVATE_OBSERVER_REENTRANCY');
                }
                try {
                    if (observeItems && !readOnly) {
                        if (sourceSealed) afterSeal();
                        cleared = false;
                        const value = proofOperation(() => method(...args));
                        if (name === 'clear') cleared = true;
                        return value;
                    }
                    return method(...args);
                }
                catch (error) { if (observeItems) faults.add('SOURCE_THROWN'); throw error; }
                };
                return readOnly ? invoke() : sourceOperation(invoke);
            };
        }
        const queue = Object.freeze(Object.fromEntries(Object.entries(runtime.queue).map(([key, method]) =>
            [key, guard(method, ['snapshot', 'successfulLaunchSequence'].includes(key))])));
        const guarded = Object.freeze(Object.fromEntries(Object.entries(runtime).map(([key, method]) =>
            [key, key === 'queue' ? queue : guard(method, ['status', 'mutationQuiescent', 'replacementReady', 'resumeArms'].includes(key), key)])));
        const source = Object.freeze({ runtime: guarded,
            ...(observeItems ? { sourceIdentity, ownsItem: item => ownedItems.has(item),
                watchSealedFault(receiver) {
                    if (sealedFaultReceiver || sourceSealed || typeof receiver !== 'function') return false;
                    sealedFaultReceiver = receiver; return true;
                },
                seal() {
                    if (sealProof) return sealProof;
                    if (!cleared || delivering || proofDepth || faults.size || activeTimers.size) return null;
                    const state = runtime.status();
                    if (state.state !== 'IDLE' || state.armed || state.pendingCount !== 0) return null;
                    // Irreversible diagnostic issuer seal, not a claim that clear/cancel
                    // settled native renderer work. Original Product methods remain live.
                    sourceSealed = true;
                    sealProof = Object.freeze({});
                    sealProofs.set(sealProof, Object.freeze({ kind: 'RUNTIME_SOURCE_SEAL', state: 'FINAL_DELIVERED',
                        source: sourceIdentity, runtime: guarded, attempts, itemAttempts }));
                    return sealProof;
                },
                recognizeSealProof(proof) { return faults.size ? null : sealProofs.get(proof) || null; },
                lifetimeStatus: () => Object.freeze({ sealed: sourceSealed, cleared, callbacks: activeTimers.size,
                    delivering: delivering || proofDepth > 0, faulted: faults.size > 0 }) } : {}),
            ...(observeItems ? { recognizeProof(proof) {
                const receipt = itemProofs.get(proof);
                return receipt ? Object.freeze({ ...receipt }) : null;
            }, recognizeEvaluationProof(proof) {
                const receipt = evaluationProofs.get(proof); return receipt ? Object.freeze({ ...receipt }) : null;
            }, isProofDelivering: () => delivering || proofDepth > 0 } : {}),
            observationStatus: () => Object.freeze({ state: faults.size ? 'UNKNOWN' : 'OBSERVING',
                attempts, ...(observeItems ? { itemAttempts } : {}), faults: Object.freeze([...faults]) }) });
        if (observeItems) privateRuntimeSources.set(source, sourceIdentity);
        return source;
    }

    const api = { createSchedulerRuntime, classifyLaunchGapClass, classifyLaunchGapCause };
    if (typeof module !== 'undefined' && module.exports) module.exports = { ...api, createPrivateSchedulerRuntime,
        recognizePrivateRuntimeSource: source => privateRuntimeSources.get(source) || null };
    global.LiveFlowSchedulerRuntime = api;
})(typeof window !== 'undefined' ? window : globalThis);

},
"src/scheduler-state-machine.js":function(module,exports,require){
(function (global) {
    const foundations = typeof module !== 'undefined' && module.exports
        ? require('./scheduler-foundations.js')
        : global.LiveFlowSchedulerFoundations;

    const STATES = Object.freeze({ IDLE: 'IDLE', ARMED: 'ARMED', EVALUATING: 'EVALUATING' });
    const privateSchedulers = new WeakMap();
    const OUTCOMES = Object.freeze({
        LAUNCHED: 'LAUNCHED',
        NO_SELECTION: 'NO_SELECTION',
        INVALIDATED: 'INVALIDATED',
        REENTRANT: 'REENTRANT',
        NOT_ARMED: 'NOT_ARMED'
    });

    function createScheduler({
        queue,
        clock,
        scheduleOneShot,
        cancelOneShot,
        generation,
        geometryRevision,
        isSafe,
        launch,
        policy,
        config,
        operations = {},
        observe,
        onEvaluationExit,
        mayArm,
        prepareLaunch
    } = {}) {
        const itemObserver = privateSchedulers.get(queue);
        if (!queue || typeof queue.snapshot !== 'function' || typeof queue.enqueue !== 'function' ||
            typeof queue.pruneStale !== 'function' || typeof queue.evaluate !== 'function' ||
            typeof queue.confirmSuccessfulLaunch !== 'function' || typeof clock !== 'function' ||
            typeof scheduleOneShot !== 'function' || typeof cancelOneShot !== 'function' ||
            typeof generation !== 'function' || typeof geometryRevision !== 'function' ||
            typeof isSafe !== 'function' || typeof launch !== 'function' || !policy || !config) return null;

        const computePressure = operations.computePressure || foundations.computePressure;
        const computePacing = operations.computePacing || foundations.computePacing;
        const transitionDensity = operations.transitionDensity || foundations.transitionDensity;
        let density = foundations.createDensityState('NORMAL', config.density.minimumAttackResidence, 0);
        let state = STATES.IDLE;
        let timerHandle = null;
        let armedGeneration;
        let lastResult = null;
        let densityProvenance = null;
        let sourceActivityBand = 'LOW';
        let closing = false, nextArm = null;

        function notify(event) {
            if (typeof observe !== 'function') return;
            try { observe(Object.freeze(event)); } catch {}
        }

        function queueDepth() {
            return queue.snapshot().length;
        }

        function arm(delay) {
            if (closing || (typeof mayArm === 'function' && !mayArm())) { nextArm = delay; return false; }
            if (state !== STATES.IDLE || queueDepth() === 0 || !Number.isFinite(delay) || delay < 0) return false;
            state = STATES.ARMED;
            armedGeneration = generation();
            timerHandle = scheduleOneShot(onTimer, delay);
            notify({ type: 'ARMED', state, pendingCount: queueDepth() });
            return true;
        }

        function enqueue(item) {
            if (itemObserver) itemObserver.assertMutable();
            const wasEmpty = queueDepth() === 0;
            if (!queue.enqueue(item)) return false;
            if (wasEmpty && state === STATES.IDLE) arm(0);
            return true;
        }

        function finish(result, nextDelay) {
            lastResult = Object.freeze(result);
            state = STATES.IDLE;
            if (typeof prepareLaunch === 'function' || (typeof onEvaluationExit === 'function' && onEvaluationExit())) nextArm = nextDelay;
            else if (queueDepth() > 0 && Number.isFinite(nextDelay) && nextDelay >= 0) arm(nextDelay);
            return lastResult;
        }

        function evaluateOpportunity(expectedGeneration = generation()) {
            if (itemObserver) itemObserver.assertMutable();
            if (closing) return Object.freeze({ outcome: OUTCOMES.REENTRANT, launched: 0 });
            if (state === STATES.EVALUATING) return Object.freeze({ outcome: OUTCOMES.REENTRANT, launched: 0 });
            if (state !== STATES.ARMED || timerHandle !== null) return Object.freeze({ outcome: OUTCOMES.NOT_ARMED, launched: 0 });
            let transaction = null, transactionConfirmed = false, primaryThrown = false;
            try {
            state = STATES.EVALUATING;
            notify({ type: 'EVALUATING', state, pendingCount: queueDepth() });
            const now = clock();
            const initialGeometryRevision = geometryRevision();
            const staleItems = queue.pruneStale(now, config.maxPendingAge);
            const staleDropped = staleItems.length;
            if (staleDropped > 0) {
                const staleReasons = { collisionBlocked: 0, pacingWait: 0, selectionMiss: 0, alreadyStaleOnEnqueue: 0, other: 0 };
                for (const item of staleItems) {
                    const reason = typeof operations.classifyStale === 'function' ? operations.classifyStale(item) : 'OTHER';
                    if (reason === 'COLLISION_BLOCKED') staleReasons.collisionBlocked += 1;
                    else if (reason === 'PACING_WAIT') staleReasons.pacingWait += 1;
                    else if (reason === 'SELECTION_MISS') staleReasons.selectionMiss += 1;
                    else if (reason === 'ALREADY_STALE_ON_ENQUEUE') staleReasons.alreadyStaleOnEnqueue += 1;
                    else staleReasons.other += 1;
                }
                notify({ type: 'STALE_PRUNED', state, count: staleDropped, pendingCount: queueDepth(), staleReasons: Object.freeze(staleReasons) });
            }
            const snapshot = queue.snapshot();
            const oldestEligibleTemporalAge = snapshot.length ? Math.max(0, now - snapshot[0].enqueuedAt) : 0;
            const pressure = computePressure({
                pendingCount: snapshot.length,
                oldestEligibleTemporalAge,
                pendingPressureCapacity: config.pendingPressureCapacity,
                maxPendingAge: config.maxPendingAge
            });
            const pacing = pressure && computePacing({ pressure: pressure.pressure, ...config.pacing });
            if (pressure) {
                const densityDecision = transitionDensity(density, pressure.pressure, config.density);
                if (densityDecision?.state) {
                    density = densityDecision.state;
                    densityProvenance = densityDecision.provenance || null;
                    sourceActivityBand = densityDecision.sourceActivityBand || sourceActivityBand;
                } else {
                    density = densityDecision || density;
                    densityProvenance = null;
                }
            }
            const selection = queue.evaluate({
                scanDepth: config.scanDepth,
                cohortMaximumItems: config.cohortMaximumItems,
                cohortMaximumSpan: config.cohortMaximumSpan,
                isSafe: (item) => isSafe(item, density.level),
                policy,
                onDiscard: removal => notify({ type: 'STRUCTURAL_DROPPED', state, ...removal })
            });
            const nextDelay = pacing?.interval;
            if (itemObserver && selection) itemObserver.deliverItem(selection.item, 'SELECTED', 'SCHEDULER', selection.token);

            if (generation() !== expectedGeneration) {
                if (itemObserver && selection) itemObserver.deliverItem(selection.item, 'SELECTION_INVALIDATED', 'SCHEDULER', selection.token, 'GENERATION');
                notify({ type: 'GENERATION_INVALIDATED', state, pendingCount: queueDepth() });
                return finish({ outcome: OUTCOMES.INVALIDATED, launched: 0, staleDropped }, nextDelay);
            }
            if (geometryRevision() !== initialGeometryRevision) {
                if (itemObserver && selection) itemObserver.deliverItem(selection.item, 'SELECTION_INVALIDATED', 'SCHEDULER', selection.token, 'GEOMETRY');
                notify({ type: 'GEOMETRY_INVALIDATED', state, pendingCount: queueDepth() });
                return finish({ outcome: OUTCOMES.INVALIDATED, launched: 0, staleDropped }, nextDelay);
            }
            if (!selection) {
                const capacityDropped = typeof operations.relieveSaturation === 'function'
                    ? operations.relieveSaturation({ density: density.level })
                    : Object.freeze([]);
                notify({ type: 'SELECTION_NONE', state, pendingCount: queueDepth() });
                return finish({ outcome: OUTCOMES.NO_SELECTION, launched: 0, staleDropped,
                    capacityDropped: Array.isArray(capacityDropped) ? capacityDropped.length : 0 }, nextDelay);
            }
            // New private terminal intent invalidates work before launch. The
            // original token remains untouched until this evaluation exits.
            if (typeof mayArm === 'function' && !mayArm(true))
                return finish({ outcome: OUTCOMES.INVALIDATED, launched: 0, staleDropped }, nextDelay);
            notify({ type: 'LAUNCH_ATTEMPTED', state, pendingCount: queueDepth() });
            if (itemObserver) itemObserver.deliverItem(selection.item, 'LAUNCH_REQUESTED', 'SCHEDULER', selection.token);
            let launched;
            try {
                if (typeof prepareLaunch === 'function') {
                    transaction = prepareLaunch(selection.item);
                    launched = transaction && ['start','abort','isCurrent','markQueueConfirmed'].every(key =>
                        typeof transaction[key] === 'function') ? transaction.start() : false;
                } else launched = launch(selection.item);
            }
            catch (error) {
                if (itemObserver) itemObserver.deliverItem(selection.item, 'LAUNCH_THROWN', 'SCHEDULER', selection.token);
                throw error;
            }
            if (launched !== true) {
                if (itemObserver) itemObserver.deliverItem(selection.item, 'LAUNCH_REJECTED', 'SCHEDULER', selection.token);
                notify({ type: 'LAUNCH_REJECTED', state, pendingCount: queueDepth() });
                notify({ type: 'SELECTION_NONE', state, pendingCount: queueDepth() });
                return finish({ outcome: OUTCOMES.NO_SELECTION, launched: 0, staleDropped }, nextDelay);
            }
            let confirmed;
            if (transaction && transaction.isCurrent() !== true)
                return finish({ outcome: OUTCOMES.INVALIDATED, launched: 0, staleDropped }, nextDelay);
            try { confirmed = queue.confirmSuccessfulLaunch(selection.token); }
            catch (error) {
                if (itemObserver) itemObserver.deliverItem(selection.item, 'LAUNCH_CONFIRMATION_THROWN', 'SCHEDULER', selection.token);
                throw error;
            }
            if (!confirmed) {
                if (itemObserver) itemObserver.deliverItem(selection.item, 'LAUNCH_CONFIRMATION_REJECTED', 'SCHEDULER', selection.token);
                notify({ type: 'SELECTION_NONE', state, pendingCount: queueDepth() });
                return finish({ outcome: OUTCOMES.NO_SELECTION, launched: 0, staleDropped }, nextDelay);
            }
            transactionConfirmed = true;
            if (transaction) transaction.markQueueConfirmed();
            if (itemObserver) itemObserver.deliverItem(selection.item, 'LAUNCH_CONFIRMED', 'SCHEDULER', selection.token);
            notify({ type: 'LAUNCH_COMMITTED', state, pendingCount: queueDepth() });
            return finish({ outcome: OUTCOMES.LAUNCHED, launched: 1, staleDropped }, nextDelay);
            } catch (error) {
                primaryThrown = true;
                if (itemObserver) itemObserver.sourceFault();
                throw error;
            } finally {
                if (typeof prepareLaunch === 'function' || (typeof onEvaluationExit === 'function' && onEvaluationExit())) {
                    closing = true;
                    state = STATES.IDLE;
                    try { if (transaction && !transactionConfirmed) transaction.abort(); }
                    catch (error) { if (!primaryThrown) throw error; }
                    finally { closing = false; }
                    resumeArm();
                }
            }
        }

        function onTimer() {
            if (itemObserver) itemObserver.assertMutable();
            if (state !== STATES.ARMED) return;
            const expectedGeneration = armedGeneration;
            timerHandle = null;
            evaluateOpportunity(expectedGeneration);
        }

        function stop() {
            if (itemObserver) itemObserver.assertMutable();
            if (timerHandle !== null) cancelOneShot(timerHandle);
            timerHandle = null;
            state = STATES.IDLE;
            nextArm = null;
        }

        function resumeArm() {
            if (closing || nextArm === null || (typeof mayArm === 'function' && !mayArm())) return false;
            const delay = nextArm; nextArm = null;
            return arm(delay);
        }

        return Object.freeze({
            enqueue,
            stop,
            evaluateOpportunity,
            resumeArm,
            status: () => Object.freeze({ state, armed: timerHandle !== null, lastResult, density: density.level,
                densityProvenance, sourceActivityBand })
        });
    }

    const api = { STATES, OUTCOMES, createScheduler };
    function createPrivateScheduler(options, observer) {
        privateSchedulers.set(options.queue, observer);
        return createScheduler(options);
    }
    if (typeof module !== 'undefined' && module.exports) module.exports = { ...api, createPrivateScheduler };
    global.LiveFlowSchedulerStateMachine = api;
})(typeof window !== 'undefined' ? window : globalThis);

},
"src/settings-core.js":function(module,exports,require){
(function (global) {
    const STORAGE_KEY = 'liveflowSettingsV1';
    const SETTINGS_VERSION = 1;
    const DEFAULT_SETTINGS = Object.freeze({
        version: SETTINGS_VERSION,
        displayEnabled: true,
        showGuest: true,
        showMember: true,
        showModerator: true,
        showOwner: true,
        showYou: true,
        showSuperChat: true,
        showSuperSticker: true,
        showMembership: true,
        showAvatars: true,
        showPinnedComments: true,
        fontSizeMode: 'auto',
        fontScalePercent: 100,
        commentDurationMs: 8000,
        opacityPercent: 80,
        emojiImages: true,
        adaptiveDensity: true,
        avoidSubtitles: true,
        autoEnableLiveFlowWhenNativeChatClosed: true,
        autoOpenNativeChatWhenLiveFlowDisabled: true
    });
    const CAPABILITIES = Object.freeze({
        displayEnabled: true,
        showAvatars: true,
        opacityPercent: true,
        emojiImages: true,
        autoEnableLiveFlowWhenNativeChatClosed: true,
        autoOpenNativeChatWhenLiveFlowDisabled: true
    });
    const LEGACY_SEMANTIC_KEYS = Object.freeze([
        'showGuest', 'showMember', 'showModerator', 'showOwner', 'showYou',
        'showSuperChat', 'showSuperSticker', 'showMembership'
    ]);
    const BOOLEAN_KEYS = Object.freeze([
        'displayEnabled', 'showGuest', 'showMember', 'showModerator', 'showOwner', 'showYou',
        'showSuperChat', 'showSuperSticker', 'showMembership', 'showAvatars',
        'showPinnedComments', 'emojiImages', 'adaptiveDensity', 'avoidSubtitles',
        'autoEnableLiveFlowWhenNativeChatClosed', 'autoOpenNativeChatWhenLiveFlowDisabled'
    ]);

    function clampNumber(value, min, max, fallback) {
        return typeof value === 'number' && Number.isFinite(value)
            ? Math.min(max, Math.max(min, value))
            : fallback;
    }

    function normalizeSettings(value) {
        const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
        const normalized = { ...DEFAULT_SETTINGS };
        for (const key of BOOLEAN_KEYS) {
            normalized[key] = typeof source[key] === 'boolean' ? source[key] : DEFAULT_SETTINGS[key];
        }
        // v1 preserves these fields for storage compatibility, but semantic classes are never user-filtered.
        for (const key of LEGACY_SEMANTIC_KEYS) normalized[key] = true;
        normalized.fontSizeMode = source.fontSizeMode === 'manual' ? 'manual' : 'auto';
        normalized.fontScalePercent = clampNumber(source.fontScalePercent, 70, 150, DEFAULT_SETTINGS.fontScalePercent);
        normalized.commentDurationMs = clampNumber(source.commentDurationMs, 4000, 12000, DEFAULT_SETTINGS.commentDurationMs);
        normalized.opacityPercent = clampNumber(source.opacityPercent, 0, 100, DEFAULT_SETTINGS.opacityPercent);
        normalized.version = SETTINGS_VERSION;
        return normalized;
    }

    function createSettingsSnapshot(value) {
        const normalized = normalizeSettings(value);
        return Object.freeze({
            schemaVersion: SETTINGS_VERSION,
            displayEnabled: normalized.displayEnabled,
            showAvatars: normalized.showAvatars,
            showPinnedComments: normalized.showPinnedComments,
            fontSizeMode: normalized.fontSizeMode,
            fontScalePercent: normalized.fontScalePercent,
            opacityPercent: normalized.opacityPercent,
            emojiImages: normalized.emojiImages,
            avoidSubtitles: normalized.avoidSubtitles,
            autoEnableLiveFlowWhenNativeChatClosed: normalized.autoEnableLiveFlowWhenNativeChatClosed,
            autoOpenNativeChatWhenLiveFlowDisabled: normalized.autoOpenNativeChatWhenLiveFlowDisabled
        });
    }

    // Keep persistence outcomes out of both storage and the runtime SettingsSnapshot.
    // Existing consumers still receive safe normalized preferences on storage failure.
    const operationStatuses = new WeakMap();
    const writeQueues = new WeakMap();
    const UNKNOWN_OPERATION = Object.freeze({ status: 'UNKNOWN', persisted: false });
    function operationResult(settings, status) {
        operationStatuses.set(settings, Object.freeze({ status, persisted: status === 'SAVED' }));
        return settings;
    }
    function getSettingsOperationStatus(settings) {
        return operationStatuses.get(settings) || UNKNOWN_OPERATION;
    }
    function rawObject(value) {
        return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    }
    function readRawSettings(storageArea) {
        if (!storageArea || typeof storageArea.get !== 'function') return Promise.resolve({ ok: false, status: 'UNAVAILABLE' });
        return new Promise(resolve => {
            try {
                storageArea.get(STORAGE_KEY, result => {
                    try {
                        if (global.chrome?.runtime?.lastError) return resolve({ ok: false, status: 'READ_FAILED' });
                        resolve({ ok: true, raw: rawObject(result?.[STORAGE_KEY]), status: 'LOADED' });
                    } catch { resolve({ ok: false, status: 'READ_FAILED' }); }
                });
            } catch { resolve({ ok: false, status: 'READ_FAILED' }); }
        });
    }
    async function getStoredSettings(storageArea) {
        const result = await readRawSettings(storageArea);
        return operationResult(normalizeSettings(result.raw), result.status);
    }
    function ownedPatch(value) {
        const source = rawObject(value), patch = {};
        for (const key of Object.keys(DEFAULT_SETTINGS)) {
            if (key !== 'version' && Object.hasOwn(source, key)) patch[key] = source[key];
        }
        return patch;
    }
    function writeSettings(storageArea, current, value, reset = false) {
        const patch = ownedPatch(value);
        const safe = normalizeSettings({ ...normalizeSettings(current), ...patch });
        if (!storageArea || typeof storageArea.set !== 'function') return Promise.resolve(operationResult(safe, 'UNAVAILABLE'));
        const task = async () => {
            // Explicit Reset alone may replace unknown/future fields. Ordinary edits
            // must not overwrite storage when its freshest value could not be read.
            const latest = reset ? { ok: true, raw: {} } : await readRawSettings(storageArea);
            if (!latest.ok) return operationResult(safe, latest.status);
            const normalized = normalizeSettings({ ...latest.raw, ...patch });
            const version = Number.isSafeInteger(latest.raw.version) && latest.raw.version > SETTINGS_VERSION
                ? latest.raw.version : SETTINGS_VERSION;
            const stored = reset ? { ...DEFAULT_SETTINGS } : { ...latest.raw, ...normalized, version };
            return new Promise(resolve => {
                try {
                    storageArea.set({ [STORAGE_KEY]: stored }, () => {
                        try { resolve(operationResult(normalized, global.chrome?.runtime?.lastError ? 'WRITE_FAILED' : 'SAVED')); }
                        catch { resolve(operationResult(safe, 'WRITE_FAILED')); }
                    });
                } catch { resolve(operationResult(safe, 'WRITE_FAILED')); }
            });
        };
        // Context-local ordering only. Cross-context writers still obey Chrome's
        // last-completed-write-wins contract, with no distributed lock or retries.
        const next = (writeQueues.get(storageArea) || Promise.resolve()).then(task)
            .catch(() => operationResult(safe, 'WRITE_FAILED'));
        writeQueues.set(storageArea, next.then(() => undefined));
        return next;
    }
    function persistSettings(storageArea, value) {
        return writeSettings(storageArea, undefined, value);
    }

    function updateSettings(storageArea, current, patch) {
        return writeSettings(storageArea, current, patch);
    }

    function resetSettings(storageArea) {
        return writeSettings(storageArea, DEFAULT_SETTINGS, DEFAULT_SETTINGS, true);
    }

    const api = {
        STORAGE_KEY,
        SETTINGS_VERSION,
        DEFAULT_SETTINGS,
        CAPABILITIES,
        normalizeSettings,
        createSettingsSnapshot,
        getStoredSettings,
        getSettingsOperationStatus,
        persistSettings,
        updateSettings,
        resetSettings
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    global.LiveFlowSettingsCore = api;
})(typeof window !== 'undefined' ? window : globalThis);

},
"src/ten-stage-collector.js":function(module,exports,require){
'use strict';

// Dormant in-process evidence composition. No Product ownership or public API.
function createTenStageCollector({ core, ownerPort, retirement }) {
    const stageNames = ['parser', 'classification', 'temporal', 'dueBridge', 'future', 'bridge', 'pending', 'scheduler', 'launch', 'renderer'];
    const keys = ['receivedActions', 'parsed', 'parseFailed', 'parserRetained', 'displayable', 'invalid', 'unsupported',
        'classificationRetained', 'dueClassified', 'futureClassified', 'beforeStartFiltered', 'temporalInvalid',
        'exactIdDeduped', 'temporalDiscarded', 'temporalRetained', 'dueBridged', 'dueDropped', 'dueRetained',
        'futurePromoted', 'capacityDropped', 'futureQueued', 'enqueued', 'bridgeDeduped', 'bridgeFiltered',
        'lifecycleDiscarded', 'generationDiscarded', 'bridgeAdmissionRejected', 'bridgeRetained',
        'schedulerEligible', 'pendingExplicitDrop', 'pendingRetained', 'selected', 'staleDropped',
        'schedulerExplicitDrop', 'schedulerRetained', 'launched', 'launchRejected', 'launchRetained',
        'displayed', 'rendererDropped', 'rendererRetained'];
    const empty = () => Object.fromEntries(keys.map(key => [key, 0]));
    const sources = new Map(), queued = [], queuedProofs = new WeakSet(), consumed = new WeakSet();
    // Fixed metadata buffer derived from the existing 64-origin/1024-occurrence
    // domain and ten collectors; repeated undrained events can still exhaust it.
    const proofCapacity = 64 + 1024 * stageNames.length;
    const records = new Map(), items = new WeakMap(), attempts = new WeakMap(), audited = new WeakSet();
    const scopeTotals = new WeakMap(), knownScopes = new WeakSet();
    const folded = empty(), parser = { receivedActions: 0, parsed: 0, parseFailed: 0, parserRetained: 0 };
    const faults = new Set();
    const observedProofs = Object.fromEntries(['audit', 'transition', 'temporal', 'content', 'item', 'evaluation', 'renderer'].map(k => [k, 0]));
    let busy = false, responses = 0, outerActions = 0, observedPromotions = 0, retired = 0;
    let lifetime = null;
    function noteLifetime(r, kind, proof) {
        if (!lifetime) return;
        try {
            let e = lifetime.records.get(r);
            if (!e) { e = {}; lifetime.records.set(r, e); }
            e[kind] = proof;
        } catch (_) { lifetime.fault = true; }
    }
    const required = ['audit', 'transition', 'temporal', 'content', 'item', 'evaluation', 'renderer'];
    const terminalContent = new Set(['EXACT_ID_DUPLICATE', 'DISPLAY_SUPPRESSED', 'MEDIA_SUPPRESSED',
        'LIVE_RESUME_SUPPRESSED', 'VISIBILITY_FILTERED', 'ADMISSION_REJECTED']);
    const fixedFaults = new Set(['COUNTER_OVERFLOW', 'SOURCE_INVALID', 'REENTRANT', 'PROOF_INVALID', 'DUPLICATE_PROOF',
        'PROOF_BUFFER_OVERFLOW', 'OCCURRENCE_OVERFLOW', 'ORIGIN_MISSING', 'AUDIT_INCOMPLETE', 'AUDIT_IDENTITY',
        'RETIREMENT_AUDIT', 'TRANSITION_KIND', 'TRANSITION_IDENTITY', 'TRANSITION_UNKNOWN', 'FILTER_REASON_UNKNOWN',
        'CONTENT_IDENTITY', 'CONTENT_UNKNOWN', 'RETIREMENT_CONTENT', 'ITEM_IDENTITY', 'ITEM_MISSING',
        'RETIREMENT_ITEM', 'RENDERER_IDENTITY', 'RETIREMENT_RENDERER', 'NATIVE_UNKNOWN', 'PENDING_DELIVERY',
        'SOURCE_UNKNOWN', 'PROOF_UNFINALIZED_OR_FOREIGN', 'RETIREMENT_TEMPORAL', 'EVALUATION_UNKNOWN',
        'TRANSITION_MISSING', 'CONTENT_PROOF_MISSING', 'AUDIT_PROOF_MISSING', 'RETIREMENT_FAILED']);
    for (const kind of ['audit', 'transition', 'temporal', 'content', 'item', 'evaluation', 'renderer'])
        for (const prefix of ['SOURCE_FAULT_', 'SOURCE_NOTIFICATION_MISSING_', 'SOURCE_UNKNOWN_']) fixedFaults.add(prefix + kind);
    const fault = reason => { faults.add(fixedFaults.has(reason) ? reason : 'COLLECTOR_FAILED'); };
    function plus(target, key, amount) {
        if (!Number.isSafeInteger(amount) || amount < 0 || !Number.isSafeInteger(target[key] + amount)) { fault('COUNTER_OVERFLOW'); return; }
        target[key] += amount;
    }
    function add(target, vector) { for (const key of keys) plus(target, key, vector[key]); }
    function bindSource(kind, source) {
        if (busy || sources.has(kind) || !required.includes(kind) || typeof source?.recognize !== 'function' ||
            typeof source?.isDelivering !== 'function' || typeof source?.status !== 'function' ||
            typeof source?.coverage !== 'function') { fault('SOURCE_INVALID'); return false; }
        sources.set(kind, Object.freeze({ ...source })); return true;
    }
    bindSource('audit', { recognize: ownerPort.recognizeAuditProof, isDelivering: ownerPort.isProofDelivering, status: ownerPort.observationStatus, coverage: () => ownerPort.proofCoverage().audit });
    bindSource('transition', { recognize: ownerPort.recognizeTemporalTransitionProof, isDelivering: ownerPort.isProofDelivering, status: ownerPort.observationStatus, coverage: () => ownerPort.proofCoverage().transition });
    bindSource('temporal', { recognize: retirement.recognizeTemporalProof, isDelivering: ownerPort.isProofDelivering, status: ownerPort.observationStatus, coverage: () => ownerPort.proofCoverage().temporal });
    function observe(kind, proof) {
        // Called while proof is PENDING. Receiver return is never an ACK.
        if (busy) { fault('REENTRANT'); return; }
        if (!required.includes(kind) || !proof || typeof proof !== 'object') { fault('PROOF_INVALID'); return; }
        if (queuedProofs.has(proof) || consumed.has(proof)) { fault('DUPLICATE_PROOF'); return; }
        if (queued.length >= proofCapacity) { fault('PROOF_BUFFER_OVERFLOW'); return; }
        queuedProofs.add(proof); queued.push({ kind, proof });
    }
    function original(handle) {
        let r = records.get(handle);
        if (r) return r;
        const source = ownerPort.recognizeOccurrence(handle);
        if (!source || records.size >= 1024) { fault(source ? 'OCCURRENCE_OVERFLOW' : 'ORIGIN_MISSING'); return null; }
        r = { handle, origin: source.origin, position: source.position, audited: false,
            temporal: 'ACCEPTED', reason: null, association: null, content: null, item: null,
            removed: null, attempt: null, confirmed: false, commit: null, native: false };
        records.set(handle, r); return r;
    }
    function audit(receipt, proof) {
        const e = receipt.event;
        if (receipt.kind !== 'AUDIT' || e.outcome !== 'ACCEPTED' || e.coverage !== 'COMPLETE' ||
            e.parser?.state !== 'COMPLETE' || !e.parser.projection || !Array.isArray(e.occurrences) ||
            audited.has(e.ticket) || e.parser.normalizedOutputs !== e.occurrences.length || e.parser.unknownTail !== false)
            throw Error('AUDIT_INCOMPLETE');
        const originals = e.occurrences.map(original);
        if (originals.some((r, index) => !r || r.origin.ticket !== e.ticket || r.origin !== e.acceptedOrigin ||
            r.origin.document !== e.document || r.origin.owner !== e.owner || r.position !== index || r.audited)) throw Error('AUDIT_IDENTITY');
        if (!retirement.consume('audit', proof)) throw Error('RETIREMENT_AUDIT');
        for (const key of Object.keys(parser)) plus(parser, key, e.parser.projection[key]);
        if (!Number.isSafeInteger(responses + 1) || !Number.isSafeInteger(outerActions + e.parser.outerActionCount)) throw Error('COUNTER_OVERFLOW');
        responses++; outerActions += e.parser.outerActionCount; audited.add(e.ticket);
        for (const r of originals) { r.audited = true; noteLifetime(r, 'audit', proof); }
        if (lifetime) {
            const d = lifetime.domain;
            if (d && (d.owner !== e.owner || d.document !== e.document || d.binding !== e.binding)) lifetime.fault = true;
            else if (!d) lifetime.domain = Object.freeze({ owner: e.owner, document: e.document, binding: e.binding });
        }
    }
    function transition(receipt) {
        if (receipt.kind !== 'TEMPORAL_TRANSITION') throw Error('TRANSITION_KIND');
        const seen = new Set();
        for (const c of receipt.event.changes) {
            const r = original(c.occurrence);
            if (!r || seen.has(c.occurrence) || r.origin !== c.origin || r.origin.owner !== receipt.event.owner ||
                r.origin.document !== receipt.event.document || r.temporal !== c.from) throw Error('TRANSITION_IDENTITY');
            seen.add(c.occurrence);
            if (!['FUTURE', 'DUE', 'FILTERED', 'DEDUPLICATED', 'CAPACITY_DROPPED', 'TEMPORAL_REPLACED', 'OWNER_TERMINAL'].includes(c.to)) throw Error('TRANSITION_UNKNOWN');
            if (c.to === 'FILTERED' && !['BEFORE_START', 'INVALID'].includes(c.reason)) throw Error('FILTER_REASON_UNKNOWN');
            if (c.from === 'FUTURE' && c.to === 'DUE') {
                if (!Number.isSafeInteger(observedPromotions + 1)) throw Error('COUNTER_OVERFLOW');
                observedPromotions++;
            }
            r.temporal = c.to; r.reason = c.reason;
        }
    }
    function content(receipt, proof) {
        const e = receipt.event, identity = receipt.identity, r = records.get(e.occurrence);
        const source = ownerPort.recognizeOccurrence(e.occurrence);
        if (receipt.kind !== 'CONTENT' || !r || !r.audited || !source || source.association === 'KNOWN_UNASSIGNED' ||
            identity.scope !== source.association.scope || identity.pendingOwner !== source.association.pendingOwner ||
            !identity.occurrences.includes(e.occurrence) || r.content || r.temporal !== 'DUE') throw Error('CONTENT_IDENTITY');
        if (!terminalContent.has(e.disposition) && e.disposition !== 'ADMITTED') throw Error('CONTENT_UNKNOWN');
        if (!retirement.consume('content', proof)) throw Error('RETIREMENT_CONTENT');
        r.association = source.association; r.content = e.disposition;
        noteLifetime(r, 'content', proof);
        if (lifetime) {
            let s = lifetime.scopes.get(r.association.scope);
            if (!s) {
                s = { association: r.association, lease: identity.lease, associated: 0, retired: 0, safe: true };
                lifetime.scopes.set(r.association.scope, s);
            }
            if (s.association.pendingOwner !== r.association.pendingOwner || !Number.isSafeInteger(s.associated + 1)) lifetime.fault = true;
            else s.associated++;
        }
        knownScopes.add(r.association.scope);
        if (e.disposition === 'ADMITTED') {
            if (!e.item || items.has(e.item)) throw Error('ITEM_IDENTITY');
            r.item = e.item; items.set(e.item, r);
        }
    }
    function item(receipt, proof) {
        const e = receipt.event, r = items.get(e.item);
        if (receipt.kind !== 'ITEM' || !r) throw Error('ITEM_MISSING');
        if (!retirement.consume('item', proof)) throw Error('RETIREMENT_ITEM');
        if (e.type === 'LAUNCH_REQUESTED') {
            r.attempt = e.attempt; attempts.set(e.attempt, r);
            noteLifetime(r, 'request', proof);
        }
        if (e.type === 'LAUNCH_REJECTED') noteLifetime(r, 'rejected', proof);
        if (e.type === 'ITEM_REMOVED') { r.removed = e.source; noteLifetime(r, 'removed', proof); }
        if (e.type === 'LAUNCH_CONFIRMED') { r.confirmed = true; noteLifetime(r, 'confirmed', proof); }
    }
    function renderer(receipt, proof) {
        const id = receipt.identity, r = attempts.get(id?.attempt);
        if (!r || id.scope !== r.association.scope || id.pendingOwner !== r.association.pendingOwner) throw Error('RENDERER_IDENTITY');
        if (!retirement.consume('renderer', proof)) throw Error('RETIREMENT_RENDERER');
        noteLifetime(r, receipt.kind, proof);
        if (receipt.kind === 'RENDER_COMMIT') r.commit = id;
        if (receipt.kind === 'RENDER_TERMINAL') {
            if (id !== r.commit || receipt.cleanup !== true || !['FINISHED', 'REJECTED'].includes(receipt.settlement)) throw Error('NATIVE_UNKNOWN');
            r.native = true;
        }
    }
    function drain() {
        if (busy) { fault('REENTRANT'); return; }
        try { if ([...sources.values()].some(s => s.isDelivering())) { fault('PENDING_DELIVERY'); return; } }
        catch (_) { fault('SOURCE_UNKNOWN'); return; }
        busy = true;
        try {
            const batch = queued.splice(0);
            // Audits can arrive after Content callbacks from the same real READ.
            // Only metadata consumption is dependency-ordered, never Product work.
            const order = { audit: 0, transition: 1, content: 2 };
            batch.sort((a, b) => (order[a.kind] ?? 3) - (order[b.kind] ?? 3));
            for (const { kind, proof } of batch) {
                queuedProofs.delete(proof);
                try {
                    const receipt = sources.get(kind)?.recognize(proof);
                    if (!receipt || receipt.state !== 'FINAL_DELIVERED' || consumed.has(proof)) throw Error('PROOF_UNFINALIZED_OR_FOREIGN');
                    consumed.add(proof);
                    plus(observedProofs, kind, 1);
                    if (kind === 'audit') audit(receipt, proof);
                    else if (kind === 'transition') transition(receipt);
                    else if (kind === 'content') content(receipt, proof);
                    else if (kind === 'item') item(receipt, proof);
                    else if (kind === 'renderer') renderer(receipt, proof);
                    else if (kind === 'temporal') {
                        if (!retirement.consume('temporal', proof)) throw Error('RETIREMENT_TEMPORAL');
                        const r = records.get(receipt.event.occurrence);
                        if (r) noteLifetime(r, 'temporal', proof);
                    }
                    else if (kind === 'evaluation') {
                        if (receipt.kind !== 'EVALUATION' || !items.has(receipt.event.item) || receipt.event.outcome === 'THREW') throw Error('EVALUATION_UNKNOWN');
                        // Evaluation/GEOMETRY_UNKNOWN is not queue removal.
                    }
                } catch (error) { fault(error?.message || 'COLLECTOR_FAILED'); }
            }
        } finally { busy = false; }
    }
    function vector(r) {
        const c = empty();
        // Same stock-oriented projection as the existing replayAccountingStatus:
        // promoted occurrences are now due, not both cumulative future and due.
        if (r.temporal === 'DUE') { c.dueClassified = 1; c[r.content ? 'dueBridged' : 'dueRetained'] = 1; }
        else if (r.temporal === 'FUTURE') { c.futureClassified = 1; c.futureQueued = 1; }
        else if (r.temporal === 'CAPACITY_DROPPED') { c.futureClassified = 1; c.capacityDropped = 1; }
        else if (r.temporal === 'FILTERED') c[r.reason === 'INVALID' ? 'temporalInvalid' : 'beforeStartFiltered'] = 1;
        else if (r.temporal === 'DEDUPLICATED') c.exactIdDeduped = 1;
        else if (['TEMPORAL_REPLACED', 'OWNER_TERMINAL'].includes(r.temporal)) c.temporalDiscarded = 1;
        else c.temporalRetained = 1;
        if (r.content === 'EXACT_ID_DUPLICATE') c.bridgeDeduped = 1;
        else if (r.content === 'ADMISSION_REJECTED') c.bridgeAdmissionRejected = 1;
        else if (r.content && r.content !== 'ADMITTED') c.bridgeFiltered = 1;
        else if (r.content === 'ADMITTED') {
            c.enqueued = 1; c.schedulerEligible = 1;
            if (r.confirmed) { c.selected = 1; c.launched = 1; c[r.commit ? 'displayed' : 'rendererRetained'] = 1; }
            else if (r.removed) c[r.removed === 'PRUNE_STALE' ? 'staleDropped' : 'schedulerExplicitDrop'] = 1;
            else c.schedulerRetained = 1;
        }
        return c;
    }
    function snapshot(scope) {
        drain();
        const missing = required.filter(k => !sources.has(k));
        for (const [kind, source] of sources) {
            try {
                if (source.status()?.state !== 'OBSERVING') fault('SOURCE_FAULT_' + kind);
                if (source.coverage() !== observedProofs[kind]) fault('SOURCE_NOTIFICATION_MISSING_' + kind);
            }
            catch (_) { fault('SOURCE_UNKNOWN_' + kind); }
        }
        const partial = scope !== undefined, counts = empty();
        const base = partial ? scopeTotals.get(scope) : folded;
        if (base) add(counts, base);
        let unassigned = 0, activeNative = 0, unresolved = 0;
        for (const r of records.values()) {
            const source = ownerPort.recognizeOccurrence(r.handle);
            if (!source || source.residence !== r.temporal) fault('TRANSITION_MISSING');
            if (!r.content && source?.association !== 'KNOWN_UNASSIGNED') fault('CONTENT_PROOF_MISSING');
            if (partial && r.association?.scope !== scope) continue;
            add(counts, vector(r));
            if (!r.association) unassigned++;
            if (r.commit && !r.native) activeNative++;
            if (!retirement.obligations(r.handle)?.complete) unresolved++;
            if (partial) { plus(counts, 'receivedActions', 1); plus(counts, 'parsed', 1); plus(counts, 'displayable', 1); }
        }
        if (!partial) { Object.assign(counts, parser); counts.displayable = parser.parsed; }
        if (ownerPort.observationStatus().unauditedOrigins !== 0) fault('AUDIT_PROOF_MISSING');
        const coverage = !missing.length && !faults.size && responses > 0 && (!partial || knownScopes.has(scope));
        // Never call the zero-defaulting canonical helper for missing coverage.
        const ledger = coverage ? core.computeReplayAccountingLedger(counts) : null;
        const stages = Object.freeze(Object.fromEntries(stageNames.map(name => [name, Object.freeze({
            coverage: coverage ? partial ? 'PARTIAL_PROJECTION' : 'COMPLETE' : 'UNKNOWN', equation: ledger?.stages[name] || null
        })])));
        return Object.freeze({ kind: partial ? 'SCOPE_PARTIAL_PROJECTION' : 'OWNER_DOCUMENT_CANDIDATE',
            status: coverage && ledger.valid ? partial ? 'PARTIAL' : 'CONSERVED' : 'INCOMPLETE', stages,
            ledger, observedCounts: Object.freeze(counts), missingSources: Object.freeze(missing), faults: Object.freeze([...faults]),
            acceptedResponses: responses, outerActions, observedFuturePromotions: observedPromotions,
            unassigned, unresolved, activeNative, retainedDiagnosticRecords: records.size, retired,
            scopeClosure: 'NOT_IMPLEMENTED' });
    }
    function retireComplete() {
        drain();
        if (busy) { fault('REENTRANT'); return 0; }
        let count = 0;
        for (const r of records.values()) {
            if (!retirement.obligations(r.handle)?.complete) continue;
            const terminalCertified = lifetime ? verifyLifetime(r) : false;
            if (!retirement.retire(r.handle)) { fault('RETIREMENT_FAILED'); continue; }
            if (lifetime) {
                if (!terminalCertified) lifetime.fault = true;
                if (r.association) {
                    const s = lifetime.scopes.get(r.association.scope);
                    if (!s || !terminalCertified || !Number.isSafeInteger(s.retired + 1)) lifetime.fault = true;
                    else s.retired++;
                }
            }
            const c = vector(r); add(folded, c);
            if (r.association) {
                const total = scopeTotals.get(r.association.scope) || empty();
                add(total, c); plus(total, 'receivedActions', 1); plus(total, 'parsed', 1); plus(total, 'displayable', 1);
                scopeTotals.set(r.association.scope, total);
            }
            records.delete(r.handle); if (r.item) items.delete(r.item); if (r.attempt) attempts.delete(r.attempt);
            if (retired < Number.MAX_SAFE_INTEGER) retired++; else fault('COUNTER_OVERFLOW');
            count++;
        }
        return count;
    }
    function finalized(kind, proof) {
        if (!proof) return null;
        try {
            const value = sources.get(kind)?.recognize(proof);
            return value?.state === 'FINAL_DELIVERED' ? value : null;
        } catch (_) { return null; }
    }
    function verifyLifetime(r) {
        if (!lifetime || !retirement.obligations(r.handle)?.complete) return false;
        const e = lifetime.records.get(r), audit = finalized('audit', e?.audit);
        if (audit?.event.acceptedOrigin !== r.origin || audit.event.ticket !== r.origin.ticket ||
            audit.event.occurrences[r.position] !== r.handle) return false;
        if (!r.association) {
            const t = finalized('temporal', e.temporal);
            return t?.event.occurrence === r.handle && t.event.origin === r.origin;
        }
        const c = finalized('content', e.content);
        if (c?.event.occurrence !== r.handle || c.identity.scope !== r.association.scope ||
            c.identity.pendingOwner !== r.association.pendingOwner) return false;
        if (terminalContent.has(c.event.disposition)) return c.event.item === null;
        const removed = finalized('item', e.removed);
        if (c.event.item !== r.item || removed?.event.item !== r.item || removed.event.type !== 'ITEM_REMOVED') return false;
        const request = finalized('item', e.request);
        if (!request) return !r.commit && removed.event.source !== 'CONFIRMED_LAUNCH';
        const attempt = request.event.attempt, result = finalized('renderer', e.RENDER_RESULT);
        if (request.event.item !== r.item || result?.identity.attempt !== attempt) return false;
        if (!result.created) {
            const rejected = finalized('item', e.rejected);
            return !r.commit && ['drop', 'defer'].includes(result.status) &&
                rejected?.event.item === r.item && rejected.event.attempt === attempt;
        }
        const confirm = finalized('item', e.confirmed), commit = finalized('renderer', e.RENDER_COMMIT);
        const native = finalized('renderer', e.RENDER_TERMINAL);
        return removed.event.source === 'CONFIRMED_LAUNCH' && confirm?.event.item === r.item &&
            confirm.event.attempt === attempt && commit?.identity === r.commit &&
            commit.identity.attempt === attempt && commit.identity.scope === r.association.scope &&
            commit.identity.pendingOwner === r.association.pendingOwner && native?.identity === commit.identity &&
            native.commitProof === e.RENDER_COMMIT && native.cleanup === true && ['FINISHED','REJECTED'].includes(native.settlement);
    }
    function connectLifetime() {
        // Historical aggregates cannot be retrofitted into terminal certificates.
        if (lifetime || busy || responses || retired || records.size || queued.length) return null;
        lifetime = { domain: null, fault: false, records: new WeakMap(), scopes: new WeakMap(), candidates: new WeakSet() };
        function read(scope, partial) {
            const projection = partial ? snapshot(scope) : snapshot();
            const s = partial ? lifetime.scopes.get(scope) : null;
            let live = 0, unresolved = 0;
            for (const r of records.values()) {
                if (partial && r.association?.scope !== scope) continue;
                live++; if (!verifyLifetime(r)) unresolved++;
            }
            const known = Boolean(lifetime.domain) && (!partial || Boolean(s));
            const covered = projection.status === (partial ? 'PARTIAL' : 'CONSERVED') && !lifetime.fault;
            const partition = !partial || (s && s.safe && s.associated === live + s.retired);
            const candidate = Object.freeze({ kind: partial ? 'SCOPE' : 'OWNER', domain: lifetime.domain,
                scope: partial ? scope : null, lease: s?.lease || null, association: s?.association || null,
                known, covered, terminalComplete: known && covered && partition && unresolved === 0,
                unresolved, projection });
            lifetime.candidates.add(candidate); return candidate;
        }
        return Object.freeze({ owner: () => read(null, false), scope: scope => read(scope, true),
            isDelivering() {
                try { return busy || [...sources.values()].some(s => s.isDelivering()); } catch (_) { return true; }
            },
            recognize: value => lifetime.candidates.has(value) ? value : null });
    }
    return Object.freeze({ bindSource, observe, snapshot, retireComplete, connectLifetime,
        wasConsumed: proof => consumed.has(proof),
        retainsItem: item => items.has(item),
        isDelivering: () => [...sources.values()].some(source => source.isDelivering()) });
}
module.exports = Object.freeze({ createTenStageCollector });

},
"src/youtube-chat.js":function(module,exports,require){
(function () {
    // Private ownership namespaces. These objects are never page acquisition grants.
    const rendererStates = new WeakMap(), rendererEpochs = new WeakMap(), rendererResources = new WeakMap();
    const rendererScopes = new WeakMap(), rendererCleanupDepth = new WeakMap();
    // Import-only private seam. The browser path below composes this same renderer
    // over its original lexical state, without a lifecycle observer.
    function createRenderer(dependencies) {
        const { state: inputState, document, window, performance, overlayCore, schedulerFoundations,
            geometryCore, phase5Tuning, PHASE3_UNTUNED_RUNTIME, isEffectiveDisplayActive,
            getCurrentMainMedia, ensureSubtitleGeometryObservers, disconnectSubtitleGeometryObservers,
            logInfo, publishReplaySchedulerDiagnostic, observer, recognizeAttempt, runtimeObserver,
            isProductCurrent, resolveProductLease, withPresentationCleanup } = dependencies;
        const observed = observer !== undefined;
        const records = observed ? new Map() : null;
        const leases = observed ? new WeakMap() : null;
        const registeredAttempts = observed ? new WeakSet() : null;
        const instance = Object.freeze({});
        const epoch = dependencies.epochIdentity || Object.freeze({});
        if (!inputState || typeof inputState !== 'object' || !epoch || typeof epoch !== 'object' ||
            rendererStates.has(inputState) || rendererEpochs.has(epoch) || rendererCleanupDepth.get(document))
            throw new TypeError('RENDERER_STATE_OWNERSHIP');
        const ownedFields = new Set(['activeDanmaku', 'laneStates', 'overlayRoot', 'overlaySurface',
            'phase3Runtime', 'subtitleGeometryAdapter']);
        function own(value) {
            if (value !== null && ['object', 'function'].includes(typeof value)) {
                const owner = rendererResources.get(value);
                if (owner && owner !== instance) throw new TypeError('RENDERER_RESOURCE_OWNERSHIP');
                rendererResources.set(value, instance);
            }
            return value;
        }
        for (const key of ownedFields) own(inputState[key]);
        own(ensureSubtitleGeometryObservers); own(disconnectSubtitleGeometryObservers);
        // Each backing state belongs to exactly one immutable capsule. Accessors
        // keep the original single-instance Content wiring, but cannot alias B.
        const state = new Proxy(inputState, {
            get(target, key) { const value = Reflect.get(target, key); return ownedFields.has(key) ? own(value) : value; },
            set(target, key, value) { if (ownedFields.has(key)) own(value); return Reflect.set(target, key, value); }
        });
        const capsule = Object.freeze({ epoch, instance, state });
        rendererStates.set(inputState, capsule); rendererEpochs.set(epoch, capsule);
        let cleaning = false;
        function cleanupTransaction(operation) {
            if (cleaning) return;
            cleaning = true;
            const depth = rendererCleanupDepth.get(document) || 0;
            rendererCleanupDepth.set(document, depth + 1);
            try { return operation(); }
            finally {
                cleaning = false;
                if (depth) rendererCleanupDepth.set(document, depth); else rendererCleanupDepth.delete(document);
            }
        }
        function scopeOwned(scope) {
            const owner = rendererScopes.get(scope);
            if (owner && owner !== epoch) return false;
            rendererScopes.set(scope, epoch); return true;
        }
        function entryOwned(record) {
            return record && rendererResources.get(record) === instance &&
                (!record.node || rendererResources.get(record.node) === instance) &&
                (!record.animation || rendererResources.get(record.animation) === instance);
        }
        const productRecordOwner = Symbol('original-renderer-product-record');
        const faults = new Set();
        const nativeThen = Promise.prototype.then;
        let currentAttempt = null;
        const lifecycleProofs = observed ? new WeakMap() : null;
        const resultProofs = observed ? new WeakMap() : null;
        let proofDelivering = false;
        let proofCount = 0;
        const runtimeProofs = runtimeObserver ? new WeakMap() : null;
        let runtimeDelivering = false, runtimeFault = false;
        function originalProductAttempt(token, record) {
            const original = record?.[productRecordOwner];
            return original?.instance === instance && original.record === record && original.token === token &&
                original.attempt === record.productAttempt && original.attempt.record === record
                ? original.attempt : null;
        }
        function prepareDanmaku(message, generation, video, proof, settings, diagnosticLease, productLease) {
            if (rendererCleanupDepth.get(document)) return null;
            if (typeof isProductCurrent !== 'function' || typeof resolveProductLease !== 'function') return null;
            const association = resolveProductLease(productLease);
            if (!association || !association.scope || !association.pendingOwner || !association.document ||
                isProductCurrent(productLease) !== true || resolveProductLease(productLease) !== association ||
                (typeof dependencies.ownsRendererLease === 'function' &&
                    dependencies.ownsRendererLease(epoch, productLease, association) !== true) || !scopeOwned(association.scope)) return null;
            const attempt = {
                scope: association.scope, productLease, runtime: state.phase3Runtime, association,
                token: Symbol('danmaku'), node: null, record: null, observation: null,
                started: false, nativeReturned: false, nativeAttempted: false, native: 'NOT_ATTEMPTED',
                queueConfirmed: false, aborted: false, visibleActive: false, cleanup: 'CLEANED',
                cleanupAttempted: false, cleanupError: null, cleanupThrew: false, cancelIssued: false,
                current() { return !attempt.aborted && !rendererCleanupDepth.get(document) && isProductCurrent(productLease) === true &&
                    resolveProductLease(productLease) === association; },
                retain() { if (attempt.record && (attempt.native === 'UNKNOWN' || attempt.native === 'UNSETTLED' ||
                    attempt.cleanup !== 'CLEANED')) state.activeDanmaku.set(attempt.token, attempt.record); },
                clean() {
                if (attempt.cleanupAttempted) {
                    // A later native return/throw can create an obligation after
                    // an earlier reentrant visual cleanup already ran.
                    attempt.retain();
                        if (attempt.cleanupThrew) throw attempt.cleanupError;
                        return;
                    }
                    attempt.cleanupAttempted = true;
                    try {
                        state.activeDanmaku.delete(attempt.token);
                        overlayCore.releaseLaneReservation(state.laneStates, attempt.token);
                        attempt.node?.remove();
                        attempt.cleanup = attempt.node && (attempt.node.isConnected !== false ||
                            state.laneStates.some(lane => lane?.token === attempt.token)) ? 'INCOMPLETE' : 'CLEANED';
                    } catch (error) {
                        attempt.cleanup = 'INCOMPLETE'; attempt.cleanupThrew = true; attempt.cleanupError = error;
                        throw error;
                    } finally {
                        attempt.visibleActive = false; attempt.retain();
                        if (attempt.cleanup === 'CLEANED' && ['FINISHED', 'REJECTED'].includes(attempt.native) && attempt.observation)
                            confirmCleanup(attempt.observation);
                    }
                },
                settled(outcome) {
                    attempt.native = outcome;
                    if (attempt.cleanup === 'CLEANED') {
                        state.activeDanmaku.delete(attempt.token);
                        if (attempt.observation) confirmCleanup(attempt.observation);
                    }
                },
                abort() {
                    attempt.aborted = true;
                    let primary, threw = false;
                    try {
                        if (attempt.record?.animation && !attempt.cancelIssued) {
                            attempt.cancelIssued = true;
                            attempt.record.animation.cancel();
                        }
                    } catch (error) { primary = error; threw = true; }
                    try { attempt.clean(); } catch (error) { if (!threw) { primary = error; threw = true; } }
                    if (threw) throw primary;
                    return status();
                }
            };
            let used = false;
            function status() { return Object.freeze({ prepared: true, started: attempt.started,
                nativeReturned: attempt.nativeReturned, queueConfirmed: attempt.queueConfirmed,
                native: attempt.native, cleanup: attempt.cleanup, aborted: attempt.aborted,
                settledAndCleaned: ['FINISHED', 'REJECTED'].includes(attempt.native) && attempt.cleanup === 'CLEANED' }); }
            return Object.freeze({
                start() {
                    if (used || attempt.aborted) return false;
                    used = true;
                    if (!attempt.current()) { attempt.abort(); return false; }
                    try {
                        const result = renderDanmaku(message, generation, video, proof, settings, diagnosticLease, productLease, attempt);
                        if (result?.status !== 'rendered' || !attempt.current()) { attempt.abort(); return false; }
                        return true;
                    } catch (error) {
                        if (attempt.nativeAttempted && !attempt.nativeReturned) attempt.native = 'UNKNOWN';
                        else if (attempt.nativeReturned && !['FINISHED', 'REJECTED'].includes(attempt.native)) attempt.native = 'UNKNOWN';
                        try { attempt.abort(); } catch (_) { /* Original operation exception wins. */ }
                        throw error;
                    }
                },
                isCurrent: attempt.current, abort: attempt.abort,
                markQueueConfirmed() { attempt.queueConfirmed = true; }, status
            });
        }
        function issuedProof() {
            if (proofCount < Number.MAX_SAFE_INTEGER) proofCount++; else faults.add('PROOF_COUNTER_OVERFLOW');
        }
        function fault(identity, reason) {
            if (!observed) return;
            const first = !faults.has(reason);
            faults.add(reason);
            if (first && typeof observer?.onFault === 'function') {
                try { observer.onFault(identity, reason); } catch (_) { faults.add('FAULT_RECEIVER_FAILED'); }
            }
        }
        if (observed && (!observer || ['onCommit', 'onTerminal', 'onFault'].some(key => typeof observer[key] !== 'function'))) {
            fault(null, 'OBSERVER_INVALID');
        }
        function registerAttempt(scope, pendingOwner, attempt) {
            if (!observed || ![scope, pendingOwner, attempt].every(value => value !== null && typeof value === 'object') ||
                typeof recognizeAttempt !== 'function') { fault(null, 'IDENTITY_INVALID'); return null; }
            if (registeredAttempts.has(attempt)) { fault(null, 'IDENTITY_INVALID'); return null; }
            try {
                if (recognizeAttempt(scope, pendingOwner, attempt) !== true) { fault(null, 'IDENTITY_INVALID'); return null; }
            } catch (_) { fault(null, 'IDENTITY_INVALID'); return null; }
            if (!scopeOwned(scope)) { fault(null, 'IDENTITY_INVALID'); return null; }
            const lease = Object.freeze({});
            registeredAttempts.add(attempt);
            leases.set(lease, { scope, pendingOwner, attempt, used: false });
            return lease;
        }
        function observeToken(token, node) {
            if (!observed || !currentAttempt?.binding) return null;
            const identity = Object.freeze({ ...currentAttempt.binding, instance, token });
            if (records.size >= 40) { fault(identity, 'REGISTRY_EXHAUSTED'); return null; }
            const record = { identity, node, committed: false, notifying: false, delivered: false,
                settlement: null, cleaned: false, cancel: 'NONE' };
            records.set(token, record);
            currentAttempt.record = record;
            return record;
        }
        function terminal(record) {
            if (!record.committed || record.notifying || record.delivered || !record.settlement || !record.cleaned) return;
            // Earlier teardown is not permanent proof: check the actual resources
            // again at delivery, keeping old callbacks bound to their own token.
            try {
                if (!cleanupProven(record)) { record.cleaned = false; fault(record.identity, 'CLEANUP_UNPROVEN'); return; }
            } catch (_) { fault(record.identity, 'CLEANUP_UNPROVEN'); return; }
            record.delivered = true;
            records.delete(record.identity.token);
            if (typeof observer?.onTerminal !== 'function') { fault(record.identity, 'OBSERVER_INVALID'); return; }
            const proof = Object.freeze({}), receipt = { kind: 'RENDER_TERMINAL', state: 'PENDING',
                identity: record.identity, settlement: record.settlement, cleanup: record.cleaned, commitProof: record.commitProof };
            issuedProof(); lifecycleProofs.set(proof, receipt);
            const previousDelivery = proofDelivering; proofDelivering = true;
            if (previousDelivery) faults.add('PROOF_REENTRANT');
            try {
                const returned = observer.onTerminal(record.identity, record.settlement, record.cancel, proof);
                if (returned !== null && ['object', 'function'].includes(typeof returned)) { receipt.state = 'UNKNOWN'; fault(record.identity, 'PROOF_RECEIVER_ASYNC'); }
            }
            catch (_) { receipt.state = 'FAILED'; fault(record.identity, 'TERMINAL_RECEIVER_FAILED'); }
            finally {
                proofDelivering = previousDelivery;
                if (receipt.state === 'PENDING') receipt.state = !faults.size && record.cleaned && record.delivered
                    ? 'FINAL_DELIVERED' : 'UNKNOWN';
            }
        }
        function commitObservation(record) {
            record.committed = true;
            record.notifying = true;
            const proof = Object.freeze({}), receipt = { kind: 'RENDER_COMMIT', state: 'PENDING', identity: record.identity };
            record.commitProof = proof; issuedProof(); lifecycleProofs.set(proof, receipt);
            const previousDelivery = proofDelivering; proofDelivering = true;
            if (previousDelivery) faults.add('PROOF_REENTRANT');
            try {
                if (typeof observer?.onCommit !== 'function') fault(record.identity, 'OBSERVER_INVALID');
                else {
                    const returned = observer.onCommit(record.identity, proof);
                    if (returned !== null && ['object', 'function'].includes(typeof returned)) { receipt.state = 'UNKNOWN'; fault(record.identity, 'PROOF_RECEIVER_ASYNC'); }
                }
            } catch (_) { receipt.state = 'FAILED'; fault(record.identity, 'COMMIT_RECEIVER_FAILED'); }
            finally {
                record.notifying = false; proofDelivering = previousDelivery;
                if (receipt.state === 'PENDING') receipt.state = !faults.size && record.committed ? 'FINAL_DELIVERED' : 'UNKNOWN';
            }
            terminal(record);
        }
        function cleanupProven(record) {
            return !state.activeDanmaku.has(record.identity.token) &&
                !state.laneStates.some(lane => lane?.token === record.identity.token) && record.node.isConnected === false;
        }
        function confirmCleanup(record) {
            try {
                const retained = state.activeDanmaku.get(record.identity.token);
                const product = originalProductAttempt(record.identity.token, retained);
                // A visually cleaned Product attempt must retain its original
                // record until native settlement. Retention is not failed DOM
                // cleanup, and is not terminal proof either.
                if (product && entryOwned(retained) && product.observation === record &&
                    product.node === record.node && product.native === 'UNSETTLED' && !record.settlement &&
                    product.cleanup === 'CLEANED' && !product.cleanupThrew && record.node.isConnected === false &&
                    !state.laneStates.some(lane => lane?.token === record.identity.token)) {
                    record.cleaned = false;
                    return;
                }
                record.cleaned = cleanupProven(record);
                if (record.cleaned) terminal(record);
                else fault(record.identity, 'CLEANUP_UNPROVEN');
            } catch (_) { fault(record.identity, 'CLEANUP_UNPROVEN'); }
        }
        function cleanupToken(token, node, record) {
            if (rendererResources.get(node) !== instance) { fault(null, 'PRODUCT_OWNERSHIP_UNKNOWN'); return; }
            try {
                state.activeDanmaku.delete(token);
                overlayCore.releaseLaneReservation(state.laneStates, token);
                node.remove();
            } catch (error) { if (record) fault(record.identity, 'CLEANUP_FAILED'); throw error; }
            if (record) confirmCleanup(record);
        }
        function observeFinished(record, finished) {
            try {
                nativeThen.call(finished,
                    () => { record.settlement = 'FINISHED'; terminal(record); },
                    () => { record.settlement = 'REJECTED'; terminal(record); });
            } catch (_) { fault(record.identity, 'SETTLEMENT_UNOBSERVABLE'); }
        }
        function renderDanmaku(...args) {
            if (!observed) return renderDanmakuImpl(...args);
            if (proofDelivering) faults.add('PROOF_REENTRANT');
            const previous = currentAttempt;
            const lease = args[5];
            const registered = lease && leases.get(lease);
            let binding = null;
            if (!registered || registered.used) fault(null, 'IDENTITY_INVALID');
            else {
                registered.used = true;
                binding = Object.freeze({ scope: registered.scope, pendingOwner: registered.pendingOwner,
                    attempt: registered.attempt, instance, token: null });
            }
            const attempt = { binding, record: null };
            currentAttempt = attempt;
            try {
                const result = renderDanmakuImpl(...args);
                if (binding) {
                    const proof = Object.freeze({}), committed = attempt.record?.committed === true;
                    issuedProof();
                    lifecycleProofs.set(proof, { kind: 'RENDER_RESULT', state: !faults.size &&
                        ((!attempt.record && ['drop', 'defer'].includes(result?.status)) || committed) ? 'FINAL_DELIVERED' : 'UNKNOWN',
                        identity: binding, created: Boolean(attempt.record), status: result?.status });
                    resultProofs.set(binding.attempt, proof);
                }
                if (attempt.record && !attempt.record.committed) records.delete(attempt.record.identity.token);
                return result;
            } catch (error) {
                fault(attempt.record?.identity || binding, 'RENDER_FAILED');
                throw error;
            } finally { currentAttempt = previous; }
        }

        function cleanupOverlay() {
            return cleanupTransaction(() => {
            const originalRuntime = runtimeObserver ? state.phase3Runtime : null;
            if (runtimeDelivering) runtimeFault = true;
            if (proofDelivering) faults.add('PROOF_REENTRANT');
            try {
                state.rendererGeneration += 1;
                state.activeDanmaku.forEach(({ animation, node }, token) => {
                    const value = state.activeDanmaku.get(token);
                    if (!entryOwned(value)) { fault(null, 'PRODUCT_OWNERSHIP_UNKNOWN'); return; }
                    const product = originalProductAttempt(token, value);
                    if (product) { product.abort(); return; }
                    if (value.productAttempt || value[productRecordOwner]) {
                        fault(null, 'PRODUCT_OWNERSHIP_UNKNOWN'); return;
                    }
                    const record = records?.get(token);
                    try {
                        if (record) record.cancel = 'THREW';
                        animation?.cancel();
                        if (record) record.cancel = animation ? 'ISSUED_RETURNED' : 'NONE';
                        node?.remove();
                    } catch (error) {
                        fault(record?.identity || null, 'CLEANUP_FAILED');
                        throw error;
                    }
                });
                // Only proven legacy-only remainder may take the original full
                // clear. An unresolved original or unproven Product candidate
                // must survive; cancel/visual cleanup cannot settle its native work.
                const productRetained = [...state.activeDanmaku.values()].some(value =>
                    value.productAttempt || value[productRecordOwner]);
                if (!productRetained) state.activeDanmaku.clear();
                else for (const [token, value] of state.activeDanmaku)
                    if (!value.productAttempt && !value[productRecordOwner]) state.activeDanmaku.delete(token);
                state.phase3Runtime?.clear();
                state.phase3Runtime = null;
                state.phase3RuntimeVideo = null;
                disconnectSubtitleGeometryObservers();
                state.laneStates = [];
                state.overlayRoot?.remove();
                state.overlayRoot = null;
                state.overlaySurface = null;
                if (records) for (const record of records.values()) confirmCleanup(record);
                if (originalRuntime && runtimeObserver) {
                    const proof = Object.freeze({}), receipt = { kind: 'RUNTIME_DETACHED', state: 'PENDING',
                        runtime: originalRuntime, instance };
                    runtimeProofs.set(proof, receipt);
                    runtimeDelivering = true;
                    try {
                        const returned = runtimeObserver(proof);
                        receipt.state = runtimeFault || (returned !== null && ['object', 'function'].includes(typeof returned))
                            ? 'UNKNOWN' : 'FINAL_DELIVERED';
                    } catch (_) { receipt.state = 'FAILED'; fault(null, 'RUNTIME_RECEIVER_FAILED'); }
                    finally { runtimeDelivering = false; }
                }
            } catch (error) {
                fault(null, 'CLEANUP_FAILED');
                throw error;
            }
            });
        }

        function cleanupPresentation(productLease) {
            if (typeof withPresentationCleanup !== 'function') return Object.freeze({ status: 'NOT_APPLIED_UNKNOWN' });
            const association = typeof resolveProductLease === 'function' ? resolveProductLease(productLease) : null;
            if (!association || !scopeOwned(association.scope) ||
                (typeof dependencies.ownsRendererLease === 'function' &&
                    dependencies.ownsRendererLease(epoch, productLease, association) !== true))
                return Object.freeze({ status: 'NOT_APPLIED_UNKNOWN' });
            return withPresentationCleanup(productLease, () => cleanupTransaction(() => {
                state.rendererGeneration += 1;
                state.subtitleGeometryAdapter?.markDirty(geometryCore.DIRTY_SIGNALS.VIDEO_GEOMETRY);
                state.activeDanmaku.forEach(({ animation, node }, token) => {
                    const value = state.activeDanmaku.get(token), product = originalProductAttempt(token, value);
                    if (!entryOwned(value)) { fault(null, 'PRODUCT_OWNERSHIP_UNKNOWN'); return; }
                    if (product) { product.abort(); return; }
                    if (value.productAttempt || value[productRecordOwner]) { fault(null, 'PRODUCT_OWNERSHIP_UNKNOWN'); return; }
                    const record = records?.get(token);
                    if (record) record.cancel = 'THREW';
                    animation?.cancel();
                    if (record) record.cancel = animation ? 'ISSUED_RETURNED' : 'NONE';
                    node?.remove();
                });
                const retained = [...state.activeDanmaku.values()].some(value => value.productAttempt || value[productRecordOwner]);
                if (!retained) state.activeDanmaku.clear();
                else for (const [token, value] of state.activeDanmaku)
                    if (!value.productAttempt && !value[productRecordOwner]) state.activeDanmaku.delete(token);
                disconnectSubtitleGeometryObservers();
                state.laneStates = [];
                state.overlayRoot?.remove(); state.overlayRoot = null; state.overlaySurface = null;
                if (records) for (const record of records.values()) confirmCleanup(record);
                // Physical Pending removal belongs to the original Scope exit.
                // Keep the actual Runtime/adapter/issuer; this is not detach.
            }));
        }

        function attachOverlay(player, productLease) {
            if (rendererCleanupDepth.get(document)) return false;
            if (!player) return false;

            if (state.overlayRoot?.isConnected && state.overlayRoot.parentElement === player) return true;
            if (state.overlayRoot) {
                if (typeof withPresentationCleanup === 'function' && productLease) cleanupPresentation(productLease);
                else cleanupOverlay();
                return false;
            }
            state.overlayRoot = document.createElement('div');
            state.overlayRoot.id = 'liveflow-overlay-root';
            state.overlayRoot.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:20;overflow:hidden;contain:layout paint;';
            state.overlaySurface = document.createElement('div');
            state.overlaySurface.id = 'liveflow-danmaku-surface';
            state.overlaySurface.style.cssText = 'position:absolute;pointer-events:none;overflow:hidden;contain:layout paint;';
            state.overlaySurface.style.opacity = String((state.runtimeSettings.opacityPercent ?? 80) / 100);
            state.overlayRoot.appendChild(state.overlaySurface);
            player.appendChild(state.overlayRoot);
            ensureSubtitleGeometryObservers(player);
            state.subtitleGeometryAdapter?.markDirty(geometryCore.DIRTY_SIGNALS.VIDEO_GEOMETRY);
            logInfo('Overlay attached');
            return true;
        }

        function applyOverlaySurfaceRect(surfaceRect) {
            if (!state.overlayRoot?.isConnected || !state.overlaySurface?.isConnected || !surfaceRect ||
                ![surfaceRect.left, surfaceRect.top, surfaceRect.width, surfaceRect.height].every(Number.isFinite) ||
                surfaceRect.width <= 0 || surfaceRect.height <= 0) return false;
            if (state.activeDanmaku.size > 0 && ['left', 'top', 'width', 'height'].some(key =>
                state.overlaySurface.style[key] !== `${surfaceRect[key]}px`)) return false;
            state.overlaySurface.style.left = `${surfaceRect.left}px`;
            state.overlaySurface.style.top = `${surfaceRect.top}px`;
            state.overlaySurface.style.width = `${surfaceRect.width}px`;
            state.overlaySurface.style.height = `${surfaceRect.height}px`;
            return true;
        }

        function snapshotActiveGeometry(surfaceBounds) {
            const result = [];
            for (const record of state.activeDanmaku.values()) {
                if (record.productAttempt && !record.productAttempt.visibleActive) continue;
                const { node, trajectory, occlusionEpisodes, occlusionHistoryKnown } = record;
                if (!node?.isConnected || !trajectory) return null;
                const rect = node.getBoundingClientRect();
                if (![rect.left, rect.top, rect.width, rect.height, trajectory.velocity].every(Number.isFinite) ||
                    rect.width <= 0 || rect.height <= 0 || trajectory.velocity <= 0) return null;
                result.push({ x: rect.left, y: rect.top, width: rect.width, height: rect.height,
                    velocity: trajectory.velocity, anchorIndex: trajectory.anchorIndex,
                    exitX: surfaceBounds.left, surfaceRight: surfaceBounds.right,
                    semanticClass: trajectory.semanticClass,
                    occlusionEpisodes, occlusionHistoryKnown: occlusionHistoryKnown === true });
            }
            return result;
        }

        function readSubtitleGeometry() {
            const media = getCurrentMainMedia();
            if (!media || !geometryCore) {
                return Object.freeze({ state: 'UNKNOWN', exclusionRegions: Object.freeze([]), capabilityAvailable: false });
            }
            const videoRect = media.video.getBoundingClientRect();
            const selectors = '.ytp-caption-segment, .ytp-caption-window-container .captions-text';
            const candidates = Array.from(media.player.querySelectorAll(selectors)).map((element) => {
                const style = window.getComputedStyle(element);
                return {
                    visible: element.isConnected && style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || 1) > 0,
                    rect: element.getBoundingClientRect()
                };
            });
            return geometryCore.computeSubtitleGeometry({
                candidates,
                videoRect: { x: videoRect.left, y: videoRect.top, width: videoRect.width, height: videoRect.height },
                safetyMargin: PHASE3_UNTUNED_RUNTIME.subtitleMargin
            });
        }

        function isCaptionTrackEnabled(player) {
            return player?.querySelector?.('.ytp-subtitles-button[aria-pressed="true"]') !== null;
        }

        function createDanmakuNode(normalized, settingsSnapshot = state.runtimeSettings) {
            const node = own(document.createElement('div'));
            node.className = 'liveflow-danmaku';
            node.dataset.authorRole = normalized.authorRole;
            const fontScale = settingsSnapshot.fontSizeMode === 'manual' ? settingsSnapshot.fontScalePercent / 100 : 1;
            const fontSize = phase5Tuning.fontSize * fontScale;
            const lineHeight = phase5Tuning.lineHeight * fontScale;
            node.style.cssText = `position:absolute;left:0;top:0;visibility:hidden;white-space:nowrap;font:${fontSize}px/${lineHeight}px sans-serif;font-weight:600;will-change:transform;pointer-events:none;`;
            const special = normalized.messageType === 'superChat' || normalized.messageType === 'superSticker';
            if (special) {
                node.classList.add('liveflow-danmaku-special');
                node.dataset.messageType = normalized.messageType;
                const backgroundColor = normalized.colors.bodyBackgroundColor || normalized.colors.backgroundColor || normalized.colors.headerBackgroundColor;
                node.style.backgroundColor = overlayCore.withCssColorAlpha(backgroundColor, 0.8) || 'rgba(24, 24, 24, 0.8)';
                node.style.color = '#FFFFFF';
            }
            const specialHeader = special ? document.createElement('div') : null;
            const specialBody = special ? document.createElement('div') : null;
            if (specialHeader && specialBody) {
                specialHeader.className = 'liveflow-danmaku-special-header';
                specialBody.className = 'liveflow-danmaku-special-body';
                node.append(specialHeader, specialBody);
            }
            const headerTarget = specialHeader || node;
            const bodyTarget = specialBody || node;
            if (overlayCore.shouldRenderAvatar(normalized, settingsSnapshot)) {
                const avatar = document.createElement('img');
                avatar.className = 'liveflow-danmaku-avatar';
                avatar.alt = '';
                if(dependencies.devDenyImages){/* D_REMOTE_IMAGES_DISABLED */}else avatar.src=normalized.authorPhoto;
                avatar.width = 22;
                avatar.height = 22;
                headerTarget.appendChild(avatar);
            }
            if (special && normalized.authorName) {
                const author = document.createElement('span');
                author.className = 'liveflow-danmaku-author';
                author.textContent = normalized.authorName;
                headerTarget.appendChild(author);
            }
            if (special && normalized.purchaseAmountText) {
                const amount = document.createElement('span');
                amount.className = 'liveflow-danmaku-amount';
                amount.textContent = normalized.purchaseAmountText;
                if (normalized.colors.moneyChipBackgroundColor) amount.style.backgroundColor = normalized.colors.moneyChipBackgroundColor;
                headerTarget.appendChild(amount);
            }
            if (normalized.messageType === 'superSticker' && normalized.sticker?.url) {
                const sticker = document.createElement('img');
                sticker.className = 'liveflow-danmaku-sticker';
                if(dependencies.devDenyImages){/* D_REMOTE_IMAGES_DISABLED */}else sticker.src=normalized.sticker.url;
                sticker.alt = normalized.sticker.alt;
                sticker.width = 32;
                sticker.height = 32;
                bodyTarget.appendChild(sticker);
            }
            const content = document.createElement('span');
            content.className = 'liveflow-danmaku-message';
            for (const run of overlayCore.getRenderableMessageRuns(normalized, settingsSnapshot)) {
                if (run.type === 'text') content.appendChild(document.createTextNode(run.text));
                if (run.type === 'image') {
                    const image = document.createElement('img');
                    image.className = 'liveflow-danmaku-emoji';
                    if(dependencies.devDenyImages){/* D_REMOTE_IMAGES_DISABLED */}else image.src=run.url;
                    image.alt = run.alt;
                    image.width = 29;
                    image.height = 29;
                    content.appendChild(image);
                }
            }
            if (content.childNodes.length > 0) bodyTarget.appendChild(content);
            return node;
        }

        function applySpecialFit(node, surfaceWidth) {
            if (!node?.classList?.contains('liveflow-danmaku-special')) return { result: 'FIT' };
            const header = node.querySelector('.liveflow-danmaku-special-header');
            const body = node.querySelector('.liveflow-danmaku-special-body');
            const message = node.querySelector('.liveflow-danmaku-message');
            if (!header || !body || !message || !Number.isFinite(surfaceWidth) || surfaceWidth <= 0) return null;
            const maximumWidth = Math.min(surfaceWidth * phase5Tuning.specialMaximumWidthFraction, phase5Tuning.specialMaximumWidthPx);
            node.style.maxWidth = 'none';
            message.style.fontSize = '';
            const baseBodyFontSize = Number.parseFloat(window.getComputedStyle(message).fontSize);
            const fit = schedulerFoundations.computeSpecialSingleLineFit({
                headerNaturalWidth: header.scrollWidth,
                bodyNaturalWidth: body.scrollWidth,
                maximumWidth,
                baseBodyFontSize,
                minimumBodyFontSize: phase5Tuning.specialMinimumBodyFontSize
            });
            if (!fit || fit.result === 'UNREPRESENTABLE_SPECIAL') return fit;
            node.style.maxWidth = `${maximumWidth}px`;
            if (fit.result === 'SCALED') message.style.fontSize = `${fit.bodyFontSize}px`;
            return fit;
        }

        function getCandidateProof(entry, geometryState, densityPolicy) {
            const media = getCurrentMainMedia();
            if (!media || !overlayCore.isMainContentPlaybackEligible(media.player, media.video)) return { blockedReason: 'OTHER' };
            const normalized = overlayCore.normalizeDanmakuMessage(entry.payload.message);
            if (!normalized) return { blockedReason: 'CANDIDATE_GEOMETRY_INVALID' };
            entry.payload.settingsSnapshot = state.runtimeSettings;
            const playerRect = media.player.getBoundingClientRect();
            const videoRect = media.video.getBoundingClientRect();
            const surface = overlayCore.calculateVideoSurfaceRect(playerRect, videoRect);
            if (!surface) return { blockedReason: 'CANDIDATE_GEOMETRY_INVALID' };
            if (!attachOverlay(media.player) || !state.overlaySurface) return { blockedReason: 'CANDIDATE_GEOMETRY_INVALID' };
            if (!applyOverlaySurfaceRect(surface)) return { blockedReason: 'CANDIDATE_GEOMETRY_INVALID' };
            const surfaceBounds = state.overlaySurface.getBoundingClientRect();
            const probe = createDanmakuNode(normalized, entry.payload.settingsSnapshot);
            state.overlaySurface.appendChild(probe);
            const specialFit = applySpecialFit(probe, surface.width);
            if (specialFit?.result === 'UNREPRESENTABLE_SPECIAL') {
                probe.remove();
                return { unrepresentableSpecial: true };
            }
            if (!specialFit) {
                probe.remove();
                return { blockedReason: 'CANDIDATE_GEOMETRY_INVALID' };
            }
            const measured = probe.getBoundingClientRect();
            probe.remove();
            const metrics = overlayCore.createRenderedTextMetrics(normalized.text, measured.width);
            const width = metrics?.renderedWidth;
            const height = measured.height;
            if (![width, height].every(Number.isFinite) || width <= 0 || height <= 0) return { blockedReason: 'CANDIDATE_GEOMETRY_INVALID' };
            const laneCount = overlayCore.calculateLaneCount(surface.height, phase5Tuning.lineHeight, phase5Tuning.laneGap);
            const playbackRate = state.currentChatMode === 'replay' ? media.video.playbackRate : 1;
            const baseDuration = overlayCore.calculateCompensatedDanmakuDuration(surface.width, width);
            const factor = state.currentChatMode === 'replay' ? overlayCore.calculateReplayPlaybackRateFactor(playbackRate) : 1;
            const baseVelocity = overlayCore.calculateDanmakuSpeed({
                overlayWidth: surface.width,
                commentWidth: width,
                targetDurationMs: baseDuration && factor ? baseDuration * factor : null,
                minSpeed: phase5Tuning.minimumSpeed * playbackRate,
                maxSpeed: phase5Tuning.maximumSpeed * playbackRate
            });
            const velocity = window.LiveFlowPhase5Tuning.applyLengthAwareVelocity(baseVelocity, width, surface.width,
                phase5Tuning.lengthVelocity, phase5Tuning.maximumSpeed * playbackRate);
            if (!Number.isFinite(velocity)) return { blockedReason: 'CANDIDATE_GEOMETRY_INVALID' };
            const now = performance.now();
            const activeComments = snapshotActiveGeometry(surfaceBounds);
            if (!activeComments) return { blockedReason: 'CANDIDATE_GEOMETRY_INVALID' };
            const captionsEnabled = isCaptionTrackEnabled(media.player);
            const reservedBottomLaneStart = captionsEnabled ? Math.max(0, laneCount - 2) : laneCount;
            const lanePitch = phase5Tuning.lineHeight + phase5Tuning.laneGap;
            const hardExclusions = geometryState.exclusionRegions.slice();
            if (reservedBottomLaneStart < laneCount) hardExclusions.push({
                x: surfaceBounds.left,
                y: surfaceBounds.top + reservedBottomLaneStart * lanePitch,
                width: surfaceBounds.width,
                height: surfaceBounds.bottom - (surfaceBounds.top + reservedBottomLaneStart * lanePitch)
            });
            const special = normalized.messageType === 'superChat' || normalized.messageType === 'superSticker';
            const generated = geometryCore.generateDensityLaneCandidates({
                videoRect: { x: surfaceBounds.left, y: surfaceBounds.top, width: surfaceBounds.width, height: surfaceBounds.height },
                renderedWidth: width,
                renderedHeight: height,
                actualVelocity: velocity,
                footprint: entry.footprint,
                lineHeight: phase5Tuning.lineHeight,
                laneGap: phase5Tuning.laneGap,
                densityPolicy,
                laneBandFractions: phase5Tuning.laneBandFractions,
                interleavedAnchorStride: phase5Tuning.interleavedAnchorStride,
                exclusionRegions: hardExclusions,
                special
            });
            if (!generated) return { blockedReason: 'CANDIDATE_GEOMETRY_INVALID' };
            if (generated.candidates.length === 0) return { blockedReason: hardExclusions.length ? 'SUBTITLE_EXCLUSION' : 'NO_USABLE_LANE' };
            const decorate = (candidates) => candidates.map((candidate) => Object.freeze({ ...candidate, specialFit,
                rectangle: Object.freeze({ ...candidate.rectangle, snapshotAt: now / 1000, occlusionHistoryKnown: true }),
                snapshotAtMs: now, captionsEnabled, surfaceBounds: Object.freeze({ left: surfaceBounds.left, top: surfaceBounds.top,
                    width: surfaceBounds.width, height: surfaceBounds.height }),
                hardExclusions: Object.freeze(hardExclusions) }));
            const primaryCandidates = decorate(generated.baseCandidates);
            const secondaryCandidates = decorate(generated.interleavedCandidates);
            const expansionCandidates = decorate(generated.expansionCandidates);
            const ranked = window.LiveFlowPhase5Tuning.rankDensityRescuePlacements(
                primaryCandidates, secondaryCandidates, expansionCandidates, activeComments, entry.id, densityPolicy.density,
                false
            );
            const selection = window.LiveFlowOpportunityAwareDensity.select({ candidates: ranked, active: activeComments, density: densityPolicy.density, config: phase5Tuning });
            return { candidates: selection.candidates, activeComments };
        }

        function renderDanmakuImpl(message, scheduledGeneration = state.rendererGeneration, scheduledVideo = null, launchProof = null,
            settingsSnapshot = state.runtimeSettings, diagnosticLease = null, productLease = null, productAttempt = null) {
            if (rendererCleanupDepth.get(document)) return { status: 'drop' };
            if (!isEffectiveDisplayActive()) return { status: 'drop' };
            const media = getCurrentMainMedia();
            if (!media || !overlayCore?.isRendererTargetCurrent?.({
                scheduledGeneration,
                currentGeneration: state.rendererGeneration,
                scheduledVideo: scheduledVideo || media.video,
                currentVideo: media.video,
                currentPlayerOwnsVideo: true
            })) return { status: 'drop' };
            const { player, video } = media;
            if (!overlayCore.isMainContentPlaybackEligible(player, video)) return { status: 'drop' };
            if (!attachOverlay(player, productLease) || !state.overlayRoot || !state.overlaySurface) return { status: 'drop' };
            const normalized = overlayCore.normalizeDanmakuMessage(message);
            if (!normalized) return { status: 'drop' };

            const surfaceRect = overlayCore.calculateVideoSurfaceRect(player.getBoundingClientRect(), video.getBoundingClientRect());
            if (!surfaceRect) return { status: 'drop' };
            if (!applyOverlaySurfaceRect(surfaceRect)) return { status: 'drop' };

            const laneCount = overlayCore.calculateLaneCount(surfaceRect.height, phase5Tuning.lineHeight, phase5Tuning.laneGap);
            if (laneCount <= 0) return { status: 'drop' };
            const anchorCount = Math.max(1, laneCount * 2 - 1);
            if (state.laneStates.length !== anchorCount) {
                state.laneStates = Array.from({ length: anchorCount }, (_, index) => state.laneStates[index] || null);
            }

            const now = performance.now();
            if ([...state.activeDanmaku.values()].filter(record => !record.productAttempt || record.productAttempt.started).length >= overlayCore.DANMAKU_MAX_ACTIVE_COMMENTS) {
                const resumeAtMs = state.laneStates.reduce((earliest, lane) => {
                    if (!Number.isFinite(lane?.endTimeMs) || lane.endTimeMs <= now) return earliest;
                    return earliest === null || lane.endTimeMs < earliest ? lane.endTimeMs : earliest;
                }, null);
                return { status: resumeAtMs === null ? 'drop' : 'wait', resumeAtMs };
            }

            const node = createDanmakuNode(normalized, settingsSnapshot);
            if (productAttempt) {
                productAttempt.node = node; productAttempt.cleanup = 'INCOMPLETE';
                productAttempt.record = own({ productAttempt, animation: null, node, trajectory: null });
                Object.defineProperty(productAttempt.record, productRecordOwner, { value: Object.freeze({
                    instance, token: productAttempt.token, record: productAttempt.record, attempt: productAttempt
                }) });
                state.activeDanmaku.set(productAttempt.token, productAttempt.record);
            }
            const special = normalized.messageType === 'superChat' || normalized.messageType === 'superSticker';
            state.overlaySurface.appendChild(node);
            const specialFit = applySpecialFit(node, surfaceRect.width);
            if (!specialFit || specialFit.result === 'UNREPRESENTABLE_SPECIAL') {
                node.remove();
                return { status: 'drop' };
            }
            const renderedRect = node.getBoundingClientRect();
            const metrics = overlayCore.createRenderedTextMetrics(normalized.text, renderedRect.width);
            const commentWidth = metrics?.renderedWidth;
            const baseDurationMs = overlayCore.calculateCompensatedDanmakuDuration(surfaceRect.width, commentWidth);
            const playbackRate = state.currentChatMode === 'replay' ? video.playbackRate : 1;
            const replayFactor = state.currentChatMode === 'replay' ? overlayCore.calculateReplayPlaybackRateFactor(playbackRate) : 1;
            const targetDurationMs = baseDurationMs && replayFactor ? baseDurationMs * replayFactor : null;
            const baseSpeed = overlayCore.calculateDanmakuSpeed({
                overlayWidth: surfaceRect.width,
                commentWidth,
                targetDurationMs,
                minSpeed: phase5Tuning.minimumSpeed * playbackRate,
                maxSpeed: phase5Tuning.maximumSpeed * playbackRate
            });
            const speed = window.LiveFlowPhase5Tuning.applyLengthAwareVelocity(baseSpeed, commentWidth, surfaceRect.width,
                phase5Tuning.lengthVelocity, phase5Tuning.maximumSpeed * playbackRate);
            const commitAt = performance.now();
            const currentBounds = state.overlaySurface.getBoundingClientRect();
            const commitRectangle = { ...launchProof?.rectangle, snapshotAt: commitAt / 1000, occlusionHistoryKnown: true };
            const refreshedGeometry = state.subtitleGeometryAdapter?.refresh();
            const activeGeometry = snapshotActiveGeometry(currentBounds);
            const allowanceClass = window.LiveFlowSchedulerFoundations.getDensityVisualPolicy(launchProof?.density)?.collisionAllowanceClass;
            const allowance = phase5Tuning.collisionAllowances[allowanceClass];
            if (!launchProof?.rectangle || !launchProof.surfaceBounds || !allowance || !activeGeometry ||
                !Number.isFinite(launchProof.snapshotAtMs) || now < launchProof.snapshotAtMs ||
                isCaptionTrackEnabled(player) !== launchProof.captionsEnabled || refreshedGeometry?.geometry?.state === 'UNKNOWN' ||
                refreshedGeometry?.revision !== launchProof.geometryRevision ||
                ['left', 'top', 'width', 'height'].some(key => currentBounds[key] !== launchProof.surfaceBounds[key]) ||
                commentWidth !== launchProof.rectangle.width || renderedRect.height !== launchProof.rectangle.height ||
                speed !== launchProof.rectangle.velocity ||
                !window.LiveFlowSchedulerFoundations.isOutsideHardExclusions(
                    { ...launchProof.rectangle, ...launchProof.clearanceRectangle }, launchProof.hardExclusions) ||
                !(phase5Tuning.normalOverlapPolicy
                    ? window.LiveFlowNormalOverlapPolicy.prove(commitRectangle, activeGeometry, allowance, phase5Tuning.normalOverlapPolicy, ['DENSE', 'MAX_READABLE'].includes(launchProof.density))
                    : window.LiveFlowSchedulerFoundations.proveBoundedCollisionSafe(launchProof.rectangle, activeGeometry, allowance)).safe) {
                node.remove();
                return { status: 'drop' };
            }
            const laneSpan = 1;
            const anchorIndex = Number.isInteger(launchProof?.anchorIndex) && launchProof.anchorIndex >= 0 && launchProof.anchorIndex < anchorCount ? launchProof.anchorIndex : -1;
            if (anchorIndex < 0 || !Number.isFinite(launchProof?.lane)) {
                node.remove();
                return { status: 'drop' };
            }
            const motion = overlayCore.calculateDanmakuMotion({
                overlayWidth: surfaceRect.width,
                commentWidth,
                commentHeight: renderedRect.height,
                speed,
                startTimeMs: now
            });
            if (!motion || typeof node.animate !== 'function') {
                node.remove();
                return { status: 'drop' };
            }

            const token = productAttempt ? productAttempt.token : Symbol('danmaku');
            const observation = observeToken(token, node);
            if (productAttempt) productAttempt.observation = observation;
            const reservation = {
                token,
                startTimeMs: now,
                startX: motion.startX,
                commentWidth,
                commentHeight: renderedRect.height,
                speed,
                endTimeMs: now + motion.durationMs
            };
            if (!overlayCore.reserveLaneSpan(state.laneStates, anchorIndex, laneSpan, reservation)) {
                node.remove();
                return { status: 'drop' };
            }
            node.style.top = `${launchProof.lane * (phase5Tuning.lineHeight + phase5Tuning.laneGap)}px`;
            if (productAttempt) {
                if (!productAttempt.current()) return { status: 'drop' };
                productAttempt.started = true;
            }
            node.style.visibility = 'visible';
            if (productAttempt && !productAttempt.current()) return { status: 'drop' };
            if (productAttempt) productAttempt.nativeAttempted = true;
            dependencies.d4Diagnostics?.('ANIMATION','STARTED','ANIMATE_REQUESTED');
            const animation = node.animate([
                { transform: `translateX(${motion.startX}px)` },
                { transform: `translateX(${motion.endX}px)` }
            ], {
                duration: motion.durationMs,
                easing: 'linear',
                fill: 'forwards'
            });
            own(animation);
            if (productAttempt) {
                productAttempt.record.animation = animation;
                productAttempt.nativeReturned = animation !== null && typeof animation === 'object';
                productAttempt.native = productAttempt.nativeReturned ? 'UNSETTLED' : 'UNKNOWN';
                productAttempt.retain();
            }
            const episodes = phase5Tuning.normalOverlapPolicy
                ? window.LiveFlowNormalOverlapPolicy.recordEpisodes(commitRectangle, activeGeometry, commitAt / 1000) : null;
            if (episodes) {
                let index = 1;
                for (const record of state.activeDanmaku.values()) {
                    if (record.productAttempt && !record.productAttempt.visibleActive) continue;
                    const subject = activeGeometry[index - 1];
                    record.occlusionHistoryKnown = window.LiveFlowNormalOverlapPolicy.historyKnown(subject,
                        activeGeometry.filter(r => r !== subject));
                    record.occlusionEpisodes = episodes[index++];
                }
            }
            const activeRecord = {
                occlusionEpisodes: episodes?.[0], occlusionHistoryKnown: Boolean(episodes),
                animation,
                node,
                visualFootprint: Object.freeze({ width: commentWidth, height: renderedRect.height, anchorLane: launchProof.lane, logicalLaneSpan: 1 }),
                trajectory: Object.freeze({ startTimeMs: now, startX: currentBounds.right,
                    y: currentBounds.top + launchProof.lane * (phase5Tuning.lineHeight + phase5Tuning.laneGap),
                    width: commentWidth, height: renderedRect.height, velocity: speed, anchorIndex,
                    semanticClass: special ? 'SPECIAL' : 'NORMAL' })
            };
            if (productAttempt) {
                Object.assign(productAttempt.record, activeRecord); productAttempt.visibleActive = true;
            } else state.activeDanmaku.set(token, own(activeRecord));
            if (state.currentChatMode === 'replay') {
                state.replayDiagnosticDisplayed += 1;
                publishReplaySchedulerDiagnostic();
            }
            if (observation) commitObservation(observation);
            const finished = animation.finished;
            if (productAttempt) {
                const then = finished.then;
                const originalNative = then === nativeThen;
                const clean = () => productAttempt.clean();
                const next = originalNative ? Reflect.apply(then, finished, [
                    () => { productAttempt.settled('FINISHED'); clean(); },
                    () => { productAttempt.settled('REJECTED'); clean(); }
                ]) : Reflect.apply(then, finished, [clean]);
                if (!originalNative) productAttempt.native = 'UNKNOWN';
                next.catch(() => { if (!productAttempt.cleanupAttempted) clean(); });
            } else finished.then(() => {
                cleanupToken(token, node, observation);
            }).catch(() => {
                cleanupToken(token, node, observation);
            });
            if (observation) observeFinished(observation, finished);
            return { status: 'rendered' };
        }

        return Object.freeze({ devDocument:()=>document, devState:()=>inputState, cleanupOverlay, cleanupPresentation, attachOverlay, applyOverlaySurfaceRect,
            ownsEpoch: value => value === epoch,
            markSubtitleGeometryDirty: signal => state.subtitleGeometryAdapter?.markDirty(signal),
            snapshotActiveGeometry, readSubtitleGeometry, isCaptionTrackEnabled,
            createDanmakuNode, applySpecialFit, getCandidateProof, renderDanmaku, registerAttempt,
            prepareDanmaku,
            recognizeProof(proof) { const receipt = lifecycleProofs?.get(proof); return receipt ? Object.freeze({ ...receipt }) : null; },
            recognizeRuntimeProof(proof) { const receipt = runtimeProofs?.get(proof); return receipt ? Object.freeze({ ...receipt }) : null; },
            proofForAttempt: attempt => resultProofs?.get(attempt) || null,
            isProofDelivering: () => proofDelivering,
            proofCoverage: () => proofCount,
            observationStatus: () => Object.freeze({ state: !observed ? 'NOT_INSTALLED' : faults.size ? 'UNKNOWN' : 'OBSERVING',
                unresolved: records?.size || 0, faults: Object.freeze([...faults]) }) });
    }
    // Import-only, single-source Content processing; no startup occurs here.
    function createContentHandoff(dependencies) {
        const { state, overlayCore, phase5Tuning, performance, PHASE3_UNTUNED_RUNTIME,
            isEffectiveDisplayActive, getCurrentMainMedia, cleanupOverlay, ensurePhase3Runtime,
            ensureSubtitleGeometryObservers, ensurePlaybackContextObserver,
            observeLivePresentationBatch, publishReplaySchedulerDiagnostic,
            rememberReplayPendingOwner, pending, getPending, privateEntry } = dependencies;
        const MAX_MESSAGES = 500;
        // Dormant CommonJS composition only; the browser path never loads this module.
        const admissionFactory = privateEntry ? require('./bridge-admission.js').createBridgeAdmissionObserver : null;
        const registrations = privateEntry ? new WeakMap() : null;
        const faults = privateEntry ? new Set() : null;
        const dispositionProofs = privateEntry ? new WeakMap() : null;
        let dispositionProofCount = 0;
        let active = null, delivering = false, processing = false;
        function productInvalidated(lease) {
            return (typeof privateEntry?.isProductInvalidated === 'function' &&
                privateEntry.isProductInvalidated(lease) === true) ||
                (typeof privateEntry?.isProductCurrent === 'function' && privateEntry.isProductCurrent(lease) !== true);
        }
        function fault(reason) {
            if (faults) {
                faults.add(reason);
                try { privateEntry.onFault?.(reason); } catch (_) { faults.add('FAULT_RECEIVER_THROWN'); }
            }
        }
        function record(index, disposition, item = null) {
            if (active.outcomes[index]) { fault('DUPLICATE_DISPOSITION'); return; }
            active.outcomes[index] = { disposition, item };
            if (disposition === 'UNKNOWN') fault('INCOMPLETE_DISPOSITION');
        }
        function markScheduled(disposition) { active.scheduled.forEach(index => record(index, disposition)); }
        function observeAdmission(runtime, index, payload, options, productLease) {
            const occurrence = active.occurrences[index];
            let before, admission, returned;
            try {
                const guardedRuntime = runtime && typeof privateEntry?.isProductInvalidated === 'function'
                    ? Object.freeze({ get queue() { return runtime.queue; }, get status() { return runtime.status; },
                        enqueue(value, settings) { return productInvalidated(productLease) ? false : runtime.enqueue(value, settings); } })
                    : runtime;
                admission = admissionFactory({ runtime: guardedRuntime, pendingOwner: active.identity.pendingOwner });
                before = runtime ? runtime.queue.snapshot() : null;
            } catch (_) { fault('ADMISSION_OBSERVER_UNAVAILABLE'); }
            // A missing observer never changes an actual enqueue decision.
            try {
                if (productInvalidated(productLease)) return false;
                returned = admission ? admission.enqueue(occurrence, payload, options)
                    : runtime ? runtime.enqueue(payload, options) : false;
            } catch (error) { record(index, 'UNKNOWN'); throw error; }
            try {
                const receipt = admission?.receipt(occurrence);
                if (receipt?.status === 'VERIFIED_NO_ADMISSION') record(index, 'ADMISSION_REJECTED');
                else if (receipt?.status === 'ADMITTED' && before) {
                    const after = runtime.queue.snapshot();
                    const added = after.filter(item => !before.includes(item));
                    if (added.length === 1 && added[0].payload === payload &&
                        pending.samePendingOwner(added[0].pendingOwner, active.identity.pendingOwner) &&
                        after.length === before.length + 1 && before.every((item, i) => item === after[i])) {
                        record(index, 'ADMITTED', added[0]);
                    } else record(index, 'UNKNOWN');
                } else record(index, 'UNKNOWN');
            } catch (_) { if (!active.outcomes[index]) record(index, 'UNKNOWN'); fault('ADMISSION_METADATA_UNKNOWN'); }
            return returned;
        }
        function enqueue(runtime, payload, options, index, productLease) {
            if (productInvalidated(productLease)) return false;
            return active ? observeAdmission(runtime, active.visible[index], payload, options, productLease)
                : runtime.enqueue(payload, options);
        }
        function guard() {
            if (processing || delivering) { fault('REENTRANT_PROCESSING'); throw new Error('REENTRANT_PROCESSING'); }
        }
        function registerBatch(handle) {
            guard();
            if (!registrations) return false;
            if (!handle || typeof handle !== 'object' || registrations.has(handle)) { fault('INVALID_REGISTRATION'); return false; }
            let identity;
            try { identity = privateEntry?.recognizeBatch(handle); }
            catch (_) { fault('REGISTRATION_UNKNOWN'); return false; }
            if (!identity || !Object.isFrozen(identity) || typeof identity.document !== 'object' || !identity.document ||
                typeof identity.scope !== 'object' || !identity.scope ||
                typeof identity.targetId !== 'string' || !identity.targetId ||
                ![identity.lifecycle, identity.revision].every(value => Number.isSafeInteger(value) && value >= 0) ||
                !pending.clonePendingOwner(identity.pendingOwner) ||
                identity.pendingOwner.target !== identity.targetId || identity.pendingOwner.lifecycle !== identity.lifecycle ||
                identity.pendingOwner.revision !== identity.revision || !Array.isArray(identity.messages) ||
                !Object.isFrozen(identity.messages) || !Array.isArray(identity.occurrences) ||
                !Object.isFrozen(identity.occurrences) || identity.occurrences.length !== identity.messages.length ||
                new Set(identity.occurrences).size !== identity.occurrences.length) { fault('INVALID_REGISTRATION'); return false; }
            try {
                for (let i = 0; i < identity.occurrences.length; i++) {
                    const original = privateEntry.recognizeOccurrence(identity.occurrences[i]);
                    if (!original || original.message !== identity.messages[i] || original.origin.document !== identity.document ||
                        original.association.scope !== identity.scope || original.association.pendingOwner !== identity.pendingOwner) {
                        fault('INVALID_ORIGIN'); return false;
                    }
                }
            } catch (_) { fault('INVALID_ORIGIN'); return false; }
            registrations.set(handle, { identity, used: false });
            return true;
        }
        function processRegisteredBatch(handle, productLease) {
            if (typeof privateEntry?.withProductReceiver === 'function')
                return privateEntry.withProductReceiver(productLease, () => processRegisteredOriginal(handle, productLease));
            return processRegisteredOriginal(handle, productLease);
        }
        function processRegisteredOriginal(handle, productLease) {
            guard();
            const registration = handle && typeof handle === 'object' ? registrations?.get(handle) : null;
            if (!registration || registration.used) { fault('INVALID_OR_REUSED_BATCH'); return; }
            registration.used = true;
            try {
                if (privateEntry.claimBatch(registration.identity) !== true) { fault('INVALID_OR_REUSED_BATCH'); return; }
            } catch (_) { fault('REGISTRATION_UNKNOWN'); return; }
            let current = false;
            try { current = privateEntry.isCurrent(registration.identity) === true; } catch (_) { /* UNKNOWN */ }
            if (!current) { fault('STALE_BATCH'); return; }
            const identity = registration.identity, messages = identity.messages;
            const call = { identity, occurrences: identity.occurrences, proofs: [], completed: false,
                visited: [], outcomes: [], scheduled: [], visible: [] };
            processing = true; active = call;
            try { const result = processSuccess(messages, identity.pendingOwner, null, productLease); call.completed = true; return result; }
            catch (error) { fault('PROCESSING_THROWN'); throw error; }
            finally {
                active = null; processing = false; delivering = true;
                try {
                    messages.forEach((_, index) => {
                        const outcome = call.outcomes[index];
                        if (!outcome) fault('INTERRUPTED_BATCH');
                        // Unknown unvisited tail is coverage, never a fabricated occurrence event.
                        if (!call.visited[index]) return;
                        const event = Object.freeze({ occurrence: call.occurrences[index],
                            disposition: outcome?.disposition || 'UNKNOWN', item: outcome?.item || null });
                        const proof = Object.freeze({}), receipt = { kind: 'CONTENT', state: 'PENDING', identity, event };
                        if (dispositionProofCount < Number.MAX_SAFE_INTEGER) dispositionProofCount++; else fault('COUNTER_OVERFLOW');
                        dispositionProofs.set(proof, receipt); call.proofs.push(receipt);
                        try {
                            if (typeof privateEntry.onDisposition !== 'function') fault('MISSING_RECEIVER');
                            else {
                                const returned = privateEntry.onDisposition(identity, event, proof);
                                if (returned !== null && ['object', 'function'].includes(typeof returned)) { receipt.state = 'UNKNOWN'; fault('INCOMPLETE_DISPOSITION'); }
                            }
                        } catch (_) { receipt.state = 'FAILED'; fault('RECEIVER_THROWN'); }
                    });
                } finally {
                    delivering = false;
                    for (const receipt of call.proofs) if (receipt.state === 'PENDING') receipt.state =
                        call.completed && !faults.size ? 'FINAL_DELIVERED' : 'UNKNOWN';
                }
            }
        }
    function processSuccess(messages, sourceOwner, sourceScope, productLease) {
        if (productInvalidated(productLease)) return;
        const messageIds = new Set(state.currentMessages.map((message) => message.id).filter(Boolean));
        const newMessages = [];
        let exactIdDedupedCount = 0;
        messages.forEach((message, index) => {
            if (productInvalidated(productLease)) return;
            if (active) active.visited[index] = true;
            if (message.id && messageIds.has(message.id)) {
                if (active) record(index, 'EXACT_ID_DUPLICATE');
                exactIdDedupedCount += 1; return;
            }
            if (message.id) messageIds.add(message.id);
            if (productInvalidated(productLease)) return;
            state.currentMessages.push(message);
            newMessages.push(message);
            if (active) active.scheduled.push(index);
        });
        if (productInvalidated(productLease)) return;
        if (state.currentMessages.length > MAX_MESSAGES) {
            state.currentMessages.splice(0, state.currentMessages.length - MAX_MESSAGES);
        }
        const pendingOwner = active ? active.identity.pendingOwner : (getPending ? getPending() : pending).clonePendingOwner(sourceOwner);
        rememberReplayPendingOwner(pendingOwner, sourceScope);
        if (productInvalidated(productLease)) return;
        scheduleDanmakuBatch(newMessages, pendingOwner, productLease);
        if (productInvalidated(productLease)) return;
        if (state.currentChatMode === 'replay' && exactIdDedupedCount > 0) publishReplayBatchAccounting({ exactIdDedupedCount });
    }

    function currentSourceActivityBinding() {
        if (!state.currentPageKey || !['live', 'replay'].includes(state.currentChatMode) ||
            !Number.isSafeInteger(state.currentPageLifecycleGeneration) || state.currentPageLifecycleGeneration < 0) return null;
        return Object.freeze({
            target: state.currentPageKey,
            timeline: `${state.currentChatMode}:${state.currentPageRevision}`,
            generation: state.currentPageLifecycleGeneration
        });
    }

    function observeCurrentWindowSourceActivity(runtime, messages, media, productLease) {
        const binding = currentSourceActivityBinding();
        const playerTimeMsec = Number.isFinite(media?.video?.currentTime) ? media.video.currentTime * 1000 : null;
        if (!runtime || !binding || !Number.isFinite(playerTimeMsec) || !Array.isArray(messages)) return null;
        const windowEndMs = playerTimeMsec + 250;
        const windowStartMs = Math.max(0, windowEndMs - PHASE3_UNTUNED_RUNTIME.sourceActivityWindowMsec);
        const facts = messages.map((message) => Object.freeze({
            mediaTimeMs: state.currentChatMode === 'replay' && Number.isFinite(message?.replayOffsetMsec)
                ? message.replayOffsetMsec : playerTimeMsec,
            displayable: true,
            temporalClass: 'CURRENT_WINDOW'
        }));
        if (productInvalidated(productLease)) return null;
        return runtime.observeSourceActivity?.({ eventBinding: binding, mediaTimeMs: playerTimeMsec,
            windowStartMs, windowEndMs, facts }) || null;
    }

    function scheduleDanmakuBatch(messages, pendingOwner = null, productLease) {
        if (productInvalidated(productLease)) return;
        const inputCount = Array.isArray(messages) ? messages.length : 0;
        if (!isEffectiveDisplayActive()) {
            if (active) markScheduled('DISPLAY_SUPPRESSED');
            observeLivePresentationBatch({ input: inputCount, lifecycleSuppressed: inputCount, suppressedOther: inputCount });
            if (state.currentChatMode === 'replay') publishReplayBatchAccounting({
                inputCount, lifecycleDiscarded: inputCount, lifecycleDiscardedDisplayDisabled: inputCount
            });
            return;
        }
        const media = getCurrentMainMedia();
        if (productInvalidated(productLease)) return;
        if (!media || !overlayCore?.isMainContentPlaybackEligible?.(media.player, media.video)) {
            if (active) markScheduled('MEDIA_SUPPRESSED');
            state.phase3Runtime?.clear();
            observeLivePresentationBatch({ input: inputCount, lifecycleSuppressed: inputCount,
                suppressedPaused: media?.video?.paused === true ? inputCount : 0,
                suppressedOther: media?.video?.paused === true ? 0 : inputCount });
            if (state.currentChatMode === 'replay') {
                const reasonField = !media ? 'lifecycleDiscardedMediaMissing'
                    : media.player?.classList?.contains?.('ad-showing') === true ? 'lifecycleDiscardedAdShowing'
                        : media.player?.classList?.contains?.('ad-interrupting') === true ? 'lifecycleDiscardedAdInterrupting'
                            : media.video?.ended === true ? 'lifecycleDiscardedMediaEnded'
                                : !Number.isFinite(media.video?.readyState) || media.video.readyState < 2
                                    ? 'lifecycleDiscardedMediaNotReady' : media.video?.paused === true
                                        ? 'lifecycleDiscardedMediaPaused' : 'lifecycleDiscardedMediaMissing';
                publishReplayBatchAccounting({ inputCount, lifecycleDiscarded: inputCount, [reasonField]: inputCount });
            }
            return;
        }
        if (state.currentChatMode === 'live' && state.livePresentationResumeGateActive) {
            const proximity = overlayCore?.classifyLiveEdgeProximity?.({
                currentTime: media.video.currentTime,
                seekable: snapshotTimeRanges(media.video.seekable),
                buffered: snapshotTimeRanges(media.video.buffered)
            }) || 'UNKNOWN';
            const gate = overlayCore?.reduceLivePresentationResumeGate?.(true, 'BATCH', proximity) ||
                Object.freeze({ active: true, allowLaunch: false, reason: 'UNKNOWN' });
            state.livePresentationResumeGateActive = gate.active;
            if (!gate.allowLaunch) {
                if (active) markScheduled('LIVE_RESUME_SUPPRESSED');
                state.phase3Runtime?.clear();
                observeLivePresentationBatch({ input: inputCount, lifecycleSuppressed: inputCount,
                    suppressedBehindLive: gate.reason === 'BEHIND_LIVE' ? inputCount : 0,
                    suppressedUnknown: gate.reason === 'UNKNOWN' ? inputCount : 0 });
                return;
            }
        }
        if (productInvalidated(productLease)) return;
        if (state.phase3Runtime && state.phase3RuntimeVideo !== media.video) cleanupOverlay();
        if (productInvalidated(productLease)) return;
        const runtime = ensurePhase3Runtime();
        if (productInvalidated(productLease)) return;
        if (!runtime) {
            if (active) active.scheduled.forEach((index) => observeAdmission(null, index, null, null, productLease));
            observeLivePresentationBatch({ input: inputCount, enqueueRejected: inputCount });
            if (state.currentChatMode === 'replay') publishReplayBatchAccounting({ inputCount, enqueueRejected: inputCount });
            return;
        }
        ensureSubtitleGeometryObservers(media.player);
        if (productInvalidated(productLease)) return;
        ensurePlaybackContextObserver(media.player);
        if (productInvalidated(productLease)) return;
        const scheduledGeneration = state.rendererGeneration;
        const scheduledVideo = media.video;
        const launchSettingsSnapshot = state.runtimeSettings;
        const visibleMessages = Array.isArray(messages)
            ? messages.filter((message, index) => {
                const visible = overlayCore.isMessageVisibleForSettings(message, launchSettingsSnapshot);
                if (active) {
                    const original = active.scheduled[index];
                    if (visible) active.visible.push(original); else record(original, 'VISIBILITY_FILTERED');
                }
                return visible;
            })
            : [];
        if (productInvalidated(productLease)) return;
        observeCurrentWindowSourceActivity(runtime, visibleMessages, media, productLease);
        if (productInvalidated(productLease)) return;
        let enqueuedCount = 0;
        state.replayDiagnosticBatchInProgress = true;
        try { visibleMessages.forEach((message, index) => {
            if (productInvalidated(productLease)) return;
            if (enqueue(runtime, {
            message,
            ...(typeof privateEntry?.isProductCurrent === 'function' ? { productLease } : {}),
            pendingOwner,
            generation: scheduledGeneration,
            pageLifecycleGeneration: state.currentPageLifecycleGeneration,
            video: scheduledVideo,
            settingsSnapshot: launchSettingsSnapshot
        }, {
            id: message.id || `${scheduledGeneration}:${performance.now()}:${index}`,
            enqueuedAt: performance.now(),
            rendererType: message.messageType === 'superChat'
                ? 'liveChatPaidMessageRenderer'
                : message.messageType === 'superSticker' ? 'liveChatPaidStickerRenderer' : 'liveChatTextMessageRenderer',
            footprint: message.messageType === 'superChat' || message.messageType === 'superSticker'
                ? { width: 520, height: 68, kind: 'SPECIAL' }
                : { width: 720, height: phase5Tuning.lineHeight, kind: 'NORMAL' }
            }, index, productLease)) enqueuedCount += 1;
        }); } finally { state.replayDiagnosticBatchInProgress = false; }
        if (productInvalidated(productLease)) return;
        if (state.currentChatMode === 'replay') {
            publishReplayBatchAccounting({ inputCount, visibleCount: visibleMessages.length, enqueuedCount,
                visibilityFiltered: inputCount - visibleMessages.length, enqueueRejected: visibleMessages.length - enqueuedCount });
        }
        observeLivePresentationBatch({ input: inputCount, enqueued: enqueuedCount,
            visibilityFiltered: inputCount - visibleMessages.length,
            enqueueRejected: visibleMessages.length - enqueuedCount });
    }

    function snapshotTimeRanges(ranges) {
        if (!ranges || !Number.isInteger(ranges.length) || ranges.length < 0) return null;
        const snapshot = [];
        try {
            for (let index = 0; index < ranges.length; index += 1) {
                snapshot.push({ start: ranges.start(index), end: ranges.end(index) });
            }
        } catch {
            return null;
        }
        return snapshot;
    }

    function publishReplayBatchAccounting(fields) {
        for (const [key, value] of Object.entries(fields)) {
            if (Number.isInteger(value) && value >= 0) state.replayDiagnosticBatch[key] = (state.replayDiagnosticBatch[key] || 0) + value;
        }
        publishReplaySchedulerDiagnostic();
    }

        return Object.freeze({
            processLegacySuccess(messages, owner, scope, productLease) {
                guard();
                return typeof privateEntry?.withProductReceiver === 'function'
                    ? privateEntry.withProductReceiver(productLease, () => processSuccess(messages, owner, scope, productLease))
                    : processSuccess(messages, owner, scope, productLease);
            },
            recognizeProof(proof) { const receipt = dispositionProofs?.get(proof); return receipt ? Object.freeze({ ...receipt }) : null; },
            isProofDelivering: () => delivering || processing,
            proofCoverage: () => dispositionProofCount,
            scheduleDanmakuBatch(messages, owner, productLease) { guard(); return scheduleDanmakuBatch(messages, owner, productLease); },
            currentSourceActivityBinding, registerBatch, processRegisteredBatch,
            observationStatus: () => Object.freeze({ state: !faults ? 'DORMANT' : faults.size ? 'UNKNOWN' : 'OBSERVING',
                faults: Object.freeze(faults ? [...faults] : []), scopeClosure: 'NOT_IMPLEMENTED' })
        });
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = Object.freeze({ createRenderer, createContentHandoff, startContent });
        return;
    }

    function startContent(cutover = null) {
    let devLive=true; const devListeners=[],devObservers=[],devTimers=new Set(),devStorage=[];
    const devLife=cutover?.devLife;
    function devGuard(f){return function(...args){if(devLive)return f.apply(this,args);};}
    function devListen(target,type,fn,options){if(!target)return;const f=devLife?devGuard(fn):fn;target.addEventListener(type,f,options);if(devLife)devListeners.push(()=>target.removeEventListener(type,f,options));}
    function devTimeout(fn,ms){if(!devLife)return window.setTimeout(fn,ms);let id;id=window.setTimeout(devGuard(()=>{devTimers.delete(id);fn();}),ms);devTimers.add(id);return id;}
    function devClear(id){devTimers.delete(id);window.clearTimeout(id);}
    function devQueue(fn){window.queueMicrotask(devLife?devGuard(fn):fn);}
    function devObserver(Ctor){if(!devLife||!Ctor)return Ctor;return class{constructor(fn){const x=new Ctor(devGuard(fn));devObservers.push(x);return x;}};}
    const MutationObserver=devObserver(window.MutationObserver),ResizeObserver=devObserver(window.ResizeObserver);
    function devSubscribe(fn){const source=globalThis.chrome?.storage?.onChanged;if(!source)return;const f=devLife?devGuard(fn):fn;source.addListener(f);if(devLife)devStorage.push(()=>source.removeListener(f));}
    function devDispose(){if(!devLive)return true;devLive=false;for(const f of devListeners)f();for(const o of devObservers)o.disconnect();for(const t of devTimers)window.clearTimeout(t);devTimers.clear();for(const f of devStorage)f();clearNativeChatOpenAttempt();disconnectNativeChatObserver();disconnectSubtitleGeometryObservers();playbackContextObserver?.disconnect();cleanupManagementBar();return true;}

    const privateBridge = cutover ? cutover.createBridge() : null;
    const LOG_PREFIX = '[LiveFlow PoC]';
    const REQUEST_TYPE = 'LIVEFLOW_REQUEST_INITIAL_CHAT_CONTINUATION';
    const RESPONSE_TYPE = 'LIVEFLOW_INITIAL_CHAT_CONTINUATION';
    const READ_REQUEST_TYPE = 'LIVEFLOW_REQUEST_CHAT_READ_ONCE';
    const READ_RESPONSE_TYPE = 'LIVEFLOW_CHAT_READ_ONCE_RESULT';
    const STOP_READ_LOOP_TYPE = 'LIVEFLOW_STOP_CHAT_READ_LOOP';
    const RESUME_READ_LOOP_TYPE = 'LIVEFLOW_RESUME_CHAT_READ_AFTER_VISIBILITY';
    const NAVIGATION_INVALIDATED_TYPE = 'LIVEFLOW_PAGE_LIFECYCLE_INVALIDATED';
    const LIFECYCLE_DIAGNOSTIC_TYPE = 'LIVEFLOW_READ_LIFECYCLE_DIAGNOSTIC';
    const REPLAY_AD_ENTER_TYPE = 'LIVEFLOW_REPLAY_AD_ENTER';
    const REPLAY_AD_EXIT_TYPE = 'LIVEFLOW_REPLAY_AD_EXIT';
    const REPLAY_PIPELINE_DIAGNOSTIC_TYPE = 'LIVEFLOW_REPLAY_PIPELINE_DIAGNOSTIC';
    const PENDING_ONLY_CLEAR_TYPE = 'LIVEFLOW_PENDING_ONLY_CLEAR';
    const PENDING_ONLY_CLEAR_ACK_TYPE = 'LIVEFLOW_PENDING_ONLY_CLEAR_ACK';
    const MAX_MESSAGES = 500;
    const MANAGEMENT_BAR_ID = 'liveflow-management-bar';
    const MANAGEMENT_STYLE_ID = 'liveflow-management-bar-style';
    const UI_FALLBACK_MESSAGES = Object.freeze({
        managementBarLabel: 'LiveFlow controls',
        liveFlowOn: 'LiveFlow ON',
        liveFlowOff: 'LiveFlow OFF'
    });
    // Structural integration placeholders only; Phase 5 owns production tuning.
    const PHASE3_UNTUNED_RUNTIME = Object.freeze({
        geometryEpsilon: 1,
        subtitleMargin: 8,
        scanDepth: 5,
        cohortMaximumItems: 5,
        maximumRescueFraction: 0.75,
        attackThresholds: Object.freeze([0.5, 0.75, 0.9]),
        releaseThresholds: Object.freeze([0.2, 0.35, 0.5]),
        minimumAttackResidence: 2,
        releaseDwell: 4,
        sourceActivityWindowMsec: 10000,
        sourceActivityBandThresholdsPerSecond: Object.freeze([1, 2, 4]),
        sourceActivityPromotionResidence: 2,
        sourceActivityReleaseDwell: 2,
    });
    let displayLinkSettings = Object.freeze({
        autoEnableLiveFlowWhenNativeChatClosed: true,
        autoOpenNativeChatWhenLiveFlowDisabled: true
    });
    let runtimeSettings = Object.freeze({});
    let persistentSettingsReady = false;
    const PLAYER_SELECTORS = Object.freeze({
        watchRoot: 'ytd-watch-flexy',
        nativeChat: 'ytd-live-chat-frame#chat, ytd-live-chat-frame',
        nativeChatContainer: '#chat-container, #secondary-inner',
        nativeChatOpenButtons: Object.freeze([
            'ytd-live-chat-frame#chat #show-hide-button button',
            'ytd-live-chat-frame#chat #show-hide-button tp-yt-paper-button',
            '#chat-container #show-hide-button button',
            '#chat-container #show-hide-button tp-yt-paper-button'
        ]),
        belowPlayer: '#below',
        player: '#movie_player, .html5-video-player',
        video: 'video.html5-main-video, video',
        miniPlayerAncestor: 'ytd-miniplayer, #miniplayer'
    });
    const overlayCore = window.LiveFlowOverlayCore;
    const schedulerRuntimeCore = window.LiveFlowSchedulerRuntime;
    const schedulerFoundations = window.LiveFlowSchedulerFoundations;
    const geometryCore = window.LiveFlowGeometryAdapter;
    const phase5Tuning = window.LiveFlowPhase5Tuning?.CURRENT;
    let overlayRoot = null;
    let overlaySurface = null;
    let laneStates = [];
    const activeDanmaku = new Map();
    let phase3Runtime = null;
    let phase3RuntimeVideo = null;
    let subtitleGeometryAuthority = null;
    let subtitleGeometryAdapter = null;
    let subtitleMutationObserver = null;
    let subtitleResizeObserver = null;
    let subtitleObservedPlayer = null;
    let playbackContextObserver = null;
    let playbackContextObservedPlayer = null;
    let playbackContextWasAd = false;
    let internalApiContext = null;
    let chatAvailable = false;
    let currentPageRevision = 0;
    let readRequestedRevision = -1;
    let currentMessages = [];
    let currentPageKey = '';
    let rendererGeneration = 0;
    let acceptingReadResults = false;
    let minimumAcceptedPageRevision = 0;
    let geometryChangeQueued = false;
    let pageGeneration = 0;
    let currentPageLifecycleGeneration = -1;
    let currentChatMode = 'unknown';
    let livePresentationResumeGateActive = false;
    let livePresentationAccounting = createLivePresentationAccounting();
    let replaySchedulerDiagnostic = createReplaySchedulerDiagnostic();
    let replayDiagnosticEpoch = null;
    let replayDiagnosticLifecycle = 0;
    let replayDiagnosticSequence = 0;
    let replayDiagnosticBatch = {};
    let replayDiagnosticDisplayed = 0;
    let replayDiagnosticAwaiting = null;
    let replayDiagnosticIncomplete = false;
    let replayDiagnosticBatchInProgress = false;
    const replayContentPendingOwners = new Map();
    const replayContentClearOperations = new Map();
    let replayPendingClearApplying = null;

    function rememberReplayPendingOwner(binding, scope) {
        if (!binding || binding.lifecycle !== currentPageLifecycleGeneration || binding.revision !== currentPageRevision) return;
        const key = binding.document + ':' + binding.stream;
        const existing = replayContentPendingOwners.get(key);
        if (existing) {
            if (!window.LiveFlowPendingSelection.samePendingOwner(existing.owner, binding)) replayDiagnosticIncomplete = true;
            return;
        }
        if (replayContentPendingOwners.size >= 64) { replayDiagnosticIncomplete = true; return; }
        replayContentPendingOwners.set(key, { owner: binding, video: getCurrentMainMedia()?.video,
            epoch: scope?.epoch, lifecycle: scope?.lifecycle });
    }

    function handlePendingOnlyClear(event) {
        if (event.source !== window || event.origin !== window.location.origin) return;
        const data = event.data;
        if (data?.source !== 'liveflow-page-state' || data.type !== PENDING_ONLY_CLEAR_TYPE) return;
        const owner = window.LiveFlowPendingSelection.clonePendingOwner(data.owner);
        if (!owner || data.document !== owner.document || data.reason !== 'FAIL_CLOSED' ||
            !Number.isSafeInteger(data.operationId) || data.operationId < 1 ||
            !Number.isSafeInteger(data.epoch) || data.epoch < 0 || data.lifecycle !== owner.lifecycle) return;
        const key = data.document + ':' + data.operationId;
        const previous = replayContentClearOperations.get(key);
        let result;
        if (previous) {
            result = window.LiveFlowPendingSelection.samePendingOwner(previous.owner, owner) &&
                previous.reason === data.reason && previous.epoch === data.epoch && previous.lifecycle === data.lifecycle
                ? { ...previous, status: 'DUPLICATE', originalStatus: previous.status }
                : { operationId: data.operationId, owner, reason: data.reason,
                    epoch: data.epoch, lifecycle: data.lifecycle, status: 'FAILED', count: 0 };
        } else {
            const known = replayContentPendingOwners.get(owner.document + ':' + owner.stream);
            result = { operationId: data.operationId, owner, reason: data.reason,
                epoch: data.epoch, lifecycle: data.lifecycle, status: 'NOT_APPLIED_UNKNOWN', count: 0 };
            if (replayContentClearOperations.size >= 64) {
                replayDiagnosticIncomplete = true; result.status = 'FAILED';
            } else {
                const media = getCurrentMainMedia();
                if (known && window.LiveFlowPendingSelection.samePendingOwner(known.owner, owner) &&
                    owner.lifecycle === currentPageLifecycleGeneration && owner.revision === currentPageRevision &&
                    known.video === media?.video && (!phase3Runtime || phase3RuntimeVideo === media?.video)) {
                    const applying = { owner, epoch: known.epoch, lifecycle: known.lifecycle, count: 0, fault: false };
                    const batching = replayDiagnosticBatchInProgress;
                    replayDiagnosticBatchInProgress = true;
                    replayPendingClearApplying = applying;
                    try {
                        const removed = phase3Runtime?.removePendingOwner(owner) || { status: 'STALE_OR_NOT_FOUND', count: 0 };
                        result.status = removed.status; result.count = removed.count;
                        if (applying.count !== removed.count || applying.fault || known.epoch !== data.epoch ||
                            known.lifecycle !== data.lifecycle) { result.status = 'FAILED'; replayDiagnosticIncomplete = true; }
                    } catch { result.status = 'FAILED'; replayDiagnosticIncomplete = true; }
                    finally { replayPendingClearApplying = null; replayDiagnosticBatchInProgress = batching; }
                }
                replayContentClearOperations.set(key, Object.freeze(result));
            }
            publishReplaySchedulerDiagnostic();
        }
        window.postMessage({ source: 'liveflow-content-script', type: PENDING_ONLY_CLEAR_ACK_TYPE,
            ...result, document: owner.document }, window.location.origin);
    }

    function publishReplayScopeSnapshot(terminal = false) {
        if (cutover) return;
        if (replayDiagnosticEpoch === null) return;
        window.postMessage({ source: 'liveflow-content-script', type: REPLAY_PIPELINE_DIAGNOSTIC_TYPE,
            pageLifecycleGeneration: replayDiagnosticLifecycle, diagnosticScopeEpoch: replayDiagnosticEpoch,
            diagnosticSequence: ++replayDiagnosticSequence, diagnosticTerminal: terminal,
            diagnosticIncomplete: replayDiagnosticIncomplete, batch: { ...replayDiagnosticBatch },
            pendingClearResults: [...replayContentClearOperations.values()].filter(r =>
                r.epoch === replayDiagnosticEpoch && r.lifecycle === replayDiagnosticLifecycle),
            displayedCount: replayDiagnosticDisplayed, scheduler: { ...replaySchedulerDiagnostic } }, window.location.origin);
    }

    function resetReplayDiagnosticCounters() {
        replayDiagnosticSequence = 0;
        replayDiagnosticBatch = {};
        replayDiagnosticDisplayed = 0;
        replaySchedulerDiagnostic = createReplaySchedulerDiagnostic();
        resetReplayLaunchGapDiagnostic();
    }

    function closeReplayDiagnosticScope() {
        if (replayDiagnosticEpoch === null) {
            // A second transition before binding cannot be represented as a complete scope.
            replayDiagnosticIncomplete = true;
            return;
        }
        publishReplayScopeSnapshot(true);
        replayDiagnosticAwaiting = replayDiagnosticEpoch;
        replayDiagnosticEpoch = null;
        resetReplayDiagnosticCounters();
    }

    function handleReplayDiagnosticScopeOpen(event) {
        if (event.source !== window || event.origin !== window.location.origin) return;
        const data = event.data;
        if (data?.source !== 'liveflow-page-state' || data.type !== 'LIVEFLOW_REPLAY_DIAGNOSTIC_SCOPE_OPEN' ||
            !Number.isSafeInteger(data.diagnosticScopeEpoch) || data.diagnosticScopeEpoch < 0 ||
            data.pageLifecycleGeneration !== currentPageLifecycleGeneration) return;
        if (replayDiagnosticEpoch === data.diagnosticScopeEpoch ||
            (replayDiagnosticAwaiting !== null && data.diagnosticScopeEpoch <= replayDiagnosticAwaiting) ||
            (replayDiagnosticEpoch !== null && data.diagnosticScopeEpoch < replayDiagnosticEpoch)) return;
        const initialBinding = replayDiagnosticEpoch === null && replayDiagnosticAwaiting === null && data.previousEpoch === null;
        const expectedHandoff = replayDiagnosticEpoch === null && replayDiagnosticAwaiting !== null &&
            data.previousEpoch === replayDiagnosticAwaiting;
        if (!initialBinding && !expectedHandoff) {
            // Never clear runtime here: a missed close only invalidates diagnostics.
            replayDiagnosticIncomplete = true;
            resetReplayDiagnosticCounters();
        }
        replayDiagnosticEpoch = data.diagnosticScopeEpoch;
        replayDiagnosticLifecycle = data.pageLifecycleGeneration;
        replayDiagnosticAwaiting = null;
        publishReplayScopeSnapshot();
    }

    let userEnabled = true;
    let nativeChatVisible = true;
    let nativeChatKnown = false;
    let nativeChatObserver = null;

    function createReplaySchedulerDiagnostic() {
        return {
            pendingCurrent: 0,
            schedulerLifecycleDiscarded: 0,
            schedulerStructuralDiscarded: 0,
            opportunitiesArmed: 0,
            opportunitiesEvaluated: 0,
            stalePruned: 0,
            staleAfterCollision: 0,
            staleAfterPacing: 0,
            staleAfterSelectionMiss: 0,
            staleAlreadyOnEnqueue: 0,
            staleOther: 0,
            capacityDropped: 0,
            emergencyPendingDropped: 0,
            sourceActivityBand: 'LOW',
            densityProvenance: 'NONE',
            selectionNone: 0,
            selectionNoneNoPending: 0,
            selectionNoneCollisionBlocked: 0,
            selectionNoneNoEligible: 0,
            collisionBlocked: 0,
            collisionActiveDanmaku: 0,
            collisionSubtitle: 0,
            collisionCandidateGeometry: 0,
            collisionNoUsableLane: 0,
            collisionOther: 0,
            geometryUnknown: 0,
            generationInvalidated: 0,
            geometryInvalidated: 0,
            launchCommitted: 0,
            launchAttempted: 0,
            launchRejected: 0,
            launchGapClass: 'NONE',
            launchGapCause: 'UNKNOWN',
            launchGapDuePending: false,
            launchGapEligibleCandidate: false,
            launchGapActiveDanmaku: false,
            launchGapCollisionBlocked: false,
            launchGapSchedulerState: 'IDLE',
            launchGapDensityLevel: 'NORMAL',
            schedulerState: 'IDLE'
        };
    }

    function createLivePresentationAccounting() {
        return {
            input: 0,
            enqueued: 0,
            visibilityFiltered: 0,
            enqueueRejected: 0,
            lifecycleSuppressed: 0,
            suppressedPaused: 0,
            suppressedBehindLive: 0,
            suppressedUnknown: 0,
            suppressedOther: 0
        };
    }

    function observeLivePresentationBatch(fields = {}) {
        if (currentChatMode !== 'live') return;
        for (const key of Object.keys(livePresentationAccounting)) {
            const value = fields[key];
            if (Number.isInteger(value) && value >= 0) livePresentationAccounting[key] += value;
        }
    }

    function livePresentationAccountingStatus() {
        const ledger = overlayCore?.computeLivePresentationAccounting?.(livePresentationAccounting) ||
            Object.freeze({ accounted: 0, lostUnaccounted: livePresentationAccounting.input, valid: false });
        return Object.freeze({ ...livePresentationAccounting, ...ledger });
    }

    if (!cutover) window.LiveFlowLivePresentationDiagnostic = Object.freeze({ status: livePresentationAccountingStatus });

    let replayLastLaunchAt = null;
    let replayGapCollisionBlocked = false;
    let replayGapSelectionNone = false;
    let replayGapGeometryBlocked = false;
    let replayGapStaleOnly = false;
    let replayGapHadNoDuePeriod = false;

    function resetReplayLaunchGapDiagnostic() {
        replayLastLaunchAt = null;
        replayGapCollisionBlocked = false;
        replayGapSelectionNone = false;
        replayGapGeometryBlocked = false;
        replayGapStaleOnly = false;
        replayGapHadNoDuePeriod = false;
    }

    function classifyReplayLaunchGap(elapsed) {
        return schedulerRuntimeCore?.classifyLaunchGapClass?.(elapsed) || 'NONE';
    }

    function updateReplayLaunchGap(status, completed = false) {
        if (replayLastLaunchAt === null) return;
        replaySchedulerDiagnostic.launchGapClass = classifyReplayLaunchGap(performance.now() - replayLastLaunchAt);
        replaySchedulerDiagnostic.launchGapDuePending = (status?.pendingCount || 0) > 0;
        replaySchedulerDiagnostic.launchGapEligibleCandidate = completed === true;
        replaySchedulerDiagnostic.launchGapActiveDanmaku = activeDanmaku.size > 0;
        replaySchedulerDiagnostic.launchGapCollisionBlocked = replayGapCollisionBlocked;
        replaySchedulerDiagnostic.launchGapSchedulerState = ['IDLE', 'ARMED', 'EVALUATING'].includes(status?.state) ? status.state : 'IDLE';
        replaySchedulerDiagnostic.launchGapDensityLevel = ['NORMAL', 'COMPACT', 'DENSE', 'MAX_READABLE'].includes(status?.density) ? status.density : 'NORMAL';
        replaySchedulerDiagnostic.launchGapCause = schedulerRuntimeCore?.classifyLaunchGapCause?.({
            pendingCount: replayGapHadNoDuePeriod ? 0 : status?.pendingCount || 0,
            geometryBlocked: replayGapGeometryBlocked,
            collisionBlocked: replayGapCollisionBlocked,
            selectionNone: replayGapSelectionNone,
            staleOnly: replayGapStaleOnly
        }) || 'UNKNOWN';
    }

    function publishReplaySchedulerDiagnostic(stableEvaluationBoundary = false) {
        if (cutover) return;
        if (currentChatMode !== 'replay' || replayDiagnosticBatchInProgress) return;
        const status = phase3Runtime?.status?.();
        // Counters still update at every original event. Publish only a coherent event/batch boundary.
        if (status?.state === 'EVALUATING' && !stableEvaluationBoundary) return;
        if (Number.isInteger(status?.pendingCount)) replaySchedulerDiagnostic.pendingCurrent = status.pendingCount;
        publishReplayScopeSnapshot();
    }

    function observeReplayScheduler(event) {
        if (!event || typeof event.type !== 'string') return;
        if (event.type === 'ARMED') replaySchedulerDiagnostic.opportunitiesArmed += 1;
        if (event.type === 'EVALUATING') replaySchedulerDiagnostic.opportunitiesEvaluated += 1;
        if (event.type === 'STALE_PRUNED') {
            replaySchedulerDiagnostic.stalePruned += Number.isInteger(event.count) ? event.count : 0;
            replaySchedulerDiagnostic.staleAfterCollision += event.staleReasons?.collisionBlocked || 0;
            replaySchedulerDiagnostic.staleAfterPacing += event.staleReasons?.pacingWait || 0;
            replaySchedulerDiagnostic.staleAfterSelectionMiss += event.staleReasons?.selectionMiss || 0;
            replaySchedulerDiagnostic.staleAlreadyOnEnqueue += event.staleReasons?.alreadyStaleOnEnqueue || 0;
            replaySchedulerDiagnostic.staleOther += event.staleReasons?.other || 0;
            replayGapStaleOnly = true;
        }
        if (event.type === 'CAPACITY_DROPPED') {
            replaySchedulerDiagnostic.capacityDropped += Number.isInteger(event.count) ? event.count : 0;
        }
        if (event.type === 'STRUCTURAL_DROPPED') {
            replaySchedulerDiagnostic.schedulerStructuralDiscarded += Number.isInteger(event.count) ? event.count : 0;
        }
        if (event.type === 'EMERGENCY_PENDING_DROPPED') {
            replaySchedulerDiagnostic.emergencyPendingDropped += Number.isInteger(event.count) ? event.count : 0;
        }
        if (event.type === 'PENDING_CLEARED' && event.reason === 'LIFECYCLE_SUPPRESSED') {
            replaySchedulerDiagnostic.schedulerLifecycleDiscarded += Number.isInteger(event.count) ? event.count : 0;
        }
        if (event.type === 'PENDING_OWNER_REMOVED') {
            const applying = replayPendingClearApplying;
            if (applying && window.LiveFlowPendingSelection.samePendingOwner(applying.owner, event.pendingOwner) &&
                Number.isSafeInteger(event.count) && event.count > 0) {
                applying.count += event.count;
                if (applying.epoch === replayDiagnosticEpoch && applying.lifecycle === replayDiagnosticLifecycle) {
                    replaySchedulerDiagnostic.schedulerLifecycleDiscarded += event.count;
                } else { applying.fault = true; replayDiagnosticIncomplete = true; }
            } else replayDiagnosticIncomplete = true;
        }
        if (event.type === 'SELECTION_NONE') {
            replaySchedulerDiagnostic.selectionNone += 1;
            if ((event.pendingCount || 0) === 0) replaySchedulerDiagnostic.selectionNoneNoPending += 1;
            else if (replayGapCollisionBlocked) replaySchedulerDiagnostic.selectionNoneCollisionBlocked += 1;
            else replaySchedulerDiagnostic.selectionNoneNoEligible += 1;
            replayGapSelectionNone = true;
        }
        if (event.type === 'COLLISION_BLOCKED') {
            replaySchedulerDiagnostic.collisionBlocked += 1;
            replayGapCollisionBlocked = true;
        }
        if (event.type === 'COLLISION_ACTIVE_DANMAKU') replaySchedulerDiagnostic.collisionActiveDanmaku += 1;
        if (event.type === 'COLLISION_SUBTITLE') replaySchedulerDiagnostic.collisionSubtitle += 1;
        if (event.type === 'COLLISION_CANDIDATE_GEOMETRY') replaySchedulerDiagnostic.collisionCandidateGeometry += 1;
        if (event.type === 'COLLISION_NO_USABLE_LANE') replaySchedulerDiagnostic.collisionNoUsableLane += 1;
        if (event.type === 'COLLISION_OTHER') replaySchedulerDiagnostic.collisionOther += 1;
        if (event.type === 'GEOMETRY_UNKNOWN') { replaySchedulerDiagnostic.geometryUnknown += 1; replayGapGeometryBlocked = true; }
        if (event.type === 'GENERATION_INVALIDATED') replaySchedulerDiagnostic.generationInvalidated += 1;
        if (event.type === 'GEOMETRY_INVALIDATED') replaySchedulerDiagnostic.geometryInvalidated += 1;
        if (event.type === 'LAUNCH_COMMITTED') replaySchedulerDiagnostic.launchCommitted += 1;
        if (event.type === 'LAUNCH_ATTEMPTED') replaySchedulerDiagnostic.launchAttempted += 1;
        if (event.type === 'LAUNCH_REJECTED') replaySchedulerDiagnostic.launchRejected += 1;
        const status = phase3Runtime?.status?.();
        updateReplayLaunchGap(status, event.type === 'LAUNCH_COMMITTED');
        if (event.type === 'LAUNCH_COMMITTED') {
            replayGapHadNoDuePeriod = (status?.pendingCount || 0) === 0;
            replayLastLaunchAt = performance.now();
            replayGapCollisionBlocked = false;
            replayGapSelectionNone = false;
            replayGapGeometryBlocked = false;
            replayGapStaleOnly = false;
        }
        replaySchedulerDiagnostic.pendingCurrent = Number.isInteger(status?.pendingCount) ? status.pendingCount :
            Number.isInteger(event.pendingCount) ? event.pendingCount : replaySchedulerDiagnostic.pendingCurrent;
        if (['LOW', 'MEDIUM', 'HIGH', 'BURST'].includes(status?.sourceActivityBand)) {
            replaySchedulerDiagnostic.sourceActivityBand = status.sourceActivityBand;
        }
        replaySchedulerDiagnostic.densityProvenance = ['SOURCE_ACTIVITY', 'PRESSURE_RESCUE', 'BOTH'].includes(status?.densityProvenance)
            ? status.densityProvenance : 'NONE';
        replaySchedulerDiagnostic.schedulerState = ['IDLE', 'ARMED', 'EVALUATING'].includes(status?.state)
            ? status.state : ['IDLE', 'ARMED', 'EVALUATING'].includes(event.state) ? event.state : replaySchedulerDiagnostic.schedulerState;
        publishReplaySchedulerDiagnostic(['LAUNCH_COMMITTED', 'LAUNCH_REJECTED', 'SELECTION_NONE', 'GENERATION_INVALIDATED', 'GEOMETRY_INVALIDATED'].includes(event.type));
    }
    let observedWatchRoot = null;
    let visibilityEvaluationQueued = false;
    let managementAttachmentTask = null;
    let managementBar = null;
    let managementToggleButton = null;
    let managementToggleLabel = null;
    let managementReadIndicator = null;
    let readIndicatorState = 'idle';
    let nativeChatOpenAttempt = null;

    function logInfo(message) {
        console.log(`${LOG_PREFIX} ${message}`);
    }

    function getUiMessage(key) {
        return overlayCore.getLocalizedMessage(globalThis.chrome?.i18n, key, UI_FALLBACK_MESSAGES[key]);
    }

    function requestInitialContinuation() {
        if (privateBridge) return privateBridge.start();
        window.postMessage({
            source: 'liveflow-content-script',
            type: REQUEST_TYPE
        }, window.location.origin);
    }

    if (!cutover) window.LiveFlowStopReadLoop = function () {
        window.postMessage({
            source: 'liveflow-content-script',
            type: STOP_READ_LOOP_TYPE
        }, window.location.origin);
    };

    function resetPageState() {
        internalApiContext = null;
        chatAvailable = false;
        readRequestedRevision = -1;
        currentMessages = [];
        currentPageKey = '';
        currentChatMode = 'unknown';
        livePresentationResumeGateActive = false;
        livePresentationAccounting = createLivePresentationAccounting();
        setReadIndicatorState('idle');
        cleanupOverlay();
    }

    function getCurrentMainMedia() {
        if (!isYouTubeWatchPage()) return null;
        const watchRoot = document.querySelector(PLAYER_SELECTORS.watchRoot);
        const player = watchRoot?.querySelector(PLAYER_SELECTORS.player) || null;
        if (!player || player.closest(PLAYER_SELECTORS.miniPlayerAncestor) || player.classList.contains('ytp-player-minimized')) return null;
        const video = player.querySelector(PLAYER_SELECTORS.video);
        return video ? { player, video } : null;
    }

    function cleanupOverlay(...args) { return privateBridge ? privateBridge.cleanupPresentation(renderer) : renderer.cleanupOverlay(...args); }

    function isEffectiveDisplayActive() {
        return overlayCore?.isEffectiveDisplayActive?.({ userEnabled, nativeChatVisible }) === true;
    }

    function applyDisplayAction(action) {
        if (devLife && !devLive) return;
        const wasUserEnabled = userEnabled;
        const transition = overlayCore.reduceDisplayState(
            { userEnabled, nativeChatVisible, nativeChatKnown },
            action,
            displayLinkSettings
        );
        userEnabled = transition.userEnabled;
        nativeChatVisible = transition.nativeChatVisible;
        nativeChatKnown = transition.nativeChatKnown;
        if (nativeChatVisible && nativeChatOpenAttempt) {
            logInfo('Native Chat open confirmation: observerTransition=true, result=confirmed');
            clearNativeChatOpenAttempt();
        }
        if (transition.cleanupRequired) cleanupOverlay();
        if (wasUserEnabled && !userEnabled) {
            currentMessages = [];
        }
        if (action?.type === 'set-user-enabled' && wasUserEnabled !== userEnabled) {
            persistDisplayDefault(userEnabled);
        }
        updateManagementBar();
        if (transition.requestNativeChatOpen) {
            logInfo(`Native Chat open linkage: triggered=true, visible=${nativeChatVisible}`);
            tryOpenNativeChat();
        }
        privateBridge?.synchronize();
        return transition;
    }

    if (!cutover) window.LiveFlowDisplayState = Object.freeze({
        setUserEnabled(value) {
            if (typeof value !== 'boolean') return false;
            applyDisplayAction({ type: 'set-user-enabled', value });
            return true;
        },
        getUserEnabled() {
            return userEnabled;
        },
        getNativeChatVisible() {
            return nativeChatVisible;
        },
        getEffectiveDisplayActive() {
            return isEffectiveDisplayActive();
        }
    });

    function readNativeChatVisibility(watchRoot) {
        if (!watchRoot) return true;
        const frame = watchRoot.querySelector(PLAYER_SELECTORS.nativeChat);
        if (!frame) return false;
        let style;
        let rect;
        try {
            style = window.getComputedStyle(frame);
            rect = frame.getBoundingClientRect();
        } catch (error) {
            return true;
        }
        return overlayCore?.isNativeChatFrameVisible?.({
            belongsToCurrentWatchRoot: watchRoot.contains(frame),
            hiddenAttribute: frame.hidden === true || frame.hasAttribute('hidden'),
            collapsed: frame.hasAttribute('collapsed') || frame.getAttribute('aria-hidden') === 'true',
            display: style.display,
            visibility: style.visibility,
            width: rect.width,
            height: rect.height
        }) !== false;
    }

    function evaluateNativeChatVisibility() {
        visibilityEvaluationQueued = false;
        if (!isYouTubeWatchPage()) {
            applyDisplayAction({ type: 'reset-native-chat' });
            return;
        }
        const watchRoot = document.querySelector(PLAYER_SELECTORS.watchRoot);
        applyDisplayAction({ type: 'native-chat-visibility', value: readNativeChatVisibility(watchRoot) });
        observeNativeChat(watchRoot);
    }

    function scheduleNativeChatVisibilityEvaluation() {
        if (visibilityEvaluationQueued) return;
        visibilityEvaluationQueued = true;
        devQueue(evaluateNativeChatVisibility);
    }

    function nodeContainsNativeChat(node) {
        return node?.nodeType === 1 && (
            node.matches?.(PLAYER_SELECTORS.nativeChat) ||
            Boolean(node.querySelector?.(PLAYER_SELECTORS.nativeChat))
        );
    }

    function mutationAffectsNativeChat(mutation) {
        if (mutation.type === 'attributes') {
            return mutation.target?.matches?.(PLAYER_SELECTORS.nativeChat) === true ||
                Boolean(mutation.target?.querySelector?.(PLAYER_SELECTORS.nativeChat));
        }
        return [...mutation.addedNodes, ...mutation.removedNodes].some(nodeContainsNativeChat);
    }

    function nodeAffectsManagementPlacement(node) {
        if (node?.nodeType !== 1) return false;
        const selector = `${PLAYER_SELECTORS.player}, ${PLAYER_SELECTORS.video}, ${PLAYER_SELECTORS.nativeChat}, ${PLAYER_SELECTORS.belowPlayer}`;
        return node.matches?.(selector) === true || Boolean(node.querySelector?.(selector));
    }

    function mutationAffectsManagementPlacement(mutation) {
        return mutation.type === 'childList' &&
            [...mutation.addedNodes, ...mutation.removedNodes].some(nodeAffectsManagementPlacement);
    }

    function observeNativeChat(watchRoot) {
        if (watchRoot === observedWatchRoot && nativeChatObserver) return;
        nativeChatObserver?.disconnect();
        nativeChatObserver = null;
        observedWatchRoot = watchRoot || null;
        if (!watchRoot) return;
        nativeChatObserver = new MutationObserver((mutations) => {
            const nativeChatChanged = mutations.some(mutationAffectsNativeChat);
            const managementPlacementChanged = mutations.some(mutationAffectsManagementPlacement);
            if (nativeChatChanged) scheduleNativeChatVisibilityEvaluation();
            if (managementPlacementChanged) scheduleManagementBarAttachment(watchRoot);
        });
        nativeChatObserver.observe(watchRoot, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['hidden', 'style', 'class', 'collapsed', 'aria-hidden']
        });
        scheduleManagementBarAttachment(watchRoot);
    }

    function disconnectNativeChatObserver() {
        nativeChatObserver?.disconnect();
        nativeChatObserver = null;
        observedWatchRoot = null;
        visibilityEvaluationQueued = false;
        managementAttachmentTask = null;
    }

    function clearNativeChatOpenAttempt() {
        if (!nativeChatOpenAttempt) return;
        devClear(nativeChatOpenAttempt.timerId);
        nativeChatOpenAttempt = null;
    }

    function tryOpenNativeChat() {
        if (!nativeChatKnown || nativeChatVisible || nativeChatOpenAttempt) return false;
        const watchRoot = document.querySelector(PLAYER_SELECTORS.watchRoot);
        const frame = watchRoot?.querySelector(PLAYER_SELECTORS.nativeChat) || null;
        if (!watchRoot) {
            logInfo('Native Chat open attempt: started=false, result=no-watch-root');
            return false;
        }
        if (readNativeChatVisibility(watchRoot) !== false) {
            logInfo('Native Chat open attempt: started=false, result=visibility-not-closed');
            return false;
        }
        const chatContainer = watchRoot.querySelector(PLAYER_SELECTORS.nativeChatContainer);
        const ownedChatContainer = watchRoot.querySelector('#chat-container');
        const elements = [];
        PLAYER_SELECTORS.nativeChatOpenButtons.forEach((selector) => {
            watchRoot.querySelectorAll(selector).forEach((element) => {
                if (!elements.includes(element)) elements.push(element);
            });
        });
        const candidates = elements.map((element) => {
            let style;
            let rect;
            try {
                style = window.getComputedStyle(element);
                rect = element.getBoundingClientRect();
            } catch (error) {
                return { element: null };
            }
            const strategy = frame?.contains(element) ? 'frame-control' : 'chat-container-control';
            const showHideButton = element.closest('#show-hide-button');
            const associatedWithNativeChat = Boolean(
                frame?.contains(element) || chatContainer?.contains(element)
            );
            const candidate = {
                element,
                strategy,
                associatedWithNativeChat,
                belongsToCurrentWatchRoot: watchRoot.contains(element),
                nativeChatClosed: true,
                insideChatContainer: Boolean(ownedChatContainer?.contains(element)),
                insideLiveChatFrame: Boolean(frame?.contains(element)),
                descendantOfShowHideButton: Boolean(showHideButton && frame?.contains(showHideButton)),
                actualButton: element.tagName === 'BUTTON',
                hiddenAttribute: element.hidden === true || element.hasAttribute('hidden'),
                disabled: element.disabled === true,
                ariaDisabled: element.getAttribute('aria-disabled'),
                display: style.display,
                visibility: style.visibility,
                width: rect.width,
                height: rect.height
            };
            candidate.rejectionReason = overlayCore.getNativeChatOpenCandidateRejectionReason(candidate);
            logInfo(`Native Chat open candidate: strategy=${strategy}, accepted=${candidate.rejectionReason === 'none'}, reason=${candidate.rejectionReason}`);
            return candidate;
        });
        const button = overlayCore.selectFirstUsableNativeChatButton(candidates);
        if (!button) {
            logInfo(`Native Chat open attempt: started=true, candidates=${elements.length}, clickIssued=false, result=no-candidate`);
            return false;
        }
        const attemptGeneration = pageGeneration;
        if (attemptGeneration !== pageGeneration || document.querySelector(PLAYER_SELECTORS.watchRoot) !== watchRoot ||
            !watchRoot.contains(button) || readNativeChatVisibility(watchRoot) !== false) {
            logInfo('Native Chat open attempt: started=true, clickIssued=false, result=stale-or-open');
            return false;
        }
        button.click();
        const timerId = devTimeout(() => {
            if (nativeChatOpenAttempt?.generation !== attemptGeneration) return;
            nativeChatOpenAttempt = null;
            logInfo(`Native Chat open confirmation: visible=${nativeChatVisible}, result=${nativeChatVisible ? 'confirmed' : 'not-confirmed'}`);
        }, 1500);
        nativeChatOpenAttempt = { generation: attemptGeneration, timerId };
        logInfo(`Native Chat open attempt: started=true, candidates=${elements.length}, clickIssued=true, result=pending`);
        return true;
    }

    function ensureManagementStyle() {
        if (document.getElementById(MANAGEMENT_STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = MANAGEMENT_STYLE_ID;
        style.textContent = `
            #${MANAGEMENT_BAR_ID} {
                display: flex;
                position: relative;
                z-index: 1;
                align-items: center;
                gap: clamp(4px, 2vw, 10px);
                box-sizing: border-box;
                width: 100%;
                max-width: calc(100vw - 16px);
                margin-inline: auto;
                margin-top: 8px;
                min-height: 48px;
                padding: 1px 8px;
                border-top: 1px solid var(--yt-spec-10-percent-layer, rgba(255,255,255,.1));
                border-bottom: 1px solid var(--yt-spec-10-percent-layer, rgba(255,255,255,.1));
                border-radius: 8px;
                color: var(--yt-spec-text-primary, #f1f1f1);
                background: color-mix(in srgb, currentColor 7%, transparent);
                font: 500 14px/1.2 Roboto, Arial, sans-serif;
            }
            :root:not([dark]) #${MANAGEMENT_BAR_ID} {
                color: #0f0f0f;
                background: var(--yt-spec-general-background-a, #f2f2f2);
            }
            #${MANAGEMENT_BAR_ID} button {
                flex: 0 0 auto;
                min-width: 44px;
                min-height: 44px;
                border: 0;
                border-radius: 4px;
                padding: 0 6px;
                color: inherit;
                background: transparent;
                font: inherit;
                cursor: pointer;
            }
            #${MANAGEMENT_BAR_ID} .liveflow-toggle-button {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                max-width: 100%;
                white-space: nowrap;
            }
            #${MANAGEMENT_BAR_ID} .liveflow-status-icon { width: 1em; text-align: center; }
            #${MANAGEMENT_BAR_ID} .liveflow-status-icon::before {
                display: block;
                width: 0;
                height: 0;
                margin: auto;
                border-top: 7px solid transparent;
                border-bottom: 7px solid transparent;
                border-left: 11px solid currentColor;
                content: '';
            }
            #${MANAGEMENT_BAR_ID}[data-status-shape="stopped"] .liveflow-status-icon::before {
                width: 12px;
                height: 12px;
                border: 0;
                background: currentColor;
            }
            #${MANAGEMENT_BAR_ID} button:focus-visible {
                outline: 2px solid currentColor;
                outline-offset: 1px;
            }
            #${MANAGEMENT_BAR_ID} .liveflow-read-indicator {
                flex: 1;
                min-width: 0;
                overflow: hidden;
                color: var(--yt-spec-call-to-action, #3ea6ff);
                letter-spacing: 3px;
                white-space: nowrap;
                opacity: .35;
            }
            #${MANAGEMENT_BAR_ID}[data-read-state="active"] .liveflow-read-indicator {
                opacity: 1;
                animation: liveflow-read-indicator 1.2s ease-in-out infinite alternate;
            }
            #${MANAGEMENT_BAR_ID}[data-enabled="false"] .liveflow-read-indicator {
                visibility: hidden;
            }
            .liveflow-danmaku { display: inline-flex; align-items: center; gap: 6px; max-width: none; white-space: nowrap; }
            .liveflow-danmaku-avatar { flex: 0 0 22px; width: 22px; height: 22px; border-radius: 50%; object-fit: cover; }
            .liveflow-danmaku-author { flex: 0 0 auto; font-weight: 700; }
            .liveflow-danmaku-message { flex: 0 0 auto; min-width: 0; overflow: visible; text-overflow: clip; white-space: nowrap; }
            .liveflow-danmaku-emoji { width: 1.2em; height: 1.2em; object-fit: contain; vertical-align: middle; }
            .liveflow-danmaku-special { box-sizing: border-box; display: flex; flex-direction: column; align-items: stretch; gap: 2px; width: max-content; min-width: 180px; min-height: 68px; height: auto; padding: 4px 8px; overflow: visible; border-radius: 8px; background: rgba(24,24,24,.8); color: #fff; }
            .liveflow-danmaku-special-header, .liveflow-danmaku-special-body { display: flex; min-width: 0; align-items: center; gap: 6px; }
            .liveflow-danmaku-special-header { flex: 0 0 28px; white-space: nowrap; }
            .liveflow-danmaku-special-body { flex: 1 1 28px; overflow: visible; white-space: nowrap; }
            .liveflow-danmaku-special .liveflow-danmaku-message { flex: 0 0 auto; overflow: visible; text-overflow: clip; white-space: nowrap; overflow-wrap: normal; }
            .liveflow-danmaku-special .liveflow-danmaku-author { flex: 0 0 auto; min-width: 0; overflow: visible; text-overflow: clip; white-space: nowrap; color: #fff; }
            .liveflow-danmaku-amount { flex: 0 0 auto; white-space: nowrap; padding: 1px 5px; border-radius: 4px; background: rgba(0,0,0,.25); color: #fff; font-weight: 700; }
            .liveflow-danmaku-sticker { flex: 0 0 32px; width: 32px; height: 32px; object-fit: contain; }
            .liveflow-danmaku[data-author-role="guest"] { color: #fff; -webkit-text-stroke: 1.4px #101010; paint-order: stroke fill; }
            .liveflow-danmaku[data-author-role="member"] { color: #66e08a; -webkit-text-stroke: 1.1px #0b2011; paint-order: stroke fill; }
            .liveflow-danmaku[data-author-role="moderator"] { color: #70b7ff; -webkit-text-stroke: 1.1px #0e2338; paint-order: stroke fill; }
            .liveflow-danmaku[data-author-role="owner"] { color: #ffd75e; -webkit-text-stroke: 1.1px #302709; paint-order: stroke fill; }
            .liveflow-danmaku.liveflow-danmaku-special { -webkit-text-stroke: .8px rgba(0,0,0,.85); paint-order: stroke fill; }
            .liveflow-danmaku img { -webkit-text-stroke: 0; }
            @keyframes liveflow-read-indicator { from { opacity: .35; } to { opacity: 1; } }
            @media (prefers-reduced-motion: reduce) {
                #${MANAGEMENT_BAR_ID}[data-read-state="active"] .liveflow-read-indicator { animation: none; }
            }
        `;
        (document.head || document.documentElement).appendChild(style);
    }

    function updateManagementBar() {
        if (!managementBar) return;
        const view = overlayCore.getManagementBarViewModel({
            userEnabled,
            readState: readIndicatorState,
            enabledLabel: getUiMessage('liveFlowOn'),
            disabledLabel: getUiMessage('liveFlowOff')
        });
        managementBar.dataset.enabled = String(view.enabled);
        managementBar.dataset.readState = view.readState;
        managementBar.dataset.statusShape = view.statusShape;
        managementToggleLabel.textContent = view.toggleLabel;
        managementToggleButton.setAttribute('aria-pressed', String(view.togglePressed));
    }

    function cleanupManagementBar() {
        managementBar?.remove();
        managementBar = null;
        managementToggleButton = null;
        managementToggleLabel = null;
        managementReadIndicator = null;
    }

    function getManagementBarPlacement(watchRoot, media) {
        const belowPlayer = watchRoot.querySelector(PLAYER_SELECTORS.belowPlayer);
        if (belowPlayer?.parentElement && watchRoot.contains(belowPlayer)) {
            return { parent: belowPlayer.parentElement, before: belowPlayer };
        }
        return null;
    }

    function attachManagementBar() {
        const media = getCurrentMainMedia();
        if (!media) {
            devLife?.diagnose?.('BAR','WAIT_EXPECTED','BAR_MEDIA_UNAVAILABLE');
            cleanupManagementBar();
            return false;
        }
        const watchRoot = document.querySelector(PLAYER_SELECTORS.watchRoot);
        if (!watchRoot || !watchRoot.contains(media.player)) {
            devLife?.diagnose?.('BAR','WAIT_EXPECTED','BAR_WATCH_MISMATCH');
            cleanupManagementBar();
            return false;
        }
        const placement = getManagementBarPlacement(watchRoot, media);
        if (!placement?.parent || !watchRoot.contains(placement.parent)) {
            devLife?.diagnose?.('BAR','WAIT_EXPECTED','BAR_PLACEMENT_UNAVAILABLE');
            cleanupManagementBar();
            return false;
        }
        if (managementBar?.isConnected && watchRoot.contains(managementBar) &&
            managementBar.parentElement === placement.parent && managementBar.nextSibling === placement.before) {
            updateManagementBar();
            return true;
        }
        cleanupManagementBar();
        document.getElementById(MANAGEMENT_BAR_ID)?.remove();
        ensureManagementStyle();

        const bar = document.createElement('div');
        bar.id = MANAGEMENT_BAR_ID;
        bar.setAttribute('role', 'toolbar');
        bar.setAttribute('aria-label', getUiMessage('managementBarLabel'));

        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'liveflow-toggle-button';
        toggle.addEventListener('click', () => applyDisplayAction({ type: 'set-user-enabled', value: !userEnabled }));
        const statusIcon = document.createElement('span');
        statusIcon.className = 'liveflow-status-icon';
        statusIcon.setAttribute('aria-hidden', 'true');
        const toggleLabel = document.createElement('span');
        toggleLabel.className = 'liveflow-toggle-label';
        toggle.append(statusIcon, toggleLabel);

        const indicator = document.createElement('span');
        indicator.className = 'liveflow-read-indicator';
        indicator.textContent = '›››››';
        indicator.setAttribute('aria-hidden', 'true');

        bar.append(toggle, indicator);
        devLife?.diagnose?.('BAR','STARTED','BAR_INSERT_REQUESTED');
        placement.parent.insertBefore(bar, placement.before);
        devLife?.diagnose?.('BAR','PASS','BAR_ATTACHED');
        managementBar = bar;
        managementToggleButton = toggle;
        managementToggleLabel = toggleLabel;
        managementReadIndicator = indicator;
        updateManagementBar();
        return true;
    }

    function setReadIndicatorState(state) {
        readIndicatorState = state;
        updateManagementBar();
    }

    function applyPersistentSettings(settings, { initializeDisplay = false } = {}) {
        if (devLife && !devLive) return;
        const snapshot = window.LiveFlowSettingsCore?.createSettingsSnapshot?.(settings);
        if (!snapshot) return;
        const fontMetricsChanged = runtimeSettings.fontSizeMode !== snapshot.fontSizeMode ||
            runtimeSettings.fontScalePercent !== snapshot.fontScalePercent;
        runtimeSettings = snapshot;
        if (initializeDisplay) userEnabled = snapshot.displayEnabled === true;
        displayLinkSettings = Object.freeze({
            autoEnableLiveFlowWhenNativeChatClosed: snapshot.autoEnableLiveFlowWhenNativeChatClosed,
            autoOpenNativeChatWhenLiveFlowDisabled: snapshot.autoOpenNativeChatWhenLiveFlowDisabled
        });
        if (overlaySurface) overlaySurface.style.opacity = String(snapshot.opacityPercent / 100);
        if (fontMetricsChanged) phase3Runtime?.markGeometryDirty(geometryCore.DIRTY_SIGNALS.FONT_METRICS);
    }

    function persistDisplayDefault(value) {
        const settingsCore = window.LiveFlowSettingsCore;
        const storageArea = globalThis.chrome?.storage?.local;
        if (!settingsCore || typeof value !== 'boolean') return;
        settingsCore.updateSettings(storageArea, runtimeSettings, { displayEnabled: value })
            .then(applyPersistentSettings);
    }

    function initializePersistentSettings() {
        const settingsCore = window.LiveFlowSettingsCore;
        const storageArea = globalThis.chrome?.storage?.local;
        if (!settingsCore) {
            persistentSettingsReady = true;
            return Promise.resolve();
        }
        devSubscribe((changes, areaName) => {
            if (areaName !== 'local' || !changes?.[settingsCore.STORAGE_KEY]) return;
            applyPersistentSettings(changes[settingsCore.STORAGE_KEY].newValue);
        });
        return settingsCore.getStoredSettings(storageArea).then((settings) => {
            applyPersistentSettings(settings, { initializeDisplay: true });
            persistentSettingsReady = true;
        });
    }

    function refreshManagementBarPlacement() {
        attachManagementBar();
    }

    function scheduleManagementBarAttachment(watchRoot) {
        if (!watchRoot || managementAttachmentTask) return;
        const task = { watchRoot, pageGeneration };
        managementAttachmentTask = task;
        devQueue(() => {
            if (managementAttachmentTask !== task) return;
            managementAttachmentTask = null;
            if (task.pageGeneration !== pageGeneration || !isYouTubeWatchPage() ||
                !task.watchRoot.isConnected || document.querySelector(PLAYER_SELECTORS.watchRoot) !== task.watchRoot) return;
            attachManagementBar();
        });
    }

    function attachOverlay(...args) { return renderer.attachOverlay(...args); }

    function applyOverlaySurfaceRect(...args) { return renderer.applyOverlaySurfaceRect(...args); }

    function snapshotActiveGeometry(...args) { return renderer.snapshotActiveGeometry(...args); }

    function readSubtitleGeometry(...args) { return renderer.readSubtitleGeometry(...args); }

    function isCaptionTrackEnabled(...args) { return renderer.isCaptionTrackEnabled(...args); }

    function disconnectSubtitleGeometryObservers() {
        const mutation = subtitleMutationObserver, resize = subtitleResizeObserver;
        const player = subtitleObservedPlayer;
        mutation?.disconnect();
        if (subtitleMutationObserver === mutation) subtitleMutationObserver = null;
        resize?.disconnect();
        if (subtitleResizeObserver === resize) subtitleResizeObserver = null;
        if (!subtitleMutationObserver && !subtitleResizeObserver && subtitleObservedPlayer === player)
            subtitleObservedPlayer = null;
    }

    function ensureSubtitleGeometryObservers(player) {
        if (!player || subtitleObservedPlayer === player) return;
        disconnectSubtitleGeometryObservers();
        subtitleObservedPlayer = player;
        // Keep the original capsule, including legal same-capsule late adapter
        // initialization. Never select a later renderer from a shared pointer.
        const originalRenderer = renderer;
        if (typeof MutationObserver === 'function') {
            subtitleMutationObserver = new MutationObserver(() => originalRenderer.markSubtitleGeometryDirty(geometryCore.DIRTY_SIGNALS.MUTATION));
            subtitleMutationObserver.observe(player, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-pressed'] });
        }
        if (typeof ResizeObserver === 'function') {
            subtitleResizeObserver = new ResizeObserver(() => originalRenderer.markSubtitleGeometryDirty(geometryCore.DIRTY_SIGNALS.RESIZE));
            subtitleResizeObserver.observe(player);
            const media = getCurrentMainMedia();
            if (media?.video) subtitleResizeObserver.observe(media.video);
        }
    }

    function isAdPlaybackActive(player) {
        return player?.classList?.contains('ad-showing') === true || player?.classList?.contains('ad-interrupting') === true;
    }

    function ensurePlaybackContextObserver(player) {
        if (!player || playbackContextObservedPlayer === player) return;
        playbackContextObserver?.disconnect();
        playbackContextObservedPlayer = player;
        playbackContextWasAd = isAdPlaybackActive(player);
        if (playbackContextWasAd && !cutover) {
            window.postMessage({ source: 'liveflow-content-script', type: REPLAY_AD_ENTER_TYPE }, window.location.origin);
        }
        if (typeof MutationObserver !== 'function') return;
        playbackContextObserver = new MutationObserver(() => {
            const adActive = isAdPlaybackActive(player);
            if (adActive === playbackContextWasAd) return;
            playbackContextWasAd = adActive;
            if (cutover) { privateBridge.synchronize(); cleanupOverlay(); return; }
            cleanupOverlay();
            window.postMessage({
                source: 'liveflow-content-script',
                type: adActive ? REPLAY_AD_ENTER_TYPE : REPLAY_AD_EXIT_TYPE
            }, window.location.origin);
        });
        playbackContextObserver.observe(player, { attributes: true, attributeFilter: ['class'] });
    }

    function createDanmakuNode(...args) { return renderer.createDanmakuNode(...args); }

    function applySpecialFit(...args) { return renderer.applySpecialFit(...args); }

    function getCandidateProof(...args) { return renderer.getCandidateProof(...args); }

    function ensurePhase3Runtime() {
        if (phase3Runtime) return phase3Runtime;
        if (!schedulerRuntimeCore || !geometryCore) return null;
        subtitleGeometryAuthority = geometryCore.createGeometryAuthority({ epsilon: PHASE3_UNTUNED_RUNTIME.geometryEpsilon });
        subtitleGeometryAdapter = geometryCore.createSubtitleGeometryAdapter({
            authority: subtitleGeometryAuthority,
            readGeometry: readSubtitleGeometry
        });
        subtitleGeometryAdapter.refresh();
        const runtimeOptions = {
            clock: () => performance.now(),
            scheduleOneShot: (callback, delay) => devTimeout(callback, Math.max(0, Math.ceil(delay))),
            cancelOneShot: (timer) => devClear(timer),
            generation: () => rendererGeneration,
            sourceActivityBinding: currentSourceActivityBinding,
            sourceActivityTime: () => {
                const media = getCurrentMainMedia();
                return Number.isFinite(media?.video?.currentTime) ? media.video.currentTime * 1000 : null;
            },
            geometryAdapter: subtitleGeometryAdapter,
            candidateProof: getCandidateProof,
            launch: (entry, proof) => privateBridge
                ? privateBridge.launch(entry, proof, renderDanmaku)
                : renderDanmaku(entry.message, entry.generation, entry.video, proof, entry.settingsSnapshot).status === 'rendered',
            observe: observeReplayScheduler,
            config: {
                maxPendingAge: overlayCore.DANMAKU_TARGET_DURATION_MS,
                maxPendingCount: overlayCore.DANMAKU_MAX_RENDER_QUEUE,
                pendingPressureCapacity: overlayCore.DANMAKU_MAX_RENDER_QUEUE,
                scanDepth: PHASE3_UNTUNED_RUNTIME.scanDepth,
                cohortMaximumItems: PHASE3_UNTUNED_RUNTIME.cohortMaximumItems,
                cohortMaximumSpan: overlayCore.DANMAKU_MAX_BATCH_SPREAD_MS,
                pacing: {
                    userBaseInterval: overlayCore.DANMAKU_DEFAULT_LAUNCH_CADENCE_MS,
                    minimumInterval: overlayCore.DANMAKU_MIN_LAUNCH_CADENCE_MS,
                    maximumRescueFraction: PHASE3_UNTUNED_RUNTIME.maximumRescueFraction
                },
                density: {
                    attackThresholds: PHASE3_UNTUNED_RUNTIME.attackThresholds,
                    releaseThresholds: PHASE3_UNTUNED_RUNTIME.releaseThresholds,
                    minimumAttackResidence: PHASE3_UNTUNED_RUNTIME.minimumAttackResidence,
                    releaseDwell: PHASE3_UNTUNED_RUNTIME.releaseDwell
                },
                sourceActivity: {
                    bandThresholdsPerSecond: PHASE3_UNTUNED_RUNTIME.sourceActivityBandThresholdsPerSecond,
                    promotionResidence: PHASE3_UNTUNED_RUNTIME.sourceActivityPromotionResidence,
                    releaseDwell: PHASE3_UNTUNED_RUNTIME.sourceActivityReleaseDwell
                },
                collisionAllowances: phase5Tuning.collisionAllowances,
                normalOverlapPolicy: phase5Tuning.normalOverlapPolicy
            }
        };
        phase3Runtime = privateBridge ? privateBridge.createRuntime(runtimeOptions)
            : schedulerRuntimeCore.createSchedulerRuntime(runtimeOptions);
        phase3RuntimeVideo = getCurrentMainMedia()?.video || null;
        return phase3Runtime;
    }

    function currentSourceActivityBinding() { return contentHandoff.currentSourceActivityBinding(); }



    function renderDanmaku(...args) { return renderer.renderDanmaku(...args); }

    function scheduleDanmakuBatch(...args) { return contentHandoff.scheduleDanmakuBatch(...args); }





    function handleInitialContinuation(event) {
        if (event.source !== window || event.origin !== window.location.origin) return;
        if (event.data?.source !== 'liveflow-page-state' || event.data.type !== RESPONSE_TYPE) return;
        if (!Number.isInteger(event.data.pageRevision) || event.data.pageRevision < minimumAcceptedPageRevision) {
            logInfo('Bridge page-state rejected: reason=stale-revision');
            return;
        }
        if (!Number.isInteger(event.data.pageLifecycleGeneration) || event.data.pageLifecycleGeneration < currentPageLifecycleGeneration) {
            logInfo('Bridge page-state rejected: reason=stale-generation');
            return;
        }

        const previousRevision = currentPageRevision;
        const nextPageKey = `${window.location.origin}${window.location.pathname}${window.location.search}`;
        const pageChanged = Boolean(currentPageKey && currentPageKey !== nextPageKey);
        internalApiContext = event.data.context && typeof event.data.context === 'object'
            ? event.data.context
            : null;
        currentPageRevision = Number.isInteger(event.data.pageRevision) ? event.data.pageRevision : currentPageRevision;
        currentPageLifecycleGeneration = event.data.pageLifecycleGeneration;
        if (replayDiagnosticEpoch === null && replayDiagnosticAwaiting === null) {
            window.postMessage({ source: 'liveflow-content-script', type: 'LIVEFLOW_REPLAY_DIAGNOSTIC_SCOPE_HELLO' }, window.location.origin);
        }
        currentChatMode = ['live', 'replay'].includes(event.data.mode) ? event.data.mode : 'unknown';
        acceptingReadResults = true;
        logInfo(`New page established: revision=${currentPageRevision}, generation=${currentPageLifecycleGeneration}`);
        if (pageChanged) {
            readRequestedRevision = -1;
            currentMessages = [];
        }
        currentPageKey = nextPageKey;
        const revisionChanged = previousRevision !== currentPageRevision;
        if (revisionChanged) {
            readRequestedRevision = -1;
            currentMessages = [];
        }
        if (pageChanged || revisionChanged) cleanupOverlay();
        chatAvailable = event.data.chatAvailable === true;

        if (chatAvailable) {
            logInfo('Initial live chat continuation found');
        } else {
            logInfo('Live chat is not available');
        }

        if (internalApiContext) {
            logInfo('YouTube internal API context found');
        } else {
            logInfo('YouTube internal API context is not available');
        }

        const media = getCurrentMainMedia();
        attachManagementBar();
        if (media && event.data.mode === 'replay') ensurePlaybackContextObserver(media.player);
        if (media && isEffectiveDisplayActive()) attachOverlay(media.player);
        requestReadOnce();
    }

    function requestReadOnce() {
        if (!chatAvailable || !internalApiContext || readRequestedRevision === currentPageRevision) return;
        readRequestedRevision = currentPageRevision;
        window.postMessage({
            source: 'liveflow-content-script',
            type: READ_REQUEST_TYPE,
            pageLifecycleGeneration: currentPageLifecycleGeneration
        }, window.location.origin);
        setReadIndicatorState('active');
    }

    function handleReadResult(event) {
        if (event.source !== window || event.origin !== window.location.origin) return;
        if (event.data?.source !== 'liveflow-page-state' || event.data.type !== READ_RESPONSE_TYPE) return;
        if (!acceptingReadResults) {
            logInfo('Bridge READ batch rejected: reason=lifecycle-inactive');
            return;
        }
        if (event.data.pageRevision !== currentPageRevision) {
            logInfo('Bridge READ batch rejected: reason=stale-revision');
            return;
        }
        if (event.data.pageLifecycleGeneration !== currentPageLifecycleGeneration) {
            logInfo('Bridge READ batch rejected: reason=stale-generation');
            return;
        }

        if (!event.data.ok) {
            setReadIndicatorState('stopped');
            const readNumber = event.data.readNumber || 0;
            if (event.data.status === null || event.data.status === undefined) {
                logInfo(`READ #${readNumber} failed: ${event.data.errorType}`);
            } else {
                logInfo(`READ #${readNumber} completed: HTTP ${event.data.status}`);
            }
            return;
        }

        const readNumber = event.data.readNumber || 0;
        setReadIndicatorState('active');
        const messages = Array.isArray(event.data.messages) ? event.data.messages : [];
        contentHandoff.processLegacySuccess(messages, event.data.pendingOwner, event.data.pendingOwnerScope);
        logInfo(`READ #${readNumber} completed: HTTP ${event.data.status}`);
        logInfo(`READ #${readNumber} parsed messages: ${event.data.parsedMessageCount ?? messages.length}`);
        if (event.data.nextContinuationAvailable) logInfo(`READ #${readNumber} next continuation available`);
    }

    function isYouTubeWatchPage() {
        return /(?:^|\.)youtube\.com\/(?:watch|live)(?:[/?]|$)/i.test(window.location.href);
    }

    function detectPage() {
        if (devLife && !devLive) return;
        if (!persistentSettingsReady) return;
        if (!isYouTubeWatchPage()) return;
        const nextPageKey = `${window.location.origin}${window.location.pathname}${window.location.search}`;
        if (currentPageKey !== nextPageKey) resetPageState();
        logInfo('YouTube watch page detected');
        attachManagementBar();
        evaluateNativeChatVisibility();
        requestInitialContinuation();
    }

    function handleNavigation() {
        if (devLife && !devLive) return;
        if (!persistentSettingsReady) return;
        attachManagementBar();
        requestInitialContinuation();
    }

    function handleNavigationStart() {
        if (devLife && !privateBridge?.devIsSuccessor) { devLife.navigation(); privateBridge?.synchronize(); return; }
        if (cutover) {
            if (privateBridge.navigationChanged()) {
                currentMessages = []; cleanupManagementBar(); cleanupOverlay();
            }
            return;
        }
        logInfo(`Navigation invalidate: rendererGeneration=${rendererGeneration}, queue=${phase3Runtime?.status().pendingCount || 0}, active=${activeDanmaku.size}, timer=${phase3Runtime?.status().armed === true}`);
        pageGeneration += 1;
        acceptingReadResults = false;
        minimumAcceptedPageRevision = currentPageRevision + 1;
        clearNativeChatOpenAttempt();
        disconnectNativeChatObserver();
        applyDisplayAction({ type: 'reset-native-chat' });
        cleanupManagementBar();
        setReadIndicatorState('idle');
        cleanupOverlay();
    }

    function handlePageHide() {
        if (cutover) privateBridge.retire();
        acceptingReadResults = false;
        clearNativeChatOpenAttempt();
        disconnectNativeChatObserver();
        cleanupManagementBar();
        cleanupOverlay();
    }

    function handleVisibilityChange() {
        if (cutover) {
            privateBridge.synchronize();
            if (document.hidden) { setReadIndicatorState('idle'); cleanupOverlay(); }
            return;
        }
        if (document.hidden) {
            acceptingReadResults = false;
            setReadIndicatorState('idle');
            cleanupOverlay();
            return;
        }
        if (!isYouTubeWatchPage()) return;
        readRequestedRevision = -1;
        acceptingReadResults = true;
        window.postMessage({
            source: 'liveflow-content-script',
            type: RESUME_READ_LOOP_TYPE,
            pageLifecycleGeneration: currentPageLifecycleGeneration,
            userEnabled: true
        }, window.location.origin);
    }

    function handlePageLifecycleInvalidated(event) {
        if (event.source !== window || event.origin !== window.location.origin) return;
        if (event.data?.source !== 'liveflow-page-state' || event.data.type !== NAVIGATION_INVALIDATED_TYPE) return;
        if (!Number.isInteger(event.data.pageRevision) || !Number.isInteger(event.data.pageLifecycleGeneration)) return;
        acceptingReadResults = false;
        minimumAcceptedPageRevision = Math.max(minimumAcceptedPageRevision, event.data.pageRevision);
        currentPageLifecycleGeneration = Math.max(currentPageLifecycleGeneration, event.data.pageLifecycleGeneration);
        internalApiContext = null;
        chatAvailable = false;
        readRequestedRevision = -1;
        currentMessages = [];
        currentChatMode = 'unknown';
        cleanupOverlay();
        if (Number.isSafeInteger(event.data.diagnosticScopeEpoch) &&
            event.data.pageLifecycleGeneration === currentPageLifecycleGeneration &&
            event.data.diagnosticScopeEpoch > (replayDiagnosticEpoch ?? replayDiagnosticAwaiting ?? -1)) {
            closeReplayDiagnosticScope();
            resetReplayDiagnosticCounters();
            replayDiagnosticEpoch = event.data.diagnosticScopeEpoch;
            replayDiagnosticLifecycle = event.data.pageLifecycleGeneration;
            replayDiagnosticAwaiting = null;
            replayDiagnosticIncomplete = false;
            publishReplayScopeSnapshot();
        } else {
            publishReplayScopeSnapshot();
        }
        logInfo(`Page lifecycle invalidated: revision=${event.data.pageRevision}, generation=${event.data.pageLifecycleGeneration}`);
    }

    function handleReadLifecycleDiagnostic(event) {
        if (event.source !== window || event.origin !== window.location.origin) return;
        if (event.data?.source !== 'liveflow-page-state' || event.data.type !== LIFECYCLE_DIAGNOSTIC_TYPE) return;
        const allowedEvents = new Set(['NAV_INVALIDATE', 'PAGE_STATE_REJECTED', 'NEW_PAGE_STATE', 'READ_START_REJECTED', 'READ_START', 'READ_REQUEST_BEGIN', 'READ_RESPONSE_RECEIVED', 'READ_STOP']);
        if (!allowedEvents.has(event.data.eventName)) return;
        const lifecycleSignal = ['request', 'yt-navigate-start', 'yt-navigate-finish', 'yt-page-data-updated', 'watch-root-mutation', 'visibility-resume'].includes(event.data.lifecycleSignal || event.data.eventSource)
            ? event.data.lifecycleSignal || event.data.eventSource
            : 'unknown';
        logInfo(`READ lifecycle: event=${event.data.eventName}, signal=${lifecycleSignal}, pageRevision=${event.data.pageRevision}, pageGeneration=${event.data.pageLifecycleGeneration}, readGeneration=${event.data.readGeneration}, active=${event.data.readActive}, inFlight=${event.data.requestInFlight}, reason=${event.data.rejectionReason || 'NONE'}, pageDataSeen=${event.data.navigationPageDataUpdated === true}, canReevaluate=${event.data.canReevaluate === true}, navigationTargetMatched=${event.data.navigationTargetMatched === true}, targetKnown=${event.data.targetKnown === true}, bootstrapKnown=${event.data.bootstrapKnown === true}, ownershipSource=${event.data.ownershipSource === 'WATCH_ROOT_SNAPSHOT' ? event.data.ownershipSource : 'NONE'}, ownershipContinuationAvailable=${event.data.ownershipContinuationAvailable === true}, ownershipSameSnapshot=${event.data.ownershipSameSnapshot === true}, watchRootObserved=${event.data.watchRootObserved === true}, watchRootRebound=${event.data.watchRootRebound === true}, pageTargetChanged=${event.data.pageTargetChanged === true}, bootstrapTargetMatched=${event.data.bootstrapTargetMatched === true}, supportingCandidates=${Number.isInteger(event.data.supportingCandidateCount) ? event.data.supportingCandidateCount : 0}, supportingMatches=${Number.isInteger(event.data.supportingMatchCount) ? event.data.supportingMatchCount : 0}, abortIssued=${event.data.abortIssued === true}, aborted=${event.data.aborted === true}, requestAfterInvalidation=${event.data.requestAfterInvalidation === true}, responseAfterInvalidation=${event.data.responseAfterInvalidation === true}, watchRootChanged=${event.data.watchRootChanged === true}, videoElementChanged=${event.data.videoElementChanged === true}`);
    }

    function handleGeometryChange() {
        if (cutover && !privateBridge.geometryChanged()) return;
        subtitleGeometryAdapter?.markDirty(geometryCore.DIRTY_SIGNALS.VIDEO_GEOMETRY);
        if (geometryChangeQueued) return;
        geometryChangeQueued = true;
        devQueue(() => {
            geometryChangeQueued = false;
            cleanupOverlay();
            refreshManagementBarPlacement();
        });
    }

    function handleReplayMediaContextChange(event) {
        if (cutover && !privateBridge.mediaChanged()) return;
        const media = getCurrentMainMedia();
        if (!media || event.target !== media.video) return;
        if (currentChatMode === 'live' && ['pause', 'seeking'].includes(event.type)) {
            const gate = overlayCore?.reduceLivePresentationResumeGate?.(
                livePresentationResumeGateActive,
                event.type === 'pause' ? 'PAUSE' : 'SEEKING'
            );
            livePresentationResumeGateActive = gate?.active !== false;
            cleanupOverlay();
            return;
        }
        if (currentChatMode !== 'replay') return;
        currentMessages = [];
        cleanupOverlay();
        if (event.type === 'seeking') closeReplayDiagnosticScope();
    }

    const renderer = createRenderer({
        d4Diagnostics: devLife?.diagnose,
        epochIdentity: privateBridge?.rendererEpoch,
        devDenyImages: privateBridge?.devIsSuccessor === true,
        ownsRendererLease: privateBridge?.ownsRendererLease,
        state: {
            get overlayRoot() { return overlayRoot; }, set overlayRoot(value) { overlayRoot = value; },
            get overlaySurface() { return overlaySurface; }, set overlaySurface(value) { overlaySurface = value; },
            get laneStates() { return laneStates; }, set laneStates(value) { laneStates = value; },
            get activeDanmaku() { return activeDanmaku; },
            get rendererGeneration() { return rendererGeneration; }, set rendererGeneration(value) { rendererGeneration = value; },
            get phase3Runtime() { return phase3Runtime; }, set phase3Runtime(value) { phase3Runtime = value; },
            get phase3RuntimeVideo() { return phase3RuntimeVideo; }, set phase3RuntimeVideo(value) { phase3RuntimeVideo = value; },
            get runtimeSettings() { return runtimeSettings; }, set runtimeSettings(value) { runtimeSettings = value; },
            get currentChatMode() { return currentChatMode; }, set currentChatMode(value) { currentChatMode = value; },
            get subtitleGeometryAdapter() { return subtitleGeometryAdapter; }, set subtitleGeometryAdapter(value) { subtitleGeometryAdapter = value; },
            get replayDiagnosticDisplayed() { return replayDiagnosticDisplayed; }, set replayDiagnosticDisplayed(value) { replayDiagnosticDisplayed = value; }
        },
        document, window, performance, overlayCore, schedulerFoundations, geometryCore, phase5Tuning,
        PHASE3_UNTUNED_RUNTIME, isEffectiveDisplayActive, getCurrentMainMedia,
        ensureSubtitleGeometryObservers, disconnectSubtitleGeometryObservers,
        logInfo, publishReplaySchedulerDiagnostic,
        observer: privateBridge?.rendererObserver,
        runtimeObserver: privateBridge?.observeDetached,
        recognizeAttempt: privateBridge?.recognizeAttempt,
        isProductCurrent: privateBridge?.privateEntry.isProductCurrent,
        resolveProductLease: privateBridge?.privateEntry.resolveProductLease,
        withPresentationCleanup: privateBridge?.privateEntry.withPresentationCleanup
    });

    const contentHandoff = createContentHandoff({
        state: {
            get currentMessages() { return currentMessages; }, set currentMessages(value) { currentMessages = value; },
            get currentChatMode() { return currentChatMode; }, set currentChatMode(value) { currentChatMode = value; },
            get currentPageKey() { return currentPageKey; }, set currentPageKey(value) { currentPageKey = value; },
            get currentPageRevision() { return currentPageRevision; }, set currentPageRevision(value) { currentPageRevision = value; },
            get currentPageLifecycleGeneration() { return currentPageLifecycleGeneration; }, set currentPageLifecycleGeneration(value) { currentPageLifecycleGeneration = value; },
            get phase3Runtime() { return phase3Runtime; }, set phase3Runtime(value) { phase3Runtime = value; },
            get phase3RuntimeVideo() { return phase3RuntimeVideo; }, set phase3RuntimeVideo(value) { phase3RuntimeVideo = value; },
            get livePresentationResumeGateActive() { return livePresentationResumeGateActive; }, set livePresentationResumeGateActive(value) { livePresentationResumeGateActive = value; },
            get rendererGeneration() { return rendererGeneration; }, set rendererGeneration(value) { rendererGeneration = value; },
            get runtimeSettings() { return runtimeSettings; }, set runtimeSettings(value) { runtimeSettings = value; },
            get replayDiagnosticBatchInProgress() { return replayDiagnosticBatchInProgress; }, set replayDiagnosticBatchInProgress(value) { replayDiagnosticBatchInProgress = value; },
            get replayDiagnosticBatch() { return replayDiagnosticBatch; }, set replayDiagnosticBatch(value) { replayDiagnosticBatch = value; }
        },
        overlayCore, phase5Tuning, performance, PHASE3_UNTUNED_RUNTIME,
        isEffectiveDisplayActive, getCurrentMainMedia, cleanupOverlay, ensurePhase3Runtime,
        ensureSubtitleGeometryObservers, ensurePlaybackContextObserver,
        observeLivePresentationBatch, publishReplaySchedulerDiagnostic, rememberReplayPendingOwner,
        getPending: () => window.LiveFlowPendingSelection,
        pending: cutover ? window.LiveFlowPendingSelection : undefined,
        privateEntry: privateBridge?.privateEntry
    });

    if (privateBridge) privateBridge.bind({ renderer, content: contentHandoff, document, window, performance,
        scheduler: schedulerRuntimeCore, enabled: () => userEnabled,
        setBinding(mode) { currentChatMode = mode; currentPageRevision = 0; currentPageLifecycleGeneration = 0;
            currentPageKey = `${window.location.origin}${window.location.pathname}${window.location.search}`; },
        onBatch(messages, scope, handle, pendingOwner, productLease) {
            if (handle && contentHandoff.registerBatch(handle)) contentHandoff.processRegisteredBatch(handle, productLease);
            else contentHandoff.processLegacySuccess(messages, pendingOwner, scope, productLease);
        }, setReadIndicatorState });

    if (!cutover) {
    devListen(window,'message', handleReplayDiagnosticScopeOpen);
    window.postMessage({ source: 'liveflow-content-script', type: 'LIVEFLOW_REPLAY_DIAGNOSTIC_SCOPE_HELLO' }, window.location.origin);
    devListen(window,'message', handleInitialContinuation);
    devListen(window,'message', handleReadResult);
    devListen(window,'message', handlePendingOnlyClear);
    devListen(window,'message', handlePageLifecycleInvalidated);
    devListen(window,'message', handleReadLifecycleDiagnostic);
    }
    devListen(window,'yt-navigate-start', handleNavigationStart);
    devListen(window,'yt-navigate-finish', detectPage);
    devListen(window,'yt-page-data-updated', handleNavigation);
    devListen(window,'pagehide', handlePageHide);
    devListen(window,'visibilitychange', handleVisibilityChange);
    devListen(window,'resize', handleGeometryChange);
    devListen(window,'orientationchange', handleGeometryChange);
    devListen(window,'pause', handleReplayMediaContextChange, true);
    devListen(window,'seeking', handleReplayMediaContextChange, true);
    devListen(window,'ratechange', handleReplayMediaContextChange, true);
    if (privateBridge) for (const signal of ['play','playing','seeked','loadedmetadata','loadeddata','canplay','timeupdate','load']) {
        // Notifications only: actual native facts, never event payloads, authorize work.
        devListen(window,signal, () => privateBridge.synchronize(), true);
    }
    devListen(document,'fullscreenchange', handleGeometryChange);
    devListen(window.visualViewport,'resize', handleGeometryChange);
    devListen(window.visualViewport,'scroll', handleGeometryChange);

    devLife?.capture(Object.freeze({dispose:devDispose,status:()=>Object.freeze({disposed:!devLive,listeners:devListeners.length,observers:devObservers.length})}));
    initializePersistentSettings().then(() => {
        if (devLife && !devLive) return;
        if (isYouTubeWatchPage()) detectPage();
    });
    }
    startContent();
})();

}
};const links={"src/acquisition-owner.js":{"./bootstrap-contract.js":"src/bootstrap-contract.js","./epoch-exit-controller.js":"src/epoch-exit-controller.js","./native-facts.js":"src/native-facts.js","./dev-b-authority.js":"src/dev-b-authority.js","./occurrence-provenance.js":"src/occurrence-provenance.js"},"src/bootstrap-contract.js":{},"src/bootstrap-coordinator.js":{"./bootstrap-extractor.js":"src/bootstrap-extractor.js","./bootstrap-contract.js":"src/bootstrap-contract.js"},"src/bootstrap-extractor.js":{},"src/bridge-admission.js":{"./pending-selection.js":"src/pending-selection.js"},"src/chat-frame-role-core.js":{},"src/chat-read-core.js":{},"src/d1-console.js":{},"src/dev-b-authority.js":{"./native-facts.js":"src/native-facts.js","./bootstrap-contract.js":"src/bootstrap-contract.js","./bootstrap-coordinator.js":"src/bootstrap-coordinator.js","./persistent-store.js":"src/persistent-store.js"},"src/dev-b-transport.js":{},"src/dev-d-accounting.js":{"./dev-d-body-guard.js":"src/dev-d-body-guard.js","./chat-read-core.js":"src/chat-read-core.js","./dev-b-transport.js":"src/dev-b-transport.js","./response-body.js":"src/response-body.js"},"src/dev-d-body-guard.js":{"./bootstrap-contract.js":"src/bootstrap-contract.js","./chat-read-core.js":"src/chat-read-core.js"},"src/dev-d-client.js":{"./dev-b-authority.js":"src/dev-b-authority.js","./dev-d-accounting.js":"src/dev-d-accounting.js","./dev-d-reconcile.js":"src/dev-d-reconcile.js","./production-manifest.js":"src/production-manifest.js","./dev-d-response-policy.js":"src/dev-d-response-policy.js","./response-body.js":"src/response-body.js"},"src/dev-d-reconcile.js":{"./chat-read-core.js":"src/chat-read-core.js"},"src/dev-d-response-policy.js":{},"src/dev-full-l1.js":{},"src/diagnostic-scope-core.js":{},"src/epoch-exit-controller.js":{},"src/geometry-adapter.js":{},"src/native-facts.js":{},"src/normal-overlap-policy.js":{"./scheduler-foundations.js":"src/scheduler-foundations.js"},"src/occurrence-provenance.js":{},"src/opportunity-aware-density.js":{"./scheduler-foundations.js":"src/scheduler-foundations.js","./normal-overlap-policy.js":"src/normal-overlap-policy.js","./overlay-core.js":"src/overlay-core.js"},"src/overlay-core.js":{},"src/owner-terminal-link.js":{},"src/pending-selection.js":{"./scheduler-foundations.js":"src/scheduler-foundations.js"},"src/persistent-store.js":{},"src/phase5-tuning.js":{"./normal-overlap-policy.js":"src/normal-overlap-policy.js"},"src/private-lifetime.js":{},"src/private-pending-scope.js":{},"src/production-content.js":{"./chat-read-core.js":"src/chat-read-core.js","./replay-control-plane-core.js":"src/replay-control-plane-core.js","./pending-selection.js":"src/pending-selection.js","./diagnostic-scope-core.js":"src/diagnostic-scope-core.js","./native-facts.js":"src/native-facts.js","./chat-frame-role-core.js":"src/chat-frame-role-core.js","./acquisition-owner.js":"src/acquisition-owner.js","./dev-b-authority.js":"src/dev-b-authority.js","./dev-full-l1.js":"src/dev-full-l1.js","./owner-terminal-link.js":"src/owner-terminal-link.js","./private-pending-scope.js":"src/private-pending-scope.js","./ten-stage-collector.js":"src/ten-stage-collector.js","./private-lifetime.js":"src/private-lifetime.js","./runtime-source-registry.js":"src/runtime-source-registry.js","./production-manifest.js":"src/production-manifest.js","./settings-core.js":"src/settings-core.js","./overlay-core.js":"src/overlay-core.js","./scheduler-foundations.js":"src/scheduler-foundations.js","./normal-overlap-policy.js":"src/normal-overlap-policy.js","./geometry-adapter.js":"src/geometry-adapter.js","./scheduler-runtime.js":"src/scheduler-runtime.js","./phase5-tuning.js":"src/phase5-tuning.js","./opportunity-aware-density.js":"src/opportunity-aware-density.js","./youtube-chat.js":"src/youtube-chat.js"},"src/production-entry.js":{"./settings-core.js":"src/settings-core.js","./overlay-core.js":"src/overlay-core.js","./scheduler-foundations.js":"src/scheduler-foundations.js","./normal-overlap-policy.js":"src/normal-overlap-policy.js","./geometry-adapter.js":"src/geometry-adapter.js","./scheduler-runtime.js":"src/scheduler-runtime.js","./phase5-tuning.js":"src/phase5-tuning.js","./opportunity-aware-density.js":"src/opportunity-aware-density.js","./dev-d-client.js":"src/dev-d-client.js","./d1-console.js":"src/d1-console.js","./youtube-chat.js":"src/youtube-chat.js","./production-content.js":"src/production-content.js"},"src/production-manifest.js":{},"src/replay-control-plane-core.js":{},"src/response-body.js":{},"src/runtime-source-registry.js":{"./scheduler-runtime.js":"src/scheduler-runtime.js","./pending-selection.js":"src/pending-selection.js"},"src/scheduler-foundations.js":{},"src/scheduler-runtime.js":{"./scheduler-foundations.js":"src/scheduler-foundations.js","./pending-selection.js":"src/pending-selection.js","./scheduler-state-machine.js":"src/scheduler-state-machine.js","./geometry-adapter.js":"src/geometry-adapter.js","./normal-overlap-policy.js":"src/normal-overlap-policy.js"},"src/scheduler-state-machine.js":{"./scheduler-foundations.js":"src/scheduler-foundations.js"},"src/settings-core.js":{},"src/ten-stage-collector.js":{},"src/youtube-chat.js":{"./bridge-admission.js":"src/bridge-admission.js"}};const cache=Object.create(null);function load(name){if(cache[name])return cache[name].exports;if(!Object.prototype.hasOwnProperty.call(factories,name))throw new Error("MODULE_UNAVAILABLE");const module={exports:{}};cache[name]=module;factories[name](module,module.exports,request=>{const next=links[name][request];if(!next)throw new Error("MODULE_UNAVAILABLE");return load(next);});return module.exports;}
load("src/production-entry.js");
})();
