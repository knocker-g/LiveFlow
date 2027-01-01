'use strict';
// A made-up video that is over, with the real owner, accounting and Worker. The service behind it is played by a list of comments.
const assert = require('node:assert/strict');
const { op, until, turn, world, visit } = require('./authority-world.js');
const A = require('../../src/read-authority.js');
const { createSuccessorOwner } = require('../../src/acquisition-owner.js');
const { createAccounting, READ_REQUEST_POLICY } = require('../../src/read-accounting.js');
const responsePolicy = require('../../src/response-policy.js');
const core = require('../../src/chat-read-core.js'), control = require('../../src/replay-control-plane-core.js');

const comment = (id, kind = 'liveChatTextMessageRenderer') => ({ addChatItemAction: { item: { [kind]: { id, message: { runs: [{ text: id }] },
    authorName: { simpleText: 'someone' }, timestampUsec: String(1e15) } } } });
// One entry of an answer. at: the time in the video, in ms, or anything else that a broken answer may hold.
const row = (at, action) => ({ replayChatItemAction: { ...(at === undefined ? {} : { videoOffsetTimeMsec: typeof at === 'number' ? String(at) : at }), actions: Array.isArray(action) ? action : [action] } });
let serial = 0;
const answer = (rows, wait = 20000) => { const n = ++serial; return { continuationContents: { liveChatContinuation: { actions: rows, continuations: [
    { liveChatReplayContinuationData: { continuation: 'next-' + n, timeUntilLastMessageMsec: wait } }, { playerSeekContinuationData: { continuation: 'seek-' + n } }] } } }; };

// exact: a read is asked for, and goes out, only while the video plays on in view, as on the real page. n: the number of the visit.
// position: where the video begins, in s. reply(read): the answer to one read, or a promise of it. read.at: where the video is, in ms; read.asked: the position asked for, or null.
async function replay({ position, reply, w = world(), tab = 1, n = tab, exact = false, page = w.page(tab) }) {
    const said = w.answer, film = page.state; film.position = position;
    w.answer = target => ({ ...said(target), mode: 'replay' });
    const v = await visit(w, tab, n, { live: false, page });
    assert.ok(v.candidate, 'a replay is admitted');
    const { channel, candidate } = v, reads = [], shown = [], pins = [], batches = [], audits = [];
    const accounting = createAccounting({ store: v.ledger, now: () => w.now, responsePolicy, requestPolicy: READ_REQUEST_POLICY });
    const connected = () => !channel.closed, current = () => connected() && (!exact || A.replayEffectCurrent(candidate));
    const transport = accounting.transport({ epoch: op(n), mode: 'replay', captureOperation: () => ({ store: v.ledger, portCurrent: connected, current,
        eligible: () => current() && A.observation(candidate, channel, true) === 'READY',
        async send(url, init, enter) {
            enter?.();
            const body = JSON.parse(init.body), read = { n: reads.length, when: w.now, at: film.position * 1000, asked: body.currentPlayerState ? Number(body.currentPlayerState.playerOffsetMs) : null, token: body.continuation, url };
            reads.push(read);
            const said = await reply(read);
            return said instanceof Response ? said : new Response(JSON.stringify(said));
        } }) });
    // Where each accepted comment went: DUE is handed to the display, the others are the reasons why not.
    const went = new Map(), note = event => { for (const change of event.changes) { const past = went.get(change.occurrence) ?? []; if (past.at(-1) !== change.to) went.set(change.occurrence, [...past, change.to]); } };
    let port, waiting = 0;
    const config = { sourceObservation: () => A.observation(candidate, channel), document: page.document, route: channel.route, readFacts: () => A.ownerFacts(candidate, () => waiting), readPendingCount: () => waiting,
        clock: page.realm.performance, timers: page.realm, entropy: bytes => crypto.getRandomValues(bytes), AbortController, transport, core, control,
        provenance: { connect(p) { port = p; }, onParserAudit(event) { audits.push(event); }, onTemporalTransition: note, onDisposition() {} },
        // The display side: each scope lasts until its waiting comments are taken back.
        pendingScopePort: { connect: () => { const leases = new WeakMap(); return { status: () => ({}), open: () => { const scope = {}; s.scopes.push('OPEN'); return scope; }, terminal: () => { s.scopes.push('END'); },
            lease: scope => { const lease = {}; leases.set(lease, Object.freeze({ document: page.document, scope, pendingOwner: {} })); return lease; }, resolveLease: lease => leases.get(lease) }; } }, onPins: told => pins.push(told),
        onBatch: messages => { batches.push(messages.length); for (const m of messages) shown.push([m.message, m.replayOffsetMsec / 1000, Math.round(film.position * 1000) / 1000]); } };
    const owner = createSuccessorOwner(config, A.mint(candidate));
    assert.ok(owner, 'an owner is made');
    A.bindOwner(candidate, port.readLifetime().owner);
    const start = owner.openBootstrap(channel);
    assert.equal(start.consumePermit({ operationId: start.operationId, route: channel.route }), true);
    assert.equal(await A.prepareTransport(channel, candidate, port, () => true), true);
    assert.equal(start.receive(A.envelope(candidate, start.operationId)), true);
    assert.equal(A.confirmAdmission(channel, candidate, port), true);
    const s = { w, v, film, owner, reads, shown, pins, batches, audits, scopes: [], went, page, status: () => owner.status(), evidence: () => port.observationStatus(), hold: n => { waiting = n; }, ids: () => shown.map(x => x[0]),
        // Lets the video run and tells the owner about it four times a second, as the page does.
        async play(sec) {
            for (let i = 0; i < Math.round(sec * 20); i++) {
                if (!film.paused && !film.seeking && !film.hidden && !film.ad) film.position = Math.round((film.position + 0.05 * film.rate) * 1000) / 1000;
                await w.go(50);
                for (let k = 0; k < 6; k++) await turn();
                if (i % 5 === 4) { owner.synchronize(); void accounting.wake(); }
            }
        },
        // The start of a seek, the position under the pointer and its end.
        lift(to) { film.seeking = true; if (to !== undefined) film.position = to; owner.synchronize(); void accounting.wake(); },
        land(to) { if (to !== undefined) film.position = to; film.seeking = false; owner.synchronize(); void accounting.wake(); },
        async seek(to, ms = 300) { s.lift(to); await w.go(ms); await turn(); s.land(); },
        async settle() { await until(() => !owner.status().inFlight, 'the end of the read'); } };
    return s;
}
// The service of a video with these comments ([second, id]): from the position asked for, or on from the last answer, a stretch of so many seconds.
function service(rows, { stretch = 40, wait = 20000, first = 0, more = () => [] } = {}) {
    let end = null;
    return read => {
        const from = read.asked !== null ? read.asked / 1000 : end ?? first;
        end = from + stretch;
        return answer([...more(read), ...rows.filter(([at]) => at >= from && at < end).map(([at, id]) => row(Math.round(at * 1000), comment(id)))], wait);
    };
}
module.exports = { replay, service, answer, row, comment };
