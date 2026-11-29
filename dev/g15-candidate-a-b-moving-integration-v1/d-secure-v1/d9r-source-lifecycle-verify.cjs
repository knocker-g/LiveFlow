'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const dev = path.resolve('dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1');
const {createShell, ports} = require(path.join(dev, 'd9-test.cjs'));
const {start, answer} = require(path.join(dev, 'd9r-identity-test.cjs'));
const reader = require(path.join(dev, process.argv.includes('--source-lifecycle')
    ? 'd9r-source-lifecycle-reader.cjs' : 'd9r-proof-lifecycle-reader.cjs'));
const {test} = require('node:test');
const A = 'target', B = 'BBBBBBBBBBB', C = 'CCCCCCCCCCC';

async function setup(shell = createShell(reader)) {
    let pairs;
    const t = await start(options => shell({...options, configure(env) {
        pairs = ports(env.h);
        options.configure(env);
    }}));
    return {...t, pairs};
}

function holdExtraction(t) {
    const execute = t.h.api.scripting.executeScript;
    let release;
    t.h.api.scripting.executeScript = async args => {
        const result = await execute(args);
        return new Promise(resolve => { release = () => resolve(result); });
    };
    return () => {
        assert.equal(typeof release, 'function');
        t.h.api.scripting.executeScript = execute;
        release();
    };
}

function effects(t) {
    return [t.h.injections.length, t.h.requests.length, t.animations.length];
}

function issued(t, kind) {
    return t.pairs.flatMap(pair => pair.sent.filter(packet => packet.kind === kind));
}

function duplicateHints(t) {
    t.emit('yt-page-data-updated');
    t.emit('yt-page-data-updated');
    t.emit('canplay');
}

async function rapidNavigation(latest, shell) {
    const t = await setup(shell);
    await answer(t, 0);
    t.animations[0].resolve();
    await t.flush();
    const releaseB = holdExtraction(t);
    await t.go(B, 200);
    assert.deepEqual(effects(t), [2, 1, 1]);
    const player = t.h.f.value(t.h.r.player);
    player.classes.add('ad-showing');
    await t.go(latest, 210);
    duplicateHints(t);
    releaseB();
    await t.flush();
    assert.deepEqual(effects(t), [2, 1, 1]);
    const pair = t.pairs.at(-1);
    const requestB = issued(t, 'D_DATA').find(packet => packet.targetId === B);
    const resultB = pair.replies.find(packet => packet.kind === 'D_RESULT' && packet.operationId === requestB?.operationId);
    assert.equal(resultB?.result.status, 'OK');
    assert.equal(resultB.result.targetId, B);
    const send = pair.worker.postMessage;
    let wake;
    pair.worker.postMessage = packet => {
        if (packet.kind === 'D_BUDGET_WAKE' && packet.budget === 'DATA') { wake = packet; return; }
        send(packet);
    };
    player.classes.delete('ad-showing');
    t.emit('canplay');
    await t.advance(211);
    assert.ok(pair.replies.some(packet => packet.kind === 'D_DATA_WAIT'));
    await t.advance(310);
    assert.equal(wake?.kind, 'D_BUDGET_WAKE');
    assert.deepEqual(effects(t), [2, 1, 1]);
    pair.late(resultB);
    pair.late(wake);
    pair.late(wake);
    await t.flush();
    duplicateHints(t);
    await t.advance(1500);
    await answer(t, 1);
    assert.deepEqual(effects(t), [3, 2, 2]);
    if (t.captures.length) assert.deepEqual(t.captures.map(bridge => bridge.devMeta().target), [A, latest]);
    assert.deepEqual(issued(t, 'D_SOURCE_ADMITTED').map(packet => packet.targetId), [A, latest]);
    const starts = issued(t, 'D_ACCOUNT').filter(packet => ['CLAIM', 'BEGIN'].includes(packet.action));
    assert.ok(!starts.some(packet => packet.generation === requestB.operationId));
    const begins = starts.filter(packet => packet.action === 'BEGIN');
    assert.equal(begins.length, 2);
    const latestGeneration = issued(t, 'D_SOURCE_ADMITTED').at(-1).generation;
    assert.notEqual(latestGeneration, issued(t, 'D_SOURCE_ADMITTED')[0].generation);
    assert.notEqual(latestGeneration, requestB.operationId);
    assert.equal(issued(t, 'D_DATA').filter(packet => packet.operationId === requestB.operationId).length, 1);
    assert.equal(t.publications.length, 0);
    return effects(t);
}

async function latestAfterRetirement(shell) {
    const t = await setup(shell);
    await answer(t, 0);
    assert.deepEqual(effects(t), [1, 1, 1]);
    const a = t.captures[0]?.devMeta();
    let cancellationRequested = false;
    t.animations[0].cancel = () => { cancellationRequested = true; };
    await t.go(B, 200);
    await t.go(C, 210);
    duplicateHints(t);
    await t.flush();
    assert.equal(cancellationRequested, true);
    assert.deepEqual(effects(t), [1, 1, 1]);
    assert.ok(t.logs.some(row => row[4] === 'NATIVE_SETTLEMENT_PENDING'));
    t.animations[0].reject(Error('fixture delayed native settlement'));
    await t.advance(1500);
    await answer(t, 1);
    assert.deepEqual(effects(t), [2, 2, 2]);
    if (a) {
        assert.deepEqual(t.captures.map(bridge => bridge.devMeta().target), [A, C]);
        assert.equal(a.owner.status().phase, 'TERMINAL');
    }
    assert.deepEqual(issued(t, 'D_SOURCE_ADMITTED').map(packet => packet.targetId), [A, C]);
    return effects(t);
}
async function activeAdWait(shell) {
    const t = await setup(shell);
    await answer(t, 0);
    t.animations[0].resolve();
    await t.advance(1000);
    assert.deepEqual(effects(t), [1, 2, 1]);
    const a = t.captures[0]?.devMeta();
    const player = t.h.f.value(t.h.r.player);
    player.classes.add('ad-showing');
    t.emit('canplay');
    await t.flush();
    if (a) assert.equal(a.owner.status().phase, 'PAUSED');
    await answer(t, 1);
    if (a) assert.equal(a.owner.status().phase, 'PAUSED');
    assert.deepEqual(effects(t), [1, 2, 1]);
    player.classes.delete('ad-showing');
    t.emit('canplay');
    await t.advance(1200);
    assert.deepEqual(effects(t), [1, 2, 2]);
    if (a) assert.equal(a.owner.status().phase, 'READY');
    assert.equal(issued(t, 'D_ACCOUNT').filter(packet => packet.action === 'BEGIN').length, 2);
    return effects(t);
}
module.exports = {rapidNavigation, latestAfterRetirement, activeAdWait};

if (require.main === module) {
for (const latest of [C, A])
    test('delayed B DATA never admits B; latest route moves after delayed cadence wake: ' + latest, () => rapidNavigation(latest));
test('latest READY source advances after real A settlement during multiple route changes', () => latestAfterRetirement());

test('disconnect in flight cannot reattach old DATA to the replacement Port', async () => {
    const t = await setup();
    await answer(t, 0);
    t.animations[0].resolve();
    await t.flush();
    const releaseB = holdExtraction(t);
    await t.go(B, 200);
    const old = t.pairs.at(-1);
    old.client.disconnect();
    await t.flush();
    releaseB();
    duplicateHints(t);
    await t.advance(1500);
    assert.ok(t.pairs.length >= 2);
    assert.deepEqual(effects(t), [2, 1, 1]);
    assert.equal(issued(t, 'D_DATA').filter(packet => packet.targetId === B).length, 1);
    assert.deepEqual(issued(t, 'D_SOURCE_ADMITTED').map(packet => packet.targetId), [A]);
    assert.equal(t.publications.length, 0);
});

test('late A READ cannot publish or reopen its operation after disappearance and navigation', async () => {
    const t = await setup();
    await answer(t, 0);
    t.animations[0].resolve();
    await t.advance(1000);
    assert.deepEqual(effects(t), [1, 2, 1]);
    const a = t.captures[0].devMeta();
    const oldIdentity = a.ownerPort.readLifetime().owner;
    const oldOperation = issued(t, 'D_ACCOUNT').filter(packet => packet.action === 'BEGIN').at(-1);
    const queries = t.h.f.value(t.h.f.watch).queries;
    const selector = '#movie_player, .html5-video-player';
    const saved = queries[selector];
    queries[selector] = [];
    t.emit('canplay');
    await t.flush();
    await t.go(C, 1100);
    queries[selector] = saved;
    duplicateHints(t);
    await t.flush();
    assert.deepEqual(effects(t), [1, 2, 1]);
    await answer(t, 1);
    await t.advance(4000);
    assert.equal(a.owner.status().phase, 'TERMINAL');
    assert.equal(a.ownerPort.readLifetime().owner, oldIdentity);
    assert.deepEqual(effects(t), [1, 2, 1]);
    const starts = issued(t, 'D_ACCOUNT').filter(packet => ['BEGIN', 'CLAIM'].includes(packet.action) &&
        packet.generation === oldOperation.generation && packet.operation === oldOperation.operation);
    assert.deepEqual(starts.map(packet => packet.action), ['CLAIM', 'BEGIN']);
    assert.equal(a.devClosure.receipt(), null);
    assert.equal(t.publications.length, 0);
});

test('already emitted READ waits during same-source ad and renders after READY without repeat BEGIN', () => activeAdWait());
}
