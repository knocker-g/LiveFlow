import test from 'node:test';
import assert from 'node:assert/strict';
import { SpaModel, candidate } from './model.mjs';

for (const origin of ['TOP', 'SEARCH']) test(`${origin} remains dormant without authority`, () => {
  const m = new SpaModel({ target: origin }).step('DISCOVER');
  assert.equal(m.owner, 0); assert.equal(m.port, 0);
});
for (const origin of ['TOP', 'SEARCH', 'WATCH_A']) test(`${origin} nominal first election`, () => {
  const m = new SpaModel({ target: origin });
  if (origin !== 'WATCH_A') m.step('SPA', { target: 'WATCH_A' });
  m.step('DISCOVER').step('FRAME_SAMPLE').step('GRANT_DELIVERED');
  assert.equal(m.owner, 1); assert.deepEqual(m.violations(), []);
});
test('pristine pre-election ABA does not spend an attempt', () => {
  const m = new SpaModel().step('SPA', { target: 'WATCH_A' }).step('SPA', { target: 'WATCH_B' })
    .step('SPA', { target: 'WATCH_A' }).step('DISCOVER').step('FRAME_SAMPLE').step('GRANT_DELIVERED');
  assert.equal(m.owner, 1); assert.deepEqual(m.violations(), []);
});
test('sample pending different endpoint rejects', () => {
  const m = candidate({ target: 'WATCH_A' }).step('SPA', { target: 'WATCH_B' }).step('GRANT_DELIVERED');
  assert.equal(m.state, 'RETIRED'); assert.equal(m.owner, 0);
});
test('sample pending pre-election ABA is not mislabeled post-election resurrection', () => {
  const m = candidate({ target: 'WATCH_A' }).step('SPA', { target: 'WATCH_B' })
    .step('SPA', { target: 'WATCH_A' }).step('GRANT_DELIVERED');
  assert.equal(m.owner, 1);
  // This alone is not postbinding reuse. Browser lifecycle freshness remains a
  // separate obligation; no full pristine prebinding history is assumed here.
  assert.deepEqual(m.violations(), []);
});
for (const transition of ['INACTIVE', 'REPLACE']) test(`counterexample: ${transition} before local claim`, () => {
  const m = candidate({ target: 'WATCH_A' }).step(transition).step('GRANT_DELIVERED');
  assert.equal(m.owner, 1); assert.ok(m.violations().includes('LIFECYCLE'));
});
for (const target of ['WATCH_B', 'TOP']) test(`post-election ${target} ABA with delayed events`, () => {
  const m = candidate({ target: 'WATCH_A' }).step('GRANT_DELIVERED').step('SPA', { target })
    .step('SPA', { target: 'WATCH_A' });
  assert.ok(m.violations().includes('POSTBIND_REVISION'));
  m.step('HISTORY_DELIVERED').step('DISCOVER').step('GRANT_DELIVERED');
  assert.equal(m.state, 'RETIRED'); assert.equal(m.owner, 1);
});
for (const boundary of ['PAGEHIDE', 'DISCONNECT', 'HISTORY_DELIVERED', 'LIFECYCLE_DELIVERED'])
  test(`${boundary} before grant permanently retires`, () => {
    const m = candidate({ target: 'WATCH_A' }).step(boundary).step('GRANT_DELIVERED').step('DISCOVER');
    assert.equal(m.owner, 0); assert.equal(m.port, 1); assert.equal(m.state, 'RETIRED');
  });
test('Worker loss not delivered before claim is a counterexample', () => {
  const m = candidate({ target: 'WATCH_A' }).step('WORKER_LOSS').step('GRANT_DELIVERED');
  assert.ok(m.violations().includes('WORKER_LOSS_UNOBSERVED'));
});
test('Worker loss observed through disconnect denies with no reconnect', () => {
  const m = candidate({ target: 'WATCH_A' }).step('WORKER_LOSS').step('DISCONNECT').step('GRANT_DELIVERED');
  assert.equal(m.owner, 0); assert.equal(m.port, 1);
});
test('strict uncertainty policy is safe but rejects nominal SPA liveness', () => {
  const m = candidate({ target: 'WATCH_A', strict: true }).step('GRANT_DELIVERED');
  assert.equal(m.owner, 0); assert.equal(m.reason, 'CONTINUITY_UNPROVEN');
  assert.deepEqual(m.violations(), []);
});
test('duplicate callbacks and request hints cannot increase budgets', () => {
  const m = candidate({ target: 'WATCH_A' });
  for (let i = 0; i < 3; i++) m.step('DISCOVER').step('FRAME_SAMPLE').step('GRANT_DELIVERED')
    .step('CONSUME').step('BOOTSTRAP_ACCEPT').step('READ');
  assert.deepEqual([m.port, m.owner, m.permit, m.extract, m.read], [1, 1, 1, 1, 1]);
});
test('prepermit ad WAIT keeps original election and unused permit', () => {
  const m = candidate({ target: 'WATCH_A' }).step('GRANT_DELIVERED').step('MEDIA_WAIT');
  assert.equal(m.state, 'BOOTSTRAP_WAIT'); assert.equal(m.permit, 0);
  m.step('MEDIA_READY').step('CONSUME').step('BOOTSTRAP_ACCEPT');
  assert.equal(m.state, 'ACTIVE'); assert.equal(m.owner, 1);
});
test('postaccept media invalidity never reboots old Owner', () => {
  const m = candidate({ target: 'WATCH_A' }).step('GRANT_DELIVERED').step('CONSUME')
    .step('BOOTSTRAP_ACCEPT').step('MEDIA_WAIT').step('MEDIA_READY').step('DISCOVER').step('READ');
  assert.equal(m.state, 'RETIRED'); assert.equal(m.read, 0); assert.equal(m.extract, 1);
});
for (const invalid of [{ valid: false }, { nativeKnown: false }]) test(`invalid evidence ${Object.keys(invalid)[0]}`, () => {
  const m = new SpaModel({ target: 'WATCH_A' }).step('DISCOVER').step('FRAME_SAMPLE', invalid)
    .step('GRANT_DELIVERED', invalid);
  assert.equal(m.owner, 0); assert.equal(m.state, 'RETIRED');
});
test('all six orders of notification, sample return and pagehide stay terminal after pagehide', () => {
  const permutations = a => a.length ? a.flatMap((x, i) => permutations(a.filter((_, j) => i !== j)).map(p => [x, ...p])) : [[]];
  for (const order of permutations(['HISTORY_DELIVERED', 'GRANT_DELIVERED', 'PAGEHIDE'])) {
    const m = candidate({ target: 'WATCH_A' }); for (const e of order) m.step(e);
    const budget = m.owner; m.step('GRANT_DELIVERED').step('DISCOVER').step('CONSUME');
    assert.equal(m.state, 'RETIRED'); assert.equal(m.owner, budget); assert.equal(m.permit, 0);
  }
});
