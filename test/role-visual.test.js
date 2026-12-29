const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const overlayCore = require('../src/overlay-core.js');
const { ChatMessage } = require('../src/chat-read-core.js');
const { cardPage, superChat } = require('./fixtures/card-page.js');
const source = fs.readFileSync(require.resolve('../src/youtube-chat.js'), 'utf8');

function node() {
    return { className: '', dataset: {}, style: {}, childNodes: [],
        classList: { add() {} }, append(...children) { this.childNodes.push(...children); },
        appendChild(child) { this.childNodes.push(child); } };
}
function create(message) {
    const context = vm.createContext({ document: { createElement: node, createTextNode: (text) => ({ text }) },
        overlayCore, phase5Tuning: { fontSize: 28, lineHeight: 32 }, runtimeSettings: {} });
    vm.runInContext(source.match(/    function createDanmakuNode\([^]*?\n    \}/)[0] + '\nthis.create = createDanmakuNode;', context);
    return context.create(overlayCore.normalizeDanmakuMessage(message), {});
}

test('selected Typography A strengthens outlines and preserves normalized role fills', () => {
    for (const [role, color, outline] of [['member', '#66e08a', '#0b2011'], ['moderator', '#70b7ff', '#0e2338'], ['owner', '#ffd75e', '#302709']]) {
        const rule = source.match(new RegExp(`\\.liveflow-danmaku\\[data-author-role="${role}"\\] \\{([^}]+)\\}`))[1];
        assert.match(rule, new RegExp(`color: ${color};`));
        assert.match(rule, new RegExp(`-webkit-text-stroke: 1\\.1px ${outline};`));
        assert.match(rule, /paint-order: stroke fill;/, 'role fill must cover inward stroke at glyph junctions');
        assert.doesNotMatch(rule, /font|width|height|animation|position|lane/);
    }
    assert.match(source, /data-author-role="guest"\] \{ color: #fff; -webkit-text-stroke: 2\.4px #101010; paint-order: stroke fill/);
});


test('with the role colors off only an ordinary comment has the wider outline', () => {
    const text = role => ({ id: 'x-' + role, messageType: 'text', message: 'fixture', authorRole: role, authorName: '', messageRuns: [{ type: 'text', text: 'fixture' }] });
    const outline = (message, settings) => { const run = cardPage({ settings }).launch(message); assert.equal(run.refused, undefined); return run.node.style.webkitTextStroke; };
    assert.equal(outline(text('guest'), { roleColorsEnabled: false }), '2.4px #101010');
    for (const role of ['member', 'moderator', 'owner']) assert.equal(outline(text(role), { roleColorsEnabled: false }), '1.4px #101010', role);
    // With the colors the style sheet alone decides.
    for (const role of ['guest', 'member', 'moderator', 'owner']) assert.equal(outline(text(role), { roleColorsEnabled: true }), undefined, role);
    // A Super Chat keeps its own outline, as a card and without one.
    for (const roleColorsEnabled of [true, false]) {
        assert.equal(outline(superChat('fixture'), { roleColorsEnabled, specialPresentationMode: 'NORMAL_APPEARANCE' }), '1.4px #101010');
        assert.equal(outline(superChat('fixture'), { roleColorsEnabled }), undefined);
    }
});

test('only the layer of the comments opts out of the automatic darkening of the browser', () => {
    assert.match(source, /overlaySurface\.style\.cssText = '[^']*color-scheme:only light;'/);
    // The bar, the root over the player and the page keep their own way.
    assert.equal(source.match(/color-?scheme\s*[:=]/gi).length, 1);
    assert.match(source, /font-weight:600;/);
});
