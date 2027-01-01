'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { op, until, turn, world, visit, chat } = require('./fixtures/authority-world.js');
const A = require('../src/read-authority.js');
const { createSuccessorOwner } = require('../src/acquisition-owner.js');
const { createAccounting, createServerClock, holdOf, READ_REQUEST_POLICY } = require('../src/read-accounting.js');
const responsePolicy = require('../src/response-policy.js');
const core = require('../src/chat-read-core.js'), control = require('../src/replay-control-plane-core.js');

// The owner of one admitted page, joined the way the page side joins it: its reads go through the accounting to the Worker's ledger.
async function acquire(w, tab, n, reply, page) {
    const v = await visit(w, tab, n, { live: false, page }), { channel, candidate, page: { realm, document } } = v;
    Object.assign(v, { requests: [], batches: [], ticket: A.mint(candidate) });
    const connected = () => !channel.closed;
    const accounting = createAccounting({ store: v.ledger, now: () => w.now, responsePolicy, requestPolicy: READ_REQUEST_POLICY });
    const transport = accounting.transport({ epoch: op(n), mode: 'live', captureOperation: () => ({ store: v.store ?? v.ledger, portCurrent: connected, current: connected,
        eligible: () => connected() && A.observation(candidate, channel, true) === 'READY',
        send(url, init, enter) { enter?.(); v.requests.push({ url, ...init, body: JSON.parse(init.body), at: w.now }); return reply(v.requests.length); } }) });
    v.config = { sourceObservation: () => A.observation(candidate, channel), document, route: channel.route, readFacts: () => A.ownerFacts(candidate, () => 0), readPendingCount: () => 0,
        clock: realm.performance, timers: realm, entropy: bytes => crypto.getRandomValues(bytes), AbortController, transport, core, control,
        provenance: { connect(port) { v.port = port; }, onParserAudit() {} }, onBatch: messages => v.batches.push(messages.map(m => m.message)) };
    Object.assign(v, { accounting, told: [] });
    v.config.onPins = one => v.told.push(one.late);
    v.owner = createSuccessorOwner(v.config, v.ticket);
    A.bindOwner(candidate, v.port.readLifetime().owner);
    v.admit = async () => {
        const start = v.start = v.owner.openBootstrap(channel);
        assert.equal(start.consumePermit({ operationId: start.operationId, route: channel.route }), true);
        assert.equal(await A.prepareTransport(channel, candidate, v.port, () => true), true);
        assert.equal(start.receive(A.envelope(candidate, start.operationId)), true);
        assert.equal(A.confirmAdmission(channel, candidate, v.port), true);
    };
    // Lets the clock run until the owner has nothing in flight.
    v.run = async ms => { await w.go(ms); await until(() => !v.owner.status().inFlight, 'the end of the read'); };
    return v;
}
const ok = body => Promise.resolve(new Response(JSON.stringify(body)));
const running = async (reply = i => ok(chat('made-up-' + i, ['comment ' + i]))) => { const w = world(), v = await acquire(w, 1, 1, reply); await v.admit(); return { w, v }; };
const stopped = async (w, v, reason) => {
    const { length } = v.requests;
    assert.equal(v.owner.status().phase, 'TERMINAL'); assert.equal(v.owner.status().reason, reason);
    v.owner.synchronize(); await w.go(3600e3); await turn();
    assert.equal(v.requests.length, length, 'no more reads');
};

test('one admission makes one owner', async () => {
    const w = world(), v = await acquire(w, 1, 1, () => ok(chat('x')));
    assert.ok(v.owner);
    assert.equal(createSuccessorOwner(v.config, v.ticket), null, 'the same ticket again');
    assert.equal(createSuccessorOwner(v.config, Object.freeze({})), null, 'a made-up ticket');
    assert.equal(createSuccessorOwner(v.config, undefined), null, 'no ticket');
    assert.equal(A.mint(v.candidate), null, 'a second ticket');
    assert.equal(A.bindOwner(v.candidate, {}), false, 'a second owner');
});

test('a ticket belongs to its page, and trying it elsewhere uses it up', async () => {
    const w = world(), other = await visit(w, 2, 2, { live: false });
    await w.go(200);
    const one = await visit(w, 1, 1, { live: false }), ticket = A.mint(one.candidate);
    assert.equal(createSuccessorOwner({ document: other.page.document, route: other.channel.route }, ticket), null);
    assert.equal(createSuccessorOwner({ document: one.page.document, route: one.channel.route }, ticket), null);
});

test('the data of one answer admits one page once', async () => {
    const w = world(), v = await visit(w, 1, 1, { live: false }), ask = change => A.admit({ realm: v.page.realm, route: v.channel.route, result: v.data.result, operationId: op(1), replayScope: v.scope, ...change });
    assert.equal(ask({ result: structuredClone(v.data.result) }), null, 'a copy of the answer');
    assert.equal(ask({ operationId: op(2) }), null, 'another operation');
    assert.equal(ask({ route: { ...v.channel.route, tabId: 9 } }), null, 'another page');
    v.page.state.url = 'https://www.youtube.com/watch?v=video-two';
    assert.equal(ask({}), null, 'another video');
    assert.equal(A.mint(v.candidate), null);
});

test('no read before the start is admitted, and the start is taken once', async () => {
    const w = world(), v = await acquire(w, 1, 1, () => ok(chat('x')));
    v.owner.synchronize(); await w.go(1000);
    const start = v.owner.openBootstrap(v.channel), route = v.channel.route;
    assert.equal(v.owner.openBootstrap(v.channel), null);
    assert.equal(start.consumePermit({ operationId: op(9), route }), null, 'another operation');
    assert.equal(start.consumePermit({ operationId: start.operationId, route: { ...route, tabId: 9 } }), null, 'another page');
    assert.equal(start.receive(A.envelope(v.candidate, start.operationId)), false, 'before the permit');
    assert.equal(start.consumePermit({ operationId: start.operationId, route }), true);
    assert.equal(start.consumePermit({ operationId: start.operationId, route }), null, 'the permit again');
    assert.deepEqual(v.requests, []);
    await w.go(5000);
    assert.equal(start.receive(A.envelope(v.candidate, start.operationId)), false, 'too late');
    await stopped(w, v, 'DEADLINE_EXPIRED');
});

test('reads one after the other, each with the token of the last answer and at its time', async () => {
    const { w, v } = await running();
    for (let i = 0; i < 4; i++) await v.run(i ? 1000 : 0);
    assert.deepEqual(v.requests.map(r => r.at), [1000, 2000, 3000, 4000]);
    assert.deepEqual(v.requests.map(r => r.body.continuation), ['made-up-0', 'made-up-1', 'made-up-2', 'made-up-3']);
    assert.deepEqual(v.batches, [['comment 1'], ['comment 2'], ['comment 3'], ['comment 4']]);
    for (const r of v.requests) {
        assert.equal(r.url, '/youtubei/v1/live_chat/get_live_chat?prettyPrint=false'); assert.equal(r.method, 'POST'); assert.equal(r.credentials, 'omit');
        assert.deepEqual(r.headers, { 'Content-Type': 'application/json' }); assert.deepEqual(Object.keys(r.body).sort(), ['context', 'continuation']);
    }
    const actions = v.pair.toWorker.filter(m => m.kind === 'D_ACCOUNT').map(m => m.action);
    assert.deepEqual(actions, Array(4).fill(['CLAIM', 'BEGIN', 'INVOCATION', 'SETTLE']).flat());
});

test('an answer that is slow is waited for, not asked for again', async () => {
    let finish;
    const { w, v } = await running(() => new Promise(resolve => { finish = () => resolve(new Response(JSON.stringify(chat('made-up-1', ['late'])))); }));
    await w.go(0); await until(() => v.requests.length === 1, 'the read');
    await w.go(30000); v.owner.synchronize(); await w.go(30000);
    assert.equal(v.requests.length, 1);
    finish(); await v.run(0);
    assert.deepEqual(v.batches, [['late']]);
});

test('a token that came before is not sent again', async () => {
    const { w, v } = await running(() => ok(chat('made-up-0')));
    await v.run(0);
    await stopped(w, v, 'CURSOR_REPEATED');
});

test('a read that the browser gave up is not repeated, and its place stays taken as long as nothing proves its end', async () => {
    const { w, v } = await running(() => Promise.reject(Error('made up')));
    await v.run(0);
    await stopped(w, v, 'READ_CUT');
    assert.ok(v.pair.toWorker.some(m => m.action === 'UNKNOWN'));
    const other = await visit(w, 2, 2);
    assert.equal(await other.ledger.claim({ key: other.read(1) }), 'NO_DEBIT');
});

test('an answer that is no chat, or an error, ends the reading', async () => {
    const error = status => () => Promise.resolve(new Response('no', { status }));
    for (const [reply, reason] of [[() => ok({}), 'READ_FAILED'], [error(429), 'HTTP_BUSY'], [error(500), 'HTTP_BUSY'], [error(503), 'HTTP_BUSY'], [error(408), 'HTTP_BUSY'],
        [error(401), 'HTTP_DENIED'], [error(403), 'HTTP_DENIED'], [error(400), 'HTTP_ERROR'], [error(404), 'HTTP_ERROR'], [() => Promise.resolve(new Response('{')), 'READ_FAILED']]) {
        const { w, v } = await running(reply);
        await v.run(0);
        await stopped(w, v, reason);
        assert.deepEqual(v.batches, []);
    }
});

test('an error that was received to its end is settled as used, and no tab reads for a minute, or longer when the server says so', async () => {
    for (const [headers, wait] of [[{}, 60000], [{ 'retry-after': '5' }, 60000], [{ 'retry-after': '90' }, 90000], [{ 'retry-after': 'soon' }, 60000],
        [{ date: 'Wed, 01 Jan 2025 00:00:00 GMT', 'retry-after': 'Wed, 01 Jan 2025 00:02:00 GMT' }, 120000], [{ 'retry-after': 'Wed, 01 Jan 2025 00:02:00 GMT' }, 60000]]) {
        const { w, v } = await running(() => Promise.resolve(new Response('busy', { status: 429, headers })));
        await v.run(0);
        const at = w.now, row = [...w.db.rows().values()].find(r => r.kind === 'READ');
        assert.deepEqual([row.state, row.stage, row.classification, row.failure], ['SPENT', 'CLOSED', 'LOCAL_SETTLED_REMOTE_UNKNOWN', 'RATE_LIMITED']);
        assert.equal(v.pair.toWorker.some(m => m.action === 'UNKNOWN'), false);
        const early = w.page(2), A2 = await A.connectDataChannel(early.api, early.document);
        assert.equal((await A2.request(op(3), { targetId: w.target }, op(3))).kind, 'WAIT_DATA_BUDGET', 'not even the page is read');
        await w.go(at + wait - 1 - w.now);
        assert.equal((await A2.request(op(3), { targetId: w.target }, op(3))).kind, 'WAIT_DATA_BUDGET');
        await w.go(1);
        const other = await visit(w, 3, 5);
        assert.equal(await other.ledger.claim({ key: other.read(1) }), 'COMMITTED', JSON.stringify(headers));
        assert.equal(v.requests.length, 1);
    }
});

const headers = (after, date) => new Headers({ ...(after === undefined ? {} : { 'retry-after': after }), ...(date === undefined ? {} : { date }) });
const day = 'Wed, 01 Jan 2025 00:00:00 GMT', soon = 'Wed, 01 Jan 2025 00:05:00 GMT';

test('the wait that the server asked for is never made shorter: seconds, all three forms of a date, lists and numbers without end', () => {
    const none = { read: () => { throw Error('not asked'); } };
    for (const [after, date, wait] of [['300', undefined, 300000], ['0', undefined, 60000], ['120, 300', undefined, 300000], ['9'.repeat(400), undefined, 2147483647], ['2147484', undefined, 2147483647],
        [soon, day, 300000], ['Wednesday, 01-Jan-25 00:05:00 GMT', day, 300000], ['Wed Jan  1 00:05:00 2025', day, 300000], [soon, 'Wednesday, 01-Jan-25 00:00:00 GMT', 300000],
        ['Sunday, 06-Nov-94 08:49:37 GMT', day, 60000], ['Tue, 31 Dec 2024 00:00:00 GMT', day, 60000], ['-5', undefined, 60000], ['1.5', undefined, 60000], ['Wed, 31 Feb 2025 00:05:00 GMT', day, 60000], ['Wed, 01 Jan 2025 25:05:00 GMT', day, 60000], ['', day, 60000]])
        assert.equal(holdOf(headers(after, date), none), wait, String(after).slice(0, 40));
    assert.equal(holdOf(undefined, none), 60000); assert.equal(holdOf({ get() { throw Error('made up'); } }, none), 60000);
});

test('a date without the date of its answer counts from what the server said before, then from the clock of the computer', () => {
    const at = Date.parse(day);
    let now = 5000, wall = at + 280000;
    const clock = createServerClock({ now: () => now, wall: () => wall });
    assert.equal(holdOf(headers(soon), clock), 60000, 'only the computer is there to ask');
    wall = at + 100000; assert.equal(holdOf(headers(soon), clock), 200000);
    clock.note(headers(undefined, day)); wall = at + 9e8; now += 60000;
    assert.equal(holdOf(headers(soon), clock), 240000, 'the computer is wrong and not asked');
    clock.note(headers(undefined, 'soon')); clock.note(headers()); clock.note(undefined);
    assert.equal(holdOf(headers(soon), clock), 240000);
    now = 1; wall = at; assert.equal(holdOf(headers(soon), clock), 300000, 'a clock that went back is not used');
});

test('the date of an earlier answer counts for a later error without one', async () => {
    const { w, v } = await running(i => Promise.resolve(i === 1 ? new Response(JSON.stringify(chat('made-up-1', ['comment'])), { headers: { date: day } }) : new Response('busy', { status: 503, headers: { 'retry-after': soon } })));
    await v.run(0); const first = w.now; await w.go(11000); await until(() => v.requests.length === 2 && !v.owner.status().inFlight, 'the second read');
    assert.equal(v.pair.toWorker.find(m => m.action === 'FAIL').delay, 300000 - (v.requests[1].at - first));
});

test('a wait outlives a Worker that ended before it heard of the error, and an error body that broke off', async () => {
    for (const cut of [false, true]) {
        const answer = {}, { w, v } = await running(() => new Promise(resolve => { answer.give = resolve; }));
        await w.go(0); await until(() => answer.give, 'the read');
        if (!cut) { v.pair.lose(); w.timers = []; w.start(); }
        answer.give(new Response(cut ? new ReadableStream({ start(c) { c.error(Error('made up')); } }) : 'busy', { status: 503, headers: { 'retry-after': '3600' } }));
        await until(() => !v.owner.status().inFlight, 'the end of the read');
        assert.notEqual(w.db.rows().get('@global').active, null, 'not settled');
        const channel = v.channel.closed ? await A.connectDataChannel(v.page.api, v.page.document) : v.channel;
        // The page goes on as after its complete local end: the proof of that end is a stand-in here.
        const identity = { owner: v.port.readLifetime().owner, document: v.page.document }, coordinator = { identity, recognize: () => ({ kind: 'FULL_LOCAL_RETIREMENT', identity }) };
        A.retire(v.candidate); await turn();
        assert.equal(await A.reportEnded(v.candidate, coordinator, {}, channel, v.page.realm), 'RELEASED');
        const { active, hold } = w.db.rows().get('@global');
        assert.equal(active, null); assert.equal(hold.delay, 3600000);
    }
});

test('an error whose body breaks off is not an answer', async () => {
    const { w, v } = await running(() => Promise.resolve(new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array(3)); c.error(Error('made up')); } }), { status: 503 })));
    await v.run(0);
    await stopped(w, v, 'READ_CUT');
    assert.equal([...w.db.rows().values()].find(r => r.kind === 'READ').classification, 'EMISSION_UNKNOWN');
    assert.notEqual(w.db.rows().get('@global').active, null);
});

test('an owner whose video changed reads no more; the next one starts by its own admission', async () => {
    const { w, v } = await running();
    await v.run(0);
    w.target = 'video-two'; v.page.state.url = 'https://www.youtube.com/watch?v=video-two';
    v.owner.synchronize();
    await stopped(w, v, 'CURRENTNESS_INVALID');
    A.retire(v.candidate);
    assert.equal(A.inspect(v.candidate), null); assert.equal(A.mint(v.candidate), null);
    // The old generation is over in the Worker too.
    await until(() => v.pair.toWorker.some(m => m.kind === 'D_SOURCE_REVOKED'), 'the revocation');
    assert.equal(await v.ledger.claim({ key: op(1) + ':READ:99' }), 'UNKNOWN_DENY');
    const next = await acquire(w, 1, 2, i => ok(chat('second-' + i, ['second'])), v.page);
    await next.admit(); await next.run(0);
    assert.equal(next.requests[0].body.continuation, 'made-up-0'); assert.deepEqual(next.batches, [['second']]);
    assert.equal(v.requests.length, 1);
});

test('comments that arrive after the video changed are not shown', async () => {
    let finish;
    const { w, v } = await running(() => new Promise(resolve => { finish = () => resolve(new Response(JSON.stringify(chat('made-up-1', ['old video'])))); }));
    await w.go(0); await until(() => v.requests.length === 1, 'the read');
    v.page.state.url = 'https://www.youtube.com/watch?v=video-two';
    finish(); await v.run(0);
    assert.equal(v.owner.status().phase, 'TERMINAL'); assert.deepEqual(v.batches, []);
});

test('a lost connection ends the reading: nothing is sent over a new one', async () => {
    const { w, v } = await running();
    await v.run(0);
    v.pair.lose(); v.owner.synchronize();
    await stopped(w, v, 'CURRENTNESS_INVALID');
    const channel = await A.connectDataChannel(v.page.api, v.page.document);
    assert.notEqual(channel, v.channel); assert.equal(channel.closed, false);
    assert.equal(A.observation(v.candidate, channel), 'INVALID');
    assert.equal(await channel.bound(op(1)).claim({ key: op(1) + ':READ:9' }), 'UNKNOWN_DENY');
});

test('no read starts during an ad, and reading goes on after it', async () => {
    const { w, v } = await running();
    await v.run(0);
    v.page.state.ad = true; v.owner.synchronize();
    await v.run(20000);
    assert.equal(v.requests.length, 1); assert.equal(v.owner.status().phase, 'LIVE_AD');
    v.page.state.ad = false; v.owner.synchronize();
    await v.run(0);
    assert.equal(v.requests.length, 2);
});

for (const [name, rest, late] of [['a short rest', 1500, false], ['a long rest', 9000, true]])
    test(`a read that ${name} holds back between its turn and its sending is ${late ? '' : 'not '}told as late`, async () => {
        const { w, v } = await running(), { told } = v, { state } = v.page;
        await v.run(0); await v.run(1000);
        assert.deepEqual(told, [false, false]);
        // The video stops while the Worker answers the claim.
        v.store = { ...v.ledger, async claim(ask) { const answer = await v.ledger.claim(ask); state.paused = true; v.owner.synchronize(); return answer; } };
        await w.go(1000); await turn();
        assert.equal(v.requests.length, 2, 'nothing goes out while it stands');
        await w.go(rest);
        assert.equal(v.requests.length, 2);
        state.paused = false; v.owner.synchronize(); v.accounting.wake(); await v.run(0);
        assert.equal(v.requests.length, 3, 'the same read goes out once');
        assert.deepEqual(told, [false, false, late]);
    });

test('an owner that waited for a new connection and is given up tells that the connection was lost, so that the page goes on', async () => {
    for (const state of ['ad', 'hidden']) {
        const { w, v } = await running();
        await v.run(0);
        v.page.state[state] = true; v.owner.synchronize();
        v.pair.lose();
        assert.ok(v.port.fenceClosedReplayTransport(v.channel), 'it waits');
        // The cleanup comes first, and ends the owner.
        v.port.abandonLiveFence({ begin() { v.owner.cancel(); } });
        await stopped(w, v, 'CURRENTNESS_INVALID');
    }
});

test('a cancelled owner stays cancelled', async () => {
    const { w, v } = await running();
    await v.run(0);
    assert.equal(v.owner.cancel(), true); assert.equal(v.owner.cancel(), false);
    await stopped(w, v, 'CANCELLED');
    assert.equal(v.owner.openBootstrap(v.channel), null);
});

test('the transport takes the two chat reads only, without credentials', async () => {
    const w = world(), v = await acquire(w, 1, 1, () => ok(chat('x')));
    const good = { method: 'POST', credentials: 'omit', headers: {}, body: { context: { client: { clientName: 1 } }, continuation: 'x' } }, url = '/youtubei/v1/live_chat/get_live_chat?prettyPrint=false';
    for (const [why, to, init] of [['another address', '/youtubei/v1/live_chat/send_message?prettyPrint=false', good], ['another site', 'https://example.com' + url, good], ['the replay address for a live page', url.replace('chat?', 'chat_replay?'), good],
        ['a GET', url, { ...good, method: 'GET' }], ['credentials', url, { ...good, credentials: 'include' }]]) await assert.rejects(v.config.transport(to, init), /FIXED_READ_ONLY/, why);
    await assert.rejects(v.config.transport(url, { ...good, body: { ...good.body, params: 'x' } }), /BODY_INVALID/);
    assert.deepEqual(v.requests, []);
});
test('a picture that may be left over is told to the Worker, and nothing is said otherwise', async () => {
    const w = world(), page = w.page(1), channel = await A.connectDataChannel(page.api, page.document);
    const ask = (n, leftover) => { void channel.request(op(n), { targetId: w.target }, op(n), undefined, undefined, undefined, undefined, undefined, undefined, undefined, leftover); return w.sent.filter(m => m.kind === 'D_DATA').at(-1); };
    assert.equal(ask(1, true).leftover, true);
    for (const [i, no] of [false, undefined, 'x'].entries()) assert.equal(Object.hasOwn(ask(2 + i, no), 'leftover'), false);
});
