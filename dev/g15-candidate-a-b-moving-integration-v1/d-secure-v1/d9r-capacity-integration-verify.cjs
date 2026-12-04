'use strict';

const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {runChromium} = require('./d9r-renderer-receipt-browser-verify.cjs');

const targetModes = ['target-late', 'target-first', 'target-third', 'target-b1', 'target-b1-top',
    'target-b1-no-opportunity', 'target-b1-failed'];
const b1rModes = ['target-b1r', 'target-b1r-top', 'target-b1r-no-opportunity', 'target-b1r-failed'];
const archiveModes=['target-d10-replay','target-d10-retire','target-d10-b0-rate','target-d10-b1-alignment','target-d10-b1-cd1','target-d10-b1-cd2','target-d10-b1-cd3-ab','target-d10-b1-cd3-ab-r','target-d10-b1-cd3-p','target-d10-b1-cd3-p2','target-d10-c','target-d10-r2-integrated','target-d10-r3-integrated'];
function pinned(artifact, name, expected) {
    const bytes = fs.readFileSync(path.join(artifact, 'dist', name + '.js'));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expected);
    return bytes.toString('utf8');
}
const digest = code => createHash('sha256').update(code).digest('hex');
async function verifyChromium({chromium, artifact, mode = 'green', built, profile = 'capacity-wait'}) {
assert.ok(chromium && (artifact || built) && ['green', 'reserve-fail', 'observer-async', 'effect-throw', ...archiveModes,...targetModes, ...b1rModes].includes(mode));
assert.ok(!archiveModes.includes(mode)||built&&!artifact, 'Archive qualification requires in-memory bundles');
assert.ok(profile === 'capacity-wait' || profile === 'b1' || profile === 'b1r');
const b1rMode = b1rModes.includes(mode);
assert.ok(!b1rMode || (profile === 'b1r' ? artifact && !built : profile === 'capacity-wait' && built && !artifact),
    'B1-R disk input requires its pinned profile');
const approved = profile === 'b1r' ? require('./d9r-plus-artifact.cjs').b1rProfile :
    profile === 'b1' ? require('./d9r-plus-artifact.cjs').b1Profile : null;
if (approved) assert.ok(artifact && !built && (profile === 'b1r' ? b1rMode : targetModes.includes(mode)),
    'Pinned profile requires a matching mode and disk artifact');
assert.ok(!mode.startsWith('target-b1') || built || approved, 'B1 requires B1 bundles');
const worker = built?.worker ?? pinned(artifact, 'worker', approved?.worker.sha256 ?? 'e2cb69c0b700ffba204c4da2ed56136270f0e0c37e1d1fd082345622f75d3156');
let content = built?.content ?? pinned(artifact, 'content', approved?.content.sha256 ?? '4b58fd2dab51c3004276432d72d7cf9da3529d33c85b4e59f2998cf86e8affec');
const artifactInput = {content: digest(content), worker: digest(worker)};
if(['target-d10-r2-integrated','target-d10-r3-integrated'].includes(mode)){
    const profiles=require('./d9r-plus-artifact.cjs');
    const pinned=mode==='target-d10-r3-integrated'?profiles.d10r3Profile:profiles.d10r2Profile;
    assert.deepEqual(artifactInput,{content:pinned.content.sha256,worker:pinned.worker.sha256});
    assert.equal(built.manifest.name,pinned.name);
}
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
if (mode === 'target-d10-r3-integrated') {
    watch('if (handle && contentHandoff.registerBatch(handle)) contentHandoff.processRegisteredBatch(handle, productLease);\n            else contentHandoff.processLegacySuccess(messages, pendingOwner, scope, productLease);',
        'if (handle && contentHandoff.registerBatch(handle)) { globalThis.capacityFixture.recordR3Batch(messages); contentHandoff.processRegisteredBatch(handle, productLease); }\n            else { globalThis.capacityFixture.r3Legacy++; contentHandoff.processLegacySuccess(messages, pendingOwner, scope, productLease); }');
    watch('    function observe(event) {\n        if (event.type', '    function observe(event) {\n        if (event.type === "PENDING_OWNER_REMOVED") globalThis.capacityFixture.r3Removals++;\n        if (event.type');
}
if (mode === 'reserve-fail') {
    watch('if (!overlayCore.reserveLaneSpan(state.laneStates, anchorIndex, laneSpan, reservation)) {',
        'if (true) {');
}
if (mode === 'observer-async') {
    watch('const returned = observer.onCommit(record.identity, proof);',
        'const returned = (observer.onCommit(record.identity, proof), Promise.resolve());');
}
const manifest = built?.manifest ?? JSON.parse(fs.readFileSync(path.join(artifact, 'manifest.json')));
if (approved) assert.equal(manifest.name, approved.name);
const result = await runChromium({chromium, source: worker + '\n' + content, scenario,
    before: '(' + setup + ')(' + JSON.stringify(manifest) + ',' + JSON.stringify(mode) + ',' + createDiagnostics + ')',
    realTime: true});
console.log(JSON.stringify({...result, artifactInput, instrumentedContent: digest(content), logs: result.logs?.filter(row =>
    /^(COLLECTOR_|REGISTRY_|RETIREMENT|GENERATION|ANIMATION)/.test(row[1]))}));
verify(result, mode);
return {...result, artifactInput, instrumentedContent: digest(content)};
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
    const targetCase = mode.startsWith('target-');
    const modeTransition = mode === 'target-d10-c';
    const integratedR2 = mode === 'target-d10-r2-integrated';
    const integratedR3 = mode === 'target-d10-r3-integrated';
    const rateCase = mode === 'target-d10-b0-rate';
    const alignmentCase = mode === 'target-d10-b1-alignment';
    const seekContinuity = mode === 'target-d10-b1-cd3-p';
    const excludedPause = mode === 'target-d10-b1-cd3-p2';
    const independentReadback = seekContinuity || mode === 'target-d10-b1-cd3-ab-r';
    const readbackCase = independentReadback || mode === 'target-d10-b1-cd3-ab';
    const drainCase = readbackCase || mode === 'target-d10-b1-cd2';
    const pauseCase = drainCase || excludedPause || mode === 'target-d10-b1-cd1';
    let archive = integratedR3 || pauseCase || alignmentCase || mode === 'target-d10-replay' || mode === 'target-d10-retire' || rateCase;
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
    const url = () => target === null ? 'https://www.youtube.com/' : 'https://www.youtube.com/watch?v=' + target;
    let mediaReady = 4, lagResultSentAt;
    let mediaEnded = false;
    let mediaPosition = alignmentCase ? 30 : 1, mediaRate = 1, mediaPaused = false, mediaSeeking = false;
    const successorOperations = [];
    // This is a synthetic value in the local document. The browser never navigates to it.
    Object.defineProperty(Document.prototype, 'URL', {configurable: true, get: url});
    for (const [name, value] of Object.entries({readyState: 4, ended: false, seeking: false, paused: false, currentTime: 1})) {
        Object.defineProperty(HTMLMediaElement.prototype, name, {configurable: true, get() {
            if ((alignmentCase || rateCase || seekContinuity || integratedR2 || integratedR3) && name === 'currentTime') return mediaPosition;
            if((seekContinuity||integratedR2||integratedR3)&&name==='seeking')return mediaSeeking;
            if(modeTransition&&name==='ended')return mediaEnded;
            if ((pauseCase||integratedR3) && name === 'paused') return mediaPaused;
            return name === 'readyState' ? mediaReady : value;
        }});
    }
    if (archive||modeTransition||integratedR2) Object.defineProperty(HTMLMediaElement.prototype,'duration',{configurable:true,get(){return 600;}});
    const source = document.createElement('ytd-watch-flexy');
    const player = source.appendChild(document.createElement('div'));
    player.id = 'movie_player';
    player.className = 'html5-video-player';
    player.style.cssText = 'position:relative;width:1400px;height:900px';
    const video = player.appendChild(document.createElement('video'));
    video.className = 'html5-main-video';
    video.style.cssText = 'display:block;width:100%;height:100%';
    document.body.appendChild(source);
    if (rateCase) {
        Object.defineProperty(HTMLMediaElement.prototype, 'playbackRate', {configurable: true, get: () => mediaRate});
        fixture.setRate = rate => {
            mediaRate = rate;
            video.dispatchEvent(new Event('ratechange', {bubbles: true}));
        };
        fixture.advanceMedia = position => {
            mediaPosition = position;
            video.dispatchEvent(new Event('timeupdate', {bubbles: true}));
        };
        fixture.rateAnimations = [];
    }
    if (alignmentCase) fixture.alignmentReads = [];
    if(integratedR3){
        fixture.r3Expected='A:0';
        fixture.r3SeekOffsets=[];
        fixture.r3Admissions=[];
        fixture.r3Begins=[];
        fixture.r3Registered=fixture.r3Legacy=fixture.r3Removals=fixture.r3StaleAnimations=fixture.r3StaleBatches=fixture.r3Public=0;
        fixture.recordR3Batch=messages=>{
            fixture.r3Registered++;
            if(messages.some(message=>!message.message?.startsWith('R3:'+fixture.r3Expected+':')))fixture.r3StaleBatches++;
        };
        const postMessage=window.postMessage;
        window.postMessage=function(message,...args){
            if(message?.source==='liveflow-content-script'||message?.source==='liveflow-page-state')fixture.r3Public++;
            return Reflect.apply(postMessage,this,[message,...args]);
        };
        fixture.r3Advance=()=>video.dispatchEvent(new Event('timeupdate',{bubbles:true}));
    }
    if (pauseCase||integratedR3) {
        fixture.pauseOperations = [];
        fixture.pauseAnimations = [];
        if(excludedPause)fixture.reanchors=0;
        fixture.setPaused = value => {
            mediaPaused = value;
            video.dispatchEvent(new Event(value?'pause':'playing',{bubbles:true}));
        };
    }
    if(seekContinuity||integratedR2||integratedR3){
        fixture.reanchors=0;
        fixture.beginSeek=(position=10)=>{
            if(integratedR3)fixture.r3Expected='B:'+position;
            mediaSeeking=true;
            mediaPaused=false;
            video.dispatchEvent(new Event('seeking',{bubbles:true}));
        };
        fixture.finishSeek=(position=10)=>{
            mediaPosition=position;
            mediaSeeking=false;
            video.dispatchEvent(new Event('seeked',{bubbles:true}));
        };
    }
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
            if(pauseCase)fixture.readWake=()=>deliver(fromWorker,{kind:'D_BUDGET_WAKE',budget:'READ'});
            const workerSide = {name, sender, onMessage: fromContent, onDisconnect: toWorker, disconnect,
                postMessage(packet) {
                    if(excludedPause&&packet.kind==='D_ACCOUNT_RESULT'){
                        if(packet.requestId===fixture.withholdBegin){
                            fixture.beginHeld=packet.status==='COMMITTED';
                            fixture.releaseBegin=()=>deliver(fromWorker,packet);
                            return;
                        }
                        if(packet.requestId===fixture.closeRequest)
                            fixture.closeCommitted=packet.status==='COMMITTED';
                    }
                    if(independentReadback&&!fixture.restoreReadBudgetWake&&
                        packet.kind==='D_BUDGET_WAKE'&&packet.budget==='READ')return;
                    if(readbackCase&&packet.kind==='D_ACCOUNT_RESULT'){
                        if(packet.requestId===fixture.withholdSettle){
                            fixture.droppedSettle=packet.status==='COMMITTED';
                            return;
                        }
                        if(packet.status?.kind==='TERMINAL_SETTLED')fixture.receiptDelay=packet.status.delay;
                    }
                    if(pauseCase&&packet.kind==='D_ACCOUNT_RESULT'&&packet.status==='NO_DEBIT')fixture.noDebit=true;
                    if (targetCase && successorOperations.length && packet.kind === 'D_RESULT' &&
                        packet.operationId === successorOperations[0] && packet.disposition === 'PREDECESSOR_TARGET_LAG') {
                        fixture.lagDisposition = true;
                        lagResultSentAt = performance.now();
                        fixture.initialPayloadDiscarded = packet.result === null;
                    }
                    if (targetCase && successorOperations.length && packet.kind === 'D_RESULT' &&
                        packet.operationId === successorOperations[0] && packet.result?.status === 'OK') {
                        fixture.successorComparison = {
                            requestedEqualsExtracted: fixture.requestedTarget === packet.result.targetId,
                            requestedEqualsCurrent: fixture.requestedTarget === target,
                            extractedEqualsCurrent: packet.result.targetId === target,
                            extractedEqualsPredecessor: packet.result.targetId === fixture.oldTarget,
                            routeMatched: ['tabId', 'frameId', 'documentId'].every(key => packet.route[key] ===
                                (key === 'tabId' ? sender.tab.id : sender[key])),
                            referencesUnchanged: fixture.oldWatch === source &&
                                fixture.oldPlayer === player && fixture.oldVideo === video,
                            mediaReady: mediaReady >= 2,
                            sourceUpdatedAtExtraction: fixture.sourceUpdatedAtExtraction
                        };
                    }
                    deliver(fromWorker, packet);
                }};
            queueMicrotask(() => connected.fire(workerSide));
            return {onMessage: fromWorker, onDisconnect: toContent, disconnect,
                postMessage(packet) {
                    if(modeTransition&&packet.kind==='D_DATA'){
                        if(packet.transitionFrom===undefined)fixture.initialData??=packet;
                        else {
                            fixture.transitionIds.add(packet.operationId);
                            fixture.sameTarget=packet.targetId===fixture.initialData?.targetId&&
                                packet.transitionFrom===fixture.initialData?.operationId;
                        }
                    }
                    if((modeTransition||integratedR2||integratedR3)&&packet.kind==='D_SOURCE_ADMITTED')fixture.admitted.push(packet.mode);
                    if(integratedR3&&packet.kind==='D_SOURCE_ADMITTED')fixture.r3Admissions.push(packet.generation);
                    if(integratedR3&&packet.kind==='D_ACCOUNT'&&packet.action==='BEGIN')
                        fixture.r3Begins.push({generation:packet.generation,operation:packet.operation,current:fixture.r3Admissions.at(-1)});
                    if(excludedPause&&packet.kind==='D_ACCOUNT'){
                        if(packet.action==='BEGIN'&&packet.operation.endsWith(':READ:2'))
                            fixture.withholdBegin=packet.requestId;
                        if(packet.action==='EXCLUDED_FETCH')fixture.closeRequest=packet.requestId;
                    }
                    if(readbackCase&&fixture.reads===2&&packet.kind==='D_ACCOUNT'&&packet.action==='SETTLE')
                        fixture.withholdSettle=packet.requestId;
                    if(pauseCase&&packet.kind==='D_ACCOUNT')fixture.pauseOperations.push({action:packet.action,operation:packet.operation});
                    if (targetCase && target === 'BBBBBBBBBBB') {
                        if (packet.kind === 'D_DATA') {
                            fixture.successorRequests = (fixture.successorRequests ?? 0) + 1;
                            if (!successorOperations.includes(packet.operationId)) successorOperations.push(packet.operationId);
                            fixture.successorOperations = successorOperations.length;
                            fixture.requestedTarget ??= packet.targetId;
                        }
                        if (packet.kind === 'D_SOURCE_ADMITTED') fixture.successorAdmissions = (fixture.successorAdmissions ?? 0) + 1;
                    }
                    deliver(fromContent, packet);
                }};
        }
    };
    globalThis.chrome = {
        runtime,
        storage: {local: {get(keys, done) { done?.({}); return Promise.resolve({}); }}, onChanged: event()},
        scripting: {
            async executeScript(request) {
                fixture.extracts++;
                if(modeTransition&&fixture.extracts===2)
                    fixture.successorAfterRetirement=diagnostics.snapshot().reasons.includes('RETIREMENT_COMPLETED');
                if (target === 'BBBBBBBBBBB') {
                    fixture.successorData++;
                    if ((mode.startsWith('target-b1r')||integratedR3) && fixture.successorData === 2)
                        fixture.recoveryDelayVerified = performance.now() - lagResultSentAt >= 2000;
                    fixture.successorAfterRetirement = diagnostics.snapshot().reasons.includes('RETIREMENT_COMPLETED');
                    fixture.sourceUpdatedAtExtraction = fixture.mainTarget === target;
                }
                const result = request.func(...(request.args || []));
                return [{frameId: 0, documentId: sender.documentId, result}];
            }
        }
    };
    window.INNERTUBE_CONTEXT = {client: {hl: 'en', clientName: 'WEB', clientVersion: '2.0'}};
    function hydrateSource(id) {
        fixture.mainTarget = id;
        source.playerResponse = {videoDetails: {videoId: id, isLive: true, isLiveContent: true}};
        if (targetCase) source.__data = {playerData: {...source.playerResponse, microformat: {
            playerMicroformatRenderer: {liveBroadcastDetails: {isLiveNow: true}}
        }}};
        source.data = {
            currentVideoEndpoint: {watchEndpoint: {videoId: id}},
            contents: {twoColumnWatchNextResults: {conversationBar: {liveChatRenderer: {
                ...(archive ? {isReplay:true} : targetCase&&!modeTransition ? {} : {isReplay:false}),
                continuations: [{reloadContinuationData: {continuation: 'fixture-initial'}}]
            }}}}
        };
    }
    hydrateSource(target);
    if(modeTransition||integratedR2||integratedR3){
        fixture.transitionIds=new Set();
        fixture.admitted=[];
        fixture.modeAnimations=[];
        fixture.readModes=[];
        fixture.ended=()=>{mediaEnded=true;video.dispatchEvent(new Event('ended',{bubbles:true}));};
        fixture.cue=()=>window.dispatchEvent(new Event('yt-page-data-updated'));
        fixture.activateReplay=()=>{
            archive=true;hydrateSource(target);mediaEnded=false;
            video.dispatchEvent(new Event('canplay',{bubbles:true}));
        };
    }
    fixture.navigate = async () => {
        fixture.oldRenderer = fixture.renderer;
        fixture.oldPendingBeforeNavigation = fixture.oldQueue?.snapshot().length;
        fixture.oldTarget = target;
        fixture.oldWatch = source; fixture.oldPlayer = player; fixture.oldVideo = video;
        window.dispatchEvent(new Event('yt-navigate-start'));
        if (mode === 'target-b1-top' || mode === 'target-b1r-top') {
            target = null;
            window.dispatchEvent(new Event('yt-page-data-updated'));
            await new Promise(resolve => setTimeout(resolve, 80));
            fixture.topNoData = fixture.successorData === 0;
        }
        target = 'BBBBBBBBBBB';
        if(integratedR2)archive=true;
        if (!integratedR3 && mode !== 'target-late' && !mode.startsWith('target-b1'))
            hydrateSource(mode === 'target-third' ? 'CCCCCCCCCCC' : target);
        if (mode === 'target-first') mediaReady = 1;
        window.dispatchEvent(new Event('yt-page-data-updated'));
    };
    fixture.hydrateAndWake = () => {
        hydrateSource(target);
        fixture.wake(mode.startsWith('target-b1'));
    };
    fixture.hydrateSilently = () => hydrateSource(target);
    fixture.wake = (single = false) => {
        mediaReady = 4;
        if (single) {
            fixture.singleOpportunities = (fixture.singleOpportunities ?? 0) + 1;
            window.dispatchEvent(new Event('yt-page-data-updated'));
            return;
        }
        for (const type of ['yt-page-data-updated', 'yt-navigate-finish', 'canplay'])
            window.dispatchEvent(new Event(type));
    };
    fixture.readDurable = async (index = 0) => {
        const db = await new Promise((resolve, reject) => {
            const open = indexedDB.open('liveflow-d-secure-v1-accounting');
            open.onupgradeneeded = () => open.transaction.abort();
            open.onerror = () => reject(Error('Expected existing accounting DB'));
            open.onsuccess = () => resolve(open.result);
        });
        try {
            const rows = await new Promise((resolve, reject) => {
                const request = db.transaction('operations', 'readonly').objectStore('operations').getAll();
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(Error('Accounting read failed'));
            });
            const operation = successorOperations[index];
            const data = rows.find(row => row.kind === 'DATA' && row.generation === operation);
            return {state: data?.state, result: data?.result, followed: data?.followed,
                retainedTarget: data ? Object.hasOwn(data, 'targetId') : null,
                readRows: rows.filter(row => row.kind === 'READ' && row.generation === operation).length};
        } finally { db.close(); }
    };
    window.fetch = async (url, init) => {
        const endpoint = archive ? '/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false' :
            '/youtubei/v1/live_chat/get_live_chat?prettyPrint=false';
        if (url !== endpoint ||
            init.method !== 'POST' || init.credentials !== 'omit') throw Error('FIXTURE_UNEXPECTED_FETCH');
        fixture.reads++;
        if(modeTransition||integratedR2||integratedR3)fixture.readModes.push(archive?'REPLAY':'LIVE');
        let reanchor=false;
        if(seekContinuity||excludedPause||integratedR2){
            const body=JSON.parse(init.body);
            reanchor=Object.hasOwn(body,'currentPlayerState');
            if(reanchor){
                fixture.reanchors++;
                fixture.exactHeldSeek=excludedPause
                    ?body.continuation==='existing-seek'&&body.currentPlayerState.playerOffsetMs===1000
                    :body.continuation===(integratedR2?'integrated-seek':'paused-seek')&&body.currentPlayerState.playerOffsetMs===10000;
                fixture.firstReanchorAt=fixture.reads;
            }
        }
        if(drainCase&&fixture.reads===2){
            await new Promise((resolve,reject)=>{
                fixture.completeDispatched=resolve;
                if(init.signal.aborted)reject(Error('ABORTED'));
                else init.signal.addEventListener('abort',()=>reject(Error('ABORTED')),{once:true});
            });
        }
        if (target === 'BBBBBBBBBBB') fixture.successorReads++;
        if(integratedR3){
            const body=JSON.parse(init.body);
            const isSeek=Object.hasOwn(body,'currentPlayerState');
            if(isSeek){
                const offset=body.currentPlayerState.playerOffsetMs;
                fixture.r3SeekOffsets.push(offset);
                if(offset!==mediaPosition*1000) throw Error('R3 unexpected Seek offset');
            }
            const timeline=(target==='BBBBBBBBBBB'?'B':'A')+':'+(mediaPosition===1?0:mediaPosition);
            const admissionRead=target==='BBBBBBBBBBB'?fixture.successorReads===1:fixture.reads===1;
            const sequential=!isSeek&&!admissionRead&&timeline==='B:5'&&fixture.r3AllowSequential&&!fixture.r3Sequential;
            if(sequential)fixture.r3Sequential=true;
            const count=admissionRead?(timeline==='B:0'?24:1):isSeek||sequential?1:0;
            const item=(index,offset)=>({replayChatItemAction:{videoOffsetTimeMsec:String(offset),actions:[
                {addChatItemAction:{item:{liveChatTextMessageRenderer:{
                    id:'r3-'+fixture.reads+'-'+index,
                    message:{runs:[{text:'R3:'+timeline+':'+(sequential?'SEQ':'CURRENT')}]}
                }}}}
            ]}});
            const actions=Array.from({length:count},(_,i)=>item(i,mediaPosition*1000));
            if(count&&!sequential)actions.push(item(count,mediaPosition*1000+3000));
            const continuations=[{liveChatReplayContinuationData:{
                continuation:'r3-next-'+fixture.reads,timeUntilLastMessageMsec:1000
            }}];
            if(count)continuations.push({playerSeekContinuationData:{continuation:'r3-seek-'+fixture.reads}});
            return new Response(JSON.stringify({continuationContents:{liveChatContinuation:{actions,continuations}}}));
        }
        const count = modeTransition||integratedR2||target === 'BBBBBBBBBBB' ? 1 : targetCase ? (reanchor || fixture.reads === 1 || pauseCase && fixture.reads === 2 ? 1 : 0) : fixture.wait ? 0 : 28;
        const actions = Array.from({length: count}, (_, i) => ({
            addChatItemAction: {item: {liveChatTextMessageRenderer: {
                id: 'msg-' + fixture.reads + '-' + i, message: {runs: [{text: 'Hi ' + (i % 10)}]}
            }}}
        }));
        fixture.responseCount += actions.length;
        if (alignmentCase) {
            const reanchor=Object.hasOwn(JSON.parse(init.body),'currentPlayerState');
            fixture.alignmentReads.push(reanchor?'REANCHOR':'ORDINARY');
            if(reanchor)fixture.staleStarts=fixture.selected;
            const bootstrap=fixture.reads===1;
            const continuations=[{liveChatReplayContinuationData:{
                continuation:'fixture-next-'+fixture.reads,timeUntilLastMessageMsec:1000
            }}];
            if(bootstrap)continuations.push({playerSeekContinuationData:{continuation:'fixture-seek'}});
            return new Response(JSON.stringify({continuationContents:{liveChatContinuation:{
                actions:bootstrap||reanchor?[{replayChatItemAction:{
                    videoOffsetTimeMsec:bootstrap?'0':'30000',
                    actions:[{addChatItemAction:{item:{liveChatTextMessageRenderer:{
                        id:'fixture-'+fixture.reads,message:{runs:[{text:'fixture'}]}
                    }}}}]
                }}]:[],
                continuations
            }}}));
        }
        if (archive) {
            const replayActions=actions.map(action=>({replayChatItemAction:{videoOffsetTimeMsec:reanchor&&!excludedPause?'10000':'1000',actions:[action]}}));
            if (actions.length&&!pauseCase&&!integratedR2&&(mode!=='target-d10-retire'||target==='BBBBBBBBBBB')) replayActions.push({replayChatItemAction:{videoOffsetTimeMsec:rateCase ? '3000' : '20000',actions:[
                {addChatItemAction:{item:{liveChatTextMessageRenderer:{
                    id:'fixture-future-'+fixture.reads,message:{runs:[{text:'future fixture'}]}
                }}}}
            ]}});
            return new Response(JSON.stringify({continuationContents:{liveChatContinuation:{
                actions:replayActions,
                continuations:[{liveChatReplayContinuationData:{continuation:'next-'+fixture.reads,timeUntilLastMessageMsec:seekContinuity||excludedPause?1000:pauseCase?5000:9500}},
                    ...(seekContinuity&&fixture.reads===2?[{playerSeekContinuationData:{continuation:'paused-seek'}}]:[]),
                    ...(integratedR2&&!reanchor&&fixture.successorReads===1?[{playerSeekContinuationData:{continuation:'integrated-seek'}}]:[]),
                    ...(excludedPause&&fixture.reads===1?[{playerSeekContinuationData:{continuation:'existing-seek'}}]:[])]
            }}}));
        }
        const response=new Response(JSON.stringify({continuationContents: {liveChatContinuation: {actions,
            continuations: [{timedContinuationData: {continuation: 'next-' + fixture.reads, timeoutMs: 1000}}]
        }}}));
        if(integratedR2&&fixture.reads===2){
            await new Promise((resolve,reject)=>{
                fixture.completeDispatched=resolve;
                if(init.signal.aborted)reject(Error('ABORTED'));
                else init.signal.addEventListener('abort',()=>reject(Error('ABORTED')),{once:true});
            });
        }
        return response;
    };
    for (const key of ['log', 'info', 'warn', 'error']) console[key] = diagnostics.record;
    fixture.recordResult = (result, attempt, renderer) => {
        fixture.maximum = Math.max(fixture.maximum, renderer.activeDanmaku.size);
        fixture.selected++;
        const animation = attempt.record && renderer.activeDanmaku.get(attempt.record.identity.token)?.animation;
        if (result.status === 'rendered' && animation instanceof Animation) {
            if(integratedR3){
                const text=animation.effect.target.textContent;
                const match=text.match(/R3:([AB]:\d+):(SEQ|CURRENT)/);
                const timeline=match?.[1];
                if(timeline!==fixture.r3Expected)fixture.r3StaleAnimations++;
                fixture.modeAnimations.push({animation,renderer,timeline,sequential:match?.[2]==='SEQ'});
            } else if(modeTransition||integratedR2)fixture.modeAnimations.push({animation,renderer});
            if (rateCase) fixture.rateAnimations.push(animation);
            if (pauseCase) fixture.pauseAnimations.push(animation);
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
            if (targetCase && target !== 'BBBBBBBBBBB') fixture.predecessorAnimation = animation;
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
        if(integratedR3)fixture.r3Queue=registry.pendingRuntime.queue;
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
    if (f.mode.startsWith('target-')) {
        const until = async (predicate, timeout, message) => {
            const limit = performance.now() + timeout;
            while (!predicate()) {
                if (performance.now() >= limit) throw Error(message);
                await sleep(40);
            }
        };
        async function progressing({animation}){
                const node=animation.effect.target;
                const before=animation.currentTime,transform=getComputedStyle(node).transform;
                await until(()=>node.isConnected&&animation.currentTime>before&&
                    getComputedStyle(node).transform!==transform,750,'WAAPI did not move');
        }
        if(f.mode==='target-d10-r3-integrated'){
            const check=(value,message)=>{if(!value)throw Error(message);};
            const rowFor=timeline=>f.modeAnimations.find(row=>row.timeline===timeline);
            const moving=async(timeline)=>{
                await until(()=>Boolean(rowFor(timeline)),4500,'R3 animation absent '+timeline);
                await progressing(rowFor(timeline));
                return rowFor(timeline).animation.effect.target;
            };
            const oldNode=await moving('A:0');
            f.r3Expected='B:0';
            await f.navigate();
            await until(()=>f.lagDisposition,4500,'R3 exact predecessor lag disposition absent');
            check(f.initialPayloadDiscarded&&f.successorAfterRetirement,'R3 predecessor was not retired before DATA');
            check(!oldNode.isConnected&&f.successorAdmissions===undefined&&f.successorReads===0&&f.successorData===1,
                'R3 initial lag produced a premature effect');
            f.hydrateSilently();
            f.wake(true);
            let node=await moving('B:0');
            check(f.recoveryDelayVerified&&f.successorData===2&&f.successorAdmissions===1,'R3 recovery binding');
            await until(()=>f.r3Queue?.snapshot().length>0,1000,'R3 nonempty Scheduler pending absent');
            const pendingBefore=f.r3Queue.snapshot().length;
            const clearBefore=f.r3Removals;
            f.setPaused(true);
            await until(()=>!node.isConnected&&f.r3Removals>clearBefore,1500,'R3 pause removal absent');
            check(f.r3Queue.snapshot().length===0,'R3 stale pending after pause');
            const seeks=[];
            for(const position of [15,27,5]){
                const previous=node;
                if(previous.isConnected){
                    f.setPaused(true);
                    await until(()=>!previous.isConnected,1500,'R3 previous animation not detached on pause');
                }
                f.beginSeek(position);
                await sleep(45);
                f.finishSeek(position);
                node=await moving('B:'+position);
                check(!previous.isConnected,'R3 old animation not detached');
                seeks.push(position);
            }
            f.r3AllowSequential=true;
            f.r3Advance();
            await until(()=>f.modeAnimations.some(row=>row.timeline==='B:5'&&row.sequential),4500,'R3 sequential continuity absent');
            await progressing(f.modeAnimations.find(row=>row.timeline==='B:5'&&row.sequential));
            await sleep(120);
            const beginIds=new Set(f.r3Begins.map(row=>row.operation));
            document.body.dataset.summary=JSON.stringify({spaMoving:true,seekMoving:seeks,continuity:true,
                extracts:f.extracts,successorData:f.successorData,successorOperations:f.successorOperations,
                successorAdmissions:f.successorAdmissions,exactLag:f.lagDisposition&&f.initialPayloadDiscarded,
                delayVerified:f.recoveryDelayVerified,retiredFirst:f.successorAfterRetirement,oldNodeDetached:!oldNode.isConnected,
                pendingBefore,pauseRemoved:f.r3Removals>clearBefore,
                readCount:f.reads,readModes:f.readModes,reanchors:f.r3SeekOffsets,
                admitted:f.admitted,readAuthority:f.r3Begins.length===f.reads&&beginIds.size===f.reads&&
                    f.r3Begins.every(row=>row.generation===row.current&&row.operation.startsWith(row.generation+':READ:')),
                staleAnimations:f.r3StaleAnimations,staleBatches:f.r3StaleBatches,legacy:f.r3Legacy,registered:f.r3Registered,
                publicMain:f.r3Public,firstFaultCount:f.diagnostics.snapshot().firstFaultCount});
            document.body.dataset.result='PASS';
            return;
        }
        if(f.mode==='target-d10-r2-integrated'){
            await until(()=>f.completeDispatched&&f.modeAnimations.length===1,5000,'Live animation or second READ absent');
            const live=f.modeAnimations[0],oldNode=live.animation.effect.target;
            await progressing(live);
            await f.navigate();f.wake();
            await sleep(120);
            const dataHeld=f.successorData===0&&f.modeAnimations.length===1;
            f.completeDispatched();
            await until(()=>f.modeAnimations.length===2,5000,'Archive successor animation absent');
            const archive=f.modeAnimations[1];
            await progressing(archive);
            f.beginSeek();
            await sleep(40);
            f.finishSeek();
            await until(()=>f.modeAnimations.length===3,4000,'Archive Seek animation absent');
            await progressing(f.modeAnimations[2]);
            document.body.dataset.summary=JSON.stringify({spaMoving:true,seekMoving:true,dataHeld,
                readModes:f.readModes,admitted:f.admitted,extracts:f.extracts,reanchors:f.reanchors,
                exactSeek:f.exactHeldSeek,retiredFirst:f.successorAfterRetirement,
                oldNodeDetached:!oldNode.isConnected,staleAnimations:f.oldEffects,
                firstFaultCount:f.diagnostics.snapshot().firstFaultCount});
            document.body.dataset.result='PASS';
            return;
        }
        if(f.mode==='target-d10-c'){
            await until(()=>f.modeAnimations.length===1,3500,'Live animation absent');
            const live=f.modeAnimations[0],oldNode=live.animation.effect.target;
            await progressing(live);
            const oldAnimationActive=oldNode.isConnected&&live.animation.playState==='running';
            f.ended();await sleep(75);
            const endedOnly=f.extracts===1;
            f.cue();await sleep(75);
            const waitedUntilReady=f.extracts===1;
            f.activateReplay();f.cue();
            await until(()=>f.modeAnimations.length===2,4500,'Replay animation absent');
            const replay=f.modeAnimations[1];
            await progressing(replay);
            document.body.dataset.summary=JSON.stringify({endedOnly,waitedUntilReady,moving:true,
                readModes:f.readModes,extracts:f.extracts,admitted:f.admitted,sameTarget:f.sameTarget===true,
                transitionOperations:f.transitionIds.size,retiredFirst:f.successorAfterRetirement,
                separateRenderer:live.renderer!==replay.renderer,oldAnimationActive,oldNodeDetached:!oldNode.isConnected,
                firstFaultCount:f.diagnostics.snapshot().firstFaultCount});
            document.body.dataset.result='PASS';
            return;
        }
        if(f.mode==='target-d10-b1-cd3-p2'){
            await until(()=>f.beginHeld&&f.pauseAnimations.length===1,6500,'Confirmed BEGIN not held');
            const before=f.pauseOperations.length;
            f.setPaused(true);
            f.releaseBegin();
            await until(()=>f.closeCommitted,2500,'Excluded fetch did not close');
            await sleep(160);
            const pauseOperations=f.pauseOperations.slice(before).map(row=>row.action);
            const pauseAnimations=f.pauseAnimations.length-1, pauseReads=f.reads-1;
            f.setPaused(false);
            await until(()=>f.pauseAnimations.length>=2,4000,'No-emission recovery animation absent');
            const animation=f.pauseAnimations[1],node=animation.effect.target;
            const at=animation.currentTime,transform=getComputedStyle(node).transform;
            await until(()=>node.isConnected&&animation.currentTime>at&&
                getComputedStyle(node).transform!==transform,750,'No-emission recovery animation did not progress');
            document.body.dataset.summary=JSON.stringify({pauseOperations,pauseAnimations,pauseReads,moving:true,
                reads:f.reads,extracts:f.extracts,reanchors:f.reanchors,exactHeldSeek:f.exactHeldSeek,
                firstReanchorAt:f.firstReanchorAt,firstFaultCount:f.diagnostics.snapshot().firstFaultCount});
            document.body.dataset.result='PASS';
            return;
        }
        if(f.mode==='target-d10-b1-cd2'||f.mode.startsWith('target-d10-b1-cd3-ab')||f.mode==='target-d10-b1-cd3-p'){
            await until(()=>f.completeDispatched&&f.pauseAnimations.length===1,9500,'Sequential dispatch absent');
            const before=f.pauseOperations.length;
            f.setPaused(true);
            await sleep(100);
            f.completeDispatched();
            await until(()=>f.pauseOperations.slice(before).some(row=>row.action==='SETTLE'),1500,'Old READ did not settle');
            const seekContinuity=f.mode==='target-d10-b1-cd3-p';
            if(seekContinuity||f.mode.startsWith('target-d10-b1-cd3-ab'))
                await until(()=>f.droppedSettle&&f.receiptDelay===(seekContinuity?1000:5000),7500,'Terminal readback absent');
            await sleep(160);
            const pauseOperations=f.pauseOperations.slice(before).map(row=>row.action);
            const pauseAnimations=f.pauseAnimations.length-1;
            if(seekContinuity){
                f.restoreReadBudgetWake=true;
                f.beginSeek();await sleep(100);f.finishSeek();
            }
            else f.setPaused(false);
            try {
                await until(()=>f.pauseAnimations.length>=2,seekContinuity?4500:2500,
                    'Replay animation did not resume');
            } catch (error) {
                if(!seekContinuity)throw error;
                const reasons=[...new Set(f.diagnostics.logs.filter(row=>row[2]!=='PASS'&&row[2]!=='STARTED')
                    .map(row=>row[3]))].join(',');
                throw Error(`Replay animation did not resume (READ=${f.reads}, REANCHOR=${f.reanchors}, START=${f.pauseAnimations.length}; ${reasons})`);
            }
            const animation=f.pauseAnimations[1],node=animation.effect.target;
            const at=animation.currentTime,transform=getComputedStyle(node).transform;
            await until(()=>node.isConnected&&animation.currentTime>at&&
                getComputedStyle(node).transform!==transform,750,'Replay resumed animation did not progress');
            document.body.dataset.summary=JSON.stringify({pauseOperations,pauseAnimations,moving:true,
                reads:f.reads,extracts:f.extracts,firstFaultCount:f.diagnostics.snapshot().firstFaultCount,
                ...(seekContinuity?{reanchors:f.reanchors,exactHeldSeek:f.exactHeldSeek,firstReanchorAt:f.firstReanchorAt}:{})});
            document.body.dataset.result='PASS';
            return;
        }
        if(f.mode==='target-d10-b1-cd1'){
            await until(()=>f.noDebit&&f.pauseAnimations.length===1,6500,'Replay NO_DEBIT wait absent');
            const operation=f.pauseOperations.findLast(row=>row.action==='CLAIM').operation;
            const before=f.pauseOperations.length;
            f.setPaused(true);
            f.readWake();
            await sleep(5500);
            f.readWake();
            await sleep(130);
            const pauseOperations=f.pauseOperations.length-before,pauseReads=f.reads-1,pauseAnimations=f.pauseAnimations.length-1;
            f.setPaused(false);
            await until(()=>f.pauseAnimations.length===2,3000,'Replay Moving did not resume');
            const animation=f.pauseAnimations[1],node=animation.effect.target;
            const at=animation.currentTime,transform=getComputedStyle(node).transform;
            await until(()=>node.isConnected&&animation.currentTime>at&&
                getComputedStyle(node).transform!==transform,750,'Replay resumed animation did not progress');
            const sameOperation=f.pauseOperations.findLast(row=>row.action==='BEGIN').operation===operation;
            document.body.dataset.summary=JSON.stringify({pauseOperations,pauseReads,pauseAnimations,sameOperation,
                moving:true,reads:f.reads,extracts:f.extracts,firstFaultCount:f.diagnostics.snapshot().firstFaultCount});
            document.body.dataset.result='PASS';
            return;
        }
        if (f.mode === 'target-d10-b1-alignment') {
            await until(() => f.predecessorAnimation, 8000, 'Aligned Replay animation absent');
            const animation=f.predecessorAnimation,node=animation.effect.target;
            const before=animation.currentTime,transform=getComputedStyle(node).transform;
            await until(() => node.isConnected&&animation.currentTime>before&&
                getComputedStyle(node).transform!==transform,750,'Aligned Replay animation did not move');
            await until(() => f.alignmentReads.length>=3,2500,'Normal Sequential did not follow alignment');
            document.body.dataset.summary=JSON.stringify({moving:true,staleStarts:f.staleStarts,
                firstReads:f.alignmentReads.slice(0,3),extracts:f.extracts,
                firstFaultCount:f.diagnostics.snapshot().firstFaultCount});
            document.body.dataset.result='PASS';
            return;
        }
        if (f.mode === 'target-d10-b0-rate') {
            const animations = f.rateAnimations;
            const verifyMoving = async animation => {
                const node = animation.effect.target;
                const before = animation.currentTime;
                const transform = getComputedStyle(node).transform;
                await until(() => node.isConnected && animation.currentTime > before &&
                    getComputedStyle(node).transform !== transform, 750, 'Replay animation did not move');
            };
            await until(() => animations.length === 1, 4000, 'Aligned Archive animation absent');
            await verifyMoving(animations[0]);
            f.setRate(2);
            f.advanceMedia(1.25);
            await sleep(130);
            const futureHeld = animations.length === 1;
            f.advanceMedia(3);
            await until(() => animations.length === 2, 1000, 'Due Archive animation absent');
            await verifyMoving(animations[1]);
            document.body.dataset.summary = JSON.stringify({futureHeld, moving: true,
                animations: animations.length, reads: f.reads, extracts: f.extracts,
                firstFaultCount: f.diagnostics.snapshot().firstFaultCount});
            document.body.dataset.result = 'PASS';
            return;
        }
        const saw = reason => f.diagnostics.logs.some(row => row[3] === reason);
        await until(() => f.predecessorAnimation, 4000, 'Predecessor animation absent');
        const animation = f.predecessorAnimation;
        const before = animation.currentTime;
        await until(() => Number.isFinite(animation.currentTime) && animation.currentTime > before,
            1000, 'Predecessor animation did not progress');
        await until(() => f.naturalSettlements > 0, 10500, 'Predecessor natural settlement absent');
        if(f.mode==='target-d10-retire'){
            await until(()=>saw('WAIT_ACCOUNTING'),2000,'Replay pre-BEGIN accounting wait absent');
            if(f.reads!==1)throw Error('Old Replay already dispatched a second READ');
        }
        await f.navigate();
        if (f.mode.startsWith('target-b1')) {
            await until(() => f.lagDisposition && saw('PREDECESSOR_TARGET_LAG'), 4000, 'No private predecessor disposition');
            const initial = await f.readDurable();
            await sleep(220);
            if (f.successorRequests !== 1 || f.successorData !== 1 || f.successorAdmissions || f.successorReads || f.successorAnimations)
                throw Error('Initial mismatch or cadence alone acquired a successor');
            if (f.mode.startsWith('target-b1r')) {
                await until(() => saw('B1R_WAIT_STARTED'), 1000, 'Missing B1-R wait boundary');
                if (f.mode !== 'target-b1r-no-opportunity') f.wake(true);
                await sleep(280);
                if (f.successorRequests !== 1 || f.successorData !== 1)
                    throw Error('Recovery before deadline');
                if (f.mode === 'target-b1r-no-opportunity') {
                    f.hydrateSilently();
                    await until(() => saw('B1R_WAIT_ELAPSED'), 2500, 'B1-R timer did not elapse');
                    await sleep(250);
                } else if (f.mode === 'target-b1r-failed') {
                    await until(() => saw('DATA_TARGET_MISMATCH'), 4000, 'Expected deadline mismatch');
                    f.hydrateAndWake();
                    await until(() => saw('RECOVERY_EXHAUSTED'), 1000, 'Expected exhausted recovery');
                    await sleep(250);
                } else {
                    f.hydrateSilently();
                    await until(() => f.successorMoving, 4000, 'B1-R recovery did not move after silent hydration');
                }
            } else if (f.mode === 'target-b1-failed') {
                f.wake();
                await until(() => saw('DATA_TARGET_MISMATCH'), 3000, 'Second mismatch absent');
                f.hydrateAndWake();
                await sleep(220);
            } else if (f.mode !== 'target-b1-no-opportunity') {
                f.hydrateAndWake();
                await until(() => f.successorMoving, 4000, 'Recovered successor did not move');
            }
            document.body.dataset.summary = JSON.stringify({
                predecessorMoving: true, predecessorNaturalSettlements: f.naturalSettlements,
                successorAfterRetirement: f.successorAfterRetirement, topNoData: f.topNoData,
                initialPayloadDiscarded: f.initialPayloadDiscarded, initial, finalInitial: await f.readDurable(),
                recovery: f.successorOperations > 1 ? await f.readDurable(1) : null,
                data: f.successorRequests, main: f.successorData, operations: f.successorOperations, reads: f.successorReads,
                admissions: f.successorAdmissions ?? 0, animations: f.successorAnimations, moving: !!f.successorMoving,
                oldEffects: f.oldEffects, firstFaultCount: f.diagnostics.snapshot().firstFaultCount,
                singleOpportunities: f.singleOpportunities ?? 0,
                recoveryDelayVerified: f.recoveryDelayVerified,
                mismatch: saw('DATA_TARGET_MISMATCH')
            });
            document.body.dataset.result = 'PASS';
            return;
        }
        if (f.mode === 'target-first') {
            await until(() => saw('WAIT_MEDIA') && saw('RETIREMENT_COMPLETED'), 4000, 'Expected media gate after Full-L1');
            if (f.successorData !== 0) throw Error('DATA started while media was unready');
            f.wake();
            await until(() => f.successorMoving, 4000, 'Matching successor did not move');
        } else if (f.mode === 'target-d10-replay'||f.mode==='target-d10-retire') {
            try { await until(() => f.successorMoving, 8000, 'Archive successor did not move'); }
            catch {
                throw Error('Archive successor: '+JSON.stringify({
                    data:f.successorData,reads:f.successorReads,animations:f.successorAnimations,
                    stages:f.diagnostics.logs.slice(-24).map(row=>row.slice(0,4))
                }));
            }
        } else {
            await until(() => saw('DATA_TARGET_MISMATCH'), 4000, 'Mismatch absent');
            const before = await f.readDurable();
            f.hydrateAndWake();
            await until(() => saw('ATTEMPT_ALREADY_USED'), 2000, 'Spent-attempt denial absent after hydration');
            // Allow any eligible Worker opportunity to occur after existing cadence/settlement.
            await sleep(450);
            f.beforeHydrationDurable = before;
        }
        const result = {predecessorMoving: true, predecessorNaturalSettlements: f.naturalSettlements,
            successorData: f.successorData, successorReads: f.successorReads, successorAnimations: f.successorAnimations,
            successorAdmissions: f.successorAdmissions ?? 0, successorRequests: f.successorRequests ?? 0,
            successorMoving: f.successorMoving === true, successorAfterRetirement: f.successorAfterRetirement,
            targetComparison: f.successorComparison, afterHydrationMatches: f.mainTarget === 'BBBBBBBBBBB',
            durableBeforeHydration: f.beforeHydrationDurable, durable: await f.readDurable(),
            mismatch: saw('DATA_TARGET_MISMATCH'), attemptUsed: saw('ATTEMPT_ALREADY_USED'),
            ...(f.mode==='target-d10-retire'?{totalReads:f.reads,preBeginWaitObserved:saw('WAIT_ACCOUNTING')}:{}),
            resultValid: saw('RESULT_VALID'), firstFaultCount: f.diagnostics.snapshot().firstFaultCount};
        document.body.dataset.summary = JSON.stringify(result);
        document.body.dataset.result = 'PASS';
        return;
    }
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

function verify(result, mode) {
    if(mode==='target-d10-r3-integrated'){
        for(const key of ['spaMoving','continuity','exactLag','delayVerified','retiredFirst','oldNodeDetached','pauseRemoved','readAuthority'])
            assert.equal(result[key],true,key);
        assert.deepEqual(result.seekMoving,[15,27,5]);
        assert.deepEqual(result.reanchors,[15000,27000,5000]);
        assert.deepEqual(result.admitted,['replay','replay']);
        assert.deepEqual([result.extracts,result.successorData,result.successorOperations,result.successorAdmissions],[3,2,2,1]);
        assert.ok(result.pendingBefore>0&&result.registered>=6);
        assert.ok(result.readCount>=6&&result.readModes.every(mode=>mode==='REPLAY'));
        assert.deepEqual([result.staleAnimations,result.staleBatches,result.legacy,result.publicMain,result.firstFaultCount],[0,0,0,0,0]);
        return result;
    }
    if(mode==='target-d10-r2-integrated'){
        assert.deepEqual(result,{spaMoving:true,seekMoving:true,dataHeld:true,readModes:['LIVE','LIVE','REPLAY','REPLAY'],
            admitted:['live','replay'],extracts:2,reanchors:1,exactSeek:true,retiredFirst:true,
            oldNodeDetached:true,staleAnimations:0,firstFaultCount:0});
        return result;
    }
    if(mode==='target-d10-c'){
        assert.deepEqual(result,{endedOnly:true,waitedUntilReady:true,moving:true,
            readModes:['LIVE','REPLAY'],extracts:2,admitted:['live','replay'],sameTarget:true,
            transitionOperations:1,retiredFirst:true,separateRenderer:true,oldAnimationActive:true,
            oldNodeDetached:true,firstFaultCount:0});
        return result;
    }
    if(mode==='target-d10-b1-cd3-p2'){
        assert.deepEqual(result.pauseOperations,['EXCLUDED_FETCH']);
        assert.equal(result.pauseReads,0);
        assert.equal(result.pauseAnimations,0);
        assert.equal(result.moving,true);
        assert.equal(result.reanchors,1);
        assert.equal(result.exactHeldSeek,true);
        assert.equal(result.firstReanchorAt,2);
        assert.equal(result.extracts,1);
        assert.equal(result.firstFaultCount,0);
        return result;
    }
    if(mode==='target-d10-b1-cd3-p'){
        assert.deepEqual(result.pauseOperations,['SETTLE','READBACK']);
        assert.equal(result.pauseAnimations,0);
        assert.equal(result.moving,true);
        assert.equal(result.reanchors,1);
        assert.equal(result.exactHeldSeek,true);
        assert.equal(result.firstReanchorAt,3);
        assert.equal(result.extracts,1);
        assert.equal(result.firstFaultCount,0);
        return result;
    }
    if(mode.startsWith('target-d10-b1-cd3-ab')){
        assert.deepEqual(result,{pauseOperations:['SETTLE','READBACK'],pauseAnimations:0,moving:true,
            reads:2,extracts:1,firstFaultCount:0});
        return result;
    }
    if(mode==='target-d10-b1-cd2'){
        assert.deepEqual(result,{pauseOperations:['SETTLE'],pauseAnimations:0,moving:true,
            reads:2,extracts:1,firstFaultCount:0});
        return result;
    }
    if(mode==='target-d10-b1-cd1'){
        assert.deepEqual(result,{pauseOperations:0,pauseReads:0,pauseAnimations:0,sameOperation:true,
            moving:true,reads:2,extracts:1,firstFaultCount:0});
        return result;
    }
    if(mode==='target-d10-b1-alignment'){
        assert.deepEqual(result,{moving:true,staleStarts:0,firstReads:['ORDINARY','REANCHOR','ORDINARY'],
            extracts:1,firstFaultCount:0});
        return result;
    }
    if (mode === 'target-d10-b0-rate') {
        assert.deepEqual(result, {futureHeld: true, moving: true, animations: 2, reads: 1,
            extracts: 1, firstFaultCount: 0});
        return result;
    }
    if (archiveModes.includes(mode)) {
        assert.ok(result.predecessorMoving&&result.predecessorNaturalSettlements>=1);
        assert.ok(result.successorAfterRetirement&&result.successorMoving);
        assert.equal(result.successorData,1);
        assert.equal(result.successorAdmissions,1);
        assert.equal(result.successorReads,1);
        assert.equal(result.successorAnimations,1);
        assert.equal(result.firstFaultCount,0);
        assert.ok(result.targetComparison.requestedEqualsExtracted&&result.targetComparison.extractedEqualsCurrent);
        assert.equal(result.durable.result,'READY');
        if(mode==='target-d10-retire'){
            assert.equal(result.totalReads,2);
            assert.equal(result.preBeginWaitObserved,true);
        }
        return result;
    }
    if (mode.startsWith('target-b1')) {
        assert.ok(result.predecessorMoving && result.predecessorNaturalSettlements >= 1);
        assert.ok(result.successorAfterRetirement && result.initialPayloadDiscarded);
        assert.deepEqual(result.initial, {state: 'SPENT', result: 'PREDECESSOR_TARGET_LAG',
            followed: false, retainedTarget: true, readRows: 0});
        assert.equal(result.oldEffects, 0);
        assert.equal(result.firstFaultCount, 0);
        if (mode.endsWith('-no-opportunity')) {
            assert.equal(result.data, 1);
            assert.equal(result.main, 1);
            assert.equal(result.operations, 1);
            assert.equal(result.reads + result.admissions + result.animations, 0);
            assert.deepEqual(result.finalInitial, result.initial);
            assert.equal(result.recovery, null);
            return;
        }
        assert.equal(result.data, 2);
        assert.equal(result.main, 2);
        assert.equal(result.operations, 2);
        assert.deepEqual(result.finalInitial, {...result.initial, followed: true, retainedTarget: false});
        assert.equal(result.recovery.state, 'SPENT');
        if (mode.startsWith('target-b1r')) assert.equal(result.recoveryDelayVerified, true);
        if (mode.endsWith('-failed')) {
            assert.ok(result.mismatch);
            assert.equal(result.recovery.result, 'DENIED');
            assert.equal(result.recovery.readRows, 0);
            assert.equal(result.reads + result.admissions + result.animations, 0);
        } else {
            assert.equal(result.recovery.result, 'READY');
            assert.equal(result.singleOpportunities, 1);
            assert.equal(result.admissions, 1);
            assert.equal(result.reads, 1);
            assert.equal(result.animations, 1);
            assert.equal(result.moving, true);
            if (mode.endsWith('-top')) assert.ok(result.topNoData);
        }
        return;
    }
    if (targetModes.includes(mode)) {
        assert.ok(result.predecessorMoving && result.predecessorNaturalSettlements >= 1);
        assert.equal(result.successorAfterRetirement, true);
        assert.equal(result.successorData, 1);
        assert.equal(result.successorRequests, 1);
        assert.equal(result.firstFaultCount, 0);
        assert.ok(result.targetComparison.requestedEqualsCurrent && result.targetComparison.routeMatched &&
            result.targetComparison.referencesUnchanged && result.targetComparison.mediaReady);
        assert.equal(result.durable.state, 'SPENT');
        if (mode === 'target-first') {
            assert.equal(result.mismatch, false);
            assert.ok(result.targetComparison.requestedEqualsExtracted && result.targetComparison.extractedEqualsCurrent);
            assert.equal(result.durable.result, 'READY');
            assert.equal(result.successorAdmissions, 1);
            assert.equal(result.successorReads, 1);
            assert.equal(result.successorAnimations, 1);
            assert.equal(result.successorMoving, true);
        } else {
            assert.ok(result.mismatch && result.attemptUsed && result.resultValid && result.afterHydrationMatches);
            assert.equal(result.targetComparison.requestedEqualsExtracted, false);
            assert.equal(result.targetComparison.extractedEqualsCurrent, false);
            assert.equal(result.targetComparison.extractedEqualsPredecessor, mode === 'target-late');
            assert.equal(result.successorAdmissions, 0);
            assert.equal(result.successorReads, 0);
            assert.equal(result.successorAnimations, 0);
            assert.deepEqual(result.durable, {state: 'SPENT', result: 'DENIED', followed: false, retainedTarget: false, readRows: 0});
            assert.deepEqual(result.durableBeforeHydration, result.durable);
        }
        return result;
    }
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

module.exports = {verifyChromium};
if (require.main === module) {
    const [chromium, artifact, mode] = process.argv.slice(2);
    verifyChromium({chromium, artifact, mode}).catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    });
}
