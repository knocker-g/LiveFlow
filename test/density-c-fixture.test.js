const test = require('node:test');
const assert = require('node:assert/strict');
const { candidateC, candidates, run } = require('./fixtures/final-visual-candidates.js');
test('B/C fixed episodes conserve input with actual right-entry trajectories and unchanged SPECIAL/subtitle guards', () => {
    for (const c of [candidates[2], candidateC]) for (const shape of ['HIGH', 'BURST']) {
        const r = run(c.config, shape);
        assert.equal(r.lostUnaccounted, 0);
        assert.equal(r.pending, 0);
        assert.equal(r.drops.EMERGENCY_PENDING_DROPPED, 0);
        assert.ok(r.launchesDetail.every(a => a.initialX === 960 && a.y + a.height <= 256));
        assert.ok(r.launchesDetail.filter(a => a.special).every(a => !a.interleaved));
        assert.ok(r.normalOverlap.sampledPairSeconds <= 1.6);
        if (c.name === 'C') assert.equal(r.normalOverlap.crossRowVerticalPx, 16);
    }
});

