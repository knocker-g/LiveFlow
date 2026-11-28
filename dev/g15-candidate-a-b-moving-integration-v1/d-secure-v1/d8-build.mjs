import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { bundle, productionManifest } from '../../../tools/build-production.mjs';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../../../', import.meta.url));
const here = path.relative(root, path.dirname(fileURLToPath(import.meta.url))).replaceAll('\\', '/');
const out = 'build/d-secure-v1-live-d8-20261128';
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const rel = file => path.relative(root, file).replaceAll('\\', '/');
const disk = fs.readFileSync;
const inputs = {};
function readInput(file, ...args) {
    const result = disk(file, ...args);
    if (typeof file === 'string') {
        const key = rel(file);
        assert.ok(!key.startsWith('../'), 'Build input outside workspace');
        const hash = sha(disk(file));
        assert.ok(inputs[key] === undefined || inputs[key] === hash, 'Build input changed');
        inputs[key] = hash;
    }
    return result;
}
const read = name => readInput(path.join(root, name));
const json = data => Buffer.from(JSON.stringify(data, null, 2) + '\n');
const destination = path.join(root, out);
assert.ok(!fs.existsSync(path.join(root,here,'d8-build-evidence.json')), 'D8 evidence already exists');
assert.ok(!fs.existsSync(destination), 'D8 output already exists');
assert.ok(!fs.lstatSync(path.dirname(destination)).isSymbolicLink(), 'Build parent is a link');
for (const name of ['d8-build.mjs', 'd8-test.cjs', 'd8-smoke.cjs']) read(here + '/' + name);
read('tools/build-production.mjs');

let content, worker;
const sources = new Map();
const aliases = {
    './response-body.cjs': './response-body.js',
    './persistent-store.cjs': './persistent-store.js',
    '../dev/g15-g2-e1e2-isolated-guards/guards.cjs': './dev-d-body-guard.js'
};
const guard = 'dev/g15-g2-e1e2-isolated-guards/guards.cjs';
try {
    // Capture every physical input read by the existing synchronous virtual reader.
    fs.readFileSync = readInput;
    const options = { b2: true, measure: true, diagnostics: true };
    const d = require('./d8-reader.cjs').createReader(options);
    const d5 = require('./d5-reader.cjs').createReader(options);
    const d4 = require('./d4-reader.cjs').createReader(options);
    const workerOnly = new Set(['src/bootstrap-contract.js', 'src/bootstrap-coordinator.js', 'src/bootstrap-extractor.js']);
    function bundleRead(id) {
        let source;
        if (id === 'src/dev-d-body-guard.js') {
            source = read(guard).toString()
                .replaceAll('require(\'../../src/', 'require(\'./');
        } else if (id === 'src/response-body.js' || id === 'src/persistent-store.js') {
            source = d.read(id.replace(/\.js$/, '.cjs'));
        } else source = d.read(id);
        source = source.replace(/\brequire\(('[^']+')\)/g, (call, arg) =>
            aliases[arg.slice(1, -1)] ? 'require(' + JSON.stringify(aliases[arg.slice(1, -1)]) + ')' : call);
        sources.set(id, source);
        return source;
    }
    content = bundle('src/production-entry.js', id => workerOnly.has(id) ? d4.read(id) : id==='src/d1-console.js' ? d5.read(id) : bundleRead(id));
    worker = bundle('src/worker-entry.js', bundleRead);
} finally {
    fs.readFileSync = disk;
}
for (const file of Object.keys(require.cache)) readInput(file);

function graph(compiled, entry) {
    const links = JSON.parse(compiled.code.split('};const links=')[1].split(';const cache=')[0]);
    assert.deepEqual(Object.keys(links).sort(), Object.keys(compiled.sources).sort());
    const reached = new Set();
    function visit(id) {
        if (reached.has(id)) return;
        assert.ok(Object.hasOwn(links, id), 'Missing factory ' + id);
        reached.add(id);
        for (const next of Object.values(links[id])) visit(next);
    }
    visit(entry);
    assert.equal(reached.size, Object.keys(links).length);
    return { entry, links, modules: compiled.sources };
}
const graphs = { content: graph(content, 'src/production-entry.js'), worker: graph(worker, 'src/worker-entry.js') };
const requireModules = (g, ids) => ids.forEach(id => assert.ok(Object.hasOwn(g.modules, 'src/' + id + '.js'), id));
requireModules(graphs.content, ['dev-d-client','dev-d-reconcile','dev-d-accounting','dev-d-body-guard',
    'dev-d-response-policy','dev-b-authority','response-body','acquisition-owner','dev-full-l1','youtube-chat','scheduler-runtime']);
requireModules(graphs.worker, ['dev-b-authority','persistent-store','bootstrap-coordinator','bootstrap-extractor']);
for (const id of sources.keys()) assert.doesNotMatch(id, /dev-b-(client|worker)|global-spent|page-state-main|production-worker/);
const source = id => sources.get('src/' + id + '.js');
const has = (id, ...anchors) => anchors.forEach(anchor => assert.ok(source(id).includes(anchor), id + ': ' + anchor));
for (const [kind, module, call] of [['content','production-entry','startD'],
    ['worker','worker-entry','installPersistentDataWorker']]) {
    const entry = source(module), start = entry.indexOf(call + '(');
    assert.ok(start >= 0, call);
    const launch = entry.slice(start);
    const actor=kind==='content'?'CONTENT':'WORKER';
    assert.ok(launch.includes("report:require('./d1-console.js').createD1Console(globalThis,'"+actor+"')"));
    assert.equal(graphs[kind].links[graphs[kind].entry]['./d1-console.js'], 'src/d1-console.js');
    if (kind === 'content') {
        assert.match(launch, /\bb2\s*:\s*true\b/);
        assert.match(launch, /\bmeasure\s*:\s*true\b/);
    }
    if (kind==='worker') assert.equal(graphs[kind].modules['src/d1-console.js'], sha(source('d1-console')));
}
has('d1-console',"sink?.[levels[result]]?.('LF_D1', actor, stage, result, reason, ordinal, 'CROSS_CONTEXT_UNKNOWN')",
    'stages.has(stage)', 'reasons.has(reason)', 'Object.hasOwn(levels, result)');
has('dev-d-client',"report('CONTENT_START','STARTED')");
has('dev-b-authority',"report('WORKER_START','STARTED')");
assert.doesNotMatch(source('d1-console'), /\b(?:fetch|postMessage|sendMessage|XMLHttpRequest|sendBeacon)\s*\(/);

const expected = {
    p2:'7e9f107b223bce3289113512ff485a3424ea082137fa585b0a5aba1a14be68e4',
    d2:'a1b33b43e3876338584ba508abca8c659850e1b302235a6a8fbebd3595d5be91',
    d3:'2d5bf5aab15f3499e754e154d7017de37a8ed25773585d00c12c8998d33f4a37',
    d4:'3ff1b7c31b96d22ea17816846304526dc092133c13f75363c887edb7f5ede712',
    d5:'61a10aa11a7000eb40fbf2512e036c4e1742c68d6956887b942379e02df55581',
    d6:'ca356fd0a89bd070c9ed0614b0c309699afef5a971503c505150e56a04eb2dc9',
    d7:'2be17dc8b83f6782068c7aec583c4dd343bb8e35b7cc32ccedaad938edd596ed'
};
const earlier = {};
for (const [phase, hash] of Object.entries(expected)) {
    const previous = JSON.parse(read(here + '/' + phase + '-build-evidence.json'));
    const location = path.join(root, previous.out);
    const names = fs.readdirSync(location, {recursive:true, withFileTypes:true});
    assert.ok(names.every(item => !item.isSymbolicLink()));
    const files = Object.fromEntries(names.filter(item => item.isFile())
        .map(item => rel(path.join(item.parentPath,item.name)).slice(previous.out.length + 1))
        .sort().map(name => [name,sha(read(previous.out+'/'+name))]));
    assert.deepEqual(files, previous.files, phase);
    assert.equal(sha(JSON.stringify(files)), hash, phase);
    earlier[phase] = previous;
}
const allowedChanges = {
    content: ['dev-d-client','dev-d-reconcile'],
    worker: []
};
for (const kind of ['content','worker']) {
    const previous = earlier.d7.graphs[kind];
    const current = graphs[kind];
    assert.deepEqual(current.links, previous.links);
    assert.deepEqual(Object.keys(current.modules), Object.keys(previous.modules));
    const changed = Object.keys(current.modules).filter(name => current.modules[name] !== previous.modules[name]);
    assert.deepEqual(changed, allowedChanges[kind].map(name => 'src/' + name + '.js').sort());
}
has('bootstrap-extractor', 'IS_MODE_MISSING', 'function sampleLivePlayer(', "child(internal, 'playerData')", "own(broadcast, 'isLiveNow')?.value !== true");
assert.doesNotMatch(content.code + worker.code, /MODE_EVIDENCE|function observeMode\(/);
has('bootstrap-coordinator', 'validateMainResult(result, diagnosticCodes)', "stage: 'MAIN', code: 'INVALID_SOURCE'");
for (const kind of ['content','worker']) assert.deepEqual(graphs[kind].links,earlier.d6.graphs[kind].links);
has('dev-d-reconcile', 'DATA_TARGET_MISMATCH', 'canReevaluatePageLifecycle', 'WAIT_SOURCE', 'navigation.sample(lastSnapshot.target)!==navigationState');
assert.doesNotMatch(source('dev-d-reconcile'),/pageDataUpdated:\s*true/);
has('dev-d-client','navigation.hint(event)');
has('d1-console', 'EXTRACT_RESULT_ABSENT', 'DATA_TARGET_MISMATCH');
has('worker-entry','installPersistentDataWorker');
has('dev-d-client','requestPolicy:b2?B2_POLICY','measurementReceipt===null','channel.bound(info.operationId)','authority.current(candidate)');
has('dev-d-response-policy','"maxBytes":1048576');
has('acquisition-owner',"sourceProfile==='D_DEV' ? body : JSON.stringify(body)",'waitDReady');
has('dev-d-body-guard','continuation: 32768','context: 24576','body: 221214','reanchorBody: 221271',
    'utf8Bytes(encodedBody)','encodedBody = serialize(body)');
has('dev-d-accounting','readBoundedJSON(raw,responsePolicy','beforeDispatch','store.unknown(key)','body:encoded.encodedBody',"init.credentials!=='omit'");
has('response-body',"new TextDecoder('utf-8',{fatal:true})",'bytes+=value.byteLength','bytes>policy.maxBytes');
has('dev-b-authority',"result.mode!=='live'",'!config.nativeFacts','PAGE_OBSERVED');
has('dev-d-reconcile','WAIT_L1','STALE_DENY');
has('production-content', 'createDevSuccessorOwner(config, successor.localTicket)', 'const packet=devAuthority.envelope');
has('youtube-chat','devDenyImages: privateBridge?.devIsSuccessor === true','if (!cutover) {\n    devListen(window,\'message\', handleReplayDiagnosticScopeOpen)');
assert.equal(source('youtube-chat').split('D_REMOTE_IMAGES_DISABLED').length - 1, 3);
has('bootstrap-coordinator',"world: 'MAIN', func: extractBootstrap");
assert.doesNotMatch(source('bootstrap-extractor'), /\b(?:fetch|postMessage|XMLHttpRequest)\s*\(/);
assert.doesNotMatch(content.code + worker.code, /LF_CANDIDATE_A|EXTRACT_B|REVOKE_B|B_ONCE/);
const endpoints = [...new Set([...content.code.matchAll(/\/youtubei\/v1\/[a-z_\/]+\?prettyPrint=false/g)].map(m => m[0]))].sort();
assert.deepEqual(endpoints, [
    '/youtubei/v1/live_chat/get_live_chat?prettyPrint=false',
    '/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false'
]);
assert.doesNotMatch(worker.code, /\b(?:fetch|XMLHttpRequest)\s*\(/);

const original = JSON.parse(read('manifest.json'));
const manifest = productionManifest(original);
assert.deepEqual(manifest, original, 'Manifest configuration delta requires approval');
const d7Manifest = JSON.parse(read(earlier.d7.out + '/manifest.json'));
assert.deepEqual({...d7Manifest,name:original.name},manifest);
assert.equal(sha(worker.code), earlier.d7.files['dist/worker.js'], 'Worker output changed');
manifest.name = 'LiveFlow D-SECURE-V1 D8 (SPA readiness)';
const files = {
    'manifest.json': json(manifest),
    'dist/content.js': Buffer.from(content.code),
    'dist/worker.js': Buffer.from(worker.code)
};
for (const name of ['popup/popup.html','popup/popup.js','popup/popup.css','src/settings-core.js',
    ...Object.values(manifest.icons), ...fs.readdirSync(path.join(root, '_locales')).sort().map(n => '_locales/' + n + '/messages.json')]) {
    files[name] = read(name);
}
const evidence = {
    phase: 'D8-NAVIGATION-SOURCE-READINESS', out,
    command: 'node ' + here + '/d8-build.mjs',
    inputs: Object.fromEntries(Object.entries(inputs).sort()), graphs, endpoints,
    preservedArtifactHashes: expected, diagnosticModuleChanges: allowedChanges,
    manifestDiff:{name:{before:d7Manifest.name,after:manifest.name}},
    files: Object.fromEntries(Object.entries(files).sort().map(([name, bytes]) => [name, sha(bytes)]))
};
evidence.artifactSha256 = sha(JSON.stringify(evidence.files));
evidence.hashDefinition = 'SHA256 of compact JSON of the sorted relative path-to-file-SHA256 map';
fs.mkdirSync(destination);
for (const [name, bytes] of Object.entries(files)) {
    const dest = path.join(destination, name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, bytes, { flag: 'wx' });
    assert.equal(sha(disk(dest)), evidence.files[name]);
}
fs.writeFileSync(path.join(root, here, 'd8-build-evidence.json'), json(evidence), { flag: 'wx' });
console.log(JSON.stringify({ out, artifactSha256: evidence.artifactSha256, inputs: Object.keys(inputs).length,
    content: Object.keys(content.sources).length, worker: Object.keys(worker.sources).length, files: Object.keys(files).length }));
