'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {moduleLocation} = require('../test/compose.cjs');
const {modules,bundles} = require('./pins.json');
const sha = bytes => require('node:crypto').createHash('sha256').update(bytes).digest('hex');

function compose(directory, side) {
    let bundle = fs.readFileSync(path.resolve(directory,'dist',side+'.js'),'utf8');
    assert.equal(sha(bundle), bundles[side].before);
    for (const [file, pin] of Object.entries(modules)) {
        if (!file.startsWith(side+'/')) continue;
        const {start,end} = moduleLocation(bundle,path.basename(file,'.js'));
        assert.equal(sha(bundle.slice(start,end)),pin.before,file);
        const source = fs.readFileSync(path.join(__dirname,file),'utf8');
        assert.equal(sha(source),pin.after,file);
        bundle = bundle.slice(0,start)+source+bundle.slice(end);
    }
    assert.equal(sha(bundle),bundles[side].after);
    new (require('node:vm').Script)(bundle);
    return bundle;
}

if (require.main === module) {
    for (const side of ['content','worker']) console.log(side,sha(compose(process.argv[2],side)));
}
module.exports = {compose};
