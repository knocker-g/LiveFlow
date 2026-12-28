const test = require('node:test');
const assert = require('node:assert/strict');
const {
    SEMANTIC_CLASSES,
    classifySemanticClass,
    createPendingItem,
    createSpecialPreferencePolicy,
    createFifoPolicy,
    createPendingQueue
} = require('../src/pending-selection.js');

function item(id, enqueuedAt, rendererType = 'liveChatTextMessageRenderer', footprint = { width: 100, height: 24 }) {
    return createPendingItem({ id, enqueuedAt, rendererType, payload: { id }, footprint });
}

function fill(queue, values) {
    values.forEach((value) => assert.equal(queue.enqueue(value), true));
}

function evaluate(queue, overrides = {}) {
    return queue.evaluate({
        scanDepth: 3,
        cohortMaximumItems: 3,
        cohortMaximumSpan: 50,
        isSafe: () => true,
        policy: createSpecialPreferencePolicy(),
        ...overrides
    });
}

function completionQueue(specialIds) {
    const queue = createPendingQueue();
    fill(queue, Array.from({ length: 31 }, (_, index) => item(index, 100,
        specialIds.includes(index) ? 'liveChatPaidMessageRenderer' : 'liveChatTextMessageRenderer')));
    return queue;
}

// After three paid launches in a row the usual scan alone decides, from the third place of its rotation on.
function usualScan(queue) {
    for (const id of ['x', 'y', 'z']) {
        assert.equal(queue.enqueue(item(id, 0, 'liveChatPaidMessageRenderer')), true);
        assert.equal(queue.confirmSuccessfulLaunch(evaluate(queue, { isSafe: candidate => candidate.id === id }).token), true);
    }
    return queue;
}
const usualQueue = specialIds => {
    const queue = usualScan(createPendingQueue());
    fill(queue, completionQueue(specialIds).snapshot());
    return queue;
};

test('up to three places for paid comments come first, none is looked at twice, and never more than ten are', () => {
    for (let count = 1; count <= 31; count++) for (const paid of [[0], [3, 9], [1, 2, 3, 4, 5, 6, 7, 8, 9]]) {
        const queue = createPendingQueue(), special = id => paid.includes(id), around = new Set();
        fill(queue, Array.from({ length: count }, (_, id) => item(id, 100, special(id) ? 'liveChatPaidMessageRenderer' : undefined)));
        const waiting = paid.filter(id => id < count);
        for (let look = 0; look < 40; look++) {
            const calls = [];
            assert.equal(evaluate(queue, { ...completionOptions, isSafe: one => { calls.push(one.id); return false; } }), null);
            assert.ok(calls.length <= 10); assert.equal(new Set(calls).size, calls.length);
            if (waiting.length) assert.equal(calls[0], waiting[0], 'without known colors the oldest one');
            if (waiting.length > 1) { assert.ok(special(calls[1])); around.add(calls[1]); }
        }
        assert.deepEqual([...around].sort((a, b) => a - b), waiting.slice(1), 'each of the others has its look');
        assert.equal(queue.snapshot().length, count);
    }
});

test('after three paid launches in a row an ordinary comment is asked with them, unless none waits', () => {
    const start = () => usualScan(createPendingQueue()), paid = id => item(id, 100, 'liveChatPaidMessageRenderer');
    const queue = start(); fill(queue, [item('a', 0), paid('late')]);
    // Outside of the period of the usual scan, so the older ordinary one goes. Then the places are there again.
    assert.equal(evaluate(queue, completionOptions).item.id, 'late', 'inside of the period a paid one still goes first');
    const chosen = evaluate(queue, { ...completionOptions, cohortMaximumSpan: 50 });
    assert.equal(chosen.item.id, 'a'); assert.equal(queue.confirmSuccessfulLaunch(chosen.token), true);
    fill(queue, [item('b', 100)]); assert.equal(evaluate(queue, { ...completionOptions, cohortMaximumSpan: 50 }).inspectedCount, 1);
    const only = start(); fill(only, [paid('p')]);
    assert.equal(evaluate(only).item.id, 'p');
});

const completionOptions = { scanDepth: 5, cohortMaximumItems: 5, cohortMaximumSpan: 800 };

test('cohort completion is conditional and preserves scanned SPECIAL tie order', () => {
    const queue = usualQueue([3, 1, 2]);
    const calls = [];
    const selected = evaluate(queue, { ...completionOptions, isSafe: candidate => { calls.push(candidate.id); return true; } });
    assert.deepEqual(calls, [3, 16, 29, 11, 24]);
    assert.equal(selected.item.id, 3);
    assert.equal(selected.inspectedCount, 5);
});

test('omitted SPECIAL candidates use enqueue order and stop at first safe candidate', () => {
    const queue = usualQueue([0, 1, 2]);
    const calls = [];
    const selected = evaluate(queue, { ...completionOptions, isSafe: candidate => {
        calls.push(candidate.id); return candidate.id !== 0;
    } });
    assert.deepEqual(calls, [3, 16, 29, 11, 24, 0, 1]);
    assert.equal(selected.item.id, 1);
    assert.equal(new Set(calls).size, calls.length);
    assert.equal(queue.snapshot().length, 31);
    assert.equal(queue.confirmSuccessfulLaunch(selected.token), true);
    assert.equal(queue.confirmSuccessfulLaunch(selected.token), false);
});

test('five supplementary checks preserve outside-cohort FIFO fallback with ten unique evaluations', () => {
    const queue = usualQueue([0, 1, 2, 3, 4]);
    for (let i = 0; i < 3; i++) assert.equal(evaluate(queue, { ...completionOptions, isSafe: () => false }), null);
    const calls = [];
    const selected = evaluate(queue, { ...completionOptions, isSafe: candidate => {
        calls.push(candidate.id); return candidate.semanticClass === SEMANTIC_CLASSES.NORMAL;
    } });
    assert.equal(calls.length, 10);
    assert.equal(new Set(calls).size, 10);
    assert.deepEqual(calls.slice(5), [0, 1, 2, 3, 4]);
    assert.equal(selected.item.id, Math.min(...calls.slice(0, 5)));
    assert.equal(selected.inspectedCount, 10);
    assert.equal(queue.snapshot().length, 31);
});

test('supplementary structural removal happens once after evaluation and preserves selection token', () => {
    const queue = completionQueue([1, 2]);
    const discarded = [];
    const selected = evaluate(queue, { ...completionOptions,
        isSafe: candidate => {
            assert.equal(queue.snapshot().length, 31);
            return candidate.id === 1 ? { discard: true, reason: 'UNREPRESENTABLE_SPECIAL' } : true;
        }, onDiscard: event => { assert.equal(queue.snapshot().length, 30); discarded.push(event); }
    });
    assert.equal(selected.item.id, 2);
    assert.deepEqual(discarded, [{ reason: 'UNREPRESENTABLE_SPECIAL', count: 1, pendingCount: 30 }]);
    assert.equal(queue.confirmSuccessfulLaunch(selected.token), true);
    assert.deepEqual(queue.snapshot().map(candidate => candidate.id), [0, ...Array.from({ length: 28 }, (_, i) => i + 3)]);
    evaluate(queue, { ...completionOptions, onDiscard: event => discarded.push(event) });
    assert.equal(discarded.length, 1);
});

test('completion does not expand the temporal cohort by age or item count', () => {
    for (const outside of ['age', 'count']) {
        const queue = usualScan(createPendingQueue());
        fill(queue, Array.from({ length: 31 }, (_, index) => item(index,
            outside === 'age' && index >= 1 ? 901 : 100,
            index === (outside === 'age' ? 1 : 6) ? 'liveChatPaidMessageRenderer' : 'liveChatTextMessageRenderer')));
        const calls = [];
        const selected = evaluate(queue, { ...completionOptions, isSafe: candidate => { calls.push(candidate.id); return true; } });
        assert.deepEqual(calls, [3, 16, 29, 11, 24]);
        assert.equal(selected.item.id, 3);
    }
});

test('oversized scan configuration cannot exceed the approved original five checks', () => {
    const queue = completionQueue([]);
    const calls = [];
    evaluate(queue, { ...completionOptions, scanDepth: 31, isSafe: candidate => { calls.push(candidate.id); return true; } });
    assert.equal(calls.length, 5);
});

test('semantic classification is limited to Super Chat and Super Sticker', () => {
    assert.equal(classifySemanticClass({ rendererType: 'liveChatPaidMessageRenderer' }), SEMANTIC_CLASSES.SPECIAL);
    assert.equal(classifySemanticClass({ rendererType: 'liveChatPaidStickerRenderer' }), SEMANTIC_CLASSES.SPECIAL);
    assert.equal(classifySemanticClass({ rendererType: 'liveChatMembershipItemRenderer', authorRole: 'OWNER' }), SEMANTIC_CLASSES.NORMAL);
});

test('FIFO policy selects the oldest safe candidate', () => {
    const queue = createPendingQueue();
    fill(queue, [item('a', 0), item('b', 1), item('c', 2)]);
    const selected = evaluate(queue, { policy: createFifoPolicy() });
    assert.equal(selected.item.id, 'a');
});

test('blocked head stays in place while bounded bypass selects a safe item', () => {
    const queue = createPendingQueue();
    fill(queue, [item('blocked', 0), item('safe', 1), item('later', 2)]);
    const selected = evaluate(queue, { isSafe: (candidate) => candidate.id !== 'blocked', policy: createFifoPolicy() });
    assert.equal(selected.item.id, 'safe');
    assert.deepEqual(queue.snapshot().map(({ id }) => id), ['blocked', 'safe', 'later']);
    assert.equal(queue.confirmSuccessfulLaunch(selected.token), true);
    assert.deepEqual(queue.snapshot().map(({ id }) => id), ['blocked', 'later']);
});

test('selector never inspects beyond SCAN_DEPTH', () => {
    const queue = createPendingQueue();
    fill(queue, Array.from({ length: 20 }, (_, index) => item(index, index)));
    let inspections = 0;
    const selected = evaluate(queue, { scanDepth: 4, isSafe: () => { inspections += 1; return false; } });
    assert.equal(selected, null);
    assert.equal(inspections, 4);
});

test('failed selection and failed confirmation do not advance successful sequence', () => {
    const queue = createPendingQueue();
    fill(queue, [item('a', 0), item('b', 1)]);
    assert.equal(evaluate(queue, { isSafe: () => false }), null);
    assert.equal(queue.successfulLaunchSequence(), 0);
    assert.equal(queue.confirmSuccessfulLaunch({}), false);
    assert.equal(queue.successfulLaunchSequence(), 0);
    const selected = evaluate(queue);
    assert.equal(queue.confirmSuccessfulLaunch(selected.token), true);
    assert.equal(queue.successfulLaunchSequence(), 1);
});

test('SPECIAL preference reaches the whole queue, and after three paid launches only the bounded temporal cohort', () => {
    const queue = createPendingQueue();
    fill(queue, [
        item('normal-head', 0),
        item('special-near', 10, 'liveChatPaidMessageRenderer'),
        item('normal-near', 20),
        item('special-outside', 200, 'liveChatPaidStickerRenderer')
    ]);
    assert.equal(evaluate(queue, { scanDepth: 4 }).item.id, 'special-near');

    const outsideQueue = createPendingQueue();
    fill(outsideQueue, [item('normal', 0), item('outside-special', 200, 'liveChatPaidMessageRenderer')]);
    assert.equal(evaluate(outsideQueue, { scanDepth: 2, cohortMaximumItems: 1 }).item.id, 'outside-special');
    const later = usualScan(createPendingQueue()); fill(later, outsideQueue.snapshot());
    assert.equal(evaluate(later, { scanDepth: 2, cohortMaximumItems: 1 }).item.id, 'normal');
});

test('stale drops are FIFO and ignore semantic class; hard-count drops take the oldest NORMAL first', () => {
    const stale = createPendingQueue();
    fill(stale, [item('old-special', 0, 'liveChatPaidMessageRenderer'), item('old-normal', 1), item('current', 90)]);
    assert.deepEqual(stale.pruneStale(100, 20).map(({ id }) => id), ['old-special', 'old-normal']);

    const bounded = createPendingQueue();
    fill(bounded, [item('special', 0, 'liveChatPaidStickerRenderer'), item('normal', 1), item('new', 2)]);
    assert.deepEqual(bounded.enforceHardCount(2).map(({ id }) => id), ['normal']);
});

test('saturation relief drops the oldest NORMAL before SPECIAL without changing emergency FIFO', () => {
    const mixed = createPendingQueue();
    fill(mixed, [
        item('special-oldest', 0, 'liveChatPaidMessageRenderer'),
        item('normal-oldest', 1),
        item('special-newer', 2, 'liveChatPaidStickerRenderer'),
        item('normal-newer', 3)
    ]);
    assert.deepEqual(mixed.relieveSaturation(1).map(({ id }) => id), ['normal-oldest']);
    assert.deepEqual(mixed.snapshot().map(({ id }) => id), ['special-oldest', 'special-newer', 'normal-newer']);

    const specialOnly = createPendingQueue();
    fill(specialOnly, [item('special-a', 0, 'liveChatPaidMessageRenderer'), item('special-b', 1, 'liveChatPaidStickerRenderer')]);
    assert.deepEqual(specialOnly.relieveSaturation(1), []);
    assert.equal(specialOnly.snapshot().length, 2);
});

test('capacity relief takes ordinary NORMAL only, never the stream side or SPECIAL', () => {
    const queue = createPendingQueue();
    const roles = ['owner', 'moderator', 'member', 'guest', 'UNKNOWN'];
    fill(queue, [item('special', 0, 'liveChatPaidMessageRenderer'), ...roles.map((role, index) =>
        createPendingItem({ id: role, enqueuedAt: index + 1, rendererType: 'liveChatTextMessageRenderer',
            payload: { message: { authorRole: role } }, footprint: { width: 50, height: 20 } }))]);
    assert.deepEqual(queue.relieveSaturation(5).map(({ id }) => id), ['member', 'guest', 'UNKNOWN']);
    assert.deepEqual(queue.snapshot().map(({ id }) => id), ['special', 'owner', 'moderator']);
    assert.deepEqual(queue.relieveSaturation(1), [], 'what is left stays until its age ends it');
});

test('items are neither aggregated nor deduplicated', () => {
    const queue = createPendingQueue();
    fill(queue, [item('same', 0), item('same', 1), item('same', 2)]);
    assert.equal(queue.snapshot().length, 3);
});

test('SPECIAL footprint metadata is preserved without normal-lane compression', () => {
    const footprint = { width: 320, height: 96, measuredKind: 'PAID_STICKER' };
    const special = item('special', 0, 'liveChatPaidStickerRenderer', footprint);
    assert.deepEqual(special.footprint, footprint);
    assert.notEqual(special.footprint.height, 24);
});

test('no safe candidate returns no-selection and preserves queue', () => {
    const queue = createPendingQueue();
    fill(queue, [item('a', 0), item('b', 1)]);
    assert.equal(evaluate(queue, { isSafe: () => false }), null);
    assert.deepEqual(queue.snapshot().map(({ id }) => id), ['a', 'b']);
});

test('rotating stride provides bounded repeated progress without starving blocked-head fixture', () => {
    const queue = createPendingQueue();
    fill(queue, Array.from({ length: 11 }, (_, index) => item(index, index)));
    const launched = [];
    for (let attempt = 0; attempt < 20 && queue.snapshot().length; attempt += 1) {
        const selected = evaluate(queue, {
            scanDepth: 3,
            cohortMaximumItems: 11,
            cohortMaximumSpan: 20,
            isSafe: (candidate) => candidate.id !== 0,
            policy: createFifoPolicy()
        });
        if (!selected) break;
        launched.push(selected.item.id);
        assert.equal(queue.confirmSuccessfulLaunch(selected.token), true);
    }
    assert.deepEqual(new Set(launched), new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));
    assert.deepEqual(queue.snapshot().map(({ id }) => id), [0]);
    assert.equal(queue.successfulLaunchSequence(), 10);
});

test('bounded bypass cursor escapes an entirely blocked scan without advancing successful sequence', () => {
    const queue = createPendingQueue();
    fill(queue, Array.from({ length: 11 }, (_, index) => item(index, index,
        index === 1 ? 'liveChatPaidMessageRenderer' : 'liveChatTextMessageRenderer')));
    // Block the cohort SPECIAL too: this remains a no-safe-selection rotation test.
    const initiallyBlocked = new Set();
    const first = evaluate(queue, {
        scanDepth: 3,
        cohortMaximumItems: 11,
        cohortMaximumSpan: 20,
        isSafe: (candidate) => { initiallyBlocked.add(candidate.id); return false; }
    });
    assert.equal(first, null);
    assert.equal(queue.successfulLaunchSequence(), 0);
    let selected = null;
    for (let attempt = 0; attempt < 11 && !selected; attempt += 1) {
        selected = evaluate(queue, {
            scanDepth: 3,
            cohortMaximumItems: 11,
            cohortMaximumSpan: 20,
            isSafe: (candidate) => !initiallyBlocked.has(candidate.id)
        });
    }
    assert.ok(selected);
    assert.equal(queue.successfulLaunchSequence(), 0);
    assert.equal(queue.confirmSuccessfulLaunch(selected.token), true);
    assert.equal(queue.successfulLaunchSequence(), 1);
});

test('structurally unrepresentable item is removed without masquerading as stale or blocking later items', () => {
    const queue = createPendingQueue();
    queue.enqueue(item('special-impossible', 0, 'liveChatPaidMessageRenderer'));
    queue.enqueue(item('normal', 1));
    const selection = queue.evaluate({
        scanDepth: 2,
        cohortMaximumItems: 2,
        cohortMaximumSpan: 10,
        isSafe: (candidate) => candidate.id === 'special-impossible' ? { discard: true, reason: 'UNREPRESENTABLE_SPECIAL' } : true,
        policy: createFifoPolicy()
    });
    assert.equal(selection.item.id, 'normal');
    assert.deepEqual(queue.snapshot().map(({ id }) => id), ['normal']);
    assert.equal(queue.successfulLaunchSequence(), 0);
});
