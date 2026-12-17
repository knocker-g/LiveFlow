'use strict';

// Run with Node 24 and the pinned external baseline directory.
// A shape match is only one input to a local completion check.
const assert = require('node:assert/strict');
const {isolatedReload} = require('./shape.cjs');
const {compose} = require('../cq-13a/compose.cjs');
const {moduleLocation} = require('../test/compose.cjs');
const content = compose(process.argv[2], 'content');
const {start,end} = moduleLocation(content, 'chat-read-core');
const loaded = {exports:{}};
new Function('module','exports','require',content.slice(start,end))(loaded,loaded.exports,require);
const consumed = new Set(['earlier','current']);
const entry = data => ({reloadContinuationData:data});
const fresh = entry({continuation:'synthetic-next'});

function check(entries, shape, valid) {
    const payload = {continuationContents:{liveChatContinuation:{actions:[],continuations:entries}}};
    const original = JSON.stringify(payload);
    assert.equal(isolatedReload(payload,consumed),shape);
    assert.equal(loaded.exports.validateLiveChatReadResponse(payload).ok,valid);
    assert.equal(JSON.stringify(payload),original);
}

check([fresh],true,false);
check([fresh,fresh],false,false);
check([fresh,entry({continuation:'another'})],false,false);
for (const continuation of ['earlier','current',0,'',' ']) {
    check([entry({continuation})],false,false);
}
for (const timeoutMs of [null,'1000',-1]) {
    check([entry({continuation:'new',timeoutMs})],false,false);
}
check([entry({continuation:'new',timeoutMs:1000})],false,true);
assert.deepEqual([...consumed],['earlier','current']);
console.log('12 synthetic shape and baseline validation controls passed');
