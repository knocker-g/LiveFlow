const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const extract = require('../src/bootstrap-extractor.js');
const { FIELDS, validateMainResult } = require('../src/bootstrap-contract.js');

function fixture(window = { INNERTUBE_CONTEXT: { client: { clientName: 'WEB' } } }) {
    const renderer = { isReplay: true, continuations: [{ reloadContinuationData: { continuation: 'opaque' } }] };
    const snapshot = { currentVideoEndpoint: { watchEndpoint: { videoId: 'target' } },
        contents: { twoColumnWatchNextResults: { conversationBar: { liveChatRenderer: renderer } } } };
    const root = { data: snapshot, isConnected: true };
    let calls = 0;
    const document = { querySelector(selector) { assert.equal(selector, 'ytd-watch-flexy'); calls++; return root; } };
    root.ownerDocument = document;
    return { window, document, root, renderer, snapshot, calls: () => calls };
}
function run(f) {
    // Actual packaged function, serialized without require/closure or installed globals.
    return JSON.parse(JSON.stringify(vm.runInNewContext(`(${extract.toString()})()`, { window: f.window, document: f.document })));
}
function error(f, code) { assert.deepEqual(run(f), { status: 'ERROR', code }); }

test('C01-C06 strict selection and INVALID stops all lower reads', () => {
    let lower = 0;
    const win = { INNERTUBE_CONTEXT: { hl: 'en' } };
    Object.defineProperty(win, 'ytcfg', { get() { lower++; throw 'forbidden'; } });
    assert.equal(run(fixture(win)).source, 'C1'); assert.equal(lower, 0);
    for (const value of [null, undefined, '', {}, false, () => 1]) {
        win.INNERTUBE_CONTEXT = value; error(fixture(win), 'INVALID_CONTEXT');
    }
    assert.equal(lower, 0);
    const c2 = { INNERTUBE_CONTEXT: { client: { hl: 'en' } } };
    Object.defineProperty(c2, 'HL', { get() { lower++; return 'bad'; } });
    assert.equal(run(fixture({ ytcfg: { data_: c2 } })).source, 'C2');
    c2.INNERTUBE_CONTEXT = null; error(fixture({ ytcfg: { data_: c2 } }), 'INVALID_CONTEXT'); assert.equal(lower, 0);
    assert.equal(run(fixture({ ytcfg: { data_: { HL: 'en' } } })).source, 'C3');
    error(fixture({}), 'ABSENT_CONTEXT');
    error(fixture({ ytcfg: { data_: {} } }), 'ABSENT_CONTEXT');
    error(fixture({ ytcfg: { data_: { HL: null } } }), 'INVALID_CONTEXT');
    error(fixture({ ytcfg: null }), 'IS_YTCFG_NOT_OBJECT');
});
test('C07-C11 nested/direct, no merge, optional omission, zero, unknown keys never read', () => {
    for (const client of [false, 0, null, undefined, '', 'marker']) {
        assert.equal(run(fixture({ INNERTUBE_CONTEXT: { client, hl: 'en' } })).context.client.hl, 'en');
    }
    error(fixture({ INNERTUBE_CONTEXT: { client: {}, hl: 'en' } }), 'INVALID_CONTEXT');
    let calls = 0;
    const context = { clientName: 0, hl: null, gl: '', visitorData: undefined };
    Object.defineProperty(context, 'unknown', { get() { calls++; throw 'not read'; } });
    context.then = () => { calls++; }; context.cycle = context; context.toJSON = () => { throw 'not called'; };
    assert.deepEqual(run(fixture({ INNERTUBE_CONTEXT: context })).context, { client: { clientName: 0 } });
    assert.equal(calls, 0);
    for (const key of FIELDS) {
        error(fixture({ INNERTUBE_CONTEXT: { [key]: false } }), 'INVALID_CONTEXT');
    }
});
test('C12/C13 H5-10 descriptor depths, accessor no bypass, traps sanitized', () => {
    let calls = 0;
    for (const depth of [0, 1, 2]) {
        let source = Object.assign(Object.create(null), { hl: 'en' });
        for (let i = 0; i < depth; i++) source = Object.create(source);
        assert.equal(run(fixture({ INNERTUBE_CONTEXT: source })).context.client.hl, 'en');
    }
    let source = { hl: 'en' }; for (let i = 0; i < 3; i++) source = Object.create(source);
    error(fixture({ INNERTUBE_CONTEXT: source }), 'PROTOTYPE_EXHAUSTED');
    const accessor = Object.create({ hl: 'en' });
    Object.defineProperty(accessor, 'hl', { get() { calls++; return 'en'; } });
    error(fixture({ INNERTUBE_CONTEXT: accessor }), 'ACCESSOR_FORBIDDEN'); assert.equal(calls, 0);
    error(fixture({ INNERTUBE_CONTEXT: new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('raw token'); } }) }), 'EXTRACTION_EXCEPTION');
    const win = Object.create(Object.create(Object.create(Object.create(null))));
    error(fixture(win), 'PROTOTYPE_EXHAUSTED');
});
test('H5-11 sole inherited watch.data getter exactly once; all other getters forbidden', () => {
    let calls = 0;
    const f = fixture(), snapshot = f.snapshot;
    delete f.root.data;
    Object.setPrototypeOf(f.root, Object.defineProperty({}, 'data', { get() { calls++; return snapshot; } }));
    assert.equal(run(f).status, 'OK'); assert.equal(calls, 1);
    Object.defineProperty(f.root, 'data', { get() { calls++; return snapshot; }, configurable: true });
    error(f, 'WATCH_ROOT_ACCESSOR_FORBIDDEN'); assert.equal(calls, 1);
    delete f.root.data;
    Object.setPrototypeOf(f.root, Object.create(Object.defineProperty({}, 'data', { get() { calls++; return snapshot; } })));
    error(f, 'WATCH_ROOT_PROTOTYPE_EXHAUSTED'); assert.equal(calls, 1);
    const g = fixture(); Object.defineProperty(g.snapshot.currentVideoEndpoint.watchEndpoint, 'videoId', { get() { calls++; return 'target'; } });
    error(g, 'WATCH_ENDPOINT_ACCESSOR_FORBIDDEN'); assert.equal(calls, 1);
});
test('C14/C15 actual extractor raw prechecks; private validation independently rejects JSON excess', () => {
    for (const [key, cap] of [['hl', 1024], ['visitorData', 8192]]) {
        assert.equal(run(fixture({ INNERTUBE_CONTEXT: { [key]: 'a'.repeat(cap) } })).status, 'OK');
        error(fixture({ INNERTUBE_CONTEXT: { [key]: 'a'.repeat(cap + 1) } }), 'PRECHECK_LIMIT');
        error(fixture({ INNERTUBE_CONTEXT: { [key]: '\u0800'.repeat(Math.floor(cap / 3) + 1) } }), 'PRECHECK_LIMIT');
    }
    const f = fixture(); f.renderer.continuations[0].reloadContinuationData.continuation = 'a'.repeat(32768);
    assert.equal(run(f).status, 'OK'); f.renderer.continuations[0].reloadContinuationData.continuation += 'a'; error(f, 'PRECHECK_LIMIT');
    for (const value of ['\ud800', '\udc00']) error(fixture({ INNERTUBE_CONTEXT: { hl: value } }), 'INVALID_STRING');
});
test('fixed source only, Live parity, root replacement and invalid mode reject', () => {
    const f = fixture(); f.renderer.isReplay = false;
    const live = run(f); assert.equal(live.mode, 'live'); assert.equal(validateMainResult(live).valid, true);
    f.renderer.isReplay = 0; error(f, 'INVALID_MODE');
    f.renderer.isReplay = true; delete f.renderer.continuations[0]; error(f, 'IS_FIRST_CONTINUATION_MISSING');
    const g = fixture(); let queries = 0; g.document.querySelector = () => ++queries === 1 ? g.root : {};
    error(g, 'IS_WATCH_ROOT_CHANGED');
    const h = fixture(); h.root.isConnected = false; error(h, 'IS_WATCH_ROOT_DISCONNECTED');
});
test('C19/C20 dormant load and extraction have no public API, network or control', () => {
    const context = { window: {}, document: new Proxy({}, { get() { throw 'top-level DOM'; } }),
        fetch() { throw 'HTTP'; }, setTimeout() { throw 'timer'; }, chrome: new Proxy({}, { get() { throw 'chrome'; } }) };
    vm.runInNewContext(fs.readFileSync(require.resolve('../src/bootstrap-extractor.js'), 'utf8'), context);
    assert.deepEqual(Object.keys(context.window), []);
    assert.equal(Object.hasOwn(context, 'extractBootstrap'), false);
    let calls = 0;
    const f = fixture({ ytcfg: { data_: { HL: 'en' }, get() { calls++; throw 'forbidden'; } } });
    assert.equal(run(f).status, 'OK'); assert.equal(calls, 0);
});

test('all 18 actual projected types independently satisfy private contract', () => {
    const numeric = ['clientName', 'utcOffsetMinutes', 'screenDensityFloat', 'screenHeightPoints', 'screenPixelDensity', 'screenWidthPoints'];
    const client = Object.fromEntries(FIELDS.map(key => [key, numeric.includes(key) ? 0 : 'x']));
    const result = run(fixture({ INNERTUBE_CONTEXT: { client } }));
    assert.equal(result.status, 'OK'); assert.deepEqual(Object.keys(result.context.client), FIELDS);
    assert.equal(validateMainResult(result).valid, true);
    for (const [key, value] of [['hl', 0], ['utcOffsetMinutes', 0.5], ['screenHeightPoints', -1],
        ['screenPixelDensity', Infinity], ['screenDensityFloat', -1], ['clientName', Number.MAX_SAFE_INTEGER + 1]]) {
        error(fixture({ INNERTUBE_CONTEXT: { [key]: value } }), 'INVALID_CONTEXT');
    }
});
test('source/leaf nearest accessors never invoked; unknown getters and ytcfg.get unread', () => {
    let calls = 0;
    for (const [container, key] of [[{}, 'INNERTUBE_CONTEXT'], [{}, 'ytcfg']]) {
        Object.defineProperty(container, key, { get() { calls++; return {}; } });
        error(fixture(container), 'ACCESSOR_FORBIDDEN');
    }
    const cfg = { data_: { HL: 'en' } };
    Object.defineProperty(cfg, 'get', { get() { calls++; throw 'never'; } });
    assert.equal(run(fixture({ ytcfg: cfg })).source, 'C3');
    const source = Object.create({ hl: 'en' }); source.hl = undefined;
    error(fixture({ INNERTUBE_CONTEXT: source }), 'INVALID_CONTEXT');
    assert.equal(calls, 0);
});
test('fixed path target/token bounds, no coercion or alternate continuation', () => {
    const f = fixture();
    f.snapshot.currentVideoEndpoint.watchEndpoint.videoId = 'a'.repeat(1024);
    assert.equal(run(f).status, 'OK');
    f.snapshot.currentVideoEndpoint.watchEndpoint.videoId += 'a'; error(f, 'PRECHECK_LIMIT');
    const g = fixture(); let calls = 0;
    g.renderer.continuations[0].reloadContinuationData.continuation = { toString() { calls++; return 'opaque'; } };
    g.renderer.continuations[1] = { reloadContinuationData: { continuation: 'fallback' } };
    error(g, 'INVALID_CONTINUATION'); assert.equal(calls, 0);
    const h = fixture(); h.renderer.continuations[0].reloadContinuationData.continuation = '😀\\"\u0000';
    assert.equal(run(h).continuation, '😀\\"\u0000');
});
test('actual MAIN context can only pass provisional checks; private JSON cap remains independent', () => {
    const client = Object.fromEntries(['clientName', 'clientVersion', 'hl', 'gl', 'userInterfaceTheme', 'timeZone'].map(key => [key, '\u0000'.repeat(1024)]));
    const result = run(fixture({ INNERTUBE_CONTEXT: client }));
    assert.equal(result.status, 'OK'); assert.equal(validateMainResult(result).code, 'CONTEXT_LIMIT');
});
test('hostile replaced intrinsic failure sanitized without exception property access', () => {
    const f = fixture();
    const output = vm.runInNewContext(`Object.getOwnPropertyDescriptor = () => { throw { get message() { throw 'leak'; } }; }; (${extract.toString()})()`,
        { window: f.window, document: f.document });
    assert.equal(output.status, 'ERROR'); assert.equal(output.code, 'WATCH_ROOT_EXTRACTION_EXCEPTION');
    assert.deepEqual(Object.keys(output), ['status', 'code']);
});
test('returned fixed DTO has no inherited serialization/thenable hooks', () => {
    const f = fixture();
    const output = vm.runInNewContext(`Object.prototype.toJSON = () => { throw 'hook'; };
        Object.prototype.then = () => { throw 'thenable'; }; (${extract.toString()})()`,
    { window: f.window, document: f.document });
    for (const value of [output, output.context, output.context.client]) assert.equal(Object.getPrototypeOf(value), null);
    assert.equal(output.status, 'OK'); assert.equal(validateMainResult(output).valid, true);
});
