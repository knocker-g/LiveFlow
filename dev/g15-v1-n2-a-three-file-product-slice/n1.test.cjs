'use strict';
const test = require('node:test');
const ordinaryAssert = require('node:assert/strict');
const fs = require('node:fs');
let explicitAssertions = 0;
const assert = new Proxy(ordinaryAssert, { get(target, key) {
    const value = target[key];
    return typeof value === 'function' ? (...args) => {
        explicitAssertions++;
        return Reflect.apply(value, target, args);
    } : value;
} });
const oracleReports = [];
test.after(() => {
    if (process.env.N1_ORACLE_REPORT) fs.writeFileSync(process.env.N1_ORACLE_REPORT,
        JSON.stringify({ explicitAssertions, assertionScope: 'this file only, dependency assertions excluded', oracleReports }, null, 2) + '\n', { flag: 'wx' });
});
const { load } = require('../../test/fixtures/acquisition-harness');
const { integration } = require('./helpers.cjs');
const flush = () => new Promise(resolve => setImmediate(resolve));
const options = { timeout: 4000 };

function setup(mode, configure) {
    const fixture = load(mode === 'live' ? 'acquisition-owner.test.js' : 'acquisition-owner-replay.test.js');
    let port;
    const h = fixture.harness({ configure(config) {
        config.provenance = { connect(value) { port = value; } };
        configure?.(config, () => h, () => port);
    } });
    const clock = h.clock || h.time;
    return { h, clock, get port() { return port; },
        async start() { await h.bootstrap(); if (mode === 'live') clock.fire(); },
        payload: () => mode === 'live' ? fixture.payload('next') : fixture.payload([0], 'next', 'seek'),
        async answer() { h.requests[0].resolve({ status: 200, json: async () => this.payload() }); await flush(); }
    };
}

test('N1 real Bridge retirement from private audit receiver prevents old timer dispatch', options, async () => {
    let f, entered = 0, callbackError;
    f = integration({}, () => {
        entered++;
        try {
            f.h.bridge.retire();
            assert.equal(f.owner.synchronize(), false);
            assert.equal(f.owner.localReadExit.takeReceipt(), null);
        } catch (error) { callbackError = error; throw error; }
    });
    await f.h.start();
    f.h.requests[0].resolve({ status: 200, json: async () => f.h.livePayload('next') });
    await f.h.flush();
    await f.h.tick(2000);
    assert.equal(entered, 1);
    assert.equal(callbackError, undefined);
    assert.equal(f.h.requests.length, 1);
    assert.equal(f.h.connections, 1);
    assert.equal(f.h.injections.length, 1);
    assert.equal(f.owner.status().phase, 'TERMINAL');
    assert.equal(f.owner.status().permit, 'CONSUMED');
});

for (const mode of ['live', 'replay']) {
    test(`${mode}: audit cancel latches before refusal and retains owned after-finally callback`, options, async () => {
        let pending, entered = 0, callbackError;
        const witnesses = { O1: 0, O2: 0, O3: 0, O4: 0, O5: 0, O6: 0 };
        const callbackFailures = [];
        function callbackCheck(operation) {
            try { operation(); }
            catch (error) { callbackFailures.push(error); }
        }
        const s = setup(mode, (config, getH, getPort) => {
            config.provenance.onParserAudit = () => {
                entered++;
                try {
                    const h = getH(), exit = h.owner.localReadExit;
                    pending = getPort().localReadActivities.registerDrain();
                    callbackCheck(() => assert.ok(pending));
                    callbackCheck(() => assert.equal(h.owner.status().inFlight, false));
                    callbackCheck(() => assert.equal(exit.status().counts.READ_ROOT, 1));
                    callbackCheck(() => assert.equal(exit.status().counts.AUDIT_FINALIZER, 1));
                    callbackCheck(() => assert.equal(h.owner.cancel(), false));
                    callbackCheck(() => assert.equal(h.owner.synchronize(), false));
                    callbackCheck(() => assert.equal(h.owner.openBootstrap({}), null));
                    witnesses.O3++;
                    callbackCheck(() => assert.equal(h.owner.isProductPresentationCurrent({}), false));
                    witnesses.O4++;
                    const clock = h.clock || h.time;
                    clock.set(2000); clock.fire();
                    callbackCheck(() => assert.equal(h.requests.length, 1, 'POST_RETIREMENT_READ'));
                    witnesses.O2++;
                    callbackCheck(() => assert.equal(exit.takeReceipt(), null));
                    witnesses.O5++;
                    callbackCheck(() => assert.equal(h.owner.cancel(), false));
                    if (process.env.N1_ORACLE_FAULT === 'callback-assertion')
                        callbackCheck(() => assert.fail('DELIBERATE_CALLBACK_ASSERTION'));
                    witnesses.O1++;
                } catch (error) { callbackError = error; throw error; }
            };
        });
        await s.start(); await s.answer();
        const errorClass = callbackError ? 'CALLBACK_ERROR' : callbackFailures.some(error => error.message.startsWith('POST_RETIREMENT_READ'))
            ? 'RETIREMENT_VIOLATION' : callbackFailures.length ? 'ASSERTION_FAILURE' : 'NONE';
        const report = { mode, entered, witnesses, errorClass,
            callbackFailures: callbackFailures.map(error => ({ code: error.code, message: error.message })),
            postRetirementDispatches: null, phase: s.h.owner.status().phase };
        oracleReports.push(report);
        assert.equal(entered, 1);
        assert.equal(callbackError, undefined);
        assert.ok(callbackFailures.every(error => error.code === 'ERR_ASSERTION'), 'CALLBACK_HARNESS_ERROR');
        assert.equal(errorClass, callbackFailures.length === 0 ? 'NONE' :
            callbackFailures.some(error => error.message.startsWith('POST_RETIREMENT_READ')) ? 'RETIREMENT_VIOLATION' : 'ASSERTION_FAILURE');
        witnesses.O6++;
        assert.deepEqual(witnesses, { O1: 1, O2: 1, O3: 1, O4: 1, O5: 1, O6: 1 }, 'MISSING_ORACLE_WITNESS');
        // The inner observation intentionally exercises the existing timer.
        // A later original synchronization probes whether retirement is final.
        s.h.owner.synchronize(); s.clock.fire(); await flush();
        report.postRetirementDispatches = s.h.requests.length - 1;
        if (callbackFailures.length) throw new AggregateError(callbackFailures,
            callbackFailures.map(error => error.message).join('\n'));
        assert.equal(report.postRetirementDispatches, 0, 'POST_RETIREMENT_READ');
        assert.equal(s.h.owner.status().phase, 'TERMINAL');
        assert.equal(s.h.owner.status().permit, 'CONSUMED');
        assert.equal(s.h.injections.length, 1);
        const exit = s.h.owner.localReadExit;
        assert.equal(exit.status().counts.READ_ROOT, 0);
        assert.equal(exit.status().counts.DEFERRED_DRAIN, 1);
        assert.equal(exit.takeReceipt(), null);
        s.port.localReadActivities.runDrain(pending, () => {
            assert.equal(s.h.owner.synchronize(), false);
            assert.equal(exit.takeReceipt(), null);
        });
        assert.equal(exit.status().state, 'QUIESCENT');
        const receipt = exit.takeReceipt();
        assert.ok(receipt);
        assert.equal(exit.status().kind, 'LOCAL_READ_EXIT_ONLY');
        assert.equal(exit.takeReceipt(), null);
        assert.equal(exit.consumeReceipt(receipt), true);
        assert.equal(exit.consumeReceipt(receipt), false);
        s.clock.set(10000); s.clock.fire(); await flush();
        assert.equal(s.h.requests.length, 1);
    });

    test(`${mode}: unfinished body and abort retain root until late body exits with commit zero`, options, async () => {
        const s = setup(mode); await s.start();
        let finishBody;
        const body = new Promise(resolve => { finishBody = resolve; });
        s.h.requests[0].resolve({ status: 200, json: () => body }); await flush();
        s.h.owner.cancel();
        const exit = s.h.owner.localReadExit;
        assert.equal(exit.status().counts.READ_ROOT, 1);
        assert.equal(exit.status().counts.BODY_PARSE, 1);
        assert.equal(exit.takeReceipt(), null);
        s.clock.set(20000); s.clock.fire(); await flush();
        assert.equal(exit.takeReceipt(), null);
        assert.equal(s.h.requests.length, 1);
        finishBody(s.payload()); await flush();
        assert.equal(s.h.owner.status().accepted, 0);
        assert.equal(s.h.batches.length, 0);
        assert.equal(exit.status().state, 'QUIESCENT');
        assert.ok(exit.takeReceipt());
    });

    test(`${mode}: unretired ACCEPTED continuation and consume-before-effect remain legal`, options, async () => {
        const s = setup(mode); await s.start(); await s.answer();
        assert.equal(s.h.owner.status().accepted, 1);
        assert.equal(s.h.owner.status().bootstrap, 'ACCEPTED');
        s.clock.set(999); s.h.owner.synchronize(); s.clock.fire(); await flush();
        assert.equal(s.h.requests.length, 1);
        s.clock.set(1000); s.h.owner.synchronize(); s.clock.fire(); await flush();
        assert.equal(s.h.requests.length, 2);
        assert.equal(s.h.owner.status().permit, 'CONSUMED');
        assert.equal(s.h.injections.length, 1);
        for (const r of s.h.requests) assert.equal((r.request || r.init).credentials, 'omit');
        s.h.owner.cancel();
    });

    test(`${mode}: audit exception preserves original containment and monotonic retirement`, options, async () => {
        const marker = Object.freeze({});
        const s = setup(mode, (config, getH) => {
            config.provenance.onParserAudit = () => { getH().owner.cancel(); throw marker; };
        });
        await s.start(); await s.answer();
        assert.equal(s.h.owner.status().phase, 'TERMINAL');
        assert.equal(s.h.requests.length, 1);
        assert.equal(s.h.owner.localReadExit.status().counts.READ_ROOT, 0);
        assert.equal(s.h.owner.localReadExit.status().counts.AUDIT_FINALIZER, 0);
    });

    test(`${mode}: unknown async audit still denies receipt without suppressing unretired READ`, options, async () => {
        const s = setup(mode, config => { config.provenance.onParserAudit = () => new Promise(() => {}); });
        await s.start(); await s.answer();
        assert.equal(s.h.owner.localReadExit.status().state, 'FAULTED');
        s.clock.set(1000); s.h.owner.synchronize(); s.clock.fire(); await flush();
        assert.equal(s.h.requests.length, 2);
        s.h.owner.cancel();
        assert.equal(s.h.owner.localReadExit.takeReceipt(), null);
    });

    test(`${mode}: observer exception alone preserves the unretired continuation`, options, async () => {
        const marker = Object.freeze({});
        const s = setup(mode, config => { config.provenance.onParserAudit = () => { throw marker; }; });
        await s.start(); await s.answer();
        assert.notEqual(s.h.owner.status().phase, 'TERMINAL');
        assert.equal(s.h.owner.status().accepted, 1);
        assert.equal(s.h.owner.localReadExit.status().counts.READ_ROOT, 0);
        s.clock.set(1000); s.h.owner.synchronize(); s.clock.fire(); await flush();
        assert.equal(s.h.requests.length, 2);
        s.h.owner.cancel();
    });

    test(`${mode}: body exception retains original READ failure and balanced accounting`, options, async () => {
        const s = setup(mode); await s.start();
        const marker = Object.freeze({});
        s.h.requests[0].resolve({ status: 200, json: async () => { throw marker; } }); await flush();
        assert.equal(s.h.owner.status().phase, 'TERMINAL');
        assert.equal(s.h.owner.status().reason, mode === 'live' ? 'READ_FAILED' : 'REPLAY_READ_FAILED');
        assert.equal(s.h.owner.localReadExit.status().counts.READ_ROOT, 0);
        assert.equal(s.h.owner.localReadExit.status().counts.BODY_PARSE, 0);
        assert.equal(s.h.requests.length, 1);
    });
}

test('ACCEPTED Content retains its original Live chain after Port disconnect', options, async () => {
    const f = integration(); await f.h.start();
    f.h.workerPort.disconnect();
    f.h.requests[0].resolve({ status: 200, json: async () => f.h.livePayload('next') });
    await f.h.flush(); await f.h.tick(1000);
    assert.equal(f.owner.status().bootstrap, 'ACCEPTED');
    assert.equal(f.h.requests.length, 2);
    assert.equal(f.h.connections, 1);
    assert.equal(f.h.injections.length, 1);
    f.h.bridge.retire();
});

for (const mode of ['live', 'replay']) test(`${mode}: signal getter retirement before dispatch denies transport`, options, async () => {
    let getters = 0;
    const s = setup(mode, (config, getH) => {
        config.AbortController = class extends AbortController {
            get signal() {
                getters++;
                getH().owner.cancel();
                return super.signal;
            }
        };
    });
    await s.start(); await flush();
    assert.ok(getters > 0);
    assert.equal(s.h.requests.length, 0);
    assert.equal(s.h.owner.status().phase, 'TERMINAL');
    assert.equal(s.h.owner.status().permit, 'CONSUMED');
    assert.equal(s.h.owner.localReadExit.status().counts.READ_ROOT, 0);
});

test('Replay diagnostic reentry immediately before dispatch denies transport', options, async () => {
    let reached = 0;
    const s = setup('replay', (config, getH) => {
        config.diagnostic = { block() {}, complete() {}, flush() {}, record(event) {
            if (event === 'O_READ_CALL_REACHED') { reached++; getH().owner.cancel(); }
        } };
    });
    await s.start(); await flush();
    assert.equal(reached, 1);
    assert.equal(s.h.requests.length, 0);
    assert.equal(s.h.owner.status().phase, 'TERMINAL');
    assert.equal(s.h.owner.localReadExit.status().counts.READ_ROOT, 0);
});

for (const mode of ['live', 'replay']) test(`${mode}: temporal observation retirement prevents publication and continuation`, options, async () => {
    let entered = 0, callbackError;
    const s = setup(mode, (config, getH) => {
        config.provenance.onTemporalTransition = () => {
            if (entered++) return;
            try {
                assert.equal(getH().owner.cancel(), false);
                assert.equal(getH().owner.synchronize(), false);
            } catch (error) { callbackError = error; throw error; }
        };
    });
    await s.start();
    const p = s.payload();
    if (mode === 'live') p.continuationContents.liveChatContinuation.actions = [{ addChatItemAction: {
        item: { liveChatTextMessageRenderer: { id: 'fixture', message: { runs: [{ text: 'fixture' }] } } }
    } }];
    s.h.requests[0].resolve({ status: 200, json: async () => p }); await flush();
    assert.ok(entered > 0);
    assert.equal(callbackError, undefined);
    assert.equal(s.h.owner.status().phase, 'TERMINAL');
    assert.equal(s.h.batches.length, 0);
    s.clock.set(2000); s.clock.fire(); await flush();
    assert.equal(s.h.requests.length, 1);
});

test('Replay disposition callback retirement keeps old acquisition sealed', options, async () => {
    let entered = 0, callbackError;
    const s = setup('replay', (config, getH) => {
        config.provenance.onDisposition = () => {
            if (entered++) return;
            try {
                assert.equal(getH().owner.cancel(), false);
                assert.equal(getH().owner.synchronize(), false);
            } catch (error) { callbackError = error; throw error; }
        };
    });
    await s.start();
    const p = load('acquisition-owner-replay.test.js').payload(Array.from({ length: 102 }, (_, i) => i * 500), 'next', 'seek');
    s.h.requests[0].resolve({ status: 200, json: async () => p }); await flush();
    assert.ok(entered > 0);
    assert.equal(callbackError, undefined);
    assert.equal(s.h.owner.status().phase, 'TERMINAL');
    s.clock.set(2000); s.clock.fire(); await flush();
    assert.equal(s.h.requests.length, 1);
});
