'use strict';
// The message that the stream has pinned, as told by the answers that are read anyway. Kept in memory for one video, apart from the
// comments that run over the picture: nothing here is counted, launched, stored, logged or sent.
//
// Three answers and not two: PINNED, NONE (an answer told that it was taken off or deleted) and UNKNOWN (nothing tells). Only PINNED is drawn.
// Silence is never NONE. After a time in which an answer may have been missed the state is UNKNOWN until an answer settles it.
const MOST = Object.freeze({ deleted: 4000, events: 400, ranges: 50, quiet: 120000, near: 3000, kept: 600, told: 200, after: 15 });
const id = value => typeof value === 'string' && value.length > 0 && value.length <= 512 ? value : null;
const names = value => value && typeof value === 'object' && !Array.isArray(value) ? Object.keys(value) : [];

// What one action says about a pinned message, or null. `parse` makes a message of a renderer, the same as for a comment.
// The same command also brings polls, redirects and summaries. Only the type of a pinned message is taken; what is not known is not guessed.
function readPinAction(action, parse) {
    const add = action?.addBannerToLiveChatCommand?.bannerRenderer?.liveChatBannerRenderer;
    if (add) {
        if (add.bannerType !== 'LIVE_CHAT_BANNER_TYPE_PINNED_MESSAGE') return null;
        const kinds = names(add.contents), renderer = kinds.length === 1 && kinds[0] === 'liveChatTextMessageRenderer' ? add.contents[kinds[0]] : null;
        const seconds = Number((action.addBannerToLiveChatCommand.bannerProperties ?? add.bannerProperties)?.autoCollapseDelay?.seconds);
        // One that can not be drawn still takes the place of the one before.
        return { type: 'PIN', action: id(add.actionId), item: id(renderer?.id), author: id(renderer?.authorExternalChannelId),
            stamp: Number(renderer?.timestampUsec) || 0, collapse: Number.isFinite(seconds) && seconds > 0 ? seconds : null, message: renderer ? parse(renderer) : null };
    }
    if (action?.removeBannerForLiveChatCommand) return { type: 'UNPIN', action: id(action.removeBannerForLiveChatCommand.targetActionId) };
    const gone = action?.markChatItemAsDeletedAction ?? action?.removeChatItemAction;
    if (gone) return id(gone.targetItemId) && { type: 'DELETE', item: id(gone.targetItemId) };
    const author = action?.markChatItemsByAuthorAsDeletedAction ?? action?.removeChatItemByAuthorAction;
    if (author) return id(author.externalChannelId) && { type: 'DELETE_AUTHOR', author: id(author.externalChannelId) };
    const other = action?.replaceChatItemAction;
    if (other && id(other.targetItemId)) {
        const renderer = other.replacementItem?.liveChatTextMessageRenderer;
        return renderer ? { type: 'REPLACE', item: id(other.targetItemId), message: parse(renderer) } : { type: 'DELETE', item: id(other.targetItemId) };
    }
    return null;
}

// What tells one version of a comment from another one with the same name. Null for one that is not there or can not be shown.
const versionOf = message => message ? JSON.stringify([message.messageType, message.message, message.purchaseAmountText, message.sticker?.url ?? '']) : null;

// What has to outlive the reader of a video: a deleted message never comes back, and one that was opened by itself once is not opened so again.
// One for a document, for one video at a time.
function createPinMemory() {
    let key = null;
    // `versions`: comments that were replaced, each with the version that holds now. Over the limit the one told longest ago is forgotten.
    const deleted = new Map(), authors = new Map(), versions = new Map(), opened = new Set();
    // The list is limited, and a post must not come back when it is forgotten. In a live chat every answer brings what is new: so what comes
    // later and was sent before the last word that was forgotten is refused, whoever sent it. `fresh`: the names that this answer itself forgot.
    let floor = 0, next = 0, stamp = 0, fresh = new Set();
    const bounded = (set, timeOf) => { while (set.size > MOST.deleted) { const [name, value] = set.entries().next().value; set.delete(name); if (timeOf) { fresh.add(name); next = Math.max(next, timeOf(value) || 0); } } };
    const forget = () => { floor = next = stamp = 0; fresh = new Set(); };
    const took = message => {
        const name = id(message?.id), author = id(message?.authorExternalChannelId);
        return name !== null && (versions.has(name) ? versions.get(name).version !== versionOf(message) : deleted.has(name)) ||
            author !== null && authors.has(author) && (Number(message.timestampUsec) || 0) <= authors.get(author);
    };
    return Object.freeze({
        of(next) { if (next !== key) { key = next; deleted.clear(); authors.clear(); versions.clear(); opened.clear(); forget(); } },
        // An answer begins. `newest`: the time of the newest comment read so far, in a live chat; null in an archive, which is read again from any place.
        turn(newest) { if (newest === null) { forget(); return; } floor = Math.max(floor, next); stamp = Math.max(stamp, newest); fresh = new Set(); },
        remove(item) { if (item) { versions.delete(item); deleted.delete(item); deleted.set(item, stamp); bounded(deleted, at => at); } },
        // As a comment only its old version goes; `undrawn`: as a pinned message it goes like a deleted one. One that was deleted stays so.
        replace(item, version, undrawn) {
            if (!item || deleted.has(item) && !versions.has(item)) return;
            versions.delete(item); versions.set(item, { version, stamp }); bounded(versions, one => one.stamp);
            if (undrawn) { deleted.delete(item); deleted.set(item, stamp); bounded(deleted, at => at); }
        },
        // Every message of this author up to this moment. A later one is a new message.
        removeAuthor(author, stamp) { if (author) { const until = Math.max(stamp, authors.get(author) ?? 0); authors.delete(author); authors.set(author, until); bounded(authors, at => at); } },
        // The same for a comment that runs over the picture: one that waits, or that comes with this answer or a later one.
        took,
        // For one that comes now: also refused when the word for it may be forgotten already.
        refused: message => took(message) || fresh.size > 0 && (fresh.has(id(message?.id)) || fresh.has(id(message?.authorExternalChannelId))) || floor > 0 && (Number(message?.timestampUsec) || 0) <= floor,
        gone: pin => pin.item !== null && deleted.has(pin.item) || authors.has(pin.author) && pin.stamp <= authors.get(pin.author),
        firstTime(pin) { const name = pin.item ?? pin.action; if (name === null || opened.has(name)) return false; opened.add(name); bounded(opened); return true; }
    });
}

const memories = new WeakMap();
function pinMemoryOf(document) {
    if (!memories.has(document)) memories.set(document, createPinMemory());
    return memories.get(document);
}

function createPinnedMessage(memory) {
    const UNKNOWN = Object.freeze({ state: 'UNKNOWN', pin: null });
    let mode = null, live = UNKNOWN, held = null, events = [], ranges = [], open = null, order = 0, latest = 0;
    // A live chat: what was pinned in the last ten minutes, each from the moment on at which an answer told it (seconds). For a picture behind the head.
    let line = [], toldAt = null;
    function clear() { mode = null; live = UNKNOWN; held = null; events = []; ranges = []; open = null; latest = 0; forgetLine(); }
    function forgetLine() { line = []; toldAt = null; }
    const shownBy = pin => pin && !memory.gone(pin) ? pin : null;
    function told(event, before) {
        if (event.type === 'PIN') latest = Math.max(latest, event.stamp);
        if (event.version !== undefined) memory.replace(event.item, event.version, event.type === 'DELETE');
        else if (event.type === 'DELETE') memory.remove(event.item);
        if (event.type === 'DELETE_AUTHOR') memory.removeAuthor(event.author, event.stamp === undefined ? latest : Math.max(before, event.stamp));
    }
    // One step of what is pinned. A removal that names another banner changes nothing. Without a name on the pinned one any removal ends it.
    function step(pin, event) {
        // The same one told again is no news: it stays the same object, and a box that is open stays open.
        if (event.type === 'PIN') return same(pin, event) ? { ...event, message: pin.message } : event;
        if (!pin) return pin;
        if (event.type === 'UNPIN') return pin.action === null || pin.action === event.action ? null : pin;
        if (event.type === 'REPLACE' && pin.item === event.item) return { ...pin, message: event.message };
        return pin;
    }
    const same = (a, b) => a !== null && a.item !== null && a.item === b.item && JSON.stringify(a.message) === JSON.stringify(b.message);
    // An answer may have been missed. What was known waits aside: only an answer that follows without a gap brings it back.
    function doubt() { if (mode === 'live' && held === null) { held = live; live = UNKNOWN; } }
    // The reader is over. The next one begins with its own first answer.
    function ended() { if (mode === 'live') { live = UNKNOWN; held = null; } }
    // `first`: the answer begins a chain. What is pinned is told by it, so nothing older is kept. `late`: it was asked for after its time,
    // and what was told between is perhaps not in it.
    // `latest` is the time of the newest comment read so far: what an author wrote later than a deletion stays.
    function answer(given) {
        // An archive that is read from another place on has the time of that place.
        const before = given.mode === 'replay' && given.first ? 0 : latest;
        latest = Math.max(before, given.latest || 0);
        if (given.mode !== mode) { const newest = latest; clear(); mode = given.mode; latest = newest; }
        memory.turn(mode === 'live' ? latest : null);
        for (const event of given.events) told(event, before);
        if (mode === 'live') {
            let { state, pin } = given.first || given.late ? UNKNOWN : held ?? live;
            held = null;
            for (const event of given.events) { const before = pin; pin = step(pin, event); state = pin ? 'PINNED' : before ? 'NONE' : state; }
            live = { state, pin };
            keepLine(given);
            return;
        }
        // An archive: what is pinned belongs to a time of the video. A chain covers it from its first answer on.
        if (given.first || !open) {
            if (open) ranges.push(open);
            while (ranges.length > MOST.ranges) ranges.shift();
            // An answer that begins within the first seconds of the video begins with the video.
            const from = given.from ?? 0;
            open = { from: from < 5000 ? 0 : from, to: from < 5000 ? 0 : from };
            open.seen = open.to;
        }
        for (const event of given.events) {
            // One that is older than the place asked for holds from that place on. How long it was there before is not told.
            const at = Math.max(open.from, Number.isFinite(event.at) ? event.at : open.from);
            events.push({ ...event, at, order: order++ });
        }
        if (Number.isFinite(given.to)) open.to = Math.max(open.to, given.to);
        // A quiet stretch has no comment to end with. That it was read is known by where the video was.
        open.seen = Math.max(open.seen, open.to, Number.isFinite(given.place) ? given.place : 0);
        events.sort((a, b) => a.at - b.at || a.order - b.order);
        while (events.length > MOST.events) { const old = events.shift(); for (const one of [...ranges, open]) one.from = Math.max(one.from, old.at + 1); }
    }
    // A state is never carried back before the word for it, and a gap ends all that was known before it.
    function keepLine(given) {
        if (given.first || given.late || !Number.isFinite(given.wall)) forgetLine();
        if (!Number.isFinite(given.wall)) return;
        for (const event of given.events) if (event.type === 'REPLACE') line = line.map(one => one.pin?.item === event.item ? { ...one, pin: { ...one.pin, message: event.message } } : one);
        // Not only hidden: a word for a deletion may be forgotten before the ten minutes are over.
        line = line.map(one => one.pin && memory.gone(one.pin) ? { at: one.at, state: 'NONE', pin: null } : one);
        const last = line.at(-1), pin = shownBy(live.pin), state = live.pin && !pin ? 'NONE' : live.state;
        if (!last || last.state !== state || last.pin !== pin) line.push({ at: given.wall, state, pin });
        toldAt = given.wall;
        while (line.length > 1 && line[1].at <= given.wall - MOST.kept || line.length > MOST.told) line.shift();
    }
    // What was pinned when the head of the live was at this place.
    function timed(time) {
        if (!line.length || !(time >= line[0].at) || time > toldAt + MOST.after || time < toldAt - MOST.kept) return UNKNOWN;
        const { state, pin } = line.findLast(one => one.at <= time);
        return pin ? { state: 'PINNED', pin } : state === 'UNKNOWN' ? UNKNOWN : { state: 'NONE', pin: null };
    }
    // What was read without a gap around this place of the video. The chain that goes on now is trusted a little beyond its last answer.
    function coverage(at, beyond) {
        const all = [...ranges, { from: open.from, to: open.seen + beyond }].filter(one => one.to >= one.from).sort((a, b) => a.from - b.from);
        let found = null;
        for (const one of all) {
            if (found && one.from <= found.to) found = { from: found.from, to: Math.max(found.to, one.to) };
            else { if (found && at >= found.from && at <= found.to) break; found = { ...one }; }
        }
        return found && at >= found.from && at <= found.to ? found : null;
    }
    // At a place of the video in milliseconds. In a live chat the place does not count. `steady`: it is shown already and the video only goes on.
    // `behind`: a live picture behind its head, { state, at } of the live view. Then never what is pinned now.
    function current(at, steady = false, behind = null) {
        if (mode === 'live' && behind) return behind.state === 'SYNC' ? timed(behind.at) : UNKNOWN;
        if (mode === 'live') { const pin = shownBy(live.pin); return pin ? { state: 'PINNED', pin } : { state: live.state === 'UNKNOWN' ? 'UNKNOWN' : 'NONE', pin: null }; }
        const range = mode === 'replay' && open && Number.isFinite(at) ? coverage(at, steady ? MOST.quiet : MOST.near) : null;
        if (!range) return UNKNOWN;
        let pin = null, any = false;
        for (const event of events) {
            if (event.at < range.from || event.at > at) continue;
            if (event.type === 'PIN' || event.type === 'UNPIN') any = true;
            pin = step(pin, event);
        }
        pin = shownBy(pin);
        if (pin) return { state: 'PINNED', pin };
        return any ? { state: 'NONE', pin: null } : UNKNOWN;
    }
    return Object.freeze({ answer, current, clear, doubt, ended, forgetLine, live: () => mode === 'live' });
}

module.exports = Object.freeze({ MOST, readPinAction, versionOf, createPinMemory, pinMemoryOf, createPinnedMessage });
