const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/chat-read-core.js');
const fs = require('node:fs');
const vm = require('node:vm');
const baseline = require('./fixtures/temporal-selector-legacy');
test('untouched displayable Accounting helper remains executable after accidental-insertion correction', () => {
    assert.deepEqual(core.summarizeReplayDisplayableAccounting([
        { replayOffsetMsec: -1000 }, { replayOffsetMsec: 0 }, { replayOffsetMsec: 5000 }
    ], 0), { count: 3, before: 1, due: 1, future: 1 });
});

function input() {
    const reads = [];
    const make = (id, offset) => ({ get id() { reads.push(['id', id]); return id; },
        get replayOffsetMsec() { reads.push(['offset', offset]); return offset; } });
    const repeated = make('', 4000);
    return { reads, messages: [make('due', 0), make('same', 6000), make('same', 7000),
        repeated, repeated, make('invalid', NaN), make('before', -1000), make('tie', 4000)] };
}
test('actual observed Temporal traversal distinguishes repeated input slots and preserves reads/results', () => {
    const a = input(), b = input(), legacy = input(), trace = core.createReplayTemporalTrace();
    const expected = baseline.selectBoundedReplayDueMessages(a.messages, 0, 0, 2);
    const ordinary = core.selectBoundedReplayDueMessages(legacy.messages, 0, 0, 2);
    const actual = core.selectReplayTemporalWithTrace(b.messages, 0, 0, 2, trace);
    assert.deepEqual(b.reads, a.reads);
    assert.deepEqual(legacy.reads, a.reads);
    assert.equal(ordinary.pending[0], legacy.messages[3]);
    for (const key of ['due', 'pending', 'filtered', 'deduplicatedItems', 'capacityDroppedItems']) {
        assert.deepEqual(actual[key].map(m => b.messages.indexOf(m)), expected[key].map(m => a.messages.indexOf(m)));
    }
    assert.equal(actual.pending[0], b.messages[3]); assert.equal(actual.pending[1], b.messages[4]);
    assert.deepEqual(trace.snapshot().pending, [3, 4]);
    assert.deepEqual(trace.snapshot().slots, ['DUE', 'CAPACITY_DROPPED', 'DEDUPLICATED', 'FUTURE', 'FUTURE', 'FILTERED', 'FILTERED', 'CAPACITY_DROPPED']);
    assert.equal(trace.snapshot().state, 'COMPLETE');
});
test('Temporal trace preserves original exception without successful tail evidence', () => {
    const marker = new Error('offset'), trace = core.createReplayTemporalTrace();
    const values = [{ id: 'first', replayOffsetMsec: 0 }, { id: 'bad', get replayOffsetMsec() { throw marker; } }];
    assert.throws(() => core.selectReplayTemporalWithTrace(values, 0, 0, 1, trace), e => e === marker);
    assert.equal(trace.snapshot().state, 'UNKNOWN');
    assert.throws(() => core.selectReplayTemporalWithTrace(values, 0, 0, 1, trace), /INVALID_TEMPORAL_TRACE/);
});
test('original comparator getter exception and partial read prefix stay identical', () => {
    function make() {
        const reads = [], marker = new Error('sort');
        const message = id => {
            let calls = 0;
            return { id, get replayOffsetMsec() { reads.push(id); if (++calls === 2) throw marker; return 5000; } };
        };
        return { values: [message('a'), message('b')], reads, marker };
    }
    const a = make(), b = make(), trace = core.createReplayTemporalTrace();
    assert.throws(() => baseline.selectBoundedReplayDueMessages(a.values, 0, 0, 2), e => e === a.marker);
    assert.throws(() => core.selectReplayTemporalWithTrace(b.values, 0, 0, 2, trace), e => e === b.marker);
    assert.deepEqual(b.reads, a.reads); assert.equal(trace.snapshot().state, 'UNKNOWN');
});
test('private Temporal trace overflow does not alter selection or expose a browser observer API', () => {
    const messages = Array.from({ length: 1025 }, (_, i) => ({ id: String(i), replayOffsetMsec: 5000 + i }));
    const t = core.createReplayTemporalTrace();
    assert.deepEqual(core.selectReplayTemporalWithTrace(messages, 0, 0, 100, t), core.selectBoundedReplayDueMessages(messages, 0, 0, 100));
    assert.equal(t.snapshot().state, 'UNKNOWN'); assert.ok(t.snapshot().slots.length <= 1024);
    const window = {};
    vm.runInNewContext(fs.readFileSync(require.resolve('../src/chat-read-core.js'), 'utf8'), { window, URL });
    assert.equal(window.LiveFlowChatReadCore.createReplayTemporalTrace, undefined);
    assert.deepEqual(core.selectBoundedReplayDueMessages(messages, 0, 0, 100, 250, {}), core.selectBoundedReplayDueMessages(messages, 0, 0, 100));
});
