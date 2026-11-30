'use strict';
const assert = require('node:assert/strict');
const {inject} = require('./d5-test.cjs');
const {liveWitness} = require('./d7-test.cjs');
const {ports} = require('./d9-test.cjs');
const {queueScenario, assertMoving} = require('./d9r-queue-fixture.cjs');

const count = t => ({
    data: t.h.injections.length, read: t.h.requests.length,
    animations: t.launches.filter(name => name === 'liveflow-danmaku').length
});

async function verify(shell, negativeShell = shell) {
    const results = {}, other = 'BBBBBBBBBBB';
    async function start({wrongTarget = false} = {}) {
        const reasons = new Set();
        let pairs;
        const t = await negativeShell({b2: true, diagnostics: true, configure({h}) {
            pairs = ports(h);
            assert.deepEqual(h.f.value(h.f.watch).queries['ytd-live-chat-frame iframe'], []);
            inject(h, args => {
                const player = liveWitness(args);
                if (wrongTarget) {
                    args.watch.currentVideoEndpoint.watchEndpoint.videoId = other;
                    player.videoDetails.videoId = other;
                }
            });
        }, consoleFor: () => Object.fromEntries(['log', 'info', 'warn', 'error'].map(level =>
            [level, (label, _actor, _stage, _result, reason) => {
                if (label === 'LF_D1') reasons.add(reason);
            }]))});
        return {...t, reasons, pairs};
    }
    {
        const t = await start({wrongTarget: true}), pair = t.pairs[0];
        const operation = pair.sent.find(packet => packet.kind === 'D_DATA').operationId;
        assert.ok(t.reasons.has('DATA_TARGET_MISMATCH'));
        assert.ok(!pair.sent.some(packet => packet.kind === 'D_SOURCE_ADMITTED'));
        pair.client.postMessage({kind: 'D_ACCOUNT', generation: operation, action: 'CLAIM',
            requestId: 999, operation: 'fixture-claim'});
        t.h.advanceClock(1000);
        t.emit('yt-page-data-updated');
        await t.flush();
        assert.equal(pair.replies.find(packet => packet.requestId === 999)?.status, 'UNKNOWN_DENY');
        assert.deepEqual(count(t), {data: 1, read: 0, animations: 0});
        results.wrongTarget = count(t);
    }
    {
        const t = await start();
        assert.equal(t.h.requests.length, 1);
        t.h.advanceClock(1000);
        t.emit('yt-navigate-start');
        t.show(other);
        t.emit('yt-page-data-updated');
        await t.flush();
        assert.ok(t.reasons.has('WAIT_L1') && t.reasons.has('OWNER_PENDING'));
        assert.ok(!t.reasons.has('RETIREMENT_COMPLETED'));
        assert.deepEqual(count(t), {data: 1, read: 1, animations: 0});
        results.fullL1Pending = count(t);
    }
    {
        const t = await start();
        t.h.requests[0].resolve(new Response(new Uint8Array(1048577)));
        await t.flush();
        t.h.advanceClock(1000);
        t.emit('yt-page-data-updated');
        t.emit('canplay');
        await t.flush();
        assert.ok(t.reasons.has('POST_BEGIN_UNKNOWN'));
        assert.deepEqual(t.accountingRows().filter(row => row.kind === 'READ'),
            [{kind: 'READ', state: 'SPENT', stage: 'UNKNOWN', classification: 'EMISSION_UNKNOWN'}]);
        assert.deepEqual(count(t), {data: 1, read: 1, animations: 0});
        results.readUnknown = count(t);
    }
    {
        // Uses the same real Worker/Port fixture, including the 99/100ms edge.
        const {t, b, startAt, releaseC} = await queueScenario(shell,
            {head: 'silent', recovery: true, holdContent: true});
        b.pair.client.postMessage(b.packet);
        await t.flush();
        assert.ok(b.pair.replies.some(packet => packet.kind === 'D_DATA_WAIT' && packet.reason === 'DATA_SLOT_BUSY'));
        assert.deepEqual(count(t), {data: 3, read: 0, animations: 0});
        releaseC();
        await t.flush();
        await assertMoving(t);
        t.h.advanceClock(startAt + 199);
        await t.flush();
        assert.equal(b.wakes(), 1);
        assert.deepEqual(count(t), {data: 3, read: 1, animations: 1});
        results.silentQueueHead = {...count(t), duplicateSlotDenied: true, earlyCadenceDenied: true};
    }
    return results;
}

module.exports = {verify};
