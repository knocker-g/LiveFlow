import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle, productionManifest } from './build-production.mjs';
import { createReader, hash } from './dev-b2-source.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
export function compile() {
    const receipt = JSON.parse(fs.readFileSync(path.join(root, '.playwright-mcp/g14-ap-20261108-evidence.json')));
    if (receipt.build.inventorySHA256 !== '967fbef4e32d049024bba70cf6829054a63ada3ab2006c52853b44c5a58ee686' ||
        receipt.inputClosure.inputs.length !== 46 || receipt.build.files.length !== 18 || receipt.compiled.mappings.length !== 33)
        throw Error('B2_RECEIPT_BASELINE_MISMATCH');
    for (const input of receipt.inputClosure.inputs)
        if (hash(fs.readFileSync(path.join(root, input.file))) !== input.sha256) throw Error('B2_PRODUCT_INPUT_DRIFT');
    const selected = createReader();
    const content = bundle('src/production-entry.js', selected.read);
    const worker = bundle('src/worker-entry.js', selected.read);
    const normal = { content: bundle('src/production-entry.js'), worker: bundle('src/worker-entry.js') };
    for (const graph of Object.values(normal)) if (Object.keys(graph.sources).some(f => /dev-b2/.test(f))) throw Error('B2_PRODUCT_LEAK');
    const manifest = productionManifest(JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'))));
    manifest.name = 'LiveFlow B2 ISOLATED DEV — OBSERVER_AFFECTED';
    manifest.action = { ...manifest.action, default_popup: 'dev-popup/popup.html' };
    const files = { 'manifest.json': Buffer.from(JSON.stringify(manifest, null, 4) + '\n'),
        'dist/content.js': Buffer.from(content.code), 'dist/worker.js': Buffer.from(worker.code) };
    for (const folder of ['icons', '_locales']) for (const name of fs.readdirSync(path.join(root, folder), { recursive: true })) {
        const full = path.join(root, folder, name);
        if (fs.statSync(full).isFile()) files[folder + '/' + name.replaceAll('\\', '/')] = fs.readFileSync(full);
    }
    for (const name of ['popup.html', 'popup.js']) files['dev-popup/' + name] = fs.readFileSync(path.join(root, 'dev/g14-b2', name));
    const inputs = [...receipt.inputClosure.inputs.map(i => ({ file: i.file, sha256: i.sha256, state: i.git })),
        ...['src/dev-b2-witness.js', 'src/dev-b2-worker.js', 'tools/dev-b2-source.mjs', 'tools/build-b2-diagnostic.mjs',
            'dev/g14-b2/popup.html', 'dev/g14-b2/popup.js'].map(file => ({ file, sha256: hash(fs.readFileSync(path.join(root, file))), state: 'LOCAL_DEV_UNTRACKED' })),
        { file: '.playwright-mcp/g14-ap-20261108-evidence.json', sha256: hash(fs.readFileSync(path.join(root, '.playwright-mcp/g14-ap-20261108-evidence.json'))), state: 'LOCAL_EVIDENCE_DEPENDENCY' }];
    const provenance = { mode: 'DEV_ONLY_OBSERVER_AFFECTED', sourceCheckpoint: 'be5567c05e88b84a61800bc32cd2d16acf226765',
        productInventory: receipt.build.inventorySHA256, cleanClone: 'NOT_CLAIMED', inputs,
        content: content.sources, worker: worker.sources,
        transformations: Object.keys(selected.virtual).map(file => ({ file, original: hash(selected.originals[file]), virtual: hash(selected.virtual[file]) })),
        files: Object.fromEntries(Object.entries(files).map(([f, bytes]) => [f, hash(bytes)])) };
    files['provenance.json'] = Buffer.from(JSON.stringify(provenance, null, 2));
    return { files, provenance, content, worker, normal, selected };
}
export function build(output) {
    const directory = path.resolve(output);
    if (!directory.startsWith(path.join(root, 'build') + path.sep) || fs.existsSync(directory)) throw Error('B2_OUTPUT_EXISTS_OR_INVALID');
    const result = compile();
    fs.mkdirSync(directory); // exclusive parent qualification; never overwrite an artifact
    for (const [name, bytes] of Object.entries(result.files)) {
        const destination = path.join(directory, name);
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.writeFileSync(destination, bytes, { flag: 'wx' });
    }
    return { directory, files: Object.keys(result.files).length };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    if (process.argv.length !== 3) throw Error('B2_ONE_FRESH_OUTPUT_REQUIRED');
    console.log(JSON.stringify(build(process.argv[2])));
}
