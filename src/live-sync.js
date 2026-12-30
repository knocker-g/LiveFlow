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

module.exports = Object.freeze({ LIMITS, weigh, createWall, createKept });
