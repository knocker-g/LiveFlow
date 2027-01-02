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
async function open({ store = {}, language = 'ja', page = 'OK', fail = {}, detail } = {}) {
    const catalog = JSON.parse(read(`_locales/${language}/messages.json`)), document = build(), listeners = [], writes = [], asked = [], copied = [];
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
        tabs: { query: async () => [{ id: 7 }], sendMessage: async (id, message, options) => { asked.push([id, message, options]); if (page === null) throw Error('x'); return message.kind === 'liveflow-image-detail-v1' ? structuredClone(typeof detail === 'function' ? await detail() : detail) : { state: page }; } } };
    chrome.runtime.getManifest = () => ({ version: '9.8.7' });
    const navigator = { clipboard: { async writeText(text) { if (fail.copy) throw Error('x'); copied.push(text); } } };
    const context = vm.createContext({ chrome, document, navigator, setInterval: run => { tick = run; }, console, structuredClone, queueMicrotask });
    context.globalThis = context;
    vm.runInContext(read('src/settings-core.js'), context);
    vm.runInContext(fs.readFileSync(path.join(root, 'popup/popup.js'), 'utf8'), context);
    const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(resolve => setImmediate(resolve)); };
    await settle();
    const get = id => document.getElementById(id);
    return { document, get, store, writes, asked, copied, settle, text: key => catalog[key].message, setting: key => get('setting-' + key),
        status: () => get('image-status').textContent, detail: () => get('image-detail-text').textContent,
        unfold: async (open = true) => { get('image-detail').open = open; get('image-detail').fire('toggle'); await settle(); },
        copy: async () => { await get('copy-image-detail').fire('click'); await settle(); return copied.at(-1); }, refresh: async () => { tick(); await settle(); },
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
            'fontScalePercent', 'fontSizeMode', 'opacityPercent', 'roleColorsEnabled', 'showAvatars', 'showPinnedComments', 'showUsernames', 'specialPresentationMode']);
        for (const node of controls) {
            assert.ok(node.getAttribute('aria-label'));
            for (const id of (node.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean)) assert.ok(v.get(id), id);
        }
        const all = v.document.body.textContent;
        assert.doesNotMatch(all, /D-SECURE|CQ-?\d|\bDEV\b|隔離|検証|確認の開始|使用済み|used up/i);
        assert.equal(v.setting('showUsernames').checked, false);
        assert.equal(v.setting('showAvatars').checked, true);
        // Every choice of two is a switch, still a checkbox of the browser: Space, labels and screen readers work as usual.
        const switches = v.document.querySelectorAll('input').filter(node => node.type === 'checkbox');
        assert.equal(switches.length, 7);
        for (const node of switches) assert.deepEqual([node.getAttribute('role'), node.parentNode.tagName], ['switch', 'LABEL']);
        assert.equal(v.status(), '', 'nothing is told while images work');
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

test('switches of earlier versions are neither shown nor followed, and stay where they are', async () => {
    const v = await open({ store: { cq43ImagesOff: true, [KEY]: { showImages: false, opacityPercent: 60 } } });
    assert.equal(v.get('setting-showImages'), null);
    assert.equal(v.setting('showAvatars').checked, true);
    v.setting('showAvatars').checked = false;
    await v.setting('showAvatars').fire('change');
    assert.deepEqual([v.store[KEY].showAvatars, v.store[KEY].opacityPercent, v.store.cq43ImagesOff], [false, 60, true]);
    assert.deepEqual(v.writes.map(Object.keys), [[KEY]]);
});

test('settings that cannot be read lock every control, and open again when they can be read', async () => {
    const fail = { get: true }, v = await open({ fail, store: { [KEY]: { showAvatars: false } } });
    const controls = [...v.document.querySelectorAll('input'), ...v.document.querySelectorAll('select')];
    assert.ok(controls.every(node => node.disabled));
    assert.equal(v.get('save-status').textContent, v.text('settingsLoadFailed'));
    fail.get = false; await v.refresh();
    assert.deepEqual([v.setting('showAvatars').disabled, v.setting('showAvatars').checked], [false, false]);
    assert.equal(v.get('save-status').textContent, '');
});

test('images are mentioned only when they cannot come for longer, and nothing is written', async () => {
    const record = (requests, until = 0) => ({ v: 1, m: [[minute(), requests, 5]], until, step: 0, open: false });
    for (const [store, page, told] of [[{}, 'OK', false], [{}, null, false], [{ [BUDGET]: record(10260) }, 'OK', false],
        [{}, 'FAILING', true], [{ [BUDGET]: { v: 2 } }, 'OK', true], [{ [BUDGET]: record(5, Date.now() + 90000) }, 'OK', true]]) {
        const v = await open({ store, page });
        assert.equal(v.status(), told ? v.text('imagesUnavailable') : '');
        assert.equal(v.writes.length, 0);
    }
    const v = await open({ store: { [BUDGET]: record(5, Date.now() + 90000) } });
    assert.deepEqual(JSON.parse(JSON.stringify(v.asked.at(-1) ?? [])), [], 'a rest is known without asking the page');
    v.store[BUDGET] = record(5); await v.refresh();
    assert.equal(v.status(), '');
    assert.deepEqual(JSON.parse(JSON.stringify(v.asked.at(-1))), [7, { kind: 'liveflow-image-state-v1' }, { frameId: 0 }]);
});

test('reset needs its own confirmation, can be cancelled, and leaves the budget alone', async () => {
    const budget = { v: 1, m: [[minute(), 500, 900000]], until: 0, step: 0, open: false };
    const v = await open({ store: { [KEY]: { opacityPercent: 40, showAvatars: false }, [BUDGET]: budget } });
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
    assert.equal(v.setting('showAvatars').checked, true);
    assert.deepEqual(v.store[BUDGET], budget);
    assert.equal(v.get('save-status').textContent, v.text('settingsReset'));
});

test('a change in another window appears in the open popup', async () => {
    const v = await open();
    await v.elsewhere({ [KEY]: { showAvatars: false, opacityPercent: 35 } });
    assert.equal(v.setting('showAvatars').checked, false);
    assert.equal(v.setting('opacityPercent').value, '35');
});

const faults = { TIMEOUT: 0, NETWORK: 0, BUSY: 0, REFUSED: 0, ANSWER: 0, FORMAT: 0, OTHER: 0 };
const numbers = more => ({ state: 'OK', wait: 0, icons: 'ON', stamps: 12, photos: 34, granted: 60, unused: 4, started: 56, ready: 50, stopped: 2, bytes: 1048576, unsized: 3, faults: { ...faults, TIMEOUT: 4 }, last: 'TIMEOUT', ago: 125000, ...more });
const kept = (requests, bytes, more) => ({ v: 1, m: [[minute(), requests, bytes]], until: 0, step: 0, open: false, ...more });
const line = (text, name) => text.split('\n').find(one => one.startsWith(name + ': '))?.slice(name.length + 2);

test('the image status is closed at first, and closed it asks and reads nothing more than before', async () => {
    assert.match(html, /<details id="image-detail">/);
    const v = await open({ detail: numbers() }), kinds = () => new Set(v.asked.map(([, message]) => message.kind));
    await v.refresh(); await v.refresh();
    assert.deepEqual([...kinds()], ['liveflow-image-state-v1']);
    assert.equal(v.detail(), '');
    await v.unfold();
    assert.deepEqual([...kinds()], ['liveflow-image-state-v1', 'liveflow-image-detail-v1']);
    assert.notEqual(v.detail(), '');
    await v.unfold(false); const count = v.asked.filter(([, message]) => /detail/.test(message.kind)).length;
    await v.refresh();
    assert.equal(v.asked.filter(([, message]) => /detail/.test(message.kind)).length, count);
    assert.equal(v.writes.length, 0);
});

test('the image status tells the reason and an estimate, in both languages', async () => {
    for (const language of ['ja', 'en']) {
        const told = async (record, detail, fail) => { const v = await open({ language, store: record ? { [BUDGET]: record } : {}, detail, fail }); await v.unfold(); return [v.detail(), v]; };
        const has = (text, v, key, n) => { const words = v.text(key).replace('{n}', n); assert.ok(text.includes(words), `${language} ${key}: ${text}`); };
        let [text, v] = await told(kept(5, 5), numbers());
        has(text, v, 'imageWorks'); has(text, v, 'imageAgo', 2); has(text, v, 'imageFaultTIMEOUT');
        // Two minutes, begun by the last failure of this page.
        const rest = kept(5, 5, { until: Date.now() + 90000, step: 120000 });
        [text, v] = await told(rest, numbers({ state: 'REST', wait: 90000, ago: 30000 }));
        has(text, v, 'imageRests'); has(text, v, 'imageRestLeft', 2); has(text, v, 'imageAgoSoon'); has(text, v, 'imageReason', v.text('imageFaultTIMEOUT'));
        // Begun by something else: the reason is left out.
        [text, v] = await told(rest, numbers({ ago: 70000 }));
        assert.ok(!text.includes(v.text('imageReason').replace('{n}', v.text('imageFaultTIMEOUT'))));
        [text, v] = await told(kept(10800, 5), numbers({ state: 'BUDGET' }));
        has(text, v, 'imageFull'); has(text, v, 'imageFullLeft', 61); assert.equal(v.status(), v.text('imagesUnavailable'));
        [text, v] = await told(kept(10, 50331648), numbers()); has(text, v, 'imageFull');
        [text, v] = await told(kept(10260, 5), numbers()); has(text, v, 'imageWorks'); has(text, v, 'imageIconsFull', 61); assert.equal(v.status(), '');
        [text, v] = await told({ v: 2 }, numbers()); has(text, v, 'imageRecord');
        [text, v] = await told(kept(1, 1), numbers({ state: 'FAILING' })); has(text, v, 'imageInside');
        [text, v] = await told(kept(1, 1), null); has(text, v, 'imageNoPage');
        [text, v] = await told(null, numbers(), { get: true }); has(text, v, 'imageUnknown');
        assert.doesNotMatch(text, /[{}]|undefined|NaN/);
    }
});

test('the copied status holds the numbers, charges apart from traffic, and tells what is not known', async () => {
    const v = await open({ store: { [BUDGET]: kept(1080, 5033165, { until: Date.now() + 90000, step: 240000 }) }, detail: numbers({ ago: 150000 }) }), text = await v.copy();
    assert.equal(v.get('copy-status').textContent, v.text('imageDetailCopied'));
    assert.equal(line(text, 'version'), '9.8.7');
    assert.equal(line(text, 'state'), 'REST');
    assert.match(line(text, 'rest'), /^reason TIMEOUT, left (90|89) s, level 3 of 6$/);
    assert.equal(line(text, 'charged in the last hour, all tabs'), 'requests 1080 of 10800 (10.0%), bytes 4.80 MiB of 48.00 MiB (10.0%)');
    assert.equal(line(text, 'grants of this page'), '60, unused 4');
    assert.equal(line(text, 'requests of this page'), 'started 56, ok 50, failed 4, stopped by the page 2');
    assert.equal(line(text, 'received by this page'), '1.00 MiB, size not known for 3');
    assert.equal(line(text, 'kept by this page'), 'emoji 12, avatars 34');
    assert.equal(line(text, 'failures of this page'), 'TIMEOUT 4');
    assert.equal(line(text, 'last failure'), 'TIMEOUT, 150 s ago');
    assert.equal(v.writes.length, 0);
    const none = await open({ detail: null, fail: { get: true } }), empty = await none.copy();
    for (const name of ['state', 'rest', 'charged in the last hour, all tabs', 'grants of this page', 'requests of this page', 'received by this page', 'kept by this page', 'failures of this page', 'last failure', 'avatars setting']) assert.equal(line(empty, name), 'unknown', name);
    const refused = await open({ detail: numbers(), fail: { copy: true } });
    await refused.copy();
    assert.equal(refused.get('copy-status').textContent, refused.text('imageDetailNotCopied'));
});

test('an answer that is not made of numbers and known words is not shown or copied', async () => {
    const secret = 'https://yt3.ggpht.com/SECRET';
    for (const more of [{ stamps: secret }, { last: secret }, { state: secret }, { icons: secret }, { bytes: -1 }, { granted: 1.5 }, { faults: { ...faults, BUSY: secret } }, { faults: null }]) {
        const v = await open({ detail: numbers(more) });
        await v.unfold(); const text = await v.copy();
        assert.equal(line(text, 'grants of this page'), 'unknown');
        assert.ok(!(text + v.detail()).includes('SECRET'));
    }
    // More than was asked for is left where it is.
    const v = await open({ store: { [BUDGET]: { ...kept(1, 1), extra: secret } }, detail: numbers({ extra: secret, faults: { ...faults, [secret]: 3 } }) });
    await v.unfold();
    assert.ok(!((await v.copy()) + v.detail()).includes('SECRET'));
});

test('a late answer does not replace a newer one', async () => {
    const waiting = [], v = await open({ detail: () => new Promise(resolve => waiting.push(resolve)) });
    await v.unfold(); await v.refresh();
    waiting[1](numbers({ stamps: 222 })); await v.settle();
    waiting[0](numbers({ stamps: 111 })); await v.settle();
    assert.match(v.detail(), /222/); assert.doesNotMatch(v.detail(), /111/);
});
