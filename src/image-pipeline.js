'use strict';

const { classifyImageUrl } = require('./image-url-gate.js');
const { getImageCandidate } = require('./image-candidate.js');
const { createImageHelper, chunkNames, limits } = require('./image-helper.js');
const { createImagePermits } = require('./image-permit.js');

// Only a form that the parser is known to select may be requested. The gate also knows forms without that evidence.
const qualifiedForms = Object.freeze({
    AVATAR: Object.freeze(['MATCH_AVATAR_SINGLE_S32', 'MATCH_AVATAR_YTC_S32']),
    CUSTOM_EMOJI: Object.freeze(['MATCH_CUSTOM_EMOJI_W24_H24', 'MATCH_CUSTOM_EMOJI_W48_H48'])
});
const EMOJI = 'CUSTOM_EMOJI', AVATAR = 'AVATAR';
const ZTXT = 1 << chunkNames.indexOf('zTXt'), ICCP = 1 << chunkNames.indexOf('iCCP');
// CQ-44A. What this page may ask for. The Worker holds the same limits for all tabs together and decides; these are a second bound for one page.
// A window is [ms, requests]. Both ends of the span count, so a whole second is more than 1,000 ms apart. The windows come back with time.
const approved = Object.freeze({ flying: 2, interval: 0, windows: Object.freeze([Object.freeze([1000, 6]), Object.freeze([60000, 240]), Object.freeze([3600000, 10800])]),
    total: Infinity, bytes: Infinity });
// Files kept, and the picture memory they may take when drawn: 4 bytes for each pixel, counted apart from the files.
const retention = Object.freeze({ CUSTOM_EMOJI: Object.freeze({ resources: 700, retainedBytes: 3145728, decodedBytes: 16777216 }),
    AVATAR: Object.freeze({ resources: 2000, retainedBytes: 4194304, decodedBytes: 16777216 }) });
// Places and images that may wait for a request and for how long, and the limits of the visibility samples.
// `ahead` comments at the head of Pending may have their images asked for; such a wait ends unless it is renewed within `hold` ms.
// `keep` bounds the timing samples behind a 95th percentile. Later values still count in the average and the maximum.
const bounds = Object.freeze({ ahead: 24, hold: 3000, waiting: 256, queue: 64, wait: 1200, waitIcon: 2400, next: 2, late: 1200, unique: 4096, tick: 30000, ticks: 10, slow: 600000, failed: 2000, tries: 3, again: Object.freeze([60000, 600000]), timing: 64, fade: 160, comments: 40, together: 4, slots: 8, samples: 12, every: 500, long: 50, keep: 4096 });
const settingFor = { AVATAR: 'showAvatars', CUSTOM_EMOJI: 'emojiImages' };
const qualified = (kind, url) => qualifiedForms[kind].includes(classifyImageUrl(kind, url));
const reasons = ['DENIED', 'BUDGET', 'REPEAT', 'BUSY', 'RATE', 'RETENTION', 'WAITING', 'WAITED', 'NOT_CURRENT', 'RESPONSE',
    'NETWORK', 'DEADLINE', 'FORMAT', 'DECODE', 'ENDED', 'LOST', 'GEOMETRY', 'OTHER', 'REST', 'UNAVAILABLE'];
const counts = ['target', 'slots', 'candidates', 'unique', 'queued', 'fetched', 'received', 'decoded', 'hits', 'joined', 'first', 'later', 'attached',
    'sized', 'observed', 'entered', 'moved', 'hidden', 'emptyBox', 'clipped', 'marked',
    'rebuild', 'rebuilt_zTXt', 'rebuilt_iCCP', 'rebuilt_decoded',
    // When a place got its picture: in the launch step, or later. The edge of the comment is read once at that moment.
    // Entry is the left edge of the comment passing the right edge of the surface, where an avatar becomes visible; full entry is the whole comment inside.
    'ready_at_launch', 'attached_after_launch', 'ready_at_entry', 'attached_after_entry', 'attached_after_full_entry',
    // An emoji place that shows its text (fallback_text) or the sign (fallback_symbol, the same as marked) instead of a picture.
    'fallback_text', 'fallback_symbol', 'geometry_rejected',
    // CQ-42F. Places waiting now, places whose image failed for sure, signs shown, and places left plain because the store ended
    // (ad, background, retired owner, navigation) or the comment was no longer current. Only a sure failure shows the sign.
    'loading_wait', 'fallback_failed', 'fallback_shown', 'ended_unmarked', 'expired_unmarked', 'late_attach_avg_ms', 'late_attach_p95_ms', 'late_attach_max_ms',
    'PALETTE_8', 'PALETTE_8_TRNS', 'PALETTE_ACCEPTED', 'PALETTE_REJECTED', 'PALETTE_DECODED', 'PALETTE_ATTACHED'];
// Values of a summary that are worked out there, not counted.
// Why an image is gone or never came. `lost_` counts images, `again_` the later places that then kept their text.
const causes = ['FORMAT_ZTXT', 'FORMAT_ICCP', 'FORMAT_COLOR', 'FORMAT_OTHER', 'RESPONSE', 'NETWORK', 'DEADLINE', 'DECODE', 'EVICTED', 'INVALIDATED', 'OTHER'];
const shapes = ['SUBPIXEL', 'WIDTH', 'HEIGHT', 'BUILD'];
const details = [...causes.flatMap(name => ['lost_' + name, 'again_' + name]), ...shapes.map(name => 'shape_' + name),
    // CQ-44B. Where the wait of a place on screen ended: the shared limit, two requests on their way, the limit of this page, an ask the Worker
    // had not answered, or behind other images. waited_unseen: of these, never seen as a candidate. past_centre: came too late to be added.
    'waited_limit', 'waited_flying', 'waited_page', 'waited_worker', 'waited_turn', 'waited_unseen', 'past_centre'];
const works = ['plan', 'launch', 'arrive', 'ahead'], spans = ['wait', 'body', 'decode'];
// Totals of both kinds. `_us` and `_ms` are measured here, decoded_bytes is an estimate of 4 bytes for each pixel.
const overall = ['left', 'left_bytes', 'hour', 'hour_bytes', 'asks', 'grants', 'unused_grants', 'no_rate', 'no_budget', 'no_rest', 'budget_faults', 'peak_hour', 'decoded_peak', 'failed_images', 'again_allowed', 'body_bytes', 'charged_bytes', 'reserved_bytes', 'flying', 'peak_flying', 'peak_1s', 'peak_60s',
    'memory_reuse', 'inflight_join', 'cache_hit', 'cache_revalidated', 'cache_network', 'cache_hidden', 'cache_unknown',
    'kept', 'kept_bytes', 'emoji_kept', 'emoji_bytes', 'avatar_kept', 'avatar_bytes', 'decoded_bytes', 'waiting', 'queue', 'peak_waiting', 'peak_queue',
    'urls', 'released', 'parked', 'renewed', 'lost', 'evicted', 'peakImages', 'peakBytes', 'peakUrls', 'special', 'timers', 'listeners',
    // Candidates: put in the queue, begun with no comment on screen waiting, taken out of the queue before they began,
    // used by a comment (the one that asked, or another), and begun but not used so far with their body bytes.
    'ahead_seen', 'prefetch_asked', 'prefetch_started', 'prefetch_cancelled', 'prefetch_used', 'prefetch_used_origin', 'prefetch_used_other',
    'prefetch_unused', 'prefetch_unused_bytes',
    // Skipped work is counted, not timed. Layout reads and decodes are those of this store only, not of the renderer.
    'decode_skipped', 'measure_reused', 'layout_read_count', 'decode_request_count', 'launch_p95_us',
    ...works.flatMap(name => [name + '_n', name + '_avg_us', name + '_max_us']), 'long_tasks', ...spans.flatMap(name => [name + '_n', name + '_avg_ms', name + '_max_ms'])];

// What one Resource Timing entry proves about a request. Hidden fields read as zero, and zero proves nothing.
function cacheClass(entry) {
    const { requestStart, responseStart, transferSize: moved, encodedBodySize: body, deliveryType } = entry;
    if (!(requestStart > 0) || !(responseStart > 0) || !(body > 0) || !Number.isSafeInteger(moved) || moved < 0) return 'hidden';
    if (moved === 0) return deliveryType === 'cache' ? 'hit' : 'unclear';
    // The specification reports 300 for a confirmed stored body, and 300 more than the body for a full answer.
    return moved === 300 ? 'revalidated' : deliveryType !== 'cache' && moved >= body + 300 ? 'network' : 'unclear';
}

// One per Document. CQ-44A: images are on unless the user turned them off. There is no start by hand and no window that ends. Each
// request needs a comment of a current owner, every check of the modules before it, and a grant of the budget that all tabs share.
function createImageDiagnostic({ realm, document, api, report, validRoute, target = () => null, profile = { approved, retention } }) {
    const offers = new WeakMap();
    // How a message is laid out is chosen while it is measured, and drawing repeats that choice.
    const plans = new WeakMap();
    const { approved, retention } = profile;
    // Images that failed: how often, why, and from when one may be asked for again. A file that is refused for what it is stays refused;
    // a network fault is tried three times at most. An image that came and left the store may be asked for again like a new one.
    const failed = new Map();
    // Images in use or ready for use: exact kind and original URL, for one presentation scope.
    const store = new Map();
    // Images of comments on screen that wait a moment for a free place. Emoji go first, then the oldest.
    const queue = [];
    // Waits for comments that are still in Pending. They hold no place and draw nothing.
    const ahead = new Map();
    const unique = new Set();
    const comments = new Set();
    const watched = new Set();
    const tally = { AVATAR: {}, CUSTOM_EMOJI: {} };
    const totals = { urls: 0, released: 0, lost: 0, evicted: 0, parked: 0, renewed: 0, peakImages: 0, peakBytes: 0, peakUrls: 0, peak_waiting: 0, peak_queue: 0, memory_reuse: 0, inflight_join: 0, long_tasks: 0, special: 0,
        ahead_seen: 0, prefetch_asked: 0, prefetch_started: 0, prefetch_cancelled: 0, prefetch_used: 0, prefetch_used_origin: 0, prefetch_used_other: 0, prefetch_bytes: 0, again_allowed: 0, decoded_peak: 0,
        decode_skipped: 0, measure_reused: 0, layout_read_count: 0, decode_request_count: 0 };
    const measured = Object.fromEntries([...works, ...spans].map(name => [name, { n: 0, sum: 0, max: 0 }]));
    // Bounded samples for the 95th percentile, and the images begun for candidates only (at most the total of requests).
    const kept = { launch: [], AVATAR: [], CUSTOM_EMOJI: [] }, decoded = { AVATAR: 0, CUSTOM_EMOJI: 0 };
    // Whether the main video plays now, as the renderer sees it. Only a candidate asks; it can stop a request, never allow one.
    let playing = () => false;
    const cache = { hit: 0, revalidated: 0, network: 0, hidden: 0 }, timing = new Map();
    for (const part of Object.values(tally)) for (const name of [...counts, ...reasons, ...details]) part[name] = 0;
    // IDLE: off, or the switch is not known yet. ARMED: on. CLOSED: the page is done.
    let state = 'IDLE', helper = null, ended = false;
    // The user's switch, read from the extension storage. Unknown counts as off.
    let off = true, offKnown = false;
    // How the renderer lists the waiting comments, from the last comment drawn.
    let head = null, headTimer = null;
    let scope = null, place = null, waiting = 0, observedComments = 0, sequence = 0, anomaly = false, drained = false;
    let sampleTimer = null, pumpTimer = null, observer = null, listeners = 0, stopClocks = () => {};
    const timers = new Set();

    function note(kind, code, detail = 'NONE', a = 0, b = 0) {
        try { report('CQ42', kind, code, { detail, a, b }); } catch { /* Diagnostics have no effect. */ }
    }
    const now = () => Math.floor(realm.performance.now());
    function measure(name, value) {
        const part = measured[name];
        part.n++;
        part.sum += value;
        part.max = Math.max(part.max, value);
    }
    // Our own work in one go, in microseconds. It shows what images add to the text path.
    function timed(name, work) {
        const from = realm.performance.now();
        try { return work(); } finally {
            const spent = Math.max(0, Math.round((realm.performance.now() - from) * 1000)) || 0;
            measure(name, spent);
            if (name === 'launch' && kept.launch.length < bounds.keep) kept.launch.push(spent);
            if (spent >= bounds.long * 1000) totals.long_tasks++;
        }
    }
    function later(callback, delay) {
        const timer = realm.setTimeout(() => { timers.delete(timer); callback(); }, delay);
        timers.add(timer);
        return timer;
    }
    function cancel(timer) {
        timers.delete(timer);
        realm.clearTimeout(timer);
    }
    // ---- The switch.
    const OFF_KEY = 'cq43ImagesOff';
    function onStorage(changes, area) {
        if (area !== 'local' || !changes || !Object.hasOwn(changes, OFF_KEY)) return;
        off = changes[OFF_KEY].newValue === true; offKnown = true;
        if (off && state === 'ARMED') close('IMAGE_OFF'); else arm();
    }
    try { api.storage.onChanged.addListener(onStorage); } catch { /* The switch stays unknown: off. */ }
    try {
        api.storage.local.get(OFF_KEY).then(got => { if (!offKnown) { off = got?.[OFF_KEY] === true; offKnown = true; arm(); } }, () => { /* Unknown stays off. */ });
    } catch { /* Unknown stays off. */ }
    // On. This alone asks for nothing.
    function arm() {
        if (state !== 'IDLE' || !offKnown || off || realm.document !== document) return;
        state = 'ARMED';
        ended = false;
        drained = false;
        helper ??= createHelper();
        try { document.addEventListener?.('visibilitychange', onHidden); listeners++; } catch { /* Each use still checks the page. */ }
        observeCache();
        note('ALL', 'IMAGE_ARMED');
        // Records come often at first, then rarely.
        let next = null, ticks = 0;
        const plan = () => { next = later(() => { if (live()) { summary('TICK'); plan(); } }, ++ticks <= bounds.ticks ? bounds.tick : bounds.slow); };
        plan();
        stopClocks = () => cancel(next);
    }
    const permits = createImagePermits({ connect: name => api.runtime.connect({ name }), clock: () => realm.Date.now(), later, cancel, changed: () => pump(),
        note: (code, detail) => note('ALL', code, detail) });
    const onHidden = () => { if (document.hidden === true) rest('HIDDEN'); };
    // The popup of this extension may ask one thing: whether images are held back by failures that go on. One fixed word is the answer.
    function onAsk(message, sender, answer) {
        if (!message || typeof message !== 'object' || Reflect.ownKeys(message).join() !== 'kind' || message.kind !== 'lf-cq44-image-state-v1' ||
            sender?.id !== api.runtime.id || sender.tab || sender.url !== api.runtime.getURL('popup/popup.html')) return;
        answer({ state: live() && permits.failing() ? 'FAILING' : 'OK' });
    }
    try { api.runtime.onMessage.addListener(onAsk); } catch { /* The popup then shows the record alone. */ }

    // Reads what the page timeline says about our own requests. It asks for nothing and decides nothing.
    function observeCache() {
        try {
            const watcher = new realm.PerformanceObserver(list => {
                for (const entry of list.getEntries()) {
                    const sent = timing.get(entry.name);
                    // The page may load the same address itself. Only a fetch after ours can be ours.
                    if (sent === undefined || entry.initiatorType !== 'fetch' || !(entry.startTime >= sent)) continue;
                    timing.delete(entry.name);
                    const found = cacheClass(entry);
                    if (Object.hasOwn(cache, found)) cache[found]++;
                }
            });
            watcher.observe({ type: 'resource' });
            observer = watcher;
            listeners++;
        } catch { /* Every answer stays unknown. */ }
    }
    function unlisten() {
        if (!listeners) return;
        try { document.removeEventListener?.('visibilitychange', onHidden); } catch { /* Already closed. */ }
        try { observer?.disconnect(); } catch { /* Already closed. */ }
        observer = null;
        listeners = 0;
        timing.clear();
    }
    const live = () => state === 'ARMED';
    // The user's switch to off, or the end of the page. Spent budget does not come back by it.
    function close(code) {
        if (state !== 'ARMED') return;
        state = 'IDLE';
        ended = true;
        stopClocks();
        lose('OFF');
        unlisten();
        permits.close();
        note('ALL', code);
        summary('END');
        settle();
    }
    // After the end, images on screen leave with their comments. Then everything is released.
    function settle() {
        if (!ended || drained || comments.size) return;
        drained = true;
        if (sampleTimer !== null) { cancel(sampleTimer); sampleTimer = null; }
        summary('RELEASED');
    }
    function summary(phase) {
        sequence++;
        for (const kind of [EMOJI, AVATAR]) {
            const part = tally[kind], share = (a, b) => b ? Math.floor(100 * a / b) : 0, late = kept[kind];
            Object.assign(part, { loading_wait: waitingOf(kind), fallback_symbol: part.marked, geometry_rejected: part.GEOMETRY, late_attach_avg_ms: late.length ? Math.round(late.reduce((a, b) => a + b, 0) / late.length) : 0,
                late_attach_p95_ms: p95(late), late_attach_max_ms: late.length ? Math.max(...late) : 0 });
            send(phase, kind, { ...Object.fromEntries(Object.entries(part).filter(([name, n]) => n || !details.includes(name))), received_pct: share(part.received, part.fetched), drawable_pct: share(part.hits + part.joined, part.slots),
                attached_pct: share(part.attached, part.slots), launch_pct: share(part.ready_at_launch, part.slots), target_pct: share(part.attached, part.target) });
        }
        const { prefetch_bytes, ...shown } = totals, grants = permits.counts();
        Object.assign(shown, { prefetch_unused: totals.prefetch_started - totals.prefetch_used, prefetch_unused_bytes: prefetch_bytes });
        const net = helper.usage(), E = net.kept[EMOJI], A = net.kept[AVATAR], fetched = tally[EMOJI].fetched + tally[AVATAR].fetched;
        const values = { budget_known: grants.known ? 1 : 0, ...grants.known ? { left: Math.max(0, 10800 - grants.hour), left_bytes: Math.max(0, 50331648 - grants.hour_bytes), hour: grants.hour, hour_bytes: grants.hour_bytes } : {},
            no_busy: grants.no_busy, not_ready: grants.not_ready, ...Object.fromEntries(Object.entries(grants).filter(([name, n]) => name.startsWith('fail_') && n)),
            asks: grants.asks, grants: grants.grants, unused_grants: grants.unused, no_rate: grants.no_rate, no_budget: grants.no_budget, no_rest: grants.no_rest,
            budget_faults: grants.faults, peak_hour: net.peaks[2], failed_images: failed.size, body_bytes: net.delivered,
            charged_bytes: net.charged, reserved_bytes: net.reserved, flying: net.flying, peak_flying: net.peakFlying, peak_1s: net.peaks[0], peak_60s: net.peaks[1],
            ...Object.fromEntries(Object.entries(cache).map(([name, n]) => ['cache_' + name, n])),
            cache_unknown: fetched - cache.hit - cache.revalidated - cache.network,
            kept: E.images + A.images, kept_bytes: E.bytes + A.bytes, emoji_kept: E.images, emoji_bytes: E.bytes, avatar_kept: A.images, avatar_bytes: A.bytes,
            decoded_bytes: decodedBytes(), waiting, queue: queue.length, timers: timers.size, listeners, ...shown };
        for (const name of [...works, ...spans]) {
            const { n, sum, max } = measured[name], unit = works.includes(name) ? 'us' : 'ms';
            Object.assign(values, { [name + '_n']: n, [`${name}_avg_${unit}`]: n ? Math.round(sum / n) : 0, [`${name}_max_${unit}`]: max });
        }
        values.launch_p95_us = p95(kept.launch);
        send(phase, 'ALL', values);
    }
    // The nearest rank of the bounded sample. Zero without one.
    function p95(list) {
        if (!list.length) return 0;
        const sorted = [...list].sort((a, b) => a - b);
        return sorted[Math.ceil(sorted.length * 0.95) - 1];
    }
    function rect(node) {
        totals.layout_read_count++;
        return node.getBoundingClientRect();
    }
    function send(phase, kind, values) {
        try { report('CQ42F', phase, kind, { sequence, values }); } catch { /* Diagnostics have no effect. */ }
    }
    // Places of comments on screen that wait for their image now.
    const waitingOf = kind => [...store.values()].reduce((n, image) => n + [...image.waiting].filter(slot => !slot.prefetch && slot.kind === kind).length, 0);
    const decodedBytes = () => decoded.AVATAR + decoded.CUSTOM_EMOJI;
    // Picture memory, from the arrival to the release of the image.
    function hold(image) {
        image.held = image.width * image.height * 4;
        decoded[image.kind] += image.held;
        totals.decoded_peak = Math.max(totals.decoded_peak, decodedBytes());
    }
    function free(image) {
        decoded[image.kind] -= image.held ?? 0;
        image.held = 0;
        image.handle?.invalidate();
    }
    function trouble(kind, reason) {
        tally[kind][reason]++;
        if (anomaly || !['RESPONSE', 'NETWORK', 'DEADLINE', 'FORMAT', 'DECODE', 'GEOMETRY', 'OTHER'].includes(reason)) return;
        anomaly = true;
        summary('ANOMALY');
    }

    // ---- Images. One helper handle per image: it holds the object URL, and its release is the only release.
    const keyOf = (kind, url) => kind + ' ' + url;
    const patience = kind => kind === AVATAR ? bounds.waitIcon : bounds.wait;
    function playsNow() {
        try { return playing() === true; } catch { return false; }
    }
    function usable(slot) {
        if (slot.prefetch) {
            // A request on its way goes on. One that has not begun waits for playback.
            return state === 'ARMED' && realm.document === document && document.hidden !== true && slot.image?.scope === scope &&
                place !== null && target() === place && (slot.image.state === 'LOADING' || now() <= slot.until && playsNow()) &&
                slot.settings?.[settingFor[slot.kind]] === true && qualified(slot.kind, getImageCandidate(slot.source, slot.kind));
        }
        const { comment, kind } = slot, facts = comment.facts();
        return state === 'ARMED' && !comment.ended && realm.document === document && document.hidden !== true &&
            comment.attempt.record === comment.record && comment.attempt.scope === scope && !!comment.attempt.association?.pendingOwner &&
            facts.current === true && facts.active === true && facts.launchConfirmed === true && facts.settings?.[settingFor[kind]] === true &&
            qualified(kind, getImageCandidate(slot.source, kind));
    }
    function inspect(image, kind) {
        const current = [...image.waiting].some(usable);
        return { document: realm.document === document ? document : null, route: image.scope, record: image, kind, source: image.source,
            accepted: current, current: current && image.scope === scope && store.get(image.key) === image, active: current,
            launchConfirmed: current, settingsAllowed: current, endpointQualified: qualified(kind, getImageCandidate(image.source, kind)) };
    }
    function createHelper() {
        return createImageHelper(document, { getImageCandidate, inspect, retention, net: approved, freed: pump,
            transport: (_offline, init, url) => realm.fetch(url, init),
            now,
            setDeadline: later,
            clearDeadline: cancel,
            makeAbortController: () => new realm.AbortController(),
            createObjectURL(bytes, type, image) {
                // Only checked bytes come here. They stay with the image, so that its URL can end before it does.
                image.data = new realm.Blob([bytes], { type: type === 'JPEG' ? 'image/jpeg' : 'image/png' });
                return makeUrl(image);
            },
            revokeObjectURL(url) { realm.URL.revokeObjectURL(url); totals.released++; },
            async decode(url, _signal, size, image) {
                const element = document.createElement('img');
                element.src = url;
                totals.decode_request_count++;
                await element.decode();
                if (element.naturalWidth !== size.width || element.naturalHeight !== size.height) return false;
                Object.assign(image, { width: size.width, height: size.height });
                return true;
            },
            attach(image, url) { image.src = url; return true; },
            // The last step before the request. No outcome gives anything back.
            spend(image, kind) {
                image.lease = permits.take(kind);
                if (image.lease === null) return false;
                image.sentAt = now();
                if (failed.has(image.key)) totals.again_allowed++;
                if (observer) { timing.set(image.url, realm.performance.now()); if (timing.size > bounds.timing) timing.delete(timing.keys().next().value); }
                tally[kind].fetched++;
                note(kind, 'IMAGE_BUDGET_RESERVED', 'NONE', 10800 - permits.counts().hour);
                return true;
            },
            observe(image, step, detail, a, b) {
                if (step === 'RESPONSE_RECEIVED') { image.status = a; if (detail === 'RESPONSE_OK') tally[image.kind].received++; }
                if (step === 'CHUNKS' && detail.startsWith('CHUNKS_')) image.refused = b;
                if (step === 'BYTES') { image.bodyAt = now(); image.bytes = a; measure('body', image.bodyAt - image.sentAt); }
                if (step === 'FORMAT' && detail === 'PNG_COLOR') image.oddColor = true;
                // The last word on the format wins: a rebuilt file is checked again.
                if (step === 'FORMAT' && !detail.startsWith('DECLARED_')) image.formatOk = detail.endsWith('_ACCEPTED');
                if (step === 'COLOR' && detail.startsWith('COLOR_PALETTE_8') && !image.palette) {
                    image.palette = true;
                    tally[image.kind][detail.endsWith('_TRNS') ? 'PALETTE_8_TRNS' : 'PALETTE_8']++;
                }
                if (step === 'DECODE' && detail === 'DECODE_OK' && image.palette) tally[image.kind].PALETTE_DECODED++;
                if (step === 'REBUILD') {
                    tally[image.kind].rebuild++;
                    image.rebuilt = ['zTXt', 'iCCP'].filter(name => detail.startsWith('PNG_REBUILT_') && detail.includes(name));
                    for (const name of image.rebuilt) tally[image.kind]['rebuilt_' + name]++;
                }
                if (step === 'DECODE') measure('decode', now() - image.bodyAt);
                if (step === 'DECODE' && detail === 'DECODE_OK') {
                    tally[image.kind].decoded++;
                    if (image.rebuilt?.length) tally[image.kind].rebuilt_decoded++;
                }
                note(image.kind, 'IMAGE_' + step, detail, a, b);
            }
        });
    }
    function makeUrl(image) {
        const url = realm.URL.createObjectURL(image.data);
        totals.urls++;
        totals.peakUrls = Math.max(totals.peakUrls, totals.urls - totals.released);
        return url;
    }
    // The image of this kind that was used longest ago and that no comment shows.
    function oldest(kind) {
        let best = null;
        for (const image of store.values()) if (image.kind === kind && image.state === 'READY' && image.refs === 0 && (!best || image.used < best.used)) best = image;
        return best;
    }
    // Before a request there must be room for the largest picture, also for those on their way.
    const crowded = kind => decoded[kind] + (limits.pixels * 4) * (helper.usage().flying + 1) > (retention[kind]?.decodedBytes ?? Infinity);
    function capacity(kind) {
        const found = helper.capacity(kind);
        return !found.code && crowded(kind) ? { code: 'RETENTION', wait: 0 } : found;
    }
    // Why an image can not be asked for now, also not within the short wait, or an empty string. It changes nothing.
    function refusal(kind, key) {
        const fault = failed.get(key);
        if (fault && (fault.n >= bounds.tries || now() < fault.until)) return 'REPEAT';
        const shared = permits.wait(kind);
        if (shared.wait > patience(kind)) return ['RATE', 'BUSY', 'WORKER_NOT_READY'].includes(shared.code) ? 'RATE' : ['BUDGET', 'REST'].includes(shared.code) ? shared.code : 'UNAVAILABLE';
        const { code, wait } = capacity(kind);
        if (code === 'CLOCK') return 'OTHER';
        if (code === 'BUDGET' || code === 'RATE' && wait > patience(kind)) return code;
        if (code === 'RETENTION' && !oldest(kind)) return code;
        return queue.length >= bounds.queue ? 'WAITING' : '';
    }
    // The end of a request: what the Worker learns, and whether this image may be asked for again.
    function finished(image, code) {
        const { status = 0 } = image, came = code === 'READY' || code === 'FORMAT' || code === 'DECODE';
        const busy = code === 'RESPONSE_STATUS' && (status === 429 || status === 503);
        const weak = code === 'FETCH_FAILED' || code === 'DEADLINE' || code === 'RESPONSE_STATUS' && (status === 403 || status >= 500);
        if (image.lease !== undefined && image.lease !== null) permits.done(image.lease, busy ? 'REFUSED' : weak ? 'FAILED' : came && image.bytes ? 'OK' : 'GONE', image.bytes ?? 0);
        if (code === 'READY') { failed.delete(image.key); return; }
        // Ended from here, or never sent: that says nothing about the image.
        if (image.sentAt === undefined || code === 'STALE' || code === 'LIMIT') return;
        const n = busy || weak || code === 'RETENTION' ? (failed.get(image.key)?.n ?? 0) + 1 : bounds.tries;
        failed.delete(image.key);
        if (failed.size >= bounds.failed) failed.delete(failed.keys().next().value);
        failed.set(image.key, { n, until: now() + (bounds.again[n - 1] ?? 0), cause: 'OTHER' });
    }
    function drop(image, cause) {
        if (store.get(image.key) === image) {
            store.delete(image.key);
            // The history of failures learns why the image is gone.
            if (image.sentAt !== undefined) { tally[image.kind]['lost_' + cause]++; const fault = failed.get(image.key); if (fault) fault.cause = cause; }
        }
        image.state = 'GONE';
        if (image.refs === 0) free(image);
    }
    function enqueue(slot, url, key) {
        const image = { key, url, kind: slot.kind, source: slot.source, scope, state: 'QUEUED', handle: null, src: null, data: null,
            width: 0, height: 0, refs: 0, used: 0, resting: false, since: now(), opener: slot.comment, waiting: new Set() };
        store.set(key, image);
        queue.push(image);
        totals.peak_queue = Math.max(totals.peak_queue, queue.length);
        wait(image, slot);
    }
    function wait(image, slot) {
        if (!slot.prefetch) image.real = true;
        image.waiting.add(slot);
        slot.image = image;
        slot.until = now() + (slot.prefetch ? bounds.hold : patience(slot.kind));
        if (!slot.prefetch) stand(slot);
        waiting++;
        totals.peak_waiting = Math.max(totals.peak_waiting, waiting);
    }
    // The place of an icon without its icon. Drawn once, when the comment starts, by CSS alone.
    function stand(slot) {
        if (slot.kind !== AVATAR || !slot.box?.style) return;
        slot.box.style.background = 'radial-gradient(circle at 50% calc(50% - .1em),rgba(255,255,255,.62) .16em,transparent .185em) 0 50%/1em 1em no-repeat,' +
            'radial-gradient(ellipse .29em .2em at 50% calc(50% + .27em),rgba(255,255,255,.62) 92%,transparent) 0 50%/1em 1em no-repeat,' +
            'radial-gradient(circle .5em at 50% 50%,rgba(128,140,155,.55) 94%,transparent) 0 50%/1em 1em no-repeat';
    }
    // At which step a place on screen was when its time was over.
    function stage(kind) {
        const shared = permits.wait(kind), here = capacity(kind).code;
        return shared.wait ? shared.code === 'BUSY' ? 'waited_flying' : 'waited_limit' : here === 'BUSY' ? 'waited_flying' : here === 'RATE' ? 'waited_page' :
            permits.count(kind) ? 'waited_worker' : 'waited_turn';
    }
    // A place that waited and gets nothing keeps its text.
    function giveUp(slot, reason) {
        if (slot.prefetch) { leave(slot, false); return; }
        if (reason === 'WAITED') { tally[slot.kind][stage(slot.kind)]++; if (!slot.image.asked) tally[slot.kind].waited_unseen++; }
        slot.image.waiting.delete(slot);
        slot.image = null;
        waiting--;
        if (slot.kind === AVATAR || slot.compact) tally[slot.kind][slot.kind === AVATAR ? 'emptyBox' : 'clipped']++;
        note(slot.kind, 'IMAGE_SKIPPED', reason);
        trouble(slot.kind, reason);
        mark(slot, reason);
    }
    // A candidate is no longer wanted. A request already on its way goes on, and its data may serve a later comment.
    function leave(slot, tidy = true) {
        const mine = ahead.get(slot.message);
        if (mine?.get(slot.key) === slot) { mine.delete(slot.key); if (!mine.size) ahead.delete(slot.message); }
        const image = slot.image;
        if (!image || image.state === 'LOADING') return;
        slot.image = null;
        if (!image.waiting.delete(slot)) return;
        waiting--;
        if (tidy && image.state === 'QUEUED' && !image.waiting.size) unqueue(image, 'ENDED');
    }
    // Images for the comments at the head of Pending, at most `ahead`. Only an order seen now is used, nothing about later.
    function prefetch({ message, normalized, settings }, rank) {
        if (!message || !normalized || normalized.messageType) return;
        const wants = [];
        if (settings?.emojiImages === true) for (const run of normalized.messageRuns ?? []) if (run?.isCustomEmoji === true) wants.push([EMOJI, run]);
        if (settings?.showAvatars === true) wants.push([AVATAR, normalized]);
        let mine = ahead.get(message);
        const seen = new Set();
        for (const [kind, source] of wants) {
            const url = getImageCandidate(source, kind);
            if (url === null || !qualified(kind, url)) continue;
            const key = keyOf(kind, url), image = store.get(key), held = mine?.get(key);
            seen.add(key);
            if (held) { held.rank = rank; held.settings = settings; if (held.image?.state === 'QUEUED') held.until = now() + bounds.hold; continue; }
            if ((image && image.state !== 'QUEUED') || waiting >= bounds.waiting || (!image && refusal(kind, key))) continue;
            const slot = { kind, source, prefetch: true, message, origin: normalized.id ?? message, settings, rank, key, image: null, until: 0 };
            if (!mine) ahead.set(message, mine = new Map());
            mine.set(key, slot);
            if (image) wait(image, slot);
            else { enqueue(slot, url, key); store.get(key).asked = true; totals.prefetch_asked++; }
        }
        // An image the settings no longer want ends as a candidate.
        for (const [key, slot] of [...(mine ?? [])]) if (!seen.has(key)) leave(slot);
    }
    // A place of letter size whose image failed for sure shows a small sign of a missing picture instead of a cut text. Nothing moves.
    // While the image may still come the place stays blank. An ad, the background, the end of the store, a retired owner or a comment
    // that is no longer current leave it blank too: nothing failed there. The box keeps its accessible name (the emoji text) in all cases.
    const quietReasons = new Set(['LOST', 'NOT_CURRENT', 'ENDED']);
    let quiet = 0;
    function mark(slot, reason = 'OTHER') {
        if (slot.kind !== EMOJI || slot.marked || slot.comment?.ended && state !== 'CLOSED') return;
        if (quiet || quietReasons.has(reason)) {
            if (!slot.unmarked) { slot.unmarked = true; tally[EMOJI][quiet || reason === 'LOST' ? 'ended_unmarked' : 'expired_unmarked']++; }
            return;
        }
        // A place of text width shows its text. It is only counted.
        if (!slot.compact) { slot.marked = true; tally[EMOJI].fallback_text++; tally[EMOJI].fallback_failed++; return; }
        if (!slot.box) return;
        slot.marked = true;
        tally[EMOJI].fallback_failed++;
        try {
            // A frame with a slash: drawn by CSS in the colour of the text, no glyph, no font and no image.
            const sign = document.createElement('span');
            sign.setAttribute?.('aria-hidden', 'true');
            sign.style.cssText = 'position:absolute;left:50%;top:50%;width:.72em;height:.6em;box-sizing:border-box;transform:translate(-50%,-50%);' +
                'border:.09em solid currentColor;border-radius:.12em;opacity:.5;pointer-events:none;' +
                'background:linear-gradient(to top right,transparent calc(50% - .05em),currentColor calc(50% - .05em),currentColor calc(50% + .05em),transparent calc(50% + .05em));';
            slot.box.appendChild(sign);
            tally[EMOJI].marked++;
            tally[EMOJI].fallback_shown++;
        } catch { /* The place stays empty. */ }
    }
    // Emoji first, as before: those on screen, oldest first, then candidates. Icons: the next comments to start, so that they start with
    // their picture, then comments on screen, the last one to start first, then the other candidates, nearest the head of Pending first.
    function pick() {
        let best = null, rank = null;
        for (const one of queue) {
            const shown = [...one.waiting].some(slot => !slot.prefetch);
            const near = Math.min(...[...one.waiting].map(slot => slot.prefetch ? slot.rank : Infinity));
            const r = one.kind === EMOJI ? [0, shown ? 0 : 1, shown ? one.since : near] : near < bounds.next ? [1, 0, near] :
                shown ? [1, 1, -Math.max(...[...one.waiting].map(slot => slot.prefetch ? 0 : slot.comment.launchedAt))] : [1, 2, near];
            if (!best || r[0] - rank[0] < 0 || r[0] === rank[0] && (r[1] - rank[1] < 0 || r[1] === rank[1] && r[2] < rank[2])) { best = one; rank = r; }
        }
        return best;
    }
    // Nothing was requested for this image. A later comment may ask again.
    function unqueue(image, reason) {
        queue.splice(queue.indexOf(image), 1);
        if (image.asked && !image.real) totals.prefetch_cancelled++;
        for (const slot of [...image.waiting]) giveUp(slot, reason);
        drop(image, 'OTHER');
    }
    // One ask for each of the next images, as many as may be on their way.
    function askNext() {
        const stamps = queue.reduce((n, image) => n + (image.kind === EMOJI ? 1 : 0), 0), wanted = [Math.min(approved.flying, stamps), Math.max(0, Math.min(approved.flying - stamps, queue.length - stamps))];
        for (const [i, kind] of [EMOJI, AVATAR].entries()) while (permits.count(kind) < wanted[i] && permits.ask(kind));
    }
    // Begins what may begin now, in order. Called by a new comment, a finished request or the one timer below.
    function pump() {
        if (pumpTimer !== null) { cancel(pumpTimer); pumpTimer = null; }
        if (!queue.length || !live()) return;
        const at = now();
        for (const image of [...queue]) {
            for (const slot of [...image.waiting]) if (!usable(slot)) giveUp(slot, 'NOT_CURRENT'); else if (at > slot.until) giveUp(slot, 'WAITED');
            if (!image.waiting.size) unqueue(image, 'WAITED');
        }
        let next = Infinity;
        while (queue.length) {
            const image = pick();
            let { code, wait: rest } = capacity(image.kind), old;
            // Only an image that no comment shows may make room, the oldest of its kind first.
            while (code === 'RETENTION' && (old = oldest(image.kind))) {
                drop(old, 'EVICTED');
                totals.evicted++;
                ({ code, wait: rest } = capacity(image.kind));
            }
            if (code === 'BUSY' || code === 'RATE') { if (code === 'RATE') next = at + rest; break; }
            code ||= helper.refusal(image, image.kind);
            if (code) { unqueue(image, code === 'BUDGET' || code === 'RETENTION' ? code : code === 'ADMISSION' ? 'NOT_CURRENT' : 'OTHER'); continue; }
            if (!permits.ready(image.kind)) {
                askNext();
                const { wait: shared } = permits.wait(image.kind);
                if (shared) next = at + shared;
                break;
            }
            queue.splice(queue.indexOf(image), 1);
            image.state = 'LOADING';
            if (![...image.waiting].some(slot => !slot.prefetch)) {
                image.prefetched = true;
                // Message ids, compared here only and never written.
                image.origins = new Set([...image.waiting].map(slot => slot.origin));
                totals.prefetch_started++;
            }
            if (at > image.since) tally[image.kind].queued++;
            measure('wait', at - image.since);
            image.handle = helper.start(image, image.kind);
            // The end of a request frees its grant, so the next image may go.
            void image.handle.done.then(done => { timed('arrive', () => arrived(image, done)); pump(); }).catch(() => {});
        }
        for (const image of queue) for (const slot of image.waiting) next = Math.min(next, slot.until + 1);
        // A request that fails at once has already been here.
        if (pumpTimer !== null) { cancel(pumpTimer); pumpTimer = null; }
        if (queue.length) pumpTimer = later(() => { pumpTimer = null; pump(); }, Math.max(1, next - at));
    }
    function arrived(image, code) {
        finished(image, code);
        if (image.prefetched) totals.prefetch_bytes += image.bytes ?? 0;
        const hints = [...image.waiting].filter(slot => slot.prefetch), slots = [...image.waiting].filter(slot => !slot.prefetch);
        const held = helper.state();
        totals.peakImages = Math.max(totals.peakImages, held.retained);
        totals.peakBytes = Math.max(totals.peakBytes, held.retainedBytes);
        // A candidate still current keeps the image, as a waiting comment does. Then it is done.
        const shown = code === 'READY' && store.get(image.key) === image && image.handle.present();
        if (image.palette) tally[image.kind][image.formatOk ? 'PALETTE_ACCEPTED' : 'PALETTE_REJECTED']++;
        for (const slot of hints) { slot.image = null; const mine = ahead.get(slot.message); if (mine?.get(slot.key) === slot) { mine.delete(slot.key); if (!mine.size) ahead.delete(slot.message); } }
        waiting -= hints.length;
        image.waiting.clear();
        waiting -= slots.length;
        for (const slot of slots) slot.image = null;
        if (shown) {
            image.state = 'READY';
            image.used = now();
            hold(image);
            attach(slots.map(slot => ({ slot, image })), false);
            image.opener = null;
            return;
        }
        const format = image.refused && !(image.refused & ~(ZTXT | ICCP)) ? image.refused & ICCP ? 'FORMAT_ICCP' : 'FORMAT_ZTXT' : image.oddColor ? 'FORMAT_COLOR' : 'FORMAT_OTHER';
        // A rejected fetch does not say why. Network, CORS and redirect causes look the same here.
        note(image.kind, 'IMAGE_FALLBACK', code === 'FETCH_FAILED' ? 'FETCH_REJECTED_CAUSE_UNKNOWN' : code === 'READY' ? 'ATTACH_FAILED' : code);
        const reason = code === 'FETCH_FAILED' ? 'NETWORK' : code === 'DEADLINE' || code === 'FORMAT' || code === 'DECODE' ? code :
            code === 'STALE' || code === 'READY' ? 'LOST' : /^(RESPONSE|BODY|EMPTY|NO_STREAM)/.test(code) ? 'RESPONSE' : 'OTHER';
        drop(image, reason === 'FORMAT' ? format : reason === 'LOST' ? 'INVALIDATED' : reason);
        for (const slot of slots) { trouble(slot.kind, reason); mark(slot, reason); }
    }
    // Every image of the old scope ends. The budget stays spent.
    let endSummary = false;
    function lose(reason) {
        if (!store.size) return;
        totals.lost += store.size;
        note('ALL', 'IMAGE_STORE_ENDED', reason);
        quiet++;
        try { for (const image of [...store.values()]) if (image.state === 'QUEUED') unqueue(image, 'LOST'); else drop(image, 'INVALIDATED'); } finally { quiet--; }
        ahead.clear();
        // The screen and the last record agree: one summary right after the first end of the store (CQ-42F).
        if (!endSummary && reason !== 'CLOSED') { endSummary = true; summary('STORE_ENDED'); }
    }
    // Ads and the background: requests and waiting end, URLs that no comment shows end, checked data stays for the same video.
    function rest(reason) {
        if (!store.size) return;
        quiet++;
        try { for (const image of [...store.values()]) {
            if (image.state === 'QUEUED') unqueue(image, 'LOST');
            else if (image.state !== 'READY') { totals.lost++; drop(image, 'INVALIDATED'); } else { image.resting = true; park(image); }
        } } finally { quiet--; }
        ahead.clear();
        note('ALL', 'IMAGE_STORE_RESTS', reason);
    }
    function park(image) {
        if (!image.resting || image.refs > 0 || image.state !== 'READY' || image.src === null) return;
        image.src = null;
        if (image.handle.park()) totals.parked++; else drop(image, 'OTHER');
    }
    // Only for a comment whose launch was confirmed and that passed every check again.
    function wake(image) {
        image.resting = false;
        if (image.src !== null) return true;
        image.src = image.handle.renew(() => makeUrl(image));
        if (image.src === null) { drop(image, 'OTHER'); return false; }
        totals.renewed++;
        return true;
    }

    // ---- Comments. An emoji is drawn over its own text, an avatar in its box. Nothing moves.
    function build(slot, image, launching) {
        const { kind } = slot, element = document.createElement('img');
        // Drawn together with its place, not one frame later.
        element.decoding = 'sync';
        element.src = image.src;
        if (kind === AVATAR) {
            element.alt = '';
            element.style.cssText = 'position:absolute;left:0;top:50%;width:1em;height:1em;transform:translateY(-50%);border-radius:50%;object-fit:cover;pointer-events:none;';
            slot.box.appendChild(element);
            slot.restore = () => { slot.restore = null; element.remove(); };
        } else {
            element.alt = slot.source.alt;
            element.style.cssText = 'position:absolute;left:50%;top:50%;height:1.1em;width:auto;max-width:none;transform:translate(-50%,-50%);pointer-events:none;';
            // The place was built before the comment was measured. Only the picture is added, and the text is hidden in it.
            const { box, hold } = slot;
            hold.style.visibility = 'hidden';
            box.style.overflow = 'visible';
            box.appendChild(element);
            slot.restore = () => {
                slot.restore = null;
                element.remove();
                if (slot.compact) box.style.overflow = 'hidden'; else hold.style.visibility = '';
                mark(slot);
            };
        }
        slot.element = element;
        // A picture that comes after its comment began fades in.
        if (!launching) try { element.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: bounds.fade }); } catch { /* It is simply there. */ }
        // The first place of an object URL decodes it again and checks its size. A failure there returns the text.
        if (image.checked === image.src) { totals.decode_skipped++; return; }
        const src = image.src;
        totals.decode_request_count++;
        Promise.resolve().then(() => element.decode()).then(() => element.naturalWidth === image.width && element.naturalHeight === image.height, () => false)
            .then(fine => { if (fine) { if (image.src === src) image.checked = src; } else if (slot.restore) { detach(slot); undo(slot); trouble(kind, 'DECODE'); } }).catch(() => {});
    }
    function detach(slot) {
        slot.restore?.();
        const image = slot.image;
        slot.image = null;
        if (!image) return;
        image.refs--;
        image.used = now();
        if (image.refs === 0 && image.state === 'GONE') free(image);
        park(image);
    }
    function undo(slot) {
        tally[slot.kind].attached--;
        tally[slot.kind][slot.first ? 'first' : 'later']--;
        for (const name of ['observed', 'sized', 'entered', 'moved']) if (slot[name]) { slot[name] = false; tally[slot.kind][name]--; }
    }
    function passed(comment) {
        try { const node = comment.attempt.node, area = rect(node.parentNode); return rect(node).left < area.left + area.width / 2; } catch { return false; }
    }
    function attach(pairs, launching) {
        const groups = new Map();
        for (const pair of pairs) {
            const { slot, image } = pair;
            // A ready image grants nothing. Each place is checked again at the moment of use.
            if (store.get(image.key) !== image || !usable(slot) || !slot.box || !slot.comment.attempt.node.contains(slot.box)) { trouble(slot.kind, 'NOT_CURRENT'); mark(slot, 'NOT_CURRENT'); continue; }
            if (!launching && slot.kind === AVATAR && now() - slot.comment.launchedAt > bounds.late && passed(slot.comment)) { tally[AVATAR].past_centre++; tally[AVATAR].emptyBox++; continue; }
            if (!groups.has(slot.comment)) groups.set(slot.comment, []);
            groups.get(slot.comment).push(pair);
        }
        for (const [comment, list] of groups) {
            // The size that the renderer measured before the launch stands for the size before the images. The size after is read here.
            const node = comment.attempt.node, before = comment.size ?? rect(node);
            if (comment.size) totals.measure_reused++;
            let shape = '';
            for (const { slot, image } of list) {
                slot.image = image;
                slot.first = image.opener === comment;
                image.refs++;
                try { build(slot, image, launching); } catch { shape = 'BUILD'; }
            }
            const after = rect(node);
            const wide = Math.abs(after.width - before.width), high = Math.abs(after.height - before.height);
            if (!shape && !(wide < 1 / 64 && high < 1 / 64)) shape = !(high < 1 / 64) ? 'HEIGHT' : wide < 1 ? 'SUBPIXEL' : 'WIDTH';
            if (shape) {
                for (const { slot } of list) { detach(slot); trouble(slot.kind, 'GEOMETRY'); tally[slot.kind]['shape_' + shape]++; }
                // The number of places in this comment, and the larger change in 1/64 px.
                note(list[0].slot.kind, 'IMAGE_FALLBACK', 'GEOMETRY_' + shape, list.length, Math.min(Math.round(Math.max(wide, high) * 64) || 0, 1e6));
                continue;
            }
            // Where the comment stands as its pictures arrive. Read after the check above, with no write between.
            // The right edge comes from the renderer when it gave one, else from one read of the surface.
            let edge = comment.right;
            if (edge === null) try { const surface = node.parentNode; if (surface) edge = rect(surface).right; } catch { /* Entry stays unknown. */ }
            const known = Number.isFinite(edge), head = known ? after.left < edge - 1 / 64 : null, whole = known ? after.right <= edge + 1 / 64 : null;
            const late = launching ? 0 : Math.max(0, now() - comment.launchedAt);
            for (const { slot } of list) {
                const part = tally[slot.kind];
                part.attached++;
                part[slot.first ? 'first' : 'later']++;
                if (launching) part.ready_at_launch++;
                else { part.attached_after_launch++; if (kept[slot.kind].length < bounds.keep) kept[slot.kind].push(late); }
                if (head === false) part.ready_at_entry++; else if (head === true) part.attached_after_entry++;
                if (!launching && whole === true) part.attached_after_full_entry++;
                if (slot.image?.palette) part.PALETTE_ATTACHED++;
                if (slot.image?.prefetched && !slot.image.served) {
                    slot.image.served = true;
                    totals.prefetch_used++;
                    totals.prefetch_bytes -= slot.image.bytes ?? 0;
                    totals[slot.image.origins?.has(comment.message?.id ?? comment.message) ? 'prefetch_used_origin' : 'prefetch_used_other']++;
                }
                note(slot.kind, 'IMAGE_ATTACHED', 'GEOMETRY_SAME');
            }
            watch(comment);
        }
    }
    function end(comment) {
        if (comment.ended) return;
        comment.ended = true;
        comments.delete(comment);
        watched.delete(comment);
        for (const slot of comment.slots) {
            const image = slot.image;
            if (!image) continue;
            if (image.waiting.delete(slot)) {
                slot.image = null;
                waiting--;
                trouble(slot.kind, 'ENDED');
                if (image.state === 'QUEUED' && !image.waiting.size) unqueue(image, 'ENDED');
                // The check of the helper would stop it at the next step. Stop it now.
                if (image.state === 'LOADING' && ![...image.waiting].some(usable)) image.handle?.invalidate();
            } else detach(slot);
        }
        settle();
    }

    // ---- Visibility. A few comments, a few looks each. The answers are counted and used for nothing else.
    function watch(comment) {
        if (watched.has(comment) || comment.looked || observedComments >= bounds.comments || watched.size >= bounds.together) return;
        comment.looked = true;
        observedComments++;
        comment.looks = 0;
        comment.seen = comment.slots.filter(slot => slot.restore).slice(0, bounds.slots);
        for (const slot of comment.seen) { slot.observed = true; tally[slot.kind].observed++; }
        watched.add(comment);
        sampleTimer ??= later(sample, bounds.every);
    }
    function sample() {
        sampleTimer = null;
        for (const comment of [...watched]) {
            try { look(comment); } catch { comment.looks = bounds.samples; }
            if (++comment.looks >= bounds.samples || comment.seen.every(slot => slot.moved || !slot.restore)) watched.delete(comment);
        }
        if (watched.size) sampleTimer = later(sample, bounds.every);
    }
    function look(comment) {
        const surface = comment.attempt.node.parentNode;
        if (!surface || document.hidden === true) return;
        const area = rect(surface);
        for (const slot of comment.seen) {
            const { element } = slot, part = tally[slot.kind];
            if (!slot.restore || element.isConnected !== true) continue;
            const box = rect(element);
            if (!slot.sized && box.width >= 8 && box.height >= 8 && element.naturalWidth > 0 && element.naturalHeight > 0) { slot.sized = true; part.sized++; }
            let shown = true;
            for (let n = element, i = 0; n && i < 8; n = n.parentNode, i++) {
                const style = realm.getComputedStyle(n);
                if (style.display === 'none' || style.visibility === 'hidden' && n === element || Number(style.opacity) === 0) shown = false;
                if (n === surface) break;
            }
            if (!shown) { if (!slot.unseen) { slot.unseen = true; part.hidden++; } continue; }
            if (!slot.sized) continue;
            const inside = box.left >= area.left - 1 && box.right <= area.right + 1 && box.top >= area.top - 1 && box.bottom <= area.bottom + 1;
            if (!inside) continue;
            if (!slot.entered) { slot.entered = true; slot.from = box; part.entered++; }
            else if (!slot.moved && slot.from.left - box.left >= 8 && Math.abs(slot.from.top - box.top) < 1) { slot.moved = true; part.moved++; }
        }
    }

    function lookAhead() {
        if (!live() || !head || document.hidden === true || place === null || target() !== place || !playsNow()) return;
        timed('ahead', () => {
            const items = (head() ?? []).slice(0, bounds.ahead);
            // Comments seen at the head, summed over attempts. It shows how often Pending held any.
            totals.ahead_seen += items.length;
            const wanted = new Set(items.map(item => item?.message).filter(Boolean));
            // Candidates that left the head end now. Those that stay are renewed below.
            for (const [message, mine] of [...ahead]) if (!wanted.has(message)) for (const slot of [...mine.values()]) leave(slot);
            items.forEach((item, rank) => { if (item) prefetch(item, rank); });
            pump();
        });
    }
    const noPlan = Object.freeze({ avatar: false, reason: 'NOT_CURRENT', compact: () => false, framed: () => false });
    function choose(message, normalized, settings) {
        let chosen = noPlan;
        if (!normalized.messageType && live() && document.hidden !== true) {
            // Images of the video before are of no use here, but a place still gets its final structure.
            const here = place === null || target() === place;
            const fit = new Set(), framed = new Set();
            for (const run of settings?.emojiImages === true ? normalized.messageRuns ?? [] : []) {
                const url = run?.isCustomEmoji === true ? getImageCandidate(run, EMOJI) : null;
                if (url === null || !qualified(EMOJI, url)) continue;
                framed.add(url);
                if (!here) continue;
                // Ready, on its way, or one that may be asked for now. An image that can not come keeps the width of its text.
                const known = store.get(keyOf(EMOJI, url))?.state;
                if (known === 'READY' || known === 'QUEUED' || known === 'LOADING' || !known && refusal(EMOJI, keyOf(EMOJI, url)) === '') fit.add(url);
            }
            let reason = here ? 'DENIED' : 'NOT_CURRENT';
            const photo = here && settings?.showAvatars === true ? getImageCandidate(normalized, AVATAR) : null;
            if (photo !== null && qualified(AVATAR, photo)) reason = store.has(keyOf(AVATAR, photo)) ? '' : refusal(AVATAR, keyOf(AVATAR, photo));
            chosen = Object.freeze({ avatar: photo !== null && (reason === '' || reason === 'RATE'), reason, compact: run => run.isCustomEmoji === true && fit.has(run.url),
                framed: run => run.isCustomEmoji === true && framed.has(run.url) });
        }
        plans.set(message, chosen);
        return chosen;
    }
    function show(attempt, facts, offer) {
        const { message, slots, plan } = offer;
        if (message.messageType) { totals.special += slots.filter(({ run }) => run?.isCustomEmoji === true).length; return; }
        const settings = facts().settings, comment = { attempt, record: attempt.record, facts, slots: [], ended: false, looked: false, size: offer.size ?? null, right: offer.right ?? null, message, launchedAt: now() };
        for (const { run, box, hold, compact, avatar } of slots) {
            if (avatar) comment.avatar = { kind: AVATAR, comment, source: message, box: avatar };
            else if (run?.isCustomEmoji === true) comment.slots.push({ kind: EMOJI, comment, source: run, box: box ?? null, hold, compact });
        }
        const list = [...comment.slots];
        if (message.authorPhoto && settings?.showAvatars === true) list.push(comment.avatar ?? { kind: AVATAR, comment, source: message, box: null });
        if (comment.avatar) comment.slots.push(comment.avatar);
        if (!list.length) return;
        for (const slot of list) tally[slot.kind].slots++;
        const facing = target();
        if (facts().current === true && (attempt.scope !== scope || facing !== place)) {
            // The same video may go on in a new scope. Anything else, also an unknown video, starts without images.
            if (facing && facing === place) rest('SCOPE'); else lose('SCOPE');
            scope = attempt.scope;
            place = facing;
        }
        comments.add(comment);
        attempt.image = { release: () => end(comment) };
        const pairs = [];
        for (const slot of list) {
            const { kind } = slot, url = getImageCandidate(slot.source, kind);
            note(kind, 'IMAGE_SOURCE_ACCEPTED');
            if (url === null || !qualified(kind, url)) {
                note(kind, 'IMAGE_URL_DENIED', classifyImageUrl(kind, kind === AVATAR ? message.authorPhoto : slot.source.url));
                trouble(kind, 'DENIED');
                continue;
            }
            tally[kind].candidates++;
            if (unique.size < bounds.unique && !unique.has(keyOf(kind, url))) { unique.add(keyOf(kind, url)); tally[kind].unique++; }
            note(kind, 'IMAGE_URL_ALLOWED', classifyImageUrl(kind, url));
            if (!usable(slot)) { trouble(kind, 'NOT_CURRENT'); mark(slot, 'NOT_CURRENT'); continue; }
            const key = keyOf(kind, url), image = store.get(key);
            let refused = '';
            if (kind === AVATAR && !slot.box) refused = plan?.reason || 'NOT_CURRENT';
            else if (!slot.box) refused = 'NOT_CURRENT';
            else if (image?.state === 'READY') { if (wake(image)) { tally[kind].hits++; totals.memory_reuse++; pairs.push({ slot, image }); } else refused = 'OTHER'; } else if (waiting >= bounds.waiting) refused = 'WAITING';
            else {
                refused = image ? '' : refusal(kind, key);
                if (!refused) { tally[kind].joined++; if (image) { totals.inflight_join++; wait(image, slot); } else enqueue(slot, url, key); }
                else if (kind === AVATAR || slot.compact) { tally[kind][kind === AVATAR ? 'emptyBox' : 'clipped']++; stand(slot); }
            }
            if (!refused) continue;
            note(kind, 'IMAGE_SKIPPED', refused);
            trouble(kind, refused);
            mark(slot, refused);
            if (refused === 'REPEAT') tally[kind]['again_' + failed.get(key).cause]++;
        }
        // What is ready goes first, so that making room can not take it away.
        attach(pairs, true);
        pump();
        // A comment that is already gone will not report its end.
        if (facts().active !== true) end(comment);
    }

    return Object.freeze({
        // Measuring chooses the layout from what is ready at that moment. Drawing repeats the last choice.
        plan(message, normalized, settings, measuring) {
            if (!measuring) return plans.get(message) ?? noPlan;
            return state === 'ARMED' ? timed('plan', () => choose(message, normalized, settings)) : choose(message, normalized, settings);
        },
        offer(node, message, slots, plan) {
            if (state === 'ARMED' && node) offers.set(node, { message, slots, plan });
        },
        // The size the renderer read for this node before its launch. Only a size of the node offered here is kept.
        // `surface` is the area the comment enters from its right edge, read by the renderer at the same moment. It saves a read later.
        measured(node, rect, surface) {
            const offer = state === 'ARMED' && node ? offers.get(node) : null;
            if (offer && rect && Number.isFinite(rect.width) && Number.isFinite(rect.height)) offer.size = { width: rect.width, height: rect.height };
            const right = surface ? surface.left + surface.width : NaN;
            if (offer && Number.isFinite(right)) offer.right = right;
        },
        // A comment that was admitted. Its image places are counted, whether or not it is drawn later. Nothing is asked for.
        admitted(message, settings) {
            if (state !== 'ARMED' || !message || message.messageType) return;
            if (settings?.emojiImages === true) for (const run of message.messageRuns ?? []) if (run?.isCustomEmoji === true) tally[EMOJI].target++;
            if (settings?.showAvatars === true && message.authorPhoto) tally[AVATAR].target++;
            // New comments wait now. One look at the head of Pending, after all comments of this answer are in.
            if (head && headTimer === null) headTimer = later(() => { headTimer = null; lookAhead(); }, 0);
        },
        // The head of Pending as the renderer sees it now: each item gives message, normalized and settings. Read only when armed.
        // `plays` tells whether the main video plays now. Without it no candidate begins.
        ahead(list, plays) {
            playing = typeof plays === 'function' ? plays : () => false;
            head = list;
            lookAhead();
        },
        // Called after the queue confirmed this exact launch. The animation already runs.
        launched(attempt, facts) {
            const offer = offers.get(attempt.node);
            if (!offer || !live()) return;
            timed('launch', () => show(attempt, facts, offer));
        },
        // Ads, navigation, a hidden display and a retired owner end the images. The comments end on their own path.
        lost(reason) { if (reason === 'AD') rest(reason); else lose(reason); },
        dispose() {
            try { api.runtime.onMessage.removeListener(onAsk); } catch { /* Already gone. */ }
            try { api.storage.onChanged.removeListener(onStorage); } catch { /* Already closed. */ }
            unlisten();
            stopClocks();
            if (headTimer !== null) { cancel(headTimer); headTimer = null; }
            head = null;
            state = 'CLOSED';
            lose('CLOSED');
            for (const comment of [...comments]) end(comment);
            if (pumpTimer !== null) { cancel(pumpTimer); pumpTimer = null; }
            permits.close();
            failed.clear();
            unique.clear();
        }
    });
}

module.exports = Object.freeze({createImageDiagnostic});
