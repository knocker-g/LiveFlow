(function (global) {
    const overlap = typeof module !== 'undefined' && module.exports ? require('./normal-overlap-policy.js') : global.LiveFlowNormalOverlapPolicy;
    const BASELINE = Object.freeze({
        fontSize: 24, lineHeight: 32, laneGap: 4,
        laneBandFractions: Object.freeze({ UPPER: 0.25, UPPER_TO_MID: 0.5, BROAD: 0.75, FULL_SAFE: 1 }),
        collisionAllowances: Object.freeze({
            CONSERVATIVE: Object.freeze({ nominalGap: 24, hardMinimumSeparation: -24, maxCatchUpRatio: 0.15, maxOverlapDuration: 0.15, maxOverlapDepthRatio: 0.08, minimumVisibleFraction: 0.92 }),
            LIMITED_CATCH_UP: Object.freeze({ nominalGap: 24, hardMinimumSeparation: -24, maxCatchUpRatio: 0.3, maxOverlapDuration: 0.3, maxOverlapDepthRatio: 0.12, minimumVisibleFraction: 0.88 }),
            BOUNDED_OVERLAP: Object.freeze({ nominalGap: 24, hardMinimumSeparation: -24, maxCatchUpRatio: 0.5, maxOverlapDuration: 0.5, maxOverlapDepthRatio: 0.18, minimumVisibleFraction: 0.82 }),
            MAXIMUM_READABLE_RESCUE: Object.freeze({ nominalGap: 24, hardMinimumSeparation: -24, maxCatchUpRatio: 0.7, maxOverlapDuration: 0.7, maxOverlapDepthRatio: 0.24, minimumVisibleFraction: 0.76 })
        }),
        minimumSpeed: 120, maximumSpeed: 240,
        lengthVelocity: Object.freeze({ mediumWidthRatio: 0.25, longWidthRatio: 0.6, veryLongWidthRatio: 1, mediumMultiplier: 1, longMultiplier: 1, veryLongMultiplier: 1 }),
        specialMaximumWidthFraction: 0.9, specialMaximumWidthPx: 960, specialMinimumBodyFontSize: 12
    });

    const CURRENT = Object.freeze({
        fontSize: 28, lineHeight: 32, laneGap: 0,
        laneBandFractions: Object.freeze({ UPPER: 0.25, UPPER_TO_MID: 0.55, BROAD: 0.95, FULL_SAFE: 1 }),
        interleavedAnchorStride: Object.freeze({ NORMAL: 0, COMPACT: 0, DENSE: 1, MAX_READABLE: 1 }),
        collisionAllowances: Object.freeze({
            CONSERVATIVE: Object.freeze({ nominalGap: 24, hardMinimumSeparation: -24, maxCatchUpRatio: 0.15, maxOverlapDuration: 0.15, maxOverlapDepthRatio: 0.08, minimumVisibleFraction: 0.92 }),
            LIMITED_CATCH_UP: Object.freeze({ nominalGap: 16, hardMinimumSeparation: -24, maxCatchUpRatio: 0.72, maxOverlapDuration: 0.65, maxOverlapDepthRatio: 0.25, minimumVisibleFraction: 0.75 }),
            BOUNDED_OVERLAP: Object.freeze({ nominalGap: 4, hardMinimumSeparation: -24, maxCatchUpRatio: 0.95, maxOverlapDuration: 1.4, maxOverlapDepthRatio: 0.32, minimumVisibleFraction: 0.68 }),
            MAXIMUM_READABLE_RESCUE: Object.freeze({ nominalGap: 0, hardMinimumSeparation: -24, maxCatchUpRatio: 1, maxOverlapDuration: 1.4, maxOverlapDepthRatio: 0.4, minimumVisibleFraction: 0.6 })
        }),
        minimumSpeed: 132, maximumSpeed: 340,
        lengthVelocity: Object.freeze({ mediumWidthRatio: 0.25, longWidthRatio: 0.6, veryLongWidthRatio: 1, shortMultiplier: 1.08, mediumMultiplier: 1.1, longMultiplier: 1.24, veryLongMultiplier: 1.45, extremeMultiplier: 1.62 }),
        specialMaximumWidthFraction: 0.98, specialMaximumWidthPx: 1400, specialMinimumBodyFontSize: 10.5,
        normalOverlapPolicy: overlap.C
    });

    // The whole card of a Super Chat with a text. It may be wider than the video: the text goes over it once, as that of any comment.
    const SUPER_CHAT_MAXIMUM_WIDTH_PX = 5760;
    // The highest speed of such a card at the normal rate, by the length of its text in sizes of its letters. Up to 40 it is that of any comment.
    const SUPER_CHAT_MAXIMUM_SPEEDS = Object.freeze([[40, CURRENT.maximumSpeed], [80, 360], [120, 400], [160, 440], [Infinity, 480]].map(Object.freeze));

    function superChatMaximumSpeed(textWidth, fontSize) {
        if (![textWidth, fontSize].every(Number.isFinite) || textWidth < 0 || fontSize <= 0) return null;
        // Boxes are measured in steps of 1/64 px and through the scale of the player. That noise does not make a text longer.
        return SUPER_CHAT_MAXIMUM_SPEEDS.find(([length]) => textWidth / fontSize <= length + 0.001)[1];
    }

    // The letters and their rows on a small picture, while the user leaves their size to the program.
    const SMALL_SURFACE_METRICS = Object.freeze({ fontSize: 25, lineHeight: 28, laneGap: 0 });

    // Which size a surface of this height has. The height is that of the picture in lengths of the player, so a scale around the player counts
    // once. Below 432 it is small, from 464 it is usual, and between them it stays what it was. From 224 to 256 a smaller row would be the
    // eighth one and give three rows to paid comments, so it stays usual there; it leaves that part only by eight more pixels.
    // A replay never gives rows to paid comments, so it has no such part. `replay` is true only for a mode that is known.
    function nextSurfaceSize(height, before = 'USUAL', replay = false) {
        if (!Number.isFinite(height) || height <= 0) return before;
        const seen = Math.round(height * 64) / 64;
        if (seen >= 464) return 'USUAL';
        if (seen >= 432) return before === 'SMALL' ? 'SMALL' : 'USUAL';
        if (replay === true) return 'SMALL';
        if (seen >= 224 && seen < 256) return 'KEPT';
        return before === 'KEPT' && seen >= 216 && seen < 264 ? 'KEPT' : 'SMALL';
    }

    // The rows that one Super Chat may have kept free for it: a long one, from this part of the picture on, or one of the first colors.
    // It has waited for a second then. Nothing is kept for longer than three seconds, and after that nothing is kept for three.
    // A long one that has waited for `agedMs` comes before the colors. `leftLanes` rows that others may use are left in any case. A picture with cards of one row may have one row less.
    // One of any color and length may have them when it is `dueMs` or less away from the last moment to start; it comes after the aged long ones.
    const LONG_CARD_ROOM = Object.freeze({ widthRatio: 1.5, afterMs: 1000, longestMs: 3000, restMs: 3000, leastLanes: 8, leastOneRowLanes: 7,
        leftLanes: 1, firstColors: 3, agedMs: 3000, dueMs: 3000, surestMs: 2550, lastMs: 7600, liveLastMs: 9600 });

    // One more place, for a long Super Chat, beside the one above: that one is mostly taken by short ones of the first colors while many come.
    // It may last longer, because the rows for a long card are seldom free at the same time. Three seconds without it follow, and it is only there
    // while `leftLanes` rows are left that anybody may use, whatever else is kept.
    // A Super Chat of `middleLetters` or more that is not a long one is nearly as hard to place. After each turn of a long one it goes first, once
    // it has waited for `middleAfterMs`; at any other time it has the place when no long one can use it.
    const LONG_CARD_OWN_ROOM = Object.freeze({ afterMs: 1000, longestMs: 6000, restMs: 3000, leastLanes: 8, leftLanes: 4, middleLetters: 20, middleAfterMs: 3000,
        surestMs: 5500, lastMs: 7600, liveLastMs: 9600 });

    // Another comment may start in kept rows when it is out of the way by so much sooner than what runs there already: then the card that the
    // rows are kept for starts no later. The time is more than what goes by between a look and the launch.
    const PASS_KEPT_ROWS_MS = 100;

    // The rows for one comment of the streamer or a moderator that has found no place for so long although it may start. Another such room may
    // follow at once when the comment has started, for so long in all (`most`); then, and after one that was of no use, nothing is kept for a while.
    const STREAM_ROOM = Object.freeze({ afterMs: 600, longestMs: 3000, restMs: 3000, leastLanes: 4, most: 6000, pauseMs: 2000 });

    // The turn of a paid comment: only when none has started for so long although one waits, and when so many rows are left for the others.
    const PAID_TURN_ROOM = Object.freeze({ emptyMs: 15000, afterMs: 2000, longestMs: 4000, restMs: 4000, leftLanes: 2 });

    // The seconds until a running comment is out of the way of one that starts behind it with this speed: the one before is on the picture as a
    // whole, and the other one does not reach it before it is gone.
    function clearIn(run, surface, velocity) {
        const end = run.x + run.width;
        return Math.max((end - surface.right) / run.velocity, (end - surface.left) / run.velocity - surface.width / velocity);
    }

    // Where a card could start first if nothing else came: the row that its top is on, and the time until every running comment there is
    // out of its way. It takes as many rows as it is high. Null without a place that is outside of every exclusion.
    function soonestRoom(card, surface, lanePitch, active, exclusions) {
        let best = null;
        for (let lane = 0; lane * lanePitch + card.height <= surface.height + 0.01; lane += 1) {
            const y = surface.top + lane * lanePitch, meets = one => y < one.y + one.height && one.y < y + card.height;
            if (exclusions.some(meets)) continue;
            let seconds = 0;
            for (const run of active) if (meets(run)) seconds = Math.max(seconds, clearIn(run, surface, card.velocity));
            if (!best || seconds * 1000 < best.waitMs) best = { y, height: card.height, waitMs: seconds * 1000 };
        }
        return best;
    }

    function applyLengthAwareVelocity(baseVelocity, measuredWidth, surfaceWidth, policy, maximumSpeed) {
        if (![baseVelocity, measuredWidth, surfaceWidth, maximumSpeed].every(Number.isFinite) || baseVelocity <= 0 || measuredWidth <= 0 || surfaceWidth <= 0 || maximumSpeed <= 0 || !policy) return null;
        const ratio = measuredWidth / surfaceWidth;
        let multiplier = policy.shortMultiplier || 1;
        if (ratio >= policy.veryLongWidthRatio * 1.5) multiplier = policy.extremeMultiplier || policy.veryLongMultiplier;
        else if (ratio >= policy.veryLongWidthRatio) multiplier = policy.veryLongMultiplier;
        else if (ratio >= policy.longWidthRatio) multiplier = policy.longMultiplier;
        else if (ratio >= policy.mediumWidthRatio) multiplier = policy.mediumMultiplier;
        return Math.min(maximumSpeed, baseVelocity * multiplier);
    }

    function stableOrigin(value, count) {
        if (!Number.isInteger(count) || count <= 0) return 0;
        const text = typeof value === 'string' ? value : '';
        let hash = 0;
        for (let index = 0; index < text.length; index += 1) hash = (hash * 33 + text.charCodeAt(index)) >>> 0;
        return hash % count;
    }

    function rankLanePlacements(candidates, activeComments, preferredSeed = '') {
        if (!Array.isArray(candidates) || !Array.isArray(activeComments)) return Object.freeze([]);
        const activeByAnchor = new Map();
        for (const active of activeComments) {
            if (!Number.isInteger(active?.anchorIndex) || !Number.isFinite(active.x) || !Number.isFinite(active.width)) continue;
            const current = activeByAnchor.get(active.anchorIndex);
            if (!current || active.x + active.width > current.x + current.width) activeByAnchor.set(active.anchorIndex, active);
        }
        const origin = stableOrigin(preferredSeed, Math.max(1, candidates.length));
        return Object.freeze(candidates.map((candidate, ordinal) => {
            const active = activeByAnchor.get(candidate.anchorIndex);
            const gap = active && Number.isFinite(candidate.rectangle?.x) ? candidate.rectangle.x - (active.x + active.width) : Infinity;
            return { candidate, ordinal, fillBehind: Number.isFinite(gap) && gap >= 0, residualGap: gap,
                phaseDistance: (ordinal - origin + candidates.length) % Math.max(1, candidates.length) };
        }).sort((left, right) => Number(right.fillBehind) - Number(left.fillBehind) ||
            left.residualGap - right.residualGap || left.phaseDistance - right.phaseDistance || left.ordinal - right.ordinal)
            .map(({ candidate }) => candidate));
    }

    function rankDensityRescuePlacements(primaryCandidates, secondaryCandidates, expansionCandidates, activeComments, preferredSeed, density, preferInterleaved = false) {
        const primary = rankLanePlacements(primaryCandidates, activeComments, preferredSeed);
        const secondary = rankLanePlacements(secondaryCandidates, activeComments, preferredSeed);
        const expansion = rankLanePlacements(expansionCandidates, activeComments, preferredSeed);
        if (preferInterleaved && ['DENSE', 'MAX_READABLE'].includes(density)) return Object.freeze([
            ...secondary, ...primary, ...expansion
        ]);
        if (density === 'COMPACT') return Object.freeze([...primary, ...secondary, ...expansion]);
        if (density === 'DENSE') return Object.freeze([
            ...rankLanePlacements([...primaryCandidates, ...secondaryCandidates], activeComments, preferredSeed),
            ...expansion
        ]);
        return rankLanePlacements([...primaryCandidates, ...secondaryCandidates, ...expansionCandidates], activeComments, preferredSeed);
    }

    function buildSyntheticTuningMatrix(config, { surfaceWidth = 1280, surfaceHeight = 360, captionReserve = 2 } = {}) {
        if (!config || !Number.isFinite(surfaceWidth) || !Number.isFinite(surfaceHeight) || surfaceWidth <= 0 || surfaceHeight <= 0) return null;
        const safeLanes = Math.max(0, Math.floor(surfaceHeight / (config.lineHeight + config.laneGap)) - captionReserve);
        const scenarios = [
            ['low', 'NORMAL', 'UPPER', 'CONSERVATIVE', 8],
            ['medium', 'COMPACT', 'UPPER_TO_MID', 'LIMITED_CATCH_UP', 18],
            ['high', 'DENSE', 'BROAD', 'BOUNDED_OVERLAP', 36],
            ['burst', 'MAX_READABLE', 'FULL_SAFE', 'MAXIMUM_READABLE_RESCUE', 60]
        ].map(([name, density, band, allowanceName, arrivals]) => {
            const lanes = Math.min(safeLanes, Math.max(1, Math.ceil(safeLanes * config.laneBandFractions[band])));
            const allowance = config.collisionAllowances[allowanceName];
            const stride = config.interleavedAnchorStride?.[density] || 0;
            const interleavedLaneUsage = stride > 0 ? Math.floor(Math.max(0, lanes - 1) / stride) : 0;
            const anchors = lanes + interleavedLaneUsage;
            const rescueCapacity = Math.floor(anchors * 2 * (1 + allowance.maxCatchUpRatio * 0.5 + allowance.maxOverlapDepthRatio));
            const launchCount = Math.min(arrivals, rescueCapacity);
            const rejected = Math.max(0, arrivals - launchCount);
            const noSafeLaneCount = Math.max(0, rejected - Math.ceil(anchors / 2));
            const collisionBlockedCount = rejected - noSafeLaneCount;
            const fillBehindSuccessCount = Math.min(launchCount, Math.floor(launchCount * Math.min(0.8, allowance.maxCatchUpRatio + 0.1)));
            return Object.freeze({ name, arrivals, launchCount, staleDropCount: noSafeLaneCount,
                collisionBlockedCount, noSafeLaneCount, laneUsageSpread: lanes / Math.max(1, safeLanes), interleavedLaneUsage,
                fillBehindSuccessCount, verticalExpansionCount: launchCount - fillBehindSuccessCount,
                averageTrailingGapUtilization: launchCount ? fillBehindSuccessCount / launchCount : 0 });
        });
        const widths = Object.freeze({ short: 160, medium: 360, long: 720, veryLong: 1100 });
        const occupancy = Object.fromEntries(Object.entries(widths).map(([name, width]) => {
            const base = Math.min(config.maximumSpeed, Math.max(config.minimumSpeed, (surfaceWidth + width) / 10));
            const velocity = applyLengthAwareVelocity(base, width, surfaceWidth, config.lengthVelocity, config.maximumSpeed);
            return [name, Object.freeze({ velocity, relativeOccupancy: (surfaceWidth + width) / velocity })];
        }));
        const specialWidths = [320, 1200, 2100];
        const maximumWidth = Math.min(surfaceWidth * config.specialMaximumWidthFraction, config.specialMaximumWidthPx);
        const minimumScale = config.specialMinimumBodyFontSize / config.fontSize;
        const unrepresentableSpecialCount = specialWidths.filter((width) => width * minimumScale > maximumWidth).length;
        const high = scenarios.find(({ name }) => name === 'high');
        const longOccupancy = occupancy.long.relativeOccupancy;
        const baselineOccupancy = 10;
        const longNormalLaunchRate = Math.min(1, high.launchCount / high.arrivals * baselineOccupancy / longOccupancy);
        const longSpecialLaunchRate = Math.max(0, longNormalLaunchRate * (1 - unrepresentableSpecialCount / specialWidths.length));
        return Object.freeze({ scenarios: Object.freeze(scenarios), occupancy: Object.freeze(occupancy),
            unrepresentableSpecialCount, longNormalLaunchRate, longSpecialLaunchRate,
            longDropCauses: Object.freeze({ UNREPRESENTABLE: unrepresentableSpecialCount, STALE: high.staleDropCount,
                COLLISION_BLOCKED: high.collisionBlockedCount, NO_SAFE_LANE: high.noSafeLaneCount, OTHER: 0 }) });
    }

    const api = Object.freeze({ BASELINE, CURRENT, SUPER_CHAT_MAXIMUM_WIDTH_PX, superChatMaximumSpeed, SMALL_SURFACE_METRICS, nextSurfaceSize, LONG_CARD_ROOM, LONG_CARD_OWN_ROOM, PASS_KEPT_ROWS_MS, STREAM_ROOM, PAID_TURN_ROOM, clearIn, soonestRoom, applyLengthAwareVelocity, rankLanePlacements, rankDensityRescuePlacements, buildSyntheticTuningMatrix });
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    global.LiveFlowPhase5Tuning = api;
})(typeof window !== 'undefined' ? window : globalThis);
