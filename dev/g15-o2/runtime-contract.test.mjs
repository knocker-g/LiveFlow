// Targeted source inspection and ECMAScript scheduling tests only.
// Never import/execute Product Owner, Courier, MAIN, transport or Renderer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = name => fs.readFileSync(new URL('../../src/' + name, import.meta.url), 'utf8');
const owner = read('acquisition-owner.js'), content = read('production-content.js');
const section = (s, a, b) => { const i = s.indexOf(a); assert.ok(i >= 0); const j = s.indexOf(b, i + a.length); assert.ok(j > i); return s.slice(i, j); };

test('Native observation captures isolated prototype getters and calls the captured getter', () => {
  const s = read('native-facts.js');
  assert.ok(s.includes('Object.getOwnPropertyDescriptor(realm[type].prototype, key)'));
  assert.ok(s.includes('Reflect.apply(descriptor.get, receiver, [])'));
  assert.ok(s.includes("url: get('Document', 'URL')"));
});
test('Owner claim precedes dependency callbacks in current actual source', () => {
  const s = section(owner, 'function createLiveAcquisitionOwner(', 'let initial, operationId;');
  assert.ok(s.includes('admittedDocuments.add(document);')); assert.ok(!/await|\.then\(/.test(s));
});
test('permit private commit precedes diagnostic and timer callbacks', () => {
  const s = section(owner, 'consumePermit(request)', 'receive(raw)');
  const i = s.indexOf("permit = 'CONSUMED'; t0 = now; bootstrap = 'PENDING';");
  assert.ok(i > 0); assert.ok(i < s.indexOf("diagnostic?.record('O_PERMIT_CONSUMED')"));
});
test('requestSignal is a local audit lookup/assignment, not an arbitrary callback', () => {
  const s = section(owner, 'function requestSignal(ticket, signal)', 'function parseResponse(');
  assert.match(s, /const audit = parserAudits.get\(ticket\);/);
  assert.match(s, /if \(audit\) audit.signal = signal;/);
  assert.match(s, /return signal;/); assert.doesNotMatch(s, /await|\.then\(|provenance\.|transport\(/);
});
test('READ and JSON await continuations each retain actual currentFlight fences', () => {
  assert.match(owner, /if \(!currentFlight\(ticket\)\) return;\s*const response = await transport\(/);
  assert.match(owner, /const payload = await response.json\(\);\s*if \(!currentFlight\(ticket\)\) return;/);
});
test('final response commit tail contains no await or scheduled callback', () => {
  const s = section(owner, 'if (spent.has(next))', 'const occurrences = captureOrigin');
  assert.doesNotMatch(s, /await|setTimeout|queueMicrotask|\.then\(/);
  assert.ok(s.includes('ticket.accepted = true;')); assert.ok(s.includes('accepted++;'));
});
test('Courier deliberately yields even for a synchronous permit then checks active', () => {
  const s = read('bootstrap-coordinator.js');
  assert.match(s, /granted = await permit\(/);
  assert.match(s, /if \(!active\) return outcome\('INTERRUPTED'\);/);
});
test('GREEN latch is set before cancellation and factory-return retirement remains', () => {
  assert.match(content, /retired = true;\s*owner\?\.cancel\(\);/);
  assert.ok(content.includes('if (retired) { owner?.cancel(); return; }'));
});
test('Renderer has a final Product currentness check, dynamic native entry is identifiable', () => {
  const s = read('youtube-chat.js');
  const tail = section(s, "node.style.visibility = 'visible';", 'const episodes =');
  assert.ok(tail.includes('if (productAttempt && !productAttempt.current())'));
  assert.ok(tail.includes('const animation = node.animate(['));
  assert.doesNotMatch(tail, /await|setTimeout|\.then\(/);
});
test('a microtask does not interrupt an ordinary synchronous check/effect interval', async () => {
  const trace = []; queueMicrotask(() => trace.push('MICROTASK'));
  trace.push('CHECK'); trace.push('LOCAL_EFFECT');
  assert.deepEqual(trace, ['CHECK', 'LOCAL_EFFECT']);
  await Promise.resolve(); assert.deepEqual(trace, ['CHECK', 'LOCAL_EFFECT', 'MICROTASK']);
});
test('await on a plain value is an actual continuation boundary', async () => {
  const trace = []; const work = async () => { trace.push('START'); await true; trace.push('RESUME'); };
  const done = work(); trace.push('CALLER'); await done;
  assert.deepEqual(trace, ['START', 'CALLER', 'RESUME']);
});
test('an explicit synchronous accessor can reenter, without fictitious task preemption', () => {
  let retired = false; const input = { get value() { retired = true; return 1; } };
  const result = input.value; assert.equal(result, 1); assert.equal(retired, true);
  // Language example only: not evidence current Product exposes this accessor.
});
