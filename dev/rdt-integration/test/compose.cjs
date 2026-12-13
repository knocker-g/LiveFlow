'use strict';

const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const lock = require('../composition.lock.json');
const repository = path.resolve(__dirname, '../../..');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

// The pinned loader emits each module with these exact delimiters.
function moduleLocation(bundle, name) {
    const anchor = '"src/' + name + '.js":function(module,exports,require){';
    const offset = bundle.indexOf(anchor);
    assert.ok(offset >= 0, 'Missing module: ' + name);
    assert.equal(bundle.indexOf(anchor, offset + anchor.length), -1, name);
    const start = offset + anchor.length;
    const end = bundle.indexOf('\n},\n"src/', start);
    assert.ok(end > start, name);
    return {start, end};
}

function verifyInput(directory) {
    const root = path.resolve(directory);
    const names = fs.readdirSync(root, {recursive: true, withFileTypes: true})
        .filter(entry => !entry.isDirectory())
        .map(entry => {
            assert.ok(entry.isFile(), 'Pinned input must contain regular files');
            return path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join('/');
        }).sort();
    assert.equal(names.length, lock.inputFiles);
    const hashes = Object.fromEntries(names.map(name => [name, sha256(fs.readFileSync(path.join(root, name)))]));
    assert.equal(sha256(JSON.stringify(hashes)), lock.inputAggregateSha256, 'D21 artifact aggregate mismatch');
    return root;
}

function compose(directory) {
    const root = verifyInput(directory);
    const bundles = {};
    const provenance = {};
    for (const side of ['content', 'worker']) {
        const source = fs.readFileSync(path.join(root, 'dist', side + '.js'));
        assert.equal(sha256(source), lock.profiles.d21[side], 'D21 ' + side);
        let output = source.toString('utf8');
        provenance[side] = {};
        for (const [stage, profile] of lock.applicationOrder) {
            for (const entry of lock.modules.filter(row => row.stage === stage && row.side === side)) {
                const patch = fs.readFileSync(path.join(repository, entry.path));
                assert.equal(patch.length, entry.bytes, entry.path);
                assert.equal(sha256(patch), entry.sha256, entry.path);
                const {start, end} = moduleLocation(output, entry.module);
                if (entry.beforeSha256) assert.equal(sha256(output.slice(start, end)), entry.beforeSha256, entry.path);
                output = output.slice(0, start) + patch.toString('utf8') + output.slice(end);
            }
            provenance[side][stage] = sha256(output);
            assert.equal(provenance[side][stage], lock.profiles[profile][side], side + ' ' + stage);
        }
        bundles[side] = output;
    }
    return {bundles, provenance};
}

if (require.main === module) {
    if (process.argv.length !== 3) throw Error('Usage: node compose.cjs <fixed-D21-directory>');
    console.log(JSON.stringify(compose(process.argv[2]).provenance, null, 2));
}
module.exports = {compose, moduleLocation};