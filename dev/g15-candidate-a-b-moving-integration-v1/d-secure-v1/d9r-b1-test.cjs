'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {runInNewContext} = require('node:vm');
const {createShell, ports} = require('./d9-test.cjs');
const {inject} = require('./d5-test.cjs');
const {fixtureIDB} = require('./accounting-idb-fixture.cjs');
const reader = require('./d9r-source-lifecycle-reader.cjs');
const A = 'target', B = 'BBBBBBBBBBB', C = 'CCCCCCCCCCC';
const LAG = 'PREDECESSOR_TARGET_LAG';
const b1 = process.env.LIVEFLOW_B1_BASELINE !== '1';
const shell = createShell({createReader: options => reader.createReader({...options, b1})});

async function start({drop, predecessor, wrongRoute = false} = {}) {
    let main = A, pairs, idb;
    const reasons = [];
    const t = await shell({b2: true, diagnostics: true,
        consoleFor: () => Object.fromEntries(['log', 'info', 'warn', 'error'].map(level => [
            level, (label, actor, stage, result, reason) => {
                if (label === 'LF_D1') reasons.push([actor, stage, result, reason]);
            }
        ])),
        configure({h, indexedDB}) {
            idb = indexedDB;
            pairs = ports(h, wrongRoute);
            const connect = h.api.runtime.connect;
            h.api.runtime.connect = options => {
                const port = connect(options), send = port.postMessage;
                port.postMessage = packet => {
                    if (packet.kind === drop) return;
                    if (packet.kind === 'D_DATA' && packet.targetId === B && predecessor) {
                        const {predecessorId, ...request} = packet;
                        send(predecessor === 'absent' ? request : {...request, predecessorId: 'e'.repeat(32)});
                        return;
                    }
                    send(packet);
                };
                return port;
            };
            inject(h, ({root, watch}) => {
                if (main === null) root.data = null;
                else watch.currentVideoEndpoint.watchEndpoint.videoId = main;
            });
        }
    });
    function messages(kind) { return pairs.flatMap(pair => pair.sent.filter(row => row.kind === kind)); }
    const row = id => [...idb.rows.values()].find(value => value.kind === 'DATA' && value.generation === id);
    return {...t, pairs, idb, row, reasons, messages,
        setMain(value) { main = value; },
        async tick(at) { t.h.advanceClock(at); await t.flush(); },
        async cue(at) { t.h.advanceClock(at); t.emit('yt-page-data-updated'); await t.flush(); },
        async go(target, at) {
            t.emit('yt-navigate-start');
            t.show(target);
            t.h.advanceClock(at);
            t.emit('yt-page-data-updated');
            await t.flush();
        },
        lag() { return pairs.flatMap(pair => pair.replies).find(packet => packet.disposition === LAG); },
        begunFor(id) {
            return messages('D_ACCOUNT').filter(packet => packet.generation === id && ['CLAIM','BEGIN'].includes(packet.action));
        }
    };
}

async function beginB(t, holdResult = false) {
    if (t.h.requests.length) await t.h.answer(0, t.h.livePayload());
    await t.flush();
    let release;
    if (holdResult) {
        const pair = t.pairs[0], send = pair.worker.postMessage;
        pair.worker.postMessage = packet => {
            if (packet.kind !== 'D_RESULT') return send(packet);
            release = () => { pair.worker.postMessage = send; send(packet); };
        };
    }
    await t.go(B, 200);
    const initial = t.messages('D_DATA').find(request => request.targetId === B);
    assert.ok(initial, 'expected initial successor DATA');
    return {initial, release: () => { assert.equal(typeof release, 'function'); release(); }};
}

test('A private predecessor mismatch is spent, never offered, and needs one later Source cue', async () => {
    const t = await start();
    const {initial, release} = await beginB(t, true);
    const predecessor = t.messages('D_SOURCE_ADMITTED')[0];
    assert.equal(initial.predecessorId, predecessor.generation);
    assert.ok(t.messages('D_SOURCE_REVOKED').some(row => row.generation === predecessor.generation));
    assert.equal(t.row(initial.operationId)?.result, LAG);
    await t.cue(300); // Before Content receives classification; cannot open recovery.
    t.pairs[0].late({kind: 'D_BUDGET_WAKE', budget: 'DATA'});
    await t.flush();
    // Release durable result only after early cue and budget wake.
    const pair = t.pairs[0];
    const withheld = pair.replies.filter(row => row.operationId === initial.operationId);
    assert.equal(withheld.length, 0);
    release();
    await t.flush();
    assert.equal(t.lag().result, null);
    assert.deepEqual(Object.keys(t.lag()).sort(), ['disposition','kind','operationId','result','route']);
    t.setMain(B);
    await t.tick(440);
    t.pairs[0].late({kind: 'D_BUDGET_WAKE', budget: 'DATA'});
    t.pairs[0].late(t.lag());
    await t.flush();
    assert.equal(t.h.injections.length, 2);
    assert.equal(t.h.requests.length, 1);
    assert.equal(t.begunFor(initial.operationId).length, 0);
    assert.ok(!t.messages('D_SOURCE_ADMITTED').some(row => row.generation === initial.operationId));
    await t.cue(500);
    const recovery = t.messages('D_DATA').filter(row => row.targetId === B).at(-1);
    assert.notEqual(recovery.operationId, initial.operationId);
    assert.equal(recovery.sourceId, initial.operationId);
    assert.equal(t.row(initial.operationId).followed, true);
    assert.equal(t.row(recovery.operationId).result, 'READY');
    assert.equal(t.h.injections.length, 3);
    await t.cue(501);
    assert.equal(t.h.injections.length, 3);
    assert.equal(t.h.requests.length, 1); // The ordinary READ cadence still owns dispatch.
    await t.tick(1300);
    await t.h.answer(1, t.h.livePayload());
    await t.flush();
    assert.equal(t.captures[1].devMeta().renderer.devState().activeDanmaku.size, 1);
});

for (const [first, second, label] of [
    [A, A, 'same mismatch and early cue before hydration'],
    [A, null, 'lag then absent data'],
    [null, A, 'absent data then mismatch'],
    [A, 'unknown', 'lag then unknown extraction completion']
]) test('Recovery shares one follow-up: ' + label, async () => {
    const t = await start();
    t.setMain(first);
    const {initial} = await beginB(t);
    if (second === 'unknown') {
        t.h.api.scripting.executeScript = async request => {
            t.h.injections.push(request);
            throw Error('fixture unknown extraction');
        };
    } else t.setMain(second);
    await t.cue(350);
    const recovery = t.messages('D_DATA').filter(row => row.targetId === B).at(-1);
    assert.notEqual(recovery.operationId, initial.operationId);
    assert.equal(t.row(initial.operationId).followed, true);
    assert.equal(t.row(recovery.operationId).result, second === 'unknown' ? 'RESERVED' : 'DENIED');
    t.setMain(B);
    await t.cue(600);
    await t.cue(1000);
    assert.equal(t.h.injections.length, 3);
    assert.equal(t.h.requests.length, 1);
    assert.equal(t.begunFor(recovery.operationId).length, 0);
});

for (const [drop, label] of [['D_SOURCE_REVOKED','explicit revoke'], ['D_SOURCE_ADMITTED','Worker admission']])
    test('Existing offer or Content claim alone cannot stand in for ' + label, async () => {
        const t = await start({drop});
        const {initial} = await beginB(t);
        assert.equal(t.lag(), undefined);
        assert.equal(t.row(initial.operationId).result, 'DENIED');
        const reads = t.h.requests.length;
        t.setMain(B);
        await t.cue(380);
        assert.equal(t.h.injections.length, 2);
        assert.equal(t.h.requests.length, reads);
    });

for (const predecessor of ['absent', 'foreign']) test('Worker refuses lag without its exact predecessor: ' + predecessor, async () => {
    const t = await start({predecessor});
    const {initial} = await beginB(t);
    assert.equal(t.lag(), undefined);
    assert.equal(t.row(initial.operationId).result, 'DENIED');
    t.setMain(B);
    await t.cue(380);
    assert.equal(t.h.injections.length, 2);
    assert.equal(t.begunFor(initial.operationId).length, 0);
});

for (const wrongRoute of [false, true]) test('Port replacement invalidates lag eligibility; changed Document also rejects route: ' +
    wrongRoute, async () => {
    const t = await start({wrongRoute});
    const {initial} = await beginB(t);
    assert.ok(t.lag());
    t.pairs[0].client.disconnect();
    await t.flush();
    t.setMain(B);
    await t.cue(380);
    assert.equal(t.h.injections.length, 2);
    assert.equal(t.h.requests.length, 1);
    assert.equal(t.row(initial.operationId).followed, false);
    if (!wrongRoute) {
        t.pairs[1].client.postMessage({kind: 'D_DATA', sourceId: initial.operationId,
            operationId: 'b'.repeat(32), targetId: B});
        await t.flush();
        assert.equal(t.h.injections.length, 2);
    }
});

test('Media WAIT prevents new lag recovery and same-source READY permits it', async () => {
    const t = await start();
    await beginB(t);
    assert.ok(t.lag());
    const player = t.h.f.value(t.h.r.player);
    player.classes.add('ad-showing');
    t.setMain(B);
    await t.cue(350);
    assert.equal(t.h.injections.length, 2);
    player.classes.delete('ad-showing');
    t.emit('canplay');
    await t.tick(500);
    assert.equal(t.h.injections.length, 3);
});

test('Rapid A→B→C cannot carry A eligibility or B parent into C; observed ABA uses a fresh source', async () => {
    const t = await start();
    const {initial} = await beginB(t);
    assert.ok(t.lag());
    await t.go(C, 380);
    const c = t.messages('D_DATA').find(row => row.targetId === C);
    assert.ok(c);
    assert.equal(c.predecessorId, undefined);
    assert.notEqual(c.sourceId, initial.operationId);
    assert.equal(t.row(c.operationId).result, 'DENIED');
    await t.go(A, 600);
    const currentA = t.messages('D_DATA').filter(row => row.targetId === A).at(-1);
    assert.notEqual(currentA.operationId, t.messages('D_SOURCE_ADMITTED')[0].generation);
    assert.equal(currentA.predecessorId, undefined);
    assert.equal(t.row(initial.operationId).followed, false);
});

function durableFixture() {
    const db = fixtureIDB(), module = {exports: {}};
    const source = reader.createReader({diagnostics: true,b2: true,b1}).read('src/persistent-store.cjs');
    runInNewContext(source, {module});
    let at = 0;
    const route = tabId => ({tabId, frameId: 0, documentId: 'a'.repeat(32)});
    function request(marker, parent = marker, tab = 1, targetId = B) {
        return {route: route(tab), operationId: marker.repeat(32), sourceId: parent.repeat(32), targetId};
    }
    return {db, request, tick(value) { at = value; }, store(incarnation) {
        return module.exports.createPersistentStore({indexedDB: db, now: () => at, incarnation});
    }, finish(store, req, result) { return store.finishData({...req, result, completedAt: at}); }};
}

test('One durable shared debit for either recovery reason, with slot and cadence unchanged', async () => {
    for (const reason of [LAG, 'SOURCE_NOT_READY']) {
        const f = durableFixture(), store = f.store('one'), first = f.request('1');
        const second = {...f.request('2','1'), allowPredecessorLag: true};
        const third = {...f.request('3','1'), allowPredecessorLag: true};
        const peer = f.request('4','4',2);
        assert.equal(await store.data(first), 'COMMITTED');
        assert.equal(await store.data(peer), 'DATA_SLOT_BUSY');
        assert.equal(await f.finish(store,first,reason), 'COMMITTED');
        assert.equal(await store.bound(first.route,first.operationId).claim({key:'fixture'}), 'UNKNOWN_DENY');
        f.tick(99);
        assert.equal(await store.data(second), 'DATA_CADENCE_WAIT');
        f.tick(100);
        assert.deepEqual(await Promise.all([store.data(second),store.data(third)]), ['COMMITTED','RECOVERY_EXHAUSTED']);
        assert.equal(await store.data(peer), 'DATA_SLOT_BUSY');
        assert.equal(await f.finish(store,second,'SOURCE_NOT_READY'), 'COMMITTED');
        f.tick(200);
        assert.equal(await store.data({...f.request('5','2'), allowPredecessorLag: true}), 'RECOVERY_EXHAUSTED');
        assert.equal(await store.data(second), 'ALREADY_SPENT');
        assert.equal(await store.data(peer), 'COMMITTED');
    }
});

test('Fresh Worker has no same-Port lag proof; durable row alone cannot authorize recovery', async () => {
    const f = durableFixture(), store = f.store('old'), first = f.request('1');
    assert.equal(await store.data(first), 'COMMITTED');
    assert.equal(await f.finish(store,first,LAG), 'COMMITTED');
    const reopened = f.store('new');
    f.tick(100);
    assert.equal(await reopened.data(f.request('2','1')), 'RECOVERY_EXHAUSTED');
    assert.equal(await reopened.data(first), 'ALREADY_SPENT');
    assert.equal([...f.db.rows.values()].find(row => row.generation === first.operationId).followed, false);
});

test('Lost eligibility settlement acknowledgement does not grant another DATA or READ', async () => {
    const f = durableFixture(), store = f.store('one'), first = f.request('1');
    assert.equal(await store.data(first), 'COMMITTED');
    f.db.loseNext();
    assert.equal(await f.finish(store,first,LAG), 'UNKNOWN_DENY');
    assert.equal(await store.data(f.request('2','1')), 'RECOVERY_EXHAUSTED');
    assert.equal(await store.data(first), 'ALREADY_SPENT');
    assert.equal(await store.bound(first.route,first.operationId).claim({key:'fixture'}), 'UNKNOWN_DENY');
});
