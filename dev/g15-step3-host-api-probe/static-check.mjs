// Static source/manifest inspection only. NEVER imports/evaluates probe code.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const dir=path.dirname(fileURLToPath(import.meta.url));
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const checks=[];
function check(name,condition) {checks.push({name,status:condition?'PASS':'FAIL'});}
const m=JSON.parse(read('manifest.json'));
check('MV3_AND_METADATA',m.manifest_version===3 && m.version==='0.0.1' && m.name.includes('NOT LIVEFLOW PRODUCT'));
check('EXACT_MANIFEST_KEYS',Object.keys(m).sort().join('|')===['manifest_version','name','version','permissions','host_permissions','background','content_scripts','action','content_security_policy'].sort().join('|'));
check('STORAGE_ONLY',JSON.stringify(m.permissions)==='["storage"]');
check('LOOPBACK_ONLY',JSON.stringify(m.host_permissions)==='["http://127.0.0.1/*"]');
check('ISOLATED_FRAME0_MATCH',m.content_scripts.length===1 && m.content_scripts[0].world==='ISOLATED' && m.content_scripts[0].all_frames===false && JSON.stringify(m.content_scripts[0].matches)==='["http://127.0.0.1/probe-page.html"]');
const entry=[m.background.service_worker,...m.content_scripts[0].js,m.action.default_popup];
check('ENTRYPOINTS_PRESENT',entry.every(f=>!f.includes('..')&&fs.existsSync(path.join(dir,f))) && m.background.type==='module');
check('NO_EXTERNAL_FIXTURE_ASSETS',!/<script|<iframe|<img|<link|<form/i.test(read('probe-page.html')));
check('NO_INLINE_POPUP_JS',read('probe-result.html').includes('src="probe-result.js"') && !/\bon\w+\s*=/i.test(read('probe-result.html')));
for(const file of ['sw.js','content.js','protocol.js','probe-result.js']) {
  const source=read(file);
  const parsed=spawnSync(process.execPath,['--check','--input-type=module'],{input:source,encoding:'utf8'});
  check('SYNTAX_'+file,parsed.status===0);
  check('LOCAL_IMPORTS_'+file,[...source.matchAll(/from\s+['"]([^'"]+)['"]/g)].every(x=>x[1]==='./protocol.js'));
  check('NO_ACQUISITION_OR_NETWORK_'+file,!/\b(fetch|XMLHttpRequest|WebSocket|EventSource|importScripts|executeScript|createOwner|createBootstrapCourier|eval)\s*\(|\bruntime\s*\.\s*connect\s*\(|\bimport\s*\(/.test(source) && !/\.\.\/|youtube\.com|storage\.(local|sync)/i.test(source));
  check('NO_SECRET_LOG_SINK_'+file,!/\bconsole\s*\.|innerHTML|postMessage|localStorage|sessionStorage/.test(source));
}
const worker=read('sw.js'),content=read('content.js'),popup=read('probe-result.js');
check('TRUSTED_CONTEXTS_DECLARED',worker.includes("accessLevel:'TRUSTED_CONTEXTS'"));
check('ACTUAL_SENDER_FIELDS_PRESENT',['sender.documentId','sender.frameId','sender?.id','sender?.tab?.id'].every(s=>worker.includes(s)));
check('NO_TUPLE_FROM_REQUEST',!worker.includes('message.documentId')&&!worker.includes('message.tabId'));
check('PRIVATE_HOLDER_NONEXPORTABLE',content.includes("false,['sign','verify']") && content.includes("exportPublic('jwk',keys.publicKey)") && !content.includes("exportPublic('jwk',keys.privateKey)"));
check('RETIREMENT_DECLARED',content.includes("addEventListener('pagehide'") && content.includes('retired=true;privateKey=null'));
check('ZERO_EFFECT_RESULTS',worker.includes('authorizedNewEffect:false') && !worker.includes('authorizedNewEffect:true'));
check('READOUT_NO_WORKER_TRANSPORT',!popup.includes('sendMessage')&&!popup.includes('connect(')&&popup.includes('get(KEYS.summary)')&&popup.includes('output.textContent'));
check('NO_TIMER_OR_POLLING',[worker,content,popup].every(s=>!/setInterval|setTimeout|alarms\./.test(s)));
const transcript=s=>s.match(/function transcript\(c\)\s*\{([^}]+)\}/)?.[1].replace(/\s+/g,'');
check('FIXED_TRANSCRIPT_MATCH',!!transcript(content)&&transcript(content)===transcript(read('protocol.js')));
const result={scope:'STATIC_ONLY_NO_PROBE_EXECUTION',checks,pass:checks.filter(c=>c.status==='PASS').length,total:checks.length};
fs.writeFileSync(path.join(dir,'static-results.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result));
if(result.pass!==result.total)process.exitCode=1;
