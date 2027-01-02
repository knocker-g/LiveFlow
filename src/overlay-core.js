(function (global) {
    const { transferImageCandidate, transferAuthorPhoto, getImageCandidate } = require('./image-candidate.js');
    const MAX_VISIBLE_MESSAGES = 20;
    const DANMAKU_FONT_SIZE_PX = 24;
    const DANMAKU_LINE_HEIGHT_PX = 32;
    const DANMAKU_LANE_GAP_PX = 4;
    const DANMAKU_HORIZONTAL_GAP_PX = 24;
    const DANMAKU_SPEED_PX_PER_SECOND = 120;
    const DANMAKU_MAX_ACTIVE_COMMENTS = 40;
    const DANMAKU_MAX_LANES = 32;
    const DANMAKU_ACTIVE_CEILING = 96;
    const DANMAKU_ACTIVE_PER_LANE = 3;
    const DANMAKU_LIVE_MAX_WAIT_MS = 10000;
    const DANMAKU_PACE = Object.freeze({ hold: 8500, target: 9000, share: 1.2, late: 1.1, mean: 4600, perWaiting: 120, step: 2500, first: 3500, silence: 15000, same: 500, near: 2000 });
    const DANMAKU_MAX_MESSAGE_LENGTH = 300;
    // For a comment that is too long with the names of its member emoji.
    const DANMAKU_MAX_EMOJI_PLACES = 100;
    const DANMAKU_MAX_RECOUNTED_TEXT = 9600;
    const MIN_PLAYABLE_READY_STATE = 2;
    const DANMAKU_TARGET_DURATION_MS = 8000;
    const DANMAKU_MIN_SPEED_PX_PER_SECOND = 120;
    const DANMAKU_MAX_SPEED_PX_PER_SECOND = 240;
    const DANMAKU_MAX_BATCH_SPREAD_MS = 800;
    const DANMAKU_BATCH_STAGGER_MS = 50;
    const DANMAKU_MAX_PENDING_COMMENTS = 40;
    const DANMAKU_MAX_RENDER_QUEUE = 150;
    const DANMAKU_ENTRY_CLEAR_FRACTION = 0.25;
    const DANMAKU_MIN_LAUNCH_CADENCE_MS = 80;
    const DANMAKU_DEFAULT_LAUNCH_CADENCE_MS = 120;
    const DANMAKU_MIN_TIMESTAMP_GAP_MS = 100;
    const DANMAKU_MAX_TIMESTAMP_GAP_MS = 450;
    const DANMAKU_MIN_TARGET_DURATION_MS = 6400;

    let segmenter = null;
    function graphemesOf(value) {
        if (typeof Intl?.Segmenter !== 'function') return null;
        segmenter ??= new Intl.Segmenter('und', { granularity: 'grapheme' });
        return segmenter.segment(value);
    }
    function segmentGraphemes(value) {
        if (typeof value !== 'string' || value.length === 0) return Object.freeze([]);
        const graphemes = graphemesOf(value);
        if (graphemes) return Object.freeze(Array.from(graphemes, ({ segment }) => segment));
        // Chrome supports Intl.Segmenter; this fallback keeps code points intact without UTF-16 splitting.
        return Object.freeze(Array.from(value));
    }

    function createRenderedTextMetrics(text, renderedWidth) {
        if (typeof text !== 'string' || !Number.isFinite(renderedWidth) || renderedWidth <= 0) return null;
        return Object.freeze({ text, graphemeCount: segmentGraphemes(text).length, renderedWidth });
    }

    function mergeMessagesById(currentMessages, incomingMessages, maxMessages = 500) {
        const messages = Array.isArray(currentMessages) ? currentMessages.slice() : [];
        const ids = new Set(messages.map((message) => message?.id).filter(Boolean));

        (Array.isArray(incomingMessages) ? incomingMessages : []).forEach((message) => {
            if (!message || (message.id && ids.has(message.id))) return;
            if (message.id) ids.add(message.id);
            messages.push(message);
        });

        return messages.slice(-maxMessages);
    }

    function getVisibleMessages(messages, limit = MAX_VISIBLE_MESSAGES) {
        if (!Array.isArray(messages) || limit <= 0) return [];
        return messages.filter((message) => message && typeof message.message === 'string' && message.message.trim()).slice(-limit);
    }

    function formatMessageText(message) {
        if (!message || typeof message.message !== 'string' || !message.message.trim()) return '';
        const author = typeof message.authorName === 'string' ? message.authorName.trim() : '';
        return author ? `${author}: ${message.message}` : message.message;
    }

    // The number of letters, or `limit` + 1 as soon as there are more.
    function countGraphemes(value, limit) {
        let count = 0;
        if (value) for (const _grapheme of graphemesOf(value) ?? value) if (++count > limit) break;
        return count;
    }
    // A member emoji that the reader of the chat marked: from a known address, so its picture may be asked for.
    const isMemberEmoji = run => run?.type === 'image' && run.isCustomEmoji === true && getImageCandidate(run, 'CUSTOM_EMOJI') !== null;
    // Whether a text that is too long is short enough when each member emoji counts as one letter and not by the length of its name.
    function fitsWithEmojiPlaces(message) {
        if (message.messageType === 'superSticker' || !Array.isArray(message.messageRuns)) return false;
        let places = 0, letters = 0, length = 0, part = '';
        const count = () => { letters += countGraphemes(part, DANMAKU_MAX_MESSAGE_LENGTH); part = ''; return places + letters <= DANMAKU_MAX_MESSAGE_LENGTH; };
        for (const run of message.messageRuns) {
            if (isMemberEmoji(run)) { if (++places > DANMAKU_MAX_EMOJI_PLACES || !count()) return false; continue; }
            const text = run?.type === 'text' ? run.text : run?.type === 'image' ? run.alt : '';
            if (typeof text !== 'string') continue;
            if ((length += text.length) > DANMAKU_MAX_RECOUNTED_TEXT) return false;
            part += text;
        }
        return places > 0 && count();
    }

    function normalizeDanmakuMessage(message) {
        if (!message || !['text', 'superChat', 'superSticker'].includes(message.messageType) || typeof message.message !== 'string') return null;
        const text = message.message;
        const emojiPlaces = countGraphemes(text, DANMAKU_MAX_MESSAGE_LENGTH) > DANMAKU_MAX_MESSAGE_LENGTH;
        if (emojiPlaces && !fitsWithEmojiPlaces(message)) return null;
        const visibleText = text.trim();
        const purchaseAmountText = typeof message.purchaseAmountText === 'string' ? message.purchaseAmountText.trim() : '';
        const sticker = message.messageType === 'superSticker' && message.sticker
            ? { url: normalizeImageUrl(message.sticker.url), alt: typeof message.sticker.alt === 'string' ? message.sticker.alt : '' }
            : null;
        const role = ['guest', 'member', 'moderator', 'owner'].includes(message.authorRole) ? message.authorRole : 'guest';
        const messageRuns = Array.isArray(message.messageRuns)
            ? message.messageRuns.flatMap((run) => {
                if (run?.type === 'text' && typeof run.text === 'string' && run.text) return [{ type: 'text', text: run.text }];
                if (run?.type !== 'image') return [];
                const url = normalizeImageUrl(run.url);
                return url ? [transferImageCandidate(run, { type: 'image', url, alt: typeof run.alt === 'string' ? run.alt : '', isCustomEmoji: run.isCustomEmoji === true }, 'CUSTOM_EMOJI')] : [];
            })
            : visibleText ? [{ type: 'text', text }] : [];
        if (!visibleText && messageRuns.length === 0 && !purchaseAmountText && !sticker?.url) return null;
        const normalized = {
            id: typeof message.id === 'string' ? message.id : '',
            text,
            authorName: typeof message.authorName === 'string' ? message.authorName.trim() : '',
            authorPhoto: normalizeImageUrl(message.authorPhoto),
            authorRole: role,
            timestampUsec: typeof message.timestampUsec === 'string' ? message.timestampUsec : '',
            laneSpan: getDanmakuLaneSpan(message),
            messageRuns
        };
        // Each member emoji of this comment has a place of the size of a letter, with or without its picture. Its name is never drawn.
        if (emojiPlaces) normalized.emojiPlaces = true;
        if (message.messageType !== 'text') {
            normalized.messageType = message.messageType;
            normalized.purchaseAmountText = purchaseAmountText;
            normalized.colors = normalizeMessageColors(message.colors);
            normalized.sticker = sticker?.url ? sticker : null;
        }
        return transferAuthorPhoto(message, normalized);
    }

    function getDanmakuLaneSpan(message) {
        return 1;
    }

    function normalizeImageUrl(value) {
        if (typeof value !== 'string' || !value) return '';
        try {
            const url = new URL(value);
            return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
        } catch {
            return '';
        }
    }

    function isMessageVisibleForSettings(message, settings = {}) {
        if (!message) return false;
        return ['text', 'superChat', 'superSticker'].includes(message.messageType);
    }

    function shouldRenderAvatar(message, settings = {}) {
        return settings.showAvatars !== false && Boolean(normalizeImageUrl(message?.authorPhoto));
    }

    function getRenderableMessageRuns(message, settings = {}) {
        const runs = Array.isArray(message?.messageRuns) ? message.messageRuns : [];
        return runs.flatMap((run) => {
            if (run?.type === 'text' && typeof run.text === 'string' && run.text) return [{ type: 'text', text: run.text }];
            if (run?.type !== 'image') return [];
            const url = normalizeImageUrl(run.url);
            if (!url) return [];
            const alt = typeof run.alt === 'string' ? run.alt : '';
            return settings.emojiImages === false && message.emojiPlaces !== true
                ? alt ? [{ type: 'text', text: alt }] : []
                : [transferImageCandidate(run, { type: 'image', url, alt, isCustomEmoji: run.isCustomEmoji === true }, 'CUSTOM_EMOJI')];
        });
    }

    function normalizeYouTubeColor(value) {
        if (typeof value !== 'number' || !Number.isInteger(value) || value < -2147483648 || value > 4294967295) return '';
        const color = value >>> 0;
        const alphaByte = (color >>> 24) & 255;
        if (alphaByte === 0) return '';
        const alpha = alphaByte / 255;
        const red = (color >>> 16) & 255;
        const green = (color >>> 8) & 255;
        const blue = color & 255;
        return `rgba(${red}, ${green}, ${blue}, ${Number(alpha.toFixed(3))})`;
    }

    function normalizeMessageColors(colors) {
        if (!colors || typeof colors !== 'object' || Array.isArray(colors)) return {};
        const normalized = {};
        for (const [key, value] of Object.entries(colors)) {
            const color = normalizeYouTubeColor(value);
            if (color) normalized[key] = color;
        }
        return normalized;
    }

    // The outline of a comment: its own letters in the dark colour, moved to eight sides. A browser that darkens a page by itself makes a dark
    // stroke white; it leaves a shadow as it is.
    const OUTLINE_SIDES = Object.freeze([[1, 0], [-1, 0], [0, 1], [0, -1], [.71, .71], [-.71, .71], [.71, -.71], [-.71, -.71]]);
    function createOutlineShadow(width, color) {
        return OUTLINE_SIDES.map(([x, y]) => `${(x * width / 2).toFixed(2)}px ${(y * width / 2).toFixed(2)}px 0 ${color}`).join(',');
    }

    function withCssColorAlpha(value, alpha = 0.8) {
        if (typeof value !== 'string' || !Number.isFinite(alpha) || alpha < 0 || alpha > 1) return '';
        const match = value.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i);
        if (!match) return '';
        const channels = match.slice(1, 4).map(Number);
        if (channels.some((channel) => channel < 0 || channel > 255)) return '';
        return `rgba(${channels.join(', ')}, ${alpha})`;
    }

    function calculateLaneCount(overlayHeight, lineHeight = DANMAKU_LINE_HEIGHT_PX, laneGap = DANMAKU_LANE_GAP_PX, maxLanes = DANMAKU_MAX_LANES) {
        if (![overlayHeight, lineHeight, laneGap, maxLanes].every((value) => typeof value === 'number' && Number.isFinite(value))) return 0;
        if (overlayHeight <= 0 || lineHeight <= 0 || laneGap < 0 || maxLanes <= 0) return 0;
        return Math.max(0, Math.min(Math.floor(overlayHeight / (lineHeight + laneGap)), Math.floor(maxLanes)));
    }

    // The lanes in which a comment can really move: whole lanes outside every excluded row, fewer when the text is taller.
    function countUsableLanes({ top, laneCount, lanePitch, rowHeight = lanePitch, exclusions = [] } = {}) {
        if (![top, laneCount, lanePitch, rowHeight].every(Number.isFinite) || laneCount <= 0 || lanePitch <= 0 || rowHeight <= 0 ||
            !Array.isArray(exclusions)) return 0;
        let free = 0;
        for (let lane = 0; lane < Math.min(Math.floor(laneCount), DANMAKU_MAX_LANES); lane += 1) {
            const y = top + lane * lanePitch;
            if (!exclusions.some(region => region.y < y + lanePitch && y < region.y + region.height)) free += 1;
        }
        return Math.floor(free * lanePitch / Math.max(lanePitch, rowHeight));
    }

    function calculateActiveLimit(usableLanes) {
        const lanes = Number.isFinite(usableLanes) ? Math.min(DANMAKU_MAX_LANES, Math.max(0, Math.floor(usableLanes))) : 0;
        return Math.max(DANMAKU_MAX_ACTIVE_COMMENTS, Math.min(DANMAKU_ACTIVE_CEILING, DANMAKU_ACTIVE_PER_LANE * lanes));
    }

    // Release times for the comments of one answer. An answer never delays an earlier comment, and nothing about the future is used.
    // The comments reach over the longest of the recent intervals, not only over the mean, so that a late answer leaves no hole on the screen;
    // with the wait they need for that bounded on average. Only comments whose time has come are a backlog: the held ones wait on purpose.
    function createArrivalPacer() {
        const seen = [], P = DANMAKU_PACE;
        let planned = [];
        return Object.freeze({
            plan({ now, count, waiting = 0, heldUntil = now } = {}) {
                if (!Number.isFinite(now)) return [];
                const last = seen[seen.length - 1];
                if (last !== undefined && (now < last || now - last > P.silence)) seen.length = 0;
                if (!seen.length || now - last >= P.same) { seen.push(now); if (seen.length > 4) seen.shift(); }
                if (!Number.isInteger(count) || count <= 0) return [];
                if (waiting + count > DANMAKU_MAX_RENDER_QUEUE) return Array(count).fill(now);
                const interval = seen.length > 1 ? (seen[seen.length - 1] - seen[0]) / (seen.length - 1) : P.first;
                const longest = seen.reduce((most, at, index) => index ? Math.max(most, at - seen[index - 1]) : most, 0);
                planned = planned.filter(at => at > now);
                const late = Math.max(0, waiting - planned.length);
                const span = Math.min(Math.max(P.share * interval, P.late * longest), P.mean + interval / 2, P.hold, Math.max(0, P.target - late * P.perWaiting));
                const held = Math.min(span, Math.max(0, heldUntil - now)), step = Math.min(P.step, (span - held) / count);
                // The first one never starts together with the last one still held.
                const start = held > 0 ? held + step : 0, times = Array.from({ length: count }, (_, index) => now + Math.floor(start + index * step));
                planned.push(...times);
                return times;
            }
        });
    }

    function selectAvailableLane(laneAvailableAt, laneCount, nowMs) {
        if (!Array.isArray(laneAvailableAt) || !Number.isFinite(nowMs) || laneCount <= 0) return -1;
        const limit = Math.min(Math.floor(laneCount), laneAvailableAt.length);
        for (let index = 0; index < limit; index += 1) {
            const availableAt = laneAvailableAt[index];
            if (!Number.isFinite(availableAt) || availableAt <= nowMs) return index;
        }
        return -1;
    }

    function calculateDanmakuMotion({ overlayWidth, commentWidth, speed = DANMAKU_SPEED_PX_PER_SECOND, horizontalGap = DANMAKU_HORIZONTAL_GAP_PX, startTimeMs } = {}) {
        if (![overlayWidth, commentWidth, speed, horizontalGap, startTimeMs].every((value) => typeof value === 'number' && Number.isFinite(value))) return null;
        if (overlayWidth <= 0 || commentWidth <= 0 || speed <= 0 || horizontalGap < 0 || startTimeMs < 0) return null;
        const pixelsPerMs = speed / 1000;
        return {
            durationMs: Math.ceil((overlayWidth + commentWidth) / pixelsPerMs),
            laneAvailableAtMs: startTimeMs + Math.ceil((commentWidth + horizontalGap) / pixelsPerMs),
            startX: overlayWidth,
            endX: -commentWidth
        };
    }

    function calculateDanmakuSpeed({ overlayWidth, commentWidth, targetDurationMs = DANMAKU_TARGET_DURATION_MS, minSpeed = DANMAKU_MIN_SPEED_PX_PER_SECOND, maxSpeed = DANMAKU_MAX_SPEED_PX_PER_SECOND } = {}) {
        const values = [overlayWidth, commentWidth, targetDurationMs, minSpeed, maxSpeed];
        if (!values.every((value) => typeof value === 'number' && Number.isFinite(value))) return null;
        if (overlayWidth <= 0 || commentWidth <= 0 || targetDurationMs <= 0 || minSpeed <= 0 || maxSpeed < minSpeed) return null;
        const targetSpeed = (overlayWidth + commentWidth) / (targetDurationMs / 1000);
        return Math.min(Math.max(targetSpeed, minSpeed), maxSpeed);
    }

    function calculateCompensatedDanmakuDuration(overlayWidth, commentWidth, baseDurationMs = DANMAKU_TARGET_DURATION_MS, minimumDurationMs = DANMAKU_MIN_TARGET_DURATION_MS) {
        if (![overlayWidth, commentWidth, baseDurationMs, minimumDurationMs].every(Number.isFinite) ||
            overlayWidth <= 0 || commentWidth <= 0 || baseDurationMs <= 0 || minimumDurationMs <= 0 || minimumDurationMs > baseDurationMs) return null;
        const widthRatio = commentWidth / overlayWidth;
        const compensation = Math.min(1, Math.max(0, (widthRatio - 0.25) / 1.25));
        return Math.round(baseDurationMs - (baseDurationMs - minimumDurationMs) * compensation);
    }

    function calculateReplayPlaybackRateFactor(playbackRate) {
        return typeof playbackRate === 'number' && Number.isFinite(playbackRate) && playbackRate > 0
            ? 1 / playbackRate : null;
    }

    function isLaneCollisionSafe(previous, next, nowMs, horizontalGap = DANMAKU_HORIZONTAL_GAP_PX) {
        if (!previous) return true;
        const values = [
            previous.startTimeMs, previous.startX, previous.commentWidth, previous.speed, previous.endTimeMs,
            next?.startX, next?.speed, nowMs, horizontalGap
        ];
        if (!values.every((value) => typeof value === 'number' && Number.isFinite(value))) return false;
        if (previous.commentWidth <= 0 || previous.speed <= 0 || next.speed <= 0 || horizontalGap < 0) return false;
        if (nowMs >= previous.endTimeMs) return true;

        const elapsedSeconds = Math.max(0, nowMs - previous.startTimeMs) / 1000;
        const previousRight = previous.startX - previous.speed * elapsedSeconds + previous.commentWidth;
        const initialDistance = next.startX - previousRight;
        if (initialDistance < horizontalGap) return false;
        if (next.speed <= previous.speed) return true;

        const previousRemainingSeconds = Math.max(0, previousRight / previous.speed);
        return initialDistance - (next.speed - previous.speed) * previousRemainingSeconds >= horizontalGap;
    }

    function selectCollisionSafeLane(laneStates, laneCount, next, nowMs, horizontalGap = DANMAKU_HORIZONTAL_GAP_PX) {
        if (!Array.isArray(laneStates) || !Number.isInteger(laneCount) || laneCount <= 0) return -1;
        const limit = Math.min(laneCount, laneStates.length);
        for (let index = 0; index < limit; index += 1) {
            if (isLaneCollisionSafe(laneStates[index], next, nowMs, horizontalGap)) return index;
        }
        return -1;
    }

    function parseTimestampUsec(value) {
        if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
        try { return BigInt(value); } catch (error) { return null; }
    }

    function planDanmakuBatch(messages, maxItems = DANMAKU_MAX_PENDING_COMMENTS, maxSpreadMs = DANMAKU_MAX_BATCH_SPREAD_MS, staggerMs = DANMAKU_BATCH_STAGGER_MS) {
        if (!Array.isArray(messages) || !Number.isInteger(maxItems) || maxItems <= 0 || !Number.isFinite(maxSpreadMs) || maxSpreadMs < 0 || !Number.isFinite(staggerMs) || staggerMs < 0) return [];
        const selected = messages.slice(-maxItems);
        const timestamps = selected.map((message) => parseTimestampUsec(message?.timestampUsec));
        const valid = timestamps.filter((value) => value !== null);
        const oldest = valid.length > 0 ? valid.reduce((minimum, value) => value < minimum ? value : minimum) : null;
        let previousRawDelay = 0;
        let previousTimestamp = null;
        const rawPlan = selected.map((message, index) => {
            const timestamp = timestamps[index];
            let rawDelay = 0;
            if (index > 0) {
                const parsedTimestampDelay = timestamp !== null && oldest !== null
                    ? Number(timestamp - oldest) / 1000
                    : null;
                const timestampDelay = Number.isFinite(parsedTimestampDelay) ? parsedTimestampDelay : null;
                rawDelay = timestampDelay !== null && previousTimestamp !== null && timestamp > previousTimestamp
                    ? Math.max(timestampDelay, previousRawDelay)
                    : previousRawDelay + staggerMs;
            }
            previousRawDelay = Math.max(0, rawDelay);
            previousTimestamp = timestamp;
            return { message, rawDelayMs: previousRawDelay };
        });
        const actualSpreadMs = rawPlan.at(-1)?.rawDelayMs || 0;
        const scale = actualSpreadMs > maxSpreadMs && actualSpreadMs > 0 ? maxSpreadMs / actualSpreadMs : 1;
        return rawPlan.map(({ message, rawDelayMs }) => ({
            message,
            delayMs: Math.min(maxSpreadMs, Math.max(0, Math.floor(rawDelayMs * scale)))
        }));
    }

    function isRendererTargetCurrent({ scheduledGeneration, currentGeneration, scheduledVideo, currentVideo, currentPlayerOwnsVideo } = {}) {
        return Number.isInteger(scheduledGeneration) &&
            scheduledGeneration === currentGeneration &&
            Boolean(scheduledVideo) &&
            scheduledVideo === currentVideo &&
            currentPlayerOwnsVideo === true;
    }

    function isEffectiveDisplayActive({ userEnabled } = {}) {
        return userEnabled === true;
    }

    function calculateLaneSafeAtMs(previous, next, overlayWidth, nowMs, horizontalGap = DANMAKU_HORIZONTAL_GAP_PX, clearFraction = DANMAKU_ENTRY_CLEAR_FRACTION) {
        if (!previous) return nowMs;
        const values = [
            previous.startTimeMs, previous.startX, previous.commentWidth, previous.speed, previous.endTimeMs,
            next?.startX, next?.speed, overlayWidth, nowMs, horizontalGap, clearFraction
        ];
        if (!values.every((value) => typeof value === 'number' && Number.isFinite(value))) return null;
        if (previous.commentWidth <= 0 || previous.speed <= 0 || next.speed <= 0 || overlayWidth <= 0 || horizontalGap < 0 || clearFraction <= 0 || clearFraction >= 1) return null;
        if (nowMs >= previous.endTimeMs) return nowMs;

        const quarterClearRight = overlayWidth * (1 - clearFraction);
        const entryGapRight = next.startX - horizontalGap;
        const futureCollisionRight = next.speed > previous.speed
            ? (next.startX - horizontalGap) * previous.speed / next.speed
            : Infinity;
        const requiredPreviousRight = Math.min(quarterClearRight, entryGapRight, futureCollisionRight);
        const travelPx = Math.max(0, previous.startX + previous.commentWidth - requiredPreviousRight);
        const safeAtMs = previous.startTimeMs + Math.ceil(travelPx / previous.speed * 1000);
        return Math.min(previous.endTimeMs, Math.max(nowMs, safeAtMs));
    }

    function findNextLaneSpanAvailability(laneStates, laneCount, next, overlayWidth, nowMs, laneSpan = 1, horizontalGap = DANMAKU_HORIZONTAL_GAP_PX) {
        if (!Array.isArray(laneStates) || !Number.isInteger(laneCount) || laneCount <= 0 ||
            !Number.isInteger(laneSpan) || laneSpan <= 0 || laneSpan > laneCount) return { lane: -1, nextSafeAtMs: null };
        let nextSafeAtMs = null;
        const limit = Math.min(laneCount, laneStates.length) - laneSpan + 1;
        for (let startLane = 0; startLane < limit; startLane += 1) {
            let candidateSafeAtMs = nowMs;
            let valid = true;
            for (let offset = 0; offset < laneSpan; offset += 1) {
                const lane = laneStates[startLane + offset];
                const safeAtMs = calculateLaneSafeAtMs(lane, next, overlayWidth, nowMs, horizontalGap);
                if (safeAtMs === null) { valid = false; break; }
                candidateSafeAtMs = Math.max(candidateSafeAtMs, safeAtMs);
            }
            if (!valid) continue;
            const collisionSafe = candidateSafeAtMs <= nowMs && Array.from({ length: laneSpan }, (_, offset) =>
                isLaneCollisionSafe(laneStates[startLane + offset], next, nowMs, horizontalGap)).every(Boolean);
            if (collisionSafe) return { lane: startLane, nextSafeAtMs: nowMs };
            if (nextSafeAtMs === null || candidateSafeAtMs < nextSafeAtMs) nextSafeAtMs = candidateSafeAtMs;
        }
        return { lane: -1, nextSafeAtMs };
    }

    function findNextLaneAvailability(laneStates, laneCount, next, overlayWidth, nowMs, horizontalGap = DANMAKU_HORIZONTAL_GAP_PX) {
        return findNextLaneSpanAvailability(laneStates, laneCount, next, overlayWidth, nowMs, 1, horizontalGap);
    }

    function reserveLaneSpan(laneStates, startLane, laneSpan, reservation) {
        if (!Array.isArray(laneStates) || !Number.isInteger(startLane) || !Number.isInteger(laneSpan) || laneSpan <= 0 ||
            startLane < 0 || startLane + laneSpan > laneStates.length || !reservation) return false;
        for (let offset = 0; offset < laneSpan; offset += 1) laneStates[startLane + offset] = reservation;
        return true;
    }

    function releaseLaneReservation(laneStates, token) {
        if (!Array.isArray(laneStates) || !token) return 0;
        let released = 0;
        for (let index = 0; index < laneStates.length; index += 1) {
            if (laneStates[index]?.token !== token) continue;
            laneStates[index] = null;
            released += 1;
        }
        return released;
    }

    function getDisplayStateTransition(currentState = {}, nextState = {}) {
        const resolved = {
            userEnabled: typeof nextState.userEnabled === 'boolean' ? nextState.userEnabled : currentState.userEnabled === true,
            nativeChatVisible: typeof nextState.nativeChatVisible === 'boolean' ? nextState.nativeChatVisible : currentState.nativeChatVisible !== false
        };
        const wasActive = isEffectiveDisplayActive(currentState);
        const effectiveActive = isEffectiveDisplayActive(resolved);
        return { ...resolved, effectiveActive, cleanupRequired: wasActive && !effectiveActive };
    }

    function reduceDisplayState(currentState = {}, action = {}, settings = {}) {
        const state = {
            userEnabled: currentState.userEnabled === true,
            nativeChatVisible: currentState.nativeChatVisible === true,
            nativeChatKnown: currentState.nativeChatKnown === true
        };
        const result = {
            ...state,
            effectiveActive: isEffectiveDisplayActive(state),
            changed: false,
            cleanupRequired: false,
            requestNativeChatOpen: false
        };

        if (action.type === 'native-chat-visibility' && typeof action.value === 'boolean') {
            const closedTransition = state.nativeChatKnown && state.nativeChatVisible && !action.value;
            result.nativeChatVisible = action.value;
            result.nativeChatKnown = true;
            if (closedTransition && settings.autoEnableLiveFlowWhenNativeChatClosed === true && !state.userEnabled) {
                result.userEnabled = true;
            }
        } else if (action.type === 'set-user-enabled' && typeof action.value === 'boolean') {
            result.userEnabled = action.value;
            result.requestNativeChatOpen = state.userEnabled && !action.value &&
                state.nativeChatKnown && !state.nativeChatVisible &&
                settings.autoOpenNativeChatWhenLiveFlowDisabled === true;
        } else if (action.type === 'reset-native-chat') {
            result.nativeChatVisible = true;
            result.nativeChatKnown = false;
        } else {
            return result;
        }

        result.effectiveActive = isEffectiveDisplayActive(result);
        result.changed = result.userEnabled !== state.userEnabled ||
            result.nativeChatVisible !== state.nativeChatVisible ||
            result.nativeChatKnown !== state.nativeChatKnown;
        result.cleanupRequired = isEffectiveDisplayActive(state) && !result.effectiveActive;
        return result;
    }

    function getLocalizedMessage(i18n, key, fallback = '') {
        const safeFallback = typeof fallback === 'string' ? fallback : '';
        if (!i18n || typeof i18n.getMessage !== 'function' || typeof key !== 'string' || !key) return safeFallback;
        try {
            const message = i18n.getMessage(key);
            return typeof message === 'string' && message.trim() ? message : safeFallback;
        } catch {
            return safeFallback;
        }
    }

    function calculateTimestampVisualGap(previousTimestampUsec, timestampUsec, fallbackMs = DANMAKU_DEFAULT_LAUNCH_CADENCE_MS,
        minimumMs = DANMAKU_MIN_TIMESTAMP_GAP_MS, maximumMs = DANMAKU_MAX_TIMESTAMP_GAP_MS) {
        if (![fallbackMs, minimumMs, maximumMs].every(Number.isFinite) || minimumMs <= 0 || maximumMs < minimumMs) return null;
        const previous = parseTimestampUsec(previousTimestampUsec);
        const current = parseTimestampUsec(timestampUsec);
        if (previous === null || current === null || current <= previous) return Math.min(maximumMs, Math.max(minimumMs, fallbackMs));
        const deltaMs = Number(current - previous) / 1000;
        return Number.isFinite(deltaMs) ? Math.min(maximumMs, Math.max(minimumMs, deltaMs)) : Math.min(maximumMs, Math.max(minimumMs, fallbackMs));
    }

    function planContinuousDanmakuLaunch(messages, nowMs, lastLaunchAtMs = 0, maxItems = DANMAKU_MAX_PENDING_COMMENTS,
        cadenceMs = DANMAKU_DEFAULT_LAUNCH_CADENCE_MS, previousTimestampUsec = '') {
        if (!Array.isArray(messages) || !Number.isFinite(nowMs) || nowMs < 0 || !Number.isFinite(lastLaunchAtMs) ||
            !Number.isInteger(maxItems) || maxItems <= 0 || !Number.isFinite(cadenceMs) || cadenceMs < 0) {
            return { plan: [], nextLaunchAtMs: Math.max(0, Number.isFinite(nowMs) ? nowMs : 0) };
        }
        const selected = messages.slice(-maxItems);
        let launchAtMs = lastLaunchAtMs > 0 ? lastLaunchAtMs : nowMs;
        let lastTimestampUsec = previousTimestampUsec;
        const plan = selected.map((message, index) => {
            if (lastLaunchAtMs > 0 || index > 0) {
                launchAtMs = Math.max(nowMs, launchAtMs + calculateTimestampVisualGap(lastTimestampUsec, message?.timestampUsec, cadenceMs));
            }
            const entry = { message, notBeforeMs: launchAtMs };
            if (parseTimestampUsec(message?.timestampUsec) !== null) lastTimestampUsec = message.timestampUsec;
            return entry;
        });
        return { plan, nextLaunchAtMs: launchAtMs, lastTimestampUsec };
    }

    function calculateDanmakuLaunchCadence(queueDepth, maxWindowMs = DANMAKU_MAX_BATCH_SPREAD_MS, baselineMs = DANMAKU_DEFAULT_LAUNCH_CADENCE_MS, minimumMs = DANMAKU_MIN_LAUNCH_CADENCE_MS) {
        if (!Number.isInteger(queueDepth) || queueDepth <= 0 || ![maxWindowMs, baselineMs, minimumMs].every(Number.isFinite) ||
            maxWindowMs < 0 || baselineMs <= 0 || minimumMs <= 0 || minimumMs > baselineMs) return null;
        return Math.max(minimumMs, Math.min(baselineMs, Math.floor(maxWindowMs / Math.max(1, queueDepth - 1))));
    }

    function getManagementBarViewModel({ userEnabled, readState, enabledLabel = 'LiveFlow ON', disabledLabel = 'LiveFlow OFF' } = {}) {
        const enabled = userEnabled === true;
        const normalizedReadState = ['idle', 'active', 'stopped'].includes(readState) ? readState : 'idle';
        return {
            enabled,
            statusShape: enabled ? 'playing' : 'stopped',
            toggleLabel: enabled ? enabledLabel : disabledLabel,
            togglePressed: enabled,
            readState: normalizedReadState
        };
    }

    function selectFirstUsableNativeChatButton(candidates) {
        if (!Array.isArray(candidates)) return null;
        for (const candidate of candidates) {
            if (candidate?.element && hasPositiveNativeChatCandidateGeometry(candidate) &&
                getNativeChatOpenCandidateRejectionReason(candidate) === 'none') return candidate.element;
        }
        const zeroGeometryExceptions = candidates.filter((candidate) =>
            candidate?.element && !hasPositiveNativeChatCandidateGeometry(candidate) &&
            isChatOwnedZeroGeometryReopenCandidate(candidate) &&
            getNativeChatOpenCandidateRejectionReason(candidate) === 'none'
        );
        return zeroGeometryExceptions.length === 1 ? zeroGeometryExceptions[0].element : null;
    }

    function hasPositiveNativeChatCandidateGeometry(candidate = {}) {
        return typeof candidate.width === 'number' && Number.isFinite(candidate.width) && candidate.width > 0 &&
            typeof candidate.height === 'number' && Number.isFinite(candidate.height) && candidate.height > 0;
    }

    function isChatOwnedZeroGeometryReopenCandidate(candidate = {}) {
        return candidate.nativeChatClosed === true &&
            candidate.belongsToCurrentWatchRoot === true &&
            candidate.insideChatContainer === true &&
            candidate.insideLiveChatFrame === true &&
            candidate.descendantOfShowHideButton === true &&
            candidate.actualButton === true &&
            candidate.hiddenAttribute !== true;
    }

    function getNativeChatOpenCandidateRejectionReason(candidate = {}) {
        if (candidate.belongsToCurrentWatchRoot !== true) return 'wrong-watch-ownership';
        if (candidate.associatedWithNativeChat !== true) return 'not-chat-associated';
        if (candidate.hiddenAttribute === true) return 'hidden';
        if (candidate.disabled === true || candidate.ariaDisabled === 'true') return 'disabled';
        if (candidate.display === 'none') return 'display-none';
        if (candidate.visibility === 'hidden' || candidate.visibility === 'collapse') return 'visibility-hidden';
        if (!hasPositiveNativeChatCandidateGeometry(candidate) && !isChatOwnedZeroGeometryReopenCandidate(candidate)) {
            return 'zero-or-invalid-geometry';
        }
        return 'none';
    }

    function isChatStackedBelowPlayer(playerRect, chatRect) {
        if (!playerRect || !chatRect) return false;
        const values = [
            playerRect.left, playerRect.top, playerRect.width, playerRect.height,
            chatRect.left, chatRect.top, chatRect.width, chatRect.height
        ];
        if (!values.every((value) => typeof value === 'number' && Number.isFinite(value))) return false;
        if (playerRect.width <= 0 || playerRect.height <= 0 || chatRect.width <= 0 || chatRect.height <= 0) return false;
        const horizontalOverlap = Math.min(playerRect.left + playerRect.width, chatRect.left + chatRect.width) -
            Math.max(playerRect.left, chatRect.left);
        return horizontalOverlap > 0 && chatRect.top >= playerRect.top + playerRect.height - 1;
    }

    function isNativeChatOpenButtonUsable({ belongsToCurrentWatchRoot, disabled, ariaDisabled, display, visibility, width, height } = {}) {
        return belongsToCurrentWatchRoot === true &&
            disabled !== true &&
            ariaDisabled !== 'true' &&
            display !== 'none' &&
            visibility !== 'hidden' &&
            visibility !== 'collapse' &&
            typeof width === 'number' && Number.isFinite(width) && width > 0 &&
            typeof height === 'number' && Number.isFinite(height) && height > 0;
    }

    function isNativeChatFrameVisible({
        belongsToCurrentWatchRoot,
        hiddenAttribute,
        collapsed,
        display,
        visibility,
        width,
        height
    } = {}) {
        if (belongsToCurrentWatchRoot !== true) return false;
        if (hiddenAttribute === true || collapsed === true) return false;
        if (display === 'none' || visibility === 'hidden' || visibility === 'collapse') return false;
        if (![width, height].every((value) => typeof value === 'number' && Number.isFinite(value))) return true;
        return width > 0 && height > 0;
    }

    function canRenderDanmaku(message, activeCount, maxActive = DANMAKU_MAX_ACTIVE_COMMENTS) {
        if (!Number.isInteger(activeCount) || !Number.isInteger(maxActive) || activeCount < 0 || maxActive <= 0 || activeCount >= maxActive) return false;
        return normalizeDanmakuMessage(message) !== null;
    }

    function isPlaybackEligible(video) {
        return Boolean(video) &&
            video.paused === false &&
            video.ended === false &&
            typeof video.readyState === 'number' &&
            Number.isFinite(video.readyState) &&
            video.readyState >= MIN_PLAYABLE_READY_STATE;
    }

    function isMainContentPlaybackEligible(player, video) {
        return isPlaybackEligible(video) &&
            player?.classList?.contains?.('ad-showing') !== true &&
            player?.classList?.contains?.('ad-interrupting') !== true;
    }

    function computeLivePresentationAccounting(input = {}) {
        const count = (key) => Number.isInteger(input[key]) && input[key] >= 0 ? input[key] : 0;
        const total = count('input');
        const accounted = count('enqueued') + count('visibilityFiltered') + count('enqueueRejected') +
            count('lifecycleSuppressed');
        return Object.freeze({ input: total, accounted, lostUnaccounted: Math.max(0, total - accounted),
            valid: accounted <= total });
    }

    // A rectangle that the browser reports is what is seen on the screen, with every scaling of the boxes around the player in it. Lengths in a
    // style, movements, text sizes and gaps are lengths inside the player. The two are the same only while nothing around the player is scaled.
    // This is the one place where the first becomes the second. Positions stay relative to the corner of the player on the screen.
    // The scale is measured, never assumed: `ruler` is what is seen of a box that is `length` wide and high inside the player. Without it there
    // is no answer, because a wrong one puts the comments at a wrong place.
    function createPlayerSpace(playerRect, ruler, length) {
        if (!playerRect || !ruler || ![playerRect.left, playerRect.top, playerRect.width, playerRect.height, ruler.width, ruler.height].every(Number.isFinite) ||
            !(ruler.width > 0 && ruler.height > 0 && length > 0)) return null;
        const scale = seen => Math.abs(seen - length) < 1 / 16 ? 1 : seen / length;
        const x = scale(ruler.width), y = scale(ruler.height);
        if (x === 1 && y === 1) return Object.freeze({ x, y, toLocal: rect => rect });
        return Object.freeze({ x, y, toLocal(rect) {
            const left = playerRect.left + (rect.left - playerRect.left) / x, top = playerRect.top + (rect.top - playerRect.top) / y;
            const width = rect.width / x, height = rect.height / y;
            return { x: left, y: top, left, top, width, height, right: left + width, bottom: top + height };
        } });
    }

    // What the browser reports is rounded, and dividing by a scale rounds it again. Two rows that touch may then seem to lie on each other by less
    // than a thousandth of a pixel, and the collision rules, which are exact, refuse the row. Where a comment was put is known: when the reported
    // length is that near to it, it is that one. Anything further away stays as it is reported, so that an overlap is still seen as one.
    const ROUNDING = 1 / 16;
    function settleLength(seen, meant) {
        return Math.abs(seen - meant) < ROUNDING ? meant : seen;
    }
    // Rows and half rows: the heights that the lanes have.
    function settleRowHeight(height, pitch) {
        const half = pitch / 2;
        return settleLength(height, Math.max(1, Math.round(height / half)) * half);
    }

    function calculateVideoSurfaceRect(playerRect, videoRect) {
        if (!playerRect || !videoRect) return null;
        const values = [
            playerRect.left, playerRect.top, playerRect.width, playerRect.height,
            videoRect.left, videoRect.top, videoRect.width, videoRect.height
        ];
        if (!values.every((value) => typeof value === 'number' && Number.isFinite(value))) return null;
        if (playerRect.width <= 0 || playerRect.height <= 0 || videoRect.width <= 0 || videoRect.height <= 0) return null;

        const left = Math.max(0, videoRect.left - playerRect.left);
        const top = Math.max(0, videoRect.top - playerRect.top);
        const right = Math.min(playerRect.width, videoRect.left - playerRect.left + videoRect.width);
        const bottom = Math.min(playerRect.height, videoRect.top - playerRect.top + videoRect.height);
        const width = right - left;
        const height = bottom - top;
        if (width <= 0 || height <= 0) return null;
        return { left, top, width, height };
    }

    const api = {
        MAX_VISIBLE_MESSAGES,
        DANMAKU_FONT_SIZE_PX,
        DANMAKU_LINE_HEIGHT_PX,
        DANMAKU_LANE_GAP_PX,
        DANMAKU_HORIZONTAL_GAP_PX,
        DANMAKU_SPEED_PX_PER_SECOND,
        DANMAKU_MAX_ACTIVE_COMMENTS,
        DANMAKU_ACTIVE_CEILING,
        DANMAKU_LIVE_MAX_WAIT_MS,
        DANMAKU_PACE,
        createArrivalPacer,
        countUsableLanes,
        calculateActiveLimit,
        DANMAKU_MAX_LANES,
        DANMAKU_MAX_MESSAGE_LENGTH,
        DANMAKU_MAX_EMOJI_PLACES,
        DANMAKU_MAX_RECOUNTED_TEXT,
        isMemberEmoji,
        MIN_PLAYABLE_READY_STATE,
        DANMAKU_TARGET_DURATION_MS,
        DANMAKU_MIN_SPEED_PX_PER_SECOND,
        DANMAKU_MAX_SPEED_PX_PER_SECOND,
        DANMAKU_MAX_BATCH_SPREAD_MS,
        DANMAKU_BATCH_STAGGER_MS,
        DANMAKU_MAX_PENDING_COMMENTS,
        DANMAKU_MAX_RENDER_QUEUE,
        DANMAKU_ENTRY_CLEAR_FRACTION,
        DANMAKU_MIN_LAUNCH_CADENCE_MS,
        DANMAKU_DEFAULT_LAUNCH_CADENCE_MS,
        DANMAKU_MIN_TIMESTAMP_GAP_MS,
        DANMAKU_MAX_TIMESTAMP_GAP_MS,
        DANMAKU_MIN_TARGET_DURATION_MS,
        mergeMessagesById,
        getVisibleMessages,
        formatMessageText,
        normalizeDanmakuMessage,
        segmentGraphemes,
        createRenderedTextMetrics,
        getDanmakuLaneSpan,
        normalizeImageUrl,
        isMessageVisibleForSettings,
        shouldRenderAvatar,
        getRenderableMessageRuns,
        normalizeYouTubeColor,
        normalizeMessageColors,
        createOutlineShadow,
        withCssColorAlpha,
        calculateLaneCount,
        selectAvailableLane,
        createPlayerSpace,
        settleLength,
        settleRowHeight,
        calculateDanmakuMotion,
        calculateDanmakuSpeed,
        calculateCompensatedDanmakuDuration,
        calculateReplayPlaybackRateFactor,
        isLaneCollisionSafe,
        selectCollisionSafeLane,
        calculateLaneSafeAtMs,
        findNextLaneAvailability,
        findNextLaneSpanAvailability,
        reserveLaneSpan,
        releaseLaneReservation,
        planDanmakuBatch,
        planContinuousDanmakuLaunch,
        calculateDanmakuLaunchCadence,
        calculateTimestampVisualGap,
        isRendererTargetCurrent,
        isEffectiveDisplayActive,
        getDisplayStateTransition,
        reduceDisplayState,
        getLocalizedMessage,
        getManagementBarViewModel,
        isChatStackedBelowPlayer,
        isNativeChatOpenButtonUsable,
        selectFirstUsableNativeChatButton,
        hasPositiveNativeChatCandidateGeometry,
        isChatOwnedZeroGeometryReopenCandidate,
        getNativeChatOpenCandidateRejectionReason,
        isNativeChatFrameVisible,
        canRenderDanmaku,
        isPlaybackEligible,
        isMainContentPlaybackEligible,
        computeLivePresentationAccounting,
        calculateVideoSurfaceRect
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    global.LiveFlowOverlayCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
