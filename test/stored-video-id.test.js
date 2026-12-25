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

test('the video ID of a hand-over to a new connection stays whether the reads start or not, and goes with the records of the page', async () => {
    for (const mode of ['replay', 'live']) for (const result of ['READY', 'DENIED', 'SOURCE_NOT_READY']) {
        const { w, s, check } = await handedOver(mode), name = mode + ' ' + result;
        assert.deepEqual(places(w).sort(), [...HANDED, ...DATA], name);
        assert.equal(await end(w, s, 2, result), 'COMMITTED', name);
        if (result === 'SOURCE_NOT_READY') {
            assert.deepEqual(places(w).sort(), [...HANDED, ...DATA], name);
            w.now += 1000;
            assert.equal(await check(3), 'COMMITTED', name);
            assert.equal(await end(w, s, 3, 'DENIED'), 'COMMITTED', name);
        }
        assert.deepEqual(places(w), HANDED, name);
        assert.equal(await nextStart(w, false), null);
        assert.deepEqual(places(w), HANDED, name + ': the page is still there');
        assert.equal(await nextStart(w, true), 1);
        assert.deepEqual(places(w), [], name);
    }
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
        ja: ['### 動画IDが残る場合', 'チャットの準備ができていなかった', 'まだ始まっていなかった', '切り替わりの途中だった', '情報が見つからなかった', '新しい接続へ引き継いだ', '最後まで見たあとに同じページで再生し直したとき', '自動でつなぎ直したとき | 引き継いだあと、読取りが始まっても、始まらなくても残る', '止まった | 自動では消えず'],
        en: ['### When a video ID stays', 'The chat was not ready', 'had not started', 'still changing over from the video before', 'No chat information was found', 'handed over to a new connection', 'watch one to the end and play it again in the same page', 'made again by itself | It stays after the hand-over, whether the reads start or not', 'closed | Not by itself']
    };
    for (const [language, words] of Object.entries(said)) {
        const text = fs.readFileSync(path.join(__dirname, '../docs/release/PRIVACY.' + language + '.md'), 'utf8');
        for (const word of words) assert.ok(text.includes(word), language + ': ' + word);
        assert.doesNotMatch(text, /だけは、動画ID|video ID stays only/);
    }
});
