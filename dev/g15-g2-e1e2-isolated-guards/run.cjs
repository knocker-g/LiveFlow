'use strict';
// Only this dedicated offline suite. Each child is bounded; no sleeps or network.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const executions = [];
for (const mode of ['red-e1', 'red-e2', 'green']) {
    const r = cp.spawnSync(process.execPath, [path.join(__dirname, 'tests.cjs'), mode], { encoding: 'utf8', timeout: 15000, maxBuffer: 8 * 1024 * 1024 });
    const file = path.join(__dirname, `${process.argv[2] || "trial"}-${mode}.json`);
    const log = { mode, exitCode: r.status, signal: r.signal, error: r.error?.message || null, stderr: r.stderr, result: null };
    try { log.result = JSON.parse(r.stdout); } catch { log.rawStdout = r.stdout; }
    fs.writeFileSync(file, JSON.stringify(log, null, 2) + '\n', { flag: 'wx' });
    executions.push(log);
}
const [e1, e2, green] = executions;
const fail = (log, id) => log.exitCode === 1 && log.result?.cases.some(c => c.id === id && c.status === 'FAIL') && log.result.witnesses.some(w => w.case === id && !w.passed);
const ok = fail(e1, 'N1') && fail(e2, 'N13') && green.exitCode === 0 && green.result?.integrity;
console.log(JSON.stringify({ ok, executions: executions.map(l => ({ mode: l.mode, exitCode: l.exitCode, counts: l.result?.counts, failed: l.result?.cases.filter(c => c.status === 'FAIL').map(c => c.id), error: l.error, stderr: l.stderr })) }));
process.exitCode = ok ? 0 : 1;
