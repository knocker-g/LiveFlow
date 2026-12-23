'use strict';
// Several tabs and the one READ they share: who goes next, and that nobody goes earlier than the ledger allows.
const test = require('node:test'), assert = require('node:assert/strict');
const { createReadTurns } = require('../src/read-authority-worker.js');
const { world, visit, turn } = require('./fixtures/authority-world.js');

// A silent one asks for its second read too early, waits, and never answers again.
// Tabs that behave like the owner: due after their own delay, asking again when woken. The first woken port is always the first tab.
async function tabs(kinds, seconds) {
    const w = world(), list = [], log = [];
    for (const [i, kind] of kinds.entries()) {
        const v = await visit(w, i + 1, i + 1);
        await w.go(200);
        list.push({ v, kind, n: 1, due: w.now, busy: false });
    }
    async function ask(tab) {
        if (tab.busy || tab.kind === 'silent' && tab.said || w.now < tab.due) return;
        tab.busy = true; tab.said = tab.n > 1;
        const key = tab.v.read(tab.n);
        if (await tab.v.ledger.claim({ key, ...(tab.kind === 'hidden' ? { background: true } : {}) }) === 'COMMITTED') {
            log.push({ tab: list.indexOf(tab), at: w.now }); tab.n++;
            assert.equal(await tab.v.ledger.beforeDispatch({ key }), 'COMMITTED'); tab.v.ledger.markInvocation(key);
            assert.equal(await tab.v.ledger.settle({ key, delay: 5000 }), 'COMMITTED');
            tab.due = w.now + (tab.kind === 'silent' ? 4000 : 5000);
        }
        tab.busy = false;
    }
    for (const tab of list) tab.v.channel.onWake(kind => { if (kind === 'READ') ask(tab); });
    for (let i = 0; i < seconds * 20; i++) {
        for (const tab of list) if (tab.due <= w.now && !tab.asked) { tab.asked = true; await ask(tab); } else if (tab.due > w.now) tab.asked = false;
        await w.go(50);
        for (let k = 0; k < 40; k++) await turn();
    }
    const each = kinds.map((_, i) => log.filter(row => row.tab === i));
    return { w, log, count: each.map(l => l.length), wait: each.map(l => Math.max(...l.slice(1).map((row, i) => row.at - l[i].at))) };
}
const gaps = log => log.slice(1).map((row, i) => row.at - log[i].at);

for (const n of [2, 3, 4]) test(n + ' tabs in front read in turn', async () => {
    const { log, count, wait } = await tabs(Array(n).fill('front'), 90);
    assert.ok(Math.max(...count) - Math.min(...count) <= 1, String(count));
    assert.ok(Math.max(...wait) <= n * 5000 + 1500, String(wait));
    assert.ok(Math.min(...gaps(log)) >= 5000, 'never earlier than the last answer allows');
});

test('one tab alone reads as often as its answers allow', async () => {
    const { log } = await tabs(['front'], 60);
    assert.ok(Math.max(...gaps(log)) <= 5050); assert.ok(log.length >= 12);
});

test('a tab that waits and then says nothing holds the others up for a moment only', async () => {
    const { log, count } = await tabs(['front', 'silent', 'front'], 60);
    assert.equal(count[1], 1);
    const lost = gaps(log).filter(gap => gap > 5050);
    assert.equal(lost.length, 1, String(gaps(log))); assert.ok(lost[0] <= 5400, String(lost));
});

test('a hidden tab lets the waiting tab in front go first and still gets its turn', async () => {
    const { log, count } = await tabs(['hidden', 'front'], 90);
    assert.ok(Math.abs(count[1] - count[0]) <= 1, String(count)); assert.ok(count[0] >= 5, String(count));
    assert.ok(Math.min(...gaps(log)) >= 5000);
});

test('a tab that is closed while it waits is forgotten', async () => {
    const w = world(), one = await visit(w, 1, 1); await w.go(200);
    const two = await visit(w, 2, 2);
    const use = async (v, i) => { const key = v.read(i); assert.equal(await v.ledger.claim({ key }), 'COMMITTED'); assert.equal(await v.ledger.beforeDispatch({ key }), 'COMMITTED'); v.ledger.markInvocation(key); assert.equal(await v.ledger.settle({ key, delay: 1000 }), 'COMMITTED'); };
    await use(one, 1);
    assert.equal(await two.ledger.claim({ key: two.read(1) }), 'NO_DEBIT');
    two.pair.lose(); await w.go(1000);
    await use(one, 2);
});

test('a read before its own delay is over is left out while another tab in front is about to read', async () => {
    const port = () => ({ postMessage() {} }), one = port(), two = port(), hidden = port(), waits = { one: 3000, two: 2500, hidden: 0 };
    let open = true;
    const make = () => createReadTurns({ waits: async routes => open ? routes.map(route => waits[route]) : null }, { now: (t => () => ++t)(0), set() {} }, () => {});
    const turns = make();
    assert.equal(await turns.yields(one, 'one', false, true), false, 'nobody waits');
    turns.waits(hidden, 'hidden', true);
    assert.equal(await turns.yields(one, 'one', false, true), false, 'only a hidden tab waits');
    turns.waits(two, 'two', false);
    assert.equal(await turns.yields(one, 'one', false, true), true);
    assert.equal(await turns.yields(one, 'one', false, false), false, 'an ordinary claim is for the ledger to refuse');
    waits.two = 2501; assert.equal(await turns.yields(one, 'one', false, true), false, 'the other one waits much longer');
    waits.two = 0; open = false; assert.equal(await turns.yields(one, 'one', false, true), false, 'a read is on its way: the ledger refuses');
});

test('a tab whose own delay is not over does not hold up the one that is due', async () => {
    const port = () => ({ postMessage() {} }), one = port(), two = port(), waits = { one: 0, two: 7000 };
    const turns = createReadTurns({ waits: async routes => routes.map(route => waits[route]) }, { now: (t => () => ++t)(0), set() {} }, () => {});
    turns.waits(two, 'two', false);
    assert.equal(await turns.yields(one, 'one', false, false), false);
    waits.two = 0;
    assert.equal(await turns.yields(one, 'one', false, false), true);
});
