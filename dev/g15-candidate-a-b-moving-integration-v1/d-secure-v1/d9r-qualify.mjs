import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Module, {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {bundle, productionManifest} from '../../../tools/build-production.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const require = createRequire(import.meta.url);
const {qualification: d9} = require('./d9-final-evidence.json');
const runtime = require('./d9-runtime-evidence.json');
const b1 = process.argv.includes('--b1');
const b1r = process.argv.includes('--b1r');
const d10a1 = process.argv.includes('--d10-a1');
const d10a1r = process.argv.includes('--d10-a1-r');
const d10b0 = process.argv.includes('--d10-b0');
const d10b1ab = process.argv.includes('--d10-b1-ab');
const cd1 = process.argv.includes('--d10-b1-cd1');
const cd2 = process.argv.includes('--d10-b1-cd2');
const cd3ab = process.argv.includes('--d10-b1-cd3-ab');
const cd3abr = process.argv.includes('--d10-b1-cd3-ab-r');
const cd3p = process.argv.includes('--d10-b1-cd3-p');
const cd3p2 = process.argv.includes('--d10-b1-cd3-p2');
const b2Cadence = process.argv.includes('--d10-b2-cadence');
const b2Correction = process.argv.includes('--d10-b2-r');
const b2Episodes = process.argv.includes('--d10-b2-r2');
const modeTransition = process.argv.includes('--d10-c');
const hostDiscrimination = process.argv.includes('--d10-r-discriminate');
const r1 = process.argv.includes('--d10-r1');
const r2 = process.argv.includes('--d10-r2');
const h2 = process.argv.includes('--d10-r2-h2');
const r3 = process.argv.includes('--d10-r3-ab');
const r3b1 = process.argv.includes('--d10-r3-b1');
const r3b2 = process.argv.includes('--d10-r3-b2');
const r4d0 = process.argv.includes('--d10-r4-d0');
const emitR4H1=process.argv.includes('--emit-d10-r4-h1');
const verifyR4H1=process.argv.includes('--verify-existing-d10-r4-h1');
const emitUIA2R=process.argv.includes('--emit-d10-r4-ui-a2-r');
const verifyUIA2R=process.argv.includes('--verify-existing-d10-r4-ui-a2-r');
const emitRA2=process.argv.includes('--emit-d10-r4-r-a2');
const verifyRA2=process.argv.includes('--verify-existing-d10-r4-r-a2');
const emitRA2R=process.argv.includes('--emit-d10-r4-r-a2-r');
const verifyRA2R=process.argv.includes('--verify-existing-d10-r4-r-a2-r');
const redRA3=process.argv.includes('--d10-r4-r-a3-red');
const emitRA3=process.argv.includes('--emit-d10-r4-r-a3');
const verifyRA3=process.argv.includes('--verify-existing-d10-r4-r-a3');
const emitRAuth1A=process.argv.includes('--emit-d10-r4-r-auth1-a');
const verifyRAuth1A=process.argv.includes('--verify-existing-d10-r4-r-auth1-a');
const emitGen2RI=process.argv.includes('--emit-d10-r4-r-gen2-r-i');
const verifyGen2RI=process.argv.includes('--verify-existing-d10-r4-r-gen2-r-i');
const emitH2Corr=process.argv.includes('--emit-d10-r4-h2-corr');
const verifyH2Corr=process.argv.includes('--verify-existing-d10-r4-h2-corr');
const h2Corr=process.argv.includes('--d10-r4-h2-corr')||emitH2Corr||verifyH2Corr;
assert.ok(!(emitH2Corr&&verifyH2Corr)&&!(h2Corr&&(emitGen2RI||verifyGen2RI)));
const emitF1I=process.argv.includes('--emit-d10-r4-r-gen2-f1-i');
const verifyF1I=process.argv.includes('--verify-existing-d10-r4-r-gen2-f1-i');
const f1I=process.argv.includes('--d10-r4-r-gen2-f1-i')||emitF1I||verifyF1I;
assert.ok(!(emitF1I&&verifyF1I)&&!(f1I&&(h2Corr||emitGen2RI||verifyGen2RI)));
const gen2RI=f1I||h2Corr||process.argv.includes('--d10-r4-r-gen2-r-i')||emitGen2RI||verifyGen2RI;
assert.ok(!(emitGen2RI&&verifyGen2RI)&&!(gen2RI&&(emitRAuth1A||verifyRAuth1A)));
const rAuth1A=process.argv.includes('--d10-r4-r-auth1-a')||emitRAuth1A||verifyRAuth1A||gen2RI;
assert.ok(!(emitRAuth1A&&verifyRAuth1A)&&!(rAuth1A&&(emitRA3||verifyRA3)));
const ra3=process.argv.includes('--d10-r4-r-a3')||emitRA3||verifyRA3||rAuth1A;
assert.ok(!(emitRA3&&verifyRA3)&&!(ra3&&redRA3)&&!((ra3||redRA3)&&(emitRA2R||verifyRA2R)));
const ra2r=process.argv.includes('--d10-r4-r-a2-r')||ra3||redRA3||emitRA2R||verifyRA2R;
assert.ok(!(emitRA2R&&verifyRA2R)&&!(ra2r&&(emitRA2||verifyRA2)));
const ra2=process.argv.includes('--d10-r4-r-a2')||ra2r||emitRA2||verifyRA2;
assert.ok(!(emitRA2&&verifyRA2)&&!(ra2&&(emitUIA2R||verifyUIA2R)));
const uiA2R=ra2||process.argv.includes('--d10-r4-ui-a2-r')||emitUIA2R||verifyUIA2R;
assert.ok(!(emitUIA2R&&verifyUIA2R)&&!(uiA2R&&(emitR4H1||verifyR4H1)));
const r4h1=process.argv.includes('--d10-r4-h1')||emitR4H1||verifyR4H1||uiA2R;
const cd3Discrimination = process.argv.includes('--d10-b1-cd3-discriminate');
const options = {b2: true, measure: true, diagnostics: true, b1};
const recovery = process.argv.includes('--recovery');
const emitPlus = process.argv.includes('--emit-d9r-plus');
const rendererMode = process.argv.includes('--renderer');
const emitRenderer = process.argv.includes('--emit-d9r-renderer');
const identityMode = process.argv.includes('--identity');
const emitIdentity = process.argv.includes('--emit-d9r-identity');
const proofLifecycle = process.argv.includes('--proof-lifecycle');
const sourceLifecycle = process.argv.includes('--source-lifecycle');
const emitSourceLifecycle = process.argv.includes('--emit-d9r-source-lifecycle');
const emitCapacityWait = process.argv.includes('--emit-d9r-capacity-wait');
const emitB1 = process.argv.includes('--emit-d9r-b1');
const emitB1R = process.argv.includes('--emit-d9r-b1r');
const verifyExistingB1 = process.argv.includes('--verify-existing-b1');
const verifyExistingB1R = process.argv.includes('--verify-existing-b1r');
const verifyExisting = verifyExistingB1 || verifyExistingB1R;
const emitD10 = process.argv.includes('--emit-d10-integrated');
const verifyD10 = process.argv.includes('--verify-existing-d10-integrated');
const qualifyD10 = emitD10 || verifyD10;
const emitD10R2 = process.argv.includes('--emit-d10-r2-integrated');
const verifyD10R2 = process.argv.includes('--verify-existing-d10-r2-integrated');
const qualifyD10R2 = emitD10R2 || verifyD10R2;
const emitD10R3 = process.argv.includes('--emit-d10-r3-integrated');
const verifyD10R3 = process.argv.includes('--verify-existing-d10-r3-integrated');
const qualifyD10R3 = emitD10R3 || verifyD10R3;
const emitH2=process.argv.includes('--emit-d10-r2-h2');
const verifyH2=process.argv.includes('--verify-existing-d10-r2-h2');
const qualifyH2=emitH2||verifyH2;
const emitH2B=process.argv.includes('--emit-d10-r2-h2b');
const verifyH2B=process.argv.includes('--verify-existing-d10-r2-h2b');
const h2b=process.argv.includes('--d10-r2-h2b')||emitH2B||verifyH2B;
const emitQualifiedLifecycle = emitSourceLifecycle || emitCapacityWait || emitB1 || emitB1R;
assert.ok(!d10a1 || b1r && ![emitPlus,emitRenderer,emitIdentity,emitQualifiedLifecycle].some(Boolean),
    'D10-A1 requires --b1r and cannot emit');
assert.ok(!d10a1r || d10a1, 'D10-A1-R requires --d10-a1');
assert.ok(!cd3p || cd3abr, 'CD3-P requires CD3-AB-R');
assert.ok(!cd3p2 || cd3p, 'CD3-P2 requires CD3-P');
assert.ok(!b2Cadence || cd3p2 && (!process.env.LIVEFLOW_ISOLATED_CHROMIUM||modeTransition),
    'Cadence discrimination requires CD3-P2 and is fixture-only');
assert.ok(!b2Correction || b2Cadence, 'Cadence correction uses the fixture-only qualification');
assert.ok(!b2Episodes || b2Correction, 'Cadence episodes require D10-B2-R');
assert.ok(!modeTransition || b2Episodes, 'Mode transition requires D10-B2-R2');
assert.ok(!cd3abr || cd3ab, 'CD3-AB-R requires CD3-AB');
assert.ok(!cd3ab || cd2&&!cd3Discrimination, 'CD3-AB requires CD2');
assert.ok(!cd3Discrimination || cd2, 'CD3 discrimination requires CD2');
assert.ok(!cd2 || cd1, 'D10-B1-CD2 requires CD1');
assert.ok(!cd1 || d10b1ab, 'D10-B1-CD1 requires D10-B1-AB');
assert.ok(!d10b1ab || d10b0, 'D10-B1-AB requires the B0 qualification harness');
assert.ok(!d10b0 || d10a1r, 'D10-B0 requires the D10-A1-R profile');
assert.ok(!b1r || b1 && !emitB1, 'B1-R requires B1 and cannot use the B1 emission profile');
assert.ok([emitPlus, emitRenderer, emitIdentity, emitSourceLifecycle, emitCapacityWait, emitB1, emitB1R, emitD10, verifyD10, emitD10R2, verifyD10R2,emitH2,verifyH2,emitH2B,verifyH2B,emitD10R3,verifyD10R3,emitR4H1,verifyR4H1].filter(Boolean).length <= 1,
    'Select one emission profile');
assert.ok(!b1 || sourceLifecycle && recovery && !emitPlus && !emitRenderer && !emitIdentity && !emitSourceLifecycle && !emitCapacityWait,
    'B1 cannot use an earlier emission profile');
const chromium = process.env.LIVEFLOW_ISOLATED_CHROMIUM;
assert.ok(!qualifyD10 || modeTransition && chromium && fs.statSync(chromium).isFile(),
    'D10 artifact qualification requires --d10-c and the isolated Chromium executable');
assert.ok(!hostDiscrimination || modeTransition && !qualifyD10 && (!chromium || qualifyD10R2 || qualifyD10R3),
    'D10-R requires D10-C and only the pinned R2 packaging profile can launch Chromium');
assert.ok(!qualifyD10R2 || r2 && chromium && fs.statSync(chromium).isFile(),
    'R2 packaging requires the final R2 composition and the isolated Chromium executable');
assert.ok(!r1 || hostDiscrimination, 'D10-R1 requires fixture-only D10-R qualification');
assert.ok(!r2 || r1, 'D10-R2 requires fixture-only D10-R1 qualification');
assert.ok(!h2||r2&&!qualifyD10R2&&!chromium,'H2 requires R2 and uses diagnostic fixtures only');
assert.ok(!qualifyH2||h2,'H2 emission requires the H2 profile');
assert.ok(!h2b||h2&&!qualifyH2&&!r3,'H2-B requires fixed R2 + H2 and its own emission profile');
assert.ok(!r3||r2&&!h2&&!qualifyD10R2&&(!chromium||qualifyD10R3),'R3 requires isolated R2 qualification');
assert.ok(!r3b1||r3,'R3-B1 requires the fixed R3 composition');
assert.ok(!r3b2||r3&&!r3b1,'R3-B2 requires the isolated R3-A composition');
assert.ok(!r4h1||r3b2&&!qualifyD10R3&&!r4d0&&!chromium,'H1 requires fixed R3, independent emission and no Chromium');
assert.ok(!r4d0||verifyD10R3&&!chromium,'R4-D0 uses verified R3 disk bytes in fixture-only mode');
assert.ok(!qualifyD10R3||r3b2&&(!emitD10R3||chromium)&&(!chromium||fs.statSync(chromium).isFile()),
    'R3 packaging requires final R3-B2 composition and isolated Chromium on emission');
assert.ok(!emitB1 || b1 && chromium && fs.statSync(chromium).isFile(),
    'B1 emission requires --b1 and the isolated Chromium executable');
assert.ok(!emitB1R || b1r && chromium && fs.statSync(chromium).isFile(),
    'B1-R emission requires --b1r and the isolated Chromium executable');
assert.ok(!verifyExistingB1 || emitB1, '--verify-existing-b1 requires --emit-d9r-b1');
assert.ok(!verifyExistingB1R || emitB1R, '--verify-existing-b1r requires --emit-d9r-b1r');
assert.ok(!emitCapacityWait || sourceLifecycle && !emitSourceLifecycle, 'Capacity emission requires its own Source Lifecycle output');
const capacityRegression = process.argv.includes('--capacity-regression');
assert.ok(!capacityRegression || sourceLifecycle && !emitPlus && !emitRenderer && !emitIdentity && !emitQualifiedLifecycle,
    'Capacity regression is only an in-memory Source Lifecycle check');
assert.ok(!emitQualifiedLifecycle || sourceLifecycle && !emitPlus && !emitRenderer && !emitIdentity,
    'Source Lifecycle emission requires the approved source mode and its own output path');
assert.ok(!sourceLifecycle || proofLifecycle, 'Source lifecycle qualification requires the in-memory proof branch');
assert.ok(!proofLifecycle || recovery && rendererMode && identityMode && !emitIdentity &&
    !process.argv.includes('--checkpoint-only'), 'Proof lifecycle qualification is in memory and requires all prior artifacts');
assert.ok(!identityMode || rendererMode && !emitPlus && !emitRenderer, 'Identity requires its own output path');
assert.ok(!emitIdentity || recovery && rendererMode && identityMode && !process.argv.includes('--checkpoint-only'),
    'Identity emission requires --recovery, --renderer, --identity and all prior local artifacts');
assert.ok(!rendererMode || recovery && !emitPlus, 'Renderer qualification cannot use the D9R+ output path');
assert.ok(!emitPlus || recovery && !process.argv.includes('--checkpoint-only'),
    'Emission requires --recovery and all prior local artifacts');
assert.ok(!emitRenderer || recovery && rendererMode && !process.argv.includes('--checkpoint-only'),
    'Renderer emission requires --recovery, --renderer and all prior local artifacts');
const d10Reader = d10a1 ? require('./d10-a1-reader.cjs') : null;
const d10Options = {...options, b1r, d10a1, d10a1r, d10b1ab, d10cd1:cd1,d10cd2:cd2,d10cd3ab:cd3ab,d10cd3abr:cd3abr,d10cd3p:cd3p};
const baseReader = d10Reader ? d10Reader.createReader({...d10Options,d10cd3p2:cd3p2,d10b2r:b2Correction,d10b2r2:b2Episodes}, true) :
    require(recovery ? './d9r-plus-reader.cjs' : './d9r-reader.cjs').createReader(options);
const reader = d10Reader ? d10Reader.createReader({...d10Options,d10cd3p2:cd3p2,d10b2r:b2Correction,d10b2r2:b2Episodes}) :
    sourceLifecycle ? require('./d9r-source-lifecycle-reader.cjs').createReader({...options, b1r}) :
    proofLifecycle ? require('./d9r-proof-lifecycle-reader.cjs').createReader(options) :
    identityMode ? require('./d9r-identity-reader.cjs').createReader(options) :
    rendererMode ? require('./d9r-renderer-reader.cjs').createReader(options) : baseReader;
const original = require('./d4-reader.cjs').createReader(options);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const read = file => fs.readFileSync(path.join(root, file));
const artifactRoot = sourceLifecycle && process.env.LIVEFLOW_PRIOR_ARTIFACT_ROOT
    ? path.resolve(process.env.LIVEFLOW_PRIOR_ARTIFACT_ROOT) : root;
const readArtifact = file => fs.readFileSync(path.join(artifactRoot, file));
const workerOnly = new Set(['src/bootstrap-coordinator.js', 'src/bootstrap-extractor.js']);
const aliases = {
    './response-body.cjs': './response-body.js',
    './persistent-store.cjs': './persistent-store.js',
    '../dev/g15-g2-e1e2-isolated-guards/guards.cjs': './dev-d-body-guard.js'
};
function source(id, selected = reader) {
    let text;
    if (id === 'src/dev-d-body-guard.js') {
        text = read('dev/g15-g2-e1e2-isolated-guards/guards.cjs').toString()
            .replaceAll("require('../../src/", "require('./");
    } else if (['src/response-body.js', 'src/persistent-store.js'].includes(id)) {
        text = selected.read(id.replace(/\.js$/, '.cjs'));
    } else text = selected.read(id);
    return text.replace(/\brequire\(('[^']+')\)/g, (call, arg) =>
        aliases[arg.slice(1, -1)] ? 'require(' + JSON.stringify(aliases[arg.slice(1, -1)]) + ')' : call);
}
const changed = {
    content: ['d1-console', 'dev-d-reconcile', 'dev-full-l1'],
    worker: ['bootstrap-coordinator', 'bootstrap-extractor', 'd1-console']
};
if (recovery) {
    changed.content.push('dev-b-authority', 'dev-d-client', 'persistent-store');
    if (rendererMode) changed.content.push('production-content', 'youtube-chat');
    if (identityMode) changed.content.push('runtime-source-registry', 'scheduler-runtime', 'ten-stage-collector');
    if (proofLifecycle) changed.content.push('acquisition-owner', 'chat-read-core');
    if (sourceLifecycle) changed.content.push('dev-d-accounting', 'scheduler-state-machine');
    if (d10a1) changed.content.push('native-facts');
    if (d10a1r) changed.content.push('occurrence-provenance');
    changed.worker.push('dev-b-authority', 'persistent-store');
    changed.content.sort();
    changed.worker.sort();
}
const targets = {
    content: bundle('src/production-entry.js', id => workerOnly.has(id) ? original.read(id) : source(id)),
    worker: bundle('src/worker-entry.js', id => source(id, baseReader))
};
if (b1 && !d10a1) {
    const baselineOptions = {...options, b1: false};
    const oldContent = require('./d9r-source-lifecycle-reader.cjs').createReader(baselineOptions);
    const oldWorker = require('./d9r-plus-reader.cjs').createReader(baselineOptions);
    const originalTargets = {
        content: bundle('src/production-entry.js', id => workerOnly.has(id) ? original.read(id) : source(id, oldContent)),
        worker: bundle('src/worker-entry.js', id => source(id, oldWorker))
    };
    const pins = require('./d9r-capacity-wait-build-evidence.json').bundles;
    for (const kind of ['content', 'worker']) {
        assert.equal(hash(originalTargets[kind].code), pins[kind].sha256);
        const changedModules = Object.keys(targets[kind].sources).filter(id =>
            targets[kind].sources[id] !== originalTargets[kind].sources[id]);
        assert.deepEqual(changedModules, (kind === 'content'
            ? ['d1-console', 'dev-b-authority', 'dev-d-client', 'dev-d-reconcile', 'persistent-store']
            : ['d1-console', 'dev-b-authority', 'persistent-store']).map(name => 'src/' + name + '.js'));
    }
}
const bundles = {};
for (const [kind, compiled] of Object.entries(targets)) {
    const links = JSON.parse(compiled.code.split('};const links=')[1].split(';const cache=')[0]);
    const expectedLinks=structuredClone(d9.graphs[kind].links);
    if(cd3p&&kind==='content')expectedLinks['src/acquisition-owner.js']['./dev-d-body-guard.js']='src/dev-d-body-guard.js';
    assert.deepEqual(links,expectedLinks);
    assert.deepEqual(Object.keys(compiled.sources), Object.keys(d9.graphs[kind].modules));
    assert.deepEqual(Object.keys(compiled.sources).filter(id => compiled.sources[id] !== d9.graphs[kind].modules[id]),
        changed[kind].map(id => 'src/' + id + '.js'));
    assert.doesNotMatch(compiled.code, /fixtureRecovery|fixtureProgress|fixtureCurrent|scheduledOpportunity|@d9-fixture-recovery/);
    bundles[kind] = {modules: Object.keys(links).length, sha256: hash(compiled.code)};
}
const b1Artifact = b1r ? require('./d9r-b1-build-evidence.json') : null;
let b1rContentDiff;
if (b1r && !d10a1) {
    const priorReader = require('./d9r-source-lifecycle-reader.cjs').createReader(options);
    const priorContent = bundle('src/production-entry.js', id => workerOnly.has(id) ? original.read(id) : source(id, priorReader));
    assert.equal(hash(priorContent.code), b1Artifact.bundles.content.sha256);
    assert.deepEqual(bundles.worker, b1Artifact.bundles.worker);
    assert.ok(Buffer.from(targets.worker.code).equals(readArtifact(b1Artifact.out + '/dist/worker.js')));
    b1rContentDiff = Object.keys(targets.content.sources).filter(id => targets.content.sources[id] !== priorContent.sources[id]);
    assert.deepEqual(b1rContentDiff, ['src/d1-console.js', 'src/dev-d-client.js', 'src/dev-d-reconcile.js']);
}
const b1rArtifact = d10a1 ? require('./d9r-b1r-build-evidence.json') : null;
let d10ModuleDiff;
if (d10a1) {
    const priorContent = require('./d9r-source-lifecycle-reader.cjs').createReader({...options,b1r:true});
    const priorWorker = require('./d9r-plus-reader.cjs').createReader(options);
    const stable = {
        content: bundle('src/production-entry.js', id => workerOnly.has(id) ? original.read(id) : source(id,priorContent)),
        worker: bundle('src/worker-entry.js', id => source(id,priorWorker))
    };
    d10ModuleDiff=Object.fromEntries(Object.keys(stable).map(kind=>{
        assert.equal(hash(stable[kind].code),b1rArtifact.bundles[kind].sha256);
        assert.ok(Buffer.from(stable[kind].code).equals(readArtifact(b1rArtifact.out+'/dist/'+kind+'.js')));
        return [kind,Object.keys(targets[kind].sources).filter(id=>targets[kind].sources[id]!==stable[kind].sources[id])];
    }));
    assert.deepEqual(d10ModuleDiff,{
        content:['acquisition-owner','dev-b-authority','dev-d-accounting','dev-d-client','dev-d-reconcile','native-facts',
            ...(d10a1r?['occurrence-provenance','ten-stage-collector']:[])].map(name=>'src/'+name+'.js'),
        worker:['src/dev-b-authority.js',...(cd3ab?['src/persistent-store.js']:[])]
    });
}
let retirementModuleDiff;
if(d10a1r){
    const a1Content=d10Reader.createReader({...d10Options,d10a1r:false,d10b1ab:false,d10cd1:false,d10cd2:false,d10cd3ab:false,d10cd3abr:false,d10cd3p:false});
    const a1Worker=d10Reader.createReader({...d10Options,d10a1r:false,d10b1ab:false,d10cd1:false,d10cd2:false,d10cd3ab:false,d10cd3abr:false,d10cd3p:false},true);
    const priorContent=bundle('src/production-entry.js',id=>workerOnly.has(id)?original.read(id):source(id,a1Content));
    const priorWorker=bundle('src/worker-entry.js',id=>source(id,a1Worker));
    assert.equal(hash(priorContent.code),'74796487776b3b089836e3e219ecfa5866c09ce768b8651ab3da65f59051b576');
    assert.equal(hash(priorWorker.code),'32aab87acba447597b51a7f26c21a5089d4b6e6890a27c935c84c921cafad399');
    if(!cd3ab)assert.equal(targets.worker.code,priorWorker.code);
    retirementModuleDiff=Object.keys(targets.content.sources).filter(id=>targets.content.sources[id]!==priorContent.sources[id]);
    assert.deepEqual(retirementModuleDiff,['acquisition-owner','dev-b-authority','dev-d-accounting','dev-d-client',...(cd2?['dev-d-reconcile']:[]),
        'occurrence-provenance','ten-stage-collector'].map(name=>'src/'+name+'.js'));
}
const inputManifest = JSON.parse(read('manifest.json'));
const checkpointOnly = process.argv.includes('--checkpoint-only');
const manifest = checkpointOnly
    ? {...productionManifest(inputManifest), name: d9.manifestDiff.name.after}
    : JSON.parse(readArtifact(d9.out + '/manifest.json'));
assert.deepEqual({...manifest, name: inputManifest.name}, productionManifest(inputManifest));
assert.equal(hash(JSON.stringify(manifest, null, 2) + '\n'), d9.files['manifest.json']);
const endpoints = [...new Set(Object.values(targets).flatMap(({code}) =>
    [...code.matchAll(/\/youtubei\/v1\/[a-z_/]+\?prettyPrint=false/g)].map(match => match[0])))].sort();
assert.deepEqual(endpoints, d9.endpoints);

function verifyArtifact({out, files}, expected) {
    const base = path.join(artifactRoot, out);
    assert.ok(!fs.lstatSync(base).isSymbolicLink());
    const entries = fs.readdirSync(base, {recursive: true, withFileTypes: true});
    assert.ok(entries.every(entry => !entry.isSymbolicLink()));
    const sorted = entries.filter(entry => entry.isFile()).map(entry =>
        path.relative(base, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/')).sort();
    const actual = Object.fromEntries(sorted.map(name => [name, hash(readArtifact(out + '/' + name))]));
    assert.deepEqual(actual, files);
    assert.equal(hash(JSON.stringify(actual)), expected);
    return sorted.length;
}
const identityArtifact = proofLifecycle ? require('./d9r-identity-build-evidence.json') : null;
const preserved = Object.fromEntries(Object.entries(d9.preservedArtifactHashes).map(([name, expected]) =>
    [name, verifyArtifact(require('./' + name + '-build-evidence.json'), expected)]));
preserved.d9 = checkpointOnly ? 'NOT_CHECKED' :
    verifyArtifact({out: runtime.build.out, files: runtime.files}, runtime.build.artifactSha256);
const integrated = rendererMode ? require('./d9r-plus-build-evidence.json') : null;
if (integrated) {
    if (!b1) assert.deepEqual(bundles.worker, integrated.bundles.worker);
    preserved.d9rPlus = checkpointOnly ? 'NOT_CHECKED' : verifyArtifact(integrated, integrated.artifactSha256);
}
const rendererArtifact = identityMode ? require('./d9r-renderer-build-evidence.json') : null;
if (rendererArtifact) {
    if (!b1) assert.deepEqual(bundles.worker, rendererArtifact.bundles.worker);
    preserved.d9rRenderer = checkpointOnly ? 'NOT_CHECKED' : verifyArtifact(rendererArtifact, rendererArtifact.artifactSha256);
}
if (identityArtifact) {
    preserved.d9rIdentity = verifyArtifact(identityArtifact, identityArtifact.artifactSha256);
    if (!b1) assert.ok(Buffer.from(targets.worker.code).equals(readArtifact(identityArtifact.out + '/dist/worker.js')));
    assert.equal(Object.values(preserved).reduce((total, count) => total + count, 0), 156);
}

// Use the same deterministic DOM/Worker adapter as the D9 runtime smoke.
const adapterFile = fileURLToPath(new URL('./d8-smoke.cjs', import.meta.url));
const adapterSource = fs.readFileSync(adapterFile, 'utf8').replaceAll('\r\n', '\n');
const start = adapterSource.indexOf("const file = path.join(__dirname, 'host-shell-fixture.cjs');");
const end = adapterSource.indexOf('\n(async()=>{', start);
assert.ok(start >= 0 && end > start);
const adapter = new Module(adapterFile);
adapter.filename = adapterFile;
adapter.paths = Module._nodeModulePaths(path.dirname(adapterFile));
adapter._compile("const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')," +
    "vm=require('node:vm'),Module=require('node:module');\n" +
    adapterSource.slice(start, end) + '\nmodule.exports=withBundles;', adapterFile);
const sourceLifecycleArtifact = emitCapacityWait || emitB1 || b1r ? require('./d9r-source-lifecycle-build-evidence.json') : null;
if (sourceLifecycleArtifact) {
    preserved.sourceLifecycle = verifyArtifact(sourceLifecycleArtifact, sourceLifecycleArtifact.artifactSha256);
    if (emitCapacityWait) assert.ok(Buffer.from(targets.worker.code).equals(readArtifact(sourceLifecycleArtifact.out + '/dist/worker.js')));
}
const capacityArtifact = emitB1 || b1r ? require('./d9r-capacity-wait-build-evidence.json') : null;
if (capacityArtifact) {
    preserved.capacityWait = verifyArtifact(capacityArtifact, capacityArtifact.artifactSha256);
    assert.equal(Object.keys(preserved).length, 14);
}
if (b1Artifact) {
    preserved.b1 = verifyArtifact(b1Artifact, b1Artifact.artifactSha256);
    assert.equal(Object.keys(preserved).length, 15);
    assert.equal(Object.values(preserved).reduce((sum, count) => sum + count, 0), 195);
}
if (b1rArtifact) {
    preserved.b1r=verifyArtifact(b1rArtifact,b1rArtifact.artifactSha256);
    assert.equal(Object.keys(preserved).length,16);
    assert.equal(Object.values(preserved).reduce((sum,count)=>sum+count,0),208);
}
const previous = emitB1R ? b1Artifact :
    capacityArtifact ?? (emitCapacityWait ? sourceLifecycleArtifact : emitSourceLifecycle ? identityArtifact : emitIdentity ? rendererArtifact : emitRenderer ? integrated : d9);
const emitted = emitPlus || emitRenderer || emitIdentity || emitQualifiedLifecycle ? require('./d9r-plus-artifact.cjs').emit({
    root, targets, bundles, preserved, renderer: emitRenderer, identity: emitIdentity,
    artifactRoot, sourceLifecycle: emitSourceLifecycle, capacityWait: emitCapacityWait, b1: emitB1, b1r: emitB1R, verifyExisting,
    manifest: emitIdentity || emitRenderer || emitQualifiedLifecycle
        ? JSON.parse(readArtifact(previous.out + '/manifest.json')) : manifest,
    previousFiles: previous.files
}) : null;
if (emitB1) {
    const differences = Object.keys(emitted.evidence.files).filter(name =>
        emitted.evidence.files[name] !== capacityArtifact.files[name]);
    assert.deepEqual(differences, ['dist/content.js', 'dist/worker.js', 'manifest.json']);
}
const runShell = adapter.exports(emitted?.built ??
    {contentCode: targets.content.code, workerCode: targets.worker.code, manifest});
if(d10b0){
    const p2Content=b2Correction?d10Reader.createReader({...d10Options,d10cd3p2:true}):null;
    const p2Worker=b2Correction?d10Reader.createReader({...d10Options,d10cd3p2:true},true):null;
    const p2Targets = b2Correction ? {
        content:bundle('src/production-entry.js',id=>workerOnly.has(id)?original.read(id):
            source(id,p2Content)),
        worker:bundle('src/worker-entry.js',id=>source(id,p2Worker))
    } : targets;
    const a1r = d10b1ab ? d10Reader.createReader({...d10Options,d10b1ab:false,d10cd1:false,d10cd2:false,d10cd3ab:false,d10cd3abr:false,d10cd3p:false}) : reader;
    const stable = bundle('src/production-entry.js',id=>workerOnly.has(id)?original.read(id):source(id,a1r));
    const b1abDiff=Object.keys(p2Targets.content.sources).filter(id=>p2Targets.content.sources[id]!==stable.sources[id]);
    if(!cd2)assert.deepEqual(b1abDiff,d10b1ab?['acquisition-owner','dev-d-accounting','occurrence-provenance','ten-stage-collector'].map(name=>'src/'+name+'.js'):[]);
    assert.equal(hash(stable.code),'9b2a8b0aea3eda680ff1b024e4367d2200211cebd5f5edbba69218849893a77b');
    const ab = d10b1ab ? d10Reader.createReader({...d10Options,d10cd1:false,d10cd2:false,d10cd3ab:false,d10cd3abr:false,d10cd3p:false}) : null;
    const abStable = ab ? bundle('src/production-entry.js',id=>workerOnly.has(id)?original.read(id):source(id,ab)) : null;
    if(abStable)assert.equal(hash(abStable.code),'31a65408578adf95c1bb76b1a512a860001b2dc51014bdff2e0dfb86bdfc9415');
    const cd1Diff=cd1?Object.keys(p2Targets.content.sources).filter(id=>p2Targets.content.sources[id]!==abStable.sources[id]):[];
    if(!cd2)assert.deepEqual(cd1Diff,cd1?['src/acquisition-owner.js','src/dev-d-accounting.js']:[]);
    const priorCD1=cd2?d10Reader.createReader({...d10Options,d10cd2:false,d10cd3ab:false,d10cd3abr:false,d10cd3p:false}):null;
    const cd1Stable=priorCD1?bundle('src/production-entry.js',id=>workerOnly.has(id)?original.read(id):source(id,priorCD1)):null;
    if(cd1Stable)assert.equal(hash(cd1Stable.code),'4e2cba2ebbfd5ce83ed9f755ce5bbfdd161389511760eacffab742bc7f5fcb80');
    const cd2Diff=cd2?Object.keys(p2Targets.content.sources).filter(id=>p2Targets.content.sources[id]!==cd1Stable.sources[id]):[];
    assert.deepEqual(cd2Diff,cd2?['acquisition-owner','dev-b-authority','dev-d-accounting','dev-d-client',
        'dev-d-reconcile','occurrence-provenance','ten-stage-collector'].map(name=>'src/'+name+'.js'):[]);
    const priorCD2 = cd3ab ? {
        content: d10Reader.createReader({...d10Options,d10cd3ab:false,d10cd3abr:false,d10cd3p:false}),
        worker: d10Reader.createReader({...d10Options,d10cd3ab:false,d10cd3abr:false,d10cd3p:false},true)
    } : null;
    const cd3Diff={};
    if(priorCD2)for(const kind of ['content','worker']){
        const old=bundle('src/'+(kind==='worker'?'worker-entry':'production-entry')+'.js',
            id=>kind==='content'&&workerOnly.has(id)?original.read(id):source(id,priorCD2[kind]));
        assert.equal(hash(old.code),kind==='content'?'34cc150cba95d46ee0879d7d98de42fe0e95d3db6c6643e7af2bfb510cbae3e9':
            '32aab87acba447597b51a7f26c21a5089d4b6e6890a27c935c84c921cafad399');
        cd3Diff[kind]=Object.keys(p2Targets[kind].sources).filter(id=>p2Targets[kind].sources[id]!==old.sources[id]);
        assert.deepEqual(cd3Diff[kind],(kind==='content'?
            ['acquisition-owner','dev-b-authority','dev-d-accounting','dev-d-client','occurrence-provenance','ten-stage-collector']:
            ['dev-b-authority','persistent-store']).map(name=>'src/'+name+'.js'));
    }else assert.equal(bundles.worker.sha256,'32aab87acba447597b51a7f26c21a5089d4b6e6890a27c935c84c921cafad399');
    const independentDiff={}, priorAB={};
    if(cd3abr)for(const kind of ['content','worker']){
        const prior=d10Reader.createReader({...d10Options,d10cd3abr:false,d10cd3p:false},kind==='worker');
        const old=bundle('src/'+(kind==='worker'?'worker-entry':'production-entry')+'.js',
            id=>kind==='content'&&workerOnly.has(id)?original.read(id):source(id,prior));
        assert.equal(hash(old.code),kind==='content'?'a99a1a3136ee67e99f41090bec6e194f03902f6a2c050e323f0bb782b7f1f5e7':
            'b0e931db4241571b63ce03f52c7c2c638dcc9fd3c8415934966deb5798e18dd2');
        priorAB[kind]=old.code;
        independentDiff[kind]=Object.keys(p2Targets[kind].sources).filter(id=>p2Targets[kind].sources[id]!==old.sources[id]);
        assert.deepEqual(independentDiff[kind],cd3p&&kind==='content'?
            ['src/acquisition-owner.js','src/dev-b-authority.js',...(cd3p2?['src/dev-d-accounting.js']:[])]:['src/dev-b-authority.js']);
    }
    const pauseContinuityDiff={}, priorABR={};
    if(cd3p)for(const kind of ['content','worker']){
        const prior=d10Reader.createReader({...d10Options,d10cd3p:false},kind==='worker');
        const old=bundle('src/'+(kind==='worker'?'worker-entry':'production-entry')+'.js',
            id=>kind==='content'&&workerOnly.has(id)?original.read(id):source(id,prior));
        assert.equal(hash(old.code),kind==='content'?'6affe9e78ddd1b7275cf40bae09e2b21d569b8ab636828a2fb919342e4ea46d8':
            'a5f524b8e48276a6ea651b7a7061ea7bda9600b52103d3cd88ecd608a0d8d9f6');
        priorABR[kind]=old.code;
        pauseContinuityDiff[kind]=Object.keys(p2Targets[kind].sources).filter(id=>p2Targets[kind].sources[id]!==old.sources[id]);
        assert.deepEqual(pauseContinuityDiff[kind],kind==='content'?
            ['src/acquisition-owner.js',...(cd3p2?['src/dev-d-accounting.js']:[])]:[]);
    }
    let noEmissionPause=null, priorPauseShell=null;
    if(cd3p2){
        const prior=d10Reader.createReader(d10Options);
        const old=bundle('src/production-entry.js',id=>workerOnly.has(id)?original.read(id):source(id,prior));
        assert.equal(hash(old.code),'f0b21980c94fe27b7372b7b3b4439cb43b6aaf516944c777959d348aa17f50fe');
        assert.deepEqual(Object.keys(p2Targets.content.sources).filter(id=>p2Targets.content.sources[id]!==old.sources[id]),
            ['src/acquisition-owner.js','src/dev-d-accounting.js']);
        assert.equal(hash(p2Targets.worker.code),'a5f524b8e48276a6ea651b7a7061ea7bda9600b52103d3cd88ecd608a0d8d9f6');
        priorPauseShell=adapter.exports({contentCode:old.code,workerCode:targets.worker.code,manifest});
        if(b2Cadence){
            assert.equal(hash(p2Targets.content.code),'14df9be23ccacd3914e8122f1d35f1e7fb3ad42c8fc18f3e7a79a128f79b9d7d');
            const fixture=require('./d10-b2-cadence-fixture.cjs');
            if(modeTransition){
                assert.equal(bundles.content.sha256,'a8f1fd41fb6c6ba6b40c46fc006e878d60beb42cdca2e5736f1d990291b3f57f');
                assert.equal(bundles.worker.sha256,'4656446dd4b8736699ad64ac62cf1b2b0cbe766a3a70742d23ec4faa64e10961');
                const options={...d10Options,d10cd3p2:true,d10b2r:true,d10b2r2:true,d10c:true};
                const contentReader=d10Reader.createReader(options),workerReader=d10Reader.createReader(options,true);
                const content=bundle('src/production-entry.js',id=>workerOnly.has(id)?original.read(id):source(id,contentReader));
                const worker=bundle('src/worker-entry.js',id=>source(id,workerReader));
                const output={content,worker};
                const qualified=Object.fromEntries(Object.entries(output).map(([kind,compiled])=>{
                    assert.deepEqual(Object.keys(compiled.sources),Object.keys(targets[kind].sources));
                    const links=code=>JSON.parse(code.split('};const links=')[1].split(';const cache=')[0]);
                    assert.deepEqual(links(compiled.code),links(targets[kind].code));
                    return [kind,{modules:Object.keys(compiled.sources).length,sha256:hash(compiled.code),
                        diff:Object.keys(compiled.sources).filter(id=>compiled.sources[id]!==targets[kind].sources[id])}];
                }));
                assert.deepEqual(qualified.content.diff,['src/dev-b-authority.js','src/dev-d-client.js','src/dev-d-reconcile.js']);
                assert.deepEqual(qualified.worker.diff,['src/dev-b-authority.js']);
                if(hostDiscrimination){
                    assert.equal(qualified.content.sha256,'4ccb8c92993d12cde6879c0407703e2a86f66e08ca56228404b2646544434881');
                    assert.equal(qualified.worker.sha256,'de9d513c97cb8b045efffaec10a2a6a7e5d2de72e26736fc9e841560f776ca41');
                    const files=Object.fromEntries([...read('dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d10-integrated-build-evidence.md')
                        .toString().matchAll(/^\| `([^`]+)` \| `([0-9a-f]{64})` \|$/gm)].map(([,name,digest])=>[name,digest]));
                    const integratedD10={out:'build/d-secure-v1-d10-integrated-20261203',files};
                    const pin='737796fc8c4c4700f94ca113c69faa7581654d7823275999c1f47ab9d094dcc4';
                    const count=verifyArtifact(integratedD10,pin);
                    assert.equal(count,13);
                    const fixture=require('./d10-r-discrimination-fixture.cjs');
                    let observations, correction;
                    if(r1){
                        const fixedOptions={...options,d10r1:true};
                        function compose(profile){
                            const contentSource=d10Reader.createReader(profile),workerSource=d10Reader.createReader(profile,true);
                            return {
                                content:bundle('src/production-entry.js',id=>workerOnly.has(id)?original.read(id):source(id,contentSource)),
                                worker:bundle('src/worker-entry.js',id=>source(id,workerSource))
                            };
                        }
                        const r1Output=compose(fixedOptions);
                        assert.equal(hash(r1Output.content.code),'a95f40ed655f2d2bb5b9c76881b2ded5a88e6ccaaff96646648131463cab878d');
                        assert.equal(hash(r1Output.worker.code),'0323ca2b5ff98d4b69e0777da05cf680f1a01a49df15154f8a85326722e7925c');
                        const fixed=r2?compose({...fixedOptions,d10r2:true}):r1Output;
                        correction=Object.fromEntries(Object.entries(fixed).map(([kind,compiled])=>{
                            const before=(r2?r1Output:output)[kind];
                            const graph=code=>JSON.parse(code.split('};const links=')[1].split(';const cache=')[0]);
                            assert.deepEqual(Object.keys(compiled.sources),Object.keys(before.sources));
                            assert.deepEqual(graph(compiled.code),graph(before.code));
                            return [kind,{modules:Object.keys(compiled.sources).length,sha256:hash(compiled.code),
                                diff:Object.keys(compiled.sources).filter(id=>compiled.sources[id]!==before.sources[id])}];
                        }));
                        assert.deepEqual(correction.content.diff.sort(),r2?[
                            'src/acquisition-owner.js','src/dev-b-authority.js','src/dev-d-accounting.js','src/dev-d-client.js',
                            'src/dev-d-reconcile.js','src/occurrence-provenance.js','src/ten-stage-collector.js'
                        ]:['src/acquisition-owner.js','src/dev-b-authority.js','src/dev-d-reconcile.js']);
                        assert.deepEqual(correction.worker.diff,['src/dev-b-authority.js']);
                        if(r3){
                            const test=require('./d10-r3-ab-fixture.cjs');
                            const emitter=require('./d9r-plus-artifact.cjs');
                            const h2Reference=compose({...fixedOptions,d10r2:true,d10h2:true});
                            const profiles={d10r2:emitter.d10r2Profile,h2:emitter.h2Profile};
                            for(const [name,compiled] of Object.entries({d10r2:fixed,h2:h2Reference})){
                                for(const [side,bundle] of Object.entries(compiled)){
                                    assert.equal(hash(bundle.code),profiles[name][side].sha256);
                                    assert.equal(Object.keys(bundle.sources).length,profiles[name][side].modules);
                                }
                            }
                            const maps=['d10-r2-integrated-build-evidence.md','d10-r2-h2-diagnostics-evidence.md'];
                            const prior=Object.fromEntries(Object.entries(profiles).map(([key,profile],index)=>{
                                const evidence=fs.readFileSync(path.join(root, 'dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1',maps[index]),'utf8');
                                const files=Object.fromEntries([...evidence.matchAll(/^\| `([^`]+)` \| `([0-9a-f]{64})` \|$/gm)].map(([,name,digest])=>[name,digest]));
                                return [key,{out:profile.out,files,digest:index===0?profiles.h2.priorAggregate:'25ca9830b3ebf1c074cf08ded79aaa88b5ac5ac9104c02a3447e3ff1daeeb8e5'}];
                            }));
                            const verifyPrior=()=>{
                                for(const row of Object.values(prior))assert.equal(verifyArtifact(row,row.digest),13);
                                verifyPreserved();
                            };
                            verifyPrior();
                            const input={contentCode:fixed.content.code,workerCode:fixed.worker.code,manifest};
                            if(qualifyD10R3||r4h1){
                                const b2=require('./d10-r3-b2-fixture.cjs');
                                const h2bFiles=Object.fromEntries([
                                    ...read('dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d10-r3-h2b-diagnostics-evidence.md')
                                        .toString().matchAll(/^\| \x60([^\x60]+)\x60 \| \x60([0-9a-f]{64})\x60 \|$/gm)
                                ].map(([,name,digest])=>[name,digest]));
                                const h2b={out:'build/d-secure-v1-d10-r2-h2b-diagnostics-20261204', files:h2bFiles};
                                const h2bPin='5286d48568b073e1be9fad3e7047a7d009cd543ece13ab4acddd2418e5d79b9f';
                                assert.equal(verifyArtifact(h2b,h2bPin),13);
                                const profile=emitter.d10r3Profile;
                                const r3a=compose({...fixedOptions,d10r2:true,d10r3:true});
                                assert.equal(hash(r3a.content.code),'610003bc933851c65a31e3fc7f17cdb90d6e22a5b3a00e364f52170c065f3d48');
                                assert.equal(hash(r3a.worker.code),profile.worker.sha256);
                                const integrated=compose({...fixedOptions,d10r2:true,d10r3:true,d10r3b2:true,d10r3b2Drain:true});
                                const bundles={};
                                const graph=code=>JSON.parse(code.split('};const links=')[1].split(';const cache=')[0]);
                                for(const [side,compiled] of Object.entries(integrated)){
                                    assert.deepEqual(graph(compiled.code),graph(fixed[side].code));
                                    assert.deepEqual(Object.keys(compiled.sources),Object.keys(fixed[side].sources));
                                    bundles[side]={modules:Object.keys(compiled.sources).length,sha256:hash(compiled.code)};
                                    assert.deepEqual(bundles[side],profile[side]);
                                    assert.doesNotMatch(compiled.code,/H2_REPLAY_TERMINAL|H2_TARGET_RELATION|H2B_|capacityFixture|r3ForceMissing|b2Removal|r3Observe/);
                                }
                                assert.equal(integrated.worker.code,r3a.worker.code);
                                const endpointsFrom=build=>[...new Set(Object.values(build).flatMap(({code})=>
                                    [...code.matchAll(/\/youtubei\/v1\/[a-z_/]+\?prettyPrint=false/g)].map(row=>row[0])))].sort();
                                assert.deepEqual(endpointsFrom(integrated),endpointsFrom(fixed));
                                const priorManifest=JSON.parse(readArtifact(prior.d10r2.out+'/manifest.json'));
                                const preservedR3={...preserved,d10:count,d10r2:13,h2:13,h2b:13};
                                assert.equal(Object.keys(preservedR3).length,20);
                                if(r4h1){
                                    const r3Files=Object.fromEntries([
                                        ...read('dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d10-r3-integrated-build-evidence.md')
                                            .toString().matchAll(/^\| \x60([^\x60]+)\x60 \| \x60([0-9a-f]{64})\x60 \|$/gm)
                                    ].map(([,name,digest])=>[name,digest]));
                                    const profile=emitter.r4h1Profile, base={out:emitter.d10r3Profile.out,files:r3Files};
                                    assert.equal(verifyArtifact(base,profile.priorAggregate),13);
                                    const r3Options={...fixedOptions,d10r2:true,d10r3:true,d10r3b2:true,d10r3b2Drain:true};
                                    const h1Options={...r3Options,d10r4h1:true};
                                    const qualified=compose(h1Options);
                                    assert.equal(qualified.worker.code,integrated.worker.code);
                                    assert.deepEqual(qualified.worker.sources,integrated.worker.sources);
                                    assert.deepEqual(graph(qualified.content.code),graph(integrated.content.code));
                                    assert.deepEqual(Object.keys(qualified.content.sources),Object.keys(integrated.content.sources));
                                    assert.deepEqual(endpointsFrom(qualified),endpointsFrom(integrated));
                                    const overlay=require('./d10-r4-h1-overlay.cjs'), patches=new Map();
                                    overlay.applyContent((name,changes)=>patches.set('src/'+name+'.js',changes));
                                    const sourceDiff=Object.keys(qualified.content.sources).filter(name=>qualified.content.sources[name]!==integrated.content.sources[name]).sort();
                                    assert.deepEqual(sourceDiff,[...patches.keys()].sort());
                                    const r3Reader=d10Reader.createReader(r3Options), h1Reader=d10Reader.createReader(h1Options);
                                    for(const [name,changes] of patches){
                                        let source=h1Reader.read(name);
                                        for(const [from,to] of changes.slice().reverse()){
                                            assert.equal(source.split(to).length,2,name+': '+from);
                                            source=source.replace(to,()=>from);
                                        }
                                        assert.equal(source,r3Reader.read(name).replaceAll('\r\n','\n'),name);
                                    }
                                    assert.doesNotMatch(qualified.content.code,/H2_REPLAY_TERMINAL|H2_TARGET_RELATION|H2B_|globalThis\.r4|capacityFixture|r3ForceMissing|captureFixtureOwner/);
                                    assert.equal(qualified.content.code.match(/D_REMOTE_IMAGES_DISABLED/g)?.length,3);
                                    assert.match(qualified.content.code,/devDenyImages:\s*privateBridge\?\.devIsSuccessor === true/);
                                    const pinned=Object.fromEntries(Object.entries(qualified).map(([side,item])=>
                                        [side,{modules:Object.keys(item.sources).length,sha256:hash(item.code)}]));
                                    assert.deepEqual(pinned,{content:profile.content,worker:profile.worker});
                                    const originalManifest=JSON.parse(readArtifact(base.out+'/manifest.json'));
                                    const reference={contentCode:readArtifact(base.out+'/dist/content.js').toString('utf8'),
                                        workerCode:readArtifact(base.out+'/dist/worker.js').toString('utf8'),manifest:originalManifest};
                                    assert.equal(reference.contentCode,integrated.content.code);
                                    assert.equal(reference.workerCode,qualified.worker.code);
                                    if(uiA2R){
                                        const candidate=compose({...h1Options,d10r4uia2r:true});
                                        assert.equal(candidate.worker.code,qualified.worker.code);
                                        assert.deepEqual(graph(candidate.content.code),graph(qualified.content.code));
                                        assert.deepEqual(endpointsFrom(candidate),endpointsFrom(qualified));
                                        const h1Files=Object.fromEntries([
                                            ...read('dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d10-r4-h1-diagnostics-evidence.md')
                                                .toString().matchAll(/^\| \x60([^\x60]+)\x60 \| \x60([0-9a-f]{64})\x60 \|$/gm)
                                        ].map(([,name,digest])=>[name,digest]));
                                        const h1Base={out:profile.out,files:h1Files};
                                        const h1Pin='91b3a83e71531ab27cbbd79eaec24648e1208ec85533af65702253e3fb66f838';
                                        assert.equal(verifyArtifact(h1Base,h1Pin),13);
                                        const manifest=JSON.parse(readArtifact(h1Base.out+'/manifest.json'));
                                        const candidateBuilt={contentCode:candidate.content.code,workerCode:candidate.worker.code,manifest};
                                        const h1Built={contentCode:readArtifact(h1Base.out+'/dist/content.js').toString('utf8'),
                                            workerCode:readArtifact(h1Base.out+'/dist/worker.js').toString('utf8'),manifest};
                                        const changedModules=Object.keys(candidate.content.sources).filter(name=>
                                            candidate.content.sources[name]!==qualified.content.sources[name]).sort();
                                        assert.deepEqual(changedModules,['src/dev-d-client.js','src/production-content.js',
                                            'src/production-entry.js','src/youtube-chat.js']);
                                        assert.doesNotMatch(candidate.content.code,/fixtureCaptureUI|captureEffects|r3ForceMissing|H2_TARGET_RELATION/);
                                        const bundles=Object.fromEntries(Object.entries(candidate).map(([side,item])=>
                                            [side,{modules:Object.keys(item.sources).length,sha256:hash(item.code)}]));
                                        if(ra2){
                                            const next=compose({...h1Options,d10r4uia2r:true,d10r4ra2:true});
                                            const graphOf=code=>JSON.parse(code.split('};const links=')[1].split(';const cache=')[0]);
                                            const moduleDiff={};
                                            for(const side of ['content','worker']){
                                                assert.deepEqual(graphOf(next[side].code),graphOf(candidate[side].code));
                                                assert.deepEqual(Object.keys(next[side].sources),Object.keys(candidate[side].sources));
                                                moduleDiff[side]=Object.keys(next[side].sources).filter(name=>
                                                    next[side].sources[name]!==candidate[side].sources[name]).sort();
                                            }
                                            assert.deepEqual(moduleDiff.content,['src/dev-b-authority.js','src/dev-d-client.js','src/dev-d-reconcile.js']);
                                            assert.deepEqual(moduleDiff.worker,['src/dev-b-authority.js','src/persistent-store.js']);
                                            assert.deepEqual(endpointsFrom(next),endpointsFrom(candidate));
                                            const {out:uiFile}=emitter.r4uia2rProfile;
                                            const uiFiles=Object.fromEntries([...fs.readFileSync(new URL('./d10-r4-ui-a2-r-evidence.md',import.meta.url),'utf8')
                                                .matchAll(/^\| \x60([^\x60]+)\x60 \| \x60([0-9a-f]{64})\x60 \|$/gm)]
                                                .map(([,name,digest])=>[name,digest]));
                                            const preservedUI=()=>verifyArtifact({out:uiFile,files:uiFiles},emitter.r4ra2Profile.priorAggregate);
                                            assert.equal(preservedUI(),13);
                                            const disk={contentCode:readArtifact(uiFile+'/dist/content.js').toString('utf8'),
                                                workerCode:readArtifact(uiFile+'/dist/worker.js').toString('utf8'),
                                                manifest:JSON.parse(readArtifact(uiFile+'/manifest.json'))};
                                            assert.equal(disk.contentCode,candidateBuilt.contentCode);
                                            assert.equal(disk.workerCode,candidateBuilt.workerCode);
                                            if(ra2r){
                                                const referenceFiles=Object.fromEntries([...fs.readFileSync(new URL('./d10-r4-r-a2-evidence.md',import.meta.url),'utf8')
                                                    .matchAll(/^\| \x60([^\x60]+)\x60 \| \x60([0-9a-f]{64})\x60 \|$/gm)]
                                                    .map(([,name,digest])=>[name,digest]));
                                                const referenceDir=emitter.r4ra2Profile.out;
                                                const preserveRA2=()=>verifyArtifact({out:referenceDir,files:referenceFiles},
                                                    '67abba3a9aa38023bc1e893e8f53ccfee9de6130edcdb2194e61d6f80c5d8559');
                                                assert.equal(preserveRA2(),13);
                                                const reference={contentCode:readArtifact(referenceDir+'/dist/content.js').toString('utf8'),
                                                    workerCode:readArtifact(referenceDir+'/dist/worker.js').toString('utf8'),
                                                    manifest:JSON.parse(readArtifact(referenceDir+'/manifest.json'))};
                                                assert.equal(reference.contentCode,next.content.code);
                                                assert.equal(reference.workerCode,next.worker.code);
                                                const corrected=compose({...h1Options,d10r4uia2r:true,d10r4ra2:true,d10r4ra2r:true});
                                                assert.equal(corrected.content.code,reference.contentCode);
                                                assert.deepEqual(graphOf(corrected.worker.code),graphOf(next.worker.code));
                                                assert.deepEqual(endpointsFrom(corrected),endpointsFrom(next));
                                                assert.deepEqual(Object.keys(corrected.worker.sources).filter(name=>
                                                    corrected.worker.sources[name]!==next.worker.sources[name]).sort(),
                                                    ['src/bootstrap-coordinator.js','src/dev-b-authority.js']);
                                                const fixed={contentCode:corrected.content.code,workerCode:corrected.worker.code,manifest:reference.manifest};
                                                if(redRA3||ra3){
                                                    const outputRoot=emitter.r4ra2rProfile.out;
                                                    const outputHash='8657496df8d33e9d67ddf8c05b66d1f3768b211c8352d794fb9ff387609d16a2';
                                                    const previousFiles=Object.fromEntries([...fs.readFileSync(new URL('./d10-r4-r-a2-r-evidence.md',import.meta.url),'utf8')
                                                        .matchAll(/^\| \x60([^\x60]+)\x60 \| \x60([0-9a-f]{64})\x60 \|$/gm)]
                                                        .map(([,name,digest])=>[name,digest]));
                                                    const preserveRA2R=()=>verifyArtifact({out:outputRoot,files:previousFiles},outputHash);
                                                    assert.equal(preserveRA2R(),13);
                                                    const r={contentCode:readArtifact(outputRoot+'/dist/content.js').toString('utf8'),
                                                        workerCode:readArtifact(outputRoot+'/dist/worker.js').toString('utf8'),
                                                        manifest:JSON.parse(readArtifact(outputRoot+'/manifest.json'))};
                                                    assert.equal(r.contentCode,fixed.contentCode);
                                                    assert.equal(r.workerCode,fixed.workerCode);
                                                    const fixture=require('./d10-r4-r-a3-fixture.cjs');
                                                    if(redRA3){
                                                        console.log(JSON.stringify(await fixture.red(r,adapter)));
                                                        process.exit(0);
                                                    }
                                                    const ready=compose({...h1Options,d10r4uia2r:true,d10r4ra2:true,d10r4ra2r:true,d10r4ra3:true});
                                                    assert.equal(ready.worker.code,r.workerCode);
                                                    assert.deepEqual(graphOf(ready.content.code),graphOf(corrected.content.code));
                                                    assert.deepEqual(endpointsFrom(ready),endpointsFrom(corrected));
                                                    assert.deepEqual(Object.keys(ready.content.sources).filter(name=>
                                                        ready.content.sources[name]!==corrected.content.sources[name]),['src/dev-d-reconcile.js']);
                                                    const built={contentCode:ready.content.code,workerCode:ready.worker.code,manifest:r.manifest};
                                                    if(rAuth1A){
                                                        const priorDir='build/d-secure-v1-d10-r4-r-a3-20261206';
                                                        const known=Object.fromEntries([...fs.readFileSync(new URL('./d10-r4-r-a3-evidence.md',import.meta.url),'utf8')
                                                            .matchAll(/^\| \x60([^\x60]+)\x60 \| \x60([0-9a-f]{64})\x60 \|$/gm)]
                                                            .map(([,name,digest])=>[name,digest]));
                                                        const verifyRA3Prior=()=>verifyArtifact({out:priorDir,files:known},
                                                            '40f4978783ecd77f3990b0cf1b0455c034a5300ea86f1b727b1d04d290ff01f5');
                                                        assert.equal(verifyRA3Prior(),13);
                                                        const priorBuilt={contentCode:readArtifact(priorDir+'/dist/content.js').toString('utf8'),
                                                            workerCode:readArtifact(priorDir+'/dist/worker.js').toString('utf8'),
                                                            manifest:JSON.parse(readArtifact(priorDir+'/manifest.json'))};
                                                        assert.equal(priorBuilt.contentCode,built.contentCode);
                                                        assert.equal(priorBuilt.workerCode,built.workerCode);
                                                        const auth=compose({...h1Options,d10r4uia2r:true,d10r4ra2:true,
                                                            d10r4ra2r:true,d10r4ra3:true,d10r4rauth1a:true});
                                                        assert.equal(auth.worker.code,priorBuilt.workerCode);
                                                        assert.deepEqual(graphOf(auth.content.code),graphOf(ready.content.code));
                                                        assert.deepEqual(endpointsFrom(auth),endpointsFrom(ready));
                                                        assert.deepEqual(Object.keys(auth.content.sources).filter(name=>
                                                            auth.content.sources[name]!==ready.content.sources[name]).sort(),
                                                            ['src/acquisition-owner.js','src/dev-b-authority.js']);
                                                        const input={contentCode:auth.content.code,workerCode:auth.worker.code,manifest:priorBuilt.manifest};
                                                        if(gen2RI){
                                                            const refPath='build/d-secure-v1-d10-r4-r-auth1-a-20261208';
                                                            const previousFiles=Object.fromEntries([...fs.readFileSync(new URL('./d10-r-auth1-a-evidence.md',import.meta.url),'utf8')
                                                                .matchAll(/^\| \x60([^\x60]+)\x60 \| \x60([0-9a-f]{64})\x60 \|$/gm)]
                                                                .map(([,name,digest])=>[name,digest]));
                                                            const priorDigest='5bed4bdada149a20db3d5ec61b502982837f32f4b412b47a7f9835e52ad00e47';
                                                            const verifyPriorAuth=()=>verifyArtifact({out:refPath,files:previousFiles},priorDigest);
                                                            assert.equal(verifyPriorAuth(),13);
                                                            const ref={contentCode:readArtifact(refPath+'/dist/content.js').toString('utf8'),
                                                                workerCode:readArtifact(refPath+'/dist/worker.js').toString('utf8'),
                                                                manifest:JSON.parse(readArtifact(refPath+'/manifest.json'))};
                                                            assert.equal(ref.contentCode,input.contentCode);
                                                            assert.equal(ref.workerCode,input.workerCode);
                                                            const gen=compose({...h1Options,d10r4uia2r:true,d10r4ra2:true,
                                                                d10r4ra2r:true,d10r4ra3:true,d10r4rauth1a:true,d10r4gen2ri:true});
                                                            const moduleDiff={};
                                                            for(const side of ['content','worker']){
                                                                assert.deepEqual(graphOf(gen[side].code),graphOf(auth[side].code));
                                                                moduleDiff[side]=Object.keys(gen[side].sources).filter(name=>
                                                                    gen[side].sources[name]!==auth[side].sources[name]).sort();
                                                            }
                                                            assert.deepEqual(moduleDiff,{content:['src/dev-b-authority.js','src/dev-d-reconcile.js'],
                                                                worker:['src/dev-b-authority.js','src/persistent-store.js']});
                                                            assert.deepEqual(endpointsFrom(gen),endpointsFrom(auth));
                                                            const builtGen={contentCode:gen.content.code,workerCode:gen.worker.code,manifest:ref.manifest};
                                                            const pins=Object.fromEntries(Object.entries(gen).map(([side,item])=>
                                                                [side,{modules:Object.keys(item.sources).length,sha256:hash(item.code)}]));
                                                            if(f1I){
                                                                const fixed='build/d-secure-v1-d10-r4-r-gen2-r-i-20261208';
                                                                const fixedFiles=Object.fromEntries([...fs.readFileSync(
                                                                    new URL('./d10-r4-r-gen2-r-i-evidence.md',import.meta.url),'utf8')
                                                                    .matchAll(/^\| \x60([^\x60]+)\x60 \| \x60([0-9a-f]{64})\x60 \|$/gm)]
                                                                    .map(([,name,digest])=>[name,digest]));
                                                                const verifyFixed=()=>assert.equal(verifyArtifact({out:fixed,files:fixedFiles},
                                                                    'd28057a484d0d716041ec51a94196528baf967df346557616ea189bb44e303ca'),13);
                                                                verifyFixed();
                                                                const baseline={contentCode:readArtifact(fixed+'/dist/content.js').toString('utf8'),
                                                                    workerCode:readArtifact(fixed+'/dist/worker.js').toString('utf8'),
                                                                    manifest:JSON.parse(readArtifact(fixed+'/manifest.json'))};
                                                                assert.equal(baseline.contentCode,gen.content.code);
                                                                assert.equal(baseline.workerCode,gen.worker.code);
                                                                const output=compose({...h1Options,d10r4uia2r:true,d10r4ra2:true,
                                                                    d10r4ra2r:true,d10r4ra3:true,d10r4rauth1a:true,d10r4gen2ri:true,d10r4gen2f1i:true});
                                                                const diff={};
                                                                for(const side of ['content','worker']){
                                                                    assert.deepEqual(graphOf(output[side].code),graphOf(gen[side].code));
                                                                    diff[side]=Object.keys(output[side].sources).filter(name=>
                                                                        output[side].sources[name]!==gen[side].sources[name]).sort();
                                                                    assert.doesNotMatch(output[side].code,/fixtureAck|fixtureF1|fixtureRejectBootstrap|fixtureBoundary/);
                                                                }
                                                                assert.deepEqual(diff,{content:['src/dev-b-authority.js','src/dev-d-client.js','src/dev-d-reconcile.js','src/production-content.js'],
                                                                    worker:['src/dev-b-authority.js']});
                                                                assert.deepEqual(endpointsFrom(output),endpointsFrom(gen));
                                                                const pinned=Object.fromEntries(Object.entries(output).map(([side,item])=>
                                                                    [side,{modules:Object.keys(item.sources).length,sha256:hash(item.code)}]));
                                                                const focus=require('./d10-r4-r-gen2-f1-i-fixture.cjs');
                                                                const built={...baseline,contentCode:output.content.code,workerCode:output.worker.code};
                                                                const h2Fixed='build/d-secure-v1-d10-r4-h2-corr-20261208';
                                                                const h2Files=Object.fromEntries([...fs.readFileSync(
                                                                    new URL('./d10-r4-h2-corr-evidence.md',import.meta.url),'utf8')
                                                                    .matchAll(/^\| \x60([^\x60]+)\x60 \| \x60([0-9a-f]{64})\x60 \|$/gm)]
                                                                    .map(([,name,digest])=>[name,digest]));
                                                                const verifyH2Fixed=()=>assert.equal(verifyArtifact({out:h2Fixed,files:h2Files},
                                                                    '1885f4037878dc4d9e2885458c7b84d7503fb55e406171658e60608f02168e2c'),13);
                                                                verifyH2Fixed();
                                                                const results=verifyF1I?null:await focus.verify(built,baseline,adapter);
                                                                const regression=verifyF1I?null:{
                                                                    gen2:await require('./d10-r4-r-gen2-r-i-fixture.cjs').verify(built,ref,adapter),
                                                                    ui:await require('./d10-r4-ui-a2-r-fixture.cjs').verify(built,adapter,h1Built),
                                                                    ad:await require('./d10-r-auth1-a-fixture.cjs').verify(built,r,adapter)
                                                                };
                                                                const emitted=emitF1I||verifyF1I?emitter.emit({root,artifactRoot,targets:output,
                                                                    bundles:pinned,manifest:baseline.manifest,previousFiles:fixedFiles,
                                                                    preserved:{...preservedR3,r3:13,h1:13,uiA2R:13,ra2:13,ra2r:13,ra3:13,auth:13,gen2:13,h2corr:13},
                                                                    r4f1i:true,verifyExisting:verifyF1I}):null;
                                                                if(emitted){
                                                                    assert.equal(emitted.built.contentCode,built.contentCode);
                                                                    assert.equal(emitted.built.workerCode,built.workerCode);
                                                                    emitted.readback();
                                                                }
                                                                verifyFixed();verifyH2Fixed();
                                                                console.log(JSON.stringify({diff,pinned,results,regression:regression&&{
                                                                    gen2Cases:Object.keys(regression.gen2.cases),ledger:regression.gen2.ledger,ui:true,ad:true
                                                                },artifact:emitted?.evidence}));
                                                                process.exit(0);
                                                            }
                                                            if(h2Corr){
                                                                const fixed='build/d-secure-v1-d10-r4-r-gen2-r-i-20261208';
                                                                const fixedFiles=Object.fromEntries([...fs.readFileSync(
                                                                    new URL('./d10-r4-r-gen2-r-i-evidence.md',import.meta.url),'utf8')
                                                                    .matchAll(/^\| \x60([^\x60]+)\x60 \| \x60([0-9a-f]{64})\x60 \|$/gm)]
                                                                    .map(([,name,digest])=>[name,digest]));
                                                                const verifyFixed=()=>assert.equal(verifyArtifact({out:fixed,files:fixedFiles},
                                                                    'd28057a484d0d716041ec51a94196528baf967df346557616ea189bb44e303ca'),13);
                                                                verifyFixed();
                                                                const baseline={contentCode:readArtifact(fixed+'/dist/content.js').toString('utf8'),
                                                                    workerCode:readArtifact(fixed+'/dist/worker.js').toString('utf8'),
                                                                    manifest:JSON.parse(readArtifact(fixed+'/manifest.json'))};
                                                                assert.equal(baseline.contentCode,gen.content.code);
                                                                assert.equal(baseline.workerCode,gen.worker.code);
                                                                const diagnostic=compose({...h1Options,d10r4uia2r:true,d10r4ra2:true,
                                                                    d10r4ra2r:true,d10r4ra3:true,d10r4rauth1a:true,d10r4gen2ri:true,d10r4h2corr:true});
                                                                const diff={};
                                                                for(const side of ['content','worker']){
                                                                    assert.deepEqual(graphOf(diagnostic[side].code),graphOf(gen[side].code));
                                                                    diff[side]=Object.keys(diagnostic[side].sources).filter(name=>
                                                                        diagnostic[side].sources[name]!==gen[side].sources[name]).sort();
                                                                }
                                                                assert.deepEqual(diff,{content:['src/d1-console.js','src/dev-b-authority.js','src/dev-d-client.js','src/dev-d-reconcile.js'],
                                                                    worker:['src/d1-console.js','src/dev-b-authority.js','src/persistent-store.js']});
                                                                assert.deepEqual(endpointsFrom(diagnostic),endpointsFrom(gen));
                                                                const built={...baseline,contentCode:diagnostic.content.code,workerCode:diagnostic.worker.code};
                                                                const focus=require('./d10-r4-h2-corr-fixture.cjs');
                                                                const results=verifyH2Corr?null:await focus.verify(built,baseline,adapter);
                                                                const regression=verifyH2Corr?null:{
                                                                    gen2:await require('./d10-r4-r-gen2-r-i-fixture.cjs').verify(built,ref,adapter),
                                                                    r3:await require('./d10-r-discrimination-fixture.cjs')
                                                                        .crossTarget(adapter.exports(built),'lag',true,null,{fromReplay:true,toReplay:true}),
                                                                    ui:await require('./d10-r4-ui-a2-r-fixture.cjs').verify(built,adapter,h1Built),
                                                                    ad:await require('./d10-r-auth1-a-fixture.cjs').verify(built,r,adapter),
                                                                    pause:await require('./d10-b1-cd3-p-fixture.cjs').retained(adapter.exports(built))
                                                                };
                                                                const pinned=Object.fromEntries(Object.entries(diagnostic).map(([side,item])=>
                                                                    [side,{modules:Object.keys(item.sources).length,sha256:hash(item.code)}]));
                                                                const emitted=emitH2Corr||verifyH2Corr?emitter.emit({root,artifactRoot,targets:diagnostic,
                                                                    bundles:pinned,manifest:baseline.manifest,previousFiles:fixedFiles,
                                                                    preserved:{...preservedR3,r3:13,h1:13,uiA2R:13,ra2:13,ra2r:13,ra3:13,auth:13,gen2:13},
                                                                    r4h2corr:true,verifyExisting:verifyH2Corr}):null;
                                                                if(emitted){
                                                                    assert.equal(emitted.built.contentCode,built.contentCode);
                                                                    assert.equal(emitted.built.workerCode,built.workerCode);
                                                                    emitted.readback();
                                                                }
                                                                verifyFixed();
                                                                console.log(JSON.stringify({diff,results,regression:regression&&{
                                                                    gen2Cases:Object.keys(regression.gen2.cases),r3:true,ui:true,ad:true,pause:true
                                                                },pinned,artifact:emitted?.evidence}));
                                                                process.exit(0);
                                                            }
                                                            const focused=verifyGen2RI?null:await require('./d10-r4-r-gen2-r-i-fixture.cjs').verify(builtGen,ref,adapter);
                                                            const regression=verifyGen2RI?null:{
                                                                ra3:await require('./d10-r4-r-a3-fixture.cjs').verify(builtGen,r,adapter),
                                                                ui:await require('./d10-r4-ui-a2-r-fixture.cjs').verify(builtGen,adapter,h1Built),
                                                                r3:await require('./d10-r-discrimination-fixture.cjs').crossTarget(adapter.exports(builtGen),'lag',true,null,{fromReplay:true,toReplay:true}),
                                                                mode:await require('./d10-c2-c3-fixture.cjs').positive(adapter.exports(builtGen)),
                                                                auth:await require('./d10-r-auth1-a-fixture.cjs').verify(builtGen,r,adapter),
                                                                pause:await require('./d10-b1-cd3-p-fixture.cjs').retained(adapter.exports(builtGen))
                                                            };
                                                            const output=emitGen2RI||verifyGen2RI?emitter.emit({root,artifactRoot,targets:gen,bundles:pins,
                                                                manifest:ref.manifest,previousFiles,preserved:{...preservedR3,r3:13,h1:13,uiA2R:13,
                                                                    ra2:13,ra2r:13,ra3:13,auth:13},
                                                                r4gen2ri:true,verifyExisting:verifyGen2RI}):null;
                                                            if(output){
                                                                assert.equal(output.built.contentCode,builtGen.contentCode);
                                                                assert.equal(output.built.workerCode,builtGen.workerCode);
                                                                output.readback();
                                                            }
                                                            verifyPrior();
                                                            assert.equal(verifyArtifact(h2b,h2bPin),13);
                                                            assert.equal(verifyArtifact(base,profile.priorAggregate),13);
                                                            assert.equal(verifyArtifact(h1Base,h1Pin),13);
                                                            assert.equal(preservedUI(),13);
                                                            assert.equal(preserveRA2(),13);
                                                            assert.equal(preserveRA2R(),13);
                                                            assert.equal(verifyRA3Prior(),13);
                                                            assert.equal(verifyPriorAuth(),13);
                                                            console.log(JSON.stringify({focused,regression,pins,moduleDiff,artifact:output?.evidence}));
                                                            process.exit(0);
                                                        }
                                                        const pins=Object.fromEntries(Object.entries(auth).map(([side,item])=>
                                                            [side,{modules:Object.keys(item.sources).length,sha256:hash(item.code)}]));
                                                        const focused=verifyRAuth1A?null:await require('./d10-r-auth1-a-fixture.cjs').verify(input,priorBuilt,adapter);
                                                        const regression=verifyRAuth1A?null:{
                                                            discovery:await fixture.early(adapter.exports(input),true,true),
                                                            ui:await require('./d10-r4-ui-a2-r-fixture.cjs').verify(input,adapter,h1Built),
                                                            pause:await require('./d10-b1-cd3-p-fixture.cjs').retained(adapter.exports(input))
                                                        };
                                                        const output=emitRAuth1A||verifyRAuth1A?emitter.emit({root,artifactRoot,targets:auth,bundles:pins,
                                                            manifest:priorBuilt.manifest,previousFiles:known,
                                                            preserved:{...preservedR3,r3:13,h1:13,uiA2R:13,ra2:13,ra2r:13,ra3:13},
                                                            r4rauth1a:true,verifyExisting:verifyRAuth1A}):null;
                                                        if(output){
                                                            assert.equal(output.built.contentCode,input.contentCode);
                                                            assert.equal(output.built.workerCode,input.workerCode);
                                                            output.readback();
                                                        }
                                                        verifyPrior();
                                                        assert.equal(verifyArtifact(h2b,h2bPin),13);
                                                        assert.equal(verifyArtifact(base,profile.priorAggregate),13);
                                                        assert.equal(verifyArtifact(h1Base,h1Pin),13);
                                                        assert.equal(preservedUI(),13);
                                                        assert.equal(preserveRA2(),13);
                                                        assert.equal(preserveRA2R(),13);
                                                        assert.equal(verifyRA3Prior(),13);
                                                        console.log(JSON.stringify({focused,regression,pins,artifact:output?.evidence}));
                                                        process.exit(0);
                                                    }
                                                    const pins=Object.fromEntries(Object.entries(ready).map(([side,item])=>
                                                        [side,{modules:Object.keys(item.sources).length,sha256:hash(item.code)}]));
                                                    const focused=verifyRA3?null:await fixture.verify(built,r,adapter);
                                                    const regression=verifyRA3?null:await require('./d10-r4-r-a2-fixture.cjs').verify(built,disk,adapter,h1Built,true);
                                                    const output=emitRA3||verifyRA3?emitter.emit({root,artifactRoot,targets:ready,bundles:pins,
                                                        manifest:r.manifest,previousFiles,
                                                        preserved:{...preservedR3,r3:13,h1:13,uiA2R:13,ra2:13,ra2r:13},
                                                        r4ra3:true,verifyExisting:verifyRA3}):null;
                                                    if(output){
                                                        assert.equal(output.built.contentCode,built.contentCode);
                                                        assert.equal(output.built.workerCode,built.workerCode);
                                                        output.readback();
                                                    }
                                                    verifyPrior();
                                                    assert.equal(verifyArtifact(h2b,h2bPin),13);
                                                    assert.equal(verifyArtifact(base,profile.priorAggregate),13);
                                                    assert.equal(verifyArtifact(h1Base,h1Pin),13);
                                                    assert.equal(preservedUI(),13);
                                                    assert.equal(preserveRA2(),13);
                                                    assert.equal(preserveRA2R(),13);
                                                    console.log(JSON.stringify({focused,regression,pins,artifact:output?.evidence}));
                                                    process.exit(0);
                                                }
                                                const pins=Object.fromEntries(Object.entries(corrected).map(([side,item])=>
                                                    [side,{modules:Object.keys(item.sources).length,sha256:hash(item.code)}]));
                                                const focused=verifyRA2R?null:await require('./d10-r4-r-a2-r-fixture.cjs').verify(fixed,reference,adapter);
                                                const regression=verifyRA2R?null:await require('./d10-r4-r-a2-fixture.cjs').verify(fixed,disk,adapter,h1Built);
                                                const output=emitRA2R||verifyRA2R?emitter.emit({root,artifactRoot,targets:corrected,bundles:pins,
                                                    manifest:reference.manifest,previousFiles:referenceFiles,
                                                    preserved:{...preservedR3,r3:13,h1:13,uiA2R:13,ra2:13},
                                                    r4ra2r:true,verifyExisting:verifyRA2R}):null;
                                                if(output){
                                                    assert.equal(output.built.contentCode,fixed.contentCode);
                                                    assert.equal(output.built.workerCode,fixed.workerCode);
                                                    output.readback();
                                                }
                                                verifyPrior();
                                                assert.equal(verifyArtifact(h2b,h2bPin),13);
                                                assert.equal(verifyArtifact(base,profile.priorAggregate),13);
                                                assert.equal(verifyArtifact(h1Base,h1Pin),13);
                                                assert.equal(preservedUI(),13);
                                                assert.equal(preserveRA2(),13);
                                                console.log(JSON.stringify({focused,regression,pins,artifact:output?.evidence,verifyExisting:verifyRA2R}));
                                                process.exit(0);
                                            }
                                            const trial={contentCode:next.content.code,workerCode:next.worker.code,manifest:disk.manifest};
                                            const pins=Object.fromEntries(Object.entries(next).map(([side,item])=>
                                                [side,{modules:Object.keys(item.sources).length,sha256:hash(item.code)}]));
                                            const qualification=verifyRA2?null:await require('./d10-r4-r-a2-fixture.cjs').verify(trial,disk,adapter,h1Built);
                                            const output=emitRA2||verifyRA2?emitter.emit({root,artifactRoot,targets:next,bundles:pins,
                                                manifest:disk.manifest,previousFiles:uiFiles,preserved:{...preservedR3,r3:13,h1:13,uiA2R:13},
                                                r4ra2:true,verifyExisting:verifyRA2}):null;
                                            if(output){
                                                assert.equal(output.built.contentCode,trial.contentCode);
                                                assert.equal(output.built.workerCode,trial.workerCode);
                                                output.readback();
                                            }
                                            verifyPrior();
                                            assert.equal(verifyArtifact(h2b,h2bPin),13);
                                            assert.equal(verifyArtifact(base,profile.priorAggregate),13);
                                            assert.equal(verifyArtifact(h1Base,h1Pin),13);
                                            assert.equal(preservedUI(),13);
                                            console.log(JSON.stringify({qualification,pins,moduleDiff,artifact:output?.evidence,verifyExisting:verifyRA2}));
                                            process.exit(0);
                                        }
                                        const fixture=require('./d10-r4-ui-a2-r-fixture.cjs');
                                        const tests=verifyUIA2R?null:await fixture.verify(candidateBuilt,adapter,h1Built);
                                        const output=emitUIA2R||verifyUIA2R?emitter.emit({root,artifactRoot,targets:candidate,bundles,
                                            manifest,previousFiles:h1Files,preserved:{...preservedR3,r3:13,h1:13},
                                            r4uia2r:true,verifyExisting:verifyUIA2R}):null;
                                        if(output){
                                            assert.equal(output.built.contentCode,candidateBuilt.contentCode);
                                            assert.equal(output.built.workerCode,candidateBuilt.workerCode);
                                            output.readback();
                                        }
                                        verifyPrior();
                                        assert.equal(verifyArtifact(h2b,h2bPin),13);
                                        assert.equal(verifyArtifact(base,profile.priorAggregate),13);
                                        assert.equal(verifyArtifact(h1Base,h1Pin),13);
                                        console.log(JSON.stringify({tests,bundles,changedModules,artifact:output?.evidence,verifyExisting:verifyUIA2R}));
                                        process.exit(0);
                                    }
                                    const preservation={...preservedR3,r3:13};
                                    const output=emitR4H1||verifyR4H1?emitter.emit({root,artifactRoot,targets:qualified,bundles:pinned,
                                        manifest:originalManifest,previousFiles:r3Files,preserved:preservation,
                                        r4h1:true,verifyExisting:verifyR4H1}):null;
                                    const tested=output?.built??{contentCode:qualified.content.code,workerCode:qualified.worker.code,manifest:originalManifest};
                                    const observation=!verifyR4H1?await require('./d10-r4-h1-fixture.cjs').verify(reference,tested,adapter,endpoints):undefined;
                                    output?.readback();
                                    verifyPrior();
                                    assert.equal(verifyArtifact(h2b,h2bPin),13);
                                    assert.equal(verifyArtifact(base,profile.priorAggregate),13);
                                    console.log(JSON.stringify({pinned,sourceDiff,preservation,artifact:output?.evidence,observation,
                                        verifyExisting:verifyR4H1}));
                                    process.exit(0);
                                }
                                const artifact=emitter.emit({root,artifactRoot,targets:integrated,bundles,manifest:priorManifest,
                                    previousFiles:prior.d10r2.files,preserved:preservedR3,d10r3:true,verifyExisting:verifyD10R3});
                                const {contentCode,workerCode,manifest:diskManifest}=artifact.built;
                                const smoke=r4d0?await require('./d10-r4-d0-fixture.cjs').run(artifact.built,adapter):
                                    await b2.verifyIntegratedDisk(artifact.built,adapter,endpoints);
                                let browser,browserFailure;
                                if(chromium){
                                    try{
                                        browser=await require('./d9r-capacity-integration-verify.cjs').verifyChromium({
                                            chromium,mode:'target-d10-r3-integrated',built:{content:contentCode,worker:workerCode,manifest:diskManifest}
                                        });
                                        assert.deepEqual(browser.artifactInput,{content:profile.content.sha256,worker:profile.worker.sha256});
                                    }catch(error){
                                        browserFailure=String(typeof error.actual==='string'?error.actual:error.message).split('\n')[0].slice(0,300);
                                    }
                                }
                                artifact.readback();
                                verifyPrior();
                                assert.equal(verifyArtifact(h2b,h2bPin),13);
                                console.log(JSON.stringify({artifact:artifact.evidence,bundles,smoke,browser,browserFailure,
                                    verifyExisting:verifyD10R3,preserved:preservedR3}));
                                process.exit(browserFailure?1:0);
                            }
                            if(r3b2){
                                const b2=require('./d10-r3-b2-fixture.cjs');
                                const red=compose({...fixedOptions,d10r2:true,d10h2:true,d10h2b:true});
                                const previousH2B={out:'build/d-secure-v1-d10-r2-h2b-diagnostics-20261204',files:Object.fromEntries([
                                    ...read('dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d10-r3-h2b-diagnostics-evidence.md')
                                        .toString().matchAll(/^\| \x60([^\x60]+)\x60 \| \x60([0-9a-f]{64})\x60 \|$/gm)
                                ].map(([,name,digest])=>[name,digest]))};
                                const h2bPin='5286d48568b073e1be9fad3e7047a7d009cd543ece13ab4acddd2418e5d79b9f';
                                assert.equal(verifyArtifact(previousH2B,h2bPin),13);
                                assert.equal(hash(red.content.code),previousH2B.files['dist/content.js']);
                                assert.equal(hash(red.worker.code),previousH2B.files['dist/worker.js']);
                                const shell=adapter.exports({contentCode:b2.instrument(red.content.code),workerCode:red.worker.code,manifest});
                                const before=await b2.pauseBeforeSeek(shell);
                                assert.ok(before.faults.some(([stage,why])=>stage==='H2B_SCOPE_FIRST_FAULT'&&why==='REMOVAL_OBSERVER_MISMATCH'));
                                const options={...fixedOptions,d10r2:true,d10r3:true};
                                const reference=compose(options), fixedB2=compose({...options,d10r3b2:true});
                                assert.equal(hash(reference.content.code),'610003bc933851c65a31e3fc7f17cdb90d6e22a5b3a00e364f52170c065f3d48');
                                assert.equal(hash(reference.worker.code),'fd51a8684b3d3bfb8e2e013ec233975afb1890dc2e76cd070c7c01386c0faa1c');
                                assert.equal(fixedB2.worker.code,reference.worker.code);
                                const contentDiff=Object.keys(fixedB2.content.sources).filter(name=>fixedB2.content.sources[name]!==reference.content.sources[name]);
                                assert.deepEqual(contentDiff,['src/private-pending-scope.js']);
                                const drainage=compose({...options,d10r3b2:true,d10r3b2Drain:true});
                                const conditional=build=>b2.conditionalDrain({contentCode:build.content.code,workerCode:build.worker.code,manifest},adapter);
                                const drainRed=await conditional(fixedB2), drainGreen=await conditional(drainage);
                                assert.ok(drainRed.faults.includes('RETIREMENT_TEMPORAL'));
                                assert.ok(drainRed.temporal.some(row=>row.delivering&&row.createRuntime&&row.finality==='FINAL_DELIVERED'));
                                assert.deepEqual(drainGreen.legacy,drainRed.legacy);
                                assert.equal(drainRed.temporalEntries.at(-1),'BRIDGE_DRAIN');
                                assert.equal(drainGreen.temporalEntries.at(-1),'DEFERRED_DRAIN');
                                assert.equal(drainGreen.temporal.length,drainRed.temporal.length);
                                assert.ok(drainGreen.temporal.every(row=>!row.delivering&&row.finality==='FINAL_DELIVERED'));
                                assert.ok(drainGreen.consumption.every(([accepted,,duplicate])=>accepted&&!duplicate));
                                assert.deepEqual(drainGreen.auditsConsumed.map(row=>row.state),['FINAL_DELIVERED','FINAL_DELIVERED']);
                                assert.equal(drainGreen.auditsConsumed.at(-1).entry,'DEFERRED_DRAIN');
                                assert.equal(drainGreen.auditsConsumed.length,drainGreen.auditProofs);
                                assert.equal(drainGreen.localRead.counts.DEFERRED_DRAIN,0);
                                assert.ok(!drainGreen.faults.includes('RETIREMENT_TEMPORAL')&&drainGreen.faults.includes('CONTENT_PROOF_MISSING'));
                                const controls=await b2.scopeControls(adapter.exports({contentCode:b2.instrument(fixedB2.content.code,{controls:true}),workerCode:fixedB2.worker.code,manifest}));
                                assert.equal(drainage.worker.code,reference.worker.code);
                                const integratedDiff=Object.keys(drainage.content.sources).filter(name=>drainage.content.sources[name]!==reference.content.sources[name]).sort();
                                assert.deepEqual(integratedDiff,['src/acquisition-owner.js','src/private-pending-scope.js','src/production-content.js']);
                                const links=code=>JSON.parse(code.split('};const links=')[1].split(';const cache=')[0]);
                                for (const side of ['content','worker']) {
                                    assert.deepEqual(links(drainage[side].code),links(reference[side].code));
                                }
                                const integrated={contentCode:drainage.content.code,workerCode:drainage.worker.code,manifest};
                                const integratedShell=adapter.exports({...integrated,contentCode:b2.instrument(integrated.contentCode)});
                                const after=await b2.pauseBeforeSeek(integratedShell,{corrected:true});
                                const geometry=await b2.pauseBeforeSeek(integratedShell,{corrected:true,geometry:true});
                                const regression=await b2.regress(adapter.exports(integrated));
                                assert.equal(verifyArtifact(previousH2B,h2bPin),13);
                                verifyPrior();
                                console.log(JSON.stringify({before,after,geometry,contentDiff,integratedDiff,drainRed,drainGreen,controls,regression,
                                    preservedOutputs:260,contentSha256:hash(drainage.content.code),workerSha256:hash(drainage.worker.code)}));
                                process.exit(0);
                            }
                            if(r3b1){
                                const r3a=compose({...fixedOptions,d10r2:true,d10r3:true});
                                const pins={content:'610003bc933851c65a31e3fc7f17cdb90d6e22a5b3a00e364f52170c065f3d48',
                                    worker:'fd51a8684b3d3bfb8e2e013ec233975afb1890dc2e76cd070c7c01386c0faa1c'};
                                for(const [side,expected] of Object.entries(pins))assert.equal(hash(r3a[side].code),expected);
                                const witness=(contentCode,workerCode,forceMissing=false)=>adapter.exports({
                                    contentCode:test.observeLegacy(contentCode,{forceMissing}),workerCode,manifest
                                });
                                const baseline=witness(input.contentCode,input.workerCode);
                                const cases={registered:await test.discriminate(baseline),
                                    backlog:await test.discriminate(baseline,{backlog:true}),
                                    deferred:await test.discriminate(baseline,{backlog:true,deferred:true}),
                                    capacity:await test.discriminate(baseline,{capacity:true}),
                                    conditional:await test.discriminate(witness(input.contentCode,input.workerCode,true),{conditional:true}),
                                    r3aControl:await test.discriminate(witness(r3a.content.code,r3a.worker.code))};
                                assert.deepEqual(cases.r3aControl,cases.registered);
                                test.verifyDiscrimination(cases);
                                verifyPrior();
                                console.log(JSON.stringify({pins,cases}));
                                process.exit(0);
                            }
                            const witness=adapter.exports({...input,contentCode:test.observeConsumer(input.contentCode)});
                            const observe=await test.seekConflict(witness);
                            const withResize=await test.seekConflict(witness,{resize:true});
                            assert.ok(observe.runtimes.length>=2&&observe.runtimes.every(row=>row.content===true));
                            assert.ok(observe.temporalAfterResponse.every(row=>!row.delivery&&row.state==='FINAL_DELIVERED'));
                            const output=compose({...fixedOptions,d10r2:true,d10r3:true});
                            const pins={};
                            for(const [key,bundle] of Object.entries(output)){
                                const before=fixed[key];
                                assert.deepEqual(Object.keys(bundle.sources),Object.keys(before.sources));
                                assert.deepEqual(Object.keys(bundle.sources).filter(name=>bundle.sources[name]!==before.sources[name]),
                                    key==='content'?['src/dev-d-reconcile.js']:['src/dev-b-authority.js']);
                                const links=code=>JSON.parse(code.split('};const links=')[1].split(';const cache=')[0]);
                                assert.deepEqual(links(bundle.code),links(before.code));
                                pins[key]={modules:Object.keys(bundle.sources).length,sha256:hash(bundle.code)};
                            }
                            const shell=adapter.exports({contentCode:output.content.code,workerCode:output.worker.code,manifest});
                            const recovery=await test.recovery(adapter.exports(input),shell);
                            const regression=await require('./d10-r2-disk-smoke.cjs').verify(
                                {contentCode:output.content.code,workerCode:output.worker.code,manifest},adapter,endpoints);
                            verifyPrior();
                            console.log(JSON.stringify({observe,withResize,recovery,pins,regression}));
                            process.exit(0);
                        }
                        if(h2){
                            const emitter=require('./d9r-plus-artifact.cjs');
                            const sourceProof={},h2Options={...fixedOptions,d10r2:true,d10h2:true};
                            assert.deepEqual(Object.fromEntries(Object.entries(correction).map(([kind,{modules,sha256}])=>[kind,{modules,sha256}])),{
                                content:emitter.d10r2Profile.content,worker:emitter.d10r2Profile.worker
                            });
                            const build=compose(h2Options);
                            if(h2b){
                                const qualify=require('./d10-r3-h2b-qualify.cjs').qualify;
                                await qualify({compose,reader:d10Reader,options:h2Options,h2:build,root,artifactRoot,
                                    endpoints,adapter,hash,verifyArtifact,verifyPreserved,preserved:{...preserved,d10:count},emitH2B,verifyH2B});
                                process.exit(0);
                            }
                            const overlay=require('./d10-r2-h2-overlay.cjs');
                            const pins={};
                            for(const kind of ['content','worker']){
                                const prior=fixed[kind],current=build[kind],patches=new Map();
                                const priorVirtual=d10Reader.createReader({...fixedOptions,d10r2:true},kind==='worker');
                                const currentVirtual=d10Reader.createReader(h2Options,kind==='worker');
                                overlay[kind==='worker'?'applyWorker':'applyContent']((name,changes)=>patches.set('src/'+name+'.js',changes));
                                assert.deepEqual(Object.keys(current.sources),Object.keys(prior.sources));
                                const links=code=>JSON.parse(code.split('};const links=')[1].split(';const cache=')[0]);
                                assert.deepEqual(links(current.code),links(prior.code));
                                assert.deepEqual(Object.keys(current.sources).filter(name=>current.sources[name]!==prior.sources[name]).sort(),[...patches.keys()].sort());
                                for(const [name,changes] of patches){
                                    let stripped=currentVirtual.read(name);
                                    for(const [from,to] of changes.slice().reverse()){
                                        assert.equal(stripped.split(to).length,2,name);
                                        stripped=stripped.replace(to,()=>from);
                                    }
                                    assert.equal(stripped,priorVirtual.read(name),name);
                                }
                                sourceProof[kind]=[...patches.keys()];
                                pins[kind]={modules:Object.keys(current.sources).length,sha256:hash(current.code)};
                            }
                            const previousH2={out:emitter.d10r2Profile.out,files:Object.fromEntries([
                                ...read('dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d10-r2-integrated-build-evidence.md')
                                    .toString().matchAll(/^\| `([^`]+)` \| `([0-9a-f]{64})` \|$/gm)
                            ].map(([,name,digest])=>[name,digest]))};
                            const r2Aggregate='fb9181bff0297647eb6ad715ac5abe278d3cddd0a2ad5db2bf6afd01212dc6dd';
                            assert.equal(verifyArtifact(previousH2,r2Aggregate),13);
                            const priorManifest=JSON.parse(readArtifact(previousH2.out+'/manifest.json'));
                            const artifact=qualifyH2?emitter.emit({root,artifactRoot,targets:build,bundles:pins,
                                manifest:priorManifest,previousFiles:previousH2.files,preserved:{...preserved,d10:count,d10r2:13},
                                d10h2:true,verifyExisting:verifyH2}):null;
                            const disk=artifact?.built??{contentCode:build.content.code,workerCode:build.worker.code,manifest:priorManifest};
                            const actual=[...new Set([disk.contentCode,disk.workerCode].flatMap(code=>
                                [...code.matchAll(/\/youtubei\/v1\/[a-z_/]+\?prettyPrint=false/g)].map(match=>match[0])))].sort();
                            assert.deepEqual(actual,endpoints);
                            assert.equal(disk.contentCode.match(/D_REMOTE_IMAGES_DISABLED/g)?.length,3);
                            assert.match(disk.contentCode,/devDenyImages:\s*privateBridge\?\.devIsSuccessor === true/);
                            const reporter=d10Reader.createReader(h2Options).read('src/d1-console.js');
                            const vocabulary=reporter.match(/new Set\(\(([\s\S]*?)\)\.split\(' '\)\)/g);
                            assert.equal(vocabulary.length,2);
                            const sets=vocabulary.map(binding=>new Set([...binding.matchAll(/'([^']*)'/g)].slice(0,-1).map(match=>match[1]).join('').split(' ')));
                            const observation=await require('./d10-r2-h2-fixture.cjs').verify(
                                adapter.exports({contentCode:fixed.content.code,workerCode:fixed.worker.code,manifest:priorManifest}),
                                adapter.exports(disk),sets);
                            verifyPreserved();
                            assert.equal(verifyArtifact(previousH2,r2Aggregate),13);
                            artifact?.readback();
                            console.log(JSON.stringify({pins,sourceProof,artifact:artifact?.evidence,observation,
                                preserved:{...preserved,d10:count,d10r2:13}}));
                            process.exit(0);
                        }
                        if(qualifyD10R2){
                            const priorManifest=JSON.parse(readArtifact(integratedD10.out+'/manifest.json'));
                            assert.deepEqual({...priorManifest,name:inputManifest.name},productionManifest(inputManifest));
                            const pinned=Object.fromEntries(Object.entries(correction).map(([kind,{modules,sha256}])=>[kind,{modules,sha256}]));
                            const artifact=require('./d9r-plus-artifact.cjs').emit({
                                root,artifactRoot,targets:fixed,bundles:pinned,manifest:priorManifest,previousFiles:files,
                                preserved:{...preserved,d10:count},d10r2:true,verifyExisting:verifyD10R2
                            });
                            const smoke=await require('./d10-r2-disk-smoke.cjs').verify(artifact.built,adapter,endpoints);
                            let browser,browserFailure;
                            try{
                                const {contentCode,workerCode,manifest}=artifact.built;
                                const result=await require('./d9r-capacity-integration-verify.cjs').verifyChromium({chromium,mode:'target-d10-r2-integrated',
                                    built:{content:contentCode,worker:workerCode,manifest}});
                                assert.deepEqual(result.artifactInput,{content:pinned.content.sha256,worker:pinned.worker.sha256});
                                browser=result;
                            }catch(error){
                                browserFailure=String(error.message).split('\n')[0].slice(0,250);
                            }
                            verifyPreserved();
                            artifact.readback();
                            console.log(JSON.stringify({artifact:artifact.evidence,bundles:pinned,smoke,browser,browserFailure,
                                preserved:{...preserved,d10:count}}));
                            process.exit(browserFailure?1:0);
                        }
                        const shell=adapter.exports({contentCode:fixed.content.code,workerCode:fixed.worker.code,manifest});
                        const positiveRuns=[];
                        const checkedShell=async config=>{
                            const faults=[];
                            const run=await shell({...config,consoleFor(actor){
                                const sink=config.consoleFor?.(actor);
                                return Object.fromEntries(['log','info','warn','error'].map(level=>[level,(...entry)=>{
                                    if(entry[0]==='LF_D1'&&typeof entry[2]==='string'&&entry[2].endsWith('_FIRST_FAULT'))
                                        faults.push(entry[2]);
                                    sink?.[level]?.(...entry);
                                }]));
                            }});
                            positiveRuns.push({run,faults});
                            return run;
                        };
                        observations=await fixture.run(shell,{corrected:true,liveRetirement:r2});
                        if(r2){
                            const r2Fixture=require('./d10-r2-fixture.cjs');
                            const priorShell=adapter.exports({contentCode:r1Output.content.code,workerCode:r1Output.worker.code,manifest});
                            const priorSeek=await r2Fixture.independentSeeks(priorShell);
                            observations.r2=await r2Fixture.run(shell);
                            observations.r2.baselineAlignment=await r2Fixture.baselineAlignmentAlias(priorShell);
                            assert.deepEqual(observations.r2.seek,priorSeek);
                        }
                        const transition=require('./d10-c2-c3-fixture.cjs');
                        const pause=require('./d10-b1-cd3-p-fixture.cjs');
                        observations.sameId=await transition.positive(checkedShell);
                        observations.spaABA=await transition.spa(checkedShell);
                        const top=await require('./d9r-renderer-test.cjs').naturalSpa(checkedShell,true);
                        observations.top={data:top.h.injections.length,read:top.h.requests.length,animation:top.animations.length};
                        observations.pause=await pause.run(shell);
                        for(const {run,faults} of positiveRuns){
                            assert.deepEqual(faults,[]);
                            assert.equal(run.publications.length,0);
                            for(const {url,init} of run.h.requests){
                                assert.ok(endpoints.includes(url));
                                assert.equal(init.method,'POST');
                                assert.equal(init.credentials,'omit');
                            }
                        }
                    }else{
                        const shell=adapter.exports({contentCode:content.code,workerCode:worker.code,manifest});
                        observations=await fixture.run(shell);
                    }
                    function verifyPreserved(){
                        for(const [name,expected] of Object.entries(d9.preservedArtifactHashes))
                            assert.equal(verifyArtifact(require('./'+name+'-build-evidence.json'),expected),preserved[name]);
                        assert.equal(verifyArtifact({out:runtime.build.out,files:runtime.files},runtime.build.artifactSha256),preserved.d9);
                        for(const [name,prior] of Object.entries({d9rPlus:integrated,d9rRenderer:rendererArtifact,
                            d9rIdentity:identityArtifact,sourceLifecycle:sourceLifecycleArtifact,capacityWait:capacityArtifact,b1:b1Artifact,b1r:b1rArtifact}))
                            assert.equal(verifyArtifact(prior,prior.artifactSha256),preserved[name]);
                        assert.equal(verifyArtifact(integratedD10,pin),count);
                    }
                    verifyPreserved();
                    console.log(JSON.stringify({bundles:qualified,correction,preserved:{...preserved,d10:count},observations}));
                    process.exit(0);
                }
                if (qualifyD10) {
                    const priorManifest=JSON.parse(readArtifact(b1rArtifact.out+'/manifest.json'));
                    assert.deepEqual({...priorManifest,name:inputManifest.name},productionManifest(inputManifest));
                    const pinned=Object.fromEntries(Object.entries(qualified).map(([kind,{modules,sha256}])=>[kind,{modules,sha256}]));
                    const artifact=require('./d9r-plus-artifact.cjs').emit({
                        root,artifactRoot,targets:output,bundles:pinned,manifest:priorManifest,previousFiles:b1rArtifact.files,
                        preserved,d10:true,verifyExisting:verifyD10
                    });
                    const {contentCode,workerCode,manifest:diskManifest}=artifact.built;
                    const diskEndpoints=[...new Set([contentCode,workerCode].flatMap(code=>
                        [...code.matchAll(/\/youtubei\/v1\/[a-z_/]+\?prettyPrint=false/g)].map(match=>match[0])))].sort();
                    assert.deepEqual(diskEndpoints,endpoints);
                    assert.equal(contentCode.match(/D_REMOTE_IMAGES_DISABLED/g)?.length,3);
                    assert.match(contentCode,/devDenyImages:\s*privateBridge\?\.devIsSuccessor === true/);
                    const tested=[];
                    const diskShell=adapter.exports(artifact.built);
                    async function checkedShell(options){
                        const faults=[];
                        const run=await diskShell({...options,consoleFor(actor){
                            const sink=options.consoleFor?.(actor);
                            return Object.fromEntries(['log','info','warn','error'].map(level=>[level,(...entry)=>{
                                if(entry[0]==='LF_D1'&&typeof entry[2]==='string'&&entry[2].endsWith('_FIRST_FAULT'))
                                    faults.push(entry[2]);
                                sink?.[level]?.(...entry);
                            }]));
                        }});
                        tested.push({run,faults});
                        return run;
                    }
                    const modeFixture=require('./d10-c2-c3-fixture.cjs');
                    const transition=await modeFixture.positive(checkedShell);
                    const episodes=await require('./d10-b2-r2-fixture.cjs').checkEpisodes(checkedShell);
                    const spa=await modeFixture.spa(checkedShell);
                    const top=await require('./d9r-renderer-test.cjs').naturalSpa(checkedShell,true);
                    for(const {run,faults} of tested){
                        assert.deepEqual(faults,[]);
                        assert.equal(run.publications.length,0);
                        for(const {url,init} of run.h.requests){
                            assert.ok(diskEndpoints.includes(url));
                            assert.equal(init.method,'POST');
                            assert.equal(init.credentials,'omit');
                        }
                    }
                    const browser=await require('./d9r-capacity-integration-verify.cjs').verifyChromium({
                        chromium,mode:'target-d10-c',built:{content:contentCode,worker:workerCode,manifest:diskManifest}
                    });
                    artifact.readback();
                    for(const [name,expected] of Object.entries(d9.preservedArtifactHashes))
                        assert.equal(verifyArtifact(require('./'+name+'-build-evidence.json'),expected),preserved[name]);
                    assert.equal(verifyArtifact({out:runtime.build.out,files:runtime.files},runtime.build.artifactSha256),preserved.d9);
                    for(const [name,prior] of Object.entries({d9rPlus:integrated,d9rRenderer:rendererArtifact,
                        d9rIdentity:identityArtifact,sourceLifecycle:sourceLifecycleArtifact,capacityWait:capacityArtifact,b1:b1Artifact,b1r:b1rArtifact}))
                        assert.equal(verifyArtifact(prior,prior.artifactSha256),preserved[name]);
                    console.log(JSON.stringify({bundles:pinned,preserved,artifact:artifact.evidence,endpoints:diskEndpoints,
                        transition,episodes,spa,top:{data:top.h.injections.length,read:top.h.requests.length,animations:top.animations.length},
                        publicMainPublications:0,firstFaultCount:0,browser,artifactWritten:emitD10,verifiedExistingArtifact:verifyD10}));
                    process.exit(0);
                }
                const shell=adapter.exports({contentCode:content.code,workerCode:worker.code,manifest});
                const outcome=await require('./d10-c2-c3-fixture.cjs').run(shell,runShell);
                const regression=await fixture.run(shell,{corrected:true});
                const episodes=await require('./d10-b2-r2-fixture.cjs').checkEpisodes(shell);
                const top=await require('./d9r-renderer-test.cjs').naturalSpa(shell,true);
                assert.equal(top.h.injections.length,2);
                const browser=chromium?await require('./d9r-capacity-integration-verify.cjs').verifyChromium({
                    chromium,mode:'target-d10-c',built:{content:content.code,worker:worker.code,manifest}
                }):null;
                console.log(JSON.stringify({bundles:qualified,preserved,outcome,regression,
                    episodes,top:{data:top.h.injections.length,read:top.h.requests.length},browser,artifactWritten:false}));
                process.exit(0);
            }
            const baselineShell=adapter.exports({contentCode:p2Targets.content.code,workerCode:p2Targets.worker.code,manifest});
            const observations=await fixture.run(baselineShell);
            let correction=null;
            if(b2Correction){
                const diff=Object.fromEntries(['content','worker'].map(kind=>[kind,Object.keys(targets[kind].sources)
                    .filter(id=>targets[kind].sources[id]!==p2Targets[kind].sources[id])]));
                assert.deepEqual(diff,{content:['src/acquisition-owner.js','src/dev-b-authority.js','src/dev-d-accounting.js'],
                    worker:['src/dev-b-authority.js','src/persistent-store.js']});
                const rFixture=require('./d10-b2-r-fixture.cjs');
                correction=await rFixture.run({runShell,priorPauseShell,episodes:b2Episodes});
                correction.diff=diff;
                if(b2Episodes){
                    const rOptions={...d10Options,d10cd3p2:true,d10b2r:true};
                    const content=d10Reader.createReader(rOptions),worker=d10Reader.createReader(rOptions,true);
                    const oldContent=bundle('src/production-entry.js',id=>workerOnly.has(id)?original.read(id):source(id,content));
                    const oldWorker=bundle('src/worker-entry.js',id=>source(id,worker));
                    assert.equal(hash(oldContent.code),'b16e64043e300ca985843f38e97993005cf8fcd13768d00aabd34d7f3863e36c');
                    assert.equal(hash(oldWorker.code),'e0794236bc830cb6106c374614b73656500a45fd8863bf8f0c29df8d6e35cca0');
                    for(const [kind,old] of Object.entries({content:oldContent,worker:oldWorker}))
                        assert.deepEqual(Object.keys(targets[kind].sources).filter(id=>targets[kind].sources[id]!==old.sources[id]),diff[kind]);
                    const prior=adapter.exports({contentCode:oldContent.code,workerCode:oldWorker.code,manifest});
                    const episodeFixture=require('./d10-b2-r2-fixture.cjs');
                    correction.episodes=await episodeFixture.run(runShell,prior);
                    correction.episodes.schedulerNegative=await episodeFixture.schedulerNegative(targets.content.code,
                        contentCode=>adapter.exports({contentCode,workerCode:targets.worker.code,manifest}));
                }
            }
            console.log(JSON.stringify({bundles,preserved,observations,correction,artifactWritten:false}));
            process.exit(0);
        }
        const p2Fixture=require('./d10-b1-cd3-p2-fixture.cjs');
        noEmissionPause=await p2Fixture.run(runShell,priorPauseShell);
        noEmissionPause.proofNegative=await p2Fixture.rejectProof(targets.content.code,contentCode=>
            adapter.exports({contentCode,workerCode:targets.worker.code,manifest}));
    }
    const fixture=require('./d10-b0-fixture.cjs');
    const matrix=cd3Discrimination?null:await fixture.run(runShell,{corrected:d10b1ab,cd1,cd2});
    const negative=d10b1ab&&!cd3Discrimination?await fixture.rejectInvalidAlignment(targets.content.code,contentCode=>
        adapter.exports({contentCode,workerCode:targets.worker.code,manifest})):null;
    const pause=cd1&&!cd3Discrimination?await require('./d10-b1-cd1-fixture.cjs').run(runShell,{cd3ab,priorPauseShell}):null;
    const cd2Fixture=cd2&&!cd3Discrimination?require('./d10-b1-cd2-fixture.cjs'):null;
    const drain=cd2Fixture?await cd2Fixture.run(runShell,{cd3abr}):null;
    const drainNegative=cd2Fixture?await cd2Fixture.rejectDiscard(targets.content.code,contentCode=>
        adapter.exports({contentCode,workerCode:targets.worker.code,manifest})):null;
    let discrimination=null;
    if(cd3Discrimination){
        assert.equal(bundles.content.sha256,'34cc150cba95d46ee0879d7d98de42fe0e95d3db6c6643e7af2bfb510cbae3e9');
        discrimination=await require('./d10-b1-cd3-discrimination.cjs').run(runShell);
    }
    const recoveryFixture=cd3ab?require('./d10-b1-cd3-ab-fixture.cjs'):null;
    const accountingRecovery=recoveryFixture?await recoveryFixture.run(runShell,{cd3abr,priorPauseShell}):null;
    const lateWakeRed=cd3abr?await recoveryFixture.priorLateWake(
        adapter.exports({contentCode:priorAB.content,workerCode:priorAB.worker,manifest})):null;
    if(recoveryFixture)accountingRecovery.duplicateProof=await recoveryFixture.duplicateProof(targets.content.code,contentCode=>
        adapter.exports({contentCode,workerCode:targets.worker.code,manifest}));
    const pauseFixture=cd3p?require('./d10-b1-cd3-p-fixture.cjs'):null;
    const pauseContinuity=pauseFixture?await pauseFixture.run(runShell):null;
    if(pauseFixture)pauseContinuity.foreignReceipt=await pauseFixture.rejectForeignReceipt(targets.content.code,contentCode=>
        adapter.exports({contentCode,workerCode:targets.worker.code,manifest}));
    const pauseAuthorityRed=cd3p?await require('./d10-b1-cd3-discrimination.cjs').compound(
        adapter.exports({contentCode:priorABR.content,workerCode:priorABR.worker,manifest}),'seek',false):null;
    const browser = chromium&&!cd3Discrimination ? await require('./d9r-capacity-integration-verify.cjs').verifyChromium({
        chromium, mode: cd3p2 ? 'target-d10-b1-cd3-p2' : cd3p ? 'target-d10-b1-cd3-p' : cd3abr ? 'target-d10-b1-cd3-ab-r' : cd3ab ? 'target-d10-b1-cd3-ab' : cd2 ? 'target-d10-b1-cd2' : cd1 ? 'target-d10-b1-cd1' : d10b1ab ? 'target-d10-b1-alignment' : 'target-d10-b0-rate',
        built: {content: targets.content.code, worker: targets.worker.code, manifest}
    }) : null;
    for(const [name,expected] of Object.entries(d9.preservedArtifactHashes))
        assert.equal(verifyArtifact(require('./'+name+'-build-evidence.json'),expected),preserved[name]);
    assert.equal(verifyArtifact({out:runtime.build.out,files:runtime.files},runtime.build.artifactSha256),preserved.d9);
    for(const [name,artifact] of Object.entries({d9rPlus:integrated,d9rRenderer:rendererArtifact,d9rIdentity:identityArtifact,
        sourceLifecycle:sourceLifecycleArtifact,capacityWait:capacityArtifact,b1:b1Artifact,b1r:b1rArtifact}))
        assert.equal(verifyArtifact(artifact,artifact.artifactSha256),preserved[name]);
    console.log(JSON.stringify({bundles,preserved,matrix,negative,pause,drain,drainNegative,discrimination,accountingRecovery,lateWakeRed,pauseContinuity,pauseAuthorityRed,noEmissionPause,browser,b1abDiff,cd1Diff,cd2Diff,cd3Diff,independentDiff,pauseContinuityDiff,artifactWritten:false,baselineB1RByteIdentical:true}));
    process.exit(0);
}
const observedShells = [];
function checkedShell(allowExpectedFault) {
    return async options => {
        const faults = [];
        const result = await runShell({...options, consoleFor(actor) {
            const sink = options.consoleFor?.(actor);
            return Object.fromEntries(['log', 'info', 'warn', 'error'].map(level => [level, (...entry) => {
                if (entry[0] === 'LF_D1' && typeof entry[2] === 'string' && entry[2].endsWith('_FIRST_FAULT'))
                    faults.push(entry[2]);
                sink?.[level]?.(...entry);
            }]));
        }});
        observedShells.push({result, faults, allowExpectedFault});
        return result;
    };
}
const checkRuntime = emitQualifiedLifecycle || b1r;
const shell = checkRuntime ? checkedShell(false) : runShell;
const negativeShell = checkRuntime ? checkedShell(true) : runShell;
if (capacityRegression) {
    const {emittedRendererSmoke} = require('./d9r-renderer-test.cjs');
    const {retryAfterGeometryDrop} = require('./d9r-identity-test.cjs');
    const {r1Positive, r2Positive} = require('./d9r-source-lifecycle-implementation-test.cjs');
    const {rapidNavigation, activeAdWait} = require('./d9r-source-lifecycle-verify.cjs');
    const smoke = {
        ...await emittedRendererSmoke(runShell),
        ...await require('./d9r-plus-emitted-smoke.cjs').verify(runShell),
        r1: await r1Positive(runShell),
        r2: await r2Positive(runShell, false, false),
        rapidABA: await rapidNavigation('target', runShell),
        activeAdWait: await activeAdWait(runShell)
    };
    const geometry = await retryAfterGeometryDrop(runShell, false, false, [2, 4]);
    smoke.geometry = [geometry.h.injections.length, geometry.h.requests.length,
        geometry.launches.filter(name => name === 'liveflow-danmaku').length];
    console.log(JSON.stringify({bundles, smoke, artifactWritten: false}));
    process.exit(0);
}
if (b1 && chromium && !emitB1 && !b1r) {
    const {verifyChromium} = require('./d9r-capacity-integration-verify.cjs');
    const mode = process.env.LIVEFLOW_B1_CHROMIUM_CASE || 'target-b1';
    await verifyChromium({chromium, mode,
        built: {content: targets.content.code, worker: targets.worker.code, manifest}});
    console.log(JSON.stringify({bundles, artifactWritten: false}));
    process.exit(0);
}
const {inject} = require('./d5-test.cjs');
const {liveWitness} = require('./d7-test.cjs');
const smoke = {};
const cases = recovery ? ['directAndSpa', 'recovered', 'exhausted'] : ['directLive', 'sourceNotReady'];
for (const name of cases) {
    let ready = name.startsWith('direct'), target = 'target';
    const reasons = new Set();
    const t = await shell({...options, configure({h}) {
        if (emitted) assert.deepEqual(h.f.value(h.f.watch).queries['ytd-live-chat-frame iframe'], []);
        inject(h, args => {
            const player = liveWitness(args);
            player.videoDetails.videoId = target;
            args.watch.currentVideoEndpoint.watchEndpoint.videoId = target;
            if (!ready) args.root.data = null;
        });
    }, consoleFor: () => Object.fromEntries(['log', 'info', 'warn', 'error'].map(level =>
        [level, (label, _actor, _stage, _result, reason) => { if (label === 'LF_D1') reasons.add(reason); }]))});
    assert.equal(t.h.injections.length, 1);
    assert.equal(t.h.requests.length, ready ? 1 : 0);
    if (ready) {
        await t.h.answer(0, t.h.livePayload('fixture-next'));
        await t.flush();
        assert.equal(t.launches.filter(name => name === 'liveflow-danmaku').length, 1);
        assert.ok(t.client.measurementReceipt());
        if (emitted) {
            assert.equal(t.h.requests[0].init.credentials, 'omit');
            if (!emitQualifiedLifecycle)
                smoke.directLive = {data: t.h.injections.length, read: t.h.requests.length, animations: 1};
        }
        if (recovery) {
            t.emit('yt-navigate-start');
            target = 'BBBBBBBBBBB';
            ready = false;
            t.show(target);
            t.h.advanceClock(1000);
            t.emit('yt-page-data-updated');
            await t.flush();
            assert.equal(t.h.injections.length, 2);
            assert.equal(t.h.requests.length, 1);
            assert.ok(reasons.has('RETIREMENT_COMPLETED'));
        }
    } else {
        assert.ok(reasons.has('WATCH_DATA_NULL') && reasons.has('WAIT_SOURCE_UPDATE'));
        t.emit('yt-page-data-updated');
        await t.flush();
        assert.equal(t.h.injections.length, 1);
        assert.equal(t.h.requests.length, 0);
    }
    if (recovery) {
        ready = name !== 'exhausted';
        t.h.advanceClock(name === 'directAndSpa' ? 1100 : 100);
        t.emit('yt-page-data-updated');
        await t.flush();
        assert.equal(t.h.injections.length, name === 'directAndSpa' ? 3 : 2);
        assert.ok(reasons.has('RECOVERY_RESERVED'));
        if (ready) {
            assert.equal(t.h.requests.length, name === 'directAndSpa' ? 2 : 1);
            await t.h.answer(t.h.requests.length - 1, t.h.livePayload('fixture-recovered'));
            await t.flush();
        } else {
            assert.ok(reasons.has('RECOVERY_EXHAUSTED'));
            assert.equal(t.h.requests.length, 0);
            if (emitted) {
                t.h.advanceClock(1000);
                t.emit('yt-page-data-updated');
                t.emit('canplay');
                await t.flush();
                assert.equal(t.h.injections.length, 2);
                assert.equal(t.h.requests.length, 0);
            }
        }
    }
    const animations = t.launches.filter(name => name === 'liveflow-danmaku').length;
    assert.equal(animations, name === 'directAndSpa' ? 2 : ready ? 1 : 0);
    smoke[name] = {data: t.h.injections.length, read: t.h.requests.length, animations};
}
if (recovery) {
    const {queueScenario, assertMoving} = require('./d9r-queue-fixture.cjs');
    const {t, b} = await queueScenario(shell, {head: 'lost', recovery: true});
    assert.equal(b.pair.sent.filter(row => row.kind === 'D_DATA').length, 1);
    const animations = await assertMoving(t);
    smoke.unresponsiveQueueHead = {data: t.h.injections.length, read: t.h.requests.length, animations};
}
if (emitted || proofLifecycle) {
    Object.assign(smoke, await require('./d9r-plus-emitted-smoke.cjs').verify(shell, negativeShell));
}
if (rendererMode) {
    const {naturalSpa, emittedRendererSmoke} = require('./d9r-renderer-test.cjs');
    if (emitRenderer || emitIdentity || proofLifecycle) Object.assign(smoke, await emittedRendererSmoke(shell, negativeShell));
    else {
        const t = await naturalSpa(shell, true);
        smoke.crossRealmSpa = {data: t.h.injections.length, read: t.h.requests.length,
            animations: t.launches.filter(name => name === 'liveflow-danmaku').length};
    }
}
if (identityMode) {
    const {retryAfterGeometryDrop} = require('./d9r-identity-test.cjs');
    for (const recovered of [false, true]) {
        const t = await retryAfterGeometryDrop(shell, recovered, false, recovered ? [2] : [2, 4]);
        smoke[recovered ? 'identityRecoveryTop' : 'identityDirectSpa'] = {
            data: t.h.injections.length, read: t.h.requests.length,
            animations: t.launches.filter(item => item === 'liveflow-danmaku').length,
            geometryVetoes: t.vetoes()
        };
    }
}
if (proofLifecycle) {
    const {continuationWithoutActions} = require('./d9r-proof-lifecycle-test.cjs');
    smoke.continuationWithoutActions = await continuationWithoutActions(shell);
}
if (sourceLifecycle) {
    const {r1Positive,r2Positive} = require('./d9r-source-lifecycle-implementation-test.cjs');
    const {rapidNavigation,latestAfterRetirement,activeAdWait} = require('./d9r-source-lifecycle-verify.cjs');
    smoke.r1MediaWait = await r1Positive(shell);
    smoke.r2UnusedCursor = await r2Positive(shell, false, false);
    smoke.rapidLatest = await rapidNavigation('CCCCCCCCCCC', shell);
    smoke.rapidABA = await rapidNavigation('target', shell);
    smoke.latestAfterRetirement = await latestAfterRetirement(shell);
    smoke.activeAdWait = await activeAdWait(shell);
}
const chromiumResults = {};
if (emitB1) {
    assert.equal(Object.keys(smoke).length, 22);
    const {verifyChromium} = require('./d9r-capacity-integration-verify.cjs');
    for (const mode of ['target-b1', 'target-b1-top', 'target-first', 'target-third']) {
        chromiumResults[mode] = await verifyChromium({
            chromium, mode, artifact: path.join(artifactRoot, emitted.evidence.out), profile: 'b1'
        });
    }
}
if (b1r && chromium && !d10a1) {
    const {verifyChromium} = require('./d9r-capacity-integration-verify.cjs');
    const input = emitB1R ? {artifact: path.join(artifactRoot, emitted.evidence.out), profile: 'b1r'} :
        {built: {content: targets.content.code, worker: targets.worker.code, manifest}};
    for (const mode of ['target-b1r', 'target-b1r-top', 'target-b1r-no-opportunity', 'target-b1r-failed'])
        chromiumResults[mode] = await verifyChromium({chromium, mode, ...input});
}
let archive;
if (d10a1) {
    archive=await require('./d10-a1-test.cjs').stableReplay(shell,true);
    if (chromium) {
        const {verifyChromium}=require('./d9r-capacity-integration-verify.cjs');
        chromiumResults.archive=await verifyChromium({chromium,mode:'target-d10-replay',
            built:{content:targets.content.code,worker:targets.worker.code,manifest}});
        if(d10a1r)chromiumResults.preBeginRetirement=await verifyChromium({chromium,mode:'target-d10-retire',
            built:{content:targets.content.code,worker:targets.worker.code,manifest}});
        chromiumResults.liveB1R=await verifyChromium({chromium,mode:'target-b1r',
            built:{content:targets.content.code,worker:targets.worker.code,manifest}});
    }
}
if (emitted || proofLifecycle) {
    for (const [phase, expected] of Object.entries(d9.preservedArtifactHashes))
        assert.equal(verifyArtifact(require('./' + phase + '-build-evidence.json'), expected), preserved[phase]);
    assert.equal(verifyArtifact({out: runtime.build.out, files: runtime.files}, runtime.build.artifactSha256), preserved.d9);
    if (integrated) assert.equal(verifyArtifact(integrated, integrated.artifactSha256), preserved.d9rPlus);
}
if (proofLifecycle) assert.equal(verifyArtifact(identityArtifact, identityArtifact.artifactSha256), preserved.d9rIdentity);
if (emitIdentity || proofLifecycle) assert.equal(verifyArtifact(rendererArtifact, rendererArtifact.artifactSha256), preserved.d9rRenderer);
if (sourceLifecycleArtifact)
    assert.equal(verifyArtifact(sourceLifecycleArtifact, sourceLifecycleArtifact.artifactSha256), preserved.sourceLifecycle);
if (capacityArtifact)
    assert.equal(verifyArtifact(capacityArtifact, capacityArtifact.artifactSha256), preserved.capacityWait);
if (b1Artifact)
    assert.equal(verifyArtifact(b1Artifact, b1Artifact.artifactSha256), preserved.b1);
if (b1rArtifact)
    assert.equal(verifyArtifact(b1rArtifact,b1rArtifact.artifactSha256),preserved.b1r);
if (checkRuntime) {
    assert.equal(Object.keys(smoke).length, 22);
    for (const {result, faults, allowExpectedFault} of observedShells) {
        if (!allowExpectedFault) assert.deepEqual(faults, [], 'Unexpected first fault on a normal path');
        assert.equal(result.publications.length, 0, 'Unexpected public MAIN publication');
        for (const {url, init} of result.h.requests) {
            assert.ok(endpoints.includes(url));
            assert.equal(init.method, 'POST');
            assert.equal(init.credentials, 'omit');
        }
    }
    const contentCode = emitted?.built.contentCode ?? targets.content.code;
    assert.equal(contentCode.match(/D_REMOTE_IMAGES_DISABLED/g)?.length, 3);
    assert.match(contentCode, /devDenyImages:\s*privateBridge\?\.devIsSuccessor === true/);
}
emitted?.readback();
console.log(JSON.stringify({bundles, changed, preserved, smoke, artifactWritten: !!emitted && !verifyExisting,
    ...(emitQualifiedLifecycle ? {endpoints, normalPathFaults: 0, workerByteIdentical: !emitB1} : {}),
    ...(emitB1 || emitB1R ? {chromium: chromiumResults, verifiedExistingArtifact: verifyExisting, publicMainPublications: 0, credentials: 'omit', method: 'POST',
        remoteImageAssignmentDisabled: true} : {}),
    ...(b1r ? {b1rContentDiff, chromium: chromiumResults, endpoints,
        normalPathFaults: 0, publicMainPublications: 0, remoteImageAssignmentDisabled: true} : {}),
    ...(d10a1 ? {d10ModuleDiff,archive,baselineB1RByteIdentical:true} : b1r ? {workerByteIdenticalToB1:true} : {}),
    ...(d10a1r ? {retirementModuleDiff,workerByteIdenticalToA1:true} : {}),
    ...emitted?.evidence}));
