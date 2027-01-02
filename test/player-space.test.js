const test = require('node:test');
const assert = require('node:assert/strict');
const { createRenderer } = require('../src/youtube-chat.js');
const overlayCore = require('../src/overlay-core.js');
const schedulerFoundations = require('../src/scheduler-foundations.js');
const geometryCore = require('../src/geometry-adapter.js');
const tuning = require('../src/phase5-tuning.js');
const overlap = require('../src/normal-overlap-policy.js');
const density = require('../src/opportunity-aware-density.js');

// A layout that can be scaled from outside of the player, as the page or another program may do. `own` is what the boxes measure inside the
// player; getBoundingClientRect gives what is seen on the screen. The renderer, the proof, the lanes and the collision rules are the real ones.
const PLAYER = { width: 684, height: 384.75 }, VIDEO = { left: 40, top: 12, width: 604, height: 360 };
function page({ scale = 1, scaleY = scale, left = 0, top = 56, styleOf = null, textWidth = 120, rulerBox = { width: 1000, height: 1000 }, round = value => value, mode = 'live', rowHeight = 32 } = {}) {
    const view = { scale, scaleY, left, top, textWidth }, animations = [], timers = [];
    let now = 1000;
    class Node {
        constructor(tag) { this.tag = tag; this.textWidth = view.textWidth; this.children = []; this.style = {}; this.dataset = {}; this.parentElement = null; this.className = '';
            this.classList = { contains: name => this.className.split(' ').includes(name), add: name => { this.className += ` ${name}`; } }; }
        get childNodes() { return this.children; }
        get isConnected() { return this === player || Boolean(this.parentElement?.isConnected); }
        appendChild(node) { node.parentElement = this; this.children.push(node); return node; }
        remove() { const all = this.parentElement?.children; if (all) all.splice(all.indexOf(this), 1); this.parentElement = null; }
        querySelector(name) { return name.startsWith('.ytp-') ? null : this.children.find(node => node.classList.contains(name.slice(1))) ||
            this.children.map(node => node.querySelector(name)).find(Boolean) || null; }
        querySelectorAll() { return subtitles; }
        get scrollWidth() { return this.textWidth; }
        get own() {
            if (this.box) return this.box;
            if (this.style.cssText?.includes('width:1000px;height:1000px')) return { left: 0, top: 0, ...rulerBox };
            const length = name => Number.parseFloat(this.style[name]) || 0;
            if (this.id === 'liveflow-danmaku-surface') return { left: length('left'), top: length('top'), width: length('width'), height: length('height') };
            const area = this.parentElement.own, run = animations.findLast(item => item.node === this);
            return { left: area.left + (run ? run.from + (run.to - run.from) * (now - run.at) / run.duration : 0), top: area.top + length('top'), width: this.textWidth, height: rowHeight };
        }
        getBoundingClientRect() {
            const own = this.own, x = round(view.left + own.left * view.scale), y = round(view.top + own.top * view.scaleY), width = round(own.width * view.scale), height = round(own.height * view.scaleY);
            return { x, y, left: x, top: y, width, height, right: x + width, bottom: y + height };
        }
        animate(frames, { duration }) {
            const [from, to] = frames.map(frame => Number.parseFloat(frame.transform.slice(11)));
            const run = { node: this, from, to, duration, at: now, cancelled: 0 }; animations.push(run);
            return { finished: new Promise(() => {}), cancel() { run.cancelled += 1; } };
        }
    }
    const subtitles = [], player = new Node('player'), video = new Node('video');
    player.box = { left: 0, top: 0, ...PLAYER }; video.box = { ...VIDEO }; player.appendChild(video);
    Object.assign(video, { paused: false, ended: false, readyState: 4, playbackRate: 1 });
    const state = { overlayRoot: null, overlaySurface: null, laneStates: [], activeDanmaku: new Map(), rendererGeneration: 0, phase3Runtime: null,
        phase3RuntimeVideo: video, runtimeSettings: Object.freeze({ opacityPercent: 80 }), currentChatMode: mode,
        subtitleGeometryAdapter: { markDirty() {}, refresh: () => ({ geometry: { state: 'KNOWN_EMPTY' }, revision: 1 }) } };
    const renderer = createRenderer({ state, document: { createElement: tag => new Node(tag), createTextNode: text => Object.assign(new Node('#text'), { text }) },
        window: { getComputedStyle: node => node === player ? styleOf ? styleOf(player.box) : { width: `${player.box.width}px`, height: `${player.box.height}px` }
            : { fontSize: '28px', display: 'block', visibility: 'visible', opacity: '1' },
        LiveFlowPhase5Tuning: tuning, LiveFlowSchedulerFoundations: schedulerFoundations, LiveFlowNormalOverlapPolicy: overlap, LiveFlowOpportunityAwareDensity: density },
        performance: { now: () => now }, overlayCore, schedulerFoundations, geometryCore, phase5Tuning: tuning.CURRENT, PHASE3_UNTUNED_RUNTIME: { subtitleMargin: 8 },
        isEffectiveDisplayActive: () => true, getCurrentMainMedia: () => ({ player, video }), ensureSubtitleGeometryObservers() {}, disconnectSubtitleGeometryObservers() {},
        logInfo() {}, publishReplaySchedulerDiagnostic() {}, scheduleSurface: (callback, delay) => timers.push({ callback, delay }) });
    function propose() {
        const entry = { id: 'entry', footprint: { width: textWidth, height: 32 }, payload: { message: { id: 'id', messageType: 'text', message: 'fixture', authorRole: 'guest' } } };
        return { entry, proof: renderer.getCandidateProof(entry, { exclusionRegions: [] }, schedulerFoundations.getDensityVisualPolicy('NORMAL')) };
    }
    function launch() {
        const { entry, proof } = propose(), candidate = proof.candidates?.[0];
        if (!candidate) return proof.blockedReason;
        const result = renderer.renderDanmaku(entry.payload.message, state.rendererGeneration, video, { ...candidate, density: 'NORMAL', geometryRevision: 1 }, state.runtimeSettings);
        if (result.status !== 'rendered') return result.status;
        return { ...animations.at(-1), lane: candidate.lane };
    }
    return { view, state, renderer, player, video, animations, timers, subtitles, propose, launch, after: ms => { now += ms; }, at: value => { now = value; } };
}
const near = (actual, expected, limit = 0.05) => assert.ok(Math.abs(actual - expected) <= limit, `${actual} is not ${expected}`);
const SCALES = [1, 0.9, 0.75, 0.533, 0.5];

test('a rectangle of an unscaled player is used as it is, also with the noise of the arithmetic', () => {
    const rect = { left: 3, top: 4, width: 684.02, height: 384.75 }, seen = { left: 10, top: 20, width: 30, height: 40 };
    for (const ruler of [{ width: 1000, height: 1000 }, { width: 1000.015, height: 999.99 }]) {
        const space = overlayCore.createPlayerSpace(rect, ruler, 1000);
        assert.equal(space.toLocal(seen), seen); assert.deepEqual([space.x, space.y], [1, 1]);
    }
});

test('a scale that cannot be measured is no scale of one: there is no answer', () => {
    const rect = { left: 3, top: 4, width: 684, height: 384 }, ruler = { width: 1000, height: 1000 };
    for (const bad of [null, undefined, { width: 0, height: 0 }, { width: 1000, height: 0 }, { width: NaN, height: 1000 }, {}])
        assert.equal(overlayCore.createPlayerSpace(rect, bad, 1000), null);
    assert.equal(overlayCore.createPlayerSpace(null, ruler, 1000), null);
    assert.equal(overlayCore.createPlayerSpace({ ...rect, left: NaN }, ruler, 1000), null);
    assert.equal(overlayCore.createPlayerSpace(rect, ruler, 0), null);
});

test('a rectangle of a scaled player is brought back once, each direction by its own scale', () => {
    const space = overlayCore.createPlayerSpace({ left: 160, top: 56, width: 342, height: 96 }, { width: 500, height: 250 }, 1000);
    assert.deepEqual([space.x, space.y], [0.5, 0.25]);
    assert.deepEqual(space.toLocal({ left: 180, top: 66, width: 100, height: 20 }), { x: 200, y: 96, left: 200, top: 96, width: 200, height: 80, right: 400, bottom: 176 });
});

for (const scale of SCALES) test(`shown at ${scale}: a comment begins at the right edge of the video, ends at its left edge and takes as long as at full size`, () => {
    const f = page({ scale, left: 342 * (1 - scale) }), run = f.launch(), surface = f.state.overlaySurface;
    const seen = f.video.getBoundingClientRect(), area = surface.getBoundingClientRect(), comment = run.node.getBoundingClientRect();
    for (const key of ['left', 'top', 'width', 'height']) { near(area[key], seen[key]); near(Number.parseFloat(surface.style[key]), VIDEO[key]); }
    near(comment.left, seen.right);
    f.after(run.duration); near(run.node.getBoundingClientRect().right, seen.left);
    const whole = page().launch();
    near(run.from, whole.from); near(run.to, whole.to); near(run.duration, whole.duration, 1); assert.equal(run.lane, whole.lane);
});

for (const scale of SCALES) test(`shown at ${scale}: lanes, collisions and the number of comments are those of the full size`, () => {
    const lanes = shown => { const f = page({ scale: shown, left: 30 }), list = []; for (let i = 0; i < 40; i++) { const run = f.launch(); list.push(typeof run === 'string' ? run : run.lane); f.after(300); } return list; };
    assert.deepEqual(lanes(scale), lanes(1));
});

test('two directions may be scaled differently', () => {
    const f = page({ scale: 0.8, scaleY: 0.6 }), run = f.launch(), seen = f.video.getBoundingClientRect(), area = f.state.overlaySurface.getBoundingClientRect();
    near(area.height, seen.height); near(area.width, seen.width); near(run.node.getBoundingClientRect().left, seen.right);
});

test('twenty changes of the scale end no comment, start no timer and keep the surface', () => {
    const still = page(), f = page(), first = f.launch(), style = { ...f.state.overlaySurface.style }, generation = f.state.rendererGeneration;
    still.launch();
    for (let i = 0; i < 20; i++) {
        Object.assign(f.view, i % 2 ? { scale: 1, scaleY: 1, left: 0 } : { scale: 0.533, scaleY: 0.533, left: 160 });
        for (const x of [f, still]) x.after(250);
        f.renderer.noteSurface();
        // The same answer as from a player that is never scaled.
        const run = f.launch(), same = still.launch();
        assert.equal(run.lane ?? run, same.lane ?? same);
        if (typeof run === 'object') near(run.node.getBoundingClientRect().left, f.video.getBoundingClientRect().right);
    }
    assert.equal(f.timers.length, 0); assert.equal(f.state.rendererGeneration, generation); assert.equal(first.cancelled, 0);
    assert.ok(f.animations.length > 5); assert.ok(f.animations.every(run => run.cancelled === 0));
    assert.deepEqual(f.state.overlaySurface.style, style);
});

test('a real change of the size is still seen while the player is scaled', () => {
    const f = page({ scale: 0.533 }); f.launch();
    f.video.box = { ...VIDEO, width: 500 };
    assert.equal(f.propose().proof.blockedReason, 'SURFACE_RECT_MISMATCH');
    f.renderer.noteSurface(); assert.equal(f.timers.length, 1);
    f.timers.shift().callback();
    assert.equal(f.state.rendererGeneration, 1); assert.equal(f.state.activeDanmaku.size, 0);
    const run = f.launch(); near(run.from, 500); near(run.node.getBoundingClientRect().left, f.video.getBoundingClientRect().right);
});

test('subtitles keep their rows and their margin in the lengths of the player', () => {
    const region = shown => {
        const f = page({ scale: shown }), line = { isConnected: true, getBoundingClientRect: null };
        line.getBoundingClientRect = () => ({ left: 100 * shown, top: 56 + 300 * shown, width: 200 * shown, height: 40 * shown, x: 100 * shown, y: 56 + 300 * shown });
        f.launch(); f.subtitles.push(line);
        return f.renderer.readSubtitleGeometry().exclusionRegions[0];
    };
    const whole = region(1), small = region(0.5);
    for (const key of ['x', 'y', 'width', 'height']) near(small[key], whole[key]);
    assert.equal(whole.height, 56);
});

test('the scale does not depend on what the styles of the player say', () => {
    const seen = scale => box => ({ width: `${box.width * scale}px`, height: `${box.height * scale}px` });
    for (const scale of [1, 0.533]) for (const styleOf of [() => ({}), () => null, () => ({ width: 'auto', height: 'auto' }), () => ({ width: '0px', height: '0px' }), seen(scale)]) {
        const f = page({ scale, styleOf, left: 160 }), run = f.launch();
        near(run.from, VIDEO.width); near(run.node.getBoundingClientRect().left, f.video.getBoundingClientRect().right);
    }
});

test('nothing is drawn while the ruler cannot be read, and drawing goes on when it can', () => {
    const rulerBox = { width: 0, height: 0 }, f = page({ scale: 0.533, rulerBox });
    assert.equal(f.launch(), 'CANDIDATE_GEOMETRY_INVALID'); assert.equal(f.animations.length, 0);
    Object.assign(rulerBox, { width: 1000, height: 1000 });
    near(f.launch().from, VIDEO.width);
});

test('an overlay that lost its ruler is built again', () => {
    const f = page({ scale: 0.533 }); f.launch();
    const root = f.state.overlayRoot; root.children.find(node => node !== f.state.overlaySurface).remove();
    assert.equal(f.launch(), 'CANDIDATE_GEOMETRY_INVALID');
    near(f.launch().from, VIDEO.width); assert.notEqual(f.state.overlayRoot, root);
});

// The browser keeps a place in parts of 1/64 of a pixel of the screen and gives it back divided by the scale of the screen, in single precision.
const onScreen = ratio => value => Math.fround(Math.fround(Math.floor(value * ratio * 64) / 64) / Math.fround(ratio));
// The rest may be above or below.
const restless = value => value + (value * 997.03 % 1 - 0.5) / 500;
const RATIOS = [0.5, 1, 1.25, 1.5, 2, 2.608696, 2.625, 2.75, 2.8125, 3, 3.5];
const covers = (y, height, otherY, otherHeight) => y < otherY + otherHeight && otherY < y + height;

test('a length is taken as the one that was meant below a sixteenth of a pixel, and as it is seen from there on', () => {
    const limit = 1 / 16, step = 2 ** -45;
    for (const meant of [0, 28, 61.75, 100]) for (const side of [1, -1]) {
        assert.equal(overlayCore.settleLength(meant + side * (limit - step), meant), meant);
        for (const away of [limit, limit + step, 0.1, 1, 14]) assert.equal(overlayCore.settleLength(meant + side * away, meant), meant + side * away);
    }
    assert.ok(Number.isNaN(overlayCore.settleLength(NaN, 28)));
});

test('only the height of whole and half rows is settled, each other height stays', () => {
    for (const pitch of [28, 32]) for (const rows of [0.5, 1, 1.5, 2]) for (const rest of [0, 0.0000019, -0.0047, 0.0624, -0.0624])
        assert.equal(overlayCore.settleRowHeight(pitch * rows + rest, pitch), pitch * rows);
    for (const [height, pitch] of [[38, 28], [38.4, 32], [28.0625, 28], [27.9375, 28], [22.4, 32], [3, 28]]) assert.equal(overlayCore.settleRowHeight(height, pitch), height);
});

test('rows that touch never lie on each other on any screen, and rows that do are still seen to', () => {
    let wrong = 0;
    for (const ratio of RATIOS) for (const scale of SCALES) for (const pitch of [28, 32]) for (let i = 0; i < 60; i++) {
        const round = onScreen(ratio), top = 17.3 + i * 0.37, at = row => round(top + row * pitch * scale) / scale, seen = round(pitch * scale) / scale;
        const start = Math.fround(at(0)), height = overlayCore.settleRowHeight(seen, pitch);
        for (let row = 1; row < 9; row++) {
            const y = overlayCore.settleLength(at(row), start + row * pitch), below = start + (row + 1) * pitch, above = start + (row - 1) * pitch;
            assert.equal(covers(below, height, y, height) || covers(above, height, y, height), false);
            if (covers(at(0) + (row + 1) * pitch, seen, at(row), seen) || covers(at(0) + (row - 1) * pitch, seen, at(row), seen)) wrong++;
            for (const half of [0.5, -0.5]) assert.equal(covers(start + (row + half) * pitch, height, y, height), true);
            // Something else moved it by a sixteenth of a pixel or more: it lies on the next row.
            for (const moved of [1 / 16, 0.1, 1]) {
                assert.equal(covers(below, height, overlayCore.settleLength(start + row * pitch + moved, start + row * pitch), height), true);
                assert.equal(covers(above, height, overlayCore.settleLength(start + row * pitch - moved, start + row * pitch), height), true);
            }
        }
    }
    assert.ok(wrong > 1000, `the rounding of this test is that of a browser: ${wrong}`);
});

// The scheduler tries the places that the renderer names, one after the other, until one is taken. Half rows are named while much is waiting.
function place(f, density = 'MAX_READABLE') {
    const entry = { id: 'entry', footprint: { width: 1, height: 32 }, payload: { message: { id: 'id', messageType: 'text', message: 'fixture', authorRole: 'guest' } } };
    const proof = f.renderer.getCandidateProof(entry, { exclusionRegions: [] }, schedulerFoundations.getDensityVisualPolicy(density));
    for (const candidate of proof.candidates ?? [])
        if (f.renderer.renderDanmaku(entry.payload.message, f.state.rendererGeneration, f.video, { ...candidate, density, geometryRevision: 1 }, f.state.runtimeSettings).status === 'rendered')
            return candidate.lane;
    return null;
}
const places = (options, density) => { const f = page({ textWidth: 300, rowHeight: 28, ...options });
    return Array.from({ length: 40 }, (_, i) => { f.view.textWidth = [120, 300, 80, 200, 420][i % 5]; const lane = place(f, density); f.after(150); return lane; }); };

for (const mode of ['live', 'replay']) for (const density of ['NORMAL', 'MAX_READABLE']) test(`${mode}, ${density}: the lanes on a screen that rounds are those of one that does not`, () => {
    const wanted = places({ mode }, density), used = new Set(wanted);
    assert.ok(used.has(0) && used.has(1) && used.has(2));
    assert.equal([...used].some(lane => lane % 1 === 0.5), density === 'MAX_READABLE');
    for (const ratio of [1, 1.25, 2.608696, 2.625, 3.5]) for (const scale of [1, 0.533]) for (const top of [56.4, 61.714])
        assert.deepEqual(places({ mode, scale, top, round: onScreen(ratio) }, density), wanted, `${ratio} ${scale} ${top}`);
    for (const scale of [1, 0.75, 0.533]) for (const top of [56.4, 61.714, 171.33]) assert.deepEqual(places({ mode, scale, top, round: restless }, density), wanted, `restless ${scale} ${top}`);
});

test('a comment that something else moved onto the next row keeps that row from the next comment', () => {
    for (const ratio of [1, 2.625]) for (const [moved, free] of [[0, true], [0.03, true], [0.1, false], [2, false]]) {
        const f = page({ textWidth: 300, rowHeight: 28, top: 61.714, round: onScreen(ratio) });
        assert.equal(place(f, 'NORMAL'), 0);
        f.animations[0].node.style.top = `${moved}px`;
        assert.equal(place(f, 'NORMAL') === 1, free, `${ratio} ${moved}`);
    }
});

test('rows that are added to the top of the surface leave no rest, whatever the scale', () => {
    const rest = top => { let count = 0; for (let row = 0; row < 12; row++) if (top + row * 28 + 28 !== top + (row + 1) * 28) count++; return count; };
    let before = 0;
    for (let i = 0; i < 300; i++) {
        const scale = [0.9, 0.75, 0.533][i % 3], f = page({ scale, top: 5 + i * 0.0737, rowHeight: 28 }), { candidates: [{ surfaceBounds, rectangle }] } = f.propose().proof;
        assert.equal(rest(surfaceBounds.top), 0); assert.equal(rectangle.y, surfaceBounds.top);
        before += rest(f.view.top + (f.state.overlaySurface.getBoundingClientRect().top - f.view.top) / scale);
    }
    assert.ok(before > 0, 'without it there is one');
});
