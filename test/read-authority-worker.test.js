'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { EXTENSION, op, until, world, visit } = require('./fixtures/authority-world.js');
const { inspectSender } = require('../src/read-authority-worker.js');
const READ = 'lf-d-secure-r6-read-v1', DATA = 'lf-d-secure-data-v1';
const settled = async w => { for (let i = 0; i < 60; i++) await new Promise(resolve => setImmediate(resolve)); return w; };
const open = async v => { assert.equal(await v.ledger.claim({ key: v.read(1) }), 'COMMITTED'); assert.equal(await v.ledger.beforeDispatch({ key: v.read(1) }), 'COMMITTED'); v.ledger.markInvocation(v.read(1)); };

test('only the top document of a YouTube page of this extension may connect', () => {
    const w = world(), good = w.sender();
    assert.deepEqual(inspectSender(good, EXTENSION), { tabId: 1, frameId: 0, documentId: good.documentId });
    assert.ok(inspectSender({ ...good, url: 'https://youtube.com/live/x' }, EXTENSION));
    for (const [why, change] of Object.entries({ 'another extension': { id: 'b'.repeat(32) }, 'no extension': { id: undefined }, 'a frame': { frameId: 1 }, 'no frame': { frameId: undefined },
        'no tab': { tab: undefined }, 'a wrong tab': { tab: { id: -1 } }, 'no document': { documentId: undefined }, 'an empty document': { documentId: '0'.repeat(32) }, http: { url: 'http://www.youtube.com/' },
        'another site': { url: 'https://www.youtube.com.example.com/' }, 'another subdomain': { url: 'https://studio.youtube.com/' }, 'a port': { url: 'https://www.youtube.com:444/' },
        'a login': { url: 'https://a:b@www.youtube.com/' }, 'no address': { url: undefined } })) {
        const sender = { ...good, ...change };
        assert.equal(inspectSender(sender, EXTENSION), null, why);
        for (const name of [DATA, READ]) {
            const pair = w.port(name, sender);
            assert.equal(pair.rejected, true, why); assert.deepEqual(pair.toPage, [], why);
        }
    }
    const other = w.port('something-else', good);
    assert.equal(other.rejected, false); assert.deepEqual(other.toPage, []);
    assert.equal(w.scripts, 0);
});

test('one operation runs the page script once, also after a new connection or a new Worker', async () => {
    const w = world(), v = await visit(w, 1, 1);
    assert.equal(v.data.kind, 'VALID_DATA'); assert.equal(w.scripts, 1);
    const again = { kind: 'D_DATA', operationId: op(1), sourceId: op(1), targetId: w.target };
    v.pair.page.postMessage(again);
    await settled(w); await w.go(1000);
    assert.equal(w.scripts, 1);
    v.pair.lose();
    for (const start of [() => {}, w.start]) {
        start();
        const pair = w.port(DATA, w.sender(1));
        await w.go(1000);
        pair.page.postMessage(again);
        await until(() => pair.toPage.some(m => m.kind === 'D_RESULT'), 'an answer');
        assert.equal(pair.toPage.find(m => m.kind === 'D_RESULT').result?.status === 'OK', false);
        assert.equal(w.scripts, 1);
    }
});

test('a request for data with anything missing, added or misshapen runs nothing', async () => {
    const w = world(), pair = w.port(DATA, w.sender(1)), good = { kind: 'D_DATA', operationId: op(1), sourceId: op(1), targetId: w.target };
    for (const bad of [null, {}, { ...good, extra: 1 }, { ...good, operationId: 'x' }, { ...good, operationId: op(1).toUpperCase() }, { ...good, sourceId: 1 }, { ...good, targetId: '' },
        { ...good, targetId: 'x'.repeat(1025) }, { ...good, discovery: 'yes' }, { ...good, cleanFrom: op(2) }, { ...good, postOwner: {} }]) pair.page.postMessage(bad);
    await settled(w);
    assert.equal(w.scripts, 0); assert.deepEqual(pair.toPage.map(m => m.kind), ['D_ROUTE']);
    pair.page.postMessage(good);
    await until(() => w.scripts === 1, 'the script');
});

test('reading needs an admitted, enrolled generation with its own binding, mode and page', async () => {
    const w = world(), before = await visit(w, 1, 1, { live: false });
    assert.equal(await before.ledger.claim({ key: op(1) + ':READ:1' }), 'UNKNOWN_DENY');
    await w.go(200);
    const v = await visit(w, 2, 2), key = v.read(1);
    assert.equal(v.enrolled, true); assert.equal(v.confirmed, true);
    const claim = { action: 'CLAIM', operation: key, mode: 'live' };
    for (const [why, change] of Object.entries({ 'another epoch': { epoch: 2 }, 'another binding': { binding: op(9) }, 'no binding': { binding: undefined }, 'another mode': { mode: 'replay' },
        'another generation': { generation: op(1) }, 'an unknown generation': { generation: op(7) } })) assert.equal(await v.say({ ...claim, ...change }), 'UNKNOWN_DENY', why);
    // Another tab that knows everything about it.
    await w.go(200);
    const thief = await visit(w, 3, 3);
    assert.equal(await thief.say({ ...claim, generation: op(2), ...v.own }), 'UNKNOWN_DENY');
    assert.equal(await v.say(claim), 'COMMITTED');
});

test('a used read is never usable again', async () => {
    const w = world(), v = await visit(w, 1, 1), key = v.read(1);
    await open(v);
    assert.equal(await v.say({ action: 'BEGIN', operation: key, mode: 'live' }), 'ALREADY_SPENT');
    assert.equal(await v.say({ action: 'NO_EMISSION', operation: key }), 'UNKNOWN_DENY');
    assert.equal(await v.ledger.settle({ key, delay: 1000 }), 'COMMITTED');
    await w.go(5000);
    for (const action of ['CLAIM', 'BEGIN']) assert.notEqual(await v.say({ action, operation: key, mode: 'live' }), 'COMMITTED', action);
    assert.equal(await v.say({ action: 'SETTLE', operation: key, delay: 0 }), 'UNKNOWN_DENY');
    assert.equal(await v.ledger.claim({ key: v.read(2) }), 'COMMITTED');
});

test('all tabs share one read at a time and the delay the last answer asked for', async () => {
    const w = world(), one = await visit(w, 1, 1);
    await w.go(200);
    const two = await visit(w, 2, 2);
    await open(one);
    assert.equal(await two.ledger.claim({ key: two.read(1) }), 'NO_DEBIT');
    assert.equal(await one.ledger.settle({ key: one.read(1), delay: 3000 }), 'COMMITTED');
    await w.go(2999);
    assert.equal(await two.ledger.claim({ key: two.read(1) }), 'NO_DEBIT');
    await w.go(1);
    assert.equal(await two.ledger.claim({ key: two.read(1) }), 'COMMITTED');
    assert.equal(await one.ledger.claim({ key: one.read(2) }), 'NO_DEBIT');
});

test('a read with an unknown end keeps its place: no release, no refund, no other tab, no new Worker', async () => {
    const w = world(), v = await visit(w, 1, 1), key = v.read(1);
    await open(v);
    await v.ledger.unknown(key);
    for (const message of [{ action: 'NO_EMISSION' }, { action: 'SETTLE', delay: 0 }, { action: 'EXCLUDED_FETCH' }, { action: 'CLAIM', mode: 'live' }, { action: 'BEGIN', mode: 'live' }])
        assert.notEqual(await v.say({ operation: key, ...message }), 'COMMITTED', message.action);
    await w.go(3600e3);
    const two = await visit(w, 2, 2);
    assert.equal(await two.ledger.claim({ key: two.read(1) }), 'NO_DEBIT');
    v.pair.lose(); two.pair.lose(); w.start();
    await w.go(3600e3);
    const three = await visit(w, 3, 3);
    assert.equal(three.confirmed, true);
    assert.equal(await three.ledger.claim({ key: three.read(1) }), 'NO_DEBIT');
});

test('a lost connection takes its reads with it', async () => {
    const w = world(), v = await visit(w, 1, 1), claim = { kind: 'D_ACCOUNT', requestId: 1, generation: op(1), ...v.own, operation: v.read(1), action: 'CLAIM', mode: 'live' };
    v.pair.lose();
    assert.equal(v.channel.closed, true);
    assert.equal(await v.ledger.claim({ key: v.read(1) }), 'UNKNOWN_DENY');
    // The same page over new connections, with everything it knew before.
    for (const name of [DATA, READ]) {
        const pair = w.port(name, w.sender(1));
        pair.page.postMessage(claim);
        await settled(w);
        assert.equal(pair.toPage.some(m => m.status === 'COMMITTED'), false, name);
    }
});

test('the read connection needs a proof made by the page that enrolled', async () => {
    const w = world(), v = await visit(w, 1, 1);
    await open(v);
    assert.equal(await v.say({ action: 'SETTLE', operation: v.read(1), delay: 1000, retainTerminal: true }), 'COMMITTED');
    v.pair.lose();
    const pair = w.port(READ, w.sender(1)), attempt = op(5);
    pair.page.postMessage({ kind: 'D_R6_START', generation: op(1), attempt });
    await until(() => pair.toPage.some(m => m.kind === 'D_R6_CHALLENGE'), 'the challenge');
    pair.page.postMessage({ kind: 'D_R6_PROOF', attempt, signature: Buffer.alloc(64, 1).toString('base64') });
    await settled(w); await w.go(5000);
    assert.equal(pair.toPage.some(m => m.kind === 'D_R6_COMMIT' && m.accepted), false);
    const { offer } = pair.toPage.find(m => m.kind === 'D_R6_CHALLENGE');
    pair.page.postMessage({ kind: 'D_ACCOUNT', requestId: 1, generation: op(1), epoch: 2, binding: offer.newBinding, operation: v.read(2), action: 'CLAIM', mode: 'live' });
    await settled(w);
    assert.equal(pair.toPage.some(m => m.status === 'COMMITTED'), false);
});

test('a revoked generation can end the read it has, and start none', async () => {
    const w = world(), v = await visit(w, 1, 1);
    await open(v);
    v.pair.page.postMessage({ kind: 'D_SOURCE_REVOKED', generation: op(1) });
    assert.equal(await v.say({ action: 'SETTLE', operation: v.read(1), delay: 1000 }), 'COMMITTED');
    await w.go(5000);
    assert.equal(await v.say({ action: 'CLAIM', operation: v.read(2), mode: 'live' }), 'UNKNOWN_DENY');
});

test('nothing runs while the ledger cannot be read', async () => {
    const w = world(), v = await visit(w, 1, 1);
    w.db.failing = true;
    assert.equal(await v.ledger.claim({ key: v.read(1) }), 'UNKNOWN_DENY');
    const pair = w.port(DATA, w.sender(2));
    pair.page.postMessage({ kind: 'D_DATA', operationId: op(2), sourceId: op(2), targetId: w.target });
    await until(() => pair.toPage.some(m => m.kind === 'D_RESULT'), 'an answer');
    assert.equal(w.scripts, 1);
});

test('the delay of the last answer counts in full in a new Worker', async () => {
    const w = world(), v = await visit(w, 1, 1);
    await open(v);
    assert.equal(await v.ledger.settle({ key: v.read(1), delay: 5000 }), 'COMMITTED');
    v.pair.lose(); w.start(); await w.go(200);
    const two = await visit(w, 2, 2);
    assert.equal(await two.ledger.claim({ key: two.read(1) }), 'NO_DEBIT');
    await w.go(4999);
    assert.equal(await two.ledger.claim({ key: two.read(1) }), 'NO_DEBIT');
    await w.go(1);
    assert.equal(await two.ledger.claim({ key: two.read(1) }), 'COMMITTED');
});

test('a connection the browser closed while it kept the page is lost for the page too', async () => {
    const w = world(), v = await visit(w, 1, 1), heard = [];
    v.channel.onWake(kind => heard.push(kind));
    const open = v.ledger.claim({ key: v.read(1) });
    v.channel.closedWhileKept(); v.channel.closedWhileKept();
    assert.deepEqual(heard, ['DISCONNECTED'], 'said once');
    assert.equal(v.channel.closed, true);
    assert.equal(await open, 'UNKNOWN_DENY');
    assert.equal(await v.ledger.claim({ key: v.read(1) }), 'UNKNOWN_DENY');
});

test('a connection that ended while the page was frozen is found out without a read, and lost like any other', async () => {
    const w = world(), v = await visit(w, 1, 1), heard = [];
    v.channel.onWake(kind => heard.push(kind));
    const open = v.ledger.claim({ key: v.read(1) });
    // The browser does not tell the page. Only what the page posts next fails.
    v.pair.closed = true;
    assert.equal(v.channel.closed, false);
    v.channel.endedWhileFrozen(); v.channel.endedWhileFrozen();
    assert.deepEqual(heard, ['DISCONNECTED'], 'said once');
    assert.equal(v.channel.closed, true);
    assert.equal(await open, 'UNKNOWN_DENY');
});

test('on a connection that is there, looking for its end changes nothing: no answer, no script, no read, no record', async () => {
    const w = world(), v = await visit(w, 1, 1), heard = [], before = structuredClone([...w.db.rows()]), { scripts } = w, back = v.pair.toPage.length, there = v.pair.toWorker.length;
    v.channel.onWake(kind => heard.push(kind));
    for (let i = 0; i < 20; i++) v.channel.endedWhileFrozen();
    await settled(w);
    assert.deepEqual(heard, []);
    assert.equal(v.channel.closed, false);
    assert.equal(v.pair.closed, false);
    assert.equal(v.pair.toPage.length, back);
    assert.deepEqual(v.pair.toWorker.slice(there), Array(20).fill({ kind: 'D_DATA_CANCEL', operationId: '0'.repeat(32) }));
    assert.equal(w.scripts, scripts);
    assert.equal(w.ports.length, 1);
    assert.deepEqual([...w.db.rows()], before);
    // And the reads go on as if nothing had been said.
    assert.equal(await v.ledger.claim({ key: v.read(1) }), 'COMMITTED');
});

test('why a start was denied is told in one listed word before the answer, and changes nothing about the answer', async () => {
    const error = code => () => ({ status: 'ERROR', code });
    for (const [answer, word] of [[error('IS_MODE_MISSING'), 'IS_MODE_MISSING'], [error('ACCESSOR_FORBIDDEN'), 'ACCESSOR_FORBIDDEN'], [error('https://www.youtube.com/watch?v=x'), 'RESULT_INVALID'],
        [() => { throw Error('secret'); }, 'INJECTION_FAILED'], [() => ({ ...world().answer('video-two') }), 'TARGET_DIFFERS'], [null, null]]) {
        const w = world(); if (answer) w.answer = answer;
        const pair = w.port(DATA, w.sender(1));
        pair.page.postMessage({ kind: 'D_DATA', operationId: op(1), sourceId: op(1), targetId: w.target });
        await until(() => pair.toPage.some(m => m.kind === 'D_RESULT'), 'an answer');
        assert.deepEqual(pair.toPage.filter(m => m.kind === 'D_NOTE'), word ? [{ kind: 'D_NOTE', word }] : []);
        assert.equal(pair.toPage.at(-1).kind, 'D_RESULT');
        assert.equal(JSON.stringify(pair.toPage).includes('secret') || JSON.stringify(pair.toPage).includes('watch?v'), false);
        assert.equal(w.scripts, 1);
    }
});

// The ledger decides about later looks at a broadcast that has not started.
const upcoming = () => ({ status: 'ERROR', code: 'IS_MODE_UPCOMING' });
async function look(w, pair, n, from, change = {}) {
    const before = pair.toPage.length, ran = w.scripts;
    // A new Worker counts the ordinary pause between two requests anew, and says so. Such a request was not spent.
    for (let i = 0; i < 2 && (!i || pair.toPage.at(-1)?.kind === 'D_DATA_WAIT'); i++) {
        await w.go(200);
        pair.page.postMessage({ kind: 'D_DATA', operationId: op(n), sourceId: op(1), targetId: w.target, ...(from ? { waitedFrom: op(from) } : {}), ...change });
        await settled(w);
    }
    const end = pair.toPage.slice(before).find(m => m.kind === 'D_RESULT');
    return [w.scripts - ran, end?.result?.code ?? end?.result?.status ?? null];
}
test('a broadcast that has not started may be looked at again twenty times, each answer followed once, also by a new Worker', async () => {
    const w = world(); w.answer = upcoming; let pair = w.port(DATA, w.sender(1));
    assert.deepEqual(await look(w, pair, 1), [1, 'BROADCAST_WAITING']);
    for (let n = 2; n <= 21; n++) {
        if (n === 10) { pair.lose(); w.start(); pair = w.port(DATA, w.sender(1)); await w.go(1000); }
        assert.deepEqual(await look(w, pair, n, n - 1), [1, 'BROADCAST_WAITING'], String(n));
        assert.equal((await look(w, pair, 50 + n, n - 1))[0], 0, 'an answer is not followed twice');
    }
    assert.equal((await look(w, pair, 90, 21))[0], 0, 'the last one is not followed');
    assert.equal((await look(w, pair, 91))[0], 0, 'and not by the ordinary second request');
});
test('a look that finds the broadcast on air starts one reader, and nothing can follow it', async () => {
    const w = world(), on = w.answer, pair = w.port(DATA, w.sender(1)); w.answer = upcoming;
    await look(w, pair, 1); w.answer = on;
    assert.deepEqual(await look(w, pair, 2, 1), [1, 'OK']);
    assert.equal((await look(w, pair, 3, 2))[0], 0);
});
test('a later look needs that very answer: nothing else opens it', async () => {
    for (const code of ['IS_MODE_OTHER_VIDEO', 'IS_MODE_ACCESSOR', 'IS_MODE_INVALID', 'IS_MODE_ENDED', 'IS_MODE_DVR', 'IS_MODE_NOT_LIVE', 'IS_MODE_PLAYER_MISSING', 'IS_MODE_BROADCAST_MISSING', 'IS_MODE_MISSING', 'BROADCAST_WAITING', 'IS_WATCH_DATA_MISSING']) {
        const w = world(), pair = w.port(DATA, w.sender(1)); w.answer = () => ({ status: 'ERROR', code });
        assert.notEqual((await look(w, pair, 1))[1], 'BROADCAST_WAITING', code);
        assert.equal((await look(w, pair, 2, 1))[0], 0, code);
    }
    const w = world(), pair = w.port(DATA, w.sender(1)); w.answer = upcoming; await look(w, pair, 1);
    for (const change of [{ targetId: 'another' }, { sourceId: op(7) }, { waitedFrom: op(7) }, { waitedFrom: 'x' }, { waitedFrom: op(2) }, { sourceId: op(2) }, { cleanFrom: op(3) }, { discovery: true }, { predecessorId: op(3) }, { transitionFrom: op(3) }, { extra: 1 }])
        assert.equal((await look(w, pair, 2, 1, change))[0], 0, JSON.stringify(change));
    const other = w.port(DATA, w.sender(2));
    assert.equal((await look(w, other, 2, 1))[0], 0, 'another tab');
    assert.equal((await look(w, pair, 3))[0], 0, 'the ordinary second request');
    assert.deepEqual(await look(w, pair, 4, 1), [1, 'BROADCAST_WAITING'], 'the right one still can');
});
test('the word of a picture that may be left over is true or absent, goes to the look, and opens nothing', async () => {
    const w = world(), pair = w.port(DATA, w.sender(1)); w.answer = upcoming;
    for (const leftover of [false, null, 'true', 1, {}]) assert.equal((await look(w, pair, 1, undefined, { leftover }))[0], 0, String(leftover));
    assert.deepEqual(await look(w, pair, 1, undefined, { leftover: true }), [1, 'BROADCAST_WAITING']); assert.deepEqual(w.args, ['leftover']);
    assert.deepEqual(await look(w, pair, 2, 1), [1, 'BROADCAST_WAITING']); assert.equal(w.args, undefined);
    assert.equal((await look(w, pair, 3, 1, { leftover: true }))[0], 0, 'an answer is not followed twice');
    assert.equal((await look(w, pair, 4, undefined, { leftover: true }))[0], 0, 'and it is no other way in');
});
