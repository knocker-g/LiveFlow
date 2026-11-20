import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const hosts = Object.freeze(['https://www.youtube.com/*','https://youtube.com/*']);
export function productionManifest(source) {
    if (![['storage'],['storage','scripting']].some(value => JSON.stringify(value) === JSON.stringify(source.permissions)) ||
        source.oauth2 || source.externally_connectable || source.web_accessible_resources?.length) throw Error('Unapproved manifest input');
    return { ...source, permissions: ['storage','scripting'], host_permissions: [...hosts],
        background: { service_worker: 'dist/worker.js' },
        content_scripts: [{ matches: [...hosts], js: ['dist/content.js'], world: 'ISOLATED', run_at: 'document_idle' }] };
}
export function bundle(entry, read = name => fs.readFileSync(path.join(root,name),'utf8')) {
    const modules = new Map();
    function visit(name) {
        if (modules.has(name)) return;
        if (!/^src\/[\w-]+\.js$/.test(name)) throw Error('Unsupported production module');
        const source = read(name), refs = {};
        modules.set(name,{ source,refs });
        for (const match of source.matchAll(/\brequire\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g)) {
            if (!/^\.\/[\w-]+\.js$/.test(match[1])) throw Error('Non-local production dependency');
            const next = path.posix.join(path.posix.dirname(name),match[1]); refs[match[1]] = next; visit(next);
        }
        const remaining = source.replace(/\brequire\s*\(\s*['"][^'"\n]+['"]\s*\)/g,'');
        if (/\brequire\s*\(/.test(remaining)) throw Error('Dynamic production dependency');
        new vm.Script(source,{ filename: name });
    }
    visit(entry);
    const ids = [...modules.keys()].sort();
    const code = '(function(){"use strict";\nconst factories={\n'+ids.map(name =>
        JSON.stringify(name)+':function(module,exports,require){\n'+modules.get(name).source+'\n}').join(',\n')+
        '\n};const links='+JSON.stringify(Object.fromEntries(ids.map(name=>[name,modules.get(name).refs])))+
        ';const cache=Object.create(null);function load(name){if(cache[name])return cache[name].exports;'+
        'if(!Object.prototype.hasOwnProperty.call(factories,name))throw new Error("MODULE_UNAVAILABLE");'+
        'const module={exports:{}};cache[name]=module;factories[name](module,module.exports,request=>{'+
        'const next=links[name][request];if(!next)throw new Error("MODULE_UNAVAILABLE");return load(next);});return module.exports;}\n'+
        'load('+JSON.stringify(entry)+');\n})();\n';
    new vm.Script(code);
    return { code, sources: Object.fromEntries(ids.map(name=>[name,hash(modules.get(name).source)])) };
}
export function build(output) {
    const directory = path.resolve(output);
    if (!directory.startsWith(path.join(root,'build')+path.sep) || fs.existsSync(directory)) throw Error('Use a fresh build/ directory');
    const manifest = productionManifest(JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8')));
    const content = bundle('src/production-entry.js'), worker = bundle('src/worker-entry.js');
    if (Object.keys(worker.sources).some(name=>/acquisition-owner|chat-read-core|replay-control|occurrence-provenance|scheduler-runtime/.test(name)))
        throw Error('Worker acquisition dependency');
    const files = { 'manifest.json': Buffer.from(JSON.stringify(manifest,null,4)+'\n'),
        'dist/content.js': Buffer.from(content.code), 'dist/worker.js': Buffer.from(worker.code) };
    for (const folder of ['popup','icons','_locales']) for (const name of fs.readdirSync(path.join(root,folder),{recursive:true})) {
        const full = path.join(root,folder,name);
        if (fs.statSync(full).isFile()) files[folder+'/'+name.replaceAll('\\','/')] = fs.readFileSync(full);
    }
    files['src/settings-core.js'] = fs.readFileSync(path.join(root,'src/settings-core.js'));
    const provenance = { content: content.sources, worker: worker.sources,
        files: Object.fromEntries(Object.entries(files).map(([name,bytes])=>[name,hash(bytes)])) };
    for (const [name,bytes] of Object.entries(files)) { const dest=path.join(directory,name); fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,bytes); }
    fs.writeFileSync(path.join(directory,'provenance.json'),JSON.stringify(provenance,null,2));
    return { directory, provenance };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    if (process.argv.length !== 3) throw Error('Provide one fresh build/ output directory');
    const result = build(process.argv[2]); console.log(JSON.stringify({ directory: result.directory, files: Object.keys(result.provenance.files).length }));
}
