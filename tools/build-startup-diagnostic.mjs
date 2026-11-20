import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { build, bundle } from './build-production.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
export function buildDiagnostic(output) {
    // build() enforces fresh build/ destination; release source/manifest untouched.
    const result = build(output);
    const content = bundle('src/production-entry.js', name => name === 'src/production-entry.js'
        ? "'use strict';\nrequire('./production-content.js').startProduction(globalThis, require('./dev-startup-diagnostic.js').createRecorder(globalThis.console));\n"
        : fs.readFileSync(path.join(root, name), 'utf8'));
    const manifestPath = path.join(result.directory, 'manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.name = manifest.name + ' DEV Startup Diagnostic';
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 4) + '\n');
    fs.writeFileSync(path.join(result.directory, 'dist/content.js'), content.code);
    result.provenance.content = content.sources;
    for (const name of ['manifest.json','dist/content.js'])
        result.provenance.files[name] = hash(fs.readFileSync(path.join(result.directory, name)));
    result.provenance.diagnostic = { version: 1, slots: 16, enabledAtBuildOnly: true };
    fs.writeFileSync(path.join(result.directory, 'provenance.json'), JSON.stringify(result.provenance, null, 2));
    return result;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    if (process.argv.length !== 3) throw Error('Provide fresh build/ output');
    const result = buildDiagnostic(process.argv[2]);
    console.log(JSON.stringify({ directory: result.directory, assets: Object.keys(result.provenance.files).length,
        manifest: result.provenance.files['manifest.json'], content: result.provenance.files['dist/content.js'],
        worker: result.provenance.files['dist/worker.js'] }));
}
