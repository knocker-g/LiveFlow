'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const directory = __dirname;
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function git(args) {
    const r = spawnSync('git', args, { encoding: 'utf8', timeout: 10000 });
    if (r.status !== 0) throw Error(r.stderr || 'Git read failed');
    return r.stdout.trim();
}
function save(name, value) {
    fs.writeFileSync(path.join(directory, name), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
}
const rows = JSON.parse(fs.readFileSync(path.join(directory, 'preexisting-hashes.json')));
const changed = rows.filter(row => hash(row.file) !== row.sha256).map(row => row.file);
const uniqueChanged = [...new Set(changed)];
if (uniqueChanged.length !== 1 || uniqueChanged[0] !== 'src/acquisition-owner.js') throw Error('Unexpected preexisting change');
const status = git(['status', '--porcelain=v1']);
const beforeStatus = fs.readFileSync(path.join(directory, 'status-before.txt'), 'utf8').trim();
const preservation = {
    head: git(['rev-parse', 'HEAD']), branch: git(['branch', '--show-current']),
    index: hash('.git/index'), staged: git(['diff', '--cached', '--name-only']),
    statusPreserved: status === beforeStatus,
    trackedDirty: status.split('\n').filter(line => !line.startsWith('??')).length,
    changedPreexistingFiles: uniqueChanged, checkedPreexistingRecords: rows.length
};
if (preservation.head !== 'be5567c05e88b84a61800bc32cd2d16acf226765' ||
    preservation.branch !== 'wip/g13-source-checkpoint-20261105' ||
    preservation.index !== 'd678670c146640603e48d2c2a26770e6ae2f28c5df1c9ed1770850854fba4fc5' ||
    preservation.staged || !preservation.statusPreserved || preservation.trackedDirty !== 36) throw Error('Baseline preservation failed');
const syntax = spawnSync(process.execPath, ['--check', 'src/acquisition-owner.js'], { encoding: 'utf8', timeout: 10000 });
if (syntax.status !== 0) throw Error('Owner syntax failed');
const diff = spawnSync('git', ['diff', '--no-index', '--', path.join(directory, 'acquisition-owner.before.txt'), 'src/acquisition-owner.js'],
    { encoding: 'utf8', timeout: 10000 });
if (diff.status !== 1) throw Error('Expected source-only diff');
fs.writeFileSync(path.join(directory, 'owner-only.diff'), diff.stdout, { flag: 'wx' });
save('preservation.json', preservation);
const historical = JSON.parse(fs.readFileSync('dev/g15-v1-fence-negative-fixture/evidence.json'));
const protectedSources = historical.sourceHashes.map(row => ({ file: row.file, before: row.sha256, after: hash(row.file) }));
const files = fs.readdirSync(directory).sort().map(name => ({ file: 'dev/g15-v1-n1-isolated-fix/' + name, sha256: hash(path.join(directory, name)) }));
const report = {
    issue: 'KNO-238', phase: 'G15-V1-N1-ISOLATED-FIX', status: 'PASS', scope: 'N1_SOURCE_AND_FOCUSED_OFFLINE_TESTS',
    baseline: preservation, sourceHashes: protectedSources,
    redBefore: { tests: 1, expectedRED: 1, actualDispatches: 1, expectedDispatches: 0, toolExecution: 'ce7224', transcript: 'red-before.txt' },
    greenAfter: { originalN1AndControls: '4/4', focused: '22/22', relatedRegression: '17/17',
        uniqueSelectedTests: 45, passing: 44, expectedN2RED: 1, unexpectedFinalFailures: 0,
        finalFocusedLog: 'focused-reviewed.tap', parserExceptionTranscript: 'parser-exceptions.txt' },
    fixtureCorrection: 'New DEV test initially used nonexistent clientPort.disconnect; corrected to fixture workerPort.disconnect, final PASS. No Product change for this error.',
    bounds: { runnerProcessTimeoutMs: 20000, nodeTestTimeoutMs: 5000, newAndCopiedTestTimeoutMs: 4000 },
    accounting: 'PRESERVED', normalContinuity: 'PRESERVED_OFFLINE',
    n2: 'UNCHANGED_EXPECTED_RED_PRE_ACCEPT_WORKER_ENTRY_HTTP_READ_ZERO', n3: 'NOT_TESTED_HISTORICAL_MODEL_ONLY',
    localReadExit: 'LOCAL_READ_EXIT_ONLY', fullProductExit: 'NOT_QUALIFIED', independentBIssuer: 'UNRESOLVED',
    productFilesChanged: ['src/acquisition-owner.js'], newArtifactDirectory: 'dev/g15-v1-n1-isolated-fix/',
    filesChangedCount: 1 + files.length + 1,
    staticSyntaxExit: syntax.status, security: 'NOT_QUALIFIED', moving: 'NOT_TESTED',
    build: 'NOT_EXECUTED', browser: 'NOT_EXECUTED', network: 'NOT_EXECUTED', linear: 'UNCHANGED', gitMutation: 'NONE',
    normativeChange: false, extraReadOrPortAuthority: false, nextGate: 'N1_REVIEW', files
};
save('evidence.json', report);
console.log(JSON.stringify({ status: report.status, changedFiles: report.filesChangedCount, preservation,
    resultSha256: hash(path.join(directory, 'result.md')), evidenceSha256: hash(path.join(directory, 'evidence.json')) }, null, 2));
