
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
                        drain('READ_TIMER_BEFORE');
                        try { returned = callback(); }
                        finally {
                            drain('READ_TIMER_AFTER');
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
    const upstreamReport = successor ? (stage, result, reason) => {
        try { dev?.diagnose?.(stage, result, reason); } catch {}
    } : undefined;
    const noQueue = Object.freeze([]);
    const fault = () => { diagnosticActive = false; registry?.disable(); };
    function requestDrain() {
        if (!diagnosticActive || drainQueued || typeof realm.queueMicrotask !== 'function') return;
        const activities = ownerPort?.localReadActivities;
        const activity = activities?.registerDrain();
        drainQueued = true;
        try {
            realm.queueMicrotask(() => activities.runDrain(activity, () => { drainQueued = false; drain('DEFERRED_DRAIN'); }));
        } catch (error) { activities?.fail(); throw error; }
    }
    function proof(kind, value) { if (diagnosticActive) { collector.observe(kind, value); requestDrain(); } }
    function drain(entry = 'BRIDGE_DRAIN') {
        if (ownerPort?.isProofDelivering() || hooks?.content.isProofDelivering() || hooks?.renderer.isProofDelivering()) return;
        if (!diagnosticActive) return;
        try {
            if (ownerPort?.isProvenanceDelivering()) { requestDrain(); return; }
            registry.drain(entry);
            for (const identity of registry.sources()) if (registry.generation(identity)?.phase === 'FINALIZED') registry.release(identity);
            lifetime.archives(); lifetime.owner();
        } catch (_) { fault(); }
    }
    const privateEntry = Object.freeze({
        ...(successor ? {devFault(reason){upstreamReport('CONTENT_FIRST_FAULT','DENIED_POLICY',reason);}} : {}),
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
            ...(successor?{allowDScheduler:()=>owner?.allowDScheduler()===true}:{}),
            observe(event) { pendingObserver?.(event); options.observe?.(event); }, scheduleOneShot(callback, delay) {
            return schedule((...args) => { drain('TIMER_BEFORE'); try { return callback(...args); } finally { drain('TIMER_AFTER'); } }, delay);
        } };
        drain();
        const result = registry.create(actualOptions);
        return result?.runtime || null;
    }
    function connectOwner(portValue) {
        ownerPort = portValue;
        registry = createRuntimeSourceRegistry({ owner: portValue.readLifetime().owner, devReconcileAttempts:!!successor, devReport:upstreamReport,
            onProof(kind, value) {
                if (kind === 'item') {
                    const event = registry.itemSource.recognize(value)?.event;
                    if (event?.type === 'LAUNCH_REQUESTED') {
                        const original = originalItems.get(event.item);
                        request = event;
                        const receipt = original && hooks.content.recognizeProof(original.proof);
                        if (receipt?.state === 'FINAL_DELIVERED') attemptBindings.set(event.attempt, original);
                        else if (upstreamReport) upstreamReport('ATTEMPT_BINDING','DENIED_POLICY',!original?'ORIGINAL_ITEM_MISSING':
                            !receipt?'CONTENT_PROOF_MISSING':receipt.state==='PENDING'?'CONTENT_PROOF_PENDING':'CONTENT_PROOF_UNKNOWN');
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
        collector = createTenStageCollector({ core, ownerPort: portValue, retirement, devReport:upstreamReport });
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
            owner = factory({ dObservation:successor?dev?.observation:undefined,dReport: successor?dev?.diagnose:null, gateA: parentGate, terminalNotice: terminalLink.producer, diagnostic, document: hooks.document, route, nativeFacts: successor?null:{ adapter: nativeAdapter }, readFacts: successor?()=>devAuthority.ownerFacts(successor.candidate,()=>sourceRuntime.status().pendingCount):undefined, replayAssociationPolicy, liveAssociationPolicy,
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
                devClosure = createFullL1({ owner, ownerPort, scopeView:view, scopeBinding:ownerPort.readLifetime().binding, document:hooks.document, route, renderer:hooks.renderer, rendererEpoch, closeBridge:()=>{dev.disposeA(); self.retire();}, report:successor?dev.diagnose:undefined, rendererState:hooks.renderer.devState(), queue:()=>registry.pendingRuntime.queue.snapshot() });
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
        if (!successor && !hooks.enabled()) return;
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
                    if(!packet||!devAuthority.admissionBootstrapAllowed(successor.candidate)){if(devAuthority.discardAcceptedAdmission(successor.candidate))owner.cancel();dev?.diagnose?.('OWNER_ADMISSION','DENIED_POLICY','DELIVERY_LOST');bootstrap.lost();return;}
                    const startup=bootstrap;
                    void dev.prepareTransport(()=>!retired&&!failed&&bootstrap===startup).then(enrolled=>{
                    if(!enrolled||retired||failed||bootstrap!==startup){startup.lost();if(!retired)owner.cancel();return;}
                    const accepted=startup.receive(packet);
                    if(!accepted)owner.cancel();
                    if(accepted&&dev?.confirmAdmission?.()!==true){
                        devAuthority.discardAcceptedAdmission(successor.candidate);
                        dev?.diagnose?.('OWNER_ADMISSION','DENIED_POLICY','SOURCE_ADMISSION_NOT_CONFIRMED');
                        owner.cancel();return;
                    }
                    dev?.diagnose?.('OWNER_ADMISSION',accepted?'PASS':'DENIED_POLICY',accepted?'NONE':'BOOTSTRAP_INVALID');if(accepted)hooks.setReadIndicatorState('active');drain();
                    }).catch(()=>{startup.lost();if(!retired)owner.cancel();});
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
            if(successor&&owner.allowDScheduler())registry?.pendingRuntime.resumeArms();
            if (owner.status().phase === 'TERMINAL') mediaObserver?.disconnect();
            if (!bootstrap) dispatch();
        } finally { drain(); }
    }
    function fenceClosedReplayTransport(channel){
        if (retired || failed || !ownerPort || !owner || !devClosure || !registry) {
            dev?.diagnose?.('R7_LOCAL','DENIED_POLICY','R7_BRIDGE_INELIGIBLE');
            return false;
        }
        const token = ownerPort.fenceClosedReplayTransport(channel);
        if (!token) return false;
        mediaObserver?.disconnect();
        ownerPort.retireLiveFencedPresentation(token);
        return devClosure.endFencedPresentation(token, () => !drainQueued && !readCallbacks.size &&
            registry.pendingRuntime.fencedCallbacksQuiescent()) ? token : null;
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
        } catch (_) {
            upstreamReport?.('ATTEMPT_REGISTRATION','DENIED_POLICY','ATTEMPT_REGISTRATION_THROW');
            fault();
        }
        if (upstreamReport && !diagnosticLease) {
            upstreamReport('DIAGNOSTIC_LEASE','DENIED_POLICY','DIAGNOSTIC_LEASE_MISSING');
            upstreamReport('ATTEMPT_BINDING','DENIED_POLICY',!event?'REQUEST_MISSING':
                event.item.payload!==entry?'REQUEST_ITEM_MISMATCH':!original?'ATTEMPT_BINDING_MISSING':'DIAGNOSTIC_LEASE_MISSING');
        }
        const prepared = hooks.renderer.prepareDanmaku(entry.message, entry.generation, entry.video, geometry,
            entry.settingsSnapshot, diagnosticLease, entry.productLease);
        return prepared && Object.freeze({ ...prepared, start() { try { return prepared.start(); } finally { const proof=hooks.renderer.proofForAttempt(event?.attempt); if (proof) registry.observeRenderer(proof); } } });
    }
    return self = Object.freeze({ privateEntry, rendererObserver, createRuntime, start, synchronize, mediaChanged, geometryChanged, fenceClosedReplayTransport, transportFenced:token=>ownerPort.transportFenced(token), resumeFencedTransport(token){
        const sample=nativeAdapter?.readFacts(), player=sample?.facts?.player?.value;
        if(!player||!devAuthority.recognizeSample(nativeAdapter,sample))return false;
        mediaObserver?.observe(player,{attributes:true,attributeFilter:['class']});
        return devClosure.resumeFencedPresentation(token);
    },
        devIsSuccessor:!!successor, noteDObservation:value=>owner?.noteDObservation(value), allowDRead:()=>owner?.allowDRead()===true, devMeta:()=>({owner,ownerPort,view,route,target,devClosure,renderer:hooks.renderer}),
        rendererEpoch,
        ownsRendererLease(epoch, lease, association) {
            return epoch === rendererEpoch && Boolean(association && view?.resolveProductLease(lease) === association);
        },
        cleanupPresentation(renderer, management = false) {
            if (productLease && view?.resolveProductLease(productLease) && owner?.status().phase !== 'TERMINAL')
                return renderer.cleanupPresentation(productLease, management);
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
