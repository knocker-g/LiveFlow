'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const file=path.join(__dirname,'fence.test.cjs');
const args=['--test','--test-timeout=5000','--test-reporter=tap',file];
const r=spawnSync(process.execPath,args,{encoding:'utf8',timeout:20000,maxBuffer:1024*1024});
const suffix=process.argv.includes('--final')?'-final':'';
fs.writeFileSync(path.join(__dirname,`focused${suffix}.tap`),(r.stdout||'')+(r.stderr||''),{flag:'wx'});
const command={command:'node --test --test-timeout=5000 --test-reporter=tap dev/g15-v1-fence-negative-fixture/fence.test.cjs',
  node:process.version,processTimeoutMs:20000,testTimeoutMs:4000,exit:r.status,signal:r.signal,error:r.error?.code||null};
fs.writeFileSync(path.join(__dirname,`execution${suffix}.json`),JSON.stringify(command,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(command));console.log((r.stdout||'').split('\n').slice(-12).join('\n'));
process.exitCode=r.status===null?2:r.status;
