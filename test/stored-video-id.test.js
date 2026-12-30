'use strict';
// Where the ledger keeps a video ID, for how long, and that both privacy texts say so.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { op, world, visit } = require('./fixtures/authority-world.js');
const { createPersistentStore } = require('../src/read-ledger-store.js');
const ID = 'made-up-video-id', route = { tabId: 1, frameId: 0, documentId: '1'.padStart(32, 'd') }, current = () => true;
const has = value => JSON.stringify(value).includes(ID);
const places = w => [...w.db.rows()].filter(has).map(([, row]) => row.kind + '.' + Object.keys(row).filter(key => has(row[key])));
const store = (w, incarnation = 'one', session = 'first') => createPersistentStore({ indexedDB: w.db.indexedDB, now: () => w.now, incarnation, session: () => session });
const ask = (s, n, more = {}) => s.data({ route, operationId: op(n), sourceId: op(1), targetId: ID, current, ...more });
const end = (w, s, n, result) => s.finishData({ route, operationId: op(n), result, completedAt: w.now });
const nextStart = (w, gone) => store(w, 'two', 'second').dropEndedDocuments('second', async () => gone);
const DATA = ['DATA.targetId'];

// The answers after which one more check of the same video may follow, and what the request for it carries.
const FOLLOWED = { SOURCE_NOT_READY: {}, BROADCAST_WAITING: { waitedFrom: op(1) }, PREDECESSOR_TARGET_LAG: { allowPredecessorLag: true }, SOURCE_DISCOVERY_ABSENCE: { allowDiscovery: true } };

test('the video ID goes with the end of a check that is not followed', async () => {
    for (const result of ['READY', 'DENIED']) {
        const w = world(), s = store(w);
        assert.equal(await ask(s, 1), 'COMMITTED');
        assert.deepEqual(places(w), DATA, 'while the check runs');
        assert.equal(await end(w, s, 1, result), 'COMMITTED');
        assert.deepEqual(places(w), [], result);
    }
});

test('the video ID of a check that may be followed stays until the next check, or goes with the records of the page', async () => {
    for (const [result, more] of Object.entries(FOLLOWED)) {
        let w = world(), s = store(w);
        await ask(s, 1); await end(w, s, 1, result);
        assert.deepEqual(places(w), DATA, result);
        w.now += 100;
        assert.equal(await ask(s, 2, more), 'COMMITTED', result);
        assert.equal([...w.db.rows()].filter(has).every(([, row]) => row.generation === op(2)), true, 'the first record lost it');
        await end(w, s, 2, 'READY');
        assert.deepEqual(places(w), [], result);
        w = world(); s = store(w);
        await ask(s, 1); await end(w, s, 1, result);
        assert.equal(await nextStart(w, false), null);
        assert.deepEqual(places(w), DATA, 'the page is still there');
        assert.equal(await nextStart(w, true), 1);
        assert.deepEqual(places(w), [], result);
    }
});

test('the video ID of a check that was cut off stays, also after the page is gone', async () => {
    const w = world();
    await ask(store(w), 1);
    const later = store(w, 'two', 'second');
    for (const held of await later.holders()) assert.equal(await later.releaseGone(held.key), 'RELEASED');
    assert.equal(await nextStart(w, true), 0);
    assert.deepEqual(places(w), DATA);
});

// The reads of a page are handed over to a new connection: after a broken one, and also when an archive is played again after its end.
// The ledger sees no difference between the two, and does not leave out live streams. Up to the first check of the start after the hand-over.
async function handedOver(mode) {
    const w = world(), answer = w.answer;
    w.answer = target => ({ ...answer(target), mode });
    const v = await visit(w, 1, 1), key = v.read(1), s = store(w), binding = 'b'.repeat(32);
    await v.ledger.claim({ key }); await v.ledger.beforeDispatch({ key }); v.ledger.markInvocation(key); await v.ledger.settle({ key, delay: 1000 });
    const row = kind => [...w.db.rows()].find(([, r]) => r.kind === kind)[1], old = row('R6_TRANSPORT');
    assert.equal(old.policy, mode === 'live' ? 'LIVE_READ' : 'REPLAY_R6');
    assert.equal(await s.sealAuthenticatedClosure(route, op(1), { epoch: old.epoch, binding: old.binding, verifier: row('D26_COVERAGE').closureVerifier, dataBinding: binding, current }), 'COMMITTED');
    assert.equal(await s.successorIntake(route, op(1), { kind: 'ADMIT', binding, operation: op(2), current }), 'COMMITTED');
    assert.deepEqual(places(w), [], 'nothing before the check');
    const check = (n, more) => ask(s, n, { sourceId: op(2), cleanFrom: op(1), cleanAdmission: binding, ...more });
    // Another Worker first waits out the pause that the former one left.
    assert.equal(await check(2), 'DATA_CADENCE_WAIT');
    w.now += 1000;
    assert.equal(await check(2), 'COMMITTED');
    return { w, s, check };
}
const HANDED = ['D26_COVERAGE.cleanParent'];

const KEY = 'A'.repeat(122) + '==';
const enroll = (s, n, policy) => s.enrollTransport({ route, generation: op(n), policy, binding: 'c'.repeat(32), verifier: KEY, closureVerifier: KEY, handoffVerifier: policy === 'REPLAY_R6' ? KEY : null, current });

test('the video ID of a hand-over goes with the last check that can compare it', async () => {
    for (const mode of ['replay', 'live']) for (const [result, second, step] of [['READY'], ['DENIED'], ['SOURCE_DISCOVERY_ABSENCE'], ['PREDECESSOR_TARGET_LAG'], ['BROADCAST_WAITING'],
        ['SOURCE_NOT_READY', 'DENIED'], ['SOURCE_NOT_READY', 'SOURCE_NOT_READY'], ['SOURCE_NOT_READY', 'READY', 'enroll'], ['SOURCE_NOT_READY', 'READY', 'revoke']]) {
        const { w, s, check } = await handedOver(mode), name = [mode, result, second, step].join(' ');
        assert.deepEqual(places(w).sort(), [...HANDED, ...DATA], name);
        assert.equal(await end(w, s, 2, result), 'COMMITTED', name);
        // What may be followed keeps the ID in the record of the check, as without a hand-over.
        if (result !== 'SOURCE_NOT_READY') { assert.deepEqual(places(w), Object.hasOwn(FOLLOWED, result) ? DATA : [], name); continue; }
        assert.deepEqual(places(w).sort(), [...HANDED, ...DATA], name);
        w.now += 1000;
        assert.equal(await check(3), 'COMMITTED', name);
        assert.equal(await s.cleanChildCurrent({ route, sourceId: op(2), targetId: ID, operationId: op(3), cleanFrom: op(1), state: 'RESERVED', current }), 'COMMITTED', name);
        assert.equal(await end(w, s, 3, second), 'COMMITTED', name);
        if (second === 'READY') {
            assert.deepEqual(places(w), HANDED, name);
            assert.equal(await s.cleanChildCurrent({ route, sourceId: op(2), targetId: ID, operationId: op(3), cleanFrom: op(1), state: 'READY', current }), 'COMMITTED', name);
            assert.equal(await (step === 'enroll' ? enroll(s, 3, mode === 'live' ? 'LIVE_READ' : 'REPLAY_R6') : s.revokeTransport({ route, generation: op(3), current })), 'COMMITTED', name);
        }
        assert.deepEqual(places(w), [], name);
        w.now += 5000;
        assert.notEqual(await check(4), 'COMMITTED', name + ': there is no third check');
    }
});

test('an open hand-over that nothing follows goes with the records of the page, also one of the version before', async () => {
    const { w, s } = await handedOver('replay');
    await end(w, s, 2, 'SOURCE_NOT_READY');
    assert.equal(await nextStart(w, false), null);
    assert.deepEqual(places(w).sort(), [...HANDED, ...DATA]);
    assert.equal(await nextStart(w, true), 1);
    assert.deepEqual(places(w), []);
});

test('the video ID of a hand-over whose check was cut off stays, also after the page is gone', async () => {
    const { w } = await handedOver('replay'), later = store(w, 'two', 'second');
    for (const held of await later.holders()) assert.equal(await later.releaseGone(held.key), 'RELEASED');
    assert.equal(await nextStart(w, true), 0);
    assert.deepEqual(places(w).sort(), [...HANDED, ...DATA]);
});

test('the mark of the browser session holds no video ID', async () => {
    const w = world(); w.target = ID;
    await visit(w, 1, 1);
    assert.deepEqual(Object.keys(w.session), ['liveFlowSession']);
    assert.equal(has(w.session), false);
});

test('both privacy texts name every case in which a video ID stays, and when it goes', () => {
    const said = {
        ja: ['### 動画IDが残る場合', 'チャットの準備ができていなかった', 'まだ始まっていなかった', '切り替わりの途中だった', '情報が見つからなかった', '新しい接続へ引き継いだとき、チャットの準備ができていなかった | 同じ動画を次に確かめ終わったとき', '止まった | 自動では消えず'],
        en: ['### When a video ID stays', 'The chat was not ready', 'had not started', 'still changing over from the video before', 'No chat information was found', 'handed over to a new connection inside the extension, and the chat was not ready | When the next check of the same video ends', 'closed | Not by itself']
    };
    for (const [language, words] of Object.entries(said)) {
        const text = fs.readFileSync(path.join(__dirname, '../docs/release/PRIVACY.' + language + '.md'), 'utf8');
        for (const word of words) assert.ok(text.includes(word), language + ': ' + word);
        assert.doesNotMatch(text, /だけは、動画ID|video ID stays only/);
    }
});
