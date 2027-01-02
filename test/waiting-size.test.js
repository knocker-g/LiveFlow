const test = require('node:test');
const assert = require('node:assert/strict');
const { cardPage, superChat } = require('./fixtures/card-page.js');
const { open, message } = require('./fixtures/avoid-page.js');
const foundations = require('../src/scheduler-foundations.js');

const text = (value = '応援してます', more = {}) => ({ id: value, messageType: 'text', message: value, authorRole: 'guest', authorName: 'fixture', messageRuns: [{ type: 'text', text: value }], ...more });
const emoji = () => { const url = 'https://example.invalid/a', alt = ':emoji_name:'; return text(alt, { messageRuns: [{ type: 'image', url, alt, isCustomEmoji: true }] }); };
const entryOf = message => ({ id: message.id, footprint: {}, payload: { message } });
const look = (w, entry, step, level = 'NORMAL') => w.renderer.getCandidateProof(entry, { exclusionRegions: [] }, foundations.getDensityVisualPolicy(level), step);
// The comments that were built to be measured.
function built(w) {
    let n = 0;
    const append = w.state.overlaySurface.appendChild;
    w.state.overlaySurface.appendChild = function (node) { n++; return append.call(this, node); };
    return run => { const before = n; run(); return n - before; };
}
function started(options) { const w = cardPage(options); look(w, entryOf(text('first'))); return { w, count: built(w) }; }

test('a waiting comment is measured once while nothing that its size comes from changes', () => {
    for (const message of [text(), superChat('ありがとう'.repeat(8)), superChat('')]) {
        const { w, count } = started(), entry = entryOf(message);
        let first;
        assert.equal(count(() => { first = look(w, entry); }), 1);
        assert.ok(first.candidates.length);
        for (let i = 0; i < 3; i++) { let again; assert.equal(count(() => { again = look(w, entry); }), 0); assert.deepEqual(again, first); }
        assert.equal(count(() => look(w, entryOf(message))), 1, 'another entry of the queue');
    }
});

test('everything that its size comes from has it measured again, and the answer is that of a new comment', () => {
    let compact = true;
    const images = { plan: () => ({ avatar: false, framed: run => run.isCustomEmoji, compact: () => compact }) };
    const changes = {
        'the size of the player': w => w.size({ width: 1000, height: 600 }),
        'a turn of the device': w => w.size({ width: 720, height: 1280 }),
        'the scale around the player': w => w.size({ scale: 1.25 }),
        'the smaller letters of a small picture': w => w.size({ width: 684, height: 385 }),
        'the settings': w => { w.state.runtimeSettings = Object.freeze({ ...w.state.runtimeSettings, fontSizeMode: 'manual', fontScalePercent: 150 }); },
        'the names': w => { w.state.runtimeSettings = Object.freeze({ ...w.state.runtimeSettings, showUsernames: false }); },
        'the zoom': w => { w.window.devicePixelRatio = 1.5; },
        'the state of an image': () => { compact = !compact; },
        'a font that arrived': w => w.renderer.forgetSizes()
    };
    for (const [name, change] of Object.entries(changes)) for (const message of [emoji(), superChat('ありがとう'.repeat(8), { messageRuns: [{ type: 'text', text: 'ありがとう'.repeat(8) }, ...emoji().messageRuns] })]) {
        compact = true;
        const { w, count } = started({ images }), entry = entryOf(message);
        look(w, entry); change(w);
        let again; assert.equal(count(() => { again = look(w, entry); }), 1, name);
        assert.deepEqual(again, look(w, entryOf(message)), name);
        assert.equal(count(() => look(w, entry)), 0, name);
    }
});

test('while fonts are loading each look measures', () => {
    const { w, count } = started(), entry = entryOf(text());
    look(w, entry);
    w.document.fonts = { status: 'loading' };
    for (let i = 0; i < 3; i++) assert.equal(count(() => look(w, entry)), 1);
    w.document.fonts.status = 'loaded';
    assert.equal(count(() => look(w, entry)), 1);
    assert.equal(count(() => look(w, entry)), 0);
});

test('a box without a size is not kept', () => {
    let hidden = true;
    const { w, count } = started({ box: (box, node) => hidden && node.className.includes('danmaku') ? { ...box, width: 0 } : box }), entry = entryOf(text());
    assert.equal(look(w, entry).blockedReason, 'CANDIDATE_GEOMETRY_INVALID');
    hidden = false;
    assert.equal(count(() => assert.ok(look(w, entry).candidates.length)), 1);
});

test('another message in the entry is another comment', () => {
    const { w } = started(), entry = entryOf(text('a'));
    const first = look(w, entry).candidates[0].rectangle.width;
    entry.payload.message = text('a much longer comment');
    assert.ok(look(w, entry).candidates[0].rectangle.width > first + 100);
});

test('the launch measures its own node, refuses another size, and the next look has the right one', () => {
    let wider = 0;
    const { w, count } = started({ box: (box, node) => node.className.includes('danmaku') ? { ...box, width: box.width + wider } : box }), entry = entryOf(text());
    const launch = proof => w.renderer.renderDanmaku(entry.payload.message, 0, w.video, { ...proof.candidates[0], density: 'NORMAL', geometryRevision: 1 }, w.state.runtimeSettings).status;
    look(w, entry);
    // Something that no event tells of, as a style that the page gives to all texts.
    wider = 9;
    const old = look(w, entry), others = [entryOf(text('b')), entryOf(text('c'))];
    assert.equal(launch(old), 'drop');
    let right; assert.equal(count(() => { right = look(w, entry); }), 1);
    assert.equal(right.candidates[0].rectangle.width, old.candidates[0].rectangle.width + 9);
    assert.equal(launch(right), 'rendered');
    for (const other of others) assert.equal(count(() => look(w, other)), 1);
});

test('one look at the queue reads the positions once, the next one again', () => {
    const { w } = started(); w.launch(text('running')); w.after(500);
    let reads = 0;
    const node = [...w.state.activeDanmaku.values()][0].node, real = node.getBoundingClientRect;
    node.getBoundingClientRect = function () { reads++; return real.call(this); };
    const one = {}, two = {}, list = ['a', 'b', 'c'].map(name => entryOf(text(name)));
    const proofs = list.map(entry => look(w, entry, one));
    assert.equal(reads, 1);
    assert.equal(proofs[0].activeComments, proofs[2].activeComments);
    w.after(300);
    const later = look(w, list[0], two);
    assert.equal(reads, 2);
    assert.ok(later.activeComments[0].x < proofs[0].activeComments[0].x);
    look(w, list[0]); look(w, list[0]);
    assert.equal(reads, 4, 'without a look at the queue nothing is shared');
});

test('the page tells of fonts that arrived, until its part of the page ends', async () => {
    const w = await open(), fonts = { status: 'loaded', on: [], addEventListener: w.document.addEventListener, removeEventListener: w.document.removeEventListener };
    w.shell.gone = true; w.shell.shell.dispose();
    w.document.fonts = fonts; w.shell = w.owner(); await w.flush();
    w.feed([message('a')]); await w.pass(2000);
    assert.equal(fonts.on.filter(x => x.type === 'loadingdone').length, 1);
    const { renderer } = w.hooks(), entry = entryOf(message('b')), before = w.calls.styles;
    w.renderer = renderer;
    look(w, entry);
    const measured = w.calls.styles - before, again = w.calls.styles; look(w, entry);
    assert.ok(w.calls.styles - again < measured, 'kept');
    for (const { run } of fonts.on) run({ type: 'loadingdone' });
    const third = w.calls.styles; look(w, entry);
    assert.equal(w.calls.styles - third, measured, 'measured again');
    w.shell.gone = true; w.shell.shell.dispose();
    assert.equal(fonts.on.length, 0);
});
