(function () {
    const core = window.LiveFlowReplayProbeCore;
    if (!core) return;
    const RUNTIME_MARKER = '__LIVEFLOW_REPLAY_PROBE_RUNTIME_V2__';
    const isTop = window === window.top;
    if (window[RUNTIME_MARKER]) return;
    if (isTop && typeof window.LiveFlowReplayProbe?.disable === 'function') {
        try { window.LiveFlowReplayProbe.disable(); } catch { /* stale diagnostic isolation */ }
    }
    if (isTop) {
        try { delete window.LiveFlowReplayCredentiallessDiagnostic; } catch { /* legacy API stays inaccessible after page reload */ }
        try { delete window.LiveFlowReplayStructuredDiagnostic; } catch { /* completed diagnostic stays inaccessible after page reload */ }
        if (globalThis !== window) {
            try { delete globalThis.LiveFlowReplayCredentiallessDiagnostic; } catch { /* test-realm isolation */ }
            try { delete globalThis.LiveFlowReplayStructuredDiagnostic; } catch { /* test-realm isolation */ }
        }
    }
    const collector = core.createReplayProbeCollector();
    const originalFetch = window.fetch;
    const originalOpen = XMLHttpRequest.prototype.open;
    const originalSend = XMLHttpRequest.prototype.send;
    const originalSetRequestHeader = XMLHttpRequest.prototype.setRequestHeader;
    const xhrState = new WeakMap();
    const CHANNEL = 'LIVEFLOW_REPLAY_SHAPE_PROBE_V1';
    const MAX_FRAMES = 8;
    const frameSequences = new Map();
    let enabled = false;
    let generation = 0;
    let sequence = 0;
    let hooked = false;
    let video = null;
    let stablePlaybackTime = null;
    let seekStart = null;
    let activeRateOperation = null;
    let seekEvidenceActive = false;
    let seekFrameSources = new Set();
    let nativeReplayPostAfterSeekCount = 0;
    let replayResponseAfterSeekCount = 0;
    let responseOffsetRelation = 'UNKNOWN';
    let frameLifecycle = 'UNCHANGED';
    let watchSnapshotBaseline = null;
    let watchContinuationBaseline = null;
    let watchContinuationBaselinePresent = false;
    let knownFrameBootstrapBaseline = null;
    let knownFrameBootstrapBaselinePresent = false;
    let knownFrameBootstrapState = 'UNKNOWN';
    let lastReplayResponseContinuation = null;
    let preSeekResponseContinuation = null;
    let responseContinuationState = 'UNKNOWN';
    let responseContinuationChanges = 0;
    let knownComponentBaselines = null;
    let knownNativeAuthorityState = Object.freeze({ ytInitialData: 'UNKNOWN', chatAppData: 'UNKNOWN', chatRendererData: 'UNKNOWN', itemListData: 'UNKNOWN' });
    let frameContinuationBaseline = 'UNKNOWN';
    let frameContinuationBaselineValue = null;
    let frameContinuationTransition = 'UNKNOWN';
    let firstAfterTargetResponseContinuation = null;
    let frameMatchesFirstAfterTargetResponse = 'UNKNOWN';
    let seekEventOrdering = [];
    let fetchHook = null;
    let openHook = null;
    let sendHook = null;
    let headerHook = null;

    function directChildren() { try { return Array.from({ length: Math.min(window.frames.length, MAX_FRAMES) }, (_, index) => window.frames[index]); } catch { return []; } }
    function currentFrameRole() { try { return window.location?.pathname === '/live_chat_replay' ? 'REPLAY_CHAT' : 'UNSUPPORTED'; } catch { return 'UNSUPPORTED'; } }
    function isDirectChild(source) { return directChildren().includes(source); }
    function post(target, message) { try { target.postMessage({ channel: CHANNEL, ...message }, '*'); } catch { /* diagnostic isolation */ } }
    function broadcast(command) { directChildren().forEach((child) => post(child, { command, generation })); }
    function countBucket(value) { return value <= 0 ? 'ZERO' : value === 1 ? 'ONE' : value <= 5 ? 'TWO_TO_FIVE' : 'GT_FIVE'; }
    function currentTopVideoTime() {
        try {
            const current = window.top.document.querySelector('ytd-watch-flexy #movie_player video')?.currentTime;
            return Number.isFinite(current) && current >= 0 ? current : null;
        } catch { return null; }
    }
    function readKnownWatchContinuation(snapshot) {
        const value = snapshot?.contents?.twoColumnWatchNextResults?.conversationBar?.liveChatRenderer?.continuations?.[0]?.reloadContinuationData?.continuation;
        return typeof value === 'string' && value.length > 0 ? value : null;
    }
    function readKnownFrameBootstrapContinuation() {
        const value = window.ytInitialData?.continuationContents?.liveChatContinuation?.continuations?.[0]?.liveChatReplayContinuationData?.continuation;
        return typeof value === 'string' && value.length > 0 ? value : null;
    }
    function readKnownFrameBootstrapEvidence() {
        try {
            const value = readKnownFrameBootstrapContinuation();
            return value ? { state: 'PRESENT', value } : { state: 'MISSING', value: null };
        } catch {
            return { state: 'UNKNOWN', value: null };
        }
    }
    function readResponseContinuation(value) {
        const entries = value?.continuationContents?.liveChatContinuation?.continuations;
        if (!Array.isArray(entries)) return null;
        const continuation = entries.find((entry) => typeof entry?.liveChatReplayContinuationData?.continuation === 'string')?.liveChatReplayContinuationData?.continuation;
        return typeof continuation === 'string' && continuation.length > 0 ? continuation : null;
    }
    function readKnownComponentCandidate(selector) {
        const element = document.querySelector(selector);
        const data = element?.data;
        const entries = data?.continuations || data?.continuationContents?.liveChatContinuation?.continuations;
        const continuation = Array.isArray(entries)
            ? entries.find((entry) => typeof entry?.liveChatReplayContinuationData?.continuation === 'string')?.liveChatReplayContinuationData?.continuation
            : null;
        return { present: Boolean(element), data: data && typeof data === 'object' ? data : null, continuation: typeof continuation === 'string' && continuation.length > 0 ? continuation : null };
    }
    function readKnownComponentCandidates() {
        return {
            chatAppData: readKnownComponentCandidate('yt-live-chat-app'),
            chatRendererData: readKnownComponentCandidate('yt-live-chat-renderer'),
            itemListData: readKnownComponentCandidate('yt-live-chat-item-list-renderer')
        };
    }
    function compareKnownCandidate(before, after) {
        if (!after?.present) return 'NONE';
        if (!before?.present) return 'APPEARED';
        if (before.continuation && after.continuation && before.continuation !== after.continuation) return 'CONTINUATION_CHANGED';
        if (before.data && after.data && before.data !== after.data) return 'DATA_REPLACED';
        return 'UNCHANGED';
    }
    function evaluateKnownNativeAuthorityState() {
        const current = readKnownComponentCandidates();
        const frameState = currentKnownFrameBootstrapState();
        return Object.freeze({
            ytInitialData: frameState === 'CHANGED' ? 'CONTINUATION_CHANGED' : frameState,
            chatAppData: compareKnownCandidate(knownComponentBaselines?.chatAppData, current.chatAppData),
            chatRendererData: compareKnownCandidate(knownComponentBaselines?.chatRendererData, current.chatRendererData),
            itemListData: compareKnownCandidate(knownComponentBaselines?.itemListData, current.itemListData)
        });
    }
    function recordSeekOrdering(eventName) {
        if (!['SEEKING', 'SEEKED', 'FIRST_POST', 'FIRST_RESPONSE', 'FRAME_READY', 'KNOWN_STATE_CHANGE'].includes(eventName)) return;
        if (!seekEventOrdering.includes(eventName) && seekEventOrdering.length < 8) seekEventOrdering.push(eventName);
    }
    function currentKnownFrameBootstrapState() {
        const current = readKnownFrameBootstrapContinuation();
        if (!knownFrameBootstrapBaselinePresent && !current) return 'NONE';
        if (!current) return 'NONE';
        if (!knownFrameBootstrapBaselinePresent) return 'CHANGED';
        return current === knownFrameBootstrapBaseline ? 'UNCHANGED' : 'CHANGED';
    }
    function refreshFrameContinuationGate() {
        if (isTop || currentFrameRole() !== 'REPLAY_CHAT') return;
        const current = readKnownFrameBootstrapEvidence();
        const gate = core.classifyFrameContinuationGate(
            frameContinuationBaseline,
            frameContinuationBaselineValue,
            current.state,
            current.value,
            firstAfterTargetResponseContinuation
        );
        frameContinuationTransition = gate.transition;
        frameMatchesFirstAfterTargetResponse = gate.responseMatch;
    }
    function frameContinuationGateShape() {
        return {
            frameContinuationBaseline,
            frameContinuationTransition,
            frameMatchesFirstAfterTargetResponse
        };
    }
    function resetSeekEvidence() {
        seekEvidenceActive = true;
        seekFrameSources = new Set(directChildren());
        nativeReplayPostAfterSeekCount = 0;
        replayResponseAfterSeekCount = 0;
        responseOffsetRelation = 'UNKNOWN';
        frameLifecycle = 'UNCHANGED';
        knownFrameBootstrapState = 'UNKNOWN';
        preSeekResponseContinuation = lastReplayResponseContinuation;
        responseContinuationState = 'UNKNOWN';
        responseContinuationChanges = 0;
        knownNativeAuthorityState = Object.freeze({ ytInitialData: 'UNKNOWN', chatAppData: 'UNKNOWN', chatRendererData: 'UNKNOWN', itemListData: 'UNKNOWN' });
        seekEventOrdering = [];
        recordSeekOrdering('SEEKING');
        if (isTop) {
            const watchRoot = document.querySelector('ytd-watch-flexy');
            watchSnapshotBaseline = watchRoot?.data || null;
            watchContinuationBaseline = readKnownWatchContinuation(watchSnapshotBaseline);
            watchContinuationBaselinePresent = Boolean(watchContinuationBaseline);
        } else {
            knownFrameBootstrapBaseline = readKnownFrameBootstrapContinuation();
            knownFrameBootstrapBaselinePresent = Boolean(knownFrameBootstrapBaseline);
            knownComponentBaselines = readKnownComponentCandidates();
            const baseline = readKnownFrameBootstrapEvidence();
            frameContinuationBaseline = baseline.state;
            frameContinuationBaselineValue = baseline.value;
            frameContinuationTransition = 'UNKNOWN';
            firstAfterTargetResponseContinuation = null;
            frameMatchesFirstAfterTargetResponse = 'UNKNOWN';
        }
    }
    function clearSeekEvidence() {
        seekEvidenceActive = false;
        seekFrameSources.clear();
        nativeReplayPostAfterSeekCount = 0;
        replayResponseAfterSeekCount = 0;
        responseOffsetRelation = 'UNKNOWN';
        frameLifecycle = 'UNCHANGED';
        watchSnapshotBaseline = null;
        watchContinuationBaseline = null;
        watchContinuationBaselinePresent = false;
        knownFrameBootstrapBaseline = null;
        knownFrameBootstrapBaselinePresent = false;
        knownFrameBootstrapState = 'UNKNOWN';
        preSeekResponseContinuation = null;
        responseContinuationState = 'UNKNOWN';
        responseContinuationChanges = 0;
        knownComponentBaselines = null;
        frameContinuationBaseline = 'UNKNOWN';
        frameContinuationBaselineValue = null;
        frameContinuationTransition = 'UNKNOWN';
        firstAfterTargetResponseContinuation = null;
        frameMatchesFirstAfterTargetResponse = 'UNKNOWN';
        knownNativeAuthorityState = Object.freeze({ ytInitialData: 'UNKNOWN', chatAppData: 'UNKNOWN', chatRendererData: 'UNKNOWN', itemListData: 'UNKNOWN' });
        seekEventOrdering = [];
    }
    function headerNames(value) { try { return value ? [...new Headers(value).keys()] : []; } catch { return []; } }
    function authPresence(names) {
        const lowered = names.filter((name) => typeof name === 'string').map((name) => name.toLowerCase());
        return { cookieSeen: lowered.includes('cookie') ? true : 'unknown', authorizationSeen: lowered.includes(`author${'ization'}`) ? true : 'unknown' };
    }
    // Replay request bodies observed in Desktop Web can be content-encoded. The
    // passive probe records shape only; it must never clone a body into an active
    // request template or expose an API capable of replaying that request.
    function sendReport(kind, payload) {
        if (!enabled || isTop) return;
        sequence += 1;
        post(window.parent, { command: 'report', generation, sequence, kind, payload });
    }
    function recordRequest(details) {
        const path = core.replayEndpoint(details.url);
        const method = typeof details.method === 'string' ? details.method.toUpperCase().slice(0, 12) : 'UNKNOWN';
        const names = Array.isArray(details.headerNames) ? details.headerNames : [];
        const observed = collector.observeRequest(details);
        if (observed) {
            refreshFrameContinuationGate();
            if (seekEvidenceActive) {
                nativeReplayPostAfterSeekCount += 1;
                if (isTop) recordSeekOrdering('FIRST_POST');
            }
            sendReport('request', { path, method: ['GET', 'POST'].includes(method) ? method : 'UNKNOWN', requestTopLevelKeys: core.requestBodyShape(details.body), authPresence: authPresence(names), afterSeek: seekEvidenceActive === true, frameRole: currentFrameRole(), frameContinuationGate: frameContinuationGateShape() });
        }
        return observed;
    }
    function recordResponse(value, expectedGeneration = generation) {
        if (!enabled || expectedGeneration !== generation) return;
        const shape = core.collectResponseShape(value);
        const responseContinuation = readResponseContinuation(value);
        const relation = seekEvidenceActive ? core.classifyReplayOffsetRelation(value, currentTopVideoTime()) : 'UNKNOWN';
        if (seekEvidenceActive) {
            replayResponseAfterSeekCount += 1;
            if (isTop) recordSeekOrdering('FIRST_RESPONSE');
            if (relation !== 'UNKNOWN') responseOffsetRelation = relation;
            knownFrameBootstrapState = currentKnownFrameBootstrapState();
            if (responseContinuation) {
                const nextState = !preSeekResponseContinuation ? 'UNKNOWN' : responseContinuation === preSeekResponseContinuation ? 'SAME_AS_PRE_SEEK' : 'CHANGED_FROM_PRE_SEEK';
                if (responseContinuationState === 'UNKNOWN') responseContinuationState = nextState;
                if (lastReplayResponseContinuation && responseContinuation !== lastReplayResponseContinuation) responseContinuationChanges += 1;
            } else if (responseContinuationState === 'UNKNOWN') responseContinuationState = 'MISSING';
            knownNativeAuthorityState = evaluateKnownNativeAuthorityState();
            if (relation === 'AFTER_TARGET' && firstAfterTargetResponseContinuation === null && responseContinuation) {
                firstAfterTargetResponseContinuation = responseContinuation;
            }
            refreshFrameContinuationGate();
        }
        if (responseContinuation) lastReplayResponseContinuation = responseContinuation;
        collector.observeSanitizedResponse(shape);
        sendReport('response', { ...shape, afterSeek: seekEvidenceActive === true, responseOffsetRelation: relation, knownFrameBootstrapState, responseContinuationState, knownNativeAuthorityState, responseContinuationChangeBucket: countBucket(responseContinuationChanges), frameRole: currentFrameRole(), frameContinuationGate: frameContinuationGateShape() });
    }
    function observeJsonResponse(response, expectedGeneration) { try { response.clone().json().then((value) => recordResponse(value, expectedGeneration)).catch(() => {}); } catch { /* diagnostic isolation */ } }
    function bindVideo() {
        if (!isTop) return;
        const watchRoot = document.querySelector('ytd-watch-flexy');
        collector.setArchiveBootstrapEvidence(watchRoot?.data, enabled === true);
        const next = document.querySelector('ytd-watch-flexy #movie_player video');
        if (next === video) return;
        if (video) ['play', 'pause', 'seeking', 'seeked', 'ratechange', 'timeupdate'].forEach((name) => video.removeEventListener(name, onVideoEvent));
        video = next || null;
        stablePlaybackTime = Number.isFinite(video?.currentTime) ? video.currentTime : null;
        if (video) ['play', 'pause', 'seeking', 'seeked', 'ratechange', 'timeupdate'].forEach((name) => video.addEventListener(name, onVideoEvent));
        collector.setReplayUIObserved(Boolean(document.querySelector('ytd-watch-flexy ytd-live-chat-frame')));
    }
    function onVideoEvent(event) {
        try {
            if (event.type === 'timeupdate') { if (!video?.seeking && Number.isFinite(video?.currentTime)) stablePlaybackTime = video.currentTime; return; }
            collector.recordVideoEvent(event.type);
            if (event.type === 'pause') collector.startOperation('pauseResume');
            if (event.type === 'play') collector.finishOperation('pauseResume');
            if (event.type === 'seeking') { seekStart = stablePlaybackTime; resetSeekEvidence(); broadcast('seek-active'); }
            if (event.type === 'seeking' && seekStart !== null) { collector.startOperation('forwardSeek'); collector.startOperation('backwardSeek'); }
            if (event.type === 'seeked' && seekStart !== null && Number.isFinite(video?.currentTime)) {
                recordSeekOrdering('SEEKED');
                const operation = video.currentTime >= seekStart ? 'forwardSeek' : 'backwardSeek';
                collector.finishOperation(operation); collector.cancelOperation(operation === 'forwardSeek' ? 'backwardSeek' : 'forwardSeek');
                stablePlaybackTime = video.currentTime; seekStart = null;
            }
            if (event.type === 'ratechange') {
                if (activeRateOperation) collector.finishOperation(activeRateOperation);
                activeRateOperation = video?.playbackRate === 0.5 ? 'rate05' : video?.playbackRate === 2 ? 'rate20' : null;
                if (activeRateOperation) collector.startOperation(activeRateOperation);
            }
        } catch { /* diagnostic isolation */ }
    }
    function onNavigateStart() {
        if (!enabled || !isTop) return;
        generation += 1; reset(); collector.enable(); broadcast('enable');
    }
    function installHooks() {
        if (hooked) return;
        hooked = true;
        fetchHook = function (...args) {
            let observed = false;
            const observationGeneration = generation;
            try {
                const input = args[0]; const init = args[1] || {};
                observed = recordRequest({ url: typeof input === 'string' ? input : input?.url, method: init.method || input?.method || 'GET', body: init.body, headerNames: [...headerNames(input?.headers), ...headerNames(init.headers)] });
            } catch { /* diagnostic isolation */ }
            const result = originalFetch.apply(this, args);
            if (observed) Promise.resolve(result).then((response) => observeJsonResponse(response, observationGeneration)).catch(() => {});
            return result;
        };
        if (window.fetch === originalFetch) window.fetch = fetchHook;
        openHook = function (method, url, ...rest) { xhrState.set(this, { method, url, headerNames: [] }); return originalOpen.call(this, method, url, ...rest); };
        headerHook = function (name, value) { const state = xhrState.get(this); if (state && typeof name === 'string') state.headerNames.push(name); return originalSetRequestHeader.call(this, name, value); };
        sendHook = function (body) {
            const state = xhrState.get(this); const observationGeneration = generation; const observed = state && recordRequest({ ...state, body });
            if (observed) this.addEventListener('load', () => { try { recordResponse(this.responseType === 'json' ? this.response : JSON.parse(this.responseText), observationGeneration); } catch { /* diagnostic isolation */ } }, { once: true });
            return originalSend.call(this, body);
        };
        if (XMLHttpRequest.prototype.open === originalOpen) XMLHttpRequest.prototype.open = openHook;
        if (XMLHttpRequest.prototype.setRequestHeader === originalSetRequestHeader) XMLHttpRequest.prototype.setRequestHeader = headerHook;
        if (XMLHttpRequest.prototype.send === originalSend) XMLHttpRequest.prototype.send = sendHook;
        document.addEventListener('yt-navigate-finish', bindVideo); document.addEventListener('yt-page-data-updated', bindVideo);
        if (isTop) document.addEventListener('yt-navigate-start', onNavigateStart);
        bindVideo();
    }
    function removeHooks() {
        if (!hooked) return;
        hooked = false;
        if (window.fetch === fetchHook) window.fetch = originalFetch;
        if (XMLHttpRequest.prototype.open === openHook) XMLHttpRequest.prototype.open = originalOpen;
        if (XMLHttpRequest.prototype.send === sendHook) XMLHttpRequest.prototype.send = originalSend;
        if (XMLHttpRequest.prototype.setRequestHeader === headerHook) XMLHttpRequest.prototype.setRequestHeader = originalSetRequestHeader;
        document.removeEventListener('yt-navigate-finish', bindVideo); document.removeEventListener('yt-page-data-updated', bindVideo);
        if (isTop) document.removeEventListener('yt-navigate-start', onNavigateStart);
        if (video) ['play', 'pause', 'seeking', 'seeked', 'ratechange', 'timeupdate'].forEach((name) => video.removeEventListener(name, onVideoEvent));
        video = null; stablePlaybackTime = null; seekStart = null; activeRateOperation = null; seekEvidenceActive = false; seekFrameSources.clear();
    }
    function enable(nextGeneration = generation || 1) {
        if (nextGeneration !== generation) clearSeekEvidence();
        enabled = true; generation = nextGeneration; sequence = 0; collector.enable(); installHooks(); broadcast('enable');
    }
    function disable() {
        broadcast('disable'); enabled = false; removeHooks(); clearSeekEvidence(); lastReplayResponseContinuation = null; collector.disable();
    }
    function reset() { collector.reset(); frameSequences.clear(); clearSeekEvidence(); }
    function summary() {
        for (const source of [...frameSequences.keys()]) if (!isDirectChild(source)) frameSequences.delete(source);
        const currentFrameCount = Math.min(frameSequences.size, MAX_FRAMES);
        const ownedFrame = document.querySelector('ytd-watch-flexy ytd-live-chat-frame iframe');
        const ownedSource = ownedFrame?.contentWindow;
        const ownershipCurrent = Boolean(ownedFrame?.isConnected && ownedSource && directChildren().includes(ownedSource));
        const currentWatchRoot = document.querySelector('ytd-watch-flexy');
        const currentWatchSnapshot = currentWatchRoot?.data || null;
        const currentWatchContinuation = readKnownWatchContinuation(currentWatchSnapshot);
        const watchContinuationState = !currentWatchContinuation ? 'MISSING' : !watchContinuationBaselinePresent ? 'UNKNOWN' : currentWatchContinuation === watchContinuationBaseline ? 'UNCHANGED' : 'CHANGED';
        const watchSnapshotState = !watchSnapshotBaseline || !currentWatchSnapshot ? 'UNKNOWN' : currentWatchSnapshot === watchSnapshotBaseline ? 'UNCHANGED' : 'REPLACED';
        const watchShape = core.inspectArchiveBootstrapShape(currentWatchSnapshot, true);
        const generationCurrent = Boolean(ownedSource && frameSequences.has(ownedSource));
        const productionAuthority = core.evaluateProductionReanchorAuthority({
            watchContinuationState,
            sameSnapshotTargetAndContinuation: watchShape.sameSnapshotTargetAndContinuation === true,
            ownershipCurrent,
            generationCurrent,
            knownNativeAuthorityState
        });
        const nativeReplayActivity = nativeReplayPostAfterSeekCount === 0 ? 'NONE' :
            (frameLifecycle !== 'UNCHANGED' || ['NEAR_TARGET', 'AFTER_TARGET'].includes(responseOffsetRelation)) ? 'RESTARTED' :
                responseOffsetRelation === 'BEFORE_TARGET' ? 'CONTINUED' : 'UNKNOWN';
        const value = { ...collector.summary(), observedFrameCount: currentFrameCount, replayFrameObserved: currentFrameCount > 0,
            nativeReplayReanchorEvidence: {
                nativeReplayActivity, frameLifecycle,
                nativeReplayPostAfterSeek: nativeReplayPostAfterSeekCount > 0,
                replayResponseAfterSeek: replayResponseAfterSeekCount > 0,
                responseOffsetRelation,
                bootstrapCandidateObserved: productionAuthority.observed,
                ownershipCurrent,
                generationCurrent,
                postCountBucket: countBucket(nativeReplayPostAfterSeekCount),
                responseCountBucket: countBucket(replayResponseAfterSeekCount),
                watchContinuationState,
                watchSnapshotState,
                ownedFrameState: frameLifecycle,
                knownFrameBootstrapState,
                sameSnapshotTargetAndContinuation: watchShape.sameSnapshotTargetAndContinuation === true
                , requestContinuationState: 'UNKNOWN_UNREADABLE_WITHIN_SAFETY_BOUNDARY'
                , responseContinuationState
                , responseContinuationChangeBucket: countBucket(responseContinuationChanges)
                , requestChainRelation: 'UNKNOWN'
                , chainResetObserved: frameLifecycle !== 'UNCHANGED'
                , generationRelation: Boolean(ownedSource && frameSequences.has(ownedSource)) ? 'CURRENT' : 'UNKNOWN'
                , knownNativeAuthorityState
                , nativeAuthoritySource: productionAuthority.source
                , eventOrdering: [...seekEventOrdering]
                , frameContinuationBaseline
                , frameContinuationTransition
                , frameMatchesFirstAfterTargetResponse
            }
        };
        console.log('[LiveFlow replay shape summary]', JSON.stringify(value, null, 2)); return value;
    }
    function onMessage(event) {
        try {
            const data = event.data;
            if (!data || typeof data.command !== 'string') return;
            if (data.channel !== CHANNEL) return;
            if (!isTop && event.source === window.parent) {
                if (data.command === 'enable' && Number.isSafeInteger(data.generation)) enable(data.generation);
                if (data.command === 'disable') disable();
                if (data.command === 'seek-active' && data.generation === generation) resetSeekEvidence();
                return;
            }
            if (!isTop && enabled && isDirectChild(event.source)) {
                if (data.command === 'ready') { post(event.source, { command: 'enable', generation }); return; }
                if (data.command !== 'report' || data.generation !== generation || !Number.isSafeInteger(data.sequence)) return;
                if (data.kind === 'request' && collector.observeSanitizedRequest(data.payload)) sendReport('request', data.payload);
                if (data.kind === 'response' && collector.observeSanitizedResponse(data.payload)) sendReport('response', data.payload);
                return;
            }
            if (!isTop || !enabled || !isDirectChild(event.source)) return;
            if (data.command === 'ready') {
                if (seekEvidenceActive) {
                    frameLifecycle = seekFrameSources.has(event.source) ? 'RELOADED' : 'REPLACED';
                    recordSeekOrdering('FRAME_READY');
                }
                frameSequences.delete(event.source);
                post(event.source, { command: 'enable', generation });
                if (seekEvidenceActive) post(event.source, { command: 'seek-active', generation });
                return;
            }
            if (data.command !== 'report' || data.generation !== generation || !Number.isSafeInteger(data.sequence)) return;
            const previous = frameSequences.get(event.source) || 0;
            if (data.sequence <= previous) return;
            if (!frameSequences.has(event.source) && frameSequences.size >= MAX_FRAMES) return;
            frameSequences.set(event.source, data.sequence);
            const ownedFrame = document.querySelector('ytd-watch-flexy ytd-live-chat-frame iframe');
            const reportFromOwnedFrame = Boolean(ownedFrame?.isConnected && ownedFrame.contentWindow === event.source);
            const reportFromOwnedReplayFrame = reportFromOwnedFrame && data.payload?.frameRole === 'REPLAY_CHAT';
            const mergeFrameContinuationGate = () => {
                if (!reportFromOwnedReplayFrame) return;
                const gate = data.payload?.frameContinuationGate;
                if (!gate) return;
                if (['PRESENT', 'MISSING', 'UNKNOWN'].includes(gate.frameContinuationBaseline)) frameContinuationBaseline = gate.frameContinuationBaseline;
                if (['UNCHANGED', 'CHANGED', 'APPEARED', 'MISSING', 'UNKNOWN'].includes(gate.frameContinuationTransition)) frameContinuationTransition = gate.frameContinuationTransition;
                if (['MATCH', 'DIFFERENT', 'UNKNOWN'].includes(gate.frameMatchesFirstAfterTargetResponse)) frameMatchesFirstAfterTargetResponse = gate.frameMatchesFirstAfterTargetResponse;
            };
            if (data.kind === 'request') {
                collector.observeSanitizedRequest(data.payload);
                mergeFrameContinuationGate();
                if (data.payload?.afterSeek === true) {
                    nativeReplayPostAfterSeekCount += 1;
                    recordSeekOrdering('FIRST_POST');
                }
            }
            if (data.kind === 'response') {
                collector.observeSanitizedResponse(data.payload);
                mergeFrameContinuationGate();
                if (data.payload?.afterSeek === true) {
                    replayResponseAfterSeekCount += 1;
                    recordSeekOrdering('FIRST_RESPONSE');
                    if (['BEFORE_TARGET', 'NEAR_TARGET', 'AFTER_TARGET'].includes(data.payload.responseOffsetRelation)) responseOffsetRelation = data.payload.responseOffsetRelation;
                    if (reportFromOwnedFrame && ['NONE', 'UNCHANGED', 'CHANGED', 'UNKNOWN'].includes(data.payload.knownFrameBootstrapState)) knownFrameBootstrapState = data.payload.knownFrameBootstrapState;
                    if (['SAME_AS_PRE_SEEK', 'CHANGED_FROM_PRE_SEEK', 'MISSING', 'UNKNOWN'].includes(data.payload.responseContinuationState) && responseContinuationState === 'UNKNOWN') responseContinuationState = data.payload.responseContinuationState;
                    const authority = data.payload.knownNativeAuthorityState;
                    const allowedAuthorityStates = ['NONE', 'APPEARED', 'UNCHANGED', 'DATA_REPLACED', 'CONTINUATION_CHANGED', 'UNKNOWN'];
                    if (reportFromOwnedFrame && authority && ['ytInitialData', 'chatAppData', 'chatRendererData', 'itemListData'].every((key) => allowedAuthorityStates.includes(authority[key]))) {
                        knownNativeAuthorityState = Object.freeze({ ...authority });
                        if (Object.values(authority).some((state) => ['APPEARED', 'DATA_REPLACED', 'CONTINUATION_CHANGED'].includes(state))) recordSeekOrdering('KNOWN_STATE_CHANGE');
                    }
                    if (['ZERO', 'ONE', 'TWO_TO_FIVE', 'GT_FIVE'].includes(data.payload.responseContinuationChangeBucket)) responseContinuationChanges = data.payload.responseContinuationChangeBucket === 'ZERO' ? 0 : data.payload.responseContinuationChangeBucket === 'ONE' ? 1 : data.payload.responseContinuationChangeBucket === 'TWO_TO_FIVE' ? 2 : 6;
                }
            }
        } catch { /* diagnostic isolation */ }
    }
    window.addEventListener('message', onMessage);
    if (!isTop) post(window.parent, { command: 'ready' });
    if (isTop) {
        const passiveApi = Object.freeze({ enable() { generation += 1; reset(); enable(generation); return summary(); }, disable() { disable(); return summary(); }, reset() { reset(); if (enabled) collector.enable(); return summary(); }, summary });
        window.LiveFlowReplayProbe = passiveApi;
        if (globalThis !== window) {
            globalThis.LiveFlowReplayProbe = passiveApi;
        }
    }
    try { Object.defineProperty(window, RUNTIME_MARKER, { value: true, configurable: false, enumerable: false }); } catch { /* public APIs are already initialized */ }
})();
