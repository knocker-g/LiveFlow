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
        ['comments-controls', 'showPinnedComments', 'showPinnedComments', 'checkbox', null, 'showPinnedDescription'],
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
    // The limits of the Worker for all tabs together. They are only compared with here.
    const HOUR = Object.freeze({ requests: 10800, icons: 10260, bytes: 50331648, file: 65536 }), FIRST_REST = 60000, LONGEST_REST = 1920000;
    const whole = value => Number.isSafeInteger(value) && value >= 0;
    const readable = record => record?.v === 1 && Array.isArray(record.m) && whole(record.until) && whole(record.step) &&
        record.m.every(row => Array.isArray(row) && row.length === 3 && row.every(whole));
    // What counts against the hour now, or `ahead` minutes from now if nothing were added. The Worker counts the minute that is running and sixty before it.
    function charged(record, ahead = 0) {
        const from = Math.floor(Date.now() / 60000) + ahead - 60, sum = { requests: 0, bytes: 0 };
        for (const [minute, requests, bytes] of record.m) if (minute >= from) { sum.requests += requests; sum.bytes += bytes; }
        return sum;
    }
    // Minutes until the hour has room again, by the record alone. 0: there is room.
    function fullFor(record, most = HOUR.requests) {
        for (let ahead = 0; ahead <= 61; ahead++) {
            const { requests, bytes } = charged(record, ahead);
            if (requests < most && bytes + HOUR.file <= HOUR.bytes) return ahead;
        }
        return 61;
    }
    const unavailable = record => record !== undefined && (!readable(record) || record.until > Date.now() || fullFor(record) > 0);
    async function showImageStatus() {
        const turn = ++statusTurn;
        let away = false;
        try {
            const got = await storageArea.get(BUDGET_RECORD);
            away = unavailable(got?.[BUDGET_RECORD]) || await pageFails();
        } catch { /* The words about the settings already tell that the storage does not answer. */ }
        if (turn !== statusTurn) return;
        const node = document.getElementById('image-status'), text = away ? message('imagesUnavailable', 'New images are not available now.') : '';
        // Written only when it changes: the words are read out.
        if (node.textContent !== text) node.textContent = text;
    }

    // ---- The details, only while the viewer has them open: the same record and the numbers of the page. Nothing is written, sent or asked of
    // the Worker. What is not known is told as not known.
    const PAGE_DETAIL = 'liveflow-image-detail-v1';
    const FAULTS = { TIMEOUT: 'Too slow', NETWORK: 'Network', BUSY: 'Server busy', REFUSED: 'Refused by the server', ANSWER: 'Unexpected answer', FORMAT: 'Image format', OTHER: 'Other' };
    // The failures that can begin a rest.
    const HEAVY = ['TIMEOUT', 'NETWORK', 'BUSY', 'REFUSED'];
    const NUMBERS = ['wait', 'stamps', 'photos', 'granted', 'unused', 'started', 'ready', 'stopped', 'bytes', 'unsized', 'ago'];
    let detailTurn = 0;

    async function readRecord() {
        try {
            const got = await storageArea.get(BUDGET_RECORD);
            // Never written: nothing is charged.
            if (!Object.hasOwn(got, BUDGET_RECORD)) return { v: 1, m: [], until: 0, step: 0 };
            return readable(got[BUDGET_RECORD]) ? got[BUDGET_RECORD] : 'INVALID';
        } catch { return null; }
    }
    async function readPage() {
        try {
            const [tab] = await globalThis.chrome.tabs.query({ active: true, currentWindow: true });
            if (!Number.isInteger(tab?.id)) return null;
            const page = await globalThis.chrome.tabs.sendMessage(tab.id, { kind: PAGE_DETAIL }, { frameId: 0 });
            return page && NUMBERS.every(name => whole(page[name])) && Object.keys(FAULTS).every(name => whole(page.faults?.[name])) &&
                (page.last === '' || Object.hasOwn(FAULTS, page.last)) && /^[A-Z_]{2,24}$/.test(page.state) && ['ON', 'OFF', 'UNKNOWN'].includes(page.icons) ? page : null;
        } catch { return null; }
    }
    // The rest that is running. Its reason is only told when the last failure of this page came at the moment it began: it may be of another tab.
    function restOf(record, page) {
        const now = Date.now();
        if (readable(record) && record.until > now) {
            const begun = record.until - record.step, mine = page && HEAVY.includes(page.last) && Math.abs(now - page.ago - begun) <= 1500;
            const level = Math.log2(record.step / FIRST_REST) + 1;
            return { left: record.until - now, reason: mine ? page.last : '', level: record.step === LONGEST_REST ? 6 : whole(level) && level >= 1 ? level : null };
        }
        // The page may know of it some seconds before it is written down.
        return page?.state === 'REST' ? { left: page.wait, reason: '', level: null } : null;
    }
    const fill = (key, fallback, value) => message(key, fallback).replace('{n}', () => String(value));
    const minutes = ms => Math.max(1, Math.ceil(ms / 60000));
    function wordsOf(record, page) {
        const rest = restOf(record, page), known = readable(record), full = known ? fullFor(record) : 0, icons = known ? fullFor(record, HOUR.icons) : 0, lines = [];
        const fault = name => message('imageFault' + name, FAULTS[name]);
        if (record === 'INVALID') lines.push(message('imageRecord', 'The record of the limits can not be read. New images rest for up to an hour.'));
        else if (rest) {
            lines.push(message('imageRests', 'New images rest because requests failed.') + (rest.reason ? message('imageReason', ' Reason: {n}.').replace('{n}', () => fault(rest.reason)) : ''));
            lines.push(fill('imageRestLeft', 'The next try is expected in about {n} min. It may take longer.', minutes(rest.left)));
        } else if (full) {
            lines.push(message('imageFull', 'New images rest because the limit of an hour is reached.'));
            lines.push(fill('imageFullLeft', 'They are expected to come back little by little in about {n} min.', full));
        } else if (record === null) lines.push(message('imageUnknown', 'The status is not known: the record of the limits can not be read now.'));
        else if (page?.state === 'FAILING') lines.push(message('imageInside', 'The extension can not check its limits. Reloading the page may help.'));
        else if (!page) lines.push(message('imageNoPage', 'There is no answer from a video page in this tab.'));
        else lines.push(message('imageWorks', 'New images can be fetched.'));
        if (!full && icons && !rest) lines.push(fill('imageIconsFull', 'Only new avatars rest: their limit of an hour is reached. About {n} min.', icons));
        if (page?.icons === 'UNKNOWN') lines.push(message('imageIconsUnknown', 'The setting for avatars could not be read. Reloading the page may help.'));
        if (page) lines.push(message('imageKept', 'Ready to show: {n}').replace('{n}', () => message('imageKinds', 'emoji {a}, avatars {b}').replace('{a}', page.stamps).replace('{b}', page.photos)));
        if (page?.last) lines.push(message('imageLast', 'Last failure: {n}').replace('{n}', () => fault(page.last)) + (page.ago < 60000 ? message('imageAgoSoon', ' (within the last minute)') : fill('imageAgo', ' (about {n} min ago)', Math.floor(page.ago / 60000))));
        return lines.join('\n');
    }
    // For a report: always the same English words, so that it can be read whatever the language is. Charges are not traffic: a request that
    // failed or was never made counts as a whole file, and a block of up to ten is written down ahead.
    function reportOf(record, page) {
        const rest = restOf(record, page), known = readable(record), part = (n, all) => (100 * n / all).toFixed(1) + '%', size = n => (n / 1048576).toFixed(2) + ' MiB';
        const now = known ? charged(record) : null, or = (value, words) => value ? words(value) : 'unknown';
        let version = 'unknown';
        try { version = globalThis.chrome.runtime.getManifest().version; } catch { /* Unknown. */ }
        return ['LiveFlow image status 1', 'version: ' + version,
            'state: ' + (record === 'INVALID' ? 'RECORD_INVALID' : rest ? 'REST' : known && fullFor(record) ? 'HOUR_FULL' : known && fullFor(record, HOUR.icons) ? 'HOUR_FULL_AVATARS' : page?.state ?? 'unknown'),
            'rest: ' + (rest ? `reason ${rest.reason || 'unknown'}, left ${Math.ceil(rest.left / 1000)} s, level ${rest.level === null ? 'unknown' : rest.level + ' of 6'}` :
                known ? record.step ? 'over, the next request is a trial' : 'none' : 'unknown'),
            'charged in the last hour, all tabs: ' + or(now, sum => `requests ${sum.requests} of ${HOUR.requests} (${part(sum.requests, HOUR.requests)}), bytes ${size(sum.bytes)} of ${size(HOUR.bytes)} (${part(sum.bytes, HOUR.bytes)})`),
            'grants of this page: ' + or(page, one => `${one.granted}, unused ${one.unused}`),
            'requests of this page: ' + or(page, one => `started ${one.started}, ok ${one.ready}, failed ${Object.values(one.faults).reduce((a, b) => a + b, 0)}, stopped by the page ${one.stopped}`),
            'received by this page: ' + or(page, one => `${size(one.bytes)}, size not known for ${one.unsized}`),
            'kept by this page: ' + or(page, one => `emoji ${one.stamps}, avatars ${one.photos}`),
            'failures of this page: ' + or(page, one => Object.keys(FAULTS).filter(name => one.faults[name]).map(name => `${name} ${one.faults[name]}`).join(', ') || 'none'),
            'last failure: ' + or(page, one => one.last ? `${one.last}, ${Math.round(one.ago / 1000)} s ago` : 'none'),
            'avatars setting: ' + or(page, one => one.icons)].join('\n');
    }
    async function showImageDetail() {
        if (!document.getElementById('image-detail').open) return;
        const turn = ++detailTurn, [record, page] = await Promise.all([readRecord(), readPage()]);
        if (turn !== detailTurn) return;
        const node = document.getElementById('image-detail-text'), text = wordsOf(record, page);
        if (node.textContent !== text) node.textContent = text;
    }
    async function copyImageDetail() {
        const node = document.getElementById('copy-status');
        node.textContent = '';
        try {
            const [record, page] = await Promise.all([readRecord(), readPage()]);
            await globalThis.navigator.clipboard.writeText(reportOf(record, page));
            node.textContent = message('imageDetailCopied', 'Copied');
        } catch { node.textContent = message('imageDetailNotCopied', 'Could not be copied'); }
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
        document.getElementById('image-detail').addEventListener('toggle', () => { document.getElementById('copy-status').textContent = ''; void showImageDetail(); });
        document.getElementById('copy-image-detail').addEventListener('click', copyImageDetail);
        // Another window may change the same settings while this one is open.
        try {
            globalThis.chrome.storage.onChanged.addListener((changes, area) => {
                if (area === 'local' && !pendingWrites && changes[core.STORAGE_KEY]) void load();
            });
        } catch { /* The values are then read when the popup opens. */ }
        setInterval(() => { void showImageStatus(); void showImageDetail(); if (!settingsLoaded && !pendingWrites) void load(); }, 2000);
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
