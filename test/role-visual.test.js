const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const overlayCore = require('../src/overlay-core.js');
const { ChatMessage } = require('../src/chat-read-core.js');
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
    assert.match(source, /data-author-role="guest"\] \{ color: #fff; -webkit-text-stroke: 1\.4px #101010; paint-order: stroke fill/);
});

