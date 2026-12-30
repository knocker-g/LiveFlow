'use strict';
// Shows the pinned message in a quiet box at the top of the picture. It has its own layer: it takes no lane, waits in no queue and is
// counted nowhere, and the comments run on below it as if it were not there. Only the box itself takes a pointer; everything else of the
// layer lets it through to the player.
const { pictureOf, visiblePart } = require('./avoid-area.js');
const { createPinnedMessage } = require('./pinned-message.js');

// It opens once, and then one row is left. The pin alone is taken where there is no room for the row.
const REST = 'LINE';
const FORMS = Object.freeze(['OPEN', REST, 'ICON']);
// Seconds: how long it stays open; how late the next answer may be before what is shown (or is to be shown) is not sure any more.
const LIMITS = Object.freeze({ first: 7, least: 5, most: 15, again: 15, text: 2000, gap: 8, low: 0.5, late: 15, soon: 3, asleep: 60 });
const clamp = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high));
// How long ago the next answer was due, in milliseconds. The steady clock counts. The one of the day is asked only because the steady one
// may stand still while the computer sleeps: it can make a state doubtful, and never sure.
function createDue({ steady, day }) {
    let at = null;
    return Object.freeze({
        set(ms) { at = Number.isFinite(ms) ? { steady: steady() + ms, day: day() + ms } : null; },
        over: () => at === null ? -Infinity : Math.max(steady() - at.steady, day() - at.day)
    });
}
// The time the site itself names for its own box, within bounds.
const secondsOf = pin => clamp(pin.collapse ?? LIMITS.first, LIMITS.least, LIMITS.most);
const apart = (a, b) => a.left + a.width <= b.left || b.left + b.width <= a.left || a.top + a.height <= b.top || b.top + b.height <= a.top;

// The place nearest to the middle of the upper edge where the box covers none of the others, in the upper half. Null: there is none.
function placeOf(size, room, taken, gap = LIMITS.gap) {
    const middle = room.left + (room.width - size.width) / 2, top = room.top + gap;
    const xs = [middle], ys = [top];
    for (const box of taken) {
        xs.push(box.left - gap / 2 - size.width, box.left + box.width + gap / 2);
        ys.push(box.top + box.height + gap / 2);
    }
    let best = null;
    for (const left of xs) for (const y of ys) {
        const box = { left, top: y, width: size.width, height: size.height };
        if (left < room.left + 1 || left + size.width > room.left + room.width - 1 || y < room.top + 1 || y + size.height > room.top + room.height * LIMITS.low) continue;
        if (!taken.every(other => apart(box, other))) continue;
        const cost = Math.abs(left - middle) + 2 * (y - top);
        if (!best || cost < best.cost) best = { left, top: y, cost };
    }
    return best && { left: best.left, top: best.top };
}

const PIN = 'M16 3a1 1 0 0 1 .7 1.7L16 5.4V10l2.6 3.2a1 1 0 0 1-.8 1.6H13V20l-1 2-1-2v-5.2H6.2a1 1 0 0 1-.8-1.6L8 10V5.4l-.7-.7A1 1 0 0 1 8 3z';
// White letters on a dark ground that lets the picture through a little. The ground is a colour of the box and no filter over the video.
const LOOK = `
    :host { position: absolute; inset: 0; z-index: 21; pointer-events: none; overflow: hidden; contain: layout paint; }
    .box { position: absolute; left: 0; top: 0; box-sizing: border-box; display: flex; align-items: flex-start; gap: .45em; margin: 0; padding: .35em .7em .35em .5em;
        border-radius: .7em; background: rgba(0, 0, 0, .76); color: #fff; pointer-events: auto; cursor: pointer; text-align: start; user-select: none;
        font-family: Roboto, "Segoe UI", "Hiragino Sans", "Noto Sans JP", Arial, sans-serif; font-weight: 500; line-height: 1.4; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
    .box:focus-visible { outline: 2px solid #fff; outline-offset: -3px; }
    .pin { flex: none; width: 1.15em; height: 1.4em; fill: currentColor; }
    .words { min-width: 0; overflow-wrap: anywhere; white-space: pre-wrap; }
    .name { display: block; font-size: .82em; opacity: .85; }
    .stamp { width: 1.35em; height: 1.35em; vertical-align: -.3em; object-fit: contain; }
    .box[data-form="OPEN"] .words { overflow-y: auto; overscroll-behavior: contain; max-height: calc(var(--tall) - .7em); scrollbar-width: thin; scrollbar-color: rgba(255, 255, 255, .5) transparent; }
    .box[data-form="LINE"] { padding-block: .12em; border-radius: 1.2em; background: rgba(0, 0, 0, .68); }
    .box[data-form="LINE"] .words { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .box[data-form="LINE"] .name { display: none; }
    .box[data-form="ICON"] { padding: .3em; border-radius: 50%; }
    .box[data-form="ICON"] .words { display: none; }
    /* A finger needs more room than the eye. */
    @media (pointer: coarse) { .box:not([data-form="OPEN"])::after { content: ""; position: absolute; inset: -.5em -.4em; } }
`;

function createPinnedDisplay({ document, window, memory, media, key, active, settings, avoid, captions, borrow, label, later, cancel, line = () => null, MutationObserver, ResizeObserver }) {
    const message = createPinnedMessage(memory);
    const mutations = MutationObserver ? new MutationObserver(() => schedule()) : null, sizes = ResizeObserver ? new ResizeObserver(() => schedule()) : null;
    let shown = null, watched = null, timer = null, frame = null, disposed = false, held = false, viewed = null;
    let source = null, aging = null;
    const due = createDue({ steady: () => window.performance.now(), day: Date.now });

    function watch(next) {
        if (watched?.player === next?.player && watched?.video === next?.video) return;
        mutations?.disconnect(); sizes?.disconnect(); watched = next;
        if (!next) return;
        // The class tells whether the controls are seen and whether there is an ad.
        mutations?.observe(next.player, { attributes: true, attributeFilter: ['class'] });
        const lines = next.player.querySelector('.ytp-caption-window-container');
        if (lines) mutations?.observe(lines, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
        sizes?.observe(next.player); sizes?.observe(next.video);
    }
    const inAd = player => player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting');
    function stopTimer() { if (timer !== null) cancel(timer); timer = null; }
    function remove() {
        if (!shown) return;
        const old = shown;
        shown = null; stopTimer(); held = false;
        for (const picture of old.pictures) picture.release();
        old.host.remove();
    }
    function hide() { remove(); watch(null); }
    // Everything passes here: a new answer, a moment of the video, a setting, the end of an ad. It reads no size.
    // Another video begins with nothing. What was known of the one before must not reach it.
    function settle() {
        const video = key();
        if (video !== viewed) { viewed = video; forget(); }
        memory.of(video);
        return video;
    }
    function forget() { message.clear(); source = null; due.set(null); if (aging !== null) cancel(aging); aging = null; }
    // The answers of a live chat come at times that are known. After the time of the next one, something may have been missed:
    // hidden, an advertisement, a long pause, a reader that stopped. What is to be shown anew is judged more strictly.
    function age() {
        if (message.live() && due.over() > (shown ? LIMITS.late : LIMITS.soon) * 1000) message.doubt();
    }
    function refresh() {
        if (disposed) return;
        const video = settle();
        const now = media();
        age();
        if (!active()) message.forgetLine();
        if (!video || !now || !active() || settings().showPinnedComments !== true || document.hidden || inAd(now.player)) return hide();
        const { state, pin } = message.current(now.video.currentTime * 1000, shown !== null && !now.video.seeking, behind());
        if (state !== 'PINNED' || !pin.message) return hide();
        if (shown?.pin.action === pin.action && shown.pin.item === pin.item && shown.pin.message === pin.message && shown.host.parentElement === now.player) return;
        // The same message in other words: the box stays as it is, open or not.
        if (shown && pin.item !== null && shown.pin.item === pin.item && shown.host.parentElement === now.player) { shown.pin = pin; write(shown.form); place(); return; }
        // Nothing new comes while the picture stands still or is being moved.
        if (now.video.paused || now.video.seeking) { if (shown) hide(); return; }
        remove(); watch(now); draw(now, pin);
    }
    // Null at the head, where the last word counts.
    function behind() { const now = line(); return now && now.state !== 'HEAD' ? now : null; }
    function draw(now, pin) {
        const make = (tag, name) => { const node = document.createElement(tag); if (name) node.className = name; return node; };
        const host = make('div'), root = host.attachShadow({ mode: 'closed' }), sheet = make('style'), box = make('div', 'box'), words = make('div', 'words');
        host.id = 'liveflow-pinned';
        sheet.textContent = LOOK;
        const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        icon.setAttribute('viewBox', '0 0 24 24'); icon.setAttribute('class', 'pin'); icon.setAttribute('aria-hidden', 'true'); path.setAttribute('d', PIN); icon.append(path);
        box.append(icon, words); root.append(sheet, box);
        box.tabIndex = 0; box.setAttribute('role', 'button');
        shown = { host, box, words, pin, player: now.player, form: '', pictures: [] };
        const mine = shown, on = (type, run) => box.addEventListener(type, event => { if (shown === mine && !disposed) run(event); });
        // A press on the box is for the box: the player would pause, seek or go to the whole screen. A move is left to the player, which shows its controls then.
        for (const type of ['pointerup', 'mouseup', 'dblclick', 'auxclick']) on(type, event => event.stopPropagation());
        // Reading and scrolling: the time to fold begins again, and the player takes no part in the movement.
        const read = () => { if (shown.form === 'OPEN' && timer !== null) arm(LIMITS.again); };
        let bar = false;
        on('pointerdown', event => { event.stopPropagation(); bar = onBar(event); read(); });
        for (const type of ['touchstart', 'touchend', 'touchmove', 'wheel']) box.addEventListener(type, event => { if (shown === mine && !disposed && (mine.form === 'OPEN' || type !== 'wheel')) { event.stopPropagation(); read(); } }, { passive: true });
        words.addEventListener('scroll', () => { if (shown === mine && !disposed) read(); }, { passive: true });
        // Without this the box would keep the keyboard, and the space bar would no longer pause the video.
        on('mousedown', event => { event.stopPropagation(); if (!onBar(event)) event.preventDefault(); });
        on('click', event => { event.stopPropagation(); if (event.isTrusted === true && !bar) turn(); });
        on('keydown', event => { if (event.isTrusted !== true || !['Enter', ' '].includes(event.key)) return; event.preventDefault(); event.stopPropagation(); if (!event.repeat) turn(); });
        on('pointerenter', event => { if (event.pointerType === 'mouse') held = true; });
        on('pointerleave', () => { held = false; });
        now.player.appendChild(host);
        change(memory.firstTime(pin) ? 'OPEN' : REST, secondsOf(pin));
    }
    // On the scroll bar of a long message, not on its text.
    function onBar(event) { const { words } = shown, edge = words.getBoundingClientRect(); return words.scrollHeight > words.clientHeight + 1 && event.clientX >= edge.right - Math.max(12, words.offsetWidth - words.clientWidth) && event.clientX <= edge.right && event.pointerType !== 'touch'; }
    function turn() {
        change(shown.form === 'OPEN' ? REST : 'OPEN', LIMITS.again);
    }
    function change(form, seconds) {
        stopTimer();
        shown.form = form;
        write(form);
        shown.box.setAttribute('aria-expanded', String(form === 'OPEN'));
        place();
        if (form === 'OPEN') arm(seconds);
    }
    function arm(seconds) {
        const mine = shown;
        stopTimer();
        timer = later(() => {
            timer = null;
            if (disposed || shown !== mine) return;
            // Someone is reading or scrolling it.
            if (held) return arm(2);
            change(REST, 0);
        }, seconds * 1000);
    }
    // Only text and pictures that are here already. An address in the text stays text: it opens nothing.
    function write(form) {
        const { words, box, pin } = shown, old = shown.pictures, list = [];
        shown.pictures = [];
        const { authorName = '', messageRuns = [] } = pin.message;
        if (settings().showUsernames === true && authorName) { const name = document.createElement('span'); name.className = 'name'; name.textContent = authorName; list.push(name); }
        let left = LIMITS.text, text = '';
        for (const run of messageRuns) {
            const part = (run.type === 'text' ? run.text : run.alt || '').slice(0, left);
            left -= part.length;
            text += part;
            const picture = run.type === 'image' ? borrow(run) : null;
            if (picture) { const image = document.createElement('img'); image.className = 'stamp'; image.alt = part; image.src = picture.src; image.draggable = false; shown.pictures.push(picture); list.push(image); }
            else if (part) list.push(document.createTextNode(form === 'LINE' ? part.replace(/\s+/g, ' ') : part));
        }
        words.replaceChildren(...list);
        box.setAttribute('aria-label', label() + ': ' + text.trim());
        for (const picture of old) picture.release();
    }
    function schedule() {
        if (disposed || frame !== null || !shown) return;
        frame = window.requestAnimationFrame(() => { frame = null; if (shown && inAd(shown.player)) return hide(); place(); });
    }
    // The boxes of the player that the message must not cover, on the screen.
    function takenOf(player) {
        const list = [], add = rect => { if (rect && rect.width > 0 && rect.height > 0) list.push(rect); };
        const seen = node => { const style = node && window.getComputedStyle(node); return node && style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || 1) > 0.05; };
        for (const line of captions()) add(line);
        add(avoid());
        if (!player.classList.contains('ytp-autohide')) { const head = player.querySelector('.ytp-chrome-top'); if (seen(head)) for (const part of head.children) if (seen(part)) add(part.getBoundingClientRect()); }
        for (const node of player.querySelectorAll('.ytp-paid-content-overlay-link, .ytp-ce-element, .iv-branding')) if (seen(node)) add(node.getBoundingClientRect());
        return list;
    }
    function place() {
        if (!shown) return;
        const { box, player } = shown, now = media();
        if (now?.player !== player) return hide();
        const outer = player.getBoundingClientRect(), scale = player.offsetWidth ? outer.width / player.offsetWidth : 1;
        const picture = pictureOf(now.video, window.getComputedStyle(now.video)) ?? now.video.getBoundingClientRect(), room = visiblePart(picture, outer);
        if (!room || !(scale > 0)) return hide();
        const taken = takenOf(player), width = room.width / scale, height = room.height / scale, small = width < 600 || height < 300;
        const mine = settings(), size = clamp(height * 0.026, 13, 20) * (mine.fontSizeMode === 'manual' ? mine.fontScalePercent / 100 : 1);
        // Where the wished form has no room a smaller one is taken, and in the end none. What the viewer chose is not forgotten.
        for (const form of FORMS.slice(FORMS.indexOf(shown.form))) {
            box.dataset.form = form;
            Object.assign(box.style, { display: 'flex', fontSize: `${size}px`,
                maxWidth: `${Math.round(form === 'OPEN' ? Math.min(width * (small ? 0.86 : 0.6), 40 * size) : Math.min(width * (small ? 0.6 : 0.4), 26 * size))}px`, transform: 'none' });
            box.style.setProperty('--tall', `${Math.round(height * (small ? 0.4 : 0.3))}px`);
            const rect = box.getBoundingClientRect(), at = placeOf({ width: rect.width, height: rect.height }, room, taken);
            if (!at) continue;
            box.style.transform = `translate(${Math.round((at.left - outer.left) / scale)}px, ${Math.round((at.top - outer.top) / scale)}px)`;
            return;
        }
        box.style.display = 'none';
    }
    return Object.freeze({
        told(answer) {
            if (disposed) return;
            if (answer.ended) { if (answer.source === source) { message.ended(); refresh(); } return; }
            if (!answer.target || settle() !== answer.target) return;
            // Another reader, or a computer that slept: what was known does not go on.
            const late = answer.late || due.over() > LIMITS.asleep * 1000, first = answer.first || answer.source !== source;
            source = answer.source;
            message.answer({ ...answer, first, late, wall: active() ? line()?.wall : undefined, place: (media()?.video.currentTime ?? NaN) * 1000 });
            if (aging !== null) cancel(aging);
            aging = null;
            due.set(answer.due);
            // A picture that stands still tells no time, so this has a clock of its own.
            if (Number.isFinite(answer.due)) aging = later(() => { aging = null; refresh(); }, answer.due + LIMITS.late * 1000 + 100);
            refresh();
        },
        refresh, schedule,
        // A setting changes the letters or what is written.
        restyle() { if (shown && settings().showPinnedComments === true) { write(shown.form); place(); } refresh(); },
        // Another video, or none that is known. Nothing of the message before may be seen there.
        clear() { forget(); hide(); },
        state: () => message.current((media()?.video.currentTime ?? NaN) * 1000, false, behind()).state,
        dispose() { if (disposed) return; hide(); disposed = true; forget(); if (frame !== null) window.cancelAnimationFrame(frame); frame = null; }
    });
}

module.exports = Object.freeze({ REST, LIMITS, createDue, placeOf, secondsOf, createPinnedDisplay });
