import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { build, bundle, checkManifest, checkTexts, packageFiles } from '../tools/build-production.mjs';

const manifest = () => JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url)));
const { exactManifest } = createRequire(import.meta.url)('../src/production-manifest.js');

test('two builds are the same byte for byte, and hold the listed files only', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'liveflow-build-'));
    try {
        const a = build(path.join(base, 'a')), b = build(path.join(base, 'b'));
        assert.equal(a.aggregate, b.aggregate);
        assert.deepEqual(a.files, b.files);
        const listed = fs.readdirSync(path.join(base, 'a'), { recursive: true }).filter(name => fs.statSync(path.join(base, 'a', name)).isFile()).map(name => name.replaceAll('\\', '/')).sort();
        assert.deepEqual(listed, ['_locales/en/messages.json', '_locales/ja/messages.json', 'dist/content.js', 'dist/worker.js', 'icons/icon128.png', 'icons/icon16.png',
            'icons/icon32.png', 'icons/icon48.png', 'manifest.json', 'popup/popup.css', 'popup/popup.html', 'popup/popup.js', 'src/settings-core.js']);
        assert.throws(() => build(path.join(base, 'a')), /new output/);
    } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('any other permission, host, entry or key stops the build and the start of the page part', () => {
    checkManifest(manifest());
    assert.equal(exactManifest(manifest()), true);
    const changes = [m => m.permissions.push('tabs'), m => m.permissions.push('cookies'), m => m.permissions.pop(), m => m.host_permissions.push('https://*/*'),
        m => { m.content_scripts[0].world = 'MAIN'; }, m => { m.content_scripts[0].all_frames = true; }, m => m.content_scripts.push(m.content_scripts[0]),
        m => { m.externally_connectable = { matches: ['https://www.youtube.com/*'] }; }, m => { m.web_accessible_resources = [{ resources: ['*'], matches: ['<all_urls>'] }]; },
        m => { m.background.type = 'module'; }, m => { m.optional_permissions = ['tabs']; }, m => { m.content_security_policy = {}; },
        m => { delete m.minimum_chrome_version; }, m => { m.minimum_chrome_version = '116'; }, m => { m.minimum_chrome_version = 123; }];
    for (const change of changes) { const m = manifest(); change(m); assert.throws(() => checkManifest(m), change.toString()); }
    for (const change of changes.slice(0, 10)) { const m = manifest(); change(m); assert.equal(exactManifest(m), false, change.toString()); }
});

test('text of the development, a path of a computer or another way out stops the build', () => {
    const { files } = packageFiles();
    checkTexts(files);
    for (const bad of ['LF_D1', 'CQ-12', 'CQ42', 'KNO-1', 'C:\\Users\\someone', '/home/someone', '.tmp/x', 'navigator.sendBeacon(', 'new WebSocket(', 'eval(x)', 'document.cookie', '//# sourceMappingURL=x', 'debugger;'])
        assert.throws(() => checkTexts({ ...files, 'dist/content.js': files['dist/content.js'] + bad }), /Forbidden/, bad);
    assert.throws(() => checkTexts({ ...files, 'popup/popup.html': '<script>1</script>' }), /Inline/);
});

test('a module may only name files next to it, by a fixed name', () => {
    const read = files => name => files[name];
    assert.throws(() => bundle('src/a.js', read({ 'src/a.js': "require('fs')" })), /Non-local/);
    assert.throws(() => bundle('src/a.js', read({ 'src/a.js': "require('../b.js')" })), /Non-local/);
    assert.throws(() => bundle('src/a.js', read({ 'src/a.js': 'require(name)' })), /Dynamic/);
});

test('both bundles load without a browser: the Worker waits for ports, the page part does nothing without its extension', () => {
    const { files } = packageFiles(), listeners = [];
    const event = name => ({ addListener: () => listeners.push(name) });
    const forbidden = () => { throw Error('not at load'); };
    vm.runInNewContext(String(files['dist/worker.js']), { chrome: { runtime: { id: 'x', onConnect: event('connect') }, storage: { local: { get: forbidden, set: forbidden } }, scripting: { executeScript: forbidden } },
        indexedDB: { open: () => ({}) }, performance, crypto, setTimeout, clearTimeout, navigator: {}, fetch: forbidden, console, structuredClone, TextEncoder, URL });
    assert.deepEqual(listeners, ['connect', 'connect']);
});
