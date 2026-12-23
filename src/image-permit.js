'use strict';
// CQ-44A, extended by CQ-44A2: every cause has its own word and count, and the page can tell the popup that nothing can be granted.
// The page side of the shared image budget. It asks the Worker for a grant before each request and tells it how the request ended.
// A port is open only while images are wanted. A lost port, a late or a missing answer grants nothing and is tried again after a rest.
const PORT = 'lf-cq44-image-budget-v1', KINDS = ['AVATAR', 'CUSTOM_EMOJI'];
const bounds = Object.freeze({ flying: 2, answer: 3000, quiet: 3000, longest: 1920000, fault: 1000, faults: 60000, use: 1000, trouble: 10000 });
// The answers of the Worker and the faults of this side. The first five are limits or an ordinary wait, the others are failures before any request.
const names = Object.freeze({ RATE: 'no_rate', BUDGET: 'no_budget', REST: 'no_rest', BUSY: 'no_busy', WORKER_NOT_READY: 'not_ready', LOCK_UNAVAILABLE: 'fail_lock', STORAGE_READ_FAILED: 'fail_read',
    STORAGE_WRITE_FAILED: 'fail_write', STORAGE_VERIFY_FAILED: 'fail_verify', RECORD_INVALID: 'fail_record', PORT_DISCONNECTED: 'fail_port', GRANT_TIMEOUT: 'fail_timeout', UNAVAILABLE: 'fail_other' });
function createImagePermits({ connect, clock, later, cancel, changed, note = () => {} }) {
    const asks = new Map(), grants = [], used = new Map();
    const blocked = Object.fromEntries(KINDS.map(kind => [kind, { until: 0, code: '' }]));
    const counts = { asks: 0, grants: 0, faults: 0, unused: 0, known: false, hour: 0, hour_bytes: 0, ...Object.fromEntries(Object.values(names).map(name => [name, 0])) };
    let port = null, next = 0, faults = 0, quiet = null;
    // Failures since the last grant, and when they began.
    let troubles = 0, since = 0;

    function block(kind, ms, code) {
        // Without an icon left there may still be a stamp left, not the other way round.
        for (const one of kind === 'CUSTOM_EMOJI' ? KINDS : [kind]) blocked[one] = { until: clock() + ms, code };
    }
    function tell(code) {
        counts[names[code]]++;
        if (names[code].startsWith('fail_')) { counts.faults++; if (!troubles++) since = clock(); }
    }
    function shut() {
        if (quiet !== null) { cancel(quiet); quiet = null; }
        const old = port;
        port = null;
        for (const timer of asks.values()) cancel(timer.timer);
        asks.clear(); grants.length = 0; used.clear();
        try { old?.disconnect(); } catch { /* Already closed. */ }
    }
    function fault(code) {
        shut();
        tell(code);
        faults = Math.min(6, faults + 1);
        block('CUSTOM_EMOJI', Math.min(bounds.faults, bounds.fault * 2 ** faults), code);
        note('IMAGE_BUDGET_FAULT', code);
        changed();
    }
    function send(message) {
        try { port.postMessage(message); return true; } catch { return false; }
    }
    function rest() {
        if (quiet !== null) cancel(quiet);
        quiet = later(() => { quiet = null; sweep(); if (port && !asks.size && !grants.length && !used.size) shut(); else if (port) rest(); }, bounds.quiet);
    }
    // A grant that nobody used in time is given up. Its place is free again, its charge stays.
    function sweep() {
        const at = clock();
        for (let i = grants.length - 1; i >= 0; i--) if (at > grants[i].until || at < grants[i].at) { const [old] = grants.splice(i, 1); counts.unused++; send({ kind: 'DONE', lease: old.lease, end: 'UNUSED', bytes: 0 }); }
    }
    function receive(from, message) {
        if (from !== port) return;
        const ask = asks.get(message?.id);
        if (!ask) return;
        asks.delete(message.id);
        cancel(ask.timer);
        if (message.kind === 'GRANT' && Number.isSafeInteger(message.lease) && Number.isSafeInteger(message.until) && Number.isSafeInteger(message.at) && message.until - message.at <= bounds.use) {
            faults = troubles = 0;
            counts.grants++;
            for (const [name, value] of [['hour', message.hour], ['hour_bytes', message.bytes]]) if (Number.isSafeInteger(value) && value >= 0) { counts[name] = value; counts.known = true; }
            // Both clocks are the clock of this computer. The Worker reads it once, so a small difference is allowed.
            grants.push({ lease: message.lease, image: ask.image, at: message.at - 50, until: message.until });
        } else {
            const code = Object.hasOwn(names, message.code) ? message.code : 'UNAVAILABLE';
            tell(code);
            const ms = Number.isSafeInteger(message.wait) ? Math.max(50, Math.min(bounds.longest, message.wait)) : bounds.faults;
            block(ask.image, ms, code);
            note('IMAGE_BUDGET_WAIT', code);
        }
        rest();
        changed();
    }
    const count = kind => [...asks.values()].filter(one => one.image === kind).length + grants.filter(one => one.image === kind).length;
    return Object.freeze({
        // Time until this kind may be asked for again, and why.
        wait(kind) {
            const { until, code } = blocked[kind], left = until - clock();
            // A clock that went back must not make a rest longer than the longest one.
            if (left > bounds.longest) { blocked[kind] = { until: 0, code: '' }; return { wait: 0, code: '' }; }
            return left > 0 ? { wait: left, code } : { wait: 0, code: '' };
        },
        count,
        ask(image) {
            if (asks.size + grants.length + used.size >= bounds.flying || this.wait(image).wait) return false;
            if (!port) {
                let made;
                try { made = connect(PORT); } catch { fault('PORT_DISCONNECTED'); return false; }
                port = made;
                try {
                    made.onMessage.addListener(message => receive(made, message));
                    made.onDisconnect.addListener(() => { if (port === made) { if (asks.size || grants.length || used.size) fault('PORT_DISCONNECTED'); else { port = null; shut(); } } });
                } catch { fault('PORT_DISCONNECTED'); return false; }
            }
            const id = ++next;
            asks.set(id, { image, timer: later(() => fault('GRANT_TIMEOUT'), bounds.answer) });
            counts.asks++;
            if (!send({ kind: 'ASK', id, image })) { fault('PORT_DISCONNECTED'); return false; }
            rest();
            return true;
        },
        // Whether a request of this kind may begin now. A stamp may use any grant, an icon only one for icons.
        ready(kind) { sweep(); return grants.some(one => kind === 'CUSTOM_EMOJI' || one.image === kind); },
        take(kind) {
            sweep();
            let i = grants.findIndex(one => one.image === kind);
            if (i < 0 && kind === 'CUSTOM_EMOJI') i = grants.length - 1;
            if (i < 0) return null;
            const [grant] = grants.splice(i, 1);
            used.set(grant.lease, true);
            return grant.lease;
        },
        done(lease, end, bytes) {
            if (!used.delete(lease) || !port) return;
            send({ kind: 'DONE', lease, end, bytes: Number.isSafeInteger(bytes) && bytes >= 0 ? bytes : 0 });
            rest();
        },
        counts: () => ({ ...counts }),
        // Failures that go on, not a short wait or a single one. The next grant ends this.
        failing: () => troubles >= 2 && !(clock() - since < bounds.trouble),
        close: shut
    });
}
module.exports = Object.freeze({createImagePermits});
