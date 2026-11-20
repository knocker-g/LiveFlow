import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { bundle } from './build-production.mjs';
import { buildDiagnostic } from './build-startup-diagnostic.mjs';
import { createMainDebuggerReader } from './dev-main-debugger-source.mjs';
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

export function buildWorkerDiagnostic(output) {
    // Qualify and parse the DEV Worker graph before any output writer is called.
    const mainDebugger = createMainDebuggerReader();
    const worker = bundle('src/dev-worker-entry.js', mainDebugger.read);
    // Existing builder enforces a new build/ directory and reuses Content unchanged.
    const result = buildDiagnostic(output);
    const manifestPath = path.join(result.directory, 'manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.name += ' Worker B+C';
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 4) + '\n');
    fs.writeFileSync(path.join(result.directory, 'dist/worker.js'), worker.code);
    result.provenance.worker = worker.sources;
    result.provenance.mainDebugger = mainDebugger.provenance;
    for (const name of ['manifest.json', 'dist/worker.js'])
        result.provenance.files[name] = hash(fs.readFileSync(path.join(result.directory, name)));
    result.provenance.workerDiagnostic = { version: 1, slots: 8, enabledAtBuildOnly: true,
        prefix: 'LF_DEV_WORKER_STARTUP_V1', postRouteExport: false };
    fs.writeFileSync(path.join(result.directory, 'provenance.json'), JSON.stringify(result.provenance, null, 2));
    return result;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    if (process.argv.length !== 3) throw Error('Provide fresh build/ output');
    const result = buildWorkerDiagnostic(process.argv[2]);
    console.log(JSON.stringify({ directory: result.directory, assets: Object.keys(result.provenance.files).length,
        manifest: result.provenance.files['manifest.json'], content: result.provenance.files['dist/content.js'],
        worker: result.provenance.files['dist/worker.js'] }));
}
