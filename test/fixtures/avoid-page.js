'use strict';
// A synthetic watch page. The bar, the page part, the renderer, the Scheduler and the area are the real ones; the layout, the clock, the
// native Animation and the reader of the chat are doubles. `own` is a length inside the player, getBoundingClientRect what is seen of it.
const fs = require('node:fs'), path = require('node:path');
for (const name of ['settings-core', 'overlay-core', 'scheduler-foundations', 'normal-overlap-policy', 'geometry-adapter', 'scheduler-runtime', 'phase5-tuning', 'opportunity-aware-density'])
    require(`../../src/${name}.js`);
const { createManagementUI, startContent } = require('../../src/youtube-chat.js');
const { createSchedulerRuntime } = require('../../src/scheduler-runtime.js');
const flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise(setImmediate); };

async function open({ width = 1280, height = 720, video = null, scale = 1, picture = [1920, 1080], css = {}, language = 'ja', support = true, textWidth = 160 } = {}) {
    let now = 1000, count = 0;
    const view = { scale, scaleY: scale, left: 24, top: 56, turned: false }, timers = new Map(), frames = new Map(), calls = { styles: 0, network: 0, launches: [], events: [], runtimes: 0 };
    const observers = [];
    class Node {
        constructor(tag) {
            Object.assign(this, { tagName: tag.toUpperCase(), childNodes: [], parentNode: null, attributes: {}, on: [], dataset: {}, hidden: false, disabled: false, className: '', ownerDocument: document, captured: new Set() });
            const self = this;
            this.style = new Proxy({}, { set(target, key, value) { calls.styles++; target[key] = value; (self.written ??= []).push(key); return true; } });
            this.classList = { contains: name => this.className.split(' ').includes(name), add: name => { this.className = `${this.className} ${name}`.trim(); },
                remove: name => { this.className = this.className.split(' ').filter(x => x !== name).join(' '); } };
        }
        get parentElement() { return this.parentNode; }
        get children() { return this.childNodes; }
        get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === document.documentElement; }
        get nextSibling() { const list = this.parentNode?.childNodes ?? []; return list[list.indexOf(this) + 1] ?? null; }
        get textContent() { return this.childNodes.map(n => n.data ?? n.textContent).join(''); }
        set textContent(value) { this.childNodes = value === '' ? [] : [document.createTextNode(value)]; }
        get firstChild() { return this.childNodes[0] ?? null; }
        setAttribute(name, value) { this.attributes[name] = String(value); }
        getAttribute(name) { return this.attributes[name] ?? null; }
        hasAttribute(name) { return name in this.attributes; }
        insertBefore(node, before) { node.parentNode?.removeChild(node); this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, node); node.parentNode = this; return node; }
        append(...nodes) { for (const node of nodes) this.insertBefore(node, null); }
        appendChild(node) { return this.insertBefore(node, null); }
        removeChild(node) { this.childNodes.splice(this.childNodes.indexOf(node), 1); node.parentNode = null; if (node.contains?.(document.activeElement)) document.activeElement = document.body; return node; }
        remove() { this.parentNode?.removeChild(this); }
        contains(node) { for (let n = node; n; n = n.parentNode) if (n === this) return true; return false; }
        closest() { return this.mini ? this : null; }
        attachShadow() { const root = new Node('#shadow'); root.parentNode = this; this.shadow = root; return root; }
        fits(selector) {
            return selector.split(',').some(part => { const m = /^([a-z][\w-]*)?(#[\w-]+)?(\.[\w-]+)?$/.exec(part.trim());
                return !!m && !!part.trim() && (!m[1] || this.tagName === m[1].toUpperCase()) && (!m[2] || this.id === m[2].slice(1)) && (!m[3] || this.classList.contains(m[3].slice(1))); });
        }
        querySelectorAll(selector) { return this.childNodes.filter(n => n.tagName).flatMap(n => [...(n.fits(selector) ? [n] : []), ...n.querySelectorAll(selector)]); }
        querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
        addEventListener(type, run, options) { this.on.push({ type, run, capture: options === true || options?.capture === true }); }
        removeEventListener(type, run, options) { const c = options === true || options?.capture === true, i = this.on.findIndex(x => x.type === type && x.run === run && x.capture === c); if (i >= 0) this.on.splice(i, 1); }
        focus() { if (this.disabled) return; const old = document.activeElement; document.activeElement = this; if (old !== this) { old?.on?.filter(x => x.type === 'blur').forEach(x => x.run({ type: 'blur' })); this.on.filter(x => x.type === 'focus').forEach(x => x.run({ type: 'focus' })); } }
        setPointerCapture(id) { this.captured.add(id); }
        releasePointerCapture(id) { if (!this.captured.delete(id)) throw Error('NotFoundError'); if (this.isConnected) dispatch(this, { type: 'lostpointercapture', pointerId: id }); }
        get scrollWidth() { return typeof textWidth === 'function' ? textWidth(this) : textWidth; }
        get offsetWidth() { return Math.round(this.own.width); }
        get offsetHeight() { return Math.round(this.own.height); }
        get own() {
            if (this.box) return this.box;
            const px = name => Number.parseFloat(this.style[name]) || 0, up = this.parentElement?.tagName === '#SHADOW' ? this.parentElement.parentElement : this.parentElement;
            if (this.style.cssText?.includes('width:1000px;height:1000px')) return { left: 0, top: 0, width: 1000, height: 1000 };
            if (['stage', 'liveflow-overlay-root'].includes(this.id || this.className) || this.style.cssText?.includes('inset:0')) return { left: 0, top: 0, width: player.box.width, height: player.box.height };
            if (this.className.includes('liveflow-danmaku')) { const run = this.run, area = up.own; return { left: area.left + (run ? run.from + (run.to - run.from) * (now - run.at) / run.duration : 0), top: area.top + px('top'), width: this.scrollWidth, height: typeof textWidth === 'function' && this.className.includes('special') ? 68 : Number(/px\/([\d.]+)px/.exec(this.style.cssText ?? '')?.[1] ?? 32) }; }
            return { left: px('left'), top: px('top'), width: px('width'), height: px('height') };
        }
        getBoundingClientRect() {
            const { left, top, width, height } = this.own, x = view.left + left * view.scale, y = view.top + top * view.scaleY;
            const box = view.turned ? { width: height * view.scale, height: width * view.scaleY } : { width: width * view.scale, height: height * view.scaleY };
            return { x, y, left: x, top: y, ...box, right: x + box.width, bottom: y + box.height };
        }
        animate(list, { duration }) {
            const [from, to] = list.map(f => Number.parseFloat(f.transform.slice(11)));
            this.run = { from, to, at: now, duration };
            let done, fail; const finished = new Promise((yes, no) => { done = yes; fail = no; }); finished.catch(() => {});
            const id = win.setTimeout(done, duration);
            return { finished, cancel() { win.clearTimeout(id); fail(Error('cancelled')); } };
        }
    }
    const document = { activeElement: null, hidden: false, fullscreenElement: null, on: [], createTextNode: data => ({ data: String(data), parentNode: null }),
        addEventListener: Node.prototype.addEventListener, removeEventListener: Node.prototype.removeEventListener };
    document.createElement = tag => new Node(tag);
    document.createElementNS = (_space, tag) => new Node(tag);
    document.documentElement = new Node('html');
    document.head = document.documentElement.appendChild(new Node('head')); document.body = document.documentElement.appendChild(new Node('body'));
    document.activeElement = document.body;
    document.querySelectorAll = selector => document.documentElement.querySelectorAll(selector);
    document.querySelector = selector => document.documentElement.querySelector(selector);
    document.getElementById = id => document.querySelector('#' + id);
    const watch = new Node('ytd-watch-flexy'), column = new Node('div'), below = new Node('div'), player = new Node('div'), film = new Node('video');
    below.id = 'below'; player.id = 'movie_player';
    document.body.append(watch); watch.append(column); column.append(player, below); player.append(film);
    player.box = { left: 0, top: 0, width, height }; film.box = video ?? { left: 0, top: 0, width, height };
    Object.assign(film, { paused: false, ended: false, readyState: 4, playbackRate: 1, currentTime: 10, videoWidth: picture[0], videoHeight: picture[1], css });
    function Observer(run) { const x = { run, targets: [], observe(node, options) { this.targets.push([node, options]); }, disconnect() { this.targets = []; } }; observers.push(x); return x; }
    const win = { document, location: { href: 'https://www.youtube.com/watch?v=SYNTHETIC_A', origin: 'https://www.youtube.com', pathname: '/watch', search: '?v=SYNTHETIC_A' }, on: [],
        addEventListener: Node.prototype.addEventListener, removeEventListener: Node.prototype.removeEventListener, queueMicrotask,
        setTimeout: (run, delay = 0) => { timers.set(++count, { run, at: now + delay }); return count; }, clearTimeout: id => timers.delete(id),
        requestAnimationFrame: run => { frames.set(++count, run); return count; }, cancelAnimationFrame: id => frames.delete(id),
        getComputedStyle: node => node === film ? { display: 'block', transform: 'none', rotate: 'none', scale: 'none', objectFit: 'contain', objectPosition: '50% 50%', ...film.css } : { display: 'block', visibility: 'visible', opacity: '1', fontSize: '28px' },
        CSS: { supports: () => support }, performance: { now: () => now },
        // Two kinds of observers: `sizes` and `classes` below call them.
        MutationObserver: function (run) { const x = Observer(run); x.kind = 'class'; return x; }, ResizeObserver: function (run) { const x = Observer(run); x.kind = 'size'; return x; },
        fetch() { calls.network++; throw Error('UNAUTHORIZED_NETWORK'); } };
    for (const key of Object.keys(globalThis)) if (key.startsWith('LiveFlow')) win[key] = globalThis[key];
    globalThis.window = win; globalThis.document = document;
    Object.defineProperty(globalThis, 'performance', { value: win.performance, configurable: true, writable: true });

    // In the order of a browser: down through window and document, then up from the target.
    function dispatch(target, init) {
        let stopped = false, now_ = false;
        const event = { isTrusted: true, target, button: 0, isPrimary: true, pointerId: 1, defaultPrevented: false, preventDefault() { event.defaultPrevented = true; }, stopPropagation() { stopped = true; }, stopImmediatePropagation() { stopped = now_ = true; }, ...init };
        const run = (node, capture) => { event.currentTarget = node; for (const x of [...node.on]) if (!now_ && x.type === event.type && x.capture === capture) x.run.call(node, event); };
        const chain = []; for (let n = target; n && n !== win && n !== document; n = n.parentNode) chain.push(n);
        for (const node of [win, ...(target === win ? [] : [document]), ...chain.toReversed().filter(n => n !== target)]) if (!stopped) run(node, true);
        for (const node of target === win ? [win] : [...chain, document, win]) { if (stopped) break; if (node === target) run(node, true); run(node, false); }
        event.stopped = stopped;
        return event;
    }
    const words = JSON.parse(fs.readFileSync(path.join(__dirname, `../../_locales/${language}/messages.json`), 'utf8')), store = {};
    const api = { i18n: { getMessage: key => words[key]?.message ?? '' }, storage: { onChanged: { addListener() {}, removeListener() {} }, local: {
        get: (keys, reply) => reply({}), set: (value, reply) => { Object.assign(store, value); reply?.(); } } } };
    const w = { view, player, film, document, win, calls, store, timers, frames, observers, current: true, recovering: false, changed: false, dispatch, words };
    w.ui = createManagementUI({ realm: win, api, write: (_p, _n, _a, effect) => effect(), validRoute: () => true, target: () => new URL(win.location.href).searchParams.get('v'), recovering: () => w.recovering, reloadPage() {} });
    let hooks = null, runtime = null;
    function owner() {
        const made = {};
        startContent({ managementUI: w.ui, images: null, resetDisplay: () => true, managementCurrent: () => w.current && !made.gone, lifecycle: { capture: shell => { made.shell = shell; } },
            createBridge: () => ({ privateEntry: {}, rendererEpoch: {}, bind(value) { hooks = made.hooks = value; }, start() { made.hooks.setBinding('live'); made.hooks.setReadIndicatorState('active'); }, synchronize() {}, retire() {}, mediaChanged: () => true,
                geometryChanged: () => true, navigationChanged: () => w.changed, cleanupPresentation: renderer => renderer.cleanupOverlay(),
                createRuntime(options) {
                    calls.runtimes++;
                    return runtime = createSchedulerRuntime({ ...options, observe: event => calls.events.push([now, event.type, event.reason ?? null, event.count ?? null]), launch(payload, proof) {
                        const result = hooks.renderer.renderDanmaku(payload.message, payload.generation, payload.video, proof, payload.settingsSnapshot);
                        calls.launches.push([payload.message.id, now, proof.lane, Math.round(proof.rectangle.velocity * 1000), result.status]);
                        return result.status === 'rendered';
                    } });
                } }) });
        return made;
    }
    w.owner = owner; w.shell = owner(); await flush();
    w.bar = document.getElementById('liveflow-management-bar');
    const part = name => w.bar.querySelector('.liveflow-' + name);
    Object.defineProperties(w, Object.getOwnPropertyDescriptors({
        flush, now: () => now, runtime: () => runtime, hooks: () => hooks, part,
        get host() { return player.childNodes.find(n => n.shadow) ?? null; }, get stage() { return w.host.shadow.childNodes[1]; }, get shape() { return w.stage.childNodes[1]; }, get dots() { return w.stage.childNodes.slice(2); },
        get surface() { return document.getElementById('liveflow-danmaku-surface'); },
        async click(name, more = {}) { const node = typeof name === 'string' ? part(name) : name; if (!node.disabled) dispatch(node, { type: 'click', ...more }); await flush(2); },
        // Positions from 0 to 1 of the video element as it is seen.
        at(x, y) { const r = film.getBoundingClientRect(); return { clientX: r.left + x * r.width, clientY: r.top + y * r.height }; },
        pointer: (type, x, y, more = {}) => dispatch(more.on ?? w.host ?? player, { type: 'pointer' + type, ...(typeof x === 'object' ? x : w.at(x, y)), ...more }),
        frame() { const list = [...frames.values()]; frames.clear(); for (const run of list) run(); return list.length; },
        async drag(x1, y1, x2, y2, more = {}) { w.pointer('down', x1, y1, more); w.pointer('move', x2, y2, more); w.frame(); const host = w.host; w.pointer('up', x2, y2, more); if (host?.isConnected && host.captured.has(more.pointerId ?? 1)) host.releasePointerCapture(more.pointerId ?? 1); await flush(1); },
        key: (key, more = {}) => dispatch(w.shape, { type: 'keydown', key, ...more }),
        async choose(x1, y1, x2, y2) { await w.click('area');
            // The first proposal lies at the bottom right. A new area begins outside of it.
            if (x1 > .45 && y1 > .45) await w.drag(.02, .02, .12, .12);
            await w.drag(x1, y1, x2, y2); await w.click('area-apply'); },
        size: async change => { Object.assign(view, change.view); if (change.player) Object.assign(player.box, change.player); Object.assign(film.box, change.video ?? change.player); dispatch(win, { type: 'resize' }); w.sizes(); await flush(1); w.frame(); await flush(1); },
        sizes() { for (const x of observers) if (x.kind === 'size' && x.targets.length) x.run([]); },
        classes(name, on) { player.classList[on ? 'add' : 'remove'](name); for (const x of observers) if (x.kind === 'class' && x.targets.length) x.run([]); },
        visit(id) { win.location = { ...win.location, href: `https://www.youtube.com/watch?v=${id}`, search: `?v=${id}` }; },
        feed(list) { hooks.onBatch(list, {}, null, undefined, undefined); },
        async pass(ms) { const end = now + ms; for (;;) { const next = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0]; if (!next) break; timers.delete(next[0]); now = Math.max(now, next[1].at); film.currentTime = now / 1000; next[1].run(); await flush(2); } now = end; },
        // The empty part of the mask, seen on the screen and as parts of the video element; `fade` is the width of its edge on the screen.
        hole() {
            const surface = w.surface, image = surface?.style.maskImage;
            if (!image) return null;
            const bands = image.split('linear-gradient(').slice(1).map(text => [...text.matchAll(/(-?[\d.]+)px/g)].map(m => Number(m[1])));
            const s = surface.own, seen = (x, y) => [view.left + (s.left + x) * view.scale, view.top + (s.top + y) * view.scaleY], [a, l, r, b] = bands[0], [c, t, u, d] = bands[1];
            const [left, top] = seen(l, t), [right, bottom] = seen(r, u), box = film.getBoundingClientRect();
            return { left, top, right, bottom, fadeX: (l - a) * view.scale, fadeY: (t - c) * view.scaleY, even: Math.abs((l - a) - (b - r)) < 0.01 && Math.abs((t - c) - (d - u)) < 0.01,
                part: [(left - box.left) / box.width, (top - box.top) / box.height, (right - box.left) / box.width, (bottom - box.top) / box.height] };
        }
    }));
    return w;
}
const message = (id, more = {}) => ({ id, messageType: 'text', message: 'fixture ' + id, authorRole: 'guest', authorName: 'n', messageRuns: [{ type: 'text', text: 'fixture ' + id }], timestampUsec: '0', ...more });
module.exports = { open, message, flush };
