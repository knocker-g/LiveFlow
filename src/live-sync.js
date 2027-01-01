'use strict';
// For a live video that is watched behind its head: the comments of the last ten minutes, and which of them belong to the picture shown.
// Everything is in the memory of the page and only of answers that are read anyway. Nothing is stored, sent, logged or asked for here.
const LIMITS = Object.freeze({ keep: 600, max: 20000, weight: 8 * 1048576, spread: 8 });

// About the letters and the addresses a comment brings of its own, in bytes. Not exact: it only stops a chat of very heavy comments.
function weigh(message) {
    let sum = 120 + (message.message?.length ?? 0) * 2;
    for (const run of message.messageRuns ?? []) sum += run.type === 'text' ? 60 + (run.text?.length ?? 0) * 2 : 160;
    return sum;
}

// A clock in seconds that also counts the time a computer slept, during which the steady clock may stand still.
function createWall({ steady, day }) {
    let last = null, slept = 0;
    return () => {
        const now = { steady: steady() / 1000, day: day() / 1000 };
        if (last) { const more = now.day - last.day - (now.steady - last.steady); if (more > 5) slept += more; }
        last = now;
        return now.steady + slept;
    };
}

// The comments by the time at which they were at the head. The very objects that are shown are kept: what the pictures know of a comment
// hangs on the object, so a copy would lose it. No picture is kept, only its address.
function createKept(limits = LIMITS) {
    let answers = [], count = 0, weight = 0, since = null, words = new Map(), older = new Map(), turned = null;
    // Equal words are one string. Two halves in turn: a word that was not met for a whole half falls away without a walk over everything.
    function word(text) {
        if (typeof text !== 'string' || !text) return text;
        let one = words.get(text);
        if (one === undefined) { one = older.get(text) ?? text; words.set(one, one); }
        return one;
    }
    function share(message) {
        for (const key of ['authorName', 'authorPhoto', 'authorExternalChannelId']) if (message[key]) message[key] = word(message[key]);
        for (const run of message.messageRuns ?? []) if (run.type !== 'text') { run.url = word(run.url); run.alt = word(run.alt); }
    }
    function clear() { answers = []; count = 0; weight = 0; since = null; words = new Map(); older = new Map(); turned = null; }
    function trim(wall) {
        let n = 0;
        while (n < answers.length && (answers[n].at < wall - limits.keep || count > limits.max || weight > limits.weight)) {
            count -= answers[n].list.length; weight -= answers[n].weight; since = answers[n].at + 0.001; n++;
        }
        if (n) answers.splice(0, n);
    }
    const stampOf = message => (Number(message.timestampUsec) || 0) / 1e6;
    return Object.freeze({
        // One answer, read without a gap after the one before. The comments keep the distances they were sent with.
        came(wall, messages) {
            since ??= wall;
            if (turned === null || wall - turned >= limits.keep) { older = words; words = new Map(); turned = wall; }
            const newest = Math.max(0, ...messages.map(stampOf)), low = Math.max(since, answers.at(-1)?.at ?? since);
            // An answer larger than everything that may be kept keeps its newest.
            const list = messages.slice(-limits.max).map(message => {
                share(message);
                return { message, at: Math.max(low, wall - Math.min(limits.spread, Math.max(0, newest - stampOf(message)))), weight: weigh(message) };
            }).sort((a, b) => a.at - b.at);
            if (list.length) {
                const own = list.reduce((sum, one) => sum + one.weight, 0);
                answers.push({ at: wall, list, weight: own }); count += list.length; weight += own;
            }
            trim(wall);
        },
        // Taken back by the stream: gone from the memory at once, all of one answer in one walk.
        drop(test) {
            for (const answer of answers) {
                const left = answer.list.filter(one => !test(one.message));
                if (left.length === answer.list.length) continue;
                count -= answer.list.length - left.length; weight -= answer.weight;
                answer.list = left; answer.weight = left.reduce((sum, one) => sum + one.weight, 0); weight += answer.weight;
            }
            answers = answers.filter(answer => answer.list.length);
        },
        // From here on nothing is missing. Null: nothing is kept.
        from: wall => since === null ? null : Math.max(since, wall - limits.keep),
        between(a, b) {
            const found = [];
            for (const answer of answers) { if (answer.at < a) continue; if (answer.at - limits.spread >= b) break; for (const one of answer.list) if (one.at >= a && one.at < b) found.push(one.message); }
            return found;
        },
        trim, clear,
        state: () => Object.freeze({ count, weight, answers: answers.length, words: words.size + older.size })
    });
}

// Seconds. behind, near: from more than ten the picture is behind the head, until less than four. step: what may lie between two measures of the
// same place. leap: more between two looks is a jump. sure: so long the picture has to go on by itself before its place tells anything new.
const PLACE = Object.freeze({ behind: 10, near: 4, step: 3, leap: 1.5, sure: 2 });

// Where the picture is, as the time at which the head of the live was there. It is learned while the viewer is at the head: the numbers of the
// video run on with the clock. What the player has loaded, how far it can seek and how long the video is tell nothing here: on a device the
// seek range ended an hour after the head. When the numbers are lost, the present place is taken as the head, but never for a viewer who was behind.
// `known`: what the display of before had learned of the very same picture, or null.
function createPlace(limits = PLACE, known = null) {
    let head = known?.head ?? null, behind = known?.behind === true, lost = known?.lost === true, shown = null, last = null, cut = null, steady = 0;
    const lagOf = (wall, place) => wall + head - place;
    function anchor(wall, place) { head = place - wall; behind = false; lost = false; shown = null; }
    const isBehind = () => head !== null && (lost || behind);
    return Object.freeze({
        // The picture plays here now. `from`: since when the comments are kept without a gap. `atHead`: the player shows its sign for the head.
        // Gives the stretch of time [a, b) that went by on the picture since the last look, when it is behind the head.
        look(wall, place, from = null, atHead = false) {
            const step = last === null ? -1 : place - last;
            steady = step >= 0 && step <= limits.leap ? steady + step : 0;
            const sure = steady >= limits.sure;
            last = place;
            if (head === null) { if (sure) anchor(wall, place); return null; }
            if (cut !== null) {
                const known = Math.abs(lagOf(wall, place)) <= limits.step || cut.place !== null && Math.abs(place - cut.place) <= limits.step;
                const before = cut;
                cut = null; shown = null;
                if (!known) { steady = 0; if (before.behind) lost = true; else { head = null; behind = false; } return null; }
            }
            if (lost) { if (sure && (atHead || Math.abs(lagOf(wall, place)) <= limits.step)) anchor(wall, place); return null; }
            // Far ahead of the head: for a moment only, as at the end of the seek range. It has to go on by itself first.
            if (lagOf(wall, place) < -limits.step && !sure) { shown = null; return null; }
            if (lagOf(wall, place) < 0) head = place - wall;
            // Nothing is kept here although the player says that this is the head: what was learned is wrong.
            if (atHead && sure && behind && !(from !== null && place - head >= from)) { anchor(wall, place); return null; }
            const lag = lagOf(wall, place), was = behind, before = shown;
            behind = was ? lag >= limits.near : lag > limits.behind;
            shown = place;
            if (!behind && !was) return null;
            const goesOn = before !== null && place >= before && place - before <= limits.leap;
            // Caught up by playing faster: what is left up to the head comes now.
            if (!behind) { shown = null; return goesOn ? [before - head, Infinity] : null; }
            return goesOn ? [before - head, place - head] : null;
        },
        // A jump of the viewer. Nothing between the two places is caught up with.
        jump() { shown = null; steady = 0; },
        // An advertisement or another source: the numbers may begin anew after it.
        cut() { if (head !== null) cut ??= { place: last, behind: isBehind() }; },
        end() { head = null; behind = false; lost = false; shown = null; last = null; cut = null; steady = 0; },
        isBehind,
        known: () => head === null || cut !== null ? null : Object.freeze({ head, behind, lost }),
        time: () => head === null || lost || last === null ? null : last - head
    });
}

// Both together, for one page. HEAD: what comes is shown as it always was. SYNC: behind the head, and the comments of this place are kept.
// HOLD: behind, and they are not kept: nothing is shown. Why the picture is behind makes no difference.
function createLiveView({ wall, picture, active, show = () => {}, withdraw = () => {}, changed = () => {}, later, cancel, known = null }) {
    const kept = createKept(), place = createPlace(PLACE, known);
    let live = false, said = 'HEAD', due = null, timer = null, drawn = new WeakSet();
    function state() {
        if (!live || !place.isBehind()) return 'HEAD';
        const from = kept.from(wall()), time = place.time();
        return from !== null && time !== null && time >= from ? 'SYNC' : 'HOLD';
    }
    function tell() {
        const next = state();
        if (next === said) return;
        const before = said;
        said = next;
        // What still waits belongs to the head.
        if (before === 'HEAD') withdraw(message => { drawn.delete(message); });
        changed(next);
    }
    function look() {
        if (!live) return;
        const seen = picture();
        let went = null;
        if (seen === 'AD') place.cut();
        else if (seen) { const now = wall(), from = kept.from(now); went = place.look(now, seen.place, from, seen.atHead); if (went && from === null) went = null; }
        tell();
        // What started at the head shortly before does not start again when the picture falls behind by itself.
        const list = went && active() ? kept.between(went[0], went[1]).filter(message => !drawn.has(message)) : [];
        if (list.length) show(list);
    }
    function forget() { if (said !== 'HEAD') withdraw(); kept.clear(); }
    function end() { forget(); drawn = new WeakSet(); place.end(); live = false; due = null; if (timer !== null) cancel(timer); timer = null; tell(); }
    // Also when no answer comes any more, nothing stays longer than it may.
    function age(seconds) { if (timer !== null) cancel(timer); timer = later(() => { timer = null; kept.trim(wall()); if (kept.state().count) age(10); tell(); }, seconds * 1000); }
    return Object.freeze({
        // One answer of the reader. `gone`: a test for what it takes back, or null. `refused`: the same for what comes now.
        came(told, messages, gone, refused) {
            if (told.mode !== 'live') return end();
            const now = wall();
            live = true;
            // Something may be missing between the answer before and this one: nothing of before is complete any more.
            if (told.first || told.late || due !== null && now > due + 60) forget();
            due = Number.isFinite(told.due) ? now + told.due / 1000 : null;
            if (gone) kept.drop(gone);
            if (active()) { kept.came(now, messages.filter(message => !refused(message))); age(LIMITS.keep + 1); } else forget();
            look();
        },
        // The reader is over.
        stopped() { forget(); due = null; tell(); },
        look, end,
        jump() { place.jump(); drawn = new WeakSet(); },
        // This comment waits for its start or has started.
        drawn(message) { drawn.add(message); },
        cut() { place.cut(); },
        // The display is off, or the chat of the site itself is seen: nothing is kept. The place is still known afterwards.
        refresh() { if (!active()) { forget(); tell(); } },
        state,
        known: place.known,
        now: () => Object.freeze({ state: state(), at: place.time(), wall: wall() }),
        kept: () => kept.state()
    });
}

module.exports = Object.freeze({ LIMITS, PLACE, weigh, createWall, createKept, createPlace, createLiveView });
