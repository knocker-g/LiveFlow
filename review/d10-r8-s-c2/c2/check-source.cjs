'use strict';
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const source=require('./c2-source.cjs');
const manifest=JSON.parse(readFileSync(path.join(__dirname,'c2-composition.json'),'utf8').replace(/^\uFEFF/,''));
const sha=text=>createHash('sha256').update(text).digest('hex');
for(const [scope,entry] of Object.entries(manifest)){
    const base=source.base(scope),effective=source.compose(scope);
    assert.equal(sha(base),entry.stoppedR8S);
    assert.equal(sha(effective),entry.candidate);
    for(const item of entry.moduleDiff){
        assert.equal(sha(source.moduleSource(base,item.name)),item.before);
        assert.equal(sha(source.moduleSource(effective,item.name)),item.after);
    }
    console.log(scope+' '+entry.candidate);
}
