'use strict';
// A made-up page, extension port, page-script answer and database for the read authority. Nothing here is recorded from a real service.
const EXTENSION = 'abcdefghijklmnopabcdefghijklmnop';
globalThis.IDBKeyRange ??= { bound: (from, to) => ({ from, to }) };
const op = n => (0xa0000000 + n).toString(16).padStart(32, '5');
const turn = () => new Promise(resolve => setImmediate(resolve));
// Signatures are made on other threads, so a condition is awaited rather than a number of turns.
async function until(condition, what) {
    const end = Date.now() + 20000;
    while (!condition()) { if (Date.now() > end) throw Error('never happened: ' + what); await turn(); }
}

// Transactions run one after the other. An aborted or failed one leaves nothing behind.
function database() {
    const disk = { version: 0, rows: null }, line = [];
    let busy = false;
    const db = { failing: false, rows: () => disk.rows, indexedDB: { open(name, version) {
        const request = {};
        queueMicrotask(() => {
            if (db.failing) { request.onerror?.(); return; }
            const result = { version, close() {}, objectStoreNames: { contains: () => disk.rows !== null },
                createObjectStore() { disk.rows = new Map(); return { put: (value, key) => disk.rows.set(key, structuredClone(value)) }; },
                transaction: (_store, mode, options) => begin(mode, options) };
            request.result = result;
            if (disk.version < version) {
                request.transaction = { mode: 'versionchange', abort() {} };
                request.onupgradeneeded?.({ oldVersion: disk.version });
                disk.version = version;
            }
            request.onsuccess?.();
        });
        return request;
    } } };
    function begin(mode, options) {
        const asked = [], written = new Map(), tx = { durability: options?.durability, aborted: false, abort() { tx.aborted = true; },
            objectStore: () => ({ get(key) { const r = { key }; asked.push(r); return r; }, put(value, key) { written.set(key, structuredClone(value)); }, delete(key) { written.set(key, undefined); },
                getAll(range) { const r = { range }; asked.push(r); return r; } }) };
        line.push(() => {
            while (asked.length && !tx.aborted) {
                const r = asked.shift();
                const now = new Map([...disk.rows, ...written]);
                r.result = structuredClone(r.range ? [...now].filter(([key, value]) => value !== undefined && key >= r.range.from && key <= r.range.to).map(([, value]) => value) : now.get(r.key));
                r.onsuccess?.();
            }
            if (tx.aborted) { tx.onabort?.(); return; }
            if (db.broken?.(written)) { tx.onabort?.(); return; }
            for (const [key, value] of written) {
                const gone = typeof key === 'string' ? [key] : [...disk.rows.keys()].filter(k => k >= key.from && k <= key.to);
                if (value === undefined) for (const k of gone) disk.rows.delete(k); else disk.rows.set(key, value);
            }
            tx.oncomplete?.();
        });
        if (!busy) { busy = true; queueMicrotask(function next() { line.shift()(); if (line.length) queueMicrotask(next); else busy = false; }); }
        return tx;
    }
    return db;
}

function world() {
    const w = { now: 1000, timers: [], db: database(), scripts: 0, probes: 0, gone: new Set(), session: {}, sent: [], ports: [], installs: [] };
    let serial = 0, connect, hear;
    const clock = { performance: { now: () => w.now }, setTimeout: (f, ms) => { w.timers.push({ id: ++serial, at: w.now + ms, f }); return serial; },
        clearTimeout: id => { w.timers = w.timers.filter(t => t.id !== id); } };
    // Moves the clock and runs what is due, in order.
    w.go = async ms => {
        const end = w.now + ms;
        for (;;) {
            const due = w.timers.filter(t => t.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
            if (!due) break;
            w.timers = w.timers.filter(t => t !== due);
            w.now = Math.max(w.now, due.at); due.f(); await turn();
        }
        w.now = end; await turn();
    };
    w.answer = target => ({ status: 'OK', source: 'C1', targetId: target, mode: 'live', continuation: 'made-up-0', context: { client: { clientName: 1, clientVersion: '2.0' } } });
    w.target = 'video-one';
    const later = f => queueMicrotask(f);
    function end() {
        const heard = [], gone = [];
        return { heard, gone, onMessage: { addListener: f => heard.push(f) }, onDisconnect: { addListener: f => gone.push(f), removeListener: f => { const i = gone.indexOf(f); if (i >= 0) gone.splice(i, 1); } } };
    }
    w.sender = (tab = 1, extra = {}) => ({ id: EXTENSION, tab: { id: tab }, frameId: 0, documentId: String(tab).padStart(32, 'd'), url: 'https://www.youtube.com/watch?v=x', ...extra });
    // The pair of ends of one port, with the Worker told who is calling.
    w.port = (name, sender) => {
        const page = end(), worker = end(), pair = { closed: false, toPage: [], toWorker: [], rejected: false, drop: null };
        const cut = side => { if (pair.closed) return; pair.closed = true; for (const f of [...side.gone]) later(f); };
        const post = (log, side, m) => { const copy = structuredClone(m); if (pair.closed) throw Error('closed'); if (pair.drop?.(copy)) return; log.push(copy); later(() => { if (!pair.closed) for (const f of [...side.heard]) f(copy); }); };
        page.postMessage = m => { w.sent.push(m); post(pair.toWorker, worker, m); };
        page.disconnect = () => cut(worker);
        Object.assign(worker, { name, sender, postMessage: m => post(pair.toPage, page, m), disconnect() { pair.rejected = true; cut(page); } });
        pair.page = page; pair.lose = () => { if (pair.closed) return; pair.closed = true; for (const f of [...page.gone, ...worker.gone]) f(); };
        w.ports.push(pair);
        connect(worker);
        return pair;
    };
    // A Worker start. The database stays; the memory and the time of the former one are gone.
    w.start = () => {
        const { installPersistentDataWorker } = require('../../src/read-authority-worker.js');
        const area = { get: async key => structuredClone({ [key]: w.session[key] }), set: async change => { Object.assign(w.session, structuredClone(change)); } };
        const api = { runtime: { id: EXTENSION, onConnect: { addListener: f => { connect = f; } }, onMessage: { addListener: f => { hear = f; } } }, storage: { session: area },
            scripting: { async executeScript(request) {
                // The Worker asks whether a Document exists, in the words of Chrome and Edge when it does not. Everything else is the page script.
                const { tabId, documentIds: [documentId] } = request.target;
                if (request.world !== 'MAIN') {
                    w.probes++;
                    const words = w.words?.(tabId, documentId) ?? (w.gone.has(documentId) ? 'No document with id ' + documentId + ' in tab with id ' + tabId + '.' : null);
                    if (words) throw Error(words);
                    return [{ frameId: 0, documentId, result: true }];
                }
                w.scripts++; w.args = request.args; return [{ frameId: 0, documentId: documentId, result: w.answer(w.target) }];
            } } };
        return installPersistentDataWorker(api, { indexedDB: w.db.indexedDB, workerGlobal: { ...clock, crypto: globalThis.crypto } });
    };
    w.start();

    // The page: the native getters the extension reads, on objects that hold only these states.
    w.page = tab => {
        const state = { url: 'https://www.youtube.com/watch?v=' + w.target, hidden: false, ad: false, readyState: 4, ended: false, seeking: false, paused: false, position: 10, rate: 1 };
        const getters = (type, keys) => { for (const [key, get] of Object.entries(keys)) Object.defineProperty(type.prototype, key, { get, configurable: true }); };
        class Node { contains(node) { for (let n = node; n; n = n.up) if (n === this) return true; return false; } }
        class Element extends Node { querySelectorAll(selector) { return new NodeList(selector.startsWith('video') ? [video] : [player]); } closest() { return null; } }
        class Document extends Node { querySelectorAll() { return new NodeList([watch]); } }
        class HTMLCollection { constructor(list) { this.list = list; } item(i) { return this.list[i]; } }
        Element.prototype.getElementsByTagNameNS = function (_, name) { return new HTMLCollection(name === 'ytd-live-chat-frame' ? this.querySelectorAll(name).list : []); };
        Element.prototype.getElementsByClassName = function (name) { return new HTMLCollection(name === 'html5-video-player' ? this.querySelectorAll('#movie_player, .html5-video-player').list : this.querySelectorAll('.' + name).list); };
        Document.prototype.getElementsByTagNameNS = function (_, name) { return new HTMLCollection(this.querySelectorAll(name).list); };
        class NodeList { constructor(list) { this.list = list; } item(i) { return this.list[i]; } }
        class DOMTokenList { contains(name) { return state.ad && name === 'ad-showing'; } }
        class HTMLIFrameElement extends Element {}
        class HTMLMediaElement extends Element {}
        getters(Node, { ownerDocument: () => document, isConnected: () => true });
        getters(NodeList, { length() { return this.list.length; } });
        getters(HTMLCollection, { length() { return this.list.length; } });
        getters(Element, { classList: () => new DOMTokenList() });
        getters(HTMLIFrameElement, { contentDocument: () => null });
        getters(Document, { URL: () => state.url, hidden: () => state.hidden, visibilityState: () => state.hidden ? 'hidden' : 'visible' });
        getters(HTMLMediaElement, { readyState: () => state.readyState, ended: () => state.ended, seeking: () => state.seeking, paused: () => state.paused,
            currentTime: () => state.position, playbackRate: () => state.rate, duration: () => 100 });
        const document = new Document(), watch = Object.assign(new Element(), { up: document }), player = Object.assign(new Element(), { up: watch }), video = Object.assign(new HTMLMediaElement(), { up: player });
        const realm = { ...clock, document, AbortController, Node, Element, Document, NodeList, HTMLCollection, DOMTokenList, HTMLIFrameElement, HTMLMediaElement };
        let pair;
        // A page the browser took into its memory: its ports are closed before anything is delivered, and it is no longer frame 0.
        const api = { runtime: { connect: ({ name }) => (pair = w.port(name, w.sender(tab))).page,
            sendMessage: async message => { w.sent.push(message); hear(structuredClone(message), w.sender(tab, { frameId: 4, documentLifecycle: 'cached' })); } } };
        return { state, realm, document, api, get pair() { return pair; } };
    };
    return w;
}

// One answer of the live chat, with made-up comments.
const chat = (next, texts = [], timeoutMs = 1000) => ({ continuationContents: { liveChatContinuation: {
    continuations: [{ timedContinuationData: { timeoutMs, continuation: next } }],
    actions: texts.map((text, i) => ({ addChatItemAction: { item: { liveChatTextMessageRenderer: { id: next + '-' + i, message: { runs: [{ text }] },
        authorName: { simpleText: 'someone' }, timestampUsec: String(1e15 + i) } } } })) } } });

module.exports = { EXTENSION, op, turn, until, world, chat };

// One page that went through the real admission: connected, one page script run, candidate accepted.
async function visit(w, tab, n, { live = true, page = w.page(tab) } = {}) {
    const A = require('../../src/read-authority.js');
    const v = { page, generation: op(n) };
    v.channel = await A.connectDataChannel(page.api, page.document);
    v.pair = page.pair;
    const ask = () => v.channel.request(op(n), { targetId: w.target }, op(n));
    v.data = await ask();
    // All tabs together may run the page script every 100 ms; the page side asks again after that.
    if (v.data.kind === 'WAIT_DATA_BUDGET') { await w.go(100); v.data = await ask(); }
    if (v.data.kind !== 'VALID_DATA') return v;
    v.scope = { channel: () => v.channel, current: () => true, liveNavigationChanged: () => page.state.url.split('v=')[1] !== w.target };
    // An archive is also held to the video it was checked for.
    if (v.data.result.mode === 'replay') Object.assign(v.scope, { validTiming: () => true, navigated: () => false, identity: A.observe(page.realm, v.channel.route, undefined, true).value });
    v.candidate = A.admit({ realm: page.realm, route: v.channel.route, result: v.data.result, operationId: op(n), replayScope: v.scope });
    v.ledger = v.channel.bound(op(n));
    if (!live) return v;
    // A stand-in for the owner, for tests that send the accounting messages themselves.
    const owner = {}, life = { owner, document: page.document, phase: 'CREATED', terminalizing: false, bootstrapPending: true }, port = { readLifetime: () => life };
    A.mint(v.candidate); A.bindOwner(v.candidate, owner);
    v.enrolled = await A.prepareTransport(v.channel, v.candidate, port, () => true);
    life.phase = 'READY'; life.bootstrapPending = false;
    v.confirmed = A.confirmAdmission(v.channel, v.candidate, port);
    let request = 1e6;
    // Any accounting message, also one the page side would never send.
    v.say = async message => {
        const requestId = ++request, answers = () => v.pair.toPage.find(m => m.kind === 'D_ACCOUNT_RESULT' && m.requestId === requestId);
        v.pair.page.postMessage({ kind: 'D_ACCOUNT', requestId, generation: op(n), ...v.own, ...message });
        await until(answers, 'an answer to ' + message.action);
        return answers().status;
    };
    v.own = { epoch: 1, binding: v.pair.toPage.find(m => m.kind === 'D_R6_ENROLL_ACK')?.binding };
    v.read = i => op(n) + ':READ:' + i;
    return v;
}

module.exports.visit = visit;
