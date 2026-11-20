import test from 'node:test';
import assert from 'node:assert/strict';
import { OperationModel, elected, active } from './model.mjs';

test('TOP remains dormant, no attempt or operation', () => {
  const m = new OperationModel(); assert.equal(m.discover(), false); assert.equal(m.portSpent, false);
});
test('pristine pre-election ABA does not duplicate authorization', () => {
  const m = new OperationModel(); m.navigate('A').navigate('B').navigate('A');
  m.discover(); m.corroborate(); assert.equal(m.elect(), true); assert.equal(m.count.owner, 1);
});
for (const middle of ['B', 'TOP']) test(`A fails but B holds after unobserved A-${middle}-A`, () => {
  const m = active(); m.navigate(middle).navigate('A'); m.operation('read');
  assert.equal(m.count.read, 1); assert.deepEqual(m.verdict(), { A: false, B: true, noDuplicate: true, retired: false });
});
test('observed target mismatch retires forever even after URL returns', () => {
  const m = active(); m.navigate('B'); assert.equal(m.operation('read'), false);
  m.navigate('A'); assert.equal(m.operation('read'), false); assert.equal(m.count.read, 0);
});
test('browser candidate WATCH then current TOP before ROUTE claim denies', () => {
  const m = new OperationModel(); m.navigate('A'); m.discover(); m.corroborate(); m.navigate('TOP');
  assert.equal(m.elect(), false); assert.equal(m.count.owner, 0); assert.equal(m.retired, true);
});
test('pagehide inside original Owner factory retains one spent claim and no permit', () => {
  const m = new OperationModel(); m.navigate('A'); m.discover(); m.corroborate();
  assert.equal(m.elect({ factory: x => x.pagehide() }), false);
  assert.equal(m.count.owner, 1); assert.equal(m.operation('permit'), false); assert.equal(m.count.permit, 0);
});
test('reentry during preparation cannot issue a duplicate Owner', () => {
  const m = new OperationModel(); m.navigate('A'); m.discover(); m.corroborate();
  assert.equal(m.elect({ prepare: x => assert.equal(x.elect(), false) }), true);
  assert.equal(m.count.owner, 1);
});
for (const field of ['player', 'video', 'child', 'mode']) test(`same URL with changed ${field} denies READ`, () => {
  const m = active(); m.native[field] = field === 'mode' ? 'REPLAY' : 2;
  assert.equal(m.operation('read'), false); assert.equal(m.count.read, 0);
});
test('target change before READ blocks transport opportunity', () => {
  const m = active(); m.navigate('B'); m.operation('read'); assert.equal(m.count.read, 0);
});
test('target changes during async READ: prior dispatch safe, response rejected', () => {
  const m = active(); m.operation('read'); m.navigate('B');
  assert.equal(m.acceptResponse(), false); assert.equal(m.count.accepted, 0); assert.equal(m.verdict().B, true);
});
test('unobserved async ABA: response operation safe, full history unsafe', () => {
  const m = active(); m.operation('read'); m.navigate('B').navigate('A'); m.acceptResponse();
  assert.equal(m.verdict().B, true); assert.equal(m.verdict().A, false);
});
test('retired Owner discards delayed response after same URL return', () => {
  const m = active(); m.operation('read'); m.pagehide().navigate('A');
  assert.equal(m.acceptResponse(), false); assert.equal(m.count.accepted, 0);
});
test('nonempty response cannot publish after final target changes', () => {
  const m = active(); m.operation('read'); m.acceptResponse(); m.navigate('B');
  assert.equal(m.operation('batch'), false); assert.equal(m.count.batch, 0);
});
test('enqueue and Renderer launch each recheck binding', () => {
  const m = active(); m.operation('read'); m.acceptResponse(); m.operation('batch'); m.operation('enqueue');
  m.pagehide(); assert.equal(m.operation('launch'), false); assert.equal(m.count.launch, 0);
});
test('prepermit WAIT READY retains election and original budget', () => {
  const m = elected(); m.native.ready = false; m.operation('permit');
  assert.equal(m.state, 'BOOTSTRAP_WAIT'); assert.equal(m.count.permit, 0);
  m.ready(); m.operation('permit'); m.operation('extract'); m.bootstrapAccept();
  assert.equal(m.state, 'ACTIVE'); assert.equal(m.count.owner, 1); assert.equal(m.count.extract, 1);
});
test('preparation callback retirement is caught before READ effect', () => {
  const m = active(); m.operation('read', { prepare: x => x.pagehide() });
  assert.equal(m.count.read, 0);
});
test('forbidden callback gap gives operation-safety counterexample', () => {
  const m = active(); m.operation('read', { unsafeGap: x => x.navigate('B') });
  assert.equal(m.count.read, 1); assert.equal(m.verdict().B, false);
});
test('replaceable native sink reentry can precede irreversible effect', () => {
  const m = active(); m.operation('read', { nativeHook: x => x.pagehide() });
  assert.equal(m.verdict().B, false); // postcheck cannot undo a dispatched effect
});
for (const boundary of ['elect', 'read']) test(`stale browser active lifecycle breaks B at ${boundary}`, () => {
  const m = boundary === 'read' ? active() : new OperationModel();
  if (boundary === 'elect') { m.navigate('A'); m.discover(); m.corroborate(); }
  m.truth.active = false; // no browser notification supplied to controller
  if (boundary === 'elect') m.elect(); else m.operation('read');
  assert.equal(m.verdict().B, false);
});
test('retained original Document reference is not current browser Document proof', () => {
  const m = active(); m.replaceDocument(); m.operation('read'); assert.equal(m.verdict().B, false);
});
test('hypothetical browser active capability would close that lifecycle case only', () => {
  const m = active({ activeCapability: true }); m.truth.active = false; m.operation('read');
  assert.equal(m.count.read, 0); assert.equal(m.retired, true);
});
test('Worker loss without disconnect need not invalidate autonomous Content operation B', () => {
  const m = active(); m.loseWorker(); m.operation('read');
  assert.equal(m.verdict().B, true); assert.equal(m.effects.at(-1).workerAlive, false);
  // This is the proposed delegated-capability policy, not original R5 approval.
});
test('known Port disconnect permanently denies, no reconnect after restart', () => {
  const m = active(); m.loseWorker({ notify: true }); m.truth.worker = true;
  assert.equal(m.discover(), false); assert.equal(m.operation('read'), false); assert.equal(m.count.owner, 1);
});
test('strict history mode fails closed rather than silently weakening A', () => {
  const m = elected({ strictHistory: true }); assert.equal(m.retired, true);
  assert.equal(m.operation('permit'), false); assert.equal(m.count.permit, 0);
});
test('full nominal pipeline preserves bounded operation identities', () => {
  const m = active(); for (const k of ['read']) m.operation(k);
  m.acceptResponse(); for (const k of ['batch', 'enqueue', 'launch']) m.operation(k);
  for (const k of ['permit', 'extract', 'read', 'batch', 'enqueue', 'launch']) m.operation(k);
  assert.equal(m.verdict().noDuplicate, true); assert.equal(m.verdict().B, true); assert.equal(m.count.launch, 1);
});
test('accepted empty batch is not a Renderer enqueue', () => {
  const m = active(); m.operation('read'); m.acceptResponse({ nonempty: false }); m.operation('batch');
  assert.equal(m.operation('enqueue'), false); assert.equal(m.count.launch, 0);
});
test('known prepermit ad WAIT resumes only on same original binding', () => {
  const m = elected(); m.native.ad = true; m.operation('permit');
  assert.equal(m.state, 'BOOTSTRAP_WAIT'); m.native.ad = false; m.ready(); m.operation('permit');
  assert.equal(m.count.owner, 1); assert.equal(m.count.permit, 1);
});
test('postaccept ad suppresses READ and cannot restart retired operation', () => {
  const m = active(); m.native.ad = true; m.operation('read');
  m.native.ad = false; assert.equal(m.operation('read'), false);
  assert.equal(m.retired, true); assert.equal(m.count.read, 0);
});
test('original preparation exception identity propagates without effect or retry', () => {
  const m = active(), sentinel = Object.freeze({ fixed: 'SENTINEL' });
  assert.throws(() => m.operation('read', { prepare() { throw sentinel; } }), x => x === sentinel);
  assert.equal(m.operation('read'), false); assert.equal(m.count.read, 0);
});
test('all six async response, target-change and pagehide orders cannot revive retirement', () => {
  const perms = a => a.length ? a.flatMap((x, i) => perms(a.filter((_, j) => i !== j)).map(p => [x, ...p])) : [[]];
  for (const events of perms(['RESPONSE', 'CHANGE', 'HIDE'])) {
    const m = active(); m.operation('read');
    for (const e of events) if (e === 'RESPONSE') m.acceptResponse(); else if (e === 'CHANGE') m.navigate('B'); else m.pagehide();
    m.navigate('A'); assert.equal(m.operation('batch'), false); assert.equal(m.retired, true);
    assert.equal(m.verdict().noDuplicate, true);
  }
});
