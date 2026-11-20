import { createCdpAdapter } from './main-debugger-cdp-adapter.mjs';

// G14-Z only: transport readiness, never the debugger observation run.
// Browser socket and target ownership must already be independently proven.
export function ownedWire(socket) {
    const subscriptions = new Set();
    let closed = false;
    const onClose = () => { closed = true; };
    socket.addEventListener('close', onClose);
    return Object.freeze({
        subscribe(name, fn) {
            if (!['message', 'close', 'error'].includes(name)) throw Error('WIRE_DENIED');
            const listener = name === 'message' ? event => fn(event.data) : () => fn();
            socket.addEventListener(name, listener);
            const record = { name, listener }; subscriptions.add(record);
            return () => { if (!subscriptions.delete(record)) return false; socket.removeEventListener(name, listener); return true; };
        },
        write(command) {
            if (closed || socket.readyState !== 1) return false;
            socket.send(JSON.stringify(command)); return true; // Not an ACK.
        },
        close() { socket.close(1000); },
        release() {
            if (!closed || subscriptions.size) return false;
            socket.removeEventListener('close', onClose); return true;
        }
    });
}

export async function createOwnedBlankSession(wire, timeoutMs = 1500) {
    // No discovery/getTargets/getTargetInfo/URLs, only a target created by us.
    let sequence = 100, waiter;
    const remove = wire.subscribe('message', raw => {
        let m; try { m = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { waiter?.reject(Error('PROTOCOL_INVALID')); return; }
        if (!waiter || m?.id !== waiter.id) return;
        if (m.sessionId !== undefined || m.error || !m.result || typeof m.result !== 'object') {
            waiter.reject(Error('PROTOCOL_INVALID')); return;
        }
        waiter.resolve(m.result);
    });
    const request = (method, params) => new Promise((resolve, reject) => {
        const id = ++sequence;
        const timer = setTimeout(() => reject(Error('ACK_TIMEOUT')), timeoutMs);
        waiter = { id, resolve: result => { clearTimeout(timer); waiter = null; resolve(result); },
            reject: error => { clearTimeout(timer); waiter = null; reject(error); } };
        try { if (wire.write({ id, method, params }) === false) waiter.reject(Error('WRITE_FAILED')); }
        catch { waiter?.reject(Error('WRITE_FAILED')); }
    });
    try {
        const created = await request('Target.createTarget', { url: 'about:blank', background: true });
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(created.targetId || '')) throw Error('TARGET_INVALID');
        const targetId = created.targetId;
        const attached = await request('Target.attachToTarget', { targetId, flatten: true });
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(attached.sessionId || '')) throw Error('SESSION_INVALID');
        return { targetId, sessionId: attached.sessionId };
    } finally { remove(); }
}

export async function qualifyOwnedTransport({ socket, artifact, binding, environmentSHA256 }) {
    const wire = ownedWire(socket);
    let adapter, result = { connection: true, correlatedACK: false, detach: false, close: false, listeners: false };
    try {
        const session = await createOwnedBlankSession(wire);
        result.correlatedACK = true;
        const trusted = { ...binding, ...session, environmentSHA256, connected: true };
        adapter = createCdpAdapter({ artifact, wire, binding: trusted,
            authorization: { ...trusted, approved: true, boundWire: wire, exclusivePage: true, ownsSession: true, ownsWire: true } });
        // Deliberately no observer.run(), Debugger.enable, Page.reload or evaluation.
        result.detach = await adapter.transport.detach();
    } finally {
        if (adapter) result.close = await adapter.transport.close();
        else {
            result.close = await new Promise(resolve => {
                const timer = setTimeout(() => resolve(false), 1500);
                const remove = wire.subscribe('close', () => { clearTimeout(timer); remove(); resolve(true); });
                wire.close();
            });
        }
        result.listeners = wire.release();
    }
    return result;
}
