import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ROOT, PROFILE, qualifyIsolatedRoot, launcherConfiguration, fingerprint } from '../tools/isolated-edge-environment.mjs';
import { createCdpAdapter } from '../tools/main-debugger-cdp-adapter.mjs';
import { qualifyG14SArtifact, createDebuggerObserver } from '../tools/main-debugger-observer.mjs';
const artifact = { worker: fs.readFileSync('build/g14-s-main-debugger-dev-20261106/dist/worker.js'),
    provenance: fs.readFileSync('build/g14-s-main-debugger-dev-20261106/provenance.json') };
const identity = qualifyG14SArtifact(artifact);
const rootMetadata = () => ({ root: ROOT, rootExists: false, parentExists: true, parentOwned: true,
    ancestorReparsePoint: false, productRoot: 'C:\\FixtureWorkspace\\LiveFlow',
    forbiddenRoots: ['C:\\FixtureProfiles\\Edge\\User Data'] });
const flush = async () => { for (let i = 0; i < 100; i++) await Promise.resolve(); };
function fakeClock() {
    let now = 0, next = 0; const timers = new Map();
    return { now: () => now, setTimeout(fn, ms) { const id = ++next; timers.set(id, { fn, at: now + ms }); return id; },
        clearTimeout(id) { timers.delete(id); }, advance(ms) { now += ms; for (const [id, t] of [...timers]) if (t.at <= now) { timers.delete(id); t.fn(); } } };
}
class Wire {
    constructor(options = {}) { this.options = options; this.listeners = new Map(); this.writes = []; this.closes = 0; this.subscriptions = 0; }
    subscribe(name, fn) {
        this.subscriptions++; if (!this.listeners.has(name)) this.listeners.set(name, new Set()); this.listeners.get(name).add(fn);
        return () => this.listeners.get(name).delete(fn);
    }
    emit(name, value) { for (const fn of [...(this.listeners.get(name) || [])]) fn(value); }
    ack(command, patch = {}) {
        const response = { id: command.id, ...(command.sessionId ? { sessionId: command.sessionId } : {}), result: {}, ...patch };
        this.emit('message', response);
    }
    write(command) {
        this.writes.push(command);
        if (this.options.noAck === command.method || this.options.manual) return true;
        if (this.options.fail === command.method) { this.ack(command, { error: { message: 'CANARY_PRIVATE' } }); return true; }
        this.ack(command);
        if (command.method === 'Page.reload') this.options.onReload?.(this);
        if (command.method === 'Target.detachFromTarget' && !this.options.noDetachEvent)
            this.emit('message', { method: 'Target.detachedFromTarget', params: { sessionId: 'owned-session', targetId: 'owned-target' } });
        return true;
    }
    close() { this.closes++; if (!this.options.noCloseEvent) this.emit('close'); return true; }
}
function setup(options = {}) {
    const clock = fakeClock(), wire = new Wire(options);
    const binding = { root: ROOT, profile: PROFILE, environmentSHA256: 'a'.repeat(64), processId: 123,
        processStarted: 'mock-start', targetId: 'owned-target', sessionId: 'owned-session', connected: true, ...options.binding };
    const authorization = { ...binding, approved: true, exclusivePage: true, ownsSession: true, ownsWire: true,
        boundWire: wire, ...options.authorization };
    const adapter = createCdpAdapter({ artifact, binding, authorization, wire, clock, timeoutMs: 10 });
    const observer = createDebuggerObserver({ artifact, authorize: adapter.authorize, clock, deadlineMs: 100 });
    return { clock, wire, binding, authorization, adapter, observer };
}
function localPause(wire, patch = {}) {
    wire.emit('message', { method: 'Debugger.scriptParsed', sessionId: 'owned-session', params: {
        hash: identity.scriptHash, scriptId: 'private-script', startLine: 0, startColumn: 0 } });
    wire.emit('message', { method: 'Debugger.paused', sessionId: 'owned-session', params: {
        reason: 'other', callFrames: [{ location: { scriptId: 'private-script', lineNumber: identity.line, columnNumber: identity.column } }], ...patch } });
}
test('deterministic fresh root is separate; planner/config have no auto-start', () => {
    const plan = qualifyIsolatedRoot(rootMetadata());
    const config = launcherConfiguration({ plan, executableSHA256: 'b'.repeat(64), executableVersion: 'mock-version' });
    assert.equal(plan.root, ROOT); assert.equal(config.autoStart, false); assert.equal(config.startupApproved, false);
    assert.equal(config.profileSyncAllowed, false); assert.equal(config.accountImportAllowed, false);
    assert.ok(config.arguments.includes('--remote-debugging-address=127.0.0.1'));
    assert.ok(config.arguments.includes('--remote-debugging-port=0'));
    assert.equal(config.arguments.some(v => /0\.0\.0\.0|allow-origins|proxy/.test(v)), false);
    assert.match(fingerprint(JSON.stringify(config)), /^[0-9a-f]{64}$/);
});
test('existing/unknown root, shared/default/protected root and ownership ambiguity reject', () => {
    for (const patch of [{ rootExists: true }, { rootExists: undefined }, { parentOwned: false },
        { ancestorReparsePoint: true }, { root: rootMetadata().forbiddenRoots[0] },
        { productRoot: ROOT }, { forbiddenRoots: [ROOT] }, { forbiddenRoots: ['relative-unknown-root'] }]) assert.throws(() => qualifyIsolatedRoot({ ...rootMetadata(), ...patch }));
});
test('missing authorization/wrong independently bound target refuses all wire activity', () => {
    const wire = new Wire();
    assert.throws(() => createCdpAdapter({ artifact, wire }));
    const base = { root: ROOT, profile: PROFILE, environmentSHA256: 'a'.repeat(64), processId: 1, processStarted: 'mock',
        targetId: 'target', sessionId: 'session', connected: true };
    for (const patch of [{ targetId: 'wrong' }, { root: 'C:\\normal' }, { profile: 'Default' }, { processId: 2 },
        { environmentSHA256: 'b'.repeat(64) }]) {
        assert.throws(() => createCdpAdapter({ artifact, wire, binding: { ...base, ...patch }, authorization: {
            ...base, approved: true, boundWire: wire, exclusivePage: true, ownsWire: true, ownsSession: true } }));
    }
    assert.equal(wire.subscriptions, 0); assert.equal(wire.writes.length, 0); assert.equal(wire.closes, 0);
});
test('wrong G14-S artifact refuses before transport', () => {
    const wire = new Wire(); assert.throws(() => createCdpAdapter({ artifact: { ...artifact, provenance: Buffer.from('{}') }, wire }));
    assert.equal(wire.subscriptions, 0);
});
test('send acceptance is not ACK; wrong id/session cannot resolve, matching response can', async () => {
    const h = setup({ manual: true }); let resolved = false;
    const pending = h.adapter.transport.send('Debugger.enable', {}).then(v => { resolved = v; return v; });
    await flush(); assert.equal(resolved, false);
    const c = h.wire.writes[0]; h.wire.ack(c, { id: c.id + 1 }); h.wire.ack(c, { sessionId: 'foreign-session' });
    await flush(); assert.equal(resolved, false);
    h.wire.ack(c); assert.equal(await pending, true);
    h.wire.options.manual = false;
    await h.adapter.transport.send('Debugger.disable', {}); assert.equal(await h.adapter.transport.detach(), true); assert.equal(await h.adapter.transport.close(), true);
});
test('actual observer+adapter correct pause, one reload, strict correlated owned cleanup', async () => {
    const h = setup({ onReload: localPause }); const r = await h.observer.run();
    assert.equal(r.classification, 'LOCAL_INVALID_SOURCE'); assert.equal(r.cleanup.confirmed, true);
    assert.equal(h.wire.writes.filter(x => x.method === 'Page.reload').length, 1);
    assert.equal(h.wire.writes.filter(x => x.method === 'Target.detachFromTarget').length, 1);
    assert.equal(h.wire.closes, 1);
    assert.equal(r.frames[0].line, identity.line + 1);
    assert.equal(await h.adapter.transport.detach(), true); assert.equal(await h.adapter.transport.close(), true);
    assert.equal(h.wire.closes, 1);
});
test('malformed protocol responses do not ACK or leak payload', async () => {
    for (const patch of [{ result: null }, { extra: 'CANARY_PRIVATE' }, { error: { message: 'CANARY_PRIVATE' } }]) {
        const h = setup({ manual: true }); const pending = h.adapter.transport.send('Debugger.enable', {});
        const rejected = assert.rejects(pending, e => e.message === 'CDP_UNCONFIRMED');
        h.wire.ack(h.wire.writes[0], patch); await rejected;
        h.wire.options.manual = false; await h.adapter.transport.detach(); await h.adapter.transport.close();
    }
});
test('response getter fault rejects pending instead of losing its waiter', async () => {
    const h = setup({ manual: true }); const pending = h.adapter.transport.send('Debugger.enable', {});
    const rejected = assert.rejects(pending, e => e.message === 'CDP_UNCONFIRMED');
    const c = h.wire.writes[0], response = { id: c.id, sessionId: c.sessionId };
    Object.defineProperty(response, 'result', { get() { throw 'RAW_SECRET'; } }); h.wire.emit('message', response);
    await rejected; assert.equal(await h.adapter.transport.close(), true);
});
test('unrelated pause and duplicate pause stop without another reload', async () => {
    const h = setup({ onReload(w) { localPause(w, { reason: 'exception', data: 'CANARY_PRIVATE' }); localPause(w); } });
    const r = await h.observer.run(); assert.equal(r.classification, 'UNRELATED_PAUSE');
    assert.equal(h.wire.writes.filter(x => x.method === 'Page.reload').length, 1);
    assert.equal(h.wire.writes.filter(x => x.method === 'Debugger.resume').length, 1);
    assert.equal(JSON.stringify(r).includes('CANARY'), false);
});
test('unqualified source never uses function-name fallback', async () => {
    const h = setup({ onReload(w) { w.emit('message', { method: 'Debugger.paused', sessionId: 'owned-session', params: {
        reason: 'other', callFrames: [{ functionName: 'stop', location: { scriptId: 'unknown', lineNumber: identity.line, columnNumber: identity.column } }] } }); } });
    assert.equal((await h.observer.run()).classification, 'AMBIGUOUS_SOURCE');
});
test('observer capture deadline includes cleanup and does not invent a pause', async () => {
    const h = setup(); const run = h.observer.run(); await flush(); h.clock.advance(75); await flush();
    const r = await run; assert.equal(r.classification, 'NO_PAUSE'); assert.equal(r.cleanup.confirmed, true);
    assert.equal(h.wire.writes.some(x => x.method === 'Debugger.resume'), false);
});
test('failed resume/detach and missing detach event return CLEANUP_UNCONFIRMED', async () => {
    for (const options of [{ fail: 'Debugger.resume' }, { fail: 'Target.detachFromTarget' }, { noDetachEvent: true }]) {
        const h = setup({ onReload: localPause, ...options }); const run = h.observer.run(); await flush();
        h.clock.advance(10); await flush(); const r = await run;
        assert.equal(r.classification, 'CLEANUP_UNCONFIRMED');
        assert.equal(h.wire.writes.filter(x => x.method === 'Target.detachFromTarget').length, 1);
    }
});
test('socket-close request without close event is not confirmed or endpoint removal', async () => {
    const h = setup({ onReload: localPause, noCloseEvent: true }); const run = h.observer.run(); await flush();
    h.clock.advance(10); await flush(); const r = await run;
    assert.equal(r.classification, 'CLEANUP_UNCONFIRMED'); assert.equal(r.cleanup.close, 'UNCONFIRMED');
    assert.equal(h.wire.closes, 1); assert.equal('endpointRemoved' in r, false);
});
test('wrong-session events ignored; own detached event requires correct root/target', async () => {
    const h = setup({ noDetachEvent: true }); const detach = h.adapter.transport.detach();
    h.wire.emit('message', { method: 'Target.detachedFromTarget', sessionId: 'foreign', params: { sessionId: 'owned-session', targetId: 'owned-target' } });
    h.wire.emit('message', { method: 'Target.detachedFromTarget', params: { sessionId: 'owned-session', targetId: 'wrong-target' } });
    let done = false; detach.then(() => { done = true; }); await flush(); assert.equal(done, false);
    h.clock.advance(10); await flush(); assert.equal(await detach, false); await h.adapter.transport.close();
});
test('sensitive fields untouched, sanitized frame cap and raw JSON never persisted', async () => {
    let sensitiveReads = 0;
    const h = setup({ onReload(w) {
        const params = { hash: identity.scriptHash, scriptId: 'private-script', startLine: 0, startColumn: 0 };
        Object.defineProperty(params, 'url', { get() { sensitiveReads++; throw 'CANARY_PRIVATE'; } });
        w.emit('message', { method: 'Debugger.scriptParsed', sessionId: 'owned-session', params });
        const frames = Array.from({ length: 8 }, () => {
            const f = { location: { scriptId: 'private-script', lineNumber: identity.line, columnNumber: identity.column } };
            for (const key of ['scopeChain', 'this', 'returnValue', 'url', 'functionName']) Object.defineProperty(f, key, { get() { sensitiveReads++; throw 'CANARY_PRIVATE'; } });
            return f;
        });
        w.emit('message', { method: 'Debugger.paused', sessionId: 'owned-session', params: { reason: 'other', callFrames: frames } });
    } });
    const r = await h.observer.run(), text = JSON.stringify(r);
    assert.equal(r.classification, 'LOCAL_INVALID_SOURCE'); assert.equal(sensitiveReads, 0); assert.equal(r.frames.length, 4);
    assert.ok(Buffer.byteLength(text) <= 2048); assert.equal(text.includes('private-script'), false); assert.equal(text.includes('CANARY_PRIVATE'), false);
});
test('unknown commands/parameters and inherited serialization hooks cannot reach wire', async () => {
    const h = setup();
    for (const method of ['Browser.close', 'Target.closeTarget', 'Target.getTargets', 'Runtime.evaluate', 'Network.enable', 'Console.enable', 'Page.navigate'])
        await assert.rejects(h.adapter.transport.send(method, {}));
    assert.equal(h.wire.writes.length, 0);
    await h.adapter.transport.send('Debugger.enable', {}); let reads = 0;
    const params = Object.assign(Object.create({ toJSON() { reads++; throw 'CANARY'; } }), { state: 'none' });
    await h.adapter.transport.send('Debugger.setPauseOnExceptions', params);
    assert.equal(Object.getPrototypeOf(h.wire.writes.at(-1).params), Object.prototype);
    JSON.stringify(h.wire.writes.at(-1)); assert.equal(reads, 0);
    await h.adapter.transport.send('Debugger.disable', {}); await h.adapter.transport.detach(); await h.adapter.transport.close();
});
test('duplicate ACK/cleanup and second reload do not create extra target/page work', async () => {
    const h = setup({ onReload: localPause }); await h.observer.run();
    for (const c of h.wire.writes) h.wire.ack(c);
    await assert.rejects(h.adapter.transport.send('Page.reload', { ignoreCache: false }));
    const a = h.adapter.transport.detach(), b = h.adapter.transport.detach(); assert.equal(a, b);
    const c = h.adapter.transport.close(), d = h.adapter.transport.close(); assert.equal(c, d);
    assert.equal(h.wire.closes, 1); assert.equal(h.wire.writes.filter(x => x.method === 'Page.reload').length, 1);
});
test('no actual network, process, MCP, filesystem writer or autostart imports', () => {
    for (const f of ['tools/main-debugger-cdp-adapter.mjs', 'tools/isolated-edge-environment.mjs']) {
        const source = fs.readFileSync(f, 'utf8');
        assert.equal(/^import .*node:(?:net|http|https|fs|child_process)|^import .*playwright/m.test(source), false);
        assert.equal(/\b(?:console|fetch|WebSocket)\s*[.(]|writeFile|spawn\(/.test(source), false);
    }
});
test('unsubscribed Runtime/Network/Console event params never inspected', async () => {
    const h = setup(); let reads = 0;
    for (const method of ['Runtime.executionContextCreated', 'Network.responseReceived', 'Console.messageAdded']) {
        const event = { method, sessionId: 'owned-session' };
        Object.defineProperty(event, 'params', { get() { reads++; throw 'PRIVATE'; } });
        h.wire.emit('message', event);
    }
    assert.equal(reads, 0); assert.equal(h.wire.writes.length, 0);
    await h.adapter.transport.detach(); await h.adapter.transport.close();
});
