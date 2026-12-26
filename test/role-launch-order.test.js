const test = require('node:test');
const assert = require('node:assert/strict');
const pending = require('../src/pending-selection.js');
const { makeComments, run } = require('./fixtures/role-launch-order.js');

const OPTIONS = { scanDepth: 5, cohortMaximumItems: 5, cohortMaximumSpan: 800 };
const TEXT = 'liveChatTextMessageRenderer', PAID = 'liveChatPaidMessageRenderer';
const item = (id, authorRole, { at = 100, type = TEXT } = {}) => pending.createPendingItem({ id, enqueuedAt: at, rendererType: type,
    payload: { message: { authorRole } }, footprint: { width: 100, height: 24 } });
function queueOf(...items) {
    const queue = pending.createPendingQueue();
    for (const one of items) assert.equal(queue.enqueue(one), true);
    return queue;
}
const choose = (queue, isSafe = () => true, more = {}) => queue.evaluate({ ...OPTIONS, policy: pending.createSpecialPreferencePolicy(), isSafe, ...more });
function launch(queue, ...rest) {
    const chosen = choose(queue, ...rest);
    assert.equal(queue.confirmSuccessfulLaunch(chosen.token), true);
    return chosen.item.id;
}

test('only a streamer or moderator behind an ordinary author goes ahead', () => {
    const preferred = ['owner', 'moderator'], ordinary = ['member', 'guest', 'OWNER', 'verified', '', null, undefined];
    for (const first of [...preferred, ...ordinary]) for (const second of [...preferred, ...ordinary]) {
        const expected = !preferred.includes(first) && preferred.includes(second) ? 'second' : 'first';
        assert.equal(choose(queueOf(item('first', first), item('second', second))).item.id, expected, `${first} / ${second}`);
    }
    const bare = pending.createPendingItem({ id: 'bare', enqueuedAt: 100, rendererType: TEXT, payload: {}, footprint: {} });
    assert.equal(choose(queueOf(bare, item('owner', 'owner'))).item.id, 'owner', 'an author without a role is an ordinary one');
});

test('only the first two safe candidates of the usual scan are compared', () => {
    assert.equal(choose(queueOf(item('a', 'guest'), item('b', 'guest'), item('owner', 'owner'))).item.id, 'a', 'the third one never passes two');
    const queue = () => queueOf(item('blocked', 'guest'), item('b', 'guest'), item('owner', 'owner'));
    assert.equal(choose(queue(), one => one.id !== 'blocked').item.id, 'owner', 'an unsafe one is not a candidate');
    assert.equal(choose(queue(), one => one.id !== 'owner').item.id, 'blocked', 'an unsafe owner is not chosen');
});

test('the same comments are examined in the same order with and without roles', () => {
    for (let count = 1; count <= 31; count++) for (const blocked of [0, 3]) {
        const seen = roles => {
            const calls = [], queue = queueOf(...Array.from({ length: count }, (_, i) => item(i, roles ? ['guest', 'owner', 'member', 'moderator'][i % 4] : 'guest',
                { type: i === 4 ? PAID : TEXT })));
            const chosen = choose(queue, one => { calls.push(one.id); return !blocked || one.id % blocked !== 0; });
            return { calls, inspected: chosen?.inspectedCount, left: queue.snapshot().map(one => one.id) };
        };
        assert.deepEqual(seen(true), seen(false), `${count} waiting`);
        assert.ok(seen(true).calls.length <= 10);
    }
});

test('the period of 800 ms and of five comments stays the limit', () => {
    assert.equal(choose(queueOf(item('guest', 'guest'), item('owner', 'owner', { at: 900 }))).item.id, 'owner');
    assert.equal(choose(queueOf(item('guest', 'guest'), item('owner', 'owner', { at: 901 }))).item.id, 'guest');
    // Six waiting comments are scanned as 0, 5, 4, 3, 2. The sixth is outside the period although it is the second one seen.
    const six = place => queueOf(...Array.from({ length: 6 }, (_, i) => item(i, i === place ? 'owner' : 'guest')));
    assert.equal(choose(six(5)).item.id, 0);
    assert.equal(choose(six(4)).item.id, 4);
    const outside = queueOf(item('blocked', 'guest', { at: 0 }), item('guest', 'guest', { at: 5000 }), item('owner', 'owner', { at: 5001 }));
    assert.equal(choose(outside, one => one.id !== 'blocked').item.id, 'guest', 'outside the period the oldest one goes, as before');
});

test('a comment that is still held is not a candidate', () => {
    const held = pending.createPendingItem({ id: 'owner', enqueuedAt: 100, releaseAt: 500, rendererType: TEXT, payload: { message: { authorRole: 'owner' } }, footprint: {} });
    const queue = queueOf(item('guest', 'guest'), held);
    assert.equal(choose(queue, () => true, { now: 499 }).item.id, 'guest');
    assert.equal(choose(queue, () => true, { now: 500 }).item.id, 'owner');
});

test('after one went ahead, the next ordinary launch takes the usual order', () => {
    const roles = { a: 'guest', o1: 'owner', o2: 'moderator', o3: 'owner', b: 'member' };
    const queue = queueOf(...Object.entries(roles).map(([id, role]) => item(id, role)));
    const usual = queueOf(...Object.keys(roles).map(id => item(id, 'guest')));
    const order = [], first = launch(queue);
    order.push(first); assert.equal(first, 'o1');
    launch(usual);
    while (queue.snapshot().length) {
        const candidates = [], policy = pending.createSpecialPreferencePolicy();
        const chosen = queue.evaluate({ ...OPTIONS, isSafe: () => true, policy: { select(list, turn) { candidates.push(turn, list[0].item.id); return policy.select(list, turn); } } });
        assert.equal(candidates[0], order.length !== 1, 'the turn is off for exactly one ordinary launch');
        if (order.length === 1) assert.equal(chosen.item.id, candidates[1]);
        queue.confirmSuccessfulLaunch(chosen.token); order.push(chosen.item.id);
    }
    assert.deepEqual([...order].sort(), Object.keys(roles).sort());
});

test('a paid comment keeps its place and does not give the turn back', () => {
    const queue = queueOf(item('a', 'guest'), item('owner', 'owner'));
    assert.equal(launch(queue), 'owner');
    queue.enqueue(item('paid-1', 'guest', { type: PAID })); queue.enqueue(item('paid-2', 'owner', { type: PAID }));
    assert.match(launch(queue), /^paid-/); assert.match(launch(queue), /^paid-/);
    queue.enqueue(item('owner-2', 'owner'));
    const turns = [], policy = pending.createSpecialPreferencePolicy();
    const look = () => queue.evaluate({ ...OPTIONS, isSafe: () => true, policy: { select(list, turn) { turns.push(turn); return policy.select(list, turn); } } });
    assert.equal(queue.confirmSuccessfulLaunch(look().token), true);
    queue.enqueue(item('b', 'guest')); look();
    assert.deepEqual(turns, [false, true]);
    assert.equal(choose(queueOf(item('a', 'guest'), item('owner', 'owner'), item('paid', 'guest', { type: PAID }))).item.id, 'paid');
});

test('a launch that did not happen and an old token change nothing', () => {
    const queue = queueOf(item('a', 'guest'), item('owner', 'owner'), item('b', 'guest'));
    const old = choose(queue), again = choose(queue);
    assert.equal(old.item.id, 'owner'); assert.equal(again.item.id, 'owner', 'a refused launch leaves the turn');
    assert.equal(queue.confirmSuccessfulLaunch(old.token), false, 'the token of an earlier look is refused');
    // An empty look moves the start of the usual scan by one. After three of them it is at the first comment again.
    for (let i = 0; i < 3; i++) assert.equal(choose(queue, () => false), null);
    const latest = choose(queue);
    assert.equal(latest.item.id, 'owner', 'neither a refusal, an old token nor an empty look used the turn');
    assert.equal(queue.confirmSuccessfulLaunch(latest.token), true);
    assert.equal(queue.confirmSuccessfulLaunch(latest.token), false);
    queue.enqueue(item('owner-2', 'owner'));
    const turns = [];
    const note = { select(list, turn) { turns.push(turn); return list[0]; } };
    queue.evaluate({ ...OPTIONS, isSafe: () => true, policy: note });
    const refused = queue.evaluate({ ...OPTIONS, isSafe: () => true, policy: note });
    assert.deepEqual(turns, [false, false], 'an ordinary launch that did not happen does not give the turn back');
    queue.confirmSuccessfulLaunch(refused.token);
    queue.evaluate({ ...OPTIONS, isSafe: () => true, policy: note });
    assert.equal(turns[2], true);
});

test('the comments of a page that is left take their choice with them, and each queue has its own turn', () => {
    const owner = { document: 'd', stream: 1, target: 'made-up', lifecycle: 0, revision: 0 };
    const owned = (id, authorRole) => pending.createPendingItem({ id, enqueuedAt: 100, rendererType: TEXT, footprint: {},
        payload: { message: { authorRole }, pendingOwner: owner } });
    const queue = queueOf(owned('a', 'guest'), owned('owner', 'owner'));
    const chosen = choose(queue);
    assert.equal(queue.removePendingOwner(owner).removed.length, 2);
    assert.equal(queue.confirmSuccessfulLaunch(chosen.token), false);
    queue.enqueue(owned('b', 'guest')); queue.enqueue(owned('owner-2', 'owner'));
    assert.equal(launch(queue), 'owner-2', 'the removed choice did not use the turn');
    assert.equal(launch(queueOf(item('a', 'guest'), item('owner', 'owner'))), 'owner');
});

// Below: the whole Scheduler with the settings of the product. Without roles it launches exactly as it did before they counted.
const BUSY = { live: { rate: 8, seconds: 40 }, replay: { rate: 6, seconds: 40, every: 1000 } };
const total = (result, key) => Object.values(result.groups).reduce((sum, group) => sum + group[key], 0);
function checkCounts(result, comments) {
    assert.equal(result.unaccounted, 0); assert.equal(result.waiting, 0);
    assert.ok(result.mostEvaluations <= 10);
    assert.equal(total(result, 'dropped'), Object.values(result.drops).reduce((a, b) => a + b, 0));
    assert.equal(total(result, 'shown') + total(result, 'dropped'), comments.length);
    let turn = true;
    for (const one of result.order.filter(entry => !entry.special)) {
        if (one.ahead) { assert.ok(turn, 'never two in a row'); assert.match(one.role, /^(owner|moderator)$/); }
        turn = !one.ahead;
    }
}

for (const mode of ['live', 'replay']) test(`busy ${mode}: the streamer and moderators wait less, and nobody loses a comment`, () => {
    const sums = { with: {}, without: {} };
    let ahead = 0;
    for (let seed = 1; seed <= 4; seed++) {
        const comments = makeComments({ ...BUSY[mode], seed });
        for (const key of ['with', 'without']) {
            const result = run(comments, { mode, showRole: key === 'with' });
            checkCounts(result, comments);
            assert.equal(total(result, 'dropped'), 0);
            if (key === 'with') ahead += result.ahead; else assert.equal(result.ahead, 0);
            for (const [role, group] of Object.entries(result.groups)) {
                const kind = role === 'special' ? 'paid' : /owner|moderator/.test(role) ? 'preferred' : 'ordinary';
                const sum = sums[key][kind] ??= { wait: 0, shown: 0 };
                sum.wait += (group.meanWait ?? 0) * group.shown; sum.shown += group.shown;
            }
        }
    }
    const mean = (key, kind) => sums[key][kind].wait / sums[key][kind].shown;
    assert.ok(ahead > 0);
    assert.ok(mean('with', 'preferred') < mean('without', 'preferred') * .85);
    assert.ok(mean('with', 'ordinary') - mean('without', 'ordinary') < 25, 'the others wait a few hundredths of a second longer at most');
});

test('a streamer who writes without a pause does not hold the others back', () => {
    const comments = makeComments({ rate: 8, seconds: 60, seed: 3, streams: [{ from: 10000, to: 50000, role: 'owner', share: .5 }] });
    const [now, before] = [true, false].map(showRole => run(comments, { showRole }));
    checkCounts(now, comments); checkCounts(before, comments);
    assert.ok(now.ahead > 0);
    for (const role of ['member', 'guest']) {
        assert.equal(now.groups[role].shown, before.groups[role].shown);
        assert.ok(now.groups[role].meanWait - before.groups[role].meanWait < 50);
    }
});

test('above the limit of the screen the counts close and the drops stay the same rule', () => {
    const comments = makeComments({ rate: 20, seconds: 40, seed: 2, paid: .05 });
    const [now, before] = [true, false].map(showRole => run(comments, { showRole }));
    checkCounts(now, comments); checkCounts(before, comments);
    assert.ok(now.drops.overflow > 0 && now.drops.expired > 0);
    assert.equal(now.drops.saturation, 0);
    assert.ok(Math.abs(now.launches.length - before.launches.length) <= before.launches.length * .02);
});

test('refused launches in between lose no comment and no turn', () => {
    const comments = makeComments({ ...BUSY.replay, seed: 5 });
    let attempt = 0;
    const result = run(comments, { mode: 'replay', launchFails: () => ++attempt % 3 === 0 });
    assert.ok(result.refused > 50 && result.ahead > 0);
    checkCounts(result, comments);
});

test('without a streamer or moderator, the launches are the same to the millisecond and the lane', () => {
    const comments = makeComments({ ...BUSY.live, seed: 7, shares: { owner: 0, moderator: 0, member: .4 } });
    assert.deepEqual(run(comments).launches, run(comments, { showRole: false }).launches);
});
