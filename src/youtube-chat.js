(function () {
    // For each Document: its clock for live videos, and the place that the display of before had learned.
    const livePages = new WeakMap();
    // Private ownership namespaces. These objects are never page acquisition grants.
    const rendererStates = new WeakMap(), rendererEpochs = new WeakMap(), rendererResources = new WeakMap();
    const rendererScopes = new WeakMap(), rendererCleanupDepth = new WeakMap();
    // Import-only private seam. The browser path below composes this same renderer
    // over its original lexical state, without a lifecycle observer.
    function createRenderer(dependencies) {
        const { createMissingSign } = require('./missing-image.js');
        const { state: inputState, document, window, performance, overlayCore, schedulerFoundations,
            geometryCore, phase5Tuning, PHASE3_UNTUNED_RUNTIME, isEffectiveDisplayActive,
            getCurrentMainMedia, ensureSubtitleGeometryObservers, disconnectSubtitleGeometryObservers,
            observer, recognizeAttempt, runtimeObserver,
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
        // A cancelled animation gets a new promise that never settles. The browser would keep it, with the comment it
        // moved, for as long as the page is open.
        function cancelAnimation(animation) {
            if (!animation) return;
            animation.cancel();
            try { animation.effect = null; } catch { /* It only stays in memory. */ }
        }
        const productRecordOwner = Symbol('original-renderer-product-record');
        const faults = new Set();
        const nativeThen = Promise.prototype.then;
        let currentAttempt = null;
        const keptLease = Object.freeze({});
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
        function prepareDanmaku(message, generation, video, proof, settings, evidenceLease, productLease) {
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
                cleanupAttempted: false, cleanupError: null, cleanupThrew: false, cancelIssued: false, image: null,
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
                    releaseImage();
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
                    releaseImage();
                    let primary, threw = false;
                    try {
                        if (attempt.record?.animation && !attempt.cancelIssued) {
                            attempt.cancelIssued = true;
                            cancelAnimation(attempt.record.animation);
                        }
                    } catch (error) { primary = error; threw = true; }
                    try { attempt.clean(); } catch (error) { if (!threw) { primary = error; threw = true; } }
                    if (threw) throw primary;
                    return status();
                }
            };
            let used = false;
            // Image work never changes the outcome of the text animation.
            function releaseImage() { try { attempt.image?.release(); } catch { /* The text path continues. */ } }
            function launchImage() {
                try {
                    dependencies.images?.launched(attempt, () => ({
                        current: attempt.current(), launchConfirmed: attempt.queueConfirmed,
                        active: attempt.visibleActive && attempt.nativeReturned && !attempt.cleanupAttempted && attempt.node.isConnected === true,
                        settings: state.runtimeSettings
                    }));
                } catch { /* The text path continues. */ }
            }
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
                        const result = renderDanmaku(message, generation, video, proof, settings, evidenceLease, productLease, attempt);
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
                markQueueConfirmed() { attempt.queueConfirmed = true; launchImage(); }, status
            });
        }
        function latchFault(reason) {
            faults.add(reason);
        }
        function issuedProof() {
            if (proofCount < Number.MAX_SAFE_INTEGER) proofCount++; else latchFault('PROOF_COUNTER_OVERFLOW');
        }
        function fault(identity, reason) {
            if (!observed) return;
            const first = !faults.has(reason);
            latchFault(reason);
            if (first && typeof observer?.onFault === 'function') {
                try { observer.onFault(identity, reason); } catch (_) { latchFault('FAULT_RECEIVER_FAILED'); }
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
            if (records.size >= overlayCore.DANMAKU_ACTIVE_CEILING) { fault(identity, 'REGISTRY_EXHAUSTED'); return null; }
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
            if (previousDelivery) latchFault('PROOF_REENTRANT');
            try {
                const returned = record.managementCleanup
                    ? observer.onTerminal(record.identity, record.settlement, record.cancel, proof, true)
                    : observer.onTerminal(record.identity, record.settlement, record.cancel, proof);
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
            if (previousDelivery) latchFault('PROOF_REENTRANT');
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
            if (proofDelivering) latchFault('PROOF_REENTRANT');
            const previous = currentAttempt;
            const lease = args[5];
            // Shown from the memory of the page: no evidence is owed. The product attempt around it still follows its node and its Animation to the end.
            if (lease === keptLease) {
                currentAttempt = null;
                try { return renderDanmakuImpl(...args); } finally { currentAttempt = previous; }
            }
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
            if (proofDelivering) latchFault('PROOF_REENTRANT');
            try {
                state.rendererGeneration += 1;
                forgetRooms();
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
                        cancelAnimation(animation);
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

        function cleanupPresentation(productLease, management = false) {
            if (typeof withPresentationCleanup !== 'function') return Object.freeze({ status: 'NOT_APPLIED_UNKNOWN' });
            const association = typeof resolveProductLease === 'function' ? resolveProductLease(productLease) : null;
            if (!association || !scopeOwned(association.scope) ||
                (typeof dependencies.ownsRendererLease === 'function' &&
                    dependencies.ownsRendererLease(epoch, productLease, association) !== true))
                return Object.freeze({ status: 'NOT_APPLIED_UNKNOWN' });
            return withPresentationCleanup(productLease, () => cleanupTransaction(() => {
                state.rendererGeneration += 1;
                forgetRooms();
                state.subtitleGeometryAdapter?.markDirty(geometryCore.DIRTY_SIGNALS.VIDEO_GEOMETRY);
                state.activeDanmaku.forEach(({ animation, node }, token) => {
                    const value = state.activeDanmaku.get(token), product = originalProductAttempt(token, value);
                    if (!entryOwned(value)) { fault(null, 'PRODUCT_OWNERSHIP_UNKNOWN'); return; }
                    if (product) {
                        if (management && product.observation) product.observation.managementCleanup = true;
                        product.abort();
                        return;
                    }
                    if (value.productAttempt || value[productRecordOwner]) { fault(null, 'PRODUCT_OWNERSHIP_UNKNOWN'); return; }
                    const record = records?.get(token);
                    if (record) record.cancel = 'THREW';
                    cancelAnimation(animation);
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

        // A box of a known size inside the overlay. What is seen of it tells how the player is scaled, whoever scales it and wherever.
        const rulerLength = 1000, rulers = new WeakMap();
        function attachOverlay(player, productLease) {
            if (rendererCleanupDepth.get(document)) return false;
            if (!player) return false;

            if (state.overlayRoot?.isConnected && state.overlayRoot.parentElement === player &&
                state.overlaySurface?.isConnected && state.overlaySurface.parentElement === state.overlayRoot &&
                rulers.get(state.overlayRoot)?.parentElement === state.overlayRoot) return true;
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
            const ruler = document.createElement('div');
            ruler.style.cssText = `position:absolute;left:0;top:0;width:${rulerLength}px;height:${rulerLength}px;visibility:hidden;pointer-events:none;`;
            rulers.set(state.overlayRoot, ruler);
            state.overlayRoot.appendChild(ruler);
            state.overlayRoot.appendChild(state.overlaySurface);
            player.appendChild(state.overlayRoot);
            ensureSubtitleGeometryObservers(player);
            state.subtitleGeometryAdapter?.markDirty(geometryCore.DIRTY_SIGNALS.VIDEO_GEOMETRY);
            return true;
        }

        const surfaceKeys = ['left', 'top', 'width', 'height'];
        // A layout unit. Smaller differences are arithmetic noise, not a resize.
        const surfaceTolerance = 1 / 64;
        const appliedSurfaces = new WeakMap();
        // The size of the letters and rows belongs to the surface as it was placed, and is never changed under running comments.
        let surfaceSize = 'USUAL';
        // One source for the candidate and for the launch. A size chosen by hand is what the user chose, on every surface.
        const metricsOf = settings => surfaceSize === 'SMALL' && settings?.fontSizeMode !== 'manual' ? window.LiveFlowPhase5Tuning.SMALL_SURFACE_METRICS : phase5Tuning;
        // A small picture, with letters that the program chose. In a live chat the size at which the usual rows are kept counts too. A mode that is not known is none.
        const hasOneRowCards = settings => settings?.fontSizeMode !== 'manual' &&
            (state.currentChatMode === 'replay' ? surfaceSize === 'SMALL' : state.currentChatMode === 'live' && surfaceSize !== 'USUAL');

        // The player as the boxes around it show it now, measured with the ruler that lies in the overlay itself.
        function readPlayerSpace(player) {
            const root = state.overlayRoot, ruler = rulers.get(root);
            if (!root?.isConnected || root.parentElement !== player || ruler?.parentElement !== root) return null;
            const rect = player.getBoundingClientRect(), space = overlayCore.createPlayerSpace(rect, ruler.getBoundingClientRect(), rulerLength);
            return space && { rect, x: space.x, y: space.y, toLocal: space.toLocal };
        }
        function readVideoSurface(media, space = readPlayerSpace(media.player)) {
            return space && overlayCore.calculateVideoSurfaceRect(space.toLocal(space.rect), space.toLocal(media.video.getBoundingClientRect()));
        }

        // The layer of the comments at the place it really has, for what is laid over the drawing alone.
        function surfaceFrame() {
            const player = state.overlayRoot?.parentElement, applied = appliedSurfaces.get(state.overlaySurface);
            const space = player && applied && state.overlaySurface.parentElement === state.overlayRoot ? readPlayerSpace(player) : null;
            return space && { surface: state.overlaySurface, player, space, left: applied.rect.left, top: applied.rect.top };
        }

        // The browser may round a length when it serializes it. The numbers decide
        // whether the surface moved; the text read back after the write only shows
        // whether another writer changed the style since then.
        function isAppliedSurfaceCurrent(surfaceRect) {
            const applied = appliedSurfaces.get(state.overlaySurface);
            return applied !== undefined &&
                surfaceKeys.every(key => Math.abs(applied.rect[key] - surfaceRect[key]) < surfaceTolerance &&
                    state.overlaySurface.style[key] === applied.style[key]);
        }

        // A change of the surface below two pixels does not move it under running comments; they and the new ones share it.
        const surfaceStep = 2;
        const surfaceApart = (a, b) => surfaceKeys.some(key => Math.abs(a[key] - b[key]) >= surfaceStep);
        function surfaceInUse(surfaceRect) {
            const applied = state.activeDanmaku.size > 0 && surfaceRect ? appliedSurfaces.get(state.overlaySurface) : null;
            return applied && !surfaceApart(applied.rect, surfaceRect) && isAppliedSurfaceCurrent(applied.rect) ? applied.rect : surfaceRect;
        }
        function movedSurface() {
            const applied = state.activeDanmaku.size > 0 && state.overlayRoot?.isConnected ? appliedSurfaces.get(state.overlaySurface) : null;
            const media = applied && !rendererCleanupDepth.get(document) ? getCurrentMainMedia() : null;
            const rect = media ? readVideoSurface(media) : null;
            return rect && surfaceApart(applied.rect, rect) ? rect : null;
        }
        // One timer at most. A size that still changes is looked at again, ten times at most.
        let surfaceTimer = null, surfaceSeen = null, surfaceLooks = 0;
        function noteSurface() {
            if (surfaceTimer !== null || typeof dependencies.scheduleSurface !== 'function') return;
            surfaceSeen = movedSurface(); surfaceLooks = 0;
            if (surfaceSeen) surfaceTimer = dependencies.scheduleSurface(settleSurface, 200);
        }
        function settleSurface() {
            surfaceTimer = null;
            const rect = movedSurface();
            if (!rect) return;
            if (++surfaceLooks < 10 && surfaceApart(rect, surfaceSeen)) {
                surfaceSeen = rect; surfaceTimer = dependencies.scheduleSurface(settleSurface, 200);
                return;
            }
            renewSurface();
        }
        // Ends the running comments and advances the rendering generation. The waiting comments of this video stay, with their age.
        // Not a lifecycle cleanup: an ad, a seek, a pause, a navigation and a lost source keep their own path, which drops them.
        function renewSurface() {
            cleanupTransaction(() => {
                const before = state.rendererGeneration, video = getCurrentMainMedia()?.video;
                state.rendererGeneration += 1;
                forgetRooms();
                state.subtitleGeometryAdapter?.markDirty(geometryCore.DIRTY_SIGNALS.VIDEO_GEOMETRY);
                for (const [token, value] of [...state.activeDanmaku]) {
                    const product = originalProductAttempt(token, value);
                    if (!entryOwned(value)) { fault(null, 'PRODUCT_OWNERSHIP_UNKNOWN'); continue; }
                    if (product) { product.abort(); continue; }
                    if (value.productAttempt || value[productRecordOwner]) { fault(null, 'PRODUCT_OWNERSHIP_UNKNOWN'); continue; }
                    const record = records?.get(token);
                    if (record) record.cancel = 'THREW';
                    cancelAnimation(value.animation);
                    if (record) record.cancel = value.animation ? 'ISSUED_RETURNED' : 'NONE';
                    value.node?.remove();
                    state.activeDanmaku.delete(token);
                }
                state.laneStates = [];
                if (records) for (const record of records.values()) confirmCleanup(record);
                for (const { payload } of state.phase3Runtime?.queue.snapshot() ?? [])
                    if (payload?.generation === before && payload.video === video) payload.generation = state.rendererGeneration;
            });
        }

        function applyOverlaySurfaceRect(surfaceRect) {
            if (!state.overlayRoot?.isConnected || !state.overlaySurface?.isConnected || !surfaceRect ||
                ![surfaceRect.left, surfaceRect.top, surfaceRect.width, surfaceRect.height].every(Number.isFinite) ||
                surfaceRect.width <= 0 || surfaceRect.height <= 0) return false;
            // Never move the surface under active danmaku.
            if (state.activeDanmaku.size > 0) return isAppliedSurfaceCurrent(surfaceRect);
            surfaceSize = window.LiveFlowPhase5Tuning?.nextSurfaceSize(surfaceRect.height, surfaceSize, state.currentChatMode === 'replay') ?? 'USUAL';
            const rect = {}, style = {};
            for (const key of surfaceKeys) {
                rect[key] = surfaceRect[key];
                state.overlaySurface.style[key] = `${surfaceRect[key]}px`;
            }
            for (const key of surfaceKeys) style[key] = state.overlaySurface.style[key];
            appliedSurfaces.set(state.overlaySurface, { rect, style });
            return true;
        }

        const settledHeight = (height, { lineHeight, laneGap }) => overlayCore.settleRowHeight(height, lineHeight + laneGap);
        // The top with the precision that the browser itself has. Whole and half rows can be added to it without a rest.
        function readSurfaceBounds(space) {
            const { left, width, height, right, top } = space.toLocal(state.overlaySurface.getBoundingClientRect()), y = Math.fround(top);
            return { left, top: y, width, height, right, bottom: y + height };
        }

        function snapshotActiveGeometry(surfaceBounds, space) {
            const result = [];
            for (const record of state.activeDanmaku.values()) {
                if (record.productAttempt && !record.productAttempt.visibleActive) continue;
                const { node, trajectory, occlusionEpisodes, occlusionHistoryKnown } = record;
                if (!node?.isConnected || !trajectory) return null;
                const rect = space.toLocal(node.getBoundingClientRect());
                if (![rect.left, rect.top, rect.width, rect.height, trajectory.velocity].every(Number.isFinite) ||
                    rect.width <= 0 || rect.height <= 0 || trajectory.velocity <= 0) return null;
                result.push(Object.freeze({ x: rect.left, y: overlayCore.settleLength(rect.top, surfaceBounds.top + trajectory.offset), width: rect.width,
                    height: overlayCore.settleLength(rect.height, trajectory.height),
                    velocity: trajectory.velocity, anchorIndex: trajectory.anchorIndex,
                    exitX: surfaceBounds.left, surfaceRight: surfaceBounds.right,
                    semanticClass: trajectory.semanticClass,
                    occlusionEpisodes, occlusionHistoryKnown: occlusionHistoryKnown === true }));
            }
            return Object.freeze(result);
        }

        // Whether all of these changes were made by this renderer to its own drawing. They say nothing about the captions. One change by
        // anyone else among them, also a foreign element in the layer of the comments, and all of them count.
        function isOwnDrawing(changes) {
            const { overlayRoot, overlaySurface } = state;
            const layer = node => node === overlayRoot || node === overlaySurface;
            const mine = node => rendererResources.get(node) === instance && !layer(node);
            return Boolean(overlayRoot) && changes?.length > 0 && Array.from(changes).every(({ type, target, addedNodes, removedNodes }) => {
                if (layer(target)) return type === 'attributes' || [...addedNodes, ...removedNodes].every(mine);
                for (let node = target; node; node = node.parentNode) if (mine(node)) return true;
                return false;
            });
        }

        function readSubtitleGeometry() {
            const media = getCurrentMainMedia();
            if (!media || !geometryCore) {
                return Object.freeze({ state: 'UNKNOWN', exclusionRegions: Object.freeze([]), capabilityAvailable: false });
            }
            // Before there is an overlay nothing can be drawn. Its attachment has this read again, then with the scale.
            const attached = state.overlayRoot?.isConnected && state.overlayRoot.parentElement === media.player;
            const space = attached ? readPlayerSpace(media.player) : { toLocal: rect => rect };
            if (!space) return Object.freeze({ state: 'UNKNOWN', exclusionRegions: Object.freeze([]), capabilityAvailable: false });
            const videoRect = space.toLocal(media.video.getBoundingClientRect());
            const selectors = '.ytp-caption-segment, .ytp-caption-window-container .captions-text';
            const candidates = Array.from(media.player.querySelectorAll(selectors)).map((element) => {
                const style = window.getComputedStyle(element);
                return {
                    visible: element.isConnected && style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || 1) > 0,
                    rect: space.toLocal(element.getBoundingClientRect())
                };
            });
            return geometryCore.computeSubtitleGeometry({
                candidates,
                videoRect: { x: videoRect.left, y: videoRect.top, width: videoRect.width, height: videoRect.height },
                safetyMargin: PHASE3_UNTUNED_RUNTIME.subtitleMargin
            });
        }

        // The lines of the captions as they are on the screen, for what is laid over the picture beside the comments.
        function readCaptionBoxes() {
            const player = getCurrentMainMedia()?.player;
            return player ? Array.from(player.querySelectorAll('.ytp-caption-segment, .ytp-caption-window-container .captions-text')).filter(element => {
                const style = window.getComputedStyle(element);
                return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || 1) > 0;
            }).map(element => element.getBoundingClientRect()) : [];
        }

        function isCaptionTrackEnabled(player) {
            return player?.querySelector?.('.ytp-subtitles-button[aria-pressed="true"]') !== null;
        }

        function planImages(message, normalized, settings, measuring) {
            try { return dependencies.images?.plan(message, normalized, settings, measuring) ?? null; } catch { return null; }
        }

        // What an emoji of a comment stands in: 'LETTER' is a place with the size of a letter, 'NAME' one as wide as its name, '' no place, only the name.
        // An image that is ready, on its way or may be asked for has the size of a letter, and so has every one of a comment that is
        // only short enough with such places.
        function placeOf(run, normalized, plan) {
            if (run.type !== 'image') return '';
            if (normalized.emojiPlaces === true && overlayCore.isMemberEmoji(run)) return 'LETTER';
            return plan?.framed(run) ? plan.compact(run) ? 'LETTER' : 'NAME' : '';
        }

        // The place of a stamp: 1.2 letters wide and as high as the row. As a picture, its square of 1.1 letters is in the middle.
        function letterPlace(document, tag, lineHeight) {
            const place = document.createElement(tag);
            if (tag === 'img') {
                place.decoding = 'sync';
                place.style.cssText = 'box-sizing:border-box;width:1.2em;height:' + lineHeight + 'px;padding:calc((' + lineHeight + 'px - 1.1em) / 2) .05em;object-fit:contain;vertical-align:top;pointer-events:none;';
            } else {
                place.style.cssText = 'position:relative;display:inline-block;width:1.2em;height:' + lineHeight + 'px;vertical-align:top;overflow:hidden;';
                place.setAttribute?.('role', 'img');
            }
            return place;
        }

        function createDanmakuNode(normalized, settingsSnapshot = state.runtimeSettings, imageSlots = null, imagePlan = null) {
            const special = normalized.messageType === 'superChat' || normalized.messageType === 'superSticker';
            const card = special && settingsSnapshot.specialPresentationMode !== 'NORMAL_APPEARANCE';
            const node = own(document.createElement('div'));
            node.className = 'liveflow-danmaku';
            node.dataset.authorRole = normalized.authorRole;
            const fontScale = settingsSnapshot.fontSizeMode === 'manual' ? settingsSnapshot.fontScalePercent / 100 : 1;
            const { fontSize: usualFontSize, lineHeight: usualLineHeight } = metricsOf(settingsSnapshot);
            const fontSize = usualFontSize * fontScale;
            const lineHeight = usualLineHeight * fontScale;
            node.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;white-space:nowrap;font:' +
                fontSize + 'px/' + lineHeight + 'px sans-serif;font-weight:600;will-change:transform;pointer-events:none;';
            if (card) {
                node.classList.add('liveflow-danmaku-special');
                node.dataset.messageType = normalized.messageType;
                const backgroundColor = normalized.colors.bodyBackgroundColor || normalized.colors.backgroundColor || normalized.colors.headerBackgroundColor;
                node.style.backgroundColor = overlayCore.withCssColorAlpha(backgroundColor, 0.8) || 'rgba(24, 24, 24, 0.8)';
                node.style.color = '#FFFFFF';
            } else if (special || settingsSnapshot.roleColorsEnabled === false) {
                node.style.color = '#FFFFFF';
                // The outline of an ordinary comment is the wider and lighter one, as in the style sheet.
                const ordinary = !special && normalized.authorRole === 'guest';
                node.style.textShadow = overlayCore.createOutlineShadow(ordinary ? 2.4 : 1.4, ordinary ? '#404040' : '#101010');
            }

            const header = card ? document.createElement('div') : node;
            const body = card ? document.createElement('div') : node;
            if (card) {
                header.className = 'liveflow-danmaku-special-header';
                body.className = 'liveflow-danmaku-special-body';
            }
            // No avatar box outside the image check.
            if (imagePlan?.avatar) {
                const avatar = document.createElement('span');
                avatar.style.cssText = 'position:relative;display:inline-block;width:1em;height:' + lineHeight + 'px;margin-right:.25em;vertical-align:top;';
                header.appendChild(avatar);
                imageSlots?.push({ avatar });
            }
            if (settingsSnapshot.showUsernames === true && normalized.authorName?.trim()) {
                const author = document.createElement('span');
                author.className = 'liveflow-danmaku-author';
                author.textContent = card ? normalized.authorName : normalized.authorName + ': ';
                header.appendChild(author);
            }
            if (card && normalized.purchaseAmountText?.trim()) {
                const amount = document.createElement('span');
                amount.className = 'liveflow-danmaku-amount';
                amount.textContent = normalized.purchaseAmountText;
                if (normalized.colors.moneyChipBackgroundColor) amount.style.backgroundColor = normalized.colors.moneyChipBackgroundColor;
                header.appendChild(amount);
            }

            const content = document.createElement('span');
            content.className = 'liveflow-danmaku-message';
            const letterPlaces = {};
            let hasBody = normalized.messageType === 'superSticker';
            if (hasBody) {
                const label = normalized.sticker?.alt?.trim() || 'Super Sticker';
                content.appendChild(document.createTextNode(label));
            }
            for (const run of overlayCore.getRenderableMessageRuns(normalized, settingsSnapshot)) {
                const displayText = run.type === 'text' ? run.text : run.alt;
                if (typeof displayText === 'string' && displayText) {
                    const place = placeOf(run, normalized, imagePlan);
                    if (place) {
                        const places = normalized.emojiPlaces === true, compact = place === 'LETTER';
                        if (compact && imageSlots && imagePlan?.ready?.(run)) {
                            // The picture is here: one element for the place and the picture. Its address comes with the confirmed launch.
                            const make = tag => (letterPlaces[tag] ??= letterPlace(document, tag, lineHeight)).cloneNode(false);
                            const picture = make('img');
                            content.appendChild(picture);
                            imageSlots.push({ run, box: picture, hold: null, compact, places, whole: () => { const box = make('span'); box.setAttribute('aria-label', displayText); return box; } });
                            hasBody = true;
                            continue;
                        }
                        // A name that is never drawn is not built either: a comment may have 100 such places.
                        const box = compact ? letterPlace(document, 'span', lineHeight) : document.createElement('span'), hold = compact ? null : document.createElement('span');
                        if (compact) box.setAttribute?.('aria-label', displayText); else box.style.cssText = 'position:relative;';
                        if (hold) { hold.appendChild(document.createTextNode(displayText)); box.appendChild(hold); }
                        content.appendChild(box);
                        if (imagePlan?.framed(run)) imageSlots?.push({ run, box, hold, compact, places });
                        else if (imageSlots) {
                            // Nobody will bring a picture here.
                            box.appendChild(createMissingSign(document));
                            imageSlots.push({ run });
                        }
                    } else {
                        content.appendChild(document.createTextNode(displayText));
                        if (run.type === 'image') imageSlots?.push({ run });
                    }
                    if (displayText.trim()) hasBody = true;
                }
            }
            if (hasBody) body.appendChild(content);
            // Beside a text the amount is the smaller one.
            if (card && hasBody && normalized.messageType === 'superChat') for (const node of header.childNodes)
                if (node.className === 'liveflow-danmaku-amount') node.style.fontSize = '0.8em';
            if (!hasBody && (!card || !normalized.purchaseAmountText?.trim())) return null;
            if (card) {
                if (header.childNodes.length) node.appendChild(header);
                if (body.childNodes.length) node.appendChild(body);
                if (!header.childNodes.length || !body.childNodes.length) node.style.minHeight = '0';
                // Who, how much and the text beside each other: two rows of a small picture and not three.
                else if (normalized.messageType === 'superChat' && hasOneRowCards(settingsSnapshot)) node.classList.add('liveflow-danmaku-one-row');
            }
            return node;
        }

        function applySpecialFit(node, surfaceWidth, measure) {
            if (!node?.classList?.contains('liveflow-danmaku-special')) return { result: 'FIT' };
            const header = node.querySelector('.liveflow-danmaku-special-header');
            const body = node.querySelector('.liveflow-danmaku-special-body');
            const message = node.querySelector('.liveflow-danmaku-message');
            if ((!header && !body) || !Number.isFinite(surfaceWidth) || surfaceWidth <= 0) return null;
            const maximumWidth = Math.min(surfaceWidth * phase5Tuning.specialMaximumWidthFraction, phase5Tuning.specialMaximumWidthPx);
            node.style.maxWidth = 'none';
            if (node.dataset.messageType === 'superChat' && message) return fitSuperChatText({ node, header, body, message, maximumWidth, measure });
            if (message) message.style.fontSize = '';
            const baseBodyFontSize = Number.parseFloat(window.getComputedStyle(message || body || header).fontSize);
            // A name and an amount that are wider than the video go over it as a whole, up to the width of the longest text. What stands below them does not.
            const headerWidth = header?.scrollWidth ?? 0;
            const longHeader = headerWidth > maximumWidth && measure(node)?.width <= window.LiveFlowPhase5Tuning.SUPER_CHAT_MAXIMUM_WIDTH_PX;
            const fit = schedulerFoundations.computeSpecialSingleLineFit({
                headerNaturalWidth: longHeader ? maximumWidth : headerWidth,
                bodyNaturalWidth: body?.scrollWidth ?? 0,
                maximumWidth,
                baseBodyFontSize,
                minimumBodyFontSize: Math.min(baseBodyFontSize, phase5Tuning.specialMinimumBodyFontSize)
            });
            if (!fit || fit.result === 'UNREPRESENTABLE_SPECIAL') return fit;
            if (!longHeader) node.style.maxWidth = `${maximumWidth}px`;
            if (fit.result === 'SCALED' && message) message.style.fontSize = `${fit.bodyFontSize}px`;
            return fit;
        }

        // A Super Chat with a text has the letters of any other comment and goes over the video in one card, which may be longer than the video.
        // So may its header: a long name is shown as a whole. Its box has no other limit, so the box that is measured holds the whole text. The length of the text gives its highest speed.
        function fitSuperChatText({ node, header, body, message, maximumWidth, measure }) {
            const widest = window.LiveFlowPhase5Tuning.SUPER_CHAT_MAXIMUM_WIDTH_PX, inOneRow = () => node.classList.contains('liveflow-danmaku-one-row');
            // A text that is only too long beside its header stands below it, as in every other card.
            if (inOneRow() && measure(node)?.width > widest) node.classList.remove('liveflow-danmaku-one-row');
            // The header is stretched to the card and reads as wide as a long text. Here its own width counts.
            if (header && !inOneRow()) header.style.alignSelf = 'flex-start';
            const bodyFontSize = Number.parseFloat(window.getComputedStyle(message).fontSize), card = measure(node), bodyNaturalWidth = body.scrollWidth;
            // The box of the words alone: without the edges of the card and never as wide as a longer header.
            const maximumSpeed = window.LiveFlowPhase5Tuning.superChatMaximumSpeed(measure(message)?.width, bodyFontSize);
            const accepted = maximumSpeed !== null && schedulerFoundations.acceptWideCard({ headerNaturalWidth: header?.scrollWidth ?? 0, bodyNaturalWidth, maximumWidth: widest,
                cardWidth: card?.width, cardHeight: card?.height, maximumCardWidth: widest });
            return Object.freeze(accepted ? { result: bodyNaturalWidth <= maximumWidth ? 'FIT' : 'WIDE', bodyFontSize, scale: 1, maximumSpeed }
                : { result: 'UNREPRESENTABLE_SPECIAL', bodyFontSize, scale: 1 });
        }

        // The speed for the place that is looked for and for the launch. A card may have its own highest speed; the rate of a replay counts once.
        function speedOf(width, surfaceWidth, duration, video, specialFit) {
            const replay = state.currentChatMode === 'replay', playbackRate = replay ? video.playbackRate : 1;
            const factor = replay ? overlayCore.calculateReplayPlaybackRateFactor(playbackRate) : 1;
            const maximumSpeed = (specialFit.maximumSpeed ?? phase5Tuning.maximumSpeed) * playbackRate;
            const baseSpeed = overlayCore.calculateDanmakuSpeed({
                overlayWidth: surfaceWidth,
                commentWidth: width,
                targetDurationMs: duration && factor ? duration * factor : null,
                minSpeed: phase5Tuning.minimumSpeed * playbackRate,
                maxSpeed: maximumSpeed
            });
            return window.LiveFlowPhase5Tuning.applyLengthAwareVelocity(baseSpeed, width, surfaceWidth, phase5Tuning.lengthVelocity, maximumSpeed);
        }

        // Comments that hold a place on the surface, as the launch counts them.
        function placedCount() {
            return [...state.activeDanmaku.values()].filter(record => !record.productAttempt || record.productAttempt.started).length;
        }

        // A waiting comment is looked at many times. Its normal form is made once, and its box is measured again only when something that its size
        // comes from is not the same. The launch uses nothing of it: it measures its own node and refuses another size. After a refusal all is
        // measured again. What is kept for a comment is gone with its entry in the queue.
        let waiting = new WeakMap();
        function forgetSizes() { waiting = new WeakMap(); }
        function normalOf(entry) {
            const { message } = entry.payload;
            let kept = waiting.get(entry);
            if (!kept || kept.message !== message) waiting.set(entry, kept = { message, normalized: overlayCore.normalizeDanmakuMessage(message), from: null, size: null });
            return kept;
        }
        function sizeComesFrom(normalized, plan, surface, space, settings) {
            const { rect } = space, from = [settings, metricsOf(settings), hasOneRowCards(settings), window.devicePixelRatio, space.x, space.y, rect.left, rect.top, rect.width, rect.height,
                surface.left, surface.top, surface.width, surface.height, plan?.avatar === true];
            for (const run of normalized.messageRuns) if (run.type === 'image') from.push(placeOf(run, normalized, plan));
            return from;
        }
        const sameSource = (a, b) => a !== null && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));

        // What all comments of one look at the queue share is read once for it. Without a `step`, and in the next one, it is read again.
        const steps = new WeakMap();
        function readerOf(step) {
            if (!step) return (_name, read) => read();
            let known = steps.get(step);
            if (!known) steps.set(step, known = new Map());
            return (name, read) => { if (!known.has(name)) known.set(name, read()); return known.get(name); };
        }

        // The rows that are kept free for one Super Chat: they only stop others from starting there. Nothing that runs is touched, and the
        // Super Chat itself starts by the same rules as ever. Never without a comment that waits, and never more than one,
        // apart from the one for a long Super Chat or one of a middle length: that is another comment, in other rows.
        let room = null, roomRestsUntil = 0, roomSurface = '';
        let longRoom = null, longSince = null, longRestsUntil = 0, longSurface = '', middleTurn = false;
        let streamRoom = null, streamRestsUntil = 0, streamSince = null, streamLast = 0;
        let paidRoom = null, paidRestsUntil = 0, lastPaidAt = null;
        function forgetRooms() {
            room = longRoom = streamRoom = paidRoom = null; roomRestsUntil = longRestsUntil = streamRestsUntil = paidRestsUntil = streamLast = 0;
            longSince = streamSince = lastPaidAt = null; middleTurn = false;
        }
        const streamSide = item => ['owner', 'moderator'].includes(item?.payload?.message?.authorRole);
        // From the size that a look at the comment has left. Null for one that was not looked at yet.
        const speedFor = (size, surface, video) => speedOf(size.width, surface.width, overlayCore.calculateCompensatedDanmakuDuration(surface.width, size.width), video, size.specialFit);
        function soonestFor(item, { surface, lanePitch, active, exclusions, video }) {
            const { size } = waiting.get(item) ?? {};
            if (!size) return null;
            const velocity = speedFor(size, surface, video);
            return velocity > 0 ? window.LiveFlowPhase5Tuning.soonestRoom({ ...size, velocity }, surface, lanePitch, active, exclusions) : null;
        }
        const isShut = (one, exclusions) => exclusions.some(area => one.y < area.y + area.height && area.y < one.y + one.height);
        // The same for one comment of the streamer or a moderator, in every mode and size.
        function streamRoomOnSurface(place) {
            const rule = window.LiveFlowPhase5Tuning.STREAM_ROOM, { now, laneCount, exclusions } = place, items = state.phase3Runtime?.queue?.snapshot() ?? [];
            if (laneCount < rule.leastLanes) { streamRoom = null; return null; }
            const waits = streamRoom && items.includes(streamRoom.item);
            if (streamRoom && (!waits || now - streamRoom.at >= rule.longestMs || isShut(streamRoom, exclusions))) {
                streamRestsUntil = waits ? now + rule.restMs : now - streamSince >= rule.most ? now + rule.pauseMs : now;
                if (streamRestsUntil > now) streamSince = null;
                streamRoom = null;
            }
            if (!streamRoom && now >= streamRestsUntil) for (const item of items) {
                if (!streamSide(item) || now - Math.max(item.enqueuedAt, item.releaseAt ?? 0) < rule.afterMs) continue;
                const soonest = soonestFor(item, place);
                if (!soonest || soonest.waitMs > rule.longestMs) continue;
                streamRoom = { item, at: now, y: soonest.y, height: soonest.height };
                // Rooms that follow each other closely are one time.
                if (streamSince === null || now - streamLast > 1500) streamSince = now;
                break;
            }
            if (streamRoom) streamLast = now;
            return streamRoom;
        }
        // And for a paid comment that the others would keep out for too long.
        function paidRoomOnSurface(place) {
            const rule = window.LiveFlowPhase5Tuning.PAID_TURN_ROOM, { now, surface, laneCount, lanePitch, exclusions } = place, items = state.phase3Runtime?.queue?.snapshot() ?? [];
            lastPaidAt ??= now;
            if (paidRoom && (now - paidRoom.at >= rule.longestMs || !items.includes(paidRoom.item) || isShut(paidRoom, exclusions))) {
                paidRoom = null; paidRestsUntil = now + rule.restMs;
            }
            if (!paidRoom && now >= paidRestsUntil && now - lastPaidAt >= rule.emptyMs) for (const item of items) {
                if (item.semanticClass !== 'SPECIAL' || now - item.enqueuedAt < rule.afterMs) continue;
                const soonest = soonestFor(item, place);
                if (!soonest || soonest.waitMs > rule.longestMs) continue;
                const usable = overlayCore.countUsableLanes({ top: surface.top, laneCount, lanePitch, rowHeight: lanePitch, exclusions });
                if (usable < Math.ceil(soonest.height / lanePitch) + rule.leftLanes) continue;
                const oldest = state.currentChatMode === 'live' ? overlayCore.DANMAKU_LIVE_MAX_WAIT_MS : overlayCore.DANMAKU_TARGET_DURATION_MS;
                if (now - item.enqueuedAt + soonest.waitMs > oldest - 300) continue;
                paidRoom = { item, at: now, y: soonest.y, height: soonest.height };
                break;
            }
            return paidRoom;
        }
        // The first color first, then the oldest one. A color that is not known comes last.
        const colorPlace = item => { const at = window.LiveFlowPendingSelection?.paidColorPlace?.(item) ?? -1; return at < 0 ? Infinity : at; };
        const byColor = items => items.sort((a, b) => colorPlace(a) === colorPlace(b) ? a.enqueuedAt - b.enqueuedAt : colorPlace(a) - colorPlace(b));
        // From the moment it may start, not from the one it is known.
        const waitedFor = (item, now) => now - Math.max(item.enqueuedAt, item.releaseAt ?? item.enqueuedAt);
        const isLongCard = (item, width) => item.semanticClass === 'SPECIAL' && item.payload.message.messageType === 'superChat' &&
            waiting.get(item)?.size?.width >= window.LiveFlowPhase5Tuning.LONG_CARD_ROOM.widthRatio * width;
        // The letters of the text, a picture in it as one. Counted once for a waiting comment.
        const lettersOf = item => { const kept = normalOf(item); return kept.letters ??= (kept.normalized?.messageRuns ?? []).reduce((sum, run) => sum + (run.type === 'text' ? overlayCore.segmentGraphemes(run.text).length : 1), 0); };
        const isMiddleCard = (item, width) => item.semanticClass === 'SPECIAL' && item.payload.message.messageType === 'superChat' && !isLongCard(item, width) &&
            lettersOf(item) >= window.LiveFlowPhase5Tuning.LONG_CARD_OWN_ROOM.middleLetters;
        const sameRows = (one, other) => one.y < other.y + other.height - 0.01 && other.y + 0.01 < one.y + one.height;
        // In a live chat the top rows are left to paid comments while one waits, so they are none that the others may use.
        const rowsLeft = ({ surface, laneCount, lanePitch, exclusions }, kept) => overlayCore.countUsableLanes({ top: surface.top, laneCount, lanePitch,
            exclusions: [...exclusions, ...state.currentChatMode === 'live' && laneCount >= 8 ? [{ y: surface.top, height: 3 * lanePitch }] : [], ...kept] });
        // A Super Chat that has little time left to start.
        const isDue = (item, now) => { const rule = window.LiveFlowPhase5Tuning.LONG_CARD_ROOM; return item.payload.message.messageType === 'superChat' &&
            waitedFor(item, now) >= (state.currentChatMode === 'live' ? rule.liveLastMs : rule.lastMs) - rule.dueMs; };
        // The long ones that have waited for so long, then the ones with little time left, each the oldest first, and then the others by their color.
        const agedFirst = (items, now, width) => {
            const aged = items.filter(item => isLongCard(item, width) && waitedFor(item, now) >= window.LiveFlowPhase5Tuning.LONG_CARD_ROOM.agedMs);
            const due = items.filter(item => !aged.includes(item) && isDue(item, now));
            return [...aged, ...due, ...byColor(items.filter(item => !aged.includes(item) && !due.includes(item)))];
        };
        function roomOnSurface({ now, surface, laneCount, lanePitch, active, exclusions, video, settings }) {
            const rule = window.LiveFlowPhase5Tuning.LONG_CARD_ROOM, live = state.currentChatMode === 'live';
            if ((!live && state.currentChatMode !== 'replay') || laneCount < (hasOneRowCards(settings) ? rule.leastOneRowLanes : rule.leastLanes)) { room = null; roomRestsUntil = 0; return null; }
            const items = state.phase3Runtime?.queue?.snapshot() ?? [], size = `${surface.width} ${surface.height}`;
            // Another size of the picture has other rows.
            if (size !== roomSurface) { room = null; roomRestsUntil = 0; roomSurface = size; }
            // The other place, as long as its comment waits: never the same comment, never the same rows, and the rows that it leaves stay.
            const other = longRoom && items.includes(longRoom.item) && now - longSince < window.LiveFlowPhase5Tuning.LONG_CARD_OWN_ROOM.longestMs ? longRoom : null;
            const leavesRows = one => rowsLeft({ surface, laneCount, lanePitch, exclusions }, other ? [one, other] : [one]) >=
                (other ? window.LiveFlowPhase5Tuning.LONG_CARD_OWN_ROOM : rule).leftLanes;
            if (room) {
                const over = now - room.at >= rule.longestMs;
                if (over || !items.includes(room.item)) { roomRestsUntil = Math.min(now, room.at + rule.longestMs) + rule.restMs; room = null; }
                else if (isShut(room, exclusions) || !leavesRows(room) || other && (room.item === other.item || sameRows(room, other))) room = null;
            }
            if (!room && now >= roomRestsUntil) for (const item of agedFirst(items.filter(one => one.semanticClass === 'SPECIAL'), now, surface.width)) {
                const waited = waitedFor(item, now);
                if (item === other?.item || item.payload.message.messageType !== 'superChat' || waited < rule.afterMs) continue;
                const { size } = waiting.get(item) ?? {};
                if (!size || !(size.width >= rule.widthRatio * surface.width || colorPlace(item) < rule.firstColors || isDue(item, now))) continue;
                const place = soonestFor(item, { surface, lanePitch, active, exclusions: other ? [...exclusions, other] : exclusions, video });
                // Not begun when it would most likely be over, or the comment too old, before the rows are free.
                if (!place || place.waitMs > rule.surestMs || waited + place.waitMs > (live ? rule.liveLastMs : rule.lastMs)) continue;
                if (!leavesRows(place)) continue;
                room = { item, at: now, y: place.y, height: place.height };
                break;
            }
            return room;
        }

        // Whether a comment that started now would leave the kept rows before the card could start there anyway.
        function isOutInTime({ x, y, width, height, velocity }, kept, { surface, active, video }) {
            const { size } = waiting.get(kept.item) ?? {}, card = size && speedFor(size, surface, video);
            if (!(card > 0)) return false;
            const { clearIn, PASS_KEPT_ROWS_MS } = window.LiveFlowPhase5Tuning, until = active.filter(run => sameRows(run, kept)).map(run => clearIn(run, surface, card));
            return clearIn({ x, width, velocity }, surface, card) + PASS_KEPT_ROWS_MS / 1000 <= Math.max(0, ...until);
        }

        // The place for a long Super Chat, or in turn for one of a middle length, beside `held`, the rows that are kept at this moment by the
        // rules above. Those go first: when they need the same comment or rows, or too few would be left, this one ends. It may be made anew
        // elsewhere, within the same six seconds.
        function longRoomOnSurface(place, held) {
            const rule = window.LiveFlowPhase5Tuning.LONG_CARD_OWN_ROOM, { now, surface, laneCount, lanePitch, active, exclusions, video } = place;
            const live = state.currentChatMode === 'live', items = state.phase3Runtime?.queue?.snapshot() ?? [], size = `${surface.width} ${surface.height}`;
            if ((!live && state.currentChatMode !== 'replay') || laneCount < rule.leastLanes || size !== longSurface) { longRoom = longSince = null; longRestsUntil = 0; longSurface = size; middleTurn = false; }
            if ((!live && state.currentChatMode !== 'replay') || laneCount < rule.leastLanes) return null;
            if (longSince !== null && (now - longSince >= rule.longestMs || longRoom && !items.includes(longRoom.item))) {
                longRestsUntil = Math.min(now, longSince + rule.longestMs) + rule.restMs; longRoom = longSince = null;
            }
            const beside = held ? [held] : [];
            const fits = one => one.item !== held?.item && !isShut(one, exclusions) && !beside.some(other => sameRows(one, other)) && rowsLeft(place, [...beside, one]) >= rule.leftLanes;
            if (longRoom && !fits(longRoom)) longRoom = null;
            if (!longRoom && now >= longRestsUntil) {
                const long = items.filter(item => isLongCard(item, surface.width) && waitedFor(item, now) >= rule.afterMs);
                const middle = items.filter(item => waitedFor(item, now) >= rule.middleAfterMs && isMiddleCard(item, surface.width));
                // A place that had to move is still in the turn in which it was made.
                const first = longSince === null ? middleTurn : !middleTurn;
                for (const item of first ? [...middle, ...long] : [...long, ...middle]) {
                    const waited = waitedFor(item, now);
                    const soonest = soonestFor(item, { surface, lanePitch, active, exclusions: [...exclusions, ...beside], video });
                    if (!soonest || soonest.waitMs > Math.min(rule.surestMs, rule.longestMs - (now - (longSince ?? now))) || waited + soonest.waitMs > (live ? rule.liveLastMs : rule.lastMs)) continue;
                    const next = { item, y: soonest.y, height: soonest.height };
                    if (!fits(next)) continue;
                    longRoom = next;
                    if (longSince === null) { longSince = now; middleTurn = isLongCard(item, surface.width); }
                    break;
                }
            }
            return longRoom;
        }

        function getCandidateProof(entry, geometryState, densityPolicy, step) {
            const once = readerOf(step), media = once('media', getCurrentMainMedia);
            if (!media || !overlayCore.isMainContentPlaybackEligible(media.player, media.video)) return { blockedReason: 'OTHER' };
            const kept = normalOf(entry), { normalized } = kept;
            if (!normalized) return { blockedReason: 'CANDIDATE_GEOMETRY_INVALID' };
            entry.payload.settingsSnapshot = state.runtimeSettings;
            if (!attachOverlay(media.player) || !state.overlaySurface) return { blockedReason: 'CANDIDATE_GEOMETRY_INVALID' };
            const space = once('space', () => readPlayerSpace(media.player));
            const surface = once('surface', () => surfaceInUse(readVideoSurface(media, space)));
            if (!surface) return { blockedReason: 'CANDIDATE_GEOMETRY_INVALID' };
            if (!applyOverlaySurfaceRect(surface)) {
                noteSurface();
                return { blockedReason: state.activeDanmaku.size > 0 ? 'SURFACE_RECT_MISMATCH' : 'CANDIDATE_GEOMETRY_INVALID' };
            }
            // Before the probe, which would have the positions worked out again.
            const surfaceBounds = once('bounds', () => readSurfaceBounds(space));
            const readActive = () => once('active', () => snapshotActiveGeometry(surfaceBounds, space));
            if (step) readActive();
            const plan = planImages(entry.payload.message, normalized, entry.payload.settingsSnapshot, true);
            const from = sizeComesFrom(normalized, plan, surface, space, entry.payload.settingsSnapshot), fontsLoad = document.fonts?.status === 'loading';
            if (fontsLoad || !sameSource(kept.from, from)) {
                kept.from = null;
                const probe = createDanmakuNode(normalized, entry.payload.settingsSnapshot, null, plan);
                if (!probe) return { blockedReason: 'CANDIDATE_GEOMETRY_INVALID' };
                state.overlaySurface.appendChild(probe);
                const specialFit = applySpecialFit(probe, surface.width, node => space.toLocal(node.getBoundingClientRect()));
                if (specialFit?.result === 'UNREPRESENTABLE_SPECIAL') {
                    probe.remove();
                    return { unrepresentableSpecial: true };
                }
                if (!specialFit) {
                    probe.remove();
                    return { blockedReason: 'CANDIDATE_GEOMETRY_INVALID' };
                }
                const { width, height } = space.toLocal(probe.getBoundingClientRect());
                probe.remove();
                kept.size = { specialFit, width, height };
                if (!fontsLoad && width > 0 && height > 0) kept.from = from;
            }
            const { specialFit, width } = kept.size, height = settledHeight(kept.size.height, metricsOf(entry.payload.settingsSnapshot));
            if (![width, height].every(Number.isFinite) || width <= 0 || height <= 0) return { blockedReason: 'CANDIDATE_GEOMETRY_INVALID' };
            const rows = metricsOf(entry.payload.settingsSnapshot);
            const laneCount = overlayCore.calculateLaneCount(surface.height, rows.lineHeight, rows.laneGap);
            const velocity = speedOf(width, surface.width, overlayCore.calculateCompensatedDanmakuDuration(surface.width, width), media.video, specialFit);
            if (!Number.isFinite(velocity)) return { blockedReason: 'CANDIDATE_GEOMETRY_INVALID' };
            const now = performance.now();
            const activeComments = readActive();
            if (!activeComments) return { blockedReason: 'CANDIDATE_GEOMETRY_INVALID' };
            const captionsEnabled = once('captions', () => isCaptionTrackEnabled(media.player));
            const reservedBottomLaneStart = captionsEnabled ? Math.max(0, laneCount - 2) : laneCount;
            const lanePitch = rows.lineHeight + rows.laneGap;
            const hardExclusions = geometryState.exclusionRegions.slice();
            if (reservedBottomLaneStart < laneCount) hardExclusions.push({
                x: surfaceBounds.left,
                y: surfaceBounds.top + reservedBottomLaneStart * lanePitch,
                width: surfaceBounds.width,
                height: surfaceBounds.bottom - (surfaceBounds.top + reservedBottomLaneStart * lanePitch)
            });
            const special = normalized.messageType === 'superChat' || normalized.messageType === 'superSticker';
            const live = state.currentChatMode === 'live';
            const activeLimit = overlayCore.calculateActiveLimit(overlayCore.countUsableLanes({ top: surfaceBounds.top, laneCount, lanePitch,
                rowHeight: special ? lanePitch : height, exclusions: hardExclusions }));
            if (live && placedCount() >= activeLimit) return { blockedReason: 'ACTIVE_LIMIT' };
            const generated = geometryCore.generateDensityLaneCandidates({
                videoRect: { x: surfaceBounds.left, y: surfaceBounds.top, width: surfaceBounds.width, height: surfaceBounds.height },
                renderedWidth: width,
                renderedHeight: height,
                actualVelocity: velocity,
                footprint: entry.footprint,
                lineHeight: rows.lineHeight,
                laneGap: rows.laneGap,
                densityPolicy,
                laneBandFractions: phase5Tuning.laneBandFractions,
                interleavedAnchorStride: phase5Tuning.interleavedAnchorStride,
                exclusionRegions: hardExclusions,
                special
            });
            if (!generated) return { blockedReason: 'CANDIDATE_GEOMETRY_INVALID' };
            if (generated.candidates.length === 0) return { blockedReason: hardExclusions.length ? 'SUBTITLE_EXCLUSION' : 'NO_USABLE_LANE' };
            // The Renderer has lanes 0 to laneCount - 1. A lane below them would be refused after the selection.
            const inside = candidate => candidate.lane + candidate.laneSpan <= laneCount;
            if (!generated.candidates.some(inside)) return { blockedReason: 'NO_USABLE_LANE' };
            // A paid comment is taller and never placed between lanes. While one has waited for a second, the top rows are left to it,
            // and to the streamer and the moderators.
            const stream = streamSide(entry), paidRows = live && !special && !stream && laneCount >= 8 && state.phase3Runtime?.queue.snapshot().some(item =>
                item.semanticClass === 'SPECIAL' && now - item.enqueuedAt >= 1000) ? 3 : 0;
            const place = { now, surface: surfaceBounds, laneCount, lanePitch, active: activeComments, exclusions: hardExclusions, video: media.video };
            const held = once('room', () => paidRoomOnSurface(place) ?? streamRoomOnSurface(place) ?? roomOnSurface({ ...place, settings: entry.payload.settingsSnapshot }));
            // Rows for one of the stream side are for it alone. In the others, another paid comment may still start if it came before, and
            // the stream side too, apart from those of the turn of a paid comment.
            const mayPass = held && (held === streamRoom ? false : stream ? held !== paidRoom : special && entry.enqueuedAt < held.item.enqueuedAt);
            const roomShut = held && held.item !== entry && !mayPass ? held : null;
            // The rows for a long card, or one of a middle length, are for it and for the stream side alone.
            const own = once('longRoom', () => longRoomOnSurface(place, held)), ownShut = own && own.item !== entry && !stream ? own : null;
            const reachable = candidate => inside(candidate) && candidate.lane >= paidRows && ![roomShut, ownShut].some(one => one && sameRows(candidate.rectangle, one) &&
                !((one === room || one === longRoom) && isOutInTime(candidate.rectangle, one, place)));
            if (!generated.candidates.some(reachable)) return { blockedReason: 'ACTIVE_DANMAKU_HORIZONTAL' };
            const decorate = (candidates) => candidates.filter(reachable).map((candidate) => Object.freeze({ ...candidate, specialFit, settingsSnapshot: entry.payload.settingsSnapshot,
                rectangle: Object.freeze({ ...candidate.rectangle, snapshotAt: now / 1000, occlusionHistoryKnown: true }),
                snapshotAtMs: now, activeLimit, captionsEnabled, surfaceBounds: Object.freeze({ left: surfaceBounds.left, top: surfaceBounds.top,
                    width: surfaceBounds.width, height: surfaceBounds.height }),
                hardExclusions: Object.freeze(hardExclusions) }));
            const primaryCandidates = decorate(generated.baseCandidates);
            const secondaryCandidates = decorate(generated.interleavedCandidates);
            const expansionCandidates = decorate(generated.expansionCandidates);
            const ranked = window.LiveFlowPhase5Tuning.rankDensityRescuePlacements(
                primaryCandidates, secondaryCandidates, expansionCandidates, activeComments, entry.id, densityPolicy.density,
                false
            );
            const selection = window.LiveFlowOpportunityAwareDensity.select({ candidates: ranked, active: activeComments, density: densityPolicy.density, config: phase5Tuning, activeLimit });
            return { candidates: selection.candidates, activeComments };
        }

        const preparedAhead = new WeakMap();
        function renderDanmakuImpl(message, scheduledGeneration = state.rendererGeneration, scheduledVideo = null, launchProof = null,
            settingsSnapshot = state.runtimeSettings, evidenceLease = null, productLease = null, productAttempt = null) {
            if (rendererCleanupDepth.get(document)) return { status: 'drop' };
            if (!isEffectiveDisplayActive()) return { status: 'drop' };
            // Taken back since it was chosen. It does not start, and it leaves the queue with its own reason.
            if (dependencies.wasTaken?.(message) === true) return { status: 'drop' };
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
            if (productAttempt) {
                try {
                    dependencies.images?.ahead?.(() => (state.phase3Runtime?.queue.snapshot() ?? [])
                        .filter(item => item?.payload?.message && item.payload.message !== message).slice(0, 24)
                        .map(item => {
                            const waiting = item.payload.message;
                            let normalized = preparedAhead.get(waiting);
                            if (!normalized) preparedAhead.set(waiting, normalized = overlayCore.normalizeDanmakuMessage(waiting));
                            return { message: waiting, normalized, settings: state.runtimeSettings };
                        }), () => {
                        // Read at the moment a candidate would begin. It can only stop one.
                        const media = getCurrentMainMedia();
                        return !!media && overlayCore.isMainContentPlaybackEligible?.(media.player, media.video) === true && media.video?.paused === false;
                    });
                } catch { /* Text only. */ }
            }

            const space = readPlayerSpace(player);
            const seenRect = readVideoSurface(media, space), surfaceRect = surfaceInUse(seenRect);
            if (!surfaceRect) return { status: 'drop' };
            if (!applyOverlaySurfaceRect(surfaceRect)) return { status: 'drop' };
            // Drawing only. It has no answer, and no effect on this launch.
            try { dependencies.surfaceReady?.(state.overlaySurface, space, seenRect); } catch { /* The comment is drawn without a mask. */ }

            const rows = metricsOf(settingsSnapshot), lanePitch = rows.lineHeight + rows.laneGap;
            const laneCount = overlayCore.calculateLaneCount(surfaceRect.height, rows.lineHeight, rows.laneGap);
            if (laneCount <= 0) return { status: 'drop' };
            const anchorCount = Math.max(1, laneCount * 2 - 1);
            if (state.laneStates.length !== anchorCount) {
                state.laneStates = Array.from({ length: anchorCount }, (_, index) => state.laneStates[index] || null);
            }

            const now = performance.now();
            const activeLimit = Number.isInteger(launchProof?.activeLimit)
                ? Math.min(overlayCore.DANMAKU_ACTIVE_CEILING, launchProof.activeLimit) : overlayCore.DANMAKU_MAX_ACTIVE_COMMENTS;
            if (placedCount() >= activeLimit) {
                const resumeAtMs = state.laneStates.reduce((earliest, lane) => {
                    if (!Number.isFinite(lane?.endTimeMs) || lane.endTimeMs <= now) return earliest;
                    return earliest === null || lane.endTimeMs < earliest ? lane.endTimeMs : earliest;
                }, null);
                return { status: resumeAtMs === null ? 'drop' : productAttempt ? 'defer' : 'wait', resumeAtMs };
            }

            const imageSlots = [];
            const imagePlan = planImages(message, normalized, settingsSnapshot, false);
            const node = createDanmakuNode(normalized, settingsSnapshot, imageSlots, imagePlan);
            if (!node) return { status: 'drop' };
            if (productAttempt) {
                try { dependencies.images?.offer(node, normalized, imageSlots, imagePlan); } catch { /* Text only. */ }
                productAttempt.node = node; productAttempt.cleanup = 'INCOMPLETE';
                productAttempt.record = own({ productAttempt, animation: null, node, trajectory: null });
                Object.defineProperty(productAttempt.record, productRecordOwner, { value: Object.freeze({
                    instance, token: productAttempt.token, record: productAttempt.record, attempt: productAttempt
                }) });
                state.activeDanmaku.set(productAttempt.token, productAttempt.record);
            }
            const special = normalized.messageType === 'superChat' || normalized.messageType === 'superSticker';
            state.overlaySurface.appendChild(node);
            const specialFit = applySpecialFit(node, surfaceRect.width, node => space.toLocal(node.getBoundingClientRect()));
            if (!specialFit || specialFit.result === 'UNREPRESENTABLE_SPECIAL') {
                forgetSizes();
                node.remove();
                return { status: 'drop' };
            }
            const reported = space.toLocal(node.getBoundingClientRect()), renderedRect = { width: reported.width, height: settledHeight(reported.height, rows) };
            // An image may come while the player is shown at another size than now. The comment is then read in the same way again.
            if (productAttempt) try { dependencies.images?.measured(node, reported, () => readPlayerSpace(player)?.toLocal(node.getBoundingClientRect()) ?? { width: 0, height: 0 }); } catch { /* Text only. */ }
            const metrics = overlayCore.createRenderedTextMetrics(normalized.text, renderedRect.width);
            const commentWidth = metrics?.renderedWidth;
            const speed = speedOf(commentWidth, surfaceRect.width, overlayCore.calculateCompensatedDanmakuDuration(surfaceRect.width, commentWidth), video, specialFit);
            const commitAt = performance.now();
            const currentBounds = readSurfaceBounds(space);
            const commitRectangle = { ...launchProof?.rectangle, snapshotAt: commitAt / 1000, occlusionHistoryKnown: true };
            const refreshedGeometry = state.subtitleGeometryAdapter?.refresh();
            const activeGeometry = snapshotActiveGeometry(currentBounds, space);
            const allowanceClass = window.LiveFlowSchedulerFoundations.getDensityVisualPolicy(launchProof?.density)?.collisionAllowanceClass;
            const allowance = phase5Tuning.collisionAllowances[allowanceClass];
            if (!launchProof?.rectangle || !launchProof.surfaceBounds || !allowance || !activeGeometry ||
                launchProof.settingsSnapshot !== settingsSnapshot ||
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
                forgetSizes();
                node.remove();
                return { status: 'drop' };
            }
            if (special) lastPaidAt = now;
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
            node.style.top = `${launchProof.lane * lanePitch}px`;
            if (productAttempt) {
                if (!productAttempt.current()) return { status: 'drop' };
                productAttempt.started = true;
            }
            node.style.visibility = 'visible';
            if (productAttempt && !productAttempt.current()) return { status: 'drop' };
            if (productAttempt) productAttempt.nativeAttempted = true;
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
                    y: currentBounds.top + launchProof.lane * lanePitch, offset: launchProof.lane * lanePitch,
                    width: commentWidth, height: renderedRect.height, velocity: speed, anchorIndex,
                    semanticClass: special ? 'SPECIAL' : 'NORMAL' })
            };
            if (productAttempt) {
                Object.assign(productAttempt.record, activeRecord); productAttempt.visibleActive = true;
                if(productAttempt.nativeReturned)dependencies.afterStart?.();
            } else state.activeDanmaku.set(token, own(activeRecord));
            if (observation) commitObservation(observation);
            let finished;
            try { finished = animation.finished; }
            catch (error) {
                if (productAttempt)
                    fault(observation?.identity || null, 'SETTLEMENT_UNOBSERVABLE');
                throw error;
            }
            if (productAttempt) {
                const clean = () => productAttempt.clean();
                try {
                    // The captured Promise intrinsic checks the receiver's
                    // brand across realms without invoking its own then.
                    const next = nativeThen.call(finished,
                        () => { productAttempt.settled('FINISHED'); clean(); },
                        () => { productAttempt.settled('REJECTED'); clean(); });
                    nativeThen.call(next, undefined, () => { if (!productAttempt.cleanupAttempted) clean(); });
                } catch {
                    productAttempt.native = 'UNKNOWN';
                    fault(observation?.identity || null, 'SETTLEMENT_UNOBSERVABLE');
                    return { status: 'drop' };
                }
            } else finished.then(() => {
                cleanupToken(token, node, observation);
            }).catch(() => {
                cleanupToken(token, node, observation);
            });
            if (observation) observeFinished(observation, finished);
            return { status: 'rendered' };
        }

        return Object.freeze({ currentDocument:()=>document, currentState:()=>inputState, cleanupOverlay, cleanupPresentation, attachOverlay, applyOverlaySurfaceRect,
            ownsEpoch: value => value === epoch,
            markSubtitleGeometryDirty(signal) {
                const marked = state.subtitleGeometryAdapter?.markDirty(signal);
                if (signal === geometryCore.DIRTY_SIGNALS.RESIZE) noteSurface();
                return marked;
            },
            noteSurface, surfaceFrame, forgetSizes,
            snapshotActiveGeometry, isOwnDrawing, readSubtitleGeometry, readCaptionBoxes, isCaptionTrackEnabled,
            createDanmakuNode, applySpecialFit, getCandidateProof, renderDanmaku, registerAttempt, keptLease,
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
            pending, getPending, privateEntry } = dependencies;
        const MAX_MESSAGES = 500;
        // Dormant CommonJS composition only; the browser path never loads this module.
        const admissionFactory = privateEntry ? require('./bridge-admission.js').createBridgeAdmissionObserver : null;
        const registrations = privateEntry ? new WeakMap() : null;
        const faults = privateEntry ? new Set() : null;
        const dispositionProofs = privateEntry ? new WeakMap() : null;
        let dispositionProofCount = 0;
        let active = null, delivering = false, processing = false, keptCount = 0;
        const pacer = overlayCore?.createArrivalPacer?.() ?? null;
        const isSpecial = message => message.messageType === 'superChat' || message.messageType === 'superSticker';
        // One release time for each comment, in their order. A paid comment and one of the streamer or a moderator is not held.
        const isHeld = message => !isSpecial(message) && !['owner', 'moderator'].includes(message.authorRole);
        function planReleases(runtime, messages) {
            if (state.currentChatMode !== 'live' || !pacer) return null;
            const waiting = runtime.queue.snapshot(), now = performance.now();
            const times = pacer.plan({ now, count: messages.filter(isHeld).length, waiting: waiting.length,
                heldUntil: waiting.reduce((latest, item) => Math.max(latest, item.releaseAt ?? now), now) });
            let index = 0;
            return messages.map(message => isHeld(message) ? times[index++] : undefined);
        }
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
            // A comment that is pushed out at once by the one that comes looks like one that was never taken in, and ends the accounting.
            runtime?.makeRoom?.();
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
        messages.forEach((message, index) => {
            if (productInvalidated(productLease)) return;
            if (active) active.visited[index] = true;
            if (message.id && messageIds.has(message.id)) {
                if (active) record(index, 'EXACT_ID_DUPLICATE');
                return;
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
        if (productInvalidated(productLease)) return;
        scheduleDanmakuBatch(newMessages, pendingOwner, productLease);
        if (productInvalidated(productLease)) return;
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

    // `kept`: comments of an older place, from the memory of the page, for a live picture behind its head. They are no batch of an answer.
    function scheduleDanmakuBatch(messages, pendingOwner = null, productLease, kept = false) {
        if (productInvalidated(productLease)) return;
        if (!isEffectiveDisplayActive()) {
            if (active) markScheduled('DISPLAY_SUPPRESSED');
            return;
        }
        const media = getCurrentMainMedia();
        if (productInvalidated(productLease)) return;
        if (!media || !overlayCore?.isMainContentPlaybackEligible?.(media.player, media.video) ||
            (state.currentChatMode === 'live' && media.video.seeking === true)) {
            if (active) markScheduled('MEDIA_SUPPRESSED');
            state.phase3Runtime?.clear();
            return;
        }
        // The picture is behind the head of the live: what comes now is not of its time. What waits for the picture stays.
        if (!kept && state.currentChatMode === 'live' && dependencies.behind?.() === true) {
            if (active) markScheduled('MEDIA_SUPPRESSED');
            return;
        }
        if (productInvalidated(productLease)) return;
        if (state.phase3Runtime && state.phase3RuntimeVideo !== media.video) cleanupOverlay();
        if (productInvalidated(productLease)) return;
        const runtime = ensurePhase3Runtime();
        if (productInvalidated(productLease)) return;
        if (!runtime) {
            if (active) active.scheduled.forEach((index) => observeAdmission(null, index, null, null, productLease));
            return;
        }
        ensureSubtitleGeometryObservers(media.player);
        if (productInvalidated(productLease)) return;
        ensurePlaybackContextObserver(media.player);
        if (productInvalidated(productLease)) return;
        const scheduledGeneration = state.rendererGeneration;
        const scheduledVideo = media.video;
        const launchSettingsSnapshot = state.runtimeSettings, taken = dependencies.takenBack?.(kept);
        const visibleMessages = Array.isArray(messages)
            ? messages.filter((message, index) => {
                const gone = taken?.(message) === true;
                const visible = !gone && overlayCore.isMessageVisibleForSettings(message, launchSettingsSnapshot);
                if (active) {
                    const original = active.scheduled[index];
                    if (visible) active.visible.push(original); else record(original, gone ? 'RETRACTED' : 'VISIBILITY_FILTERED');
                }
                return visible;
            })
            : [];
        if (productInvalidated(productLease)) return;
        observeCurrentWindowSourceActivity(runtime, visibleMessages, media, productLease);
        if (productInvalidated(productLease)) return;
        const releases = kept ? null : planReleases(runtime, visibleMessages);
        visibleMessages.forEach((message, index) => {
            if (productInvalidated(productLease)) return;
            const payload = {
            message,
            ...(typeof privateEntry?.isProductCurrent === 'function' ? { productLease } : {}),
            pendingOwner,
            generation: scheduledGeneration,
            pageLifecycleGeneration: state.currentPageLifecycleGeneration,
            video: scheduledVideo,
            settingsSnapshot: launchSettingsSnapshot
            };
            if (kept) privateEntry?.markKept?.(payload);
            if (enqueue(runtime, payload, {
            id: (kept ? `kept:${++keptCount}:` : '') + (message.id || `${scheduledGeneration}:${performance.now()}:${index}`),
            enqueuedAt: performance.now(),
            ...(releases?.[index] === undefined ? {} : { releaseAt: releases[index] }),
            rendererType: message.messageType === 'superChat'
                ? 'liveChatPaidMessageRenderer'
                : message.messageType === 'superSticker' ? 'liveChatPaidStickerRenderer' : 'liveChatTextMessageRenderer',
            footprint: message.messageType === 'superChat' || message.messageType === 'superSticker'
                ? { width: 520, height: 68, kind: 'SPECIAL' }
                : { width: 720, height: phase5Tuning.lineHeight, kind: 'NORMAL' }
            }, index, productLease)) {
                dependencies.admitted?.(message, launchSettingsSnapshot, kept);
            }
        });
        if (productInvalidated(productLease)) return;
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
            // Null while an answer is on its way through: whoever asks then has to ask again after it.
            showKept(messages, owner, productLease) {
                if (processing || delivering) return null;
                const run = () => scheduleDanmakuBatch(messages, (getPending ? getPending() : pending).clonePendingOwner(owner), productLease, true);
                if (typeof privateEntry?.withProductReceiver === 'function') privateEntry.withProductReceiver(productLease, run); else run();
                return true;
            },
            currentSourceActivityBinding, registerBatch, processRegisteredBatch,
            observationStatus: () => Object.freeze({ state: !faults ? 'DORMANT' : faults.size ? 'UNKNOWN' : 'OBSERVING',
                faults: Object.freeze(faults ? [...faults] : []), scopeClosure: 'NOT_IMPLEMENTED' })
        });
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = Object.freeze({ createRenderer, createContentHandoff, startContent, createManagementUI });
        return;
    }

function createManagementUI({realm, api, write, validRoute, target, recovering, reloadPage}) {
    let noticeTarget, message='', media='media', busy=false, navigating=false;
    // flowing means that an Animation started after the last interruption.
    let flowing=false, detailKey='', revision=0;
    // An offer belongs to one safe stop. It is dropped with that stop and grants no READ.
    let reloadOffer=null, reloadUsed=false;
    function clearNotice(){message='';media='media';flowing=false;noticeTarget=undefined;reloadOffer=null;}
    function notice(id,key){
        if(disposed||navigating||!id||id!==target())return;
        if(id!==noticeTarget){clearNotice();noticeTarget=id;}
        const previous=message, previousMedia=media;
        if(['ad','pause','ended','wait','media'].includes(key)){media=key;if(key!=='media')flowing=false;}
        else message=key;
        if(previous!==message||previousMedia!==media){
            if(!reloads())reloadOffer=null;
            schedule();
        }
    }
    function schedule(){
        if(disposed||scheduled)return;
        scheduled=true;
        realm.queueMicrotask(()=>{scheduled=false;if(!disposed)render();});
    }
    function restart(event){
        if(event.isTrusted!==true||navigating||busy||!loaded||!enabled)return;
        const next=placement(), candidate=owner;
        if(!next||!mounted||mounted.reset!==event.currentTarget||!mounted.bar.isConnected||
           mounted.reset.parentNode!==mounted.bar||mounted.bar.parentNode!==next.parent||
           mounted.bar.nextSibling!==next.before||!candidate||!isCurrent(candidate)||recovering())return;
        revision++;
        busy=true;flowing=false;
        try{
            paint();
            if(isCurrent(candidate))candidate.restart();
        }catch{/* The bar shows what really moves. */}
        finally{
            realm.setTimeout(()=>{busy=false;if(!disposed)paint();},500);
        }
    }
    // The circular arrow belongs to the restart button alone. The centre never shows it.
    const VIEW=Object.freeze({
        off:['',''],flow:['›››››','','movingFlow'],wait:['⋯','shortWait','movingWait'],
        prepare:['⋯','shortPrepare','movingPrepare'],pause:['Ⅱ','','movingPause'],
        ad:['AD','','movingAd'],reset:['⋯','shortPrepare','movingReset'],auto:['⋯','shortAuto','movingAuto'],
        unknown:['―','','movingUnknown'],none:['―','movingNone','movingNone'],stop:['⚠','shortStop','movingStop'],
        // The picture of a live is behind its head: with the comments of that place, or without any.
        past:['‹‹','shortPast','movingPast'],behind:['―','shortBehind','movingBehind']
    });
    // What is read out, and what has words to open. A restart is over at once, so there is nothing to open.
    const NOTIFY=new Set(['ad','reset','auto','unknown','none','stop','past','behind']);
    const OPENS=new Set(['ad','auto','unknown','none','stop','past','behind']);
    function displayState(){
        if(busy&&!flowing)return 'reset';
        if(message==='movingStop')return 'stop';
        if(!enabled)return 'off';
        if(navigating)return 'prepare';
        if(media==='ad')return 'ad';
        if(recovering())return 'auto';
        if(message)return message==='movingNone'?'none':'unknown';
        if(media==='ended')return 'wait';
        if(media==='pause')return 'pause';
        if(!owner||owner.admitted?.()!==true)return 'prepare';
        const place=owner.place?.();
        if(place==='SYNC')return 'past';
        if(place==='HOLD')return 'behind';
        return flowing?'flow':'wait';
    }
    // Both are the end for this page. A new page is a new start, and only the viewer can ask for it.
    const RELOADS=new Set(['stop','unknown']), reloads=()=>RELOADS.has(displayState());
    function toggleDetail(event){
        if(event.isTrusted!==true||disposed||!mounted||mounted.state!==event.currentTarget||!OPENS.has(mounted.bar.dataset.state))return;
        const name=mounted.bar.dataset.state;
        reloadOffer=null;
        detailKey=detailKey?'':name;
        if(RELOADS.has(detailKey)&&canReload())reloadOffer={target:noticeTarget,owner,revision};
        paint();
    }
    function canReload(){
        const next=placement();
        return !disposed&&!reloadUsed&&!navigating&&reloads()&&!recovering()&&
            !!noticeTarget&&noticeTarget===target()&&!!next&&!!mounted?.bar.isConnected&&
            mounted.bar.parentNode===next.parent&&mounted.bar.nextSibling===next.before;
    }
    function cancelReload(event){
        if(disposed||!mounted||mounted.cancel!==event.currentTarget||event.isTrusted!==true)return;
        reloadOffer=null;detailKey='';
        paint();
        mounted.state.focus?.();
    }
    function confirmReload(event){
        if(event.isTrusted!==true)return;
        const offer=reloadOffer;
        reloadOffer=null;
        if(!offer||!canReload()||detailKey!==displayState()||offer.target!==target()||offer.owner!==owner||offer.revision!==revision||
           mounted.confirm!==event.currentTarget||mounted.confirm.parentNode!==mounted.actions||
           mounted.actions.parentNode!==mounted.bar){
            paint();return;
        }
        reloadUsed=true;
        paint();
        try{reloadPage();}catch{/* The notice stays; there is no second try. */}
    }
    // The area without comments. The bar holds only which row is open; the area itself belongs to the owner.
    let areaRow='', areaNote='', areaWasEditing=false;
    function areaOf(){return owner&&isCurrent(owner)&&!navigating&&!recovering()?owner.area??null:null;}
    function areaReady(event,name){
        const next=placement();
        return event.isTrusted===true&&!disposed&&loaded&&!!next&&!!mounted?.bar.isConnected&&mounted[name]===event.currentTarget&&
            mounted.bar.parentNode===next.parent&&mounted.bar.nextSibling===next.before;
    }
    function openArea(event){
        const area=areaOf();
        if(!area||!areaReady(event,'area'))return;
        if(areaRow){closeArea(area);return;}
        const answer=area.begin();
        areaRow=answer==='ok'?'edit':'info';
        areaNote=answer==='ok'?'':answer==='size'?'areaTooSmall':'areaBusy';
        paint();
    }
    function closeArea(area){areaRow='';areaNote='';area.cancel();paint();mounted?.area.focus?.({preventScroll:true});}
    function runArea(name,run){return event=>{const area=areaOf();if(area&&areaRow&&areaReady(event,name))run(area);};}
    function areaKey(event){
        const area=areaOf();
        if(event.isTrusted!==true||event.key!=='Escape'||!area||!areaRow)return;
        event.preventDefault();event.stopPropagation();closeArea(area);
    }
    function paintArea(set){
        const {bar,area:button,panel,note,modes,areaApply,areaClear}=mounted, area=areaOf(), state=area?.state()??null;
        // An editing whose row cannot be shown ends.
        if(!area&&owner?.area?.state().editing)owner.area.interrupt();
        if(!state||areaRow==='edit'&&!state.editing||areaRow==='info'&&areaNote===''){areaRow='';areaNote='';}
        const [mark,name]=!state?.area?['none','avoidArea']:state.paused?['rest','avoidAreaPaused']:['on','avoidAreaActive'], shown=getUiMessage(name);
        if(bar.dataset.areaState!==mark)bar.dataset.areaState=mark;
        set(button,'aria-label',shown);set(button,'title',shown);
        const off=!state||!state.area&&!state.editing&&(!enabled||media==='ad');
        if(button.disabled!==off)button.disabled=off;
        set(button,'aria-expanded',String(!!areaRow));
        // The row closes by itself when the editing ends. A focus that would be lost goes back to the button.
        if(areaWasEditing&&!state?.editing&&!off&&!document.hidden&&!document.fullscreenElement&&
            (!document.activeElement||document.activeElement===document.body||panel.contains(document.activeElement)))button.focus?.({preventScroll:true});
        areaWasEditing=!!state?.editing;
        if(bar.dataset.area!==areaRow)bar.dataset.area=areaRow;
        const text=!areaRow?'':getUiMessage(areaRow==='info'?areaNote:state.judge==='small'?'areaSmall':state.judge==='large'?'areaLarge':'areaGuide');
        if(note.data!==text)note.data=text;
        const tone=areaRow==='edit'&&state.judge!=='ok'?'reason':'';
        if(bar.dataset.areaNote!==tone)bar.dataset.areaNote=tone;
        const invalid=areaRow!=='edit'||state.judge!=='ok';
        if(areaApply.disabled!==invalid)areaApply.disabled=invalid;
        if(areaClear.disabled===!!state?.area)areaClear.disabled=!state?.area;
        const choose=areaRow==='edit'&&state.modes;
        if(bar.dataset.areaModes!==String(choose))bar.dataset.areaModes=String(choose);
        for(const [name,node] of modes)set(node,'aria-pressed',String(state?.mode===name));
    }
    const {document, LiveFlowOverlayCore: core, LiveFlowSettingsCore: settings} = realm;
    const storage = api.storage;
    let mounted = null, styleNode = null, owner = null;
    let enabled = true, readState = 'idle', disposed = false, scheduled = false, loaded = false;
    let snapshot = settings.createSettingsSnapshot(), observedSettings = false;
    const MANAGEMENT_BAR_ID = 'liveflow-management-bar';
    const MANAGEMENT_STYLE_ID = 'liveflow-management-bar-style';
    const UI_FALLBACK_MESSAGES = Object.freeze({
        restartMoving:"Restart danmaku",
        movingReset:"Restarting danmaku…",
        movingAd:"Waiting for ad to end",
        movingAuto:"Recovering…",
        movingUnknown:"Chat status unknown. If this video has a chat, reload the page.",
        movingStarting:"Waiting for the stream to start. If it has started and no danmaku appears, reload the page.",
        movingNone:"Chat unavailable",
        movingStop:"Danmaku stopped. Reload the page.",
        movingPrepare:"Preparing danmaku",
        movingWait:"Waiting for new comments",
        movingPause:"Playback is paused",
        movingFlow:"Danmaku is moving",
        shortPrepare:"Starting",
        shortWait:"Waiting",
        shortAuto:"Resuming",
        shortStop:"Reload",
        shortPast:"Earlier scene",
        shortBehind:"No comments",
        movingPast:"The video is behind the live. Comments of this scene are shown.",
        movingBehind:"The video is behind the live, and the comments of this scene are not available. Press LIVE in the player to go back to the newest ones.",
        reloadPage:"Reload page",
        cancel:"Cancel",
        avoidArea:"Avoid area",
        avoidAreaActive:"Area active",
        avoidAreaPaused:"Area paused",
        areaGuide:"Drag to choose an area. Drag inside to move it, or a corner to resize it.",
        areaSmall:"Too small. Make each side at least 5% of the video.",
        areaLarge:"Too large. Use up to half of the video.",
        areaTooSmall:"The video is too small to choose an area (480 × 270 or more).",
        areaBusy:"Not available now (for example, during an ad or in full screen).",
        areaApply:"Apply",
        areaClear:"Remove",
        areaMove:"Move",
        areaTopLeft:"Top left",
        areaBottomRight:"Bottom right",
        managementBarLabel: 'LiveFlow controls',
        areaFrame:"Area without danmaku. Arrow keys move it, Shift and arrow keys resize it, Enter applies, Escape cancels.",
        liveFlowOn: 'LiveFlow ON',
        liveFlowOff: 'LiveFlow OFF'
    });

    const getUiMessage = key => core.getLocalizedMessage(api.i18n, key, UI_FALLBACK_MESSAGES[key]);
    function isCurrent(candidate) {
        return !disposed && owner === candidate && candidate.current();
    }
    function onSettingsChange(changes, area) {
        if (disposed || area !== 'local' || !changes?.[settings.STORAGE_KEY]) return;
        observedSettings = true;
        snapshot = settings.createSettingsSnapshot(changes[settings.STORAGE_KEY].newValue);
        if (owner && isCurrent(owner)) owner.onSettings(snapshot);
    }
    storage?.onChanged?.addListener(onSettingsChange);
    const ready = settings.getStoredSettings(storage?.local).then(value => {
        if (disposed) return;
        if (!observedSettings) snapshot = settings.createSettingsSnapshot(value);
        enabled = snapshot.displayEnabled === true;
        loaded = true;
        paint();
    });
    function onClick(event) {
        // A click made by the page is not a choice of the viewer.
        if (event.isTrusted !== true || disposed || !loaded || !mounted?.bar.isConnected ||
            mounted.toggle !== event.currentTarget) return;
        const current = placement();
        if (!current || mounted.bar.parentNode !== current.parent || mounted.bar.nextSibling !== current.before) return;
        enabled = core.reduceDisplayState({userEnabled:enabled},
            {type:'set-user-enabled', value:!enabled}).userEnabled;
        flowing=false;
        paint();
        if (owner && isCurrent(owner)) owner.onDisplay(enabled);
        void settings.updateSettings(storage?.local, snapshot, {displayEnabled:enabled});
    }
        function ensureManagementStyle() {
        if (document.getElementById(MANAGEMENT_STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = MANAGEMENT_STYLE_ID;
        style.textContent = `
            #${MANAGEMENT_BAR_ID} {
                display: flex;
                flex-wrap: wrap;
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
            #${MANAGEMENT_BAR_ID} .liveflow-restart { margin-left: auto; }
            #${MANAGEMENT_BAR_ID} .liveflow-restart:disabled { opacity:.5; cursor:default; }
            #${MANAGEMENT_BAR_ID} .liveflow-detail {
                position: absolute;
                width: 1px;
                height: 1px;
                overflow: hidden;
                clip-path: inset(50%);
                font-size: 12px;
                overflow-wrap: anywhere;
            }
            #${MANAGEMENT_BAR_ID}[data-detail="true"] .liveflow-detail {
                position: static;
                flex: 1 0 100%;
                height: auto;
                padding-bottom: 6px;
                clip-path: none;
            }
            #${MANAGEMENT_BAR_ID} .liveflow-toggle-button {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                max-width: calc(100% - 100px);
                overflow: hidden;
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
            #${MANAGEMENT_BAR_ID} .liveflow-state {
                display: flex;
                flex: 1 1 0;
                align-items: center;
                justify-content: center;
                gap: 5px;
                min-width: 0;
                overflow: hidden;
                padding: 0 2px;
                font-size: 13px;
                white-space: nowrap;
            }
            #${MANAGEMENT_BAR_ID} .liveflow-state-words { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
            #${MANAGEMENT_BAR_ID} .liveflow-state:disabled { cursor: default; }
            #${MANAGEMENT_BAR_ID} button:hover:enabled { background-color: color-mix(in srgb, currentColor 9%, transparent); }
            #${MANAGEMENT_BAR_ID}[data-detail="true"] .liveflow-state { background: color-mix(in srgb, currentColor 14%, transparent); }
            #${MANAGEMENT_BAR_ID} .liveflow-info { display: none; }
            #${MANAGEMENT_BAR_ID}[data-opens="true"] .liveflow-info {
                display: block;
                flex: 0 0 auto;
                box-sizing: border-box;
                width: 15px;
                height: 15px;
                border: 1.5px solid currentColor;
                border-radius: 50%;
                font: 700 10px/12px Roboto, Arial, sans-serif;
                text-align: center;
            }
            #${MANAGEMENT_BAR_ID} .liveflow-info::before { content: 'i'; }
            #${MANAGEMENT_BAR_ID}[data-detail="true"] .liveflow-info::before { content: '×'; }
            #${MANAGEMENT_BAR_ID} .liveflow-reload { display: none; }
            #${MANAGEMENT_BAR_ID}[data-reload="true"] .liveflow-reload {
                display: flex;
                flex: 1 0 100%;
                flex-wrap: wrap;
                gap: 8px;
                padding-bottom: 6px;
            }
            #${MANAGEMENT_BAR_ID} .liveflow-detail, #${MANAGEMENT_BAR_ID} .liveflow-reload { order: 1; }
            /* One accent for the bar and for the frame over the video, in each theme. */
            #${MANAGEMENT_BAR_ID}, #liveflow-avoid-layer { --liveflow-accent: #3ea6ff; --liveflow-on-accent: #0f0f0f; --liveflow-invalid: #ff8983; }
            :root:not([dark]) #${MANAGEMENT_BAR_ID}, :root:not([dark]) #liveflow-avoid-layer { --liveflow-accent: #065fd4; --liveflow-on-accent: #fff; --liveflow-invalid: #c00; }
            #${MANAGEMENT_BAR_ID} .liveflow-restart, #${MANAGEMENT_BAR_ID} .liveflow-area { border-radius: 22px; }
            #${MANAGEMENT_BAR_ID} .liveflow-icon {
                display: block;
                width: 22px;
                height: 22px;
                margin: auto;
                fill: none;
                stroke: currentColor;
                stroke-width: 2;
                stroke-linecap: round;
                stroke-linejoin: round;
                pointer-events: none;
            }
            #${MANAGEMENT_BAR_ID} .liveflow-area:disabled { opacity: .5; cursor: default; }
            #${MANAGEMENT_BAR_ID} .liveflow-area[aria-expanded="true"] { background-color: color-mix(in srgb, currentColor 14%, transparent); }
            /* The sign inside the frame tells the state without its colour. */
            #${MANAGEMENT_BAR_ID} .liveflow-area-on, #${MANAGEMENT_BAR_ID} .liveflow-area-rest { display: none; }
            #${MANAGEMENT_BAR_ID}[data-area-state="on"] .liveflow-area-on, #${MANAGEMENT_BAR_ID}[data-area-state="rest"] .liveflow-area-rest { display: inline; }
            #${MANAGEMENT_BAR_ID}[data-area-state="on"] .liveflow-area {
                color: var(--liveflow-accent);
                background-color: color-mix(in srgb, var(--liveflow-accent) 14%, transparent);
            }
            #${MANAGEMENT_BAR_ID}[data-area-state="on"] .liveflow-area:hover:enabled, #${MANAGEMENT_BAR_ID}[data-area-state="on"] .liveflow-area[aria-expanded="true"] {
                background-color: color-mix(in srgb, var(--liveflow-accent) 24%, transparent);
            }
            #${MANAGEMENT_BAR_ID} .liveflow-area-row { display: none; }
            #${MANAGEMENT_BAR_ID}[data-area="edit"] .liveflow-area-row, #${MANAGEMENT_BAR_ID}[data-area="info"] .liveflow-area-row {
                display: flex;
                order: 2;
                flex: 1 0 100%;
                flex-wrap: wrap;
                align-items: center;
                gap: 4px;
                box-sizing: border-box;
                max-width: 100%;
                padding-bottom: 4px;
            }
            #${MANAGEMENT_BAR_ID} .liveflow-area-note { flex: 1 1 16em; min-width: 0; font-size: 12px; font-weight: 400; overflow-wrap: anywhere; color: color-mix(in srgb, currentColor 75%, transparent); }
            #${MANAGEMENT_BAR_ID}[data-area-note="reason"] .liveflow-area-note { color: var(--liveflow-invalid); }
            /* A pill of 36 pixels inside a button of 44: the rest is a border that nobody sees but every finger finds. */
            #${MANAGEMENT_BAR_ID} .liveflow-primary, #${MANAGEMENT_BAR_ID} .liveflow-secondary, #${MANAGEMENT_BAR_ID} .liveflow-area-mode {
                border: solid transparent;
                border-width: 4px 0;
                border-radius: 22px;
                padding: 0 16px;
                background-clip: padding-box;
            }
            #${MANAGEMENT_BAR_ID} .liveflow-primary { color: var(--liveflow-on-accent); background-color: var(--liveflow-accent); }
            #${MANAGEMENT_BAR_ID} .liveflow-primary:hover:enabled { background-color: color-mix(in srgb, var(--liveflow-accent) 86%, var(--liveflow-on-accent)); }
            #${MANAGEMENT_BAR_ID} .liveflow-primary:active:enabled { background-color: color-mix(in srgb, var(--liveflow-accent) 74%, var(--liveflow-on-accent)); }
            #${MANAGEMENT_BAR_ID} .liveflow-primary:focus-visible { outline-color: var(--liveflow-accent); }
            #${MANAGEMENT_BAR_ID} .liveflow-primary:disabled { color: inherit; background-color: color-mix(in srgb, currentColor 14%, transparent); opacity: .5; cursor: default; }
            #${MANAGEMENT_BAR_ID} .liveflow-secondary:active:enabled, #${MANAGEMENT_BAR_ID} .liveflow-area-mode:active:enabled { background-color: color-mix(in srgb, currentColor 18%, transparent); }
            #${MANAGEMENT_BAR_ID} .liveflow-area-mode[aria-pressed="true"] { color: var(--liveflow-accent); background-color: color-mix(in srgb, var(--liveflow-accent) 14%, transparent); }
            #${MANAGEMENT_BAR_ID} .liveflow-area-modes { display: none; }
            #${MANAGEMENT_BAR_ID}[data-area-modes="true"] .liveflow-area-modes { display: flex; flex-wrap: wrap; gap: 4px; }
            #${MANAGEMENT_BAR_ID}[data-area="info"] .liveflow-area-apply { display: none; }
            #${MANAGEMENT_BAR_ID} .liveflow-area-clear:disabled { display: none; }
            #${MANAGEMENT_BAR_ID}[data-state="flow"] .liveflow-state {
                color: var(--yt-spec-call-to-action, #3ea6ff);
                letter-spacing: 3px;
                animation: liveflow-read-indicator 1.2s ease-in-out infinite alternate;
            }
            /* One outline and never two: a comment has the shadow of its role, a card the stroke below. */
            .liveflow-danmaku { display: inline-flex; align-items: center; gap: 6px; max-width: none; white-space: nowrap; -webkit-text-stroke: 0; }
            .liveflow-danmaku-avatar { flex: 0 0 22px; width: 22px; height: 22px; border-radius: 50%; object-fit: cover; }
            .liveflow-danmaku-author { flex: 0 0 auto; font-weight: 700; }
            .liveflow-danmaku-message { flex: 0 0 auto; min-width: 0; overflow: visible; text-overflow: clip; white-space: nowrap; }
            .liveflow-danmaku-emoji { width: 1.2em; height: 1.2em; object-fit: contain; vertical-align: middle; }
            .liveflow-danmaku-special { box-sizing: border-box; display: flex; flex-direction: column; align-items: stretch; gap: 2px; width: max-content; min-width: 180px; min-height: 68px; height: auto; padding: 4px 8px; overflow: visible; border-radius: 8px; background: rgba(24,24,24,.8); color: #fff; }
            .liveflow-danmaku-special-header, .liveflow-danmaku-special-body { display: flex; min-width: 0; align-items: center; gap: 6px; }
            .liveflow-danmaku-special-header { flex: 0 0 28px; white-space: nowrap; }
            .liveflow-danmaku-special-body { flex: 1 1 28px; overflow: visible; white-space: nowrap; }
            .liveflow-danmaku-special.liveflow-danmaku-one-row { flex-direction: row; align-items: center; gap: 8px; min-width: 0; min-height: 36px; }
            .liveflow-danmaku-one-row > .liveflow-danmaku-special-header, .liveflow-danmaku-one-row > .liveflow-danmaku-special-body { flex: 0 0 auto; }
            .liveflow-danmaku-special .liveflow-danmaku-message { flex: 0 0 auto; overflow: visible; text-overflow: clip; white-space: nowrap; overflow-wrap: normal; }
            .liveflow-danmaku-special .liveflow-danmaku-author { flex: 0 0 auto; min-width: 0; overflow: visible; text-overflow: clip; white-space: nowrap; color: #fff; }
            .liveflow-danmaku-amount { flex: 0 0 auto; white-space: nowrap; padding: 1px 5px; border-radius: 4px; background: rgba(0,0,0,.25); color: #fff; font-weight: 700; }
            .liveflow-danmaku-sticker { flex: 0 0 32px; width: 32px; height: 32px; object-fit: contain; }
            .liveflow-danmaku[data-author-role="guest"] { color: #fff; text-shadow: ${core.createOutlineShadow(2.4, '#404040')}; }
            .liveflow-danmaku[data-author-role="member"] { color: #99ffaa; text-shadow: ${core.createOutlineShadow(1.1, '#0b2011')}; }
            .liveflow-danmaku[data-author-role="moderator"] { color: #70b7ff; text-shadow: ${core.createOutlineShadow(1.1, '#0e2338')}; }
            .liveflow-danmaku[data-author-role="owner"] { color: #ffd75e; text-shadow: ${core.createOutlineShadow(1.1, '#302709')}; }
            .liveflow-danmaku.liveflow-danmaku-special { text-shadow: none; -webkit-text-stroke: .8px rgba(0,0,0,.85); paint-order: stroke fill; }
            .liveflow-danmaku img { -webkit-text-stroke: 0; }
            @keyframes liveflow-read-indicator { from { opacity: .35; } to { opacity: 1; } }
            @media (prefers-reduced-motion: reduce) {
                #${MANAGEMENT_BAR_ID}[data-state="flow"] .liveflow-state { animation: none; }
            }
        `;
        styleNode = style;
        const parent = document.head || document.documentElement;
        write(parent, style, true, () => parent.appendChild(style));
    }

    // A picture on a button, made of our own lines. The name and the state of the button are told by its label.
    function icon(...lines) {
        const space='http://www.w3.org/2000/svg', picture=document.createElementNS(space,'svg');
        for(const [key,value] of [['class','liveflow-icon'],['viewBox','0 0 24 24'],['aria-hidden','true'],['focusable','false']])picture.setAttribute(key,value);
        for(const [name,shape] of lines){
            const path=document.createElementNS(space,'path');
            if(name)path.setAttribute('class',name);
            path.setAttribute('d',shape);
            picture.appendChild(path);
        }
        return picture;
    }
    function createBar() {
        const bar = document.createElement('div');
        bar.id = MANAGEMENT_BAR_ID;
        bar.setAttribute('role', 'toolbar');
        bar.setAttribute('aria-label', getUiMessage('managementBarLabel'));

        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'liveflow-toggle-button';
        toggle.addEventListener('click', onClick);
        const statusIcon = document.createElement('span');
        statusIcon.className = 'liveflow-status-icon';
        statusIcon.setAttribute('aria-hidden', 'true');
        const toggleLabel = document.createElement('span');
        toggleLabel.className = 'liveflow-toggle-label';
        const label = document.createTextNode('');
        toggleLabel.append(label);
        toggle.append(statusIcon, toggleLabel);

        const state=document.createElement('button'), stateText=document.createTextNode('');
        state.type='button';
        state.className='liveflow-state';
        // The sign beside the words is drawn by CSS alone. It is there only while there is something to open.
        const words=document.createElement('span'), sign=document.createElement('span');
        words.className='liveflow-state-words';
        words.append(stateText);
        sign.className='liveflow-info';
        sign.setAttribute('aria-hidden','true');
        state.append(words,sign);
        state.addEventListener('click',toggleDetail);

        const reset=document.createElement('button');
        reset.type='button';
        reset.className='liveflow-restart';
        reset.append(icon(['','M18.58 14.39A7 7 0 1 1 16.95 7.05L19.5 9.6M19.5 5v4.6h-4.6']));
        reset.title=getUiMessage('restartMoving');
        reset.setAttribute('aria-label',reset.title);
        reset.addEventListener('click',restart);
        // The live region holds important notices only. It becomes visible on request.
        const status=document.createElement('span'), text=document.createTextNode('');
        status.className='liveflow-detail';
        status.id=MANAGEMENT_BAR_ID+'-detail';
        state.setAttribute('aria-controls',status.id);
        status.setAttribute('role','status');
        status.setAttribute('aria-live','polite');
        status.append(text);
        const actions=document.createElement('span'), confirm=document.createElement('button'), cancel=document.createElement('button');
        actions.className='liveflow-reload';
        for(const [button,key,run] of [[confirm,'reloadPage',confirmReload],[cancel,'cancel',cancelReload]]){
            button.type='button';
            button.className=run===confirmReload?'liveflow-primary':'liveflow-secondary';
            button.textContent=getUiMessage(key);
            button.addEventListener('click',run);
        }
        actions.append(confirm,cancel);
        const press=(name,key,run)=>{
            const button=document.createElement('button');
            button.type='button';
            button.className=name;
            if(key)button.textContent=getUiMessage(key);
            button.addEventListener('click',run);
            return button;
        };
        const area=press('liveflow-area','',openArea);
        area.append(icon(['','M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3'],
            ['liveflow-area-on','M8.5 12.2l2.5 2.5 4.6-5.2'],['liveflow-area-rest','M10 9.5v5M14 9.5v5']));
        const panel=document.createElement('span'), noteLine=document.createElement('span'), note=document.createTextNode(''), choice=document.createElement('span');
        panel.className='liveflow-area-row';
        panel.id=MANAGEMENT_BAR_ID+'-area';
        panel.addEventListener('keydown',areaKey);
        area.setAttribute('aria-controls',panel.id);
        noteLine.className='liveflow-area-note';
        noteLine.setAttribute('role','status');
        noteLine.append(note);
        choice.className='liveflow-area-modes';
        const modes=[['move','areaMove'],['tl','areaTopLeft'],['br','areaBottomRight']].map(([name,key])=>
            [name,press('liveflow-area-mode',key,runArea('mode-'+name,area=>area.mode(name)))]);
        choice.append(...modes.map(([,button])=>button));
        const areaApply=press('liveflow-area-apply liveflow-primary','areaApply',runArea('areaApply',area=>area.confirm()));
        const areaCancel=press('liveflow-area-cancel liveflow-secondary','cancel',runArea('areaCancel',area=>closeArea(area)));
        const areaClear=press('liveflow-area-clear liveflow-secondary','areaClear',runArea('areaClear',area=>{area.clear();closeArea(area);}));
        panel.append(noteLine,choice,areaApply,areaCancel,areaClear);
        bar.append(toggle,state,reset,status,actions,area,panel);
        return {bar,toggle,label,state,stateText,reset,status,text,actions,confirm,cancel,area,panel,note,modes,areaApply,areaCancel,areaClear,
            ...Object.fromEntries(modes.map(([name,button])=>['mode-'+name,button]))};
    }
    function paint() {
        if (!mounted) return;
        const {bar,toggle,label} = mounted;
        const currentTarget=target();
        if(noticeTarget!==currentTarget){clearNotice();noticeTarget=currentTarget;}
        const name=displayState(), [glyph,short,usual]=VIEW[name], full=name==='unknown'&&message==='movingStarting'?message:usual, important=NOTIFY.has(name), opens=OPENS.has(name);
        if(detailKey&&detailKey!==name)detailKey='';
        if(reloadOffer&&(!RELOADS.has(detailKey)||reloadOffer.owner!==owner||!!recovering()))reloadOffer=null;
        const set=(node,key,value)=>{if(node.getAttribute(key)!==value)node.setAttribute(key,value);};
        const shown=short?glyph+' '+getUiMessage(short):glyph, described=full?getUiMessage(full):'';
        if(bar.dataset.state!==name)bar.dataset.state=name;
        if(bar.dataset.detail!==String(!!detailKey))bar.dataset.detail=String(!!detailKey);
        if(bar.dataset.reload!==String(!!reloadOffer))bar.dataset.reload=String(!!reloadOffer);
        if(mounted.stateText.data!==shown)mounted.stateText.data=shown;
        set(mounted.state,'aria-label',described);set(mounted.state,'title',described);
        set(mounted.state,'aria-expanded',String(!!detailKey));
        if(bar.dataset.opens!==String(opens))bar.dataset.opens=String(opens);
        if(mounted.state.disabled===opens)mounted.state.disabled=!opens;
        if(mounted.text.data!==(important?described:''))mounted.text.data=important?described:'';
        mounted.reset.disabled=navigating||busy||!loaded||!enabled||!owner||!!recovering();
        if(mounted.reset.getAttribute('aria-busy')!==String(busy))mounted.reset.setAttribute('aria-busy',String(busy));
        paintArea(set);
        const view = core.getManagementBarViewModel({userEnabled:enabled,readState,
            enabledLabel:getUiMessage('liveFlowOn'),disabledLabel:getUiMessage('liveFlowOff')});
        for (const key of ['enabled','readState','statusShape']) {
            const value = String(view[key]);
            if (bar.dataset[key] !== value) bar.dataset[key] = value;
        }
        if (label.data !== view.toggleLabel) label.data = view.toggleLabel;
        if (toggle.getAttribute('aria-pressed') !== String(view.togglePressed))
            toggle.setAttribute('aria-pressed', String(view.togglePressed));
        if (toggle.disabled === loaded) toggle.disabled = !loaded;
    }
    function remove(node) {
        // Without its bar an editing could not be ended.
        if (node && node === mounted?.bar) owner?.area?.interrupt();
        const parent = node?.parentNode;
        if (parent && node.ownerDocument === document)
            write(parent, node, false, () => parent.removeChild(node));
    }
    function invalidate() {
        const last = owner;
        flowing = false;
        owner = null;
        last?.area?.interrupt();
        readState = 'idle';
        paint();
    }
    function placement() {
        const valid = node => node?.isConnected === true && node.ownerDocument === document;
        if (!validRoute()) return null;
        const watches = document.querySelectorAll('ytd-watch-flexy');
        const watch = watches.length === 1 ? watches[0] : null;
        if (!valid(watch)) return null;
        const anchors = watch.querySelectorAll('#below');
        const before = anchors.length === 1 ? anchors[0] : null;
        const parent = before?.parentElement;
        if (!valid(before) || !valid(parent) || !watch.contains(before) || !watch.contains(parent)) return null;
        return {parent,before};
    }
    function render() {
        if (owner && !isCurrent(owner)) invalidate();
        const next = placement(), existing = document.getElementById(MANAGEMENT_BAR_ID);
        if (!next || existing && existing !== mounted?.bar) {
            remove(mounted?.bar);
            return;
        }
        mounted ??= createBar();
        const {bar} = mounted;
        if (bar.parentNode !== next.parent || bar.nextSibling !== next.before) {
            remove(bar);
            ensureManagementStyle();
            write(next.parent, bar, true, () => next.parent.insertBefore(bar, next.before));
        }
        paint();
    }
    return Object.freeze({
        notice,navigation(type){navigating=type==="yt-navigate-start";if(navigating){clearNotice();owner?.area?.interrupt();}schedule();},enabled: () => enabled,
        ready: () => ready,
        schedule,
        bind(candidate) {
            if (disposed || !candidate.current()) return null;
            invalidate();
            owner = candidate;message='';navigating=false;flowing=false;
            candidate.onSettings(snapshot);paint();
            return Object.freeze({
                setEnabled(value) { if (isCurrent(candidate)) { enabled = value === true; paint(); } },
                setIndicator(value) { if (isCurrent(candidate)) { readState = value; if(value==='idle')flowing=false; paint(); } },
                moving() { if (!flowing && isCurrent(candidate)) { flowing = true; paint(); } },
                detach() { if (owner === candidate) invalidate(); }
            });
        },
        invalidate,
        message: getUiMessage,
        dispose() {
            if (disposed) return;
            disposed = true;
            storage?.onChanged?.removeListener(onSettingsChange);
            invalidate();
            remove(mounted?.bar);
            remove(styleNode);
            mounted = styleNode = null;
        }
    });
}
    function startContent(session) {
    if (!session) return;
    let live=true; const listeners=[],observers=[],timers=new Set();
    const lifecycle=session.lifecycle;
    const managementUI = session.managementUI;
    let sharedBar = null, sharedBarCandidate = null;
    let admitted=false;
    function guarded(f){return function(...args){if(live)return f.apply(this,args);};}
    function listen(target,type,fn,options){if(!target)return;const f=guarded(fn);target.addEventListener(type,f,options);listeners.push(()=>target.removeEventListener(type,f,options));}
    function later(fn,ms){let id;id=window.setTimeout(guarded(()=>{timers.delete(id);fn();}),ms);timers.add(id);return id;}
    function cancelLater(id){timers.delete(id);window.clearTimeout(id);}
    function soon(fn){window.queueMicrotask(guarded(fn));}
    function guardedObserver(Ctor){if(!Ctor)return Ctor;return class{constructor(fn){const x=new Ctor(guarded(fn));observers.push(x);return x;}};}
    const MutationObserver=guardedObserver(window.MutationObserver),ResizeObserver=guardedObserver(window.ResizeObserver);
    function dispose(){if(!live)return true;live=false;sharedBar?.detach();avoidArea?.dispose();pinned?.dispose();leavePlace();liveView?.end();for(const f of listeners)f();for(const o of observers)o.disconnect();for(const t of timers)window.clearTimeout(t);timers.clear();clearNativeChatOpenAttempt();disconnectNativeChatObserver();disconnectSubtitleGeometryObservers();playbackContextObserver?.disconnect();return true;}

    let avoidArea = null, pinned = null, liveView = null;
    // When the connection is made anew, the display is too. Where the head of the live is stays known, as long as the player plays on the same thing.
    function livePage() {
        let page = livePages.get(document);
        if (!page) livePages.set(document, page = { left: null, wall: require('./live-sync.js').createWall({ steady: () => performance.now(), day: () => Date.now() }) });
        return page;
    }
    function leavePlace() {
        const known = liveView?.known(), video = known ? getCurrentMainMedia()?.video : null;
        livePage().left = video ? { known, video: new WeakRef(video), source: video.currentSrc, key: videoKey(window.location.href) } : null;
    }
    function takePlace() {
        const page = livePage(), left = page.left, video = left ? getCurrentMainMedia()?.video : null;
        page.left = null;
        return video && left.video.deref() === video && left.source === video.currentSrc && left.key === videoKey(window.location.href) ? left.known : null;
    }
    const privateBridge = session.createBridge();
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
    let currentPageRevision = 0;
    let currentMessages = [];
    let currentPageKey = '';
    let rendererGeneration = 0;
    let geometryChangeQueued = false;
    let pageGeneration = 0;
    let currentPageLifecycleGeneration = -1;
    let currentChatMode = 'unknown';

    let userEnabled = managementUI.enabled() ?? true;
    let nativeChatVisible = true;
    let nativeChatKnown = false;
    let nativeChatObserver = null;

    let observedWatchRoot = null;
    let visibilityEvaluationQueued = false;
    let managementAttachmentTask = null;
    let readIndicatorState = 'idle';
    let nativeChatOpenAttempt = null;

    function requestInitialContinuation() {
        return privateBridge.start();
    }

    function resetPageState() {
        currentMessages = [];
        currentPageKey = '';
        currentChatMode = 'unknown';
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

    function cleanupOverlay(management = false) { return privateBridge.cleanupPresentation(renderer, management); }

    function isEffectiveDisplayActive() {
        return overlayCore?.isEffectiveDisplayActive?.({ userEnabled, nativeChatVisible }) === true;
    }

    function applyDisplayAction(action, restorePresentation = false) {
        if (!live) return;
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
            clearNativeChatOpenAttempt();
        }
        if (transition.cleanupRequired) {
            try { session.images?.lost('DISPLAY'); } catch { /* Images are optional. */ }
            const management = action?.type === 'set-user-enabled' && session.managementReplacement?.() === true;
            cleanupOverlay(management);
        }
        if (wasUserEnabled && !userEnabled) {
            currentMessages = [];
        }
        if (!restorePresentation && transition.requestNativeChatOpen) {
            tryOpenNativeChat();
        }
        sharedBar?.setEnabled(userEnabled);
        avoidArea?.refresh();
        liveView?.refresh();
        pinned?.refresh();
        if (action?.type !== "set-user-enabled") privateBridge.synchronize();
        return transition;
    }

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
        soon(evaluateNativeChatVisibility);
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
        cancelLater(nativeChatOpenAttempt.timerId);
        nativeChatOpenAttempt = null;
    }

    function tryOpenNativeChat() {
        if (!nativeChatKnown || nativeChatVisible || nativeChatOpenAttempt) return false;
        const watchRoot = document.querySelector(PLAYER_SELECTORS.watchRoot);
        const frame = watchRoot?.querySelector(PLAYER_SELECTORS.nativeChat) || null;
        if (!watchRoot) {
            return false;
        }
        if (readNativeChatVisibility(watchRoot) !== false) {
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
            return candidate;
        });
        const button = overlayCore.selectFirstUsableNativeChatButton(candidates);
        if (!button) {
            return false;
        }
        const attemptGeneration = pageGeneration;
        if (attemptGeneration !== pageGeneration || document.querySelector(PLAYER_SELECTORS.watchRoot) !== watchRoot ||
            !watchRoot.contains(button) || readNativeChatVisibility(watchRoot) !== false) {
            return false;
        }
        button.click();
        const timerId = later(() => {
            if (nativeChatOpenAttempt?.generation !== attemptGeneration) return;
            nativeChatOpenAttempt = null;
        }, 1500);
        nativeChatOpenAttempt = { generation: attemptGeneration, timerId };
        return true;
    }

    function attachManagementBar() { managementUI.schedule(); }

    function setReadIndicatorState(state) {
        readIndicatorState = state;
        if (state === 'active') admitted = true;
        sharedBar?.setIndicator(state);
    }

    function applyPersistentSettings(settings, { initializeDisplay = false } = {}) {
        if (!live) return;
        const snapshot = window.LiveFlowSettingsCore?.createSettingsSnapshot?.(settings);
        if (!snapshot) return;
        const fontMetricsChanged = runtimeSettings.fontSizeMode !== snapshot.fontSizeMode ||
            runtimeSettings.fontScalePercent !== snapshot.fontScalePercent ||
            runtimeSettings.showAvatars !== snapshot.showAvatars ||
            runtimeSettings.showUsernames !== snapshot.showUsernames ||
            runtimeSettings.specialPresentationMode !== snapshot.specialPresentationMode;
        runtimeSettings = snapshot;
        if (initializeDisplay) userEnabled = snapshot.displayEnabled === true;
        displayLinkSettings = Object.freeze({
            autoEnableLiveFlowWhenNativeChatClosed: snapshot.autoEnableLiveFlowWhenNativeChatClosed,
            autoOpenNativeChatWhenLiveFlowDisabled: snapshot.autoOpenNativeChatWhenLiveFlowDisabled
        });
        if (overlaySurface) overlaySurface.style.opacity = String(snapshot.opacityPercent / 100);
        if (fontMetricsChanged) phase3Runtime?.markGeometryDirty(geometryCore.DIRTY_SIGNALS.FONT_METRICS);
        pinned?.restyle();
    }

    function refreshManagementBarPlacement() {
        attachManagementBar();
    }

    function scheduleManagementBarAttachment(watchRoot) {
        if (!watchRoot || managementAttachmentTask) return;
        const task = { watchRoot, pageGeneration };
        managementAttachmentTask = task;
        soon(() => {
            if (managementAttachmentTask !== task) return;
            managementAttachmentTask = null;
            if (task.pageGeneration !== pageGeneration || !isYouTubeWatchPage() ||
                !task.watchRoot.isConnected || document.querySelector(PLAYER_SELECTORS.watchRoot) !== task.watchRoot) return;
            attachManagementBar();
        });
    }

    function readSubtitleGeometry(...args) { return renderer.readSubtitleGeometry(...args); }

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
            subtitleMutationObserver = new MutationObserver(changes => {
                if (!originalRenderer.isOwnDrawing(changes)) originalRenderer.markSubtitleGeometryDirty(geometryCore.DIRTY_SIGNALS.MUTATION);
            });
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
        if (typeof MutationObserver !== 'function') return;
        playbackContextObserver = new MutationObserver(() => {
            const adActive = isAdPlaybackActive(player);
            if (adActive === playbackContextWasAd) return;
            playbackContextWasAd = adActive;
            privateBridge.synchronize(); cleanupOverlay();
            liveView?.look(); avoidArea?.refresh(); pinned?.refresh();
        });
        playbackContextObserver.observe(player, { attributes: true, attributeFilter: ['class'] });
    }

    function getCandidateProof(...args) { return renderer.getCandidateProof(...args); }

    function ensurePhase3Runtime() {
        if (phase3Runtime) return phase3Runtime;
        if (!schedulerRuntimeCore || !geometryCore) return null;
        subtitleGeometryAuthority = geometryCore.createGeometryAuthority({ epsilon: PHASE3_UNTUNED_RUNTIME.geometryEpsilon });
        subtitleGeometryAdapter = geometryCore.createSubtitleGeometryAdapter({
            authority: subtitleGeometryAuthority,
            readGeometry: readSubtitleGeometry,
            clock: () => performance.now()
        });
        subtitleGeometryAdapter.refresh();
        const runtimeOptions = {
            clock: () => performance.now(),
            scheduleOneShot: (callback, delay) => later(callback, Math.max(0, Math.ceil(delay))),
            cancelOneShot: (timer) => cancelLater(timer),
            generation: () => rendererGeneration,
            sourceActivityBinding: currentSourceActivityBinding,
            sourceActivityTime: () => {
                const media = getCurrentMainMedia();
                return Number.isFinite(media?.video?.currentTime) ? media.video.currentTime * 1000 : null;
            },
            geometryAdapter: subtitleGeometryAdapter,
            candidateProof: getCandidateProof,
            // A comment starts only through the selected transaction of the bridge, never through this older entry.
            launch: () => false,
            config: {
                get maxPendingAge() { return currentChatMode === 'live' ? overlayCore.DANMAKU_LIVE_MAX_WAIT_MS : overlayCore.DANMAKU_TARGET_DURATION_MS; },
                get retainSaturated() { return currentChatMode === 'live'; },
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
        phase3Runtime = privateBridge.createRuntime(runtimeOptions);
        phase3RuntimeVideo = getCurrentMainMedia()?.video || null;
        return phase3Runtime;
    }

    function currentSourceActivityBinding() { return contentHandoff.currentSourceActivityBinding(); }


    function isYouTubeWatchPage() {
        return /(?:^|\.)youtube\.com\/(?:watch|live)(?:[/?]|$)/i.test(window.location.href);
    }

    function detectPage() {
        if (!live) return;
        avoidArea?.refresh();
        if (!persistentSettingsReady) return;
        if (!isYouTubeWatchPage()) return;
        const nextPageKey = `${window.location.origin}${window.location.pathname}${window.location.search}`;
        if (currentPageKey !== nextPageKey) resetPageState();
        attachManagementBar();
        evaluateNativeChatVisibility();
        requestInitialContinuation();
    }

    function handleNavigation() {
        if (!live) return;
        if (!persistentSettingsReady) return;
        attachManagementBar();
        requestInitialContinuation();
    }

    function handleNavigationStart() {
        avoidArea?.interrupt();
        if (privateBridge.navigationChanged()) { currentMessages = []; cleanupOverlay(); pinned?.clear(); liveView?.end(); }
    }

    function handlePageHide(event) {
        avoidArea?.interrupt();
        // The browser may keep the page and bring it back: then only what is on the screen goes.
        if (event?.persisted === true) { liveView?.stopped(); setReadIndicatorState('idle'); cleanupOverlay(); return; }
        privateBridge.retire();
        liveView?.end();
        clearNativeChatOpenAttempt();
        disconnectNativeChatObserver();
        cleanupOverlay();
    }

    function handleVisibilityChange() {
        privateBridge.synchronize();
        pinned?.refresh();
        if (document.hidden) { avoidArea?.interrupt(); setReadIndicatorState('idle'); cleanupOverlay(); }
    }

    function handleGeometryChange() {
        if (!privateBridge.geometryChanged()) return;
        subtitleGeometryAdapter?.markDirty(geometryCore.DIRTY_SIGNALS.VIDEO_GEOMETRY);
        if (geometryChangeQueued) return;
        geometryChangeQueued = true;
        soon(() => {
            geometryChangeQueued = false;
            renderer.noteSurface();
            refreshManagementBarPlacement();
        });
    }

    function handleReplayMediaContextChange(event) {
        if (!privateBridge.mediaChanged(event.type === 'seeking' || event.type === 'pause')) return;
        const media = getCurrentMainMedia();
        if (!media || event.target !== media.video) return;
        if (currentChatMode === 'live' && ['pause', 'seeking'].includes(event.type)) {
            cleanupOverlay();
            return;
        }
        if (currentChatMode !== 'replay') return;
        currentMessages = [];
        cleanupOverlay();
    }

    const renderer = createRenderer({
        images: session.images,
        wasTaken: message => takenBack.took(message),
        scheduleSurface: (callback, delay) => later(callback, delay),
        surfaceReady: (...seen) => avoidArea?.launching(...seen),
        afterStart() { sharedBar?.moving(); },
        epochIdentity: privateBridge.rendererEpoch,
        ownsRendererLease: privateBridge.ownsRendererLease,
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
            get subtitleGeometryAdapter() { return subtitleGeometryAdapter; }, set subtitleGeometryAdapter(value) { subtitleGeometryAdapter = value; }
        },
        document, window, performance, overlayCore, schedulerFoundations, geometryCore, phase5Tuning,
        PHASE3_UNTUNED_RUNTIME, isEffectiveDisplayActive, getCurrentMainMedia,
        ensureSubtitleGeometryObservers, disconnectSubtitleGeometryObservers,
        observer: privateBridge.rendererObserver,
        runtimeObserver: privateBridge.observeDetached,
        recognizeAttempt: privateBridge.recognizeAttempt,
        isProductCurrent: privateBridge.privateEntry.isProductCurrent,
        resolveProductLease: privateBridge.privateEntry.resolveProductLease,
        withPresentationCleanup: privateBridge.privateEntry.withPresentationCleanup
    });

    const { createAvoidArea, videoKey } = require('./avoid-area.js');
    avoidArea = createAvoidArea({ document, window, overlayCore, MutationObserver, ResizeObserver,
        media: getCurrentMainMedia, frame: renderer.surfaceFrame, displayActive: isEffectiveDisplayActive,
        current: () => live && session.managementCurrent(), key: () => videoKey(window.location.href),
        label: () => managementUI.message('areaFrame'), changed: () => { managementUI.schedule(); pinned?.schedule(); } });
    const { createPinnedDisplay } = require('./pinned-display.js'), { pinMemoryOf } = require('./pinned-message.js');
    const takenBack = pinMemoryOf(document);
    const { createLiveView } = require('./live-sync.js');
    liveView = createLiveView({ wall: livePage().wall, known: takePlace(), active: isEffectiveDisplayActive, later, cancel: cancelLater,
        picture() {
            const media = getCurrentMainMedia();
            if (media && isAdPlaybackActive(media.player)) return 'AD';
            if (!media || media.video.seeking || !overlayCore.isMainContentPlaybackEligible(media.player, media.video)) return null;
            const badge = media.player.querySelector('.ytp-live-badge');
            return { place: media.video.currentTime, atHead: !!badge && (badge.classList.contains('ytp-live-badge-is-livehead') || badge.disabled === true) };
        },
        show(list) {
            try { session.images?.still?.(list); } catch { /* Images are optional. */ }
            const { pendingOwner, productLease } = lastOwner ?? {};
            const go = () => contentHandoff.showKept(list, pendingOwner, productLease);
            if (lastOwner && go() === null) soon(go);
        },
        changed: () => managementUI.schedule(),
        withdraw(note) { retract(message => { note?.(message); return true; }); } });
    function retract(test) { const go = () => phase3Runtime?.retract?.(test); if (go() === null) window.queueMicrotask(go); }
    // The owner of the last batch: under it, and under no other, comments from the memory may wait.
    let lastOwner = null;
    // Every answer passes here before its comments are given to the display, also one that is not displayed.
    function noteLive(told) {
        if (told.ended) { liveView.stopped(); return; }
        if (!told.target || told.target !== videoKey(window.location.href)) return;
        const named = new Set(told.events.filter(event => event.type === 'DELETE' && event.version === undefined).map(event => event.item));
        const gone = told.events.some(event => event.type === 'DELETE' || event.type === 'DELETE_AUTHOR' || event.version !== undefined)
            ? message => named.has(message.id) || takenBack.took(message) : null;
        liveView.came(told, told.messages ?? [], gone, takenBack.refused);
    }
    // Only of the video that is open now. The comments of the same answer come after this and are asked for one by one.
    function clearTakenBack(told) {
        if (!told.target || told.target !== videoKey(window.location.href)) return;
        const events = told.events.filter(event => event.type === 'DELETE' || event.type === 'DELETE_AUTHOR' || event.version !== undefined);
        if (!events.length || !phase3Runtime?.queue.snapshot().length) return;
        // By name too: one answer may delete more than is kept.
        const named = new Set(events.filter(event => event.type === 'DELETE' && event.version === undefined).map(event => event.item));
        retract(message => named.has(message?.id) || takenBack.took(message));
    }
    pinned = createPinnedDisplay({ document, window, MutationObserver, ResizeObserver, memory: pinMemoryOf(document), later, cancel: cancelLater,
        media: getCurrentMainMedia, key: () => videoKey(window.location.href), active: isEffectiveDisplayActive, settings: () => runtimeSettings, line: () => liveView.now(),
        avoid: () => avoidArea.shown(), captions: () => renderer.readCaptionBoxes(),
        borrow: run => { try { return session.images?.borrow?.(run) ?? null; } catch { return null; } },
        label: () => managementUI.message('pinnedLabel') });

    const contentHandoff = createContentHandoff({
        state: {
            get currentMessages() { return currentMessages; }, set currentMessages(value) { currentMessages = value; },
            get currentChatMode() { return currentChatMode; }, set currentChatMode(value) { currentChatMode = value; },
            get currentPageKey() { return currentPageKey; }, set currentPageKey(value) { currentPageKey = value; },
            get currentPageRevision() { return currentPageRevision; }, set currentPageRevision(value) { currentPageRevision = value; },
            get currentPageLifecycleGeneration() { return currentPageLifecycleGeneration; }, set currentPageLifecycleGeneration(value) { currentPageLifecycleGeneration = value; },
            get phase3Runtime() { return phase3Runtime; }, set phase3Runtime(value) { phase3Runtime = value; },
            get phase3RuntimeVideo() { return phase3RuntimeVideo; }, set phase3RuntimeVideo(value) { phase3RuntimeVideo = value; },
            get rendererGeneration() { return rendererGeneration; }, set rendererGeneration(value) { rendererGeneration = value; },
            get runtimeSettings() { return runtimeSettings; }, set runtimeSettings(value) { runtimeSettings = value; }
        },
        overlayCore, phase5Tuning, performance, PHASE3_UNTUNED_RUNTIME,
        isEffectiveDisplayActive, getCurrentMainMedia, cleanupOverlay, ensurePhase3Runtime,
        ensureSubtitleGeometryObservers, ensurePlaybackContextObserver,
        // What the stream took back of this video, for one batch. It does not depend on whether the pinned message is shown.
        behind() { liveView.look(); return liveView.state() !== 'HEAD'; },
        takenBack(kept) { takenBack.of(videoKey(window.location.href)); return kept ? takenBack.took : takenBack.refused; },
        admitted(message, settings, kept) {
            liveView.drawn(message);
            if (kept) return;
            try { session.images?.admitted(overlayCore.normalizeDanmakuMessage(message)); } catch { /* Images are optional. */ }
        },
        getPending: () => window.LiveFlowPendingSelection,
        pending: window.LiveFlowPendingSelection,
        privateEntry: privateBridge.privateEntry
    });

    privateBridge.bind({ renderer, content: contentHandoff, document, window, performance,
        scheduler: schedulerRuntimeCore, enabled: () => userEnabled,
        setBinding(mode) { currentChatMode = mode; currentPageRevision = 0; currentPageLifecycleGeneration = 0;
            currentPageKey = `${window.location.origin}${window.location.pathname}${window.location.search}`; },
        onBatch(messages, scope, handle, pendingOwner, productLease) {
            lastOwner = { pendingOwner, productLease };
            if (handle && contentHandoff.registerBatch(handle)) contentHandoff.processRegisteredBatch(handle, productLease);
            else contentHandoff.processLegacySuccess(messages, pendingOwner, scope, productLease);
        }, onPins(told) {
            // The box is only drawn. When that fails, what was taken back still goes.
            try { liveView.look(); pinned.told(told); } finally { try { clearTakenBack(told); } finally { noteLive(told); } }
        }, setReadIndicatorState });

    listen(window,'yt-navigate-start', handleNavigationStart);
    listen(window,'yt-navigate-finish', detectPage);
    listen(window,'yt-page-data-updated', handleNavigation);
    listen(window,'pagehide', handlePageHide);
    listen(window,'visibilitychange', handleVisibilityChange);
    listen(window,'resize', handleGeometryChange);
    listen(window,'orientationchange', handleGeometryChange);
    listen(window,'pause', handleReplayMediaContextChange, true);
    listen(window,'seeking', handleReplayMediaContextChange, true);
    const ofMain = event => event.target === getCurrentMainMedia()?.video;
    listen(window,'seeking', event => { if (ofMain(event)) liveView.jump(); pinned.refresh(); }, true);
    listen(window,'emptied', event => { if (ofMain(event)) liveView.cut(); }, true);
    listen(window,'ratechange', handleReplayMediaContextChange, true);
    for (const signal of ['play','playing','seeked','loadedmetadata','loadeddata','canplay','timeupdate','load']) {
        // Notifications only: actual native facts, never event payloads, authorize work.
        listen(window,signal, () => { privateBridge.synchronize(); if (signal !== 'load') { liveView.look(); pinned.refresh(); } }, true);
    }
    listen(document,'fullscreenchange', handleGeometryChange);
    listen(window.visualViewport,'resize', handleGeometryChange);
    listen(window.visualViewport,'scroll', handleGeometryChange);
    // The area has its own look at sizes, because the geometry above answers only for a page that can be read now.
    for (const signal of ['resize', 'orientationchange']) listen(window, signal, () => { avoidArea.schedule(); pinned.schedule(); });
    for (const signal of ['resize', 'loadedmetadata']) listen(document, signal, avoidArea.schedule, true);
    listen(document.fonts, 'loadingdone', () => renderer.forgetSizes());
    listen(document, 'fullscreenchange', () => { avoidArea.interrupt(); avoidArea.schedule(); pinned.schedule(); });
    listen(window, 'blur', avoidArea.interrupt);

    function bindManagement(restorePresentation = false) {
        if (!live || !session.managementCurrent()) return;
        sharedBar?.detach();
        const candidate = {
            current: () => live && sharedBarCandidate === candidate && session.managementCurrent(),
            admitted: () => admitted,
            place: () => currentChatMode === 'live' ? liveView.state() : 'HEAD',
            area: avoidArea,
            restart() {
                if(!candidate.current()||!userEnabled||!session.resetDisplay())return false;
                const result=cleanupOverlay(true);
                currentMessages=[];
                if(!['APPLIED','STALE_OR_NOT_FOUND'].includes(result?.status)&&
                   (result!==undefined||overlayRoot||activeDanmaku.size))throw Error('RESET_FAILED');
                return true;
            },
            onDisplay(value) {
                if (candidate.current()) applyDisplayAction({type:"set-user-enabled", value});
            },
            onSettings(value) {
                if (candidate.current()) applyPersistentSettings(value);
            }
        };
        sharedBarCandidate = candidate;
        sharedBar = managementUI.bind(candidate);
        if (!sharedBar) return;
        const enabled = managementUI.enabled();
        if (restorePresentation) {
            applyDisplayAction({type:"set-user-enabled",value:enabled}, true);
            sharedBar.setIndicator(readIndicatorState);
        } else {
            userEnabled = enabled;
        }
        persistentSettingsReady = true;
    }
    lifecycle.capture(Object.freeze({dispose:dispose,rebindManagement:()=>bindManagement(true),
        status:()=>Object.freeze({disposed:!live,listeners:listeners.length,observers:observers.length})}));
    const settingsReady = managementUI.ready().then(() => bindManagement());
    settingsReady.then(() => {
        if (!live) return;
        if (isYouTubeWatchPage()) detectPage();
    });
    }
})();
