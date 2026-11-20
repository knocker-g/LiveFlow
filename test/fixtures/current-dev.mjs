import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import vm from 'node:vm';
import {build,verify} from '../../tools/build-density-comparison.mjs';
let packages;const modules=new WeakMap();
export function currentPackages(){return packages||(packages=build(path.resolve('build/current-dev-test-'+crypto.randomUUID())));}
export function currentModule(pkg,name) {
    verify(pkg.directory);
    if(modules.has(pkg))return modules.get(pkg)[name];
    const code=fs.readFileSync(path.join(pkg.directory,'dist/content.js'),'utf8');
    // Offline local module return only, absent from the shipped bytes and globals.
    const names=['src/youtube-chat.js','src/current-dev-observation.js','src/phase5-tuning.js','src/opportunity-aware-density.js'];
    const result=vm.runInNewContext(code.replace('load("src/production-entry.js");',
        'return Object.fromEntries('+JSON.stringify(names)+'.map(name=>[name,load(name)]));'));
    modules.set(pkg,result);return result[name];
}
