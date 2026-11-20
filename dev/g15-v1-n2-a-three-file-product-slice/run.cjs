'use strict';
const fs = require('node:fs'), path = require('node:path'), { spawnSync } = require('node:child_process');
const d = __dirname, pre = process.argv.includes('--pre');
const runs = pre ? [
    { name: 'pre-red', pattern: '^D10$', expected: 'N2_OWNER_ONLY_INJECTION' },
    { name: 'pre-oracle-failure', pattern: '^D1b$', fault: 'callback', expected: 'DELIBERATE_N2_CALLBACK_FAILURE' }
] : [
    { name: 'post-green' },
    { name: 'enrollment-negative', file: 'slice.test.cjs' },
    { name: 'post-oracle-failure', pattern: '^D10$', fault: 'assertion', expected: 'DELIBERATE_N2_CALLBACK_FAILURE' },
    { name: 'n1-regression', target: path.join(d,'n1.test.cjs'), pattern: 'real Bridge retirement|audit cancel latches|unfinished body|body exception|observer exception alone' },
    { name: 'live-continuity', target: 'test/acquisition-owner.test.js', pattern: 'pre-permit readiness|actual Live validator|real owner permit|cancellation reentering' },
    { name: 'replay-continuity', target: 'test/acquisition-owner-replay.test.js', pattern: 'aligned Bootstrap|OUTSIDE and UNKNOWN|fresh alignment Sequential' }
];
const results = [];
for (const r of runs) {
    const report = path.join(d, r.name + '-witness.json');
    const env = { ...process.env }; for (const k of ['NODE_OPTIONS','N1_ORACLE_REPORT','N1_ORACLE_FAULT','N2_BASELINE','N2_ORACLE_FAULT','N2_REPORT','SLICE_REPORT']) delete env[k];
    if (r.file === 'slice.test.cjs') env.SLICE_REPORT = report;
    else if (!r.target) env.N2_REPORT = report;
    if (r.fault) env.N2_ORACLE_FAULT = r.fault;
    const args = ['--test','--test-timeout=6000','--test-reporter=tap'];
    if (r.pattern) args.push('--test-name-pattern=' + r.pattern);
    args.push(r.target || path.join(d, r.file || 'n2.test.cjs'));
    const p = spawnSync(process.execPath,args,{ env, encoding:'utf8', timeout:25000, maxBuffer:2*1024*1024 });
    const output = (p.stdout || '') + (p.stderr || '');
    fs.writeFileSync(path.join(d,r.name+'.tap'),output,{flag:'wx'});
    const w = fs.existsSync(report) ? JSON.parse(fs.readFileSync(report)) : null;
    let valid = !p.error && !p.signal && p.status === (r.expected ? 1 : 0) && !output.includes('ReferenceError');
    if (r.expected) valid &&= output.includes(r.expected);
    if (r.name === 'pre-red') {
        const o = w?.reports[0]?.observations.at(-1);
        valid &&= w.reports.length === 1 && w.reports[0].assertions.length === 8 &&
            o.injection === 1 && o.reads === 0 && o.permit === 'CONSUMED' && o.activeIndicators === 0 && o.closeRequests === 0;
    }
    if (r.fault) valid &&= w?.reports.length === 1 && w.reports[0].callbacks.some(e=>e.code==='ERR_ASSERTION'&&e.message===r.expected);
    if (r.name === 'post-green') valid &&= w?.reports.length === 13 && w.reports.every(x=>x.status==='PASS');
    if (r.file) valid &&= w?.rows.length >= 7 && w.rows.every(x=>x.status==='PASS');
    const row = { name:r.name,args,exit:p.status,signal:p.signal,error:p.error?.code||null,valid,
        tests:Number(output.match(/^# tests (\d+)/m)?.[1]), pass:Number(output.match(/^# pass (\d+)/m)?.[1]),
        fail:Number(output.match(/^# fail (\d+)/m)?.[1]), explicitAssertions:w?.explicitAssertions||null };
    results.push(row); console.log(JSON.stringify(row));
    if (!valid) break;
}
fs.writeFileSync(path.join(d,pre?'pre-execution.json':'post-execution.json'),JSON.stringify(results,null,2)+'\n',{flag:'wx'});
process.exitCode = results.length === runs.length && results.every(x=>x.valid) ? 0 : 1;
