const test = require('node:test');
const assert = require('node:assert/strict');
const accepted = require('./fixtures/accepted-d-config.json');
const tuning = require('../src/phase5-tuning');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const reference = require('./fixtures/opportunity-aware-density');
const production = require('../src/opportunity-aware-density');
const core = require('../src/overlay-core');
const overlap = require('../src/normal-overlap-policy');
const foundations = require('../src/scheduler-foundations');

test('canonical defaults equal the independently captured Human-approved D configuration', () => {
    assert.equal(accepted.buildID, 'f0ec22e55f82b1222bbf4f79c40885f97158d91241d4a2463afaabced1f999e8');
    assert.deepEqual(tuning.CURRENT, accepted.config);
});

const lane = n => ({ lane: n, interleaved: n % 1 !== 0, rectangle: { x: 1000, y: n * 32,
    width: 300, height: 32, velocity: 175, exitX: 0, surfaceRight: 1000, semanticClass: 'NORMAL',
    snapshotAt: 10, occlusionHistoryKnown: true } });

test('approved B/D comparison configuration remains stable after canonical adoption', () => {
    const { candidateC, candidates } = require('./fixtures/final-visual-candidates');
    assert.deepEqual(candidateC.config, accepted.config);
    const { normalOverlapPolicy, ...b } = accepted.config;
    assert.deepEqual(candidates[2].config, b);
});

