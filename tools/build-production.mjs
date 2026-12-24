// Builds the extension from the files of this repository only.
// node tools/build-production.mjs <new directory> [inventory.json]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const text = name => fs.readFileSync(path.join(root, name), 'utf8').replace(/^\uFEFF/, '').replaceAll('\r\n', '\n');

export const PERMISSIONS = Object.freeze(['storage', 'scripting']);
export const MINIMUM_CHROME = '123';
export const HOSTS = Object.freeze(['https://www.youtube.com/*', 'https://youtube.com/*']);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Every key is known. A new permission, host, entry or key stops the build.
export function checkManifest(manifest) {
    const keys = ['manifest_version', 'name', 'version', 'description', 'default_locale', 'permissions', 'icons', 'action',
        'content_scripts', 'host_permissions', 'background', 'minimum_chrome_version'];
    if (!same(Object.keys(manifest).sort(), [...keys].sort())) throw Error('Unapproved manifest key');
    if (manifest.manifest_version !== 3 || !same(manifest.permissions, PERMISSIONS) || !same(manifest.host_permissions, HOSTS) ||
        !same(manifest.background, { service_worker: 'dist/worker.js' }) ||
        !same(manifest.content_scripts, [{ matches: HOSTS, js: ['dist/content.js'], world: 'ISOLATED', run_at: 'document_idle' }]) ||
        !same(Object.keys(manifest.action).sort(), ['default_icon', 'default_popup'])) throw Error('Manifest privilege drift');
    if (!/^\d+\.\d+\.\d+$/.test(manifest.version) || manifest.name !== '__MSG_extensionName__' ||
        manifest.minimum_chrome_version !== MINIMUM_CHROME) throw Error('Invalid product identity');
}

export function bundle(entry, read = text) {
    const modules = new Map();
    function visit(name) {
        if (modules.has(name)) return;
        if (!/^src\/[\w-]+\.js$/.test(name)) throw Error('Unsupported production module');
        const source = read(name), refs = {};
        modules.set(name, { source, refs });
        for (const match of source.matchAll(/\brequire\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g)) {
            if (!/^\.\/[\w-]+\.js$/.test(match[1])) throw Error('Non-local production dependency');
            const next = path.posix.join(path.posix.dirname(name), match[1]);
            refs[match[1]] = next;
            visit(next);
        }
        const remaining = source.replace(/\brequire\s*\(\s*['"][^'"\n]+['"]\s*\)/g, '');
        if (/\brequire\s*\(/.test(remaining)) throw Error('Dynamic production dependency');
        new vm.Script(source, { filename: name });
    }
    visit(entry);
    const ids = [...modules.keys()].sort();
    const code = '(function(){"use strict";\nconst factories={\n' + ids.map(name =>
        JSON.stringify(name) + ':function(module,exports,require){\n' + modules.get(name).source + '\n}').join(',\n') +
        '\n};const links=' + JSON.stringify(Object.fromEntries(ids.map(name => [name, modules.get(name).refs]))) +
        ';const cache=Object.create(null);function load(name){if(cache[name])return cache[name].exports;' +
        'if(!Object.prototype.hasOwnProperty.call(factories,name))throw new Error("MODULE_UNAVAILABLE");' +
        'const module={exports:{}};cache[name]=module;factories[name](module,module.exports,request=>{' +
        'const next=links[name][request];if(!next)throw new Error("MODULE_UNAVAILABLE");return load(next);});return module.exports;}\n' +
        'load(' + JSON.stringify(entry) + ');\n})();\n';
    new vm.Script(code);
    return { code, sources: Object.fromEntries(ids.map(name => [name, hash(modules.get(name).source)])) };
}

// Words that must never reach a package: diagnostics and names of the development, documents of the project, paths of a computer,
// other ways to send something out, and code made from text.
const FORBIDDEN = Object.freeze([/LF_D1/, /\bCQ-?\d/, /KNO-\d/, /D-SECURE/, /隔離/, /CLAUDE|AGENTS\.md/, /\.tmp[\\/]/, /[A-Za-z]:[\\/]{1,2}Users/, /\/(?:home|Users)\/\w/,
    /sourceMappingURL/, /\blocalhost\b|127\.0\.0\.1/, /sendBeacon|XMLHttpRequest|WebSocket|EventSource|RTCPeerConnection/, /\beval\s*\(|new Function\b|importScripts/,
    /\bdebugger\b/, /document\.cookie|chrome\.(?:cookies|identity|debugger|webRequest|declarativeNetRequest)/, /SAPISID/, /linear\.app/]);
export function checkTexts(files) {
    for (const [name, bytes] of Object.entries(files)) {
        if (name.endsWith('.png')) continue;
        const content = String(bytes);
        for (const word of FORBIDDEN) if (word.test(content)) throw Error(`Forbidden text in ${name}: ${word}`);
    }
    for (const name of ['popup/popup.html']) if (/<script(?![^>]*\ssrc=)|\son\w+=|https?:/i.test(String(files[name] ?? ''))) throw Error(`Inline or remote code in ${name}`);
}

// The exact list of package files. A stray file in a source folder stops the build.
const ASSETS = Object.freeze(['_locales/en/messages.json', '_locales/ja/messages.json',
    'icons/icon128.png', 'icons/icon16.png', 'icons/icon32.png', 'icons/icon48.png',
    'popup/popup.css', 'popup/popup.html', 'popup/popup.js']);
const SOURCE_ONLY = Object.freeze(['icons/liveflow.svg', 'icons/preview.html', 'icons/preview.png', 'icons/rasterize.html']);

export function packageFiles() {
    const manifest = JSON.parse(text('manifest.json'));
    checkManifest(manifest);
    const content = bundle('src/production-entry.js'), worker = bundle('src/worker-entry.js');
    if (Object.keys(worker.sources).some(name => /acquisition-owner|chat-read-core|replay-control|occurrence-provenance|scheduler-/.test(name)))
        throw Error('Worker acquisition dependency');
    if (Object.keys(content.sources).some(name => /worker|read-ledger-store|image-budget|bootstrap-coordinator|bootstrap-extractor/.test(name)))
        throw Error('Content authority dependency');
    const files = { 'manifest.json': Buffer.from(JSON.stringify(manifest, null, 4) + '\n'),
        'dist/content.js': Buffer.from(content.code), 'dist/worker.js': Buffer.from(worker.code),
        // The popup page loads the same settings rules as the content script.
        'src/settings-core.js': Buffer.from(text('src/settings-core.js')) };
    for (const folder of ['popup', 'icons', '_locales']) for (const entry of fs.readdirSync(path.join(root, folder), { recursive: true })) {
        const full = path.join(root, folder, entry), name = folder + '/' + entry.replaceAll('\\', '/');
        if (!fs.statSync(full).isFile() || SOURCE_ONLY.includes(name)) continue;
        if (!ASSETS.includes(name)) throw Error(`Unlisted package file: ${name}`);
        files[name] = name.endsWith('.png') ? fs.readFileSync(full) : Buffer.from(text(name));
    }
    for (const name of ASSETS) if (!files[name]) throw Error(`Missing package file: ${name}`);
    checkTexts(files);
    return { files, content: content.sources, worker: worker.sources, version: manifest.version };
}

export function build(output, inventory) {
    const directory = path.resolve(output);
    if (fs.existsSync(directory)) throw Error('Use a new output directory');
    const { files, content, worker, version } = packageFiles();
    for (const [name, bytes] of Object.entries(files)) {
        const target = path.join(directory, name);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, bytes);
    }
    const names = Object.keys(files).sort(), hashes = Object.fromEntries(names.map(name => [name, hash(files[name])]));
    const result = { version, aggregate: hash(names.map(name => `${hashes[name]}  ${name}\n`).join('')), files: hashes, content, worker };
    if (inventory) fs.writeFileSync(inventory, JSON.stringify(result, null, 2) + '\n');
    return { directory, ...result };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    if (process.argv.length < 3 || process.argv.length > 4) throw Error('Provide one new output directory');
    const result = build(process.argv[2], process.argv[3]);
    console.log(JSON.stringify({ directory: result.directory, version: result.version, files: Object.keys(result.files).length, aggregate: result.aggregate }));
}
