'use strict';
// A comment that the stream took back does not start, whether it waits, comes in the same answer or comes again. One that runs already stays.
const test = require('node:test');
const assert = require('node:assert/strict');
const { open, message } = require('./fixtures/watch-page.js');
const { cardPage, superChat, textOf } = require('./fixtures/card-page.js');
const core = require('../src/chat-read-core.js');
const { createPrivatePendingQueue, createPendingQueue, createPendingItem } = require('../src/pending-selection.js');
const { createSchedulerRuntime, createPrivateSchedulerRuntime } = require('../src/scheduler-runtime.js');
const { getDensityVisualPolicy } = require('../src/scheduler-foundations.js');
const { createOccurrenceProvenance } = require('../src/occurrence-provenance.js');
const { MOST, createPinMemory, pinMemoryOf, createPinnedMessage } = require('../src/pinned-message.js');

const item = (id, author = 'viewer') => createPendingItem({ id, enqueuedAt: 0, rendererType: 'liveChatTextMessageRenderer', footprint: { width: 1, height: 1 }, payload: { message: { id, authorExternalChannelId: author } } });
const queueOf = (...ids) => { const told = [], queue = createPrivatePendingQueue({ assertMutable() {}, deliverItem: (one, type, source) => told.push([one.id, type, source]) }); for (const id of ids) queue.enqueue(item(id)); return { queue, told }; };
// Actions as the answers bring them.
const KINDS = { text: 'liveChatTextMessageRenderer', paid: 'liveChatPaidMessageRenderer', sticker: 'liveChatPaidStickerRenderer', member: 'liveChatMembershipItemRenderer', placeholder: 'liveChatPlaceholderItemRenderer' };
const rendered = (id, { kind = 'text', author = 'viewer', stamp = 100, text = 'text ' + id, amount } = {}) => ({ [KINDS[kind]]: { id, authorExternalChannelId: author, timestampUsec: String(stamp), message: { runs: [{ text }] }, ...(amount ? { purchaseAmountText: { simpleText: amount } } : {}) } });
const add = (id, more) => ({ addChatItemAction: { item: rendered(id, more) } });
const removed = id => ({ markChatItemAsDeletedAction: { targetItemId: id } }), hidden = id => ({ removeChatItemAction: { targetItemId: id } });
const banned = author => ({ markChatItemsByAuthorAsDeletedAction: { externalChannelId: author } }), swapped = (id, more) => ({ replaceChatItemAction: { targetItemId: id, replacementItem: rendered(id, more) } });
// The answers one after the other, as the page takes them: what is told first, then the comments. Gives the names of those that may start.
function reader(memory = createPinMemory(), mode = 'live') {
    const pinned = createPinnedMessage(memory); let first = true;
    if (memory.key === undefined) memory.of('v');
    return Object.assign((...given) => {
        const events = [], actions = mode === 'live' ? given : given.map(([at, action]) => ({ replayChatItemAction: { videoOffsetTimeMsec: String(at), actions: [action] } }));
        const messages = core[mode === 'live' ? 'extractChatMessagesFromResponse' : 'extractReplayChatMessagesFromResponse']({ continuationContents: { liveChatContinuation: { actions } } }, core.collectPins(events));
        pinned.answer({ mode, first, latest: Math.max(0, ...messages.map(one => Number(one.timestampUsec) || 0)), events, from: 0, to: 0 });
        first = false;
        return messages.filter(one => !memory.took(one)).map(one => one.id);
    }, { memory, again() { first = true; } });
}

test('only those taken back go, each told once with its own reason, and the others keep their order', () => {
    const { queue, told } = queueOf('a', 'b', 'c', 'd', 'e');
    assert.deepEqual(queue.retract(one => ['b', 'd'].includes(one.id)).map(one => one.id), ['b', 'd']);
    assert.deepEqual(queue.snapshot().map(one => one.id), ['a', 'c', 'e']);
    assert.deepEqual(told, [['b', 'ITEM_REMOVED', 'RETRACTED'], ['d', 'ITEM_REMOVED', 'RETRACTED']]);
    assert.equal(queue.retract(one => ['b', 'd'].includes(one.id)).length, 0, 'told again');
    assert.equal(told.length, 2);
});

test('a choice that was made before no longer counts', () => {
    const { queue } = queueOf('a', 'b'), ask = { scanDepth: 10, cohortMaximumItems: 10, cohortMaximumSpan: 1e9, isSafe: () => true, policy: { select: all => all[0] }, now: 1 };
    const chosen = queue.evaluate(ask);
    assert.ok(chosen);
    queue.retract(one => one.id === 'b');
    assert.equal(queue.confirmSuccessfulLaunch(chosen.token), false);
    assert.deepEqual(queue.snapshot().map(one => one.id), ['a']);
});

// A runtime with one row that is always free.
function plainRuntime(more = {}, make = createSchedulerRuntime) {
    const timers = [], rectangle = { x: 100, y: 0, width: 50, height: 20, velocity: 100 };
    const options = { clock: () => 1000, scheduleOneShot: run => timers.push(run), cancelOneShot: handle => { timers[handle - 1] = null; }, generation: () => 0, launch: () => true,
        geometryAdapter: { refresh: () => ({ geometry: { state: 'INACTIVE', exclusionRegions: [] }, revision: 0 }), markDirty() {}, status: () => ({ revision: 0 }) },
        candidateProof: () => ({ candidates: [{ rectangle, lane: 0, laneSpan: 1 }], activeComments: [] }),
        config: { maxPendingAge: 9000, maxPendingCount: 100, pendingPressureCapacity: 100, scanDepth: 3, cohortMaximumItems: 3, cohortMaximumSpan: 50,
            pacing: { userBaseInterval: 400, minimumInterval: 100, maximumRescueFraction: 0.75 }, density: { attackThresholds: [0.5, 0.7, 0.9], releaseThresholds: [0.2, 0.3, 0.4], minimumAttackResidence: 1, releaseDwell: 3 },
            collisionAllowances: Object.fromEntries(['CONSERVATIVE', 'LIMITED_CATCH_UP', 'BOUNDED_OVERLAP', 'MAXIMUM_READABLE_RESCUE'].map(name => [name, { nominalGap: 20, hardMinimumSeparation: -10, maxCatchUpRatio: 0.5, maxOverlapDuration: 1, maxOverlapDepthRatio: 0.2, minimumVisibleFraction: 0.8 }])) }, ...more };
    return { made: make(options), timers };
}
const put = (runtime, id) => runtime.enqueue({ message: { id } }, { id, enqueuedAt: 1000, rendererType: 'liveChatTextMessageRenderer', footprint: { width: 1, height: 1 } });

test('while a choice is made the queue is left as it is, and it is done right after', () => {
    let asked = null;
    const { made: runtime, timers } = plainRuntime({ launch: () => { asked = runtime.retract(() => true); return false; } });
    put(runtime, 'a'); timers.shift()();
    assert.equal(asked, null);
    assert.equal(runtime.queue.snapshot().length, 1);
    assert.equal(runtime.retract(() => true), 1);
});

test('its removal is proven once, and the runtime can still be closed', () => {
    const seen = [], { made: source } = plainRuntime({}, options => createPrivateSchedulerRuntime(options, () => {}, (event, proof) => { seen.push([event, proof]); }));
    for (const id of ['a', 'b', 'c']) put(source.runtime, id);
    assert.equal(source.runtime.retract(one => one.id !== 'b'), 2);
    assert.equal(source.runtime.retract(one => one.id !== 'b'), 0);
    assert.deepEqual(seen.map(([event, proof]) => [event.item.id, event.type, event.source, event.operation, source.recognizeProof(proof).state]),
        ['a', 'c'].map(id => [id, 'ITEM_REMOVED', 'RETRACTED', 'RUNTIME_RETRACTION', 'FINAL_DELIVERED']));
    source.runtime.clear();
    assert.deepEqual([source.observationStatus().state, source.lifetimeStatus().faulted, Boolean(source.seal())], ['OBSERVING', false, true]);
});

test('its records are let go, whether it was kept out or had waited, also after a start that was refused', () => {
    const owner = {}, document = {}, binding = { targetId: 'v', lifecycle: 1, revision: 1 }, ticket = {}, scope = {}, pendingOwner = {}, receipts = new Map();
    const origins = createOccurrenceProvenance({ owner, document, binding }), retirement = origins.enableRetirement();
    for (const kind of ['audit', 'content', 'item', 'renderer']) retirement.bindSource(kind, { recognize: proof => receipts.get(proof), isDelivering: () => false });
    const tell = (kind, receipt) => { const proof = {}; receipts.set(proof, { state: 'FINAL_DELIVERED', ...receipt }); return retirement.consume(kind, proof); };
    const messages = [{}, {}, {}], handles = origins.accept(ticket, binding, messages);
    assert.ok(tell('audit', { kind: 'AUDIT', event: { ticket, owner, document, binding, authorityBinding: binding, acceptedOrigin: origins.acceptedOrigin(ticket), outcome: 'ACCEPTED', coverage: 'COMPLETE', parser: { state: 'COMPLETE', normalizedOutputs: 3 }, occurrences: handles } }));
    const identity = origins.recognizeBatch(origins.associate(messages, handles, {}, () => ({ document, scope, pendingOwner })));
    assert.ok(origins.claimBatch(identity));
    const items = [null, {}, {}], attempt = {};
    handles.forEach((occurrence, i) => assert.ok(tell('content', { kind: 'CONTENT', identity, event: { occurrence, disposition: i ? 'ADMITTED' : 'RETRACTED', item: items[i] } })));
    const item = (i, sequence, event) => assert.ok(tell('item', { kind: 'ITEM', sequence, event: { item: items[i], ...event } }));
    item(1, 1, { type: 'ITEM_REMOVED', source: 'RETRACTED' });
    item(2, 1, { type: 'SELECTED', attempt }); item(2, 2, { type: 'LAUNCH_REQUESTED', attempt });
    assert.ok(tell('renderer', { kind: 'RENDER_RESULT', identity: { attempt, scope, pendingOwner }, created: false, status: 'drop' }));
    item(2, 3, { type: 'LAUNCH_REJECTED', attempt }); item(2, 4, { type: 'ITEM_REMOVED', source: 'RETRACTED' });
    assert.deepEqual(handles.map(retirement.retire), [true, true, true]);
    assert.deepEqual([origins.status().faults.length, origins.status().occurrences, origins.status().origins], [0, 0, 0]);
});

test('in one answer, in the next one, and when it comes again', () => {
    const read = reader();
    assert.deepEqual(read(add('a'), add('b'), removed('a'), add('c'), hidden('c')), ['b']);
    assert.deepEqual(read(removed('d')), []);
    assert.deepEqual(read(add('a'), add('d'), add('b')), ['b']);
});

test('paid ones, stickers, members, the streamer and the moderators go in the same way', () => {
    const read = reader(), kinds = ['text', 'paid', 'sticker', 'member'];
    assert.deepEqual(read(...kinds.map(kind => add(kind, { kind })), ...kinds.map(removed)), []);
    assert.deepEqual(read(...kinds.map(kind => add('2' + kind, { kind, author: 'owner' })), add('other'), banned('owner')), ['other']);
});

test('an author: what came before, and not what is written after it, also in the same answer', () => {
    const read = reader(), by = (id, stamp, author = 'bad') => add(id, { author, stamp });
    assert.deepEqual(read(by('a', 100), by('x', 110, 'good'), banned('bad'), by('b', 120), by('y', 130, 'good')), ['x', 'b', 'y']);
    assert.deepEqual(read(by('a', 100), by('late', 110), by('b', 120)), ['b'], 'one of before that comes only now, and the same ones again');
    assert.deepEqual(read(banned('bad'), by('c', 140), by('z', 150, 'good')), ['c', 'z'], 'nothing before it in its own answer');
    assert.deepEqual(read(by('b', 120), by('y', 130, 'good')), ['y'], 'the second one holds up to its time');
    assert.deepEqual(read(by('c', 140)), ['c']);
    // A comment that is older than the one before it does not make the time earlier.
    const mixed = reader();
    assert.deepEqual(mixed(by('o', 100), banned('bad'), by('w', 95, 'good')), ['w']);
    // The first answer begins with it.
    const other = reader();
    assert.deepEqual(other(banned('bad'), by('n', 500)), ['n']);
    assert.deepEqual(other(by('m', 400)), []);
});

test('an archive that is read again from an earlier place has the time of that place', () => {
    const read = reader(undefined, 'replay'), by = (at, id, author = 'bad') => [at, add(id, { author, stamp: 1000 + at })];
    assert.deepEqual(read(by(900000, 'far', 'good')), ['far']);
    read.again();
    assert.deepEqual(read(by(1000, 'a'), [2000, banned('bad')], by(3000, 'b')), ['b']);
    read.again();
    assert.deepEqual(read([500, banned('late')]), []);
    assert.deepEqual(read(by(4000, 'c', 'late'), by(5000, 'd')), ['c', 'd']);
});

test('another version: the one before goes, the one that holds now is not kept out', () => {
    const read = reader();
    assert.deepEqual(read(add('a'), swapped('a', { text: 'new' }), add('b')), ['b']);
    assert.deepEqual(read(add('a')), []);
    assert.deepEqual(read(add('a', { text: 'new' })), ['a']);
    // Of a paid one, also when only the amount is another; by one that is not drawn, all go.
    assert.deepEqual(read(add('p', { kind: 'paid', amount: '1' }), swapped('p', { kind: 'paid', amount: '2' })), []);
    assert.deepEqual(read(add('p', { kind: 'paid', amount: '2' })), ['p']);
    assert.deepEqual(read(add('h'), swapped('h', { kind: 'placeholder' })), []);
    // One that was held back first comes by a replacement, and is not shown by it. It is not kept out either.
    assert.deepEqual(read(add('q', { kind: 'placeholder' }), swapped('q')), []);
    assert.deepEqual(read(add('q')), ['q']);
    // A deletion ends every version, and a replacement after it brings none back.
    assert.deepEqual(read(removed('a'), swapped('a', { text: 'new' }), add('a', { text: 'new' })), []);
    assert.deepEqual(read(removed('p'), swapped('p', { kind: 'paid', amount: '2' }), add('p', { kind: 'paid', amount: '2' })), []);
});

test('over the limit the one told longest ago is forgotten, and one told again is new', () => {
    const memory = createPinMemory(); memory.of('v');
    const took = (id, author = '') => memory.took({ id, authorExternalChannelId: author, timestampUsec: '5' });
    for (let i = 0; i < MOST.deleted; i++) { memory.remove('d' + i); memory.replace('r' + i, null, false); memory.removeAuthor('a' + i, 9); }
    memory.remove('d0'); memory.replace('r0', null, false); memory.removeAuthor('a0', 3);
    memory.remove('dmore'); memory.replace('rmore', null, false); memory.removeAuthor('amore', 9);
    for (const [name, author] of [['d', ''], ['r', ''], ['', 'a']]) {
        const known = i => author ? took('none', author + i) : took(name + i);
        assert.deepEqual([known(0), known(1), known(2), known(MOST.deleted - 1), known('more')], [true, false, true, true, true], name || author);
    }
});

test('nothing of it goes to another video', () => {
    const memory = createPinMemory(), one = { id: 'x', authorExternalChannelId: 'bad', timestampUsec: '5' }, old = { ...one, id: 'y' };
    memory.of('v'); memory.remove('x'); memory.replace('z', null, false); memory.removeAuthor('bad', 100);
    assert.deepEqual([one, old, { id: 'z' }].map(memory.took), [true, true, true]);
    memory.of('w');
    assert.deepEqual([one, old, { id: 'z' }].map(memory.took), [false, false, false]);
});

// From here on the whole page, with the real queue, Scheduler and renderer.
const tell = (p, actions, more = {}) => { const events = [], collect = core.collectPins(events); for (const action of actions) collect(action);
    p.hooks().onPins({ source: tell, target: new URL(p.win.location.href).searchParams.get('v'), mode: 'live', first: false, late: false, due: null, latest: 0, events, ...more }); };
const waits = p => p.runtime().queue.snapshot().map(one => one.payload.message.id);
const busy = async (mode = 'live', name = 'w', more = {}) => { const p = await open({ mode, ...more }); p.feed(Array.from({ length: 60 }, (_, i) => message(name + i))); await p.flush(); await p.pass(600); assert.ok(p.surface.childNodes.length > 0 && waits(p).length > 5); return p; };

for (const mode of ['live', 'replay']) test(`${mode}: what waits goes and what runs stays`, async () => {
    const p = await busy(mode), running = p.surface.childNodes.length, all = Array.from({ length: 60 }, (_, i) => 'w' + i), launches = p.calls.launches.length;
    tell(p, all.slice(0, -1).map(removed), { mode });
    assert.deepEqual([p.surface.childNodes.length, waits(p)], [running, ['w59']]);
    tell(p, [removed('w59')], { mode });
    assert.equal(waits(p).length, 0);
    assert.equal(p.calls.events.filter(([, type]) => type === 'RETRACTED').length, 2);
    await p.pass(1000);
    assert.equal(p.calls.launches.length, launches);
    p.feed([message('w3'), message('new')]); await p.flush(); await p.pass(8000);
    assert.deepEqual(p.calls.launches.slice(launches).filter(one => one[4] === 'rendered').map(one => one[0]), ['new'], 'the next one still starts, and one that comes again does not');
});

test('one that is known to be taken back is refused where it would start', async () => {
    const p = await busy(), [first, second] = waits(p);
    pinMemoryOf(p.document).remove(first);
    await p.pass(8000);
    const of = id => p.calls.launches.filter(one => one[0] === id).map(one => one[4]);
    assert.ok(of(first).length > 0 && of(first).every(status => status === 'drop'));
    assert.ok(of(second).includes('rendered'));
});

test('one that comes with a deletion from before never waits', async () => {
    const p = await busy();
    tell(p, [removed('late'), banned('bad')], { latest: 200 });
    p.feed([message('late'), message('by', { authorExternalChannelId: 'bad', timestampUsec: '200' }), message('after', { authorExternalChannelId: 'bad', timestampUsec: '201' })]); await p.flush();
    assert.deepEqual(waits(p).slice(-1), ['after']);
    assert.ok(!waits(p).includes('late') && !waits(p).includes('by'));
});

test('those that still wait start without anything new', async () => {
    const p = await busy(), all = waits(p);
    tell(p, all.slice(3).map(removed));
    assert.equal(p.runtime().status().state, 'ARMED');
    await p.pass(8000);
    assert.equal(waits(p).length, 0);
    assert.deepEqual(all.slice(3).filter(id => p.calls.launches.some(one => one[0] === id && one[4] === 'rendered')), []);
    assert.deepEqual(all.slice(0, 3).filter(id => !p.calls.launches.some(one => one[0] === id && one[4] === 'rendered')), []);
});

test('it works in the same way when the pinned message is not shown, and when its box can not be drawn', async () => {
    for (const showPinnedComments of [true, false]) {
        const p = await busy('live', 'w', { stored: { liveflowSettingsV1: { version: 1, showPinnedComments } } }), [first] = waits(p);
        const pin = { addBannerToLiveChatCommand: { bannerRenderer: { liveChatBannerRenderer: { bannerType: 'LIVE_CHAT_BANNER_TYPE_PINNED_MESSAGE', actionId: 'P', contents: rendered('pinned') } } } };
        // The page of this test can not draw the box: with the setting on it fails, and what was taken back goes all the same.
        if (showPinnedComments) assert.throws(() => tell(p, [pin, removed(first)]), /replaceChildren/); else tell(p, [pin, removed(first)]);
        assert.ok(!waits(p).includes(first));
    }
});

test('one answer that deletes more than is kept still clears all that wait', async () => {
    const p = await busy(), [first] = waits(p);
    tell(p, [removed(first), ...Array.from({ length: MOST.deleted + 5 }, (_, i) => removed('other' + i))]);
    assert.ok(!waits(p).includes(first));
});

test('what is told of another video, or by a reader that is over, takes nothing', async () => {
    const p = await busy(), before = waits(p);
    tell(p, before.map(removed), { target: 'another' });
    tell(p, before.map(removed), { target: null });
    p.hooks().onPins({ source: tell, ended: true });
    assert.deepEqual(waits(p), before);
    // Deleted there, and open here.
    tell(p, [removed('same'), banned('bad')]);
    p.visit('b'.repeat(11));
    p.feed([message('same'), message('old', { authorExternalChannelId: 'bad' })]); await p.flush();
    assert.deepEqual(waits(p).filter(id => ['same', 'old'].includes(id)), ['same', 'old']);
});

test('without a deletion nothing is asked of the queue', async () => {
    const p = await busy(), before = p.calls.events.length;
    tell(p, []); tell(p, [add('n1'), { removeBannerForLiveChatCommand: { targetActionId: 'x' } }]);
    assert.equal(p.calls.events.length, before);
});

test('the rows that are kept for one that waits are free at once when it is taken back', () => {
    const RENDERERS = { superChat: KINDS.paid, text: KINDS.text };
    const of = (more, text = 'fixture') => ({ ...superChat(text, more), id: 'kept' });
    // The room of the first colors, the one of a long card, the one of the stream side and the turn of a paid comment.
    for (const [name, one, after] of [['first color', of({}), 1000], ['long card', of({ colors: {} }, textOf('japanese', 75)), 1000],
        ['stream side', of({ messageType: 'text', authorRole: 'owner' }), 700], ['paid turn', of({ colors: {} }), 16000]]) {
        const w = cardPage({ mode: 'replay', settings: { fontSizeMode: 'auto', showUsernames: false } }), queue = createPendingQueue();
        w.state.phase3Runtime = { queue, clear() {} };
        const make = (one, at) => createPendingItem({ id: one.id, enqueuedAt: at, rendererType: RENDERERS[one.messageType], footprint: { width: 1, height: 1 }, payload: { message: one } });
        const look = entry => (w.renderer.getCandidateProof(entry, { exclusionRegions: [] }, getDensityVisualPolicy('MAX_READABLE')).candidates ?? []).length;
        const other = make(superChat('fixture', { id: 'other', messageType: 'text' }), 0), free = look(other);
        if (after > 2000) w.after(after - 2000);
        const entry = make(one, w.now()); queue.enqueue(entry); look(entry);
        w.after(Math.min(after, 2000)); look(other); look(entry);
        assert.ok(look(other) < free, name + ': kept');
        assert.equal(queue.retract(given => given.id === 'kept').length, 1);
        assert.equal(look(other), free, name + ': free');
    }
});
