const test = require('node:test');
const assert = require('node:assert/strict');
const { prove } = require('../src/normal-overlap-policy.js');
const { CURRENT } = require('../src/phase5-tuning.js');
const { segmentGraphemes } = require('../src/overlay-core.js');

const policy = CURRENT.normalOverlapPolicy, allowances = Object.values(CURRENT.collisionAllowances);
const box = more => ({ x: 1280, y: 0, width: 300, height: 32, velocity: 200, exitX: 0, surfaceRight: 1280, semanticClass: 'NORMAL', snapshotAt: 5, occlusionHistoryKnown: true, occlusionEpisodes: Object.freeze([]), ...more });
const freeze = list => Object.freeze(list.map(Object.freeze));

test('an answer that is given again is the one that is worked out', () => {
    let seed = 11;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const reasons = new Set();
    for (let round = 0; round < 400; round++) {
        const running = Array.from({ length: Math.floor(next() * 16) }, () => box({ x: 1280 - next() * 1700, y: Math.floor(next() * 12) * 16, width: 60 + next() * 700, velocity: 120 + next() * 220,
            semanticClass: next() < .1 ? 'SPECIAL' : 'NORMAL', occlusionHistoryKnown: next() < .9, occlusionEpisodes: next() < .4 ? Object.freeze([Object.freeze([4 + next(), 5 + next()])]) : Object.freeze([]) }));
        if (running.length && next() < .05) running[0].exitX = next() < .5 ? NaN : 3;
        const open = running.map(r => ({ ...r })), fixed = freeze(running), places = Array.from({ length: 5 }, () => Object.freeze(box({ y: Math.floor(next() * 12) * 16, width: 60 + next() * 700, velocity: 120 + next() * 220 })));
        for (const allowance of allowances) for (const relax of [true, false]) for (let again = 0; again < 2; again++) for (const place of places) {
            const expected = prove({ ...place }, open, allowance, policy, relax);
            assert.deepEqual(prove(place, fixed, allowance, policy, relax), expected);
            reasons.add(expected.reason);
        }
    }
    assert.ok(reasons.has('SAFE') && reasons.has('INVALID_OVERLAP_GEOMETRY') && reasons.size >= 6, [...reasons].join());
});

test('the same question about things that cannot change is worked out once, any other question again', () => {
    let reads = 0;
    const counted = () => Object.freeze(Object.defineProperty(box({ x: 900 }), 'width', { enumerable: true, get() { reads++; return 300; } }));
    const active = freeze([counted()]), place = Object.freeze(box()), [first, second] = allowances;
    const looked = run => { const before = reads; run(); return reads > before; };
    assert.equal(looked(() => prove(place, active, first, policy)), true);
    assert.equal(looked(() => prove(place, active, first, policy)), false);
    assert.equal(looked(() => prove(place, active, second, policy)), true, 'another allowance');
    assert.equal(looked(() => prove(place, active, second, policy, false)), true, 'another rule of the density');
    assert.equal(looked(() => prove(place, active, second, Object.freeze({ ...policy }), false)), true, 'another policy');
    assert.equal(looked(() => prove(Object.freeze({ ...place }), active, second, policy, false)), true, 'another place');
    assert.equal(looked(() => prove(place, freeze([...active]), second, policy, false)), true, 'another list of running comments');
});

test('nothing that can still change is remembered', () => {
    const place = Object.freeze(box()), allowance = allowances[3];
    const list = [Object.freeze(box({ y: 320 }))];
    assert.equal(prove(place, list, allowance, policy).safe, true);
    list.push(Object.freeze(box()));
    assert.equal(prove(place, list, allowance, policy).safe, false);
    const running = box({ y: 320 }), held = Object.freeze([running]);
    assert.equal(prove(place, held, allowance, policy).safe, true);
    running.y = 0;
    assert.equal(prove(place, held, allowance, policy).safe, false);
    const moving = box({ y: 320 }), still = freeze([box()]);
    assert.equal(prove(moving, still, allowance, policy).safe, true);
    moving.y = 0;
    assert.equal(prove(moving, still, allowance, policy).safe, false);
});

test('one tool for all texts keeps the texts apart', () => {
    const part = '\u{1F469}\u200D\u{1F467}';
    for (let i = 0; i < 2; i++) {
        assert.deepEqual(segmentGraphemes(`a${part}か\u3099`), ['a', part, 'か\u3099']);
        assert.deepEqual(segmentGraphemes('bc'), ['b', 'c']);
        assert.deepEqual(segmentGraphemes(''), []);
    }
});
