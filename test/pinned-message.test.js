'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const core = require('../src/chat-read-core.js');
const { readPinAction, createPinMemory, createPinnedMessage, MOST } = require('../src/pinned-message.js');
const { placeOf, secondsOf, createDue } = require('../src/pinned-display.js');

const TYPE = 'LIVE_CHAT_BANNER_TYPE_PINNED_MESSAGE';
const renderer = (id, text = 'text ' + id, more = {}) => ({ id, message: { runs: [{ text }] }, authorName: { simpleText: 'name' }, authorExternalChannelId: 'owner', timestampUsec: '100', ...more });
const pin = (action, id, more = {}) => ({ addBannerToLiveChatCommand: { bannerRenderer: { liveChatBannerRenderer: { bannerType: TYPE, actionId: action, contents: { liveChatTextMessageRenderer: renderer(id) }, ...more } },
    bannerProperties: { autoCollapseDelay: { seconds: '7' } } } });
const unpin = action => ({ removeBannerForLiveChatCommand: { targetActionId: action } });
const comment = (id, more) => ({ addChatItemAction: { item: { liveChatTextMessageRenderer: renderer(id, 'text ' + id, more) } } });
const wrap = (at, ...actions) => ({ replayChatItemAction: { videoOffsetTimeMsec: String(at), actions } });
const answer = actions => ({ continuationContents: { liveChatContinuation: { actions } } });
const EMPTY = 'UNKNOWN';
function live(...answers) {
    const memory = createPinMemory(), message = createPinnedMessage(memory);
    memory.of('video');
    const next = (actions, first = false, late = false) => {
        const events = [], messages = core.extractChatMessagesFromResponse(answer(actions), core.collectPins(events));
        message.answer({ mode: 'live', first, late, events, latest: Math.max(0, ...messages.map(one => Number(one.timestampUsec))) });
        const now = message.current(NaN);
        return now.state + (now.pin ? ':' + now.pin.message.message : '');
    };
    return { memory, message, next, all: answers.map((one, index) => next(one, index === 0)) };
}
function archive() {
    const memory = createPinMemory(), message = createPinnedMessage(memory);
    memory.of('video');
    return { message, read(actions, first = null) {
        const events = [], messages = core.extractReplayChatMessagesFromResponse(answer(actions), core.collectPins(events)), offsets = messages.map(one => one.replayOffsetMsec);
        message.answer({ mode: 'replay', first: first !== null, events, latest: 0, from: Math.min(first ?? Infinity, ...offsets), to: offsets.length ? Math.max(...offsets) : null });
    }, at(ms) { const now = message.current(ms); return now.state + (now.pin ? ':' + now.pin.message.message : ''); } };
}

test('pinned, changed, taken off: one at most, and three answers', () => {
    const { message } = live();
    assert.equal(message.current().state, 'UNKNOWN', 'nothing was read');
    const seen = live([comment('a'), pin('A', 'a')], [], [pin('B', 'b')], [unpin('A')], [unpin('B')], [pin('C', 'c'), unpin('C'), pin('D', 'd')]);
    assert.deepEqual(seen.all, ['PINNED:text a', 'PINNED:text a', 'PINNED:text b', 'PINNED:text b', 'NONE', 'PINNED:text d']);
    assert.deepEqual(live([], [], [pin('A', 'a')]).all, [EMPTY, EMPTY, 'PINNED:text a'], 'silence is not the news that there is none');
});

test('only the type of a pinned message is taken', () => {
    const other = type => pin('X', 'x', { bannerType: type });
    for (const type of ['LIVE_CHAT_BANNER_TYPE_CROSS_CHANNEL_REDIRECT', 'LIVE_CHAT_BANNER_TYPE_CHAT_SUMMARY', 'LIVE_CHAT_BANNER_TYPE_ACTIVE_POLL', 'SOMETHING_NEW', undefined])
        assert.deepEqual(live([pin('A', 'a')], [other(type)], [unpin('X')]).all, ['PINNED:text a', 'PINNED:text a', 'PINNED:text a'], String(type));
    // Of the right type but not to be drawn: the message before it is not pinned any more.
    const seen = live([pin('A', 'a')], []);
    seen.message.answer({ mode: 'live', first: false, latest: 0, events: [readPinAction(pin('B', 'b', { contents: { somethingNew: {} } }), value => value)] });
    assert.equal(seen.message.current().pin.message, null);
});

test('a comment that is also pinned stays one comment, and a pin alone is none', () => {
    const list = [], actions = answer([comment('a'), pin('A', 'a'), comment('b'), unpin('A'), { markChatItemAsDeletedAction: { targetItemId: 'b' } }]);
    const plain = core.extractChatMessagesFromResponse(actions), seen = core.extractChatMessagesFromResponse(actions, core.collectPins(list));
    assert.deepEqual(seen, plain);
    assert.deepEqual(seen.map(one => one.id), ['a', 'b']);
    assert.deepEqual(list.map(one => one.type), ['PIN', 'UNPIN', 'DELETE']);
    // The counts of the parser are the same with and without it.
    const counts = pins => { const trace = core.createLiveParserTrace(); core.extractLiveChatMessagesWithTrace(actions, trace, pins); return trace.snapshot(); };
    assert.deepEqual(counts(core.collectPins([])), counts(null));
    const past = answer([wrap(5, comment('a'), pin('A', 'a')), wrap(-900, pin('B', 'b')), wrap('x', comment('c'))]);
    const counted = pins => { const trace = core.createReplayParserTrace(); core.extractReplayChatMessagesWithTrace(past, trace, pins); return trace.snapshot(); };
    assert.deepEqual(counted(core.collectPins([])), counted(null));
});

test('what is broken is left out and never stops the reading of the comments', () => {
    const bad = [null, 1, {}, { addBannerToLiveChatCommand: null }, { addBannerToLiveChatCommand: { bannerRenderer: { liveChatBannerRenderer: { bannerType: TYPE, contents: 5 } } } },
        { get addBannerToLiveChatCommand() { throw Error('x'); } }, { removeBannerForLiveChatCommand: 1 }, { replaceChatItemAction: { targetItemId: 'a' } }, comment('z')];
    const list = [];
    assert.deepEqual(core.extractChatMessagesFromResponse(answer(bad), core.collectPins(list)).map(one => one.id), ['z']);
    assert.ok(list.every(one => typeof one.type === 'string'));
});

test('a deleted message goes and never comes back, also when it is pinned again', () => {
    const gone = [{ markChatItemAsDeletedAction: { targetItemId: 'a' } }, { removeChatItemAction: { targetItemId: 'a' } }, { replaceChatItemAction: { targetItemId: 'a', replacementItem: { liveChatPlaceholderItemRenderer: {} } } }];
    for (const one of gone) assert.deepEqual(live([pin('A', 'a')], [one], [pin('B', 'a')], [pin('C', 'c')]).all, ['PINNED:text a', 'NONE', 'NONE', 'PINNED:text c']);
    // The deletion may come first.
    assert.deepEqual(live([gone[0]], [pin('A', 'a')]).all, [EMPTY, 'NONE']);
    for (const name of ['markChatItemsByAuthorAsDeletedAction', 'removeChatItemByAuthorAction']) {
        const by = author => ({ [name]: { externalChannelId: author } });
        assert.deepEqual(live([pin('A', 'a')], [by('someone')], [by('owner')], [pin('B', 'a')]).all, ['PINNED:text a', 'PINNED:text a', 'NONE', 'NONE']);
        // What the same author writes later is a new message.
        const later = pin('B', 'b'); later.addBannerToLiveChatCommand.bannerRenderer.liveChatBannerRenderer.contents.liveChatTextMessageRenderer.timestampUsec = '200';
        assert.deepEqual(live([pin('A', 'a')], [by('owner')], [later]).all, ['PINNED:text a', 'NONE', 'PINNED:text b']);
    }
    assert.deepEqual(live([pin('A', 'a')], [{ replaceChatItemAction: { targetItemId: 'a', replacementItem: { liveChatTextMessageRenderer: renderer('a', 'new') } } }]).all, ['PINNED:text a', 'PINNED:new']);
    // The one before does not come back in the place of a deleted one.
    assert.deepEqual(live([pin('A', 'a')], [pin('B', 'b')], [{ markChatItemAsDeletedAction: { targetItemId: 'b' } }]).all, ['PINNED:text a', 'PINNED:text b', 'NONE']);
});

test('a new reader and another video begin again; a deletion outlives the reader and not the video', () => {
    const seen = live([pin('A', 'a')]);
    assert.equal(seen.next([], true), EMPTY, 'the first answer of a new chain tells it again or nothing is known');
    seen.next([pin('A', 'a')], true); seen.next([{ markChatItemAsDeletedAction: { targetItemId: 'a' } }]);
    const second = createPinnedMessage(seen.memory), events = [readPinAction(pin('A', 'a'), value => value)];
    second.answer({ mode: 'live', first: true, latest: 0, events });
    assert.equal(second.current().state, 'NONE');
    seen.memory.of('other'); assert.equal(second.current().state, 'PINNED');
    second.clear(); assert.equal(second.current().state, 'UNKNOWN');
    seen.message.answer({ mode: 'replay', first: true, latest: 0, events: [], from: 9000, to: 9000 });
    assert.equal(seen.message.current(9000).state, 'UNKNOWN', 'the end of the live chat is not the archive');
});

test('one opens by itself only once', () => {
    const memory = createPinMemory(); memory.of('v');
    assert.deepEqual([memory.firstTime({ item: 'a', action: 'A' }), memory.firstTime({ item: 'a', action: 'B' }), memory.firstTime({ item: null, action: 'A' }), memory.firstTime({ item: null, action: null })], [true, false, true, false]);
    memory.of('w'); assert.equal(memory.firstTime({ item: 'a', action: 'A' }), true);
});

test('an archive shows it from its time on, never before', () => {
    const v = archive();
    v.read([wrap(1000, comment('x')), wrap(20000, comment('a'), pin('A', 'a')), wrap(50000, unpin('A')), wrap(60000, pin('B', 'b')), wrap(70000, comment('y'))], 0);
    assert.deepEqual([0, 19999, 20000, 49999, 50000, 60000, 300000].map(v.at), [EMPTY, EMPTY, 'PINNED:text a', 'PINNED:text a', 'NONE', 'PINNED:text b', EMPTY]);
    v.read([wrap(90000, unpin('B'), comment('z'))]);
    assert.deepEqual([80000, 90000, 30000].map(v.at), ['PINNED:text b', 'NONE', 'PINNED:text a']);
});

test('one that was pinned before the start is there at the start', () => {
    const v = archive();
    v.read([wrap(-60000, pin('A', 'a')), wrap(4000, comment('x'))], 300);
    assert.equal(v.at(0), 'PINNED:text a');
});

test('after a seek only what is known is told', () => {
    const v = archive();
    v.read([wrap(1000, pin('A', 'a')), wrap(60000, comment('x'))], 0);
    v.read([wrap(600000, comment('y')), wrap(660000, comment('z'))], 605000);
    assert.equal(v.at(605000), 'UNKNOWN', 'nobody told what is pinned here');
    assert.equal(v.at(30000), 'PINNED:text a', 'what was read before still holds');
    assert.equal(v.at(200000), 'UNKNOWN', 'never read');
    assert.equal(v.at(599000), 'UNKNOWN');
    v.read([wrap(700000, unpin('A'), comment('n'))]);
    assert.equal(v.at(700000), 'NONE');
    // Read without a gap from the start again: the two parts are one.
    v.read([wrap(60000, comment('x')), wrap(605000, comment('q'))], 60000);
    assert.equal(v.at(605000), 'PINNED:text a');
    assert.equal(v.at(700000), 'NONE');
    // A pin that the answer after a seek names with its old time holds from the place on, not for the part that was not read.
    const w = archive();
    w.read([wrap(1000, comment('x')), wrap(2000, comment('x2'))], 0);
    w.read([wrap(900000, pin('A', 'a'), comment('y')), wrap(910000, comment('z'))], 905000);
    assert.deepEqual([500000, 899999, 905000].map(w.at), ['UNKNOWN', 'UNKNOWN', 'PINNED:text a']);
});

test('after a time in which an answer may have been missed the old one waits until it is confirmed', () => {
    const known = (...more) => { const v = live([pin('A', 'a')]); v.message.doubt(); assert.equal(v.message.current().state, 'UNKNOWN'); return v.next(...more); };
    assert.equal(known([]), 'PINNED:text a', 'an answer that follows without a gap');
    assert.equal(known([unpin('A')]), 'NONE');
    assert.equal(known([pin('B', 'b')]), 'PINNED:text b');
    assert.equal(known([], false, true), EMPTY, 'an answer after a gap that tells nothing');
    assert.equal(known([unpin('Z')], false, true), EMPTY);
    assert.equal(known([pin('A', 'a')], false, true), 'PINNED:text a', 'told again');
    assert.equal(known([], true), EMPTY, 'another reader');
    // Also when nobody noticed the gap before the answer came, and it does not come back later.
    const v = live([pin('A', 'a')]);
    assert.deepEqual([v.next([], false, true), v.next([]), v.next([comment('x')])], [EMPTY, EMPTY, EMPTY]);
    // Twice in doubt is no more than once; a deletion that came between holds.
    const w = live([pin('A', 'a')]); w.message.doubt(); w.message.doubt(); assert.equal(w.next([]), 'PINNED:text a');
    w.message.doubt(); assert.equal(w.next([{ markChatItemAsDeletedAction: { targetItemId: 'a' } }]), 'NONE'); assert.equal(w.next([pin('B', 'a')], false, true), 'NONE');
    const x = live([pin('A', 'a')]); x.message.ended(); assert.equal(x.message.current().state, 'UNKNOWN'); assert.equal(x.next([]), EMPTY);
});

test('the removal of the one before does not touch the new one, also after a gap', () => {
    assert.deepEqual(live([pin('A', 'a')], [pin('B', 'b')], [unpin('A')], [unpin('B')]).all.slice(1), ['PINNED:text b', 'PINNED:text b', 'NONE']);
    const v = live([pin('A', 'a')]); v.message.doubt();
    assert.deepEqual([v.next([pin('B', 'b')], false, true), v.next([unpin('A')])], ['PINNED:text b', 'PINNED:text b']);
});

test('the same one told again is no news', () => {
    const v = live([pin('A', 'a')]), before = v.message.current().pin.message;
    v.next([pin('A', 'a')]); assert.equal(v.message.current().pin.message, before);
    v.next([pin('A2', 'a')]); assert.equal(v.message.current().pin.message, before); assert.equal(v.next([unpin('A')]), 'PINNED:text a'); assert.equal(v.next([unpin('A2')]), 'NONE');
});

test('an archive is trusted only near what was read', () => {
    const v = archive(); v.read([wrap(1000, pin('A', 'a')), wrap(30000, comment('x'))], 0);
    assert.equal(v.at(32000), 'PINNED:text a'); assert.equal(v.at(60000), EMPTY, 'after a jump');
    assert.equal(v.message.current(60000, true).state, 'PINNED', 'the video goes on in a quiet stretch'); assert.equal(v.message.current(200000, true).state, 'UNKNOWN');
});

test('nothing grows without a bound', () => {
    const v = archive(), list = [];
    for (let k = 0; k < 3 * MOST.events; k++) list.push(wrap(1000 * k, pin('P' + k, 'i' + k)));
    v.read([...list, wrap(9e6, comment('x'))], 0);
    assert.equal(v.at(1000 * (3 * MOST.events - 1)), `PINNED:text i${3 * MOST.events - 1}`);
    assert.equal(v.at(5000), 'UNKNOWN', 'what was dropped is not known any more');
});

test('a missed time is told by the steady clock, and a sleep by the clock of the day', () => {
    let steady = 1000, day = 5e12;
    const due = createDue({ steady: () => steady, day: () => day });
    assert.equal(due.over(), -Infinity); due.set(null); assert.equal(due.over(), -Infinity);
    due.set(5000); assert.equal(due.over(), -5000);
    steady += 9000; day += 9000; assert.equal(due.over(), 4000);
    day -= 1e9; assert.equal(due.over(), 4000, 'a clock that is set back hides nothing');
    due.set(5000); steady += 100; day += 3.6e6; assert.ok(due.over() > 3e6, 'the computer slept');
});

test('the box keeps away from every other one, and there may be no place', () => {
    const room = { left: 0, top: 0, width: 1000, height: 500 }, size = { width: 300, height: 40 };
    assert.deepEqual(placeOf(size, room, []), { left: 350, top: 8 });
    const lines = { left: 200, top: 0, width: 600, height: 60 }, at = placeOf(size, room, [lines]);
    assert.ok(at.top >= 60);
    assert.ok(placeOf(size, room, [{ left: 0, top: 0, width: 520, height: 500 }]).left >= 520);
    assert.equal(placeOf(size, room, [{ left: 0, top: 0, width: 1000, height: 240 }]), null, 'never below the middle');
    assert.equal(placeOf({ width: 1200, height: 40 }, room, []), null);
    assert.deepEqual([null, 1, 7, 99].map(collapse => secondsOf({ collapse })), [7, 5, 7, 15]);
});
