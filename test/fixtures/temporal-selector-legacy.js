// Actual pre-observation pure helpers retained only as an offline equivalence oracle.
    function selectReplayDueMessages(messages, currentTimeSeconds, startTimeSeconds, toleranceMsec = 250) {
        if (!Array.isArray(messages) || !Number.isFinite(currentTimeSeconds) || !Number.isFinite(startTimeSeconds)) return { due: [], pending: [] };
        const now = currentTimeSeconds * 1000;
        const start = startTimeSeconds * 1000;
        const due = [];
        const pending = [];
        for (const message of messages) {
            const offset = message?.replayOffsetMsec;
            if (!Number.isFinite(offset) || offset < start - toleranceMsec) continue;
            if (offset <= now + toleranceMsec) due.push(message); else pending.push(message);
        }
        return { due, pending };
    }

    function selectBoundedReplayDueMessages(messages, currentTimeSeconds, startTimeSeconds, maximumPending, toleranceMsec = 250) {
        if (!Array.isArray(messages) || !Number.isFinite(currentTimeSeconds) || !Number.isFinite(startTimeSeconds) ||
            !Number.isInteger(maximumPending) || maximumPending < 0) return null;
        const seenIds = new Set();
        const deduplicatedItems = [];
        const uniqueMessages = messages.filter((message) => {
            const id = typeof message?.id === 'string' && message.id.length > 0 ? message.id : null;
            if (id === null) return true;
            if (seenIds.has(id)) {
                deduplicatedItems.push(message);
                return false;
            }
            seenIds.add(id);
            return true;
        });
        const selection = selectReplayDueMessages(uniqueMessages, currentTimeSeconds, startTimeSeconds, toleranceMsec);
        const orderedPending = selection.pending.slice().sort((left, right) => left.replayOffsetMsec - right.replayOffsetMsec);
        const pending = orderedPending.slice(0, maximumPending);
        return {
            due: selection.due,
            pending,
            filtered: uniqueMessages.filter((message) => !selection.due.includes(message) && !selection.pending.includes(message)),
            deduplicatedItems,
            capacityDroppedItems: orderedPending.slice(maximumPending),
            capacitySelectionNearestPreserved: isNearestReplayFuturePreserved(orderedPending, pending),
            filteredCount: uniqueMessages.length - selection.due.length - selection.pending.length,
            deduplicatedCount: messages.length - uniqueMessages.length,
            capacityDropped: orderedPending.length - pending.length
        };
    }

    function isNearestReplayFuturePreserved(allFuture, retainedFuture) {
        if (!Array.isArray(allFuture) || !Array.isArray(retainedFuture)) return 'UNKNOWN';
        const allOffsets = allFuture.map((message) => message?.replayOffsetMsec).filter(Number.isFinite);
        if (allOffsets.length === 0) return 'UNKNOWN';
        const retainedOffsets = retainedFuture.map((message) => message?.replayOffsetMsec).filter(Number.isFinite);
        if (retainedOffsets.length === 0) return false;
        return Math.min(...allOffsets) === Math.min(...retainedOffsets);
    }
module.exports = { selectBoundedReplayDueMessages };
