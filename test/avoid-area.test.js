const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open, message, flush } = require('./fixtures/avoid-page.js');
const { pictureOf, visiblePart, largeEnough, judge, moved, stretched, handlesOf, videoKey, fadeOf, maskImage } = require('../src/avoid-area.js');

const near = (actual, expected, limit = 0.002) => { assert.equal(actual?.length ?? 1, expected.length ?? 1); [].concat(actual).forEach((n, i) => assert.ok(Math.abs(n - [].concat(expected)[i]) <= limit, `${actual} is not ${expected}`)); };
const label = w => w.part('area').getAttribute('aria-label');
const some = n => Array.from({ length: n }, (_, i) => message('m' + i));
async function playing(options) { const w = await open(options); w.feed(some(3)); await w.pass(1500); return w; }

test('the picture is found without the bars that the browser adds, for every way to fit it', () => {
    const video = (width, height, videoWidth, videoHeight) => ({ offsetWidth: width, offsetHeight: height, videoWidth, videoHeight, getBoundingClientRect: () => ({ left: 10, top: 20, width, height }) });
    const of = (v, css) => { const p = pictureOf(v, { transform: 'none', objectFit: 'contain', objectPosition: '50% 50%', ...css }); return p && [p.left, p.top, p.width, p.height]; };
    const wide = video(1000, 500, 1000, 1000);
    near(of(wide), [260, 20, 500, 500]);
    near(of(wide, { objectFit: 'cover' }), [10, -230, 1000, 1000]);
    near(of(wide, { objectFit: 'fill' }), [10, 20, 1000, 500]);
    near(of(wide, { objectFit: 'none' }), [10, -230, 1000, 1000]);
    near(of(video(1000, 500, 200, 100), { objectFit: 'scale-down' }), [410, 220, 200, 100]);
    near(of(wide, { objectPosition: '0% 50%' }), [10, 20, 500, 500]);
    near(of(wide, { objectPosition: '30px 0px' }), [40, 20, 500, 500]);
    near(of(wide, { paddingLeft: '100px', borderLeftWidth: '100px' }), [360, 20, 500, 500]);
    for (const bad of [{ transform: 'matrix(0, 1, -1, 0, 0, 0)' }, { transform: 'matrix(-1, 0, 0, 1, 0, 0)' }, { transform: 'matrix3d(1)' }, { rotate: '10deg' }, { scale: '-1 1' }, { objectFit: 'other' }, { objectPosition: 'calc(1px + 2%) 0px' }])
        assert.equal(of(wide, bad), null, JSON.stringify(bad));
    for (const bad of [[0, 500, 10, 10], [1000, 500, 0, 0], [NaN, 500, 10, 10]]) assert.equal(of(video(...bad)), null);
    assert.equal(pictureOf(wide, null), null);
});

test('an area may be chosen from 480 × 270 of what is seen of the picture', () => {
    for (const [width, height, answer] of [[480, 270, true], [479, 270, false], [480, 269, false], [1280, 720, true]]) assert.equal(largeEnough({ width, height }), answer);
    assert.equal(largeEnough(null), false);
    const part = visiblePart({ left: -100, top: 0, width: 600, height: 300 }, { left: 0, top: 10, width: 400, height: 200 });
    assert.deepEqual(part, { left: 0, top: 10, width: 400, height: 200 });
    assert.equal(visiblePart({ left: 0, top: 0, width: 10, height: 10 }, { left: 20, top: 0, width: 10, height: 10 }), null);
});

test('limits, moves and corners of an area', () => {
    const area = (left, top, right, bottom) => ({ left, top, right, bottom }), whole = area(0, 0, 1, 1), of = a => [a.left, a.top, a.right, a.bottom];
    assert.deepEqual([area(0, 0, .05, .05), area(0, 0, .049, .5), area(0, 0, 1, .5), area(0, 0, 1, .51), area(.2, .2, .2, .2)].map(judge), ['ok', 'small', 'ok', 'large', 'small']);
    near(of(moved(area(.5, .5, .8, .8), .5, -.9, whole)), [.7, 0, 1, .3]);
    near(of(stretched(area(.5, .5, .8, .8), 'br', -.6, .1, whole)), [.2, .5, .5, .9]);
    near(of(stretched(area(.5, .5, .8, .8), 'tl', -.9, -.1, whole)), [0, .4, .8, .8]);
    assert.equal(handlesOf({ left: 0, top: 0, width: 80, height: 300 }, { left: 0, top: 0, width: 1000, height: 500 }), null);
    const shown = { left: 0, top: 0, width: 1000, height: 500 }, boxes = Object.values(handlesOf({ left: 0, top: 200, width: 1000, height: 300 }, shown));
    assert.ok(boxes.every(b => b.left >= 0 && b.top >= 0 && b.left + 44 <= 1000 && b.top + 44 <= 500));
});

test('the video of an address', () => {
    assert.equal(videoKey('https://www.youtube.com/watch?v=x&t=3'), 'x');
    assert.equal(videoKey('https://www.youtube.com/live/y?z=1'), 'y');
    for (const none of ['https://www.youtube.com/', 'https://www.youtube.com/watch', 'none']) assert.equal(videoKey(none), null);
});

test('drag, preview, apply, choose again and remove, in both languages', async () => {
    for (const language of ['ja', 'en']) {
        const w = await playing({ language }), text = key => w.words[key].message;
        assert.equal(label(w), text('avoidArea'));
        assert.equal(w.hole(), null);
        await w.click('area');
        near(w.hole().part, [.5, .5, 1, 1]);
        assert.equal(w.document.activeElement, w.shape);
        assert.equal(w.shape.getAttribute('aria-label'), text('areaFrame'));
        assert.equal(w.part('area-clear').disabled, true);
        await w.drag(.1, .1, .3, .4);
        near(w.hole().part, [.1, .1, .3, .4]);
        assert.equal(label(w), text('avoidArea'), 'a released drag is not an applied one');
        await w.click('area-apply');
        assert.equal(w.host, null); assert.equal(label(w), text('avoidAreaActive')); assert.equal(w.bar.dataset.area, '');
        near(w.hole().part, [.1, .1, .3, .4]);
        // Taken by its middle and by a corner.
        await w.click('area');
        await w.drag(.2, .25, .3, .35); near(w.hole().part, [.2, .2, .4, .5]);
        await w.drag(.4, .5, .6, .6); near(w.hole().part, [.2, .2, .6, .6]);
        await w.click('area-cancel');
        near(w.hole().part, [.1, .1, .3, .4]); assert.equal(w.host, null);
        await w.click('area'); await w.click('area-clear');
        assert.equal(w.hole(), null); assert.equal(label(w), text('avoidArea')); assert.equal(w.surface.style.maskComposite, '');
    }
});

test('a drag may go in any direction and over the edges', async () => {
    const w = await playing(); await w.click('area');
    for (const [from, to, area] of [[[.4, .4], [.1, .2], [.1, .2, .4, .4]], [[.45, .1], [.2, .45], [.2, .1, .45, .45]], [[.3, .3], [-.5, -.5], [0, 0, .3, .3]], [[.7, .7], [1.5, 1.5], [.7, .7, 1, 1]]]) {
        w.key('Escape'); await w.flush(2); await w.click('area'); await w.drag(.05, .95, .15, .85);
        await w.drag(...from, ...to); near(w.hole().part, area);
    }
});

test('too small and too large areas say why, cannot be applied and keep the last good mask', async () => {
    const w = await playing(); await w.choose(.1, .1, .3, .3); await w.click('area');
    for (const [to, key] of [[[.52, .6], 'areaSmall'], [[-1, -1], 'areaLarge']]) {
        await w.drag(.95, .95, .6, .6); near(w.hole().part, [.6, .6, .95, .95]);
        if (key === 'areaSmall') await w.drag(.5, .5, ...to); else { await w.drag(.6, .6, ...to); }
        assert.equal(w.part('area-note').textContent, w.words[key].message);
        assert.equal(w.part('area-apply').disabled, true);
        w.key('Enter'); assert.ok(w.host, 'not applied by the keyboard either');
        w.key('Escape'); await flush(2); near(w.hole().part, [.1, .1, .3, .3]); await w.click('area');
    }
    await w.drag(.6, .6, .6, .6); near(w.hole().part, [.1, .1, .3, .3]);
    assert.equal(w.part('area-apply').disabled, false, 'a touch without a move changes nothing');
});

test('the keyboard moves, resizes, applies and cancels; other keys stay with the page', async () => {
    const w = await playing(); await w.choose(.1, .1, .3, .3); await w.click('area');
    const press = (key, more) => w.key(key, more);
    assert.ok(press('ArrowRight').stopped); press('ArrowDown'); near(w.hole().part, [.11, .11, .31, .31]);
    press('ArrowRight', { shiftKey: true }); press('ArrowUp', { shiftKey: true }); near(w.hole().part, [.11, .11, .32, .3]);
    for (const [key, more] of [['k'], [' '], ['f'], ['ArrowRight', { ctrlKey: true }], ['Tab'], ['ArrowLeft', { isTrusted: false }]]) {
        const event = press(key, more); assert.equal(event.stopped || event.defaultPrevented, false, key);
    }
    press('Enter', { repeat: true }); assert.ok(w.host, 'the key that opened it is still down');
    press('Enter'); await flush(2);
    assert.equal(w.host, null); near(w.hole().part, [.11, .11, .32, .3]); assert.equal(w.document.activeElement, w.part('area'));
    await w.click('area'); press('ArrowLeft'); press('Escape'); await flush(2);
    near(w.hole().part, [.11, .11, .32, .3]); assert.equal(w.document.activeElement, w.part('area'));
    await w.click('area'); w.dispatch(w.part('area-cancel'), { type: 'keydown', key: 'Escape' }); await flush(2); assert.equal(w.host, null);
});

test('mouse, touch and pen work alike; a second pointer takes back the drag until all are gone', async () => {
    for (const pointerType of ['mouse', 'touch', 'pen']) { const w = await playing(); await w.click('area'); await w.drag(.1, .1, .3, .3, { pointerType, pointerId: 7 }); near(w.hole().part, [.1, .1, .3, .3]); }
    const w = await playing(); await w.choose(.1, .1, .3, .3); await w.click('area');
    w.pointer('down', .2, .2); w.pointer('move', .4, .4); w.frame(); near(w.hole().part, [.3, .3, .5, .5]);
    w.pointer('down', .8, .8, { pointerId: 2, isPrimary: false }); near(w.hole().part, [.1, .1, .3, .3]);
    w.pointer('move', .5, .5); w.pointer('up', .5, .5); w.frame(); near(w.hole().part, [.1, .1, .3, .3]);
    w.pointer('down', .2, .2, { pointerId: 3 }); w.pointer('move', .6, .6, { pointerId: 3 }); w.frame(); near(w.hole().part, [.1, .1, .3, .3]);
    w.pointer('up', .8, .8, { pointerId: 2 }); w.pointer('up', .6, .6, { pointerId: 3 });
    assert.ok(w.host); await w.drag(.2, .2, .3, .3, { pointerId: 4 }); near(w.hole().part, [.2, .2, .4, .4]);
    await w.drag(.3, .3, .6, .6, { button: 2 }); near(w.hole().part, [.2, .2, .4, .4]);
});

test('events of the page itself choose nothing', async () => {
    const w = await playing(); await w.click('area', { isTrusted: false }); assert.equal(w.host, null);
    await w.click('area'); w.pointer('down', .1, .1, { isTrusted: false }); w.pointer('move', .3, .3, { isTrusted: false }); w.frame(); near(w.hole().part, [.5, .5, 1, 1]);
    await w.click('area-apply', { isTrusted: false }); assert.ok(w.host);
});

test('the page gets nothing of the pointer while the editing is open, and everything before and after it', async () => {
    const w = await playing(), seen = []; for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend', 'contextmenu']) w.player.addEventListener(type, e => seen.push(e.type));
    const all = target => { for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend', 'contextmenu']) w.dispatch(target, { type, ...w.at(.7, .7) }); };
    all(w.film); assert.equal(seen.length, 9);
    await w.click('area'); seen.length = 0; all(w.host); assert.deepEqual(seen, []);
    assert.match(w.host.style.cssText, /touch-action:none/);
    w.key('Escape'); await flush(2); all(w.film); assert.equal(seen.length, 9);
    assert.equal(w.surface.style.cssText.includes('pointer-events:none'), true);
});

test('a gesture that outlives the editing does not reach the video, and the next one does', async () => {
    const w = await playing(), seen = []; for (const type of ['pointerdown', 'pointerup', 'mouseup', 'click']) w.player.addEventListener(type, e => seen.push(e.type));
    const before = w.win.on.length;
    await w.click('area'); w.pointer('down', .2, .2); w.pointer('move', .4, .4); w.key('Escape'); await flush(2);
    assert.equal(w.host, null);
    for (const type of ['pointerup', 'mouseup', 'click']) w.dispatch(w.film, { type, ...w.at(.4, .4) });
    assert.deepEqual(seen, []);
    for (const type of ['pointerdown', 'pointerup', 'click']) w.dispatch(w.film, { type });
    assert.deepEqual(seen, ['pointerdown', 'pointerup', 'click']); assert.equal(w.win.on.length, before);
    await w.click('area'); w.pointer('down', .2, .2); w.key('Escape'); w.dispatch(w.film, { type: 'pointerup' }); await w.pass(400); assert.equal(w.win.on.length, before);
});

const interruptions = {
    'pointer cancel': w => { w.pointer('down', .8, .8); w.pointer('move', .7, .7); w.frame(); w.pointer('cancel', .7, .7); },
    'lost capture': w => { w.pointer('down', .8, .8); w.host.releasePointerCapture(1); },
    'window blur': w => w.dispatch(w.win, { type: 'blur' }),
    'hidden page': w => { w.document.hidden = true; w.dispatch(w.win, { type: 'visibilitychange' }); },
    'full screen': w => { w.document.fullscreenElement = w.player; w.dispatch(w.document, { type: 'fullscreenchange' }); },
    'new size': w => w.size({ player: { width: 1000, height: 562.5 } }),
    'other scale': w => w.size({ view: { scale: .8, scaleY: .8 } }),
    'ad': w => w.classes('ad-showing', true),
    'LiveFlow off': w => w.click('toggle-button'),
    'navigation': w => { w.ui.navigation('yt-navigate-start'); },
    'start of a navigation in the page part': w => w.dispatch(w.win, { type: 'yt-navigate-start' }),
    'page left': w => w.dispatch(w.win, { type: 'pagehide' }),
    'recovery': async w => { w.recovering = true; w.ui.schedule(); await flush(2); },
    'lost owner': w => { w.current = false; w.ui.schedule(); },
    'bar replaced': w => w.ui.invalidate(),
    'end of the page part': w => w.shell.shell.dispose()
};
for (const [name, run] of Object.entries(interruptions)) test(`an editing ends completely and once: ${name}`, async () => {
    const w = await playing(); await w.choose(.1, .1, .3, .3); await w.click('area'); await w.drag(.5, .5, .9, .9);
    const host = w.host, focus = w.shape; assert.ok(host);
    await run(w); await flush(4);
    assert.equal(w.host, null); assert.equal(host.isConnected, false); assert.equal(host.on.length, 0); assert.equal(focus.on.length, 0); assert.equal(host.captured.size, 0);
    // Late events of the old layer.
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture', 'keydown', 'click']) w.dispatch(host, { type, key: 'Enter', ...w.at(.6, .6) });
    w.frame(); await flush(2); assert.equal(w.host, null);
    if (w.surface && w.hole()) near(w.hole().part, [.1, .1, .3, .3], .004);
});

test('the same picture keeps the same part of it through every size, turn and scale', async () => {
    const w = await playing({ width: 1920, height: 1080 }); await w.choose(.62, .55, .93, .97);
    for (const [width, height] of [[960, 540], [320, 180], [1920, 1080], [405, 720], [720, 405], [333.4, 187.6], [1920, 1080]]) {
        await w.size({ player: { width, height } }); await w.pass(2500); w.feed([message(`s${width}${height}${w.now()}`)]); await w.pass(1000);
        const shownWidth = Math.min(width, height * 16 / 9), shownHeight = shownWidth * 9 / 16, x = (width - shownWidth) / 2, y = (height - shownHeight) / 2, hole = w.hole(), box = w.film.getBoundingClientRect();
        [[hole.left - box.left, x + .62 * shownWidth], [hole.top - box.top, y + .55 * shownHeight], [hole.right - box.left, x + .93 * shownWidth], [hole.bottom - box.top, y + .97 * shownHeight]].forEach(([a, b]) => assert.ok(Math.abs(a - b) <= 1, `${width} ${a} ${b}`));
    }
    near(w.hole().part, [.62, .55, .93, .97], .0005);
});

test('a scale from outside is taken once, also when the two directions differ', async () => {
    for (const [scale, scaleY] of [[1, 1], [.533, .533], [.8, .6], [1.5, 1.5]]) {
        const w = await playing({ width: 1600, height: 900 }); await w.size({ view: { scale, scaleY } }); await w.choose(.1, .2, .4, .6);
        near(w.hole().part, [.1, .2, .4, .6]);
        const other = await playing({ width: 1600, height: 900 }); await other.choose(.1, .2, .4, .6); await other.size({ view: { scale, scaleY } });
        near(other.hole().part, [.1, .2, .4, .6]);
    }
});

test('black bars, an upright video, a cropped one and one beside the edge of the player', async () => {
    const bars = await playing({ picture: [1000, 1000] }); await bars.click('area');
    near(bars.hole().part, [.5, .5, .5 + 720 / 1280 / 2, 1]);
    await bars.drag(.3, .1, 0, .4); near(bars.hole().part, [(1280 - 720) / 2 / 1280, .1, .3, .4]);
    const upright = await playing({ picture: [1080, 1920], width: 1600, height: 900 }); await upright.click('area'); near(upright.hole().part.slice(1, 2), [.5]);
    const crop = await playing({ css: { objectFit: 'cover' }, picture: [1000, 1000] }); await crop.choose(.1, .1, .4, .4); near(crop.hole().part, [.1, .1, .4, .4]);
    const off = await playing({ width: 1200, height: 700, video: { left: -100, top: 12.25, width: 1280, height: 720 } }); await off.choose(.2, .2, .5, .5); near(off.hole().part, [.2, .2, .5, .5]);
});

test('running comments keep their layer, and the hole still lies on the picture', async () => {
    const w = await playing(); await w.choose(.1, .1, .4, .4);
    const place = w.surface.style.left; Object.assign(w.film.box, { left: 1.3, top: 1.1 }); w.feed([message('x')]); await w.pass(1500);
    assert.equal(w.surface.style.left, place); near(w.hole().part, [.1, .1, .4, .4], .0008);
});

test('too small a video: nothing new can be chosen, but a chosen area stays and can be removed', async () => {
    const w = await playing({ width: 479, height: 270 }); await w.click('area'); assert.equal(w.host, null);
    assert.equal(w.part('area-note').textContent, w.words.areaTooSmall.message); assert.equal(w.part('area-apply').disabled, true); assert.equal(w.part('area-clear').disabled, true);
    await w.click('area'); assert.equal(w.bar.dataset.area, '');
    for (const [width, height, can] of [[480, 270, true], [480, 269, false]]) { const x = await playing({ width, height, picture: [width, height] }); await x.click('area'); assert.equal(!!x.host, can, `${width}×${height}`); }
    const y = await playing(); await y.choose(.1, .1, .4, .4); await y.size({ player: { width: 320, height: 180 } });
    near(y.hole().part, [.1, .1, .4, .4]); await y.click('area'); assert.equal(y.host, null); assert.equal(y.part('area-clear').disabled, false);
    await y.click('area-clear'); assert.equal(y.hole(), null); assert.equal(y.bar.dataset.area, '');
});

test('a small area is moved and resized through the bar', async () => {
    const w = await playing({ width: 480, height: 270 }); await w.choose(.9, .9, 1, 1); assert.equal(label(w), w.words.avoidAreaActive.message); await w.click('area');
    assert.equal(w.bar.dataset.areaModes, 'true');
    const [move, tl, br] = w.part('area-modes').childNodes;
    await w.click(tl); assert.equal(tl.getAttribute('aria-pressed'), 'true'); await w.drag(.2, .5, .1, .3); near(w.hole().part, [.8, .7, 1, 1]);
    await w.click(move); await w.drag(.2, .5, .1, .4); near(w.hole().part, [.7, .6, .9, .9]);
    await w.click(br); await w.drag(.2, .5, .1, .4); near(w.hole().part, [.7, .6, .8, .8]);
    await w.click(br); assert.equal(br.getAttribute('aria-pressed'), 'false'); await w.click('area-apply'); near(w.hole().part, [.7, .6, .8, .8]);
});

test('full screen only applies an area, and the way back keeps it', async () => {
    const w = await playing(); await w.choose(.1, .1, .4, .4);
    w.document.fullscreenElement = w.player; w.dispatch(w.document, { type: 'fullscreenchange' }); await w.size({ player: { width: 1920, height: 1080 } });
    near(w.hole().part, [.1, .1, .4, .4]); await w.click('area'); assert.equal(w.host, null); assert.equal(w.part('area-note').textContent, w.words.areaBusy.message); await w.click('area');
    w.document.fullscreenElement = null; w.dispatch(w.document, { type: 'fullscreenchange' }); await w.size({ player: { width: 1280, height: 720 } }); near(w.hole().part, [.1, .1, .4, .4]);
});

test('an ad, OFF, the mini player, a pause and a seek keep the area; the comments after them are masked', async () => {
    const w = await playing(); await w.choose(.1, .1, .4, .4); let n = 0;
    const again = async () => { w.feed([message('again' + n++), message('again' + n++)]); await w.pass(1500); assert.equal(label(w), w.words.avoidAreaActive.message); near(w.hole().part, [.1, .1, .4, .4]); };
    w.classes('ad-showing', true); await flush(2); assert.equal(label(w), w.words.avoidAreaPaused.message); assert.equal(w.surface, null);
    w.classes('ad-showing', false); await flush(2); await again();
    await w.click('toggle-button'); assert.equal(w.surface, null); await w.click('toggle-button'); await again();
    w.player.mini = true; w.dispatch(w.win, { type: 'resize' }); w.frame(); await flush(2); assert.equal(label(w), w.words.avoidAreaPaused.message);
    w.player.mini = false; w.dispatch(w.win, { type: 'resize' }); w.frame(); await flush(2); await again();
    w.film.paused = true; w.dispatch(w.film, { type: 'pause' }); w.film.paused = false; w.film.seeking = true; w.dispatch(w.film, { type: 'seeking' }); w.film.seeking = false; await again();
    await w.click('restart'); await w.pass(600); await again();
});

test('another video, a new owner and a new page part forget the area; going back does not bring it', async () => {
    const w = await playing(); await w.choose(.1, .1, .4, .4);
    w.visit('SYNTHETIC_B'); w.dispatch(w.win, { type: 'yt-navigate-finish' }); await flush(3); assert.equal(label(w), w.words.avoidArea.message);
    w.visit('SYNTHETIC_A'); w.dispatch(w.win, { type: 'yt-navigate-finish' }); await flush(3); w.feed([message('z')]); await w.pass(1500);
    assert.equal(label(w), w.words.avoidArea.message); assert.equal(w.hole(), null);
    await w.choose(.1, .1, .4, .4); assert.ok(w.hole());
    w.shell.gone = true; w.shell.shell.dispose(); w.owner(); await flush(4); assert.equal(label(w), w.words.avoidArea.message);
    assert.equal(w.observers.filter(x => x.targets.some(([, o]) => o?.attributeFilter?.join() === 'class') && x.kind === 'class').length, 0);
});

test('an unknown place or a browser without the mask pauses the area only, and the comments go on', async () => {
    const w = await playing(); await w.choose(.1, .1, .4, .4); const count = w.calls.launches.length;
    for (const [bad, good] of [[() => { w.film.css = { transform: 'matrix(0, 1, -1, 0, 0, 0)' }; }, () => { w.film.css = {}; }], [() => { w.film.videoWidth = 0; }, () => { w.film.videoWidth = 1920; }], [() => { w.film.css = { objectPosition: 'calc(1px + 1%) 0%' }; }, () => { w.film.css = {}; }]]) {
        bad(); w.dispatch(w.win, { type: 'resize' }); w.frame(); await flush(2); assert.equal(w.hole(), null); assert.equal(w.surface.style.maskMode, ''); assert.equal(label(w), w.words.avoidAreaPaused.message);
        good(); w.dispatch(w.win, { type: 'resize' }); w.frame(); await flush(2); near(w.hole().part, [.1, .1, .4, .4]);
    }
    w.film.css = { rotate: '90deg' }; w.dispatch(w.win, { type: 'resize' }); w.frame(); w.feed([message('t')]); await w.pass(2000); assert.ok(w.calls.launches.length > count); assert.equal(w.surface.style.opacity, '0.8');
    const old = await playing({ support: false }); await old.click('area'); assert.equal(old.host, null); assert.equal(old.bar.dataset.area, 'info'); assert.equal(old.hole(), null);
});

test('a turned player has no answer', async () => {
    const w = await playing(); await w.choose(.1, .1, .4, .4); w.view.turned = true; w.dispatch(w.win, { type: 'resize' }); w.frame(); await flush(2); assert.equal(w.hole(), null);
});

test('one update a frame while dragging, and none at all while nothing changes', async () => {
    const w = await playing(); await w.click('area'); w.pointer('down', .8, .8);
    for (let i = 0; i < 50; i++) w.pointer('move', .8 - i / 200, .8); w.dispatch(w.win, { type: 'resize' });
    assert.equal(w.frames.size, 1); assert.equal(w.frame(), 1); assert.equal(w.frames.size, 0); w.pointer('up', .6, .6); await flush(1); await w.click('area-apply');
    const layer = w.surface; layer.written = []; w.feed(some(12).map((m, i) => ({ ...m, id: 'later' + i }))); await w.pass(9000);
    assert.equal(w.surface, layer); assert.deepEqual(layer.written.filter(name => name.startsWith('mask')), []); assert.equal(w.frames.size, 0);
});

test('nothing is stored, sent or told about an area', async () => {
    const w = await playing(); await w.choose(.1, .1, .4, .4); await w.click('area'); await w.click('area-clear');
    assert.deepEqual(w.store, {}); assert.equal(w.calls.network, 0);
    const source = fs.readFileSync(path.join(__dirname, '../src/avoid-area.js'), 'utf8');
    assert.doesNotMatch(source, /storage|fetch|console|postMessage|chrome|userAgent|matchMedia|platform|pointerType|setInterval/i);
});

// What a point shows, computed from the gradients as a browser does: linear between the stops, one band laid over the other.
function shows(image, x, y) {
    const [across, down] = image.split('linear-gradient(').slice(1).map(text => [...text.matchAll(/(-?[\d.]+)px/g)].map(m => Number(m[1])));
    const band = ([a, l, r, b], p) => p >= l && p <= r && !(a === l && p === l) && !(b === r && p === r) ? 0 : p < l ? Math.min(1, a === l ? 1 : (l - p) / (l - a)) : p > r ? Math.min(1, b === r ? 1 : (p - r) / (b - r)) : 1;
    const a = band(across, x), b = band(down, y);
    return a + b - a * b;
}
test('the fade is 3% of the width that is seen, from 12 to 48', () => {
    for (const [width, fade] of [[320, 12], [400, 12], [401, 12.03], [480, 14.4], [760, 22.8], [1234.5, 37.035], [1600, 48], [1920, 48], [3840, 48]]) near(fadeOf(width), fade, 1e-9);
});

test('nothing inside, half way back at half the fade, all of it outside, also at the corners and over the edges', () => {
    const edges = { left: 100, top: 100, right: 200, bottom: 180 };
    for (const f of [8, 16, 48]) {
        const at = (x, y) => shows(maskImage(edges, { x: f, y: f }), x, y);
        for (const [x, y] of [[100, 100], [150, 140], [200, 180], [101, 179]]) near(at(x, y), 0);
        for (const [x, y] of [[100 - f / 2, 140], [200 + f / 2, 140], [150, 100 - f / 2], [150, 180 + f / 2]]) near(at(x, y), .5);
        for (const [x, y] of [[100 - f / 2, 100 - f / 2], [200 + f / 2, 180 + f / 2]]) near(at(x, y), .75);
        for (const [x, y] of [[100 - f, 140], [150, 180 + f], [0, 0], [500, 140], [150, 400], [100 - f, 100 - f]]) near(at(x, y), 1);
    }
    const hard = maskImage(edges); near([shows(hard, 99.9, 140), shows(hard, 150, 140), shows(hard, 200.1, 140), shows(hard, 150, 99.9)], [1, 0, 1, 1]);
    const cut = maskImage({ left: 4, top: -20, right: 90, bottom: 50 }, { x: 16, y: 16 }); near([shows(cut, 0, 10), shows(cut, 50, 0), shows(cut, 98, 10)], [.25, 0, .5]);
});

test('the fade follows the size and is brought into the layer once by each scale', async () => {
    const w = await playing({ width: 1920, height: 1080 }); await w.choose(.1, .2, .4, .6); near(w.hole().fadeX, 48);
    for (const [width, fade] of [[960, 28.8], [760, 22.8], [480, 14.4], [320, 12], [1920, 48], [3840, 48], [1920, 48]]) { await w.size({ player: { width, height: width * 9 / 16 } }); const h = w.hole(); near([h.fadeX, h.fadeY], [fade, fade], .003); assert.ok(h.even); near(h.part, [.1, .2, .4, .6]); }
    for (const [scale, scaleY] of [[.5, .5], [.8, .6], [1.25, 1.25]]) { await w.size({ view: { scale, scaleY } }); const h = w.hole(), fade = fadeOf(1920 * scale); near([h.fadeX, h.fadeY], [fade, fade], .003); near(h.part, [.1, .2, .4, .6]); }
});

test('a scale that no event tells is seen with the next comment', async () => {
    const w = await playing({ width: 1920, height: 1080 }); await w.choose(.1, .2, .4, .6);
    Object.assign(w.view, { scale: .5, scaleY: .5 }); near(w.hole().part, [.1, .2, .4, .6]);
    w.feed([message('next')]); await w.pass(3000); near(w.hole().fadeX, 28.8, .003); near(w.hole().part, [.1, .2, .4, .6]);
});

test('only the layer of the comments is masked, and its opacity is untouched', async () => {
    const w = await playing(); await w.choose(.1, .2, .4, .6);
    assert.equal(w.surface.style.opacity, '0.8'); assert.equal(w.surface.style.maskComposite, 'add');
    for (const node of [w.player, w.film, w.surface.parentNode, ...w.surface.childNodes]) assert.equal(node.style.maskImage, undefined);
});

test('the button is a picture whose sign, colour, name and tooltip follow the state', async () => {
    for (const language of ['ja', 'en']) {
        const w = await playing({ language }), button = w.part('area'), look = () => [w.bar.dataset.areaState, button.getAttribute('aria-label'), button.getAttribute('title'), button.getAttribute('aria-expanded')], text = key => w.words[key].message;
        const [picture] = button.childNodes; assert.equal(button.childNodes.length, 1); assert.equal(button.textContent, '');
        assert.deepEqual([picture.tagName, picture.getAttribute('aria-hidden'), picture.childNodes.map(n => n.getAttribute('class'))], ['SVG', 'true', [null, 'liveflow-area-on', 'liveflow-area-rest']]);
        assert.deepEqual(look(), ['none', text('avoidArea'), text('avoidArea'), 'false']);
        await w.click('area'); assert.deepEqual(look(), ['none', text('avoidArea'), text('avoidArea'), 'true']);
        await w.drag(.1, .1, .3, .3); await w.click('area-apply'); assert.deepEqual(look(), ['on', text('avoidAreaActive'), text('avoidAreaActive'), 'false']);
        w.classes('ad-showing', true); await flush(2); assert.deepEqual(look(), ['rest', text('avoidAreaPaused'), text('avoidAreaPaused'), 'false']);
    }
});

test('main and side buttons are told apart, keep 44 pixels and share one accent with the layer over the video', async () => {
    const w = await playing(), kinds = name => w.part(name).className.split(' ').filter(x => /primary|secondary/.test(x)).join();
    assert.deepEqual(['area-apply', 'area-cancel', 'area-clear'].map(kinds), ['liveflow-primary', 'liveflow-secondary', 'liveflow-secondary']);
    assert.deepEqual(w.part('reload').childNodes.map(n => n.className), ['liveflow-primary', 'liveflow-secondary']);
    const css = w.document.getElementById('liveflow-management-bar-style').textContent;
    assert.match(css, /min-width: 44px;\s*min-height: 44px/); assert.match(css, /\.liveflow-icon \{[^}]*width: 22px;[^}]*pointer-events: none/);
    assert.match(css, /#liveflow-management-bar, #liveflow-avoid-layer \{ --liveflow-accent: #3ea6ff/); assert.match(css, /:root:not\(\[dark\]\) #liveflow-avoid-layer \{ --liveflow-accent: #065fd4/);
    // A shorthand would draw the pill over its whole button.
    assert.doesNotMatch(css, /:(?:hover|active)[^{]*\{[^}]*\bbackground:/);
    await w.click('area'); assert.equal(w.bar.dataset.areaNote, ''); await w.drag(.6, .1, .61, .2); assert.equal(w.bar.dataset.areaNote, 'reason');
});

const seen = node => { const r = node.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; };
test('the frame and the four corners lie where they are taken hold of, 12 pixels to see and 44 to hold', async () => {
    for (const scale of [1, .5]) {
        const w = await playing({ width: 1920, height: 1080 }); await w.size({ view: { scale, scaleY: scale } }); await w.click('area'); await w.drag(.1, .1, .4, .5);
        const box = w.film.getBoundingClientRect(), x = part => box.left + part * box.width, y = part => box.top + part * box.height;
        near(seen(w.shape), [x(.25), y(.3), .3 * box.width, .4 * box.height], .01);
        const corners = [[.1, .1], [.4, .1], [.1, .5], [.4, .5]]; w.dots.forEach((dot, i) => near(seen(dot), [x(corners[i][0]), y(corners[i][1]), 12, 12], .01));
        for (const [dx, held] of [[21, true], [23, false]]) {
            w.pointer('down', { clientX: x(.4) + dx, clientY: y(.5) + 21 }); assert.equal(w.dots[3].getAttribute('data-look') === 'held', held); w.pointer('up', { clientX: x(.4) + dx, clientY: y(.5) + 21 }); near(w.hole().part, [.1, .1, .4, .5]);
        }
    }
});

test('what is under the pointer, held or not allowed is shown, and nothing of it moves the area', async () => {
    const w = await playing(); await w.click('area'); await w.drag(.1, .1, .4, .5); const looks = () => w.dots.map(n => n.getAttribute('data-look'));
    w.host.style = new Proxy({}, { set() { throw Error('the page would see this'); } });
    w.pointer('move', .4, .5); assert.deepEqual(looks(), ['', '', '', 'near']); assert.equal(w.stage.style.cursor, 'nwse-resize'); assert.equal(w.frames.size, 0);
    w.pointer('move', .4, .1); assert.deepEqual(looks(), ['', 'near', '', '']); assert.equal(w.stage.style.cursor, 'nesw-resize');
    w.pointer('leave', .4, .1); assert.deepEqual(looks(), ['', '', '', '']); assert.equal(w.stage.style.cursor, ''); near(w.hole().part, [.1, .1, .4, .5]);
    w.pointer('down', .1, .1); assert.deepEqual(looks(), ['held', '', '', '']); w.pointer('move', .12, .12); w.frame(); assert.deepEqual(looks(), ['held', '', '', '']); w.pointer('up', .12, .12); assert.ok(!looks().includes('held'));
    w.pointer('down', .25, .3); assert.equal(w.shape.getAttribute('data-held'), 'true'); w.pointer('up', .25, .3); assert.equal(w.shape.getAttribute('data-held'), 'false');
    assert.equal(w.stage.getAttribute('data-invalid'), 'false'); await w.drag(.6, .1, .61, .2); assert.equal(w.stage.getAttribute('data-invalid'), 'true');
    await w.drag(.6, .5, .8, .8); assert.equal(w.stage.getAttribute('data-invalid'), 'false');
});

test('the look stays in its own tree, leaves the mask a plain rectangle and goes with the editing', async () => {
    for (const way of ['area-apply', 'area-cancel']) {
        const w = await playing(); await w.click('area'); await w.drag(.1, .1, .4, .5);
        const css = w.host.shadow.childNodes[0].textContent, before = w.player.childNodes.length;
        assert.equal(w.host.id, 'liveflow-avoid-layer'); assert.match(css, /--edge: var\(--liveflow-accent, #3ea6ff\)/); assert.match(css, /border-radius: 4px/); assert.match(css, /@media \(hover: hover\)/); assert.match(css, /\.dot \{[^}]*pointer-events: none/);
        assert.match(css, /\.frame:focus-visible \{ outline: 2px/); assert.doesNotMatch(css, /animation|transition|url\(/);
        assert.doesNotMatch(w.surface.style.maskImage, /radial|url/); assert.equal(w.stage.textContent, '', 'no words and no numbers over the video');
        await w.click(way); assert.equal(w.host, null); assert.equal(w.player.childNodes.length, before - 1); assert.equal(w.document.getElementById('liveflow-avoid-layer'), null);
    }
});

const mixed = Array.from({ length: 60 }, (_, i) => message('c' + i, i % 9 === 4 ? { messageType: 'superChat', purchaseAmountText: '100', colors: {} } : {}));
async function run(options, prepare) {
    const w = await open(options); w.feed(mixed.slice(0, 2)); await w.pass(1000); await prepare(w);
    for (let i = 2; i < 60; i += 6) { w.feed(mixed.slice(i, i + 6)); await w.pass(700); }
    await w.size({ player: { width: 900, height: 506.25 } }); await w.pass(9000);
    w.classes('ad-showing', true); await w.pass(500); w.classes('ad-showing', false); w.feed(mixed.slice(0, 8).map(m => ({ ...m, id: 'after' + m.id }))); await w.pass(6000);
    return { launches: w.calls.launches, events: w.calls.events, network: w.calls.network, runtimes: w.calls.runtimes, store: w.store, hole: w.hole() };
}
test('which comments start, when, where and why others do not is the same with and without an area', async () => {
    for (const options of [{}, { width: 480, height: 270 }, { scale: .533 }]) {
        const plain = await run(options, async () => {}), cut = await run(options, w => w.choose(.3, .1, .8, .7));
        assert.equal(plain.hole, null); assert.ok(cut.hole); assert.ok(plain.launches.filter(x => x[4] === 'rendered').length > 20);
        for (const key of ['launches', 'events', 'network', 'runtimes', 'store']) assert.deepEqual(cut[key], plain[key], key);
    }
});
