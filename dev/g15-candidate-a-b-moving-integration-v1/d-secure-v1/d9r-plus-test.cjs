'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {runInNewContext} = require('node:vm');
const {createShell, ports} = require('./d9-test.cjs');
const {inject} = require('./d5-test.cjs');
const {liveWitness} = require('./d7-test.cjs');
const {fixtureIDB} = require('./accounting-idb-fixture.cjs');

const red = process.argv.includes('--red');
const reader = require(red ? './d9r-reader.cjs' : './d9r-plus-reader.cjs');
const shell = createShell(reader);
const reasons = ['absent root', 'absent data', 'null', 'undefined'];
async function start(fault, {secondFault, wrongTarget, setup, observePort = false} = {}) {
    let faultNow = fault;
    let target = 'target', pairs;
    const t = await shell({b2: true, diagnostics: true, configure({h}) {
        if (observePort) pairs = ports(h);
        inject(h, args => {
            const player = liveWitness(args);
            args.watch.currentVideoEndpoint.watchEndpoint.videoId = wrongTarget ?? target;
            player.videoDetails.videoId = wrongTarget ?? target;
            if (faultNow === 'absent root') args.world.document.querySelector = () => null;
            if (faultNow === 'absent data') delete args.root.data;
            if (faultNow === 'null') args.root.data = null;
            if (faultNow === 'undefined') args.root.data = undefined;
            if (faultNow === 'invalid type') args.root.data = 'fixture-invalid';
            if (faultNow === 'invalid mode') args.chat.isReplay = 'fixture-invalid';
            if (faultNow === 'accessor') Object.defineProperty(args.root, 'data', {get() { throw Error('fixture'); }});
            if (faultNow === 'exception') args.world.document.querySelector = () => { throw Error('fixture'); };
        });
        if (fault === 'transport') h.api.scripting.executeScript = async () => { throw Error('fixture'); };
        setup?.(h);
    }});
    return {...t, pairs, async ready(clock = 100) {
        faultNow = secondFault;
        t.h.advanceClock(clock);
        t.emit('yt-page-data-updated');
        t.emit('yt-page-data-updated');
        await t.flush();
    }, async visit(next, clock, nextFault) {
        faultNow = nextFault;
        t.emit('yt-navigate-start');
        target = next;
        t.show(next);
        t.h.advanceClock(clock);
        t.emit('yt-page-data-updated');
        await t.flush();
    }};
}

for (const reason of reasons) test('Recovery after ' + reason, async () => {
    const t = await start(reason);
    assert.equal(t.h.injections.length, 1);
    assert.equal(t.h.requests.length, 0);
    await t.ready(99);
    assert.equal(t.h.injections.length, 1, 'no extraction before cadence');
    t.h.advanceClock(100);
    await t.flush(); // The budget wake alone must advance an already-eligible wait.
    assert.equal(t.h.injections.length, 2);
    assert.equal(t.h.requests.length, 1);
    await t.h.answer(0, t.h.livePayload('fixture-next'));
    await t.flush();
    assert.equal(t.captures[0].devMeta().renderer.devState().activeDanmaku.size, 1);
    assert.deepEqual(t.accountingRows().map(row => row.kind), ['DATA', 'DATA', 'READ']);
});

test('Recovery does not chain', async () => {
    const t = await start('null', {secondFault: 'null'});
    await t.ready();
    await t.ready(500);
    assert.equal(t.h.injections.length, 2);
    assert.equal(t.h.requests.length, 0);
});

for (const [reason, opts] of [
    ['invalid type'], ['invalid mode'], ['accessor'], ['exception'], ['transport'],
    ['wrong target', {wrongTarget: 'BBBBBBBBBBB'}]
]) test('No recovery after ' + reason, async () => {
    const t = await start(reason, opts);
    await t.ready();
    await t.ready(500);
    assert.equal(t.h.injections.length, reason === 'transport' ? 0 : 1);
    assert.equal(t.h.requests.length, 0);
    assert.equal(t.accountingRows().filter(row => row.kind === 'DATA').length, 1);
});

async function animate(t, index) {
    assert.ok(t.h.requests[index]);
    await t.h.answer(index, t.h.livePayload('fixture-next'));
    await t.flush();
    assert.equal(t.captures[index].devMeta().renderer.devState().activeDanmaku.size, 1);
}

test('Direct Live, A→TOP→B recovery, and ABA use separate DATA operations', async () => {
    const t = await start(undefined, {observePort: true});
    await animate(t, 0);
    await t.visit(null, 500);
    assert.equal(t.h.injections.length, 1);
    await t.visit('BBBBBBBBBBB', 1000, 'null');
    assert.equal(t.h.injections.length, 2);
    assert.equal(t.h.requests.length, 1);
    await t.ready(1100);
    await animate(t, 1);
    // The return to A is a new observed source after normal retirement of B.
    await t.visit('target', 2200);
    await animate(t, 2);
    assert.equal(t.h.injections.length, 4);
    const data = t.pairs[0].sent.filter(row => row.kind === 'D_DATA');
    assert.equal(new Set(data.map(row => row.operationId)).size, 4);
    assert.equal(data[2].sourceId, data[1].operationId);
    assert.equal(data[3].sourceId, data[3].operationId);
});

test('No-debit recovery is dropped on navigation before its cadence', async () => {
    const t = await start('null', {observePort: true});
    await t.ready(25);
    await t.visit('BBBBBBBBBBB', 50);
    assert.equal(t.h.injections.length, 1);
    t.h.advanceClock(100);
    await t.flush();
    await animate(t, 0);
    assert.equal(t.h.injections.length, 2);
    const data = t.pairs[0].sent.filter(row => row.kind === 'D_DATA');
    assert.ok(t.pairs[0].sent.some(row => row.kind === 'D_DATA_CANCEL' && row.operationId === data[1].operationId));
    assert.equal(data.at(-1).operationId, data.at(-1).sourceId);
    assert.equal(t.accountingRows().filter(row => row.kind === 'DATA').length, 2);
});

test('No-debit wait reconnects without inventing a new operation', async () => {
    const t = await start('null', {observePort: true});
    await t.ready(30);
    const wait = t.pairs[0].sent.filter(row => row.kind === 'D_DATA').at(-1);
    const before = t.pairs[0].sent.length;
    for (const hint of ['canplay', 'yt-page-data-updated', 'canplay']) t.emit(hint);
    await t.flush();
    assert.equal(t.pairs[0].sent.length, before);
    t.pairs[0].client.disconnect();
    await t.flush();
    assert.equal(t.pairs.length, 2);
    t.h.advanceClock(100);
    await t.flush();
    await animate(t, 0);
    assert.equal(t.pairs[1].sent.find(row => row.kind === 'D_DATA').operationId, wait.operationId);
    assert.equal(t.h.injections.length, 2);
});

if (!red) test('A later source hint recovers a lost DATA wake for the same no-debit operation', async () => {
    const t = await start('null', {observePort: true});
    await t.ready(25);
    const pair = t.pairs[0], send = pair.worker.postMessage;
    pair.worker.postMessage = packet => {
        if (packet.kind !== 'D_BUDGET_WAKE' || packet.budget !== 'DATA') send(packet);
    };
    t.h.advanceClock(100);
    await t.flush();
    assert.equal(t.h.injections.length, 1);
    t.h.advanceClock(125);
    t.emit('canplay');
    await t.flush();
    await animate(t, 0);
    const data = pair.sent.filter(packet => packet.kind === 'D_DATA');
    assert.equal(data.length, 3);
    assert.equal(data[2].operationId, data[1].operationId);
    assert.equal(t.accountingRows().filter(row => row.kind === 'DATA').length, 2);
});

test('A wrong-target OK result cannot qualify a Worker READ claim', async () => {
    const t = await start(undefined, {wrongTarget: 'BBBBBBBBBBB', observePort: true});
    const pair = t.pairs[0], generation = pair.sent.find(row => row.kind === 'D_DATA').operationId;
    pair.client.postMessage({kind: 'D_SOURCE_ADMITTED', generation, targetId: 'BBBBBBBBBBB', mode: 'live'});
    pair.client.postMessage({kind: 'D_ACCOUNT', generation, action: 'CLAIM', operation: 'fixture-read', requestId: 321});
    await t.flush();
    assert.equal(pair.replies.find(row => row.requestId === 321)?.status, 'UNKNOWN_DENY');
    assert.equal(t.h.requests.length, 0);
    assert.ok(t.accountingRows().every(row => row.kind === 'DATA'));
});

for (const disconnect of [false, true]) test('Late A readiness cannot become B recovery after SPA, disconnect=' + disconnect, async () => {
    let release;
    const t = await start('null', {observePort: true, setup(h) {
        const execute = h.api.scripting.executeScript;
        h.api.scripting.executeScript = async request => {
            const result = await execute(request);
            if (!release) await new Promise(done => { release = done; });
            return result;
        };
    }});
    assert.equal(typeof release, 'function');
    if (disconnect) t.pairs[0].client.disconnect();
    await t.visit('BBBBBBBBBBB', 200);
    assert.equal(t.h.injections.length, 1);
    release();
    await t.flush();
    assert.equal(t.h.requests.length, 0);
    t.h.advanceClock(300);
    await t.flush();
    await animate(t, 0);
    const data = t.pairs.flatMap(pair => pair.sent.filter(row => row.kind === 'D_DATA'));
    assert.ok(data.every(row => row.sourceId === row.operationId));
    assert.equal(t.h.injections.length, 2);
});

test('Worker rejects a direct MAIN SOURCE_NOT_READY envelope', async () => {
    const t = await start(undefined, {setup(h) {
        const execute = h.api.scripting.executeScript;
        h.api.scripting.executeScript = async request => {
            const results = await execute(request);
            results[0].result = {status: 'ERROR', code: 'SOURCE_NOT_READY'};
            return results;
        };
    }});
    await t.ready();
    assert.equal(t.h.injections.length, 1);
    assert.equal(t.h.requests.length, 0);
});

if (!red) test('Worker DATA wakes serialize waiting ports across tabs in FIFO order', async () => {
    let release;
    const targets = [];
    const t = await start(undefined, {observePort: true, setup(h) {
        const execute = h.api.scripting.executeScript;
        h.api.scripting.executeScript = async request => {
            const result = await execute(request);
            targets.push(request.target.tabId);
            if (!release) await new Promise(done => { release = done; });
            result[0].documentId = request.target.documentIds[0];
            return result;
        };
    }});
    function peer(tab, marker) {
        const port = t.h.api.runtime.connect({name: 'lf-d-secure-data-v1'});
        const pair = t.pairs.at(-1);
        pair.worker.sender.tab = {id: tab};
        pair.worker.sender.documentId = marker.repeat(32);
        const packet = {kind: 'D_DATA', operationId: marker.repeat(32), sourceId: marker.repeat(32), targetId: 'target'};
        let waiting = false;
        port.onMessage.addListener(result => {
            if (result.kind === 'D_ROUTE') port.postMessage(packet);
            if (result.kind === 'D_DATA_WAIT') waiting = true;
            if (result.kind === 'D_BUDGET_WAKE' && result.budget === 'DATA' && waiting) {
                waiting = false;
                port.postMessage(packet);
            }
        });
        return pair;
    }
    const first = peer(10, 'a'), second = peer(11, 'b');
    await t.flush();
    assert.deepEqual(targets, [t.pairs[0].worker.sender.tab.id]);
    assert.ok(first.replies.some(result => result.kind === 'D_DATA_WAIT'));
    assert.ok(second.replies.some(result => result.kind === 'D_DATA_WAIT'));
    assert.equal(t.accountingRows().filter(row => row.kind === 'DATA').length, 1);
    release();
    await t.flush();
    t.h.advanceClock(100);
    await t.flush();
    assert.deepEqual(targets.slice(1), [10]);
    t.h.advanceClock(200);
    await t.flush();
    assert.deepEqual(targets.slice(1), [10, 11]);
    assert.ok(first.replies.some(result => result.kind === 'D_RESULT' && result.result?.status === 'OK'));
    assert.ok(second.replies.some(result => result.kind === 'D_RESULT' && result.result?.status === 'OK'));
});

function storeFixture() {
    const module = {exports: {}};
    const source = reader.createReader({diagnostics: true, b2: true}).read('src/persistent-store.cjs');
    runInNewContext(source, {module});
    const db = fixtureIDB();
    let time = 0;
    const restart = incarnation => module.exports.createPersistentStore({indexedDB: db, now: () => time, incarnation});
    const route = tabId => ({tabId, frameId: 0, documentId: 'a'.repeat(32)});
    function op(marker, source = marker, tab = 1, targetId = 'target') {
        return {route: route(tab), operationId: marker.repeat(32), sourceId: source.repeat(32), targetId};
    }
    return {db, restart, op, clock(value) { time = value; }, finish(store, request, result) {
        return store.finishData({...request, result, completedAt: time});
    }};
}

if (!red) {
    test('Strict combined DATA budget: no debit, cross-tab serialization and one recovery', async () => {
        const f = storeFixture(), store = f.restart('worker-A');
        const initial = f.op('1'), next = f.op('2', '1'), other = f.op('3', '3', 2);
        assert.equal(await store.data(initial), 'COMMITTED');
        assert.equal(await store.data(other), 'DATA_SLOT_BUSY');
        assert.equal(await f.finish(store, initial, 'SOURCE_NOT_READY'), 'COMMITTED');
        assert.equal(await store.data(next), 'DATA_CADENCE_WAIT');
        assert.equal([...f.db.rows.values()].filter(row => row.kind === 'DATA').length, 1);
        f.clock(100);
        assert.equal(await store.data(f.op('2', '1', 2)), 'RECOVERY_EXHAUSTED');
        assert.equal(await store.data(f.op('2', '1', 1, 'other')), 'RECOVERY_EXHAUSTED');
        const results = await Promise.all([store.data(other), store.data(next)]);
        assert.deepEqual(results, ['COMMITTED', 'DATA_SLOT_BUSY']);
        assert.equal(await f.finish(store, other, 'READY'), 'COMMITTED');
        f.clock(200);
        assert.equal(await store.data(next), 'COMMITTED');
        assert.equal(await f.finish(store, next, 'SOURCE_NOT_READY'), 'COMMITTED');
        assert.equal(await store.data(f.op('4', '1')), 'RECOVERY_EXHAUSTED');
        assert.equal(await store.data(f.op('4', '2')), 'RECOVERY_EXHAUSTED');
        assert.equal(await store.data(initial), 'ALREADY_SPENT');
        assert.equal(await store.bound(initial.route, initial.operationId).claim({key: 'fixture'}), 'UNKNOWN_DENY');
        assert.equal(await store.bound(next.route, next.operationId).claim({key: 'fixture'}), 'UNKNOWN_DENY');
    });
    test('Restart cannot release an active slot and reobserves a closed cadence', async () => {
        const f = storeFixture(), old = f.restart('worker-A');
        const initial = f.op('1'), next = f.op('2', '1');
        f.clock(5000);
        assert.equal(await old.data(initial), 'COMMITTED');
        const restarted = f.restart('worker-B');
        assert.equal(await f.finish(restarted, initial, 'SOURCE_NOT_READY'), 'UNKNOWN_DENY');
        assert.equal(await restarted.data(f.op('3')), 'DATA_SLOT_BUSY');
        assert.equal(await f.finish(old, initial, 'SOURCE_NOT_READY'), 'COMMITTED');
        f.clock(1);
        const third = f.restart('worker-C');
        assert.equal(await third.data(next), 'DATA_CADENCE_WAIT');
        f.clock(100);
        assert.equal(await third.data(next), 'DATA_CADENCE_WAIT');
        f.clock(101);
        assert.equal(await third.data(next), 'COMMITTED');
    });
    test('An aborted reservation preserves eligibility, and lost commit ACK does not release spent state', async () => {
        const f = storeFixture(), store = f.restart('worker-A');
        const initial = f.op('1'), next = f.op('2', '1');
        assert.equal(await store.data(initial), 'COMMITTED');
        assert.equal(await f.finish(store, initial, 'SOURCE_NOT_READY'), 'COMMITTED');
        f.clock(100);
        f.db.failNext();
        assert.equal(await store.data(next), 'UNKNOWN_DENY');
        assert.equal([...f.db.rows.values()].filter(row => row.kind === 'DATA').length, 1);
        f.db.loseNext();
        assert.equal(await store.data(f.op('3', '1')), 'UNKNOWN_DENY');
        assert.equal(await store.data(f.op('3', '1')), 'ALREADY_SPENT');
        assert.equal(await store.data(next), 'RECOVERY_EXHAUSTED');
        assert.equal(await store.data(f.op('4', '4', 2)), 'DATA_SLOT_BUSY');
    });
    test('Existing v1 ledger stays intact and legacy DATA cannot authorize recovery', async () => {
        const f = storeFixture(), legacy = {exports: {}};
        runInNewContext(require('./d9r-reader.cjs').createReader({diagnostics: true}).read('src/persistent-store.cjs'), {module: legacy});
        const old = legacy.exports.createPersistentStore({indexedDB: f.db, now: () => 0, incarnation: 'previous-build'});
        const initial = f.op('1');
        assert.equal(await old.data(initial), 'COMMITTED');
        const store = f.restart('worker-A');
        assert.equal(await store.data(initial), 'ALREADY_SPENT');
        assert.equal(await store.data(f.op('2', '1')), 'RECOVERY_EXHAUSTED');
        assert.equal(await store.bound(initial.route, initial.operationId).claim({key: 'fixture'}), 'UNKNOWN_DENY');
        assert.equal(await store.data(f.op('3')), 'COMMITTED');
    });
}
