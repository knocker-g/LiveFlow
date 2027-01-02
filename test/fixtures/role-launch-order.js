// Offline runs of the real Scheduler, queue, lanes, collision, density and arrival pacer with the settings of the product.
// Made up here: the clock, the comments, their widths and the start of an animation. `sources` can name an older copy to compare with.
const path = require('node:path');
const ROLES = ['owner', 'moderator', 'member', 'guest'];
// Body and header of the seven known colors, from the first to go to the last. Written here again so that a wrong table in the product shows.
const COLORS = [['red', 0xFFE62117, 0xFFD00000], ['pink', 0xFFE91E63, 0xFFC2185B], ['orange', 0xFFF57C00, 0xFFE65100], ['yellow', 0xFFFFCA28, 0xFFFFB300],
    ['green', 0xFF1DE9B6, 0xFF00BFA5], ['lightBlue', 0xFF00E5FF, 0xFF00B8D4], ['blue', 0xFF1E88E5, 0xFF1565C0]];
const colorsOf = index => index === null ? {} : { bodyBackgroundColor: COLORS[index][1], headerBackgroundColor: COLORS[index][2] };
const WIDTHS = [90, 140, 180, 260, 340, 480];

function random(seed) {
    let value = seed >>> 0;
    return () => {
        value = (value + 0x6D2B79F5) >>> 0;
        let t = Math.imul(value ^ (value >>> 15), 1 | value);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// The same comments for every compared run: `rate` a second, in one answer every `every` ms.
function makeComments({ rate, seconds, every = 2000, seed = 1, shares = { owner: .02, moderator: .06, member: .25 }, paid = .02, streams = [], stickers = 0, unknownColors = 0 }) {
    const next = random(seed), paint = random(seed + 1000), comments = [];
    for (let at = 0; at < seconds * 1000; at += every) {
        const count = Math.floor(rate * (at + every) / 1000) - Math.floor(rate * at / 1000);
        for (let i = 0; i < count; i++) {
            const pick = next();
            let role = pick < shares.owner ? 'owner' : pick < shares.owner + shares.moderator ? 'moderator'
                : pick < shares.owner + shares.moderator + shares.member ? 'member' : 'guest';
            const special = next() < paid, width = special ? 520 : WIDTHS[Math.floor(next() * WIDTHS.length)];
            const stream = streams.find(s => at >= s.from && at < s.to);
            if (stream && !special && next() < stream.share) role = stream.role;
            comments.push({ id: `c${comments.length}`, at, role, special, width,
                sticker: special && paint() < stickers, color: special && paint() >= unknownColors ? Math.floor(paint() * COLORS.length) : null });
        }
    }
    return comments;
}

function run(comments, { sources = path.join(__dirname, '../../src'), mode = 'live', surface = { width: 1280, height: 720 },
    showRole = true, showColors = true, launchFails = () => false, tail = 12000, playbackRate = 1, letterScale = 1 } = {}) {
    const load = name => require(path.join(sources, name));
    const foundations = load('scheduler-foundations.js'), pending = load('pending-selection.js'), core = load('overlay-core.js');
    const geometry = load('geometry-adapter.js'), tuningCore = load('phase5-tuning.js'), opportunity = load('opportunity-aware-density.js');
    const overlap = load('normal-overlap-policy.js'), { createSchedulerRuntime } = load('scheduler-runtime.js');
    const tuning = tuningCore.CURRENT, live = mode === 'live';
    const video = { x: 0, y: 0, ...surface }, lanePitch = tuning.lineHeight + tuning.laneGap;
    const laneCount = core.calculateLaneCount(surface.height, tuning.lineHeight, tuning.laneGap);
    let now = 0, timer = null, evaluations = 0, most = 0, ahead = false, colorAhead = false, refused = 0, inARow = 0, othersSeen = 0, asked = new Set(), oldestAsked = false;
    const waitingIds = new Set(), noPlace = new Set(), lost = new Map(), completed = new Set();
    const active = [], launches = [], events = [], facts = [], densities = {}, choices = { paid: 0, single: 0, several: 0, mixed: 0, paidSeveral: 0, paidComparable: 0, paidHigherSecond: 0 };
    const binding = { target: 'fixture', timeline: 'fixed', generation: 1 };
    const adapter = geometry.createSubtitleGeometryAdapter({ authority: geometry.createGeometryAuthority({ epsilon: 1 }),
        readGeometry: () => ({ state: 'KNOWN_EMPTY', exclusionRegions: [], capabilityAvailable: true }) });
    const streamSide = item => ['owner', 'moderator'].includes(item.payload.message.authorRole);
    const makePolicy = pending.createSpecialPreferencePolicy;
    pending.createSpecialPreferencePolicy = () => {
        const policy = makePolicy();
        return { select(candidates, ...rest) {
            const chosen = policy.select(candidates, ...rest);
            // How often there was anything to compare: several safe candidates of one period, and among the first two an author of each kind.
            const kinds = candidates.slice(0, 2).map(c => ['owner', 'moderator'].includes(c.item.payload.message.authorRole));
            choices[chosen?.item.semanticClass === 'SPECIAL' ? 'paid' : candidates.length < 2 ? 'single' : kinds[1] && !kinds[0] ? 'mixed' : 'several']++;
            const paid = candidates.filter(c => c.item.semanticClass === 'SPECIAL'), places = paid.slice(0, 2).map(c => c.item.payload.sticker ? null : c.item.payload.color);
            if (paid.length > 1) choices.paidSeveral++;
            if (paid.length > 1 && !places.includes(null)) { choices.paidComparable++; if (places[1] < places[0]) choices.paidHigherSecond++; }
            return chosen;
        } };
    };
    // Who left the queue without a launch in this step, and why.
    const news = [];
    let deepest = 0, lastLaunch = 0, longestStop = 0;
    function settle() {
        if (!news.length) return;
        const left = new Set(runtime.queue.snapshot().map(item => item.id));
        for (const id of waitingIds) if (!left.has(id)) {
            waitingIds.delete(id);
            if (!launches.some(l => l.id === id)) lost.set(id, noPlace.has(id) ? 'structural' : news.includes('overflow') ? 'overflow' : news.includes('expired') && now - enqueued.get(id) > maxAge ? 'expired' : 'saturation');
        }
        news.length = 0;
    }
    const enqueued = new Map(), maxAge = live ? core.DANMAKU_LIVE_MAX_WAIT_MS : core.DANMAKU_TARGET_DURATION_MS;
    let runtime;
    try {
        runtime = createSchedulerRuntime({ clock: () => now, generation: () => 1,
            scheduleOneShot(callback, delay) { timer = { callback, due: now + Math.max(0, Math.ceil(delay)) }; return timer; },
            cancelOneShot(value) { if (timer === value) timer = null; },
            sourceActivityBinding: () => binding, sourceActivityTime: () => now, geometryAdapter: adapter, observe: event => { events.push(event); if (DROPS[event.type]) news.push(DROPS[event.type]); },
            candidateProof(item, state, policy) {
                evaluations++; asked.add(item.payload.id);
                if (!streamSide(item)) othersSeen++;
                // No width: a card that the fit refuses.
                if (item.payload.width === null) { noPlace.add(item.payload.id); return { unrepresentableSpecial: true }; }
                const { special, width, velocity, id } = item.payload, height = special ? Math.max(68, 2 * tuning.lineHeight * letterScale) : tuning.lineHeight * letterScale;
                const activeLimit = core.calculateActiveLimit(core.countUsableLanes({ top: 0, laneCount, lanePitch, rowHeight: special ? lanePitch : height }));
                if (live && active.length >= activeLimit) return { blockedReason: 'ACTIVE_LIMIT' };
                const generated = geometry.generateDensityLaneCandidates({ videoRect: video, renderedWidth: width, renderedHeight: height,
                    actualVelocity: velocity, footprint: item.footprint, lineHeight: tuning.lineHeight, laneGap: tuning.laneGap, densityPolicy: policy,
                    laneBandFractions: tuning.laneBandFractions, interleavedAnchorStride: tuning.interleavedAnchorStride, exclusionRegions: [], special });
                const paidRows = live && !special && laneCount >= 8 && runtime.queue.snapshot().some(other =>
                    other.semanticClass === 'SPECIAL' && now - other.enqueuedAt >= 1000) ? 3 : 0;
                const stamp = list => list.filter(c => c.lane + c.laneSpan <= laneCount && c.lane >= paidRows).map(c => ({ ...c,
                    rectangle: { ...c.rectangle, snapshotAt: now / 1000, occlusionHistoryKnown: true } }));
                const ranked = tuningCore.rankDensityRescuePlacements(stamp(generated.baseCandidates), stamp(generated.interleavedCandidates),
                    stamp(generated.expansionCandidates), active, id, policy.density, false);
                if (!ranked.length) return { blockedReason: 'ACTIVE_DANMAKU_HORIZONTAL' };
                return { candidates: opportunity.select({ candidates: ranked, active, density: policy.density, config: tuning, activeLimit }).candidates, activeComments: active };
            },
            launch(payload, proof) {
                if (launchFails(payload, now)) { refused++; return false; }
                // Seen from outside: whether a streamer or moderator went before another comment that came first and could go too.
                const waiting = runtime.queue.snapshot().filter(item => !(item.releaseAt > now)), mine = waiting.findIndex(item => item.payload === payload);
                ahead = streamSide(waiting[mine]) && waiting.slice(0, mine).some(item => !streamSide(item));
                // The same for the colors: whether it went before an older paid one of a lower known color, and whether the oldest paid one was asked before.
                const paidBefore = waiting.slice(0, mine).filter(item => item.payload.special && !streamSide(item)), place = item => showColors && !item.payload.sticker ? item.payload.color : null;
                colorAhead = payload.special && !streamSide(waiting[mine]) && place(waiting[mine]) !== null && paidBefore.some(item => place(item) !== null && place(item) > place(waiting[mine]));
                oldestAsked = paidBefore.length > 0 && asked.has(paidBefore[0].payload.id);
                inARow = !streamSide(waiting[mine]) ? 0 : inARow + 1;
                if (inARow > 3 && waiting.some(item => !streamSide(item)) && othersSeen === 0) throw new Error('the others were not asked after three of the stream side');
                const record = { ...proof.rectangle, startX: proof.rectangle.x, startAt: now, id: payload.id };
                const episodes = overlap.recordEpisodes(record, active, now / 1000);
                // Seen from outside of the rules: how deep a paid card and another comment of its rows ever get into each other, now or when the first of them leaves.
                for (const other of active) if ((record.semanticClass === 'SPECIAL' || other.semanticClass === 'SPECIAL') && record.y < other.y + other.height && other.y < record.y + record.height)
                    for (const t of [0, Math.min((record.x + record.width) / record.velocity, (other.x + other.width) / other.velocity)])
                        deepest = Math.max(deepest, Math.min(record.x + record.width - record.velocity * t, other.x + other.width - other.velocity * t) - Math.max(record.x - record.velocity * t, other.x - other.velocity * t));
                record.occlusionEpisodes = episodes[0]; record.occlusionHistoryKnown = true;
                active.forEach((other, i) => { other.occlusionHistoryKnown = overlap.historyKnown(other, active.filter(a => a !== other)); other.occlusionEpisodes = episodes[i + 1]; });
                active.push(record);
                lastLaunch = now;
                launches.push({ id: payload.id, at: now, onScreen: (record.x + record.width) / record.velocity * 1000, lane: proof.lane, ahead, colorAhead, oldestAsked });
                return true;
            },
            config: { maxPendingAge: live ? core.DANMAKU_LIVE_MAX_WAIT_MS : core.DANMAKU_TARGET_DURATION_MS, retainSaturated: live,
                maxPendingCount: core.DANMAKU_MAX_RENDER_QUEUE, pendingPressureCapacity: core.DANMAKU_MAX_RENDER_QUEUE,
                scanDepth: 5, cohortMaximumItems: 5, cohortMaximumSpan: core.DANMAKU_MAX_BATCH_SPREAD_MS,
                pacing: { userBaseInterval: core.DANMAKU_DEFAULT_LAUNCH_CADENCE_MS, minimumInterval: core.DANMAKU_MIN_LAUNCH_CADENCE_MS, maximumRescueFraction: .75 },
                density: { attackThresholds: [.5, .75, .9], releaseThresholds: [.2, .35, .5], minimumAttackResidence: 2, releaseDwell: 4 },
                sourceActivity: { bandThresholdsPerSecond: [1, 2, 4], promotionResidence: 2, releaseDwell: 2 },
                collisionAllowances: tuning.collisionAllowances, normalOverlapPolicy: tuning.normalOverlapPolicy } });
    } finally { pending.createSpecialPreferencePolicy = makePolicy; }
    const pacer = core.createArrivalPacer(), due = new Map(), end = (comments.at(-1)?.at ?? 0) + tail;
    let index = 0;
    for (now = 0; now <= end; now += 10) {
        for (let i = active.length - 1; i >= 0; i--) {
            active[i].x = active[i].startX - active[i].velocity * (now - active[i].startAt) / 1000;
            if (active[i].x + active[i].width <= 0) { completed.add(active[i].id); active.splice(i, 1); }
        }
        const answer = [];
        while (index < comments.length && comments[index].at <= now) answer.push(comments[index++]);
        if (answer.length) {
            const waiting = runtime.queue.snapshot();
            const held = c => !c.special && !(showRole && ['owner', 'moderator'].includes(c.role));
            const times = live ? pacer.plan({ now, count: answer.filter(held).length, waiting: waiting.length,
                heldUntil: waiting.reduce((latest, item) => Math.max(latest, item.releaseAt ?? now), now) }) : [];
            let slot = 0;
            for (const comment of answer) {
                const releaseAt = live && held(comment) ? times[slot++] : undefined;
                const velocity = comment.width === null ? null : tuningCore.applyLengthAwareVelocity(core.calculateDanmakuSpeed({ overlayWidth: surface.width, commentWidth: comment.width,
                    targetDurationMs: core.calculateCompensatedDanmakuDuration(surface.width, comment.width) / playbackRate, minSpeed: tuning.minimumSpeed * playbackRate, maxSpeed: (comment.speedLimit ?? tuning.maximumSpeed) * playbackRate }),
                    comment.width, surface.width, tuning.lengthVelocity, (comment.speedLimit ?? tuning.maximumSpeed) * playbackRate);
                due.set(comment.id, releaseAt ?? now); enqueued.set(comment.id, now); waitingIds.add(comment.id);
                runtime.enqueue({ id: comment.id, special: comment.special, sticker: comment.sticker, color: comment.color, width: comment.width, velocity,
                    message: { authorRole: showRole ? comment.role : 'guest', colors: showColors ? colorsOf(comment.color) : {} } }, { id: comment.id, enqueuedAt: now, releaseAt, footprint: {},
                    rendererType: comment.sticker ? 'liveChatPaidStickerRenderer' : comment.special ? 'liveChatPaidMessageRenderer' : 'liveChatTextMessageRenderer' });
                facts.push({ mediaTimeMs: now, displayable: true, temporalClass: 'CURRENT_WINDOW' });
                settle();
            }
        }
        // How long nothing began although something was due.
        if (now % 100 === 0) { if (runtime.queue.snapshot().some(item => (item.releaseAt ?? 0) <= now)) longestStop = Math.max(longestStop, now - lastLaunch); else lastLaunch = now; }
        if (now % 200 === 0) runtime.observeSourceActivity({ eventBinding: binding, mediaTimeMs: now, windowStartMs: Math.max(0, now - 10000), windowEndMs: now, facts: facts.splice(0) });
        if (timer && timer.due <= now) {
            const { callback } = timer, before = launches.length; timer = null; evaluations = 0; othersSeen = 0; ahead = false; colorAhead = false; oldestAsked = false; asked.clear();
            callback();
            settle();
            most = Math.max(most, evaluations);
            if (launches.length - before > 1) throw new Error('more than one launch at one opportunity');
            densities[runtime.status().density] = (densities[runtime.status().density] || 0) + 1;
        }
    }
    const byId = new Map(comments.map(c => [c.id, c])), launched = new Map(launches.map(l => [l.id, l]));
    const left = new Set(runtime.queue.snapshot().map(item => item.id));
    const counted = type => events.filter(e => e.type === type).reduce((sum, e) => sum + e.count, 0);
    const drops = { expired: counted('STALE_PRUNED'), saturation: counted('CAPACITY_DROPPED'), overflow: counted('EMERGENCY_PENDING_DROPPED'), structural: counted('STRUCTURAL_DROPPED') };
    const summary = members => {
        const waits = members.filter(c => launched.has(c.id)).map(c => launched.get(c.id).at - due.get(c.id)).sort((a, b) => a - b);
        return { received: members.length, shown: waits.length, dropped: members.filter(c => !launched.has(c.id) && !left.has(c.id)).length,
            meanWait: waits.length ? waits.reduce((a, b) => a + b, 0) / waits.length : null,
            p95Wait: waits.length ? waits[Math.min(waits.length - 1, Math.floor(waits.length * .95))] : null };
    };
    const groups = Object.fromEntries([...ROLES, 'special'].map(key => [key, summary(comments.filter(c => (c.special ? 'special' : c.role) === key))]));
    // Super Chats by color, and the paid comments that are never compared.
    const colors = Object.fromEntries([...COLORS.map(([name], index) => [name, summary(comments.filter(c => c.special && !c.sticker && c.color === index))]),
        ['other', summary(comments.filter(c => c.special && (c.sticker || c.color === null)))]]);
    // `lost` has a reason for each comment without a launch, `completed` those whose end has left the picture.
    return { deepest, longestStop, lost, completed, due, left, launches, colorAhead: launches.filter(l => l.colorAhead).length, drops, groups, colors, densities, choices, refused, waiting: left.size, mostEvaluations: most,
        ahead: launches.filter(l => l.ahead).length, order: launches.map(l => ({ ...byId.get(l.id), launchedAt: l.at, ahead: l.ahead, colorAhead: l.colorAhead, oldestAsked: l.oldestAsked })),
        unaccounted: comments.length - launches.length - left.size - Object.values(drops).reduce((a, b) => a + b, 0) };
}
const DROPS = { STALE_PRUNED: 'expired', CAPACITY_DROPPED: 'saturation', EMERGENCY_PENDING_DROPPED: 'overflow', STRUCTURAL_DROPPED: 'structural' };
module.exports = { ROLES, COLORS, colorsOf, makeComments, run };
