'use strict';
// Test process only. Resolve the recorded Owner at its original module path.
// All other modules and the corrected test file are identical to the GREEN run.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Module = require('node:module');
const filename = path.resolve('src/acquisition-owner.js');
const snapshot = fs.readFileSync(path.resolve('dev/g15-v1-n1-isolated-fix/acquisition-owner.before.txt'));
if (crypto.createHash('sha256').update(snapshot).digest('hex') !==
    '5899e502696fd1a365921bbaea10759fb1928620cb97f7284185a378028a59d4') throw Error('PRE_N1_SNAPSHOT_MISMATCH');
const before = new Module(filename, module);
before.filename = filename;
before.paths = Module._nodeModulePaths(path.dirname(filename));
before._compile(snapshot.toString('utf8'), filename);
const ordinaryLoad = Module._load;
Module._load = function(request, parent, isMain) {
    if (Module._resolveFilename(request, parent, isMain) === filename) return before.exports;
    return Reflect.apply(ordinaryLoad, this, [request, parent, isMain]);
};
