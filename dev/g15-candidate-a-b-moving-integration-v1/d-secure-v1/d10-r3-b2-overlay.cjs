'use strict';

function applyPresentation(edit) {
    edit('private-pending-scope', [
        ['    function observe(event) {', '    let presentationApplying = null;\n'+
`    function observePresentationRemoval(operation, event) {
        const {record} = operation;
        if (record.presentationClear !== operation || !operation.running || !operation.attempted ||
            !pending.samePendingOwner(event.pendingOwner, record.binding) ||
            event.reason !== 'FAIL_CLOSED' || !countValid(event.count) || event.count < 1 ||
            (!runtimeGenerations && operation.events !== 0)) {
            collectorFault = true;
            return;
        }
        operation.events++;
        operation.observed += event.count;
        if (!countValid(operation.observed)) collectorFault = true;
    }
    function observe(event) {`],
        ["            if (!applying ||", "            if (!applying && presentationApplying) observePresentationRemoval(presentationApplying, event);\n            else if (!applying ||"],
        ["const operation = { running: false, ready: false, attempted: false, result: null };",
         "const operation = { record, running: false, ready: false, attempted: false, result: null,\n            events: 0, observed: 0, removalProof: 'INCOMPLETE' };"],
        ["                    const result = runtime.removePendingOwner(record.binding);",
         "                    const result = removePresentationPending(operation);"],
        ["    function connectLifetime(recognize) {",`    function presentationSnapshot(record) {
        const items = runtime.queue.snapshot();
        return {items, selected: matching(items, record.binding), credit: runtime.queue.successfulLaunchSequence()};
    }
    function removePresentationPending(operation) {
        const {record} = operation;
        let before;
        try { before = presentationSnapshot(record); }
        catch (_) { /* Missing diagnostic evidence does not veto physical cleanup. */ }
        let result;
        presentationApplying = operation;
        try { result = runtime.removePendingOwner(record.binding); }
        finally { presentationApplying = null; }
        if (!before || !['APPLIED', 'STALE_OR_NOT_FOUND'].includes(result?.status)) return result;
        try {
            const after = presentationSnapshot(record);
            const expected = before.items.filter(item => !before.selected.includes(item));
            const applied = result.status === 'APPLIED' && result.count > 0 && result.count === before.selected.length &&
                (runtimeGenerations ? operation.events > 0 : operation.events === 1) && operation.observed === result.count;
            const empty = result.status === 'STALE_OR_NOT_FOUND' && result.count === 0 && before.selected.length === 0 &&
                operation.events === 0 && operation.observed === 0;
            if (!(applied || empty) || after.selected.length !== 0 || !sameItems(after.items, expected) ||
                after.credit !== before.credit) collectorFault = true;
            const covered = !runtimeGenerations || typeof readRuntimeCoverage === 'function' && readRuntimeCoverage() === true;
            if (covered && !collectorFault) operation.removalProof = applied ? 'VERIFIED' : 'EMPTY_VERIFIED';
        } catch (_) { /* No observation can turn incomplete evidence into proof. */ }
        return result;
    }
    function connectLifetime(recognize) {`]
    ]);
}

function applyDrain(edit) {
    edit('acquisition-owner', [
        ['recognizeAuditProof, isProofDelivering: () => observingSource,',
         'recognizeAuditProof, isProofDelivering: () => observingSource,\n            isProvenanceDelivering: () => origins.isDelivering(),']
    ]);
    edit('production-content', [
        ["        try {\n            registry.drain(entry);",
         "        try {\n            if (ownerPort?.isProvenanceDelivering()) { requestDrain(); return; }\n            registry.drain(entry);"]
    ]);
}

module.exports = {applyPresentation,applyDrain};
