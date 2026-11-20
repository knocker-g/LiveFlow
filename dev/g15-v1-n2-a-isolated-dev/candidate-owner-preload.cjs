'use strict';
const path = require('node:path'), Module = require('node:module');
const { candidateOwner } = require('./harness.cjs');
const filename = path.resolve('src/acquisition-owner.js'), ordinary = Module._load;
Module._load = function(request, parent, isMain) {
    if (Module._resolveFilename(request, parent, isMain) === filename) return candidateOwner;
    return Reflect.apply(ordinary, this, [request, parent, isMain]);
};
