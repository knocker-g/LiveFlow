(function () {
    const core = globalThis.LiveFlowSettingsCore;
    const storageArea = globalThis.chrome?.storage?.local;
    const definitions = [
        ['appearance-controls', 'fontSizeMode', 'fontSize', 'select'],
        ['appearance-controls', 'fontScalePercent', 'manualFontScale', 'range', [70, 150, 10]],
        ['appearance-controls', 'opacityPercent', 'opacity', 'range', [20, 100, 5]],
        ['comments-controls', 'showAvatars', 'showAvatars', 'checkbox', null, 'showAvatarsDescription'],
        ['comments-controls', 'showUsernames', 'showUsernames', 'checkbox'],
        ['comments-controls', 'roleColorsEnabled', 'roleColorsEnabled', 'checkbox', null, 'roleColorsDescription'],
        ['comments-controls', 'specialPresentationMode', 'specialPresentationMode', 'checkbox', null, 'specialCardsDescription'],
        ['other-controls', 'autoEnableLiveFlowWhenNativeChatClosed', 'chatClosedEnablesLiveFlow', 'checkbox'],
        ['other-controls', 'autoOpenNativeChatWhenLiveFlowDisabled', 'liveFlowOffOpensChat', 'checkbox']
    ];
    let confirmed = core.normalizeSettings();
    let operationRevision = 0, pendingWrites = 0, settingsLoaded = false;

    function message(key, fallback = '') {
        try {
            const text = globalThis.chrome?.i18n?.getMessage?.(key);
            return typeof text === 'string' && text.trim() ? text : fallback;
        } catch {
            return fallback;
        }
    }

    function createControl([containerId, key, labelKey, type, range, descriptionKey]) {
        const label = document.createElement('label');
        label.className = 'setting';
        const text = document.createElement('span');
        text.className = 'words';
        const name = message(labelKey, labelKey);
        text.append(document.createTextNode(name));
        if (descriptionKey) {
            const description = document.createElement('small');
            description.id = 'about-' + key;
            description.textContent = message(descriptionKey);
            text.append(description);
        }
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
        if (type === 'checkbox') control.setAttribute('role', 'switch');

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
        control.setAttribute('aria-label', name);
        if (descriptionKey) control.setAttribute('aria-describedby', 'about-' + key);
        label.append(text, control);
        if (valueDisplay) label.append(valueDisplay);
        document.getElementById(containerId).append(label);
        return { key, type, label, control, valueDisplay };
    }

    function showStatus(key) {
        const fallback = { settingsSaved: 'Saved', settingsReset: 'Settings reset',
            settingsSaveFailed: 'Not saved', settingsLoadFailed: 'Settings unavailable',
            settingsResetFailed: 'Settings were not reset' };
        const node = document.getElementById('save-status'), text = message(key, fallback[key] || '');
        if (node.textContent !== text) node.textContent = text;
    }

    // ---- One sentence when images can not come for a longer time. This reads the record of the shared budget and asks the page of the
    // active tab. It writes nothing and never asks the Worker, so an open popup costs no request. Ordinary waits are not told.
    const BUDGET_RECORD = 'cq44ImageBudget', PAGE_QUESTION = 'liveflow-image-state-v1';
    let statusTurn = 0;

    async function pageFails() {
        try {
            const [tab] = await globalThis.chrome.tabs.query({ active: true, currentWindow: true });
            return Number.isInteger(tab?.id) &&
                (await globalThis.chrome.tabs.sendMessage(tab.id, { kind: PAGE_QUESTION }, { frameId: 0 }))?.state === 'FAILING';
        } catch {
            return false; // No page of ours in this tab.
        }
    }
    const unavailable = record => record !== undefined && (record?.v !== 1 || !Array.isArray(record.m) || record.until > Date.now());
    async function showImageStatus() {
        const turn = ++statusTurn;
        let away = false;
        try {
            const got = await storageArea.get(BUDGET_RECORD);
            away = unavailable(got?.[BUDGET_RECORD]) || await pageFails();
        } catch { /* The words about the settings already tell that the storage does not answer. */ }
        if (turn !== statusTurn) return;
        const node = document.getElementById('image-status'), text = away ? message('imagesUnavailable', 'Images are not available now.') : '';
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
            for (const {key, type, label, control, valueDisplay} of controls) {
                const manualHidden = key === 'fontScalePercent' && confirmed.fontSizeMode !== 'manual';
                label.hidden = manualHidden;
                control.disabled = manualHidden || core.CAPABILITIES[key] !== true || !settingsLoaded;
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
            if (open) { showStatus(''); cancelResetButton.focus(); }
            else resetButton.focus();
        }

        async function load() {
            const revision = operationRevision, loaded = await core.getStoredSettings(storageArea);
            if (revision !== operationRevision || pendingWrites) return;
            const before = settingsLoaded;
            settingsLoaded = core.getSettingsOperationStatus(loaded).status === 'LOADED';
            if (settingsLoaded) { confirmed = loaded; if (!before) showStatus(''); }
            else showStatus('settingsLoadFailed');
            render();
        }
        await load();
        void showImageStatus();
        // Another window may change the same settings while this one is open.
        try {
            globalThis.chrome.storage.onChanged.addListener((changes, area) => {
                if (area === 'local' && !pendingWrites && changes[core.STORAGE_KEY]) void load();
            });
        } catch { /* The values are then read when the popup opens. */ }
        setInterval(() => { void showImageStatus(); if (!settingsLoaded && !pendingWrites) void load(); }, 2000);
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
