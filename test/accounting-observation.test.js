const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const core = require('../src/chat-read-core.js');
const pending = require('../src/pending-selection.js');
const geometry = require('../src/geometry-adapter.js');
const overlay = require('../src/overlay-core.js');
const scopes = require('../src/diagnostic-scope-core.js');
const { createSchedulerRuntime } = require('../src/scheduler-runtime.js');
const { createPrivatePendingScope } = require('../src/private-pending-scope.js');
const { createBridgeAdmissionObserver } = require('../src/bridge-admission.js');

const action = (id, text = 'fixture') => ({ addChatItemAction: { item: {
    liveChatTextMessageRenderer: { id, message: { runs: [{ text }] } }
} } });
const replay = (...actions) => ({ replayChatItemAction: { videoOffsetTimeMsec: '10000', actions } });
const response = (...actions) => ({ continuationContents: { liveChatContinuation: { actions } } });
function parse(payload) {
    const trace = core.createReplayParserTrace();
    const messages = core.extractReplayChatMessagesWithTrace(payload, trace);
    return { messages, trace: trace.snapshot() };
}

test('actual single traversal counts leaf input independently from outputs and outer audit', () => {
    let normalizationCalls = 0;
    const original = core.ChatMessage.fromRenderer;
    core.ChatMessage.fromRenderer = function (...args) { normalizationCalls++; return Reflect.apply(original, this, args); };
    try {
        const result = parse(response(replay(action('a'), action('b'))));
        assert.equal(normalizationCalls, 2);
        assert.equal(result.trace.outerActionCount, 1);
        assert.equal(result.trace.visitedLeafActions, 2);
        assert.equal(result.trace.normalizedOutputs, 2);
        assert.deepEqual(result.trace.projection, { receivedActions: 2, parsed: 2, parseFailed: 0, parserRetained: 0 });
        const p = result.trace.projection;
        assert.equal(core.conserveReplayBoundary(p.receivedActions, p.parsed, p.parseFailed, p.parserRetained).valid, true);
        assert.equal(result.trace.state, 'COMPLETE');
        assert.equal(result.messages.length, 2);
    } finally { core.ChatMessage.fromRenderer = original; }
});

test('observed zero-output and mixed fanout preserve typed empty messages', () => {
    const r = parse(response(replay(action('a'), {}), replay(action('empty', ''), { addChatItemAction: { item: {} } })));
    assert.equal(r.trace.outerActionCount, 2); assert.equal(r.trace.visitedLeafActions, 4);
    assert.equal(r.trace.noMessageActions, 2); assert.equal(r.trace.normalizedOutputs, 2);
    assert.equal(r.messages[1].messageType, 'text'); assert.equal(r.messages[1].message, '');
    assert.equal(overlay.normalizeDanmakuMessage(r.messages[1]), null);
    assert.deepEqual(parse(response(replay({}))).trace.projection,
        { receivedActions: 1, parsed: 0, parseFailed: 1, parserRetained: 0 });
});

test('normalization getters are not reread by tracing and output matches legacy parser', () => {
    function payload() {
        let reads = 0;
        const renderer = { id: 'a', get message() { reads++; return { runs: [{ text: 'fixture' }] }; } };
        return { get reads() { return reads; }, value: response(replay({ addChatItemAction: { item: { liveChatTextMessageRenderer: renderer } } })) };
    }
    const a = payload(), b = payload();
    assert.deepEqual(parse(a.value).messages, core.extractReplayChatMessagesFromResponse(b.value));
    assert.equal(a.reads, b.reads); assert.equal(a.reads, 2);
});

test('parser throw retains original exception and marks unknown tail without projection', () => {
    const marker = new Error('fixture'); let tailReads = 0;
    const bad = { addChatItemAction: { item: { liveChatTextMessageRenderer: { get authorName() { throw marker; } } } } };
    const tail = { get addChatItemAction() { tailReads++; return action('tail').addChatItemAction; } };
    const trace = core.createReplayParserTrace();
    assert.throws(() => core.extractReplayChatMessagesWithTrace(response(replay(action('a'), bad, tail)), trace), e => e === marker);
    const s = trace.snapshot(); assert.equal(s.visitedLeafActions, 2); assert.equal(s.completedLeafActions, 1);
    assert.equal(s.normalizedOutputs, 1); assert.equal(s.noMessageActions, 0);
    assert.equal(s.state, 'UNKNOWN'); assert.equal(s.unknownTail, true); assert.equal(s.projection, null);
    assert.equal(tailReads, 0);
});

test('missing, sparse and inherited traversal evidence never manufactures zero coverage', () => {
    const trace = core.createReplayParserTrace();
    assert.equal(trace.snapshot().projection, null);
    assert.deepEqual(core.extractReplayChatMessagesWithTrace({}, trace), []);
    assert.equal(trace.snapshot().state, 'UNKNOWN');
    const sparse = []; sparse[1] = action('a');
    const r = parse(response({ replayChatItemAction: { videoOffsetTimeMsec: '10000', actions: sparse } }));
    assert.equal(r.messages.length, 1); assert.equal(r.trace.visitedLeafActions, 1);
    assert.equal(r.trace.state, 'UNKNOWN'); assert.equal(r.trace.projection, null);
    const inherited = [action('a')]; delete inherited[0];
    Object.setPrototypeOf(inherited, Object.assign(Object.create(Array.prototype), { 0: action('a') }));
    assert.equal(parse(response({ replayChatItemAction: { videoOffsetTimeMsec: '10000', actions: inherited } })).trace.state, 'UNKNOWN');
});

test('metadata observation error cannot replace successful actual parser output', () => {
    const actions = new Proxy([action('a')], { getOwnPropertyDescriptor() { throw Error('metadata'); } });
    const r = parse(response({ replayChatItemAction: { videoOffsetTimeMsec: '10000', actions } }));
    assert.equal(r.messages.length, 1); assert.equal(r.trace.state, 'UNKNOWN');
    assert.equal(r.trace.reason, 'ACTION_METADATA_UNKNOWN');
});

test('an unobservable custom result length cannot replace the legacy parser return', () => {
    const result = { get length() { throw Error('metadata'); } };
    const outer = []; outer.flatMap = () => result;
    const trace = core.createReplayParserTrace();
    assert.equal(core.extractReplayChatMessagesWithTrace({ continuationContents: { liveChatContinuation: { actions: outer } } }, trace), result);
    assert.equal(trace.snapshot().state, 'UNKNOWN'); assert.equal(trace.snapshot().projection, null);
});

test('outer rejected/empty envelopes remain an independent audit without invented leaf inputs', () => {
    const r = parse(response({ replayChatItemAction: { videoOffsetTimeMsec: 'invalid', actions: [action('unvisited')] } }, replay()));
    assert.deepEqual(r.messages, []); assert.equal(r.trace.outerActionCount, 2);
    assert.equal(r.trace.expandedEnvelopes, 1); assert.equal(r.trace.rejectedEnvelopes, 1);
    assert.equal(r.trace.visitedLeafActions, 0); assert.equal(r.trace.projection.receivedActions, 0);
});

test('reentrant interrupted trace cannot regain complete projection after parsing returns', () => {
    const t = core.createReplayParserTrace();
    const renderer = { get authorName() {
        assert.equal(t.snapshot().state, 'RUNNING'); assert.equal(t.snapshot().projection, null);
        assert.throws(() => core.extractReplayChatMessagesWithTrace(response(replay()), t), /PARSER_TRACE_REUSED/);
        return { simpleText: 'fixture' };
    }, message: { runs: [{ text: 'fixture' }] } };
    const messages = core.extractReplayChatMessagesWithTrace(response(replay({ addChatItemAction: { item: { liveChatTextMessageRenderer: renderer } } })), t);
    assert.equal(messages.length, 1); assert.equal(t.snapshot().state, 'UNKNOWN'); assert.equal(t.snapshot().projection, null);
});

test('invalid/reused private handles cannot reparse; trace status contains no payload', () => {
    let reads = 0; const hostile = { get continuationContents() { reads++; throw Error('unexpected read'); } };
    assert.throws(() => core.extractReplayChatMessagesWithTrace(hostile, {}), /INVALID_PARSER_TRACE/);
    const t = core.createReplayParserTrace(); core.extractReplayChatMessagesWithTrace(response(replay()), t);
    assert.throws(() => core.extractReplayChatMessagesWithTrace(hostile, t), /PARSER_TRACE_REUSED/);
    assert.equal(reads, 0); assert.equal(t.snapshot().projection, null);
    const r = parse(response(replay(action('a', 'private fixture value'))));
    assert.equal(JSON.stringify(r.trace).includes('private fixture value'), false);
    assert.equal(Object.keys(r.trace).some(k => /messages|context|continuation|actions$/i.test(k) && !/Count|visited|completed|noMessage/i.test(k)), false);
});

test('private trace entry points are not added to the production world API', () => {
    const window = {};
    vm.runInNewContext(fs.readFileSync(require.resolve('../src/chat-read-core.js'), 'utf8'), { window, URL });
    assert.equal(window.LiveFlowChatReadCore.createReplayParserTrace, undefined);
    assert.equal(window.LiveFlowChatReadCore.extractReplayChatMessagesWithTrace, undefined);
    assert.equal(typeof window.LiveFlowChatReadCore.extractReplayChatMessagesFromResponse, 'function');
});

const route = { tabId: 7, frameId: 0, documentId: '12345678-1234-1234-1234-123456789abc' };
const owner = pending.clonePendingOwner({ document: route.documentId, target: 'target', stream: 1, lifecycle: 0, revision: 0 });
function runtimeHarness({ scheduleThrows = false, scoped = false, maxPendingCount = 20 } = {}) {
    const events = []; let runtime;
    const options = { clock: () => 1000, generation: () => 0,
        scheduleOneShot() { if (scheduleThrows) throw Error('schedule failed'); return 1; }, cancelOneShot() {},
        geometryAdapter: geometry.createSubtitleGeometryAdapter({ authority: geometry.createGeometryAuthority({ epsilon: 1 }),
            readGeometry: () => ({ state: 'KNOWN_EMPTY', exclusionRegions: [], capabilityAvailable: true }) }),
        candidateProof() { throw Error('no evaluation'); }, launch() { throw Error('no launch'); },
        observe: e => events.push(e), config: { maxPendingAge: 1000, maxPendingCount,
            pendingPressureCapacity: 5, scanDepth: 3, cohortMaximumItems: 3, cohortMaximumSpan: 50,
            density: { minimumAttackResidence: 1 } } };
    let view, scope;
    if (scoped) {
        const document = {};
        const port = createPrivatePendingScope({ document, route, targetId: 'target', lifecycle: 0, revision: 0,
            pending, scopeCore: scopes, createRuntime(config) { runtime = createSchedulerRuntime(config); return runtime; }, runtimeOptions: options });
        view = port.connect({ document, targetId: 'target', lifecycle: 0, revision: 0 }, route); scope = view.open();
    } else runtime = createSchedulerRuntime(options);
    assert.ok(runtime);
    const observer = createBridgeAdmissionObserver({ runtime, pendingOwner: owner });
    const payload = { pendingOwner: owner, message: { messageType: 'text', id: 'a', message: 'fixture' } };
    const item = { id: 'a', enqueuedAt: 1000, rendererType: 'liveChatTextMessageRenderer', footprint: {} };
    return { runtime, observer, payload, item, events, view, scope };
}

test('actual successful enqueue and false/no-admission have disjoint edge projections', () => {
    const h = runtimeHarness(), a = {}, b = {};
    assert.equal(h.observer.enqueue(a, h.payload, h.item), true);
    assert.equal(h.observer.receipt(a).status, 'ADMITTED');
    assert.deepEqual(h.observer.receipt(a).projection, { enqueued: 1, bridgeAdmissionRejected: 0, pendingExplicitDrop: 0 });
    assert.equal(h.observer.enqueue(b, h.payload, { ...h.item, enqueuedAt: NaN }), false);
    assert.equal(h.runtime.queue.snapshot().length, 1);
    assert.deepEqual(h.observer.receipt(b).projection, { enqueued: 0, bridgeAdmissionRejected: 1, pendingExplicitDrop: 0 });
});

test('missing Runtime proves no enqueue call but never complete Runtime coverage', () => {
    const b = createBridgeAdmissionObserver({ runtime: null, pendingOwner: owner }), occurrence = {};
    assert.equal(b.enqueue(occurrence, {}, {}), false);
    assert.equal(b.receipt(occurrence).status, 'VERIFIED_NO_ADMISSION');
    assert.equal(b.status().rejected, 1); assert.equal(b.status().state, 'UNKNOWN');
    assert.equal(b.status().scopeClosure, 'NOT_IMPLEMENTED');
});

test('throw before queue mutation remains UNKNOWN and preserves the original error', () => {
    const h = runtimeHarness(), occurrence = {}, marker = new Error('options');
    const item = { get id() { throw marker; } };
    assert.throws(() => h.observer.enqueue(occurrence, h.payload, item), error => error === marker);
    assert.equal(h.runtime.queue.snapshot().length, 0);
    assert.equal(h.observer.receipt(occurrence).status, 'UNKNOWN'); assert.equal(h.observer.receipt(occurrence).addedOwned, 0);
    assert.equal(h.observer.status().rejected, 0);
});

test('actual throw after insertion retains owned Pending obligation, never rejection', () => {
    const h = runtimeHarness({ scheduleThrows: true }), occurrence = {};
    assert.throws(() => h.observer.enqueue(occurrence, h.payload, h.item), /schedule failed/);
    assert.equal(h.runtime.queue.snapshot().length, 1); assert.equal(h.observer.receipt(occurrence).addedOwned, 1);
    assert.equal(h.observer.receipt(occurrence).projection, null); assert.equal(h.observer.status().rejected, 0);
});

test('false with actual mutation, missing queue observer and immediate capacity removal are UNKNOWN', () => {
    const h = runtimeHarness(), a = {};
    const changedFalse = createBridgeAdmissionObserver({ runtime: { ...h.runtime,
        enqueue(...args) { h.runtime.enqueue(...args); return false; } }, pendingOwner: owner });
    assert.equal(changedFalse.enqueue(a, h.payload, h.item), false);
    assert.equal(changedFalse.receipt(a).status, 'UNKNOWN');
    const missing = createBridgeAdmissionObserver({ runtime: { enqueue: h.runtime.enqueue }, pendingOwner: owner }), b = {};
    assert.equal(missing.enqueue(b, h.payload, h.item), true);
    assert.equal(missing.receipt(b).projection, null);
    const cap = runtimeHarness({ maxPendingCount: 0 }), c = {};
    assert.equal(cap.observer.enqueue(c, cap.payload, cap.item), true);
    assert.equal(cap.runtime.queue.snapshot().length, 0);
    assert.equal(cap.observer.receipt(c).status, 'UNKNOWN'); assert.equal(cap.observer.status().rejected, 0);
    assert.equal(cap.events.filter(e => e.type === 'EMERGENCY_PENDING_DROPPED')[0].count, 1);
});

test('metadata observation failure preserves actual successful Runtime return', () => {
    const h = runtimeHarness(), occurrence = {}; let reads = 0;
    const payload = { get pendingOwner() { if (++reads > 1) throw Error('metadata'); return owner; } };
    assert.equal(h.observer.enqueue(occurrence, payload, h.item), true);
    assert.equal(h.runtime.queue.snapshot().length, 1); assert.equal(h.observer.receipt(occurrence).projection, null);
    assert.equal(h.observer.receipt(occurrence).reason, 'ADMISSION_METADATA_UNKNOWN');
});

test('duplicate/forged occurrence cannot repeat an actual enqueue or forge a receipt', () => {
    const h = runtimeHarness(), occurrence = {};
    h.observer.enqueue(occurrence, h.payload, h.item);
    assert.throws(() => h.observer.enqueue(occurrence, h.payload, h.item), /INVALID_OR_DUPLICATE_OCCURRENCE/);
    assert.equal(h.runtime.queue.snapshot().length, 1); assert.equal(h.observer.receipt({}), null);
    assert.equal(h.observer.status().state, 'UNKNOWN');
    assert.equal(JSON.stringify(h.observer.status()).includes('fixture'), false);
});

test('admission and actual M3a selective removal are counted once at their respective edges', () => {
    const h = runtimeHarness({ scoped: true }), occurrence = {};
    h.observer.enqueue(occurrence, h.payload, h.item);
    const removal = h.view.terminal(h.scope);
    assert.equal(removal.count, 1); assert.equal(removal.proof, 'VERIFIED');
    const observed = h.events.filter(e => e.type === 'PENDING_OWNER_REMOVED');
    assert.equal(observed.length, 1); assert.equal(observed[0].count, 1);
    const input = { dueBridged: 1, ...h.observer.receipt(occurrence).projection,
        schedulerEligible: 1, schedulerExplicitDrop: observed[0].count, schedulerRetained: h.runtime.queue.snapshot().length };
    const ledger = core.computeReplayAccountingLedger(input);
    for (const stage of ['bridge', 'pending', 'scheduler']) assert.equal(ledger.stages[stage].valid, true);
    assert.equal(ledger.stages.pending.explicitRemoval, 0); assert.equal(ledger.stages.scheduler.explicitRemoval, 1);
    assert.equal(h.view.status().scopes.at(-1).state, 'INCOMPLETE');
    const empty = runtimeHarness({ scoped: true }); const result = empty.view.terminal(empty.scope);
    assert.equal(result.proof, 'EMPTY_VERIFIED'); assert.equal(result.count, 0);
    assert.equal(empty.events.filter(e => e.type === 'PENDING_OWNER_REMOVED').length, 0);
});

const source = fs.readFileSync(require.resolve('../src/youtube-chat.js'), 'utf8');
function actualFunction(name) {
    const match = source.match(new RegExp('    function ' + name + '\\([^]*?\\n    \\}')); assert.ok(match, name); return match[0];
}
function handoff({ prior = [], display = true, paused = false, reject = false, incoming } = {}) {
    const h = runtimeHarness(), receipts = [];
    const runtime = { ...h.runtime, enqueue(payload, options) {
        const occurrence = {}; const result = h.observer.enqueue(occurrence, payload, reject ? { ...options, enqueuedAt: NaN } : options);
        receipts.push(h.observer.receipt(occurrence)); return result;
    } };
    const window = { location: { origin: 'https://www.youtube.com' }, LiveFlowPendingSelection: pending };
    const video = { paused, ended: false, readyState: 4 }, player = { classList: { contains: () => false } };
    const messages = incoming || core.extractReplayChatMessagesFromResponse(response(replay(action('a'))));
    const c = vm.createContext({ window, overlayCore: overlay, currentChatMode: 'replay', phase3Runtime: runtime,
        phase3RuntimeVideo: video, isEffectiveDisplayActive: () => display, getCurrentMainMedia: () => ({ player, video }),
        runtimeSettings: {}, rendererGeneration: 0, currentPageRevision: 0, currentPageLifecycleGeneration: 0,
        acceptingReadResults: true, currentMessages: prior, MAX_MESSAGES: 500, READ_RESPONSE_TYPE: 'fixture-read',
        performance: { now: () => 1000 }, phase5Tuning: { lineHeight: 32 }, replayDiagnosticBatch: {}, replayDiagnosticBatchInProgress: false,
        ensurePhase3Runtime: () => runtime, observeLivePresentationBatch() {}, observeCurrentWindowSourceActivity() {},
        ensureSubtitleGeometryObservers() {}, ensurePlaybackContextObserver() {}, rememberReplayPendingOwner() {},
        publishReplaySchedulerDiagnostic() {}, setReadIndicatorState() {}, logInfo() {},
        event: { source: window, origin: window.location.origin, data: { source: 'liveflow-page-state', type: 'fixture-read', ok: true,
            pageRevision: 0, pageLifecycleGeneration: 0, messages, pendingOwner: owner } } });
    c.contentHandoff = require('../src/youtube-chat.js').createContentHandoff({ ...c, state: c, pending });
    vm.runInContext(actualFunction('handleReadResult') + '\nhandleReadResult(event);', c);
    return { ...h, receipts, batch: JSON.parse(JSON.stringify(c.replayDiagnosticBatch)) };
}

test('actual Content exact-ID dedup and Display/media suppression never become admission rejections', () => {
    const duplicate = handoff({ prior: [{ id: 'a' }] });
    assert.equal(duplicate.batch.exactIdDedupedCount, 1); assert.equal(duplicate.receipts.length, 0);
    const disabled = handoff({ display: false }); assert.equal(disabled.batch.lifecycleDiscardedDisplayDisabled, 1);
    const paused = handoff({ paused: true }); assert.equal(paused.batch.lifecycleDiscardedMediaPaused, 1);
    for (const h of [duplicate, disabled, paused]) {
        assert.equal(h.observer.status().attempts, 0); assert.equal(h.observer.status().rejected, 0);
        assert.equal(h.runtime.queue.snapshot().length, 0);
    }
    const filtered = handoff({ incoming: [{ id: 'unsupported', messageType: 'unknown', message: 'fixture' }] });
    assert.equal(filtered.batch.visibilityFiltered, 1);
    assert.equal(filtered.observer.status().attempts, 0); assert.equal(filtered.observer.status().rejected, 0);
});

test('actual Content Runtime refusal projects Bridge D, never Pending/Scheduler removal', () => {
    const h = handoff({ reject: true });
    assert.equal(h.batch.enqueueRejected, 1); assert.equal(h.receipts.length, 1);
    const counts = h.receipts[0].projection;
    const ledger = core.computeReplayAccountingLedger({ dueBridged: 1, ...counts });
    assert.equal(ledger.stages.bridge.valid, true); assert.equal(ledger.stages.bridge.explicitRemoval, 1);
    assert.equal(ledger.stages.pending.valid, true); assert.equal(ledger.stages.pending.explicitRemoval, 0);
    assert.equal(ledger.stages.scheduler.explicitRemoval, 0);
    assert.equal(h.events.filter(e => e.type === 'PENDING_OWNER_REMOVED').length, 0);
});
