(function (global) {
    const foundations = typeof module !== 'undefined' && module.exports
        ? require('./scheduler-foundations.js')
        : global.LiveFlowSchedulerFoundations;

    const SEMANTIC_CLASSES = Object.freeze({ SPECIAL: 'SPECIAL', NORMAL: 'NORMAL' });
    // The streamer and the moderators, equal to each other. Launch order only; `relieveSaturation` keeps its own rule.
    const isStreamSide = item => ['owner', 'moderator'].includes(item?.payload?.message?.authorRole);
    const privateQueues = new WeakMap();

    function clonePendingOwner(value) {
        if (!value || typeof value.document !== 'string' || value.document.length < 1 || value.document.length > 128 ||
            typeof value.target !== 'string' || value.target.length < 1 || value.target.length > 256 ||
            !Number.isSafeInteger(value.stream) || value.stream < 1 ||
            !Number.isSafeInteger(value.lifecycle) || value.lifecycle < 0 ||
            !Number.isSafeInteger(value.revision) || value.revision < 0) return null;
        return Object.freeze({ document: value.document, stream: value.stream, target: value.target,
            lifecycle: value.lifecycle, revision: value.revision });
    }

    function samePendingOwner(a, b) {
        return Boolean(a && b && ['document', 'stream', 'target', 'lifecycle', 'revision'].every(key => a[key] === b[key]));
    }

    function classifySemanticClass(item) {
        return item?.rendererType === 'liveChatPaidMessageRenderer' ||
            item?.rendererType === 'liveChatPaidStickerRenderer'
            ? SEMANTIC_CLASSES.SPECIAL
            : SEMANTIC_CLASSES.NORMAL;
    }

    function createPendingItem({ id, enqueuedAt, rendererType, payload, footprint, releaseAt } = {}) {
        if ((typeof id !== 'string' && typeof id !== 'number') || !Number.isFinite(enqueuedAt) ||
            !footprint || typeof footprint !== 'object') return null;
        return Object.freeze({
            id,
            enqueuedAt,
            rendererType,
            semanticClass: classifySemanticClass({ rendererType }),
            payload,
            pendingOwner: clonePendingOwner(payload?.pendingOwner),
            ...(Number.isFinite(releaseAt) && releaseAt > enqueuedAt ? { releaseAt } : {}),
            footprint: Object.freeze({ ...footprint })
        });
    }

    function createSpecialPreferencePolicy() {
        return Object.freeze({
            // While `roleTurn` is true, the second candidate may pass the first one, and only that one, if its author alone is on the stream side.
            select(candidates, roleTurn = false) {
                if (!Array.isArray(candidates) || candidates.length === 0) return null;
                const special = candidates.find((candidate) => candidate.item.semanticClass === SEMANTIC_CLASSES.SPECIAL);
                if (special) return special;
                const [first, second] = candidates;
                return roleTurn === true && second && !isStreamSide(first.item) && isStreamSide(second.item) ? second : first;
            }
        });
    }

    function createFifoPolicy() {
        return Object.freeze({
            select(candidates) {
                if (!Array.isArray(candidates) || candidates.length === 0) return null;
                return candidates.reduce((oldest, candidate) => candidate.index < oldest.index ? candidate : oldest);
            }
        });
    }

    function createPendingQueue(privateOptions = undefined) {
        const itemObserver = privateQueues.get(privateOptions);
        const items = [];
        let successfulLaunchSequence = 0;
        let scanRotationCursor = 0;
        let selectionNonce = 0;
        // After a comment went ahead for its author, the next NORMAL launch takes the usual order.
        let roleTurn = true;
        let roleAheadNonce = null;

        function enqueue(item) {
            if (itemObserver) itemObserver.assertMutable();
            if (!item || !Number.isFinite(item.enqueuedAt) || !SEMANTIC_CLASSES[item.semanticClass]) return false;
            items.push(item);
            return true;
        }

        function pruneStale(now, maxPendingAge) {
            if (itemObserver) itemObserver.assertMutable();
            if (!Number.isFinite(now) || !Number.isFinite(maxPendingAge) || maxPendingAge < 0) return Object.freeze([]);
            const dropped = [];
            while (items.length && now - items[0].enqueuedAt > maxPendingAge) {
                dropped.push(items.shift());
                if (itemObserver) itemObserver.deliverItem(dropped[dropped.length - 1], 'ITEM_REMOVED', 'PRUNE_STALE');
            }
            return Object.freeze(dropped);
        }

        function enforceHardCount(maxPendingCount) {
            if (itemObserver) itemObserver.assertMutable();
            if (!Number.isInteger(maxPendingCount) || maxPendingCount < 0) return Object.freeze([]);
            const dropped = [];
            while (items.length > maxPendingCount) {
                dropped.push(items.shift());
                if (itemObserver) itemObserver.deliverItem(dropped[dropped.length - 1], 'ITEM_REMOVED', 'HARD_COUNT');
            }
            return Object.freeze(dropped);
        }

        function relieveSaturation(maxDrops = 1) {
            if (itemObserver) itemObserver.assertMutable();
            if (!Number.isInteger(maxDrops) || maxDrops <= 0) return Object.freeze([]);
            const dropped = [];
            while (dropped.length < maxDrops) {
                // Retention is separate from launch selection: ordinary NORMAL is relieved first.
                let index = items.findIndex((item) => item.semanticClass === SEMANTIC_CLASSES.NORMAL &&
                    !['owner', 'moderator'].includes(item.payload?.message?.authorRole));
                if (index < 0) index = items.findIndex((item) => item.semanticClass === SEMANTIC_CLASSES.NORMAL);
                if (index < 0) break;
                dropped.push(items.splice(index, 1)[0]);
                if (itemObserver) itemObserver.deliverItem(dropped[dropped.length - 1], 'ITEM_REMOVED', 'SATURATION');
            }
            return Object.freeze(dropped);
        }

        function evaluate({ scanDepth, cohortMaximumItems, cohortMaximumSpan, isSafe, policy, onDiscard, now } = {}) {
            if (itemObserver) itemObserver.assertMutable();
            const due = items.some(item => item.releaseAt > now) ? items.filter(item => !(item.releaseAt > now)) : items;
            if (!Number.isInteger(scanDepth) || scanDepth <= 0 ||
                !Number.isInteger(cohortMaximumItems) || cohortMaximumItems <= 0 ||
                !Number.isFinite(cohortMaximumSpan) || cohortMaximumSpan < 0 ||
                typeof isSafe !== 'function' || !policy || typeof policy.select !== 'function' || due.length === 0) return null;

            const traversed = foundations.rotatingModularStride(due.length, Math.min(scanDepth, 5), successfulLaunchSequence + scanRotationCursor);
            const cohortIndexes = new Set(foundations.temporalCohort(due, {
                maximumItems: cohortMaximumItems,
                maximumSpan: cohortMaximumSpan
            }).map(({ index }) => index));
            const safeCandidates = [];
            const structurallyDiscarded = [];
            const inspected = new Set();
            function examine(index) {
                inspected.add(index);
                const item = due[index];
                const verdict = isSafe(item);
                if (verdict === true) safeCandidates.push(Object.freeze({ index, item, inTemporalCohort: cohortIndexes.has(index) }));
                else if (verdict?.discard === true) structurallyDiscarded.push({ item,
                    reason: verdict.reason === 'UNREPRESENTABLE_SPECIAL' ? verdict.reason : 'UNKNOWN' });
            }
            for (const index of traversed) examine(index);
            if (!safeCandidates.some(({ item, inTemporalCohort }) =>
                inTemporalCohort && item.semanticClass === SEMANTIC_CLASSES.SPECIAL)) {
                let supplementaryCount = 0;
                // Complete only the existing cohort's SPECIAL candidates, in enqueue order.
                // Queue removals remain deferred until both passes have finished.
                for (const index of cohortIndexes) {
                    if (supplementaryCount >= 5 || inspected.size >= 10) break;
                    if (inspected.has(index) || due[index].semanticClass !== SEMANTIC_CLASSES.SPECIAL) continue;
                    supplementaryCount += 1;
                    examine(index);
                    if (safeCandidates.some((candidate) => candidate.index === index)) break;
                }
            }
            if (structurallyDiscarded.length > 0) {
                const reasons = new Map();
                for (const { item, reason } of structurallyDiscarded) {
                    const index = items.indexOf(item);
                    if (index >= 0) {
                        items.splice(index, 1); reasons.set(reason, (reasons.get(reason) || 0) + 1);
                        if (itemObserver) itemObserver.deliverItem(item, 'ITEM_REMOVED', 'STRUCTURAL', null, reason);
                    }
                }
                // Publish actual terminal removals only after queue ownership has changed.
                if (typeof onDiscard === 'function') for (const [reason, count] of reasons) {
                    try { onDiscard(Object.freeze({ reason, count, pendingCount: items.length })); } catch {}
                }
            }
            if (safeCandidates.length === 0) {
                scanRotationCursor += 1;
                return null;
            }
            const cohortSafe = safeCandidates.filter((candidate) => candidate.inTemporalCohort);
            const selected = cohortSafe.length ? policy.select(cohortSafe, roleTurn) : createFifoPolicy().select(safeCandidates);
            if (!selected || !safeCandidates.includes(selected)) return null;
            selectionNonce += 1;
            if (roleTurn && selected === cohortSafe[1] && selected.item.semanticClass === SEMANTIC_CLASSES.NORMAL) roleAheadNonce = selectionNonce;
            return Object.freeze({
                token: Object.freeze({ nonce: selectionNonce, sequence: successfulLaunchSequence, item: selected.item }),
                item: selected.item,
                index: selected.index,
                inspectedCount: inspected.size
            });
        }

        function confirmSuccessfulLaunch(token) {
            if (itemObserver) itemObserver.assertMutable();
            if (!token || token.sequence !== successfulLaunchSequence || token.nonce !== selectionNonce) return false;
            const index = items.indexOf(token.item);
            if (index < 0) return false;
            const removed = items.splice(index, 1);
            successfulLaunchSequence += 1;
            scanRotationCursor = 0;
            // Only a confirmed NORMAL launch changes the turn. A paid comment in between does not.
            if (removed[0].semanticClass === SEMANTIC_CLASSES.NORMAL) roleTurn = token.nonce !== roleAheadNonce;
            if (itemObserver) itemObserver.deliverItem(removed[0], 'ITEM_REMOVED', 'CONFIRMED_LAUNCH', token);
            return true;
        }

        function removePendingOwner(binding) {
            if (itemObserver) itemObserver.assertMutable();
            const owner = clonePendingOwner(binding);
            if (!owner || items.some(item => !item.pendingOwner)) {
                return Object.freeze({ status: 'NOT_APPLIED_UNKNOWN', removed: Object.freeze([]) });
            }
            const removed = items.filter(item => samePendingOwner(item.pendingOwner, owner));
            if (removed.length) {
                for (let i = items.length - 1; i >= 0; i--) {
                    if (samePendingOwner(items[i].pendingOwner, owner)) items.splice(i, 1);
                }
                // Invalidate every outstanding selection; survivor order and launch credit remain unchanged.
                selectionNonce += 1;
            }
            if (itemObserver) for (const item of removed) itemObserver.deliverItem(item, 'ITEM_REMOVED', 'PENDING_OWNER');
            return Object.freeze({ status: removed.length ? 'APPLIED' : 'STALE_OR_NOT_FOUND',
                removed: Object.freeze(removed) });
        }

        return Object.freeze({
            enqueue,
            pruneStale,
            enforceHardCount,
            relieveSaturation,
            evaluate,
            confirmSuccessfulLaunch,
            removePendingOwner,
            snapshot: () => Object.freeze(items.slice()),
            successfulLaunchSequence: () => successfulLaunchSequence
        });
    }

    const api = {
        SEMANTIC_CLASSES,
        clonePendingOwner,
        samePendingOwner,
        classifySemanticClass,
        createPendingItem,
        createSpecialPreferencePolicy,
        createFifoPolicy,
        createPendingQueue
    };
    function createPrivatePendingQueue(observer) {
        const options = {};
        privateQueues.set(options, observer);
        return createPendingQueue(options);
    }
    if (typeof module !== 'undefined' && module.exports) module.exports = { ...api, createPrivatePendingQueue };
    global.LiveFlowPendingSelection = api;
})(typeof window !== 'undefined' ? window : globalThis);
