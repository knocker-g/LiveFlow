'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {createShell} = require('./d9-test.cjs');
const {start, answer, withPrivateInspection} = require('./d9r-identity-test.cjs');

async function continuationWithoutActions(shell, inspect = false) {
    const t = await start(shell);
    await answer(t, 0);
    t.animations[0].resolve();
    await t.flush();
    await t.advance(2000);
    const quiet = t.h.livePayload('quiet-cursor');
    delete quiet.continuationContents.liveChatContinuation.actions;
    await t.h.answer(1, quiet);
    await t.flush();
    if (inspect) {
        const {owner, collector, registry} = t.captures[0].devMeta();
        assert.equal(owner.status().accepted, 2);
        assert.deepEqual([...collector.snapshot().faults], []);
        assert.deepEqual([...registry.status().faults], []);
    }
    assert.equal(t.animations.length, 1);
    await t.advance(4000);
    assert.equal(JSON.parse(t.h.requests[2].init.body).continuation, 'quiet-cursor');
    await answer(t, 2);
    assert.equal(t.animations.length, 2);
    t.animations[1].resolve();
    await t.flush();
    await t.go('BBBBBBBBBBB', 4500);
    assert.ok(t.logs.some(entry => entry.includes('RETIREMENT_COMPLETED')));
    await t.advance(6000);
    await answer(t, 3);
    assert.equal(t.h.injections.length, 2);
    assert.equal(t.animations.length, 3);
    assert.equal(t.h.requests.length, 4);
    assert.ok(!t.logs.some(entry => entry[2].endsWith('_FIRST_FAULT')));
    return {data: t.h.injections.length, read: t.h.requests.length, animations: t.animations.length};
}

module.exports = {continuationWithoutActions};

if (require.main === module) {
    const red = process.argv.includes('--red');
    const selected = red ? require('./d9r-identity-reader.cjs') : process.argv.includes('--source-lifecycle')
        ? require('./d9r-source-lifecycle-reader.cjs') : require('./d9r-proof-lifecycle-reader.cjs');
    const shell = createShell(withPrivateInspection(selected));
    test('sustained READ, scheduler and animation settlement retire origins and keep B Moving', async () => {
        const t = await start(shell);
        const {collector, registry, renderer, ownerPort} = t.captures[0].devMeta();
        for (let i = 0; i < 80; i++) {
            const at = i * 2000;
            if (i % 2) await new Promise(resolve => setTimeout(resolve, 1));
            if (i) await t.advance(at);
            await answer(t, i, 2);
            for (const offset of [200, 400, 600, 800]) await t.advance(at + offset);
            assert.equal(t.animations.length, (i + 1) * 2, 'both animations for batch ' + i);
            assert.equal(renderer.devState().activeDanmaku.size, 2);
            await Promise.resolve();
            for (const animation of t.animations.slice(-2)) animation.resolve();
            await t.flush();
            assert.deepEqual([...collector.snapshot().faults], [], 'Collector at batch ' + i);
            assert.deepEqual([...registry.status().faults], []);
            assert.deepEqual([...renderer.observationStatus().faults], []);
        }
        const summary = collector.snapshot();
        assert.equal(summary.status, 'CONSERVED');
        assert.equal(summary.acceptedResponses, 80);
        assert.equal(summary.retired, 160);
        assert.equal(summary.retainedDiagnosticRecords, 0);
        assert.equal(summary.unresolved, 0);
        assert.equal(summary.activeNative, 0);
        const ownerState = ownerPort.observationStatus();
        assert.equal(ownerState.origins, 0);
        assert.equal(ownerState.occurrences, 0);
        const {audit, transition, temporal} = ownerPort.proofCoverage();
        assert.deepEqual({audit, transition, temporal}, {audit: 80, transition: 80, temporal: 0});
        assert.equal(renderer.proofCoverage(), 480);
        assert.ok(registry.itemSource.coverage() >= 640);
        assert.ok(registry.evaluationSource.coverage() >= 160);
        assert.equal(registry.status().retained, 1);
        assert.ok(!t.logs.some(entry => entry[2].endsWith('_FIRST_FAULT')));
        await t.go('BBBBBBBBBBB', 159000);
        assert.ok(t.logs.some(entry => entry.includes('RETIREMENT_COMPLETED')));
        assert.equal(t.h.injections.length, 2);
        await answer(t, 80);
        assert.equal(t.animations.length, 161);
        assert.equal(registry.status().retained, 0);
    });
    test('a legitimate Live cursor-only response between comment batches leaves proof delivery healthy', async () => {
        await continuationWithoutActions(shell, true);
    });
    test('Collector reports the first rejection category without consuming a foreign proof', async () => {
        const t = await start(shell);
        const {collector} = t.captures[0].devMeta();
        const foreign = Object.freeze({});
        collector.observe('item', foreign);
        assert.ok(collector.snapshot().faults.includes('PROOF_UNFINALIZED_OR_FOREIGN'));
        assert.equal(collector.wasConsumed(foreign), false);
        assert.ok(t.logs.some(entry => entry[2] === 'COLLECTOR_REJECTION' && entry[4] === 'ITEM_RECEIPT_NOT_RECOGNIZED'));
        assert.ok(t.logs.some(entry => entry[2] === 'COLLECTOR_DRAIN_ENTRY' && entry[4] === 'DIRECT_SNAPSHOT'));
        collector.observe('renderer', foreign);
        collector.snapshot();
        assert.equal(t.logs.filter(entry => entry[2] === 'COLLECTOR_REJECTION').length, 1);
    });
    if (!red) test('present null actions stay UNKNOWN and do not become a certified empty batch', async () => {
        const t = await start(shell);
        const {collector, registry} = t.captures[0].devMeta();
        const invalid = t.h.livePayload('fixture-next');
        invalid.continuationContents.liveChatContinuation.actions = null;
        await t.h.answer(0, invalid);
        await t.flush();
        assert.ok(t.logs.some(entry => entry[2] === 'COLLECTOR_REJECTION' && entry[4] === 'AUDIT_RECEIPT_UNKNOWN'));
        assert.ok(collector.snapshot().faults.includes('PROOF_UNFINALIZED_OR_FOREIGN'));
        assert.equal(registry.status().state, 'UNKNOWN');
        assert.equal(t.animations.length, 0);
    });
    if (!red) test('real Node one-shot runs across deferred drain and native settlement microtasks', async () => {
        const jobs = [];
        const t = await start(shell, {configureTimers(realm) {
            const schedule = realm.setTimeout;
            const cancel = realm.clearTimeout;
            realm.setTimeout = (callback, delay) => {
                if (delay !== 0) return schedule(callback, delay);
                const job = {done: false};
                jobs.push(job);
                job.handle = setTimeout(() => {
                    job.done = true;
                    callback();
                }, 1);
                return job;
            };
            realm.clearTimeout = handle => {
                if (typeof handle === 'number') cancel(handle);
                else if (handle?.handle) clearTimeout(handle.handle);
            };
        }});
        await new Promise(resolve => setTimeout(resolve, 1));
        await t.flush();
        const before = jobs.length;
        await answer(t, 0);
        await new Promise(resolve => setTimeout(resolve, 1));
        await t.flush();
        assert.ok(jobs.slice(before).some(job => job.done), 'real scheduler callback ran');
        assert.equal(t.animations.length, 1);
        t.animations[0].resolve();
        await t.flush();
        const {collector, registry} = t.captures[0].devMeta();
        assert.equal(collector.snapshot().status, 'CONSERVED');
        assert.equal(collector.snapshot().retired, 1);
        assert.deepEqual([...registry.status().faults], []);
    });
}
