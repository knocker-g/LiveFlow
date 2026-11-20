'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const historical = 'build/kno217-seventeen-candidate-12fa148';
const read = name => fs.readFileSync(path.join(historical, 'src', name), 'utf8');
const extractor = require('../src/bootstrap-extractor');
const oldPage = read('page-state-main.js');
// Exact old helper bodies and establishment fragment, not a reimplementation.
// This proves field-level compatibility, not the entire old READ/renderer flow.
const helpers = oldPage.slice(oldPage.indexOf('    function getYtcfgValue('), oldPage.indexOf('    function postLifecycleInvalidated('));
const target = oldPage.slice(oldPage.indexOf('    function readBootstrapTargetEvidence('), oldPage.indexOf('    function readNavigationCompletionTarget('));
const start = oldPage.indexOf('        const watchSnapshot = watchRoot?.data;');
const fragment = oldPage.slice(start, oldPage.indexOf('        if (!establishment.ok) {', start));
assert.ok(helpers && target && fragment.includes('const establishment ='));

function fixture(role = 'LIVE_CHAT', withRole = true) {
    const renderer = { continuations: [{ reloadContinuationData: { continuation: 'fixture-token' } }] };
    const snapshot = { currentVideoEndpoint: { watchEndpoint: { videoId: 'fixture-target' } },
        contents: { twoColumnWatchNextResults: { conversationBar: { liveChatRenderer: renderer } } } };
    const video = {}, child = { postMessage() {} }, frame = { isConnected: true, contentWindow: child };
    const root = { data: snapshot, isConnected: true, contains: x => x === frame,
        querySelector: () => video, querySelectorAll: () => [frame], getAttribute: () => 'fixture-target' };
    const document = { querySelector: () => root }; root.ownerDocument = document;
    const listeners = new Map(); let events = 0;
    const window = { frames: [child], location: { origin: 'https://www.youtube.com', href: 'https://www.youtube.com/watch?v=fixture-target' },
        INNERTUBE_CONTEXT: { hl: 'en' }, addEventListener: (name, fn) => listeners.set(name, fn),
        dispatchEvent() { events++; } };
    window.top = window;
    const context = vm.createContext({ window, document, URL, watchRoot: root, module: { exports: {} },
        lastEstablishedWatchRoot: null, lastEstablishedVideo: null, pageLifecycleGeneration: 0,
        invalidatedTargetIdentity: '', navigationPending: false, navigationCompletionTargetIdentity: '', navigationPageDataUpdated: false,
        CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } } });
    vm.runInContext(read('chat-read-core.js'), context);
    vm.runInContext(read('chat-frame-role-core.js'), context);
    vm.runInContext(read('chat-frame-role-main.js'), context);
    window.LiveFlowChatFrameRole.beginGeneration(0);
    if (withRole) listeners.get('message')({ source: child, origin: window.location.origin,
        data: { channel: 'LIVEFLOW_CHAT_FRAME_ROLE_V1', command: 'role', generation: 0, role } });
    return { context, window, document, root, renderer, snapshot, get events() { return events; } };
}
function legacy(f) {
    return vm.runInContext('(function(){\n' + helpers + target + fragment +
        '\nreturn {mode:chatMode,established:establishment.ok,targetMatched:bootstrapTarget.matched,hasContinuation:!!continuation,hasContext:!!context};})()', f.context);
}
const current = f => vm.runInNewContext('(' + extractor.toString() + ')()', { window: f.window, document: f.document });

for (const role of ['LIVE_CHAT', 'REPLAY_CHAT']) test('actual old owned-frame fallback accepts missing isReplay; current required guard rejects ' + role, () => {
    const f = fixture(role); assert.equal(f.events, 1);
    const roleProof = f.window.LiveFlowChatFrameRole.snapshot(f.root, 0);
    assert.equal(roleProof.sourceMatchesOwnedFrame, true); assert.equal(roleProof.generationCurrent, true);
    const before = legacy(f);
    assert.equal(before.established, true); assert.equal(before.targetMatched, true);
    assert.equal(before.hasContinuation, true); assert.equal(before.hasContext, true);
    assert.equal(before.mode, role === 'LIVE_CHAT' ? 'live' : 'replay');
    const after = current(f);
    assert.equal(after.status, 'ERROR'); assert.equal(after.code, 'INVALID_SOURCE');
    assert.deepEqual(Object.keys(after), ['status', 'code']);
});

for (const isReplay of [false, true]) test('explicit Boolean mode remains compatible ' + isReplay, () => {
    const f = fixture(isReplay ? 'REPLAY_CHAT' : 'LIVE_CHAT'); f.renderer.isReplay = isReplay;
    assert.equal(legacy(f).established, true);
    const result = current(f); assert.equal(result.status, 'OK');
    assert.equal(result.mode, isReplay ? 'replay' : 'live');
});

test('no owned-frame role does not falsely establish old missing-mode path', () => {
    const f = fixture('LIVE_CHAT', false);
    assert.equal(f.events, 0); assert.equal(legacy(f).established, false);
    assert.equal(current(f).code, 'INVALID_SOURCE');
});

test('supporting target does not bypass missing authoritative endpoint in old path', () => {
    const f = fixture(); delete f.snapshot.currentVideoEndpoint;
    assert.equal(legacy(f).targetMatched, false); assert.equal(legacy(f).established, false);
    assert.equal(current(f).code, 'INVALID_SOURCE');
});

test('present undefined mode is INVALID_MODE rather than missing-property INVALID_SOURCE', () => {
    const f = fixture(); f.renderer.isReplay = undefined;
    assert.equal(legacy(f).established, true); assert.equal(current(f).code, 'INVALID_MODE');
});

test('current inherited Boolean access and forbidden accessor count stay original', () => {
    const f = fixture(); Object.setPrototypeOf(f.renderer, { isReplay: false });
    assert.equal(current(f).status, 'OK');
    let reads = 0;
    Object.defineProperty(f.renderer, 'isReplay', { get() { reads++; return false; } });
    assert.equal(current(f).code, 'ACCESSOR_FORBIDDEN'); assert.equal(reads, 0);
});
