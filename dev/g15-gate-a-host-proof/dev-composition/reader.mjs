import fs from 'node:fs';import path from 'node:path';import {fileURLToPath}from'node:url';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const selected={
 'src/gate-a-contract.js':'dev/g15-gate-a-host-proof/contract.mjs',
 'src/gate-a-ledger.js':'dev/g15-gate-a-host-proof/ledger.mjs',
 'src/gate-a-auth-worker.js':'dev/g15-gate-a-host-proof/worker.mjs',
 'src/gate-a-content.js':'dev/g15-gate-a-host-proof/content.mjs',
 'src/gate-a-composition.js':'dev/g15-gate-a-host-proof/dev-composition/composition.mjs'};
const links={'./contract.mjs':'./gate-a-contract.js','../worker.mjs':'./gate-a-auth-worker.js','../ledger.mjs':'./gate-a-ledger.js','../content.mjs':'./gate-a-content.js'};
function convert(source){const names=[...source.matchAll(/export (?:const|function) (\w+)/g)].map(m=>m[1]);
 const text=source.replace(/import \{([^}]+)\} from '([^']+)';/g,(_,symbols,ref)=>{if(!links[ref])throw Error('UNAPPROVED_DEV_IMPORT');return 'const {'+symbols+'}=require('+JSON.stringify(links[ref])+');';}).replace(/export (const|function) /g,'$1 ');
 if(/\b(?:import|export)\s/.test(text.replace(/\/\/[^\n]*/g,'')))throw Error('UNSUPPORTED_DEV_MODULE');
 return "'use strict';\n"+text+'\nmodule.exports=Object.freeze({'+names.join(',')+'});\n';}
export function createReader(){const inputs={},virtual={};for(const [name,file]of Object.entries(selected)){inputs[file]=fs.readFileSync(path.join(root,file),'utf8');virtual[name]=convert(inputs[file]);}
 const worker=fs.readFileSync(path.join(root,'src/worker-entry.js'),'utf8');
 const workerCall="require('./production-worker.js').installWorker(globalThis.chrome);";
 if(!worker.includes(workerCall))throw Error('WORKER_ENTRY_DRIFT');
 virtual['src/worker-entry.js']=worker.replace(workerCall,"require('./production-worker.js').installWorker(globalThis.chrome,null,require('./gate-a-composition.js').createWorkerGate(globalThis.chrome));");
 const content=fs.readFileSync(path.join(root,'src/production-content.js'),'utf8');
 const call='createProductionBridge({ api,realm,diagnostic })';if(content.split(call).length!==2)throw Error('CONTENT_ENTRY_DRIFT');
 virtual['src/production-content.js']=content.replace(call,"createProductionBridge({ api,realm,diagnostic,gateA:require('./gate-a-composition.js').createContentGate(realm) })");
 return {inputs,virtual,read:name=>virtual[name]??fs.readFileSync(path.join(root,name),'utf8')};}
