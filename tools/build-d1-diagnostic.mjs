import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile as compileB2 } from './build-b2-diagnostic.mjs';
import { bundle } from './build-production.mjs';
import { hash } from './dev-b2-source.mjs';
import { createReader } from './dev-d1-source.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
export function compile() {
    const b2ReceiptFile = '.playwright-mcp/g14-b2-20261109-evidence.json';
    const acceptedB2 = JSON.parse(fs.readFileSync(path.join(root, b2ReceiptFile)));
    for (const input of acceptedB2.changedFiles)
        if (hash(fs.readFileSync(path.join(root, input.file))) !== input.after) throw Error('D1_B2_INPUT_DRIFT');
    for (const output of acceptedB2.build.files)
        if (hash(fs.readFileSync(path.join(acceptedB2.build.path, output.path))) !== output.sha256) throw Error('D1_B2_OUTPUT_DRIFT');
    const baseline = compileB2(); // in-memory only; never writes a B2/Product build
    const selected = createReader();
    const worker = bundle('src/worker-entry.js', selected.read);
    const files = { ...baseline.files };
    const manifest = JSON.parse(files['manifest.json']);
    manifest.name = 'LiveFlow D1 ISOLATED DEV — OBSERVER_AFFECTED';
    files['manifest.json'] = Buffer.from(JSON.stringify(manifest, null, 4) + '\n');
    files['dist/worker.js'] = Buffer.from(worker.code);
    files['dev-console/readout.js'] = fs.readFileSync(path.join(root, 'dev/g14-d1/console.js'));
    delete files['provenance.json'];
    const added = ['src/dev-d1-journal.js', 'src/dev-d1-worker.js', 'tools/dev-d1-source.mjs',
        'tools/build-d1-diagnostic.mjs', 'dev/g14-d1/console.js'];
    const provenance = { ...baseline.provenance, mode: 'D1_DEV_ONLY_OBSERVER_AFFECTED',
        inputs: [...baseline.provenance.inputs, ...added.map(file => ({ file,
            sha256: hash(fs.readFileSync(path.join(root, file))), state: 'LOCAL_DEV_UNTRACKED' })),
            { file: b2ReceiptFile, sha256: hash(fs.readFileSync(path.join(root, b2ReceiptFile))), state: 'LOCAL_EVIDENCE_DEPENDENCY' }],
        worker: worker.sources,
        transformations: Object.keys(selected.virtual).map(file => ({ file,
            original: hash(fs.readFileSync(path.join(root, file))), virtual: hash(selected.virtual[file]) })),
        originalB2Inventory: 'f3303220d98b55d93973891203edc204bdbf7732013ca65914444f7d444bdf9e',
        files: Object.fromEntries(Object.entries(files).map(([file, bytes]) => [file, hash(bytes)])) };
    files['provenance.json'] = Buffer.from(JSON.stringify(provenance, null, 2));
    return { files, provenance, worker, baseline, selected };
}
export function build(output) {
    const directory = path.resolve(output);
    if (!directory.startsWith(path.join(root, 'build') + path.sep) || fs.existsSync(directory)) throw Error('D1_FRESH_OUTPUT_REQUIRED');
    const compiled = compile();
    fs.mkdirSync(directory);
    for (const [name, bytes] of Object.entries(compiled.files)) {
        const target = path.join(directory, name);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, bytes, { flag: 'wx' });
    }
    return { directory, files: Object.keys(compiled.files).length };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    if (process.argv.length !== 3) throw Error('D1_ONE_OUTPUT_REQUIRED');
    console.log(JSON.stringify(build(process.argv[2])));
}
