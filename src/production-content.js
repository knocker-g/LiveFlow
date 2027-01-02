'use strict';

const core = require('./chat-read-core.js');
const control = require('./replay-control-plane-core.js');
const pending = require('./pending-selection.js');
const scopeCore = require('./evidence-scope-core.js');
const factsCore = require('./native-facts.js');
const frameCore = require('./chat-frame-role-core.js');
const { createSuccessorOwner } = require('./acquisition-owner.js');
const readAuthority = require('./read-authority.js');
const { createOwnerRetirement } = require('./owner-retirement.js');
const { createOwnerTerminalLink } = require('./owner-terminal-link.js');
const { createPrivatePendingScope } = require('./private-pending-scope.js');
const { createPresentationEvidence } = require('./presentation-evidence.js');
const { createPrivateLifetime } = require('./private-lifetime.js');
const { createRuntimeSourceRegistry } = require('./runtime-source-registry.js');
function targetFromURL(raw) {
    try {
        const url = new URL(raw);
        if (url.protocol !== 'https:' || !['www.youtube.com','youtube.com'].includes(url.hostname) || url.port || url.username || url.password) return null;
        if (url.pathname === '/watch') { const values = url.searchParams.getAll('v'); return values.length === 1 && values[0] ? values[0] : null; }
        const match = /^\/live\/([^/]+)$/.exec(url.pathname); return match ? decodeURIComponent(match[1]) : null;
    } catch (_) { return null; }
}

function createProductionBridge({ realm, successor, session }) {
    let self, retirementCoordinator = null;
    // Renderer resource namespace only; never an acquisition/epoch issuer.
    const rendererEpoch = Object.freeze({});
    let hooks, owner = null, port = null, bootstrap = null, ownerPort = null, view = null;
    let registry = null, collector = null, lifetime = null, nativeAdapter = null;
    let pendingObserver = null;
    let productFence = null, productLease = null;
    let route = null, target = null, failed = false, connecting = false, evidenceActive = false, retired = false;
    let request = null, lastMedia = null, lastGeometry = null;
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
    const originalItems = new WeakMap(), attemptBindings = new WeakMap(), keptPayloads = new WeakSet();
    const noQueue = Object.freeze([]);
    const fault = () => { evidenceActive = false; registry?.disable(); };
    function requestDrain() {
        if (!evidenceActive || drainQueued || typeof realm.queueMicrotask !== 'function') return;
        const activities = ownerPort?.localReadActivities;
        const activity = activities?.registerDrain();
        drainQueued = true;
        try {
            realm.queueMicrotask(() => activities.runDrain(activity, () => { drainQueued = false; drain('DEFERRED_DRAIN'); }));
        } catch (error) { activities?.fail(); throw error; }
    }
    function proof(kind, value) { if (evidenceActive) { collector.observe(kind, value); requestDrain(); } }
    function drain(entry = 'BRIDGE_DRAIN') {
        if (ownerPort?.isProofDelivering() || hooks?.content.isProofDelivering() || hooks?.renderer.isProofDelivering()) return;
        if (!evidenceActive) return;
        try {
            if (ownerPort?.isProvenanceDelivering()) { requestDrain(); return; }
            registry.drain(entry);
            for (const identity of registry.sources()) if (registry.generation(identity)?.phase === 'FINALIZED') registry.release(identity);
            lifetime.archives(); lifetime.owner();
        } catch (_) { fault(); }
    }
    const privateEntry = Object.freeze({
        // B1 observes established Product invalidation only. It does not sample
        // Native Facts, cancel an Owner, or interpret evidence retirement.
        isProductInvalidated: lease => owner?.status().phase === 'TERMINAL' ||
            !view?.resolveProductLease(lease),
        resolveProductLease: lease => view?.resolveProductLease(lease) || null,
        isProductCurrent(lease) {
            const association = view?.resolveProductLease(lease);
            return Boolean(association && view.presentationWorkAllowed(lease) &&
                owner?.isProductPresentationCurrent(lease) === true &&
                view.resolveProductLease(lease) === association && view.presentationWorkAllowed(lease));
        },
        // A comment from the memory of the page. It has no origin in an answer that is read now, and never gets one.
        markKept(payload) { keptPayloads.add(payload); },
        withProductReceiver: (lease, operation) => view?.withProductReceiver(lease, operation),
        withPresentationCleanup: (lease, operation) => view?.withPresentationCleanup(lease, operation) ||
            Object.freeze({ status: 'NOT_APPLIED_UNKNOWN' }),
        recognizeBatch: handle => ownerPort?.recognizeBatch(handle) || null,
        recognizeOccurrence: value => ownerPort?.recognizeOccurrence(value) || null,
        claimBatch: handle => ownerPort?.claimBatch(handle) === true,
        isCurrent: identity => ownerPort?.isCurrent(identity) === true,
        onDisposition(identity, event, value) {
            if (event.item) originalItems.set(event.item, { source: ownerPort.recognizeOccurrence(event.occurrence), proof: value, identity });
            if (evidenceActive) registry.observeContent(value);
        }
    });
    const rendererObserver = Object.freeze({
        onCommit(_identity, value) { if (evidenceActive) registry.observeRenderer(value); },
        onTerminal(_identity, _outcome, _cancel, value) { if (evidenceActive) registry.observeRenderer(value); },
        onFault() { fault(); }
    });
    function createRuntime(options) {
        if (!registry) return null;
        const schedule = options.scheduleOneShot;
        if (!productFence || productFence.participates() !== true) return null;
        const actualOptions = { ...options, productMutationFence: productFence, prepareLaunch,
            allowScheduler:()=>owner?.allowScheduler()===true,
            observe(event) { pendingObserver?.(event); options.observe?.(event); }, scheduleOneShot(callback, delay) {
            return schedule((...args) => { drain('TIMER_BEFORE'); try { return callback(...args); } finally { drain('TIMER_AFTER'); } }, delay);
        } };
        drain();
        const result = registry.create(actualOptions);
        return result?.runtime || null;
    }
    function connectOwner(portValue) {
        ownerPort = portValue;
        registry = createRuntimeSourceRegistry({ owner: portValue.readLifetime().owner, kept: payload => keptPayloads.has(payload),
            onProof(kind, value) {
                if (kind === 'item') {
                    const event = registry.itemSource.recognize(value)?.event;
                    if (event?.type === 'LAUNCH_REQUESTED') {
                        const original = originalItems.get(event.item);
                        request = event;
                        const receipt = original && hooks.content.recognizeProof(original.proof);
                        if (receipt?.state === 'FINAL_DELIVERED') attemptBindings.set(event.attempt, original);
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
        collector = createPresentationEvidence({ core, ownerPort: portValue, retirement });
        for (const [kind, source] of [['content',contentSource],['item',registry.itemSource],
            ['evaluation',registry.evaluationSource],['renderer',rendererSource]])
            if (!collector.bindSource(kind, source)) { fault(); return; }
        lifetime = createPrivateLifetime({ collector, ownerPort: portValue, pendingView: view });
        if (!lifetime || !registry.connect({ content: hooks.content, renderer: hooks.renderer, collector })) { fault(); return; }
        evidenceActive = true;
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
            if (!(readAuthority.recognizeSample(nativeAdapter,sample))) { return; }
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
            const scopePort = createPrivatePendingScope({ document: hooks.document, route, targetId: target, lifecycle: readAuthority.inspect(successor.candidate).epoch, revision: readAuthority.inspect(successor.candidate).epoch,
                pending, scopeCore, terminalPath: 'DEFERRED_PRIVATE', runtimeGenerations: true,
                readRuntimeCoverage: () => registry?.status().state === 'OBSERVING',
                createRuntime: settings => { pendingObserver = settings.observe; productFence = settings.productMutationFence; return sourceRuntime; } });
            if (retired) return;
            if (!scopePort) { failed = true; return; }
            const terminalLink = createOwnerTerminalLink({ document: hooks.document, route, port });
            owner = createSuccessorOwner({ sourceObservation: session.observation, terminalNotice: terminalLink.producer, document: hooks.document, route,
                readFacts: ()=>readAuthority.ownerFacts(successor.candidate,()=>sourceRuntime.status().pendingCount),
                clock: { now: () => hooks.performance.now() }, timers: { setTimeout: scheduleReadCallback, clearTimeout: clearReadCallback },
                entropy: bytes => realm.crypto.getRandomValues(bytes), AbortController: realm.AbortController,
                transport: session.transport, core, control,
                readPendingCount: () => sourceRuntime.status().pendingCount,
                pendingScopePort: { connect(binding, value) {
                    view = scopePort.connect(binding,value);
                    return view && Object.freeze({ ...view, terminal: view.requestTerminal });
                } },
                provenance: { connect: connectOwner, onParserAudit: (_event,value) => proof('audit',value),
                    onTemporalTransition: (_event,value) => proof('transition',value), onDisposition: (_event,value) => proof('temporal',value) },
                onPins(told) { if (!retired) hooks.onPins?.(told); },
                onBatch(messages, scope, handle, lease) {
                    productLease = lease;
                    retirementCoordinator?.bindLease(lease);
                    const association = view?.resolveLease(view.lease(scope));
                    hooks.onBatch(messages, scope, handle, association?.pendingOwner, lease);
                } }, successor.localTicket);
            if (retired) { owner?.cancel(); return; }
            if (!owner) { failed = true; return; }
            lastMedia = sampleMedia(sample);
            lastGeometry = geometryValues(sample);
            if (hooks.renderer.currentDocument() !== hooks.document) throw Error('RENDERER_DOCUMENT_MISMATCH');
            retirementCoordinator = createOwnerRetirement({ owner, ownerPort, scopeView:view, scopeBinding:ownerPort.readLifetime().binding, document:hooks.document, route, renderer:hooks.renderer, rendererEpoch, closeBridge:()=>{session.dispose(); self.retire();}, rendererState:hooks.renderer.currentState(), queue:()=>registry.pendingRuntime.queue.snapshot() });
            readAuthority.bindOwner(successor.candidate,ownerPort.readLifetime().owner);
            session.bind(self, retirementCoordinator, ownerPort);
            if (retired) return;
            if (typeof realm.MutationObserver === 'function') {
                mediaObserver = new realm.MutationObserver(() => synchronize());
                if (retired) { mediaObserver.disconnect(); return; }
                mediaObserver.observe(sample.facts.player.value,{attributes:true,attributeFilter:['class']});
            }
        } catch (_) { failed = true; fault(); }
    }
    function sampleMedia(sample) {
        const facts = sample?.facts;
        if (!facts || !(readAuthority.recognizeSample(nativeAdapter,sample))) return null;
        const fields = ['video','mode','visible','ready','adActive','seeking','paused','rate'];
        if (fields.some(key => facts[key]?.state !== 'KNOWN')) return null;
        return fields.map(key => facts[key].value);
    }
    let pendingPermit=null, pendingAdmission=null;
    function dispatch() {
        if (retired) return;
        construct();
        if (retired || !owner || failed || bootstrap) { return; }
        if (retired) return;
        bootstrap = pendingPermit || owner.openBootstrap(port);pendingPermit=null;
        if (retired || !bootstrap) { return; }
        const permit = bootstrap.consumePermit({ operationId: bootstrap.operationId, route });
        if (retired) return;
        if(permit==='WAIT_MEDIA'){pendingPermit=bootstrap;bootstrap=null;return;}
        if (permit !== true) { failed = true; return; }
        const nativeMode = bootstrap.takeModeCorroboration();
        if (retired) return;
        if (nativeMode !== 'live' && nativeMode !== 'replay') { bootstrap.lost(); failed = true; return; }
        try { port.postMessage({ kind: 'EXTRACT_V2', operationId: bootstrap.operationId, nativeMode }); }
        catch (_) { bootstrap.lost(); failed = true; }
    }
    function start() {
        if (retired || failed || !hooks) return;
            if (connecting) { synchronize(); return; }
            const info=readAuthority.inspect(successor.candidate); if (!info) { failed=true; return; }
            connecting=true; route=info.route; target=info.targetId; nativeAdapter=info.adapter;
            port=Object.freeze({ disconnect() { readAuthority.retire(successor.candidate); },
                postMessage(request) {
                    if (request.kind!=='EXTRACT_V2') throw Error('S1_FIXED_OPERATION_ONLY');
                    const packet=readAuthority.envelope(successor.candidate,request.operationId);
                    if(!packet||!readAuthority.admissionBootstrapAllowed(successor.candidate)){if(readAuthority.discardAcceptedAdmission(successor.candidate))owner.cancel();bootstrap.lost();return;}
                    const startup=bootstrap;
                    void session.prepareTransport(()=>!retired&&!failed&&bootstrap===startup).then(enrolled=>{
                    if(!enrolled||retired||failed||bootstrap!==startup){startup.lost();if(!retired)owner.cancel();return;}
                    function finishAdmission(){
                    if(retired||failed||bootstrap!==startup)return;
                    if(startup.waitingForLiveMedia()){pendingAdmission=finishAdmission;return;}
                    const accepted=startup.receive(packet);
                    if(!accepted)owner.cancel();
                    if(accepted&&session.confirmAdmission()!==true){
                        readAuthority.discardAcceptedAdmission(successor.candidate);
                        owner.cancel();return;
                    }
                    if(accepted)hooks.setReadIndicatorState('active');drain();}
                    finishAdmission();
                    }).catch(()=>{startup.lost();if(!retired)owner.cancel();});
                } });
            dispatch();
    }
    function synchronize() {
        if (retired || failed) return;
        if (!owner) { start(); return; }
        try {
            owner.synchronize();
            if(owner.allowScheduler())registry?.pendingRuntime.resumeArms();
            if (owner.status().phase === 'TERMINAL') mediaObserver?.disconnect();
            if((pendingPermit||pendingAdmission)&&(retired||failed||owner.status().phase==='TERMINAL')){pendingAdmission=null;pendingPermit=null;return;}
            if(pendingAdmission){const finish=pendingAdmission;pendingAdmission=null;finish();}
            if (!bootstrap) dispatch();
        } finally { drain(); }
    }
    function fenceClosedReplayTransport(channel){
        if (retired || failed || !ownerPort || !owner || !retirementCoordinator || !registry) {
            return false;
        }
        const token = ownerPort.fenceClosedReplayTransport(channel);
        if (!token) return false;
        mediaObserver?.disconnect();
        ownerPort.retireLiveFencedPresentation(token);
        return retirementCoordinator.endFencedPresentation(token, () => !drainQueued && !readCallbacks.size &&
            registry.pendingRuntime.fencedCallbacksQuiescent()) ? token : null;
    }
    // A play and the end of a seek are not asked about, so the next pause or seek looks like the last one: `held` is for these two, each of which counts.
    function mediaChanged(held) {
        synchronize();
        const sample = nativeAdapter?.readFacts();
        const value = sampleMedia(sample);
        if (!value) return false;
        const changed = lastMedia && value.some((field,i) => field !== lastMedia[i]); lastMedia = value;
        return Boolean(changed || (held && ['live', 'replay'].includes(sample.facts.mode.value) &&
            (sample.facts.seeking.value === true || sample.facts.paused.value === true)));
    }
    function geometryChanged() {
        synchronize();
        const sample = nativeAdapter?.readFacts();
        if (!(readAuthority.recognizeSample(nativeAdapter,sample))) return false;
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
        if (keptPayloads.has(entry)) return hooks.renderer.prepareDanmaku(entry.message, entry.generation, entry.video, geometry,
            entry.settingsSnapshot, hooks.renderer.keptLease, entry.productLease);
        const event = request, original = event && attemptBindings.get(event.attempt);
        let evidenceLease = null;
        try {
            if (original && event.item.payload === entry) evidenceLease = hooks.renderer.registerAttempt(
                original.source.association.scope, original.source.association.pendingOwner, event.attempt);
        } catch (_) {
            fault();
        }
        const prepared = hooks.renderer.prepareDanmaku(entry.message, entry.generation, entry.video, geometry,
            entry.settingsSnapshot, evidenceLease, entry.productLease);
        return prepared && Object.freeze({ ...prepared, start() { try { return prepared.start(); } finally { const proof=hooks.renderer.proofForAttempt(event?.attempt); if (proof) registry.observeRenderer(proof); } } });
    }
    return self = Object.freeze({ privateEntry, rendererObserver, createRuntime, start, synchronize, mediaChanged, geometryChanged, fenceClosedReplayTransport, transportFenced:token=>ownerPort.transportFenced(token), resumeFencedTransport(token){
        const sample=nativeAdapter?.readFacts(), player=sample?.facts?.player?.value;
        if(!player||!readAuthority.recognizeSample(nativeAdapter,sample))return false;
        mediaObserver?.observe(player,{attributes:true,attributeFilter:['class']});
        return retirementCoordinator.resumeFencedPresentation(token);
    },
        noteObservation:value=>owner?.noteObservation(value), allowRead:()=>owner?.allowRead()===true,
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
        observeDetached(value) { if (evidenceActive) { registry.observeDetached(value); requestDrain(); } },
        recognizeAttempt(scope, pendingOwner, attempt) {
            const original = attemptBindings.get(attempt);
            return original?.source?.association.scope === scope && original.source.association.pendingOwner === pendingOwner;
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
    });
}

module.exports = Object.freeze({createProductionBridge});
