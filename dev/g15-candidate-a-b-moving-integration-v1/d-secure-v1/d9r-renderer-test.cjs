'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {runInNewContext} = require('node:vm');
const {createShell} = require('./d9-test.cjs');
const {inject} = require('./d5-test.cjs');
const {liveWitness} = require('./d7-test.cjs');

async function start(shell, mode = 'crossRealm') {
    let target = 'target';
    const animations = [], logs = [];
    const t = await shell({b2: true, diagnostics: true,
        configure({h, realm}) {
            assert.deepEqual(h.f.value(h.f.watch).queries['ytd-live-chat-frame iframe'], []);
            inject(h, args => {
                liveWitness(args).videoDetails.videoId = target;
                args.watch.currentVideoEndpoint.watchEndpoint.videoId = target;
            });
            const create = realm.document.createElement;
            realm.document.createElement = tag => {
                const node = create(tag);
                const animate = node.animate;
                if (typeof animate === 'function') node.animate = function (...args) {
                    const animation = animate.apply(this, args);
                    const foreign = runInNewContext(`(() => {
                        let resolve, reject;
                        const finished = new Promise((yes, no) => { resolve = yes; reject = no; });
                        return {finished, resolve, reject};
                    })()`);
                    assert.notEqual(foreign.finished.then, Promise.prototype.then);
                    if (mode === 'species-error') Object.defineProperty(foreign.finished, 'constructor', {
                        value: {get [Symbol.species]() { throw Error('fixture species failure'); }}
                    });
                    const cancel = mode !== 'crossRealm' ? () => {} : () => {
                        foreign.reject(Error('fixture cancellation'));
                    };
                    Object.defineProperty(animation, 'finished', {value: mode === 'unobservable' ?
                        {then() { return {catch() {}}; }} : foreign.finished});
                    animation.cancel = cancel;
                    animations.push({node, ...foreign});
                    return animation;
                };
                return node;
            };
        },
        consoleFor: () => Object.fromEntries(['log', 'info', 'warn', 'error'].map(level =>
            [level, (...entry) => { if (entry[0] === 'LF_D1') logs.push(entry); }]))
    });
    return {...t, animations, logs, async go(next, at) {
        target = next;
        t.h.advanceClock(at);
        t.show(next);
        t.emit('yt-navigate-start');
        t.emit('yt-page-data-updated');
        await t.flush();
    }};
}

async function render(t, index) {
    assert.ok(t.h.requests[index], 'expected existing READ');
    const payload = t.h.livePayload('fixture-next-' + index);
    const message = payload.continuationContents.liveChatContinuation.actions[0].addChatItemAction.item.liveChatTextMessageRenderer;
    message.id = 'fixture-row-' + index;
    message.message.runs[0].text = 'fixture text ' + index;
    await t.h.answer(index, payload);
    await t.flush();
}

async function naturalSpa(shell, throughTop = false) {
    const t = await start(shell);
    await render(t, 0);
    assert.equal(t.animations.length, 1);
    t.h.f.value(t.h.r.video).readyState = 1;
    t.emit('canplay');
    await t.flush();
    assert.ok(t.logs.some(entry => entry.includes('WAIT_MEDIA')));
    t.h.f.value(t.h.r.video).readyState = 4;
    t.emit('canplay');
    t.animations[0].resolve();
    await t.flush();
    assert.equal(t.animations[0].node.isConnected, false);
    if (throughTop) await t.go(null, 1000);
    await t.go('BBBBBBBBBBB', throughTop ? 2000 : 1000);
    assert.ok(t.logs.some(entry => entry.includes('RETIREMENT_COMPLETED')),
        'no Full-L1 closure after native settlement: ' + JSON.stringify(t.logs
            .filter(entry => entry[2] === 'RETIREMENT').map(entry => entry[4])));
    assert.equal(t.h.injections.length, 2);
    await render(t, 1);
    assert.equal(t.animations.length, 2);
    return t;
}

async function delayedReject(shell) {
    const t = await start(shell, 'delayed');
    await render(t, 0);
    t.h.advanceClock(1000);
    await t.flush();
    await render(t, 1);
    assert.equal(t.animations.length, 2);
    const renderer = t.captures[0]?.devMeta().renderer;
    const rect = t.realm.Element.prototype.getBoundingClientRect;
    t.realm.Element.prototype.getBoundingClientRect = function () {
        const result = rect.call(this);
        return this === t.h.r.player ? {...result, width: result.width - 10} : result;
    };
    t.emit('resize');
    await t.flush();
    assert.ok(t.animations.every(animation => !animation.node.isConnected));
    if (renderer) {
        assert.equal(renderer.observationStatus().unresolved, 2);
        assert.equal(renderer.observationStatus().state, 'OBSERVING');
    }
    t.h.f.value(t.h.r.player).classes.add('ad-showing');
    await t.go('BBBBBBBBBBB', 3000);
    assert.ok(t.logs.some(entry => entry.includes('NATIVE_SETTLEMENT_PENDING')));
    assert.equal(t.h.injections.length, 1);
    t.animations[1].reject(Error('fixture cancellation'));
    await t.flush();
    assert.equal(t.h.injections.length, 1);
    t.animations[0].reject(Error('fixture cancellation'));
    await t.flush();
    assert.ok(t.logs.some(entry => entry.includes('RETIREMENT_COMPLETED')));
    assert.equal(t.h.injections.length, 1);
    t.h.f.value(t.h.r.player).classes.delete('ad-showing');
    t.emit('canplay');
    await t.flush();
    assert.equal(t.h.injections.length, 2);
    await render(t, 2);
    assert.equal(t.animations.length, 3);
    return t;
}

async function deniedSettlement(shell, mode) {
    const t = await start(shell, mode);
    await render(t, 0);
    await t.go('BBBBBBBBBBB', 1000);
    t.h.advanceClock(2000);
    t.emit('canplay');
    t.emit('yt-page-data-updated');
    await t.flush();
    assert.equal(t.h.injections.length, 1);
    assert.equal(t.h.requests.length, 1);
    const closure = t.captures[0]?.devMeta().devClosure;
    if (closure) assert.equal(closure.receipt(), null);
    assert.ok(t.logs.some(entry => entry[2] === 'RETIREMENT' && entry[3] === 'DENIED_POLICY'));
    assert.ok(!t.logs.some(entry => entry.includes('RETIREMENT_COMPLETED')));
    assert.deepEqual(t.logs.filter(entry => entry[2] === 'RENDERER_FIRST_FAULT').map(entry => entry[4]),
        ['SETTLEMENT_UNOBSERVABLE']);
    return {data: 1, read: 1, successorData: 0, retirement: 'DENIED_POLICY', firstFault: 'SETTLEMENT_UNOBSERVABLE'};
}

async function emittedRendererSmoke(shell, negativeShell = shell) {
    const result = {};
    for (const [name, execute, expected] of [
        ['crossRealmSpa', () => naturalSpa(shell), {data: 2, read: 2, animations: 2}],
        ['crossRealmTop', () => naturalSpa(shell, true), {data: 2, read: 2, animations: 2}],
        ['delayedNativeReject', () => delayedReject(shell), {data: 2, read: 3, animations: 3}]
    ]) {
        const t = await execute();
        result[name] = {data: t.h.injections.length, read: t.h.requests.length,
            animations: t.launches.filter(item => item === 'liveflow-danmaku').length};
        assert.deepEqual(result[name], expected);
    }
    result.unobservableSettlement = await deniedSettlement(negativeShell, 'unobservable');
    result.speciesSubscriptionFailure = await deniedSettlement(negativeShell, 'species-error');
    return result;
}

module.exports = {naturalSpa, emittedRendererSmoke, deniedSettlement};

if (require.main === module) {
    const shell = createShell(require(process.argv.includes('--red') ? './d9r-plus-reader.cjs' : './d9r-renderer-reader.cjs'));
    test('Functional: a genuinely settled cross-realm native Promise can retire and B moves', async () => {
        await naturalSpa(shell);
    });
    test('Functional: forty-one successive cross-realm native settlements release records', async () => {
        const t = await start(shell), renderer = t.captures[0].devMeta().renderer;
        for (let i = 0; i < 41; i++) {
            t.h.advanceClock(i * 1000);
            await t.flush();
            await render(t, i);
            assert.equal(t.animations.length, i + 1);
            t.animations[i].resolve();
            await t.flush();
            assert.equal(renderer.observationStatus().unresolved, 0, 'natural settlement must retire observation');
            assert.equal(renderer.devState().activeDanmaku.size, 0);
        }
        assert.equal(renderer.observationStatus().state, 'OBSERVING');
    });
    test('Diagnostic: first unobservable native settlement is logged once and B is denied', async () => {
        const t = await start(shell, 'unobservable');
        await render(t, 0);
        await t.go('BBBBBBBBBBB', 1000);
        assert.equal(t.h.injections.length, 1);
        assert.equal(t.captures[0].devMeta().devClosure.receipt(), null);
        assert.equal(t.logs.filter(entry => entry[2] === 'RENDERER_FIRST_FAULT' &&
            entry[4] === 'SETTLEMENT_UNOBSERVABLE').length, 1);
    });
    if (!process.argv.includes('--red')) {
        test('Natural settlement remains correct through TOP', async () => { await naturalSpa(shell, true); });
        test('Geometry cleanup and ad wait cannot bypass either native rejection', async () => { await delayedReject(shell); });
        test('First sticky fault and pre-cleanup denial remain separately observable', async () => {
            const t = await start(shell), {renderer, devClosure} = t.captures[0].devMeta();
            await render(t, 0);
            t.animations[0].resolve();
            await t.flush();
            assert.equal(renderer.registerAttempt(null, null, null), null);
            assert.equal(renderer.registerAttempt(null, null, null), null);
            await t.go('BBBBBBBBBBB', 1000);
            assert.equal(renderer.observationStatus().state, 'UNKNOWN');
            assert.equal(devClosure.receipt(), null);
            assert.equal(t.h.injections.length, 1);
            assert.deepEqual(t.logs.filter(entry => entry[2] === 'RENDERER_FIRST_FAULT').map(entry => entry[4]),
                ['IDENTITY_INVALID']);
            assert.ok(t.logs.some(entry => entry[2] === 'RENDERER_RETIREMENT' && entry[4] === 'RENDERER_BEFORE_FINAL_CLEANUP'));
        });
    }
}
