'use strict';

const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {runChromium} = require('./d9r-renderer-receipt-browser-verify.cjs');

const [chromium, artifact, mode = 'green'] = process.argv.slice(2);
assert.ok(chromium && artifact && ['green', 'reserve-fail', 'observer-async', 'effect-throw'].includes(mode));
function pinned(name, expected) {
    const bytes = fs.readFileSync(path.join(artifact, 'dist', name + '.js'));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expected);
    return bytes.toString('utf8');
}
const worker = pinned('worker', 'e2cb69c0b700ffba204c4da2ed56136270f0e0c37e1d1fd082345622f75d3156');
let content = pinned('content', '4b58fd2dab51c3004276432d72d7cf9da3529d33c85b4e59f2998cf86e8affec');
const digest = code => createHash('sha256').update(code).digest('hex');
const artifactInput = {content: digest(content), worker: digest(worker)};
function watch(from, to) {
    assert.equal(content.split(from).length, 2, 'Pinned source anchor changed');
    content = content.replace(from, () => to);
}
// Use the same synthetic URL already consumed by the authority. The file
// page keeps its actual location and never navigates to that test value.
watch('.test(window.location.href);', '.test(document.URL);');
watch("const { state: inputState, document, window, performance, overlayCore, schedulerFoundations,",
    "globalThis.capacityFixture.renderer = dependencies.state; const { state: inputState, document, window, performance, overlayCore, schedulerFoundations,");
watch("const result = renderDanmakuImpl(...args);",
    "const result = renderDanmakuImpl(...args); globalThis.capacityFixture.recordResult(result, attempt, inputState);");
watch("if (proof) registry.observeRenderer(proof); } } });",
    "if (proof) { globalThis.capacityFixture.recordReceipt(hooks.renderer.recognizeProof(proof), event, entry, registry, prepared, collector, proof); registry.observeRenderer(proof); } } } });");
watch("const event = registry.itemSource.recognize(value)?.event;",
    "const event = registry.itemSource.recognize(value)?.event; globalThis.capacityFixture.recordEvent(event);");
if (mode === 'reserve-fail') {
    watch('if (!overlayCore.reserveLaneSpan(state.laneStates, anchorIndex, laneSpan, reservation)) {',
        'if (true) {');
}
if (mode === 'observer-async') {
    watch('const returned = observer.onCommit(record.identity, proof);',
        'const returned = (observer.onCommit(record.identity, proof), Promise.resolve());');
}

function createDiagnostics() {
    const limit = 240;
    const logs = [], reasons = new Set();
    let totalDiagnosticEvents = 0, firstFaultCount = 0, firstFault = null, firstFaultAfterLogLimit = false;
    let retirementDenied = false;
    function record(label, actor, stage, result, reason) {
        if (label !== 'LF_D1') return;
        totalDiagnosticEvents++;
        const row = [actor, stage, result, reason];
        if (logs.length < limit) logs.push(row);
        if (typeof stage === 'string' && stage.endsWith('_FIRST_FAULT')) {
            firstFaultCount++;
            firstFault ??= row;
            if (totalDiagnosticEvents > limit) firstFaultAfterLogLimit = true;
        }
        if (['RENDERER_RECEIPT_UNKNOWN', 'PROOF_RECEIVER_ASYNC', 'NATIVE_OR_CLEANUP_UNKNOWN',
            'RETIREMENT_COMPLETED'].includes(reason)) reasons.add(reason);
        if (stage === 'RETIREMENT' && result === 'DENIED_POLICY') retirementDenied = true;
    }
    return {record, logs, snapshot: () => ({firstFaultCount, firstFault, totalDiagnosticEvents,
        logTruncated: totalDiagnosticEvents > limit, firstFaultAfterLogLimit,
        reasons: [...reasons], retirementDenied})};
}

function setup(manifest, mode, createDiagnostics) {
    const diagnostics = createDiagnostics();
    const control = createDiagnostics();
    for (let i = 0; i < 240; i++) control.record('LF_D1', 'CONTENT', 'FIXTURE_NORMAL', 'PASS', 'NONE');
    control.record('LF_D1', 'CONTENT', 'FIXTURE_FIRST_FAULT', 'DENIED_POLICY', 'AFTER_LOG_LIMIT');
    const lateFaultControl = {...control.snapshot(), retained: control.logs.length,
        hiddenFromRetainedLog: !control.logs.some(row => row[1] === 'FIXTURE_FIRST_FAULT')};
    const fixture = globalThis.capacityFixture = {
        diagnostics, lateFaultControl, reads: 0, extracts: 0, responseCount: 0, maximum: 0,
        oldEffects: 0, successorReads: 0, successorData: 0,
        selected: 0, naturalSettlements: 0, successorAnimations: 0, wait: null, mode
    };
    let target = 'AAAAAAAAAAA';
    const url = () => 'https://www.youtube.com/watch?v=' + target;
    // This is a synthetic value in the local document. The browser never navigates to it.
    Object.defineProperty(Document.prototype, 'URL', {configurable: true, get: url});
    for (const [name, value] of Object.entries({readyState: 4, ended: false, seeking: false, paused: false, currentTime: 1})) {
        Object.defineProperty(HTMLMediaElement.prototype, name, {configurable: true, get() { return value; }});
    }
    const source = document.createElement('ytd-watch-flexy');
    const player = source.appendChild(document.createElement('div'));
    player.id = 'movie_player';
    player.className = 'html5-video-player';
    player.style.cssText = 'position:relative;width:1400px;height:900px';
    const video = player.appendChild(document.createElement('video'));
    video.className = 'html5-main-video';
    video.style.cssText = 'display:block;width:100%;height:100%';
    document.body.appendChild(source);
    if (mode === 'effect-throw') {
        const injectedError = Error('Synthetic effect then throw');
        window.addEventListener('error', event => {
            if (event.error !== injectedError) return;
            // This expected timer exception is part of the negative case.
            document.body.dataset.result = 'NOT_STARTED';
            event.preventDefault();
        });
        const animate = Element.prototype.animate;
        Element.prototype.animate = function (...args) {
            const effect = animate.apply(this, args);
            if (this.classList.contains('liveflow-danmaku')) {
                fixture.effectBeforeThrow = effect instanceof Animation;
                effect.finished.catch(() => {});
                throw injectedError;
            }
            return effect;
        };
    }

    const event = () => {
        const listeners = new Set();
        return {
            addListener(fn) { listeners.add(fn); }, removeListener(fn) { listeners.delete(fn); },
            fire(value) { for (const fn of [...listeners]) fn(value); }
        };
    };
    const connected = event();
    const sender = {id: 'a'.repeat(32), tab: {id: 7}, frameId: 0, documentId: 'b'.repeat(32), url: url()};
    const runtime = {
        id: sender.id, getManifest: () => manifest, onConnect: connected,
        connect({name}) {
            const fromContent = event(), fromWorker = event(), toContent = event(), toWorker = event();
            let open = true;
            const disconnect = () => { if (open) { open = false; toContent.fire(); toWorker.fire(); } };
            const deliver = (receiver, packet) => queueMicrotask(() => { if (open) receiver.fire(structuredClone(packet)); });
            const workerSide = {name, sender, onMessage: fromContent, onDisconnect: toWorker, disconnect,
                postMessage: packet => deliver(fromWorker, packet)};
            queueMicrotask(() => connected.fire(workerSide));
            return {onMessage: fromWorker, onDisconnect: toContent, disconnect,
                postMessage: packet => deliver(fromContent, packet)};
        }
    };
    globalThis.chrome = {
        runtime,
        storage: {local: {get(keys, done) { done?.({}); return Promise.resolve({}); }}, onChanged: event()},
        scripting: {
            async executeScript(request) {
                fixture.extracts++;
                if (target === 'BBBBBBBBBBB') {
                    fixture.successorData++;
                    fixture.successorAfterRetirement = diagnostics.snapshot().reasons.includes('RETIREMENT_COMPLETED');
                }
                const result = request.func(...(request.args || []));
                return [{frameId: 0, documentId: sender.documentId, result}];
            }
        }
    };
    window.INNERTUBE_CONTEXT = {client: {hl: 'en', clientName: 'WEB', clientVersion: '2.0'}};
    function setSource(id) {
        target = id;
        source.playerResponse = {videoDetails: {videoId: id, isLive: true, isLiveContent: true}};
        source.data = {
            currentVideoEndpoint: {watchEndpoint: {videoId: id}},
            contents: {twoColumnWatchNextResults: {conversationBar: {liveChatRenderer: {
                isReplay: false,
                continuations: [{reloadContinuationData: {continuation: 'fixture-initial'}}]
            }}}}
        };
    }
    setSource(target);
    fixture.navigate = () => {
        fixture.oldRenderer = fixture.renderer;
        fixture.oldPendingBeforeNavigation = fixture.oldQueue?.snapshot().length;
        window.dispatchEvent(new Event('yt-navigate-start'));
        setSource('BBBBBBBBBBB');
        window.dispatchEvent(new Event('yt-page-data-updated'));
    };
    window.fetch = async (url, init) => {
        if (url !== '/youtubei/v1/live_chat/get_live_chat?prettyPrint=false' ||
            init.method !== 'POST' || init.credentials !== 'omit') throw Error('FIXTURE_UNEXPECTED_FETCH');
        fixture.reads++;
        if (target === 'BBBBBBBBBBB') fixture.successorReads++;
        const count = target === 'BBBBBBBBBBB' ? 1 : fixture.wait ? 0 : 28;
        const actions = Array.from({length: count}, (_, i) => ({
            addChatItemAction: {item: {liveChatTextMessageRenderer: {
                id: 'msg-' + fixture.reads + '-' + i, message: {runs: [{text: 'Hi ' + (i % 10)}]}
            }}}
        }));
        fixture.responseCount += actions.length;
        return new Response(JSON.stringify({continuationContents: {liveChatContinuation: {actions,
            continuations: [{timedContinuationData: {continuation: 'next-' + fixture.reads, timeoutMs: 1000}}]
        }}}));
    };
    for (const key of ['log', 'info', 'warn', 'error']) console[key] = diagnostics.record;
    fixture.recordResult = (result, attempt, renderer) => {
        fixture.maximum = Math.max(fixture.maximum, renderer.activeDanmaku.size);
        fixture.selected++;
        const animation = attempt.record && renderer.activeDanmaku.get(attempt.record.identity.token)?.animation;
        if (result.status === 'rendered' && animation instanceof Animation) {
            if (renderer === fixture.oldRenderer) fixture.oldEffects++;
            else if (target === 'BBBBBBBBBBB') {
                fixture.successorAnimations++;
                const node = animation.effect.target;
                const initialTransform = getComputedStyle(node).transform;
                setTimeout(() => {
                    if (node.isConnected && getComputedStyle(node).transform !== initialTransform)
                        fixture.successorMoving = true;
                }, 90);
            }
            animation.finished.then(
                () => { fixture.naturalSettlements++; },
                () => {} // The runtime owns cancellation and settlement accounting.
            );
        }
        if (!fixture.wait && Number.isFinite(result.resumeAtMs)) fixture.wait = {record: Boolean(attempt.record), status: result.status,
            owned: [...renderer.activeDanmaku.values()].filter(row =>
                row.productAttempt?.nativeReturned && row.node.isConnected && row.animation instanceof Animation).length,
            lanes: renderer.laneStates.filter(Boolean).length,
            nativeEffects: player.getAnimations({subtree: true}).length};
    };
    let waitedItem, waitedAttempt;
    fixture.recordEvent = event => {
        if (waitedItem && event?.item === waitedItem && event.attempt === waitedAttempt &&
            event.type === 'LAUNCH_REJECTED') fixture.wait.rejected = true;
    };
    fixture.recordReceipt = (receipt, event, entry, registry, prepared, collector, proof) => {
        if (mode === 'reserve-fail' && !fixture.resultFault && receipt?.created) {
            fixture.resultFault = {state: receipt.state, status: receipt.status, native: prepared.status().native};
        }
        if (!fixture.wait || !receipt || !event) return;
        if (waitedAttempt) {
            if (event.item === waitedItem && event.attempt !== waitedAttempt && receipt.status === 'rendered') {
                fixture.wait.reselected = (fixture.wait.reselected || 0) + 1;
                fixture.wait.reselectedNative = prepared.status().started;
                const credit = registry.pendingRuntime.queue.successfulLaunchSequence();
                queueMicrotask(() => {
                    fixture.wait.reselectedCreditDelta = registry.pendingRuntime.queue.successfulLaunchSequence() - credit;
                    fixture.wait.reselectedItemPresent = registry.pendingRuntime.queue.snapshot().includes(waitedItem);
                });
            }
            return;
        }
        if (receipt.status !== fixture.wait.status) return;
        waitedItem = event.item;
        waitedAttempt = event.attempt;
        fixture.oldQueue = registry.pendingRuntime.queue;
        const credit = registry.pendingRuntime.queue.successfulLaunchSequence();
        Object.assign(fixture.wait, {
            receipt: receipt.state, kind: receipt.kind, created: receipt.created, exactAttempt: receipt.identity.attempt === event.attempt,
            exactItem: event.item.payload === entry, productLease: Boolean(entry.productLease),
            beforeCredit: credit, prepared: prepared.status(),
            beforeItemPresent: registry.pendingRuntime.queue.snapshot().includes(event.item)
        });
        queueMicrotask(() => Object.assign(fixture.wait, {
            afterCredit: registry.pendingRuntime.queue.successfulLaunchSequence(),
            afterItemPresent: registry.pendingRuntime.queue.snapshot().includes(event.item),
            afterNativeEffects: player.getAnimations({subtree: true}).length,
            collectorConsumed: collector.wasConsumed(proof)
        }));
    };
}

async function scenario() {
    const f = globalThis.capacityFixture;
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    if (f.mode === 'green') {
        const limit = performance.now() + 11000;
        while (!f.wait && performance.now() < limit) await sleep(50);
        if (f.wait?.status === 'defer') {
            const recoveryLimit = performance.now() + 7500;
            while ((!f.wait.reselected || f.naturalSettlements < 2) && performance.now() < recoveryLimit) await sleep(50);
        }
        if (f.wait) {
            f.navigate();
            await sleep(2200);
        }
    } else {
        const faultLimit = performance.now() + 4000;
        while (!f.diagnostics.snapshot().firstFaultCount && performance.now() < faultLimit) await sleep(50);
        f.navigate();
        await sleep(1300);
    }
    document.body.dataset.summary = JSON.stringify({
        extracts: f.extracts, reads: f.reads, responseCount: f.responseCount, selected: f.selected,
        maximum: f.maximum, wait: f.wait, naturalSettlements: f.naturalSettlements,
        successorAnimations: f.successorAnimations, successorMoving: f.successorMoving === true,
        successorData: f.successorData, successorReads: f.successorReads, oldEffects: f.oldEffects,
        successorAfterRetirement: f.successorAfterRetirement,
        oldActive: f.oldRenderer?.activeDanmaku.size, oldPending: f.oldQueue?.snapshot().length,
        oldPendingBeforeNavigation: f.oldPendingBeforeNavigation,
        logs: f.diagnostics.logs, diagnostic: f.diagnostics.snapshot(), lateFaultControl: f.lateFaultControl,
        resultFault: f.resultFault, effectBeforeThrow: f.effectBeforeThrow
    });
    document.body.dataset.result = 'PASS';
}

function assertFirstFaultFree(diagnostic) {
    assert.equal(diagnostic.firstFaultCount, 0, 'FIRST_FAULT on normal path');
    assert.equal(diagnostic.firstFault, null);
}

function verify(result) {
    const {wait, diagnostic, lateFaultControl: control} = result;
    const saw = reason => diagnostic.reasons.includes(reason);
    assert.equal(control.firstFaultCount, 1);
    assert.equal(control.firstFault[3], 'AFTER_LOG_LIMIT');
    assert.equal(control.totalDiagnosticEvents, 241);
    assert.equal(control.retained, 240);
    assert.ok(control.logTruncated && control.firstFaultAfterLogLimit && control.hiddenFromRetainedLog);
    assert.throws(() => assertFirstFaultFree(control), /FIRST_FAULT on normal path/);
    if (mode !== 'green') {
        assert.equal(result.extracts, 1);
        assert.equal(result.successorAnimations, 0);
        assert.ok(diagnostic.retirementDenied && diagnostic.firstFaultCount > 0);
        assert.equal(result.successorData, 0);
        assert.equal(result.successorReads, 0);
        if (mode === 'reserve-fail') {
            assert.deepEqual(result.resultFault, {state: 'UNKNOWN', status: 'drop', native: 'NOT_ATTEMPTED'});
            assert.ok(saw('RENDERER_RECEIPT_UNKNOWN'));
        }
        if (mode === 'observer-async') assert.ok(saw('PROOF_RECEIVER_ASYNC'));
        if (mode === 'effect-throw') {
            assert.equal(result.effectBeforeThrow, true);
            assert.ok(saw('NATIVE_OR_CLEANUP_UNKNOWN'));
        }
        return result;
    }
    assert.equal(result.maximum, 40);
    assert.ok(wait?.owned === 40 && wait.lanes > 0 && wait.nativeEffects === 40);
    assert.equal(wait.kind, 'RENDER_RESULT');
    assert.ok(wait.exactAttempt && wait.exactItem && wait.productLease && wait.rejected);
    assert.equal(wait.created, false);
    assert.equal(wait.record, false);
    assert.equal(wait.prepared.native, 'NOT_ATTEMPTED');
    assert.equal(wait.prepared.started, false);
    assert.equal(wait.prepared.queueConfirmed, false);
    assert.equal(wait.afterNativeEffects, wait.nativeEffects);
    assert.ok(wait.beforeItemPresent && wait.afterItemPresent);
    assert.equal(wait.afterCredit, wait.beforeCredit);
    assert.equal(wait.status, 'defer');
    assert.equal(wait.receipt, 'FINAL_DELIVERED');
    assert.equal(wait.collectorConsumed, true);
    assert.equal(wait.reselected, 1);
    assert.equal(wait.reselectedNative, true);
    assert.equal(wait.reselectedCreditDelta, 1);
    assert.equal(wait.reselectedItemPresent, false);
    assert.ok(result.naturalSettlements >= 2);
    assert.ok(saw('RETIREMENT_COMPLETED'));
    assert.equal(result.extracts, 2);
    assert.equal(result.successorData, 1);
    assert.equal(result.successorAfterRetirement, true);
    assert.ok(result.successorReads > 0 && result.successorAnimations > 0 && result.successorMoving);
    assert.equal(result.oldEffects, 0);
    assert.equal(result.oldActive, 0);
    assert.ok(result.oldPendingBeforeNavigation > 0);
    assert.equal(result.oldPending, 0);
    assertFirstFaultFree(diagnostic);
    return result;
}

runChromium({chromium, source: worker + '\n' + content, scenario,
    before: '(' + setup + ')(' + JSON.stringify(JSON.parse(fs.readFileSync(path.join(artifact, 'manifest.json')))) +
        ',' + JSON.stringify(mode) + ',' + createDiagnostics + ')',
    realTime: true}).then(result => {
    console.log(JSON.stringify({...result, artifactInput, instrumentedContent: digest(content), logs: result.logs.filter(row =>
        /^(COLLECTOR_|REGISTRY_|RETIREMENT|GENERATION|ANIMATION)/.test(row[1]))}));
    verify(result);
}).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
