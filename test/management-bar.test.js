const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createDocument } = require('./fixtures/small-dom.js');
require('../src/overlay-core.js');
const settings = require('../src/settings-core.js');
const { createManagementUI } = require('../src/youtube-chat.js');
const words = language => JSON.parse(fs.readFileSync(path.join(__dirname, `../_locales/${language}/messages.json`), 'utf8'));

async function open(language = 'ja') {
    const document = createDocument(), catalog = words(language), timers = [], micro = [], calls = { restart: 0, reload: 0, display: [] };
    const watch = document.createElement('ytd-watch-flexy'), column = document.createElement('div'), below = document.createElement('div');
    below.id = 'below'; document.body.append(watch); watch.append(column); column.append(below);
    const store = {};
    const api = { i18n: { getMessage: key => catalog[key]?.message ?? '' }, storage: { onChanged: { addListener() {} }, local: {
        get: (keys, reply) => reply(Object.fromEntries([].concat(keys).filter(key => key in store).map(key => [key, store[key]]))),
        set: (value, reply) => { Object.assign(store, value); reply(); } } } };
    const realm = { document, LiveFlowOverlayCore: globalThis.LiveFlowOverlayCore, LiveFlowSettingsCore: settings,
        queueMicrotask: run => micro.push(run), setTimeout: run => timers.push(run) };
    const page = { target: 'video-a', recovering: false, current: true };
    const ui = createManagementUI({ realm, api, write: (_parent, _node, _adds, effect) => effect(), validRoute: () => true, target: () => page.target,
        recovering: () => page.recovering, reloadPage: () => { calls.reload++; } });
    const settle = async () => { while (micro.length) micro.shift()(); await new Promise(resolve => setImmediate(resolve)); while (micro.length) micro.shift()(); };
    await ui.ready(); ui.schedule(); await settle();
    const control = ui.bind({ current: () => page.current, admitted: () => true, onSettings() {}, onDisplay: value => calls.display.push(value), restart() { calls.restart++; } });
    await settle();
    const bar = document.getElementById('liveflow-management-bar'), [toggle, state, reset, , actions] = bar.childNodes, [confirm, cancel] = actions.childNodes;
    return { ui, control, page, calls, bar, toggle, state, reset, confirm, cancel, settle, store, document, timers, text: key => catalog[key].message,
        stop: async () => { ui.notice(page.target, 'movingStop'); await settle(); } };
}

test('the order of the bar is ON/OFF, state, restart, in both languages', async () => {
    for (const language of ['ja', 'en']) {
        const v = await open(language);
        assert.equal(v.toggle.textContent, 'LiveFlow ON');
        assert.deepEqual([v.reset.textContent, v.reset.childNodes.map(node => node.tagName)], ['', ['SVG']]);
        assert.equal(v.reset.getAttribute('aria-label'), v.text('restartMoving'));
        assert.equal(v.state.textContent, '⋯ ' + v.text('shortWait'));
        v.control.moving();
        assert.equal(v.state.textContent, '›››››');
    }
});

test('restarting never shows the circular arrow in the centre', async () => {
    const v = await open();
    v.control.moving();
    v.reset.fire('click');
    assert.equal(v.calls.restart, 1);
    assert.equal(v.bar.dataset.state, 'reset');
    assert.equal(v.state.textContent, '⋯ ' + v.text('shortPrepare'));
    assert.equal(v.reset.disabled, true);
    v.reset.fire('click');
    assert.equal(v.calls.restart, 1, 'a second press during the restart does nothing');
    v.timers.shift()();
    assert.equal(v.reset.disabled, false);
    v.page.recovering = true; v.ui.schedule(); await v.settle();
    assert.equal(v.state.textContent, '⋯ ' + v.text('shortAuto'));
    const source = fs.readFileSync(path.join(__dirname, '../src/youtube-chat.js'), 'utf8');
    assert.doesNotMatch(source.match(/const VIEW=[^]*?\}\);/)[0], /[⟳↻]/);
});

test('the sign for more is there exactly while there is something to open, and it does not change the words', async () => {
    const v = await open(), words = v.state.childNodes[0], sign = v.state.childNodes[1];
    const look = () => [v.bar.dataset.state, v.bar.dataset.opens, v.state.disabled];
    assert.equal(sign.getAttribute('aria-hidden'), 'true');
    assert.deepEqual(look(), ['wait', 'false', true]);
    v.control.moving();
    assert.deepEqual(look(), ['flow', 'false', true]);
    v.reset.fire('click');
    assert.deepEqual(look(), ['reset', 'false', true]);
    v.timers.shift()();
    for (const [key, state, opens] of [['ad', 'ad', true], ['pause', 'pause', false], ['media', 'wait', false], ['movingUnknown', 'unknown', true], ['movingStop', 'stop', true]]) {
        v.ui.notice('video-a', key); await v.settle();
        assert.deepEqual(look(), [state, String(opens), !opens], key);
        assert.equal(v.state.textContent, words.textContent, 'the sign adds no text');
        assert.equal(sign.childNodes.length, 0);
    }
    const css = v.document.getElementById('liveflow-management-bar-style').textContent;
    assert.match(css, /\.liveflow-info \{ display: none; \}/);
    assert.match(css, /\[data-opens="true"\] \.liveflow-info/);
});

test('the details open and close for the viewer alone, and tell assistive technology', async () => {
    const v = await open();
    v.ui.notice('video-a', 'ad'); await v.settle();
    const detail = v.document.getElementById(v.state.getAttribute('aria-controls'));
    assert.equal(detail.getAttribute('role'), 'status');
    assert.equal(detail.textContent, v.text('movingAd'));
    assert.equal(v.state.getAttribute('aria-expanded'), 'false');
    v.state.fire('click', { isTrusted: false });
    assert.equal(v.bar.dataset.detail, 'false');
    v.state.fire('click');
    assert.deepEqual([v.bar.dataset.detail, v.state.getAttribute('aria-expanded')], ['true', 'true']);
    v.state.fire('click');
    assert.deepEqual([v.bar.dataset.detail, v.state.getAttribute('aria-expanded')], ['false', 'false']);
    v.state.fire('click');
    v.ui.notice('video-a', 'media'); await v.settle();
    assert.deepEqual([v.bar.dataset.detail, v.state.disabled], ['false', true], 'the end of the ad closes them');
});

test('every state has its own words, and events of the page itself cannot restart', async () => {
    const v = await open();
    for (const [key, shown] of [['ad', 'AD'], ['pause', 'Ⅱ'], ['media', '⋯ ' + v.text('shortWait')], ['movingUnknown', '―']]) {
        v.ui.notice('video-a', key); await v.settle();
        assert.equal(v.state.textContent, shown, key);
    }
    v.reset.fire('click', { isTrusted: false });
    assert.equal(v.calls.restart, 0);
    assert.equal(v.calls.reload, 0);
});

test('a safe stop reloads only after a second, real confirmation, and once', async () => {
    const v = await open();
    await v.stop();
    assert.equal(v.state.textContent, '⚠ ' + v.text('shortStop'));
    assert.equal(v.calls.reload, 0, 'never by itself');
    v.state.fire('click', { isTrusted: false });
    assert.equal(v.bar.dataset.reload, 'false');
    v.confirm.fire('click');
    assert.equal(v.calls.reload, 0, 'no confirmation without an offer');
    v.state.fire('click');
    assert.equal(v.bar.dataset.reload, 'true');
    assert.equal(v.calls.reload, 0);
    v.confirm.fire('click', { isTrusted: false });
    assert.equal(v.calls.reload, 0);
    v.confirm.fire('click');
    v.confirm.fire('click');
    v.state.fire('click'); v.state.fire('click'); v.confirm.fire('click');
    assert.equal(v.calls.reload, 1);
});

test('a chat that could not be read offers the same reload, never by itself and never through the restart button', async () => {
    for (const language of ['ja', 'en']) {
        const v = await open(language);
        v.ui.notice('video-a', 'movingUnknown'); await v.settle();
        assert.equal(v.bar.dataset.state, 'unknown');
        v.state.fire('click', { isTrusted: false }); v.confirm.fire('click');
        assert.deepEqual([v.bar.dataset.reload, v.calls.reload], ['false', 0]);
        v.state.fire('click');
        assert.equal(v.bar.dataset.reload, 'true');
        assert.match(v.document.getElementById(v.state.getAttribute('aria-controls')).textContent, language === 'ja' ? /再読み込みしてください$/ : /reload the page\.$/);
        v.confirm.fire('click', { isTrusted: false });
        assert.equal(v.calls.reload, 0);
        v.confirm.fire('click'); v.confirm.fire('click'); v.state.fire('click'); v.state.fire('click'); v.confirm.fire('click');
        assert.deepEqual([v.calls.reload, v.calls.restart], [1, 0]);
    }
    for (const change of [v => v.ui.notice('video-a', 'movingStop'), v => v.ui.notice('video-a', 'movingNone'), v => { v.page.target = 'video-b'; }, v => v.ui.navigation('yt-navigate-start')]) {
        const v = await open();
        v.ui.notice('video-a', 'movingUnknown'); await v.settle();
        v.state.fire('click'); change(v); await v.settle(); v.confirm.fire('click');
        assert.equal(v.calls.reload, 0, 'an offer ends with its state');
    }
});

test('a bar without an owner keeps the restart button off', async () => {
    const v = await open();
    v.page.current = false; v.ui.notice('video-a', 'movingUnknown'); v.ui.schedule(); await v.settle();
    assert.equal(v.reset.disabled, true);
    v.reset.fire('click');
    assert.equal(v.calls.restart, 0);
});

test('a confirmation can be cancelled and dies with a change of the state', async () => {
    const v = await open();
    await v.stop();
    v.state.fire('click'); v.cancel.fire('click');
    assert.equal(v.bar.dataset.reload, 'false');
    assert.equal(v.document.activeElement, v.state);
    v.confirm.fire('click');
    v.state.fire('click'); v.page.target = 'video-b';
    v.confirm.fire('click');
    assert.equal(v.calls.reload, 0);
    const w = await open();
    await w.stop(); w.state.fire('click');
    w.ui.navigation('yt-navigate-start'); await w.settle();
    w.confirm.fire('click');
    assert.equal(w.calls.reload, 0);
});

test('OFF needs a click of the viewer, hides the state, keeps the choice and touches no other setting', async () => {
    const v = await open();
    v.toggle.fire('click', { isTrusted: false }); await v.settle();
    assert.equal(v.toggle.textContent, 'LiveFlow ON');
    assert.deepEqual(v.calls.display, []);
    v.toggle.fire('click'); await v.settle();
    assert.equal(v.toggle.textContent, 'LiveFlow OFF');
    assert.equal(v.toggle.getAttribute('aria-pressed'), 'false');
    assert.equal(v.state.textContent, '');
    assert.equal(v.reset.disabled, true);
    assert.deepEqual(v.calls.display, [false]);
    assert.equal(v.store[settings.STORAGE_KEY].displayEnabled, false);
    assert.equal(v.store[settings.STORAGE_KEY].showAvatars, true);
});

test('a wait for the start says so in both languages, offers a reload and ends with a reader', async () => {
    for (const [language, words] of [['ja', /始まるのを待っています.*再読み込みしてください$/], ['en', /^Waiting for the stream to start\..*reload the page\.$/]]) {
        const v = await open(language);
        v.ui.notice('video-a', 'movingStarting'); await v.settle();
        assert.equal(v.bar.dataset.state, 'unknown');
        assert.match(v.state.getAttribute('aria-label'), words);
        v.state.fire('click'); assert.equal(v.bar.dataset.reload, 'true'); assert.equal(v.calls.reload, 0);
        v.ui.notice('video-a', 'movingUnknown'); await v.settle();
        assert.doesNotMatch(v.state.getAttribute('aria-label'), words);
    }
});

test('a live picture behind its head: the bar tells whether comments are shown, why not, and the way back', async () => {
    for (const language of ['ja', 'en']) {
        const v = await open(language); let place = 'HEAD';
        v.ui.bind({ current: () => true, admitted: () => true, place: () => place, onSettings() {}, onDisplay() {}, restart() {} }).moving(); await v.settle();
        assert.equal(v.bar.dataset.state, 'flow');
        for (const [next, state, short, words] of [['SYNC', 'past', '‹‹ ' + v.text('shortPast'), 'movingPast'], ['HOLD', 'behind', '― ' + v.text('shortBehind'), 'movingBehind']]) {
            place = next; v.ui.schedule(); await v.settle();
            assert.deepEqual([v.bar.dataset.state, v.state.textContent, v.state.disabled], [state, short, false]);
            assert.equal(v.state.getAttribute('aria-label'), v.text(words));
            v.state.fire('click'); assert.equal(v.bar.dataset.detail, 'true'); assert.equal(v.bar.dataset.reload, 'false', 'no reload is needed');
        }
        assert.match(v.text('movingBehind'), language === 'ja' ? /「ライブ」/ : /LIVE/);
        v.ui.notice(v.page.target, 'pause'); await v.settle(); assert.equal(v.bar.dataset.state, 'pause');
        v.ui.notice(v.page.target, 'media'); place = 'HEAD'; v.ui.schedule(); await v.settle(); assert.equal(v.bar.dataset.state, 'wait'); assert.equal(v.bar.dataset.detail, 'false');
    }
});
