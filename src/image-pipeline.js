'use strict';

const { classifyImageUrl } = require('./image-url-gate.js');
const { getImageCandidate } = require('./image-candidate.js');
const { createMissingSign } = require('./missing-image.js');
const { createImageHelper, limits } = require('./image-helper.js');
const { createImagePermits } = require('./image-permit.js');
const { STORAGE_KEY, normalizeSettings } = require('./settings-core.js');

// Only a form that the parser is known to select may be requested. The gate also knows forms without that evidence.
const qualifiedForms = Object.freeze({
    AVATAR: Object.freeze(['MATCH_AVATAR_SINGLE_S32', 'MATCH_AVATAR_YTC_S32']),
    CUSTOM_EMOJI: Object.freeze(['MATCH_CUSTOM_EMOJI_W24_H24', 'MATCH_CUSTOM_EMOJI_W48_H48'])
});
const EMOJI = 'CUSTOM_EMOJI', AVATAR = 'AVATAR';
// What this page may ask for. The Worker holds the same limits for all tabs together and decides; these are a second bound for one page.
// A window is [ms, requests]. Both ends of the span count, so a whole second is more than 1,000 ms apart. The windows come back with time.
const approved = Object.freeze({ flying: 2, interval: 0, windows: Object.freeze([Object.freeze([1000, 6]), Object.freeze([60000, 240]), Object.freeze([3600000, 10800])]),
    total: Infinity, bytes: Infinity });
// Files kept, and the picture memory they may take when drawn: 4 bytes for each pixel, counted apart from the files.
const retention = Object.freeze({ CUSTOM_EMOJI: Object.freeze({ resources: 700, retainedBytes: 3145728, decodedBytes: 16777216 }),
    AVATAR: Object.freeze({ resources: 2000, retainedBytes: 4194304, decodedBytes: 16777216 }) });
// Places and images that may wait for a request, and for how long.
// `ahead` comments at the head of Pending may have their images asked for; such a wait ends unless it is renewed within `hold` ms.
const bounds = Object.freeze({ ahead: 24, hold: 3000, waiting: 256, queue: 64, wait: 1200, waitIcon: 2400, next: 2, late: 1200, failed: 2000, tries: 3, again: Object.freeze([60000, 600000]), fade: 160 });
const settingFor = { AVATAR: 'showAvatars', CUSTOM_EMOJI: 'emojiImages' };
// Whose member emoji come as pictures: those of a usual comment and of the text of a Super Chat. Icons stay with usual comments, and a
// Super Sticker has neither.
const hasEmoji = ({ messageType }) => !messageType || messageType === 'superChat';
const hasIcon = ({ messageType }) => !messageType;
const qualified = (kind, url) => qualifiedForms[kind].includes(classifyImageUrl(kind, url));
// One per Document. Member emoji always come as pictures, icons unless the user turned them off. Each request needs a comment of a current owner, every check of the
// modules before it, and a grant of the budget that all tabs share. `status` gets one fixed word when images rest or cannot come.
function createImagePipeline({ realm, document, api, status = () => {}, target = () => null }) {
    const offers = new WeakMap();
    // How a message is laid out is chosen while it is measured, and drawing repeats that choice.
    const plans = new WeakMap();
    // Comments that are shown from the memory of the page: only pictures that are here already, and nothing is asked for.
    const still = new WeakSet();
    // Images that failed: how often, why, and from when one may be asked for again. A file that is refused for what it is stays refused;
    // a network fault is tried three times at most. An image that came and left the store may be asked for again like a new one.
    const failed = new Map();
    // Images in use or ready for use: exact kind and original URL, for one presentation scope.
    const store = new Map();
    // Images of comments on screen that wait a moment for a free place. Emoji go first, then the oldest.
    const queue = [];
    // Waits for comments that are still in Pending. They hold no place and draw nothing.
    const ahead = new Map();
    const comments = new Set();
    const decoded = { AVATAR: 0, CUSTOM_EMOJI: 0 };
    // Whether the main video plays now, as the renderer sees it. Only a candidate asks; it can stop a request, never allow one.
    let playing = () => false;
    // ARMED: images may be asked for. CLOSED: the page is done.
    let state = 'IDLE', helper = null;
    // The user's switch for icons, read from the extension storage. Unknown counts as off: an icon the user does not want is never asked for.
    let icons = false, iconsKnown = false;
    // How the renderer lists the waiting comments, from the last comment drawn.
    let head = null, headTimer = null;
    let scope = null, place = null, waiting = 0;
    let pumpTimer = null, listening = false;
    // What the viewer may ask for in the popup: how many requests of this page began and how they ended, the bytes that came, and the last
    // failure. Numbers and fixed words only. Nothing is decided by them, nothing is stored or sent, and they end with the page.
    const told = { started: 0, ready: 0, stopped: 0, bytes: 0, unsized: 0, faults: { TIMEOUT: 0, NETWORK: 0, BUSY: 0, REFUSED: 0, ANSWER: 0, FORMAT: 0, OTHER: 0 }, last: '', at: 0 };
    function note(image, code, busy, weak) {
        if (image.sentAt === undefined) return;
        if (Number.isSafeInteger(image.bytes)) told.bytes += image.bytes; else told.unsized++;
        if (code === 'READY') { told.ready++; return; }
        // Ended by this page: another video, an ad, a comment that is gone.
        if (code === 'STALE' || code === 'LIMIT') { told.stopped++; return; }
        told.last = busy ? 'BUSY' : code === 'DEADLINE' ? 'TIMEOUT' : code === 'FETCH_FAILED' ? 'NETWORK' : weak ? 'REFUSED' :
            /^(RESPONSE|BODY|EMPTY|NO_STREAM)/.test(code) ? 'ANSWER' : code === 'FORMAT' || code === 'DECODE' ? 'FORMAT' : 'OTHER';
        told.at = now();
        told.faults[told.last]++;
    }

    const now = () => Math.floor(realm.performance.now());
    const later = (callback, delay) => realm.setTimeout(callback, delay);
    const cancel = timer => realm.clearTimeout(timer);
    // ---- The switch for icons. Off takes back every icon that has not come yet; emoji and what is already drawn go on.
    function decide(stored) {
        icons = normalizeSettings(stored).showAvatars;
        iconsKnown = true;
        if (icons || !live()) return;
        for (const image of [...store.values()]) {
            if (image.kind !== AVATAR) continue;
            if (image.state === 'QUEUED') unqueue(image, 'ENDED');
            // A request on its way ends in the usual way: it is reported, and its charge stays.
            else if (image.state === 'LOADING') image.handle?.invalidate();
        }
    }
    function onStorage(changes, area) {
        if (area === 'local' && changes && Object.hasOwn(changes, STORAGE_KEY)) decide(changes[STORAGE_KEY].newValue);
    }
    function read() {
        try {
            // A change that came first is newer than this read.
            api.storage.local.get([STORAGE_KEY]).then(got => { if (!iconsKnown && state !== 'CLOSED') decide(got?.[STORAGE_KEY]); }, () => { /* Unknown stays off. */ });
        } catch { /* Unknown stays off. */ }
    }
    // Whether the settings want a picture of this kind now.
    const allowed = (kind, settings) => settings?.[settingFor[kind]] === true && (kind !== AVATAR || icons);
    try { api.storage.onChanged.addListener(onStorage); } catch { /* A later change is then seen by the next page. */ }
    // This alone asks for nothing.
    function arm() {
        if (state !== 'IDLE' || realm.document !== document) return;
        state = 'ARMED';
        helper ??= createHelper();
        try { document.addEventListener?.('visibilitychange', onHidden); listening = true; } catch { /* Each use still checks the page. */ }
    }
    const permits = createImagePermits({ connect: name => api.runtime.connect({ name }), clock: () => realm.Date.now(), later, cancel, changed: () => pump(), refused: tellStatus });
    function tellStatus(code) {
        const word = code === 'BUDGET' ? 'FULL' : code === 'REST' ? 'RESTING' : code === 'RECORD_INVALID' ? 'UNAVAILABLE' : permits.failing() ? 'BLOCKED' : '';
        if (word) status(word);
    }
    const onHidden = () => { if (document.hidden === true) rest(); };
    // The popup of this extension may ask whether images are held back by failures that go on, one fixed word is the answer, and, while the
    // viewer has the details open, for the numbers of this page.
    // Chrome does not tell a page the address of a sender that is not a tab, only its extension and origin. An address that is told must be the popup.
    const POPUP = 'popup/popup.html';
    const fromPopup = sender => !!sender && sender.id === api.runtime.id && !sender.tab &&
        (sender.url === undefined ? sender.origin + '/' + POPUP : sender.url) === api.runtime.getURL(POPUP);
    function onAsk(message, sender, answer) {
        if (!message || typeof message !== 'object' || Reflect.ownKeys(message).join() !== 'kind' || !['liveflow-image-state-v1', 'liveflow-image-detail-v1'].includes(message.kind) ||
            !fromPopup(sender)) return;
        const state = live() && permits.failing() ? 'FAILING' : 'OK';
        if (message.kind === 'liveflow-image-state-v1') { answer({ state }); return; }
        const { code, wait } = permits.wait(EMOJI), { granted, unused } = permits.counts(), kept = { AVATAR: 0, CUSTOM_EMOJI: 0 };
        for (const image of store.values()) if (image.state === 'READY') kept[image.kind]++;
        answer({ state: state === 'OK' && code ? code : state, wait, icons: iconsKnown ? icons ? 'ON' : 'OFF' : 'UNKNOWN', stamps: kept[EMOJI], photos: kept[AVATAR], granted, unused,
            started: told.started, ready: told.ready, stopped: told.stopped, bytes: told.bytes, unsized: told.unsized, faults: { ...told.faults }, last: told.last, ago: told.last ? now() - told.at : 0 });
    }
    arm();
    read();
    try { api.runtime.onMessage.addListener(onAsk); } catch { /* The popup then shows the record alone. */ }

    function unlisten() {
        if (!listening) return;
        listening = false;
        try { document.removeEventListener?.('visibilitychange', onHidden); } catch { /* Already closed. */ }
    }
    const live = () => state === 'ARMED';
    const rect = node => node.getBoundingClientRect();
    // Picture memory, from the arrival to the release of the image.
    function hold(image) {
        image.held = image.width * image.height * 4;
        decoded[image.kind] += image.held;
    }
    function free(image) {
        decoded[image.kind] -= image.held ?? 0;
        image.held = 0;
        image.handle?.invalidate();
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
                allowed(slot.kind, slot.settings) && qualified(slot.kind, getImageCandidate(slot.source, slot.kind));
        }
        const { comment, kind } = slot, facts = comment.facts();
        return state === 'ARMED' && !comment.ended && realm.document === document && document.hidden !== true &&
            comment.attempt.record === comment.record && comment.attempt.scope === scope && !!comment.attempt.association?.pendingOwner &&
            facts.current === true && facts.active === true && facts.launchConfirmed === true && allowed(kind, facts.settings) &&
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
            revokeObjectURL(url) { realm.URL.revokeObjectURL(url); },
            async decode(url, _signal, size, image) {
                const element = document.createElement('img');
                element.src = url;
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
                told.started++;
                return true;
            },
            observe(image, step, value) {
                if (step === 'RESPONSE_RECEIVED') image.status = value;
                if (step === 'BYTES') image.bytes = value;
            }
        });
    }
    const makeUrl = image => realm.URL.createObjectURL(image.data);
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
    function refusal(kind, key, places = false) {
        const fault = failed.get(key);
        if (fault && (fault.n >= bounds.tries || now() < fault.until)) return 'REPEAT';
        const shared = permits.wait(kind);
        if (shared.wait > patience(kind)) return ['RATE', 'BUSY', 'WORKER_NOT_READY'].includes(shared.code) ? 'RATE' : ['BUDGET', 'REST'].includes(shared.code) ? shared.code : 'UNAVAILABLE';
        const { code, wait } = capacity(kind);
        if (code === 'CLOCK') return 'OTHER';
        if (code === 'BUDGET' || code === 'RATE' && wait > patience(kind)) return code;
        if (code === 'RETENTION' && !oldest(kind)) return code;
        return queue.length >= bounds.queue && (places || !queue.some(extra)) ? 'WAITING' : '';
    }
    // The end of a request: what the Worker learns, and whether this image may be asked for again.
    function finished(image, code) {
        const { status = 0 } = image, came = code === 'READY' || code === 'FORMAT' || code === 'DECODE';
        const busy = code === 'RESPONSE_STATUS' && (status === 429 || status === 503);
        const weak = code === 'FETCH_FAILED' || code === 'DEADLINE' || code === 'RESPONSE_STATUS' && (status === 403 || status >= 500);
        if (image.lease !== undefined && image.lease !== null) permits.done(image.lease, busy ? 'REFUSED' : weak ? 'FAILED' : came && image.bytes ? 'OK' : 'GONE', image.bytes ?? 0);
        note(image, code, busy, weak);
        if (code === 'READY') { failed.delete(image.key); return; }
        // Ended from here, or never sent: that says nothing about the image.
        if (image.sentAt === undefined || code === 'STALE' || code === 'LIMIT') return;
        const n = busy || weak || code === 'RETENTION' ? (failed.get(image.key)?.n ?? 0) + 1 : bounds.tries;
        failed.delete(image.key);
        if (failed.size >= bounds.failed) failed.delete(failed.keys().next().value);
        failed.set(image.key, { n, until: now() + (bounds.again[n - 1] ?? 0) });
    }
    function drop(image) {
        if (store.get(image.key) === image) store.delete(image.key);
        image.state = 'GONE';
        if (image.refs === 0) free(image);
    }
    function enqueue(slot, url, key) {
        const image = { key, url, kind: slot.kind, source: slot.source, scope, state: 'QUEUED', handle: null, src: null, data: null,
            width: 0, height: 0, refs: 0, used: 0, resting: false, since: now(), waiting: new Set() };
        store.set(key, image);
        queue.push(image);
        wait(image, slot);
    }
    function wait(image, slot) {
        image.waiting.add(slot);
        slot.image = image;
        slot.until = now() + (slot.prefetch ? bounds.hold : patience(slot.kind));
        if (!slot.prefetch) stand(slot);
        waiting++;
    }
    // The place of an icon without its icon. Drawn once, when the comment starts, by CSS alone.
    function stand(slot) {
        if (slot.kind !== AVATAR || !slot.box?.style) return;
        slot.box.style.background = 'radial-gradient(circle at 50% calc(50% - .1em),rgba(255,255,255,.62) .16em,transparent .185em) 0 50%/1em 1em no-repeat,' +
            'radial-gradient(ellipse .29em .2em at 50% calc(50% + .27em),rgba(255,255,255,.62) 92%,transparent) 0 50%/1em 1em no-repeat,' +
            'radial-gradient(circle .5em at 50% 50%,rgba(128,140,155,.55) 94%,transparent) 0 50%/1em 1em no-repeat';
    }
    // A place that waited and gets nothing keeps its text.
    function giveUp(slot, reason) {
        if (slot.prefetch) { leave(slot, false); return; }
        slot.image.waiting.delete(slot);
        slot.image = null;
        waiting--;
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
        if (!message || !normalized || !hasEmoji(normalized) || still.has(message)) return;
        const wants = [];
        if (allowed(EMOJI, settings)) for (const run of normalized.messageRuns ?? []) if (run?.isCustomEmoji === true) wants.push([EMOJI, run, normalized.emojiPlaces === true]);
        if (hasIcon(normalized) && allowed(AVATAR, settings)) wants.push([AVATAR, normalized, false]);
        let mine = ahead.get(message);
        const seen = new Set();
        for (const [kind, source, places] of wants) {
            const url = getImageCandidate(source, kind);
            if (url === null || !qualified(kind, url)) continue;
            const key = keyOf(kind, url), image = store.get(key), held = mine?.get(key);
            seen.add(key);
            if (held) { held.rank = rank; held.settings = settings; if (held.image?.state === 'QUEUED') held.until = now() + bounds.hold; continue; }
            if ((image && image.state !== 'QUEUED') || (!image && refusal(kind, key, places)) || !room(places, image)) continue;
            const slot = { kind, source, places, prefetch: true, message, settings, rank, key, image: null, until: 0 };
            if (!mine) ahead.set(message, mine = new Map());
            mine.set(key, slot);
            if (image) wait(image, slot);
            else enqueue(slot, url, key);
        }
        // An image the settings no longer want ends as a candidate.
        for (const [key, slot] of [...(mine ?? [])]) if (!seen.has(key)) leave(slot);
    }
    // A place of letter size whose image failed for sure shows a small sign of a missing picture instead of a cut text. Nothing moves.
    // While the image may still come the place stays blank. An ad, the background, the end of the store, a retired owner or a comment
    // that is no longer current leave it blank too: nothing failed there. The box keeps its accessible name (the emoji text) in all cases.
    // A comment that is only short enough because its emoji are places (`places`) has the sign for every reason: it may consist of nothing else.
    const quietReasons = new Set(['LOST', 'NOT_CURRENT', 'ENDED']);
    let quiet = 0;
    function mark(slot, reason = 'OTHER') {
        plain(slot);
        if (slot.kind !== EMOJI || slot.marked || leaving(slot)) return;
        if (!slot.places && (quiet || quietReasons.has(reason))) return;
        // A place of text width shows its text.
        if (!slot.compact || !slot.box) return;
        slot.marked = true;
        try {
            slot.box.appendChild(createMissingSign(document));
        } catch { /* The place stays empty. */ }
    }
    // A comment that has ended is taken away in the same step: nothing is built for it any more.
    const leaving = slot => slot.comment?.ended === true && state !== 'CLOSED';
    // A place that was built as a picture and does not get it, or loses it, becomes a usual place of the same size.
    function plain(slot) {
        if (!slot.whole) return;
        const box = slot.whole();
        slot.box.replaceWith(box);
        slot.box = box;
        slot.whole = null;
    }
    function markPlaces(slots) { for (const slot of slots) plain(slot); for (const slot of slots) if (slot.places) mark({ ...slot, kind: EMOJI }); }
    // Emoji first, as before: those on screen, oldest first, then candidates. Icons: the next comments to start, so that they start with
    // their picture, then comments on screen, the last one to start first, then the other candidates, nearest the head of Pending first.
    // Last come the emoji that only comments with places wait for: one such comment may want 100 of them. An emoji that any other comment
    // waits for too keeps its turn. All waits end as before, so none of them stays in the queue.
    const extra = image => image.kind === EMOJI && [...image.waiting].every(slot => slot.places);
    function turn(one) {
        const shown = [...one.waiting].some(slot => !slot.prefetch);
        const near = Math.min(...[...one.waiting].map(slot => slot.prefetch ? slot.rank : Infinity));
        return one.kind === EMOJI ? [extra(one) ? 2 : 0, shown ? 0 : 1, shown ? one.since : near] : near < bounds.next ? [1, 0, near] :
            shown ? [1, 1, -Math.max(...[...one.waiting].map(slot => slot.prefetch ? 0 : slot.comment.launchedAt))] : [1, 2, near];
    }
    const sooner = (a, b) => a[0] - b[0] < 0 || a[0] === b[0] && (a[1] - b[1] < 0 || a[1] === b[1] && a[2] < b[2]);
    function pick(kind = null) {
        let best = null, rank = null;
        for (const one of queue) {
            if (kind !== null && one.kind !== kind) continue;
            const r = turn(one);
            if (!best || sooner(r, rank)) { best = one; rank = r; }
        }
        return best;
    }
    // The numbers of images and of places that may wait stay. When they are full, the images that come last give way to one that does not.
    function room(places, image) {
        const full = () => waiting >= bounds.waiting || !image && queue.length >= bounds.queue;
        while (full() && !places) {
            let last = null, rank = null;
            for (const one of queue) if (one !== image && extra(one)) { const r = turn(one); if (!last || !sooner(r, rank)) { last = one; rank = r; } }
            if (!last) break;
            unqueue(last, 'WAITED');
        }
        return !full();
    }
    // Nothing was requested for this image. A later comment may ask again.
    function unqueue(image, reason) {
        queue.splice(queue.indexOf(image), 1);
        for (const slot of [...image.waiting]) giveUp(slot, reason);
        drop(image);
    }
    // One ask for each of the next images, in the order of `pick`, as many as may be on their way.
    function askNext() {
        const count = test => queue.reduce((n, image) => n + (test(image) ? 1 : 0), 0), last = count(extra), photos = count(image => image.kind === AVATAR);
        const stamps = Math.min(approved.flying, queue.length - last - photos), icons = Math.min(approved.flying - stamps, photos);
        for (const [kind, wanted] of [[EMOJI, stamps], [AVATAR, icons], [EMOJI, stamps + Math.min(approved.flying - stamps - icons, last)]])
            while (permits.count(kind) < wanted && permits.ask(kind));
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
            let image = pick();
            let { code, wait: rest } = capacity(image.kind), old;
            // Only an image that no comment shows may make room, the oldest of its kind first.
            while (code === 'RETENTION' && (old = oldest(image.kind))) {
                drop(old);
                ({ code, wait: rest } = capacity(image.kind));
            }
            if (code === 'BUSY' || code === 'RATE') { if (code === 'RATE') next = at + rest; break; }
            code ||= helper.refusal(image, image.kind);
            if (code) { unqueue(image, code === 'BUDGET' || code === 'RETENTION' ? code : code === 'ADMISSION' ? 'NOT_CURRENT' : 'OTHER'); continue; }
            if (!permits.ready(image.kind)) {
                askNext();
                // The turn went to an image that the grant already here is not for. The first image it is for uses it, once and in its time,
                // or it would end unused with its charge spent.
                const kind = image.kind === EMOJI ? AVATAR : EMOJI, other = permits.ready(kind) ? pick(kind) : null;
                if (!other || capacity(kind).code || helper.refusal(other, kind)) {
                    const { wait: shared } = permits.wait(image.kind);
                    if (shared) next = at + shared;
                    break;
                }
                image = other;
            }
            queue.splice(queue.indexOf(image), 1);
            image.state = 'LOADING';
            image.handle = helper.start(image, image.kind);
            // The end of a request frees its grant, so the next image may go.
            void image.handle.done.then(done => { arrived(image, done); pump(); }).catch(() => {});
        }
        for (const image of queue) for (const slot of image.waiting) next = Math.min(next, slot.until + 1);
        // A request that fails at once has already been here.
        if (pumpTimer !== null) { cancel(pumpTimer); pumpTimer = null; }
        if (queue.length) pumpTimer = later(() => { pumpTimer = null; pump(); }, Math.max(1, next - at));
    }
    function arrived(image, code) {
        finished(image, code);
        const hints = [...image.waiting].filter(slot => slot.prefetch), slots = [...image.waiting].filter(slot => !slot.prefetch);
        // A candidate still current keeps the image, as a waiting comment does. Then it is done.
        const shown = code === 'READY' && store.get(image.key) === image && image.handle.present();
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
            return;
        }
        const reason = code === 'FETCH_FAILED' ? 'NETWORK' : code === 'DEADLINE' || code === 'FORMAT' || code === 'DECODE' ? code :
            code === 'STALE' || code === 'READY' ? 'LOST' : /^(RESPONSE|BODY|EMPTY|NO_STREAM)/.test(code) ? 'RESPONSE' : 'OTHER';
        drop(image);
        for (const slot of slots) mark(slot, reason);
    }
    // Every image of the old scope ends. The budget stays spent.
    function lose() {
        if (!store.size) return;
        quiet++;
        try { for (const image of [...store.values()]) if (image.state === 'QUEUED') unqueue(image, 'LOST'); else drop(image); } finally { quiet--; }
        ahead.clear();
    }
    // Ads, the background, a new owner and a display that is off: requests and waiting end, URLs that no comment shows end, checked data stays for the same video.
    function rest() {
        if (!store.size) return;
        quiet++;
        try { for (const image of [...store.values()]) {
            if (image.state === 'QUEUED') unqueue(image, 'LOST');
            else if (image.state !== 'READY') drop(image); else { image.resting = true; park(image); }
        } } finally { quiet--; }
        ahead.clear();
    }
    function park(image) {
        if (!image.resting || image.refs > 0 || image.state !== 'READY' || image.src === null) return;
        image.src = null;
        if (!image.handle.park()) drop(image);
    }
    // Only for a comment whose launch was confirmed and that passed every check again.
    function wake(image) {
        image.resting = false;
        if (image.src !== null) return true;
        image.src = image.handle.renew(() => makeUrl(image));
        if (image.src === null) { drop(image); return false; }
        return true;
    }

    // ---- Comments. An emoji is drawn over its own text, an avatar in its box. Nothing moves.
    function build(slot, image, launching) {
        const { kind } = slot;
        if (slot.whole) {
            const picture = slot.box;
            picture.src = image.src;
            // After the address: a picture without one would show its name as a text.
            picture.alt = slot.source.alt;
            slot.element = picture;
            slot.restore = () => { slot.restore = null; if (leaving(slot)) picture.remove(); else mark(slot); };
            confirmPicture(slot, image, picture);
            return;
        }
        const element = document.createElement('img');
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
            if (hold) hold.style.visibility = 'hidden';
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
        confirmPicture(slot, image, element);
    }
    // The first place of an object URL decodes it again and checks its size. A failure there returns the text.
    function confirmPicture(slot, image, element) {
        if (image.checked === image.src) return;
        const src = image.src;
        Promise.resolve().then(() => element.decode()).then(() => element.naturalWidth === image.width && element.naturalHeight === image.height, () => false)
            .then(fine => { if (fine) { if (image.src === src) image.checked = src; } else if (slot.restore) detach(slot); }).catch(() => {});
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
    function passed(comment) {
        try { const node = comment.attempt.node, area = rect(node.parentNode); return rect(node).left < area.left + area.width / 2; } catch { return false; }
    }
    function attach(pairs, launching) {
        const groups = new Map();
        for (const pair of pairs) {
            const { slot, image } = pair;
            // A ready image grants nothing. Each place is checked again at the moment of use.
            if (store.get(image.key) !== image || !usable(slot) || !slot.box || !slot.comment.attempt.node.contains(slot.box)) { mark(slot, 'NOT_CURRENT'); continue; }
            if (!launching && slot.kind === AVATAR && now() - slot.comment.launchedAt > bounds.late && passed(slot.comment)) continue;
            if (!groups.has(slot.comment)) groups.set(slot.comment, []);
            groups.get(slot.comment).push(pair);
        }
        for (const [comment, list] of groups) {
            // The size that the renderer measured before the launch stands for the size before the images. The size after is read here.
            const read = comment.read ?? (() => rect(comment.attempt.node)), before = comment.size ?? read();
            let whole = true;
            for (const { slot, image } of list) {
                slot.image = image;
                image.refs++;
                try { build(slot, image, launching); } catch { whole = false; }
            }
            const after = read();
            if (whole && Math.abs(after.width - before.width) < 1 / 64 && Math.abs(after.height - before.height) < 1 / 64) continue;
            // The comment changed its size: all its pictures go, and its text comes back.
            for (const { slot } of list) detach(slot);
        }
    }
    function end(comment) {
        if (comment.ended) return;
        comment.ended = true;
        comments.delete(comment);
        for (const slot of comment.slots) {
            const image = slot.image;
            if (!image) continue;
            if (image.waiting.delete(slot)) {
                slot.image = null;
                waiting--;
                if (image.state === 'QUEUED' && !image.waiting.size) unqueue(image, 'ENDED');
                // The check of the helper would stop it at the next step. Stop it now.
                if (image.state === 'LOADING' && ![...image.waiting].some(usable)) image.handle?.invalidate();
            } else detach(slot);
        }
    }

    function lookAhead() {
        if (!live() || !head || document.hidden === true || place === null || target() !== place || !playsNow()) return;
        const items = (head() ?? []).slice(0, bounds.ahead), wanted = new Set(items.map(item => item?.message).filter(Boolean));
        // Candidates that left the head end now. Those that stay are renewed below.
        for (const [message, mine] of [...ahead]) if (!wanted.has(message)) for (const slot of [...mine.values()]) leave(slot);
        items.forEach((item, rank) => { if (item) prefetch(item, rank); });
        pump();
    }
    const noPlan = Object.freeze({ ready: () => false, avatar: false, reason: 'NOT_CURRENT', compact: () => false, framed: () => false });
    function choose(message, normalized, settings) {
        let chosen = noPlan;
        if (hasEmoji(normalized) && live() && document.hidden !== true) {
            // Images of the video before are of no use here, but a place still gets its final structure.
            const here = place === null || target() === place;
            const fit = new Set(), framed = new Set(), ready = new Set();
            for (const run of allowed(EMOJI, settings) ? normalized.messageRuns ?? [] : []) {
                const url = run?.isCustomEmoji === true ? getImageCandidate(run, EMOJI) : null;
                if (url === null || !qualified(EMOJI, url)) continue;
                framed.add(url);
                if (!here) continue;
                // Ready, on its way, or one that may be asked for now. An image that can not come keeps the width of its text.
                const one = store.get(keyOf(EMOJI, url)), known = one?.state;
                if (known === 'READY' && one.width === one.height) ready.add(url);
                if (known === 'READY' || !still.has(message) && (known === 'QUEUED' || known === 'LOADING' || !known && refusal(EMOJI, keyOf(EMOJI, url), normalized.emojiPlaces === true) === '')) fit.add(url);
            }
            let reason = here ? 'DENIED' : 'NOT_CURRENT';
            const photo = here && hasIcon(normalized) && allowed(AVATAR, settings) ? getImageCandidate(normalized, AVATAR) : null;
            if (photo !== null && qualified(AVATAR, photo)) reason = still.has(message) ? store.get(keyOf(AVATAR, photo))?.state === 'READY' ? '' : 'DENIED' : store.has(keyOf(AVATAR, photo)) ? '' : refusal(AVATAR, keyOf(AVATAR, photo));
            chosen = Object.freeze({ still: still.has(message), avatar: photo !== null && (reason === '' || reason === 'RATE'), reason, ready: run => run.isCustomEmoji === true && ready.has(run.url), compact: run => run.isCustomEmoji === true && fit.has(run.url),
                framed: run => run.isCustomEmoji === true && framed.has(run.url) });
        }
        plans.set(message, chosen);
        return chosen;
    }
    function show(attempt, facts, offer) {
        const { message, slots, plan } = offer;
        if (!hasEmoji(message)) return;
        const settings = facts().settings, comment = { attempt, record: attempt.record, facts, slots: [], ended: false, size: offer.size ?? null, read: offer.read ?? null, launchedAt: now() };
        for (const { run, box, hold, compact, places, avatar, whole } of slots) {
            if (avatar) comment.avatar = { kind: AVATAR, comment, source: message, box: avatar };
            else if (run?.isCustomEmoji === true) comment.slots.push({ kind: EMOJI, comment, source: run, box: box ?? null, hold, compact, places, whole: whole ?? null });
        }
        const list = [...comment.slots];
        if (hasIcon(message) && message.authorPhoto && allowed(AVATAR, settings)) list.push(comment.avatar ?? { kind: AVATAR, comment, source: message, box: null });
        if (comment.avatar) comment.slots.push(comment.avatar);
        if (!list.length) return;
        const facing = target();
        if (facts().current === true && (attempt.scope !== scope || facing !== place)) {
            // The same video may go on in a new scope. Anything else, also an unknown video, starts without images.
            if (facing && facing === place) rest(); else lose();
            scope = attempt.scope;
            place = facing;
        }
        comments.add(comment);
        attempt.image = { release: () => end(comment) };
        const pairs = [];
        for (const slot of list) {
            const { kind } = slot, url = getImageCandidate(slot.source, kind);
            if (url === null || !qualified(kind, url)) continue;
            if (!usable(slot)) { mark(slot, 'NOT_CURRENT'); continue; }
            const key = keyOf(kind, url), image = store.get(key);
            let refused = '';
            if (kind === AVATAR && !slot.box) refused = plan?.reason || 'NOT_CURRENT';
            else if (!slot.box) refused = 'NOT_CURRENT';
            else if (image?.state === 'READY') { if (wake(image)) pairs.push({ slot, image }); else refused = 'OTHER'; }
            else if (plan?.still === true) refused = 'NOT_CURRENT';
            else {
                refused = image ? '' : refusal(kind, key, slot.places === true);
                if (refused) stand(slot); else if (!room(slot.places === true, image)) refused = 'WAITING'; else if (image) wait(image, slot); else enqueue(slot, url, key);
            }
            if (refused) mark(slot, refused);
        }
        // What is ready goes first, so that making room can not take it away.
        attach(pairs, true);
        for (const slot of comment.slots) if (!slot.element) plain(slot);
        pump();
        // A comment that is already gone will not report its end.
        if (facts().active !== true) end(comment);
    }

    return Object.freeze({
        // Measuring chooses the layout from what is ready at that moment. Drawing repeats the last choice.
        plan(message, normalized, settings, measuring) {
            if (!measuring) return plans.get(message) ?? noPlan;
            return choose(message, normalized, settings);
        },
        offer(node, message, slots, plan) {
            if (state === 'ARMED' && node) offers.set(node, { message, slots, plan }); else markPlaces(slots);
        },
        // These are shown from the memory of the page.
        still(messages) { for (const message of messages) still.add(message); },
        // A picture that is here already, for the pinned message. It is never asked for: no request, no grant and no place in the store.
        // The address belongs to the one who takes it. It points to the same checked bytes and is given back with `release`.
        borrow(run) {
            const url = live() && run?.isCustomEmoji === true ? getImageCandidate(run, EMOJI) : null, image = url && store.get(keyOf(EMOJI, url));
            if (!image || image.state !== 'READY' || !image.data || image.width !== image.height) return null;
            const src = makeUrl(image);
            return { src, release() { realm.URL.revokeObjectURL(src); } };
        },
        // The size the renderer read for this node before its launch, and how it reads it. Only a size of the node offered here is kept.
        measured(node, rect, read) {
            const offer = state === 'ARMED' && node ? offers.get(node) : null;
            if (offer && rect && Number.isFinite(rect.width) && Number.isFinite(rect.height)) { offer.size = { width: rect.width, height: rect.height }; offer.read = typeof read === 'function' ? read : null; }
        },
        // A comment was admitted. After all comments of this answer are in, one look at the head of Pending. Nothing is asked for here.
        admitted(message) {
            if (state !== 'ARMED' || !message || !hasEmoji(message)) return;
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
            if (!offer) return;
            if (!live()) { markPlaces(offer.slots); return; }
            show(attempt, facts, offer);
        },
        // Ads, navigation, a hidden display and a retired owner end the images. The comments end on their own path.
        // While the same video goes on, the checked pictures stay for its next comments, as in an ad: no address, no request, no grant. Each
        // of those comments passes every check again. Another video, one that is not known now and a navigation leave nothing.
        lost(reason) {
            if (reason !== 'AD') permits.giveUp();
            if (reason === 'AD' || (reason === 'OWNER' || reason === 'DISPLAY') && place !== null && target() === place) rest(); else lose();
        },
        dispose() {
            try { api.runtime.onMessage.removeListener(onAsk); } catch { /* Already gone. */ }
            try { api.storage.onChanged.removeListener(onStorage); } catch { /* Already closed. */ }
            unlisten();
            if (headTimer !== null) { cancel(headTimer); headTimer = null; }
            head = null;
            state = 'CLOSED';
            lose();
            for (const comment of [...comments]) end(comment);
            if (pumpTimer !== null) { cancel(pumpTimer); pumpTimer = null; }
            permits.close();
            failed.clear();
        }
    });
}

module.exports = Object.freeze({createImagePipeline});
