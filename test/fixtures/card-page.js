'use strict';
// A page whose boxes are as wide as their text. The renderer, the fit of a card, the proof, the lanes and the collision rules are the real ones.
// The width of a letter is a part of the font size: 1 for a full-width letter, 0.56 for a Latin one or a digit, 1.37 for an emoji. These
// are the averages of a bold Japanese font and of an emoji font for Windows. They are no measurement of a browser.
const { createRenderer } = require('../../src/youtube-chat.js');
const overlayCore = require('../../src/overlay-core.js'), schedulerFoundations = require('../../src/scheduler-foundations.js');
const geometryCore = require('../../src/geometry-adapter.js'), tuning = require('../../src/phase5-tuning.js');
const overlap = require('../../src/normal-overlap-policy.js'), density = require('../../src/opportunity-aware-density.js');

const letter = text => /\p{Extended_Pictographic}/u.test(text) ? 1.37 : /^[\u0000-\u00ff]/.test(text) ? 0.56 : 1;
const widthOf = (text, fontSize = 28) => overlayCore.segmentGraphemes(text).reduce((sum, part) => sum + letter(part), 0) * fontSize;
const TEXTS = { japanese: '配信いつもありがとう', latin: 'Thanks for the show ', emoji: '😀', mixed: '応援してます GG 10😀' };
const textOf = (kind, count) => { const parts = overlayCore.segmentGraphemes(TEXTS[kind]); return Array.from({ length: count }, (_, i) => parts[i % parts.length]).join(''); };
const superChat = (text, more = {}) => ({ id: 'id', messageType: 'superChat', message: text, authorRole: 'guest', authorName: 'fixture', purchaseAmountText: '¥1,000',
    messageRuns: [{ type: 'text', text }], colors: { bodyBackgroundColor: 0xFFE62117, headerBackgroundColor: 0xFFD00000 }, ...more });

function cardPage({ width = 1280, height = 720, scale = 1, scaleY = scale, mode = 'live', rate = 1, settings = {}, box = value => value, images = null } = {}) {
    let now = 1000;
    const animations = [], captions = { on: false, lines: [] };
    class Node {
        constructor(tag) { this.tag = tag; this.children = []; this.style = {}; this.dataset = {}; this.parentElement = null; this.className = '';
            this.classList = { contains: name => this.className.split(' ').includes(name), add: name => { this.className += ` ${name}`; },
                remove: name => { this.className = this.className.split(' ').filter(one => one !== name).join(' '); } }; }
        get childNodes() { return this.children; }
        get isConnected() { return this === player || Boolean(this.parentElement?.isConnected); }
        cloneNode() { return Object.assign(new Node(this.tag), { style: { ...this.style } }); }
        setAttribute(name, value) { (this.attributes ??= {})[name] = String(value); }
        appendChild(node) { node.parentElement = this; this.children.push(node); return node; }
        remove() { const all = this.parentElement?.children; if (all) all.splice(all.indexOf(this), 1); this.parentElement = null; }
        querySelector(name) { if (name.startsWith('.ytp-')) return captions.on ? this : null;
            return this.children.find(node => node.classList.contains(name.slice(1))) || this.children.map(node => node.querySelector(name)).find(Boolean) || null; }
        querySelectorAll() { return captions.lines; }
        get text() { return this.textContent ?? this.children.map(node => node.text).join(''); }
        get card() { return this.classList.contains('liveflow-danmaku-special'); }
        // Header and body beside each other, 8 px apart. The amount is 2 px higher than its row.
        get oneRow() { return this.classList.contains('liveflow-danmaku-one-row'); }
        // Set by itself, or taken from the parent as in a browser.
        get fontSize() {
            const own = this.style.fontSize || /font:([\d.]+px)/.exec(this.style.cssText ?? '')?.[1], value = Number.parseFloat(own);
            return !own ? this.parentElement?.fontSize ?? 28 : own.endsWith('em') ? value * (this.parentElement?.fontSize ?? 28) : value;
        }
        // The rows of the text have the height that the comment was given: 32, or 28 on a small picture.
        get row() { const own = /px\/([\d.]+)px/.exec(this.style.cssText ?? '')?.[1]; return own ? Number(own) : this.parentElement?.row ?? 32; }
        // The width that the text needs, without a limit from outside.
        get content() {
            const size = this.fontSize;
            if (this.classList.contains('liveflow-danmaku-special-header')) return this.children.reduce((sum, node) => sum + node.content, 6 * (this.children.length - 1));
            if (this.classList.contains('liveflow-danmaku-special-body')) return this.children[0].content;
            // The place of a member emoji whose picture may come has the size of a letter. Any other place is as wide as what is in it.
            if (this.style.cssText?.includes('width:1.2em')) return 1.2 * size;
            if (this.textContent === undefined && this.children.length) return this.children.reduce((sum, node) => sum + node.content, 0);
            return widthOf(this.text, size) + (this.classList.contains('liveflow-danmaku-amount') ? 10 : 0);
        }
        get outer() {
            if (!this.card) return this.content;
            const limit = this.style.maxWidth && this.style.maxWidth !== 'none' ? Number.parseFloat(this.style.maxWidth) : Infinity;
            if (this.oneRow) return Math.min(limit, 16 + this.children.reduce((sum, node) => sum + node.content, 8 * (this.children.length - 1)));
            return Math.min(limit, Math.max(180, 16 + Math.max(...this.children.map(node => node.content))));
        }
        // As in a browser: a whole number, and never less than the box itself. Header and body are stretched to the card unless they say otherwise.
        get scrollWidth() { return Math.round(Math.max(this.content, this.parentElement.card && !this.parentElement.oneRow && this.style.alignSelf !== 'flex-start' ? this.parentElement.outer - 16 : 0)); }
        get own() {
            if (this === player || this === video) return { left: 0, top: 0, width, height };
            if (this.style.cssText?.includes('width:1000px;height:1000px')) return { left: 0, top: 0, width: 1000, height: 1000 };
            const length = name => Number.parseFloat(this.style[name]) || 0;
            if (this.id === 'liveflow-danmaku-surface') return { left: length('left'), top: length('top'), width: length('width'), height: length('height') };
            if (this.classList.contains('liveflow-danmaku-message') && this.parentElement.parentElement?.card) return box({ left: 8, top: 34, width: this.content, height: this.row }, this);
            const area = this.parentElement.own, run = animations.findLast(item => item.node === this);
            return box({ left: area.left + (run ? run.from + (run.to - run.from) * Math.min(1, (now - run.at) / run.duration) : 0), top: area.top + length('top'),
                width: this.outer, height: this.oneRow ? this.row + 10 : this.card ? 68 : this.row }, this);
        }
        getBoundingClientRect() {
            const own = this.own, x = 24 + own.left * scale, y = 56 + own.top * scaleY;
            return { x, y, left: x, top: y, width: own.width * scale, height: own.height * scaleY, right: x + own.width * scale, bottom: y + own.height * scaleY };
        }
        animate(frames, { duration }) {
            const [from, to] = frames.map(frame => Number.parseFloat(frame.transform.slice(11)));
            const run = { node: this, from, to, duration, at: now }; animations.push(run);
            return { finished: new Promise(done => { run.finish = done; }), cancel() {} };
        }
    }
    function size(next) { ({ width = width, height = height, scale = scale, scaleY = next.scale ?? scaleY } = next); }
    const player = new Node('player'), video = new Node('video');
    player.appendChild(video);
    Object.assign(video, { paused: false, ended: false, readyState: 4, playbackRate: rate });
    const state = { overlayRoot: null, overlaySurface: null, laneStates: [], activeDanmaku: new Map(), rendererGeneration: 0, phase3Runtime: null, phase3RuntimeVideo: video,
        runtimeSettings: Object.freeze({ opacityPercent: 80, showUsernames: true, ...settings }), currentChatMode: mode,
        subtitleGeometryAdapter: { markDirty() {}, refresh: () => ({ geometry: { state: 'KNOWN_EMPTY' }, revision: 1 }) } };
    const document = { createElement: tag => new Node(tag), createTextNode: text => Object.assign(new Node('#text'), { textContent: text }) };
    const window = { getComputedStyle: node => node === player ? { width: `${width}px`, height: `${height}px` } : { fontSize: `${node.fontSize}px`, display: 'block', visibility: 'visible', opacity: '1' },
        LiveFlowPhase5Tuning: tuning, LiveFlowSchedulerFoundations: schedulerFoundations, LiveFlowNormalOverlapPolicy: overlap, LiveFlowOpportunityAwareDensity: density,
        LiveFlowPendingSelection: require('../../src/pending-selection.js') };
    const renderer = createRenderer({ state, document, window,
        performance: { now: () => now }, overlayCore, schedulerFoundations, geometryCore, phase5Tuning: tuning.CURRENT, PHASE3_UNTUNED_RUNTIME: { subtitleMargin: 8 },
        isEffectiveDisplayActive: () => true, getCurrentMainMedia: () => ({ player, video }), ensureSubtitleGeometryObservers() {}, disconnectSubtitleGeometryObservers() {},
        logInfo() {}, publishReplaySchedulerDiagnostic() {}, scheduleSurface() {}, images, isProductCurrent: () => true, resolveProductLease: lease => lease });
    const lease = { scope: {}, pendingOwner: {}, document };
    function propose(message, level = 'NORMAL') {
        const entry = { id: message.id, footprint: {}, payload: { message } };
        return renderer.getCandidateProof(entry, { exclusionRegions: renderer.readSubtitleGeometry?.()?.exclusionRegions ?? [] }, schedulerFoundations.getDensityVisualPolicy(level));
    }
    // The first place that the rules of the Scheduler allow, then the real launch. `whole`: with the steps of the product around it, which hand the images over.
    function launch(message, level = 'NORMAL', whole = false) {
        const proof = propose(message, level);
        if (!proof.candidates) return { refused: proof.unrepresentableSpecial ? 'UNREPRESENTABLE_SPECIAL' : proof.blockedReason };
        const allowance = tuning.CURRENT.collisionAllowances[schedulerFoundations.getDensityVisualPolicy(level).collisionAllowanceClass];
        const place = proof.candidates.find(item => overlap.prove(item.rectangle, proof.activeComments, allowance, tuning.CURRENT.normalOverlapPolicy, false).safe);
        if (!place) return { refused: 'COLLISION' };
        if (whole) {
            const attempt = renderer.prepareDanmaku(message, state.rendererGeneration, video, { ...place, density: level, geometryRevision: 1 }, state.runtimeSettings, null, lease);
            if (!attempt.start()) return { refused: 'drop' };
            attempt.markQueueConfirmed();
            return { ...animations.at(-1), place };
        }
        const result = renderer.renderDanmaku(message, state.rendererGeneration, video, { ...place, density: level, geometryRevision: 1 }, state.runtimeSettings);
        return result.status === 'rendered' ? { ...animations.at(-1), place } : { refused: result.status };
    }
    return { state, document, window, player, video, animations, captions, size, propose, launch, renderer, now: () => now, after: ms => { now += ms; } };
}
module.exports = { cardPage, superChat, textOf, widthOf };
