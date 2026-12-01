'use strict';

// Composed into the existing D-only IDB store. Old DATA rows remain spent.
function createDataBudget({transact, clock, key, routeOK, opOK, incarnation, cadence}) {
    const global = '@global', slot = '@d9r-data-budget';
    const empty = {version: 1, active: null, closed: null};
    let observedId, observedAt;
    const id = (route, operation) => key(route, operation, 'DATA');
    const same = (a, b) => a && ['tabId', 'frameId', 'documentId'].every(k => a[k] === b[k]);
    function budgetOf(rows) {
        const stored = rows.get(slot);
        if (stored === undefined) return empty;
        if (stored?.version !== 1 || (stored.active !== null &&
            (typeof stored.active?.key !== 'string' || typeof stored.active.incarnation !== 'string')) ||
            (stored.closed !== null && (typeof stored.closed?.key !== 'string' ||
                typeof stored.closed.incarnation !== 'string' || !Number.isFinite(stored.closed.at) ||
                stored.closed.at < 0))) return null;
        return stored;
    }
    function delay(budget, now) {
        if (!budget.closed) return 0;
        const closed = budget.closed;
        if (closed.incarnation === incarnation) {
            if (now < closed.at) return null;
            return Math.max(0, cadence - (now - closed.at));
        }
        if (observedId !== closed.key) {
            observedId = closed.key;
            observedAt = now;
        }
        return Math.max(0, cadence - (now - observedAt));
    }
    function record(row, route, operation) {
        return row?.version === 1 && row.kind === 'DATA' && row.state === 'SPENT' &&
            row.generation === operation && same(row.route, route) && row.dataPolicy === 'D9R_PLUS';
    }
    function reserve({route, operationId, sourceId, targetId}, trace) {
        if (!routeOK(route) || !opOK(operationId) || !opOK(sourceId) ||
            typeof targetId !== 'string' || !targetId || targetId.length > 1024) return 'UNKNOWN_DENY';
        const op = id(route, operationId), parent = id(route, sourceId), recovery = parent !== op;
        return transact(recovery ? [global, slot, op, parent] : [global, slot, op], (rows, put) => {
            const now = clock(rows.get(global)), budget = budgetOf(rows), before = rows.get(parent);
            if (now === null || !budget) return 'UNKNOWN_DENY';
            if (rows.get(op) !== undefined) return 'ALREADY_SPENT';
            if (recovery && (!record(before, route, sourceId) || before.sourceId !== sourceId ||
                before.targetId !== targetId || before.result !== 'SOURCE_NOT_READY' ||
                before.followed !== false)) return 'RECOVERY_EXHAUSTED';
            if (budget.active) return 'DATA_SLOT_BUSY';
            const wait = delay(budget, now);
            if (wait === null) return 'UNKNOWN_DENY';
            if (wait > 0) return 'DATA_CADENCE_WAIT';
            if (recovery) {
                const {targetId: consumedTarget, ...parentRecord} = before;
                put(parent, {...parentRecord, followed: true});
            }
            put(op, {version: 1, kind: 'DATA', route: {...route}, generation: operationId, state: 'SPENT',
                dataPolicy: 'D9R_PLUS', sourceId, ...(recovery ? {} : {targetId}), followed: false, result: 'RESERVED'});
            put(slot, {...budget, active: {key: op, incarnation}});
            return 'COMMITTED';
        }, trace);
    }
    function finish({route, operationId, result, completedAt}) {
        if (!routeOK(route) || !opOK(operationId) || !Number.isFinite(completedAt) || completedAt < 0 ||
            !['READY', 'SOURCE_NOT_READY', 'DENIED'].includes(result)) return 'UNKNOWN_DENY';
        const op = id(route, operationId);
        return transact([global, slot, op], (rows, put) => {
            const now = clock(rows.get(global)), budget = budgetOf(rows), row = rows.get(op);
            if (now === null || completedAt > now || budget?.active?.key !== op ||
                budget.active.incarnation !== incarnation || !record(row, route, operationId) ||
                row.result !== 'RESERVED') return 'UNKNOWN_DENY';
            const {targetId, ...spent} = row;
            const eligible = result === 'SOURCE_NOT_READY' && row.sourceId === operationId;
            put(op, eligible ? {...spent, targetId, result} :
                {...spent, result: result === 'READY' ? 'READY' : 'DENIED'});
            put(slot, {version: 1, active: null, closed: {key: op, incarnation, at: completedAt}});
            return 'COMMITTED';
        });
    }
    function nextDataWakeDelay() {
        return transact([global, slot], rows => {
            const now = clock(rows.get(global)), budget = budgetOf(rows);
            return now === null || !budget || budget.active ? null : delay(budget, now);
        });
    }
    return {reserve, finish, nextDataWakeDelay};
}

// Compose the new parent disposition only into the isolated B1 profile.
function targetLagBudgetSource() {
    let source = createDataBudget.toString();
    function replace(before, after) {
        if (source.split(before).length !== 2) throw Error('B1 DATA budget anchor');
        source = source.replace(before, after);
    }
    replace('sourceId, targetId}, trace)', 'sourceId, targetId, allowPredecessorLag}, trace)');
    replace("before.result !== 'SOURCE_NOT_READY' ||",
        "!(before.result === 'SOURCE_NOT_READY' || allowPredecessorLag === true && before.result === 'PREDECESSOR_TARGET_LAG') ||");
    replace("['READY', 'SOURCE_NOT_READY', 'DENIED']", "['READY', 'SOURCE_NOT_READY', 'PREDECESSOR_TARGET_LAG', 'DENIED']");
    replace("result === 'SOURCE_NOT_READY' && row.sourceId === operationId",
        "['SOURCE_NOT_READY', 'PREDECESSOR_TARGET_LAG'].includes(result) && row.sourceId === operationId");
    return source;
}

module.exports = {createDataBudget, targetLagBudgetSource};
