'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const directory = __dirname;
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const read = file => JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8').replace(/^\uFEFF/, ''));
function git(args) {
    const r = spawnSync('git', args, { encoding: 'utf8', timeout: 10000 });
    if (r.status !== 0) throw Error('GIT_READ_FAILED');
    return r.stdout.trim();
}
function save(name, value) {
    fs.writeFileSync(path.join(directory, name), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
}
const baseline = read('baseline.json');
const priorDirectory = path.resolve('dev/g15-v1-n1-isolated-fix');
const prior = JSON.parse(fs.readFileSync(path.join(priorDirectory, 'evidence.json')));
const changedExisting = prior.files.filter(row => hash(row.file) !== row.sha256).map(row => row.file);
const sourceUnchanged = baseline.SourceHashes.every(row => hash(row.file) === row.after);
const fixture = 'dev/g15-v1-n1-isolated-fix/n1.test.cjs';
const preservation = {
    head: git(['rev-parse', 'HEAD']), branch: git(['branch', '--show-current']), index: hash('.git/index'),
    staged: git(['diff', '--cached', '--name-only']), statusPreserved: git(['status', '--porcelain=v1']) === baseline.Status.trim(),
    sourceUnchanged, changedPriorFiles: changedExisting,
    historicalResultPreserved: hash(path.join(priorDirectory, 'result.md')) === baseline.PriorResultSHA,
    historicalEvidencePreserved: hash(path.join(priorDirectory, 'evidence.json')) === baseline.PriorEvidenceSHA,
    beforeOwner: hash(path.join(priorDirectory, 'acquisition-owner.before.txt')),
    afterOwner: hash('src/acquisition-owner.js'),
    originalN2FixtureCopy: hash(path.join(directory, 'original-fence.test.cjs')) === hash(path.join(priorDirectory, 'original-fence.test.cjs')),
    originalN2HelperCopy: hash(path.join(directory, 'helpers.cjs')) === hash(path.join(priorDirectory, 'helpers.cjs'))
};
if (preservation.head !== baseline.Head || preservation.branch !== baseline.Branch ||
    preservation.index !== baseline.Index || preservation.staged || !preservation.statusPreserved ||
    !sourceUnchanged || !preservation.historicalResultPreserved || !preservation.historicalEvidencePreserved ||
    changedExisting.length !== 1 || changedExisting[0] !== fixture ||
    preservation.beforeOwner !== '5899e502696fd1a365921bbaea10759fb1928620cb97f7284185a378028a59d4' ||
    preservation.afterOwner !== '24af63ec555e8d7f59217670e00339e90c4ccfe7bb091a75ea2f5e7de6ed0140' ||
    !preservation.originalN2FixtureCopy || !preservation.originalN2HelperCopy) throw Error('PRESERVATION_FAILED');
const executions = read('execution-reviewed.json');
if (executions.length !== 9 || executions.some(run => !run.valid)) throw Error('INCOMPLETE_FINAL_EXECUTION');
const witness = Object.fromEntries(['deliberate-failure', 'pre-n1', 'post-n1', 'focused'].map(name =>
    [name, read(name + '-reviewed-witnesses.json')]));
const diff = spawnSync('git', ['diff', '--no-index', '--', path.join(directory, 'n1.test.before.cjs.txt'), fixture],
    { encoding: 'utf8', timeout: 10000 });
if (diff.status !== 1) throw Error('MISSING_FIXTURE_DIFF');
fs.writeFileSync(path.join(directory, 'test-only.diff'), diff.stdout, { flag: 'wx' });
save('preservation.json', preservation);
const files = fs.readdirSync(directory).sort().map(name => ({ file: 'dev/g15-v1-n1-oracle-correction/' + name, sha256: hash(path.join(directory, name)) }));
const evidence = {
    issue: 'KNO-238', phase: 'G15-V1-N1-ORACLE-CORRECTION', status: 'PASS', baseline: preservation,
    changedExistingFiles: [{ file: fixture, before: baseline.OriginalTestSHA, after: hash(fixture) }],
    sameFixtureAcrossReviewedRuns: executions.every(run => run.fixtureSHA256 === hash(fixture)),
    executions, witnesses: witness,
    deliberateFailure: 'DETECTED_2_ASSERTION_FAILURES_EXIT_1', preN1: 'EXPECTED_RED_2_POST_RETIREMENT_READ_EXIT_1',
    postN1: 'GREEN_2_OF_2_EXIT_0', correctedSuite: '22_OF_22_177_EXPLICIT_ASSERTIONS_EXIT_0',
    regressions: '17_OF_17_EXIT_0', regressionAssertionCounts: 'NOT_INSTRUMENTED',
    n2: { status: 'UNCHANGED', classification: 'PRE_ACCEPT_ONLY_EXPECTED_RED', assertions: read('assertions.json'), trace: read('traces.json') },
    initialAttempt: { file: 'execution.json', classification: 'INVALID_PAIRED_EVIDENCE',
        reason: 'Pre-N1 Replay inner timer READ violation initially classified as generic callback assertion failure. Test-only labeling/classification corrected, no Product change.' },
    productSourceChanged: false, historicalRecordsChanged: false, testFilesChanged: true,
    security: 'NOT_QUALIFIED', moving: 'NOT_TESTED', n3: 'MODEL_ONLY_NOT_EXECUTED',
    fullProductExit: 'NOT_QUALIFIED', successorAuthorized: false,
    build: 'NOT_EXECUTED', browser: 'NOT_EXECUTED', gitMutation: 'NONE', linearModification: 'NONE',
    nextGate: 'N1_ACCEPTANCE_REVIEW', files
};
save('evidence.json', evidence);
console.log(JSON.stringify({ status: 'PASS', preservation, testSHA256: hash(fixture),
    resultSHA256: hash(path.join(directory, 'result.md')), evidenceSHA256: hash(path.join(directory, 'evidence.json')) }, null, 2));
