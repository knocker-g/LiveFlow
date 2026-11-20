'use strict';
const fs = require('node:fs'), path = require('node:path'), { spawnSync } = require('node:child_process');
const directory = __dirname;
const suffix = process.argv.includes('--final') ? '-final' : process.argv.includes('--reviewed') ? '-reviewed' : '';
const runs = [
    { name: 'original-red', baseline: true, args: ['--test-name-pattern=^D10$', path.join(directory, 'n2.test.cjs')], expected: 'N2_OWNER_ONLY_INJECTION' },
    { name: 'deliberate-failure', fault: true, args: ['--test-name-pattern=^D10$', path.join(directory, 'n2.test.cjs')], expected: 'DELIBERATE_N2_CALLBACK_FAILURE' },
    { name: 'candidate-green', args: [path.join(directory, 'n2.test.cjs')] },
    { name: 'owner-continuity', args: ['--require', path.join(directory, 'candidate-owner-preload.cjs'), '--test-name-pattern=pre-permit readiness|actual Live validator|real owner permit|cancellation reentering', 'test/acquisition-owner.test.js'] },
    { name: 'replay-zero', args: ['--require', path.join(directory, 'candidate-owner-preload.cjs'), '--test-name-pattern=aligned Bootstrap|OUTSIDE and UNKNOWN|fresh alignment Sequential', 'test/acquisition-owner-replay.test.js'] },
    { name: 'n1-regression', args: ['--require', path.join(directory, 'candidate-owner-preload.cjs'), '--test-name-pattern=real Bridge retirement|audit cancel latches|unfinished body|body exception|observer exception alone', 'dev/g15-v1-n1-isolated-fix/n1.test.cjs'] }
];
const results = [];
for (const run of runs) {
    const env = { ...process.env }; delete env.NODE_OPTIONS; delete env.N2_BASELINE; delete env.N2_ORACLE_FAULT;
    delete env.N1_ORACLE_FAULT; delete env.N1_ORACLE_REPORT;
    const reportFile = path.join(directory, run.name + suffix + '-cases.json');
    env.N2_REPORT = reportFile;
    if (run.baseline) env.N2_BASELINE = 'original';
    if (run.fault) env.N2_ORACLE_FAULT = 'assertion';
    const args = ['--test', '--test-timeout=6000', '--test-reporter=tap', ...run.args];
    const r = spawnSync(process.execPath, args, { env, encoding: 'utf8', timeout: 25000, maxBuffer: 2 * 1024 * 1024 });
    const output = (r.stdout || '') + (r.stderr || '');
    fs.writeFileSync(path.join(directory, run.name + suffix + '.tap'), output, { flag: 'wx' });
    const report = fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile)) : null;
    let valid = !r.error && !r.signal && r.status === (run.expected ? 1 : 0);
    if (run.expected) valid &&= output.includes(run.expected) && !output.includes('ReferenceError') && report?.reports.length === 1;
    if (run.name === 'original-red') {
        const actual = report?.reports[0].observations.at(-1);
        valid &&= actual?.injection === 1 && actual.reads === 0 && actual.permit === 'CONSUMED' &&
            actual.activeIndicators === 0 && actual.receiverDisconnects === 0 && report.reports[0].assertions.length === 8;
    }
    if (run.fault) valid &&= report.reports[0].callbacks.some(error => error.code === 'ERR_ASSERTION' && error.message === 'DELIBERATE_N2_CALLBACK_FAILURE');
    if (run.name === 'candidate-green') valid &&= report?.reports.length === 13 && report.reports.every(row => row.status === 'PASS');
    const result = { name: run.name, args, exit: r.status, signal: r.signal, error: r.error?.code || null,
        tests: Number(output.match(/^# tests (\d+)/m)?.[1]), passing: Number(output.match(/^# pass (\d+)/m)?.[1]),
        failing: Number(output.match(/^# fail (\d+)/m)?.[1]), expectedFailure: run.expected || null,
        countedAssertions: report?.explicitAssertions ?? null, valid };
    results.push(result); console.log(JSON.stringify(result));
    if (!valid) break;
}
fs.writeFileSync(path.join(directory, 'execution' + suffix + '.json'), JSON.stringify(results, null, 2) + '\n', { flag: 'wx' });
process.exitCode = results.length === runs.length && results.every(run => run.valid) ? 0 : 1;
