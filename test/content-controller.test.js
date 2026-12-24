'use strict';
// The page side as a whole, with a made-up page and a made-up Worker: what the bar is told when a start is refused.
const test = require('node:test');
const assert = require('node:assert/strict');

function replace(name, change) {
    const file = require.resolve(name), real = require(file);
    require.cache[file].exports = { ...real, ...change };
}
const document = { hidden: false, documentElement: {}, addEventListener() {}, removeEventListener() {} };
const route = { tabId: 1, frameId: 0, documentId: 'd' };
let asked = 0;
replace('../src/read-authority.js', {
    observeTarget: () => 'AAAAAAAAAAA',
    observe(_, at, snapshot) {
        if (snapshot) snapshot.target = 'AAAAAAAAAAA';
        return { state: 'READY', value: { document, watch: document, player: document, video: document, targetId: 'AAAAAAAAAAA', visible: true, ready: true } };
    },
    async connectDataChannel(api, page, readOnly, signal, explain) {
        return { route, closed: false, onWake: () => () => {}, cancelData() {}, close() {},
            async request() { asked++; explain('ACCESSOR_FORBIDDEN'); return { kind: 'POLICY_DENIED' }; } };
    }
});
replace('../src/image-pipeline.js', { createImagePipeline: () => ({ lost() {}, dispose() {} }) });
replace('../src/production-manifest.js', { exactManifest: () => true });
const { startLiveFlow } = require('../src/content-controller.js');

test('a start that is refused is shown at once, without another event of the page, and is not asked for again', async () => {
    const notices = [], lines = [];
    const realm = {
        document, console: Object.fromEntries(['info', 'log', 'warn'].map(name => [name, (...words) => lines.push(words.join(' '))])),
        performance: { now: () => 0 }, crypto: { getRandomValues: bytes => bytes.fill(1) }, queueMicrotask,
        setTimeout: () => 1, clearTimeout() {}, addEventListener() {}, removeEventListener() {},
        MutationObserver: class { observe() {} disconnect() {} takeRecords() { return []; } }
    };
    startLiveFlow({
        api: { runtime: { getManifest: () => ({}) } }, realm, startContent: () => assert.fail('nothing may start'), createBridge() {},
        createManagementUI: () => ({ notice: (id, key) => notices.push(key), schedule() {}, invalidate() {}, navigation() {}, dispose() {} })
    });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(notices.at(-1), 'movingUnknown');
    assert.equal(asked, 1);
    assert.deepEqual(lines, ['[LiveFlow] START ACCESSOR_FORBIDDEN']);
});
