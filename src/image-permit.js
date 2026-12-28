'use strict';
// The page side of the shared image budget. It asks the Worker for a grant before each request and tells it how the request ended.
// A port is open only while images are wanted. A lost port, a late or a missing answer grants nothing and is tried again after a rest.
const PORT = 'liveflow-image-budget-v1', KINDS = ['AVATAR', 'CUSTOM_EMOJI'];
const bounds = Object.freeze({ flying: 2, answer: 3000, quiet: 3000, longest: 1920000, fault: 1000, faults: 60000, use: 1000, trouble: 10000 });
// The answers of the Worker and the faults of this side: limits or an ordinary wait, and failures before any request.
const limited = Object.freeze(['RATE', 'BUDGET', 'REST', 'BUSY', 'WORKER_NOT_READY']);
const broken = Object.freeze(['LOCK_UNAVAILABLE', 'STORAGE_READ_FAILED', 'STORAGE_WRITE_FAILED', 'STORAGE_VERIFY_FAILED', 'RECORD_INVALID', 'PORT_DISCONNECTED', 'GRANT_TIMEOUT', 'UNAVAILABLE']);
function createImagePermits({ connect, clock, later, cancel, changed, refused = () => {} }) {
    const asks = new Map(), grants = [], used = new Map();
    const blocked = Object.fromEntries(KINDS.map(kind => [kind, { until: 0, code: '' }]));
    let port = null, next = 0, faults = 0, quiet = null;
    // Failures since the last grant, and when they began.
    let troubles = 0, since = 0;
    // How many grants came, and how many of them ended without a request. Told to the viewer who asks, nothing depends on them.
    let granted = 0, unused = 0;

    function block(kind, ms, code) {
        // Without an icon left there may still be a stamp left, not the other way round.
        for (const one of kind === 'CUSTOM_EMOJI' ? KINDS : [kind]) blocked[one] = { until: clock() + ms, code };
    }
    function tell(code) {
        if (broken.includes(code) && !troubles++) since = clock();
        refused(code);
    }
    function shut() {
        if (quiet !== null) { cancel(quiet); quiet = null; }
        const old = port;
        port = null;
        for (const timer of asks.values()) cancel(timer.timer);
        unused += grants.length;
        asks.clear(); grants.length = 0; used.clear();
        try { old?.disconnect(); } catch { /* Already closed. */ }
    }
    function fault(code) {
        shut();
        tell(code);
        faults = Math.min(6, faults + 1);
        block('CUSTOM_EMOJI', Math.min(bounds.faults, bounds.fault * 2 ** faults), code);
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
    function sweep(all = false) {
        const at = clock();
        for (let i = grants.length - 1; i >= 0; i--) if (all || at > grants[i].until || at < grants[i].at) { const [old] = grants.splice(i, 1); unused++; send({ kind: 'DONE', lease: old.lease, end: 'UNUSED', bytes: 0 }); }
    }
    function receive(from, message) {
        if (from !== port) return;
        const ask = asks.get(message?.id);
        if (!ask) return;
        asks.delete(message.id);
        cancel(ask.timer);
        // Asked for before the pictures of that time ended.
        if (ask.over && message.kind === 'GRANT' && Number.isSafeInteger(message.lease)) { granted++; unused++; send({ kind: 'DONE', lease: message.lease, end: 'UNUSED', bytes: 0 }); rest(); changed(); return; }
        if (message.kind === 'GRANT' && Number.isSafeInteger(message.lease) && Number.isSafeInteger(message.until) && Number.isSafeInteger(message.at) && message.until - message.at <= bounds.use) {
            faults = troubles = 0;
            granted++;
            // Both clocks are the clock of this computer. The Worker reads it once, so a small difference is allowed.
            grants.push({ lease: message.lease, image: ask.image, at: message.at - 50, until: message.until });
        } else {
            const code = limited.includes(message.code) || broken.includes(message.code) ? message.code : 'UNAVAILABLE';
            tell(code);
            const ms = Number.isSafeInteger(message.wait) ? Math.max(50, Math.min(bounds.longest, message.wait)) : bounds.faults;
            block(ask.image, ms, code);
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
        // Nobody takes over a grant of the time before, neither one that is here nor one on its way. Their charge stays.
        giveUp() { for (const ask of asks.values()) ask.over = true; sweep(true); },
        // Failures that go on, not a short wait or a single one. The next grant ends this.
        failing: () => troubles >= 2 && !(clock() - since < bounds.trouble),
        counts: () => ({ granted, unused }),
        close: shut
    });
}
module.exports = Object.freeze({createImagePermits});
