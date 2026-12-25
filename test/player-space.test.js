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
function page({ scale = 1, scaleY = scale, left = 0, top = 56, styleOf = null, textWidth = 120, rulerBox = { width: 1000, height: 1000 } } = {}) {
    const view = { scale, scaleY, left, top }, animations = [], timers = [];
    let now = 1000;
    class Node {
        constructor(tag) { this.tag = tag; this.children = []; this.style = {}; this.dataset = {}; this.parentElement = null; this.className = '';
            this.classList = { contains: name => this.className.split(' ').includes(name), add: name => { this.className += ` ${name}`; } }; }
        get childNodes() { return this.children; }
        get isConnected() { return this === player || Boolean(this.parentElement?.isConnected); }
        appendChild(node) { node.parentElement = this; this.children.push(node); return node; }
        remove() { const all = this.parentElement?.children; if (all) all.splice(all.indexOf(this), 1); this.parentElement = null; }
        querySelector(name) { return name.startsWith('.ytp-') ? null : this.children.find(node => node.classList.contains(name.slice(1))) ||
            this.children.map(node => node.querySelector(name)).find(Boolean) || null; }
        querySelectorAll() { return subtitles; }
        get scrollWidth() { return textWidth; }
        get own() {
            if (this.box) return this.box;
            if (this.style.cssText?.includes('width:1000px;height:1000px')) return { left: 0, top: 0, ...rulerBox };
            const length = name => Number.parseFloat(this.style[name]) || 0;
            if (this.id === 'liveflow-danmaku-surface') return { left: length('left'), top: length('top'), width: length('width'), height: length('height') };
            const area = this.parentElement.own, run = animations.findLast(item => item.node === this);
            return { left: area.left + (run ? run.from + (run.to - run.from) * (now - run.at) / run.duration : 0), top: area.top + length('top'), width: textWidth, height: 32 };
        }
        getBoundingClientRect() {
            const { left, top, width, height } = this.own, x = view.left + left * view.scale, y = view.top + top * view.scaleY;
            return { x, y, left: x, top: y, width: width * view.scale, height: height * view.scaleY, right: x + width * view.scale, bottom: y + height * view.scaleY };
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
        phase3RuntimeVideo: video, runtimeSettings: Object.freeze({ opacityPercent: 80 }), currentChatMode: 'live',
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
