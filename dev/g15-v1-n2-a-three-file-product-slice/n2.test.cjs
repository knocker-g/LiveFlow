'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const { fixture } = require('./harness.cjs');
const requiredCases = require('./cases.json');
const reports = [];
function caseTest(id, source, body) {
    test(id, { timeout: 5000 }, async () => {
        const r = { id, source, status: 'RUNNING', assertions: [], observations: [], callbacks: [] };
        reports.push(r);
        const fixtures = [], failures = [];
        const c = {
            make(options) { const f = fixture(options); fixtures.push(f); return f; },
            check(witness, actual, expected) {
                r.assertions.push({ witness, executions: 1, expected, actual });
                try { assert.deepEqual(actual, expected, witness); } catch (error) { failures.push(error); }
            },
            note(value) { r.observations.push(value); }
        };
        try {
            await body(c);
            for (const f of fixtures) {
                r.observations.push(f.snapshot());
                for (const error of f.callbackErrors) {
                    r.callbacks.push({ name: error.name, code: error.code, message: error.message }); failures.push(error);
                }
            }
            assert.deepEqual(r.assertions.map(a => a.witness).sort(),
                requiredCases.find(row => row.id === id).requiredWitnesses.slice().sort(), 'MISSING_CASE_WITNESSES');
            assert.equal(new Set(r.assertions.map(a => a.witness)).size, r.assertions.length, 'DUPLICATE_WITNESS');
            if (failures.length) throw new AggregateError(failures, failures.map(error => error.message).join('\n'));
            r.status = 'PASS';
        } catch (error) { r.status = 'FAIL'; r.failure = error.message; throw error; }
    });
}
test.after(() => { if (process.env.N2_REPORT) fs.writeFileSync(process.env.N2_REPORT,
    JSON.stringify({ reports, explicitAssertions: reports.reduce((n, r) => n + r.assertions.length + 2, 0),
        scope: 'check witnesses and two outer case integrity assertions, dependency assertions excluded' }, null, 2) + '\n', { flag: 'wx' }); });

caseTest('D1a', 'Content237-251', async c => {
    const f = c.make({ enabled: false }); await f.h.start();
    c.check('before.cancel.noInjection', f.h.injections.length, 0);
    f.owner.cancel(); f.deliverDisconnect(); f.h.setEnabled(true); f.h.bridge.start(); await f.h.flush();
    c.check('after.cancel.noInjection', f.h.injections.length, 0);
    c.check('noREAD', f.h.requests.length, 0); c.check('onePort', f.h.connections, 1);
    c.check('unusedPermitInvalid', f.owner.status().permit, 'INVALID');
});
caseTest('D1b', 'Worker76-88/Courier83-92', async c => {
    const f = c.make(); f.afterCommand = () => f.h.bridge.retire(); await f.h.start();
    f.h.finishInjection(); await f.h.flush();
    c.check('unobserved', f.counts.receiverDisconnects, 0); c.check('entryMayWin', f.h.injections.length, 1);
    c.check('lateAccept0', f.h.indicators.filter(x => x === 'active').length, 0);
    c.check('read0', f.h.requests.length, 0); c.check('spent', f.owner.status().permit, 'CONSUMED');
});
caseTest('D2', 'Worker75-80', async c => {
    const f = c.make({ holdCommands: true }); await f.h.start(); f.owner.cancel(); f.deliverDisconnect();
    f.deliverCommands(); await f.h.flush();
    c.check('peerObserved', f.counts.receiverDisconnects, 1); c.check('injection0', f.h.injections.length, 0);
    c.check('permitSpent', f.owner.status().permit, 'CONSUMED'); c.check('port1', f.h.connections, 1);
});
caseTest('D3', 'Courier24/41/83-85', async c => {
    const f = c.make(); f.afterCommand = () => { f.owner.cancel(); f.deliverDisconnect(); }; await f.h.start();
    c.check('observed', f.counts.receiverDisconnects, 1); c.check('afterAwaitEntry0', f.h.injections.length, 0);
    c.check('read0', f.h.requests.length, 0); c.check('spent', f.owner.status().permit, 'CONSUMED');
});
caseTest('D4', 'Courier85-94', async c => {
    const f = c.make(); await f.h.start(); f.owner.cancel(); f.deliverDisconnect();
    c.check('alreadyEntered', f.h.injections.length, 1); c.check('noFalseCompletion', f.counts.bootstrapPosts, 0);
    f.h.finishInjection(); await f.h.flush();
    c.check('lateDelivery0', f.counts.bootstrapPosts, 0); c.check('read0', f.h.requests.length, 0);
});
caseTest('D5', 'Courier90-95/Content272/Owner578', async c => {
    const f = c.make(); await f.h.start(); f.owner.cancel();
    f.h.finishInjection(); await f.h.flush(); f.deliverDisconnect();
    c.check('originalEntry1', f.h.injections.length, 1); c.check('lateDTOReached', f.counts.bootstrapPosts, 1);
    c.check('lateAccept0', f.h.indicators.filter(x => x === 'active').length, 0);
    c.check('read0', f.h.requests.length, 0); c.check('consumed', f.owner.status().permit, 'CONSUMED');
});
caseTest('D6', 'Owner139-153/646-650/Worker77/Courier77', async c => {
    const f = c.make({ holdCommands: true }); await f.h.start();
    const disconnect = f.h.clientPort.disconnect;
    f.h.clientPort.disconnect = () => { f.owner.cancel(); return disconnect(); };
    f.owner.cancel(); f.owner.cancel();
    c.check('duplicateNoticeDenied', f.link.producer.revoke(f.source), false);
    f.deliverDisconnect(); f.deliverCommands(); await f.h.flush();
    c.check('closeOnce', f.counts.closeRequests, 1); c.check('entry0', f.h.injections.length, 0);
    const a = c.make({ deferredInjection: false });
    a.auditHook = () => a.owner.cancel(); await a.h.start();
    a.h.requests[0].resolve({ status: 200, json: async () => a.h.livePayload('next') }); await a.h.flush();
    await a.h.tick(2000);
    c.check('auditCloseOnce', a.counts.closeRequests, 1); c.check('N1NoOldRead', a.h.requests.length, 1);
    c.check('N1Terminal', a.owner.status().phase, 'TERMINAL');
    const duplicate = c.make(); await duplicate.h.start(); duplicate.duplicateOriginalCommand(); await duplicate.h.flush();
    c.check('duplicateCommandOneEntry', duplicate.h.injections.length, 1);
    c.check('duplicateCommandNoNewPort', duplicate.h.connections, 1);
    c.check('noReplacementBootstrap', duplicate.owner.openBootstrap({}), null);
});
caseTest('D7', 'Original private binding/Courier65-74/Owner578-594', async c => {
    const a = c.make({ holdCommands: true }), b = c.make({ holdCommands: true }); await a.h.start(); await b.h.start();
    c.check('wrongOwnerDenied', b.link.producer.revoke(a.source), false);
    c.check('copiedIdentityDenied', a.link.producer.revoke({}), false);
    c.check('wrongPortUnaffected', b.counts.closeRequests, 0); c.check('oldPortUnaffected', a.counts.closeRequests, 0);
    const stale = c.make({ resultDocument: 'ffffffff-ffff-ffff-ffff-ffffffffffff' }); await stale.h.start();
    stale.h.finishInjection(); await stale.h.flush();
    c.check('mismatchREAD0', stale.h.requests.length, 0); c.check('mismatchFailed', stale.owner.status().bootstrap, 'FAILED');
    a.owner.cancel(); b.owner.cancel();
});
caseTest('D8', 'Notifier exception/Owner304-335/Courier83-97', async c => {
    const f = c.make({ holdCommands: true }); await f.h.start(); f.notificationThrows = true; f.owner.cancel();
    f.owner.cancel(); f.deliverCommands(); await f.h.flush(); f.h.finishInjection(); await f.h.flush();
    c.check('oneAttempt', f.counts.closeRequests, 1); c.check('deliveryUnknown', f.counts.notificationFailed === true, true);
    c.check('noObservedRevoke', f.counts.receiverDisconnects, 0); c.check('read0', f.h.requests.length, 0);
    c.check('receiptDenied', f.owner.localReadExit.takeReceipt(), null); c.check('spent', f.owner.status().permit, 'CONSUMED');
    const a = c.make({ deferredInjection: false }), primary = Object.freeze({});
    a.expectedAuditError = primary;
    a.auditHook = () => { a.owner.cancel(); throw primary; };
    await a.h.start(); a.notificationThrows = true;
    a.h.requests[0].resolve({ status: 200, json: async () => a.h.livePayload('next') }); await a.h.flush();
    c.check('primaryObserverExceptionPreserved', a.auditExceptionSeen, true);
    c.check('failedNotifierOnce', a.counts.closeRequests, 1);
    c.check('failedNotifierReceiptDenied', a.owner.localReadExit.takeReceipt(), null);
    await a.h.tick(2000); c.check('noOldReadAfterNotificationFailure', a.h.requests.length, 1);
});
caseTest('D9', 'Content266-269/Owner602/Worker memory loss boundary', async c => {
    const f = c.make({ holdCommands: true }); await f.h.start(); f.nativePeerLoss();
    f.h.bridge.start(); f.deliverCommands(); await f.h.flush();
    c.check('noReconnect', f.h.connections, 1); c.check('noEntry', f.h.injections.length, 0);
    c.check('spentRetained', f.owner.status().permit, 'CONSUMED'); c.check('preacceptFailed', f.owner.status().bootstrap, 'FAILED');
    c.note({ workerCrash: 'MODEL_ONLY_NATIVE_LOSS_EVENT', durableSpend: 'UNKNOWN', newEffect: 'DENIED_NO_RECOVERY_IMPLEMENTED' });
});
caseTest('D10', 'Owner394-409/304-335/Content41-67/Worker77/Courier85', async c => {
    const f = c.make({ holdCommands: true }); await f.h.start(); await f.h.tick(5000);
    f.deliverDisconnect(); f.deliverCommands(); await f.h.flush(); f.h.finishInjection(); await f.h.flush();
    c.check('ownerTerminal', f.owner.status().phase, 'TERMINAL'); c.check('permitConsumed', f.owner.status().permit, 'CONSUMED');
    c.check('bootstrapFailed', f.owner.status().bootstrap, 'FAILED'); c.check('httpRead0', f.h.requests.length, 0);
    c.check('lateContentAcceptance0', f.h.indicators.filter(x => x === 'active').length, 0);
    c.check('N2_OWNER_ONLY_INJECTION', f.h.injections.length, 0);
    c.check('notificationOnce', f.counts.closeRequests, 1); c.check('observedBeforeCommand', f.counts.receiverDisconnects, 1);
});
caseTest('D11', 'Original startup/WAIT/ACCEPTED continuation', async c => {
    const f = c.make({ enabled: false, deferredInjection: false }); await f.h.start();
    c.check('waitNoClose', f.counts.closeRequests, 0); c.check('waitNoEntry', f.h.injections.length, 0);
    f.h.setEnabled(true); f.h.bridge.start(); await f.h.flush(); f.h.fire(); await f.h.flush();
    c.check('initialREAD1', f.h.requests.length, 1); c.check('startupNoClose', f.counts.closeRequests, 0);
    f.nativePeerLoss();
    f.h.requests[0].resolve({ status: 200, json: async () => f.h.livePayload('next') }); await f.h.flush();
    await f.h.tick(999); c.check('live999', f.h.requests.length, 1);
    await f.h.tick(1000); c.check('live1000', f.h.requests.length, 2);
    c.check('acceptedNoFalseNotice', f.counts.closeRequests, 0); c.check('singlePort', f.h.connections, 1);
    c.check('singleInjection', f.h.injections.length, 1);
    const replay = c.make({ mode: 'replay', deferredInjection: false }); await replay.h.start();
    await replay.h.answer();
    replay.h.f.value(replay.h.r.video).seeking = true; replay.h.bridge.synchronize();
    c.check('nonterminalSeekNoClose', replay.counts.closeRequests, 0);
    c.check('seekState', replay.owner.status().phase, 'SEEKING');
    replay.h.f.value(replay.h.r.video).seeking = false; replay.h.bridge.synchronize();
    replay.h.fire(); await replay.h.flush();
    c.check('legalReanchorRead', replay.h.requests.length, 2);
    await replay.h.answer(1); replay.h.fire(); await replay.h.flush();
    c.check('zeroMsSequentialAfterReanchor', replay.h.requests.length, 3);
    c.check('scopeReplacementNoNotice', replay.counts.closeRequests, 0);
});
caseTest('D12', 'Lost disconnect/Courier85/Content retirement', async c => {
    const f = c.make({ holdCommands: true }); await f.h.start(); f.owner.cancel(); f.dropDisconnect();
    f.deliverCommands(); await f.h.flush(); f.h.finishInjection(); await f.h.flush(); f.owner.cancel();
    c.check('oneCloseNoRetry', f.counts.closeRequests, 1); c.check('peerUnknown', f.counts.receiverDisconnects, 0);
    c.check('entryAllowedBeforeObservation', f.h.injections.length, 1); c.check('read0', f.h.requests.length, 0);
    c.check('stillTerminal', f.owner.status().phase, 'TERMINAL');
});
