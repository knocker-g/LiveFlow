import vm from 'node:vm';
import path from 'node:path';
import {createRequire} from 'node:module';
import {bundle} from '../../tools/build-production.mjs';
const require=createRequire(import.meta.url);
const {fixture}=require('./production-integration.js');
const {STORAGE_KEY}=require('../../src/settings-core.js');
export async function compiledFixture(manifest,options={}) {
    const f=fixture(manifest,{...options,install:false}), listeners=new Map(), publications=[], writes=[];
    const add=(name,fn)=>{const values=listeners.get(name)||[];values.push(fn);listeners.set(name,values);};
    if(options.display===false)f.api.storage={local:{get(_key,callback){callback({[STORAGE_KEY]:{version:1,displayEnabled:false}});},
        set(value,callback){writes.push(value);callback();}},onChanged:{addListener(){}}};
    const doc=f.f.document,watch=f.f.watch;
    doc.querySelector=selector=>selector==='ytd-watch-flexy'?watch:null;
    doc.getElementById=()=>null;doc.addEventListener=add;
    doc.createElement=f.r.dependencies.document.createElement;
    doc.createTextNode=f.r.dependencies.document.createTextNode;
    watch.querySelector=selector=>/movie_player|html5-video-player/.test(selector)?f.r.player:null;
    watch.getAttribute=()=>null;f.r.player.closest=()=>null;
    const query=f.r.player.querySelector.bind(f.r.player);
    f.r.player.querySelector=selector=>selector.startsWith('video')?f.r.video:query(selector);
    const debug=[];
    const realm={...f.realm,URL,TextEncoder,document:doc,location:new URL(doc.URL),console:{log(value){debug.push(value);},warn(){},error(){}},
        addEventListener:add,queueMicrotask,MutationObserver:class{observe(){}disconnect(){}},
        postMessage(value){publications.push(value);},getComputedStyle:f.r.dependencies.window.getComputedStyle};
    realm.window=realm;
    const worker=path.relative(process.cwd(),require.resolve('../../src/worker-entry.js')).replaceAll('\\','/');
    const content=path.relative(process.cwd(),require.resolve('../../src/production-entry.js')).replaceAll('\\','/');
    vm.runInNewContext(bundle(worker).code,realm);
    // Offline-only private module return; no global callback or shipped API.
    const code=options.contentCode||bundle(content).code;
    const privateDev=options.privateDev?vm.runInNewContext(code.replace('load("src/production-entry.js");',
        'load("src/production-entry.js");return load("src/current-dev-observation.js");'),realm):null;
    if(!options.privateDev)vm.runInNewContext(code,realm);
    await f.flush();f.fire();await f.flush();
    return {f,realm,listeners,publications,writes,debug,privateDev,
        async send(data,overrides={}){
            for(const fn of listeners.get('message')||[])fn({source:realm,origin:realm.location.origin,data,...overrides});
            await f.flush();f.fire();await f.flush();
        }};
}
