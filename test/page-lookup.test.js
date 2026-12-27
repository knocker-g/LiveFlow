'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { captureNativeAccess } = require('../src/native-facts.js');

// A small page that answers both ways: a search through the whole tree, and the lists that a browser keeps. The names of the site are the
// real ones, the elements are made up. A shadow tree belongs to its host and is not a part of the page for either way.
const HTML = 'http://www.w3.org/1999/xhtml', SVG = 'http://www.w3.org/2000/svg';
function page() {
    const seen = { searches: 0 };
    class Node { get isConnected() { return true; } get ownerDocument() { return null; } contains() { return false; } }
    class Element extends Node {
        constructor(local, space = HTML, prefix = '') { super(); Object.assign(this, { local, space, prefix, id: '', names: [], kids: [], up: null, shadow: null }); }
        add(node) { node.remove(); node.up = this; this.kids.push(node); return node; }
        remove() { if (this.up) this.up.kids.splice(this.up.kids.indexOf(this), 1); this.up = null; }
        get classList() { return new DOMTokenList(this.names); }
        closest(local) { for (let n = this; n; n = n.up) if (n.local === local) return n; return null; }
        querySelectorAll(selector) { seen.searches++; return new NodeList(below(this).filter(node => fits(node, selector))); }
        getElementsByTagNameNS(space, local) { return new HTMLCollection(() => below(this).filter(node => (space === '*' || node.space === space) && node.local === local)); }
        getElementsByClassName(name) { return new HTMLCollection(() => below(this).filter(node => node.names.includes(name))); }
    }
    class Document extends Node {
        constructor() { super(); this.root = new Element('html'); }
        get URL() { return ''; } get hidden() { return false; } get visibilityState() { return 'visible'; }
        querySelectorAll(selector) { seen.searches++; return new NodeList([this.root, ...below(this.root)].filter(node => fits(node, selector))); }
        getElementsByTagNameNS(space, local) { return new HTMLCollection(() => [this.root, ...below(this.root)].filter(node => (space === '*' || node.space === space) && node.local === local)); }
    }
    class NodeList { constructor(list) { this.list = list; } get length() { return this.list.length; } item(i) { return this.list[i] ?? null; } }
    // Read again at every use, as in a browser.
    class HTMLCollection { constructor(read) { this.read = read; } get length() { return this.read().length; } item(i) { return this.read()[i] ?? null; } }
    class DOMTokenList { constructor(names) { this.names = names; } contains(name) { return this.names.includes(name); } }
    class HTMLIFrameElement extends Element { get contentDocument() { return null; } }
    class HTMLMediaElement extends Element {}
    for (const key of ['readyState', 'ended', 'seeking', 'paused', 'currentTime', 'playbackRate', 'duration']) Object.defineProperty(HTMLMediaElement.prototype, key, { get() { return 0; }, configurable: true });
    const below = node => node.kids.flatMap(kid => [kid, ...below(kid)]);
    const one = (node, part) => part[0] === '#' ? node.id === part.slice(1) : part[0] === '.' ? node.names.includes(part.slice(1)) : part === 'video.html5-main-video' ? node.local === 'video' && node.names.includes('html5-main-video') : node.local === part;
    function fits(node, selector) {
        return selector.split(', ').some(path => {
            const parts = path.split(' ');
            if (!one(node, parts.pop())) return false;
            for (let n = node.up; n && parts.length; n = n.up) if (one(n, parts.at(-1))) parts.pop();
            return parts.length === 0;
        });
    }
    return { realm: { Node, Element, Document, NodeList, HTMLCollection, DOMTokenList, HTMLIFrameElement, HTMLMediaElement }, document: new Document(), Element, seen };
}
const places = ['ytd-watch-flexy', '#movie_player, .html5-video-player', 'ytd-live-chat-frame', 'ytd-live-chat-frame iframe', '#movie_player .ytp-offline-slate', 'video.html5-main-video, video'];
const answer = (n, list) => Array.from({ length: n.length(list) }, (_, i) => n.item(list, i));
const random = seed => () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

test('every place is found as a search finds it: the same elements in the same order, from any start, after any change', () => {
    const next = random(11), pick = list => list[Math.floor(next() * list.length)], found = { none: 0, one: 0, more: 0 };
    for (let round = 0; round < 120; round++) {
        const { realm, document, Element } = page(), n = captureNativeAccess(realm), nodes = [document.root];
        const same = () => {
            for (const place of places) for (const start of [document, ...nodes]) {
                const top = start === document, got = answer(n, top ? n.queryDocument(start, place) : n.query(start, place)), want = start.querySelectorAll(place).list;
                assert.equal(got.length, want.length, place);
                got.forEach((node, i) => assert.equal(node, want[i], place));
                found[want.length === 0 ? 'none' : want.length === 1 ? 'one' : 'more']++;
            }
        };
        for (let i = 3 + Math.floor(next() * 14); i--;) {
            const node = new Element(pick(['div', 'div', 'ytd-watch-flexy', 'ytd-live-chat-frame', 'iframe', 'video']), next() < .1 ? SVG : HTML, next() < .1 ? 'p' : '');
            if (next() < .3) node.id = pick(['movie_player', 'below']);
            if (next() < .4) node.names = pick([['html5-video-player'], ['html5-video-player', 'x'], ['ytp-offline-slate'], ['html5-main-video']]);
            const parent = pick(nodes);
            // Inside a shadow tree neither way may find it.
            if (next() < .08) { parent.shadow = node; continue; }
            parent.add(node); nodes.push(node);
        }
        same();
        for (let i = 0; i < 3; i++) {
            const node = pick(nodes), kind = next();
            if (node === document.root) continue;
            if (kind < .3) node.remove(); else if (kind < .5) node.id = node.id ? '' : 'movie_player'; else if (kind < .7) node.names = node.names.length ? [] : ['html5-video-player'];
            else { const to = pick(nodes); let inside = false; for (let up = to; up; up = up.up) inside ||= up === node; if (!inside) to.add(node); }
            same();
        }
    }
    assert.ok(found.none > 1000 && found.one > 1000 && found.more > 1000, JSON.stringify(found));
});

test('no answer is kept: what is asked next is what the page is then', () => {
    const { realm, document, Element, seen } = page(), n = captureNativeAccess(realm);
    const watch = document.root.add(new Element('ytd-watch-flexy')), player = watch.add(new Element('div'));
    player.names = ['html5-video-player'];
    const first = n.queryDocument(document, 'ytd-watch-flexy'), before = seen.searches;
    assert.deepEqual([n.length(first), n.item(first, 0) === watch, n.item(first, 1)], [1, true, null]);
    assert.equal(seen.searches, before, 'the usual page is not searched for this');
    const other = document.root.add(new Element('ytd-watch-flexy'));
    assert.equal(n.length(n.queryDocument(document, 'ytd-watch-flexy')), 2);
    watch.remove();
    assert.equal(n.item(n.queryDocument(document, 'ytd-watch-flexy'), 0), other);
    other.remove();
    assert.equal(n.length(n.queryDocument(document, 'ytd-watch-flexy')), 0);
    assert.equal(n.item(n.query(watch, '#movie_player, .html5-video-player'), 0), player);
    watch.add(new Element('div')).id = 'movie_player';
    assert.equal(n.length(n.query(watch, '#movie_player, .html5-video-player')), 2, 'two players are two');
});

test('a browser without one of the lists, or a list that can not be read, is no answer', () => {
    for (const [type, key] of [['HTMLCollection', 'item'], ['Element', 'getElementsByTagNameNS'], ['Element', 'getElementsByClassName'], ['Document', 'getElementsByTagNameNS']]) {
        const { realm } = page();
        delete realm[type].prototype[key];
        assert.throws(() => captureNativeAccess(realm), /NATIVE_ACCESS_UNAVAILABLE/, type + ' ' + key);
    }
    const { realm, document } = page();
    Object.defineProperty(realm.HTMLCollection.prototype, 'length', { get() { throw new Error('gone'); } });
    assert.throws(() => captureNativeAccess(realm).queryDocument(document, 'ytd-watch-flexy'), /gone/);
});

test('what the site puts on its own elements is not asked', () => {
    const { realm, document, Element } = page(), n = captureNativeAccess(realm), watch = document.root.add(new Element('ytd-watch-flexy'));
    for (const key of ['getElementsByTagNameNS', 'getElementsByClassName', 'querySelectorAll', 'closest']) watch[key] = document[key] = () => { throw new Error('page code'); };
    assert.equal(n.item(n.queryDocument(document, 'ytd-watch-flexy'), 0), watch);
    for (const place of places) assert.equal(n.length(n.query(watch, place)), 0);
});
