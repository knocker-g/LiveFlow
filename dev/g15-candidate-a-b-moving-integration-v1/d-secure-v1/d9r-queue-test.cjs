'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {createShell} = require('./d9-test.cjs');
const {queueScenario, assertMoving} = require('./d9r-queue-fixture.cjs');
const shell = createShell(require('./d9r-plus-reader.cjs'));

for (const head of ['silent', 'lost', 'cancel', 'disconnect']) {
    test('C moves with a ' + head + ' head', async () => {
        const {t, b, calls, contentTab} = await queueScenario(shell, {head});
        assert.deepEqual(calls, [10, contentTab]);
        await assertMoving(t);
        assert.equal(t.accountingRows().filter(row => row.kind === 'DATA').length, 2);
        assert.equal(b.pair.sent.filter(row => row.kind === 'D_DATA').length, 1);
    });
}

test('Late head waits behind C recovery and reuses its unspent operation', async () => {
    const {t, b, calls, c, contentTab, startAt, releaseC} =
        await queueScenario(shell, {recovery: true, holdContent: true});
    const requests = c.sent.filter(row => row.kind === 'D_DATA');
    assert.equal(requests[1].sourceId, requests[0].operationId);
    assert.equal(requests[2].operationId, requests[1].operationId);
    assert.notEqual(requests[1].operationId, requests[0].operationId);
    b.pair.client.postMessage(b.packet);
    await t.flush();
    assert.equal(b.pair.replies.filter(row => row.kind === 'D_DATA_WAIT').length, 2);
    assert.equal(t.h.requests.length, 0);
    assert.deepEqual(calls, [contentTab, 10, contentTab]);
    releaseC();
    await t.flush();
    await assertMoving(t);
    t.h.advanceClock(startAt + 199);
    await t.flush();
    assert.equal(b.wakes(), 1);
    t.h.advanceClock(startAt + 200);
    await t.flush();
    assert.equal(b.wakes(), 2);
    b.pair.client.postMessage(b.packet);
    await t.flush();
    assert.deepEqual(calls, [contentTab, 10, contentTab, 11]);
    const spent = t.accountingRows().filter(row => row.kind === 'DATA').length;
    assert.equal(spent, 4);
    b.pair.client.postMessage(b.packet);
    await t.flush();
    assert.equal(calls.length, spent);
});
