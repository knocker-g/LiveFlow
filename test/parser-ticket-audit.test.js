const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/chat-read-core');
const { createOccurrenceProvenance } = require('../src/occurrence-provenance');
const { load } = require('./fixtures/acquisition-harness');
const fs = require('node:fs');
const vm = require('node:vm');
const flush = () => new Promise(resolve => setImmediate(resolve));
const leaf = id => ({ addChatItemAction: { item: { liveChatTextMessageRenderer: {
    id, message: { runs: [{ text: 'fixture' }] }
} } } });
const response = actions => ({ continuationContents: { liveChatContinuation: { actions } } });
const replay = actions => ({ replayChatItemAction: { videoOffsetTimeMsec: '0', actions } });

function setup(mode, options = {}) {
    const fixture = load(mode === 'live' ? 'acquisition-owner.test.js' : 'acquisition-owner-replay.test.js');
    const audits = [], reads = []; let port;
    const h = fixture.harness({ configure(config) {
        config.provenance = { connect(value) { port = value; } };
        if (!options.noObserver) config.provenance.onParserAudit = event => {
            audits.push(event); if (options.receive) options.receive(event, h);
        };
        if (options.configure) options.configure(config, reads);
    } });
    return { h, fixture, audits, reads, get port() { return port; }, mode,
        async start() { await h.bootstrap(); if (mode === 'live') h.clock.fire(); },
        async answer(body, index = 0) {
            if (h.answer) await h.answer(index, body);
            else { h.requests[index].resolve({ status: 200, json: async () => body }); await flush(); }
        },
        payload(actions, next = 'next') {
            const p = mode === 'live' ? fixture.payload(next) : fixture.payload([0], next, 'seek');
            p.continuationContents.liveChatContinuation.actions = mode === 'live' ? actions : [replay(actions)];
            return p;
        } };
}

for (const mode of ['live', 'replay']) {
    test(`${mode}: original ticket/signal, output positions and no-output leaf from actual traversal`, async () => {
        const s = setup(mode); await s.start();
        await s.answer(s.payload([leaf('one'), {}, leaf('two')]));
        assert.equal(s.audits.length, 1); const a = s.audits[0];
        assert.equal(a.outcome, 'ACCEPTED'); assert.equal(a.coverage, 'COMPLETE');
        assert.equal(a.ticket.accepted, true); assert.equal(a.signal, (s.h.requests[0].request || s.h.requests[0].init).signal);
        assert.equal(a.acceptedOrigin.ticket, a.ticket); assert.equal(a.acceptedOrigin.document, a.document);
        assert.equal(a.acceptedOrigin.owner, a.owner); assert.equal(a.acceptedOrigin.authorityBinding, a.authorityBinding);
        assert.equal(a.occurrences.length, 2); assert.notEqual(a.occurrences[0], a.occurrences[1]);
        for (const [position, occurrence] of a.occurrences.entries()) {
            const record = s.port.recognizeOccurrence(occurrence);
            assert.equal(record.origin, a.acceptedOrigin); assert.equal(record.position, position);
        }
        assert.deepEqual(a.parser.slots.map(x => [x.leafIndex, x.outputStart, x.outputCount, x.state]),
            [[0, 0, 1, 'OUTPUT'], [1, 1, 0, 'NO_OUTPUT'], [2, 1, 1, 'OUTPUT']]);
        assert.equal(a.parser.visitedLeafActions, 3); assert.equal(a.parser.normalizedOutputs, 2);
        assert.equal(a.parser.noMessageActions, 1); s.h.owner.cancel();
    });
    test(`${mode}: parser exception keeps visited prefix and never invents accepted origin`, async () => {
        const marker = {}; let tail = 0;
        const bad = { addChatItemAction: { item: { liveChatTextMessageRenderer: { get authorName() { throw marker; } } } } };
        const last = { get addChatItemAction() { tail++; return leaf('tail').addChatItemAction; } };
        const s = setup(mode); await s.start(); await s.answer(s.payload([leaf('first'), bad, last]));
        const a = s.audits[0]; assert.equal(a.outcome, 'NOT_ACCEPTED'); assert.equal(a.acceptedOrigin, null);
        assert.equal(a.ticket.accepted, false); assert.equal(a.parser.state, 'UNKNOWN');
        assert.equal(a.parser.reason, 'PARSER_THROWN'); assert.equal(a.parser.unknownTail, true);
        assert.equal(a.parser.visitedLeafActions, 2); assert.equal(a.parser.completedLeafActions, 1);
        assert.equal(a.parser.slots[1].state, 'UNKNOWN'); assert.equal(a.parser.projection, null);
        assert.equal(a.coverage, 'INCOMPLETE'); assert.equal(tail, 0); assert.equal(s.h.owner.status().accepted, 0);
    });
    for (const disposition of ['abort', 'stale']) test(`${mode}: ${disposition} before parser is unobserved, not empty`, async () => {
        const s = setup(mode); await s.start();
        if (disposition === 'abort') s.h.owner.cancel();
        else s.h.facts.targetId = 'different';
        await s.answer(s.payload([leaf('not-parsed')]));
        assert.equal(s.audits.length, 1); const a = s.audits[0];
        assert.equal(a.outcome, disposition === 'abort' ? 'ABORTED' : 'STALE');
        assert.equal(a.parserObserved, false); assert.equal(a.parser, null); assert.equal(a.acceptedOrigin, null);
        assert.equal(a.coverage, 'INCOMPLETE'); assert.equal(s.h.requests.length, 1);
    });
    test(`${mode}: post-parser currentness loss preserves trace but rejects origin`, async () => {
        const s = setup(mode); await s.start();
        const action = { addChatItemAction: { item: { liveChatTextMessageRenderer: {
            get authorName() { s.h.facts.targetId = 'replaced'; return {}; }, message: { runs: [] }
        } } } };
        await s.answer(s.payload([action])); const a = s.audits[0];
        assert.equal(a.outcome, 'STALE'); assert.equal(a.parser.state, 'COMPLETE');
        assert.equal(a.acceptedOrigin, null); assert.equal(a.ticket.accepted, false);
    });
    test(`${mode}: receiver failure/reentry cannot change Product result`, async () => {
        const s = setup(mode, { receive(event, h) { assert.equal(h.owner.cancel(), false); throw Error('receiver'); } });
        await s.start(); await s.answer(s.payload([leaf('one')]));
        assert.equal(s.h.owner.status().accepted, 1); assert.notEqual(s.h.owner.status().phase, 'TERMINAL');
        assert.ok(s.port.observationStatus().faults.includes('PARSER_AUDIT_RECEIVER_THROWN'));
        assert.ok(s.port.observationStatus().faults.includes('REENTRANT_OBSERVATION')); s.h.owner.cancel();
    });
    test(`${mode}: no-observer and observed paths have equal native reads and Product result`, async () => {
        async function run(noObserver) {
            const reads = []; const s = setup(mode, { noObserver }); await s.start();
            const actions = [leaf('a'), {}, leaf('b')];
            for (const [i, a] of actions.entries()) {
                const item = a.addChatItemAction;
                Object.defineProperty(a, 'addChatItemAction', { get() { reads.push(i); return item; } });
            }
            await s.answer(s.payload(actions));
            const result = { reads, batches: s.h.batches, accepted: s.h.owner.status().accepted,
                phase: s.h.owner.status().phase, requests: s.h.requests.map(r => ({ url: r.url,
                    body: (r.init || r.request).body, credentials: (r.init || r.request).credentials })) };
            s.h.owner.cancel(); return result;
        }
        assert.deepEqual(await run(false), await run(true));
    });
}

test('accepted Live empty response has original response origin and complete zero trace', async () => {
    const s = setup('live'); await s.start(); await s.answer(s.payload([])); const a = s.audits[0];
    assert.equal(a.outcome, 'ACCEPTED'); assert.equal(a.parser.normalizedOutputs, 0);
    assert.equal(a.parser.visitedLeafActions, 0); assert.equal(a.parser.unknownTail, false);
    assert.ok(a.acceptedOrigin.response); assert.equal(s.port.observationStatus().origins, 1); s.h.owner.cancel();
});

test('accepted Replay Sequential empty response remains auditable without Due handoff', async () => {
    const s = setup('replay'); await s.start(); await s.answer(s.payload([leaf('initial')], 'first'));
    await s.h.advance(1000); await s.answer(s.payload([], 'second'), 1);
    const a = s.audits[1]; assert.equal(a.outcome, 'ACCEPTED'); assert.equal(a.parser.normalizedOutputs, 0);
    assert.equal(a.parser.noMessageActions, 0); assert.equal(a.parser.unknownTail, false);
    assert.notEqual(a.ticket, s.audits[0].ticket); assert.notEqual(a.acceptedOrigin.response, s.audits[0].acceptedOrigin.response);
    assert.equal(s.h.owner.status().accepted, 2); s.h.owner.cancel();
});

test('Live and Replay traced parser returns original message objects and exact thrown exception', () => {
    for (const mode of ['live', 'replay']) {
        const original = core.ChatMessage.fromRenderer, sentinel = {};
        try {
            core.ChatMessage.fromRenderer = () => sentinel;
            const trace = mode === 'live' ? core.createLiveParserTrace() : core.createReplayParserTrace({ slots: true });
            const payload = response(mode === 'live' ? [leaf('x')] : [replay([leaf('x')])]);
            const parse = mode === 'live' ? core.extractLiveChatMessagesWithTrace : core.extractReplayChatMessagesWithTrace;
            const result = parse(payload, trace);
            if (mode === 'live') assert.equal(result[0], sentinel);
            else assert.equal(result[0].replayOffsetMsec, 0);
            const marker = {}; core.ChatMessage.fromRenderer = () => { throw marker; };
            const failed = mode === 'live' ? core.createLiveParserTrace() : core.createReplayParserTrace({ slots: true });
            assert.throws(() => parse(payload, failed), value => value === marker);
            assert.equal(failed.snapshot().state, 'UNKNOWN');
        } finally { core.ChatMessage.fromRenderer = original; }
    }
});

test('bounded slots at1024 and overflow preserve all actual outputs', () => {
    for (const size of [1024, 1025]) {
        const trace = core.createLiveParserTrace();
        assert.equal(core.extractLiveChatMessagesWithTrace(response(Array.from({ length: size }, (_, i) => leaf(i))), trace).length, size);
        const audit = trace.snapshot(); assert.equal(audit.slots.length, 1024);
        assert.equal(audit.state, size === 1024 ? 'COMPLETE' : 'UNKNOWN');
        assert.equal(audit.normalizedOutputs, size); assert.equal(audit.projection === null, size > 1024);
    }
});

test('zero-output accepted origins respect existing64 registry bound without inventing origin', () => {
    const p = createOccurrenceProvenance({ owner: {}, document: {}, binding: {} });
    for (let i = 0; i < 64; i++) { const ticket = {}; assert.deepEqual(p.accept(ticket, {}, []), []); assert.ok(p.acceptedOrigin(ticket)); }
    const ticket = {}; assert.equal(p.accept(ticket, {}, []), null); assert.equal(p.acceptedOrigin(ticket), null);
    assert.equal(p.status().exhausted, true); assert.equal(p.status().origins, 64);
});

test('missing trace helper is incomplete but ordinary parser runs exactly once', async () => {
    let calls = 0;
    const s = setup('live', { configure(config) {
        config.core = { ...core, createLiveParserTrace: undefined,
            extractChatMessagesFromResponse(payload) { calls++; return core.extractChatMessagesFromResponse(payload); } };
    } });
    await s.start(); await s.answer(s.payload([leaf('one')]));
    assert.equal(calls, 1); assert.equal(s.h.owner.status().accepted, 1);
    assert.equal(s.audits[0].coverage, 'INCOMPLETE'); assert.equal(s.audits[0].parserObserved, false); s.h.owner.cancel();
});

test('actual Live registry/trace overflow marks incomplete without suppressing accepted batch', async () => {
    const s = setup('live'); await s.start(); await s.answer(s.payload(Array.from({ length: 1025 }, (_, i) => leaf(i))));
    assert.equal(s.h.owner.status().accepted, 1); assert.equal(s.h.batches[0].length, 1025);
    assert.equal(s.h.requests.length, 1); assert.equal(s.h.injections.length, 1);
    const a = s.audits[0]; assert.equal(a.outcome, 'ACCEPTED'); assert.equal(a.acceptedOrigin, null);
    assert.equal(a.parser.normalizedOutputs, 1025); assert.equal(a.parser.slots.length, 1024);
    assert.equal(a.coverage, 'INCOMPLETE'); assert.equal(a.occurrences, null);
    assert.equal(s.port.observationStatus().exhausted, true); s.h.owner.cancel();
});

test('observer property failure is evidence failure only', async () => {
    const s = setup('live', { configure(config) {
        Object.defineProperty(config.provenance, 'onParserAudit', { get() { throw Error('observer unavailable'); } });
    } });
    await s.start(); await s.answer(s.payload([leaf('actual')]));
    assert.equal(s.h.owner.status().accepted, 1); assert.equal(s.h.batches[0].length, 1);
    assert.ok(s.port.observationStatus().faults.includes('PARSER_AUDIT_INCOMPLETE')); s.h.owner.cancel();
});

test('same-reference normalizer outputs retain separate actual output slots and occurrences', async () => {
    const original = core.ChatMessage.fromRenderer;
    let normalized = 0; const shared = { id: 'same', message: 'fixture', messageType: 'text' };
    core.ChatMessage.fromRenderer = () => { normalized++; return shared; };
    try {
        const s = setup('live'); await s.start(); await s.answer(s.payload([leaf('a'), leaf('b')]));
        const a = s.audits[0]; assert.equal(normalized, 2);
        assert.notEqual(a.occurrences[0], a.occurrences[1]);
        assert.deepEqual(a.parser.slots.map(x => x.outputStart), [0, 1]);
        assert.equal(a.parser.visitedOuterActions, 2); s.h.owner.cancel();
    } finally { core.ChatMessage.fromRenderer = original; }
});

test('missing actions are UNKNOWN, not a verified observed empty list', async () => {
    const s = setup('live'); await s.start(); const p = s.payload([]);
    delete p.continuationContents.liveChatContinuation.actions; await s.answer(p);
    const a = s.audits[0]; assert.equal(s.h.owner.status().accepted, 1);
    assert.equal(a.parser.state, 'UNKNOWN'); assert.equal(a.parser.reason, 'MISSING_ACTIONS');
    assert.equal(a.parser.projection, null); assert.equal(a.coverage, 'INCOMPLETE'); s.h.owner.cancel();
});

test('abort with never-settling transport reports unobserved audit immediately, late finalizer cannot duplicate', async () => {
    const s = setup('live'); await s.start(); s.h.owner.cancel();
    assert.equal(s.audits.length, 1); const a = s.audits[0];
    assert.equal(a.outcome, 'ABORTED'); assert.equal(a.parserObserved, false); assert.equal(a.parser, null);
    assert.equal(a.acceptedOrigin, null); assert.equal(a.coverage, 'INCOMPLETE');
    await s.answer(s.payload([leaf('late')])); assert.equal(s.audits.length, 1);
    assert.equal(s.h.owner.status().accepted, 0); assert.equal(s.h.requests.length, 1);
});

test('abort inside parser getter snapshots actual prefix and never certifies unvisited tail', async () => {
    const s = setup('live'); await s.start();
    const canceling = { addChatItemAction: { item: { liveChatTextMessageRenderer: {
        get authorName() { s.h.owner.cancel(); return {}; }, message: { runs: [] }
    } } } };
    await s.answer(s.payload([leaf('prefix'), canceling, leaf('tail')]));
    assert.equal(s.audits.length, 1); const a = s.audits[0];
    assert.equal(a.outcome, 'ABORTED'); assert.equal(a.parser.state, 'RUNNING');
    assert.equal(a.parser.visitedLeafActions, 2); assert.equal(a.parser.completedLeafActions, 1);
    assert.equal(a.parser.unknownTail, true); assert.equal(a.parser.projection, null);
    assert.equal(a.coverage, 'INCOMPLETE'); assert.equal(a.acceptedOrigin, null);
});

test('Live trace and slot observation remain absent from production globals', () => {
    const window = {};
    vm.runInNewContext(fs.readFileSync(require.resolve('../src/chat-read-core'), 'utf8'), { window, URL });
    assert.equal(window.LiveFlowChatReadCore.createLiveParserTrace, undefined);
    assert.equal(window.LiveFlowChatReadCore.extractLiveChatMessagesWithTrace, undefined);
    assert.equal(window.LiveFlowChatReadCore.createReplayParserTrace, undefined);
    assert.equal(window.LiveFlowChatReadCore.extractReplayChatMessagesWithTrace, undefined);
    const t = core.createLiveParserTrace();
    core.extractLiveChatMessagesWithTrace(response([leaf('private-id')]), t);
    assert.equal(JSON.stringify(t.snapshot()).includes('private-id'), false);
    assert.deepEqual(Object.keys(window), ['LiveFlowChatReadCore']);
});
