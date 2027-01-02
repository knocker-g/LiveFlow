(function (global) {
    const foundations = typeof module !== 'undefined' && module.exports
        ? require('./scheduler-foundations.js')
        : global.LiveFlowSchedulerFoundations;

    const SEMANTIC_CLASSES = Object.freeze({ SPECIAL: 'SPECIAL', NORMAL: 'NORMAL' });
    // The streamer and the moderators, equal to each other. For what waits and what starts only, never for a right to ask or read anything.
    const isStreamSide = item => ['owner', 'moderator'].includes(item?.payload?.message?.authorRole);
    // The known colors of a Super Chat, body and header, from the first to go to the last. Only these exact pairs count, and no amount is derived from them.
    const PAID_COLORS = Object.freeze([
        [0xFFE62117, 0xFFD00000], // red
        [0xFFE91E63, 0xFFC2185B], // pink
        [0xFFF57C00, 0xFFE65100], // orange
        [0xFFFFCA28, 0xFFFFB300], // yellow
        [0xFF1DE9B6, 0xFF00BFA5], // green
        [0xFF00E5FF, 0xFF00B8D4], // light blue
        [0xFF1E88E5, 0xFF1565C0] // blue
    ]);
    const paidColorPlace = item => {
        const colors = item?.rendererType === 'liveChatPaidMessageRenderer' ? item.payload?.message?.colors : null;
        return PAID_COLORS.findIndex(([body, header]) => colors?.bodyBackgroundColor === body && colors?.headerBackgroundColor === header);
    };
    // One look at the queue asks for at most so many comments.
    const MOST_LOOKED_AT = 10;
    // The stream side is looked at first: its oldest ones, and one more place that goes around the rest, so that long ones that find no
    // place do not hide the others. After so many launches of it in a row, another comment goes if one can.
    const STREAM_SIDE = Object.freeze({ oldest: 2, inARow: 3 });
    // Then so many paid ones: the first by color and the oldest, one after the other in turn, and one more place that goes around the rest.
    // After so many launches of them in a row the usual scan alone decides, if anything else waits.
    const PAID_SIDE = Object.freeze({ seats: 3, inARow: 3 });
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
            // While `colorTurn` is true, the same holds for the first two paid ones, if both have known colors and those of the second go first.
            select(candidates, roleTurn = false, colorTurn = false) {
                if (!Array.isArray(candidates) || candidates.length === 0) return null;
                const [paid, nextPaid] = candidates.filter((candidate) => candidate.item.semanticClass === SEMANTIC_CLASSES.SPECIAL);
                if (paid) {
                    const place = colorTurn === true && nextPaid ? paidColorPlace(nextPaid.item) : -1;
                    return place >= 0 && place < paidColorPlace(paid.item) ? nextPaid : paid;
                }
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
        // Confirmed launches of the stream side since the last one of another author.
        let streamRun = 0;
        // Confirmed paid launches since the last ordinary one. Those of the stream side do not count.
        let paidRun = 0;
        // After a paid comment went ahead for its color, the next paid launch takes the usual order.
        let colorTurn = true;
        let colorAheadNonce = null;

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
            // Nothing is chosen when all of them go.
            const goesFirst = maxPendingCount === 0 ? [] : [item => item.semanticClass === SEMANTIC_CLASSES.NORMAL && !isStreamSide(item), item => !isStreamSide(item)];
            while (items.length > maxPendingCount) {
                const index = goesFirst.reduce((found, goes) => found < 0 ? items.findIndex(goes) : found, -1);
                dropped.push(items.splice(Math.max(0, index), 1)[0]);
                if (itemObserver) itemObserver.deliverItem(dropped[dropped.length - 1], 'ITEM_REMOVED', 'HARD_COUNT');
            }
            return Object.freeze(dropped);
        }

        function relieveSaturation(maxDrops = 1) {
            if (itemObserver) itemObserver.assertMutable();
            if (!Number.isInteger(maxDrops) || maxDrops <= 0) return Object.freeze([]);
            const dropped = [];
            while (dropped.length < maxDrops) {
                // Neither a paid comment nor the stream side is given up for a full picture. Their age still ends them.
                const index = items.findIndex((item) => item.semanticClass === SEMANTIC_CLASSES.NORMAL && !isStreamSide(item));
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

            const structurallyDiscarded = [];
            let looked = 0;
            const startable = item => {
                looked += 1;
                const verdict = isSafe(item);
                if (verdict?.discard === true) structurallyDiscarded.push({ item,
                    reason: verdict.reason === 'UNREPRESENTABLE_SPECIAL' ? verdict.reason : 'UNKNOWN' });
                return verdict === true;
            };
            const stream = due.filter(isStreamSide), others = stream.length ? due.filter(item => !isStreamSide(item)) : due;
            const streamTurn = stream.length > 0 && (others.length === 0 || streamRun < STREAM_SIDE.inARow);
            const seats = stream.slice(0, STREAM_SIDE.oldest);
            if (streamTurn && stream.length > seats.length) {
                seats.push(stream[seats.length + (successfulLaunchSequence + scanRotationCursor) % (stream.length - seats.length)]);
            }
            let item = streamTurn ? seats.find(startable) : undefined, colorAhead = false, refused = false;
            // None is looked at twice: who found no place here is not offered to the usual scan.
            const paidSeats = item ? [] : seatsOfPaid(others);
            if (paidSeats.length) {
                item = paidSeats.find(startable);
                colorAhead = item !== undefined && item !== firstPaid(others) && item === firstByColor(others);
            }
            const unseen = paidSeats.length ? others.filter(one => !paidSeats.includes(one)) : others;
            if (!item && unseen.length) {
                const found = selectAmong(unseen, { scanDepth: streamTurn ? Math.max(1, scanDepth - seats.length) : scanDepth, most: MOST_LOOKED_AT - seats.length - paidSeats.length,
                    cohortMaximumItems, cohortMaximumSpan, startable, policy });
                if (found) ({ item, colorAhead } = found); else refused = true;
            }
            // It was the turn of the others and none of them can start: the stream side does not wait for them.
            if (!item && !streamTurn && !refused) item = seats.find(startable);
            const index = due.indexOf(item);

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
            if (refused) return null;
            if (!item) {
                scanRotationCursor += 1;
                return null;
            }
            selectionNonce += 1;
            if (colorAhead) colorAheadNonce = selectionNonce;
            return Object.freeze({
                token: Object.freeze({ nonce: selectionNonce, sequence: successfulLaunchSequence, item }),
                item,
                index,
                inspectedCount: looked
            });
        }

        const isPaid = one => one.semanticClass === SEMANTIC_CLASSES.SPECIAL;
        const firstPaid = list => list.find(isPaid);
        // The oldest paid one gives way only to a known color that goes first, and only if its own color is known too.
        function firstByColor(list) {
            const first = firstPaid(list);
            if (paidColorPlace(first) < 0) return first;
            return list.filter(one => paidColorPlace(one) >= 0).reduce((best, one) => paidColorPlace(one) < paidColorPlace(best) ? one : best, first);
        }
        function seatsOfPaid(list) {
            const paid = list.filter(isPaid);
            if (!paid.length || (paidRun >= PAID_SIDE.inARow && paid.length < list.length)) return [];
            const best = firstByColor(paid), chosen = [...new Set(colorTurn ? [best, paid[0]] : [paid[0], best])];
            const rest = paid.filter(one => !chosen.includes(one));
            if (rest.length && chosen.length < PAID_SIDE.seats) chosen.push(rest[(successfulLaunchSequence + scanRotationCursor) % rest.length]);
            return chosen;
        }

        // The usual scan. An answer without an item when none can start, and null when the policy names one that was not offered.
        function selectAmong(due, { scanDepth, most, cohortMaximumItems, cohortMaximumSpan, startable, policy }) {
            const traversed = foundations.rotatingModularStride(due.length, Math.min(scanDepth, 5), successfulLaunchSequence + scanRotationCursor);
            const cohortIndexes = new Set(foundations.temporalCohort(due, {
                maximumItems: cohortMaximumItems,
                maximumSpan: cohortMaximumSpan
            }).map(({ index }) => index));
            const safeCandidates = [];
            const inspected = new Set();
            function examine(index) {
                inspected.add(index);
                if (startable(due[index])) safeCandidates.push(Object.freeze({ index, item: due[index], inTemporalCohort: cohortIndexes.has(index) }));
            }
            for (const index of traversed) examine(index);
            if (!safeCandidates.some(({ item, inTemporalCohort }) =>
                inTemporalCohort && item.semanticClass === SEMANTIC_CLASSES.SPECIAL)) {
                let supplementaryCount = 0;
                // Complete only the existing cohort's SPECIAL candidates, in enqueue order.
                // Queue removals remain deferred until both passes have finished.
                for (const index of cohortIndexes) {
                    if (supplementaryCount >= 5 || inspected.size >= most) break;
                    if (inspected.has(index) || due[index].semanticClass !== SEMANTIC_CLASSES.SPECIAL) continue;
                    supplementaryCount += 1;
                    examine(index);
                    if (safeCandidates.some((candidate) => candidate.index === index)) break;
                }
            }
            if (safeCandidates.length === 0) return { item: undefined, colorAhead: false };
            const cohortSafe = safeCandidates.filter((candidate) => candidate.inTemporalCohort);
            // No streamer or moderator is among them, so there is no turn of the authors here.
            const selected = cohortSafe.length ? policy.select(cohortSafe, false, colorTurn) : createFifoPolicy().select(safeCandidates);
            if (!selected || !safeCandidates.includes(selected)) return null;
            const paid = cohortSafe.find((candidate) => candidate.item.semanticClass === SEMANTIC_CLASSES.SPECIAL);
            return { item: selected.item, colorAhead: colorTurn && Boolean(paid) && selected !== paid && selected.item.semanticClass === SEMANTIC_CLASSES.SPECIAL };
        }

        function confirmSuccessfulLaunch(token) {
            if (itemObserver) itemObserver.assertMutable();
            if (!token || token.sequence !== successfulLaunchSequence || token.nonce !== selectionNonce) return false;
            const index = items.indexOf(token.item);
            if (index < 0) return false;
            const removed = items.splice(index, 1);
            successfulLaunchSequence += 1;
            scanRotationCursor = 0;
            streamRun = isStreamSide(removed[0]) ? streamRun + 1 : 0;
            if (!isStreamSide(removed[0])) paidRun = isPaid(removed[0]) ? paidRun + 1 : 0;
            // Only a confirmed launch of a paid comment changes the turn of the colors. An ordinary one in between does not.
            if (removed[0].semanticClass === SEMANTIC_CLASSES.SPECIAL) colorTurn = token.nonce !== colorAheadNonce;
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

        // Comments that the stream took back while they waited. The order of the others and the turns of the launches stay as they were.
        function retract(test) {
            if (itemObserver) itemObserver.assertMutable();
            const removed = items.filter(item => test(item.payload?.message) === true);
            if (removed.length) {
                const gone = new Set(removed);
                let kept = 0;
                for (const item of items) if (!gone.has(item)) items[kept++] = item;
                items.length = kept;
                selectionNonce += 1;
            }
            if (itemObserver) for (const item of removed) itemObserver.deliverItem(item, 'ITEM_REMOVED', 'RETRACTED');
            return Object.freeze(removed);
        }

        return Object.freeze({
            enqueue,
            retract,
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
        paidColorPlace,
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
