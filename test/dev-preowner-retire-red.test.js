'use strict';
// Original RED safety assertions retained for the narrow GREEN regression.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const crypto = require('node:crypto');
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const targetURL = 'https://www.youtube.com/watch?v=target';
const source = fs.readFileSync('src/production-content.js', 'utf8');
assert.equal(hash(source), '16183b45c589f60627737452246b3564b88908aabc3f6cc0204efb63c1ccf888', 'actual GREEN Content source');
const actualOwner = require('../src/acquisition-owner.js');
const youtubeSource = fs.readFileSync('src/youtube-chat.js', 'utf8');
const manifest = JSON.parse(fs.readFileSync('build/g14-ap-first-watch-candidate-20261108/manifest.json', 'utf8'));
const observations = [];

function moduleFrom(filename, code, overrides) {
  const m = new Module(path.resolve(filename), module);
  m.filename = path.resolve(filename); m.paths = Module._nodeModulePaths(path.dirname(m.filename));
  const ordinary = m.require.bind(m);
  m.require = name => Object.hasOwn(overrides, name) ? overrides[name] : ordinary(name);
  m._compile(code, m.filename); return m.exports;
}
function originalHandler(name, bridge, count) {
  const expression = new RegExp('^    function ' + name + '\\(\\) \\{[\\s\\S]*?^    \\}', 'm');
  const text = youtubeSource.match(expression)?.[0];
  assert.ok(text, 'original complete lifecycle handler found');
  // Exact original function; only unrelated UI cleanup dependencies are inert.
  // No URL/Native/Owner/retirement guard is rewritten or mocked here.
  const factory = new Function('privateBridge', 'cutover', 'cleanupManagementBar', 'cleanupOverlay',
    'clearNativeChatOpenAttempt', 'disconnectNativeChatObserver',
    'let acceptingReadResults=true,currentMessages=[]; return (' + text + ');');
  const actual = factory(bridge, true, () => {}, () => {}, () => {}, () => {});
  return () => { count[name]++; return actual(); };
}
function setup({ top = false, connectReentry = false, trackCleanup = false, retireAtBinding = false, retireAtClock = false, cleanupThrow = null } = {}) {
  const count = { ownerCalls: 0, owners: 0, extracts: 0, scripting: 0, reads: 0, retireCalls: 0, handlePageHide: 0, handleNavigationStart: 0,
    cancels: 0, observerDisconnects: 0 };
  const owners = [], routeQueue = []; let hooks, active, starts = 0;
  const production = moduleFrom('src/production-content.js', source, {
    './acquisition-owner.js': { ...actualOwner, createLiveAcquisitionOwner(config) {
      count.ownerCalls++; const value = actualOwner.createLiveAcquisitionOwner(config);
      if (value) { count.owners++; owners.push(value); }
      return value && trackCleanup ? Object.freeze({ ...value, cancel() {
        count.cancels++;
        active.retire(); // Reentrant cleanup must see the latch already set.
        if (cleanupThrow) throw cleanupThrow;
        return value.cancel();
      } }) : value;
    } },
    './youtube-chat.js': { startContent({ createBridge }) {
      starts++; const real = createBridge();
      active = { ...real, retire() { count.retireCalls++; return real.retire(); } };
      active.bind(retireAtBinding ? { ...hooks, setBinding(mode) {
        hooks.setBinding(mode); originalHandler('handlePageHide', active, count)();
      } } : hooks); active.start();
    } }
  });
  const instrument = config => {
    const real = production.createProductionBridge(config);
    return { ...real, bind(value) { hooks = value; return real.bind(value); },
      retire() { count.retireCalls++; return real.retire(); } };
  };
  const integration = moduleFrom('test/fixtures/production-integration.js', fs.readFileSync('test/fixtures/production-integration.js', 'utf8'), {
    '../../src/production-content': { createProductionBridge: instrument }
  });
  const f = integration.fixture(manifest, { mode: 'live' });
  const realm = f.realm; realm.document = f.f.document;
  if (trackCleanup) realm.MutationObserver = class { observe() {} disconnect() { count.observerDisconnects++; active.retire(); } };
  if (retireAtClock) {
    const now = realm.performance.now; let fired = false;
    realm.performance.now = () => {
      if (count.ownerCalls > 0 && !fired) { fired = true; originalHandler('handlePageHide', active, count)(); }
      return now();
    };
  }
  const listeners = new Map();
  realm.addEventListener = (name, fn) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); };
  realm.removeEventListener = (name, fn) => listeners.get(name)?.delete(fn);
  realm.fetch = () => { count.reads++; throw Error('READ_BOUNDARY_FORBIDDEN'); };
  f.api.scripting.executeScript = () => { count.scripting++; throw Error('MAIN_BOUNDARY_FORBIDDEN'); };
  const post = f.workerPort.postMessage;
  f.workerPort.postMessage = value => {
    assert.equal(value.kind, 'ROUTE', 'only genuine original Worker ROUTE reaches this test boundary');
    routeQueue.push(() => post(value));
  };
  // Stop BEFORE Worker EXTRACT/Courier/MAIN. Count the original Content request only.
  f.clientPort.postMessage = value => { assert.equal(value.kind, 'EXTRACT_V2'); count.extracts++; };
  const connect = f.api.runtime.connect;
  let reentered = false;
  f.api.runtime.connect = (...args) => {
    if (connectReentry && !reentered) { reentered = true; active.start(); }
    return connect(...args);
  };
  function url(value) { f.f.value(f.f.document).url = value; f.workerPort.sender.url = value; }
  url(top ? 'https://www.youtube.com/' : targetURL);
  const emit = name => { for (const fn of [...(listeners.get(name) || [])]) fn({}); };
  const pagehide = () => {
    f.f.value(f.f.document).hidden = true; f.f.value(f.f.document).visibility = 'hidden';
    return originalHandler('handlePageHide', active, count)();
  };
  const navigate = () => originalHandler('handleNavigationStart', active, count)();
  return { f, count, realm, url, emit, pagehide, navigate, get active() { return active; },
    install() { return production.startProduction(realm); },
    async connectAndHold() { await f.flush(); assert.equal(f.connections, 1); assert.equal(routeQueue.length, 1); assert.equal(count.owners, 0); },
    async deliver() { assert.equal(routeQueue.length, 1); routeQueue.shift()(); await f.flush(); },
    restoreLocalFacts() { f.f.value(f.f.document).hidden = false; f.f.value(f.f.document).visibility = 'visible'; },
    summary(name) {
      const last = owners.at(-1)?.status();
      const value = { name, ownerCalls: count.ownerCalls, owners: count.owners, permitsConsumed: owners.filter(o => o.status().permit === 'CONSUMED').length,
        extractRequests: count.extracts, mainExecutions: count.scripting, reads: count.reads,
        connections: f.connections, retirementCalls: count.retireCalls, pagehideCalls: count.handlePageHide,
        navigationCalls: count.handleNavigationStart, ownerPhase: last?.phase || 'NONE', permit: last?.permit || 'NONE' };
      observations.push(value); return value;
    },
    close() { active?.retire(); assert.equal(count.scripting, 0); assert.equal(count.reads, 0); assert.equal(f.injections.length, 0); assert.equal(f.requests.length, 0); }
  };
}
function assertNoNewAcquisition(value) {
  assert.deepEqual({ owners: value.owners, permit: value.permitsConsumed, extractRequests: value.extractRequests, main: value.mainExecutions, reads: value.reads },
    { owners: 0, permit: 0, extractRequests: 0, main: 0, reads: 0 }, 'genuine retirement must prohibit late acquisition');
}

test('RED: original pagehide before genuine queued ROUTE, hidden retained Document', async () => {
  const h = setup(); h.install(); await h.connectAndHold();
  h.pagehide(); assert.equal(h.count.retireCalls, 1, 'original handler reached actual retirement');
  await h.deliver(); const value = h.summary('PAGEHIDE_HIDDEN_LATE_ROUTE');
  try { assertNoNewAcquisition(value); } finally { h.close(); }
});
test('RED: original pagehide then same-Document local readiness restored before queued ROUTE', async () => {
  const h = setup(); h.install(); await h.connectAndHold(); h.pagehide(); h.restoreLocalFacts();
  await h.deliver(); const value = h.summary('PAGEHIDE_RESTORED_FACTS_LATE_ROUTE');
  try { assertNoNewAcquisition(value); } finally { h.close(); }
});
test('counterexample: disconnected native Watch remains ineligible after pagehide', async () => {
  const h = setup(); h.install(); await h.connectAndHold(); h.pagehide(); h.f.f.value(h.f.f.watch).connected = false;
  await h.deliver(); const value = h.summary('PAGEHIDE_NATIVE_DISCONNECTED');
  try { assertNoNewAcquisition(value); } finally { h.close(); }
});
test('SPA native navigation before ROUTE rejects mismatched target; no pre-Owner retire path manufactured', async () => {
  const h = setup(); h.install(); await h.connectAndHold(); h.url('https://www.youtube.com/watch?v=other'); h.navigate();
  await h.deliver(); const value = h.summary('SPA_TARGET_MISMATCH_NO_RETIRE');
  try { assert.equal(value.retirementCalls, 0); assert.equal(value.navigationCalls, 1); assertNoNewAcquisition(value); } finally { h.close(); }
});
test('disconnect wins against delayed original ROUTE', async () => {
  const h = setup(); h.install(); await h.connectAndHold(); h.f.workerPort.disconnect();
  await h.deliver(); const value = h.summary('DISCONNECT_THEN_LATE_ROUTE');
  try { assertNoNewAcquisition(value); } finally { h.close(); }
});
test('reentrant connect callback cannot create an additional original Port', async () => {
  const h = setup({ connectReentry: true }); h.install(); await h.connectAndHold(); await h.deliver();
  const value = h.summary('REENTRANT_CONNECT_SINGLE_PORT');
  try { assert.equal(value.connections, 1); assert.equal(value.owners, 1); assert.equal(value.permitsConsumed, 1); assert.equal(value.extractRequests, 1); } finally { h.close(); }
});
test('direct Watch original entry remains compatible up to stopped EXTRACT boundary', async () => {
  const h = setup(); assert.equal(h.install(), true); await h.connectAndHold(); await h.deliver(); const value = h.summary('DIRECT_WATCH');
  try { assert.equal(value.owners, 1); assert.equal(value.permitsConsumed, 1); assert.equal(value.extractRequests, 1); } finally { h.close(); }
});
test('TOP first Watch dormant activation remains compatible up to stopped EXTRACT boundary', async () => {
  const h = setup({ top: true }); assert.equal(h.install(), false); assert.equal(h.f.connections, 0);
  h.url(targetURL); h.emit('yt-navigate-finish'); await h.connectAndHold(); h.emit('yt-page-data-updated'); await h.deliver();
  const value = h.summary('TOP_FIRST_WATCH');
  try { assert.equal(value.connections, 1); assert.equal(value.owners, 1); assert.equal(value.permitsConsumed, 1); assert.equal(value.extractRequests, 1); } finally { h.close(); }
});

test('repeated pagehide before late ROUTE never creates acquisition', async () => {
  const h = setup({ trackCleanup: true }); h.install(); await h.connectAndHold();
  h.pagehide(); h.pagehide(); h.pagehide(); h.active.start(); h.active.synchronize();
  await h.deliver(); const v = h.summary('REPEATED_PREOWNER_PAGEHIDE');
  try { assertNoNewAcquisition(v); assert.equal(h.count.cancels, 0); assert.equal(h.count.observerDisconnects, 0); } finally { h.close(); }
});
test('existing Owner cancel and observer disconnect execute once despite repeated/reentrant retirement', async () => {
  const h = setup({ trackCleanup: true }); h.install(); await h.connectAndHold(); await h.deliver();
  const before = h.summary('BEFORE_OWNER_RETIRE'); h.pagehide(); h.pagehide(); h.active.start(); h.active.synchronize();
  const after = h.summary('REPEATED_OWNER_RETIRE');
  try {
    assert.equal(h.count.cancels, 1); assert.equal(h.count.observerDisconnects, 1);
    assert.equal(after.ownerPhase, 'TERMINAL'); assert.equal(after.owners, before.owners); assert.equal(after.extractRequests, before.extractRequests);
    assert.equal(after.connections, before.connections);
  } finally { h.close(); }
});
test('retirement from original setBinding callback prohibits the first Owner claim', async () => {
  const h = setup({ retireAtBinding: true }); h.install(); await h.connectAndHold(); await h.deliver();
  const v = h.summary('RETIRE_DURING_BINDING_CALLBACK');
  try { assertNoNewAcquisition(v); assert.equal(v.pagehideCalls, 1); } finally { h.close(); }
});
test('Owner begun before retirement is cancelled on return without consuming permit', async () => {
  const h = setup({ retireAtClock: true, trackCleanup: true }); h.install(); await h.connectAndHold(); await h.deliver();
  const v = h.summary('RETIRE_DURING_OWNER_CLOCK');
  try { assert.equal(v.owners, 1); assert.equal(v.pagehideCalls, 1); assert.equal(v.ownerPhase, 'TERMINAL');
    assert.equal(v.permitsConsumed, 0); assert.equal(v.extractRequests, 0); assert.equal(h.count.cancels, 1); } finally { h.close(); }
});
test('normal prepermit WAIT remains UNUSED and resumes within the same original Owner/Port', async () => {
  const h = setup(); h.f.f.value(h.f.r.video).readyState = 1;
  h.install(); await h.connectAndHold(); await h.deliver(); const waiting = h.summary('NORMAL_PREPERMIT_WAIT');
  assert.equal(waiting.owners, 1); assert.equal(waiting.permit, 'UNUSED'); assert.equal(waiting.extractRequests, 0);
  h.f.f.value(h.f.r.video).readyState = 4; h.active.synchronize(); const ready = h.summary('NORMAL_PREPERMIT_READY');
  try { assert.equal(ready.owners, 1); assert.equal(ready.connections, 1); assert.equal(ready.permitsConsumed, 1); assert.equal(ready.extractRequests, 1); } finally { h.close(); }
});
test('retirement preserves primary cancellation exception and never retries failed cleanup', async () => {
  const sentinel = Object.freeze({ testOnly: true });
  const h = setup({ trackCleanup: true, cleanupThrow: sentinel }); h.install(); await h.connectAndHold(); await h.deliver();
  assert.throws(() => h.pagehide(), e => e === sentinel);
  assert.doesNotThrow(() => h.pagehide()); assert.equal(h.count.cancels, 1); assert.equal(h.count.observerDisconnects, 0);
  const v = h.summary('CANCEL_EXCEPTION_LATCHED');
  try { assert.equal(v.connections, 1); assert.equal(v.extractRequests, 1); } finally { h.close(); }
});

test.after(() => {
  const files = ['src/production-content.js', 'src/production-worker.js', 'src/acquisition-owner.js', 'src/native-facts.js', 'src/bootstrap-coordinator.js',
    'src/youtube-chat.js', 'test/fixtures/production-integration.js', 'test/fixtures/native-facts-dom.js', 'test/dev-preowner-retire-red.test.js'];
  const evidence = { phase: 'G14-PREOWNER-RETIRE-GREEN', runtime: 'NOT_RUN', productChanged: true,
    observationBoundary: 'Actual Worker ROUTE held in fixture transport; original pagehide/navigation function; actual Native/Owner/permit; EXTRACT request counted but never delivered to Worker; MAIN and READ prohibited',
    limits: ['Retained hidden/same-Document-ready states are deterministic models, not proof of browser late-message delivery or actual G14 cause',
      'UI installation/cleanup uses existing integration seams; underlying Product guard expressions are not changed',
      'SPA handler did not invoke pre-Owner retirement; mismatch rejection is NO_REPRO for that proposed retirement path',
      'Direct/TOP controls cover entry through EXTRACT request only, not Bootstrap result/READ acceptance'],
    sources: files.map(file => ({ file, sha256: hash(fs.readFileSync(file)) })), observations };
  fs.writeFileSync('.playwright-mcp/g14-preowner-retire-green-20261110-evidence.json', JSON.stringify(evidence, null, 2) + '\n');
});
