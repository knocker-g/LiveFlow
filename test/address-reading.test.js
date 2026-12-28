const test = require('node:test'), assert = require('node:assert/strict');
const authority = require('../src/read-authority.js');

// A made-up realm: the operations sit on the prototypes, as in a browser, and count how often they are used.
const TYPES = { Document: ['URL', 'hidden', 'visibilityState'], Node: ['ownerDocument', 'isConnected'], Element: ['classList'], NodeList: ['length'], HTMLCollection: ['length'],
    HTMLIFrameElement: ['contentDocument'], HTMLMediaElement: ['readyState', 'ended', 'seeking', 'paused', 'currentTime', 'playbackRate', 'duration'], DOMTokenList: [] };
const METHODS = { Document: ['querySelectorAll', 'getElementsByTagNameNS'], Element: ['querySelectorAll', 'getElementsByTagNameNS', 'getElementsByClassName', 'closest'], Node: ['contains'],
    NodeList: ['item'], HTMLCollection: ['item'], DOMTokenList: ['contains'] };
function made(url) {
    const seen = { url: 0 }, realm = {};
    for (const [type, keys] of Object.entries(TYPES)) {
        realm[type] = class {};
        for (const key of keys) Object.defineProperty(realm[type].prototype, key, { configurable: true, get() { if (key === 'URL') { seen.url++; return this.address; } return null; } });
        for (const key of METHODS[type] ?? []) realm[type].prototype[key] = () => null;
    }
    realm.document = Object.assign(new realm.Document(), { address: url });
    return { realm, seen };
}
const watch = id => 'https://www.youtube.com/watch?v=' + id;

test('the address of the page is asked for every time, and a new one counts at once', () => {
    const { realm, seen } = made(watch('A'));
    let asked = 0;
    const look = address => { if (address !== undefined) realm.document.address = address; asked++; const target = authority.observeTarget(realm); assert.equal(seen.url, asked); return target; };
    for (let i = 0; i < 5; i++) assert.equal(look(), 'A');
    assert.equal(look(watch('B')), 'B');
    assert.equal(look(watch('A')), 'A');
    for (const [address, target] of [['https://www.youtube.com/', null], ['https://www.youtube.com/live/C', 'C'], ['https://www.youtube.com/watch?v=A&v=B', undefined], ['https://example.com/watch?v=A', undefined],
        ['http://www.youtube.com/watch?v=A', undefined], ['no address', undefined], [null, undefined], [watch('A'), 'A'], ['https://www.youtube.com/live/', undefined], [watch('A') + '#t', 'A']]) {
        assert.equal(look(address), target, String(address));
        assert.equal(look(), target, 'again ' + address);
    }
});

test('two pages do not share an answer, and a page without the operations is unknown each time', () => {
    const one = made(watch('A')), two = made(watch('B'));
    for (let i = 0; i < 3; i++) assert.deepEqual([authority.observeTarget(one.realm), authority.observeTarget(two.realm)], ['A', 'B']);
    const bare = made(watch('A')), url = Object.getOwnPropertyDescriptor(bare.realm.Document.prototype, 'URL');
    delete bare.realm.Document.prototype.URL;
    assert.equal(authority.observeTarget(bare.realm), undefined);
    assert.equal(authority.observeTarget(bare.realm), undefined);
    Object.defineProperty(bare.realm.Document.prototype, 'URL', url);
    assert.equal(authority.observeTarget(bare.realm), 'A', 'a failure is not kept');
});
