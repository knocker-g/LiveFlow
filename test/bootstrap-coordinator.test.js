const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { createBootstrapCourier } = require('../src/bootstrap-coordinator.js');
const extractBootstrap = require('../src/bootstrap-extractor.js');
const { validateEnvelope } = require('../src/bootstrap-contract.js');

const extensionId = 'a'.repeat(32), operationId = '1'.repeat(32);
const documentId = '01234567-89ab-cdef-0123-456789abcdef';
const otherDocument = '01234567-89ab-cdef-0123-456789abcdee';
const route = { tabId: 7, frameId: 0, documentId };
function main() {
    return { status: 'OK', source: 'C1', targetId: 'target', mode: 'replay',
        continuation: 'private-opaque', context: { client: { hl: 'en' } } };
}
const injection = result => [{ frameId: 0, documentId, result }];
function deferred() {
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}
function harness(options = {}) {
    const messages = [], listeners = new Set(), injections = [], permits = [];
    let spent = false;
    const channel = { sender: { id: extensionId, tab: { id: 7 }, frameId: 0, documentId },
        onDisconnect: { addListener: fn => listeners.add(fn), removeListener: fn => listeners.delete(fn) },
        postMessage: value => messages.push(value) };
    const scripting = { executeScript: args => {
        injections.push(args);
        return options.execute ? options.execute(args) : Promise.resolve(injection(main()));
    } };
    // Test-only original owner port, held outside courier/worker instances.
    const consumePermit = request => {
        permits.push(request);
        if (request.operationId !== operationId || JSON.stringify(request.route) !== JSON.stringify(route)) return null;
        if (spent) return false;
        spent = true;
        return options.permit ? options.permit(request) : true;
    };
    const create = overrides => (options.factory || createBootstrapCourier)({ scripting, extensionId, channel, operationId, consumePermit, ...overrides });
    return { channel, scripting, consumePermit, create, messages, injections, permits, listeners,
        disconnect() { for (const fn of [...listeners]) fn(); } };
}
function result(h, stage, code) {
    assert.equal(h.messages.length, 1);
    assert.deepEqual(h.messages[0].result, { status: 'ERROR', stage, code });
    assert.equal(validateEnvelope(h.messages[0]).valid, true);
    assert.equal(h.listeners.size, 0);
}

test('fixed extractor, exact browser document target, private route/correlation only', async () => {
    const h = harness(); const courier = h.create();
    assert.deepEqual(await courier.dispatch(), { status: 'DELIVERED' });
    assert.equal(h.injections.length, 1);
    assert.deepEqual(h.injections[0], { target: { tabId: 7, documentIds: [documentId] }, world: 'MAIN', func: extractBootstrap });
    assert.deepEqual(h.permits, [{ operationId, route }]);
    assert.equal(h.messages.length, 1); assert.equal(validateEnvelope(h.messages[0]).valid, true);
    assert.deepEqual(h.messages[0].route, route); assert.equal(h.messages[0].operationId, operationId);
    assert.equal(h.messages[0].result.continuation, 'private-opaque'); assert.equal(h.listeners.size, 0);
    assert.deepEqual(await courier.dispatch(), { status: 'IGNORED' }); assert.equal(h.injections.length, 1);
});

test('missing/nonconforming browser route or extension sender drops without reflection', async () => {
    const variations = [sender => delete sender.tab, sender => { sender.tab.id = -1; },
        sender => { sender.tab.id = 1.5; }, sender => delete sender.documentId,
        sender => { sender.documentId = 'invented'; }, sender => { sender.frameId = 1; },
        sender => { sender.frameId = undefined; }, sender => { sender.id = 'b'.repeat(32); }];
    for (const change of variations) {
        const h = harness(); change(h.channel.sender);
        assert.equal((await h.create().dispatch()).status, 'DROPPED');
        assert.equal(h.injections.length, 0); assert.equal(h.permits.length, 0); assert.equal(h.messages.length, 0);
        assert.equal(h.listeners.size, 0);
    }
    for (const id of [undefined, 'bad', 'A'.repeat(32)]) {
        const h = harness(); assert.equal((await h.create({ operationId: id }).dispatch()).status, 'DROPPED');
        assert.equal(h.messages.length, 0); assert.equal(h.injections.length, 0);
    }
});

test('denied, malformed or throwing private permit never injects', async () => {
    for (const [permit, expected] of [[() => false, 'DELIVERED'], [() => ({ granted: true }), 'DROPPED'],
        [() => { throw new Error('secret'); }, 'INTERRUPTED']]) {
        const h = harness({ permit }); assert.equal((await h.create().dispatch()).status, expected);
        if (expected === 'DELIVERED') result(h, 'COORDINATOR', 'PERMIT_DENIED');
        else { assert.equal(h.messages.length, 0); assert.equal(h.listeners.size, 0); }
        assert.equal(h.injections.length, 0);
    }
});

test('injection failure sanitized, terminal and never retried', async () => {
    for (const execute of [() => { throw new Error('secret-url'); }, () => Promise.reject('opaque-token')]) {
        const h = harness({ execute }), c = h.create(); await c.dispatch(); await c.dispatch();
        result(h, 'COORDINATOR', 'INJECTION_FAILED'); assert.equal(h.injections.length, 1);
        assert.equal(JSON.stringify(h.messages).includes('secret-url'), false);
    }
});

test('exactly one InjectionResult; browser frame/document equality is mandatory', async () => {
    for (const value of [undefined, null, [], injection(main()).concat(injection(main())), [null], {}]) {
        const h = harness({ execute: () => value }); await h.create().dispatch();
        result(h, 'COORDINATOR', 'RESULT_INVALID'); assert.equal(h.injections.length, 1);
    }
    for (const value of [{ frameId: 1, documentId, result: main() },
        { frameId: 0, documentId: otherDocument, result: main() },
        { frameId: 0, result: main() }, { frameId: undefined, documentId, result: main() },
        { frameId: 0, documentId: documentId.toUpperCase(), result: main() }]) {
        const h = harness({ execute: () => [value] }); await h.create().dispatch();
        result(h, 'COORDINATOR', 'RESULT_ROUTE_MISMATCH');
    }
});

test('actual M1a validator rejects malformed MAIN output, unknown/error-owner codes', async () => {
    const malformed = [undefined, {}, { ...main(), route }, { ...main(), source: 'C4' },
        { ...main(), context: { client: { hl: false } } }, { status: 'ERROR', code: 'DEADLINE_EXPIRED' },
        { status: 'ERROR', stage: 'OWNER', code: 'INVALID_RESULT' },
        { status: 'ERROR', code: 'INVALID_SOURCE', message: 'raw' }];
    for (const raw of malformed) {
        const h = harness({ execute: () => injection(raw) }); await h.create().dispatch();
        result(h, 'COORDINATOR', 'RESULT_INVALID');
    }
    const h = harness({ execute: () => injection({ status: 'ERROR', code: 'ABSENT_CONTEXT' }) });
    await h.create().dispatch(); result(h, 'MAIN', 'ABSENT_CONTEXT');
});

test('full private envelope overflow maps only to coordinator RESULT_INVALID', async () => {
    const raw = main(); raw.continuation = '\u0000'.repeat(12000);
    const h = harness({ execute: () => injection(raw) }); await h.create().dispatch();
    result(h, 'COORDINATOR', 'RESULT_INVALID'); assert.equal(h.messages[0].result.stage, 'COORDINATOR');
    assert.equal(JSON.stringify(h.messages).includes('private-opaque'), false);
});

test('duplicate dispatch while permit/injection pending cannot reinject or redeliver', async () => {
    for (const stage of ['permit', 'injection']) {
        const d = deferred(); const h = harness(stage === 'permit' ? { permit: () => d.promise } : { execute: () => d.promise });
        const c = h.create(), pending = c.dispatch();
        assert.equal((await c.dispatch()).status, 'IGNORED');
        d.resolve(stage === 'permit' ? true : injection(main()));
        assert.equal((await pending).status, 'DELIVERED');
        assert.equal(h.injections.length, 1); assert.equal(h.messages.length, 1);
    }
});

test('channel loss before grant or during injection discards all late results', async () => {
    for (const stage of ['permit', 'injection']) {
        const d = deferred(); const h = harness(stage === 'permit' ? { permit: () => d.promise } : { execute: () => d.promise });
        const c = h.create(), pending = c.dispatch();
        await Promise.resolve(); h.disconnect();
        assert.equal(h.listeners.size, 0);
        d.resolve(stage === 'permit' ? true : injection(main()));
        assert.equal((await pending).status, 'INTERRUPTED');
        assert.equal(h.messages.length, 0); assert.equal(h.injections.length, stage === 'permit' ? 0 : 1);
        assert.equal((await c.dispatch()).status, 'IGNORED');
    }
});

test('channel loss before dispatch and explicit disposal prevent any permit or injection', async () => {
    for (const disconnect of [true, false]) {
        const h = harness(), c = h.create();
        assert.equal(h.listeners.size, 1);
        if (disconnect) h.disconnect(); else c.interrupt();
        c.interrupt();
        assert.equal((await c.dispatch()).status, 'DROPPED');
        assert.equal(h.permits.length, 0); assert.equal(h.injections.length, 0);
        assert.equal(h.messages.length, 0); assert.equal(h.listeners.size, 0);
    }
});

test('stale owner route and permit revocation stay request0 without fabricated route', async () => {
    const h = harness(); h.channel.sender.documentId = otherDocument;
    assert.equal((await h.create().dispatch()).status, 'DROPPED');
    assert.equal(h.injections.length, 0); assert.equal(h.messages.length, 0);
    const d = deferred(), revoked = harness({ permit: () => d.promise });
    const p = revoked.create().dispatch(); d.resolve(false); await p;
    result(revoked, 'COORDINATOR', 'PERMIT_DENIED'); assert.equal(revoked.injections.length, 0);
});

test('worker restart cannot recover/refill owner permit; old completion stays lost', async () => {
    const d = deferred(), h = harness({ execute: () => d.promise });
    const first = h.create(), pending = first.dispatch(); await Promise.resolve(); first.interrupt();
    const restartedChannel = { ...h.channel, postMessage: value => h.messages.push(value) };
    const restarted = h.create({ channel: restartedChannel });
    await restarted.dispatch(); result(h, 'COORDINATOR', 'PERMIT_DENIED');
    d.resolve(injection(main())); assert.equal((await pending).status, 'INTERRUPTED');
    assert.equal(h.injections.length, 1); assert.equal(h.messages.length, 1);
});

test('original operation mismatch, lost send and reordered operations never reroute data', async () => {
    const h = harness(); await h.create({ operationId: '2'.repeat(32) }).dispatch();
    assert.equal(h.messages.length, 0); assert.equal(h.injections.length, 0); assert.equal(h.listeners.size, 0);
    const lost = harness(); let attempts = 0;
    lost.channel.postMessage = () => { attempts++; throw new Error('channel closed'); };
    const c = lost.create(); assert.equal((await c.dispatch()).status, 'INTERRUPTED');
    await c.dispatch(); assert.equal(attempts, 1); assert.equal(lost.listeners.size, 0);
    const a = deferred(), b = deferred(), one = harness({ execute: () => a.promise }), two = harness({ execute: () => b.promise });
    const p = one.create().dispatch(), q = two.create().dispatch();
    b.resolve(injection(main())); await q;
    a.resolve(injection({ status: 'ERROR', code: 'INVALID_CONTEXT' })); await p;
    result(one, 'MAIN', 'INVALID_CONTEXT'); assert.equal(two.messages[0].result.status, 'OK');
});

test('actual fixed extractor through mock scripting: private data only, HTTP/control0', async () => {
    let forbidden = 0;
    const window = { INNERTUBE_CONTEXT: { hl: 'en' } };
    const data = { currentVideoEndpoint: { watchEndpoint: { videoId: 'target' } }, contents: {
        twoColumnWatchNextResults: { conversationBar: { liveChatRenderer: { isReplay: true,
            continuations: [{ reloadContinuationData: { continuation: 'raw-private' } }] } } } } };
    const root = { data, isConnected: true }, document = { querySelector: () => root }; root.ownerDocument = document;
    const deny = () => { forbidden++; throw 'not permitted'; };
    const h = harness({ execute: args => {
        assert.equal(args.func, extractBootstrap); assert.equal(Object.hasOwn(args, 'args'), false);
        const result = vm.runInNewContext(`(${args.func.toString()})()`, { window, document,
            fetch: deny, XMLHttpRequest: deny, postMessage: deny, chrome: { runtime: { sendMessage: deny } },
            setTimeout: deny, console: { log: deny, error: deny } });
        return injection(result);
    } });
    const publicOutcome = await h.create().dispatch();
    assert.deepEqual(publicOutcome, { status: 'DELIVERED' });
    assert.deepEqual(Object.keys(window), ['INNERTUBE_CONTEXT']); assert.equal(forbidden, 0);
    assert.equal(h.messages[0].result.continuation, 'raw-private');
    assert.equal(JSON.stringify(publicOutcome).includes('raw-private'), false);
});

test('module import and dispatch have no public/network/storage/timer API usage', async () => {
    const requests = [];
    let forbidden = 0;
    const deny = () => { forbidden++; throw 'forbidden'; };
    const source = fs.readFileSync(require.resolve('../src/bootstrap-coordinator.js'), 'utf8');
    const context = { module: { exports: {} }, require: name => {
        requests.push(name); return name === './bootstrap-extractor.js' ? extractBootstrap : require('../src/bootstrap-contract.js');
    }, chrome: new Proxy({}, { get: deny }), fetch: deny, XMLHttpRequest: deny,
    window: new Proxy({}, { get: deny }), postMessage: deny, setTimeout: deny,
    console: { log: deny, error: deny }, localStorage: new Proxy({}, { get: deny }) };
    vm.runInNewContext(source, context);
    assert.deepEqual(requests, ['./bootstrap-extractor.js', './bootstrap-contract.js']);
    assert.deepEqual(Object.keys(context.module.exports), ['createBootstrapCourier']);
    const h = harness({ factory: context.module.exports.createBootstrapCourier });
    assert.equal((await h.create().dispatch()).status, 'DELIVERED');
    assert.equal(forbidden, 0); assert.equal(h.messages.length, 1);
});

test('duplicated asynchronous API settlements cannot overwrite the first private outcome', async () => {
    const h = harness({ execute: () => ({ then(resolve, reject) {
        resolve(injection(main()));
        resolve(injection({ status: 'ERROR', code: 'INVALID_CONTEXT' }));
        reject('late-private-error');
    } }) });
    const c = h.create(); await c.dispatch(); await c.dispatch();
    assert.equal(h.injections.length, 1); assert.equal(h.messages.length, 1);
    assert.equal(h.messages[0].result.status, 'OK'); assert.equal(h.listeners.size, 0);
});
