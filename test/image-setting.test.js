const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/settings-core.js');

// One storage area. It answers a callback or a promise, as the browser does.
function area(values, fail = {}) {
    const store = structuredClone(values), writes = [];
    return {
        store, writes,
        get(keys, reply) {
            if (fail.get) { if (reply) throw Error('fail'); return Promise.reject(Error('fail')); }
            const found = {};
            for (const key of [].concat(keys)) if (Object.hasOwn(store, key)) found[key] = structuredClone(store[key]);
            if (reply) return void queueMicrotask(() => reply(found));
            return Promise.resolve(found);
        },
        set(value, reply) {
            if (fail.set) throw Error('fail');
            writes.push(structuredClone(value));
            Object.assign(store, structuredClone(value));
            queueMicrotask(() => reply?.());
        }
    };
}
const KEY = core.STORAGE_KEY;

test('there is no switch for all images: old ones are ignored, left in place, and block nothing', async () => {
    for (const name of [...Object.keys(core.DEFAULT_SETTINGS), ...Object.keys(core.CAPABILITIES), ...Object.keys(core)]) assert.doesNotMatch(name, /showImages|EARLIER|imagesEnabled/);
    const storage = area({ cq43ImagesOff: true, [KEY]: { version: 1, showImages: false, opacityPercent: 60 } });
    let settings = await core.getStoredSettings(storage);
    assert.deepEqual([settings.showImages, settings.emojiImages, settings.showAvatars, settings.opacityPercent], [undefined, true, true, 60]);
    settings = await core.updateSettings(storage, settings, { showUsernames: true });
    assert.equal(core.createSettingsSnapshot(settings).emojiImages, true);
    assert.equal(storage.store.cq43ImagesOff, true);
    assert.deepEqual(storage.writes.map(Object.keys), [[KEY]]);
});

test('emoji are always pictures, whatever is stored', () => {
    for (const emojiImages of [false, 0, undefined, true]) assert.equal(core.normalizeSettings({ emojiImages }).emojiImages, true);
});

test('icons are on for a new user, and a stored choice survives other settings and a stale window', async () => {
    for (const nothing of [undefined, null, {}, { showAvatars: 'no' }, { showAvatars: 0 }, []]) assert.equal(core.normalizeSettings(nothing).showAvatars, true);
    const storage = area({}), stale = await core.getStoredSettings(storage);
    await core.updateSettings(storage, stale, { showAvatars: false });
    for (const patch of [{ opacityPercent: 40 }, { showUsernames: true }, { fontSizeMode: 'manual' }]) {
        assert.equal((await core.updateSettings(storage, stale, patch)).showAvatars, false);
        assert.equal(storage.store[KEY].showAvatars, false);
    }
    assert.equal((await core.updateSettings(storage, stale, { showAvatars: true })).showAvatars, true);
});

test('reset touches the settings alone, never the record of the image budget', async () => {
    const record = { v: 1, m: [[29000000, 9000, 40000000]], until: 0, step: 0, open: false };
    const storage = area({ [KEY]: { showAvatars: false, opacityPercent: 20 }, cq44ImageBudget: record });
    const settings = await core.resetSettings(storage);
    assert.deepEqual(settings, core.DEFAULT_SETTINGS);
    assert.deepEqual(storage.store.cq44ImageBudget, record);
    assert.deepEqual(storage.writes.map(Object.keys), [[KEY]]);
});

test('storage that cannot be read or written is reported and changes nothing', async () => {
    const broken = area({ [KEY]: { showAvatars: false } }, { get: true });
    const loaded = await core.getStoredSettings(broken);
    assert.equal(core.getSettingsOperationStatus(loaded).status, 'READ_FAILED');
    await core.updateSettings(broken, loaded, { opacityPercent: 50 });
    assert.equal(broken.writes.length, 0);
    const full = area({ [KEY]: { showAvatars: false } }, { set: true });
    const result = await core.updateSettings(full, await core.getStoredSettings(full), { showAvatars: true });
    assert.equal(core.getSettingsOperationStatus(result).persisted, false);
    assert.equal(full.store[KEY].showAvatars, false);
});
