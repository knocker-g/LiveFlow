
'use strict';

function createManagementUI({realm, api, write, validRoute}) {
    const {document, LiveFlowOverlayCore: core, LiveFlowSettingsCore: settings} = realm;
    const storage = api.storage;
    let mounted = null, styleNode = null, owner = null;
    let enabled = true, readState = 'idle', disposed = false, scheduled = false, loaded = false;
    let snapshot = settings.createSettingsSnapshot(), observedSettings = false;
    /* CONSTANTS */
    const getUiMessage = key => core.getLocalizedMessage(api.i18n, key, UI_FALLBACK_MESSAGES[key]);
    function isCurrent(candidate) {
        return !disposed && owner === candidate && candidate.current();
    }
    function onSettingsChange(changes, area) {
        if (disposed || area !== 'local' || !changes?.[settings.STORAGE_KEY]) return;
        observedSettings = true;
        snapshot = settings.createSettingsSnapshot(changes[settings.STORAGE_KEY].newValue);
        if (owner && isCurrent(owner)) owner.onSettings(snapshot);
    }
    storage?.onChanged?.addListener(onSettingsChange);
    const ready = settings.getStoredSettings(storage?.local).then(value => {
        if (disposed) return;
        if (!observedSettings) snapshot = settings.createSettingsSnapshot(value);
        enabled = snapshot.displayEnabled === true;
        loaded = true;
        paint();
    });
    function onClick(event) {
        if (disposed || !loaded || !mounted?.bar.isConnected ||
            mounted.toggle !== event.currentTarget) return;
        const current = placement();
        if (!current || mounted.bar.parentNode !== current.parent || mounted.bar.nextSibling !== current.before) return;
        enabled = core.reduceDisplayState({userEnabled:enabled},
            {type:'set-user-enabled', value:!enabled}).userEnabled;
        paint();
        if (owner && isCurrent(owner)) owner.onDisplay(enabled);
        void settings.updateSettings(storage?.local, snapshot, {displayEnabled:enabled});
    }
    /* STYLE */
    function createBar() {
        /* MARKUP */
        return {bar,toggle,label};
    }
    function paint() {
        if (!mounted) return;
        const {bar,toggle,label} = mounted;
        const view = core.getManagementBarViewModel({userEnabled:enabled,readState,
            enabledLabel:getUiMessage('liveFlowOn'),disabledLabel:getUiMessage('liveFlowOff')});
        for (const key of ['enabled','readState','statusShape']) {
            const value = String(view[key]);
            if (bar.dataset[key] !== value) bar.dataset[key] = value;
        }
        if (label.data !== view.toggleLabel) label.data = view.toggleLabel;
        if (toggle.getAttribute('aria-pressed') !== String(view.togglePressed))
            toggle.setAttribute('aria-pressed', String(view.togglePressed));
        if (toggle.disabled === loaded) toggle.disabled = !loaded;
    }
    function remove(node) {
        const parent = node?.parentNode;
        if (parent && node.ownerDocument === document)
            write(parent, node, false, () => parent.removeChild(node));
    }
    function invalidate() {
        owner = null;
        readState = 'idle';
        paint();
    }
    function placement() {
        const valid = node => node?.isConnected === true && node.ownerDocument === document;
        if (!validRoute()) return null;
        const watches = document.querySelectorAll('ytd-watch-flexy');
        const watch = watches.length === 1 ? watches[0] : null;
        if (!valid(watch)) return null;
        const anchors = watch.querySelectorAll('#below');
        const before = anchors.length === 1 ? anchors[0] : null;
        const parent = before?.parentElement;
        if (!valid(before) || !valid(parent) || !watch.contains(before) || !watch.contains(parent)) return null;
        return {parent,before};
    }
    function render() {
        if (owner && !isCurrent(owner)) invalidate();
        const next = placement(), existing = document.getElementById(MANAGEMENT_BAR_ID);
        if (!next || existing && existing !== mounted?.bar) {
            remove(mounted?.bar);
            return;
        }
        mounted ??= createBar();
        const {bar} = mounted;
        if (bar.parentNode !== next.parent || bar.nextSibling !== next.before) {
            remove(bar);
            ensureManagementStyle();
            write(next.parent, bar, true, () => next.parent.insertBefore(bar, next.before));
        }
        paint();
    }
    return Object.freeze({
        enabled: () => enabled,
        ready: () => ready,
        schedule() {
            if (disposed || scheduled) return;
            scheduled = true;
            realm.queueMicrotask(() => {
                scheduled = false;
                if (!disposed) render();
            });
        },
        bind(candidate) {
            if (disposed || !candidate.current()) return null;
            invalidate();
            owner = candidate;
            candidate.onSettings(snapshot);
            return Object.freeze({
                setEnabled(value) { if (isCurrent(candidate)) { enabled = value === true; paint(); } },
                setIndicator(value) { if (isCurrent(candidate)) { readState = value; paint(); } },
                detach() { if (owner === candidate) invalidate(); }
            });
        },
        invalidate,
        dispose() {
            if (disposed) return;
            disposed = true;
            storage?.onChanged?.removeListener(onSettingsChange);
            invalidate();
            remove(mounted?.bar);
            remove(styleNode);
            mounted = styleNode = null;
        }
    });
}

module.exports = {createManagementUI};
