'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const root = path.resolve(__dirname, '../..');
const core = require('../../src/chat-read-core.js');
const overlayCore = require('../../src/overlay-core.js');
const { createBodyGuard, approveImageURL, FIXTURE_POLICY } = require('./guards.cjs');
const sources = {};
function source(file) { return sources[file] ||= fs.readFileSync(path.join(root, file), 'utf8'); }
function between(file, start, end) {
    const s = source(file), i = s.indexOf(start), j = s.indexOf(end, i);
    if (i < 0 || j < 0 || s.indexOf(start, i + start.length) !== -1) throw Error('SOURCE_SEAM_DRIFT');
    return s.slice(i, j);
}
const live = between('src/acquisition-owner.js', '            const body = core.buildLiveChatReadRequest(context, current.value);', '\n            if (!currentFlight(ticket)) return;');
const replay = between('src/acquisition-owner.js', '                const body = core.buildLiveChatReadRequest(context, claimed.opaqueToken);', '\n                if (!currentFlight(ticket, type)) return;');
const renderer = between('src/youtube-chat.js', '        function createDanmakuNode(normalized, settingsSnapshot = state.runtimeSettings) {', '\n        function applySpecialFit(');
function replaceOnce(s, from, to) {
    if (s.split(from).length !== 2) throw Error('SOURCE_PATCH_DRIFT');
    return s.replace(from, to);
}
function bodyBuilder(isLive) {
    let code = isLive ? live : replay;
    if (isLive) code = replaceOnce(code, 'const encoded = JSON.stringify(body);',
        "const checked = guard({ kind, context: body.context, continuation: body.continuation, policy }); if (!checked.ok) { reject(checked.reason); return null; } const encoded = checked.encodedBody;");
    else code = replaceOnce(code, 'body: JSON.stringify(body),',
        'body: guardedBody(body),');
    return new Function('env', `const {core, context, current, claimed, offset, timers, ticket, terminal, diagnostic, requestSignal, guard, policy, kind, reject, guardedBody}=env; let timeout=null; ${code}\nreturn request;`);
}
const builders = { LIVE: bodyBuilder(true), REPLAY: bodyBuilder(false) };
let fixtureId = 0;
function readAdapter({ bypassBodySize = false, serialize } = {}) {
    const guard = createBodyGuard({ bypassBodySize, serialize });
    const counters = { id: ++fixtureId, fetches: 0, rejectedBodies: 0, spent: 0, refunds: 0, denied: 0, staleCommits: 0,
        timeoutRegistrations: 0, requests: [], scheduleDelayMs: null };
    const consumed = new Set(); let flight = null, retired = false, nextTicket = 0;
    function reject(reason) { counters.rejectedBodies++; counters.lastReason = reason; }
    async function dispatch({ kind = 'LIVE', context, continuation, playerOffsetMs, policy = FIXTURE_POLICY,
        beforeEncode, beforeFetch, transportResult } = {}) {
        if (retired || flight || consumed.has(continuation)) { counters.denied++; return 'DENY'; }
        // Explicit DEV model of Owner:470-474 / :979-984, NOT actual Owner admission.
        consumed.add(continuation); counters.spent++;
        const ticket = { id: ++nextTicket, valid: true, controller: { signal: { aborted: false } } }; flight = ticket;
        const terminal = () => { retired = true; ticket.valid = false; };
        let reentrant;
        try {
            if (beforeEncode) reentrant = beforeEncode();
            const guardedBody = body => {
                const checked = guard.validateAndEncodeChatRequest({ kind, context: body.context,
                    continuation: body.continuation, playerOffsetMs: body.currentPlayerState?.playerOffsetMs, policy });
                if (!checked.ok) { reject(checked.reason); throw Error('BODY_DENIED'); }
                return checked.encodedBody;
            };
            const request = builders[kind === 'LIVE' ? 'LIVE' : 'REPLAY']({ core, context, current: { value: continuation },
                claimed: { opaqueToken: continuation }, offset: kind === 'REANCHOR' ? playerOffsetMs : null,
                timers: { setTimeout: () => { counters.timeoutRegistrations++; return 1; } }, ticket, terminal,
                diagnostic: null, requestSignal: (_t, signal) => signal, guard: guard.validateAndEncodeChatRequest,
                policy, kind, reject, guardedBody });
            if (!request) { terminal(); return 'DENY'; }
            if (beforeFetch) beforeFetch();
            // Source:532-542 final currentFlight represented by a private inert model.
            if (retired || flight !== ticket || !ticket.valid || ticket.controller.signal.aborted) return 'DENY';
            counters.fetches++;
            counters.requests.push({ endpoint: kind === 'LIVE' ? '/youtubei/v1/live_chat/get_live_chat?prettyPrint=false' : '/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false', ...request });
            await (transportResult || Promise.resolve());
            if (retired || flight !== ticket || !ticket.valid) return 'STALE';
            counters.scheduleDelayMs = kind === 'REANCHOR' ? 0 : core.getReadDelayMs(0);
            return 'ACCEPTED';
        } catch (e) { terminal(); return e.message === 'BODY_DENIED' ? 'DENY' : 'ERROR'; }
        finally { if (flight === ticket) flight = null; if (reentrant) await reentrant; }
    }
    return { counters, guard, dispatch, retire() { retired = true; if (flight) flight.valid = false; },
        status() { return { retired, flight: !!flight, consumed: consumed.size }; } };
}
function domAdapter({ bypassAssignment = false, original = false } = {}) {
    const counters = { id: ++fixtureId, assignments: [], denied: [], categories: { avatar: 0, sticker: 0, emoji: 0 } };
    class Node {
        constructor(tag, text = '') { this.tag = tag; this.textContent = text; this.childNodes = []; this.style = {}; this.dataset = {}; this.classList = { add() {} }; }
        append(...nodes) { this.childNodes.push(...nodes); }
        appendChild(n) { this.childNodes.push(n); return n; }
        set src(url) { counters.assignments.push({ category: this.category, url, phase: counters.phase }); counters.categories[this.category]++; }
        set className(v) { this.class = v; this.category = v.includes('avatar') ? 'avatar' : v.includes('sticker') ? 'sticker' : 'emoji'; }
    }
    let code = renderer;
    if (!original) for (const [sink, raw, category] of [['avatar', 'normalized.authorPhoto', 'avatar'], ['sticker', 'normalized.sticker.url', 'sticker'], ['image', 'run.url', 'emoji']])
        code = replaceOnce(code, `${sink}.src = ${raw};`, category === 'emoji' ? `if (!assignImage(${sink}, ${raw}, '${category}')) { if (run.alt) content.appendChild(document.createTextNode(run.alt)); continue; }` : `assignImage(${sink}, ${raw}, '${category}');`);
    const env = { state: { runtimeSettings: {} }, own: x => x, overlayCore,
        document: { createElement: tag => new Node(tag), createTextNode: text => new Node('#text', text) },
        phase5Tuning: { fontSize: 24, lineHeight: 1.2 },
        assignImage(node, raw, category) {
            const url = bypassAssignment ? raw : approveImageURL(raw);
            if (url === null) { counters.denied.push({ category, phase: counters.phase }); return false; }
            node.src = url; return true;
        } };
    const render = vm.runInNewContext(`(${code})`, env, { timeout: 1000 });
    return { counters, render(normalized, phase = 'display') { counters.phase = phase; return render(normalized, {}); } };
}
function textOf(n) { return (n.textContent || '') + n.childNodes.map(textOf).join(''); }
function manifest() {
    const files = ['src/acquisition-owner.js', 'src/production-content.js', 'src/chat-read-core.js', 'src/bootstrap-contract.js', 'src/overlay-core.js', 'src/youtube-chat.js'];
    return { files: files.map(file => ({ file, sha256: crypto.createHash('sha256').update(source(file)).digest('hex') })),
        fragments: Object.entries({ live, replay, renderer }).map(([name, text]) => ({ name, sha256: crypto.createHash('sha256').update(text).digest('hex'), text })),
        sourceEquivalence: 'PARTIAL: exact body and renderer fragments/pure helpers; Owner, transport, DOM, geometry and policy are DEV adapters' };
}
module.exports = { readAdapter, domAdapter, textOf, manifest, core, overlayCore };
