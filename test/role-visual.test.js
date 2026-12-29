const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const overlayCore = require('../src/overlay-core.js');
const { ChatMessage } = require('../src/chat-read-core.js');
const { cardPage, superChat } = require('./fixtures/card-page.js');
// The style sheet as the page gets it: the outlines are written out.
const source = fs.readFileSync(require.resolve('../src/youtube-chat.js'), 'utf8')
    .replace(/\$\{core\.createOutlineShadow\(([\d.]+), '(#\w+)'\)\}/g, (all, width, color) => overlayCore.createOutlineShadow(Number(width), color));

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
        assert.ok(rule.includes(`text-shadow: ${overlayCore.createOutlineShadow(1.1, outline)};`));
        assert.doesNotMatch(rule, /font|width|height|animation|position|lane/);
    }
    assert.ok(source.includes(`data-author-role="guest"] { color: #fff; text-shadow: ${overlayCore.createOutlineShadow(2.4, '#101010')}; }`));
});

test('an outline is the letters in the dark colour on eight sides, half of the width away and without a blur', () => {
    const parts = overlayCore.createOutlineShadow(2.4, '#101010').split(',').map(part => /^(-?[\d.]+)px (-?[\d.]+)px 0 #101010$/.exec(part).slice(1).map(Number));
    assert.equal(new Set(parts.map(String)).size, 8);
    for (const [x, y] of parts) assert.ok(Math.abs(Math.hypot(x, y) - 1.2) < .01);
    assert.deepEqual([0, 1].map(axis => parts.reduce((sum, part) => sum + part[axis], 0)), [0, 0]);
});

test('a comment has one outline: a shadow by its role, or the stroke of a card, and never both', () => {
    const rules = [...source.matchAll(/^\s+(\.liveflow-danmaku[^{\n]*) \{ ([^}]*) \}$/gm)].map(([, name, rule]) => [name, rule]), of = name => rules.find(rule => rule[0] === name)[1];
    assert.match(of('.liveflow-danmaku'), /-webkit-text-stroke: 0;/);
    for (const role of ['guest', 'member', 'moderator', 'owner']) assert.doesNotMatch(of(`.liveflow-danmaku[data-author-role="${role}"]`), /stroke/, role);
    // Both classes together outweigh the role.
    assert.match(of('.liveflow-danmaku.liveflow-danmaku-special'), /^text-shadow: none; -webkit-text-stroke: \.8px rgba\(0,0,0,\.85\); paint-order: stroke fill;$/);
    assert.equal(source.match(/webkitTextStroke|paintOrder|color-?scheme|userAgent/g), null);
});


test('with the role colors off only an ordinary comment has the wider outline', () => {
    const text = role => ({ id: 'x-' + role, messageType: 'text', message: 'fixture', authorRole: role, authorName: '', messageRuns: [{ type: 'text', text: 'fixture' }] });
    const outline = (message, settings) => { const run = cardPage({ settings }).launch(message); assert.equal(run.refused, undefined); assert.equal(run.node.style.webkitTextStroke, undefined); return run.node.style.textShadow; };
    const wide = overlayCore.createOutlineShadow(2.4, '#101010'), narrow = overlayCore.createOutlineShadow(1.4, '#101010');
    assert.equal(outline(text('guest'), { roleColorsEnabled: false }), wide);
    for (const role of ['member', 'moderator', 'owner']) assert.equal(outline(text(role), { roleColorsEnabled: false }), narrow, role);
    // With the colors the style sheet alone decides.
    for (const role of ['guest', 'member', 'moderator', 'owner']) assert.equal(outline(text(role), { roleColorsEnabled: true }), undefined, role);
    // A Super Chat keeps its own outline, as a card and without one.
    for (const roleColorsEnabled of [true, false]) {
        assert.equal(outline(superChat('fixture'), { roleColorsEnabled, specialPresentationMode: 'NORMAL_APPEARANCE' }), narrow);
        assert.equal(outline(superChat('fixture'), { roleColorsEnabled }), undefined);
    }
});
