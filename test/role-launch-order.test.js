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

test('of two comments, only a streamer or moderator behind an ordinary author goes ahead', () => {
    const preferred = ['owner', 'moderator'], ordinary = ['member', 'guest', 'OWNER', 'verified', '', null, undefined];
    for (const first of [...preferred, ...ordinary]) for (const second of [...preferred, ...ordinary]) {
        const expected = !preferred.includes(first) && preferred.includes(second) ? 'second' : 'first';
        assert.equal(choose(queueOf(item('first', first), item('second', second))).item.id, expected, `${first} / ${second}`);
    }
    const bare = pending.createPendingItem({ id: 'bare', enqueuedAt: 100, rendererType: TEXT, payload: {}, footprint: {} });
    assert.equal(choose(queueOf(bare, item('owner', 'owner'))).item.id, 'owner', 'an author without a role is an ordinary one');
});

test('the stream side is looked at first, wherever it waits, and only when it can start', () => {
    assert.equal(choose(queueOf(item('a', 'guest'), item('b', 'guest'), item('owner', 'owner'))).item.id, 'owner');
    const queue = () => queueOf(item('blocked', 'guest'), item('b', 'guest'), item('owner', 'owner'));
    assert.equal(choose(queue(), one => one.id !== 'blocked').item.id, 'owner', 'an unsafe one is not a candidate');
    assert.equal(choose(queue(), one => one.id !== 'owner').item.id, 'blocked', 'an unsafe owner is not chosen');
    // Neither the five comments nor the 800 ms of the usual scan hold for them.
    const late = queueOf(...Array.from({ length: 40 }, (_, i) => item(i, 'guest')), item('moderator', 'moderator', { at: 5000 }));
    assert.equal(choose(late).item.id, 'moderator');
});

test('three places for the stream side, the two oldest and one that goes around, and never more than ten looks', () => {
    for (let count = 1; count <= 31; count++) for (const paidAt of [4, 1]) {
        const roles = i => ['guest', 'owner', 'member', 'moderator'][i % 4];
        const queue = queueOf(...Array.from({ length: count }, (_, i) => item(i, roles(i), { type: i % 5 === paidAt ? PAID : TEXT })));
        const stream = queue.snapshot().filter(one => ['owner', 'moderator'].includes(one.payload.message.authorRole)).map(one => one.id), around = new Set();
        for (let look = 0; look < 40; look++) {
            const calls = [];
            assert.equal(choose(queue, one => { calls.push(one.id); return false; }), null);
            assert.ok(calls.length <= 10, `${count} waiting: ${calls.length}`); assert.equal(new Set(calls).size, calls.length, 'none twice in one look');
            assert.deepEqual(calls.slice(0, Math.min(2, stream.length)), stream.slice(0, 2));
            assert.ok(!calls.slice(Math.min(3, stream.length)).some(id => stream.includes(id)));
            if (stream.length > 2) around.add(calls[2]);
        }
        assert.deepEqual([...around].sort((a, b) => a - b), stream.slice(2), 'each of the others has its look');
        assert.equal(queue.snapshot().length, count);
    }
});

test('without a streamer or moderator, the scan and its limits are those of before', () => {
    for (let count = 1; count <= 31; count++) for (const blocked of [0, 3]) {
        const seen = role => {
            const calls = [], queue = queueOf(...Array.from({ length: count }, (_, i) => item(i, role(i), { type: i === 4 ? PAID : TEXT })));
            const chosen = choose(queue, one => { calls.push(one.id); return !blocked || one.id % blocked !== 0; });
            return { calls, chosen: chosen?.item.id, inspected: chosen?.inspectedCount };
        };
        assert.deepEqual(seen(i => i % 2 ? 'member' : 'OWNER'), seen(() => 'guest'));
    }
    assert.equal(choose(queueOf(item('guest', 'guest'), item('paid', 'guest', { at: 900, type: PAID }))).item.id, 'paid');
    assert.equal(choose(queueOf(item('guest', 'guest'), item('paid', 'guest', { at: 901, type: PAID }))).item.id, 'paid', 'the places for paid ones have no period');
});

test('a comment that is still held is not a candidate', () => {
    const held = pending.createPendingItem({ id: 'owner', enqueuedAt: 100, releaseAt: 500, rendererType: TEXT, payload: { message: { authorRole: 'owner' } }, footprint: {} });
    const queue = queueOf(item('guest', 'guest'), held);
    assert.equal(choose(queue, () => true, { now: 499 }).item.id, 'guest');
    assert.equal(choose(queue, () => true, { now: 500 }).item.id, 'owner');
});

test('after three in a row another comment goes, and then the stream side again', () => {
    const queue = queueOf(...Array.from({ length: 3 }, (_, i) => item('g' + i, i === 1 ? 'member' : 'guest')), item('paid', 'guest', { type: PAID }),
        ...Array.from({ length: 8 }, (_, i) => item('s' + i, i % 2 ? 'moderator' : 'owner')));
    const order = [];
    while (queue.snapshot().length) order.push(launch(queue));
    assert.deepEqual(order.map(id => id[0]).join(''), 'ssspsssgssgg');
    assert.deepEqual(order.filter(id => id[0] === 's'), ['s0', 's1', 's2', 's3', 's4', 's5', 's6', 's7'], 'the oldest of them first');
});

test('the stream side goes before paid comments, and does not wait for others that cannot start', () => {
    assert.equal(choose(queueOf(item('a', 'guest'), item('paid', 'guest', { type: PAID }), item('owner', 'owner'))).item.id, 'owner');
    const queue = queueOf(item('blocked', 'guest'), item('paid', 'guest', { type: PAID }), ...Array.from({ length: 6 }, (_, i) => item(i, 'owner')));
    const only = one => typeof one.id === 'number';
    for (let i = 0; i < 6; i++) assert.equal(launch(queue, only), i, 'the fourth and later ones too');
    assert.equal(choose(queue, only), null);
    assert.equal(launch(queue), 'paid');
    // A paid comment of a moderator is one of the stream side.
    assert.equal(choose(queueOf(item('paid', 'guest', { type: PAID }), item('paid-moderator', 'moderator', { type: PAID }))).item.id, 'paid-moderator');
});

test('a launch that did not happen and an old token change nothing', () => {
    const queue = queueOf(item('g', 'guest'), ...Array.from({ length: 5 }, (_, i) => item(i, 'owner')));
    const old = choose(queue), again = choose(queue);
    assert.equal(old.item.id, 0); assert.equal(again.item.id, 0);
    assert.equal(queue.confirmSuccessfulLaunch(old.token), false, 'the token of an earlier look is refused');
    for (let i = 0; i < 5; i++) { choose(queue); assert.equal(choose(queue, () => false), null); }
    assert.equal(launch(queue), 0); assert.equal(launch(queue), 1);
    const third = choose(queue);
    assert.equal(queue.confirmSuccessfulLaunch(third.token), true); assert.equal(queue.confirmSuccessfulLaunch(third.token), false);
    for (let i = 0; i < 3; i++) assert.equal(choose(queue).item.id, 'g', 'looks and refusals neither use nor give back the turn of the others');
    assert.equal(launch(queue), 'g'); assert.equal(launch(queue), 3);
});

test('one of the stream side that can never be placed leaves the queue as any other does', () => {
    const queue = queueOf(item('wide', 'moderator', { type: PAID }), item('g', 'guest'), item('owner', 'owner')), events = [];
    const chosen = choose(queue, one => one.id !== 'wide' || { discard: true, reason: 'UNREPRESENTABLE_SPECIAL' }, { onDiscard: event => events.push(event) });
    assert.equal(chosen.item.id, 'owner');
    assert.deepEqual(events, [{ reason: 'UNREPRESENTABLE_SPECIAL', count: 1, pendingCount: 2 }]);
    assert.equal(queue.confirmSuccessfulLaunch(chosen.token), true);
    assert.deepEqual(queue.snapshot().map(one => one.id), ['g']);
});

test('the full queue gives up ordinary comments, then paid ones, then the stream side', () => {
    const all = () => queueOf(item('owner', 'owner'), item('paid', 'guest', { type: PAID }), item('g', 'guest'), item('moderator', 'moderator'), item('member', 'member'), item('paid-2', 'member', { type: PAID }));
    assert.deepEqual(all().enforceHardCount(1).map(one => one.id), ['g', 'member', 'paid', 'paid-2', 'owner']);
    assert.deepEqual(all().enforceHardCount(0).map(one => one.id), ['owner', 'paid', 'g', 'moderator', 'member', 'paid-2'], 'a queue that is emptied gives up all in their order');
    assert.deepEqual(all().enforceHardCount(6), []);
    const queue = all();
    assert.deepEqual(queue.relieveSaturation(9).map(one => one.id), ['g', 'member'], 'a full picture takes neither paid ones nor the stream side');
    assert.deepEqual(queue.pruneStale(10101, 10000).length, 4, 'their age ends them all the same');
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
    assert.equal(launch(queue), 'owner-2');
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
    // That the others are asked after three in a row is checked at each launch by the fixture itself.
    for (const one of result.order) if (one.ahead) assert.match(one.role, /^(owner|moderator)$/);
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
    // The time that the stream side no longer waits is what the others wait, and no more of it.
    assert.ok(mean('with', 'ordinary') - mean('without', 'ordinary') < 35, 'the others wait a few hundredths of a second longer at most');
    // Paid ones go before ordinary ones by a rule of their own, which hides what the stream side costs. They are not worse off than before that rule: 600 ms then.
    assert.ok(mean('with', 'paid') < 600);
});

for (const mode of ['live', 'replay']) test(`busy ${mode} without paid comments: what the stream side gains costs all together no more than 2 %`, () => {
    const waits = [0, 0];
    for (let seed = 1; seed <= 8; seed++) {
        const comments = makeComments({ ...BUSY[mode], seed, paid: 0 });
        for (const showRole of [true, false]) for (const group of Object.values(run(comments, { mode, showRole }).groups)) waits[showRole ? 0 : 1] += (group.meanWait ?? 0) * group.shown;
    }
    assert.ok(waits[0] < waits[1] * 1.02, waits.join(' / '));
});

// With paid comments the sum of the waits is no limit, but it is written down with each run. A sum of the comments that were shown alone gets
// better when more of them are given up, so there is a second one in which a lost comment counts as one that waited to the very end.
for (const mode of ['live', 'replay']) for (const paid of [.02, .3]) test(`busy ${mode} with ${paid * 100} % paid comments: the sum of the waits for reference, and what is lost`, t => {
    const longest = mode === 'live' ? 10000 : 8000, sums = [0, 1].map(() => ({ shown: 0, withLost: 0, lost: 0, received: 0 }));
    for (let seed = 1; seed <= 2; seed++) {
        const comments = makeComments({ ...BUSY[mode], seed, paid });
        for (const showRole of [true, false]) {
            const result = run(comments, { mode, showRole }), sum = sums[showRole ? 0 : 1]; checkCounts(result, comments);
            for (const [role, group] of Object.entries(result.groups)) {
                const wait = (group.meanWait ?? 0) * group.shown; sum.shown += wait; sum.withLost += wait + group.dropped * longest; sum.lost += group.dropped; sum.received += group.received;
                if (showRole && /owner|moderator/.test(role)) assert.equal(group.dropped, 0, 'nothing of the stream side is lost');
            }
        }
    }
    const [now, without] = sums, more = key => `${((now[key] / without[key] - 1) * 100).toFixed(2)} %`;
    t.diagnostic(`sum of waits, shown comments alone: ${more('shown')}; with lost ones as the longest wait: ${more('withLost')}; lost ${now.lost} instead of ${without.lost} of ${now.received}`);
    assert.ok(now.lost - without.lost <= now.received * .02);
});

test('a streamer who writes without a pause does not hold the others back', () => {
    const comments = makeComments({ rate: 8, seconds: 60, seed: 3, streams: [{ from: 10000, to: 50000, role: 'owner', share: .5 }] });
    const [now, before] = [true, false].map(showRole => run(comments, { showRole }));
    checkCounts(now, comments); checkCounts(before, comments);
    assert.ok(now.ahead > 0);
    for (const role of ['member', 'guest']) {
        assert.equal(now.groups[role].shown, before.groups[role].shown);
    }
    // From the answer on, with the time over which the comments of a live chat are spread: that one is counted here too.
    const wait = (result, stream) => {
        const waits = result.order.filter(one => /owner|moderator/.test(one.role) === stream && !one.special).map(one => one.launchedAt - one.at);
        return waits.reduce((a, b) => a + b, 0) / waits.length;
    };
    assert.ok(wait(now, false) - wait(before, false) < 250, 'half of all comments are of the streamer here');
    assert.ok(wait(now, true) < wait(before, true) - 800);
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
