import { qualifyG14SArtifact } from './main-debugger-observer.mjs';
import { ROOT, PROFILE } from './isolated-edge-environment.mjs';

// Protocol adapter ONLY. A trusted caller supplies an already authorized wire.
// No WebSocket factory, endpoint discovery, process/CLI, filesystem or logger.
const own = (v, k) => {
    const d = v && Object.getOwnPropertyDescriptor(v, k);
    if (!d || !Object.hasOwn(d, 'value')) throw Error('INVALID_PROTOCOL');
    return d.value;
};
const has = (v, k) => !!v && Object.hasOwn(v, k);
const id = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const exact = (v, keys) => !!v && typeof v === 'object' && !Array.isArray(v) &&
    Object.getOwnPropertyNames(v).length === keys.length && keys.every(k => has(v, k));
const fail = () => Error('CDP_UNCONFIRMED');

export function createCdpAdapter({ artifact, authorization, binding, wire, timeoutMs = 2000,
    clock = { now: () => performance.now(), setTimeout, clearTimeout } } = {}) {
    // No wire methods called until source and independent host binding pass.
    qualifyG14SArtifact(artifact);
    const fields = ['root', 'profile', 'environmentSHA256', 'processId', 'processStarted', 'targetId', 'sessionId'];
    if (!authorization || authorization.approved !== true || authorization.boundWire !== wire ||
        !binding || !fields.every(k => binding[k] === authorization[k]) ||
        binding.root !== ROOT || binding.profile !== PROFILE || !/^[0-9a-f]{64}$/.test(binding.environmentSHA256 || '') ||
        !Number.isSafeInteger(binding.processId) || binding.processId < 1 ||
        typeof binding.processStarted !== 'string' || !binding.processStarted.length ||
        !id(binding.targetId) || !id(binding.sessionId) || binding.connected !== true ||
        authorization.exclusivePage !== true || authorization.ownsSession !== true || authorization.ownsWire !== true ||
        !['write', 'subscribe', 'close'].every(k => typeof wire?.[k] === 'function') ||
        !Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 5000) throw Error('UNAUTHORIZED_TRANSPORT');
    const sessionId = binding.sessionId, targetId = binding.targetId;
    const expires = clock.now() + 30000;
    const pending = new Map(), listeners = new Map();
    let next = 0, closed = false, failed = false, enableAttempted = false, enabled = false;
    let reloads = 0, pauseSeen = false, ownsPause = false, resumeAttempted = false, disableAttempted = false;
    let detachPromise, closePromise, detachAck = false, detached = false;
    let finishDetach, finishClose, detachTimer, closeTimer;
    let listenerRemovalConfirmed = true;
    const removers = [];
    const emit = (name, value) => {
        for (const fn of [...(listeners.get(name) || [])]) {
            try { fn(value); } catch { failed = true; }
        }
    };
    function rejectPending() {
        for (const entry of pending.values()) { clock.clearTimeout(entry.timer); entry.reject(fail()); }
        pending.clear();
    }
    function request(method, params, root = false) {
        if (closed || failed || clock.now() >= expires || pending.size >= 2 || next >= 16) return Promise.reject(fail());
        const requestId = ++next;
        return new Promise((resolve, reject) => {
            const timer = clock.setTimeout(() => { pending.delete(requestId); reject(fail()); }, Math.min(timeoutMs, expires - clock.now()));
            pending.set(requestId, { resolve, reject, timer, session: root ? null : sessionId });
            const command = { id: requestId, method, params };
            if (!root) command.sessionId = sessionId;
            // write() acceptance is NEVER a protocol ACK.
            try { if (wire.write(command) === false) throw fail(); }
            catch { pending.delete(requestId); clock.clearTimeout(timer); reject(fail()); }
        });
    }
    const finishDetachIfProven = () => { if (detachAck && detached && finishDetach) { clock.clearTimeout(detachTimer); finishDetach(true); } };
    function message(raw) {
        if (closed) return;
        let m, malformedPause = false;
        try {
            if (typeof raw === 'string') { if (raw.length > 1048576) throw fail(); m = JSON.parse(raw); }
            else m = raw;
            if (has(m, 'id')) {
                const key = own(m, 'id'), entry = pending.get(key);
                if (!entry) return; // Duplicate/stale/unknown response cannot ACK.
                const responseSession = has(m, 'sessionId') ? own(m, 'sessionId') : null;
                if (responseSession !== entry.session) return;
                const valid = !has(m, 'error') && has(m, 'result') && typeof own(m, 'result') === 'object' && own(m, 'result') !== null &&
                    !Object.getOwnPropertyNames(m).some(k => !['id', 'sessionId', 'result'].includes(k));
                pending.delete(key); clock.clearTimeout(entry.timer);
                if (!valid) entry.reject(fail()); else entry.resolve(true);
                return;
            }
            const method = own(m, 'method');
            if (method === 'Target.detachedFromTarget') {
                if (has(m, 'sessionId')) return;
                const params = own(m, 'params');
                if (own(params, 'sessionId') !== sessionId || (has(params, 'targetId') && own(params, 'targetId') !== targetId)) return;
                detached = true; finishDetachIfProven();
                if (!detachPromise) { failed = true; rejectPending(); emit('disconnect'); }
                return;
            }
            if (!['Debugger.scriptParsed', 'Debugger.paused'].includes(method)) return;
            if (own(m, 'sessionId') !== sessionId) return;
            const params = own(m, 'params');
            if (method === 'Debugger.scriptParsed') {
                // Never inspect URL, source, execution-context objects or data.
                const value = { hash: own(params, 'hash'), scriptId: own(params, 'scriptId'),
                    startLine: own(params, 'startLine'), startColumn: own(params, 'startColumn') };
                if (!id(value.scriptId) || !/^[0-9a-f]{64}$/.test(value.hash) ||
                    !Number.isSafeInteger(value.startLine) || !Number.isSafeInteger(value.startColumn)) throw fail();
                emit('Debugger.scriptParsed', value);
            } else if (method === 'Debugger.paused' && !pauseSeen) {
                pauseSeen = true; ownsPause = enabled && reloads === 1;
                malformedPause = true;
                const reason = own(params, 'reason');
                if (reason !== 'other') { emit('Debugger.paused', { reason: 'exception' }); return; }
                const input = own(params, 'callFrames'), length = own(input, 'length');
                if (!Array.isArray(input) || !Number.isSafeInteger(length) || length < 1 || length > 10000) throw fail();
                const callFrames = [];
                for (let i = 0; i < Math.min(4, length); i++) {
                    const loc = own(own(input, String(i)), 'location');
                    const location = { scriptId: own(loc, 'scriptId'), lineNumber: own(loc, 'lineNumber'), columnNumber: own(loc, 'columnNumber') };
                    if (!id(location.scriptId) || !Number.isSafeInteger(location.lineNumber) || location.lineNumber < 0 ||
                        !Number.isSafeInteger(location.columnNumber) || location.columnNumber < 0) throw fail();
                    callFrames.push({ location });
                }
                emit('Debugger.paused', { reason: 'other', callFrames });
            }
        } catch {
            // Do not inspect/stringify raw input or the thrown exception.
            if (malformedPause) emit('Debugger.paused', { reason: 'other', callFrames: [] });
            else { failed = true; rejectPending(); emit('disconnect'); }
        }
    }
    function connectionClosed() {
        if (closed) return;
        closed = true; rejectPending(); emit('disconnect');
        for (const remove of removers) { try { if (remove() !== true) listenerRemovalConfirmed = false; } catch { listenerRemovalConfirmed = false; } }
        listeners.clear();
        if (finishClose) { clock.clearTimeout(closeTimer); finishClose(listenerRemovalConfirmed); }
    }
    try {
        for (const [event, fn] of [['message', message], ['close', connectionClosed], ['error', () => { failed = true; rejectPending(); emit('disconnect'); }]]) {
            const remove = wire.subscribe(event, fn);
            if (typeof remove !== 'function') throw fail();
            removers.push(remove);
        }
    } catch {
        for (const remove of removers) { try { remove(); } catch {} }
        try { wire.close(); } catch {}
        throw Error('CLEANUP_UNCONFIRMED');
    }
    const transport = Object.freeze({
        subscribe(name, fn) {
            if (!['Debugger.scriptParsed', 'Debugger.paused', 'disconnect'].includes(name) || typeof fn !== 'function') throw fail();
            if (!listeners.has(name)) listeners.set(name, new Set());
            listeners.get(name).add(fn);
            return () => listeners.get(name)?.delete(fn) === true;
        },
        async send(method, params) {
            if (detachPromise || closePromise) throw fail();
            let safeParams = {};
            try {
            if (method === 'Debugger.enable' && exact(params, []) && !enableAttempted) enableAttempted = true;
            else if (method === 'Debugger.setPauseOnExceptions' && enabled && exact(params, ['state']) && own(params, 'state') === 'none') safeParams = { state: 'none' };
            else if (method === 'Debugger.setBreakpointsActive' && enabled && exact(params, ['active']) && own(params, 'active') === true) safeParams = { active: true };
            else if (method === 'Page.reload' && enabled && exact(params, ['ignoreCache']) && own(params, 'ignoreCache') === false && reloads === 0) { reloads++; safeParams = { ignoreCache: false }; }
            else if (method === 'Debugger.resume' && exact(params, []) && ownsPause && !resumeAttempted) resumeAttempted = true;
            else if (method === 'Debugger.disable' && exact(params, []) && enableAttempted && !disableAttempted) disableAttempted = true;
            else throw fail();
            } catch { throw fail(); }
            const ack = await request(method, safeParams);
            if (method === 'Debugger.enable') enabled = true;
            if (method === 'Debugger.disable') enabled = false;
            if (method === 'Debugger.resume') ownsPause = false;
            return ack;
        },
        detach() {
            if (detachPromise) return detachPromise;
            detachPromise = new Promise(resolve => { finishDetach = resolve; detachTimer = clock.setTimeout(() => resolve(false), timeoutMs); });
            request('Target.detachFromTarget', { sessionId }, true).then(() => { detachAck = true; finishDetachIfProven(); }, () => { clock.clearTimeout(detachTimer); finishDetach(false); });
            return detachPromise;
        },
        close() {
            if (closePromise) return closePromise;
            if (closed) return closePromise = Promise.resolve(listenerRemovalConfirmed);
            closePromise = new Promise(resolve => { finishClose = resolve; closeTimer = clock.setTimeout(() => resolve(false), timeoutMs); });
            try { wire.close(); } catch { clock.clearTimeout(closeTimer); finishClose(false); }
            return closePromise;
        }
    });
    return Object.freeze({ transport, authorize: () => Object.freeze({ authorized: true, connected: !closed && !failed && !detached && !closePromise && clock.now() < expires,
        exclusivePage: true, sessionOwned: true, transportOwned: true, transport }) });
}
