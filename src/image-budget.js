'use strict';
// CQ-44A, corrected by CQ-44A2, with the approved limits of CQ-44C: the record is compared by its checked values, never by the order in which storage lists its fields.
// The one budget for image requests, kept by the Worker for the whole extension: every tab asks here before each request.
// A page gets a grant for one request, valid for a moment. Limits come back with time; nothing a page, a tab, a video or the user's
// switch does gives any of it back sooner.
//   2 at once, 6 in any second, 240 in any minute, 10,800 in any hour, 48 MiB in any hour. A tenth of each minute is kept for stamps.
// Requests and bytes are limited apart: whichever is reached first ends new requests. A record of an earlier version keeps all it had spent.
// The record in storage.local holds only numbers: for each minute the requests and the bytes, and the end of a rest after refusals.
// No picture, address, video, comment or author. Requests are written down in blocks before the first of them is granted. A Worker that
// ends early therefore loses the rest of its block (at most 10 requests and 256 KiB); it never gains any. A record that can not be read counts as used up.
// Nothing here runs without a request for an image, and nothing keeps the Worker alive.
const KEY = 'cq44ImageBudget', PORT = 'lf-cq44-image-budget-v1', LOCK = 'cq44ImageBudget';
const LIMITS = Object.freeze({
    flying: 2, second: 6, minute: 240, hour: 10800, bytes: 50331648, body: 65536,
    // Icons leave this much to stamps. Within that, the icons of a minute follow what is left of the hour and what comes back during it,
    // times `reach`, so that a busy stream does not use up its hour early and then stay without icons.
    minuteIcons: 216, hourIcons: 10260, reach: 2,
    // A grant is used within `use` ms. Every window is longer by that, so late use can not make it fuller. `lease` covers the
    // longest request and its end. `hold` is the longest an ask waits for an answer.
    use: 300, lease: 2300, hold: 1000, block: 10, blockBytes: 262144, idle: 5000, ports: 64, strikes: 3, rest: 60000, longest: 1920000
});
const MINUTE = 60000, HOUR = 60;
const whole = (n, most) => Number.isSafeInteger(n) && n >= 0 && n <= most;
const FIELDS = 'm,open,step,until,v';
function readRecord(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Reflect.ownKeys(value).map(String).sort().join() !== FIELDS || value.v !== 1 || !Array.isArray(value.m) || value.m.length > 128 || typeof value.open !== 'boolean' ||
        !whole(value.until, 8.64e15) || !whole(value.step, LIMITS.longest)) return null;
    const minutes = new Map();
    for (const row of value.m) {
        if (!Array.isArray(row) || row.length !== 3 || !whole(row[0], 1e12) || !whole(row[1], 1e6) || !whole(row[2], 1e12) || minutes.has(row[0])) return null;
        minutes.set(row[0], [row[1], row[2]]);
    }
    return { minutes, until: value.until, step: value.step, open: value.open };
}
// The text of a valid record, the same for every order of its fields; the order of the minutes counts. Null for anything else.
const textOf = value => readRecord(value) ? JSON.stringify([value.v, value.m, value.until, value.step, value.open]) : null;
// Why nothing can be granted although the limits would allow it: fixed words for the page.
const CAUSES = ['LOCK_UNAVAILABLE', 'STORAGE_READ_FAILED', 'STORAGE_WRITE_FAILED', 'STORAGE_VERIFY_FAILED'];
const fault = cause => Object.assign(Error(cause), { cause });
async function guarded(cause, work) { try { return await work(); } catch { throw fault(cause); } }
function installImageBudget(api, { inspectSender, locks = globalThis.navigator?.locks, date = () => Date.now(), tick = () => performance.now(),
    later = (f, ms) => setTimeout(f, ms), cancel = id => clearTimeout(id) } = {}) {
    // One clock for the life of this Worker: a change of the system clock does not move a window.
    const base = date() - tick(), now = () => Math.floor(base + tick());
    let minutes = new Map(), until = 0, step = 0, strikes = 0, probing = false;
    let loaded = false, mirror = '', failed = 0, block = { minute: -1, left: 0, bytes: 0 }, turn = Promise.resolve(), busy = false;
    // Every start of the last minute, and the last few of this Worker.
    let starts = [], burst = [], next = 1, idleTimer = null, wakeTimer = null, wakeAt = Infinity, open = false, notBefore = 0;
    // The cause of the last failure, and the minute in which an invalid record was replaced by a full one.
    let cause = 'UNAVAILABLE', invalid = -1;
    const leases = new Map(), asks = [], ports = new Set();

    const add = (minute, n, bytes) => { const row = minutes.get(minute) ?? [0, 0]; minutes.set(minute, [Math.max(0, row[0] + n), Math.max(0, row[1] + bytes)]); };
    // The minute that is running and the sixty before it: at least the last whole hour.
    function sums(t) {
        const last = Math.floor(t / MINUTE);
        let n = 0, bytes = 0;
        for (const [minute, row] of [...minutes]) {
            if (minute < last - HOUR) minutes.delete(minute);
            else if (minute > last) { minutes.delete(minute); add(last, row[0], row[1]); }
        }
        for (const row of minutes.values()) { n += row[0]; bytes += row[1]; }
        return { n: n - block.left, bytes: bytes - block.bytes };
    }
    const record = isOpen => ({ v: 1, m: [...minutes].sort((a, b) => a[0] - b[0]).map(([minute, [n, bytes]]) => [minute, n, bytes]), until, step, open: isOpen });
    function locked(work) {
        if (!locks || typeof locks.request !== 'function') return Promise.reject(fault('LOCK_UNAVAILABLE'));
        // A failure of the work has its own cause. Everything else is the lock itself.
        return Promise.resolve().then(() => locks.request(LOCK, { mode: 'exclusive' }, work)).catch(error => { throw CAUSES.includes(error?.cause) ? error : fault('LOCK_UNAVAILABLE'); });
    }
    function giveBack() {
        if (block.minute >= 0) add(block.minute, -block.left, -block.bytes);
        block = { minute: -1, left: 0, bytes: 0 };
    }
    async function load(t) {
        const got = await guarded('STORAGE_READ_FAILED', () => api.storage.local.get(KEY));
        if (!got || typeof got !== 'object') throw fault('STORAGE_READ_FAILED');
        // Never written, or removed from outside: what this Worker knows goes on.
        const found = Object.hasOwn(got, KEY), read = found ? readRecord(got[KEY]) : null;
        if (loaded && (!found || read && textOf(got[KEY]) === mirror)) return;
        if (found) {
            // Another writer, or the first look of this Worker: the record decides. What this Worker still held is lost.
            block = { minute: -1, left: 0, bytes: 0 };
            if (read) { minutes = read.minutes; until = Math.min(read.until, t + LIMITS.longest); step = read.step; probing = step > 0; }
            else { invalid = Math.floor(t / MINUTE); minutes = new Map([[invalid, [LIMITS.hour, LIMITS.bytes]]]); until = 0; step = 0; }
        }
        if (loaded) return;
        const last = Math.floor(t / MINUTE);
        sums(t);
        // Requests of the last minutes have no exact time any more. They count from the latest time they can have.
        starts = [];
        for (const minute of [last - 1, last]) { const at = Math.min(t, (minute + 1) * MINUTE); for (let i = 0; i < Math.min(LIMITS.minute, minutes.get(minute)?.[0] ?? 0); i++) starts.push(at); }
        // Not closed properly: requests of the Worker before may still be on their way.
        if (found ? !read || read.open : minutes.size) notBefore = t + LIMITS.lease;
    }
    // Storage may list the fields of an object in any order. Both sides are checked and compared field by field.
    async function write(isOpen) {
        const value = record(isOpen), text = textOf(value);
        if (text === null) throw fault('STORAGE_VERIFY_FAILED');
        await guarded('STORAGE_WRITE_FAILED', () => api.storage.local.set({ [KEY]: value }));
        const back = await guarded('STORAGE_READ_FAILED', () => api.storage.local.get(KEY));
        if (textOf(back?.[KEY]) !== text) throw fault('STORAGE_VERIFY_FAILED');
        mirror = text;
        open = isOpen;
    }
    // The state of the record is not known. Nothing is granted, and it is read again after a rest. What was written stays spent.
    function lose(error) {
        loaded = false; mirror = ''; block = { minute: -1, left: 0, bytes: 0 };
        failed = Math.min(6, failed + 1);
        cause = CAUSES.includes(error?.cause) ? error.cause : 'UNAVAILABLE';
        notBefore = now() + 1000 * 2 ** failed;
    }
    // Takes the next block: written and read back before any of it is granted.
    function reserve() {
        if (busy) return;
        busy = true;
        turn = turn.then(() => locked(async () => {
            const t = now();
            await load(t);
            loaded = true;
            giveBack();
            const { n, bytes } = sums(t), size = Math.min(LIMITS.block, LIMITS.hour - n), room = Math.min(LIMITS.blockBytes, LIMITS.bytes - bytes);
            // Nothing left. A record that was unreadable or of a later time is replaced once, so that its hour can pass.
            if (size <= 0 || room < LIMITS.body) { if (mirror !== textOf(record(false))) await write(false); failed = 0; return; }
            const minute = Math.floor(t / MINUTE);
            add(minute, size, room);
            block = { minute, left: size, bytes: room };
            await write(true);
            failed = 0;
        })).catch(lose).then(() => { busy = false; serve(); });
    }
    // Quiet for a while: what was not used goes back into the record, so that an end of the Worker costs nothing.
    function settle() {
        idleTimer = null;
        expire(now());
        if (busy || asks.length || leases.size) { rest(); return; }
        if (!open) return;
        busy = true;
        turn = turn.then(() => locked(async () => {
            await load(now());
            giveBack();
            await write(false);
        })).catch(lose).then(() => { busy = false; serve(); });
    }
    function rest() { if (idleTimer !== null) cancel(idleTimer); idleTimer = later(settle, LIMITS.idle); }
    function expire(t) { for (const [id, lease] of leases) if (t >= lease.end) leases.delete(id); }
    function iconsNow(last) {
        let free = LIMITS.hourIcons, best = Infinity;
        for (const [minute, row] of minutes) if (minute !== last) free -= row[0];
        for (let ahead = 1; ahead <= HOUR; ahead++) {
            best = Math.min(best, free / ahead);
            free += minutes.get(last - HOUR - 1 + ahead)?.[0] ?? 0;
        }
        return Math.max(1, Math.min(LIMITS.minuteIcons, Math.floor(best * LIMITS.reach)));
    }
    // Why a request of this kind can not begin now, and for how long.
    function check(kind, t) {
        if (t < notBefore) return { code: failed ? cause : 'WORKER_NOT_READY', wait: notBefore - t };
        if (t < until) return { code: 'REST', wait: until - t };
        expire(t);
        const last = Math.floor(t / MINUTE), { n, bytes } = sums(t), icon = kind === 'AVATAR';
        if (n >= (icon ? LIMITS.hourIcons : LIMITS.hour) || bytes + LIMITS.body > LIMITS.bytes) return { code: minutes.has(invalid) ? 'RECORD_INVALID' : 'BUDGET', wait: (last + 1) * MINUTE - t + 1 };
        const span = MINUTE + LIMITS.use, most = icon ? iconsNow(last) : LIMITS.minute;
        while (starts.length && starts[0] <= t - span) starts.shift();
        if (starts.length >= most) return { code: 'RATE', wait: starts[starts.length - most] + span - t + 1 };
        // One of the six places of a second is for stamps. Requests of the Worker before are at least that old: see load and settle.
        const second = 1000 + LIMITS.use, places = LIMITS.second - (icon ? 1 : 0);
        if (burst.length >= places && burst.at(-places) > t - second) return { code: 'RATE', wait: burst.at(-places) + second - t + 1 };
        if (leases.size >= (probing ? 1 : LIMITS.flying)) return { code: 'BUSY', wait: Math.max(1, Math.min(...[...leases.values()].map(lease => lease.end)) - t) };
        return null;
    }
    function post(port, message) { try { port.postMessage(message); return true; } catch { return false; } }
    function wake(ms) {
        const at = now() + ms;
        if (wakeTimer !== null && wakeAt <= at) return;
        if (wakeTimer !== null) cancel(wakeTimer);
        wakeAt = at;
        wakeTimer = later(() => { wakeTimer = null; wakeAt = Infinity; serve(); }, Math.max(1, ms));
    }
    // Stamps first, then the oldest ask of any tab.
    function serve() {
        while (asks.length) {
            const t = now(), ask = asks.find(one => one.kind === 'CUSTOM_EMOJI') ?? asks[0], left = ask.at + LIMITS.hold - t;
            // Without a look at the record nothing is known yet.
            const refused = loaded ? check(ask.kind, t) : t < notBefore ? { code: failed ? cause : 'WORKER_NOT_READY', wait: notBefore - t } : null;
            if (refused) {
                if (refused.wait <= left || refused.code === 'BUSY' && left > 0) { wake(Math.min(refused.wait, left)); return; }
                asks.splice(asks.indexOf(ask), 1);
                post(ask.port, { kind: 'NO', id: ask.id, code: refused.code, wait: Math.max(1, Math.min(refused.wait, LIMITS.longest)) });
                continue;
            }
            if (!loaded || block.left < 1 || block.bytes < LIMITS.body || block.minute !== Math.floor(t / MINUTE)) { reserve(); return; }
            asks.splice(asks.indexOf(ask), 1);
            block.left--;
            block.bytes -= LIMITS.body;
            starts.push(t);
            burst.push(t);
            if (burst.length > LIMITS.second) burst.shift();
            const { n, bytes } = sums(t), id = next++;
            leases.set(id, { end: t + LIMITS.lease, block, port: ask.port });
            // A grant that can not be delivered stays spent.
            // The page compares with the clock of the computer, not with the one of this Worker, which may have drifted from it.
            const at = Math.floor(date());
            post(ask.port, { kind: 'GRANT', id: ask.id, lease: id, until: at + LIMITS.use, at, hour: n, bytes });
        }
    }
    function done(port, { lease: id, end, bytes }) {
        const lease = leases.get(id);
        if (!lease || lease.port !== port) return;
        leases.delete(id);
        // Only a finished file has a known size. Everything else keeps the charge of a whole file.
        // The rest of its charge goes back to the block it came from, or to that minute when the block is over.
        if (end === 'OK' && bytes <= LIMITS.body) { if (lease.block === block) block.bytes += LIMITS.body - bytes; else add(lease.block.minute, 0, bytes - LIMITS.body); }
        if (end === 'OK') { strikes = 0; if (step) { step = 0; until = 0; } probing = false; }
        // A second answer to requests from before a rest does not make the rest longer.
        else if ((end === 'REFUSED' || end === 'FAILED') && now() >= until) {
            strikes = end === 'REFUSED' || probing ? LIMITS.strikes : strikes + 1;
            if (strikes >= LIMITS.strikes) {
                strikes = 0;
                step = Math.min(LIMITS.longest, step ? step * 2 : LIMITS.rest);
                until = now() + step;
                probing = true;
                open = true;
            }
        }
    }
    api.runtime.onConnect.addListener(port => {
        if (port?.name !== PORT) return;
        let route = null;
        try { route = inspectSender(port.sender, api.runtime.id); } catch { route = null; }
        const close = () => { ports.delete(port); for (let i = asks.length - 1; i >= 0; i--) if (asks[i].port === port) asks.splice(i, 1); };
        if (!route || ports.size >= LIMITS.ports) { try { port.disconnect(); } catch { /* Already closed. */ } return; }
        ports.add(port);
        port.onDisconnect.addListener(close);
        port.onMessage.addListener(message => {
            if (!ports.has(port)) return;
            const keys = message && typeof message === 'object' ? Reflect.ownKeys(message).sort().join() : '';
            const ask = keys === 'id,image,kind' && message.kind === 'ASK' && whole(message.id, 2 ** 31) && ['AVATAR', 'CUSTOM_EMOJI'].includes(message.image);
            const end = keys === 'bytes,end,kind,lease' && message.kind === 'DONE' && whole(message.lease, 2 ** 52) && whole(message.bytes, 2 ** 31) &&
                ['OK', 'REFUSED', 'FAILED', 'GONE', 'UNUSED'].includes(message.end);
            if (!ask && !end || ask && asks.filter(one => one.port === port).length >= LIMITS.flying) { close(); try { port.disconnect(); } catch { /* Already closed. */ } return; }
            if (ask) asks.push({ port, id: message.id, kind: message.image, at: now() }); else done(port, message);
            rest();
            serve();
        });
    });
    return Object.freeze({ state: () => ({ ...sums(now()), leases: leases.size, asks: asks.length, ports: ports.size, until, step, loaded, open, block: { ...block } }) });
}
module.exports = Object.freeze({installImageBudget});
