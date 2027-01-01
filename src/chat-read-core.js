(function (global) {
    const LIVEFLOW_MIN_READ_DELAY_MS = 1000;
    const LIVEFLOW_MAX_TIMER_DELAY_MS = 2147483647;
    const SUPPORTED_CONTINUATION_TYPES = [
        'nextContinuationData',
        'invalidationContinuationData',
        'timedContinuationData',
        'reloadContinuationData'
    ];
    const MAX_AUTHOR_NAME_LENGTH = 100;
    const MAX_AMOUNT_TEXT_LENGTH = 64;
    const MAX_IMAGE_ALT_LENGTH = 160;
    const { classifyImageUrl } = require('./image-url-gate.js');
    const { markImageCandidate, markAuthorPhoto } = require('./image-candidate.js');
    const { readPinAction, versionOf } = require('./pinned-message.js');

    function normalizeDisplayText(value, maxLength) {
        return typeof value === 'string' ? value.slice(0, maxLength) : '';
    }

    function normalizeAuthorRole(authorBadges) {
        if (!Array.isArray(authorBadges)) return 'guest';
        const roles = new Set();
        for (const entry of authorBadges) {
            const badge = entry?.liveChatAuthorBadgeRenderer;
            if (!badge || typeof badge !== 'object') continue;
            const iconType = badge.icon?.iconType;
            if (iconType === 'OWNER') roles.add('owner');
            else if (iconType === 'MODERATOR') roles.add('moderator');
            // A custom author badge thumbnail is the membership discriminator, not its URL or tooltip.
            else if (badge.icon === undefined && normalizeThumbnailImage(badge.customThumbnail)) roles.add('member');
        }
        // The streamer and a moderator may be members too. Any other conflict stays without a role. This is for what is shown, never for a right.
        if (roles.size === 2) roles.delete('member');
        return roles.size === 1 ? roles.values().next().value : 'guest';
    }

    class ChatMessage {
        constructor({ id, authorName, message, timestampUsec, authorPhoto, authorBadges, badges, messageType, authorRole, messageRuns, authorExternalChannelId, purchaseAmountText, sticker, colors }) {
            this.id = id || '';
            this.authorName = authorName || '';
            this.message = message || '';
            this.timestampUsec = timestampUsec || '';
            this.authorPhoto = authorPhoto || '';
            this.authorBadges = Array.isArray(authorBadges) ? authorBadges : Array.isArray(badges) ? badges : [];
            this.badges = this.authorBadges;
            this.messageType = messageType || 'text';
            this.authorRole = ['guest', 'member', 'moderator', 'owner'].includes(authorRole) ? authorRole : 'guest';
            this.messageRuns = Array.isArray(messageRuns) ? messageRuns : [];
            this.authorExternalChannelId = authorExternalChannelId || '';
            this.purchaseAmountText = purchaseAmountText || '';
            this.sticker = sticker && typeof sticker === 'object' ? sticker : null;
            this.colors = colors && typeof colors === 'object' ? colors : {};
        }

        static fromRenderer(renderer, messageType = 'text') {
            if (!renderer) {
                return new ChatMessage({});
            }

            const authorName = normalizeDisplayText(renderer.authorName?.simpleText ||
                renderer.authorName?.runs?.map((run) => run.text).join('') ||
                '', MAX_AUTHOR_NAME_LENGTH);

            const sourceRuns = Array.isArray(renderer.message?.runs)
                ? renderer.message.runs
                : [];
            const messageRuns = normalizeMessageRuns(sourceRuns);
            const messageText = messageRuns.map((run) => run.type === 'text' ? run.text : run.alt).join('');

            let photoMatched = false;
            const firstThumbnail = normalizeThumbnailImage(renderer.authorPhoto, 'AVATAR', () => { photoMatched = true; });

            const badges = Array.isArray(renderer.authorBadges)
                ? renderer.authorBadges.map((badge) => badge?.liveChatAuthorBadgeRenderer?.tooltip || badge?.tooltip || 'badge')
                : [];

            const message = new ChatMessage({
                id: renderer.id || '',
                authorName,
                message: messageText,
                timestampUsec: renderer.timestampUsec || '',
                authorPhoto: firstThumbnail,
                authorBadges: badges,
                messageType,
                authorRole: normalizeAuthorRole(renderer.authorBadges),
                messageRuns,
                authorExternalChannelId: renderer.authorExternalChannelId || '',
                purchaseAmountText: normalizeDisplayText(renderer.purchaseAmountText?.simpleText, MAX_AMOUNT_TEXT_LENGTH),
                sticker: messageType === 'superSticker' ? normalizeSticker(renderer.sticker) : null,
                colors: normalizeObservedColors(renderer)
            });
            if (photoMatched) markAuthorPhoto(message);
            return message;
        }
    }

    function normalizeReadImageUrl(value) {
        if (typeof value !== 'string' || !value) return '';
        try {
            const url = new URL(value);
            return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
        } catch {
            return '';
        }
    }

    function getAccessibilityLabel(value) {
        const label = value?.accessibilityData?.label;
        return normalizeDisplayText(label, MAX_IMAGE_ALT_LENGTH);
    }

    function normalizeThumbnailImage(value, kind, onMatch) {
        const thumbnails = Array.isArray(value?.thumbnails) ? value.thumbnails : [];
        for (const thumbnail of thumbnails) {
            const original = thumbnail?.url;
            const url = normalizeReadImageUrl(original);
            if (url) {
                // Normalization must not have changed the spelling that the gate accepts.
                if (onMatch && original === url && classifyImageUrl(kind, original).startsWith('MATCH_')) onMatch();
                return url;
            }
        }
        return '';
    }

    function normalizeMessageRuns(runs) {
        if (!Array.isArray(runs)) return [];
        const normalized = [];
        for (const run of runs) {
            if (typeof run?.text === 'string' && run.text) {
                normalized.push({ type: 'text', text: run.text });
                continue;
            }
            if (!run?.emoji || typeof run.emoji !== 'object') continue;
            let matched = false;
            const url = normalizeThumbnailImage(run.emoji.image, 'CUSTOM_EMOJI', () => { matched = true; });
            if (!url) continue;
            const accessibilityAlt = getAccessibilityLabel(run.emoji.image?.accessibility);
            const shortcut = Array.isArray(run.emoji.shortcuts) && typeof run.emoji.shortcuts[0] === 'string'
                ? normalizeDisplayText(run.emoji.shortcuts[0], MAX_IMAGE_ALT_LENGTH)
                : '';
            const image = { type: 'image', url, alt: accessibilityAlt || shortcut, isCustomEmoji: run.emoji.isCustomEmoji === true };
            if (matched && image.isCustomEmoji) markImageCandidate(image, 'CUSTOM_EMOJI');
            normalized.push(image);
        }
        return normalized;
    }

    function normalizeSticker(sticker) {
        if (!sticker || typeof sticker !== 'object') return null;
        const url = normalizeThumbnailImage(sticker);
        if (!url) return null;
        return { url, alt: getAccessibilityLabel(sticker.accessibility) };
    }

    function normalizeObservedColors(renderer) {
        const keys = ['headerBackgroundColor', 'headerTextColor', 'bodyBackgroundColor', 'bodyTextColor', 'authorNameTextColor', 'moneyChipBackgroundColor', 'moneyChipTextColor', 'backgroundColor'];
        const colors = {};
        for (const key of keys) {
            if (typeof renderer?.[key] === 'number' && Number.isInteger(renderer[key])) colors[key] = renderer[key];
        }
        return colors;
    }

    function parseChatAction(action) {
        const item = action?.addChatItemAction?.item;
        if (!item || typeof item !== 'object') return [];
        if (item.liveChatTextMessageRenderer) return [ChatMessage.fromRenderer(item.liveChatTextMessageRenderer, 'text')];
        // Membership milestone bodies share NORMAL text semantics; headers are metadata.
        if (item.liveChatMembershipItemRenderer) return [ChatMessage.fromRenderer(item.liveChatMembershipItemRenderer, 'text')];
        if (item.liveChatPaidMessageRenderer) return [ChatMessage.fromRenderer(item.liveChatPaidMessageRenderer, 'superChat')];
        if (item.liveChatPaidStickerRenderer) return [ChatMessage.fromRenderer(item.liveChatPaidStickerRenderer, 'superSticker')];
        return [];
    }

    // Takes what the same walk over the actions tells about a pinned message. It is no comment: no output, no count and no failure of the parser.
    // The actions come in their order. So a deletion of all that an author wrote holds up to the newest comment before it, and when none
    // came before, up to just before the next one: what the author writes later in the same answer is a new comment.
    function collectPins(list) {
        let newest = 0, open = [];
        return (action, at) => {
            try {
                const added = action?.addChatItemAction?.item, stamp = added ? Number(Object.values(added)[0]?.timestampUsec) || 0 : 0;
                if (stamp > 0) { newest = Math.max(newest, stamp); for (const event of open) event.stamp = stamp - 1; open = []; return; }
                const read = readPinAction(action, renderer => ChatMessage.fromRenderer(renderer, 'text'));
                if (!read) return;
                const event = at === undefined ? read : { ...read, at };
                if (event.type === 'DELETE_AUTHOR') { if (newest) event.stamp = newest; else open.push(event); }
                const other = action.replaceChatItemAction?.replacementItem;
                if (other) { event.version = null; try { event.version = versionOf(parseChatAction({ addChatItemAction: { item: other } })[0]); } catch { /* None that is known. */ } }
                list.push(event);
            } catch { /* What is not understood is left out. */ }
        };
    }

    function extractChatMessages(response, trace, pins = null, at) {
        const liveChat = response?.continuationContents?.liveChatContinuation;
        const source = liveChat?.actions;
        const actions = source || [];
        if (trace?.mode === 'live') {
            if (trace.countOmittedLiveActions && source === undefined && liveChat &&
                !('actions' in liveChat)) {
                // This validated Live response selected the parser's existing
                // zero-visit path. Record absence, not an observed empty array.
                trace.actionInput = 'OMITTED';
                trace.outerActionCount = 0;
            } else if (!Array.isArray(source)) failTrace(trace, 'MISSING_ACTIONS');
            else trace.outerActionCount = observeTraceLength(trace, actions);
        }
        let visited = 0;
        const messages = actions.flatMap((action, index) => {
            if (trace) {
                incrementTrace(trace, 'visitedLeafActions'); visited++;
                if (trace.mode === 'live') incrementTrace(trace, 'visitedOuterActions');
                observeTraceIndex(trace, actions, index);
            }
            const slot = trace?.slots ? beginParserSlot(trace, index) : null;
            const result = parseChatAction(action);
            pins?.(action, at);
            if (trace) {
                incrementTrace(trace, 'completedLeafActions');
                if (result.length) incrementTrace(trace, 'normalizedOutputs', result.length);
                else incrementTrace(trace, 'noMessageActions');
                if (result.length > 1) failTrace(trace, 'OUTPUT_ARITY');
            }
            if (slot) {
                slot.state = result.length ? 'OUTPUT' : 'NO_OUTPUT';
                slot.outputCount = result.length;
            }
            return result;
        });
        if (trace && visited !== observeTraceLength(trace, actions)) failTrace(trace, 'NON_DENSE_ACTIONS');
        return messages;
    }

    function extractChatMessagesFromResponse(response, pins = null) {
        return extractChatMessages(response, null, pins);
    }

    function extractContinuationFromResponse(response) {
        return extractContinuationInfoFromResponse(response)?.continuation || null;
    }

    function extractContinuationInfoFromResponse(response, observe) {
        const continuations = response?.continuationContents?.liveChatContinuation?.continuations || [];
        for (const type of SUPPORTED_CONTINUATION_TYPES) {
            for (const continuation of continuations) {
                const data = continuation?.[type];
                if (data?.continuation) {
                    const timeoutMs = typeof data.timeoutMs === 'number' && Number.isFinite(data.timeoutMs) && data.timeoutMs >= 0
                        ? data.timeoutMs
                        : null;
                    if(observe&&timeoutMs===null)try{
                        const v=data.timeoutMs;
                        observe(v===undefined?'TIME_MISSING':typeof v==='string'?'TIME_STRING':
                          typeof v==='number'&&v<0?'TIME_NEGATIVE':'TIME_OTHER',true);
                    }catch{}
                    return { continuation: data.continuation, timeoutMs, type };
                }
            }
        }

        return null;
    }

    function getContinuationTypes(response) {
        const continuations = response?.continuationContents?.liveChatContinuation?.continuations || [];
        return SUPPORTED_CONTINUATION_TYPES.filter((type) => continuations.some((continuation) => Boolean(continuation?.[type])));
    }

    function extractInitialLiveChatContinuation(initialData) {
        const continuation = initialData
            ?.contents
            ?.twoColumnWatchNextResults
            ?.conversationBar
            ?.liveChatRenderer
            ?.continuations?.[0]
            ?.reloadContinuationData
            ?.continuation;

        return typeof continuation === 'string' && continuation ? continuation : '';
    }

    function classifyInitialChatMode(initialData) {
        const renderer = initialData
            ?.contents
            ?.twoColumnWatchNextResults
            ?.conversationBar
            ?.liveChatRenderer;
        if (!renderer || typeof renderer !== 'object') return 'unknown';
        if (renderer.isReplay === true) return 'replay';
        if (renderer.isReplay === false) return 'live';
        return 'unknown';
    }

    function classifySameTargetChatModeTransition(input = {}) {
        const previousMode = ['live', 'replay'].includes(input.previousMode) ? input.previousMode : 'unknown';
        const nextMode = ['live', 'replay'].includes(input.nextMode) ? input.nextMode : 'unknown';
        const previousTargetIdentity = typeof input.previousTargetIdentity === 'string' ? input.previousTargetIdentity : '';
        const nextTargetIdentity = typeof input.nextTargetIdentity === 'string' ? input.nextTargetIdentity : '';
        if (previousMode === 'live' && nextMode === 'replay' && previousTargetIdentity.length > 0 &&
            previousTargetIdentity === nextTargetIdentity) return 'LIVE_TO_REPLAY';
        return 'NONE';
    }

    function computeReplayAccountingLoss(input = {}) {
        const keys = ['bridged', 'enqueued', 'selected', 'stale', 'pending', 'displayed'];
        if (keys.some((key) => !Number.isInteger(input[key]) || input[key] < 0)) {
            return Object.freeze({ bridge: 0, scheduler: 0, display: 0, total: 0, valid: false });
        }
        const bridge = Math.max(0, input.bridged - input.enqueued);
        const scheduler = Math.max(0, input.enqueued - input.selected - input.stale - input.pending);
        const display = Math.max(0, input.selected - input.displayed);
        return Object.freeze({ bridge, scheduler, display, total: bridge + scheduler + display, valid: true });
    }

    const REPLAY_BLANK_CAUSES = Object.freeze([
        'SOURCE_SPARSE', 'ACQUISITION_GAP', 'BEFORE_START_FILTER', 'STALE_DROP', 'CAPACITY_DROP',
        'PENDING_NOT_PROMOTED', 'SCHEDULER_BLOCKED', 'SCHEDULER_DROP', 'RENDERER_NOT_DISPLAYED',
        'LIFECYCLE_DISCARD', 'UNACCOUNTED_LOSS', 'UNKNOWN'
    ]);

    function nonnegativeInteger(value) {
        return Number.isInteger(value) && value >= 0 ? value : null;
    }

    function conserveReplayBoundary(input, forwarded = 0, explicitRemoval = 0, retained = 0) {
        const values = [input, forwarded, explicitRemoval, retained].map(nonnegativeInteger);
        if (values.some((value) => value === null)) {
            return Object.freeze({ input: 0, forwarded: 0, explicitRemoval: 0, retained: 0, lost: 0, overflow: 0, valid: false });
        }
        const accounted = values[1] + values[2] + values[3];
        return Object.freeze({
            input: values[0], forwarded: values[1], explicitRemoval: values[2], retained: values[3],
            lost: Math.max(0, values[0] - accounted), overflow: Math.max(0, accounted - values[0]),
            valid: accounted === values[0]
        });
    }

    function computeReplayAccountingLedger(input = {}) {
        const count = (key) => nonnegativeInteger(input[key]) ?? 0;
        const parser = conserveReplayBoundary(count('receivedActions'), count('parsed'), count('parseFailed'), count('parserRetained'));
        const classification = conserveReplayBoundary(count('parsed'), count('displayable'),
            count('invalid') + count('unsupported'), count('classificationRetained'));
        const temporal = conserveReplayBoundary(count('displayable'), count('dueClassified') + count('futureClassified'),
            count('beforeStartFiltered') + count('temporalInvalid') + count('exactIdDeduped') + count('temporalDiscarded'), count('temporalRetained'));
        const dueBridge = conserveReplayBoundary(count('dueClassified'), count('dueBridged'),
            count('dueDropped'), count('dueRetained'));
        const future = conserveReplayBoundary(count('futureClassified'), count('futurePromoted'),
            count('capacityDropped'), count('futureQueued'));
        const bridge = conserveReplayBoundary(count('dueBridged'), count('enqueued'),
            count('bridgeDeduped') + count('bridgeFiltered') + count('lifecycleDiscarded') + count('generationDiscarded') +
                count('bridgeAdmissionRejected'),
            count('bridgeRetained'));
        const pending = conserveReplayBoundary(count('enqueued'), count('schedulerEligible'),
            count('pendingExplicitDrop'), count('pendingRetained'));
        const scheduler = conserveReplayBoundary(count('schedulerEligible'), count('selected'),
            count('staleDropped') + count('schedulerExplicitDrop'), count('schedulerRetained'));
        const launch = conserveReplayBoundary(count('selected'), count('launched'),
            count('launchRejected'), count('launchRetained'));
        const renderer = conserveReplayBoundary(count('launched'), count('displayed'),
            count('rendererDropped'), count('rendererRetained'));
        const stages = Object.freeze({ parser, classification, temporal, dueBridge, future, bridge, pending, scheduler, launch, renderer });
        const lostUnaccounted = Object.values(stages).reduce((sum, stage) => sum + stage.lost, 0);
        const overflowUnaccounted = Object.values(stages).reduce((sum, stage) => sum + stage.overflow, 0);
        return Object.freeze({ stages, lostUnaccounted, overflowUnaccounted,
            valid: Object.values(stages).every((stage) => stage.valid) });
    }

    function classifyReplayCount(value) {
        if (!Number.isInteger(value) || value < 0) return 'UNKNOWN';
        if (value === 0) return 'ZERO';
        if (value <= 2) return 'FEW';
        if (value <= 10) return 'SOME';
        return 'MANY';
    }

    function classifyReplayBlankCause(input = {}) {
        const count = (key) => nonnegativeInteger(input[key]) ?? 0;
        if (count('lostUnaccounted') > 0 || input.conservationValid === false) return 'UNACCOUNTED_LOSS';
        if (count('lifecycleDiscarded') + count('generationDiscarded') > 0) return 'LIFECYCLE_DISCARD';
        if (count('currentWindowDisplayed') > 0) return 'UNKNOWN';
        if (count('rendererDropped') + count('launchRejected') > 0 || count('selected') > count('launched')) return 'RENDERER_NOT_DISPLAYED';
        if (count('schedulerExplicitDrop') > 0) return 'SCHEDULER_DROP';
        if (count('staleDropped') > 0) return 'STALE_DROP';
        if (count('schedulerRetained') > 0 || count('schedulerBlocked') > 0) return 'SCHEDULER_BLOCKED';
        if (count('capacityDropped') > 0 && count('currentWindowDue') === 0) return 'CAPACITY_DROP';
        if (count('currentWindowDisplayable') > 0 && count('currentWindowDue') === 0 && count('futureQueued') > 0) return 'PENDING_NOT_PROMOTED';
        if (count('beforeStartFiltered') > 0 && count('currentWindowInput') > 0 && count('currentWindowDue') === 0) return 'BEFORE_START_FILTER';
        if (count('currentWindowInput') === 0 && input.sourceSparse === true) return 'SOURCE_SPARSE';
        if (count('currentWindowInput') === 0 && (input.acquisitionForward === true || input.coverageGap === true)) return 'ACQUISITION_GAP';
        return 'UNKNOWN';
    }

    function compareReplayPipelinePaths(normal = {}, seek = {}) {
        const keys = ['currentWindowInput', 'currentWindowDisplayable', 'currentWindowDue', 'currentWindowEnqueued',
            'currentWindowSelected', 'currentWindowDisplayed'];
        const firstDifference = keys.find((key) => (nonnegativeInteger(normal[key]) ?? 0) !== (nonnegativeInteger(seek[key]) ?? 0)) || 'NONE';
        return Object.freeze({ firstDifference, equal: firstDifference === 'NONE' });
    }

    const REPLAY_RUNTIME_EPISODE_STATES = Object.freeze(['IDLE', 'SUSPECTED', 'CONFIRMED', 'RECOVERED']);

    function classifyReplayActivity(value) {
        if (!Number.isInteger(value) || value < 0) return 'UNKNOWN';
        if (value <= 2) return 'LOW';
        if (value <= 10) return 'MEDIUM';
        if (value <= 30) return 'HIGH';
        return 'BURST';
    }

    function classifyReplayRatio(numerator, denominator) {
        if (!Number.isInteger(numerator) || numerator < 0 || !Number.isInteger(denominator) || denominator <= 0) return 'UNKNOWN';
        const ratio = numerator / denominator;
        if (ratio >= 0.9) return 'PRESERVED';
        if (ratio >= 0.5) return 'REDUCED';
        return 'SEVERELY_REDUCED';
    }

    function firstReplayMissingBoundary(snapshot = {}) {
        const stages = [
            ['INPUT', 'currentWindowInput'], ['DISPLAYABLE', 'currentWindowDisplayable'], ['DUE', 'currentWindowDue'],
            ['ENQUEUED', 'currentWindowEnqueued'], ['SELECTED', 'currentWindowSelected'], ['DISPLAYED', 'currentWindowDisplayed']
        ];
        for (let index = 1; index < stages.length; index += 1) {
            const prior = nonnegativeInteger(snapshot[stages[index - 1][1]]) ?? 0;
            const current = nonnegativeInteger(snapshot[stages[index][1]]) ?? 0;
            if (prior > 0 && current === 0) return stages[index][0];
        }
        return 'NONE';
    }

    function dominantReplayDropReason(snapshot = {}) {
        const reasons = {
            STALE: nonnegativeInteger(snapshot.staleDropped) ?? 0,
            CAPACITY: nonnegativeInteger(snapshot.capacityDropped) ?? 0,
            COLLISION: nonnegativeInteger(snapshot.collisionDropped) ?? 0,
            READABILITY: nonnegativeInteger(snapshot.readabilityDropped) ?? 0,
            DENSITY: nonnegativeInteger(snapshot.densityDropped) ?? 0,
            SUBTITLE: nonnegativeInteger(snapshot.subtitleDropped) ?? 0,
            HARD_SAFETY: nonnegativeInteger(snapshot.hardSafetyDropped) ?? 0,
            LIFECYCLE: nonnegativeInteger(snapshot.lifecycleDiscarded) ?? 0,
            UNACCOUNTED: nonnegativeInteger(snapshot.lostUnaccounted) ?? 0
        };
        const maximum = Math.max(...Object.values(reasons));
        if (maximum === 0) return 'NONE';
        return Object.keys(reasons).find((key) => reasons[key] === maximum) || 'OTHER';
    }

    function createReplayRuntimeObserver({ maximumEpisodes = 8, report } = {}) {
        const limit = Number.isInteger(maximumEpisodes) && maximumEpisodes > 0 ? Math.min(maximumEpisodes, 32) : 8;
        let state = 'IDLE';
        let consecutiveMissing = 0;
        let prior = null;
        let active = null;
        let accountingWarningActive = false;
        let densityWarningActive = false;
        let normalShape = null;
        let seekShape = null;
        const history = [];

        const number = (snapshot, key) => nonnegativeInteger(snapshot?.[key]) ?? 0;
        function delta(snapshot, key) { return Math.max(0, number(snapshot, key) - number(prior, key)); }
        function boundedShape(snapshot) {
            return Object.freeze({
                currentWindowInput: number(snapshot, 'currentWindowInput'),
                currentWindowDisplayable: number(snapshot, 'currentWindowDisplayable'),
                currentWindowDue: number(snapshot, 'currentWindowDue'),
                currentWindowEnqueued: number(snapshot, 'currentWindowEnqueued'),
                currentWindowSelected: number(snapshot, 'currentWindowSelected'),
                currentWindowDisplayed: number(snapshot, 'currentWindowDisplayed')
            });
        }
        function boundedPreEvidence(snapshot) {
            if (!snapshot) return Object.freeze({ observed: false });
            return Object.freeze({ observed: true,
                inputClass: classifyReplayCount(number(snapshot, 'currentWindowInput')),
                displayableClass: classifyReplayCount(number(snapshot, 'currentWindowDisplayable')),
                dueClass: classifyReplayCount(number(snapshot, 'currentWindowDue')),
                selectedClass: classifyReplayCount(number(snapshot, 'currentWindowSelected')),
                displayedClass: classifyReplayCount(number(snapshot, 'currentWindowDisplayed')),
                schedulerState: ['IDLE', 'ARMED', 'EVALUATING'].includes(snapshot.schedulerState) ? snapshot.schedulerState : 'UNKNOWN' });
        }
        function emit(type, episode) {
            if (typeof report !== 'function') return;
            try { report(Object.freeze({ type, episode })); } catch {}
        }
        function retain(episode) {
            history.push(Object.freeze(episode));
            if (history.length > limit) history.splice(0, history.length - limit);
        }
        function observe(snapshot = {}, trigger = 'UNKNOWN') {
            const current = boundedShape(snapshot);
            const displayableDelta = delta(snapshot, 'currentWindowDisplayable');
            const displayedDelta = delta(snapshot, 'currentWindowDisplayed');
            const acquisitionGapNow = snapshot.acquisitionForward === true && snapshot.coverageGap === true && displayedDelta === 0;
            const sourceSparseNow = snapshot.sourceSparse === true && displayedDelta === 0;
            const missingNow = (displayableDelta > 0 && displayedDelta === 0) || acquisitionGapNow || sourceSparseNow;
            const recoveryNow = displayedDelta > 0;
            const causeInput = { ...snapshot,
                currentWindowInput: delta(snapshot, 'currentWindowInput'),
                currentWindowDisplayable: displayableDelta,
                currentWindowDue: delta(snapshot, 'currentWindowDue'),
                currentWindowEnqueued: delta(snapshot, 'currentWindowEnqueued'),
                currentWindowSelected: delta(snapshot, 'currentWindowSelected'),
                currentWindowDisplayed: displayedDelta,
                lostUnaccounted: delta(snapshot, 'lostUnaccounted'),
                lifecycleDiscarded: delta(snapshot, 'lifecycleDiscarded'),
                generationDiscarded: delta(snapshot, 'generationDiscarded'),
                rendererDropped: delta(snapshot, 'rendererDropped'),
                launchRejected: delta(snapshot, 'launchRejected'),
                selected: Number.isInteger(snapshot.schedulerSelected)
                    ? delta(snapshot, 'schedulerSelected') : delta(snapshot, 'selected'),
                launched: delta(snapshot, 'launched'),
                schedulerExplicitDrop: delta(snapshot, 'schedulerExplicitDrop'),
                staleDropped: delta(snapshot, 'staleDropped'),
                schedulerBlocked: delta(snapshot, 'schedulerBlocked'),
                capacityDropped: delta(snapshot, 'capacityDropped'),
                beforeStartFiltered: delta(snapshot, 'beforeStartFiltered') };

            if (active) active = { ...active,
                seekIntervened: active.seekIntervened || snapshot.seekActive === true,
                adIntervened: active.adIntervened || snapshot.adActive === true,
                lifecycleIntervened: active.lifecycleIntervened || snapshot.lifecycleChanged === true };
            if (snapshot.lifecycleChanged === true) { normalShape = null; seekShape = null; }
            else if (snapshot.path === 'NORMAL') normalShape = current;
            else if (snapshot.path === 'SEEK') seekShape = current;

            if (missingNow) {
                consecutiveMissing += 1;
                if (state === 'IDLE' || state === 'RECOVERED') {
                    state = 'SUSPECTED';
                    active = { state, observations: consecutiveMissing, firstMissingBoundary: firstReplayMissingBoundary(causeInput),
                        blankCause: classifyReplayBlankCause(causeInput), confidence: 'SUPPORTED', startTrigger: trigger,
                        preEpisodeEvidence: boundedPreEvidence(prior),
                        seekIntervened: snapshot.seekActive === true, adIntervened: snapshot.adActive === true,
                        lifecycleIntervened: snapshot.lifecycleChanged === true };
                } else if (state === 'SUSPECTED' && consecutiveMissing >= 2) {
                    state = 'CONFIRMED';
                    active = { ...active, state, observations: consecutiveMissing,
                        blankCause: classifyReplayBlankCause(causeInput), confidence: 'CONFIRMED', accounting: current };
                    emit('BLANK_CONFIRMED', Object.freeze(active));
                } else if (active) active = { ...active, observations: consecutiveMissing };
            } else if (recoveryNow && (state === 'SUSPECTED' || state === 'CONFIRMED')) {
                const recovered = { ...active, state: 'RECOVERED', recoveryBoundary: 'DISPLAYED', recoveryTrigger: trigger,
                    displayedResumed: true, seekIntervened: active?.seekIntervened || snapshot.seekActive === true,
                    adIntervened: active?.adIntervened || snapshot.adActive === true,
                    lifecycleIntervened: active?.lifecycleIntervened || snapshot.lifecycleChanged === true };
                state = 'RECOVERED';
                active = recovered;
                retain(recovered);
                emit('BLANK_RECOVERED', recovered);
                consecutiveMissing = 0;
            } else if (!missingNow && state === 'SUSPECTED') {
                state = 'IDLE'; active = null; consecutiveMissing = 0;
            }

            const displayable = delta(snapshot, 'displayable');
            const selected = delta(snapshot, 'schedulerSelected');
            const launched = delta(snapshot, 'launched');
            const displayed = delta(snapshot, 'displayed');
            const dropReasons = Object.freeze({
                stale: delta(snapshot, 'staleDropped'), capacity: delta(snapshot, 'capacityDropped'),
                collision: delta(snapshot, 'collisionDropped'), readability: delta(snapshot, 'readabilityDropped'),
                density: delta(snapshot, 'densityDropped'), subtitle: delta(snapshot, 'subtitleDropped'),
                hardSafety: delta(snapshot, 'hardSafetyDropped'), lifecycle: delta(snapshot, 'lifecycleDiscarded')
            });
            const explicitDrop = Object.values(dropReasons).reduce((sum, value) => sum + value, 0);
            const densityDropShape = { staleDropped: dropReasons.stale, capacityDropped: dropReasons.capacity,
                collisionDropped: dropReasons.collision, readabilityDropped: dropReasons.readability,
                densityDropped: dropReasons.density, subtitleDropped: dropReasons.subtitle,
                hardSafetyDropped: dropReasons.hardSafety, lifecycleDiscarded: dropReasons.lifecycle,
                lostUnaccounted: delta(snapshot, 'lostUnaccounted') };
            const density = Object.freeze({
                inputActivity: classifyReplayActivity(displayable), displayable, selected, launched, displayed,
                explicitDrop, retained: number(snapshot, 'futureQueued') + number(snapshot, 'schedulerRetained'),
                lost: densityDropShape.lostUnaccounted, dropReasons,
                dominantDropReason: dominantReplayDropReason(densityDropShape),
                displayableToSelectedClass: classifyReplayRatio(selected, displayable),
                displayableToDisplayedClass: classifyReplayRatio(displayed, displayable),
                launchedToDisplayedClass: classifyReplayRatio(displayed, launched),
                densityFidelityClass: classifyReplayRatio(displayed, displayable)
            });
            if (density.lost > 0 && !accountingWarningActive) emit('ACCOUNTING_WARNING', density);
            accountingWarningActive = density.lost > 0;
            const densityWarning = ['HIGH', 'BURST'].includes(density.inputActivity) &&
                ['REDUCED', 'SEVERELY_REDUCED'].includes(density.densityFidelityClass);
            if (densityWarning && !densityWarningActive) emit('DENSITY_WARNING', density);
            densityWarningActive = densityWarning;
            prior = Object.freeze({ ...snapshot });
            return Object.freeze({ state, activeEpisode: active ? Object.freeze({ ...active }) : null, density,
                differential: normalShape && seekShape ? compareReplayPipelinePaths(normalShape, seekShape) : null });
        }
        return Object.freeze({
            observe,
            status: () => Object.freeze({ state, activeEpisode: active ? Object.freeze({ ...active }) : null,
                recentEpisodeCount: history.length,
                differential: normalShape && seekShape ? compareReplayPipelinePaths(normalShape, seekShape) : null }),
            recentEpisodes: () => Object.freeze(history.slice()),
            printSummary: () => Object.freeze({ state, activeEpisode: active ? Object.freeze({ ...active }) : null,
                recentEpisodes: Object.freeze(history.slice()), differential: normalShape && seekShape ? compareReplayPipelinePaths(normalShape, seekShape) : null })
        });
    }

    function normalizeInternalApiContext(source) {
        if (!source || typeof source !== 'object') {
            return null;
        }

        const sourceClient = source.client && typeof source.client === 'object'
            ? source.client
            : source;
        const clientKeys = [
            'clientName',
            'clientVersion',
            'hl',
            'gl',
            'visitorData',
            'userInterfaceTheme',
            'timeZone',
            'utcOffsetMinutes',
            'platform',
            'clientFormFactor',
            'browserName',
            'browserVersion',
            'osName',
            'osVersion',
            'screenDensityFloat',
            'screenHeightPoints',
            'screenPixelDensity',
            'screenWidthPoints'
        ];
        const client = {};

        for (const key of clientKeys) {
            const value = sourceClient[key];
            if (value !== undefined && value !== null && value !== '') {
                client[key] = value;
            }
        }

        return Object.keys(client).length > 0 ? { client } : null;
    }

    function buildLiveChatReadRequest(context, continuation) {
        if (!context || typeof context !== 'object' || !continuation) {
            return null;
        }

        return {
            context,
            continuation
        };
    }

    function summarizeLiveChatResponse(response) {
        const liveChatContinuation = response?.continuationContents?.liveChatContinuation;
        const actions = liveChatContinuation?.actions;
        const continuations = liveChatContinuation?.continuations;

        return {
            liveChatContinuation: Boolean(liveChatContinuation),
            actions: Array.isArray(actions),
            actionCount: Array.isArray(actions) ? actions.length : 0,
            continuations: Array.isArray(continuations),
            nextContinuationAvailable: Array.isArray(continuations) && Boolean(extractContinuationFromResponse(response)),
            continuationTypes: getContinuationTypes(response)
        };
    }

    function canAttemptOneShotRead(pageRevision, attemptedRevision) {
        return Number.isInteger(pageRevision) && pageRevision !== attemptedRevision;
    }

    function getPageRevisionState(currentKey, currentRevision, nextKey) {
        if (currentKey === nextKey) {
            return { key: currentKey, revision: currentRevision, changed: false };
        }

        return { key: nextKey, revision: currentRevision + 1, changed: true };
    }

    function canIssueSecondRead({ firstOk, responseParsed, hasNextContinuation, responseRevision, currentRevision, readCount }) {
        return firstOk === true &&
            responseParsed === true &&
            hasNextContinuation === true &&
            responseRevision === currentRevision &&
            readCount < 2;
    }

    function getReadDelayMs(timeoutMs) {
        if (typeof timeoutMs !== 'number' ||
            !Number.isFinite(timeoutMs) ||
            timeoutMs < 0 ||
            timeoutMs > LIVEFLOW_MAX_TIMER_DELAY_MS) {
            return null;
        }

        return Math.max(timeoutMs, LIVEFLOW_MIN_READ_DELAY_MS);
    }

    function getReplayCoverageAwareReadDelayMs(serverDelayMs, messages, currentTimeSeconds) {
        const advisoryDelayMs = getReadDelayMs(serverDelayMs);
        if (advisoryDelayMs === null || !Array.isArray(messages) || !Number.isFinite(currentTimeSeconds) || currentTimeSeconds < 0) {
            return null;
        }
        const currentOffsetMsec = currentTimeSeconds * 1000;
        let latestFutureOffsetMsec = currentOffsetMsec;
        for (const message of messages) {
            if (!Number.isFinite(message?.replayOffsetMsec)) return null;
            if (message.replayOffsetMsec > latestFutureOffsetMsec) latestFutureOffsetMsec = message.replayOffsetMsec;
        }
        const runwayMs = Math.max(0, latestFutureOffsetMsec - currentOffsetMsec);
        const runwayReadDelayMs = Math.max(LIVEFLOW_MIN_READ_DELAY_MS, runwayMs - LIVEFLOW_MIN_READ_DELAY_MS);
        return Math.min(advisoryDelayMs, runwayReadDelayMs);
    }

    function validateLiveChatReadResponse(response) {
        if (!response || typeof response !== 'object' || Array.isArray(response)) {
            return { ok: false, errorType: 'unexpected_response_shape' };
        }
        const liveChatContinuation = response.continuationContents?.liveChatContinuation;
        if (!liveChatContinuation || typeof liveChatContinuation !== 'object' || Array.isArray(liveChatContinuation)) {
            return { ok: false, errorType: 'missing_live_chat_continuation' };
        }
        if (!Array.isArray(liveChatContinuation.continuations)) {
            return { ok: false, errorType: 'missing_continuation' };
        }
        const continuationInfo = extractContinuationInfoFromResponse(response);
        if (!continuationInfo) {
            const hasUnknownType = liveChatContinuation.continuations.some((entry) =>
                entry && typeof entry === 'object' && Object.keys(entry).some((key) => !SUPPORTED_CONTINUATION_TYPES.includes(key))
            );
            return { ok: false, errorType: hasUnknownType ? 'unknown_continuation_type' : 'missing_continuation' };
        }
        if (typeof continuationInfo.continuation !== 'string' || !continuationInfo.continuation) {
            return { ok: false, errorType: 'missing_continuation' };
        }
        const effectiveDelayMs = getReadDelayMs(continuationInfo.timeoutMs);
        if (effectiveDelayMs === null) {
            return { ok: false, errorType: 'invalid_timeout' };
        }
        return { ok: true, continuationInfo, effectiveDelayMs };
    }

    function isSuccessfulHttpStatus(status) {
        return Number.isInteger(status) && status >= 200 && status < 300;
    }

    function canStartReadLoop({ activeLoopGeneration, requestInFlight, hasContinuation, hasContext, hidden }) {
        return activeLoopGeneration === 0 &&
            requestInFlight === false &&
            hasContinuation === true &&
            hasContext === true &&
            hidden === false;
    }

    function canScheduleNextRead({ generation, currentGeneration, revision, currentRevision, aborted, validationOk }) {
        return generation === currentGeneration &&
            revision === currentRevision &&
            aborted === false &&
            validationOk === true;
    }

    function extractWatchTargetIdentity(urlValue) {
        try {
            const url = new URL(urlValue, 'https://www.youtube.com');
            if (!/(^|\.)youtube\.com$/i.test(url.hostname)) return '';
            if (url.pathname === '/watch') return url.searchParams.get('v') || '';
            const liveMatch = url.pathname.match(/^\/live\/([^/?#]+)/);
            return liveMatch?.[1] || '';
        } catch (error) {
            return '';
        }
    }

    function evaluateBootstrapTarget(targetIdentity, authoritativeIdentity, supportingIdentities = []) {
        const targetKnown = typeof targetIdentity === 'string' && targetIdentity.length > 0;
        const authoritativeKnown = typeof authoritativeIdentity === 'string' && authoritativeIdentity.length > 0;
        const supporting = Array.isArray(supportingIdentities)
            ? supportingIdentities.filter((value) => typeof value === 'string' && value.length > 0)
            : [];
        return {
            available: targetKnown && authoritativeKnown,
            matched: targetKnown && authoritativeKnown && authoritativeIdentity === targetIdentity,
            supportingCandidateCount: supporting.length,
            supportingMatchCount: targetKnown
                ? supporting.filter((candidate) => candidate === targetIdentity).length
                : 0
        };
    }

    function canEstablishPageLifecycle({ navigationPending, pageDataUpdated, navigationTargetMatched, pageTargetChanged, bootstrapTargetMatched, pageStateUsable }) {
        if (navigationPending === true && pageDataUpdated !== true) return { ok: false, reason: 'NAVIGATION_PENDING' };
        if (navigationPending === true && navigationTargetMatched !== true) return { ok: false, reason: 'NAVIGATION_TARGET_MISMATCH' };
        if (navigationPending === true && pageTargetChanged !== true) return { ok: false, reason: 'TARGET_UNCHANGED' };
        if (bootstrapTargetMatched !== true) return { ok: false, reason: 'BOOTSTRAP_TARGET_MISMATCH' };
        if (pageStateUsable !== true) return { ok: false, reason: 'PAGE_STATE_STALE' };
        return { ok: true, reason: 'NONE' };
    }

    function canReevaluatePageLifecycle({ navigationPending, pageDataUpdatedSeen, pageDataUpdated, navigationFinished, ownershipMutation }) {
        if (navigationPending !== true) return true;
        if (pageDataUpdated === true) return true;
        if (navigationFinished === true && pageDataUpdatedSeen === true) return true;
        return ownershipMutation === true && pageDataUpdatedSeen === true;
    }

    function canSignalOwnershipReevaluation({ navigationPending, pageEstablished, pageDataUpdatedSeen } = {}) {
        if (navigationPending === true) return pageDataUpdatedSeen === true;
        return pageEstablished !== true;
    }

    function parseReplayOffsetMsec(value) {
        if (typeof value !== 'string' || !/^(?:0|[1-9]\d*)$/.test(value)) return null;
        const number = Number(value);
        return Number.isSafeInteger(number) && number >= 0 ? number : null;
    }

    function extractReplayMessages(response, trace, pins = null) {
        const actions = response?.continuationContents?.liveChatContinuation?.actions;
        if (trace) {
            if (!Array.isArray(actions)) failTrace(trace, 'MISSING_ACTIONS');
            else trace.outerActionCount = observeTraceLength(trace, actions);
        }
        if (!Array.isArray(actions)) return [];
        const messages = actions.flatMap((entry, index) => {
            if (trace) {
                incrementTrace(trace, 'visitedOuterActions');
                observeTraceIndex(trace, actions, index);
                if (trace.slots) trace.currentOuter = index;
            }
            const replay = entry?.replayChatItemAction;
            const offsetMsec = parseReplayOffsetMsec(replay?.videoOffsetTimeMsec);
            if (offsetMsec === null || !Array.isArray(replay.actions)) {
                if (trace) incrementTrace(trace, 'rejectedEnvelopes');
                // A comment of before the start is not shown. A message pinned before the start may still be pinned.
                const early = Number(replay?.videoOffsetTimeMsec);
                if (pins && early < 0 && Array.isArray(replay.actions)) for (const action of replay.actions) pins(action, early);
                return [];
            }
            if (trace) incrementTrace(trace, 'expandedEnvelopes');
            const nested = { continuationContents: { liveChatContinuation: { actions: replay.actions } } };
            return extractChatMessages(nested, trace, pins, offsetMsec).map((message) => ({ ...message, replayOffsetMsec: offsetMsec }));
        });
        if (trace && (trace.visitedOuterActions !== trace.outerActionCount || observeTraceLength(trace, messages) !== trace.normalizedOutputs)) {
            failTrace(trace, 'INCOMPLETE_TRAVERSAL');
        }
        return messages;
    }

    // The comments to leave out when so many have to go: the oldest, those of the streamer and of moderators last.
    function oldestToLeave(actions, count) {
        const staff = action => Object.values(action.addChatItemAction.item ?? {})[0]?.authorBadges?.some?.(badge =>
            ['OWNER', 'MODERATOR'].includes(badge?.liveChatAuthorBadgeRenderer?.icon?.iconType)) === true;
        return [...actions.filter(action => !staff(action)), ...actions.filter(staff)].slice(0, Math.max(0, count));
    }
    // The same for a live answer as for the one of a replay below. All its comments are due at once.
    function fitLiveAnswer(response, room, { least = 512 } = {}) {
        const chat = response?.continuationContents?.liveChatContinuation, actions = chat?.actions;
        if (!Array.isArray(actions) || !Number.isSafeInteger(room) || room < least || actions.length <= room) return response;
        const comments = actions.filter(action => action?.addChatItemAction), over = actions.length - room;
        if (comments.length < over) return response;
        const out = new Set(oldestToLeave(comments, over));
        return { ...response, continuationContents: { ...response.continuationContents, liveChatContinuation: { ...chat, actions: actions.filter(action => !out.has(action)) } } };
    }
    // An answer with more actions than can still be followed would end the accounting of the page. It loses comments that would be dropped
    // after the parser anyway: first those beyond the nearest `ahead` that are still to come, then the oldest. Everything else of the answer
    // stays, and an answer that fits is handed back as it is. So is every answer while less than half of the places are free: then something
    // else holds them, and the accounting has to end as ever instead of leaving out more and more without a word. left: how many were left out. gap: the last offset before those to come.
    function fitReplayAnswer(response, room, currentTimeSeconds, { ahead = 100, least = 512 } = {}) {
        const whole = { response, left: 0, gap: null, end: null };
        const chat = response?.continuationContents?.liveChatContinuation, actions = chat?.actions;
        if (!Array.isArray(actions) || !Number.isSafeInteger(room) || room < least || !Number.isFinite(currentTimeSeconds)) return whole;
        const offsets = actions.map(entry => Array.isArray(entry?.replayChatItemAction?.actions)
            ? parseReplayOffsetMsec(entry.replayChatItemAction.videoOffsetTimeMsec) : null);
        const count = offsets.reduce((sum, at, index) => at === null ? sum : sum + actions[index].replayChatItemAction.actions.length, 0);
        if (count <= room) return whole;
        const comments = offsets.flatMap((at, index) => at === null ? []
            : actions[index].replayChatItemAction.actions.filter(action => action?.addChatItemAction).map(action => ({ at, index, action })));
        const keep = room - (count - comments.length);
        if (keep < 0) return whole;
        comments.sort((a, b) => a.at - b.at);
        const due = comments.filter(comment => comment.at <= currentTimeSeconds * 1000 + 250).length;
        const end = Math.min(comments.length, Math.max(keep, due + ahead));
        const out = new Set([...oldestToLeave(comments.slice(0, end).map(comment => comment.action), end - keep), ...comments.slice(end).map(comment => comment.action)]);
        const fitted = actions.flatMap((entry, index) => {
            if (offsets[index] === null) return [entry];
            const rest = entry.replayChatItemAction.actions.filter(action => !out.has(action));
            return rest.length ? [{ ...entry, replayChatItemAction: { ...entry.replayChatItemAction, actions: rest } }] : [];
        });
        return { response: { ...response, continuationContents: { ...response.continuationContents, liveChatContinuation: { ...chat, actions: fitted } } },
            left: out.size, gap: end < comments.length ? comments[end - 1]?.at ?? 0 : null, end: comments.at(-1)?.at ?? null };
    }

    function extractReplayChatMessagesFromResponse(response, pins = null) {
        return extractReplayMessages(response, null, pins);
    }

    // CommonJS-only private observation. No raw data or trace setters are exported
    // to the page API, and ordinary parser callers install no observation.
    const replayParserTraces = new WeakMap();
    function failTrace(trace, reason) { if (!trace.reason) trace.reason = reason; }
    function observeTraceLength(trace, actions) {
        try {
            const length = actions.length;
            if (Number.isSafeInteger(length) && length >= 0) return length;
        } catch (_) { /* Observation cannot replace a parser return or exception. */ }
        failTrace(trace, 'ACTION_METADATA_UNKNOWN'); return null;
    }
    function observeTraceIndex(trace, actions, index) {
        try { if (!Object.hasOwn(actions, index)) failTrace(trace, 'NON_DENSE_ACTIONS'); }
        catch (_) { failTrace(trace, 'ACTION_METADATA_UNKNOWN'); }
    }
    function incrementTrace(trace, key, amount = 1) {
        if (!Number.isSafeInteger(trace[key]) || !Number.isSafeInteger(amount) || amount < 0 ||
            !Number.isSafeInteger(trace[key] + amount)) failTrace(trace, 'COUNTER_OVERFLOW');
        else trace[key] += amount;
    }
    function beginParserSlot(trace, leafIndex) {
        if (trace.slots.length >= 1024) { failTrace(trace, 'TRACE_CAPACITY'); return null; }
        const slot = { outerIndex: trace.mode === 'live' ? leafIndex : trace.currentOuter,
            leafIndex, outputStart: trace.normalizedOutputs, outputCount: null, state: 'UNKNOWN' };
        trace.slots.push(slot);
        return slot;
    }
    function createReplayParserTrace(options) {
        const trace = { state: 'READY', reason: null, outerActionCount: null, visitedOuterActions: 0,
            expandedEnvelopes: 0, rejectedEnvelopes: 0, visitedLeafActions: 0,
            completedLeafActions: 0, normalizedOutputs: 0, noMessageActions: 0 };
        if (options?.slots === true) { trace.mode = 'replay'; trace.slots = []; trace.currentOuter = null; }
        const handle = Object.freeze({ snapshot: () => Object.freeze({ ...trace,
            ...(trace.slots ? { slots: Object.freeze(trace.slots.map(slot => Object.freeze({ ...slot }))) } : {}),
            unknownTail: trace.state !== 'COMPLETE', projection: trace.state === 'COMPLETE'
                ? Object.freeze({ receivedActions: trace.visitedLeafActions, parsed: trace.normalizedOutputs,
                    parseFailed: trace.noMessageActions, parserRetained: 0 }) : null }) });
        replayParserTraces.set(handle, trace);
        return handle;
    }
    function createLiveParserTrace(options = {}) {
        const handle = createReplayParserTrace({ slots: true });
        const trace = replayParserTraces.get(handle);
        trace.mode = 'live';
        if (options.countOmittedLiveActions === true) trace.countOmittedLiveActions = true;
        return handle;
    }
    function extractLiveChatMessagesWithTrace(response, handle, pins = null) {
        const trace = replayParserTraces.get(handle);
        if (!trace || trace.mode !== 'live') throw new TypeError('INVALID_PARSER_TRACE');
        if (trace.state !== 'READY') {
            failTrace(trace, 'TRACE_REUSED'); trace.state = 'UNKNOWN';
            throw new TypeError('PARSER_TRACE_REUSED');
        }
        trace.state = 'RUNNING';
        try {
            const messages = extractChatMessages(response, trace, pins);
            if (trace.visitedLeafActions !== trace.completedLeafActions ||
                trace.completedLeafActions !== trace.normalizedOutputs + trace.noMessageActions) failTrace(trace, 'INCOMPLETE_TRAVERSAL');
            trace.state = trace.reason ? 'UNKNOWN' : 'COMPLETE';
            return messages;
        } catch (error) {
            failTrace(trace, 'PARSER_THROWN'); trace.state = 'UNKNOWN'; throw error;
        }
    }
    function extractReplayChatMessagesWithTrace(response, handle, pins = null) {
        const trace = replayParserTraces.get(handle);
        if (!trace) throw new TypeError('INVALID_PARSER_TRACE');
        if (trace.state !== 'READY') {
            failTrace(trace, 'TRACE_REUSED'); trace.state = 'UNKNOWN';
            throw new TypeError('PARSER_TRACE_REUSED');
        }
        trace.state = 'RUNNING';
        try {
            const messages = extractReplayMessages(response, trace, pins);
            if (trace.visitedLeafActions !== trace.completedLeafActions ||
                trace.completedLeafActions !== trace.normalizedOutputs + trace.noMessageActions ||
                trace.visitedOuterActions !== trace.expandedEnvelopes + trace.rejectedEnvelopes) {
                failTrace(trace, 'INCOMPLETE_TRAVERSAL');
            }
            trace.state = trace.reason ? 'UNKNOWN' : 'COMPLETE';
            return messages;
        } catch (error) {
            failTrace(trace, 'PARSER_THROWN'); trace.state = 'UNKNOWN';
            throw error;
        }
    }

    function extractReplayContinuationInfo(response) {
        const continuations = response?.continuationContents?.liveChatContinuation?.continuations;
        if (!Array.isArray(continuations)) return null;
        for (const entry of continuations) {
            const data = entry?.liveChatReplayContinuationData;
            if (!data || typeof data.continuation !== 'string' || !data.continuation) continue;
            if (typeof data.timeUntilLastMessageMsec !== 'number' || !Number.isFinite(data.timeUntilLastMessageMsec) ||
                data.timeUntilLastMessageMsec < 0 || data.timeUntilLastMessageMsec > LIVEFLOW_MAX_TIMER_DELAY_MS) return null;
            return { continuation: data.continuation, timeoutMs: data.timeUntilLastMessageMsec, type: 'liveChatReplayContinuationData' };
        }
        return null;
    }

    function selectReplaySequentialContinuationInfo(response, requestContinuation, consumedContinuations) {
        const continuations = response?.continuationContents?.liveChatContinuation?.continuations;
        if (!Array.isArray(continuations)) return { info: null, state: 'INVALID' };
        const candidates = [];
        const identities = new Set();
        for (const entry of continuations) {
            const data = entry?.liveChatReplayContinuationData;
            if (!data) continue;
            if (typeof data.continuation !== 'string' || !data.continuation ||
                typeof data.timeUntilLastMessageMsec !== 'number' || !Number.isFinite(data.timeUntilLastMessageMsec) ||
                data.timeUntilLastMessageMsec < 0 || data.timeUntilLastMessageMsec > LIVEFLOW_MAX_TIMER_DELAY_MS) {
                return { info: null, state: 'INVALID' };
            }
            if (identities.has(data.continuation)) continue;
            identities.add(data.continuation);
            candidates.push({ continuation: data.continuation, timeoutMs: data.timeUntilLastMessageMsec, type: 'liveChatReplayContinuationData' });
        }
        if (candidates.length === 0) return { info: null, state: 'INVALID' };
        const consumed = consumedContinuations && typeof consumedContinuations.has === 'function'
            ? consumedContinuations : new Set();
        const unused = candidates.filter((candidate) => !consumed.has(candidate.continuation));
        if (unused.length === 1) {
            return { info: unused[0], state: candidates.length === 1 ? 'SINGLE_UNUSED' : 'SELECTED_UNUSED_AMONG_CONSUMED' };
        }
        if (unused.length > 1) return { info: null, state: 'AMBIGUOUS_UNUSED' };
        const repeated = candidates.find((candidate) => candidate.continuation === requestContinuation);
        return { info: repeated || candidates[0], state: repeated ? 'ONLY_REPEATED' : 'ONLY_CONSUMED' };
    }

    function classifyPlayerSeekContinuationPresence(response) {
        try {
            const liveChat = response?.continuationContents?.liveChatContinuation;
            if (!liveChat || typeof liveChat !== 'object' || !Array.isArray(liveChat.continuations)) return 'INVALID_RESPONSE';
            return liveChat.continuations.some((entry) =>
                typeof entry?.playerSeekContinuationData?.continuation === 'string' &&
                entry.playerSeekContinuationData.continuation.length > 0
            ) ? 'PRESENT' : 'ABSENT';
        } catch {
            return 'UNKNOWN';
        }
    }

    function extractPlayerSeekContinuation(response) {
        const continuations = response?.continuationContents?.liveChatContinuation?.continuations;
        if (!Array.isArray(continuations)) return '';
        for (const entry of continuations) {
            const continuation = entry?.playerSeekContinuationData?.continuation;
            if (typeof continuation === 'string' && continuation.length > 0) return continuation;
        }
        return '';
    }

    function validatePlayerSeekOffset(currentTimeSeconds, durationSeconds) {
        if (!Number.isFinite(currentTimeSeconds)) return null;
        if (currentTimeSeconds < 0) return null;
        if (Number.isFinite(durationSeconds)) {
            if (durationSeconds < 0) return null;
            if (currentTimeSeconds > durationSeconds) return null;
        }
        const offsetMsec = Math.floor(currentTimeSeconds * 1000);
        if (Number.isSafeInteger(offsetMsec) && offsetMsec >= 0) return offsetMsec;
        return null;
    }

    function getPlayerSeekNotSentReason({ armed, ready, consumed, inFlight, productionRequestInFlight, singleFlightLocked,
        mode, runtimeEnabled, hidden, navigationPending, armedLifecycleGeneration, currentLifecycleGeneration,
        armedRevision, currentRevision, targetMatches, targetCurrent, videoPresent, seeking, offsetValid } = {}) {
        if (consumed === true) return 'AUTHORITY_CONSUMED';
        if (inFlight === true || singleFlightLocked === true) return 'DIAGNOSTIC_IN_FLIGHT';
        if (armed !== true) return 'NOT_ARMED';
        if (ready !== true) return 'NOT_READY';
        if (armedLifecycleGeneration !== currentLifecycleGeneration || armedRevision !== currentRevision || navigationPending === true) return 'STALE_LIFECYCLE';
        if (targetMatches !== true || targetCurrent !== true) return 'STALE_TARGET';
        if (mode !== 'replay') return 'NOT_REPLAY';
        if (runtimeEnabled !== true || hidden === true) return 'RUNTIME_UNAVAILABLE';
        if (productionRequestInFlight === true) return 'PRODUCTION_IN_FLIGHT';
        if (videoPresent !== true) return 'NO_CURRENT_VIDEO';
        if (seeking === true) return 'SEEKING';
        if (offsetValid !== true) return 'INVALID_OFFSET';
        return 'NONE';
    }

    function canRunPlayerSeek(state = {}) {
        return getPlayerSeekNotSentReason(state) === 'NONE';
    }

    function summarizePlayerSeekResponse(response, targetOffsetMsec, toleranceMsec = 2000) {
        const liveChat = response?.continuationContents?.liveChatContinuation;
        const actions = liveChat?.actions;
        const continuations = liveChat?.continuations;
        if (!Array.isArray(actions) || !Array.isArray(continuations)) {
            return { replayShapeObserved: false, responseOffsetRelation: 'UNKNOWN', continuationShapeObserved: false };
        }
        let minimumOffset = null;
        let maximumOffset = null;
        for (const action of actions) {
            const parsed = parseReplayOffsetMsec(action?.replayChatItemAction?.videoOffsetTimeMsec);
            if (parsed !== null) {
                minimumOffset = minimumOffset === null ? parsed : Math.min(minimumOffset, parsed);
                maximumOffset = maximumOffset === null ? parsed : Math.max(maximumOffset, parsed);
            }
        }
        const continuationShapeObserved = continuations.some((entry) =>
            typeof entry?.liveChatReplayContinuationData?.continuation === 'string' &&
            entry.liveChatReplayContinuationData.continuation.length > 0
        );
        let responseOffsetRelation = 'UNKNOWN';
        if (Number.isSafeInteger(targetOffsetMsec) && targetOffsetMsec >= 0 && Number.isFinite(toleranceMsec) && toleranceMsec >= 0) {
            if (minimumOffset === null || maximumOffset === null) responseOffsetRelation = 'NO_TIMESTAMPED_ACTIONS';
            else {
                const lowerBound = targetOffsetMsec - toleranceMsec;
                responseOffsetRelation = maximumOffset < lowerBound
                    ? 'ALL_BEFORE_TARGET'
                    : minimumOffset < lowerBound
                        ? 'CROSSES_TARGET'
                        : 'ALL_NEAR_OR_AFTER_TARGET';
            }
        }
        return { replayShapeObserved: true, responseOffsetRelation, continuationShapeObserved };
    }

    function classifyReplayReanchorCoverage(response, targetOffsetMsec, nearAfterMsec = 10000, toleranceMsec = 2000) {
        if (!Number.isSafeInteger(targetOffsetMsec) || targetOffsetMsec < 0 || !Number.isFinite(nearAfterMsec) || nearAfterMsec < 0 ||
            !Number.isFinite(toleranceMsec) || toleranceMsec < 0) return 'UNKNOWN';
        const actions = response?.continuationContents?.liveChatContinuation?.actions;
        if (!Array.isArray(actions)) return 'UNKNOWN';
        const offsets = actions.map((action) => parseReplayOffsetMsec(action?.replayChatItemAction?.videoOffsetTimeMsec))
            .filter((value) => value !== null);
        if (offsets.length === 0) return 'NO_TIMESTAMPED_ACTIONS';
        const minimum = Math.min(...offsets);
        const maximum = Math.max(...offsets);
        const lowerBound = targetOffsetMsec - toleranceMsec;
        if (maximum < lowerBound) return 'UNKNOWN';
        if (minimum < lowerBound) return 'CROSSES_TARGET';
        return minimum <= targetOffsetMsec + nearAfterMsec ? 'NEAR_AFTER_TARGET' : 'FAR_AFTER_TARGET';
    }

    function classifyGapMsec(gapMsec) {
        if (!Number.isFinite(gapMsec) || gapMsec < 0) return 'UNKNOWN';
        if (gapMsec <= 2000) return 'IMMEDIATE';
        if (gapMsec <= 10000) return 'SHORT_GAP';
        if (gapMsec <= 30000) return 'MEDIUM_GAP';
        if (gapMsec <= 120000) return 'LONG_GAP';
        return 'VERY_LONG_GAP';
    }

    function summarizeReplayTargetHole(response, targetOffsetMsec) {
        if (!Number.isSafeInteger(targetOffsetMsec) || targetOffsetMsec < 0) {
            return { nearestBeforeTargetClass: 'UNKNOWN', nearestAfterTargetClass: 'UNKNOWN', targetBracketGapClass: 'UNKNOWN', currentWindowState: 'UNKNOWN' };
        }
        const actions = response?.continuationContents?.liveChatContinuation?.actions;
        if (!Array.isArray(actions)) {
            return { nearestBeforeTargetClass: 'UNKNOWN', nearestAfterTargetClass: 'UNKNOWN', targetBracketGapClass: 'UNKNOWN', currentWindowState: 'UNKNOWN' };
        }
        const offsets = actions.map((action) => parseReplayOffsetMsec(action?.replayChatItemAction?.videoOffsetTimeMsec))
            .filter((value) => value !== null);
        const before = offsets.filter((value) => value < targetOffsetMsec);
        const after = offsets.filter((value) => value >= targetOffsetMsec);
        const nearestBefore = before.length ? Math.max(...before) : null;
        const nearestAfter = after.length ? Math.min(...after) : null;
        const nearestBeforeTargetClass = nearestBefore === null ? 'NONE' : classifyGapMsec(targetOffsetMsec - nearestBefore);
        const nearestAfterTargetClass = nearestAfter === null ? 'NONE' : classifyGapMsec(nearestAfter - targetOffsetMsec);
        let targetBracketGapClass = 'NONE';
        if (nearestBefore !== null && nearestAfter !== null) {
            const bracketGap = nearestAfter - nearestBefore;
            targetBracketGapClass = bracketGap <= 4000 ? 'TIGHT' : bracketGap <= 20000 ? 'SMALL' :
                bracketGap <= 60000 ? 'MEDIUM' : bracketGap <= 240000 ? 'LARGE' : 'VERY_LARGE';
        }
        const near = new Set(['IMMEDIATE', 'SHORT_GAP']);
        let currentWindowState = 'UNKNOWN';
        if (nearestBefore !== null && nearestAfter !== null) {
            if (near.has(nearestBeforeTargetClass) || near.has(nearestAfterTargetClass)) currentWindowState = 'CONFIRMED_NEAR';
            else if (targetBracketGapClass === 'TIGHT' || targetBracketGapClass === 'SMALL') currentWindowState = 'CROSSES_WITH_SMALL_GAP';
            else currentWindowState = 'CROSSES_WITH_LARGE_GAP';
        } else if (nearestAfter !== null) {
            currentWindowState = near.has(nearestAfterTargetClass) ? 'AFTER_NEAR' : 'AFTER_FAR';
        }
        return { nearestBeforeTargetClass, nearestAfterTargetClass, targetBracketGapClass, currentWindowState };
    }

    function summarizeReplayDisplayableTargetHole(messages, targetOffsetMsec) {
        if (!Array.isArray(messages) || !Number.isSafeInteger(targetOffsetMsec) || targetOffsetMsec < 0) {
            return { nearestBeforeTargetClass: 'UNKNOWN', nearestAfterTargetClass: 'UNKNOWN', targetBracketGapClass: 'UNKNOWN', currentWindowState: 'UNKNOWN' };
        }
        const offsets = messages.map((message) => Number.isFinite(message?.replayOffsetMsec) ? String(message.replayOffsetMsec) : null)
            .filter((value) => value !== null);
        if (offsets.length === 0) {
            return { nearestBeforeTargetClass: 'NONE', nearestAfterTargetClass: 'NONE', targetBracketGapClass: 'NONE', currentWindowState: 'NONE' };
        }
        const response = { continuationContents: { liveChatContinuation: { actions: offsets.map((videoOffsetTimeMsec) => ({ replayChatItemAction: { videoOffsetTimeMsec } })) } } };
        return summarizeReplayTargetHole(response, targetOffsetMsec);
    }

    function summarizeReplayDisplayableAccounting(messages, targetOffsetMsec, toleranceMsec = 250) {
        if (!Array.isArray(messages) || !Number.isSafeInteger(targetOffsetMsec) || targetOffsetMsec < 0 ||
            !Number.isFinite(toleranceMsec) || toleranceMsec < 0) return null;
        let before = 0;
        let due = 0;
        let future = 0;
        for (const message of messages) {
            const offset = message?.replayOffsetMsec;
            if (!Number.isFinite(offset)) continue;
            if (offset < targetOffsetMsec - toleranceMsec) before += 1;
            else if (offset <= targetOffsetMsec + toleranceMsec) due += 1;
            else future += 1;
        }
        return { count: before + due + future, before, due, future };
    }

    function classifyReplayInitialStartupCoverage(messages, targetOffsetMsec) {
        if (!Array.isArray(messages) || !Number.isSafeInteger(targetOffsetMsec) || targetOffsetMsec < 0) return 'UNKNOWN';
        if (targetOffsetMsec === 0) return 'ALIGNED';
        const offsets = messages.map((message) => message?.replayOffsetMsec).filter(Number.isFinite);
        if (offsets.length === 0) return 'UNKNOWN';
        const earliest = Math.min(...offsets);
        const latest = Math.max(...offsets);
        return earliest <= targetOffsetMsec && targetOffsetMsec <= latest ? 'ALIGNED' : 'OUTSIDE';
    }

    // Whether the first answer of a replay that begins in the first five seconds is used as it is, although no comment of it proves the position.
    // Every time in the answer must be known. Then either something written by a viewer stands at or before the start, or the first comment
    // comes no later than the wait that the server stated, before which no other answer could be asked for. In doubt the answer is no.
    const FIRST_ANSWER_START_MSEC = 5000, FIRST_ANSWER_GAP_MSEC = 20000;
    // What a viewer wrote, in the list and at its own time. Nothing pinned, no ticker, notice, poll, placeholder, deletion or replacement.
    const WRITTEN_BY_VIEWERS = ['liveChatTextMessageRenderer', 'liveChatMembershipItemRenderer', 'liveChatPaidMessageRenderer', 'liveChatPaidStickerRenderer',
        'liveChatSponsorshipsGiftPurchaseAnnouncementRenderer', 'liveChatSponsorshipsGiftRedemptionAnnouncementRenderer'];
    function canUseFirstReplayAnswer(response, messages, startMsec, statedWaitMsec) {
        const actions = response?.continuationContents?.liveChatContinuation?.actions;
        if (!Number.isSafeInteger(startMsec) || startMsec < 0 || startMsec >= FIRST_ANSWER_START_MSEC || !Array.isArray(actions) ||
            !Array.isArray(messages) || !messages.length || !messages.every(message => Number.isSafeInteger(message?.replayOffsetMsec) && message.replayOffsetMsec >= startMsec)) return false;
        let written = false;
        for (const entry of actions) {
            const replay = entry?.replayChatItemAction;
            if (!replay) { if (entry?.addChatItemAction) return false; continue; }
            const at = parseReplayOffsetMsec(replay.videoOffsetTimeMsec);
            // Before the start of the stream: known, but no evidence.
            if (at === null && /^-[1-9]\d*$/.test(replay.videoOffsetTimeMsec)) continue;
            if (at === null || !Array.isArray(replay.actions)) return false;
            if (at <= startMsec) written ||= replay.actions.some(action => WRITTEN_BY_VIEWERS.some(kind => {
                const stamp = action?.addChatItemAction?.item?.[kind]?.timestampUsec;
                return typeof stamp === 'string' && /^[1-9]\d*$/.test(stamp);
            }));
        }
        return written || Number.isFinite(statedWaitMsec) &&
            Math.min(...messages.map(message => message.replayOffsetMsec)) - startMsec <= Math.min(statedWaitMsec, FIRST_ANSWER_GAP_MSEC);
    }

    function countReplayTimestampedActions(response) {
        const actions = response?.continuationContents?.liveChatContinuation?.actions;
        if (!Array.isArray(actions)) return 0;
        return actions.reduce((count, action) => count + (parseReplayOffsetMsec(action?.replayChatItemAction?.videoOffsetTimeMsec) === null ? 0 : 1), 0);
    }

    function classifySequentialContinuationProgress(requestContinuation, nextContinuation, seenContinuations) {
        if (typeof nextContinuation !== 'string' || !nextContinuation) return 'MISSING';
        if (typeof requestContinuation !== 'string' || !requestContinuation || !seenContinuations || typeof seenContinuations.has !== 'function') return 'UNKNOWN';
        if (nextContinuation === requestContinuation) return 'REPEATED';
        if (seenContinuations.has(nextContinuation)) return 'RETURNED_TO_SEEN';
        return 'ADVANCED';
    }

    function classifyReplayTemporalProgress(previousMessages, currentMessages) {
        const range = (messages) => {
            const offsets = (messages || []).map((message) => message?.replayOffsetMsec).filter(Number.isFinite);
            return offsets.length ? { minimum: Math.min(...offsets), maximum: Math.max(...offsets) } : null;
        };
        const previous = range(previousMessages);
        const current = range(currentMessages);
        if (!previous || !current) return { direction: 'UNKNOWN', coverage: 'UNKNOWN' };
        const direction = current.maximum > previous.maximum ? 'FORWARD' : current.maximum < previous.maximum ? 'BACKWARD' : 'STALLED';
        const coverage = current.minimum > previous.maximum ? 'NEWER_THAN_PRIOR' : current.maximum < previous.minimum ? 'OLDER_THAN_PRIOR' :
            current.minimum === previous.minimum && current.maximum === previous.maximum ? 'SAME_WINDOW' : 'OVERLAPS_PRIOR';
        return { direction, coverage };
    }

    function classifyReplayMessageRelation(offsetMsec, currentTimeSeconds, toleranceMsec = 250, nearFutureMsec = 10000) {
        if (!Number.isFinite(offsetMsec) || !Number.isFinite(currentTimeSeconds) || currentTimeSeconds < 0 ||
            !Number.isFinite(toleranceMsec) || toleranceMsec < 0 || !Number.isFinite(nearFutureMsec) || nearFutureMsec < toleranceMsec) return 'UNKNOWN';
        const nowMsec = currentTimeSeconds * 1000;
        if (offsetMsec < nowMsec - toleranceMsec) return 'BEFORE_CURRENT';
        if (offsetMsec <= nowMsec + toleranceMsec) return 'CURRENT_WINDOW';
        if (offsetMsec <= nowMsec + nearFutureMsec) return 'NEAR_FUTURE';
        return 'FAR_FUTURE';
    }

    function classifyReplayReadAheadHorizon(messages, currentTimeSeconds) {
        if (!Array.isArray(messages) || !Number.isFinite(currentTimeSeconds) || currentTimeSeconds < 0) return 'UNKNOWN';
        const offsets = messages.map((message) => message?.replayOffsetMsec);
        if (offsets.some((offset) => !Number.isFinite(offset))) return 'UNKNOWN';
        if (offsets.length === 0) return 'RESUME_WATER';
        const relation = classifyReplayMessageRelation(Math.max(...offsets), currentTimeSeconds);
        if (relation === 'FAR_FUTURE') return 'HIGH_WATER';
        if (['BEFORE_CURRENT', 'CURRENT_WINDOW', 'NEAR_FUTURE'].includes(relation)) return 'RESUME_WATER';
        return 'UNKNOWN';
    }

    function evaluateReplayReadAheadCadence(input = {}) {
        const required = ['deferred', 'authorityAvailable', 'authorityCurrent', 'authorityUnused', 'capabilityAllowed',
            'requestInFlight', 'activeLoop', 'lifecycleCurrent', 'targetCurrent', 'videoCurrent', 'visible',
            'adActive', 'seekActive', 'navigationPending'];
        if (required.some((key) => typeof input[key] !== 'boolean') ||
            !['HIGH_WATER', 'RESUME_WATER'].includes(input.horizon)) {
            return Object.freeze({ action: 'HOLD', reason: 'UNKNOWN' });
        }
        if (input.deferred !== true) return Object.freeze(input.horizon === 'HIGH_WATER'
            ? { action: 'DEFER', reason: 'HIGH_WATER' }
            : { action: 'ALLOW', reason: 'BELOW_HIGH_WATER' });
        if (input.horizon === 'HIGH_WATER') return Object.freeze({ action: 'WAIT', reason: 'HIGH_WATER' });
        const reason = !input.authorityAvailable ? 'AUTHORITY_MISSING' :
            (!input.authorityCurrent || !input.authorityUnused) ? 'AUTHORITY_INVALID' :
            !input.capabilityAllowed ? 'CAPABILITY' : input.requestInFlight || input.activeLoop ? 'REQUEST_ACTIVE' :
            !input.lifecycleCurrent ? 'LIFECYCLE' : !input.targetCurrent ? 'TARGET' : !input.videoCurrent ? 'OWNERSHIP' :
            !input.visible ? 'HIDDEN' : input.adActive ? 'AD' : input.seekActive ? 'SEEK' :
            input.navigationPending ? 'NAVIGATION' : 'HORIZON_RECOVERED';
        return Object.freeze(reason === 'HORIZON_RECOVERED'
            ? { action: 'RESUME', reason }
            : { action: 'HOLD', reason });
    }

    function hasReplayCurrentWindowCoverageHole(input = {}) {
        const messages = input.pendingMessages;
        if (!Array.isArray(messages) || messages.length === 0 || !Number.isFinite(input.currentTimeSeconds) ||
            !Number.isInteger(input.dueCount) || input.dueCount < 0 ||
            !Number.isInteger(input.schedulerPendingCount) || input.schedulerPendingCount < 0) return false;
        if (input.dueCount > 0 || input.schedulerPendingCount > 0) return false;
        return messages.every((message) =>
            classifyReplayMessageRelation(message?.replayOffsetMsec, input.currentTimeSeconds) === 'FAR_FUTURE'
        );
    }

    function evaluateReplayCoverageHoleRepair(input = {}) {
        const required = ['semanticHole', 'episodeSpent', 'authorityAvailable', 'authorityCurrent', 'authorityUnused',
            'capabilityAllowed', 'requestInFlight', 'reanchorActive', 'lifecycleCurrent', 'revisionCurrent',
            'targetCurrent', 'generationCurrent', 'playerTimingValid', 'mainContentOwnershipValid', 'visible',
            'seekActive', 'adActive', 'navigationPending'];
        if (required.some((key) => typeof input[key] !== 'boolean'))
            return Object.freeze({ eligible: false, decision: 'UNKNOWN' });
        const decision = !input.semanticHole ? 'NO_HOLE' : input.episodeSpent ? 'SPENT' :
            !input.authorityAvailable ? 'AUTHORITY_MISSING' : (!input.authorityCurrent || !input.authorityUnused) ? 'AUTHORITY_INVALID' :
            !input.capabilityAllowed ? 'CAPABILITY' : (input.requestInFlight || input.reanchorActive) ? 'REQUEST_ACTIVE' :
            !input.lifecycleCurrent ? 'LIFECYCLE' : !input.revisionCurrent ? 'REVISION' : !input.targetCurrent ? 'TARGET' :
            !input.generationCurrent ? 'GENERATION' : !input.playerTimingValid ? 'PLAYER_TIMING' :
            !input.mainContentOwnershipValid ? 'OWNERSHIP' : !input.visible ? 'HIDDEN' : input.seekActive ? 'SEEK' :
            input.adActive ? 'AD' : input.navigationPending ? 'NAVIGATION' : 'AUTHORIZE';
        return Object.freeze({ eligible: decision === 'AUTHORIZE', decision });
    }

    function transitionReplayCoverageHoleEpisode(state, event) {
        const current = state && typeof state.active === 'boolean' && typeof state.spent === 'boolean'
            ? state : { active: false, spent: false };
        if (event === 'HOLE_CLEARED' || event === 'INVALIDATED') return Object.freeze({ active: false, spent: false });
        if (event === 'HOLE_OBSERVED') return Object.freeze({ active: true, spent: current.active ? current.spent : false });
        if (event === 'AUTHORIZED' && current.active && !current.spent) return Object.freeze({ active: true, spent: true });
        return Object.freeze({ active: current.active, spent: current.spent });
    }

    function classifyReplayCoverageHoleRepairResult(messages, currentTimeSeconds) {
        if (!Array.isArray(messages) || messages.length === 0 || !Number.isFinite(currentTimeSeconds)) return 'INVALID';
        const relations = messages.map((message) => classifyReplayMessageRelation(message?.replayOffsetMsec, currentTimeSeconds));
        if (relations.some((relation) => relation === 'CURRENT_WINDOW' || relation === 'NEAR_FUTURE')) return 'SUCCESS';
        if (relations.every((relation) => relation === 'FAR_FUTURE')) return 'NO_PROGRESS';
        return 'INVALID';
    }

    function summarizeReplayResponseTemporalShape(messages, currentTimeSeconds, previousMessages = null) {
        if (!Array.isArray(messages) || !Number.isFinite(currentTimeSeconds)) return Object.freeze({
            responseFirstMessageRelation: 'UNKNOWN', responseLastMessageRelation: 'UNKNOWN',
            responseCoverageProgress: 'UNKNOWN', acquisitionLeadClass: 'UNKNOWN'
        });
        const offsets = messages.map((message) => message?.replayOffsetMsec).filter(Number.isFinite);
        if (offsets.length === 0) return Object.freeze({
            responseFirstMessageRelation: 'EMPTY', responseLastMessageRelation: 'EMPTY',
            responseCoverageProgress: 'UNKNOWN', acquisitionLeadClass: 'NONE'
        });
        const minimum = Math.min(...offsets);
        const maximum = Math.max(...offsets);
        const previousOffsets = Array.isArray(previousMessages)
            ? previousMessages.map((message) => message?.replayOffsetMsec).filter(Number.isFinite) : [];
        let responseCoverageProgress = 'UNKNOWN';
        if (previousOffsets.length > 0) {
            const previousMinimum = Math.min(...previousOffsets);
            const previousMaximum = Math.max(...previousOffsets);
            responseCoverageProgress = minimum > previousMaximum ? 'NEWER' : maximum < previousMinimum ? 'OLDER' :
                minimum === previousMinimum && maximum === previousMaximum ? 'SAME' :
                    minimum < previousMinimum && maximum > previousMaximum ? 'MIXED' : 'OVERLAP';
        }
        const nowMsec = currentTimeSeconds * 1000;
        return Object.freeze({
            responseFirstMessageRelation: classifyReplayMessageRelation(offsets[0], currentTimeSeconds),
            responseLastMessageRelation: classifyReplayMessageRelation(offsets[offsets.length - 1], currentTimeSeconds),
            responseCoverageProgress,
            acquisitionLeadClass: maximum <= nowMsec ? 'NONE' : classifyGapMsec(maximum - nowMsec)
        });
    }

    function createReplayGapEvidenceState() {
        return Object.freeze({
            observationPasses: 0,
            filteredBeforeStart: false,
            bridgedDue: false,
            capacityDropped: false,
            exactIdDeduped: false,
            retained: false,
            unknownDisposition: false
        });
    }

    function createReplayGapPersistenceState() {
        return Object.freeze({ acquisitionLeadConsecutive: 0, farFutureResponseConsecutive: 0 });
    }

    function updateReplayGapPersistenceState(state, responseShape) {
        if (!state || typeof state !== 'object' || !responseShape || typeof responseShape !== 'object')
            return createReplayGapPersistenceState();
        const leadFar = ['LONG_GAP', 'VERY_LONG_GAP'].includes(responseShape.acquisitionLeadClass);
        const responseFar = responseShape.responseFirstMessageRelation === 'FAR_FUTURE' &&
            responseShape.responseLastMessageRelation === 'FAR_FUTURE';
        return Object.freeze({
            acquisitionLeadConsecutive: leadFar
                ? Math.min(255, Number.isInteger(state.acquisitionLeadConsecutive) ? state.acquisitionLeadConsecutive + 1 : 1) : 0,
            farFutureResponseConsecutive: responseFar
                ? Math.min(255, Number.isInteger(state.farFutureResponseConsecutive) ? state.farFutureResponseConsecutive + 1 : 1) : 0
        });
    }

    function evaluateReplayTemporalLeadShadow(holdActive, input = {}) {
        const booleans = ['normalSequentialContext', 'lifecycleCurrent', 'targetCurrent', 'videoCurrent', 'visible',
            'adActive', 'seekActive', 'navigationPending', 'reanchorActive', 'temporalFactsKnown',
            'retainedFutureAvailable', 'acquisitionLeadPersistent', 'responseFarFuturePersistent'];
        const factsKnown = booleans.every((key) => typeof input[key] === 'boolean') &&
            Number.isInteger(input.pendingCount) && input.pendingCount >= 0 &&
            typeof input.acquisitionLeadClass === 'string' && typeof input.retainedNearestDistanceClass === 'string';
        const base = {
            shadowHoldWouldEnter: false, shadowHoldActive: holdActive === true, shadowHoldWouldResume: false,
            shadowDecision: 'NO_CHANGE', shadowBlockedReason: 'NONE', shadowEntryReason: 'NONE', shadowResumeReason: 'NONE'
        };
        if (!factsKnown || input.temporalFactsKnown !== true) {
            return Object.freeze({ ...base, shadowHoldActive: false, shadowHoldWouldResume: holdActive === true,
                shadowDecision: holdActive === true ? 'WOULD_RELEASE_UNKNOWN' : 'NO_HOLD', shadowBlockedReason: 'UNKNOWN',
                shadowResumeReason: holdActive === true ? 'UNKNOWN' : 'NONE' });
        }
        const environmentCurrent = input.normalSequentialContext && input.lifecycleCurrent && input.targetCurrent && input.videoCurrent &&
            input.visible && !input.adActive && !input.seekActive && !input.navigationPending && !input.reanchorActive;
        if (holdActive === true) {
            const resumeReason = !environmentCurrent ? 'ENVIRONMENT_CHANGED' : !input.retainedFutureAvailable ? 'FUTURE_NONE' :
                input.pendingCount <= 50 ? 'LOW_WATERMARK' :
                    ['IMMEDIATE', 'SHORT_GAP'].includes(input.retainedNearestDistanceClass) ? 'NEAR_COVERAGE' :
                        (!input.acquisitionLeadPersistent || !input.responseFarFuturePersistent) ? 'ENTRY_FACTS_CLEARED' : 'NONE';
            if (resumeReason !== 'NONE') return Object.freeze({ ...base, shadowHoldActive: false, shadowHoldWouldResume: true,
                shadowDecision: 'WOULD_RESUME', shadowResumeReason: resumeReason });
            return Object.freeze({ ...base, shadowHoldActive: true, shadowDecision: 'WOULD_HOLD' });
        }
        const entry = environmentCurrent && input.retainedFutureAvailable && input.pendingCount > 50 &&
            input.acquisitionLeadPersistent && input.responseFarFuturePersistent &&
            ['LONG_GAP', 'VERY_LONG_GAP'].includes(input.acquisitionLeadClass) &&
            ['MEDIUM_GAP', 'LONG_GAP', 'VERY_LONG_GAP'].includes(input.retainedNearestDistanceClass);
        const blockedReason = !environmentCurrent ? 'ENVIRONMENT' : !input.retainedFutureAvailable ? 'NO_FUTURE' :
            input.pendingCount <= 50 ? 'LOW_WATERMARK' : !input.acquisitionLeadPersistent ? 'LEAD_NOT_PERSISTENT' :
                !input.responseFarFuturePersistent ? 'RESPONSE_NOT_PERSISTENT' :
                    !['LONG_GAP', 'VERY_LONG_GAP'].includes(input.acquisitionLeadClass) ? 'LEAD_NOT_FAR' :
                        !['MEDIUM_GAP', 'LONG_GAP', 'VERY_LONG_GAP'].includes(input.retainedNearestDistanceClass) ? 'NEAR_COVERAGE' : 'NONE';
        return Object.freeze({ ...base, shadowHoldWouldEnter: entry, shadowHoldActive: entry,
            shadowDecision: entry ? 'WOULD_ENTER' : 'NO_HOLD', shadowBlockedReason: blockedReason,
            shadowEntryReason: entry ? 'PERSISTENT_FAR_LEAD_WITH_COVERAGE' : 'NONE' });
    }

    function updateReplayGapEvidence(state, observations, currentTimeSeconds, nearBandMsec = 10000) {
        if (!state || typeof state !== 'object' || !Array.isArray(observations) || !Number.isFinite(currentTimeSeconds) ||
            !Number.isFinite(nearBandMsec) || nearBandMsec < 0)
            return createReplayGapEvidenceState();
        const next = {
            observationPasses: Math.min(255, Number.isInteger(state.observationPasses) ? state.observationPasses + 1 : 1),
            filteredBeforeStart: state.filteredBeforeStart === true,
            bridgedDue: state.bridgedDue === true,
            capacityDropped: state.capacityDropped === true,
            exactIdDeduped: state.exactIdDeduped === true,
            retained: state.retained === true,
            unknownDisposition: state.unknownDisposition === true
        };
        for (const observation of observations) {
            const offsetMsec = observation?.replayOffsetMsec;
            if (!Number.isFinite(offsetMsec) || Math.abs(offsetMsec - currentTimeSeconds * 1000) > nearBandMsec) continue;
            if (observation?.disposition === 'FILTERED_BEFORE_START') next.filteredBeforeStart = true;
            else if (observation?.disposition === 'BRIDGED_DUE') next.bridgedDue = true;
            else if (observation?.disposition === 'CAPACITY_DROPPED') next.capacityDropped = true;
            else if (observation?.disposition === 'EXACT_ID_DEDUPED') next.exactIdDeduped = true;
            else if (observation?.disposition === 'RETAINED') next.retained = true;
            else next.unknownDisposition = true;
        }
        return Object.freeze(next);
    }

    function summarizeReplayGapOrigin(state) {
        if (!state || typeof state !== 'object' || !Number.isInteger(state.observationPasses)) return Object.freeze({
            gapBandObserved: false, gapBandObservedDisposition: 'UNKNOWN', gapOriginClass: 'UNKNOWN'
        });
        if (state.observationPasses === 0) return Object.freeze({
            gapBandObserved: false, gapBandObservedDisposition: 'UNKNOWN', gapOriginClass: 'UNKNOWN'
        });
        const dispositions = new Set();
        if (state.filteredBeforeStart === true) dispositions.add('FILTERED_BEFORE_START');
        if (state.bridgedDue === true) dispositions.add('BRIDGED_DUE');
        if (state.capacityDropped === true) dispositions.add('CAPACITY_DROPPED');
        if (state.exactIdDeduped === true) dispositions.add('EXACT_ID_DEDUPED');
        if (state.retained === true) dispositions.add('RETAINED');
        if (state.unknownDisposition === true) dispositions.add('UNKNOWN');
        if (dispositions.size === 0) return Object.freeze({
            gapBandObserved: false, gapBandObservedDisposition: 'NEVER_OBSERVED', gapOriginClass: 'SOURCE_OR_UNOBSERVED'
        });
        if (dispositions.size > 1) return Object.freeze({
            gapBandObserved: true, gapBandObservedDisposition: 'UNKNOWN', gapOriginClass: 'MIXED'
        });
        const disposition = [...dispositions][0];
        const origin = {
            FILTERED_BEFORE_START: 'FILTERED', BRIDGED_DUE: 'ALREADY_BRIDGED', CAPACITY_DROPPED: 'CAPACITY',
            EXACT_ID_DEDUPED: 'DEDUPE', RETAINED: 'RETAINED'
        }[disposition] || 'UNKNOWN';
        return Object.freeze({ gapBandObserved: true, gapBandObservedDisposition: disposition, gapOriginClass: origin });
    }

    function isNearestReplayFuturePreserved(allFuture, retainedFuture) {
        if (!Array.isArray(allFuture) || !Array.isArray(retainedFuture)) return 'UNKNOWN';
        const allOffsets = allFuture.map((message) => message?.replayOffsetMsec).filter(Number.isFinite);
        if (allOffsets.length === 0) return 'UNKNOWN';
        const retainedOffsets = retainedFuture.map((message) => message?.replayOffsetMsec).filter(Number.isFinite);
        if (retainedOffsets.length === 0) return false;
        return Math.min(...allOffsets) === Math.min(...retainedOffsets);
    }

    function classifyNearestReplayFuture(messages, currentTimeSeconds) {
        if (!Array.isArray(messages) || !Number.isFinite(currentTimeSeconds)) return 'UNKNOWN';
        if (messages.length === 0) return 'NONE';
        let nearest = Infinity;
        for (const message of messages) {
            if (!Number.isFinite(message?.replayOffsetMsec)) return 'UNKNOWN';
            nearest = Math.min(nearest, message.replayOffsetMsec);
        }
        const gapMsec = Math.max(0, nearest - currentTimeSeconds * 1000);
        if (gapMsec <= 2000) return 'IMMEDIATE';
        if (gapMsec <= 10000) return 'SHORT_GAP';
        if (gapMsec <= 30000) return 'MEDIUM_GAP';
        if (gapMsec <= 120000) return 'LONG_GAP';
        return 'VERY_LONG_GAP';
    }

    function getReplayTemporalWakeDelayMs(messages, currentTimeSeconds, startTimeSeconds, playbackRate = 1, toleranceMsec = 250) {
        if (!Array.isArray(messages) || !Number.isFinite(currentTimeSeconds) || !Number.isFinite(startTimeSeconds) ||
            !Number.isFinite(playbackRate) || playbackRate <= 0 || !Number.isFinite(toleranceMsec) || toleranceMsec < 0) return null;
        const startMsec = startTimeSeconds * 1000;
        const currentMsec = currentTimeSeconds * 1000;
        let earliestFuture = Infinity;
        for (const message of messages) {
            const offset = message?.replayOffsetMsec;
            if (!Number.isFinite(offset) || offset < startMsec - toleranceMsec) continue;
            if (offset > currentMsec + toleranceMsec) earliestFuture = Math.min(earliestFuture, offset);
        }
        if (!Number.isFinite(earliestFuture)) return null;
        return Math.max(0, Math.ceil((earliestFuture - currentMsec - toleranceMsec) / playbackRate));
    }

    function canRunReplayTemporalWakeup(input = {}) {
        return input.sequenceCurrent === true && input.generationCurrent === true && input.revisionCurrent === true &&
            input.lifecycleCurrent === true && input.targetCurrent === true && input.modeReplay === true &&
            input.visible === true && input.navigationPending === false && input.adActive === false &&
            input.seekActive === false && input.reanchorActive === false && input.singleFlightLock === false &&
            input.controlSuspended === false && input.videoCurrent === true && input.mediaPaused === false &&
            input.mediaEnded === false && input.mediaSeeking === false && input.playerTimingValid === true &&
            input.mediaTimeAdvanced === true;
    }

    function classifyReplayBufferPauseState({ paused, pendingCount, nearestFutureClass, maximumPending = 100 } = {}) {
        const validClass = ['NONE', 'IMMEDIATE', 'SHORT_GAP', 'MEDIUM_GAP', 'LONG_GAP', 'VERY_LONG_GAP', 'UNKNOWN']
            .includes(nearestFutureClass);
        if (paused !== true || !Number.isInteger(pendingCount) || pendingCount < 0 ||
            !Number.isInteger(maximumPending) || maximumPending <= 0 || !validClass) {
            return Object.freeze({ temporalState: 'UNKNOWN', futureGapWhilePaused: false, resumeBlockedByCount: false });
        }
        const temporalState = pendingCount === 0 || nearestFutureClass === 'NONE' ? 'EMPTY'
            : ['IMMEDIATE', 'SHORT_GAP'].includes(nearestFutureClass) ? 'NEAR_FUTURE_AVAILABLE'
                : ['MEDIUM_GAP', 'LONG_GAP', 'VERY_LONG_GAP'].includes(nearestFutureClass) ? 'ONLY_FAR_FUTURE'
                    : 'UNKNOWN';
        return Object.freeze({
            temporalState,
            futureGapWhilePaused: pendingCount > 0 && temporalState === 'ONLY_FAR_FUTURE',
            resumeBlockedByCount: pendingCount > Math.floor(maximumPending / 2)
        });
    }

    function evaluateReplayBufferEarlyResume({
        paused, pauseReason, pendingCount, maximumPending = 100, dueCount,
        schedulerPendingCount, nearestFutureClass, authorityAvailable, authorityCurrent,
        authorityUnused, requestInFlight, activeLoop, locked, suppressed
    } = {}) {
        if (paused !== true) return Object.freeze({ eligible: false, decision: 'NOT_PAUSED' });
        if (pauseReason !== 'COUNT_PRESSURE') return Object.freeze({ eligible: false, decision: 'UNKNOWN' });
        if (!Number.isInteger(pendingCount) || !Number.isInteger(maximumPending) || maximumPending <= 0)
            return Object.freeze({ eligible: false, decision: 'UNKNOWN' });
        if (pendingCount <= Math.floor(maximumPending / 2) || pendingCount >= maximumPending)
            return Object.freeze({ eligible: false, decision: 'COUNT_NOT_IN_RANGE' });
        if (!Number.isInteger(dueCount) || dueCount < 0) return Object.freeze({ eligible: false, decision: 'UNKNOWN' });
        if (dueCount > 0) return Object.freeze({ eligible: false, decision: 'DUE_PRESENT' });
        if (!Number.isInteger(schedulerPendingCount) || schedulerPendingCount < 0)
            return Object.freeze({ eligible: false, decision: 'UNKNOWN' });
        if (schedulerPendingCount > 0) return Object.freeze({ eligible: false, decision: 'SCHEDULER_PENDING' });
        if (!['MEDIUM_GAP', 'LONG_GAP', 'VERY_LONG_GAP'].includes(nearestFutureClass))
            return Object.freeze({ eligible: false, decision: nearestFutureClass === 'UNKNOWN' ? 'UNKNOWN' : 'NEAR_FUTURE' });
        if (authorityAvailable !== true) return Object.freeze({ eligible: false, decision: 'AUTHORITY_UNAVAILABLE' });
        if (authorityCurrent !== true || authorityUnused !== true)
            return Object.freeze({ eligible: false, decision: 'AUTHORITY_INVALID' });
        if (requestInFlight === true || activeLoop === true)
            return Object.freeze({ eligible: false, decision: 'REQUEST_IN_FLIGHT' });
        if (locked === true) return Object.freeze({ eligible: false, decision: 'LOCKED' });
        if (suppressed === true) return Object.freeze({ eligible: false, decision: 'SUPPRESSED' });
        return Object.freeze({ eligible: true, decision: 'ELIGIBLE' });
    }

    function evaluateReplayNormalResume({
        paused, pendingCount, maximumPending = 100,
        authorityAvailable, authorityCurrent, authorityUnused
    } = {}) {
        if (paused !== true) return Object.freeze({ eligible: false, reason: 'NOT_PAUSED' });
        if (!Number.isInteger(pendingCount) || pendingCount < 0 ||
            !Number.isInteger(maximumPending) || maximumPending <= 0) {
            return Object.freeze({ eligible: false, reason: 'UNKNOWN' });
        }
        if (pendingCount > Math.floor(maximumPending / 2)) {
            return Object.freeze({ eligible: false, reason: 'ABOVE_LOW_WATERMARK' });
        }
        if (authorityAvailable !== true) return Object.freeze({ eligible: false, reason: 'AUTHORITY_UNAVAILABLE' });
        if (authorityCurrent !== true || authorityUnused !== true) {
            return Object.freeze({ eligible: false, reason: 'AUTHORITY_INVALID' });
        }
        return Object.freeze({ eligible: true, reason: 'ELIGIBLE' });
    }

    function transitionReplayEarlyResumeSuppression(state, event) {
        if (!['CLEAR', 'USED_WAITING_FOR_LOW_WATERMARK'].includes(state)) return 'UNKNOWN';
        if (event === 'INVALIDATE') return 'CLEAR';
        if (event === 'EARLY_RESUME_STARTED') return 'USED_WAITING_FOR_LOW_WATERMARK';
        if (event === 'LOW_WATERMARK_REACHED') return 'CLEAR';
        if (event === 'COUNT_PRESSURE_PAUSED') return state;
        return 'UNKNOWN';
    }

    function transitionReplayRunwayDepletionEpisode(state = 'UNKNOWN', event) {
        const states = ['UNKNOWN', 'POSITIVE', 'DEPLETED_AVAILABLE', 'DEPLETED_SPENT'];
        if (!states.includes(state)) return 'UNKNOWN';
        if (event === 'INVALIDATE') return 'UNKNOWN';
        if (event === 'RUNWAY_POSITIVE') return 'POSITIVE';
        if (event === 'RUNWAY_DEPLETED') {
            if (state === 'POSITIVE') return 'DEPLETED_AVAILABLE';
            return state;
        }
        if (event === 'EARLY_RESUME_STARTED') {
            return state === 'DEPLETED_AVAILABLE' ? 'DEPLETED_SPENT' : state;
        }
        return 'UNKNOWN';
    }

    function classifyPendingCount(count, kind = 'TOTAL', maximumPending = 100) {
        if (!Number.isInteger(count) || count < 0 || !Number.isInteger(maximumPending) || maximumPending <= 0) return 'UNKNOWN';
        if (kind === 'TOTAL') {
            if (count === 0) return 'EMPTY';
            if (count <= Math.floor(maximumPending / 2)) return 'LOW_WATERMARK_OR_LESS';
            if (count < maximumPending) return 'PRESSURE_WINDOW';
            return 'CAPACITY';
        }
        if (count === 0) return 'ZERO';
        if (count === 1) return 'ONE';
        if (count <= 5) return 'FEW';
        return 'MANY';
    }

    function summarizeReplayTemporalAvailability(messages, currentTimeSeconds, dueCount = 0, maximumPending = 100) {
        if (!Array.isArray(messages) || !Number.isFinite(currentTimeSeconds) || !Number.isInteger(dueCount) || dueCount < 0)
            return Object.freeze({ known: false, totalPendingClass: 'UNKNOWN', dueCountClass: 'UNKNOWN', nearFutureCountClass: 'UNKNOWN', nearestFutureClass: 'UNKNOWN' });
        let nearFutureCount = 0;
        for (const message of messages) {
            if (!Number.isFinite(message?.replayOffsetMsec))
                return Object.freeze({ known: false, totalPendingClass: 'UNKNOWN', dueCountClass: 'UNKNOWN', nearFutureCountClass: 'UNKNOWN', nearestFutureClass: 'UNKNOWN' });
            const gap = message.replayOffsetMsec - currentTimeSeconds * 1000;
            if (gap >= 0 && gap <= 10000) nearFutureCount += 1;
        }
        return Object.freeze({
            known: true,
            totalPendingClass: classifyPendingCount(messages.length, 'TOTAL', maximumPending),
            dueCountClass: classifyPendingCount(dueCount, 'ITEMS', maximumPending),
            nearFutureCountClass: classifyPendingCount(nearFutureCount, 'ITEMS', maximumPending),
            nearestFutureClass: classifyNearestReplayFuture(messages, currentTimeSeconds)
        });
    }

    function compareReplayTemporalCoverage(before, after) {
        if (!before?.known || !after?.known) return 'UNKNOWN';
        if (before.dueCountClass === 'ZERO' && after.dueCountClass !== 'ZERO') return 'DUE_APPEARED';
        const countRank = { ZERO: 0, ONE: 1, FEW: 2, MANY: 3 };
        if ((countRank[after.nearFutureCountClass] ?? -1) > (countRank[before.nearFutureCountClass] ?? -1)) return 'NEAR_FUTURE_IMPROVED';
        const distanceRank = { IMMEDIATE: 0, SHORT_GAP: 1, MEDIUM_GAP: 2, LONG_GAP: 3, VERY_LONG_GAP: 4, NONE: 5 };
        if ((distanceRank[after.nearestFutureClass] ?? 99) < (distanceRank[before.nearestFutureClass] ?? 99)) return 'NEAREST_MOVED_CLOSER';
        if (after.nearestFutureClass === before.nearestFutureClass && after.nearFutureCountClass === before.nearFutureCountClass &&
            after.dueCountClass === before.dueCountClass) return 'NO_CHANGE';
        return 'COVERAGE_WORSENED';
    }

    function evaluateReplayTemporalStarvation(input = {}) {
        const requiredBooleans = ['bufferPaused', 'schedulerPending', 'schedulerLaunchable', 'savedSequentialAvailable',
            'savedSequentialCurrent', 'savedSequentialUnused', 'requestActive', 'lifecycleCurrent', 'visible', 'adActive',
            'seekActive', 'navigationPending'];
        if (requiredBooleans.some((key) => typeof input[key] !== 'boolean') || !Number.isInteger(input.pendingCount) ||
            !Number.isInteger(input.maximumPending) || input.maximumPending <= 0 || !Number.isInteger(input.dueCount)) {
            return Object.freeze({ known: false, observed: false, hypotheticalEligible: false, blockedReason: 'UNKNOWN' });
        }
        const blocked = input.bufferPaused !== true ? 'NOT_PAUSED' : input.pauseReason !== 'COUNT_PRESSURE' ? 'PAUSE_REASON' :
            input.pendingCount <= Math.floor(input.maximumPending / 2) ? 'LOW_WATERMARK' : input.dueCount > 0 ? 'DUE_PRESENT' :
            input.schedulerPending ? 'SCHEDULER_PENDING' : input.schedulerLaunchable ? 'SCHEDULER_LAUNCHABLE' :
            !['MEDIUM_GAP', 'LONG_GAP', 'VERY_LONG_GAP'].includes(input.nearestFutureClass) ? 'NEAR_FUTURE' :
            !input.savedSequentialAvailable ? 'AUTHORITY_UNAVAILABLE' : (!input.savedSequentialCurrent || !input.savedSequentialUnused) ? 'AUTHORITY_INVALID' :
            input.requestActive ? 'REQUEST_ACTIVE' : !input.lifecycleCurrent ? 'STALE_LIFECYCLE' : !input.visible ? 'HIDDEN' :
            input.adActive ? 'AD' : input.seekActive ? 'SEEK' : input.navigationPending ? 'NAVIGATION' : 'ELIGIBLE';
        const observed = blocked === 'ELIGIBLE';
        return Object.freeze({ known: true, observed, hypotheticalEligible: observed, blockedReason: blocked });
    }

    function mergeReplayTemporalEpisodeHistory(history = {}, observation = {}) {
        const completed = history.earlyResumeCompleted === true || observation.earlyResumeCompleted === true;
        const started = completed || history.earlyResumeStarted === true || observation.earlyResumeStarted === true;
        const attempted = started || history.earlyResumeAttempted === true || observation.earlyResumeAttempted === true;
        const observedResult = typeof observation.earlyResumeProgressResult === 'string'
            ? observation.earlyResumeProgressResult : 'UNKNOWN';
        const retainedResult = observedResult !== 'UNKNOWN' ? observedResult :
            typeof history.earlyResumeProgressResult === 'string' ? history.earlyResumeProgressResult : 'UNKNOWN';
        return Object.freeze({
            earlyResumeAttempted: attempted,
            earlyResumeStarted: started,
            earlyResumeCompleted: completed,
            earlyResumeProgressResult: retainedResult,
            earlyResumeBudgetUsed: started ? 1 : 0,
            hypotheticalRescueBudgetRemaining: started ? 1 : 2
        });
    }

    function evaluateReplayHypotheticalRescue(input = {}) {
        const booleans = ['episodeActive', 'bufferPausedNow', 'episodeEarlyResumeStarted', 'schedulerPending',
            'schedulerLaunchable', 'savedSequentialAvailable', 'savedSequentialCurrent', 'savedSequentialUnused',
            'requestActive', 'lifecycleCurrent', 'visible', 'adActive', 'seekActive', 'navigationPending'];
        if (booleans.some((key) => typeof input[key] !== 'boolean') || !Number.isInteger(input.budgetRemaining) ||
            !Number.isInteger(input.dueCount) || input.dueCount < 0) {
            return Object.freeze({ known: false, eligible: false, blockedReason: 'UNKNOWN' });
        }
        const reason = !input.episodeActive ? 'NOT_IN_EPISODE' : !input.bufferPausedNow ? 'NOT_PAUSED' :
            input.pauseReason !== 'COUNT_PRESSURE' ? 'WRONG_PAUSE_REASON' : !input.episodeEarlyResumeStarted ? 'EARLY_RESUME_NOT_USED' :
            input.budgetRemaining <= 0 ? 'BUDGET_EXHAUSTED' : input.dueCount > 0 ? 'DUE_PRESENT' :
            input.schedulerPending ? 'SCHEDULER_PENDING' : input.schedulerLaunchable ? 'SCHEDULER_LAUNCHABLE' :
            !input.savedSequentialAvailable ? 'NO_SAVED_SEQUENTIAL' : (!input.savedSequentialCurrent || !input.savedSequentialUnused) ? 'SAVED_SEQUENTIAL_INVALID' :
            input.requestActive ? 'REQUEST_ACTIVE' : !input.lifecycleCurrent ? 'STALE_LIFECYCLE' : !input.visible ? 'HIDDEN' :
            input.adActive ? 'AD' : input.seekActive ? 'SEEK' : input.navigationPending ? 'NAVIGATION' :
            !['MEDIUM_GAP', 'LONG_GAP', 'VERY_LONG_GAP'].includes(input.nearestFutureClass) ? 'TEMPORAL_COVERAGE_NOT_STARVED' : 'ELIGIBLE';
        return Object.freeze({ known: true, eligible: reason === 'ELIGIBLE', blockedReason: reason });
    }

    function authorizeReplayReadStart({
        lifecycleGeneration, bootstrapConsumedLifecycleGeneration,
        continuationOverride = '', continuationSource = 'INITIAL_WATCH',
        bufferPaused = false, savedSequentialAvailable = false
    } = {}) {
        const hasOverride = typeof continuationOverride === 'string' && continuationOverride.length > 0;
        if (hasOverride) {
            if (!['BUFFER_RESUME', 'BUFFER_EARLY_RESUME', 'PLAYER_SEEK_HANDOFF'].includes(continuationSource)) {
                return Object.freeze({ allowed: false, authorityKind: 'NONE', source: 'NONE', reason: 'INVALID_SEQUENTIAL_SOURCE' });
            }
            return Object.freeze({ allowed: true, authorityKind: 'SEQUENTIAL', source: continuationSource, reason: 'NONE' });
        }
        if (bufferPaused === true || savedSequentialAvailable === true) {
            return Object.freeze({ allowed: false, authorityKind: 'NONE', source: 'NONE', reason: 'BUFFER_REQUIRES_SAVED_SEQUENTIAL' });
        }
        if (Number.isInteger(lifecycleGeneration) && lifecycleGeneration === bootstrapConsumedLifecycleGeneration) {
            return Object.freeze({ allowed: false, authorityKind: 'NONE', source: 'NONE', reason: 'BOOTSTRAP_CONSUMED' });
        }
        return Object.freeze({ allowed: true, authorityKind: 'BOOTSTRAP', source: 'INITIAL_WATCH', reason: 'NONE' });
    }

    function countNewReplayMessageIdentities(items, seen) {
        if (!Array.isArray(items) || !seen || typeof seen.has !== 'function' || typeof seen.add !== 'function') return 0;
        let count = 0;
        for (const item of items) {
            const identity = typeof item?.id === 'string' && item.id.length > 0 ? item.id : null;
            if (identity === null || seen.has(identity)) continue;
            seen.add(identity);
            count += 1;
        }
        return count;
    }

    function finalizePlayerSeekState(state) {
        if (state && typeof state === 'object') state.inFlight = false;
        return state;
    }

    function canAcceptReplaySchema({ armed, observed, mode, armedLifecycleGeneration, currentLifecycleGeneration, armedRevision, currentRevision, responseRevision, armedTargetIdentity, currentTargetIdentity, readGeneration, currentReadGeneration, aborted, navigationPending, targetCurrent } = {}) {
        return armed === true && observed !== true && mode === 'replay' &&
            armedLifecycleGeneration === currentLifecycleGeneration &&
            armedRevision === currentRevision && responseRevision === currentRevision &&
            typeof armedTargetIdentity === 'string' && armedTargetIdentity.length > 0 && armedTargetIdentity === currentTargetIdentity &&
            readGeneration === currentReadGeneration && aborted !== true && navigationPending === false && targetCurrent === true;
    }

    function validateReplayChatReadResponse(response, sequentialAuthority = null) {
        const liveChat = response?.continuationContents?.liveChatContinuation;
        if (!liveChat || typeof liveChat !== 'object' || !Array.isArray(liveChat.actions)) return { ok: false, errorType: 'missing_replay_actions' };
        const selection = sequentialAuthority
            ? selectReplaySequentialContinuationInfo(response, sequentialAuthority.requestContinuation, sequentialAuthority.consumedContinuations)
            : { info: extractReplayContinuationInfo(response), state: 'SINGLE_UNUSED' };
        if (!selection.info) return { ok: false, errorType: selection.state === 'AMBIGUOUS_UNUSED' ? 'ambiguous_replay_continuation' : 'invalid_replay_continuation', continuationCandidateState: selection.state };
        return { ok: true, continuationInfo: selection.info, continuationCandidateState: selection.state,
            effectiveDelayMs: Math.max(selection.info.timeoutMs, LIVEFLOW_MIN_READ_DELAY_MS) };
    }

    function selectReplayDueMessages(messages, currentTimeSeconds, startTimeSeconds, toleranceMsec = 250, trace = null) {
        trace = temporalTraceStates.has(trace) ? trace : null;
        if (!Array.isArray(messages) || !Number.isFinite(currentTimeSeconds) || !Number.isFinite(startTimeSeconds)) return { due: [], pending: [] };
        const now = currentTimeSeconds * 1000;
        const start = startTimeSeconds * 1000;
        const due = [];
        const pending = [];
        let slot = 0;
        for (const message of messages) {
            const inputIndex = trace ? trace.unique[slot++] : null;
            const offset = message?.replayOffsetMsec;
            const finiteOffset = Number.isFinite(offset);
            if (!finiteOffset || offset < start - toleranceMsec) {
                if (trace) trace.mark(inputIndex, 'FILTERED', finiteOffset ? 'BEFORE_START' : 'INVALID');
                continue;
            }
            if (offset <= now + toleranceMsec) {
                due.push(message); if (trace) { trace.due.push(inputIndex); trace.mark(inputIndex, 'DUE'); }
            } else {
                pending.push(message); if (trace) trace.pending.push(inputIndex);
            }
        }
        return { due, pending };
    }

    const temporalTraces = new WeakMap();
    const temporalTraceStates = new WeakSet();
    function createReplayTemporalTrace(options) {
        const state = { state: 'READY', slots: [], unique: [], due: [], pending: [], retained: [], reason: 'NONE' };
        if (options?.reasons === true) state.reasons = [];
        state.mark = (index, outcome, reason = 'NONE') => {
            if (index >= 1024 || !Number.isSafeInteger(index) || index < 0) {
                state.state = 'UNKNOWN'; state.reason = 'TRACE_OVERFLOW'; return;
            }
            state.slots[index] = outcome;
            if (state.reasons) state.reasons[index] = reason;
        };
        const handle = Object.freeze({ snapshot: () => Object.freeze({ state: state.state, reason: state.reason,
            slots: Object.freeze(state.slots.slice()), due: Object.freeze(state.due.slice()),
            pending: Object.freeze(state.retained.slice()),
            ...(state.reasons ? { reasons: Object.freeze(state.reasons.slice()) } : {}) }) });
        temporalTraces.set(handle, state); temporalTraceStates.add(state); return handle;
    }
    function selectReplayTemporalWithTrace(messages, currentTime, startTime, maximum, handle, tolerance = 250) {
        const trace = temporalTraces.get(handle);
        if (!trace || trace.state !== 'READY') throw new TypeError('INVALID_TEMPORAL_TRACE');
        trace.state = 'RUNNING';
        try {
            const result = selectBoundedReplayDueMessages(messages, currentTime, startTime, maximum, tolerance, trace);
            if (result && trace.state === 'RUNNING') trace.state = 'COMPLETE';
            else if (!result) { trace.state = 'UNKNOWN'; trace.reason = 'INVALID_SELECTION'; }
            return result;
        } catch (error) { trace.state = 'UNKNOWN'; trace.reason = 'SELECTION_THROWN'; throw error; }
    }
    function selectBoundedReplayDueMessages(messages, currentTimeSeconds, startTimeSeconds, maximumPending, toleranceMsec = 250, trace = null) {
        trace = temporalTraceStates.has(trace) ? trace : null;
        if (!Array.isArray(messages) || !Number.isFinite(currentTimeSeconds) || !Number.isFinite(startTimeSeconds) ||
            !Number.isInteger(maximumPending) || maximumPending < 0) return null;
        const seenIds = new Set();
        const deduplicatedItems = [];
        const uniqueMessages = messages.filter((message, inputIndex) => {
            if (trace && inputIndex >= 1024) { trace.state = 'UNKNOWN'; trace.reason = 'TRACE_OVERFLOW'; trace = null; }
            const id = typeof message?.id === 'string' && message.id.length > 0 ? message.id : null;
            if (id === null) { if (trace) trace.unique.push(inputIndex); return true; }
            if (seenIds.has(id)) {
                deduplicatedItems.push(message);
                if (trace) trace.mark(inputIndex, 'DEDUPLICATED');
                return false;
            }
            seenIds.add(id);
            if (trace) trace.unique.push(inputIndex);
            return true;
        });
        const selection = selectReplayDueMessages(uniqueMessages, currentTimeSeconds, startTimeSeconds, toleranceMsec, trace);
        const orderedSlots = trace ? selection.pending.map((message, index) => ({ message, inputIndex: trace.pending[index] }))
            : selection.pending.slice();
        orderedSlots.sort((left, right) => {
            const a = trace ? left.message : left, b = trace ? right.message : right;
            return a.replayOffsetMsec - b.replayOffsetMsec;
        });
        const orderedPending = trace ? orderedSlots.map(item => item.message) : orderedSlots;
        if (trace) orderedSlots.forEach((item, index) => {
            trace.mark(item.inputIndex, index < maximumPending ? 'FUTURE' : 'CAPACITY_DROPPED');
            if (index < maximumPending) trace.retained.push(item.inputIndex);
        });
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

    function replayBatchIsEntirelyStale(messages, startTimeSeconds, toleranceMsec = 250) {
        return Array.isArray(messages) && messages.length > 0 && Number.isFinite(startTimeSeconds) &&
            messages.every((message) => Number.isFinite(message?.replayOffsetMsec) && message.replayOffsetMsec < startTimeSeconds * 1000 - toleranceMsec);
    }

    function canRestartReplayAtCurrentPosition({ mode, userEnabled, hidden, videoPresent, paused, seeking, ended, currentTime } = {}) {
        return mode === 'replay' && userEnabled === true && hidden === false && videoPresent === true &&
            paused === false && seeking === false && ended === false && Number.isFinite(currentTime) && currentTime >= 0;
    }

    function canResumeReadAfterVisibility({ visibilityState, userEnabled, stopReason, requestedLifecycleGeneration, currentLifecycleGeneration, navigationPending, targetMatched, continuationAvailable, contextAvailable, watchRootCurrent, activeLoopGeneration, requestInFlight } = {}) {
        return visibilityState === 'visible' &&
            userEnabled === true &&
            stopReason === 'visibility-hidden' &&
            requestedLifecycleGeneration === currentLifecycleGeneration &&
            navigationPending === false &&
            targetMatched === true &&
            continuationAvailable === true &&
            contextAvailable === true &&
            watchRootCurrent === true &&
            activeLoopGeneration === 0 &&
            requestInFlight === false;
    }

    const api = {
        LIVEFLOW_MIN_READ_DELAY_MS,
        LIVEFLOW_MAX_TIMER_DELAY_MS,
        ChatMessage,
        normalizeReadImageUrl,
        normalizeMessageRuns,
        normalizeSticker,
        extractChatMessagesFromResponse,
        parseReplayOffsetMsec,
        extractReplayChatMessagesFromResponse,
        extractReplayContinuationInfo,
        selectReplaySequentialContinuationInfo,
        classifyPlayerSeekContinuationPresence,
        extractPlayerSeekContinuation,
        validatePlayerSeekOffset,
        canRunPlayerSeek,
        getPlayerSeekNotSentReason,
        summarizePlayerSeekResponse,
        classifyReplayReanchorCoverage,
        summarizeReplayTargetHole,
        summarizeReplayDisplayableTargetHole,
        summarizeReplayDisplayableAccounting,
        classifyReplayInitialStartupCoverage,
        canUseFirstReplayAnswer,
        countReplayTimestampedActions,
        classifySequentialContinuationProgress,
        classifyReplayTemporalProgress,
        classifyReplayMessageRelation,
        classifyReplayReadAheadHorizon,
        evaluateReplayReadAheadCadence,
        hasReplayCurrentWindowCoverageHole,
        evaluateReplayCoverageHoleRepair,
        transitionReplayCoverageHoleEpisode,
        classifyReplayCoverageHoleRepairResult,
        summarizeReplayResponseTemporalShape,
        createReplayGapEvidenceState,
        createReplayGapPersistenceState,
        updateReplayGapPersistenceState,
        evaluateReplayTemporalLeadShadow,
        updateReplayGapEvidence,
        summarizeReplayGapOrigin,
        isNearestReplayFuturePreserved,
        classifyNearestReplayFuture,
        getReplayTemporalWakeDelayMs,
        canRunReplayTemporalWakeup,
        classifyReplayBufferPauseState,
        evaluateReplayBufferEarlyResume,
        evaluateReplayNormalResume,
        transitionReplayEarlyResumeSuppression,
        transitionReplayRunwayDepletionEpisode,
        classifyPendingCount,
        summarizeReplayTemporalAvailability,
        compareReplayTemporalCoverage,
        evaluateReplayTemporalStarvation,
        mergeReplayTemporalEpisodeHistory,
        evaluateReplayHypotheticalRescue,
        authorizeReplayReadStart,
        countNewReplayMessageIdentities,
        finalizePlayerSeekState,
        canAcceptReplaySchema,
        validateReplayChatReadResponse,
        selectReplayDueMessages,
        selectBoundedReplayDueMessages,
        replayBatchIsEntirelyStale,
        canRestartReplayAtCurrentPosition,
        extractContinuationFromResponse,
        extractContinuationInfoFromResponse,
        getContinuationTypes,
        extractInitialLiveChatContinuation,
        classifyInitialChatMode,
        classifySameTargetChatModeTransition,
        computeReplayAccountingLoss,
        REPLAY_BLANK_CAUSES,
        conserveReplayBoundary,
        computeReplayAccountingLedger,
        classifyReplayCount,
        classifyReplayBlankCause,
        compareReplayPipelinePaths,
        REPLAY_RUNTIME_EPISODE_STATES,
        classifyReplayActivity,
        classifyReplayRatio,
        firstReplayMissingBoundary,
        dominantReplayDropReason,
        createReplayRuntimeObserver,
        normalizeInternalApiContext,
        buildLiveChatReadRequest,
        summarizeLiveChatResponse,
        canAttemptOneShotRead,
        getPageRevisionState,
        canIssueSecondRead,
        getReadDelayMs,
        getReplayCoverageAwareReadDelayMs,
        validateLiveChatReadResponse,
        isSuccessfulHttpStatus,
        canStartReadLoop,
        canScheduleNextRead,
        extractWatchTargetIdentity,
        evaluateBootstrapTarget,
        canEstablishPageLifecycle,
        canReevaluatePageLifecycle,
        canSignalOwnershipReevaluation,
        canResumeReadAfterVisibility
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = { ...api, collectPins, fitLiveAnswer, fitReplayAnswer, createReplayParserTrace, extractReplayChatMessagesWithTrace, createLiveParserTrace, extractLiveChatMessagesWithTrace, createReplayTemporalTrace, selectReplayTemporalWithTrace };
    }
    global.LiveFlowChatReadCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
