'use strict';

// Offline fixture predicate only. Never supplies a delay or authorizes a request.
function isolatedReload(body, consumed) {
    const chat = body?.continuationContents?.liveChatContinuation;
    const entries = chat?.continuations;
    if (!Array.isArray(chat?.actions) || !Array.isArray(entries) || entries.length !== 1) return false;
    const entry = entries[0];
    if (!entry || Object.keys(entry).length !== 1 || !Object.hasOwn(entry, 'reloadContinuationData')) return false;
    const data = entry.reloadContinuationData;
    return !!data && !Array.isArray(data) && Object.keys(data).length === 1 &&
        Object.hasOwn(data, 'continuation') && typeof data.continuation === 'string' &&
        data.continuation.trim().length > 0 && !consumed.has(data.continuation);
}

module.exports = {isolatedReload};
