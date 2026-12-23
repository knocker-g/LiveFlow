const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
    STORAGE_KEY,
    SETTINGS_VERSION,
    DEFAULT_SETTINGS,
    CAPABILITIES,
    normalizeSettings,
    createSettingsSnapshot,
    getStoredSettings,
    persistSettings,
    updateSettings,
    resetSettings
} = require('../src/settings-core.js');

function createStorage(initial) {
    let state = initial;
    return {
        get(key, callback) { callback({ [STORAGE_KEY]: state }); },
        set(value, callback) { state = value[STORAGE_KEY]; callback(); },
        value() { return state; }
    };
}

test('v1 global settings defaults match the product model', () => {
    assert.equal(SETTINGS_VERSION, 1);
    assert.deepEqual(normalizeSettings(), DEFAULT_SETTINGS);
    for (const key of ['displayEnabled', 'showGuest', 'showMember', 'showModerator', 'showOwner', 'showYou', 'showSuperChat', 'showSuperSticker', 'showMembership', 'showAvatars', 'showPinnedComments', 'emojiImages', 'adaptiveDensity', 'avoidSubtitles', 'autoEnableLiveFlowWhenNativeChatClosed', 'autoOpenNativeChatWhenLiveFlowDisabled']) {
        assert.equal(DEFAULT_SETTINGS[key], true);
    }
    assert.equal(DEFAULT_SETTINGS.opacityPercent, 80);
    assert.equal(DEFAULT_SETTINGS.fontSizeMode, 'auto');
    assert.equal(DEFAULT_SETTINGS.fontScalePercent, 100);
    assert.equal(DEFAULT_SETTINGS.commentDurationMs, 8000);
});

test('partial and malformed storage is merged, validated, and clamped', () => {
    const normalized = normalizeSettings({
        showGuest: false,
        showMember: 'false',
        fontSizeMode: 'unknown',
        fontScalePercent: 999,
        commentDurationMs: 1000,
        opacityPercent: Number.NaN,
        unknownKey: true
    });
    assert.equal(normalized.showGuest, true);
    assert.equal(normalized.showMember, true);
    assert.equal(normalized.fontSizeMode, 'auto');
    assert.equal(normalized.fontScalePercent, 150);
    assert.equal(normalized.commentDurationMs, 4000);
    assert.equal(normalized.opacityPercent, 80);
    assert.equal('unknownKey' in normalized, false);
});

test('legacy semantic filters migrate to always-visible v1 behavior', () => {
    assert.equal(normalizeSettings({ showGuest: false }).displayEnabled, true);
    assert.equal(normalizeSettings({ showGuest: false }).showGuest, true);
    assert.equal(normalizeSettings({ showSuperChat: false }).showSuperChat, true);
    assert.equal(normalizeSettings({ showSuperSticker: false }).showSuperSticker, true);
    assert.equal(normalizeSettings({ displayEnabled: false }).displayEnabled, false);
    assert.equal(normalizeSettings({ displayEnabled: 'false' }).displayEnabled, true);
});

test('settings persistence, updates, and reset use one global storage key', async () => {
    const storage = createStorage({ autoEnableLiveFlowWhenNativeChatClosed: false });
    const loaded = await getStoredSettings(storage);
    assert.equal(loaded.autoEnableLiveFlowWhenNativeChatClosed, false);
    assert.equal(loaded.showGuest, true);
    const updated = await updateSettings(storage, loaded, { autoOpenNativeChatWhenLiveFlowDisabled: false });
    assert.equal(updated.autoOpenNativeChatWhenLiveFlowDisabled, false);
    // Images were never chosen here, so no choice about them is written.
    const { showImages, ...rest } = updated;
    assert.equal(showImages, true);
    assert.deepEqual(storage.value(), rest);
    const persisted = await persistSettings(storage, { opacityPercent: 20 });
    assert.equal(persisted.opacityPercent, 20);
    assert.equal(persisted.showGuest, true);
    const reset = await resetSettings(storage);
    assert.deepEqual(reset, DEFAULT_SETTINGS);
    assert.deepEqual(storage.value(), DEFAULT_SETTINGS);
});

test('storage absence fails safely to defaults', async () => {
    assert.deepEqual(await getStoredSettings(undefined), DEFAULT_SETTINGS);
    assert.deepEqual(await persistSettings(undefined, { showGuest: false }), DEFAULT_SETTINGS);
});

test('only the settings of the popup and of the bar are enabled capabilities', () => {
    assert.deepEqual(Object.keys(CAPABILITIES).sort(), ['autoEnableLiveFlowWhenNativeChatClosed', 'autoOpenNativeChatWhenLiveFlowDisabled',
        'displayEnabled', 'fontScalePercent', 'fontSizeMode', 'opacityPercent', 'roleColorsEnabled', 'showAvatars', 'showImages',
        'showUsernames', 'specialPresentationMode']);
    assert.ok(Object.values(CAPABILITIES).every(value => value === true));
});

test('validated settings produce a deterministic immutable runtime snapshot without protocol state', () => {
    const first = createSettingsSnapshot({ showGuest: false, opacityPercent: 65, fontSizeMode: 'manual',
        fontScalePercent: 115, currentChatMode: 'replay', continuation: 'secret' });
    const second = createSettingsSnapshot({ showGuest: true, opacityPercent: 65, fontSizeMode: 'manual', fontScalePercent: 115 });
    assert.deepEqual(first, second);
    assert.equal(Object.isFrozen(first), true);
    assert.equal(first.schemaVersion, SETTINGS_VERSION);
    assert.equal('showGuest' in first, false);
    assert.equal('currentChatMode' in first, false);
    assert.equal('continuation' in first, false);
});
