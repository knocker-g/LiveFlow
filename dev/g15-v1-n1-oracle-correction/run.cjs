'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const directory = __dirname;
const round = process.argv.includes('--reviewed') ? '-reviewed' : '';
const testFile = path.resolve('dev/g15-v1-n1-isolated-fix/n1.test.cjs');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const testHash = hash(testFile);
const pair = '--test-name-pattern=audit cancel latches before refusal';
const runs = [
    { name: 'deliberate-failure', args: [pair, testFile], fault: true, expectedFailure: 'DELIBERATE_CALLBACK_ASSERTION' },
    { name: 'pre-n1', args: ['--require', path.join(directory, 'before-owner.cjs'), pair, testFile], expectedFailure: 'POST_RETIREMENT_READ' },
    { name: 'post-n1', args: [pair, testFile] },
    { name: 'focused', args: [testFile] },
    { name: 'startup', args: ['--test-name-pattern=direct fresh Watch|first same-Document|Native NOT_READY', 'test/first-watch-activation.test.js'] },
    { name: 'live', args: ['--test-name-pattern=actual Live validator|hide before consumption|worker loss|cancellation reentering|Document claim|real owner permit', 'test/acquisition-owner.test.js'] },
    { name: 'replay', args: ['--test-name-pattern=aligned Bootstrap|OUTSIDE and UNKNOWN|fresh alignment Sequential|invalid Replay response', 'test/acquisition-owner-replay.test.js'] },
    { name: 'exceptions', args: ['--test-name-pattern=original message objects and exact thrown exception|parser exception keeps visited prefix', 'test/parser-ticket-audit.test.js'] },
    { name: 'n2', args: ['--test-name-pattern=^CHAR N2|^RED N2', path.join(directory, 'original-fence.test.cjs')], expectedFailure: 'POST_REVOKE_WORKER_EFFECT_ENTRY' }
];
const results = [];
for (const run of runs) {
    if (hash(testFile) !== testHash) throw Error('FIXTURE_CHANGED_BETWEEN_RUNS');
    const env = { ...process.env };
    delete env.NODE_OPTIONS;
    delete env.N1_ORACLE_FAULT;
    delete env.N1_ORACLE_REPORT;
    const reportFile = path.join(directory, run.name + round + '-witnesses.json');
    if (run.args.includes(testFile)) env.N1_ORACLE_REPORT = reportFile;
    if (run.fault) env.N1_ORACLE_FAULT = 'callback-assertion';
    const args = ['--test', '--test-timeout=5000', '--test-reporter=tap', ...run.args];
    const r = spawnSync(process.execPath, args, { env, encoding: 'utf8', timeout: 20000, maxBuffer: 1024 * 1024 });
    const output = (r.stdout || '') + (r.stderr || '');
    fs.writeFileSync(path.join(directory, run.name + round + '.tap'), output, { flag: 'wx' });
    const tests = Number(output.match(/^# tests (\d+)/m)?.[1]);
    const failing = Number(output.match(/^# fail (\d+)/m)?.[1]);
    const witness = fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile)) : null;
    let valid = r.status === (run.expectedFailure ? 1 : 0) && !r.error && !r.signal;
    if (run.expectedFailure) valid &&= output.includes(run.expectedFailure) && failing === (run.name === 'n2' ? 1 : 2);
    if (['deliberate-failure', 'pre-n1', 'post-n1', 'focused'].includes(run.name)) {
        valid &&= witness?.oracleReports.length === 2 && witness.oracleReports.every(report =>
            Object.keys(report.witnesses).length === 6 && Object.values(report.witnesses).every(count => count === 1) &&
            report.entered === 1 && (run.name === 'pre-n1' ? ['NONE', 'RETIREMENT_VIOLATION'].includes(report.errorClass) :
                report.errorClass === (run.fault ? 'ASSERTION_FAILURE' : 'NONE')));
    }
    if (run.name === 'pre-n1') valid &&= tests === 2 && witness.oracleReports.every(report => report.postRetirementDispatches > 0) &&
        !output.includes('ReferenceError') && !output.includes('MISSING_ORACLE_WITNESS');
    if (['post-n1', 'focused'].includes(run.name)) valid &&= witness.oracleReports.every(report => report.postRetirementDispatches === 0);
    if (run.name === 'deliberate-failure') valid &&= witness.oracleReports.every(report =>
        report.callbackFailures.length === 1 && report.callbackFailures[0].code === 'ERR_ASSERTION' &&
        report.callbackFailures[0].message === 'DELIBERATE_CALLBACK_ASSERTION');
    const result = { name: run.name, args, fixtureSHA256: testHash, node: process.version, exit: r.status,
        signal: r.signal, error: r.error?.code || null, tests,
        passing: Number(output.match(/^# pass (\d+)/m)?.[1]), failing,
        expectedFailure: run.expectedFailure || null, explicitAssertions: witness?.explicitAssertions ?? null,
        assertionCountScope: witness?.assertionScope || 'existing uninstrumented regression or historical fixture counter', valid };
    results.push(result); console.log(JSON.stringify(result));
    if (!valid) break;
}
fs.writeFileSync(path.join(directory, 'execution' + round + '.json'), JSON.stringify(results, null, 2) + '\n', { flag: 'wx' });
process.exitCode = results.length === runs.length && results.every(result => result.valid) ? 0 : 1;
