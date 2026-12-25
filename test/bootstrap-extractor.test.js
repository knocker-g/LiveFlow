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
    const top = {};
    Object.defineProperty(top, 'INNERTUBE_CONTEXT', { get() { calls++; return {}; } });
    // A forbidden first source is no reason to run the one allowed getter of the second.
    Object.defineProperty(top, 'ytcfg', { get() { calls++; return {}; } });
    error(fixture(top), 'ACCESSOR_FORBIDDEN');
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

// The page as it was met on Quetta for Android: the browser puts an accessor of its own in the place of window.ytcfg, and all below it is plain data.
function guarded(config = {}, { mode = 'replay', define, state = { calls: 0 } } = {}) {
    const client = Object.fromEntries(FIELDS.filter(key => !['userInterfaceTheme', 'clientFormFactor', 'timeZone'].includes(key)).map(key =>
        [key, ['utcOffsetMinutes', 'screenDensityFloat', 'screenHeightPoints', 'screenPixelDensity', 'screenWidthPoints'].includes(key) ? 1 : 'x']));
    const plain = { data_: { INNERTUBE_CONTEXT: { client: { ...client, clientName: 'WEB', platform: 'DESKTOP' } } }, ...config };
    // INNERTUBE_CONTEXT is absent, and the prototypes of window go deeper than the search does.
    let win = {}; for (let i = 0; i < 4; i++) win = Object.create(win);
    const f = fixture(win), snapshot = f.snapshot;
    Object.defineProperty(win, 'ytcfg', define?.(plain, state, f) ??
        { get() { state.calls++; state.self = this; return plain; }, set() { state.set = true; }, configurable: true });
    f.renderer.isReplay = mode === 'replay';
    delete f.root.data;
    Object.setPrototypeOf(f.root, Object.defineProperty({}, 'data', { get() { state.data = (state.data ?? 0) + 1; return f.current ?? snapshot; } }));
    return Object.assign(f, { state, plain });
}
const accessor = get => (plain, state, f) => ({ get() { state.calls++; return get(plain, f, state); }, configurable: true });

test('window.ytcfg as an own accessor: read once, same result as plain data, for live and replay', () => {
    for (const mode of ['live', 'replay']) {
        const f = guarded({}, { mode }), result = run(f);
        assert.deepEqual([result.status, result.source, result.mode, result.targetId], ['OK', 'C2', mode, 'target']);
        assert.equal(Object.keys(result.context.client).length, 15);
        assert.equal(f.state.calls, 1); assert.equal(f.state.data, 1); assert.equal(f.state.set, undefined);
        assert.equal(validateMainResult(result).valid, true);
        const same = guarded({}, { mode, define: plain => ({ value: plain }) });
        assert.deepEqual(run(same), result); assert.equal(same.state.calls, 0);
    }
});
test('the accessor of window.ytcfg gives no trust to what it returns', () => {
    const cases = [
        [() => null, 'IS_YTCFG_NOT_OBJECT'], [() => undefined, 'IS_YTCFG_NOT_OBJECT'], [() => 'x', 'IS_YTCFG_NOT_OBJECT'],
        [() => () => 1, 'IS_YTCFG_NOT_OBJECT'], [() => Promise.resolve({}), 'PROTOTYPE_EXHAUSTED', 'ABSENT_CONTEXT'], [() => ({}), 'ABSENT_CONTEXT'],
        [() => ({ data_: null }), 'IS_YTCFG_DATA_NOT_OBJECT'], [() => ({ data_: {} }), 'ABSENT_CONTEXT'],
        [() => ({ data_: { INNERTUBE_CONTEXT: null } }), 'INVALID_CONTEXT'],
        [() => ({ data_: { INNERTUBE_CONTEXT: { client: { hl: {} } } } }), 'INVALID_CONTEXT'],
        [() => ({ data_: { INNERTUBE_CONTEXT: { client: { hl: 'a'.repeat(1025) } } } }), 'PRECHECK_LIMIT'],
        [() => ({ data_: { INNERTUBE_CONTEXT: { client: { hl: '\ud800' } } } }), 'INVALID_STRING'],
        [() => { throw { get message() { throw 'leak'; } }; }, 'EXTRACTION_EXCEPTION'],
        [() => new Proxy({}, { getOwnPropertyDescriptor() { throw 'trap'; } }), 'EXTRACTION_EXCEPTION']];
    for (const [get, ...codes] of cases) {
        const f = guarded({}, { define: accessor(get) }), result = run(f);
        assert.equal(result.status, 'ERROR'); assert.ok(codes.includes(result.code), result.code);
        assert.deepEqual(Object.keys(result), ['status', 'code']); assert.equal(f.state.calls, 1);
    }
});
test('no other accessor is allowed: below window.ytcfg, inherited, without a getter, or put there later', () => {
    let calls = 0; const get = () => { calls++; return {}; };
    const below = [() => Object.defineProperty({}, 'data_', { get }),
        () => ({ data_: Object.defineProperty({}, 'INNERTUBE_CONTEXT', { get }) }),
        () => ({ data_: { INNERTUBE_CONTEXT: Object.defineProperty({}, 'client', { get }) } }),
        () => ({ data_: { INNERTUBE_CONTEXT: { client: Object.defineProperty({}, 'hl', { get }) } } })];
    for (const make of below) error(guarded({}, { define: accessor(make) }), 'ACCESSOR_FORBIDDEN');
    error(fixture(Object.create(Object.defineProperty({}, 'ytcfg', { get }))), 'ACCESSOR_FORBIDDEN');
    error(fixture(Object.defineProperty({}, 'ytcfg', { set() {} })), 'ACCESSOR_FORBIDDEN');
    // The getter of the page data runs later. It cannot bring in a getter, nor change the one that was read.
    const late = guarded({}, { define: plain => ({ value: plain, configurable: true }) }), swapped = guarded();
    for (const f of [late, swapped]) {
        const snapshot = f.snapshot;
        Object.setPrototypeOf(f.root, Object.defineProperty({}, 'data', { get() { Object.defineProperty(f.window, 'ytcfg', { get }); return snapshot; } }));
        error(f, 'ACCESSOR_FORBIDDEN');
    }
    assert.equal(calls, 0); assert.equal(swapped.state.calls, 1);
});
test('the accessor is not run when it is not needed', () => {
    const first = guarded(); first.window.INNERTUBE_CONTEXT = { hl: 'en' };
    assert.equal(run(first).source, 'C1'); assert.equal(first.state.calls, 0);
    const none = guarded(); none.document.querySelector = () => null;
    error(none, 'IS_WATCH_ROOT_ABSENT'); assert.equal(none.state.calls, 0);
    const gone = guarded(); gone.root.isConnected = false;
    error(gone, 'IS_WATCH_ROOT_DISCONNECTED'); assert.equal(gone.state.calls, 0);
});
test('what the accessor does to the page is seen: a new video is read as the new one, a new or lost root is refused', () => {
    const next = structuredClone(guarded().snapshot);
    next.currentVideoEndpoint.watchEndpoint.videoId = 'next';
    next.contents.twoColumnWatchNextResults.conversationBar.liveChatRenderer.continuations[0].reloadContinuationData.continuation = 'other';
    const moved = run(guarded({}, { define: accessor((plain, f) => { f.current = next; return plain; }) }));
    assert.deepEqual([moved.targetId, moved.continuation], ['next', 'other']);
    // The same object changed in place.
    const edited = run(guarded({}, { define: accessor((plain, f) => { f.snapshot.currentVideoEndpoint.watchEndpoint.videoId = 'edited'; return plain; }) }));
    assert.equal(edited.targetId, 'edited');
    error(guarded({}, { define: accessor((plain, f) => { f.document.querySelector = () => ({}); return plain; }) }), 'IS_WATCH_ROOT_CHANGED');
    error(guarded({}, { define: accessor((plain, f) => { f.root.isConnected = false; return plain; }) }), 'IS_WATCH_ROOT_DETACHED');
    error(guarded({}, { define: accessor((plain, f) => { f.root.ownerDocument = {}; return plain; }) }), 'IS_WATCH_ROOT_OWNER_CHANGED');
});
test('an accessor that starts the extraction again changes nothing for the first run', () => {
    const f = guarded({}, { define: accessor((plain, page, state) => { if (state.calls === 1) state.inner = run(page); return plain; }) }), outer = run(f);
    assert.equal(outer.status, 'OK'); assert.deepEqual(f.state.inner, outer); assert.equal(f.state.calls, 2);
});

// The page as it was met on Quetta with its own blocker on: ytcfg.data_ is an accessor as well, and yt.config_ holds the settings as plain data.
function deeper(change = () => {}, options = {}) {
    const calls = { count: 0 };
    const f = guarded({}, { ...options, define: options.define ?? ((plain, state) => {
        const settings = plain.data_, get = () => { calls.count++; return settings; };
        const owner = Object.defineProperty({}, 'data_', { get, set() {}, configurable: true });
        return { get() { state.calls++; return owner; }, configurable: true };
    }) });
    f.window.yt = { config_: f.plain.data_ };
    f.below = calls; change(f.window, f);
    return f;
}
test('ytcfg.data_ as an accessor too: the same context from yt.config_, and that accessor never runs', () => {
    for (const mode of ['live', 'replay']) {
        const f = deeper(undefined, { mode }), result = run(f), same = run(guarded({}, { mode }));
        assert.deepEqual(result, { ...same, source: 'C4' });
        assert.equal(f.state.calls, 1); assert.equal(f.state.data, 1); assert.equal(f.below.count, 0);
        assert.equal(validateMainResult(result).valid, true);
    }
    // The browser may leave window.ytcfg itself alone.
    const plain = deeper(undefined, { define: () => ({ value: Object.defineProperty({}, 'data_', { get() { throw 'never'; } }) }) });
    assert.equal(run(plain).source, 'C4');
});
test('yt.config_ must be plain and whole; no getter on that way runs', () => {
    let ran = 0; const get = () => { ran++; return {}; }, client = { clientName: 'WEB', clientVersion: '2' };
    const cases = [
        [w => { delete w.yt; }, 'ACCESSOR_FORBIDDEN'], [w => { w.yt = null; }, 'ACCESSOR_FORBIDDEN'], [w => { w.yt = 'x'; }, 'ACCESSOR_FORBIDDEN'],
        [w => { w.yt = {}; }, 'ACCESSOR_FORBIDDEN'], [w => { w.yt = { config_: null }; }, 'ACCESSOR_FORBIDDEN'], [w => { w.yt = { config_: {} }; }, 'ACCESSOR_FORBIDDEN'],
        [w => { w.yt = { config_: { INNERTUBE_CONTEXT_CLIENT_NAME: 1, INNERTUBE_CONTEXT_CLIENT_VERSION: '2' } }; }, 'ACCESSOR_FORBIDDEN'],
        [w => { Object.defineProperty(w, 'yt', { get }); }, 'ACCESSOR_FORBIDDEN'],
        [w => { w.yt = Object.defineProperty({}, 'config_', { get }); }, 'ACCESSOR_FORBIDDEN'],
        [w => { w.yt = { config_: Object.defineProperty({}, 'INNERTUBE_CONTEXT', { get }) }; }, 'ACCESSOR_FORBIDDEN'],
        [w => { w.yt = { config_: { INNERTUBE_CONTEXT: Object.defineProperty({}, 'client', { get }) } }; }, 'ACCESSOR_FORBIDDEN'],
        [w => { w.yt = { config_: { INNERTUBE_CONTEXT: { client: Object.defineProperty({ ...client }, 'hl', { get }) } } }; }, 'ACCESSOR_FORBIDDEN'],
        [w => { w.yt = Object.create({ config_: { INNERTUBE_CONTEXT: { client } } }); }, 'ACCESSOR_FORBIDDEN'],
        [w => { const { yt } = w; delete w.yt; Object.setPrototypeOf(w, { yt }); }, 'ACCESSOR_FORBIDDEN', 'PROTOTYPE_EXHAUSTED'],
        [w => { w.yt = { config_: { INNERTUBE_CONTEXT: null } }; }, 'INVALID_CONTEXT'], [w => { w.yt = { config_: { INNERTUBE_CONTEXT: { client: null, ...client } } }; }, 'INVALID_CONTEXT'],
        [w => { w.yt = { config_: { INNERTUBE_CONTEXT: { client: { clientName: 'WEB' } } } }; }, 'INVALID_CONTEXT'],
        [w => { w.yt = { config_: { INNERTUBE_CONTEXT: { client: { clientVersion: '2' } } } }; }, 'INVALID_CONTEXT'],
        [w => { w.yt = { config_: { INNERTUBE_CONTEXT: { client: { ...client, hl: {} } } } }; }, 'INVALID_CONTEXT'],
        [w => { w.yt = { config_: { INNERTUBE_CONTEXT: { client: { ...client, hl: 'a'.repeat(1025) } } } }; }, 'PRECHECK_LIMIT'],
        [w => { w.yt = { config_: { INNERTUBE_CONTEXT: { client: { ...client, hl: '\ud800' } } } }; }, 'INVALID_STRING'],
        [w => { w.yt = new Proxy({}, { getOwnPropertyDescriptor() { throw 'trap'; } }); }, 'EXTRACTION_EXCEPTION'],
        // Another object at the second look.
        [w => { let n = 0; w.yt = new Proxy({}, { getOwnPropertyDescriptor: () => ({ value: { INNERTUBE_CONTEXT: { client: { ...client, hl: String(n++) } } }, configurable: true }) }); }, 'ACCESSOR_FORBIDDEN']];
    for (const [change, ...codes] of cases) {
        const f = deeper(change), result = run(f);
        assert.ok(result.status === 'ERROR' && codes.includes(result.code), change + ' ' + JSON.stringify(result));
        assert.equal(f.below.count, 0);
    }
    assert.equal(ran, 0);
});
test('no other refusal leads to yt.config_, and plain settings always win over it', () => {
    const other = { config_: { INNERTUBE_CONTEXT: { client: { clientName: 'WEB', clientVersion: 'other' } } } };
    const kept = guarded(); kept.window.yt = other;
    assert.deepEqual([run(kept).source, run(kept).context.client.clientVersion], ['C2', 'x']);
    const first = deeper(); first.window.INNERTUBE_CONTEXT = { hl: 'en' };
    assert.equal(run(first).source, 'C1'); assert.equal(first.state.calls, 0);
    const get = () => ({});
    for (const [make, code] of [
        [() => ({ data_: null }), 'IS_YTCFG_DATA_NOT_OBJECT'], [() => ({}), 'ABSENT_CONTEXT'], [() => null, 'IS_YTCFG_NOT_OBJECT'], [() => { throw 'x'; }, 'EXTRACTION_EXCEPTION'],
        [() => ({ data_: { INNERTUBE_CONTEXT: { client: { hl: {} } } } }), 'INVALID_CONTEXT'], [() => ({ data_: Object.defineProperty({}, 'INNERTUBE_CONTEXT', { get }) }), 'ACCESSOR_FORBIDDEN'],
        [() => Object.defineProperty({}, 'data_', { set() {} }), 'ACCESSOR_FORBIDDEN'], [() => Object.create(Object.defineProperty({}, 'data_', { get })), 'ACCESSOR_FORBIDDEN'],
        [() => new Proxy({}, { getOwnPropertyDescriptor() { throw 'trap'; } }), 'EXTRACTION_EXCEPTION']]) {
        const f = guarded({}, { define: accessor(make) }); f.window.yt = other; error(f, code);
    }
    // What was lost meanwhile stays lost.
    const gone = deeper(); let looks = 0; const { root } = gone; gone.document.querySelector = () => ++looks === 1 ? root : {};
    error(gone, 'IS_WATCH_ROOT_CHANGED');
});

// A live page does not say whether its chat is a replay. The facts of its player decide then, and only positive ones.
function onAir(change = () => {}) {
    const f = fixture(); delete f.renderer.isReplay;
    const player = { videoDetails: { videoId: 'target', isLive: true, isLiveContent: true },
        microformat: { playerMicroformatRenderer: { liveBroadcastDetails: { isLiveNow: true } } } };
    f.root.__data = { playerData: player };
    change(player.videoDetails, player.microformat.playerMicroformatRenderer.liveBroadcastDetails, player, f);
    return f;
}
test('a stream and a premiere on air are read as live', () => {
    for (const change of [() => {}, d => { d.isLiveContent = false; }, d => { delete d.isLiveContent; }, d => { d.isLiveContent = false; d.isUpcoming = false; d.isPostLiveDvr = false; }])
        assert.equal(run(onAir(change)).mode, 'live');
});
// Each refusal says its reason. WAITS: the broadcast of this very video is announced or is just starting, and has not ended.
const WAITS = ['IS_MODE_UPCOMING', 'IS_MODE_UPCOMING_LIVE', 'IS_MODE_LIVE_ONLY', 'IS_MODE_NOW_ONLY', 'IS_MODE_SCHEDULED'];
const never = { get() { throw Error('run'); } };
const facts = [
    [d => { delete d.isLive; d.isUpcoming = true; }, 'IS_MODE_UPCOMING'], [(d, b) => { delete d.isLive; d.isUpcoming = true; b.isLiveNow = false; }, 'IS_MODE_UPCOMING'],
    [(d, b) => { d.isUpcoming = true; b.isLiveNow = false; }, 'IS_MODE_UPCOMING'], [d => { d.isUpcoming = true; }, 'IS_MODE_UPCOMING_LIVE'],
    [(d, b) => { b.isLiveNow = false; }, 'IS_MODE_LIVE_ONLY'], [(d, b) => { delete b.isLiveNow; }, 'IS_MODE_LIVE_ONLY'],
    [d => { d.isLive = false; }, 'IS_MODE_NOW_ONLY'], [d => { delete d.isLive; }, 'IS_MODE_NOW_ONLY'],
    [(d, b) => { delete d.isLive; b.isLiveNow = false; b.startTimestamp = 'x'; }, 'IS_MODE_SCHEDULED'],
    // From here on nothing announces a broadcast of this video: no later look.
    [(d, b) => { delete d.isLive; b.isLiveNow = false; }, 'IS_MODE_NOT_LIVE'], [(d, b) => { delete d.isLive; b.isLiveNow = false; b.startTimestamp = 5; }, 'IS_MODE_NOT_LIVE'],
    [(d, b) => { delete d.isLive; b.isLiveNow = false; b.startTimestamp = b.endTimestamp = 'x'; }, 'IS_MODE_ENDED'], [(d, b) => { d.isUpcoming = true; b.endTimestamp = 'x'; }, 'IS_MODE_ENDED'],
    [d => { d.isPostLiveDvr = true; }, 'IS_MODE_DVR'], [d => { d.isUpcoming = d.isPostLiveDvr = true; }, 'IS_MODE_DVR'],
    [d => { d.videoId = 'other'; }, 'IS_MODE_OTHER_VIDEO'], [d => { d.videoId = 'other'; d.isUpcoming = true; }, 'IS_MODE_OTHER_VIDEO'], [d => { delete d.videoId; d.isUpcoming = true; }, 'IS_MODE_OTHER_VIDEO'],
    [d => { d.isLive = 'true'; }, 'IS_MODE_INVALID'], [(d, b) => { b.isLiveNow = 1; }, 'IS_MODE_INVALID'], [d => { d.isUpcoming = 'true'; }, 'IS_MODE_INVALID'], [d => { d.isUpcoming = undefined; }, 'IS_MODE_INVALID'],
    ...[null, undefined, 0, 'false'].map(x => [d => { d.isLiveContent = x; }, 'IS_MODE_INVALID']), [d => { d.isUpcoming = true; d.isLiveContent = null; }, 'IS_MODE_INVALID'],
    ...['isLive', 'isUpcoming', 'isLiveContent', 'isPostLiveDvr', 'videoId'].map(k => [d => { Object.defineProperty(d, k, never); }, 'IS_MODE_ACCESSOR']),
    ...['isLiveNow', 'startTimestamp', 'endTimestamp'].map(k => [(d, b) => { delete d.isLive; b.isLiveNow = false; Object.defineProperty(b, k, never); }, 'IS_MODE_ACCESSOR']),
    [(d, b, p, f) => { Object.defineProperty(f.root.__data, 'playerData', never); }, 'IS_MODE_ACCESSOR'],
    [(d, b, p) => { delete p.microformat; }, 'IS_MODE_BROADCAST_MISSING'], [(d, b, p) => { d.isUpcoming = true; delete p.microformat; }, 'IS_MODE_BROADCAST_MISSING'], [(d, b, p) => { p.microformat = null; }, 'IS_MODE_INVALID'],
    [(d, b, p, f) => { f.root.__data = {}; }, 'IS_MODE_PLAYER_MISSING'], [(d, b, p, f) => { f.root.__data.playerData = null; }, 'IS_MODE_INVALID']
];
test('a premiere that is not proved to be on air is refused, each time with its reason', () => {
    for (const kind of [true, false]) for (const [change, code] of facts)
        assert.deepEqual({ ...run(onAir((d, ...rest) => { d.isLiveContent = kind; change(d, ...rest); })) }, { status: 'ERROR', code });
    for (const word of WAITS) assert.equal(facts.some(([, code]) => code === word), true, word);
});
test('a premiere that ends while it is read is refused', () => {
    const f = onAir(d => { d.isLiveContent = false; }), d = f.root.__data.playerData.videoDetails, token = f.renderer.continuations[0];
    let armed = false;
    f.renderer.continuations = new Proxy([token], { getOwnPropertyDescriptor(o, k) { if (k === '0' && !armed) { armed = true; d.isLiveContent = true; } return Object.getOwnPropertyDescriptor(o, k); } });
    assert.equal(run(f).code, 'IS_WATCH_ROOT_CHANGED');
});
