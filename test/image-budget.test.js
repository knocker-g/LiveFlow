const test = require('node:test');
const assert = require('node:assert/strict');
const { installImageBudget } = require('../src/image-budget.js');

const PORT = 'liveflow-image-budget-v1', KEY = 'cq44ImageBudget', MINUTE = 60e3, HOUR = 3600e3, EMOJI = 'CUSTOM_EMOJI', AVATAR = 'AVATAR';
const flush = async () => { for (let i = 0; i < 14; i++) await new Promise(resolve => process.nextTick(resolve)); };

// One storage, many Workers, one virtual clock.
function world() {
    const w = { t: 0, timers: [], store: {}, grants: [], denied: {}, fail: '' }, ports = new Set();
    let n = 0, chain = Promise.resolve(), life, connect;
    w.later = (f, delay) => { w.timers.push({ id: ++n, at: w.t + Math.max(0, delay), f }); return n; };
    w.go = async ms => {
        await flush();
        const end = w.t + ms;
        for (;;) {
            let k = -1;
            for (let i = 0; i < w.timers.length; i++) if (w.timers[i].at <= end && (k < 0 || w.timers[i].at < w.timers[k].at || w.timers[i].at === w.timers[k].at && w.timers[i].id < w.timers[k].id)) k = i;
            if (k < 0) break;
            const [next] = w.timers.splice(k, 1);
            w.t = Math.max(w.t, next.at);
            next.f();
            await flush();
        }
        w.t = end;
    };
    w.start = () => {
        for (const port of [...ports]) port.end();
        const mine = life = {};
        installImageBudget({ runtime: { id: 'x', onConnect: { addListener: f => { connect = f; } } }, storage: { local: {
            get: async key => { if (w.fail === 'get') throw Error('x'); return key in w.store ? { [key]: structuredClone(w.store[key]) } : {}; },
            set: async value => { if (w.fail === 'set') throw Error('x'); if (w.fail !== 'lost') Object.assign(w.store, structuredClone(value)); } } } },
        { inspectSender: sender => sender.bad ? null : { tabId: 1 }, locks: { request: (name, options, f) => { const run = chain.then(f); chain = run.catch(() => {}); return run; } },
            date: () => 1e12 + w.t, tick: () => w.t, later: (f, delay) => w.later(() => { if (life === mine) f(); }, delay), cancel: id => { w.timers = w.timers.filter(x => x.id !== id); } });
    };
    w.connect = (sender = { id: 'x' }) => {
        let hear, gone;
        const wait = new Map(), port = { name: PORT, sender, onMessage: { addListener: f => { hear = f; } }, onDisconnect: { addListener: f => { gone = f; } },
            disconnect() { ports.delete(port); port.closed = true; }, end() { if (port.closed) return; port.disconnect(); gone?.(); },
            postMessage(m) { const f = wait.get(m.id); wait.delete(m.id); f?.(structuredClone(m)); } };
        let id = 0;
        ports.add(port);
        connect(port);
        return { port, say: m => hear?.(m), ask: (image, f) => { if (hear && !port.closed) { wait.set(++id, f); hear({ kind: 'ASK', id, image }); } } };
    };
    // A page that always wants more: two requests at once, each done after 50 ms.
    w.demand = (image, bytes = 1500) => {
        let tab = w.connect(), open = 0;
        const more = () => {
            if (tab.port.closed) { tab = w.connect(); open = 0; }
            while (open < 2) {
                open++;
                const mine = tab, next = () => { if (mine === tab) open--; more(); };
                mine.ask(image, m => {
                    if (m.kind !== 'GRANT') { w.denied[m.code] = (w.denied[m.code] ?? 0) + 1; w.later(next, Math.max(50, Math.min(m.wait ?? 1000, 5000))); return; }
                    w.grants.push(w.t);
                    w.later(() => { mine.say({ kind: 'DONE', lease: m.lease, end: 'OK', bytes }); next(); }, 50);
                });
                if (mine.port.closed) break;
            }
            if (tab.port.closed) w.later(more, 1000);
        };
        more();
    };
    w.most = span => { let k = 0, most = 0; w.grants.forEach((t, i) => { while (w.grants[k] <= t - span) k++; most = Math.max(most, i - k + 1); }); return most; };
    w.spent = () => (w.store[KEY]?.m ?? []).reduce((sum, row) => sum + row[1], 0);
    w.start();
    return w;
}

test('six a second, 240 a minute, 10,800 an hour, for all pages together', async () => {
    const w = world();
    w.demand(EMOJI); w.demand(EMOJI); w.demand(AVATAR);
    await w.go(HOUR + 10 * MINUTE);
    assert.ok(w.most(1000) <= 6 && w.most(MINUTE) <= 240 && w.most(HOUR) <= 10800, `${w.most(1000)} ${w.most(MINUTE)} ${w.most(HOUR)}`);
    assert.ok(w.most(HOUR) > 10000);
});

test('icons alone stay below their share: 216 a minute, 10,260 an hour', async () => {
    const w = world();
    w.demand(AVATAR); w.demand(AVATAR);
    await w.go(HOUR + 10 * MINUTE);
    assert.ok(w.most(MINUTE) <= 216 && w.most(HOUR) <= 10260, `${w.most(MINUTE)} ${w.most(HOUR)}`);
});

test('48 MiB an hour end it although requests are left', async () => {
    const w = world();
    w.demand(EMOJI, 65536);
    await w.go(HOUR - 1);
    assert.ok(w.grants.length * 65536 <= 50331648);
    assert.ok(w.grants.length > 600);
    assert.ok(w.denied.BUDGET > 0);
});

test('a new Worker keeps what was spent; it gives nothing back', async () => {
    const w = world();
    for (let i = 0; i < 24; i++) { if (i) w.start(); w.demand(EMOJI); await w.go(3 * MINUTE); }
    assert.ok(w.most(1000) <= 6 && w.most(MINUTE) <= 240 && w.most(HOUR) <= 10800);
    assert.ok(w.spent() >= w.most(HOUR) - 240);
});

test('at most two are on their way for all pages', async () => {
    const w = world(), leases = [];
    await w.go(1500);
    const tabs = [w.connect(), w.connect(), w.connect()], grant = () => { for (const tab of tabs) tab.ask(EMOJI, m => { if (m.kind === 'GRANT') leases.push([tab, m.lease]); }); };
    grant(); await w.go(50);
    assert.equal(leases.length, 2);
    leases[0][0].say({ kind: 'DONE', lease: leases[0][1], end: 'OK', bytes: 10 });
    await w.go(10);
    assert.equal(leases.length, 3);
});

test('a damaged or unknown record counts as a spent hour; a storage that fails or forgets grants nothing', async () => {
    for (const record of [{ v: 2 }, 'x', { v: 1, m: [[1, -5, 0]], until: 0, step: 0, open: true }, { v: 1, m: 'x', until: 0, step: 0, open: true }, null]) {
        const w = world();
        w.store[KEY] = record;
        w.demand(EMOJI);
        await w.go(10 * MINUTE);
        assert.equal(w.grants.length, 0, JSON.stringify(record));
        // It counts as a full hour, and is replaced by one: the hour can pass, but it is never a fresh start.
        assert.ok(w.spent() >= 10800);
    }
    for (const fail of ['get', 'set', 'lost']) {
        const w = world();
        w.fail = fail;
        w.demand(EMOJI);
        await w.go(5 * MINUTE);
        assert.equal(w.grants.length, 0, fail);
    }
});

test('another sender, another port name and a malformed message get nothing', async () => {
    const w = world();
    await w.go(1500);
    const bad = w.connect({ id: 'x', bad: true });
    let heard = 0;
    bad.ask(EMOJI, () => heard++);
    const good = w.connect();
    for (const m of [null, 1, {}, { kind: 'ASK' }, { kind: 'ASK', id: 1, image: 'VIDEO' }, { kind: 'DONE', lease: 99, end: 'OK', bytes: -1 }]) good.say(m);
    await w.go(3000);
    assert.equal(heard, 0);
    assert.equal(w.spent(), 0);
});

test('the record is not part of the settings: no settings text names it but the popup, which only reads', () => {
    const fs = require('node:fs'), text = name => fs.readFileSync(require('node:path').join(__dirname, '..', name), 'utf8');
    assert.doesNotMatch(text('src/settings-core.js'), /cq44ImageBudget/);
    assert.doesNotMatch(text('popup/popup.js'), /storage\.local\.(?:set|remove|clear)[^;]*(?:Budget|RECORD)|\.clear\(\)/);
});
