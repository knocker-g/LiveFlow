'use strict';
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto'), {spawnSync}=require('node:child_process');
const d=__dirname, suffix=process.argv.includes('--complete')?'-complete':process.argv.includes('--reviewed')?'-reviewed':process.argv.includes('--final')?'-final':'', runs=[
    {name:'red-mutant',pattern:'^U2-N05$',mutant:'REUSE_SPENT',expected:'duplicateConsume'},
    {name:'deliberate-failure',pattern:'^U2-P07$',oracle:true,expected:'DELIBERATE_BINDING_ASSERTION'},
    {name:'green'}
];
const results=[];
const fingerprints=()=>['protocol.cjs','fixture.cjs','binding.test.cjs','run.cjs'].map(file=>({file,
    sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(d,file))).digest('hex')}));
for(const r of runs){
    const sourceBefore=fingerprints();
    const env={...process.env,BINDING_REPORT:path.join(d,r.name+suffix+'-witness.json')};
    delete env.NODE_OPTIONS; delete env.CONTRACT_MUTANT;delete env.ORACLE_FAILURE;
    if(r.mutant)env.CONTRACT_MUTANT=r.mutant;if(r.oracle)env.ORACLE_FAILURE='1';
    const args=['--test','--test-timeout=5000','--test-reporter=tap'];
    if(r.pattern)args.push('--test-name-pattern='+r.pattern);args.push(path.join(d,'binding.test.cjs'));
    const p=spawnSync(process.execPath,args,{env,encoding:'utf8',timeout:20000,maxBuffer:2*1024*1024});
    const output=(p.stdout||'')+(p.stderr||'');fs.writeFileSync(path.join(d,r.name+suffix+'.tap'),output,{flag:'wx'});
    const w=fs.existsSync(env.BINDING_REPORT)?JSON.parse(fs.readFileSync(env.BINDING_REPORT)):null;
    const sourceAfter=fingerprints();
    let valid=!p.error&&!p.signal&&p.status===(r.expected?1:0)&&JSON.stringify(sourceBefore)===JSON.stringify(sourceAfter);
    if(r.expected)valid&&=output.includes(r.expected)&&w?.reports.length===1;
    if(r.oracle)valid&&=w.reports[0].callbackErrors.some(e=>e.code==='ERR_ASSERTION'&&e.message===r.expected);
    if(!r.expected)valid&&=w?.reports.length===23&&w.reports.every(x=>x.status==='PASS'&&x.witnesses.length===x.expectedWitnesses&&x.witnesses.every(a=>a.executions===1));
    const row={name:r.name,args,exit:p.status,signal:p.signal,error:p.error?.code||null,valid,
        tests:Number(output.match(/^# tests (\d+)/m)?.[1]),pass:Number(output.match(/^# pass (\d+)/m)?.[1]),
        fail:Number(output.match(/^# fail (\d+)/m)?.[1]),namedWitnesses:w?.namedWitnesses,sourceBefore,sourceAfter};
    results.push(row);console.log(JSON.stringify(row));if(!valid)break;
}
fs.writeFileSync(path.join(d,'execution'+suffix+'.json'),JSON.stringify(results,null,2)+'\n',{flag:'wx'});
process.exitCode=results.length===runs.length&&results.every(x=>x.valid)?0:1;
