import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createDebuggerObserver, qualifyG14SArtifact } from '../tools/main-debugger-observer.mjs';

// File reads are local fixtures only. No client/socket/port is created.
const artifact = {
    worker: fs.readFileSync(new URL('../build/g14-s-main-debugger-dev-20261106/dist/worker.js', import.meta.url)),
    provenance: fs.readFileSync(new URL('../build/g14-s-main-debugger-dev-20261106/provenance.json', import.meta.url))
};
const identity = qualifyG14SArtifact(artifact);
const scriptId = 'mock-private-script';
const parsed = () => ({ hash: identity.scriptHash, scriptId, startLine: 0, startColumn: 0 });
const pause = (overrides = {}) => ({ reason: 'other', callFrames: [{
    functionName: 'deliberately-not-stop', location: { scriptId, lineNumber: identity.line, columnNumber: identity.column }
}], ...overrides });
const flush = async () => { for (let i = 0; i < 60; i++) await Promise.resolve(); };
function fakeClock() {
    let now = 0, id = 0;
    const timers = new Map();
    return { now: () => now,
        setTimeout(fn, delay) { const key = ++id; timers.set(key, { fn, at: now + delay }); return key; },
        clearTimeout(key) { timers.delete(key); },
        advance(ms) { now += ms; for (const [key, t] of [...timers]) if (t.at <= now) { timers.delete(key); t.fn(); } },
        count: () => timers.size };
}
class MockTransport {
    constructor(options = {}) { this.options = options; this.sent = []; this.listeners = new Map(); this.removed = 0; this.detaches = 0; this.closes = 0; }
    subscribe(event, fn) {
        if (!this.listeners.has(event)) this.listeners.set(event, new Set());
        this.listeners.get(event).add(fn);
        return () => { this.removed++; return this.listeners.get(event).delete(fn); };
    }
    emit(event, data) { for (const fn of [...(this.listeners.get(event) || [])]) fn(data); }
    send(method, params) {
        this.sent.push({ method, params });
        if (this.options.fail === method) return Promise.reject(new Error('mock-sensitive-error-must-not-escape'));
        if (this.options.hang === method) return new Promise(() => {});
        if (this.options.unconfirmed === method) return Promise.resolve(undefined);
        if (method === 'Page.reload') this.options.onReload?.(this);
        return Promise.resolve(true); // Explicit correlated-success mock ACK.
    }
    detach() { this.detaches++; return this.options.hangDetach ? new Promise(() => {}) : Promise.resolve(this.options.detach !== false); }
    close() { this.closes++; return Promise.resolve(this.options.close !== false); }
}
function harness(options = {}) {
    const clock = fakeClock(), transport = new MockTransport(options);
    let gates = 0;
    const observer = createDebuggerObserver({ artifact, clock, deadlineMs: 100,
        authorize() { gates++; return { authorized: true, connected: true, exclusivePage: true,
            sessionOwned: true, transportOwned: true, transport, ...options.grant }; }, ...options.observer });
    return { observer, clock, transport, gates: () => gates };
}
const localReload = t => { t.emit('Debugger.scriptParsed', parsed()); t.emit('Debugger.paused', pause()); };
test('qualified artifact binds exact debugger location to G14-S bytes/provenance', () => {
    assert.match(identity.scriptHash, /^[0-9a-f]{64}$/);
    assert.ok(identity.line >= 0 && identity.column >= 0);
    assert.ok(identity.column < identity.lineLengths[identity.line]);
    assert.throws(() => qualifyG14SArtifact({ ...artifact, worker: Buffer.concat([artifact.worker, Buffer.from(' ')]) }));
});
test('expected pause: original state order, exactly one reload and observable cleanup ACKs', async () => {
    const h = harness({ onReload: localReload }), r = await h.observer.run();
    assert.equal(r.classification, 'LOCAL_INVALID_SOURCE');
    assert.deepEqual(r.states, ['DISCONNECTED', 'CONNECTED', 'ARMED', 'PAUSED', 'CLASSIFIED', 'CLEANUP', 'DISCONNECTED']);
    assert.equal(r.frames[0].line, identity.line + 1);
    assert.deepEqual(h.transport.sent.map(x => x.method), ['Debugger.enable', 'Debugger.setPauseOnExceptions',
        'Debugger.setBreakpointsActive', 'Page.reload', 'Debugger.resume', 'Debugger.disable']);
    assert.equal(h.transport.detaches, 1); assert.equal(h.transport.closes, 1); assert.equal(h.transport.removed, 3);
    assert.equal(r.cleanup.confirmed, true); assert.equal(h.clock.count(), 0);
});
test('matching function name with unbound script is ambiguous, never a local classification', async () => {
    const h = harness({ onReload(t) { const p = pause(); p.callFrames[0].functionName = 'stop'; t.emit('Debugger.paused', p); } });
    assert.equal((await h.observer.run()).classification, 'AMBIGUOUS_SOURCE');
});
test('wrong script hash and wrapper offsets fail closed without script-source reads', async () => {
    for (const patch of [{ hash: '0'.repeat(64) }, { startLine: 1 }, { startColumn: 1 }]) {
        const h = harness({ onReload(t) { t.emit('Debugger.scriptParsed', { ...parsed(), ...patch }); t.emit('Debugger.paused', pause()); } });
        assert.equal((await h.observer.run()).classification, 'AMBIGUOUS_SOURCE');
        assert.equal(h.transport.sent.some(x => /Source|Runtime|evaluate/.test(x.method)), false);
    }
});
test('missing/incorrect provenance refuses before authorization or transport activity', async () => {
    for (const input of [undefined, { ...artifact, provenance: Buffer.from('{}') }]) {
        const h = harness({ observer: { artifact: input } });
        assert.equal((await h.observer.run()).classification, 'AMBIGUOUS_SOURCE');
        assert.equal(h.gates(), 0); assert.equal(h.transport.sent.length, 0); assert.equal(h.transport.closes, 0);
    }
});
test('missing/exclusive/ownership authorization refuses any transport operation', async () => {
    for (const grant of [{ authorized: false }, { exclusivePage: false }, { sessionOwned: false }, { transportOwned: false }, { connected: false }]) {
        const h = harness({ grant });
        assert.equal((await h.observer.run()).classification, 'TRANSPORT_FAILURE');
        assert.equal(h.transport.sent.length, 0); assert.equal(h.transport.detaches, 0); assert.equal(h.transport.closes, 0);
    }
});
test('unrelated exception pause stops once without reading exception data/scopes', async () => {
    const h = harness({ onReload(t) {
        const p = { reason: 'exception' }; Object.defineProperty(p, 'data', { get() { throw Error('MUST_NOT_READ'); } });
        t.emit('Debugger.paused', p);
    } });
    assert.equal((await h.observer.run()).classification, 'UNRELATED_PAUSE');
    assert.equal(h.transport.sent.filter(x => x.method === 'Page.reload').length, 1);
});
test('known source at wrong debugger position is unrelated', async () => {
    const h = harness({ onReload(t) { t.emit('Debugger.scriptParsed', parsed()); const p = pause(); p.callFrames[0].location.columnNumber++; t.emit('Debugger.paused', p); } });
    assert.equal((await h.observer.run()).classification, 'UNRELATED_PAUSE');
});
test('malformed protocol metadata/accessors never leak their exception', async () => {
    for (const input of [null, { reason: 'other', callFrames: [] }, Object.defineProperty({}, 'reason', { get() { throw 'RAW_SECRET'; } })]) {
        const h = harness({ onReload(t) { t.emit('Debugger.paused', input); } });
        const r = await h.observer.run(); assert.equal(r.classification, 'AMBIGUOUS_SOURCE');
        assert.equal(JSON.stringify(r).includes('RAW_SECRET'), false);
    }
});
test('duplicate events/run/stop cannot reload, resume, detach or cleanup twice', async () => {
    const h = harness({ onReload(t) { localReload(t); t.emit('Debugger.paused', pause()); } });
    const a = h.observer.run(), b = h.observer.run(); assert.equal(a, b);
    const r = await a; assert.equal(await h.observer.stop(), r); assert.equal(await h.observer.run(), r);
    for (const method of ['Page.reload', 'Debugger.resume', 'Debugger.disable']) assert.equal(h.transport.sent.filter(x => x.method === method).length, 1);
    assert.equal(h.transport.detaches, 1); assert.equal(h.transport.closes, 1);
});
test('conflicting script identity is ambiguous, duplicate identical identity is allowed', async () => {
    for (const conflict of [false, true]) {
        const h = harness({ onReload(t) { t.emit('Debugger.scriptParsed', parsed()); t.emit('Debugger.scriptParsed', { ...parsed(), hash: conflict ? 'f'.repeat(64) : identity.scriptHash }); t.emit('Debugger.paused', pause()); } });
        assert.equal((await h.observer.run()).classification, conflict ? 'AMBIGUOUS_SOURCE' : 'LOCAL_INVALID_SOURCE');
    }
});
test('no-pause capture deadline leaves cleanup reserve and has no invented pause/resume', async () => {
    const h = harness(); const running = h.observer.run(); await flush();
    assert.equal(h.observer.state(), 'ARMED'); h.clock.advance(75); await flush(); const r = await running;
    assert.equal(r.classification, 'NO_PAUSE'); assert.equal(r.states.includes('PAUSED'), false);
    assert.equal(h.transport.sent.some(x => x.method === 'Debugger.resume'), false); assert.equal(r.cleanup.confirmed, true);
});
test('disconnect during owned pause cannot claim successful detach/disable', async () => {
    const h = harness({ onReload(t) { localReload(t); t.emit('disconnect'); } });
    const r = await h.observer.run(); assert.equal(r.classification, 'CLEANUP_UNCONFIRMED');
    assert.equal(r.observation, 'LOCAL_INVALID_SOURCE'); assert.equal(r.cleanup.resume, 'UNCONFIRMED');
});
test('failed resume, disable, detach or close preserves unconfirmed obligations', async () => {
    for (const option of [{ fail: 'Debugger.resume' }, { fail: 'Debugger.disable' }, { detach: false }, { close: false }]) {
        const h = harness({ onReload: localReload, ...option }); const r = await h.observer.run();
        assert.equal(r.classification, 'CLEANUP_UNCONFIRMED'); assert.equal(r.cleanup.confirmed, false);
        assert.equal(h.transport.detaches, 1); assert.equal(h.transport.closes, 1);
        if (option.close === false) assert.equal(h.observer.state(), 'CLEANUP');
    }
});
test('transport command rejection is sanitized and cleanup still runs', async () => {
    const h = harness({ fail: 'Page.reload' }); const r = await h.observer.run();
    assert.equal(r.classification, 'TRANSPORT_FAILURE'); assert.equal(r.cleanup.confirmed, true);
    assert.equal(JSON.stringify(r).includes('sensitive'), false);
});
test('unacknowledged timed-out command is not repaired into cleanup success', async () => {
    const h = harness({ hang: 'Debugger.enable' }); const running = h.observer.run(); await flush();
    h.clock.advance(75); await flush(); const r = await running;
    assert.equal(r.classification, 'CLEANUP_UNCONFIRMED'); assert.equal(r.observation, 'TRANSPORT_FAILURE');
    assert.equal(h.transport.sent.some(x => x.method === 'Page.reload'), false);
});
test('privacy: URL/name/scope/object getters untouched; <=4 fixed numeric frames, <=2KiB', async () => {
    let forbidden = 0;
    const h = harness({ onReload(t) {
        const s = parsed(); Object.defineProperty(s, 'url', { get() { forbidden++; throw 'CANARY'; } }); t.emit('Debugger.scriptParsed', s);
        const frames = Array.from({ length: 8 }, () => {
            const f = { location: { scriptId, lineNumber: identity.line, columnNumber: identity.column } };
            for (const k of ['scopeChain', 'this', 'returnValue', 'url', 'functionName']) Object.defineProperty(f, k, { get() { forbidden++; throw 'CANARY'; } });
            return f;
        });
        t.emit('Debugger.paused', { reason: 'other', callFrames: frames, data: 'CANARY' });
    } });
    const r = await h.observer.run(); assert.equal(r.classification, 'LOCAL_INVALID_SOURCE');
    assert.equal(r.frames.length, 4); assert.equal(forbidden, 0);
    const text = JSON.stringify(r); assert.ok(Buffer.byteLength(text) <= 2048);
    assert.equal(text.includes('CANARY'), false); assert.equal(text.includes(scriptId), false);
    for (const f of r.frames) assert.deepEqual(Object.keys(f), ['frame', 'line', 'column']);
});
test('only observer listeners removed; existing outside listener untouched', async () => {
    const h = harness({ onReload: localReload }), outside = () => {};
    h.transport.listeners.set('Debugger.paused', new Set([outside]));
    await h.observer.run(); assert.deepEqual([...h.transport.listeners.get('Debugger.paused')], [outside]);
});
test('no network/MCP/filesystem/raw logging/implicit tracing in observer module; no unexpected page operation', async () => {
    const source = fs.readFileSync(new URL('../tools/main-debugger-observer.mjs', import.meta.url), 'utf8');
    assert.equal(/\b(?:console|WebSocket|fetch)\s*[.(]|node:(?:fs|net|http|https)|playwright|JSON\.stringify\((?:event|callFrames)/.test(source), false);
    const h = harness({ onReload: localReload }); await h.observer.run();
    const allowed = new Set(['Debugger.enable', 'Debugger.setPauseOnExceptions', 'Debugger.setBreakpointsActive', 'Page.reload', 'Debugger.resume', 'Debugger.disable']);
    assert.equal(h.transport.sent.every(x => allowed.has(x.method)), true);
    assert.equal(h.transport.sent.some(x => /Browser|Target|Runtime|Network|Console|close/.test(x.method)), false);
});
test('deadline over30s refuses authorization; stopped observer remains idempotent', async () => {
    const h = harness({ observer: { deadlineMs: 30001 } });
    assert.equal((await h.observer.run()).classification, 'TRANSPORT_FAILURE'); assert.equal(h.gates(), 0);
    const k = harness(); const run = k.observer.run(); await flush(); k.observer.stop(); k.observer.stop();
    assert.equal((await run).classification, 'NO_PAUSE'); assert.equal(k.transport.closes, 1);
});
test('send acceptance without explicit response ACK cannot confirm cleanup', async () => {
    const h = harness({ onReload: localReload, unconfirmed: 'Debugger.resume' });
    const r = await h.observer.run(); assert.equal(r.classification, 'CLEANUP_UNCONFIRMED');
    assert.equal(r.cleanup.resume, 'UNCONFIRMED'); assert.equal(h.transport.detaches, 1);
});
test('detach deadline does not fabricate close or released state', async () => {
    const h = harness({ onReload: localReload, hangDetach: true });
    const running = h.observer.run(); await flush(); h.clock.advance(100); await flush();
    const r = await running; assert.equal(r.classification, 'CLEANUP_UNCONFIRMED');
    assert.equal(r.cleanup.detach, 'UNCONFIRMED'); assert.equal(r.cleanup.close, 'UNCONFIRMED');
    assert.equal(h.transport.detaches, 1); assert.equal(h.transport.closes, 0);
    assert.equal(h.observer.state(), 'CLEANUP');
});
test('listener removal failure does not become confirmed cleanup', async () => {
    const h = harness({ onReload: localReload });
    const subscribe = h.transport.subscribe.bind(h.transport);
    h.transport.subscribe = (event, fn) => { const remove = subscribe(event, fn); return () => { remove(); return false; }; };
    const r = await h.observer.run(); assert.equal(r.classification, 'CLEANUP_UNCONFIRMED');
    assert.equal(r.cleanup.listeners, 'UNCONFIRMED');
});
