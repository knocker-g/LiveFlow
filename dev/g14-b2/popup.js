'use strict';
// Extension-origin UI; no Content messaging, Product query or write operation.
function summarize(store) {
    const allowed = ['ROUTE_ACCEPTED', 'NATIVE_READY', 'NATIVE_WAIT', 'NATIVE_UNKNOWN', 'NATIVE_DENIED',
        'SCOPE_CONNECTED', 'SCOPE_DENIED', 'OWNER_RETURNED', 'OWNER_DENIED', 'BOOTSTRAP_ACCEPTED',
        'BOOTSTRAP_NOT_ACCEPTED', 'READ_TRANSPORT_ENTERED', 'RESPONSE_ACCEPTED', 'BATCH_ENTERED',
        'BATCH_RETURNED', 'LAUNCH_COMMITTED', 'TRUNCATED'];
    const lines = ['OBSERVER_AFFECTED', 'MISSING=NOT_OBSERVED', 'COMMIT_NOT_VISIBLE_ANIMATION'];
    if (!store || store.version !== 1 || !Array.isArray(store.cases) || store.cases.length > 2 || !store.cases.length)
        return 'HISTORY_UNOBSERVABLE';
    for (let i = 0; i < store.cases.length; i++) {
        const c = store.cases[i];
        if (!Array.isArray(c.events) || c.events.length > 64) return 'HISTORY_UNOBSERVABLE';
        lines.push(i === 0 ? 'CASE_A' : 'CASE_B');
        // Binding intentionally neither read nor rendered.
        for (const code of allowed) if (c.events.some(e => e && e.code === code)) lines.push(code);
        if (c.incomplete === true) lines.push('INCOMPLETE');
        if (c.truncated === true) lines.push('TRUNCATED');
    }
    const text = lines.join('\n');
    return new TextEncoder().encode(text).length <= 2048 ? text : 'TRUNCATED';
}
if (typeof module !== 'undefined' && module.exports) module.exports = { summarize };
else document.getElementById('read').addEventListener('click', async () => {
    let text = 'HISTORY_UNOBSERVABLE';
    try { text = summarize((await chrome.storage.session.get('LF_B2_SESSION_V1')).LF_B2_SESSION_V1); }
    catch (_) { /* No error data or live-runtime fallback. */ }
    document.getElementById('result').textContent = text;
});
