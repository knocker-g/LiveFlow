'use strict';
const assert = require('node:assert/strict');
const {ports} = require('./d9-test.cjs');
const {inject} = require('./d5-test.cjs');
const {liveWitness} = require('./d7-test.cjs');

async function queueScenario(shell, {recovery = false, head = 'silent', holdContent = false} = {}) {
    let pairs, contentTab, releaseA, releaseC, hydrated = !recovery;
    const calls = [];
    const t = await shell({b2: true, diagnostics: true, initialAd: !recovery, configure({h}) {
        pairs = ports(h);
        contentTab = h.workerPort.sender.tab.id;
        inject(h, args => {
            liveWitness(args);
            if (calls.at(-1) === contentTab && !hydrated) args.root.data = null;
        });
        const execute = h.api.scripting.executeScript;
        h.api.scripting.executeScript = async request => {
            const {tabId, documentIds} = request.target;
            calls.push(tabId);
            const result = await execute(request);
            result[0].documentId = documentIds[0];
            if (tabId === 10) await new Promise(done => { releaseA = done; });
            if (tabId === contentTab && hydrated && holdContent) await new Promise(done => { releaseC = done; });
            return result;
        };
    }});
    function peer(tabId, marker, policy) {
        const client = t.h.api.runtime.connect({name: 'lf-d-secure-data-v1'});
        const pair = pairs.at(-1);
        pair.worker.sender.tab = {id: tabId};
        pair.worker.sender.documentId = marker.repeat(32);
        const id = marker.repeat(32);
        const packet = {kind: 'D_DATA', operationId: id, sourceId: id, targetId: 'target'};
        let wakes = 0;
        const send = pair.worker.postMessage;
        pair.worker.postMessage = message => {
            if (message.kind === 'D_BUDGET_WAKE' && message.budget === 'DATA') {
                wakes++;
                if (policy === 'lost') return;
            }
            send(message);
        };
        client.onMessage.addListener(message => {
            if (message.kind === 'D_ROUTE') client.postMessage(packet);
            if (message.kind !== 'D_BUDGET_WAKE' || message.budget !== 'DATA') return;
            if (policy === 'cancel') client.postMessage({kind: 'D_DATA_CANCEL', operationId: id});
            if (policy === 'disconnect') client.disconnect();
        });
        return {pair, packet, wakes: () => wakes};
    }
    const startAt = recovery ? 100 : 0;
    t.h.advanceClock(startAt);
    peer(10, 'a', 'silent');
    await t.flush();
    assert.equal(typeof releaseA, 'function');
    const b = peer(11, 'b', head);
    await t.flush();
    hydrated = true;
    t.h.f.value(t.h.r.player).classes.delete('ad-showing');
    t.h.f.value(t.h.r.video).readyState = 4;
    t.emit('canplay');
    await t.flush();
    const c = pairs[0];
    assert.ok(b.pair.replies.some(row => row.kind === 'D_DATA_WAIT'));
    assert.ok(c.replies.some(row => row.kind === 'D_DATA_WAIT'));
    assert.deepEqual(calls, recovery ? [contentTab, 10] : [10]);
    assert.equal(t.h.requests.length, 0);
    releaseA();
    await t.flush();
    t.h.advanceClock(startAt + 99);
    await t.flush();
    assert.equal(b.wakes(), 0);
    assert.equal(t.h.requests.length, 0);
    t.h.advanceClock(startAt + 100);
    await t.flush();
    assert.equal(b.wakes(), 1, 'B was offered the next DATA wake');
    assert.ok(c.replies.some(row => row.kind === 'D_BUDGET_WAKE' && row.budget === 'DATA'),
        'the responsive C must receive a wake even when B does not resubmit');
    assert.deepEqual(calls, recovery ? [contentTab, 10, contentTab] : [10, contentTab]);
    return {t, b, c, calls, contentTab, startAt, releaseC};
}

async function assertMoving(t) {
    assert.equal(t.h.requests.length, 1);
    await t.h.answer(0, t.h.livePayload('fixture-next'));
    await t.flush();
    const count = t.launches ? t.launches.filter(name => name === 'liveflow-danmaku').length :
        t.captures[0].devMeta().renderer.devState().activeDanmaku.size;
    assert.equal(count, 1);
    return count;
}

module.exports = {queueScenario, assertMoving};
