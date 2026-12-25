'use strict';

(function () {
// Dormant, fixed MAIN function. Self-contained for later packaged injection.
// MAIN is hostile: descriptor/prototype traps and replaced intrinsics can run code.
function extractBootstrap(nativeMode) {
    const fields = ['clientName', 'clientVersion', 'hl', 'gl', 'visitorData', 'userInterfaceTheme',
        'timeZone', 'utcOffsetMinutes', 'platform', 'clientFormFactor', 'browserName',
        'browserVersion', 'osName', 'osVersion', 'screenDensityFloat',
        'screenHeightPoints', 'screenPixelDensity', 'screenWidthPoints'];
    const stop = code => { throw code; };
    const siteFailure = {}, receiver = {"IS_VIDEO_ENDPOINT_MISSING":"WATCH_DATA","IS_WATCH_ENDPOINT_MISSING":"CURRENT_VIDEO_ENDPOINT","IS_VIDEO_ID_MISSING":"WATCH_ENDPOINT","IS_CONTENTS_MISSING":"WATCH_DATA","IS_WATCH_NEXT_MISSING":"CONTENTS","IS_CONVERSATION_BAR_MISSING":"WATCH_NEXT","IS_CHAT_RENDERER_MISSING":"CONVERSATION_BAR","IS_CONTINUATIONS_MISSING":"CHAT_RENDERER","IS_FIRST_CONTINUATION_MISSING":"CONTINUATIONS","IS_RELOAD_SEED_MISSING":"FIRST_CONTINUATION","IS_CONTINUATION_MISSING":"RELOAD_SEED"};
    const siteCodes = ["WATCH_DATA_NULL","WATCH_DATA_UNDEFINED","WATCH_DATA_INVALID_TYPE","WATCH_DATA_ACCESSOR_FORBIDDEN","WATCH_DATA_PROTOTYPE_EXHAUSTED","WATCH_DATA_EXTRACTION_EXCEPTION","CURRENT_VIDEO_ENDPOINT_NULL","CURRENT_VIDEO_ENDPOINT_UNDEFINED","CURRENT_VIDEO_ENDPOINT_INVALID_TYPE","CURRENT_VIDEO_ENDPOINT_ACCESSOR_FORBIDDEN","CURRENT_VIDEO_ENDPOINT_PROTOTYPE_EXHAUSTED","CURRENT_VIDEO_ENDPOINT_EXTRACTION_EXCEPTION","WATCH_ENDPOINT_NULL","WATCH_ENDPOINT_UNDEFINED","WATCH_ENDPOINT_INVALID_TYPE","WATCH_ENDPOINT_ACCESSOR_FORBIDDEN","WATCH_ENDPOINT_PROTOTYPE_EXHAUSTED","WATCH_ENDPOINT_EXTRACTION_EXCEPTION","CONTENTS_NULL","CONTENTS_UNDEFINED","CONTENTS_INVALID_TYPE","CONTENTS_ACCESSOR_FORBIDDEN","CONTENTS_PROTOTYPE_EXHAUSTED","CONTENTS_EXTRACTION_EXCEPTION","WATCH_NEXT_NULL","WATCH_NEXT_UNDEFINED","WATCH_NEXT_INVALID_TYPE","WATCH_NEXT_ACCESSOR_FORBIDDEN","WATCH_NEXT_PROTOTYPE_EXHAUSTED","WATCH_NEXT_EXTRACTION_EXCEPTION","CONVERSATION_BAR_NULL","CONVERSATION_BAR_UNDEFINED","CONVERSATION_BAR_INVALID_TYPE","CONVERSATION_BAR_ACCESSOR_FORBIDDEN","CONVERSATION_BAR_PROTOTYPE_EXHAUSTED","CONVERSATION_BAR_EXTRACTION_EXCEPTION","CHAT_RENDERER_NULL","CHAT_RENDERER_UNDEFINED","CHAT_RENDERER_INVALID_TYPE","CHAT_RENDERER_ACCESSOR_FORBIDDEN","CHAT_RENDERER_PROTOTYPE_EXHAUSTED","CHAT_RENDERER_EXTRACTION_EXCEPTION","CONTINUATIONS_NULL","CONTINUATIONS_UNDEFINED","CONTINUATIONS_INVALID_TYPE","CONTINUATIONS_ACCESSOR_FORBIDDEN","CONTINUATIONS_PROTOTYPE_EXHAUSTED","CONTINUATIONS_EXTRACTION_EXCEPTION","FIRST_CONTINUATION_NULL","FIRST_CONTINUATION_UNDEFINED","FIRST_CONTINUATION_INVALID_TYPE","FIRST_CONTINUATION_ACCESSOR_FORBIDDEN","FIRST_CONTINUATION_PROTOTYPE_EXHAUSTED","FIRST_CONTINUATION_EXTRACTION_EXCEPTION","RELOAD_SEED_NULL","RELOAD_SEED_UNDEFINED","RELOAD_SEED_INVALID_TYPE","RELOAD_SEED_ACCESSOR_FORBIDDEN","RELOAD_SEED_PROTOTYPE_EXHAUSTED","RELOAD_SEED_EXTRACTION_EXCEPTION","WATCH_ROOT_NULL","WATCH_ROOT_UNDEFINED","WATCH_ROOT_INVALID_TYPE","WATCH_ROOT_ACCESSOR_FORBIDDEN","WATCH_ROOT_PROTOTYPE_EXHAUSTED","WATCH_ROOT_EXTRACTION_EXCEPTION","IS_WATCH_ROOT_ABSENT","IS_WATCH_DATA_MISSING"];
    let lookupFailure;
    function rejectAtSite(code) { lookupFailure = code; throw siteFailure; }
    const object = value => value !== null && typeof value === 'object';
    function lookup(value, key, max = 2, watchData = false, initialC1 = false, site) {
        const reject = reason => {
            if (!site) stop(reason);
            rejectAtSite(site + '_' + reason);
        };
        if (!object(value)) {
            if (!site) stop('IS_LOOKUP_NON_OBJECT');
            reject(value === null ? 'NULL' : value === undefined ? 'UNDEFINED' : 'INVALID_TYPE');
        }
        let node = value;
        for (let depth = 0; depth <= max; depth++) {
            let d;
            try { d = Object.getOwnPropertyDescriptor(node, key); } catch { reject('EXTRACTION_EXCEPTION'); }
            if (d) {
                if (Object.prototype.hasOwnProperty.call(d, 'value')) return initialC1 ? { state: 'FOUND', value: d.value } : { present: true, value: d.value };
                if (watchData && depth === 1 && typeof d.get === 'function') {
                    try { return { present: true, value: d.get.call(value) }; } catch { reject('EXTRACTION_EXCEPTION'); }
                }
                reject('ACCESSOR_FORBIDDEN');
            }
            try { node = Object.getPrototypeOf(node); } catch { reject('EXTRACTION_EXCEPTION'); }
            if (node === null) return initialC1 ? { state: 'ABSENT' } : { present: false };
        }
        // Approved H3/H5 exception: only the first optional C1 selection may
        // advance on normal bound completion. Exceptions still propagate.
        if (initialC1) return { state: 'C1_BOUNDED_UNRESOLVED' };
        reject('PROTOTYPE_EXHAUSTED');
    }
    function required(value, key, missingReason) {
        const result = lookup(value, key, 2, false, false, receiver[missingReason]);
        if (!result.present) stop(missingReason);
        return result.value;
    }
    function text(value, cap, code, nonempty = false) {
        if (typeof value !== 'string' || (nonempty && !value.length)) stop(code);
        if (value.length > cap) stop('PRECHECK_LIMIT');
        // Fixed code-unit walk, no page TextEncoder or source serialization.
        let bytes = 0;
        for (let i = 0; i < value.length; i++) {
            const c = value.charCodeAt(i);
            if (c >= 0xd800 && c <= 0xdbff) {
                const next = value.charCodeAt(++i);
                if (!(next >= 0xdc00 && next <= 0xdfff)) stop('INVALID_STRING');
                bytes += 4;
            } else if (c >= 0xdc00 && c <= 0xdfff) stop('INVALID_STRING');
            else bytes += c < 128 ? 1 : c < 2048 ? 2 : 3;
        }
        if (bytes > cap) stop('PRECHECK_LIMIT');
        return value;
    }
    function leaf(key, value) {
        if (value === null || value === undefined || value === '') return { keep: false };
        const integer = key === 'clientName' || key === 'utcOffsetMinutes' || key === 'screenHeightPoints' || key === 'screenWidthPoints';
        const density = key === 'screenDensityFloat' || key === 'screenPixelDensity';
        if (typeof value === 'string' && (!integer || key === 'clientName') && !density) {
            return { keep: true, value: text(value, key === 'visitorData' ? 8192 : 1024, 'INVALID_CONTEXT') };
        }
        if (typeof value !== 'number' || !(integer ? Number.isSafeInteger(value) : density && Number.isFinite(value)) ||
            (key !== 'clientName' && key !== 'utcOffsetMinutes' && value < 0)) stop('INVALID_CONTEXT');
        return { keep: true, value };
    }
    function project(source, scalar = false) {
        if (!object(source)) stop('INVALID_CONTEXT');
        let selected = source;
        if (!scalar) {
            const client = lookup(source, 'client');
            if (client.present && object(client.value)) selected = client.value;
        }
        const client = Object.create(null);
        let count = 0, present = 0;
        const scalarKeys = ['INNERTUBE_CONTEXT_CLIENT_NAME', 'INNERTUBE_CONTEXT_CLIENT_VERSION', 'HL', 'GL', 'VISITOR_DATA'];
        const length = scalar ? 5 : fields.length;
        for (let i = 0; i < length; i++) {
            const d = lookup(selected, scalar ? scalarKeys[i] : fields[i]);
            if (!d.present) continue;
            present++;
            const result = leaf(fields[i], d.value);
            if (result.keep) { client[fields[i]] = result.value; count++; }
        }
        if (!count) {
            if (scalar && !present) return null;
            stop('INVALID_CONTEXT');
        }
        const context = Object.create(null);
        context.client = client;
        return context;
    }
    // Some browsers put an accessor of their own in the place of window.ytcfg. That one property of window itself, no other and none that
    // is inherited, may be read through its getter: at most once in a run, and only when the first source is not there. It is page code, so
    // it runs before anything of the video is read. What it returns is checked like the plain value; all below it must still be plain data.
    let config = null;
    function readConfigAccessor() {
        let d;
        try {
            if (lookup(window, 'INNERTUBE_CONTEXT', 2, false, true).state === 'FOUND') return;
            d = Object.getOwnPropertyDescriptor(window, 'ytcfg');
        } catch { return; /* selectContext meets the same and says why. */ }
        if (!d || typeof d.get !== 'function') return;
        config = { get: d.get, returned: false, value: undefined };
        try { config.value = d.get.call(window); config.returned = true; } catch { /* Refused in selectContext. */ }
    }
    function lookupConfig() {
        if (!config) return lookup(window, 'ytcfg');
        if (Object.getOwnPropertyDescriptor(window, 'ytcfg')?.get !== config.get) stop('ACCESSOR_FORBIDDEN');
        if (!config.returned) stop('EXTRACTION_EXCEPTION');
        return { present: true, value: config.value };
    }
    // The same browsers can put an accessor in the place of ytcfg.data_ too. That one is never run. In this one case the page's own settings are
    // taken from window.yt.config_ instead, and only if every step there is an own plain value: a getter on that way is refused like the first.
    // The whole context must be there, and it is checked field by field like the others. No other refusal leads here.
    function contextBeside(owner) {
        const guard = Object.getOwnPropertyDescriptor(owner, 'data_');
        if (!guard || typeof guard.get !== 'function') return null;
        const plain = (receiver, key) => {
            const d = object(receiver) ? Object.getOwnPropertyDescriptor(receiver, key) : undefined;
            if (!d || !Object.prototype.hasOwnProperty.call(d, 'value')) stop('ACCESSOR_FORBIDDEN');
            return d.value;
        };
        const find = () => plain(plain(plain(window, 'yt'), 'config_'), 'INNERTUBE_CONTEXT');
        const found = find();
        if (!object(found) || !object(plain(found, 'client'))) stop('INVALID_CONTEXT');
        const context = project(found);
        if (!('clientName' in context.client) || !('clientVersion' in context.client)) stop('INVALID_CONTEXT');
        if (find() !== found || Object.getOwnPropertyDescriptor(owner, 'data_')?.get !== guard.get) stop('ACCESSOR_FORBIDDEN');
        return { source: 'C4', context };
    }
    function selectContext() {
        const c1 = lookup(window, 'INNERTUBE_CONTEXT', 2, false, true);
        if (c1.state === 'FOUND') return { source: 'C1', context: project(c1.value) };
        if (c1.state !== 'ABSENT' && c1.state !== 'C1_BOUNDED_UNRESOLVED') stop('IS_CONTEXT_SELECTION_STATE');
        const ytcfg = lookupConfig();
        if (!ytcfg.present) stop('ABSENT_CONTEXT');
        if (!object(ytcfg.value)) stop('IS_YTCFG_NOT_OBJECT');
        const beside = contextBeside(ytcfg.value);
        if (beside) return beside;
        const data = lookup(ytcfg.value, 'data_');
        if (!data.present) stop('ABSENT_CONTEXT');
        if (!object(data.value)) stop('IS_YTCFG_DATA_NOT_OBJECT');
        const c2 = lookup(data.value, 'INNERTUBE_CONTEXT');
        if (c2.present) return { source: 'C2', context: project(c2.value) };
        const c3 = project(data.value, true);
        if (!c3) stop('ABSENT_CONTEXT');
        return { source: 'C3', context: c3 };
    }
    // What the player itself shows of the broadcast that the page announces. All of it must hold at once, and each part excludes another case:
    // the live label (an ordinary video, a trailer or an advertisement has none, but a broadcast that has not started has it too), a picture that
    // runs and no slate over it (before the start there is none to run), no advertisement, and the title of this very video, with its address
    // where the player gives one. A picture that runs, a chat or the clock alone never counts. Only the document is read: nothing of the page
    // is called. null: not shown, or not certain.
    // 'leftover' comes from the extension: the tab came from another video, and nothing has shown yet that its picture left the player.
    // A player that gives no address cannot be told from that one then, so it is not certain. It only ever refuses.
    function shownOnAir(root, details, target) {
        try {
            const one = (from, selector) => { const found = from.querySelectorAll(selector); return found.length === 1 ? found[0] : null; };
            const words = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
            const title = words(Object.getOwnPropertyDescriptor(details, 'title')?.value);
            const player = one(root, '#movie_player'), video = player && one(player, 'video'), link = player && one(player, '.ytp-title-link');
            if (!title || !video || !link || player.matches('.ad-showing, .ad-interrupting') || !player.querySelector('.ytp-time-display.ytp-live')) return null;
            for (const slate of player.querySelectorAll('.ytp-offline-slate')) if (slate.getClientRects().length !== 0) return null;
            if (video.paused !== false || video.ended !== false || video.seeking !== false || !(video.readyState >= 2) || !(video.currentTime > 0)) return null;
            const address = /[?&]v=([^&#]*)/.exec(link.getAttribute('href') ?? '');
            if (words(link.textContent) !== title || (address ? address[1] !== target : nativeMode === 'leftover')) return null;
            return [player, video, link, title];
        } catch { return null; }
    }
    // Is the video on air? Only positive facts say so. Every refusal has a word of its own, and only the words of a broadcast that is
    // announced and has not ended, for this very video, may lead to a later look (see WAITING in bootstrap-coordinator.js).
    function sampleLivePlayer(root, watch, target) {
    function own(receiver, key) {
        const property = Object.getOwnPropertyDescriptor(receiver, key);
        if (property && !Object.prototype.hasOwnProperty.call(property, 'value')) throw 'IS_MODE_ACCESSOR';
        return property;
    }
    function child(receiver, key, missing) {
        const property = own(receiver, key), value = property?.value;
        if (value === null || typeof value !== 'object' || Array.isArray(value)) throw property ? 'IS_MODE_INVALID' : missing;
        return value;
    }
    // true, false or absent. Nothing else is a fact.
    function flag(receiver, key) {
        const property = own(receiver, key);
        if (property && property.value !== true && property.value !== false) throw 'IS_MODE_INVALID';
        return property?.value;
    }

    const internal = child(root, '__data', 'IS_MODE_PLAYER_MISSING');
    const player = child(internal, 'playerData', 'IS_MODE_PLAYER_MISSING');
    const details = child(player, 'videoDetails', 'IS_MODE_PLAYER_MISSING');
    if (own(details, 'videoId')?.value !== target) throw 'IS_MODE_OTHER_VIDEO';
    const live = flag(details, 'isLive'), upcoming = flag(details, 'isUpcoming'), dvr = flag(details, 'isPostLiveDvr');
    // It tells a stream (true) from an uploaded video (false), not whether something is on air. A premiere is an uploaded video that is
    // on air: false is accepted here, only together with both positive facts below.
    const liveContent = flag(details, 'isLiveContent');
    if (dvr === true) throw 'IS_MODE_DVR';
    const microformat = child(player, 'microformat', 'IS_MODE_BROADCAST_MISSING');
    const format = child(microformat, 'playerMicroformatRenderer', 'IS_MODE_BROADCAST_MISSING');
    const broadcast = child(format, 'liveBroadcastDetails', 'IS_MODE_BROADCAST_MISSING');
    const now = flag(broadcast, 'isLiveNow');
    let shown = [];
    if (live !== true || now !== true || upcoming === true) {
        if (own(broadcast, 'endTimestamp')) throw 'IS_MODE_ENDED';
        if (upcoming === true) {
            if (live === true && now === true) throw 'IS_MODE_UPCOMING_LIVE';
            // The page may never hear of the start: the player loads the broadcast by itself then, and the page goes on announcing it.
            shown = live === true || now === true ? null : shownOnAir(root, details, target);
            if (!shown) throw 'IS_MODE_UPCOMING';
        } else {
            if (live === true) throw 'IS_MODE_LIVE_ONLY';
            if (now === true) throw 'IS_MODE_NOW_ONLY';
            const start = own(broadcast, 'startTimestamp')?.value;
            throw typeof start === 'string' && start ? 'IS_MODE_SCHEDULED' : 'IS_MODE_NOT_LIVE';
        }
    }

    // The existing root.data lookup can use the one permitted inherited
    // getter. Compare an own descriptor when available, without calling that
    // getter a second time or treating an unavailable reference as verified.
    const data = own(root, 'data');
    if (data && data.value !== watch) throw 'IS_WATCH_ROOT_CHANGED';
    return [internal, player, details, microformat, format, broadcast, upcoming, dvr, liveContent, !!data, ...shown];
}
    try {
        const currentDocument = document;
        const root = currentDocument.querySelector('ytd-watch-flexy');
        if (!root) rejectAtSite('IS_WATCH_ROOT_ABSENT');
        if (root.ownerDocument !== currentDocument) stop('IS_WATCH_ROOT_WRONG_DOCUMENT');
        if (!root.isConnected) stop('IS_WATCH_ROOT_DISCONNECTED');
        readConfigAccessor();
        const snapshot = lookup(root, 'data', 1, true, false, 'WATCH_ROOT');
        if (!snapshot.present) rejectAtSite('IS_WATCH_DATA_MISSING');
        const watch = snapshot.value;
        const endpoint = required(required(watch, 'currentVideoEndpoint', 'IS_VIDEO_ENDPOINT_MISSING'), 'watchEndpoint', 'IS_WATCH_ENDPOINT_MISSING');
        const targetId = text(required(endpoint, 'videoId', 'IS_VIDEO_ID_MISSING'), 1024, 'INVALID_TARGET', true);
        const contents = required(required(watch, 'contents', 'IS_CONTENTS_MISSING'), 'twoColumnWatchNextResults', 'IS_WATCH_NEXT_MISSING');
        const renderer = required(required(contents, 'conversationBar', 'IS_CONVERSATION_BAR_MISSING'), 'liveChatRenderer', 'IS_CHAT_RENDERER_MISSING');
        // One original bounded descriptor walk. Only genuine absence can use
        // the original operation's private Native corroboration argument.
        const mode = lookup(renderer, 'isReplay', 2, false, false, 'CHAT_RENDERER');
        let livePlayer;
        if (!mode.present && nativeMode !== 'live' && nativeMode !== 'replay') {
            if (nativeMode !== undefined && nativeMode !== 'leftover') stop('IS_MODE_MISSING');
            livePlayer = sampleLivePlayer(root, watch, targetId);
        }
        const replay = mode.present ? mode.value : nativeMode === 'replay';
        if (replay !== true && replay !== false) stop('INVALID_MODE');
        const continuations = required(renderer, 'continuations', 'IS_CONTINUATIONS_MISSING');
        const token = required(required(required(continuations, '0', 'IS_FIRST_CONTINUATION_MISSING'), 'reloadContinuationData', 'IS_RELOAD_SEED_MISSING'), 'continuation', 'IS_CONTINUATION_MISSING');
        const continuation = text(token, 32768, 'INVALID_CONTINUATION', true);
        const chosen = selectContext();
        if (livePlayer) {
            const currentEndpoint = required(required(watch, 'currentVideoEndpoint', 'IS_VIDEO_ENDPOINT_MISSING'), 'watchEndpoint', 'IS_WATCH_ENDPOINT_MISSING');
            const currentTarget = text(required(currentEndpoint, 'videoId', 'IS_VIDEO_ID_MISSING'), 1024, 'INVALID_TARGET', true);
            if (currentTarget !== targetId) stop('IS_WATCH_ROOT_CHANGED');
            const current = sampleLivePlayer(root, watch, targetId);
            for (let i = 0; i < livePlayer.length; i++) {
                if (livePlayer[i] !== current[i]) stop('IS_WATCH_ROOT_CHANGED');
            }
        }
        if (document !== currentDocument) stop('IS_DOCUMENT_CHANGED');
        if (currentDocument.querySelector('ytd-watch-flexy') !== root) stop('IS_WATCH_ROOT_CHANGED');
        if (root.ownerDocument !== currentDocument) stop('IS_WATCH_ROOT_OWNER_CHANGED');
        if (!root.isConnected) stop('IS_WATCH_ROOT_DETACHED');
        const result = Object.create(null);
        result.status = 'OK'; result.source = chosen.source; result.targetId = targetId;
        result.mode = replay ? 'replay' : 'live'; result.continuation = continuation; result.context = chosen.context;
        return result;
    } catch (code) {
        const codes = [...["IS_FIRST_CONTINUATION_MISSING","IS_VIDEO_ENDPOINT_MISSING","IS_WATCH_ENDPOINT_MISSING","IS_VIDEO_ID_MISSING","IS_CONTENTS_MISSING","IS_WATCH_NEXT_MISSING","IS_CONVERSATION_BAR_MISSING","IS_CHAT_RENDERER_MISSING","IS_CONTINUATIONS_MISSING","IS_RELOAD_SEED_MISSING","IS_CONTINUATION_MISSING","IS_LOOKUP_NON_OBJECT","IS_CONTEXT_SELECTION_STATE","IS_YTCFG_NOT_OBJECT","IS_YTCFG_DATA_NOT_OBJECT","IS_WATCH_ROOT_ABSENT","IS_WATCH_ROOT_WRONG_DOCUMENT","IS_WATCH_ROOT_DISCONNECTED","IS_WATCH_DATA_MISSING","IS_MODE_MISSING","IS_MODE_ACCESSOR","IS_MODE_INVALID","IS_MODE_PLAYER_MISSING","IS_MODE_BROADCAST_MISSING","IS_MODE_OTHER_VIDEO","IS_MODE_DVR","IS_MODE_ENDED","IS_MODE_NOT_LIVE","IS_MODE_UPCOMING","IS_MODE_UPCOMING_LIVE","IS_MODE_LIVE_ONLY","IS_MODE_NOW_ONLY","IS_MODE_SCHEDULED","IS_DOCUMENT_CHANGED","IS_WATCH_ROOT_CHANGED","IS_WATCH_ROOT_OWNER_CHANGED","IS_WATCH_ROOT_DETACHED"], 'ABSENT_CONTEXT', 'INVALID_SOURCE', 'ACCESSOR_FORBIDDEN', 'PROTOTYPE_EXHAUSTED',
            'INVALID_CONTEXT', 'INVALID_CONTINUATION', 'INVALID_TARGET', 'INVALID_MODE',
            'INVALID_STRING', 'PRECHECK_LIMIT', 'EXTRACTION_EXCEPTION'];
        const result = Object.create(null);
        result.status = 'ERROR';
        result.code = code === siteFailure && siteCodes.includes(lookupFailure) ? lookupFailure :
            typeof code === 'string' && !siteCodes.includes(code) && codes.includes(code) ? code : 'EXTRACTION_EXCEPTION';
        return result;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = extractBootstrap;
})();
