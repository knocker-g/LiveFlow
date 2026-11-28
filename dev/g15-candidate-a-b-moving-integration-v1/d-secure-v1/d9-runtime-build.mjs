import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const qualifier = new URL('./d9-final-qualify.mjs', import.meta.url);
const root = fileURLToPath(new URL('../../../', import.meta.url));
const approved = JSON.parse(fs.readFileSync(new URL('./d9-final-evidence.json', import.meta.url), 'utf8'));
assert.equal(approved.baseline, 'c88d28d219dc5eac16ecd70ce53d98a27357bdd0');
const out = 'build/d-secure-v1-live-d9-final-20261128';
assert.equal(approved.qualification.out, out);
const destination = path.join(root, out);
const parent = path.dirname(destination);
assert.equal(fs.realpathSync(parent), path.join(fs.realpathSync(root), 'build'));
assert.ok(!fs.existsSync(destination), 'D9 output already exists');

// Export only the existing qualifier's already-computed bytes. The on-disk
// qualifier and its hashed runtime inputs stay exactly as reviewed.
const hook = registerHooks({load(url, context, next) {
    const loaded = next(url, context);
    if (url !== qualifier.href) return loaded;
    return {...loaded, source: Buffer.from(loaded.source).toString('utf8') +
        '\nexport { evidence, files, content, worker };\n'};
}});
let prepared;
try { prepared = await import(qualifier.href); }
finally { hook.deregister(); }

const {files, evidence, content, worker} = prepared;
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
assert.deepEqual({
    ...evidence, artifactWritten:false,
    contentModules:Object.keys(content.sources).length, workerModules:Object.keys(worker.sources).length
}, approved.qualification);
assert.equal(Object.keys(evidence.inputs).length, 177);
assert.equal(Object.keys(content.sources).length, 42);
assert.equal(Object.keys(worker.sources).length, 8);
for (const [name, bytes] of Object.entries(files)) {
    assert.doesNotMatch(name, /(^\/|\\|(?:^|\/)\.\.(?:\/|$))/);
    assert.equal(sha(bytes), evidence.files[name]);
}
assert.deepEqual(Object.keys(files).sort(), Object.keys(evidence.files));

fs.mkdirSync(destination);
for (const [name, bytes] of Object.entries(files)) {
    const dest = path.join(destination, name);
    fs.mkdirSync(path.dirname(dest), {recursive:true});
    fs.writeFileSync(dest, bytes, {flag:'wx'});
}
const actual = Object.fromEntries(Object.keys(evidence.files).map(name =>
    [name,sha(fs.readFileSync(path.join(destination,name)))]));
assert.deepEqual(actual, evidence.files);
assert.equal(sha(JSON.stringify(actual)), evidence.artifactSha256);
console.log(JSON.stringify({out, artifactWritten:true, artifactSha256:evidence.artifactSha256,
    inputCount:177, contentModules:42, workerModules:8, files:Object.keys(actual).length}));
