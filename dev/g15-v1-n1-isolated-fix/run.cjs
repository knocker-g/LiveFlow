'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const allRuns = [
    ['green-n1', ['--test-name-pattern=^RED N1-A|^N1-B|^N1-C|^CONTROL', path.join(__dirname, 'original-fence.test.cjs')]],
    ['n2-preservation', ['--test-name-pattern=^CHAR N2|^RED N2', path.join(__dirname, 'original-fence.test.cjs')]],
    ['focused', [path.join(__dirname, 'n1.test.cjs')]],
    ['regression-live', ['--test-name-pattern=actual Live validator|hide before consumption|worker loss|cancellation reentering|Document claim|real owner permit', 'test/acquisition-owner.test.js']],
    ['regression-replay', ['--test-name-pattern=aligned Bootstrap|OUTSIDE and UNKNOWN|fresh alignment Sequential|invalid Replay response', 'test/acquisition-owner-replay.test.js']],
    ['regression-startup', ['--test-name-pattern=direct fresh Watch|first same-Document|Native NOT_READY', 'test/first-watch-activation.test.js']]
];
const final = process.argv.includes('--focused-final');
const runs = final ? allRuns.filter(([name]) => name === 'focused') : allRuns;
const results = [];
for (const [name, selected] of runs) {
    const args = ['--test', '--test-timeout=5000', '--test-reporter=tap', ...selected];
    const r = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 20000, maxBuffer: 1024 * 1024 });
    const output = (r.stdout || '') + (r.stderr || '');
    fs.writeFileSync(path.join(__dirname, name + (final ? '-final' : '') + '.tap'), output, { flag: 'wx' });
    const failures = [...output.matchAll(/^not ok \d+ - (.+)$/gm)].map(m => m[1]);
    const expected = name === 'n2-preservation' && r.status === 1 && failures.length === 1 &&
        failures[0] === 'RED N2 LOCAL_FENCED at Content revoke cannot precede old Worker API entry' &&
        output.includes('POST_REVOKE_WORKER_EFFECT_ENTRY');
    const valid = expected || (r.status === 0 && !r.error);
    const result = { name, args, exit: r.status, signal: r.signal, error: r.error?.code || null,
        failures, expectedN2Red: expected, valid,
        tests: Number(output.match(/^# tests (\d+)/m)?.[1]),
        passing: Number(output.match(/^# pass (\d+)/m)?.[1]) };
    results.push(result); console.log(JSON.stringify(result));
    if (!valid) break;
}
fs.writeFileSync(path.join(__dirname, final ? 'execution-final.json' : 'execution.json'), JSON.stringify(results, null, 2) + '\n', { flag: 'wx' });
process.exitCode = results.every(r => r.valid) && results.length === runs.length ? 0 : 1;
