import { createHash } from 'node:crypto';

// Offline prototype: no endpoint, socket factory, CLI, filesystem or MCP access.
// authorize() synchronously hands over an already authorized, exclusively owned
// page session. This module cannot discover, create or connect a transport.
const WORKER = '66b14f8682229076dcc6820095e6e627c1139e32d641807335f0432eefc59d2d';
const PROVENANCE = '5ceabbef0df0a9c1ce7bea68a932f1fd41ef49ab4bc0afe4940724b245c2d659';
const EXTRACTOR = 'd91c445e5b431fdd0b001a7b68f9e66b3b634defff52eb7f89832ff655b94016';
const sha = value => createHash('sha256').update(value).digest('hex');
const own = (value, key) => {
    const d = value && Object.getOwnPropertyDescriptor(value, key);
    if (!d || !Object.hasOwn(d, 'value')) throw Error('INVALID_METADATA');
    return d.value;
};

export function qualifyG14SArtifact({ worker, provenance } = {}) {
    if (!Buffer.isBuffer(worker) || !Buffer.isBuffer(provenance) ||
        sha(worker) !== WORKER || sha(provenance) !== PROVENANCE) throw Error('UNQUALIFIED_ARTIFACT');
    const p = JSON.parse(provenance.toString('utf8'));
    if (p.worker?.['src/bootstrap-extractor.js'] !== EXTRACTOR ||
        p.files?.['dist/worker.js'] !== WORKER || p.mainDebugger?.transformedExtractorSHA256 !== EXTRACTOR)
        throw Error('UNQUALIFIED_ARTIFACT');
    const text = worker.toString('utf8'), start = text.indexOf('function extractBootstrap() {');
    if (start < 0) throw Error('UNQUALIFIED_ARTIFACT');
    const boundary = /\r?\n\r?\nif \(typeof module/.exec(text.slice(start));
    if (!boundary) throw Error('UNQUALIFIED_ARTIFACT');
    const end = start + boundary.index;
    const source = text.slice(start, end);
    const at = source.indexOf('debugger;');
    if (at < 0 || source.indexOf('debugger;', at + 1) !== -1) throw Error('UNQUALIFIED_ARTIFACT');
    const prefix = source.slice(0, at).split(/\r?\n/);
    // Accept ONLY a script whose bytes equal the known serialized function.
    // Chromium wrapper/offset/hash differences => AMBIGUOUS_SOURCE. No source read.
    return Object.freeze({ scriptHash: sha(source), line: prefix.length - 1,
        column: prefix.at(-1).length, lineLengths: Object.freeze(source.split(/\r?\n/).map(s => s.length)) });
}

export function createDebuggerObserver({ artifact, authorize, deadlineMs = 30000,
    clock = { now: () => performance.now(), setTimeout, clearTimeout } } = {}) {
    let running, cleanupPromise, state = 'DISCONNECTED';
    const states = [state];
    let transport, alive = false, armed = false, enableAttempted = false, paused = false;
    let first, resolveFirst, uncertain = false, end, captureEnd;
    let identity, scriptId, ambiguous = false, frames = [];
    const removers = [];
    const move = next => { state = next; states.push(next); };
    const finish = value => { if (!first) { first = value; resolveFirst?.(value); } };
    const bounded = (action, until) => new Promise((resolve, reject) => {
        const remaining = until - clock.now();
        if (remaining <= 0) { uncertain = true; reject(Error('DEADLINE')); return; }
        let settled = false;
        const timer = clock.setTimeout(() => {
            if (settled) return;
            settled = true; uncertain = true; reject(Error('DEADLINE'));
        }, remaining);
        let result;
        try { result = action(); } catch { clock.clearTimeout(timer); reject(Error('TRANSPORT')); return; }
        Promise.resolve(result).then(value => {
            if (settled) return;
            settled = true; clock.clearTimeout(timer); resolve(value);
        }, () => {
            if (settled) return;
            settled = true; clock.clearTimeout(timer); reject(Error('TRANSPORT'));
        });
    });
    const send = async (method, params, until) => {
        const acknowledged = await bounded(() => {
        if (!alive) throw Error('DISCONNECTED');
        return transport.send(method, params);
        }, until);
        // Adapter contract: true ONLY after a correlated successful CDP reply,
        // never merely after queueing a send. No raw reply is retained here.
        if (acknowledged !== true) throw Error('UNCONFIRMED_COMMAND');
    };
    function parsed(event) {
        if (first) return;
        try {
            if (own(event, 'hash') !== identity.scriptHash) {
                if (scriptId !== undefined && own(event, 'scriptId') === scriptId) ambiguous = true;
                return;
            }
            const id = own(event, 'scriptId');
            if (typeof id !== 'string' || !id.length || id.length > 256 ||
                own(event, 'startLine') !== 0 || own(event, 'startColumn') !== 0) { ambiguous = true; return; }
            if (scriptId !== undefined && scriptId !== id) ambiguous = true;
            scriptId = id;
        } catch { ambiguous = true; }
    }
    function pause(event) {
        if (first) return;
        if (!armed) { uncertain = true; finish('UNRELATED_PAUSE'); return; }
        paused = true; move('PAUSED');
        try {
            if (own(event, 'reason') !== 'other') { finish('UNRELATED_PAUSE'); return; }
            const callFrames = own(event, 'callFrames'), length = own(callFrames, 'length');
            if (!Array.isArray(callFrames) || !Number.isSafeInteger(length) || length < 1 || length > 10000)
                throw Error('INVALID_METADATA');
            const top = own(own(callFrames, '0'), 'location');
            if (ambiguous || scriptId === undefined || own(top, 'scriptId') !== scriptId) {
                finish('AMBIGUOUS_SOURCE'); return;
            }
            if (own(top, 'lineNumber') !== identity.line || own(top, 'columnNumber') !== identity.column) {
                finish('UNRELATED_PAUSE'); return;
            }
            for (let i = 0; i < Math.min(4, length); i++) {
                const loc = own(own(callFrames, String(i)), 'location');
                if (own(loc, 'scriptId') !== scriptId) continue;
                const line = own(loc, 'lineNumber'), column = own(loc, 'columnNumber');
                if (!Number.isSafeInteger(line) || line < 0 || line >= identity.lineLengths.length ||
                    !Number.isSafeInteger(column) || column < 0 || column > identity.lineLengths[line])
                    throw Error('INVALID_METADATA');
                frames.push(Object.freeze({ frame: i === 0 ? 'LOCAL_STOP' : 'SOURCE_FRAME', line: line + 1, column: column + 1 }));
            }
            finish('LOCAL_INVALID_SOURCE');
        } catch { frames = []; finish('AMBIGUOUS_SOURCE'); }
    }
    async function cleanup() {
        if (cleanupPromise) return cleanupPromise;
        cleanupPromise = (async () => {
            move('CLEANUP'); armed = false;
            const proof = { resume: 'NOT_NEEDED', disable: 'NOT_NEEDED', listeners: 'CONFIRMED',
                detach: 'UNCONFIRMED', close: 'UNCONFIRMED' };
            if (paused) {
                try { await send('Debugger.resume', {}, end); proof.resume = 'CONFIRMED'; }
                catch { proof.resume = 'UNCONFIRMED'; }
            }
            if (enableAttempted) {
                try { await send('Debugger.disable', {}, end); proof.disable = 'CONFIRMED'; }
                catch { proof.disable = 'UNCONFIRMED'; }
            }
            for (const remove of removers) {
                try { if (remove() !== true) proof.listeners = 'UNCONFIRMED'; }
                catch { proof.listeners = 'UNCONFIRMED'; }
            }
            try { if (await bounded(() => transport.detach(), end) === true) proof.detach = 'CONFIRMED'; } catch { /* Fixed outcome only. */ }
            try { if (await bounded(() => transport.close(), end) === true) proof.close = 'CONFIRMED'; } catch { /* Fixed outcome only. */ }
            alive = false;
            if (proof.close === 'CONFIRMED') move('DISCONNECTED');
            return { ...proof, confirmed: !uncertain && Object.values(proof).every(v => v !== 'UNCONFIRMED') };
        })();
        return cleanupPromise;
    }
    const output = (observation, proof) => {
        const result = Object.freeze({ classification: proof.confirmed ? observation : 'CLEANUP_UNCONFIRMED',
            observation, frames: Object.freeze(frames.slice(0, 4)), observerAffected: true,
            cleanup: Object.freeze(proof), states: Object.freeze([...states]) });
        if (Buffer.byteLength(JSON.stringify(result)) > 2048) throw Error('SANITIZED_OUTPUT_LIMIT');
        return result;
    };
    async function execute() {
        // Failure before authorization causes zero transport calls.
        try { identity = qualifyG14SArtifact(artifact); }
        catch { return output('AMBIGUOUS_SOURCE', { confirmed: true, acquisition: 'NOT_ACQUIRED' }); }
        if (!Number.isFinite(deadlineMs) || deadlineMs < 10 || deadlineMs > 30000)
            return output('TRANSPORT_FAILURE', { confirmed: true, acquisition: 'NOT_ACQUIRED' });
        end = clock.now() + deadlineMs;
        captureEnd = end - Math.min(5000, deadlineMs / 4);
        let grant;
        try { grant = authorize?.(); } catch { /* No acquired handle. */ }
        if (!grant || grant.authorized !== true || grant.connected !== true || grant.exclusivePage !== true ||
            grant.sessionOwned !== true || grant.transportOwned !== true ||
            !['send', 'subscribe', 'detach', 'close'].every(k => typeof grant.transport?.[k] === 'function'))
            return output('TRANSPORT_FAILURE', { confirmed: true, acquisition: 'NOT_ACQUIRED' });
        transport = grant.transport; alive = true; move('CONNECTED');
        const observation = new Promise(resolve => { resolveFirst = resolve; });
        let captureTimer;
        try {
            for (const [event, handler] of [['Debugger.scriptParsed', parsed], ['Debugger.paused', pause],
                ['disconnect', () => { alive = false; finish('TRANSPORT_FAILURE'); }]]) {
                const remove = transport.subscribe(event, handler);
                if (typeof remove !== 'function') throw Error('LISTENER_OWNERSHIP');
                removers.push(remove);
            }
            enableAttempted = true;
            await send('Debugger.enable', {}, captureEnd);
            if (!first) await send('Debugger.setPauseOnExceptions', { state: 'none' }, captureEnd);
            if (!first) await send('Debugger.setBreakpointsActive', { active: true }, captureEnd);
            if (!first) {
                armed = true; move('ARMED');
                captureTimer = clock.setTimeout(() => finish('NO_PAUSE'), Math.max(0, captureEnd - clock.now()));
                await send('Page.reload', { ignoreCache: false }, captureEnd);
            }
            if (!first) await observation;
        } catch { finish('TRANSPORT_FAILURE'); }
        finally { if (captureTimer !== undefined) clock.clearTimeout(captureTimer); }
        move('CLASSIFIED');
        return output(first || 'TRANSPORT_FAILURE', await cleanup());
    }
    return Object.freeze({
        run() { return running ||= execute(); },
        // Signal a bounded stop; never run concurrent cleanup against active setup.
        stop() { if (!running) return undefined; finish('NO_PAUSE'); return running; },
        state() { return state; }
    });
}
