'use strict';
// The start of a premiere on a page that was open before: the player goes on by itself, and the data of the page stays that of the wait.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const extract = require('../src/bootstrap-extractor.js');
const { createBootstrapCourier } = require('../src/bootstrap-coordinator.js');

// The page of a video that is announced, and the player as it is while the broadcast runs. change alters one thing of it.
function stale(change = () => {}) {
    const p = {
        classes: new Set(['html5-video-player', 'playing-mode']), label: true, slates: [], links: 1, videos: 1, players: 1,
        video: { paused: false, ended: false, seeking: false, readyState: 4, currentTime: 12.5 },
        text: 'A  synthetic\n premiere ', href: 'https://www.youtube.com/watch?v=target',
        details: { videoId: 'target', title: 'A synthetic premiere', isUpcoming: true, isLiveContent: false },
        broadcast: { isLiveNow: false, startTimestamp: 'x' }, playability: { status: 'LIVE_STREAM_OFFLINE' }, page: 'target', between: null
    };
    change(p);
    const times = (n, x) => Array.from({ length: n }, () => x);
    const link = { get textContent() { return p.text; }, getAttribute: name => name === 'href' ? p.href : null };
    const player = {
        matches: list => list.split(',').some(x => p.classes.has(x.trim().slice(1))),
        querySelector: x => x === '.ytp-time-display.ytp-live' && p.label ? {} : null,
        querySelectorAll: x => x === 'video' ? times(p.videos, p.video) : x === '.ytp-title-link' ? times(p.links, link) :
            x === '.ytp-offline-slate' ? p.slates.map(seen => ({ getClientRects: () => seen ? [{}] : [] })) : []
    };
    const token = { reloadContinuationData: { continuation: 'opaque' } };
    const data = { currentVideoEndpoint: { watchEndpoint: { videoId: p.page } }, contents: { twoColumnWatchNextResults: { conversationBar: { liveChatRenderer: {
        continuations: new Proxy([token], { getOwnPropertyDescriptor(o, k) { if (k === '0') { p.between?.(p); p.between = null; } return Object.getOwnPropertyDescriptor(o, k); } }) } } } } };
    const root = { data, isConnected: true, querySelectorAll: x => x === '#movie_player' ? times(p.players, player) : [],
        __data: { playerData: { videoDetails: p.details, playabilityStatus: p.playability, microformat: { playerMicroformatRenderer: { liveBroadcastDetails: p.broadcast } } } } };
    const document = { querySelector: () => root }; root.ownerDocument = document; Object.assign(p, { root, data, document });
    return { document, window: { INNERTUBE_CONTEXT: { client: { clientName: 'WEB' } } } };
}
const run = (f, word) => JSON.parse(JSON.stringify(vm.runInNewContext(`(${extract.toString()})(${word === undefined ? '' : JSON.stringify(word)})`, f)));

test('a premiere that runs in the player is read as live, though the page still announces it', () => {
    for (const change of [() => {}, p => { p.href = null; }, p => { p.href = '/watch?list=x&v=target&t=1s'; }, p => { p.slates = [false, false]; },
        p => { delete p.broadcast.isLiveNow; }, p => { p.details.isLive = false; }, p => { p.details.isLiveContent = true; }]) {
        const result = run(stale(change));
        assert.equal(result.mode, 'live'); assert.equal(result.targetId, 'target'); assert.equal(result.continuation, 'opaque');
    }
});
const never = { get() { throw Error('run'); }, configurable: true };
const waits = {
    'an ordinary video or a trailer without the live label': p => { p.label = false; },
    'the slate of the wait': p => { p.slates = [true]; },
    'a trailer under a slate': p => { p.slates = [false, true]; },
    'an advertisement': p => { p.classes.add('ad-showing'); },
    'an advertisement between': p => { p.classes.add('ad-interrupting'); },
    'no picture yet': p => { p.video.readyState = 0; },
    'the first moment': p => { p.video.currentTime = 0; },
    'a video that stands': p => { p.video.paused = true; },
    'a video that ended': p => { p.video.ended = true; },
    'a jump': p => { p.video.seeking = true; },
    'another title': p => { p.text = 'Another one'; },
    'another video of the same title': p => { p.href = 'https://www.youtube.com/watch?v=other'; },
    'an address with an empty video': p => { p.href = '/watch?v='; },
    'no title in the player': p => { p.text = ''; },
    'no title in the page': p => { delete p.details.title; p.text = ''; },
    'a title that is no text': p => { p.details.title = { toString: () => 'A synthetic premiere' }; },
    'a title behind a getter': p => { Object.defineProperty(p.details, 'title', never); },
    'no title link': p => { p.links = 0; }, 'two title links': p => { p.links = 2; },
    'no video': p => { p.videos = 0; }, 'two videos': p => { p.videos = 2; },
    'no player': p => { p.players = 0; }, 'two players': p => { p.players = 2; },
    'a document that throws': p => { Object.defineProperty(p, 'slates', never); }
};
for (const [name, change] of Object.entries(waits)) test(`still waiting: ${name}`, () => {
    assert.deepEqual(run(stale(change)), { status: 'ERROR', code: 'IS_MODE_UPCOMING' });
});
test('the player never overrules another fact of the page', () => {
    for (const [change, code] of [
        [p => { p.broadcast.endTimestamp = 'x'; }, 'IS_MODE_ENDED'], [p => { p.details.isPostLiveDvr = true; }, 'IS_MODE_DVR'],
        [p => { p.details.videoId = 'other'; }, 'IS_MODE_OTHER_VIDEO'], [p => { p.details.isLiveContent = null; }, 'IS_MODE_INVALID'],
        [p => { p.details.isUpcoming = 'true'; }, 'IS_MODE_INVALID'], [p => { Object.defineProperty(p.details, 'isUpcoming', never); }, 'IS_MODE_ACCESSOR'],
        [p => { p.details.isUpcoming = false; }, 'IS_MODE_SCHEDULED'], [p => { delete p.details.isUpcoming; delete p.broadcast.startTimestamp; }, 'IS_MODE_NOT_LIVE'],
        [p => { p.details.isLive = true; }, 'IS_MODE_UPCOMING'], [p => { p.broadcast.isLiveNow = true; }, 'IS_MODE_UPCOMING']
    ]) assert.deepEqual(run(stale(change)), { status: 'ERROR', code });
});
test('what the player shows must still hold at the end of the look', () => {
    for (const change of [p => { p.label = false; }, p => { p.slates = [true]; }, p => { p.classes.add('ad-showing'); }, p => { p.video.paused = true; }, p => { p.text = 'Another one'; }])
        assert.equal(run(stale(p => { p.between = change; })).code, 'IS_MODE_UPCOMING');
    assert.equal(run(stale(p => { p.between = q => { q.video = { ...q.video }; }; })).code, 'IS_WATCH_ROOT_CHANGED');
    assert.equal(run(stale(p => { p.between = q => { q.details.title = q.text = 'Renamed'; }; })).code, 'IS_WATCH_ROOT_CHANGED');
});
// The player may give no address of its video (seen on a real page). The title is then its only word, and the identity rests on the page.
test('without an address in the player, the video is still that of the page', () => {
    const bare = change => run(stale(p => { p.href = null; change(p); }));
    for (const [name, change, code] of [
        ['the player data of another video', p => { p.details.videoId = 'other'; }, 'IS_MODE_OTHER_VIDEO'],
        ['the page of another video', p => { p.page = 'other'; }, 'IS_MODE_OTHER_VIDEO'],
        ['another video during the look', p => { p.between = q => { q.data.currentVideoEndpoint = { watchEndpoint: { videoId: 'other' } }; }; }, 'IS_WATCH_ROOT_CHANGED'],
        ['other player data during the look', p => { p.between = q => { q.root.__data.playerData = { ...q.root.__data.playerData }; }; }, 'IS_WATCH_ROOT_CHANGED'],
        ['another page element during the look', p => { p.between = q => { q.document.querySelector = () => ({}); }; }, 'IS_WATCH_ROOT_CHANGED'],
        ['another title', p => { p.text = 'Another one'; }, 'IS_MODE_UPCOMING'],
        ['no title', p => { p.text = ''; }, 'IS_MODE_UPCOMING']
    ]) assert.deepEqual(bare(change), { status: 'ERROR', code }, name);
});
// A broadcast of the very same title that is still in the player looks the same here. The extension says when that can be (see 'leftover' below).
// What is read is that of the page all the same.
test('a broadcast of the same title without an address is not told apart by the look alone, and never changes what is read', () => {
    const result = run(stale(p => { p.href = null; p.video.currentTime = 5000; }));
    assert.deepEqual([result.targetId, result.continuation, result.mode], ['target', 'opaque', 'live']);
});
test('an answer of another document or frame is not used', async () => {
    const documentId = '01234567-89ab-cdef-0123-456789abcdef', extensionId = 'a'.repeat(32), operationId = 'b'.repeat(32);
    const look = async change => {
        const sent = [], asked = [];
        const channel = { sender: { id: extensionId, tab: { id: 3 }, frameId: 0, documentId }, postMessage: m => sent.push(m), onDisconnect: { addListener() {}, removeListener() {} } };
        const scripting = { async executeScript(request) { asked.push(request.target); return [{ frameId: 0, documentId, result: run(stale(p => { p.href = null; })), ...change }]; } };
        await createBootstrapCourier({ scripting, extensionId, channel, operationId, consumePermit: async () => true }).dispatch();
        assert.deepEqual(asked, [{ tabId: 3, documentIds: [documentId] }]); assert.equal(sent.length, 1);
        return sent[0].result;
    };
    assert.equal((await look({})).status, 'OK');
    for (const change of [{ documentId: documentId.replace('0', '1') }, { frameId: 1 }]) {
        const result = await look(change);
        assert.deepEqual([result.status, result.code], ['ERROR', 'RESULT_ROUTE_MISMATCH']);
    }
});
// The tab came from another video, and nothing has shown yet that its picture left the player.
test('a picture that may be left over needs the address of the video, and only on a page that still announces it', () => {
    const word = 'leftover', waiting = { status: 'ERROR', code: 'IS_MODE_UPCOMING' };
    for (const href of [null, '', '/', '/watch?list=x']) assert.deepEqual(run(stale(p => { p.href = href; }), word), waiting, String(href));
    assert.deepEqual(run(stale(p => { p.href = '/watch?v=other'; }), word), waiting);
    assert.equal(run(stale(), word).mode, 'live', 'with its address');
    const air = p => { p.href = null; p.details.isUpcoming = false; p.details.isLive = p.broadcast.isLiveNow = true; };
    assert.equal(run(stale(air), word).mode, 'live', 'the page itself says that it is on air');
    assert.equal(run(stale(p => { p.details.isUpcoming = false; }), word).code, 'IS_MODE_SCHEDULED');
    for (const other of [null, true, '', 'x', 'LEFTOVER']) assert.equal(run(stale(), other).code, 'IS_MODE_MISSING', String(other));
});
test('the word reaches the look only when it is asked for', async () => {
    const documentId = '01234567-89ab-cdef-0123-456789abcdef', extensionId = 'a'.repeat(32), args = [];
    for (const change of [{}, { leftover: false }, { leftover: 'x' }, { leftover: true }, { leftover: true, nativeMode: 'live' }]) {
        const channel = { sender: { id: extensionId, tab: { id: 3 }, frameId: 0, documentId }, postMessage() {}, onDisconnect: { addListener() {}, removeListener() {} } };
        await createBootstrapCourier({ scripting: { async executeScript(request) { args.push(request.args); return []; } }, extensionId, channel, operationId: 'b'.repeat(32), consumePermit: async () => true, ...change }).dispatch();
    }
    assert.deepEqual(args, [undefined, undefined, undefined, ['leftover'], ['live']]);
});
