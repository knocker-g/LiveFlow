const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createDocument } = require('./fixtures/small-dom.js');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const html = read('popup/popup.html');

// Enough for this one file: nested tags with quoted attributes.
function build() {
    const document = createDocument(), stack = [document.body];
    for (const [, close, tag, attributes, words] of html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>')).matchAll(/<(\/?)(\w+)([^>]*)>([^<]*)/g)) {
        if (close) { stack.pop(); continue; }
        if (tag === 'script') { stack.push(document.createElement('script')); continue; }
        const node = document.createElement(tag);
        for (const [, name, value] of attributes.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) {
            node.setAttribute(name, value ?? '');
            if (name === 'id') node.id = value; else if (name === 'data-i18n') node.dataset.i18n = value; else if (name === 'hidden' || name === 'disabled') node[name] = true;
        }
        if (words.trim()) node.textContent = words.trim();
        stack.at(-1).append(node);
        stack.push(node);
    }
    return document;
}
async function open({ store = {}, language = 'ja', page = 'OK', fail = {} } = {}) {
    const catalog = JSON.parse(read(`_locales/${language}/messages.json`)), document = build(), listeners = [], writes = [], asked = [];
    let tick = null;
    const local = {
        get(keys, reply) {
            if (fail.get) { if (reply) throw Error('x'); return Promise.reject(Error('x')); }
            const found = Object.fromEntries([].concat(keys).filter(key => key in store).map(key => [key, structuredClone(store[key])]));
            return reply ? void reply(found) : Promise.resolve(found);
        },
        set(value, reply) { if (fail.set) throw Error('x'); writes.push(structuredClone(value)); Object.assign(store, value); reply?.(); }
    };
    const chrome = { runtime: {}, storage: { local, onChanged: { addListener: run => listeners.push(run) } },
        i18n: { getMessage: (key, values) => { let text = catalog[key]?.message ?? ''; if (values) text = text.replace(/\$\w+\$/, values[0]); return text; } },
        tabs: { query: async () => [{ id: 7 }], sendMessage: async (id, message, options) => { asked.push([id, message, options]); if (page === null) throw Error('x'); return { state: page }; } } };
    const context = vm.createContext({ chrome, document, setInterval: run => { tick = run; }, console, structuredClone, queueMicrotask });
    context.globalThis = context;
    vm.runInContext(read('src/settings-core.js'), context);
    vm.runInContext(fs.readFileSync(path.join(root, 'popup/popup.js'), 'utf8'), context);
    const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(resolve => setImmediate(resolve)); };
    await settle();
    const get = id => document.getElementById(id);
    return { document, get, store, writes, asked, settle, text: key => catalog[key].message, setting: key => get('setting-' + key),
        status: () => get('image-status').textContent, refresh: async () => { tick(); await settle(); },
        elsewhere: async value => { Object.assign(store, value); for (const run of listeners) run(Object.fromEntries(Object.keys(value).map(key => [key, { newValue: value[key] }])), 'local'); await settle(); } };
}
const KEY = 'liveflowSettingsV1', BUDGET = 'cq44ImageBudget';
const minute = () => Math.floor(Date.now() / 60000);

test('every text comes from the two catalogs and every control has a name and a description that exists', async () => {
    for (const language of ['ja', 'en']) {
        const v = await open({ language });
        assert.equal(v.document.documentElement.lang, language);
        for (const node of v.document.querySelectorAll('[data-i18n]')) assert.equal(node.textContent, v.text(node.dataset.i18n));
        const controls = [...v.document.querySelectorAll('input'), ...v.document.querySelectorAll('select')];
        assert.deepEqual(controls.map(node => node.dataset.setting).sort(), ['autoEnableLiveFlowWhenNativeChatClosed', 'autoOpenNativeChatWhenLiveFlowDisabled',
            'fontScalePercent', 'fontSizeMode', 'opacityPercent', 'roleColorsEnabled', 'showAvatars', 'showImages', 'showUsernames', 'specialPresentationMode']);
        for (const node of controls) {
            assert.ok(node.getAttribute('aria-label'));
            for (const id of (node.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean)) assert.ok(v.get(id), id);
        }
        const all = v.document.body.textContent;
        assert.doesNotMatch(all, /D-SECURE|CQ-?\d|\bDEV\b|隔離|検証|確認の開始|使用済み|used up/i);
        assert.equal(v.setting('showUsernames').checked, false);
        assert.equal(v.setting('showImages').checked, true);
    }
});

test('ranges and defaults follow the settings of the product', async () => {
    const v = await open({ store: { [KEY]: { fontSizeMode: 'manual', fontScalePercent: 999, opacityPercent: 'x' } } });
    const range = key => ['min', 'max', 'step'].map(name => v.setting(key)[name]);
    assert.deepEqual(range('fontScalePercent'), ['70', '150', '10']);
    assert.deepEqual(range('opacityPercent'), ['20', '100', '5']);
    assert.equal(v.setting('fontScalePercent').value, '150');
    assert.equal(v.setting('opacityPercent').value, '80');
});

test('a change is saved at once and shown only when it is saved', async () => {
    const v = await open();
    v.setting('showUsernames').checked = true;
    await v.setting('showUsernames').fire('change');
    assert.equal(v.store[KEY].showUsernames, true);
    assert.equal(v.get('save-status').textContent, v.text('settingsSaved'));
    const broken = await open({ fail: { set: true } });
    broken.setting('showUsernames').checked = true;
    await broken.setting('showUsernames').fire('change');
    assert.equal(broken.setting('showUsernames').checked, false);
    assert.equal(broken.get('save-status').textContent, broken.text('settingsSaveFailed'));
});

test('OFF of the earlier version is shown as OFF and stays so while other settings change', async () => {
    const v = await open({ store: { cq43ImagesOff: true } });
    assert.equal(v.setting('showImages').checked, false);
    assert.equal(v.status(), v.text('imagesOff'));
    v.setting('showAvatars').checked = false;
    await v.setting('showAvatars').fire('change');
    assert.equal(v.setting('showImages').checked, false);
    assert.equal(Object.hasOwn(v.store[KEY], 'showImages'), false);
    assert.equal(v.asked.length, 0, 'OFF asks nothing');
    v.setting('showImages').checked = true;
    await v.setting('showImages').fire('change'); await v.settle();
    assert.equal(v.store[KEY].showImages, true);
    assert.equal(v.status(), v.text('imagesOn'));
});

test('settings that cannot be read leave the switch for images locked, not ON', async () => {
    const v = await open({ fail: { get: true } });
    assert.equal(v.setting('showImages').disabled, true);
    assert.equal(v.status(), v.text('imagesUnavailable'));
    assert.equal(v.get('save-status').textContent, v.text('settingsLoadFailed'));
});

test('the state of images follows the record of the budget and the page, and writes nothing', async () => {
    const record = (requests, bytes, until = 0) => ({ v: 1, m: [[minute(), requests, bytes]], until, step: 0, open: false });
    for (const [store, page, key] of [[{}, 'OK', 'imagesOn'], [{}, null, 'imagesOn'], [{}, 'FAILING', 'imagesBlocked'], [{ [BUDGET]: { v: 2 } }, 'OK', 'imagesBlocked'],
        [{ [BUDGET]: record(10260, 5) }, 'OK', 'imagesFull'], [{ [BUDGET]: record(5, 50266112) }, 'OK', 'imagesFull'], [{ [BUDGET]: record(10259, 5) }, 'OK', 'imagesOn']]) {
        const v = await open({ store, page });
        assert.equal(v.status(), v.text(key));
        assert.equal(v.writes.length, 0);
        assert.deepEqual(JSON.parse(JSON.stringify(v.asked.at(-1))), [7, { kind: 'liveflow-image-state-v1' }, { frameId: 0 }]);
    }
    const v = await open({ store: { [BUDGET]: record(5, 5, Date.now() + 90000) } });
    assert.equal(v.status(), v.text('imagesResting').replace('$MINUTES$', '2'));
    const w = await open({ store: { [BUDGET]: record(10260, 5) } });
    w.store[BUDGET] = record(10000, 5); await w.refresh();
    assert.equal(w.status(), w.text('imagesFull'), 'the words do not flicker at the limit');
    w.store[BUDGET] = record(9000, 5); await w.refresh();
    assert.equal(w.status(), w.text('imagesOn'));
});

test('reset needs its own confirmation, can be cancelled, and leaves the budget alone', async () => {
    const budget = { v: 1, m: [[minute(), 500, 900000]], until: 0, step: 0, open: false };
    const v = await open({ store: { [KEY]: { opacityPercent: 40, showImages: false }, [BUDGET]: budget } });
    v.get('reset-settings').fire('click');
    assert.equal(v.get('reset-confirmation').hidden, false);
    assert.equal(v.document.activeElement, v.get('cancel-reset'));
    v.get('cancel-reset').fire('click');
    assert.equal(v.writes.length, 0);
    v.get('reset-settings').fire('click');
    v.get('reset-confirmation').fire('keydown', { key: 'Escape' });
    assert.equal(v.get('reset-confirmation').hidden, true);
    await v.get('confirm-reset').fire('click');
    assert.equal(v.writes.length, 0, 'a hidden confirmation does nothing');
    v.get('reset-settings').fire('click');
    await v.get('confirm-reset').fire('click');
    assert.equal(v.store[KEY].opacityPercent, 80);
    assert.deepEqual(v.store[BUDGET], budget);
    assert.equal(v.get('save-status').textContent, v.text('settingsReset'));
});

test('a change in another window appears in the open popup', async () => {
    const v = await open();
    await v.elsewhere({ [KEY]: { showImages: false, opacityPercent: 35 } });
    assert.equal(v.setting('showImages').checked, false);
    assert.equal(v.setting('opacityPercent').value, '35');
    assert.equal(v.status(), v.text('imagesOff'));
});
