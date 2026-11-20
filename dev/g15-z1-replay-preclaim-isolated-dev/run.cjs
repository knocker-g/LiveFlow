'use strict';
const fs=require('fs'),cp=require('child_process'),path=require('path');
const prefix=process.argv[2] || 'run', rows=[];
for(const mode of ['red-eager','green']) {
    const child=cp.spawnSync(process.execPath,[path.join(__dirname,'tests.cjs'),mode],{encoding:'utf8',timeout:10000,maxBuffer:4*1024*1024});
    const row={mode,exit:child.status,signal:child.signal,error:child.error?.message||null,stderr:child.stderr};
    try {row.result=JSON.parse(child.stdout);}catch{row.raw=child.stdout;}
    fs.writeFileSync(path.join(__dirname,`${prefix}-${mode}.json`),JSON.stringify(row,null,2)+'\n',{flag:'wx'});rows.push(row);
}
const [red,green]=rows;
const ok=red.exit===1&&red.result?.tests.some(t=>t.id==='P4'&&t.status==='FAIL')&&red.result?.witnesses.some(w=>w.id==='P4:A2'&&!w.passed)&&green.exit===0;
console.log(JSON.stringify({ok,runs:rows.map(r=>({mode:r.mode,exit:r.exit,counts:r.result?.counts,failed:r.result?.tests.filter(t=>t.status==='FAIL').map(t=>({id:t.id,error:t.error})),error:r.error,stderr:r.stderr}))}));
process.exitCode=ok?0:1;
