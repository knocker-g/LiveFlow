'use strict';
// An area of the picture, chosen by the viewer, where no comment is drawn. It only masks the layer of the comments:
// which comments start, when and in which lane is decided without it. Nothing here is stored, logged or sent.
//
// The area is kept once, as four edges from 0 to 1 of the picture of the video. What is cut off or rounded for one size is never written back.
const LIMITS = Object.freeze({ width: 480, height: 270, side: 0.05, surface: 0.5 });
const HANDLE = 44, DOT = 12, STEP = 0.01, RULER = 1000;
const EDGES = Object.freeze(['left', 'top', 'right', 'bottom']);
const MASK = Object.freeze(['maskImage', 'maskMode', 'maskComposite', 'maskRepeat', 'maskSize', 'maskPosition', 'maskOrigin', 'maskClip']);
const clamp = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high));
const positive = value => Number.isFinite(value) && value > 0;

// The video of this address, or null on a page without one.
function videoKey(href) {
    try {
        const url = new URL(href);
        return url.pathname === '/watch' ? url.searchParams.get('v') || null : /^\/live\/([^/]+)/.exec(url.pathname)?.[1] ?? null;
    } catch { return null; }
}

// Only a scale and a move are understood. A turned, skewed or mirrored video has no answer.
function ownScale(style) {
    if (![undefined, '', 'none'].includes(style.rotate)) return null;
    const plain = [undefined, '', 'none'], result = { x: 1, y: 1 };
    if (!plain.includes(style.transform)) {
        const m = /^matrix\(([^)]+)\)$/.exec(style.transform)?.[1].split(',').map(Number);
        if (m?.length !== 6 || !m.every(Number.isFinite) || m[1] !== 0 || m[2] !== 0 || !(m[0] > 0 && m[3] > 0)) return null;
        result.x = m[0]; result.y = m[3];
    }
    if (!plain.includes(style.scale)) {
        const s = style.scale.split(' ').map(Number);
        if (s.length > 2 || !s.every(positive)) return null;
        result.x *= s[0]; result.y *= s[1] ?? s[0];
    }
    return result;
}

// Where the picture of the video is seen on the screen, without the bars that the browser adds. Bars inside the video belong to it.
function pictureOf(video, style) {
    const box = video.getBoundingClientRect(), width = video.offsetWidth, height = video.offsetHeight, own = style && ownScale(style);
    if (!own || ![box.left, box.top].every(Number.isFinite) ||
        ![box.width, box.height, width, height, video.videoWidth, video.videoHeight].every(positive)) return null;
    const px = name => Number.parseFloat(style[name]) || 0;
    const left = px('borderLeftWidth') + px('paddingLeft'), top = px('borderTopWidth') + px('paddingTop');
    const inner = { width: width - left - px('borderRightWidth') - px('paddingRight'), height: height - top - px('borderBottomWidth') - px('paddingBottom') };
    if (!positive(inner.width) || !positive(inner.height)) return null;
    const contain = Math.min(inner.width / video.videoWidth, inner.height / video.videoHeight);
    const factor = { contain, cover: Math.max(inner.width / video.videoWidth, inner.height / video.videoHeight), none: 1, 'scale-down': Math.min(1, contain) };
    const fit = style.objectFit || 'fill';
    if (fit !== 'fill' && !factor[fit]) return null;
    const size = fit === 'fill' ? inner : { width: video.videoWidth * factor[fit], height: video.videoHeight * factor[fit] };
    const place = (style.objectPosition || '50% 50%').split(' ').map(text => /^(-?[\d.]+)(%|px)$/.exec(text));
    if (place.length !== 2 || !place.every(Boolean)) return null;
    const shift = ([, value, unit], room) => unit === '%' ? room * value / 100 : Number(value);
    const x = box.width / width, y = box.height / height;
    return { left: box.left + (left + shift(place[0], inner.width - size.width)) * x, top: box.top + (top + shift(place[1], inner.height - size.height)) * y,
        width: size.width * x, height: size.height * y, box, own: { width: width * own.x, height: height * own.y } };
}
// The same scale has to explain the video and the ruler. If it does not, something around them is turned or not understood.
function agrees(picture, space) {
    return Math.abs(picture.box.width - picture.own.width * space.x) <= 1 + picture.own.width / 1000 &&
        Math.abs(picture.box.height - picture.own.height * space.y) <= 1 + picture.own.height / 1000;
}
function visiblePart(picture, player) {
    const left = Math.max(picture.left, player.left), top = Math.max(picture.top, player.top);
    const width = Math.min(picture.left + picture.width, player.left + player.width) - left;
    const height = Math.min(picture.top + picture.height, player.top + player.height) - top;
    return width > 0 && height > 0 ? { left, top, width, height } : null;
}
const largeEnough = shown => !!shown && shown.width >= LIMITS.width - 1 / 16 && shown.height >= LIMITS.height - 1 / 16;
const toScreen = (area, picture) => ({ left: picture.left + area.left * picture.width, top: picture.top + area.top * picture.height,
    width: (area.right - area.left) * picture.width, height: (area.bottom - area.top) * picture.height });
const boundsOf = (picture, shown) => ({ left: (shown.left - picture.left) / picture.width, top: (shown.top - picture.top) / picture.height,
    right: (shown.left + shown.width - picture.left) / picture.width, bottom: (shown.top + shown.height - picture.top) / picture.height });
function judge(area) {
    const width = area.right - area.left, height = area.bottom - area.top;
    if (!(width >= LIMITS.side - 1e-9 && height >= LIMITS.side - 1e-9)) return 'small';
    return width * height <= LIMITS.surface + 1e-9 ? 'ok' : 'large';
}
const sorted = area => ({ left: Math.min(area.left, area.right), top: Math.min(area.top, area.bottom), right: Math.max(area.left, area.right), bottom: Math.max(area.top, area.bottom) });
function moved(area, x, y, bounds) {
    const dx = clamp(x, bounds.left - area.left, bounds.right - area.right), dy = clamp(y, bounds.top - area.top, bounds.bottom - area.bottom);
    return { left: area.left + dx, top: area.top + dy, right: area.right + dx, bottom: area.bottom + dy };
}
function stretched(area, corner, x, y, bounds) {
    const next = { ...area }, h = corner.includes('l') ? 'left' : 'right', v = corner.includes('t') ? 'top' : 'bottom';
    next[h] = clamp(area[h] + x, bounds.left, bounds.right); next[v] = clamp(area[v] + y, bounds.top, bounds.bottom);
    return sorted(next);
}
// Where the four corners can be taken hold of. Pushed inwards at the edges of the picture; null when there is no room for all of them.
function handlesOf(rect, shown) {
    if (rect.width < 2 * HANDLE + 8 || rect.height < 2 * HANDLE + 8) return null;
    const box = (x, y) => ({ left: clamp(x - HANDLE / 2, shown.left, shown.left + shown.width - HANDLE), top: clamp(y - HANDLE / 2, shown.top, shown.top + shown.height - HANDLE) });
    const right = rect.left + rect.width, bottom = rect.top + rect.height;
    return { tl: box(rect.left, rect.top), tr: box(right, rect.top), bl: box(rect.left, bottom), br: box(right, bottom) };
}
const holds = (box, x, y, width = HANDLE, height = HANDLE) => x >= box.left && x <= box.left + width && y >= box.top && y <= box.top + height;

// How far outside of the area the comments come back, in lengths of the screen: 3% of the width of the picture that is seen, from 12 to 48.
const fadeOf = width => clamp(width * 0.03, 12, 48);

// The look of the editing, inside its own shadow tree. The accent comes from the style of the bar. Nothing of it is part of the mask, and
// what is only an ornament takes no pointer.
const LOOK = `
    .stage { position: absolute; inset: 0; overflow: hidden; touch-action: none; --edge: var(--liveflow-accent, #3ea6ff); }
    .stage[data-invalid="true"] { --edge: #ff4e45; }
    .frame {
        position: absolute; box-sizing: border-box; border: 1.5px solid var(--edge); border-radius: 4px; outline: none; cursor: move; touch-action: none;
        background: color-mix(in srgb, var(--edge) 12%, transparent);
        box-shadow: 0 1px 6px rgba(0, 0, 0, .35), 0 0 0 9999px rgba(0, 0, 0, .3);
    }
    .stage[data-invalid="true"] .frame { border-style: dashed; }
    .frame[data-held="true"] { background: color-mix(in srgb, var(--edge) 20%, transparent); }
    .frame:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
    .dot {
        position: absolute; box-sizing: border-box; border: 2px solid var(--edge); border-radius: 50%; background: #fff;
        box-shadow: 0 1px 3px rgba(0, 0, 0, .4); pointer-events: none;
    }
    @media (hover: hover) { .dot[data-look="near"] { transform: scale(1.25); } }
    .dot[data-look="held"] { transform: scale(1.25); background: var(--edge); border-color: #fff; }
`;
const CURSORS = Object.freeze({ tl: 'nwse-resize', br: 'nwse-resize', tr: 'nesw-resize', bl: 'nesw-resize' });

// Two bands laid over each other: one leaves out the columns of the area, the other its rows. Together only the area itself stays empty.
// Outside, each band comes back over the length of the fade. With a and b of the two bands a point shows a + b - ab of a comment, also at the
// corners. A fade that is cut off by the edge of the layer keeps its slope.
function maskImage(edges, fade = { x: 0, y: 0 }) {
    const n = value => `${Math.round(value * 1000) / 1000}px`;
    const band = (to, a, b, f) => `linear-gradient(to ${to}, #000 ${n(a - f)}, transparent ${n(a)}, transparent ${n(b)}, #000 ${n(b + f)})`;
    return `${band('right', edges.left, edges.right, fade.x)}, ${band('bottom', edges.top, edges.bottom, fade.y)}`;
}

// The end of a gesture that has lost its layer must not reach the video, where it would pause or seek.
function swallowRest(window, ids) {
    const types = ['pointerup', 'pointercancel', 'mouseup', 'touchend', 'click', 'auxclick', 'dblclick'], left = new Set(ids);
    let timer = null;
    const stop = () => { window.clearTimeout(timer); for (const type of types) window.removeEventListener(type, eat, true); window.removeEventListener('pointerdown', stop, true); };
    function eat(event) {
        if (event.type.startsWith('pointer') && !left.delete(event.pointerId)) return;
        event.stopImmediatePropagation();
        if (event.type === 'click') event.preventDefault();
        if (left.size === 0 && timer === null) timer = window.setTimeout(stop, 350);
    }
    for (const type of types) window.addEventListener(type, eat, true);
    window.addEventListener('pointerdown', stop, true);
}

// One per owner of a viewing. The area ends with that owner or with its video, whichever comes first.
function createAvoidArea({ document, window, overlayCore, media, frame, current, displayActive, key, label, changed, MutationObserver, ResizeObserver }) {
    let area = null, areaKey = null, edit = null, paused = false, disposed = false, reserved = null;
    let told = '', masked = null, launchSurface = null, launchSign = '', watched = null, wasAd = false, support = null;
    const inAd = player => player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting');
    const mutations = MutationObserver ? new MutationObserver(() => { if (watched && inAd(watched.player) !== wasAd) refresh(); }) : null;
    const sizes = ResizeObserver ? new ResizeObserver(() => schedule()) : null;

    function supported() {
        const ask = window.CSS?.supports;
        return support ??= typeof ask === 'function' && ask.call(window.CSS, 'mask-composite', 'add') &&
            ask.call(window.CSS, 'mask-image', maskImage({ left: 1, top: 1, right: 2, bottom: 2 }));
    }
    function watch(next) {
        if (watched?.player === next?.player && watched?.video === next?.video) return;
        mutations?.disconnect(); sizes?.disconnect();
        watched = next;
        if (!next) return;
        mutations?.observe(next.player, { attributes: true, attributeFilter: ['class'] });
        sizes?.observe(next.player); sizes?.observe(next.video);
    }
    function look() {
        const now = media();
        if (!now) return null;
        watch(now);
        wasAd = inAd(now.player);
        if (wasAd) return null;
        const picture = pictureOf(now.video, window.getComputedStyle(now.video)), player = now.player.getBoundingClientRect();
        const shown = picture && visiblePart(picture, player);
        return shown ? { ...now, picture, rect: player, shown } : null;
    }
    function unmask() {
        if (masked) for (const name of MASK) masked.surface.style[name] = '';
        masked = null;
    }
    // True also while there is no layer of comments: the next one is masked before a comment is seen on it.
    function mask(wanted, view) {
        const at = frame();
        if (!at) { masked = null; return true; }
        if (at.player !== view.player || !agrees(view.picture, at.space)) { unmask(); return false; }
        const seen = toScreen(wanted, view.picture), local = at.space.toLocal(seen);
        // The layer keeps its place under running comments, so the place it really has counts.
        const left = local.left - at.space.rect.left - at.left, top = local.top - at.space.rect.top - at.top;
        // A length of the screen becomes one of the layer once, each direction by its own scale.
        const fade = fadeOf(view.shown.width);
        const image = maskImage({ left, top, right: left + local.width, bottom: top + local.height }, { x: fade / at.space.x, y: fade / at.space.y });
        if (masked?.surface === at.surface && masked.image === image) return true;
        if (masked && masked.surface !== at.surface) unmask();
        Object.assign(at.surface.style, { maskMode: 'alpha', maskComposite: 'add', maskRepeat: 'no-repeat', maskSize: '100% 100%', maskPosition: '0px 0px',
            maskOrigin: 'border-box', maskClip: 'border-box', maskImage: image });
        masked = { surface: at.surface, image };
        if (at.surface.style.maskImage) return true;
        unmask();
        return false;
    }
    // Everything that depends on a size or a place passes here.
    function refresh() {
        if (disposed) return;
        const now = key();
        if (area && now && now !== areaKey) { area = null; areaKey = null; }
        if (!area && !edit) { unmask(); paused = false; watch(null); }
        else {
            const view = look();
            if (edit && !(editable(view) && draw(view))) finish();
            const wanted = edit?.valid ?? area;
            if (!wanted) { unmask(); paused = false; if (!edit) watch(null); }
            else { paused = !(view && supported() && mask(wanted, view)); if (paused) unmask(); }
        }
        tell();
    }
    // The bar is told only what it does not know yet.
    function tell() {
        const now = JSON.stringify(state());
        if (now !== told) { told = now; changed(); }
    }
    function schedule() {
        if (disposed || reserved !== null || !area && !edit) return;
        reserved = window.requestAnimationFrame(() => { reserved = null; if (edit?.drag) drag(); refresh(); });
    }
    // A comment is about to be drawn. The numbers are those the renderer has just measured.
    function launching(surface, space, seen) {
        if (!area && !edit) return;
        const sign = [space.x * 1000, space.y * 1000, space.rect.width, space.rect.height, seen.left, seen.top, seen.width, seen.height].map(n => Math.round(n * 8)).join();
        if (surface === launchSurface && sign === launchSign) return;
        launchSurface = surface; launchSign = sign;
        refresh();
    }

    const sign = view => [view.rect.width, view.rect.height, view.picture.width, view.picture.height, view.picture.left - view.rect.left, view.picture.top - view.rect.top];
    function editable(view) {
        return !!view && current() && displayActive() && !document.fullscreenElement && largeEnough(view.shown) && key() === edit.key &&
            view.player === edit.player && edit.host.parentElement === view.player && sign(view).every((n, i) => Math.abs(n - edit.sign[i]) <= 1);
    }
    function set(draft) {
        edit.draft = draft;
        edit.judge = judge(draft);
        if (edit.judge === 'ok') edit.valid = draft;
    }
    function draw(view) {
        const space = overlayCore.createPlayerSpace(view.rect, edit.ruler.getBoundingClientRect(), RULER);
        if (!space || !agrees(view.picture, space)) return false;
        edit.view = view;
        const put = (node, rect) => {
            const local = space.toLocal(rect);
            Object.assign(node.style, { left: `${local.left - view.rect.left}px`, top: `${local.top - view.rect.top}px`, width: `${local.width}px`, height: `${local.height}px` });
        };
        const seen = toScreen(edit.draft, view.picture);
        put(edit.frame, seen);
        edit.handles = handlesOf(seen, view.shown);
        if (!edit.handles) edit.modes = true;
        for (const [name, node] of Object.entries(edit.dots)) {
            node.style.display = edit.handles && !edit.mode ? 'block' : 'none';
            if (edit.handles) put(node, { left: edit.handles[name].left + (HANDLE - DOT) / 2, top: edit.handles[name].top + (HANDLE - DOT) / 2, width: DOT, height: DOT });
        }
        dress();
        return true;
    }
    // Shows what is held or under the pointer. It reads and changes no place.
    function dress() {
        const { stage, frame: shape, dots, drag: held, near, judge: now } = edit;
        const mark = (node, name, value) => { if (node.getAttribute(name) !== value) node.setAttribute(name, value); };
        mark(stage, 'data-invalid', String(now !== 'ok'));
        mark(shape, 'data-held', String(held?.kind === 'move'));
        for (const [name, node] of Object.entries(dots)) mark(node, 'data-look', held?.kind === name ? 'held' : !held && near === name ? 'near' : '');
        const cursor = CURSORS[held?.kind ?? near] ?? '';
        if (stage.style.cursor !== cursor) stage.style.cursor = shape.style.cursor = cursor;
    }
    const cornerAt = (x, y) => edit.handles && !edit.mode ? Object.keys(edit.handles).reverse().find(name => holds(edit.handles[name], x, y)) ?? null : null;
    function hover(event) {
        const near = event.type === 'pointerleave' ? null : cornerAt(event.clientX, event.clientY);
        if (edit.drag || near === edit.near) return;
        edit.near = near;
        dress();
    }
    function begin() {
        if (disposed || edit || !current() || !displayActive() || document.fullscreenElement || !supported()) return 'busy';
        refresh();
        const view = look(), now = key();
        if (!view || !now) { if (!area) watch(null); return 'busy'; }
        if (!largeEnough(view.shown)) { if (!area) watch(null); return 'size'; }
        const node = (tag, css) => { const made = document.createElement(tag); made.style.cssText = css; return made; };
        const host = node('div', 'position:absolute;inset:0;z-index:3000;pointer-events:auto;touch-action:none;cursor:crosshair;user-select:none;');
        host.id = 'liveflow-avoid-layer';
        const root = host.attachShadow({ mode: 'closed' }), sheet = document.createElement('style');
        sheet.textContent = LOOK;
        const ruler = node('div', `position:absolute;left:0;top:0;width:${RULER}px;height:${RULER}px;visibility:hidden;pointer-events:none;`);
        // The ruler is larger than a small player. Nothing of it may widen the page.
        const box = node('div', ''), shape = node('div', '');
        box.className = 'stage'; shape.className = 'frame';
        shape.tabIndex = 0;
        shape.setAttribute('role', 'group');
        shape.setAttribute('aria-label', label());
        const dots = {};
        for (const name of ['tl', 'tr', 'bl', 'br']) { dots[name] = node('div', ''); dots[name].className = 'dot'; }
        box.append(ruler, shape, ...Object.values(dots));
        root.append(sheet, box);
        const bounds = boundsOf(view.picture, view.shown);
        edit = { host, stage: box, frame: shape, near: null, ruler, dots, key: now, player: view.player, sign: sign(view), view, draft: null, valid: null, judge: 'ok',
            pointers: new Set(), drag: null, blocked: false, point: null, handles: null, mode: null, modes: false, removers: [] };
        set(area ? { ...area } : { left: (bounds.left + bounds.right) / 2, top: (bounds.top + bounds.bottom) / 2, right: bounds.right, bottom: bounds.bottom });
        const mine = edit, on = (target, type, run) => {
            const guarded = event => { if (edit === mine && !disposed) run(event); };
            target.addEventListener(type, guarded, { passive: false });
            mine.removers.push(() => target.removeEventListener(type, guarded, { passive: false }));
        };
        // While the layer is there the page gets nothing of a pointer over the video.
        for (const type of ['mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu', 'touchstart', 'touchmove', 'touchend', 'touchcancel'])
            on(host, type, event => { event.stopPropagation(); if (type === 'contextmenu') event.preventDefault(); });
        for (const [type, run] of [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', lost], ['lostpointercapture', lost], ['pointerleave', hover]])
            on(host, type, event => { event.stopPropagation(); if (event.isTrusted === true) run(event); });
        on(host, 'keydown', press);
        view.player.appendChild(host);
        refresh();
        if (!edit) return 'busy';
        shape.focus({ preventScroll: true });
        return 'ok';
    }
    // Every way out of the editing ends here, and a second call does nothing.
    function finish() {
        const old = edit;
        if (!old) return;
        edit = null;
        for (const remove of old.removers) remove();
        for (const id of new Set([...old.pointers, old.drag?.id ?? []].flat())) try { old.host.releasePointerCapture(id); } catch { /* It was not held. */ }
        old.host.remove();
        if (old.pointers.size) swallowRest(window, old.pointers);
        tell();
    }
    const end = () => { if (edit) { finish(); refresh(); } };
    // A message of an old layer, or after the owner has changed, moves nothing.
    function alive() { if (edit && current()) return true; end(); return false; }
    function down(event) {
        if (!alive()) return;
        if (edit.pointers.size) {
            // A second finger takes back what the first one did. Nothing goes on before all are gone.
            edit.pointers.add(event.pointerId);
            edit.blocked = true;
            if (edit.drag) {
                const { id, base, valid } = edit.drag;
                set(base); edit.valid = valid; edit.drag = null;
                try { edit.host.releasePointerCapture(id); } catch { /* It was not held. */ }
                refresh();
            }
            return;
        }
        edit.pointers.add(event.pointerId);
        if (event.button !== 0 || event.isPrimary === false) return;
        refresh();
        if (!edit) return;
        const x = event.clientX, y = event.clientY, seen = toScreen(edit.draft, edit.view.picture);
        const kind = edit.mode ?? cornerAt(x, y) ?? (holds(seen, x, y, seen.width, seen.height) ? 'move' : 'new');
        edit.drag = { id: event.pointerId, kind, x, y, base: edit.draft, valid: edit.valid };
        edit.point = null;
        dress();
        try { edit.host.setPointerCapture(event.pointerId); } catch { end(); }
    }
    function move(event) {
        if (!edit.drag) return hover(event);
        if (event.pointerId !== edit.drag.id || !alive()) return;
        edit.point = { x: event.clientX, y: event.clientY };
        schedule();
    }
    function drag() {
        const { drag: held, point, view: { picture, shown } } = edit;
        if (!point) return;
        edit.point = null;
        const bounds = boundsOf(picture, shown), x = (point.x - held.x) / picture.width, y = (point.y - held.y) / picture.height;
        if (held.kind === 'move') return set(moved(held.base, x, y, bounds));
        if (held.kind !== 'new') return set(stretched(held.base, held.kind, x, y, bounds));
        // A touch that does not move draws nothing.
        if (Math.hypot(point.x - held.x, point.y - held.y) < 4) return set(held.base);
        const at = (px, py) => [clamp((px - picture.left) / picture.width, bounds.left, bounds.right), clamp((py - picture.top) / picture.height, bounds.top, bounds.bottom)];
        const [left, top] = at(held.x, held.y), [right, bottom] = at(point.x, point.y);
        set(sorted({ left, top, right, bottom }));
    }
    function up(event) {
        edit.pointers.delete(event.pointerId);
        if (edit.pointers.size === 0) edit.blocked = false;
        if (event.pointerId !== edit.drag?.id || !alive()) return;
        edit.point = { x: event.clientX, y: event.clientY };
        drag();
        edit.drag = null;
        refresh();
    }
    // The browser took the pointer away. After an ordinary release there is no drag any more, and this means nothing.
    function lost(event) {
        if (event.type === 'pointercancel') { edit.pointers.delete(event.pointerId); if (edit.pointers.size === 0) edit.blocked = false; }
        if (event.pointerId === edit.drag?.id) end();
    }
    const ARROWS = Object.freeze({ ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] });
    function press(event) {
        if (event.isTrusted !== true || event.isComposing || event.ctrlKey || event.altKey || event.metaKey || !alive()) return;
        const arrow = ARROWS[event.key];
        if (!arrow && !['Enter', 'Escape'].includes(event.key)) return;
        event.preventDefault(); event.stopPropagation();
        if (event.key === 'Escape') return end();
        // The key that opened the editing may still be down.
        if (event.key === 'Enter') { if (!event.repeat) confirm(); return; }
        if (edit.drag || edit.blocked) return;
        const bounds = boundsOf(edit.view.picture, edit.view.shown), [x, y] = arrow, old = edit.draft;
        set(event.shiftKey ? { ...old, right: clamp(old.right + x, old.left, bounds.right), bottom: clamp(old.bottom + y, old.top, bounds.bottom) } : moved(old, x, y, bounds));
        refresh();
    }
    function confirm() {
        if (!edit || !alive()) return false;
        edit.drag = null;
        refresh();
        if (!edit || edit.judge !== 'ok') return false;
        area = Object.freeze(Object.fromEntries(EDGES.map(name => [name, edit.draft[name]])));
        areaKey = edit.key;
        finish(); refresh();
        return true;
    }
    function clear() { finish(); area = null; areaKey = null; refresh(); }
    function mode(name) {
        if (!edit || edit.drag || !['move', 'tl', 'br'].includes(name)) return;
        edit.mode = edit.mode === name ? null : name;
        refresh();
        if (edit) edit.frame.focus({ preventScroll: true });
    }
    function state() {
        return { area: !!area, paused: !!area && paused, editing: !!edit, judge: edit?.judge ?? null, mode: edit?.mode ?? null, modes: !!edit?.modes };
    }
    // Where the area is on the screen now, for something else that is laid over the picture. Null when no comment is kept out.
    function shown() {
        if (disposed || !area || paused) return null;
        const view = look();
        return view && toScreen(area, view.picture);
    }
    function dispose() {
        if (disposed) return;
        finish(); area = null; unmask(); watch(null);
        if (reserved !== null) window.cancelAnimationFrame(reserved);
        reserved = null; disposed = true;
    }
    return Object.freeze({ state, begin, confirm, cancel: end, clear, mode, interrupt: end, schedule, refresh, launching, shown, dispose });
}

module.exports = Object.freeze({ LIMITS, videoKey, pictureOf, visiblePart, largeEnough, judge, moved, stretched, handlesOf, fadeOf, maskImage, createAvoidArea });
