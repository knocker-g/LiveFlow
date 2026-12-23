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
const KEY = core.STORAGE_KEY, OLD = core.EARLIER_IMAGES_OFF_KEY;

test('images are on for a new user, and a stored choice always wins', () => {
    for (const nothing of [undefined, null, {}, { showImages: 'no' }, { showImages: 0 }, []]) assert.equal(core.imagesEnabled(nothing, undefined), true);
    assert.equal(core.imagesEnabled({ showImages: false }, undefined), false);
    assert.equal(core.imagesEnabled({ showImages: false }, false), false);
    assert.equal(core.imagesEnabled({ showImages: true }, true), true);
});

test('OFF of the earlier version is carried over and no other setting overwrites it', async () => {
    const storage = area({ [OLD]: true, [KEY]: { version: 1, opacityPercent: 60 } });
    let settings = await core.getStoredSettings(storage);
    assert.equal(settings.showImages, false);
    for (const patch of [{ opacityPercent: 40 }, { showAvatars: false }, { showUsernames: true }, { fontSizeMode: 'manual' }]) {
        settings = await core.updateSettings(storage, settings, patch);
        assert.equal(settings.showImages, false);
        assert.equal(Object.hasOwn(storage.store[KEY], 'showImages'), false);
    }
    assert.equal((await core.getStoredSettings(storage)).showImages, false);
    assert.equal(storage.store[OLD], true);
});

test('turning images on or off is written once and wins from then on', async () => {
    const storage = area({ [OLD]: true });
    let settings = await core.updateSettings(storage, await core.getStoredSettings(storage), { showImages: true });
    assert.equal(settings.showImages, true);
    assert.equal(storage.store[KEY].showImages, true);
    settings = await core.updateSettings(storage, settings, { showImages: false });
    settings = await core.updateSettings(storage, settings, { opacityPercent: 30 });
    assert.equal(settings.showImages, false);
    assert.equal(storage.store[KEY].showImages, false);
});

test('a stale window cannot turn stored OFF into ON with another setting', async () => {
    const storage = area({});
    const stale = await core.getStoredSettings(storage);
    await core.updateSettings(storage, stale, { showImages: false });
    const later = await core.updateSettings(storage, stale, { opacityPercent: 50 });
    assert.equal(later.showImages, false);
    assert.equal(storage.store[KEY].showImages, false);
});

test('reset touches the settings alone, never the record of the image budget', async () => {
    const record = { v: 1, m: [[29000000, 9000, 40000000]], until: 0, step: 0, open: false };
    const storage = area({ [KEY]: { showImages: false, opacityPercent: 20 }, [OLD]: true, cq44ImageBudget: record });
    const settings = await core.resetSettings(storage);
    assert.deepEqual(settings, core.DEFAULT_SETTINGS);
    assert.deepEqual(storage.store.cq44ImageBudget, record);
    assert.deepEqual(storage.writes.map(Object.keys), [[KEY]]);
});

test('storage that cannot be read or written is reported and changes nothing', async () => {
    const broken = area({ [KEY]: { showImages: false } }, { get: true });
    const loaded = await core.getStoredSettings(broken);
    assert.equal(core.getSettingsOperationStatus(loaded).status, 'READ_FAILED');
    await core.updateSettings(broken, loaded, { opacityPercent: 50 });
    assert.equal(broken.writes.length, 0);
    const full = area({ [KEY]: { showImages: false } }, { set: true });
    const result = await core.updateSettings(full, await core.getStoredSettings(full), { showImages: true });
    assert.equal(core.getSettingsOperationStatus(result).persisted, false);
    assert.equal(full.store[KEY].showImages, false);
});
