import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildDiagnostic } from '../tools/build-startup-diagnostic.mjs';
import { bundle } from '../tools/build-production.mjs';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const {exactManifest}=require('../src/production-manifest.js');
test('real bundles separate DEV recorder from normal production; exact unchanged permission/resource envelope',()=>{
    const release=bundle('src/production-entry.js');
    assert.ok(!Object.keys(release.sources).some(x=>x.includes('dev-startup-diagnostic')));
    assert.ok(!release.code.includes('LF_DEV_STARTUP_V1:'));
    const worker=bundle('src/worker-entry.js');assert.ok(!worker.code.includes('LF_DEV_STARTUP_V1:'));
    const output=path.resolve('build','dev-startup-diagnostic-test-'+process.pid);
    const result=buildDiagnostic(output);
    assert.equal(exactManifest(JSON.parse(fs.readFileSync(path.join(output,'manifest.json')))),true);
    assert.ok(result.provenance.content['src/dev-startup-diagnostic.js']);
    assert.equal(fs.readFileSync(path.join(output,'dist/worker.js'),'utf8'),worker.code);
    const code=fs.readFileSync(path.join(output,'dist/content.js'),'utf8');
    assert.ok(code.includes('LF_DEV_STARTUP_V1:'));assert.ok(code.includes('createRecorder(globalThis.console)'));
    assert.ok(!/runtime\.onMessage\.addListener|externally_connectable/.test(
        fs.readFileSync('src/dev-startup-diagnostic.js','utf8')));
});
