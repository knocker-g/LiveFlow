'use strict';
const { CODES } = require('./dev-b2-witness.js');
const journals = require('./dev-d1-journal.js');
const KEY = 'LF_B2_SESSION_V1';
const UUID = /^(?:[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}|[\da-f]{32})$/i;
function shape(value, keys) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const own = Reflect.ownKeys(value);
    return own.length === keys.length && own.every(k => keys.includes(k) &&
        Object.hasOwn(Object.getOwnPropertyDescriptor(value, k), 'value'));
}
function route(value) {
    return shape(value, ['tabId', 'frameId', 'documentId']) && Number.isSafeInteger(value.tabId) &&
        value.tabId >= 0 && value.frameId === 0 && typeof value.documentId === 'string' &&
        UUID.test(value.documentId) && !/^0{32}$/.test(value.documentId);
}
const same = (a, b) => a.tabId === b.tabId && a.frameId === b.frameId && a.documentId === b.documentId;
const size = value => new TextEncoder().encode(JSON.stringify(value)).length;
function validCase(c) {
    return shape(c, ['binding', 'current', 'last', 'events', 'incomplete', 'truncated']) && route(c.binding) &&
        typeof c.current === 'boolean' && Number.isInteger(c.last) && c.last >= 0 && c.last <= 64 &&
        typeof c.incomplete === 'boolean' && typeof c.truncated === 'boolean' && Array.isArray(c.events) &&
        c.events.length <= 64 && c.events.every(e => shape(e, ['seq', 'code']) && Number.isInteger(e.seq) &&
            e.seq > 0 && e.seq <= 64 && CODES.includes(e.code)) &&
        c.events.every((e, i) => !i || e.seq > c.events[i - 1].seq) &&
        (c.events.length ? c.events[c.events.length - 1].seq === c.last : c.last === 0) && size(c) <= 4096;
}
function validStore(value) {
    return shape(value, ['version', 'cases']) && value.version === 1 && Array.isArray(value.cases) &&
        value.cases.length <= 2 && value.cases.every(validCase) &&
        !value.cases.some((c, i) => value.cases.slice(0, i).some(p => same(p.binding, c.binding)));
}
function createReceiver(api, journal = journals.internal()) {
    let disabled = false, trustFailed = false, queued = 0, tail = Promise.resolve();
    // Do not process even a read until explicit trusted-only access ACK.
    const trust = Promise.resolve().then(() => api.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }))
        .catch(() => { disabled = true; trustFailed = true; });
    journal.setReader(async () => {
        await trust;
        if (trustFailed) throw Error("TRUST_FAILED");
        const saved = (await api.storage.session.get(KEY))[KEY];
        if (saved !== undefined && !validStore(saved)) throw Error("STORE_INVALID");
        return saved;
    });
    function enqueue(work, receipt = null) {
        if (queued >= 32) { journal.note(receipt, 'QUEUE_REFUSED'); return Promise.resolve({ status: 'UNOBSERVABLE' }); }
        queued++;
        const next = tail.then(async () => {
            await trust;
            if (disabled) { journal.note(receipt, trustFailed ? 'TRUST_FAILED' : 'RECEIVER_UNAVAILABLE'); return { status: 'UNOBSERVABLE' }; }
            try { return await work(); }
            catch (_) { disabled = true; journal.note(receipt, 'LOAD_OR_STORE_FAILED'); return { status: 'UNOBSERVABLE' }; }
        });
        tail = next.then(() => { queued--; }, () => { queued--; disabled = true; });
        return next;
    }
    async function load() {
        const saved = (await api.storage.session.get(KEY))[KEY];
        if (saved === undefined) return { version: 1, cases: [] };
        if (!validStore(saved)) throw Error('DIAGNOSTIC_HISTORY_INVALID');
        return saved;
    }
    async function persist(store, receipt = null) {
        if (!validStore(store)) throw Error('DIAGNOSTIC_LIMIT');
        journal.writeStarted(receipt);
        try { await api.storage.session.set({ [KEY]: store }); }
        catch (error) { journal.writeFailed(receipt); throw error; }
        journal.committed(receipt);
    }
    // Called only at the virtual Product Worker's ORIGINAL validated ROUTE site.
    // No acquisition API or Product callback is retained by this receiver.
    function register(original, receipt = null) {
        let binding;
        try { if (!route(original)) return Promise.resolve({ status: 'NOT_ATTRIBUTABLE' }); binding = { ...original }; }
        catch (_) { return Promise.resolve({ status: 'NOT_ATTRIBUTABLE' }); }
        return enqueue(async () => {
            const store = await load();
            if (store.cases.some(c => same(c.binding, binding))) { journal.note(receipt, 'DUPLICATE_BINDING'); return { status: 'DUPLICATE_ROUTE' }; }
            if (store.cases.length === 2) { journal.note(receipt, 'QUEUE_REFUSED'); return { status: 'TRUNCATED' }; }
            for (const c of store.cases) if (c.binding.tabId === binding.tabId) c.current = false;
            store.cases.push({ binding, current: true, last: 0, events: [], incomplete: false, truncated: false });
            await persist(store, receipt);
            return { status: 'PERSISTED' };
        }, receipt);
    }
    function receive(message, sender) {
        let binding, event;
        try {
            if (!shape(message, ['dev', 'seq', 'code']) || message.dev !== 'LF_B2_EVENT_V1' ||
                !Number.isInteger(message.seq) || message.seq < 1 || message.seq > 64 || !CODES.includes(message.code))
                return Promise.resolve({ status: 'REJECTED' });
            // Browser metadata only. Never read sender.url, payload identity or slot.
            if (sender?.id !== api.runtime.id || sender?.documentLifecycle !== 'active')
                return Promise.resolve({ status: 'NOT_ATTRIBUTABLE' });
            binding = { tabId: sender.tab?.id, frameId: sender.frameId, documentId: sender.documentId };
            if (!route(binding)) return Promise.resolve({ status: 'NOT_ATTRIBUTABLE' });
            event = { seq: message.seq, code: message.code };
        } catch (_) { return Promise.resolve({ status: 'REJECTED' }); }
        return enqueue(async () => {
            const store = await load(), c = store.cases.find(c => c.current && same(c.binding, binding));
            if (!c) return { status: 'NOT_ATTRIBUTABLE' };
            if (event.seq <= c.last) return { status: 'DUPLICATE' };
            if (c.events.length >= 64) return { status: 'TRUNCATED' };
            c.incomplete ||= event.seq !== c.last + 1;
            c.last = event.seq; c.events.push(event);
            c.truncated ||= event.code === 'TRUNCATED' || event.seq === 64;
            await persist(store);
            return { status: 'PERSISTED' }; // Send completion alone is never this ACK.
        });
    }
    return Object.freeze({ register, receive });
}
let receiver;
function install(api) {
    try {
        if (receiver) return;
        const local = createReceiver(api);
        api.runtime.onMessage.addListener((message, sender, respond) => {
            // No popup commands, external listener, or privileged action dispatcher.
            try {
                if (!shape(message, ['dev', 'seq', 'code']) || message.dev !== 'LF_B2_EVENT_V1') return false;
                void local.receive(message, sender).then(result => { try { respond(result); } catch (_) {} });
                return true;
            } catch (_) { return false; }
        });
        receiver = local;
        journals.installConsole(globalThis);
    } catch (_) { /* Product installation and original Port remain independent. */ }
}
function register(original, receipt = null) { try {
    if (!receiver) journals.internal().note(receipt, "RECEIVER_UNAVAILABLE");
    else void receiver.register(original, receipt);
} catch (_) { journals.internal().note(receipt, "RECEIVER_UNAVAILABLE"); } }
module.exports = Object.freeze({ KEY, createReceiver, validStore, install, register });
