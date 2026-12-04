'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const emitter = require('./d9r-plus-artifact.cjs');
const overlay = require('./d10-r3-h2b-overlay.cjs');
const fixture = require('./d10-r3-h2b-fixture.cjs');

function artifactRecord(root, profile, evidence, digest) {
    const markdown = fs.readFileSync(path.join(__dirname,evidence),'utf8');
    const files = Object.fromEntries([...markdown.matchAll(/^\| `([^`]+)` \| `([0-9a-f]{64})` \|$/gm)]
        .map(([,name,sha])=>[name,sha]));
    assert.equal(Object.keys(files).length,13);
    return {out:profile.out,files,digest,manifest:JSON.parse(fs.readFileSync(path.join(root,profile.out,'manifest.json')))};
}

async function qualify({compose,reader,options,h2,root,artifactRoot,endpoints,adapter,hash,
    verifyArtifact,verifyPreserved,preserved,emitH2B,verifyH2B}) {
    for (const [side,bundle] of Object.entries(h2)) {
        assert.equal(hash(bundle.code),emitter.h2Profile[side].sha256);
        assert.equal(Object.keys(bundle.sources).length,emitter.h2Profile[side].modules);
    }
    const previousR2 = artifactRecord(artifactRoot,emitter.d10r2Profile,'d10-r2-integrated-build-evidence.md',emitter.h2Profile.priorAggregate);
    const previousH2 = artifactRecord(artifactRoot,emitter.h2Profile,'d10-r2-h2-diagnostics-evidence.md',
        '25ca9830b3ebf1c074cf08ded79aaa88b5ac5ac9104c02a3447e3ff1daeeb8e5');
    function verifyPrior() {
        verifyPreserved();
        for (const former of [previousR2,previousH2]) assert.equal(verifyArtifact(former,former.digest),13);
    }
    verifyPrior();
    const changed = {...options,d10h2b:true}, compiled = compose(changed);
    const r3a = compose({...options,d10h2:false,d10r3:true});
    const r3aPins = {content:'610003bc933851c65a31e3fc7f17cdb90d6e22a5b3a00e364f52170c065f3d48',
        worker:'fd51a8684b3d3bfb8e2e013ec233975afb1890dc2e76cd070c7c01386c0faa1c'};
    for (const [side,sha] of Object.entries(r3aPins)) assert.equal(hash(r3a[side].code),sha);
    assert.equal(compiled.worker.code,h2.worker.code);
    assert.deepEqual(compiled.worker.sources,h2.worker.sources);
    const links = code=>JSON.parse(code.split('};const links=')[1].split(';const cache=')[0]);
    assert.deepEqual(links(compiled.content.code),links(h2.content.code));
    assert.deepEqual(Object.keys(compiled.content.sources),Object.keys(h2.content.sources));
    const oldSource=reader.createReader(options), newSource=reader.createReader(changed), patches=new Map();
    overlay.applyContent((name,changes)=>patches.set('src/'+name+'.js',changes));
    const sourceDiff=Object.keys(compiled.content.sources).filter(name=>compiled.content.sources[name]!==h2.content.sources[name]).sort();
    assert.deepEqual(sourceDiff,[...patches.keys()].sort());
    for (const [name,changes] of patches) {
        let reversed = newSource.read(name);
        for (const [before,after] of changes.slice().reverse()) {
            assert.equal(reversed.split(after).length,2,name+': '+before);
            reversed = reversed.replace(after,()=>before);
        }
        assert.equal(reversed,oldSource.read(name).replaceAll('\r\n','\n'),name);
    }
    const pins=Object.fromEntries(Object.entries(compiled).map(([side,bundle])=>
        [side,{modules:Object.keys(bundle.sources).length,sha256:hash(bundle.code)}]));
    const allPreserved={...preserved,d10r2:13,h2:13};
    assert.equal(Object.keys(allPreserved).length,19);
    assert.equal(Object.values(allPreserved).reduce((sum,count)=>sum+count,0),247);
    const artifact=emitH2B||verifyH2B?emitter.emit({root,artifactRoot,targets:compiled,bundles:pins,
        manifest:previousH2.manifest,previousFiles:previousH2.files,preserved:allPreserved,d10h2b:true,verifyExisting:verifyH2B}):null;
    const disk=artifact?.built??{contentCode:compiled.content.code,workerCode:compiled.worker.code,manifest:previousH2.manifest};
    const actual=[...new Set([disk.contentCode,disk.workerCode].flatMap(code=>
        [...code.matchAll(/\/youtubei\/v1\/[a-z_/]+\?prettyPrint=false/g)].map(match=>match[0])))].sort();
    assert.deepEqual(actual,endpoints);
    assert.equal(disk.contentCode.match(/D_REMOTE_IMAGES_DISABLED/g)?.length,3);
    assert.match(disk.contentCode,/devDenyImages:\s*privateBridge\?\.devIsSuccessor === true/);
    assert.doesNotMatch(disk.contentCode,/r3Observe|r3ForceMissing|captureFixtureOwner/);
    const reference={contentCode:h2.content.code,workerCode:h2.worker.code,manifest:previousH2.manifest};
    const observation=await fixture.verify(reference,disk,adapter,endpoints);
    verifyPrior();
    artifact?.readback();
    console.log(JSON.stringify({pins,sourceDiff,r3aPins,preserved:allPreserved,artifact:artifact?.evidence,observation}));
}

module.exports = {qualify};
