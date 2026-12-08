'use strict';
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const approved = {
    content: {modules: 42, sha256: 'e5b2825a20c51eeb9417cfb4308666cda869cc23081b13c6918430ac54988949'},
    worker: {modules: 8, sha256: 'e2cb69c0b700ffba204c4da2ed56136270f0e0c37e1d1fd082345622f75d3156'}
};
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const b1Profile = Object.freeze({
    out: 'build/d-secure-v1-live-d9r-b1-20261201',
    name: 'LiveFlow D-SECURE-V1 D9R (B1 Host verification)',
    baseline: 'e3589e1d614c40a2d8fc8f2c7f996bfd8cad5c11',
    content: Object.freeze({modules: 42, sha256: 'e757d0c0ec79a047fd92e482e3e7b95775293bb05e85d2f9a94f080933fa9ff7'}),
    worker: Object.freeze({modules: 8, sha256: '8c20ca3d452bf32103e13692b2fb56d0d0fd5eaf10d026dc45d224c1a52624e9'})
});
const b1rProfile = Object.freeze({
    out: 'build/d-secure-v1-live-d9r-b1r-20261201',
    name: 'LiveFlow D-SECURE-V1 D9R (B1-R Host verification)',
    baseline: '8d254d9c2f1b0363770f62225e027db819be0fcc',
    content: Object.freeze({modules: 42, sha256: '8b8f556f9e4105d9607b142a016e43ac20543690b653529f28cad313a648946a'}),
    worker: b1Profile.worker,
    priorAggregate: '54c7b9cc52b8c6bfda6ff44ef2512675482a0215e67f9c2b5407c904e3baa5cb'
});
const d10Profile = Object.freeze({
    out: 'build/d-secure-v1-d10-integrated-20261203',
    name: 'LiveFlow D-SECURE-V1 D10 (Integrated Host verification)',
    baseline: '95cf29d0ada246752d8605f26815f97b23c3fdce',
    content: Object.freeze({modules: 42, sha256: '4ccb8c92993d12cde6879c0407703e2a86f66e08ca56228404b2646544434881'}),
    worker: Object.freeze({modules: 8, sha256: 'de9d513c97cb8b045efffaec10a2a6a7e5d2de72e26736fc9e841560f776ca41'}),
    priorAggregate: 'f61890bc259194715c8ef31854b42c117b2987b7139024778225a47e19d7e3b3'
});
const d10r2Profile = Object.freeze({
    out: 'build/d-secure-v1-d10-r2-integrated-20261203',
    name: 'LiveFlow D-SECURE-V1 D10-R2 (Integrated Host verification)',
    baseline: '8d419f553553519bf359ffe3fd5a03303f503710',
    content: Object.freeze({modules: 42, sha256: '7940a5f119da83c7c2694e75c7da6b455579d2382d9eaeb9f58b0f91cad8603a'}),
    worker: Object.freeze({modules: 8, sha256: '59d66bdf172f3b4597272f4865aec20bc490419dec3d83c26a4f5822dcbc137c'}),
    priorAggregate: '737796fc8c4c4700f94ca113c69faa7581654d7823275999c1f47ab9d094dcc4'
});
const h2Profile = Object.freeze({
    out: 'build/d-secure-v1-d10-r2-h2-diagnostics-20261203',
    name: 'LiveFlow D-SECURE-V1 D10-R2-H2 (Diagnostic only)',
    baseline: 'cb70e87e85f54d81490bd43badde5433fe66e0df',
    content: Object.freeze({"modules":42,"sha256":"a4ccad990659a29e3ebafd7c6f97795227d5b741ad248de8647583255b7d979f"}),
    worker: Object.freeze({"modules":8,"sha256":"73d3b6e4e6c4deced789b0400653bfc746e8e6629b4813f7bdfc0a950c84d0ab"}),
    priorAggregate: 'fb9181bff0297647eb6ad715ac5abe278d3cddd0a2ad5db2bf6afd01212dc6dd'
});

const h2bProfile = Object.freeze({
    out: 'build/d-secure-v1-d10-r2-h2b-diagnostics-20261204',
    name: 'LiveFlow D-SECURE-V1 D10-R2-H2B (Diagnostic only)',
    baseline: 'e3fecdc5c9c93b3fabc43264a23375193b823ad5',
    content: Object.freeze({modules: 42, sha256: 'a61a6b4609822be515fa66702a149a713e2d2dee271f9ecff1cff82e6218eb7a'}),
    worker: h2Profile.worker,
    priorAggregate: '25ca9830b3ebf1c074cf08ded79aaa88b5ac5ac9104c02a3447e3ff1daeeb8e5'
});

const d10r3Profile = Object.freeze({
    out: 'build/d-secure-v1-d10-r3-integrated-20261204',
    name: 'LiveFlow D-SECURE-V1 D10-R3 (Integrated Host verification)',
    baseline: '7464761fa962a7ff7a3b496ceafa889fa28ee1be',
    content: Object.freeze({modules: 42, sha256: '94a4fb16605a52753883d09b29cd12e1a6db1050fd37768c31bf6bf95ef1f65a'}),
    worker: Object.freeze({modules: 8, sha256: 'fd51a8684b3d3bfb8e2e013ec233975afb1890dc2e76cd070c7c01386c0faa1c'}),
    priorAggregate: h2Profile.priorAggregate
});

const r4h1Profile = Object.freeze({
    out: 'build/d-secure-v1-d10-r4-h1-diagnostics-20261204',
    name: 'LiveFlow D-SECURE-V1 D10-R4-H1 (Retirement diagnostics)',
    baseline: 'ad219afcb4a1d93ee7663a4e0a74fdc68e7ea410',
    content: Object.freeze({modules: 42, sha256: '5e7870d7293c35e688d7b2898294792416479facea4b97075970b416ccc0f911'}),
    worker: d10r3Profile.worker,
    priorAggregate: 'a1ce8f76f3c6dd0fa29d2d5e70be2b6e45d46aeef1ebb97a784c96f7a7e7e813'
});

const r4uia2rProfile = Object.freeze({
    out: 'build/d-secure-v1-d10-r4-ui-a2-r-20261206',
    name: 'LiveFlow D-SECURE-V1 D10-R4 UI-A2-R (Management Bar)',
    baseline: 'd126db619b64894b7639c5642bd198776d4af5ce',
    content: Object.freeze({modules:42,sha256:'6577adeca12a47e6a74353e11a218d00c12523687cb71fa152ca55fc8429152f'}),
    worker: r4h1Profile.worker,
    priorAggregate: '91b3a83e71531ab27cbbd79eaec24648e1208ec85533af65702253e3fb66f838'
});
const r4ra2Profile = Object.freeze({
    out: 'build/d-secure-v1-d10-r4-r-a2-20261206',
    name: 'LiveFlow D-SECURE-V1 D10-R4 R-A2 (Bounded Source Discovery)',
    baseline: '1a9124b3ddf05fe3db1ac7f6cb95c8f17313a96c',
    content: Object.freeze({modules:42,sha256:'c97d374292bd842c02bf6c558086f5360f8ce193c6bb0caf3d9eb92dce2fc5e4'}),
    worker: Object.freeze({modules:8,sha256:'1bd3e156ab28288753168cfba8da6acd78793e7a7107861662fa20d117f515bc'}),
    priorAggregate: 'd5fea4ed83b1f681ba486edf29202d2ab29f00f02f25c14ecc6375b528610bc5'
});
const r4ra2rProfile = Object.freeze({
    out: 'build/d-secure-v1-d10-r4-r-a2-r-20261206',
    name: 'LiveFlow D-SECURE-V1 D10-R4 R-A2-R (Cancellation Settlement)',
    baseline: '553d1735a0aae545e34e741c6bf833a62b5b21c9',
    content: r4ra2Profile.content,
    worker: Object.freeze({modules:8,sha256:'d358955c4c1c1fd94d5d7a067297eeaac825f59a1c43510e15de5b5e7ec07114'}),
    priorAggregate: '67abba3a9aa38023bc1e893e8f53ccfee9de6130edcdb2194e61d6f80c5d8559'
});
const r4ra3Profile = Object.freeze({
    out: 'build/d-secure-v1-d10-r4-r-a3-20261206',
    name: 'LiveFlow D-SECURE-V1 D10-R4 R-A3 (Recovery Readiness)',
    baseline: '3c7502835e1b368814ac669e63f237469a4c1c49',
    content: Object.freeze({modules:42,sha256:'2b3cbfa28a06c0e773741e99fc17d3e467bdffbd7449884b2d974ccc25713be6'}),
    worker: r4ra2rProfile.worker,
    priorAggregate: '8657496df8d33e9d67ddf8c05b66d1f3768b211c8352d794fb9ff387609d16a2'
});
const r4rauth1aProfile = Object.freeze({
    out: 'build/d-secure-v1-d10-r4-r-auth1-a-20261208',
    name: 'LiveFlow D-SECURE-V1 D10-R4 R-AUTH1-A (Ad Recovery Readiness)',
    baseline: 'aa89822cc86d1144cb73057a8e142c3862342317',
    content: Object.freeze({modules:42,sha256:'9caff7e326c471a9c7af3ca58a4d3f3f683dad431d6b45c87d5364d60624e9d0'}),
    worker: r4ra3Profile.worker,
    priorAggregate: '40f4978783ecd77f3990b0cf1b0455c034a5300ea86f1b727b1d04d290ff01f5'
});
const r4gen2riProfile = Object.freeze({
    out: 'build/d-secure-v1-d10-r4-r-gen2-r-i-20261208',
    name: 'LiveFlow D-SECURE-V1 D10-R4 GEN2-R-I (Post-Owner Recovery)',
    baseline: '7a0a667dc458a56f0e5250893e21dba66a973607',
    content: Object.freeze({modules:42,sha256:'40d7c9871119a529482013640a2e484d8714a14349ad0458fc4947da5f8e47eb'}),
    worker: Object.freeze({modules:8,sha256:'64dfed20afc426242471f29488345ee37b8480c321a4627fadf1d7c5e20181b0'}),
    priorAggregate: '5bed4bdada149a20db3d5ec61b502982837f32f4b412b47a7f9835e52ad00e47'
});
const r4h2corrProfile = Object.freeze({
    out: 'build/d-secure-v1-d10-r4-h2-corr-20261208',
    name: 'LiveFlow D-SECURE-V1 D10-R4 H2-CORR (Lifecycle Diagnostics)',
    baseline: 'ebe48596fda9b405fc5f2e441fb0186133898644',
    content: Object.freeze({modules:42,sha256:'f251fdd3d53c3cbdda20257e00a9bd4723c427770708fd56a30895cd379f5ec7'}),
    worker: Object.freeze({modules:8,sha256:'3246b128ba482f0e9f4525894f3e27203c9935bd170c9270d02e68da69ccbb90'}),
    priorAggregate: 'd28057a484d0d716041ec51a94196528baf967df346557616ea189bb44e303ca'
});

const r4f1iProfile = Object.freeze({
    out: 'build/d-secure-v1-d10-r4-r-gen2-f1-i-20261208',
    name: 'LiveFlow D-SECURE-V1 D10-R4 GEN2 F1-I (Isolated verification)',
    baseline: 'ebe48596fda9b405fc5f2e441fb0186133898644',
    content: Object.freeze({modules:42,sha256:'4de5a56eadb277a3a24e727b7be4e99b8b5017c84f9c35712d9739b435793c30'}),
    worker: Object.freeze({modules:8,sha256:'13b9eacfe7a123c8aaf9054337f3619a4bf5ddda1bf28edca59cb04b62eb5973'}),
    priorAggregate: 'd28057a484d0d716041ec51a94196528baf967df346557616ea189bb44e303ca'
});
function emit({root, artifactRoot = root, targets, bundles, manifest, previousFiles, preserved,
    renderer = false, identity = false, sourceLifecycle = false, capacityWait = false, b1 = false, b1r = false, d10 = false,
    d10r2 = false, d10h2 = false, d10h2b = false, d10r3 = false, r4h1 = false, r4uia2r = false, r4ra2 = false,
    r4ra2r = false, r4ra3 = false, r4rauth1a = false, r4gen2ri = false, r4h2corr = false, r4f1i = false, verifyExisting = false}) {
    assert.ok([renderer, identity, sourceLifecycle, capacityWait, b1, b1r, d10, d10r2, d10h2, d10h2b, d10r3, r4h1, r4uia2r, r4ra2, r4ra2r, r4ra3, r4rauth1a, r4gen2ri, r4h2corr, r4f1i].filter(Boolean).length <= 1);
    const profile = r4f1i ? r4f1iProfile : r4h2corr ? r4h2corrProfile : r4gen2ri ? r4gen2riProfile : r4rauth1a ? r4rauth1aProfile : r4ra3 ? r4ra3Profile : r4ra2r ? r4ra2rProfile : r4ra2 ? r4ra2Profile : r4uia2r ? r4uia2rProfile : r4h1 ? r4h1Profile : d10r3 ? d10r3Profile : d10h2b ? h2bProfile : d10h2 ? h2Profile : d10r2 ? d10r2Profile : d10 ? d10Profile : b1r ? b1rProfile : b1 ? b1Profile : null;
    assert.ok(!verifyExisting || profile, 'Existing output requires a pinned profile');
    const variant = capacityWait ? 'capacity-wait' : sourceLifecycle ? 'source-lifecycle' : identity ? 'identity' : renderer ? 'renderer' : 'plus';
    const out = profile?.out ?? ('build/d-secure-v1-live-d9r-' + variant + (capacityWait || sourceLifecycle ? '-20261130' : '-20261129'));
    const baseline = profile?.baseline ?? (capacityWait ? '5e80b050b7ee718eca7025fff9c2a2d1509d5d61' : sourceLifecycle ? '506d3a3f73ef40a376148c4aebdaca2b9c1d7dae' :
        identity ? '452e804184ab2f80fb639f603d4efcb345779834' :
        renderer ? 'eb2851c701aad093b25b26b833fe3c06843fa6ab' : '777c8e42325608d56b0d937bd07ac29c7664e1e7');
    const contentHash = capacityWait ? '4b58fd2dab51c3004276432d72d7cf9da3529d33c85b4e59f2998cf86e8affec' : sourceLifecycle ? '458cfe06dac9c8386e530031ceb7278ee42cab8c0860226778f4f0f346b12504' :
        identity ? '70cb5d1af3f7dad1d31b98bc2f079c59b816507c95205a84233c51760c351d4b' :
        renderer ? 'e600c000f51db531c18639fbf4faafaa8d15bb3a2856797d5563c134670b1b5a' : approved.content.sha256;
    const expected = profile ? {content: profile.content, worker: profile.worker} :
        {...approved, content: {modules: 42, sha256: contentHash}};
    assert.deepEqual(bundles, expected);
    const priorCount = r4f1i ? 377 : r4h2corr ? 364 : r4gen2ri ? 351 : r4rauth1a ? 338 : r4ra3 ? 325 : r4ra2r ? 312 : r4ra2 ? 299 : r4uia2r ? 286 : r4h1 ? 273 : d10r3 ? 260 : d10h2b ? 247 : d10h2 ? 234 : d10r2 ? 221 : d10 ? 208 : b1r ? 195 : b1 ? 182 : capacityWait ? 169 : sourceLifecycle ? 156 : identity ? 143 : renderer ? 130 : 117;
    assert.equal(Object.values(preserved).reduce((total, count) => total + count, 0), priorCount);
    const outputRoot = fs.realpathSync(artifactRoot);
    const destination = path.join(outputRoot, out);
    const parent = path.dirname(destination);
    assert.ok(!fs.lstatSync(parent).isSymbolicLink());
    assert.equal(fs.realpathSync(parent), path.join(outputRoot, 'build'));
    assert.equal(fs.existsSync(destination), verifyExisting,
        verifyExisting ? 'Existing output is required' : 'Artifact output already exists');
    const renamed = {...manifest, name: profile?.name ?? (capacityWait ? 'LiveFlow D-SECURE-V1 D9R (Capacity Wait Host verification)' :
        sourceLifecycle ? 'LiveFlow D-SECURE-V1 D9R (Source Lifecycle Host verification)' :
        identity ? 'LiveFlow D-SECURE-V1 D9R (Identity Host verification)' :
        renderer ? 'LiveFlow D-SECURE-V1 D9R (Renderer Host verification)' :
        'LiveFlow D-SECURE-V1 D9R+ (Integrated Host verification)')};
    assert.deepEqual({...renamed, name: manifest.name}, manifest);
    const files = {};
    for (const name of Object.keys(previousFiles).sort()) {
        assert.doesNotMatch(name, /(?:^\/|\\|(?:^|\/)\.\.(?:\/|$))/);
        if (name === 'manifest.json') files[name] = Buffer.from(JSON.stringify(renamed, null, 2) + '\n');
        else if (name === 'dist/content.js') files[name] = Buffer.from(targets.content.code);
        else if (name === 'dist/worker.js') files[name] = Buffer.from(targets.worker.code);
        else {
            files[name] = fs.readFileSync(path.join(root, name));
            assert.equal(hash(files[name]), previousFiles[name], name);
        }
    }
    assert.equal(Object.keys(files).length, 13);
    assert.equal(hash(files['dist/content.js']), expected.content.sha256);
    assert.equal(hash(files['dist/worker.js']), expected.worker.sha256);
    const prior = b1r ? require('./d9r-b1-build-evidence.json') :
        capacityWait ? require('./d9r-source-lifecycle-build-evidence.json') :
        sourceLifecycle ? require('./d9r-identity-build-evidence.json') :
        identity ? require('./d9r-renderer-build-evidence.json') :
        renderer ? require('./d9r-plus-build-evidence.json') : null;
    if (b1r) {
        assert.equal(prior.artifactSha256, b1rProfile.priorAggregate);
        assert.deepEqual(previousFiles, prior.files);
        assert.deepEqual(Object.keys(files).filter(name => hash(files[name]) !== prior.files[name]),
            ['dist/content.js', 'manifest.json']);
    }
    if (d10) {
        const b1rPrior = require('./d9r-b1r-build-evidence.json');
        assert.equal(b1rPrior.artifactSha256, d10Profile.priorAggregate);
        assert.deepEqual(previousFiles, b1rPrior.files);
        assert.deepEqual(Object.keys(files).filter(name => hash(files[name]) !== previousFiles[name]),
            ['dist/content.js', 'dist/worker.js', 'manifest.json']);
    }
    if (d10r2 || d10h2 || d10h2b || d10r3 || r4h1 || r4uia2r || r4ra2 || r4ra2r || r4ra3 || r4rauth1a || r4gen2ri || r4h2corr || r4f1i) {
        assert.equal(hash(JSON.stringify(previousFiles)), profile.priorAggregate);
        const previousDir = path.join(outputRoot, (r4f1i || r4h2corr ? r4gen2riProfile : r4gen2ri ? r4rauth1aProfile : r4rauth1a ? r4ra3Profile : r4ra3 ? r4ra2rProfile : r4ra2r ? r4ra2Profile : r4ra2 ? r4uia2rProfile : r4uia2r ? r4h1Profile : r4h1 ? d10r3Profile : d10h2b ? h2Profile : d10h2 || d10r3 ? d10r2Profile : d10Profile).out);
        assert.deepEqual(JSON.parse(fs.readFileSync(path.join(previousDir, 'manifest.json'))), manifest);
        const allowedDiff = r4ra2r ? ['dist/worker.js', 'manifest.json'] :
            d10h2b || r4h1 || r4uia2r || r4ra3 || r4rauth1a ? ['dist/content.js', 'manifest.json'] : ['dist/content.js', 'dist/worker.js', 'manifest.json'];
        assert.deepEqual(Object.keys(files).filter(name => hash(files[name]) !== previousFiles[name]), allowedDiff);
        for (const name of Object.keys(files)) {
            if (!allowedDiff.includes(name))
                assert.ok(files[name].equals(fs.readFileSync(path.join(previousDir, name))), name);
        }
    }
    if (prior) {
        assert.ok(files['dist/worker.js'].equals(fs.readFileSync(path.join(outputRoot, prior.out, 'dist/worker.js'))));
    }
    function readback() {
        assert.ok(!fs.lstatSync(destination).isSymbolicLink());
        assert.equal(fs.realpathSync(destination), destination);
        const entries = fs.readdirSync(destination, {recursive: true, withFileTypes: true});
        assert.ok(entries.every(entry => !entry.isSymbolicLink()));
        const paths = entries.filter(entry => entry.isFile()).map(entry =>
            path.relative(destination, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/')).sort();
        assert.deepEqual(paths, Object.keys(files));
        return Object.fromEntries(paths.map(name => {
            const actual = fs.readFileSync(path.join(destination, name));
            assert.ok(actual.equals(files[name]), 'Emitted byte mismatch: ' + name);
            return [name, actual];
        }));
    }
    for (const name of ['dist/content.js','dist/worker.js']) {
        assert.doesNotMatch(files[name].toString('utf8'),
            /capacityFixture|recordReceipt\(hooks\.renderer|fixtureRecovery|fixtureProgress|fixtureCurrent|fixtureCadence|fixtureReceipt|fixtureReserve|fixtureAudit|fixtureDisposition|scheduledOpportunity|@d9-fixture-recovery/);
    }
    if (!verifyExisting) {
        fs.mkdirSync(destination);
        for (const [name, value] of Object.entries(files)) {
            const file = path.join(destination, name);
            fs.mkdirSync(path.dirname(file), {recursive: true});
            assert.equal(fs.realpathSync(path.dirname(file)), path.dirname(file));
            fs.writeFileSync(file, value, {flag: 'wx'});
        }
    }
    const emitted = readback();
    const emittedHashes = Object.fromEntries(Object.entries(emitted).map(([name, value]) => [name, hash(value)]));
    assert.equal(emittedHashes['dist/content.js'], expected.content.sha256);
    assert.equal(emittedHashes['dist/worker.js'], expected.worker.sha256);
    assert.deepEqual({...JSON.parse(emitted['manifest.json']), name: manifest.name}, manifest);
    if (prior) assert.ok(emitted['dist/worker.js'].equals(fs.readFileSync(path.join(outputRoot, prior.out, 'dist/worker.js'))));
    const contentCode = emitted['dist/content.js'].toString('utf8');
    const workerCode = emitted['dist/worker.js'].toString('utf8');
    return {
        built: {contentCode, workerCode, manifest: JSON.parse(emitted['manifest.json'])},
        readback,
        evidence: {baseline, out, files: emittedHashes, artifactSha256: hash(JSON.stringify(emittedHashes)),
            hashDefinition: 'SHA256 of compact JSON mapping sorted artifact relative paths to SHA256',
            inMemoryHashMatch: true, manifestDiff: {name: {before: manifest.name, after: renamed.name}}}
    };
}

module.exports = {emit, b1Profile, b1rProfile, d10r2Profile, h2Profile, d10r3Profile, r4h1Profile, r4uia2rProfile, r4ra2Profile,r4ra2rProfile};
