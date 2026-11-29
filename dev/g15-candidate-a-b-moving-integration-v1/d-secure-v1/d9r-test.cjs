'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {createShell, ports} = require('./d9-test.cjs');
const {inject} = require('./d5-test.cjs');
const {liveWitness} = require('./d7-test.cjs');
const {createEpochExitController} = require('../../../src/epoch-exit-controller.js');

const red = process.argv.includes('--red');
const recovery = process.argv.includes('--recovery');
const renderer = process.argv.includes('--renderer');
const shell = createShell(require(renderer ? './d9r-renderer-reader.cjs' : recovery ? './d9r-plus-reader.cjs' :
    red ? './d9-final-reader.cjs' : './d9r-reader.cjs'));
const A = 'target', B = 'BBBBBBBBBBB';

async function start({mutate, setup} = {}) {
    let target = A;
    const logs = [];
    const t = await shell({
        b2: true, diagnostics: true,
        consoleFor: () => Object.fromEntries(['log', 'info', 'warn', 'error'].map(level =>
            [level, (...entry) => { if (entry[0] === 'LF_D1') logs.push(entry); }])),
        configure({h, realm}) {
            setup?.(h, realm);
            inject(h, args => {
                const player = liveWitness(args);
                args.watch.currentVideoEndpoint.watchEndpoint.videoId = target;
                player.videoDetails.videoId = target;
                mutate?.(args);
            });
        }
    });
    return {...t, logs, showB(clock = 1000) {
        t.emit('yt-navigate-start');
        t.show(B);
        target = B;
        t.h.advanceClock(clock);
        t.emit('yt-page-data-updated');
    }};
}

function observed(t, code, result) {
    assert.ok(t.logs.some(entry => entry.includes(code) && (!result || entry.includes(result))),
        'Missing fixed reason: ' + code + ' (' + JSON.stringify(t.logs
            .filter(entry => ['RETIREMENT', 'GENERATION', 'RESPONSE_ACCEPT'].includes(entry[2]))
            .map(entry => entry.slice(2, 5))) + ')');
}

for (const [name, code, mutate, isWaiting] of [
    ['absent', 'IS_WATCH_DATA_MISSING', ({root}) => { delete root.data; }, true],
    ['null', 'WATCH_DATA_NULL', ({root}) => { root.data = null; }, true],
    ['undefined', 'WATCH_DATA_UNDEFINED', ({root}) => { root.data = undefined; }, true],
    ['invalid type', 'WATCH_DATA_INVALID_TYPE', ({root}) => { root.data = 'fixture-private'; }, false],
    ['null continuation receiver', 'RELOAD_SEED_NULL', ({chat}) => { chat.continuations[0].reloadContinuationData = null; }, false],
    ['forbidden accessor', 'CONTENTS_ACCESSOR_FORBIDDEN', ({watch}) => {
        Object.defineProperty(watch.contents, 'twoColumnWatchNextResults', {get() { throw Error('fixture-private'); }});
    }, false],
    ['exhausted prototype', 'CONTENTS_PROTOTYPE_EXHAUSTED', ({watch}) => {
        watch.contents = Object.create(Object.create(Object.create(Object.create(null))));
    }, false],
    ['descriptor exception', 'CONTENTS_EXTRACTION_EXCEPTION', ({watch}) => {
        watch.contents = new Proxy({}, {getOwnPropertyDescriptor() { throw Error('fixture-private'); }});
    }, false],
    ['descriptor cannot spoof readiness', 'CONTENTS_EXTRACTION_EXCEPTION', ({watch}) => {
        watch.contents = new Proxy({}, {getOwnPropertyDescriptor() { throw 'WATCH_DATA_NULL'; }});
    }, false]
]) {
    test('fixed Source classification: ' + name, async () => {
        const t = await start({mutate});
        observed(t, code);
        observed(t, isWaiting ? 'WAIT_SOURCE_UPDATE' : 'POLICY_DENIED');
        t.emit('yt-page-data-updated');
        t.emit('canplay');
        await t.flush();
        assert.equal(t.h.requests.length, 0);
        assert.deepEqual(t.accountingRows().map(row => row.kind), ['DATA']);
        assert.ok(!JSON.stringify(t.logs).includes('fixture-private'));
    });
}

test('Direct Live, scheduled A continuation, and B text animation', async () => {
    const t = await start();
    await t.h.answer(0, t.h.livePayload('a-continuation'));
    await t.flush();
    assert.equal(t.captures[0].devMeta().renderer.devState().activeDanmaku.size, 1);
    assert.equal(t.h.requests.length, 1);
    t.showB();
    await t.flush();
    observed(t, 'RETIREMENT_COMPLETED');
    assert.equal(t.h.injections.length, 2);
    await t.h.answer(1, t.h.livePayload('b-continuation'));
    await t.flush();
    assert.equal(t.captures[1].devMeta().renderer.devState().activeDanmaku.size, 1);
});

test('READ_ROOT waits for actual durable settlement, then wakes B without a page hint', async () => {
    let release;
    const t = await start({setup(h) {
        ports(h);
        const connect = h.api.runtime.connect;
        h.api.runtime.connect = config => {
            const client = connect(config), send = client.postMessage;
            client.postMessage = packet => {
                if (!release && packet.kind === 'D_ACCOUNT' && packet.action === 'SETTLE') {
                    release = () => send(packet);
                    return;
                }
                send(packet);
            };
            return client;
        };
    }});
    assert.equal(t.h.requests.length, 1);
    await t.h.answer(0, t.h.livePayload('retired-a-cursor'));
    await t.flush();
    assert.equal(typeof release, 'function');
    t.showB();
    await t.flush();
    observed(t, 'OWNER_PENDING', 'WAIT_EXPECTED');
    assert.equal(t.h.injections.length, 1);
    release();
    await t.flush();
    observed(t, 'RETIREMENT_COMPLETED');
    assert.equal(t.h.injections.length, 2);
    t.h.advanceClock(2000);
    await t.flush();
    assert.equal(t.h.requests.length, 2, JSON.stringify(t.accountingRows()));
    assert.equal(t.captures[0].devMeta().renderer.devState().activeDanmaku.size, 0);
});

test('Delayed native finished rejection must wake retirement, even during an ad', async () => {
    const animations = [];
    const t = await start({setup(_h, realm) {
        const create = realm.document.createElement;
        realm.document.createElement = tag => {
            const node = create(tag);
            const animate = node.animate.bind(node);
            node.animate = (...args) => {
                const animation = animate(...args);
                animations.push(animation);
                animation.cancel = () => { animation.cancelled = true; };
                return animation;
            };
            return node;
        };
    }});
    await t.h.answer(0, t.h.livePayload('animation-cursor'));
    await t.flush();
    t.h.advanceClock(2000);
    t.emit('canplay');
    await t.flush();
    const payload = t.h.livePayload('second-animation-cursor');
    const message = payload.continuationContents.liveChatContinuation.actions[0].addChatItemAction.item.liveChatTextMessageRenderer;
    message.id = 'second-animation';
    message.message.runs[0].text = 'fixture next';
    await t.h.answer(1, payload);
    await t.flush();
    assert.equal(animations.length, 2);
    t.h.f.value(t.h.r.player).classes.add('ad-showing');
    t.showB(4000);
    await t.flush();
    observed(t, 'NATIVE_SETTLEMENT_PENDING', 'WAIT_EXPECTED');
    assert.ok(animations.every(animation => animation.cancelled));
    assert.equal(t.h.injections.length, 1);
    animations[0].reject(Error('fixture-cancelled'));
    await t.flush();
    assert.ok(!t.logs.some(entry => entry.includes('RETIREMENT_COMPLETED')));
    animations[1].reject(Error('fixture-cancelled'));
    await t.flush();
    observed(t, 'RETIREMENT_COMPLETED');
    assert.equal(t.h.injections.length, 1);
    t.h.f.value(t.h.r.player).classes.delete('ad-showing');
    t.emit('canplay');
    await t.flush();
    assert.equal(t.h.injections.length, 2);
    assert.equal(t.h.requests.length, 3);
});

for (const cancelled of [true, false]) test('Body abort with cancellation ' + cancelled + ' stays UNKNOWN', async () => {
    const t = await start();
    let cancelAcknowledged;
    t.h.requests[0].resolve(new Response(new ReadableStream({
        cancel() { return new Promise((done, reject) => {
            cancelAcknowledged = () => cancelled ? done() : reject(Error('fixture-cancel-unknown'));
        }); }
    })));
    await t.flush();
    t.showB();
    await t.flush();
    assert.equal(typeof cancelAcknowledged, 'function');
    observed(t, 'OWNER_PENDING', 'WAIT_EXPECTED');
    assert.equal(t.h.injections.length, 1);
    cancelAcknowledged();
    await t.flush();
    observed(t, 'POST_BEGIN_UNKNOWN', 'UNKNOWN');
    observed(t, cancelled ? 'RETIREMENT_COMPLETED' : 'READ_ACCOUNTING_UNKNOWN',
        cancelled ? 'PASS' : 'DENIED_POLICY');
    t.emit('canplay');
    await t.flush();
    assert.equal(t.h.requests.length, 1);
    assert.equal(t.h.injections.length, cancelled ? 2 : 1);
    assert.ok(t.accountingRows().some(row => row.kind === 'READ' && row.stage === 'UNKNOWN'));
});

test('Successful headers after A is terminal still consume the body path under accounting', async () => {
    const t = await start();
    t.showB();
    await t.flush();
    observed(t, 'OWNER_PENDING', 'WAIT_EXPECTED');
    assert.equal(t.h.injections.length, 1);
    await t.h.answer(0, t.h.livePayload('discarded'));
    await t.flush();
    observed(t, 'BODY_ABORTED');
    observed(t, 'POST_BEGIN_UNKNOWN', 'UNKNOWN');
    observed(t, 'RETIREMENT_COMPLETED', 'PASS');
    assert.equal(t.h.injections.length, 2);
    assert.equal(t.h.requests.length, 1);
    assert.ok(t.accountingRows().some(row => row.kind === 'READ' && row.stage === 'UNKNOWN'));
    assert.equal(t.captures[0].devMeta().renderer.devState().activeDanmaku.size, 0);
});

test('Native cancel failure remains sticky UNKNOWN_DENY and cannot issue B', async () => {
    const t = await start({setup(_h, realm) {
        const create = realm.document.createElement;
        realm.document.createElement = tag => {
            const node = create(tag);
            const animate = node.animate.bind(node);
            node.animate = (...args) => {
                const animation = animate(...args);
                animation.cancel = () => { throw Error('fixture-cancel-failed'); };
                return animation;
            };
            return node;
        };
    }});
    await t.h.answer(0, t.h.livePayload('faulted-animation'));
    await t.flush();
    t.showB();
    await t.flush();
    const fault = t.logs.find(entry => entry[2] === 'RETIREMENT' && entry[3] === 'DENIED_POLICY');
    assert.ok(fault);
    t.emit('canplay'); t.emit('yt-navigate-finish');
    await t.flush();
    assert.equal(t.logs.filter(entry => entry[2] === 'RETIREMENT' && entry[3] === 'DENIED_POLICY').length, 1);
    assert.equal(t.h.injections.length, 1);
    assert.equal(t.h.requests.length, 1);
});

test('Sealed READ waits for parent-owned finalizer and deferred drain', () => {
    const exit = createEpochExitController({source: {}, document: {}});
    const {READ_ROOT, BODY_PARSE, AUDIT_FINALIZER, SOURCE_CALLBACK, DEFERRED_DRAIN} = exit.producers;
    const read = READ_ROOT.begin(), body = BODY_PARSE.begin(read);
    assert.equal(exit.seal(), true);
    assert.equal(READ_ROOT.begin(read), null);
    const audit = AUDIT_FINALIZER.begin(read), callback = SOURCE_CALLBACK.begin(audit);
    const drain = DEFERRED_DRAIN.begin(callback);
    assert.ok(audit && callback && drain);
    assert.equal(BODY_PARSE.complete(body), true);
    assert.equal(AUDIT_FINALIZER.complete(audit), true);
    assert.equal(SOURCE_CALLBACK.complete(callback), true);
    assert.equal(READ_ROOT.complete(read), true);
    exit.run(drain, () => assert.equal(exit.consumer.takeReceipt(), null));
    const receipt = exit.consumer.takeReceipt();
    assert.ok(receipt);
    assert.equal(exit.consumer.consumeReceipt(receipt), true);
    assert.equal(exit.consumer.consumeReceipt(receipt), false);
});

test('Double activity completion faults the existing ledger and invalidates local proof', () => {
    const exit = createEpochExitController({source: {}, document: {}});
    const {READ_ROOT} = exit.producers, read = READ_ROOT.begin();
    exit.seal();
    assert.equal(READ_ROOT.complete(read), true);
    assert.equal(READ_ROOT.complete(read), false);
    assert.equal(exit.consumer.status().state, 'FAULTED');
    assert.equal(exit.consumer.takeReceipt(), null);
});
