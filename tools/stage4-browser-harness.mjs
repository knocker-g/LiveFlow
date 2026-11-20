#!/usr/bin/env node

const args = Object.fromEntries(process.argv.slice(2).map((entry) => {
    const separator = entry.indexOf('=');
    const key = (separator < 0 ? entry : entry.slice(0, separator)).replace(/^--/, '');
    return separator < 0 ? [key, 'true'] : [key, entry.slice(separator + 1)];
}));

const port = Number(args.port || 9227);
const url = String(args.url || 'https://www.youtube.com/');
const observationSeconds = Math.max(1, Math.min(600, Number(args.seconds || 20)));
const stopAfterStallSeconds = Math.max(0, Number(args.stopAfterStall || 0));
const minimumStopElapsedSeconds = Math.max(0, Number(args.minimumStopElapsed || 0));
const stopAfterSourceActiveGapSeconds = Math.max(0, Number(args.stopAfterSourceActiveGap || 0));
const seekSeconds = args.seek === undefined ? null : Number(args.seek);
const closeNativeChat = args.closeChat !== 'false';
const toggleNativeChat = args.toggleChat === 'true';
const navigate = args.navigate !== 'false';
const temporalWakeDiagnostic = args.temporalWakeDiagnostic === 'true';

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForPageTarget(deadline) {
    while (Date.now() < deadline) {
        try {
            const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
            const pages = targets.filter((target) => target.type === 'page' && target.webSocketDebuggerUrl);
            const page = pages.find((target) => target.url === 'about:blank') ||
                pages.find((target) => /^https:\/\/www\.youtube\.com\//.test(target.url)) || pages[0];
            if (page) return { page, targets };
        } catch {
            // Browser startup may briefly refuse the CDP connection.
        }
        await sleep(250);
    }
    throw new Error('No CDP page target became available');
}

function createCdpClient(webSocketUrl) {
    const socket = new WebSocket(webSocketUrl);
    let nextId = 1;
    const pending = new Map();
    const events = new Map();

    socket.addEventListener('message', (event) => {
        const message = JSON.parse(event.data);
        if (message.id) {
            const waiter = pending.get(message.id);
            if (!waiter) return;
            pending.delete(message.id);
            if (message.error) waiter.reject(new Error(message.error.message));
            else waiter.resolve(message.result);
            return;
        }
        const waiters = events.get(message.method);
        if (!waiters?.length) return;
        events.delete(message.method);
        waiters.forEach((resolve) => resolve(message.params));
    });

    const opened = new Promise((resolve, reject) => {
        socket.addEventListener('open', resolve, { once: true });
        socket.addEventListener('error', reject, { once: true });
    });

    return {
        async send(method, params = {}) {
            await opened;
            const id = nextId++;
            const result = new Promise((resolve, reject) => {
                const timer = setTimeout(() => {
                    pending.delete(id);
                    reject(new Error(`Timed out sending ${method}`));
                }, 15000);
                pending.set(id, {
                    resolve(value) { clearTimeout(timer); resolve(value); },
                    reject(error) { clearTimeout(timer); reject(error); }
                });
            });
            socket.send(JSON.stringify({ id, method, params }));
            return result;
        },
        waitFor(method, timeoutMs) {
            return new Promise((resolve, reject) => {
                const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${method}`)), timeoutMs);
                const resolver = (value) => {
                    clearTimeout(timer);
                    resolve(value);
                };
                events.set(method, [...(events.get(method) || []), resolver]);
            });
        },
        close() {
            socket.close();
        }
    };
}

async function findNativeChatClient() {
    try {
        const currentTargets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
        const target = currentTargets.find((candidate) =>
            candidate.webSocketDebuggerUrl && /\/live_chat(?:_replay)?\b/.test(candidate.url || '')
        );
        if (!target) return null;
        const nativeClient = createCdpClient(target.webSocketDebuggerUrl);
        await nativeClient.send('Runtime.enable');
        await evaluate(nativeClient, `(() => {
            if (window.__liveflowSourceSurfaceObserver) return true;
            const state = { rendererAdds: 0, mutations: 0 };
            Object.defineProperty(window, '__liveflowSourceSurfaceState', { value: state, configurable: true });
            const isRenderer = (node) => node?.nodeType === 1 && (
                node.matches?.('yt-live-chat-text-message-renderer, yt-live-chat-paid-message-renderer, yt-live-chat-paid-sticker-renderer, yt-live-chat-membership-item-renderer') ||
                node.querySelector?.('yt-live-chat-text-message-renderer, yt-live-chat-paid-message-renderer, yt-live-chat-paid-sticker-renderer, yt-live-chat-membership-item-renderer')
            );
            const observer = new MutationObserver((records) => {
                state.mutations += records.length;
                for (const record of records) for (const node of record.addedNodes) if (isRenderer(node)) state.rendererAdds += 1;
            });
            observer.observe(document.documentElement, { childList: true, subtree: true });
            Object.defineProperty(window, '__liveflowSourceSurfaceObserver', { value: observer, configurable: true });
            return true;
        })()`);
        return nativeClient;
    } catch {
        return null;
    }
}

const SHAPE_EXPRESSION = `(() => {
    const safeCall = (owner, method, fallback) => {
        try { return owner?.[method]?.() ?? fallback; } catch { return fallback; }
    };
    const video = document.querySelector('video');
    const management = document.getElementById('liveflow-management-bar');
    const overlay = document.getElementById('liveflow-overlay-root');
    const nativeChat = document.querySelector('ytd-live-chat-frame#chat, ytd-live-chat-frame');
    let sourceSurface = { available: false, rendererAdds: 0, mutations: 0, visibleRendererCount: 0 };
    try {
        const chatDocument = nativeChat?.contentDocument || nativeChat?.querySelector?.('iframe')?.contentDocument;
        if (chatDocument?.documentElement) {
            const selector = 'yt-live-chat-text-message-renderer, yt-live-chat-paid-message-renderer, yt-live-chat-paid-sticker-renderer, yt-live-chat-membership-item-renderer';
            let state = window.__liveflowHarnessSourceSurfaceState;
            if (!state || state.document !== chatDocument) {
                state?.observer?.disconnect?.();
                state = { document: chatDocument, rendererAdds: 0, mutations: 0, observer: null };
                const isRenderer = (node) => node?.nodeType === 1 && (node.matches?.(selector) || node.querySelector?.(selector));
                state.observer = new MutationObserver((records) => {
                    state.mutations += records.length;
                    for (const record of records) for (const node of record.addedNodes) if (isRenderer(node)) state.rendererAdds += 1;
                });
                state.observer.observe(chatDocument.documentElement, { childList: true, subtree: true });
                Object.defineProperty(window, '__liveflowHarnessSourceSurfaceState', { value: state, configurable: true, writable: true });
            }
            sourceSurface = { available: true, rendererAdds: state.rendererAdds, mutations: state.mutations,
                visibleRendererCount: chatDocument.querySelectorAll(selector).length };
        }
    } catch {}
    const rect = management?.getBoundingClientRect?.();
    const nativeChatRect = nativeChat?.getBoundingClientRect?.();
    const consentVisible = Boolean(document.querySelector(
        'ytd-consent-bump-v2-lightbox, [aria-label="Before you continue to YouTube"], form[action*="consent.youtube.com"]'
    ));
    const playerError = document.querySelector('.ytp-error, .ytp-error-content-wrap-reason, .ytp-error-content-wrap-subreason');
    let launchShape = { total: 0, base: 0, interleaved: 0, special: 0, specialShort: 0, specialLong: 0, ySamples: [] };
    try {
        let state = window.__liveflowHarnessLaunchShape;
        if (!state) {
            state = { total: 0, base: 0, interleaved: 0, special: 0, specialShort: 0, specialLong: 0,
                ySamples: [], seen: new WeakSet(), observer: null };
            const observeNode = (node) => {
                const candidates = node?.nodeType === 1
                    ? [node, ...node.querySelectorAll?.('.liveflow-danmaku') || []] : [];
                for (const candidate of candidates) {
                    if (!candidate.classList?.contains('liveflow-danmaku') || state.seen.has(candidate)) continue;
                    state.seen.add(candidate);
                    queueMicrotask(() => {
                        if (candidate.style.visibility !== 'visible') return;
                        const y = Number.parseFloat(candidate.style.top);
                        const lane = Number.isFinite(y) ? y / 32 : NaN;
                        const interleaved = Number.isFinite(lane) && Math.abs(lane - Math.round(lane)) > 0.25;
                        const special = candidate.classList.contains('liveflow-danmaku-special');
                        const textLength = candidate.querySelector('.liveflow-danmaku-message')?.textContent?.length || 0;
                        state.total += 1;
                        if (interleaved) state.interleaved += 1; else state.base += 1;
                        if (special) {
                            state.special += 1;
                            if (textLength >= 40) state.specialLong += 1; else state.specialShort += 1;
                        }
                        if (state.ySamples.length < 64) state.ySamples.push({ y, interleaved, special });
                    });
                }
            };
            state.observer = new MutationObserver((records) => {
                for (const record of records) for (const node of record.addedNodes) observeNode(node);
            });
            state.observer.observe(document.documentElement, { childList: true, subtree: true });
            document.querySelectorAll('.liveflow-danmaku').forEach(observeNode);
            Object.defineProperty(window, '__liveflowHarnessLaunchShape', { value: state, configurable: true });
        }
        launchShape = { total: state.total, base: state.base, interleaved: state.interleaved,
            special: state.special, specialShort: state.specialShort, specialLong: state.specialLong,
            ySamples: state.ySamples.slice(-64) };
    } catch {}
    return {
        href: location.href,
        titlePresent: Boolean(document.title),
        diagnosticGlobals: {
            runtimeObserver: typeof window.LiveFlowReplayRuntimeObserver?.status === 'function',
            accounting: typeof window.LiveFlowReplayAccountingDiagnostic?.status === 'function',
            pipeline: typeof window.LiveFlowReplayPipelineDiagnostic?.status === 'function',
            controlPlane: typeof window.LiveFlowReplayControlPlaneShadowDiagnostic?.status === 'function'
        },
        runtime: safeCall(window.LiveFlowReplayRuntimeObserver, 'status', null),
        episodes: safeCall(window.LiveFlowReplayRuntimeObserver, 'recentEpisodes', []),
        accounting: safeCall(window.LiveFlowReplayAccountingDiagnostic, 'status', null),
        pipeline: safeCall(window.LiveFlowReplayPipelineDiagnostic, 'status', null),
        controlPlane: safeCall(window.LiveFlowReplayControlPlaneShadowDiagnostic, 'status', null),
        reanchor: safeCall(window.LiveFlowReplayProductionReanchorDiagnostic, 'status', null),
        restart: safeCall(window.LiveFlowReplayRestartDiagnostic, 'status', null),
        gapOrigin: safeCall(window.LiveFlowReplayGapOriginDiagnostic, 'status', null),
        temporalWake: window.__liveflowTemporalWakeDiagnostic ? {
            armCount: window.__liveflowTemporalWakeDiagnostic.armCount,
            cancelCount: window.__liveflowTemporalWakeDiagnostic.cancelCount,
            fireCount: window.__liveflowTemporalWakeDiagnostic.fireCount,
            currentnessPassCount: window.__liveflowTemporalWakeDiagnostic.currentnessPassCount,
            currentnessRejectCount: window.__liveflowTemporalWakeDiagnostic.currentnessRejectCount,
            armedCount: window.__liveflowTemporalWakeDiagnostic.armedCount,
            lastDelayClass: window.__liveflowTemporalWakeDiagnostic.lastDelayClass,
            lastRelativeGapClass: window.__liveflowTemporalWakeDiagnostic.lastRelativeGapClass,
            lastRejectReason: window.__liveflowTemporalWakeDiagnostic.lastRejectReason,
            events: window.__liveflowTemporalWakeDiagnostic.events.slice(-32),
            coverageHoleEvaluations: window.__liveflowTemporalWakeDiagnostic.coverageHoleEvaluations.slice(-64),
            responseShapes: window.__liveflowTemporalWakeDiagnostic.responseShapes.slice(-16),
            rawNormalizedShapes: window.__liveflowTemporalWakeDiagnostic.rawNormalizedShapes.slice(-16),
            pendingShapes: window.__liveflowTemporalWakeDiagnostic.pendingShapes.slice(-256)
        } : null,
        mediaEvents: Array.isArray(window.__liveflowHarnessMediaEvents) ? window.__liveflowHarnessMediaEvents.slice(-32) : [],
        display: safeCall(window.LiveFlowDisplayState, 'status', null),
        environment: {
            visibility: document.visibilityState === 'visible' ? 'VISIBLE' : document.visibilityState === 'hidden' ? 'HIDDEN' : 'UNKNOWN',
            focused: document.hasFocus(),
            consentOrInterstitialVisible: consentVisible
            , playerErrorVisible: Boolean(playerError)
            , playerErrorTextClass: !playerError?.textContent?.trim() ? 'NONE' : 'PRESENT'
        },
        ui: {
            managementPresent: Boolean(management),
            managementVisible: Boolean(rect && rect.width > 0 && rect.height > 0),
            managementWidthClass: !rect ? 'NONE' : rect.width >= 200 ? 'WIDE' : rect.width > 0 ? 'NARROW' : 'ZERO',
            overlayPresent: Boolean(overlay),
            nativeChatVisible: Boolean(nativeChatRect && nativeChatRect.width > 0 && nativeChatRect.height > 0),
            displayedNodes: document.querySelectorAll('.liveflow-danmaku').length
        },
        sourceSurface,
        launchShape,
        video: video ? {
            present: true,
            paused: video.paused,
            ended: video.ended,
            seeking: video.seeking,
            readyState: video.readyState,
            mediaTimeSecond: Number.isFinite(video.currentTime) ? Math.floor(video.currentTime) : null,
            currentTimeClass: !Number.isFinite(video.currentTime) ? 'UNKNOWN' : video.currentTime < 1 ? 'START' : video.currentTime < 30 ? 'EARLY' : video.currentTime < 90 ? 'ONE_MINUTE_BAND' : 'LATER'
        } : { present: false }
    };
})()`;

async function evaluate(client, expression) {
    const result = await client.send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true,
        userGesture: true
    });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'Runtime evaluation failed');
    return result.result?.value;
}

const { page, targets } = await waitForPageTarget(Date.now() + 5000);
const client = createCdpClient(page.webSocketDebuggerUrl);
await client.send('Page.enable');
await client.send('Runtime.enable');
await client.send('Page.bringToFront');
if (temporalWakeDiagnostic) {
    await client.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
        const state = { armCount: 0, cancelCount: 0, fireCount: 0, currentnessPassCount: 0,
            currentnessRejectCount: 0, armedCount: 0, lastDelayClass: 'UNKNOWN',
            lastRelativeGapClass: 'UNKNOWN', lastRejectReason: 'NONE', events: [], coverageHoleEvaluations: [],
            responseShapes: [], rawNormalizedShapes: [], pendingShapes: [] };
        const push = (event) => { state.events.push(event); if (state.events.length > 64) state.events.shift(); };
        const classify = (value) => !Number.isFinite(value) ? 'UNKNOWN' : value <= 250 ? 'IMMEDIATE' :
            value <= 2000 ? 'SHORT' : value <= 10000 ? 'MEDIUM' : value <= 30000 ? 'LONG' : 'VERY_LONG';
        const rejectReason = (input) => {
            for (const [key, reason] of [['sequenceCurrent','SEQUENCE'],['generationCurrent','GENERATION'],
                ['revisionCurrent','REVISION'],['lifecycleCurrent','LIFECYCLE'],['targetCurrent','TARGET'],
                ['modeReplay','MODE'],['visible','VISIBILITY'],['videoCurrent','VIDEO_IDENTITY'],
                ['playerTimingValid','PLAYER_TIMING'],['mediaTimeAdvanced','MEDIA_NOT_ADVANCED']]) {
                if (input?.[key] !== true) return reason;
            }
            for (const [key, reason] of [['navigationPending','NAVIGATION'],['adActive','AD'],['seekActive','SEEK'],
                ['reanchorActive','REANCHOR'],['diagnosticLock','DIAGNOSTIC_LOCK'],['controlSuspended','SUSPENDED'],
                ['mediaPaused','MEDIA_PAUSED'],['mediaEnded','MEDIA_ENDED'],['mediaSeeking','MEDIA_SEEKING']]) {
                if (input?.[key] !== false) return reason;
            }
            return 'UNKNOWN';
        };
        Object.defineProperty(window, '__liveflowTemporalWakeDiagnostic', { value: state, configurable: true });
        let core;
        Object.defineProperty(window, 'LiveFlowChatReadCore', { configurable: true, get: () => core, set(value) {
            core = new Proxy(value, { get(target, property, receiver) {
                const original = Reflect.get(target, property, receiver);
                if (property === 'getReplayTemporalWakeDelayMs' && typeof original === 'function') return (...callArgs) => {
                    const result = original(...callArgs);
                    const messages = Array.isArray(callArgs[0]) ? callArgs[0] : [];
                    const current = Number(callArgs[1]);
                    const nearest = messages.reduce((minimum, message) => Number.isFinite(message?.replayOffsetMsec)
                        ? Math.min(minimum, message.replayOffsetMsec) : minimum, Infinity);
                    state.lastDelayClass = classify(result);
                    state.lastRelativeGapClass = classify(Number.isFinite(nearest) && Number.isFinite(current)
                        ? nearest - current * 1000 : NaN);
                    return result;
                };
                if (property === 'canRunReplayTemporalWakeup' && typeof original === 'function') return (input) => {
                    const result = original(input);
                    if (result) { state.currentnessPassCount += 1; state.lastRejectReason = 'NONE'; }
                    else { state.currentnessRejectCount += 1; state.lastRejectReason = rejectReason(input); }
                    push({ type: result ? 'CURRENTNESS_PASS' : 'CURRENTNESS_REJECT', reason: state.lastRejectReason });
                    return result;
                };
                if (property === 'hasReplayCurrentWindowCoverageHole' && typeof original === 'function') return (input) => {
                    const result = original(input);
                    const pipeline = window.LiveFlowReplayPipelineDiagnostic?.status?.() || {};
                    state.coverageHoleEvaluations.push({
                        elapsedSecond: Math.round(performance.now() / 1000),
                        playerTimeSecond: Number.isFinite(input?.currentTimeSeconds) ? Math.floor(input.currentTimeSeconds) : null,
                        qualifying: result === true,
                        pendingCount: Array.isArray(input?.pendingMessages) ? input.pendingMessages.length : 0,
                        dueCount: Number(input?.dueCount || 0),
                        schedulerPendingCount: Number(input?.schedulerPendingCount || 0),
                        responsesObserved: Number(pipeline.responsesObserved || 0)
                    });
                    if (state.coverageHoleEvaluations.length > 64) state.coverageHoleEvaluations.shift();
                    return result;
                };
                if (property === 'extractReplayChatMessagesFromResponse' && typeof original === 'function') return (response) => {
                    const result = original(response);
                    const currentTimeSeconds = Number(document.querySelector('video')?.currentTime);
                    const currentMsec = currentTimeSeconds * 1000;
                    const relation = (offset) => !Number.isFinite(offset) || !Number.isFinite(currentMsec) ? 'UNKNOWN' :
                        offset < currentMsec - 250 ? 'BEFORE_CURRENT' : offset <= currentMsec + 250 ? 'CURRENT_WINDOW' :
                            offset <= currentMsec + 10000 ? 'NEAR_FUTURE' : 'FAR_FUTURE';
                    const emptyRelations = () => ({ BEFORE_CURRENT: 0, CURRENT_WINDOW: 0, NEAR_FUTURE: 0, FAR_FUTURE: 0, UNKNOWN: 0 });
                    const rawOuter = emptyRelations();
                    const rawNested = emptyRelations();
                    const normalized = emptyRelations();
                    const nestedClasses = {};
                    const rendererClasses = {};
                    let supportedCurrent = 0;
                    let nonDisplayableCurrent = 0;
                    const supportedRenderers = new Set(['liveChatTextMessageRenderer', 'liveChatPaidMessageRenderer', 'liveChatPaidStickerRenderer']);
                    const actions = response?.continuationContents?.liveChatContinuation?.actions;
                    for (const entry of Array.isArray(actions) ? actions : []) {
                        const replay = entry?.replayChatItemAction;
                        const offset = typeof replay?.videoOffsetTimeMsec === 'string' && /^\\d+$/.test(replay.videoOffsetTimeMsec)
                            ? Number(replay.videoOffsetTimeMsec) : NaN;
                        const outerRelation = relation(offset);
                        rawOuter[outerRelation] += 1;
                        for (const nested of Array.isArray(replay?.actions) ? replay.actions : []) {
                            rawNested[outerRelation] += 1;
                            const nestedClass = nested && typeof nested === 'object' ? Object.keys(nested)[0] || 'UNKNOWN' : 'UNKNOWN';
                            nestedClasses[nestedClass] = (nestedClasses[nestedClass] || 0) + 1;
                            const item = nested?.addChatItemAction?.item;
                            const rendererClass = item && typeof item === 'object' ? Object.keys(item)[0] || 'NONE' : 'NONE';
                            rendererClasses[rendererClass] = (rendererClasses[rendererClass] || 0) + 1;
                            if (outerRelation === 'CURRENT_WINDOW') {
                                if (supportedRenderers.has(rendererClass)) supportedCurrent += 1;
                                else nonDisplayableCurrent += 1;
                            }
                        }
                    }
                    for (const message of Array.isArray(result) ? result : []) normalized[relation(message?.replayOffsetMsec)] += 1;
                    state.rawNormalizedShapes.push({
                        elapsedSecond: Math.round(performance.now() / 1000), rawOuter, rawNested, normalized,
                        nestedClasses, rendererClasses, supportedCurrent, nonDisplayableCurrent,
                        rawNestedTotal: Object.values(rawNested).reduce((sum, count) => sum + count, 0),
                        normalizedTotal: Array.isArray(result) ? result.length : 0
                    });
                    if (state.rawNormalizedShapes.length > 16) state.rawNormalizedShapes.shift();
                    return result;
                };
                if (property === 'summarizeReplayResponseTemporalShape' && typeof original === 'function') return (...callArgs) => {
                    const result = original(...callArgs);
                    const messages = Array.isArray(callArgs[0]) ? callArgs[0] : [];
                    const currentMsec = Number(callArgs[1]) * 1000;
                    const previous = Array.isArray(callArgs[2]) ? callArgs[2] : [];
                    const offsets = messages.map((message) => message?.replayOffsetMsec).filter(Number.isFinite).sort((a, b) => a - b);
                    const previousOffsets = previous.map((message) => message?.replayOffsetMsec).filter(Number.isFinite);
                    const deltas = offsets.map((offset) => offset - currentMsec);
                    const shape = {
                        elapsedSecond: Math.round(performance.now() / 1000), count: offsets.length,
                        minDeltaMsec: deltas.length ? Math.round(deltas[0]) : null,
                        maxDeltaMsec: deltas.length ? Math.round(deltas[deltas.length - 1]) : null,
                        medianDeltaMsec: deltas.length ? Math.round(deltas[Math.floor((deltas.length - 1) / 2)]) : null,
                        before: deltas.filter((delta) => delta < -250).length,
                        due: deltas.filter((delta) => delta >= -250 && delta <= 250).length,
                        immediate: deltas.filter((delta) => delta > 250 && delta <= 2000).length,
                        future: deltas.filter((delta) => delta > 2000).length,
                        monotonic: messages.every((message, index) => index === 0 ||
                            !Number.isFinite(message?.replayOffsetMsec) || !Number.isFinite(messages[index - 1]?.replayOffsetMsec) ||
                            message.replayOffsetMsec >= messages[index - 1].replayOffsetMsec),
                        coverageSpanMsec: offsets.length ? Math.round(offsets[offsets.length - 1] - offsets[0]) : null,
                        previousToCurrentGapMsec: offsets.length && previousOffsets.length
                            ? Math.round(offsets[0] - Math.max(...previousOffsets)) : null,
                        firstRelation: result?.responseFirstMessageRelation || 'UNKNOWN',
                        lastRelation: result?.responseLastMessageRelation || 'UNKNOWN',
                        coverageProgress: result?.responseCoverageProgress || 'UNKNOWN'
                    };
                    state.responseShapes.push(shape);
                    if (state.responseShapes.length > 16) state.responseShapes.shift();
                    return result;
                };
                if (property === 'selectBoundedReplayDueMessages' && typeof original === 'function') return (...callArgs) => {
                    const result = original(...callArgs);
                    const currentMsec = Number(callArgs[1]) * 1000;
                    const offsets = Array.isArray(result?.pending)
                        ? result.pending.map((message) => message?.replayOffsetMsec).filter(Number.isFinite).sort((a, b) => a - b)
                        : [];
                    state.pendingShapes.push({
                        elapsedSecond: Math.round(performance.now() / 1000),
                        playerTimeMsec: Number.isFinite(currentMsec) ? Math.round(currentMsec) : null,
                        pendingCount: offsets.length,
                        dueCount: Array.isArray(result?.due) ? result.due.length : 0,
                        filteredCount: Number(result?.filteredCount || 0),
                        capacityDropped: Number(result?.capacityDropped || 0),
                        earliestLeadMsec: offsets.length && Number.isFinite(currentMsec) ? Math.round(offsets[0] - currentMsec) : null,
                        latestLeadMsec: offsets.length && Number.isFinite(currentMsec) ? Math.round(offsets[offsets.length - 1] - currentMsec) : null
                    });
                    if (state.pendingShapes.length > 256) state.pendingShapes.shift();
                    return result;
                };
                return original;
            }});
        }});
        const nativeSetTimeout = window.setTimeout.bind(window);
        const nativeClearTimeout = window.clearTimeout.bind(window);
        const tracked = new Set();
        window.setTimeout = (callback, delay, ...rest) => {
            const temporal = typeof callback === 'function' && /canRunReplayTemporalWakeup|temporal-wakeup/.test(Function.prototype.toString.call(callback));
            if (!temporal) return nativeSetTimeout(callback, delay, ...rest);
            let id;
            const wrapped = (...callbackArgs) => {
                tracked.delete(id); state.armedCount = tracked.size; state.fireCount += 1;
                push({ type: 'FIRE', delayClass: classify(Number(delay)) });
                return callback(...callbackArgs);
            };
            id = nativeSetTimeout(wrapped, delay, ...rest);
            tracked.add(id); state.armedCount = tracked.size; state.armCount += 1;
            push({ type: 'ARM', delayClass: classify(Number(delay)) });
            return id;
        };
        window.clearTimeout = (id) => {
            if (tracked.delete(id)) { state.cancelCount += 1; state.armedCount = tracked.size; push({ type: 'CANCEL' }); }
            return nativeClearTimeout(id);
        };
    })();` });
}
if (navigate) {
    await client.send('Page.navigate', { url });
    await sleep(4000);
}
if (navigate && closeNativeChat && /\/watch\?/.test(url)) {
    await evaluate(client, `(() => {
        const frame = document.querySelector('ytd-live-chat-frame#chat, ytd-live-chat-frame');
        const rect = frame?.getBoundingClientRect?.();
        if (!rect || rect.width <= 0 || rect.height <= 0) return false;
        const button = document.querySelector('ytd-live-chat-frame#chat #show-hide-button button, ytd-live-chat-frame#chat #show-hide-button tp-yt-paper-button, #chat-container #show-hide-button button, #chat-container #show-hide-button tp-yt-paper-button');
        button?.click?.();
        return Boolean(button);
    })()`).catch(() => false);
    await sleep(1000);
}

await evaluate(client, `(() => {
    const startedAt = performance.now();
    const events = [];
    Object.defineProperty(window, '__liveflowHarnessMediaEvents', { value: events, configurable: true });
    for (const type of ['pause', 'play', 'playing']) {
        window.addEventListener(type, (event) => {
            const current = document.querySelector('ytd-watch-flexy #movie_player video.html5-main-video, ytd-watch-flexy #movie_player video');
            if (!current || event.target !== current || events.length >= 32) return;
            events.push({ type: type.toUpperCase(), elapsedMs: Math.round(performance.now() - startedAt) });
        }, true);
    }
    return true;
})()`);

const samples = [];
let playRequested = false;
let seekRequested = false;
let lastLaunchCount = null;
let lastLaunchChangeAt = Date.now();
let stoppedEarlyForStall = false;
let stoppedAfterSourceActiveGap = false;
let sourceActiveGapObserved = false;
let sourceActiveGapStartAdds = 0;
let sourceActiveGapStartLaunches = null;
let nativeChatClient = null;
const nativeChatToggleResults = [];
const deadline = Date.now() + observationSeconds * 1000;
while (Date.now() < deadline) {
    const shape = await evaluate(client, SHAPE_EXPRESSION).catch((error) => ({ evaluationError: error.message }));
    if (!nativeChatClient) nativeChatClient = await findNativeChatClient();
    if (nativeChatClient) {
        shape.sourceSurface = await evaluate(nativeChatClient, `(() => ({
            available: Boolean(window.__liveflowSourceSurfaceState),
            rendererAdds: window.__liveflowSourceSurfaceState?.rendererAdds || 0,
            mutations: window.__liveflowSourceSurfaceState?.mutations || 0,
            visibleRendererCount: document.querySelectorAll('yt-live-chat-text-message-renderer, yt-live-chat-paid-message-renderer, yt-live-chat-paid-sticker-renderer, yt-live-chat-membership-item-renderer').length
        }))()`).catch(() => ({ available: false, rendererAdds: 0, mutations: 0, visibleRendererCount: 0 }));
    }
    samples.push(shape);
    if (shape?.video?.present && !playRequested) {
        await evaluate(client, `(() => { const video = document.querySelector('video'); if (!video) return false; video.muted = true; void video.play().catch(() => {}); return true; })()`);
        playRequested = true;
    }
    if (seekSeconds !== null && Number.isFinite(seekSeconds) && playRequested && !seekRequested && samples.length >= 5) {
        await evaluate(client, `(() => { const video = document.querySelector('video'); if (!video || !Number.isFinite(video.duration)) return false; video.currentTime = Math.min(${JSON.stringify(seekSeconds)}, Math.max(0, video.duration - 1)); return true; })()`);
        seekRequested = true;
    }
    if (toggleNativeChat && [Math.floor(observationSeconds / 3), Math.floor(observationSeconds * 2 / 3)].includes(samples.length)) {
        const toggled = await evaluate(client, `(() => {
            const button = document.querySelector('ytd-live-chat-frame#chat #show-hide-button button, ytd-live-chat-frame#chat #show-hide-button tp-yt-paper-button, #chat-container #show-hide-button button, #chat-container #show-hide-button tp-yt-paper-button');
            button?.click?.();
            return Boolean(button);
        })()`).catch(() => false);
        nativeChatToggleResults.push(toggled === true);
    }
    const launchCount = shape?.pipeline?.launched;
    if (Number.isInteger(launchCount) && launchCount !== lastLaunchCount) {
        if (sourceActiveGapObserved && launchCount > Number(sourceActiveGapStartLaunches)) {
            stoppedAfterSourceActiveGap = true;
            break;
        }
        lastLaunchCount = launchCount;
        lastLaunchChangeAt = Date.now();
        sourceActiveGapStartAdds = Number(shape?.sourceSurface?.rendererAdds || 0);
        sourceActiveGapStartLaunches = launchCount;
    }
    const elapsedSeconds = samples.length;
    if (stopAfterSourceActiveGapSeconds > 0 && !sourceActiveGapObserved &&
        Number(sourceActiveGapStartLaunches) > 0 &&
        Date.now() - lastLaunchChangeAt >= stopAfterSourceActiveGapSeconds * 1000 &&
        Number(shape?.sourceSurface?.rendererAdds || 0) > sourceActiveGapStartAdds) {
        sourceActiveGapObserved = true;
    }
    if (stopAfterStallSeconds > 0 && elapsedSeconds >= minimumStopElapsedSeconds &&
        Date.now() - lastLaunchChangeAt >= stopAfterStallSeconds * 1000) {
        stoppedEarlyForStall = true;
        break;
    }
    await sleep(1000);
}

const finalShape = await evaluate(client, SHAPE_EXPRESSION).catch((error) => ({ evaluationError: error.message }));
const targetTypes = [...new Set(targets.map((target) => target.type))].sort();
function summarize(shape) {
    if (!shape || shape.evaluationError) return shape;
    const accounting = shape.accounting || {};
    const pipeline = shape.pipeline || {};
    return {
        href: shape.href,
        diagnosticGlobals: shape.diagnosticGlobals,
        runtime: shape.runtime,
        episodes: shape.episodes,
        environment: shape.environment,
        display: shape.display,
        controlPlane: shape.controlPlane,
        restart: shape.restart,
        gapOrigin: shape.gapOrigin,
        temporalWake: shape.temporalWake,
        mediaEvents: shape.mediaEvents,
        accounting: {
            receivedActions: accounting.receivedActions,
            parsed: accounting.parsed,
            parseFailed: accounting.parseFailed,
            displayable: accounting.displayable,
            beforeStartFiltered: accounting.beforeStartFiltered,
            staleDropped: accounting.staleDropped,
            capacityDropped: accounting.capacityDropped,
            schedulerEligible: accounting.schedulerEligible,
            schedulerBlocked: accounting.schedulerBlocked,
            schedulerSelected: accounting.schedulerSelected,
            launched: accounting.launched,
            displayed: accounting.displayed,
            rendererDropped: accounting.rendererDropped,
            lifecycleDiscarded: accounting.lifecycleDiscarded,
            generationDiscarded: accounting.generationDiscarded,
            currentWindowInput: accounting.currentWindowInput,
            currentWindowDue: accounting.currentWindowDue,
            currentWindowEnqueued: accounting.currentWindowEnqueued,
            currentWindowSelected: accounting.currentWindowSelected,
            currentWindowDisplayed: accounting.currentWindowDisplayed,
            schedulerRetained: accounting.schedulerRetained,
            blankCause: accounting.blankCause,
            lostUnaccounted: accounting.lostUnaccounted,
            overflowUnaccounted: accounting.overflowUnaccounted,
            displayableToDisplayed: accounting.displayableToDisplayed
        },
        pipeline: {
            responsesObserved: pipeline.responsesObserved,
            replayPendingFlushCalls: pipeline.replayPendingFlushCalls,
            replayPendingFlushFromTimeupdate: pipeline.replayPendingFlushFromTimeupdate,
            ownedVideoTimeupdateObserved: pipeline.ownedVideoTimeupdateObserved,
            receivedActions: pipeline.receivedActions,
            messagesObserved: pipeline.messagesObserved,
            timingFiltered: pipeline.uniqueTimingFiltered,
            timingDue: pipeline.uniqueTimingDue,
            timingFutureBuffered: pipeline.uniqueTimingFutureBuffered,
            timingCapacityDropped: pipeline.uniqueTimingCapacityDropped,
            timingPending: pipeline.timingPending,
            pendingCurrent: pipeline.pendingCurrent,
            bridged: pipeline.bridged,
            bridgeInput: pipeline.bridgeInput,
            visibilityFiltered: pipeline.visibilityFiltered,
            bridgeDeduped: pipeline.bridgeDeduped,
            lifecycleDiscarded: pipeline.lifecycleDiscarded,
            lifecycleDiscardedDisplayDisabled: pipeline.lifecycleDiscardedDisplayDisabled,
            lifecycleDiscardedMediaMissing: pipeline.lifecycleDiscardedMediaMissing,
            lifecycleDiscardedMediaPaused: pipeline.lifecycleDiscardedMediaPaused,
            lifecycleDiscardedMediaEnded: pipeline.lifecycleDiscardedMediaEnded,
            lifecycleDiscardedMediaNotReady: pipeline.lifecycleDiscardedMediaNotReady,
            lifecycleDiscardedAdShowing: pipeline.lifecycleDiscardedAdShowing,
            lifecycleDiscardedAdInterrupting: pipeline.lifecycleDiscardedAdInterrupting,
            enqueueRejected: pipeline.enqueueRejected,
            enqueued: pipeline.enqueued,
            launchCommitted: pipeline.launchCommitted,
            launched: pipeline.launched,
            stalePruned: pipeline.stalePruned,
            collisionBlocked: pipeline.collisionBlocked,
            selectionNone: pipeline.selectionNone,
            schedulerState: pipeline.schedulerState,
            nearestFutureClass: pipeline.nearestFutureClass,
            sequentialContinuationProgress: pipeline.sequentialContinuationProgress,
            sequentialResponsesProcessed: pipeline.sequentialResponsesProcessed,
            sequentialContinuationAdvanced: pipeline.sequentialContinuationAdvanced,
            sequentialContinuationCandidateState: pipeline.sequentialContinuationCandidateState,
            sequentialTemporalProgress: pipeline.sequentialTemporalProgress,
            sequentialTemporalCoverageProgress: pipeline.sequentialTemporalCoverageProgress,
            freshChainSource: pipeline.freshChainSource,
            bufferPauseActive: pipeline.bufferPauseActive,
            bufferResumeStarted: pipeline.bufferResumeStarted,
            bufferPauseReason: pipeline.bufferPauseReason,
            bufferSavedContinuationState: pipeline.bufferSavedContinuationState,
            unreadSequentialAuthorityAvailable: pipeline.unreadSequentialAuthorityAvailable,
            bufferResumeBlockedByCount: pipeline.bufferResumeBlockedByCount,
            earlyResumeDecision: pipeline.earlyResumeDecision,
            readAheadDecision: pipeline.readAheadDecision,
            readAheadDeferred: pipeline.readAheadDeferred,
            readAheadDeferredCount: pipeline.readAheadDeferredCount,
            readAheadResumedCount: pipeline.readAheadResumedCount,
            maxObservedSequentialInFlight: pipeline.maxObservedSequentialInFlight,
            reanchorProductionState: pipeline.reanchorProductionState,
            reanchorAccepted: pipeline.reanchorAccepted,
            reanchorDisplayableDue: pipeline.reanchorDisplayableDue,
            reanchorDisplayableFuture: pipeline.reanchorDisplayableFuture,
            replayPendingRetainedFromPriorResponse: pipeline.replayPendingRetainedFromPriorResponse,
            replayPendingAddedFromCurrentResponse: pipeline.replayPendingAddedFromCurrentResponse,
            replayPendingCapacityDroppedCurrentMerge: pipeline.replayPendingCapacityDroppedCurrentMerge,
            freshChainStarted: pipeline.freshChainStarted,
            freshSequentialResponseObserved: pipeline.freshSequentialResponseObserved,
            launchGapClass: pipeline.launchGapClass,
            launchGapCause: pipeline.launchGapCause
        },
        reanchor: shape.reanchor,
        ui: shape.ui,
        sourceSurface: shape.sourceSurface || { available: false, rendererAdds: 0, mutations: 0, visibleRendererCount: 0 },
        video: shape.video
    };
}
function summarizeObservedGaps(observations) {
    const completed = [];
    let run = null;
    for (const shape of observations) {
        const displayed = shape?.pipeline?.launched;
        if (!Number.isInteger(displayed)) continue;
        if (!run || displayed !== run.displayed) {
            if (run?.samples >= 2) completed.push(run);
            run = {
                displayed,
                samples: 0,
                cause: shape.pipeline.launchGapCause || 'UNKNOWN',
                nearestFutureClass: shape.pipeline.nearestFutureClass || 'UNKNOWN',
                duePending: Number(shape.pipeline.pendingCurrent || 0) > 0,
                schedulerState: shape.pipeline.schedulerState || 'UNKNOWN'
            };
        } else {
            run.samples += 1;
            run.cause = shape.pipeline.launchGapCause || run.cause;
            run.nearestFutureClass = shape.pipeline.nearestFutureClass || run.nearestFutureClass;
            run.duePending = Number(shape.pipeline.pendingCurrent || 0) > 0;
            run.schedulerState = shape.pipeline.schedulerState || run.schedulerState;
        }
    }
    if (run?.samples >= 2) completed.push(run);
    return completed.slice(-8).map(({ displayed: _, samples, ...shape }) => ({
        durationClass: samples <= 1 ? 'SHORT' : samples <= 3 ? 'NOTICEABLE' : 'LONG',
        ...shape
    }));
}
function summarizeLaunchStalls(observations) {
    const stalls = [];
    let startIndex = 0;
    for (let index = 1; index <= observations.length; index += 1) {
        const previous = observations[index - 1];
        const current = observations[index];
        const previousLaunches = previous?.pipeline?.launched;
        const currentLaunches = current?.pipeline?.launched;
        if (index < observations.length && Number.isInteger(previousLaunches) && previousLaunches === currentLaunches) continue;
        const durationSeconds = index - startIndex;
        if (durationSeconds >= 10) {
            const start = observations[startIndex] || {};
            const end = previous || {};
            stalls.push({
                startSecond: startIndex,
                endSecond: index - 1,
                durationSeconds,
                sourceActivityDelta: Number(end?.pipeline?.receivedActions || 0) - Number(start?.pipeline?.receivedActions || 0),
                sourceSurfaceRendererDelta: Number(end?.sourceSurface?.rendererAdds || 0) - Number(start?.sourceSurface?.rendererAdds || 0),
                normalizedIngressDelta: Number(end?.pipeline?.messagesObserved || 0) - Number(start?.pipeline?.messagesObserved || 0),
                responseDelta: Number(end?.pipeline?.responsesObserved || 0) - Number(start?.pipeline?.responsesObserved || 0),
                dueDelta: Number(end?.pipeline?.timingDue || 0) - Number(start?.pipeline?.timingDue || 0),
                enqueuedDelta: Number(end?.pipeline?.enqueued || 0) - Number(start?.pipeline?.enqueued || 0),
                selectedDelta: Number(end?.accounting?.currentWindowSelected || 0) - Number(start?.accounting?.currentWindowSelected || 0),
                launchedDelta: Number(end?.pipeline?.launched || 0) - Number(start?.pipeline?.launched || 0),
                displayedDelta: Number(end?.accounting?.currentWindowDisplayed || 0) - Number(start?.accounting?.currentWindowDisplayed || 0),
                collisionBlockedDelta: Number(end?.pipeline?.collisionBlocked || 0) - Number(start?.pipeline?.collisionBlocked || 0),
                selectionNoneDelta: Number(end?.pipeline?.selectionNone || 0) - Number(start?.pipeline?.selectionNone || 0),
                opportunitiesArmedDelta: Number(end?.pipeline?.opportunitiesArmed || 0) - Number(start?.pipeline?.opportunitiesArmed || 0),
                opportunitiesEvaluatedDelta: Number(end?.pipeline?.opportunitiesEvaluated || 0) - Number(start?.pipeline?.opportunitiesEvaluated || 0),
                pendingStart: start?.pipeline?.pendingCurrent,
                pendingEnd: end?.pipeline?.pendingCurrent,
                timingPendingStart: start?.pipeline?.timingPending,
                timingPendingEnd: end?.pipeline?.timingPending,
                continuationStart: start?.pipeline?.sequentialContinuationProgress || 'UNKNOWN',
                continuationEnd: end?.pipeline?.sequentialContinuationProgress || 'UNKNOWN',
                temporalProgressEnd: end?.pipeline?.sequentialTemporalProgress || 'UNKNOWN',
                controlPlaneStart: start?.controlPlane?.shadowPhase || 'UNKNOWN',
                controlPlaneEnd: end?.controlPlane?.shadowPhase || 'UNKNOWN',
                schedulerStart: start?.pipeline?.schedulerState || 'UNKNOWN',
                schedulerEnd: end?.pipeline?.schedulerState || 'UNKNOWN',
                nearestFutureEnd: end?.pipeline?.nearestFutureClass || 'UNKNOWN',
                generationCurrentStart: start?.restart?.generationCurrent,
                generationCurrentEnd: end?.restart?.generationCurrent,
                snapshotCurrentStart: start?.restart?.sameSnapshotCurrent,
                snapshotCurrentEnd: end?.restart?.sameSnapshotCurrent,
                lifecycleDiscardedDelta: Number(end?.pipeline?.lifecycleDiscarded || 0) - Number(start?.pipeline?.lifecycleDiscarded || 0),
                generationDiscardedDelta: Number(end?.accounting?.generationDiscarded || 0) - Number(start?.accounting?.generationDiscarded || 0),
                staleDelta: Number(end?.pipeline?.stalePruned || 0) - Number(start?.pipeline?.stalePruned || 0),
                capacityDropDelta: Number(end?.pipeline?.timingCapacityDropped || 0) - Number(start?.pipeline?.timingCapacityDropped || 0),
                lostStart: start?.accounting?.lostUnaccounted,
                lostEnd: end?.accounting?.lostUnaccounted,
                temporalWakeArmDelta: Number(end?.temporalWake?.armCount || 0) - Number(start?.temporalWake?.armCount || 0),
                temporalWakeCancelDelta: Number(end?.temporalWake?.cancelCount || 0) - Number(start?.temporalWake?.cancelCount || 0),
                temporalWakeFireDelta: Number(end?.temporalWake?.fireCount || 0) - Number(start?.temporalWake?.fireCount || 0),
                temporalWakeCurrentnessPassDelta: Number(end?.temporalWake?.currentnessPassCount || 0) - Number(start?.temporalWake?.currentnessPassCount || 0),
                temporalWakeCurrentnessRejectDelta: Number(end?.temporalWake?.currentnessRejectCount || 0) - Number(start?.temporalWake?.currentnessRejectCount || 0),
                temporalWakeArmedEnd: Number(end?.temporalWake?.armedCount || 0) > 0,
                temporalWakeLastDelayClass: end?.temporalWake?.lastDelayClass || 'UNKNOWN',
                temporalWakeLastRelativeGapClass: end?.temporalWake?.lastRelativeGapClass || 'UNKNOWN',
                temporalWakeLastRejectReason: end?.temporalWake?.lastRejectReason || 'NONE',
                flushDelta: Number(end?.pipeline?.replayPendingFlushCalls || 0) - Number(start?.pipeline?.replayPendingFlushCalls || 0),
                timeupdateFlushDelta: Number(end?.pipeline?.replayPendingFlushFromTimeupdate || 0) - Number(start?.pipeline?.replayPendingFlushFromTimeupdate || 0),
                ownedTimeupdateDelta: Number(end?.pipeline?.ownedVideoTimeupdateObserved || 0) - Number(start?.pipeline?.ownedVideoTimeupdateObserved || 0)
            });
        }
        startIndex = index;
    }
    return stalls;
}
function summarizeReadAheadTransitions(observations) {
    const transitions = [];
    let previous = null;
    for (let index = 0; index < observations.length; index += 1) {
        const shape = observations[index];
        const pipeline = shape?.pipeline || {};
        const deferred = Number(pipeline.readAheadDeferredCount || 0);
        const resumed = Number(pipeline.readAheadResumedCount || 0);
        if (!previous || deferred !== previous.deferred || resumed !== previous.resumed ||
            pipeline.readAheadDeferred !== previous.active) {
            transitions.push({
                elapsedSecond: index,
                deferredCount: deferred,
                resumedCount: resumed,
                deferredActive: pipeline.readAheadDeferred === true,
                decision: pipeline.readAheadDecision || 'UNKNOWN',
                responses: Number(pipeline.responsesObserved || 0),
                timingPending: Number(pipeline.timingPending || 0),
                nearestFutureClass: pipeline.nearestFutureClass || 'UNKNOWN',
                due: Number(pipeline.timingDue || 0),
                enqueued: Number(pipeline.enqueued || 0),
                launched: Number(pipeline.launched || 0),
                displayed: Number(shape?.accounting?.currentWindowDisplayed || 0),
                lostUnaccounted: Number(shape?.accounting?.lostUnaccounted || 0),
                sourceAvailable: shape?.sourceSurface?.available === true,
                sourceRendererAdds: Number(shape?.sourceSurface?.rendererAdds || 0)
            });
        }
        previous = { deferred, resumed, active: pipeline.readAheadDeferred === true };
    }
    return transitions;
}
function summarizeCoverageRepairTransitions(observations) {
    const transitions = [];
    let previousState = 'NOT_OBSERVED';
    for (let index = 0; index < observations.length; index += 1) {
        const shape = observations[index];
        const pipeline = shape?.pipeline || {};
        const state = pipeline.reanchorProductionState || 'NOT_OBSERVED';
        if (state === previousState) continue;
        transitions.push({
            elapsedSecond: index,
            playerMediaTimeSecond: shape?.video?.mediaTimeSecond ?? null,
            state,
            responses: Number(pipeline.responsesObserved || 0),
            currentDue: Number(pipeline.timingDueObserved || 0),
            pending: Number(pipeline.timingPending || 0),
            retainedFromPrior: Number(pipeline.replayPendingRetainedFromPriorResponse || 0),
            addedFromRepair: Number(pipeline.replayPendingAddedFromCurrentResponse || 0),
            capacityDroppedFromMerge: Number(pipeline.replayPendingCapacityDroppedCurrentMerge || 0),
            freshChainStarted: pipeline.freshChainStarted === true,
            candidateState: pipeline.sequentialContinuationCandidateState || 'UNKNOWN',
            reanchorAuthorityAvailable: shape?.reanchor?.authorityAvailable === true,
            reanchorAuthorityState: shape?.reanchor?.authorityState || 'UNKNOWN',
            launched: Number(pipeline.launched || 0),
            displayed: Number(shape?.accounting?.currentWindowDisplayed || 0),
            lostUnaccounted: Number(shape?.accounting?.lostUnaccounted || 0)
        });
        previousState = state;
    }
    return transitions;
}
function summarizeDensityResidence(observations) {
    const activity = { LOW: 0, MEDIUM: 0, HIGH: 0, BURST: 0, UNKNOWN: 0 };
    const density = { NORMAL: 0, COMPACT: 0, DENSE: 0, MAX_READABLE: 0, UNKNOWN: 0 };
    for (const shape of observations) {
        const activityBand = shape?.pipeline?.sourceActivityBand;
        const densityLevel = shape?.pipeline?.launchGapDensityLevel;
        activity[Object.hasOwn(activity, activityBand) ? activityBand : 'UNKNOWN'] += 1;
        density[Object.hasOwn(density, densityLevel) ? densityLevel : 'UNKNOWN'] += 1;
    }
    return { activity, density };
}
function firstSection71AuthorizationSnapshot(observations) {
    for (let index = 0; index < observations.length; index += 1) {
        const shape = observations[index];
        const response = shape?.temporalWake?.responseShapes?.at?.(-1);
        const normalized = shape?.temporalWake?.rawNormalizedShapes?.at?.(-1)?.normalized;
        const current = Number(normalized?.CURRENT_WINDOW || 0);
        const near = Number(normalized?.NEAR_FUTURE || 0);
        const due = Number(shape?.pipeline?.timingDue || 0);
        const qualified = shape?.controlPlane?.shadowPhase !== 'BOOTSTRAPPING' &&
            Number(shape?.pipeline?.responsesObserved || 0) >= 1 && shape?.video?.present === true &&
            shape.video.paused === false && shape.video.ended === false && shape.video.seeking === false &&
            Number(shape.video.mediaTimeSecond) >= 50 && shape?.reanchor?.adActive === false &&
            shape?.reanchor?.visibility === 'VISIBLE' && shape?.restart?.sameSnapshotCurrent === true &&
            shape?.restart?.generationCurrent === true;
        const farOnly = response?.firstRelation === 'FAR_FUTURE' && response?.lastRelation === 'FAR_FUTURE' &&
            current === 0 && near === 0 && due === 0;
        const sourceActive = shape?.sourceSurface?.available === true &&
            Number(shape.sourceSurface.rendererAdds || 0) > 0;
        if (!qualified || !farOnly || !sourceActive) continue;
        return {
            elapsedSecond: index,
            playerMediaTimeSecond: shape.video.mediaTimeSecond,
            coverageClass: 'FAR_FUTURE',
            currentCount: current,
            dueCount: due,
            nearCount: near,
            semanticTriggerFromLocalFacts: true,
            reanchor: shape.reanchor,
            controlPlaneState: shape?.controlPlane?.shadowPhase || 'UNKNOWN',
            sourceActivity: {
                available: true,
                rendererAdds: Number(shape.sourceSurface.rendererAdds || 0),
                visibleRendererCount: Number(shape.sourceSurface.visibleRendererCount || 0)
            }
        };
    }
    return null;
}
function firstQualifiedEnvironmentSnapshot(observations) {
    for (let index = 0; index < observations.length; index += 1) {
        const shape = observations[index];
        const qualified = shape?.controlPlane?.shadowPhase !== 'BOOTSTRAPPING' &&
            Number(shape?.pipeline?.responsesObserved || 0) >= 1 && shape?.video?.present === true &&
            shape.video.paused === false && shape.video.ended === false && shape.video.seeking === false &&
            shape?.reanchor?.adActive === false && shape?.reanchor?.visibility === 'VISIBLE' &&
            shape?.restart?.sameSnapshotCurrent === true && shape?.restart?.generationCurrent === true;
        if (qualified) return {
            elapsedSecond: index,
            playerMediaTimeSecond: shape.video.mediaTimeSecond,
            controlPlaneState: shape.controlPlane.shadowPhase,
            acceptedResponses: Number(shape.pipeline.responsesObserved || 0),
            targetCurrent: shape.restart.sameSnapshotCurrent,
            lifecycleCurrent: shape.restart.generationCurrent
        };
    }
    return null;
}
const result = {
    harness: {
        port,
        observationSeconds,
        actualObservationSeconds: samples.length,
        stopAfterStallSeconds,
        stoppedEarlyForStall,
        stopAfterSourceActiveGapSeconds,
        sourceActiveGapObserved,
        stoppedAfterSourceActiveGap,
        targetTypes,
        playRequested,
        seekRequested,
        nativeChatToggleResults
    },
    presence: summarize(samples.find((sample) => sample?.diagnosticGlobals?.runtimeObserver) || finalShape),
    first: summarize(samples[0] || null),
    final: summarize(finalShape),
    episodes: finalShape?.episodes || [],
    observedGaps: summarizeObservedGaps(samples),
    launchStalls: summarizeLaunchStalls(samples),
    readAheadTransitions: summarizeReadAheadTransitions(samples),
    coverageRepairTransitions: summarizeCoverageRepairTransitions(samples),
    densityResidence: summarizeDensityResidence(samples),
    launchShape: finalShape?.launchShape || null,
    environmentQualification: firstQualifiedEnvironmentSnapshot(samples),
    section71AuthorizationSnapshot: firstSection71AuthorizationSnapshot(samples),
    sampleCount: samples.length
};
const failures = [];
if (!result.presence?.diagnosticGlobals?.runtimeObserver ||
    !result.presence?.diagnosticGlobals?.accounting ||
    !result.presence?.diagnosticGlobals?.pipeline) failures.push('EXTENSION_NOT_LOADED');
if (!samples.some((sample) => sample?.video?.present && sample.video.readyState >= 2)) failures.push('PLAYER_NOT_READY');
if (!samples.some((sample) => sample?.video?.present && sample.video.paused === false)) failures.push('AUTOPLAY_BLOCKED');
if (samples.some((sample) => sample?.environment?.consentOrInterstitialVisible === true)) failures.push('CONSENT_OR_INTERSTITIAL');
if (samples.some((sample) => sample?.environment?.visibility !== 'VISIBLE')) failures.push('NOT_CONTINUOUSLY_VISIBLE');
result.harness.failures = failures;
result.harness.passed = failures.length === 0;
const output = args.compact === 'true' ? {
    harness: result.harness,
    final: {
        accounting: result.final?.accounting,
        pipeline: result.final?.pipeline,
        reanchor: result.final?.reanchor,
        sourceSurface: result.final?.sourceSurface,
        video: result.final?.video,
        controlPlane: result.final?.controlPlane,
        coverageHoleEvaluations: result.final?.temporalWake?.coverageHoleEvaluations || []
    },
    observedGaps: result.observedGaps,
    launchStalls: result.launchStalls,
    readAheadTransitions: result.readAheadTransitions,
    coverageRepairTransitions: result.coverageRepairTransitions,
    densityResidence: result.densityResidence,
    launchShape: result.launchShape,
    environmentQualification: result.environmentQualification,
    section71AuthorizationSnapshot: result.section71AuthorizationSnapshot,
    sampleCount: result.sampleCount
} : result;
console.log(JSON.stringify(output, null, 2));
nativeChatClient?.close();
client.close();
process.exit(0);
