'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {createShell} = require('./d9-test.cjs');
const {inject} = require('./d5-test.cjs');
const {liveWitness} = require('./d7-test.cjs');

async function start(shell, {vetoMeasurements = [], recover = false, configureTimers} = {}) {
    let target = 'target', ready = !recover, rectangles = 0, vetoes = 0;
    const logs = [], animations = [];
    const t = await shell({b2: true, diagnostics: true, configure({h, realm}) {
        configureTimers?.(realm);
        assert.deepEqual(h.f.value(h.f.watch).queries['ytd-live-chat-frame iframe'], []);
        inject(h, args => {
            liveWitness(args).videoDetails.videoId = target;
            args.watch.currentVideoEndpoint.watchEndpoint.videoId = target;
            if (!ready) args.root.data = undefined;
        });
        const create = realm.document.createElement;
        realm.document.createElement = (...args) => {
            const node = create(...args);
            const animate = node.animate;
            if (typeof animate === 'function') node.animate = function (...motion) {
                const animation = animate.apply(this, motion);
                animations.push(animation);
                return animation;
            };
            const rect = node.getBoundingClientRect;
            if (vetoMeasurements.length && rect) node.getBoundingClientRect = function () {
                const value = rect.call(this);
                // A normal change in measured width between the first probe
                // and render. The real Renderer must veto that candidate.
                if (this.className === 'liveflow-danmaku' && vetoMeasurements.includes(++rectangles)) {
                    vetoes++;
                    return {...value, width: value.width + 45};
                }
                return value;
            };
            return node;
        };
    }, consoleFor: () => Object.fromEntries(['log', 'info', 'warn', 'error'].map(level =>
        [level, (...entry) => { if (entry[0] === 'LF_D1') logs.push(entry); }]))});
    if (recover) {
        assert.equal(t.h.injections.length, 1);
        assert.equal(t.h.requests.length, 0);
        ready = true;
        t.h.advanceClock(100);
        t.emit('yt-page-data-updated');
        await t.flush();
        assert.equal(t.h.injections.length, 2);
    }
    return {...t, logs, animations, vetoes: () => vetoes, async advance(at) {
        t.h.advanceClock(at);
        await t.flush();
    }, async go(next, at) {
        target = next;
        t.h.advanceClock(at);
        t.show(next);
        t.emit('yt-navigate-start');
        t.emit('yt-page-data-updated');
        await t.flush();
    }};
}

async function answer(t, index, size = 1) {
    assert.ok(t.h.requests[index]);
    const body = t.h.livePayload('fixture-follow-' + index);
    const actions = body.continuationContents.liveChatContinuation.actions;
    const action = actions[0];
    actions.splice(0, 1, ...Array.from({length: size}, (_, ordinal) => {
        const row = structuredClone(action);
        const message = row.addChatItemAction.item.liveChatTextMessageRenderer;
        message.id = 'fixture-' + index + '-' + ordinal;
        message.message.runs[0].text = 'fixture ' + ordinal;
        return row;
    }));
    await t.h.answer(index, body);
    await t.flush();
}

function withPrivateInspection(base) {
    return {createReader(options) {
        const reader = base.createReader(options);
        const file = 'src/production-content.js', code = reader.read(file);
        const anchor = 'devMeta:()=>({owner,ownerPort,view,route,target,devClosure,renderer:hooks.renderer})';
        assert.equal(code.split(anchor).length, 2);
        reader.virtual[file] = code.replace(anchor, anchor.replace('devClosure,', 'devClosure,registry,collector,'));
        return reader;
    }};
}

async function retryAfterGeometryDrop(shell, recover = false, inspect = false, vetoMeasurements = [2]) {
    const t = await start(shell, {vetoMeasurements, recover});
    await answer(t, 0);
    assert.equal(t.vetoes(), 1);
    assert.equal(t.animations.length, 0);
    const base = recover ? 100 : 0;
    for (const offset of [200, 400, 600, 800, 1000]) await t.advance(base + offset);
    assert.equal(t.vetoes(), vetoMeasurements.length);
    assert.equal(t.animations.length, 1);
    let upstream;
    if (inspect) {
        const {registry, collector} = t.captures[0].devMeta();
        upstream = {registry: [...registry.status().faults], collector: [...collector.snapshot().faults]};
    }
    await answer(t, 1, 3);
    for (const offset of [1200, 1400, 1600, 1800]) await t.advance(base + offset);
    if (inspect) {
        const {renderer} = t.captures[0].devMeta();
        assert.deepEqual({...upstream, renderer: [...renderer.observationStatus().faults]},
            {registry: [], collector: [], renderer: []});
        assert.ok(renderer.devState().activeDanmaku.size >= 2);
    }
    assert.ok(!t.logs.some(entry => entry.includes('IDENTITY_INVALID')));
    assert.equal(t.animations.length, 4);
    for (const animation of t.animations) animation.resolve();
    await t.flush();
    if (inspect) {
        const {registry, collector, renderer} = t.captures[0].devMeta();
        assert.deepEqual({registry: [...registry.status().faults], collector: [...collector.snapshot().faults],
            renderer: [...renderer.observationStatus().faults]}, {registry: [], collector: [], renderer: []});
    }
    if (recover) await t.go(null, base + 2000);
    await t.go('BBBBBBBBBBB', base + 2100);
    assert.ok(t.logs.some(entry => entry.includes('RETIREMENT_COMPLETED')));
    assert.equal(t.h.injections.length, recover ? 3 : 2);
    await answer(t, 2);
    assert.equal(t.animations.length, 5);
    assert.ok(!t.logs.some(entry => ['CONTENT_FIRST_FAULT', 'SCHEDULER_FIRST_FAULT',
        'REGISTRY_FIRST_FAULT', 'COLLECTOR_FIRST_FAULT', 'RENDERER_FIRST_FAULT'].includes(entry[2])));
    if (inspect) {
        const {registry, collector, renderer} = t.captures[1].devMeta();
        assert.deepEqual({registry: [...registry.status().faults], collector: [...collector.snapshot().faults],
            renderer: [...renderer.observationStatus().faults]}, {registry: [], collector: [], renderer: []});
    }
    return t;
}

module.exports = {retryAfterGeometryDrop, start, answer, withPrivateInspection};

if (require.main === module) {
    const red = process.argv.includes('--red');
    const shell = createShell(withPrivateInspection(require(red ? './d9r-renderer-reader.cjs' : './d9r-identity-reader.cjs')));
    test('Functional: a normal geometry veto permits a second exact attempt on the same Item', async () => {
        await retryAfterGeometryDrop(shell, false, true);
    });
    test('Diagnostic: invalid registration has a fixed I1 site and remains denied', async () => {
        const t = await start(shell), {renderer} = t.captures[0].devMeta();
        assert.equal(renderer.registerAttempt(null, null, null), null);
        assert.equal(renderer.observationStatus().state, 'UNKNOWN');
        assert.ok(t.logs.some(entry => entry[2] === 'ATTEMPT_REGISTRATION' && entry[4] === 'I1_REGISTRATION_INPUT'));
    });
    if (!red) {
        test('Recovery with overlapping animations and multi-message READ can retire through TOP', async () => {
            await retryAfterGeometryDrop(shell, true, true);
        });
        test('Genuine invalid upstream proofs remain sticky with fixed first reasons', async () => {
            const t = await start(shell), {registry, collector} = t.captures[0].devMeta();
            collector.observe('item', null);
            registry.observeRenderer(null);
            assert.ok(collector.snapshot().faults.includes('PROOF_INVALID'));
            assert.ok(registry.status().faults.includes('DUPLICATE_PROOF'));
            assert.deepEqual(t.logs.filter(entry => ['COLLECTOR_FIRST_FAULT','REGISTRY_FIRST_FAULT'].includes(entry[2]))
                .map(entry => entry[4]), ['PROOF_INVALID', 'DUPLICATE_PROOF']);
        });
    }
}
