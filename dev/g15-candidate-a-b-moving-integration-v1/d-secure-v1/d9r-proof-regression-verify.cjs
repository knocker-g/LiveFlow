'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const vm = require('node:vm');

function replaceOnce(source, before, after) {
    assert.equal(source.split(before).length, 2, 'fixture anchor changed: ' + before);
    return source.replace(before, () => after);
}

async function compareOriginal() {
    const file = path.resolve('test/parser-ticket-audit.test.js');
    const local = new Module(file, module);
    local.filename = file;
    local.paths = Module._nodeModulePaths(path.dirname(file));
    let source = fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n').split("for (const mode of ['live', 'replay'])")[0];
    source = replaceOnce(source, 'config.provenance.onParserAudit = event =>',
        'config.provenance.onParserAudit = (event, proof) =>');
    source = replaceOnce(source, 'audits.push(event); if (options.receive) options.receive(event, h);',
        'audits.push(event); reads.push(proof); if (options.receive) options.receive(event, h, proof, port);');
    local._compile(source + '\nmodule.exports = {setup, leaf};', file);
    const {setup, leaf} = local.exports, rows = [];
    for (const mode of ['live', 'replay']) {
        for (const fault of ['none', 'throw', 'reentry', 'both']) {
            const callbacks = [];
            const s = setup(mode, {receive(event, h, proof, port) {
                const row = {phase: h.owner.status().phase, delivery: port.isProofDelivering(),
                    receipt: port.recognizeAuditProof(proof)?.state, accepted: event.ticket.accepted,
                    local: h.owner.localReadExit.status()};
                callbacks.push(row);
                if (fault === 'reentry' || fault === 'both') {
                    row.cancel = h.owner.cancel();
                    assert.equal(row.cancel, false);
                    row.phaseAfterCancel = h.owner.status().phase;
                }
                if (fault === 'throw' || fault === 'both') throw Error('receiver');
            }});
            await s.start();
            await s.answer(s.payload([leaf('one')]));
            const {phase, reason, attempts, accepted, inFlight} = s.h.owner.status();
            const [event] = s.audits;
            const final = s.port.recognizeAuditProof(s.reads[0]);
            assert.equal(callbacks.length, 1);
            assert.equal(callbacks[0].receipt, 'PENDING');
            assert.equal(accepted, 1);
            assert.equal(s.h.requests.length, 1);
            rows.push({mode, fault, callbacks, phase, reason, attempts, accepted, inFlight,
                requests: s.h.requests.length, final: final?.state, outcome: event.outcome, coverage: event.coverage,
                faults: [...s.port.observationStatus().faults], local: s.h.owner.localReadExit.status()});
            s.h.owner.cancel();
        }
    }
    for (const mode of ['live', 'replay']) {
        for (const shape of ['omitted', 'empty']) {
            const s = setup(mode);
            const p = s.payload([]);
            const chat = p.continuationContents.liveChatContinuation;
            if (shape === 'omitted') delete chat.actions;
            else chat.actions = [];
            await s.start();
            await s.answer(p);
            const [event] = s.audits;
            const final = s.port.recognizeAuditProof(s.reads[0]);
            const report = auditScalars(event, final?.state);
            if (shape === 'omitted') {
                assert.equal(report.actionInput, null);
                assert.notEqual(report.final, 'FINAL_DELIVERED');
                assert.equal(s.h.owner.status().accepted, mode === 'live' ? 1 : 0);
            } else {
                assert.equal(report.final, 'FINAL_DELIVERED');
                assert.equal(report.visited, 0);
                assert.equal(report.originExact, true);
            }
            rows.push({mode, shape, accepted: s.h.owner.status().accepted, ...report});
            s.h.owner.cancel();
        }
    }
    console.log(JSON.stringify(rows));
}

const dev = path.resolve('dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1');

function dFixture() {
    const {createShell} = require(path.join(dev, 'd9-test.cjs'));
    const helper = require(path.join(dev, 'd9r-identity-test.cjs'));
    const base = require(path.join(dev, 'd9r-proof-lifecycle-reader.cjs'));
    const reader = helper.withPrivateInspection({createReader(options) {
        const selected = base.createReader(options);
        const file = 'src/production-content.js';
        const auditHooked = replaceOnce(selected.read(file),
            "onParserAudit: (_event,value) => proof('audit',value)",
            "onParserAudit: (event,value) => { proof('audit',value); realm.fixtureAudit(event,value,owner,ownerPort); }");
        selected.virtual[file] = replaceOnce(auditHooked,
            '    onDisposition(identity, event, value) {',
            '    onDisposition(identity, event, value) {\n            realm.fixtureDisposition?.(identity);');
        return selected;
    }});
    return {shell: createShell(reader), ...helper};
}

async function dPath() {
    const {shell, start, answer} = dFixture(), rows = [];
    for (const fault of ['throw', 'reentry', 'both']) {
        let pending, event, receipt, cancel, count = 0, terminalInReceiver, localDuring, exactBatch;
        const t = await start(shell, {configureTimers(realm) {
            realm.fixtureDisposition = identity => { exactBatch = identity; };
            realm.fixtureAudit = (e, proof, owner, port) => {
                if (count++) return;
                event = e; receipt = proof; pending = port.recognizeAuditProof(proof)?.state;
                localDuring = owner.localReadExit.status();
                if (fault !== 'throw') {
                    cancel = owner.cancel();
                    terminalInReceiver = owner.status().phase;
                    owner.synchronize();
                }
                if (fault !== 'reentry') throw Error('fixture receiver failure');
            };
        }});
        const a = t.captures[0].devMeta();
        await answer(t, 0);
        assert.equal(count, 1);
        assert.equal(event.outcome, 'ACCEPTED');
        assert.equal(pending, 'PENDING');
        assert.ok(exactBatch, 'real Content disposition supplied an exact old batch');
        const after = a.owner.status(), final = a.ownerPort.recognizeAuditProof(receipt)?.state;
        assert.equal(final, fault === 'reentry' ? 'UNKNOWN' : 'FAILED');
        if (fault !== 'throw') {
            assert.equal(cancel, false);
            assert.notEqual(terminalInReceiver, 'TERMINAL');
            assert.equal(after.phase, 'TERMINAL');
            assert.equal(after.reason, 'CANCELLED');
        }
        const animationCount = t.animations.length;
        const response = a.owner.localReadExit.status();
        const faults = [...a.collector.snapshot().faults];
        await t.go('BBBBBBBBBBB', 300);
        await t.advance(3000);
        const retired = a.ownerPort.readLifetime();
        const published = t.animations.length;
        const scopes = a.view.status().scopes.map(({terminal, pendingProof}) => ({terminal, pendingProof}));
        rows.push({fault, pending, final, cancel, terminalInReceiver, localDuring,
            phase: after.phase, reason: after.reason, attempts: after.attempts, accepted: after.accepted,
            response, faults, registryFaults: [...a.registry.status().faults], retired: retired.phase,
            retirement: a.devClosure.receipt() === null ? 'NO_RECEIPT' : 'RECEIPT',
            localAfter: a.owner.localReadExit.status(), scopes, data: t.h.injections.length,
            read: t.h.requests.length, accounting: t.accountingRows(), animationCount, published,
            publicMessages: t.publications.length, diagnostics: [...new Set(t.logs.filter(x =>
                ['RETIREMENT', 'COLLECTOR_REJECTION'].includes(x[2])).map(x => x[4]))]});
        assert.equal(retired.phase, 'TERMINAL');
        assert.equal(a.ownerPort.isCurrent(exactBatch), false);
        assert.equal(a.devClosure.receipt(), null);
        assert.equal(t.h.injections.length, 1, 'no successor DATA without Full-L1');
        assert.equal(t.h.requests.length, 1);
        assert.equal(t.accountingRows().filter(row => row.kind === 'READ' && row.state === 'SPENT').length, 1);
        assert.equal(t.publications.length, 0);
        assert.equal(published, animationCount, 'no old animation after navigation');
    }
    console.log(JSON.stringify(rows));
}

function auditScalars(event, final) {
    assert.ok(event, 'expected genuine Owner audit');
    const {parser, acceptedOrigin, ticket} = event;
    return {final, outcome: event.outcome, coverage: event.coverage, observed: event.parserObserved,
        actionInput: parser?.actionInput ?? null, state: parser?.state ?? null,
        visited: parser?.visitedLeafActions ?? null, outer: parser?.outerActionCount ?? null,
        outputs: parser?.normalizedOutputs ?? null, projection: parser?.projection ?? null,
        occurrences: event.occurrences?.length ?? null, originExact: Boolean(acceptedOrigin &&
            acceptedOrigin.ticket === ticket && acceptedOrigin.owner === event.owner &&
            acceptedOrigin.document === event.document && acceptedOrigin.binding === event.binding)};
}

async function cursorBoundary() {
    const {shell, start} = dFixture(), rows = [];
    for (const shape of ['omitted', 'empty', 'null', 'wrong-type', 'bad-continuation']) {
        let receipt, event, count = 0;
        const t = await start(shell, {configureTimers(realm) {
            realm.fixtureAudit = (e, proof) => { event = e; receipt = proof; count++; };
        }});
        const {owner, ownerPort} = t.captures[0].devMeta();
        const payload = t.h.livePayload('fixture-next');
        const chat = payload.continuationContents.liveChatContinuation;
        if (shape === 'omitted' || shape === 'bad-continuation') delete chat.actions;
        if (shape === 'empty') chat.actions = [];
        if (shape === 'null') chat.actions = null;
        if (shape === 'wrong-type') chat.actions = {};
        if (shape === 'bad-continuation') chat.continuations[0].timedContinuationData.continuation = '';
        await t.h.answer(0, payload);
        await t.flush();
        assert.equal(count, 1);
        const row = {shape, accepted: owner.status().accepted, reason: owner.status().reason,
            ...auditScalars(event, ownerPort.recognizeAuditProof(receipt)?.state)};
        if (shape === 'omitted' || shape === 'empty') {
            assert.equal(row.final, 'FINAL_DELIVERED');
            assert.equal(row.coverage, 'COMPLETE');
            assert.equal(row.actionInput, shape === 'omitted' ? 'OMITTED' : null);
            assert.equal(row.originExact, true);
            assert.deepEqual([row.outer, row.visited, row.outputs, row.occurrences], [0, 0, 0, 0]);
            assert.deepEqual(Object.values(row.projection), [0, 0, 0, 0]);
        } else {
            assert.notEqual(row.final, 'FINAL_DELIVERED');
            assert.equal(row.actionInput, null);
            assert.equal(row.projection, null);
        }
        if (shape === 'bad-continuation') {
            assert.equal(row.accepted, 0);
            assert.equal(row.observed, false);
            assert.equal(row.originExact, false);
        }
        assert.equal(t.h.requests.length, 1);
        assert.equal(t.animations.length, 0);
        rows.push(row);
    }
    const reader = require(path.join(dev, 'd9r-proof-lifecycle-reader.cjs')).createReader({b2: true, diagnostics: true});
    const context = {module: {exports: {}}};
    vm.runInNewContext(reader.read('src/chat-read-core.js'), context);
    const core = context.module.exports;
    const leaf = {addChatItemAction: {item: {liveChatTextMessageRenderer: {id: 'fixture', message: {runs: [{text: 'fixture'}]}}}}};
    for (const [shape, chat] of [
        ['own-undefined', {actions: undefined}],
        ['inherited-undefined', Object.create({actions: undefined})],
        ['inherited-array', Object.create({actions: [leaf]})]
    ]) {
        const trace = core.createLiveParserTrace({countOmittedLiveActions: true});
        core.extractLiveChatMessagesWithTrace({continuationContents: {liveChatContinuation: chat}}, trace);
        const {actionInput, state, visitedLeafActions: visited, projection} = trace.snapshot();
        assert.equal(actionInput, undefined);
        assert.equal(state, shape === 'inherited-array' ? 'COMPLETE' : 'UNKNOWN');
        assert.equal(visited, shape === 'inherited-array' ? 1 : 0);
        const json = JSON.parse(JSON.stringify(chat));
        assert.equal('actions' in json, false);
        rows.push({shape, actionInput: null, state, visited, projection, jsonReachableAsGiven: false});
    }
    console.log(JSON.stringify(rows));
}

async function delayedSuccessor() {
    const {shell, start, answer} = dFixture();
    let release;
    const t = await start(shell, {configureTimers(realm) {
        realm.fixtureAudit = () => {};
    }});
    await answer(t, 0);
    t.animations[0].resolve();
    await t.flush();
    const execute = t.h.api.scripting.executeScript;
    t.h.api.scripting.executeScript = async args => {
        const result = await execute(args);
        return new Promise(resolve => { release = () => resolve(result); });
    };
    await t.go('BBBBBBBBBBB', 200);
    assert.equal(t.h.injections.length, 2);
    assert.equal(typeof release, 'function');
    const media = t.h.f.value(t.h.r.video);
    media.readyState = 1;
    t.emit('canplay');
    await t.flush();
    release();
    t.h.api.scripting.executeScript = execute;
    await t.flush();
    media.readyState = 4;
    t.emit('canplay');
    await t.advance(3000);
    const reasons = [...new Set(t.logs.map(row => row[4]))];
    const outcome = {data: t.h.injections.length, read: t.h.requests.length,
        animations: t.animations.length, aRetired: reasons.includes('RETIREMENT_COMPLETED'),
        validExtractions: t.logs.filter(row => row[4] === 'EXTRACT_VALID').length,
        stale: reasons.includes('STALE_GENERATION'), spent: reasons.includes('ATTEMPT_ALREADY_USED'),
        accounting: t.accountingRows()};
    assert.equal(outcome.aRetired, true);
    assert.deepEqual([outcome.data, outcome.read, outcome.animations], [2, 1, 1]);
    assert.equal(outcome.stale, true);
    assert.equal(outcome.spent, true);
    assert.equal(outcome.validExtractions, 2);
    console.log(JSON.stringify(outcome));
}

async function transientUnobservablePlayer() {
    const {shell, start, answer} = dFixture();
    const t = await start(shell, {configureTimers(realm) { realm.fixtureAudit = () => {}; }});
    await answer(t, 0);
    t.animations[0].resolve();
    await t.flush();
    const a = t.captures[0].devMeta();
    const queries = t.h.f.value(t.h.f.watch).queries;
    const selector = '#movie_player, .html5-video-player';
    const saved = queries[selector];
    assert.deepEqual(saved, [t.h.r.player]);
    queries[selector] = [];
    t.emit('canplay');
    await t.flush();
    const hidden = {phase: a.owner.status().phase, reason: a.owner.status().reason, read: t.h.requests.length};
    queries[selector] = saved;
    t.emit('canplay');
    await t.advance(3000);
    const reasons = [...new Set(t.logs.map(row => row[4]))];
    const restored = {data: t.h.injections.length, read: t.h.requests.length,
        phase: a.owner.status().phase, moving: t.animations.length,
        blockedBySpent: reasons.includes('ATTEMPT_ALREADY_USED'),
        playerNotUnique: reasons.includes('PLAYER_NOT_UNIQUE')};
    assert.equal(hidden.phase, 'TERMINAL');
    assert.equal(restored.playerNotUnique, true);
    assert.equal(restored.blockedBySpent, true);
    assert.deepEqual([restored.data, restored.read, restored.moving], [1, 1, 1]);
    console.log(JSON.stringify({hidden, restored}));
}

const run = process.argv.includes('--original') ? compareOriginal :
    process.argv.includes('--cursor') ? cursorBoundary :
    process.argv.includes('--spa-r1') ? delayedSuccessor :
    process.argv.includes('--spa-r2') ? transientUnobservablePlayer : dPath;
run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
