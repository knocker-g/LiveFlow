(function () {
    const core = globalThis.LiveFlowSettingsCore;
    const storageArea = globalThis.chrome?.storage?.local;
    const definitions = [
        ['appearance-controls', 'fontSizeMode', 'fontSize', 'select'],
        ['appearance-controls', 'fontScalePercent', 'manualFontScale', 'range', [70, 150, 10]],
        ['appearance-controls', 'opacityPercent', 'opacity', 'range', [20, 100, 5]],
        ['comments-controls', 'showImages', 'showImages', 'checkbox', null, 'images-description image-status'],
        ['comments-controls', 'showAvatars', 'showAvatars', 'checkbox'],
        ['comments-controls', 'showUsernames', 'showUsernames', 'checkbox'],
        ['comments-controls', 'roleColorsEnabled', 'roleColorsEnabled', 'checkbox', null, 'role-colors-description'],
        ['comments-controls', 'specialPresentationMode', 'specialPresentationMode', 'checkbox', null, 'special-cards-description'],
        ['native-chat-controls', 'autoEnableLiveFlowWhenNativeChatClosed', 'chatClosedEnablesLiveFlow', 'checkbox'],
        ['native-chat-controls', 'autoOpenNativeChatWhenLiveFlowDisabled', 'liveFlowOffOpensChat', 'checkbox']
    ];
    let confirmed = core.normalizeSettings();
    let operationRevision = 0, pendingWrites = 0, settingsLoaded = false;

    function message(key, fallback = '', value = undefined) {
        try {
            const text = value === undefined ? globalThis.chrome?.i18n?.getMessage?.(key) : globalThis.chrome?.i18n?.getMessage?.(key, [String(value)]);
            return typeof text === 'string' && text.trim() ? text : fallback;
        } catch {
            return fallback;
        }
    }

    function createControl([containerId, key, labelKey, type, range, descriptionId]) {
        const label = document.createElement('label');
        label.className = 'setting';
        const text = document.createElement('span');
        text.textContent = message(labelKey, labelKey);
        const control = document.createElement(type === 'select' ? 'select' : 'input');
        control.id = 'setting-' + key;
        control.dataset.setting = key;
        control.disabled = true;
        if (type === 'select') {
            for (const [value, title] of [['auto', 'automatic'], ['manual', 'manual']]) {
                const option = document.createElement('option');
                option.value = value;
                option.textContent = message(title, value === 'auto' ? 'Auto' : 'Manual');
                control.append(option);
            }
        } else control.type = type;

        let valueDisplay = null;
        if (range) {
            const [min, max, step] = range;
            control.min = String(min);
            control.max = String(max);
            control.step = String(step);
            valueDisplay = document.createElement('span');
            valueDisplay.className = 'saved-value';
            valueDisplay.id = 'saved-' + key;
            control.setAttribute('aria-describedby', valueDisplay.id);
        }
        control.setAttribute('aria-label', text.textContent);
        const descriptions = (descriptionId ? descriptionId.split(' ') : []).map(id => document.getElementById(id));
        if (descriptions.length) control.setAttribute('aria-describedby', descriptionId);
        label.append(text, control);
        if (valueDisplay) label.append(valueDisplay);
        const container = document.getElementById(containerId);
        container.append(label);
        container.append(...descriptions);
        return { key, type, label, control, valueDisplay };
    }

    function showStatus(key) {
        const fallback = { settingsSaved: 'Saved', settingsReset: 'Settings reset',
            settingsSaveFailed: 'Not saved', settingsLoadFailed: 'Settings unavailable',
            settingsResetFailed: 'Settings were not reset' };
        document.getElementById('save-status').textContent = message(key, fallback[key] || '');
    }

    // ---- Whether images can be loaded now. This reads the record of the shared budget and asks the page of the active tab. It writes nothing
    // and never asks the Worker, so an open popup costs no request.
    const BUDGET_RECORD = 'cq44ImageBudget', PAGE_QUESTION = 'liveflow-image-state-v1';
    // New icons end at the first number of requests or bytes of an hour. The words change back only when there is clear room again.
    const FULL = [10260, 50266112], ROOM = [9720, 47185920];
    let full = false, statusTurn = 0;

    async function pageFails() {
        try {
            const [tab] = await globalThis.chrome.tabs.query({ active: true, currentWindow: true });
            return Number.isInteger(tab?.id) &&
                (await globalThis.chrome.tabs.sendMessage(tab.id, { kind: PAGE_QUESTION }, { frameId: 0 }))?.state === 'FAILING';
        } catch {
            return false; // No page of ours in this tab.
        }
    }
    function describeImages(record, fails) {
        if (fails) return ['imagesBlocked'];
        const at = Date.now(), minute = Math.floor(at / 60000);
        if (record === undefined) return ['imagesOn'];
        if (record?.v !== 1 || !Array.isArray(record.m)) return ['imagesBlocked'];
        if (record.until > at) return ['imagesResting', Math.min(32, Math.ceil((record.until - at) / 60000))];
        const rows = record.m.filter(row => row?.[0] >= minute - 60), sum = i => rows.reduce((n, row) => n + (Number(row[i]) || 0), 0);
        const limit = full ? ROOM : FULL;
        full = sum(1) >= limit[0] || sum(2) >= limit[1];
        return [full ? 'imagesFull' : 'imagesOn'];
    }
    async function showImageStatus(loaded) {
        const turn = ++statusTurn;
        let state;
        if (!loaded) state = ['imagesUnavailable'];
        else if (confirmed.showImages !== true) state = ['imagesOff'];
        else {
            try {
                const got = await storageArea.get(BUDGET_RECORD);
                state = describeImages(got?.[BUDGET_RECORD], await pageFails());
            } catch {
                state = ['imagesUnavailable'];
            }
        }
        if (turn !== statusTurn) return;
        const [name, value] = state, node = document.getElementById('image-status');
        const text = message(name, name, value);
        // Written only when it changes: the words are read out.
        if (node.textContent !== text) node.textContent = text;
    }

    async function initialize() {
        const language = message('settingsLanguage', 'en');
        document.documentElement.lang = language === 'ja' ? 'ja' : 'en';
        document.querySelectorAll('[data-i18n]').forEach(node => {
            node.textContent = message(node.dataset.i18n, node.textContent);
        });
        const controls = definitions.map(createControl);
        const resetConfirmation = document.getElementById('reset-confirmation');
        const resetButton = document.getElementById('reset-settings');
        const cancelResetButton = document.getElementById('cancel-reset');
        const confirmResetButton = document.getElementById('confirm-reset');

        function render() {
            void showImageStatus(settingsLoaded);
            for (const {key, type, label, control, valueDisplay} of controls) {
                const manualHidden = key === 'fontScalePercent' && confirmed.fontSizeMode !== 'manual';
                label.hidden = manualHidden;
                control.disabled = manualHidden || core.CAPABILITIES[key] !== true || key === 'showImages' && !settingsLoaded;
                if (key === 'specialPresentationMode') control.checked = confirmed[key] === core.SPECIAL_PRESENTATION.CARD;
                else if (type === 'checkbox') control.checked = confirmed[key] === true;
                else control.value = String(confirmed[key]);
                if (valueDisplay) valueDisplay.textContent = String(confirmed[key]) + '%';
            }
        }

        async function complete(revision, pending, reset = false) {
            pendingWrites += 1;
            let updated;
            try { updated = await pending; } finally { pendingWrites -= 1; }
            const saved = core.getSettingsOperationStatus(updated).persisted;
            // A stale but successful write is still the latest confirmed value until the next ACK.
            if (saved) { confirmed = updated; settingsLoaded = true; }
            if (revision !== operationRevision) return;
            render();
            showStatus(reset ? (saved ? 'settingsReset' : 'settingsResetFailed')
                : (saved ? 'settingsSaved' : 'settingsSaveFailed'));
            if (reset && saved) setResetConfirmationOpen(false);
        }

        async function handleChange(event) {
            const control = event.currentTarget;
            const key = control.dataset.setting;
            if (control.disabled) return;
            const value = key === 'specialPresentationMode'
                ? (control.checked ? core.SPECIAL_PRESENTATION.CARD : core.SPECIAL_PRESENTATION.NORMAL)
                : control.type === 'checkbox' ? control.checked
                : control.tagName === 'SELECT' ? control.value : Number(control.value);
            const revision = ++operationRevision;
            showStatus('');
            return complete(revision, core.updateSettings(storageArea, confirmed, { [key]: value }));
        }

        function setResetConfirmationOpen(open) {
            resetConfirmation.hidden = !open;
            resetConfirmation.setAttribute('aria-hidden', String(!open));
            resetButton.setAttribute('aria-expanded', String(open));
            if (open) cancelResetButton.focus();
            else resetButton.focus();
        }

        async function load() {
            const revision = operationRevision, loaded = await core.getStoredSettings(storageArea);
            if (revision !== operationRevision || pendingWrites) return;
            settingsLoaded = core.getSettingsOperationStatus(loaded).status === 'LOADED';
            if (settingsLoaded) confirmed = loaded;
            else showStatus('settingsLoadFailed');
            render();
        }
        await load();
        // Another window may change the same settings while this one is open.
        try {
            globalThis.chrome.storage.onChanged.addListener((changes, area) => {
                if (area === 'local' && !pendingWrites && (changes[core.STORAGE_KEY] || changes[core.EARLIER_IMAGES_OFF_KEY])) void load();
            });
        } catch { /* The values are then read when the popup opens. */ }
        setInterval(() => void showImageStatus(settingsLoaded), 2000);
        controls.forEach(({control}) => control.addEventListener('change', handleChange));
        resetButton.disabled = false;
        resetButton.addEventListener('click', () => setResetConfirmationOpen(true));
        cancelResetButton.addEventListener('click', () => setResetConfirmationOpen(false));
        resetConfirmation.addEventListener('keydown', event => {
            if (event.key === 'Escape') setResetConfirmationOpen(false);
        });
        confirmResetButton.addEventListener('click', async () => {
            if (resetConfirmation.hidden || confirmResetButton.disabled) return;
            confirmResetButton.disabled = true;
            try {
                const revision = ++operationRevision;
                showStatus('');
                await complete(revision, core.resetSettings(storageArea), true);
            } finally {
                confirmResetButton.disabled = false;
            }
        });
    }

    initialize();
})();
