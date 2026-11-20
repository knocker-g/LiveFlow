const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const manifest = require('../manifest.json');
const main = fs.readFileSync(require.resolve('../src/page-state-main.js'), 'utf8').replaceAll('\r\n', '\n');
const compiled=import('./fixtures/compiled-production.mjs');
const compiledHarness=async options=>(await compiled).compiledFixture(manifest,options);

test('release manifest excludes development-only replay hook instrumentation', () => {
    const loaded = manifest.content_scripts.flatMap(entry => entry.js);
    assert.equal(loaded.includes('src/replay-schema-probe.js'), false);
    assert.equal(loaded.includes('src/replay-schema-probe-core.js'), false);
});

for (const name of ['LiveFlowReplayCredentiallessSchemaDiagnostic',
    'LiveFlowReplayForegroundRetainedReanchorDiagnostic', 'LiveFlowReplayPlayerSeekActiveDiagnostic']) {
    test(`release ${name} exposes no arm/run command`, async () => {
        const actual=await compiledHarness();
        assert.equal(Object.hasOwn(actual.realm,name),false);
        assert.equal(actual.listeners.has('message'),false);
        // Retain the original unsafe source as a negative oracle: manifest
        // exclusion alone is not a replacement for executing the release graph.
        const start = main.indexOf(`    window.${name} = Object.freeze({`);
        assert.ok(start>=0,'negative legacy API fixture remains available');
        const end = main.indexOf('\n    });', start) + '\n    });'.length;
        assert.ok(end > start);
        const context = vm.createContext({ window: {}, replayCredentiallessSchemaDiagnosticStatus() {},
            replayForegroundRetainedStatus() {}, replayPlayerSeekDiagnosticStatus() {} });
        vm.runInContext(main.slice(start, end), context);
        assert.ok(['function'].includes(typeof context.window[name].arm)||typeof context.window[name].run==='function');
    });
}

function messageHarness() {
    const calls = [];
    let handler;
    const window = { location: { origin: 'https://fixture.invalid' },
        addEventListener(type, fn) { assert.equal(type, 'message'); handler = fn; } };
    const context = vm.createContext({ window, runtimeUserEnabled: false,
        pageState: { mode: 'replay' }, pageLifecycleGeneration: 5, replayBootstrapEligibilityLifecycleId: 5,
        navigationPending: false, targetCurrent: true,
        isCurrentPageStateTarget() { return context.targetCurrent; },
        beginReplayRestart(reason) { calls.push(['restart', reason]); },
        performRead() { throw Error('UNEXPECTED_REQUEST'); } });
    const constants = [...main.matchAll(/^    const [A-Z_]+TYPE = '[^']+';/gm)].map(m => m[0]).join('\n');
    const start = main.indexOf('    function startReplayBootstrap(');
    const end = main.indexOf('\n    }', start) + '\n    }'.length;
    const listenerStart = main.indexOf("    window.addEventListener('message', (event) => {");
    const listenerEnd = main.indexOf('\n    });', listenerStart) + '\n    });'.length;
    assert.ok(start >= 0 && end > start && listenerStart >= 0 && listenerEnd > listenerStart);
    // Execute the actual listener and actual bootstrap currentness gate, not a model.
    vm.runInContext(constants + '\n' + main.slice(start, end) + '\n' + main.slice(listenerStart, listenerEnd), context);
    return { context, calls, send(generation, overrides = {}) {
        handler({ source: window, origin: window.location.origin,
            data: { source: 'liveflow-content-script', type: 'LIVEFLOW_REQUEST_CHAT_READ_ONCE',
                pageLifecycleGeneration: generation }, ...overrides });
    } };
}

for (const boundary of ['target', 'navigation']) {
    test(`READ input cannot enable/restart across invalid ${boundary} currentness`, async () => {
        const h=await compiledHarness({display:false});
        if(boundary==='target')h.f.f.value(h.f.f.document).url='https://www.youtube.com/watch?v=other';
        await h.send({source:'liveflow-content-script',type:'LIVEFLOW_REQUEST_CHAT_READ_ONCE',pageLifecycleGeneration:5});
        assert.equal(h.f.requests.length,0);assert.equal(h.f.injections.length,0);assert.deepEqual(h.writes,[]);
    });
}

test('same-page current READ hint alone cannot authorize user Enable', async () => {
    const h=await compiledHarness({display:false});
    await h.send({source:'liveflow-content-script',type:'LIVEFLOW_REQUEST_CHAT_READ_ONCE',pageLifecycleGeneration:5});
    assert.equal(h.f.requests.length,0);assert.equal(h.f.injections.length,0);assert.deepEqual(h.writes,[]);
    const unsafe=messageHarness();unsafe.context.replayBootstrapEligibilityLifecycleId=-1;unsafe.send(5);
    assert.equal(unsafe.context.runtimeUserEnabled,true,'negative oracle rejects legacy direct enable');
});

test('same-page STOP hint alone cannot authorize user Disable', async () => {
    const actual=await compiledHarness({mode:'live'});
    assert.equal(actual.f.requests.length,1);
    await actual.send({source:'liveflow-content-script',type:'LIVEFLOW_STOP_CHAT_READ_LOOP'});
    actual.f.requests[0].resolve({status:200,json:async()=>actual.f.livePayload()});await actual.f.flush();
    await actual.f.tick(1000);
    assert.equal(actual.f.requests.length,2,'public STOP cannot stop genuine Live cursor progression');
    assert.deepEqual(actual.writes,[]);
    const h = messageHarness();
    h.context.runtimeUserEnabled = true;
    for (const name of ['terminateReplayForegroundRetainedDiagnostic', 'observeReplayControlShadow',
        'invalidateReplayCredentiallessSchemaDiagnostic', 'invalidateReplaySeekAuthority', 'stopReadLoop']) {
        h.context[name] = (...args) => h.calls.push([name, ...args]);
    }
    h.send(5, { data: { source: 'liveflow-content-script', type: 'LIVEFLOW_STOP_CHAT_READ_LOOP' } });
    assert.equal(h.context.runtimeUserEnabled, false,'negative oracle rejects legacy public disable');
    assert.ok(h.calls.length>0);
});

test('wrong-window and wrong-origin inputs do not enable the read path', async () => {
    const h=await compiledHarness({display:false});
    await h.send({source:'liveflow-content-script',type:'LIVEFLOW_REQUEST_CHAT_READ_ONCE'},{source:{}});
    await h.send({source:'liveflow-content-script',type:'LIVEFLOW_REQUEST_CHAT_READ_ONCE'},{origin:'https://foreign.invalid'});
    assert.equal(h.f.requests.length,0);assert.deepEqual(h.writes,[]);
});

for (const generation of [undefined, 4, '5']) {
    test(`forged invalid-generation READ input (${typeof generation}) does not re-enable Product`, async () => {
        const h=await compiledHarness({display:false});
        const event={source:'liveflow-content-script',type:'LIVEFLOW_REQUEST_CHAT_READ_ONCE',pageLifecycleGeneration:generation};
        await h.send(event);await h.send(event);
        assert.equal(h.f.requests.length,0);assert.deepEqual(h.writes,[]);
    });
}
