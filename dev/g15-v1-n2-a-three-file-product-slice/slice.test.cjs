'use strict';
const test = require('node:test'), ordinary = require('node:assert/strict'), fs = require('node:fs');
const { load } = require('../../test/fixtures/acquisition-harness');
const { fixture } = require('./harness.cjs');
const rows = [];
const expectedChecks = { E1: 9, E2: 5, E3: 12, E4: 20, E5: 21, E6: 4, E7: 6, E8: 24, E9: 12, E10: 7 };
function checkCase(name, body) {
    test(name, { timeout: 5000 }, async () => {
        const row = { name, checks: [], status: 'RUNNING' }; rows.push(row);
        const errors = [];
        const check = (witness, actual, expected) => {
            row.checks.push({ witness, actual, expected });
            try { ordinary.deepEqual(actual, expected, witness); } catch (e) { errors.push(e); }
        };
        try {
            await body(check);
            ordinary.equal(row.checks.length, expectedChecks[name.split(' ')[0]], 'MISSING_WITNESS');
            ordinary.equal(new Set(row.checks.map(c => c.witness)).size, row.checks.length, 'DUPLICATE_WITNESS');
            if (errors.length) throw new AggregateError(errors, errors.map(e => e.message).join('\n'));
            row.status = 'PASS';
        } catch (e) { row.status = 'FAIL'; row.error = e.message; throw e; }
    });
}
test.after(() => { if (process.env.SLICE_REPORT) fs.writeFileSync(process.env.SLICE_REPORT,
    JSON.stringify({ rows }, null, 2) + '\n', { flag: 'wx' }); });
function link(input) { return require('../../src/owner-terminal-link.js').createOwnerTerminalLink(input); }
function objects(disconnect = () => {}) {
    const document = {}, route = Object.freeze({ tabId: 7, frameId: 0, documentId: '01234567-89ab-cdef-0123-456789abcdef' });
    const port = { disconnect }, owner = Object.freeze({});
    return { document, route, port, owner };
}
checkCase('E1 exact one-shot enrollment and foreign binding denial', c => {
    let closes = 0; const o = objects(() => { closes++; }), l = link(o);
    c('preEnrollmentNotice', l.producer.revoke(o.owner), false);
    c('wrongDocument', l.producer.bind(o.owner, {}, o.route), false);
    c('wrongRoute', l.producer.bind(o.owner, o.document, { ...o.route, tabId: 8 }), false);
    c('enroll', l.producer.bind(o.owner, o.document, o.route), true);
    c('doubleEnrollment', l.producer.bind(o.owner, o.document, o.route), false);
    c('foreignOwner', l.producer.revoke({}), false);
    c('retire', l.producer.revoke(o.owner), true);
    c('duplicate', l.producer.revoke(o.owner), false);
    c('closeOnce', closes, 1);
});
checkCase('E2 exact captured Port and synchronous notification reentry', c => {
    let a = 0, b = 0, nested; const o = objects(() => { a++; nested = l.producer.revoke(o.owner); });
    const l = link(o); l.producer.bind(o.owner, o.document, o.route);
    const other = objects(() => { b++; }), otherLink = link(other);
    otherLink.producer.bind(other.owner, other.document, other.route);
    c('wrongLink', otherLink.producer.revoke(o.owner), false);
    c('close', l.producer.revoke(o.owner), true);
    c('nestedDenied', nested, false); c('a', a, 1); c('b', b, 0);
});
checkCase('E3 thrown and nonvoid native disconnect remain spent and unknown', c => {
    for (const kind of ['throw', 'false', 'object']) {
        let attempts = 0, thenReads = 0;
        const o = objects(() => { attempts++; if (kind === 'throw') throw Error('NATIVE_CLOSE');
            if (kind === 'false') return false; return { get then() { thenReads++; throw Error('THEN_GETTER'); } }; });
        const l = link(o); l.producer.bind(o.owner, o.document, o.route);
        c(kind + '.unknown', l.producer.revoke(o.owner), false);
        c(kind + '.noRetry', l.producer.revoke(o.owner), false);
        c(kind + '.once', attempts, 1); c(kind + '.noThen', thenReads, 0);
    }
});
checkCase('E4 malformed enrollment cannot open Bootstrap or refund Document', c => {
    const { harness } = load('acquisition-owner.test.js', ['harness']);
    for (const kind of ['missingBind', 'missingRevoke', 'false', 'throw', 'nonboolean']) {
        let effects = 0;
        const notice = { bind() { if (kind === 'throw') throw Error('BIND'); return kind === 'false' ? false : kind === 'nonboolean' ? {} : true; },
            revoke() { effects++; return true; } };
        if (kind === 'missingBind') delete notice.bind;
        if (kind === 'missingRevoke') delete notice.revoke;
        const h = harness({ configure(config) { config.terminalNotice = notice; } });
        c(kind + '.ownerDenied', h.owner, null); c(kind + '.noEffect', effects, 0);
        c(kind + '.noRequests', h.requests.length, 0);
        c(kind + '.noReelection', require('../../src/acquisition-owner.js').createLiveAcquisitionOwner(h.config), null);
    }
});
checkCase('E5 notification failure preserves revoke and denies exit receipt', c => {
    const { harness } = load('acquisition-owner.test.js', ['harness']);
    for (const kind of ['throw', 'false', 'object']) {
        let notices = 0, thenReads = 0;
        const h = harness({ configure(config) { config.terminalNotice = { bind: () => true, revoke() {
            notices++; if (kind === 'throw') throw Error('NOTIFY');
            if (kind === 'false') return false; return { get then() { thenReads++; throw Error('THEN'); } };
        } }; } });
        c(kind + '.cancel', h.owner.cancel(), true); c(kind + '.duplicate', h.owner.cancel(), false);
        c(kind + '.terminal', h.owner.status().phase, 'TERMINAL');
        c(kind + '.once', notices, 1); c(kind + '.receipt', h.owner.localReadExit.takeReceipt(), null);
        c(kind + '.noThen', thenReads, 0); c(kind + '.noRead', h.requests.length, 0);
    }
});
checkCase('E6 retirement during actual constructor composition closes before dispatch', async c => {
    // The real Bridge has no returned Owner yet. Its retired latch must be
    // checked after the factory returns, before openBootstrap/permit/effect.
    const f = fixture({ enabled: false });
    const setBinding = f.h.binding.push.bind(f.h.binding);
    // Native setBinding is before Owner construction: this is a GREEN control,
    // not a claim that a nonexistent Owner could be canceled before creation.
    f.h.binding.push = (...args) => { f.h.bridge.retire(); return setBinding(...args); };
    await f.h.start();
    c('noOwner', f.owner === undefined || f.owner === null, true);
    c('noInjection', f.h.injections.length, 0); c('noRead', f.h.requests.length, 0);
    c('originalAttemptOnly', f.h.connections, 1);
});
checkCase('E7 pending body is not completion after terminal notification', async c => {
    const f = fixture({ deferredInjection: false }); await f.h.start();
    let finishBody; const body = new Promise(resolve => { finishBody = resolve; });
    f.h.requests[0].resolve({ status: 200, json: () => body }); await f.h.flush();
    f.owner.cancel();
    c('notification', f.counts.closeRequests, 1); c('readStillPending', f.owner.status().inFlight, true);
    c('noReceiptPending', f.owner.localReadExit.takeReceipt(), null);
    c('spent', f.owner.status().permit, 'CONSUMED');
    finishBody(f.h.livePayload('next')); await f.h.flush();
    c('noExtraREAD', f.h.requests.length, 1); c('noActiveCommit', f.owner.status().accepted, 0);
});
checkCase('E8 enrollment-window and constructor synchronous retirement', async c => {
    for (const stage of ['beforeBind', 'afterBind', 'connect', 'entropy']) {
        let f, enrolled = 0;
        f = fixture({ transformNotice(original) { return {
            bind(...args) {
                if (stage === 'beforeBind') f.h.bridge.retire();
                const result = original.bind(...args); enrolled++;
                if (stage === 'afterBind') f.h.bridge.retire();
                return result;
            }, revoke: (...args) => original.revoke(...args)
        }; }, constructHook() { if (stage === 'connect') f.h.bridge.retire(); } });
        if (stage === 'entropy') {
            const original = f.h.realm.crypto.getRandomValues;
            f.h.realm.crypto.getRandomValues = bytes => { f.h.bridge.retire(); return original(bytes); };
        }
        await f.h.start();
        c(stage + '.enrolledOnce', enrolled, 1);
        c(stage + '.terminal', f.owner.status().phase, 'TERMINAL');
        c(stage + '.noPermit', f.owner.status().permit, 'INVALID');
        c(stage + '.oneClose', f.counts.closeRequests, 1);
        c(stage + '.noInjection', f.h.injections.length, 0);
        c(stage + '.noRead', f.h.requests.length, 0);
    }
});
checkCase('E9 notifier enrollment exception is fail-closed in real Bridge', async c => {
    for (const stage of ['throw', 'false', 'nonboolean']) {
        const f = fixture({ transformNotice(original) { return {
            bind() { if (stage === 'throw') throw Error('ENROLLMENT'); return stage === 'false' ? false : {}; },
            revoke: (...args) => original.revoke(...args)
        }; } });
        await f.h.start(); f.h.bridge.start(); await f.h.flush();
        c(stage + '.ownerNull', f.owner, null);
        c(stage + '.noInjection', f.h.injections.length, 0); c(stage + '.noRead', f.h.requests.length, 0);
        c(stage + '.noNewPort', f.h.connections, 1);
    }
});
checkCase('E10 actual Owner notification reentry is once and terminal first', async c => {
    let f, calls = 0, nested, phase;
    f = fixture({ transformNotice(original) { return {
        bind: (...args) => original.bind(...args), revoke(...args) {
            calls++; phase = f.owner.status().phase; nested = f.owner.cancel();
            return original.revoke(...args);
        }
    }; } });
    await f.h.start(); c('firstCancel', f.owner.cancel(), true);
    c('phaseBeforeNotice', phase, 'TERMINAL'); c('nestedCancelDenied', nested, false);
    c('notificationOnce', calls, 1); c('closeOnce', f.counts.closeRequests, 1);
    c('permitRemainsSpent', f.owner.status().permit, 'CONSUMED');
    f.h.finishInjection(); await f.h.flush(); c('noLateRead', f.h.requests.length, 0);
});
