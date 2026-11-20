'use strict';
const assert = require('assert/strict');
const { readAdapter, domAdapter, textOf, manifest, core, overlayCore } = require('./adapters.cjs');
const { createBodyGuard, approveImageURL, FIXTURE_POLICY } = require('./guards.cjs');
const { utf8Bytes } = require('../../src/bootstrap-contract.js');
const mode = process.argv[2] || 'green';
const ctx = () => ({ client: { clientName: 'WEB', clientVersion: 'fixture', visitorData: 'fixture-visitor' } });
const url = 'https://images.fixture.invalid/image.png';
const rows = [], witnesses = [], fixtures = [], cases = [];
let current, count;
function check(value, message) {
    const id = `${current}:A${++count}`;
    witnesses.push({ id, case: current, passed: Boolean(value), message });
    assert.ok(value, `${id} ${message}`);
}
function add(id, description, test) { cases.push({ id, description, test }); }
function reader(options = {}) { const f = readAdapter({ ...options, bypassBodySize: mode === 'red-e1' }); fixtures.push({ type: 'E1', counters: f.counters }); return f; }
function dom(options = {}) { const f = domAdapter({ ...options, bypassAssignment: mode === 'red-e2' }); fixtures.push({ type: 'E2', counters: f.counters }); return f; }
function base(extra = {}) { return { context: ctx(), continuation: 'initial', ...extra }; }
function normalized(raw = url, stickerOnly = false) {
    const renderer = { id: 'fixture', authorName: { simpleText: 'author' },
        authorPhoto: { thumbnails: [{ url: raw }] }, message: { runs: stickerOnly ? [] : [{ text: 'hello ' },
            { emoji: { image: { thumbnails: [{ url: raw }] }, shortcuts: [':emoji:'] } }] },
        sticker: { thumbnails: [{ url: raw }], accessibility: { accessibilityData: { label: 'sticker' } } },
        purchaseAmountText: { simpleText: '$1' } };
    const payload = { continuationContents: { liveChatContinuation: { actions: [
        { addChatItemAction: { item: { liveChatPaidStickerRenderer: renderer } } }] } } };
    return overlayCore.normalizeDanmakuMessage(core.extractChatMessagesFromResponse(payload)[0]);
}
async function allowed(kind, token = 'initial') {
    const f = reader(); const result = await f.dispatch(base({ kind, continuation: token, ...(kind === 'REANCHOR' ? { playerOffsetMs: 0 } : {}) }));
    check(result === 'ACCEPTED', 'accepted fixed DATA'); check(f.counters.fetches === 1, 'one simulated fetch');
    check(f.counters.spent === 1 && f.counters.refunds === 0, 'one spent; no refund');
    check(f.guard.stats.serializations === 1, 'final body serialized once');
    const request = f.counters.requests[0];
    check(request.method === 'POST' && request.credentials === 'omit' && Object.keys(request.headers).join() === 'Content-Type', 'fixed request options');
    check(JSON.parse(request.body).context.client.visitorData === 'fixture-visitor', 'visitorData retained');
    check(utf8Bytes(request.body) === Buffer.byteLength(request.body, 'utf8'), 'actual encoded wire string bytes');
    return f;
}
add('P1', 'initial Live', () => allowed('LIVE'));
add('P2', 'subsequent Live', async () => { const f = await allowed('LIVE'); check(await f.dispatch(base({ continuation: 'response-next' })) === 'ACCEPTED', 'fresh response token model continues'); check(f.counters.fetches === 2 && f.counters.spent === 2, 'two distinct spends/effects'); check(f.counters.scheduleDelayMs === 1000, 'actual core normal Live floor'); });
add('P3', 'initial Replay', () => allowed('REPLAY'));
add('P4', 'subsequent Replay', async () => { const f = await allowed('REPLAY'); check(await f.dispatch(base({ kind: 'REPLAY', continuation: 'response-next' })) === 'ACCEPTED', 'sequential Replay model continues'); check(f.counters.fetches === 2, 'two sequential effects'); });
add('P5', 'REANCHOR offset and zero delay', async () => { const f = await allowed('REANCHOR'); check(JSON.parse(f.counters.requests[0].body).currentPlayerState.playerOffsetMs === 0, 'offset zero retained'); check(f.counters.scheduleDelayMs === 0, 'source zero-delay branch represented without forced 1000ms'); });
add('P6', 'valid multibyte JSON', async () => { const f = reader(); check(await f.dispatch(base({ continuation: '日本語🙂', context: { client: { clientVersion: '日本語🙂' } } })) === 'ACCEPTED', 'multibyte accepted'); check(f.guard.stats.serializations === 1, 'one serialization'); check(Buffer.byteLength(f.counters.requests[0].body) > f.counters.requests[0].body.length, 'bytes differ from JS length'); });
for (const [id, category] of [['P7', 'avatar'], ['P8', 'sticker'], ['P9', 'emoji']]) add(id, `approved ${category}`, () => { const f = dom(); f.render(normalized()); check(f.counters.categories[category] === 1, 'approved category src exactly once'); check(f.counters.assignments.every(a => a.url === url), 'approved fixture origin only'); });
add('P10', 'measurement and display same source constructor', () => { const f = dom(), n = normalized(); f.render(n, 'measurement'); f.render(n, 'display'); check(f.counters.assignments.length === 6, 'three categories in both phases'); for (const phase of ['measurement', 'display']) check(f.counters.assignments.filter(a => a.phase === phase).length === 3, `${phase} guarded`); });
add('P11', 'allowed DOM/text equals source control', () => { const f = dom(), control = dom({ original: true }), n = normalized(); const a = f.render(n), b = control.render(n); check(textOf(a) === textOf(b) && textOf(a).includes('hello'), 'source text preserved'); check(JSON.stringify(f.counters.assignments) === JSON.stringify(control.counters.assignments), 'same allowed src effects'); check(JSON.stringify(a) === JSON.stringify(b), 'inert source DOM equivalent'); });
async function deniedBody(extra, reason) {
    const f = reader(); const result = await f.dispatch(base(extra));
    check(result === 'DENY', `denial ${reason}`); check(f.counters.fetches === 0, 'fetch zero');
    check(f.counters.rejectedBodies === 1, 'one rejected body'); check(f.counters.lastReason === reason, 'specific rejection');
    check(f.counters.spent === 1 && f.counters.refunds === 0, 'consumed authority not refunded');
    check(f.status().retired && !f.status().flight, 'terminal after local work returns');
    check(await f.dispatch(base({ continuation: 'retry' })) === 'DENY' && f.counters.fetches === 0, 'no retry from denial');
}
add('N1', 'oversized final encoded body', () => deniedBody({ policy: { ...FIXTURE_POLICY, body: 32 } }, 'BODY_SIZE'));
add('N2', 'oversized later continuation', async () => { const f = await allowed('LIVE'); check(await f.dispatch(base({ continuation: 'x'.repeat(FIXTURE_POLICY.continuation + 1) })) === 'DENY', 'oversized later token denied'); check(f.counters.fetches === 1 && f.counters.spent === 2 && f.counters.refunds === 0, 'no second fetch or refund'); });
add('N3', 'unknown nested context', () => deniedBody({ context: { client: { clientVersion: 'ok', unknown: {} } } }, 'SCHEMA'));
add('N4', 'invalid scalar', () => deniedBody({ context: { client: { screenWidthPoints: NaN } } }, 'SCALAR'));
add('N5', 'serializer throws', async () => { const f = reader({ serialize() { throw Error('injected serializer failure'); } }); check(await f.dispatch(base()) === 'DENY', 'serialization denial'); check(f.counters.lastReason === 'SERIALIZATION' && f.counters.fetches === 0, 'serialization failure before fetch'); check(f.guard.stats.serializations === 1 && f.counters.spent === 1 && f.counters.refunds === 0, 'attempt accounted once'); });
add('N6', 'missing continuation', async () => { const f = reader(); check(await f.dispatch(base({ continuation: undefined })) === 'DENY', 'existing builder rejects before new validator'); check(f.counters.fetches === 0 && f.counters.rejectedBodies === 0, 'no fetch; not miscounted as new validator rejection'); check(f.counters.spent === 1 && f.counters.refunds === 0 && f.status().retired, 'existing terminal/nonrefund model'); const g = createBodyGuard(); const r = g.validateAndEncodeChatRequest(base({ kind: 'LIVE', continuation: undefined, policy: FIXTURE_POLICY })); check(!r.ok && r.reason === 'CONTINUATION' && g.stats.serializations === 0, 'pure guard independently denies missing token'); });
add('N7', 'retired/stale READ', async () => { const f = reader(); f.retire(); check(await f.dispatch(base()) === 'DENY' && f.counters.spent === 0 && f.counters.fetches === 0, 'retired before reservation'); const g = reader(); check(await g.dispatch(base({ beforeFetch: () => g.retire() })) === 'DENY', 'retired after serialization'); check(g.counters.spent === 1 && g.counters.fetches === 0 && g.counters.refunds === 0, 'spent but no stale effect'); });
add('N8', 'reentrant and duplicate READ', async () => { const f = reader(); let nested; check(await f.dispatch(base({ beforeEncode: () => { nested = f.dispatch(base()); return nested; } })) === 'ACCEPTED', 'outer legal request'); check(await nested === 'DENY', 'nested denied after spend'); check(await f.dispatch(base()) === 'DENY', 'duplicate denied'); check(f.counters.fetches === 1 && f.counters.spent === 1 && f.counters.denied === 2, 'single effect/spend'); });
for (const [id, raw] of [['N9', 'javascript:alert(1)'], ['N10', 'https://other.fixture.invalid/x'], ['N11', 'https://user:secret@images.fixture.invalid/x'], ['N12', 'not a URL']]) add(id, 'URL denial', () => { check(approveImageURL(raw) === null, 'pure policy denies'); const f = dom(); f.render({ ...normalized(), authorPhoto: raw, sticker: { url: raw, alt: 'sticker' }, messageRuns: [{ type: 'image', url: raw, alt: 'emoji' }] }); check(f.counters.assignments.length === 0, 'no raw src bypass'); });
add('N13', 'all denied categories at source sinks', () => { const f = dom(); f.render(normalized('https://other.fixture.invalid/x')); check(f.counters.assignments.length === 0, 'all denied src assignments zero'); check(f.counters.denied.length === 3, 'avatar sticker emoji denied at sink'); });
add('N14', 'measurement probe bypass', () => { const f = dom(); f.render(normalized('https://other.fixture.invalid/x'), 'measurement'); check(f.counters.assignments.length === 0, 'measurement never bypasses sink'); check(f.counters.denied.length === 3, 'measurement covers all three'); });
add('N15', 're-render and cached message bypass', () => { const f = dom(), cached = normalized('https://other.fixture.invalid/x'); for (const phase of ['measurement', 'display', 'rerender', 'cached']) f.render(cached, phase); check(f.counters.assignments.length === 0, 'all repeated src denied'); check(f.counters.denied.length === 12, 'four passes times three sinks'); });
add('X1', 'exact final UTF-8 boundary and minus one', async () => { const g = createBodyGuard(), input = base({ kind: 'LIVE', continuation: '日本🙂', policy: FIXTURE_POLICY }); const r = g.validateAndEncodeChatRequest(input); check(r.ok, 'reference encoded body'); const exact = reader(); check(await exact.dispatch({ ...input, policy: { ...FIXTURE_POLICY, body: r.utf8Bytes } }) === 'ACCEPTED', 'exact bytes allowed'); const small = reader(); check(await small.dispatch({ ...input, policy: { ...FIXTURE_POLICY, body: r.utf8Bytes - 1 } }) === 'DENY', 'one byte below denied'); check(small.counters.fetches === 0, 'boundary deny effect zero'); });
add('X2', 'denied images preserve text/alt but degrade sticker', () => { const f = dom(); const n = f.render(normalized('https://other.fixture.invalid/x')); check(textOf(n).includes('hello'), 'text independent of rejected resources'); check(textOf(n).includes(':emoji:'), 'denied emoji uses explicit text alt fallback'); check(f.counters.assignments.length === 0, 'no fallback egress'); const sticker = dom(); const s = sticker.render(normalized('https://other.fixture.invalid/x', true)); check(sticker.counters.categories.sticker === 0 && !textOf(s).includes('sticker'), 'sticker image/alt representation lost: fidelity PARTIAL'); });
add('X3', 'invalid unicode and missing offset', async () => { const f = reader(); check(await f.dispatch(base({ continuation: '\ud800' })) === 'DENY', 'malformed Unicode denied'); check(f.counters.fetches === 0, 'Unicode no fetch'); const g = reader(); check(await g.dispatch(base({ kind: 'REANCHOR' })) === 'DENY', 'reanchor requires valid offset'); check(g.counters.fetches === 0, 'offset no fetch'); });
add('X4', 'pending transport and late stale completion', async () => { let resolve; const deferred = new Promise(r => { resolve = r; }); const f = reader(); const pending = f.dispatch(base({ transportResult: deferred })); check(f.counters.fetches === 1 && f.status().flight, 'pending remains outstanding'); check(await f.dispatch(base({ continuation: 'other' })) === 'DENY', 'no local overlap'); f.retire(); check(f.status().flight, 'retirement not completion'); resolve(); check(await pending === 'STALE', 'late completion not accepted'); check(f.counters.fetches === 1 && f.counters.refunds === 0 && f.counters.staleCommits === 0, 'no retry/refund/commit'); });
add('X5', 'emoji alt fallback and URL canonical policy', () => { const message = normalized(); check(overlayCore.getRenderableMessageRuns(message, { emojiImages: false }).some(r => r.type === 'text' && r.text === ':emoji:'), 'existing source alt fallback'); check(approveImageURL('https://IMAGES.fixture.invalid:443/a/../b') === 'https://images.fixture.invalid/b', 'canonical effective origin'); check(approveImageURL('http://images.fixture.invalid/x') === null, 'fixture HTTPS only'); check(approveImageURL('https://images.fixture.invalid.other/x') === null, 'suffix spoof denied'); });
add('X6', 'final body guard covers Replay and REANCHOR overhead', async () => { for (const kind of ['REPLAY', 'REANCHOR']) { const f = reader(); const r = await f.dispatch(base({ kind, ...(kind === 'REANCHOR' ? { playerOffsetMs: 0 } : {}), policy: { ...FIXTURE_POLICY, body: 32 } })); check(r === 'DENY' && f.counters.fetches === 0, kind + ' final body denied'); check(f.counters.spent === 1 && f.counters.refunds === 0, kind + ' no refund'); } });
add('X7', 'continuation UTF8 bound applies to Replay as well', async () => { const token = '????'; const n = utf8Bytes(token); const a = reader(); check(await a.dispatch(base({ kind: 'REPLAY', continuation: token, policy: { ...FIXTURE_POLICY, continuation: n } })) === 'ACCEPTED', 'exact token bytes pass'); const b = reader(); check(await b.dispatch(base({ kind: 'REPLAY', continuation: token, policy: { ...FIXTURE_POLICY, continuation: n - 1 } })) === 'DENY', 'one byte below denies'); check(b.counters.fetches === 0 && b.counters.refunds === 0, 'token not truncated/retried'); });
add('X8', 'unknown object/accessor context never executes', async () => { let calls = 0; const client = {}; Object.defineProperty(client, 'clientVersion', { enumerable: true, get() { calls++; return 'fake'; } }); const f = reader(); check(await f.dispatch(base({ context: { client } })) === 'DENY', 'accessor denied'); check(calls === 0 && f.counters.fetches === 0, 'getter not called, no effect'); const g = reader(); check(await g.dispatch(base({ context: { client: { clientVersion: { arbitrary: 'nested' } } } })) === 'DENY', 'nested object rejected'); check(g.counters.fetches === 0, 'nested no fetch'); });
(async () => {
    for (const c of cases) {
        current = c.id; count = 0; const start = witnesses.length;
        try { await c.test(); rows.push({ id: c.id, description: c.description, status: 'PASS', assertionIds: witnesses.slice(start).map(w => w.id), expected: 'all assertions true', actual: 'all assertions true' }); }
        catch (e) { rows.push({ id: c.id, description: c.description, status: 'FAIL', assertionIds: witnesses.slice(start).map(w => w.id), expected: 'all assertions true', actual: e.message }); }
    }
    const ids = witnesses.map(w => w.id);
    const integrity = new Set(ids).size === ids.length && rows.length === cases.length && new Set(fixtures.map(f => f.counters.id)).size === fixtures.length;
    console.log(JSON.stringify({ mode, cases: rows, witnesses, fixtures, integrity,
        counts: { cases: rows.length, passed: rows.filter(r => r.status === 'PASS').length, assertions: witnesses.length, passedAssertions: witnesses.filter(w => w.passed).length },
        source: manifest(), exclusions: ['no actual Owner admission', 'no native DOM/network', 'no redirect control', 'no inbound response size proof'] }));
    process.exitCode = integrity && rows.every(r => r.status === 'PASS') ? 0 : 1;
})().catch(e => { console.error(e.stack); process.exitCode = 2; });
