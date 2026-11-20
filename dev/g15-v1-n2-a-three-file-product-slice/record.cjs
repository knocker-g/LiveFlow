'use strict';
// Evidence writer only: never loads Product modules or runs tests.
const fs = require('node:fs'), cp = require('node:child_process'), crypto = require('node:crypto');
const d = __dirname, root = process.cwd();
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const read = f => JSON.parse(fs.readFileSync(d + '/' + f));
const git = (...args) => cp.execFileSync('git', args, { encoding: 'utf8' }).trim();
const baseline = read('baseline.json');
const existing = ['src/acquisition-owner.js', 'src/production-content.js'];
const changed = baseline.fingerprints.filter(x => !fs.existsSync(x.file) || sha(fs.readFileSync(x.file)) !== x.sha256).map(x => x.file);
const unexpected = changed.filter(f => !existing.includes(f));
const index = sha(fs.readFileSync('.git/index'));
if (unexpected.length || index !== baseline.index || git('rev-parse','HEAD') !== baseline.head ||
    git('branch','--show-current') !== baseline.branch || git('diff','--cached','--name-only') !== baseline.staged) throw Error('PRESERVATION_FAILED');
const sources = []; let patch = '';
for (const file of [...existing, 'src/owner-terminal-link.js']) {
    const before = d + '/' + file.split('/').at(-1) + '.before.txt';
    if (fs.existsSync(before)) {
        const p = cp.spawnSync('git',['-c','core.autocrlf=false','diff','--no-index','--',before,file],{encoding:'utf8'});
        if (![0,1].includes(p.status)) throw Error('DIFF_FAILED');
        patch += p.stdout;
    } else patch += '--- /dev/null\n+++ ' + file + '\n' + fs.readFileSync(file,'utf8').split('\n').map(l=>'+'+l).join('\n') + '\n';
    sources.push({ file, before:fs.existsSync(before)?sha(fs.readFileSync(before)):null, after:sha(fs.readFileSync(file)),
        integrationLines: fs.readFileSync(file,'utf8').split('\n').map((text,i)=>({line:i+1,text})).filter(x=>
            /terminalNotice|notifyRevocation|terminalNotifier|revocationNotified|createOwnerTerminalLink|disconnect.call|bind\(owner|revoke\(owner/.test(x.text)) });
}
fs.writeFileSync(d+'/product-slice.diff',patch,{flag:'wx'});
const n2 = read('post-green-witness.json'), enrollment = read('enrollment-final-witness.json');
fs.writeFileSync(d+'/negative-case-mapping.json',JSON.stringify(n2.reports,null,2)+'\n',{flag:'wx'});
const evidence = {
    phase:'G15-V1-N2-A-THREE-FILE-PRODUCT-SLICE',status:'PASS',qualification:'SCOPED_PRODUCT_SOURCE_OFFLINE_ONLY',
    approval:'58fba227-b9ec-408b-96e0-d4cca38582a1',parentLatestRead:'0f9833e4-0ee4-4f54-899b-6bfff05a59dd',
    baseline:{head:baseline.head,branch:baseline.branch,indexBefore:baseline.index,indexAfter:index,indexPreserved:true,
        stagedBefore:baseline.staged,stagedAfter:git('diff','--cached','--name-only'),trackedDirtyBefore:36,
        trackedDirtyAfter:git('ls-files','--modified').split('\n').length},
    preservation:{existingFingerprints:baseline.fingerprints.length,changedExisting:changed,unexpected,unrelatedPreserved:true},
    sources,pre:read('pre-execution.json'),post:read('post-execution.json'),enrollmentFinal:read('enrollment-final-execution.json'),
    oracle:{n2Cases:n2.reports.length,n2NamedWitnesses:n2.reports.reduce((n,r)=>n+r.assertions.length,0),n2IntegrityAssertions:26,
        n2TotalAssertions:n2.explicitAssertions,enrollmentCases:enrollment.rows.length,
        enrollmentNamedWitnesses:enrollment.rows.reduce((n,r)=>n+r.checks.length,0),enrollmentIntegrityAssertions:20,
        n1OracleBytesUnchanged:sha(fs.readFileSync(d+'/n1.test.cjs'))===sha(fs.readFileSync('dev/g15-v1-n1-isolated-fix/n1.test.cjs')),
        deliberateFailures:'pre and post exit 1; ERR_ASSERTION captured outside swallowed callback'},
    equivalence:{product:'untransformed current source, actual unchanged Worker/Courier; controlled native/transport dependencies',
        n1:'corrected oracle bytes unchanged; new helper supplies missing fake clientPort.disconnect as void local request, peer delivery unobserved',
        D8:'same ID/witness: independently observed native disconnect exception replaces DEV-only helper status; denied receipt, primary error and no READ still checked',
        D6:'Port method captured at enrollment; late method replacement intentionally not selected. Actual notifier reentry checked by E10; native sink reentry E2.',
        enrollment:'E6 before Owner identity is Bridge-retire GREEN control. E8 retires before/after bind, private constructor connect, and initial entropy before factory returns.'},
    boundaries:{localDisconnect:'not peer observation',observedRevocation:'controlled native onDisconnect event only',
        inFlight:'not completed by disconnect',receipt:'LOCAL_READ_EXIT_ONLY',fullProductExit:'NOT_QUALIFIED',remotePhysical:'UNKNOWN',
        durableSpend:'NOT_IMPLEMENTED',successorAuthority:false,security:'NOT_QUALIFIED',moving:'NOT_TESTED',build:false,browser:false,linearWrites:false},
    remaining:['Host disconnect delivery order/receiver multiplicity','Worker loss/restart and durable spend',
        'Already-started injection and remote physical completion','Actual Moving on separately approved fresh Build',
        'C01 genuine-B, C02 exposure and C03 full-product/local-fence contract unresolved'],
    nextGate:'INDEPENDENT_SCOPED_SOURCE_AND_EVIDENCE_REVIEW; no automatic Build/Host/implementation'
};
evidence.artifacts=fs.readdirSync(d).filter(f=>fs.statSync(d+'/'+f).isFile()).map(file=>({file:'dev/g15-v1-n2-a-three-file-product-slice/'+file,sha256:sha(fs.readFileSync(d+'/'+file))}));
fs.writeFileSync(d+'/evidence.json',JSON.stringify(evidence,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({preservation:evidence.preservation,sources:sources.map(({file,before,after})=>({file,before,after})),oracle:evidence.oracle}));
