'use strict';
// PROPOSED DEV ONLY. These policy values confer no Product authority.
const { FIELDS, utf8Bytes } = require('../../src/bootstrap-contract.js');
const core = require('../../src/chat-read-core.js');
const FIXTURE_POLICY = Object.freeze({ label: 'SYNTHETIC_NOT_PRODUCT', ordinary: 256,
    visitorData: 512, continuation: 1024, body: 2048 });
const IMAGE_POLICY = Object.freeze({ label: 'SYNTHETIC_NOT_YOUTUBE',
    origins: Object.freeze(['https://images.fixture.invalid']) });
function record(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('SCHEMA');
    return v;
}
function values(v, allowed) {
    record(v); const out = {};
    for (const key of Reflect.ownKeys(v)) {
        const d = Object.getOwnPropertyDescriptor(v, key);
        if (typeof key !== 'string' || !allowed.includes(key) || !d || !Object.hasOwn(d, 'value')) throw Error('SCHEMA');
        out[key] = d.value;
    }
    return out;
}
function createBodyGuard({ serialize = JSON.stringify, bypassBodySize = false } = {}) {
    const stats = { serializations: 0 };
    function validateAndEncodeChatRequest({ kind, context, continuation, playerOffsetMs, policy }) {
        try {
            if (!['LIVE', 'REPLAY', 'REANCHOR'].includes(kind) || !policy || policy.label !== 'SYNTHETIC_NOT_PRODUCT') throw Error('POLICY');
            for (const key of ['ordinary', 'visitorData', 'continuation', 'body'])
                if (!Number.isSafeInteger(policy[key]) || policy[key] < 1) throw Error('POLICY');
            const ctx = values(context, ['client']);
            const client = values(ctx.client, FIELDS);
            if (!Object.keys(client).length) throw Error('CONTEXT');
            for (const [key, value] of Object.entries(client)) {
                if (typeof value === 'string') {
                    const n = utf8Bytes(value);
                    if (!value.length || n === null || n > policy[key === 'visitorData' ? 'visitorData' : 'ordinary'] ||
                        ['utcOffsetMinutes', 'screenDensityFloat', 'screenHeightPoints', 'screenPixelDensity', 'screenWidthPoints'].includes(key)) throw Error('SCALAR');
                } else {
                    const integer = ['clientName', 'utcOffsetMinutes', 'screenHeightPoints', 'screenWidthPoints'].includes(key);
                    const density = ['screenDensityFloat', 'screenPixelDensity'].includes(key);
                    if (typeof value !== 'number' || !(integer ? Number.isSafeInteger(value) : density && Number.isFinite(value)) ||
                        (!['clientName', 'utcOffsetMinutes'].includes(key) && value < 0)) throw Error('SCALAR');
                }
            }
            const tokenBytes = utf8Bytes(continuation);
            if (tokenBytes === null || !continuation.length || tokenBytes > policy.continuation) throw Error('CONTINUATION');
            if (playerOffsetMs !== undefined && kind !== 'REANCHOR') throw Error('OFFSET');
            if (kind === 'REANCHOR' && (!Number.isSafeInteger(playerOffsetMs) || playerOffsetMs < 0)) throw Error('OFFSET');
            const body = core.buildLiveChatReadRequest({ client }, continuation);
            if (kind === 'REANCHOR') body.currentPlayerState = { playerOffsetMs };
            let encodedBody;
            stats.serializations++;
            try { encodedBody = serialize(body); } catch { throw Error('SERIALIZATION'); }
            const n = utf8Bytes(encodedBody);
            if (n === null || (!bypassBodySize && n > policy.body)) throw Error('BODY_SIZE');
            return Object.freeze({ ok: true, encodedBody, utf8Bytes: n });
        } catch (e) { return Object.freeze({ ok: false, reason: e.message }); }
    }
    return { validateAndEncodeChatRequest, stats };
}
function approveImageURL(rawURL, reviewedPolicy = IMAGE_POLICY) {
    if (typeof rawURL !== 'string' || !rawURL || !reviewedPolicy || reviewedPolicy.label !== 'SYNTHETIC_NOT_YOUTUBE') return null;
    try {
        const url = new URL(rawURL);
        if (url.protocol !== 'https:' || url.username || url.password || !reviewedPolicy.origins.includes(url.origin)) return null;
        return url.href;
    } catch { return null; }
}
module.exports = { createBodyGuard, approveImageURL, FIXTURE_POLICY, IMAGE_POLICY };
