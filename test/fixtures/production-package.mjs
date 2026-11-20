import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import {build} from '../../tools/build-production.mjs';
import {checkManifest} from '../../tools/ci.mjs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {exactManifest}=require('../../src/production-manifest.js');
let cached;
export function artifact() {
    if(cached)return cached;
    fs.mkdirSync('build',{recursive:true});
    const parent=fs.mkdtempSync(path.resolve('build/package-assertion-'));
    const result=build(path.join(parent,'package'));
    cached={...result,manifest:JSON.parse(fs.readFileSync(path.join(result.directory,'manifest.json')))};
    return cached;
}
export function verify(candidate=artifact(),manifest=candidate.manifest) {
    if(!exactManifest(manifest))throw Error('UNAPPROVED_MANIFEST');
    const files=Object.keys(candidate.provenance.files);
    const allowed=['manifest.json','dist/content.js','dist/worker.js','src/settings-core.js',
        'popup/popup.html','popup/popup.css','popup/popup.js','_locales/en/messages.json','_locales/ja/messages.json',
        'icons/icon16.png','icons/icon32.png','icons/icon48.png','icons/icon128.png','icons/liveflow.svg',
        'icons/preview.html','icons/preview.png','icons/rasterize.html'];
    if(JSON.stringify([...files].sort())!==JSON.stringify(allowed.sort()))throw Error('PACKAGE_RESOURCE_ENVELOPE');
    const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
    const disk=walk(candidate.directory).map(p=>path.relative(candidate.directory,p).replaceAll('\\','/')).sort();
    if(JSON.stringify(disk)!==JSON.stringify([...files,'provenance.json'].sort()))throw Error('UNDECLARED_RESOURCE');
    checkManifest(manifest,files);
    const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
    for(const [name,expected] of Object.entries(candidate.provenance.files))
        if(hash(path.join(candidate.directory,name))!==expected)throw Error('RESOURCE_DRIFT');
    for(const [name,expected] of Object.entries(candidate.provenance.content))
        if(hash(name)!==expected)throw Error('SOURCE_DRIFT');
    for(const required of ['src/acquisition-owner.js','src/private-lifetime.js','src/ten-stage-collector.js',
        'src/scheduler-runtime.js','src/diagnostic-scope-core.js','src/youtube-chat.js'])
        if(!candidate.provenance.content[required])throw Error('MISSING_OWNER_DEPENDENCY');
    if(Object.keys(candidate.provenance.content).some(p=>/page-state-main|replay-schema-probe/.test(p)))throw Error('LEGACY_OWNER');
    if(Object.keys(candidate.provenance.worker).some(p=>/acquisition-owner|chat-read-core|scheduler-runtime/.test(p)))throw Error('WORKER_AUTHORITY');
    return candidate;
}
export function invalidManifests(manifest=artifact().manifest) {
    const change=fn=>{const value=structuredClone(manifest);fn(value);return value;};
    return [change(m=>m.permissions.push('tabs')),change(m=>m.host_permissions.push('<all_urls>')),
        change(m=>m.background.service_worker='src/page-state-main.js'),
        change(m=>m.content_scripts[0].world='MAIN'),change(m=>m.content_scripts.push(structuredClone(m.content_scripts[0]))),
        change(m=>m.content_scripts[0].js.push('src/page-state-main.js')),
        change(m=>m.web_accessible_resources=[{resources:['dist/content.js'],matches:['<all_urls>']}]),
        change(m=>m.content_scripts[0].all_frames=true)];
}
