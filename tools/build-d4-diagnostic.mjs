import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { compile as compileD1 } from './build-d1-diagnostic.mjs';
import { bundle } from './build-production.mjs';
import { createReader, CODES } from './dev-d4-source.mjs';
import { hash } from './dev-b2-source.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const d1Path = 'build/g14-b4-d1-route-receipt-dev-20261109';
export const NAME = 'LiveFlow D4 ISOLATED DEV — OBSERVER_AFFECTED';
export function compile() {
    let checks = 0;
    const check = (value, code) => { checks++; if (!value) throw Error(code); };
    const receiptName = '.playwright-mcp/g14-b4-d1-20261109-static-evidence.json';
    const receipt = JSON.parse(fs.readFileSync(path.join(root, receiptName)));
    check(receipt.inventorySHA256 === '5577832dbb6b14a05b81dabaef0ace5ae4ff2b91af6cf6a845cde4ace2446783', 'D4_D1_RECEIPT');
    const baseline = compileD1(); // In-memory only: no Product/B2/D1 output writes.
    for (const item of receipt.inventory) {
        const bytes = fs.readFileSync(path.join(root, d1Path, item.path));
        check(hash(bytes) === item.sha256 && bytes.length === item.size, 'D4_D1_ARTIFACT_DRIFT');
        check(baseline.files[item.path]?.equals(bytes), 'D4_D1_RECOMPILE_DRIFT');
    }
    check(Object.keys(baseline.files).length === receipt.inventory.length, 'D4_D1_FILE_SET');
    const selected = createReader();
    const worker = bundle('src/worker-entry.js', selected.read);
    const files = { ...baseline.files };
    const originalManifest = JSON.parse(files['manifest.json']);
    const manifest = { ...originalManifest, name: NAME };
    files['manifest.json'] = Buffer.from(JSON.stringify(manifest, null, 4) + '\n');
    files['dist/worker.js'] = Buffer.from(worker.code);
    const consoleBefore = files['dev-console/readout.js'].toString();
    const before = "m?.name !== '" + originalManifest.name + "'";
    const after = 'm?.name !== ' + JSON.stringify(NAME);
    check(consoleBefore.split(before).length === 2, 'D4_CONSOLE_NAME_ANCHOR');
    const consoleAfter = consoleBefore.replace(before, after);
    check(consoleAfter.replace(after, before) === consoleBefore, 'D4_CONSOLE_REVERSE');
    files['dev-console/readout.js'] = Buffer.from(consoleAfter);
    new vm.Script(consoleAfter);
    const changedModules = Object.keys(worker.sources).filter(file => worker.sources[file] !== baseline.worker.sources[file]);
    check(JSON.stringify(changedModules) === JSON.stringify(['src/dev-d1-journal.js', 'src/production-worker.js']), 'D4_MODULE_DELTA');
    check(JSON.stringify(Object.keys(worker.sources)) === JSON.stringify(Object.keys(baseline.worker.sources)), 'D4_WORKER_GRAPH');
    for (const [file, sha] of Object.entries(worker.sources)) check(hash(selected.read(file)) === sha, 'D4_MAPPING');
    check(worker.code.includes(selected.worker) && worker.code.includes(selected.journal), 'D4_COMPILED_SOURCES');
    check(worker.code.split('targetFromURL(sender.url, d4Slot)').length === 2, 'D4_SINGLE_PARSE');
    check(worker.code.split('api.runtime.onConnect.addListener(port => {').length === 2, 'D4_SINGLE_CONNECT');
    check(worker.code.includes(JSON.stringify(CODES)), 'D4_ENUM_ALLOWLIST');
    check(!/\bdebugger\s*;/.test(worker.code), 'D4_NO_DEBUGGER');
    check(JSON.stringify({ ...manifest, name: originalManifest.name }) === JSON.stringify(originalManifest), 'D4_MANIFEST_SURFACE');
    for (const [file, bytes] of Object.entries(files)) {
        if (!['manifest.json', 'dist/worker.js', 'dev-console/readout.js', 'provenance.json'].includes(file))
            check(bytes.equals(baseline.files[file]), 'D4_UNEXPECTED_FILE_DELTA');
    }
    for (const graph of Object.values(baseline.baseline.normal))
        check(!Object.keys(graph.sources).some(file => /dev-(?:b2|d1|d4)/.test(file)), 'D4_PRODUCT_EXCLUSION');
    // All manifest entrypoint references must resolve inside the unchanged package.
    const references = [manifest.background.service_worker, manifest.action.default_popup,
        ...manifest.content_scripts.flatMap(item => item.js), ...Object.values(manifest.icons)];
    for (const file of references) check(Object.hasOwn(files, file), 'D4_MANIFEST_REFERENCE');
    delete files['provenance.json'];
    const added = ['tools/dev-d4-source.mjs', 'tools/build-d4-diagnostic.mjs', 'test/dev-d4-parser.test.mjs', receiptName];
    const provenance = { ...baseline.provenance, mode: 'D4_DEV_ONLY_OBSERVER_AFFECTED',
        originalD1Inventory: receipt.inventorySHA256,
        inputs: [...baseline.provenance.inputs, ...added.map(file => ({ file,
            sha256: hash(fs.readFileSync(path.join(root, file))), state: 'LOCAL_DEV_QUALIFICATION_INPUT' }))],
        worker: worker.sources,
        transformations: Object.keys(selected.virtual).map(file => ({ file,
            original: hash(fs.readFileSync(path.join(root, file))), virtual: hash(selected.virtual[file]) })),
        consoleMetadata: { original: hash(consoleBefore), virtual: hash(consoleAfter), change: 'DEV_NAME_ONLY' },
        staticChecks: checks,
        files: Object.fromEntries(Object.entries(files).map(([file, bytes]) => [file, hash(bytes)])) };
    files['provenance.json'] = Buffer.from(JSON.stringify(provenance, null, 2));
    return { files, provenance, checks };
}
export function build(output) {
    const directory = path.resolve(output), buildRoot = path.join(root, 'build');
    if (path.dirname(directory) !== buildRoot || fs.existsSync(directory) || fs.lstatSync(buildRoot).isSymbolicLink())
        throw Error('D4_FRESH_OUTPUT_REQUIRED');
    const result = compile(); // All input/transform/static gates complete before mkdir.
    fs.mkdirSync(directory); // No recursive or existing-output fallback.
    for (const [name, bytes] of Object.entries(result.files)) {
        const destination = path.join(directory, name);
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.writeFileSync(destination, bytes, { flag: 'wx' });
    }
    const inventory = Object.keys(result.files).sort().map(file => {
        const bytes = fs.readFileSync(path.join(directory, file));
        if (!bytes.equals(result.files[file])) throw Error('D4_OUTPUT_READBACK');
        return { path: file, size: bytes.length, sha256: hash(bytes) };
    });
    return { directory, files: inventory.length, checks: result.checks, inventory,
        inventorySHA256: hash(JSON.stringify(inventory)) };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    if (process.argv.length !== 3) throw Error('D4_ONE_OUTPUT_REQUIRED');
    console.log(JSON.stringify(build(process.argv[2])));
}
