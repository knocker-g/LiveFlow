import fs from'node:fs';import path from'node:path';import assert from'node:assert/strict';import{createRequire}from'node:module';import{fileURLToPath}from'node:url';
import{createReader}from'./reader.mjs';
const require=createRequire(import.meta.url),dir=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(dir,'../..');
const {create}=require('./hide.cjs'),mode=process.argv[2]||'green',rows=[],witnesses=[],observations=[];let id,n;
function check(v,label){const key=id+':'+(++n);witnesses.push({id:key,label,passed:!!v});assert.ok(v,key+' '+label);}
async function setup(){const file=path.join(root,'test/fixtures/production-integration.js'),req=createRequire(file),module={exports:{}};
 new Function('require','module','exports','queueMicrotask',fs.readFileSync(file,'utf8').replace('const clientPort = {','const clientPort = { disconnect:()=>workerPort.disconnect(),'))(req,module,module.exports,queueMicrotask);
 const h=module.exports.fixture(JSON.parse(fs.readFileSync(path.join(root,'manifest.json'))),{mode:'live'}),f=h.f;
 f.options.mode='live';
 class CSSStyleDeclaration{constructor(){this.values=new Map();}getPropertyValue(k){return this.values.get(k)?.[0]||'';}getPropertyPriority(k){return this.values.get(k)?.[1]||'';}setProperty(k,v,p=''){this.values.set(k,[v,p]);}removeProperty(k){this.values.delete(k);}}
 const chat=new f.realm.Element({document:f.document,children:[f.frame],classes:new Set(),inert:false,css:new CSSStyleDeclaration()});
 f.value(f.watch).children.push(chat);f.value(f.frame).miniplayer=chat;
 h.realm.HTMLElement=f.realm.Element;h.realm.CSSStyleDeclaration=CSSStyleDeclaration;
 Object.defineProperty(f.realm.Element.prototype,'style',{get(){return f.value(this).css;}});
 Object.defineProperty(f.realm.Element.prototype,'inert',{get(){return f.value(this).inert===true;},set(v){if(f.value(this).throwInert){f.value(this).throwInert=false;throw Error('FIXTURE_MUTATION_FAILURE');}f.value(this).inert=v;}});
 const css=f.value(chat).css;css.setProperty('opacity','0.85');css.setProperty('pointer-events','auto');
 const listeners=new Set();h.api.storage={local:{get(key,cb){cb({});}},onChanged:{addListener:f=>listeners.add(f),removeListener:f=>listeners.delete(f)}};
 await h.start();const adapter=f.make();let valid=true;
 const controller=create({realm:h.realm,api:h.api,document:f.document,watch:f.watch,player:h.r.player,frame:f.frame,child:f.child,tabId:7,
  isCurrent:()=>valid&&adapter.readFacts().outcome==='KNOWN'&&h.bridge.inspect().owner!=='TERMINAL'});
 return{h,f,chat,css,controller,adapter,listeners,invalidate(){valid=false;}};
}
const tests=[
 ['U01',async()=>{const x=await setup(),frame=x.f.frame,child=x.f.child;check(x.controller.set(true),'conceal applied');const s=x.adapter.readFacts();check(s.outcome==='KNOWN'&&s.facts.frame.value===frame&&s.facts.childDocument.value===child,'actual Native identity/facts preserved');check(x.h.bridge.inspect().owner!=='TERMINAL','actual Original Owner preserved');}],
 ['U02',async()=>{const x=await setup();x.controller.set(true);await x.h.answer(0,x.h.livePayload());await x.h.tick(1000);check(x.h.requests.length===2&&x.h.injections.length===1&&x.h.connections===1,'normal continuation without Original reissue');}],
 ['U03',async()=>{const x=await setup();x.controller.set(true);await x.h.answer(0,x.h.livePayload());check(x.h.runtime.queue.snapshot().length===1,'real current-source Owner-to-scheduler feed');x.h.launch();check(x.h.r.animations.length===1,'real renderer code creates controlled animation');observations.push({case:id,queued:1,rendererAnimations:x.h.r.animations.length,actualPixels:'NOT_TESTED'});}],
 ['U04',async()=>{const x=await setup();x.controller.set(true);check(x.css.getPropertyValue('opacity')==='0'&&x.css.getPropertyPriority('opacity')==='important','visual conceal CSS');check(!x.css.getPropertyValue('display')&&!x.css.getPropertyValue('position')&&!x.css.getPropertyValue('width')&&!x.css.getPropertyValue('height'),'layout geometry properties untouched');x.controller.set(false);check(x.css.getPropertyValue('opacity')==='0.85'&&x.css.getPropertyValue('pointer-events')==='auto'&&x.f.value(x.chat).inert===false,'original presentation restored');}],
 ['U05',async()=>{const x=await setup();x.controller.set(true);if(mode==='red-input')x.f.value(x.chat).inert=false;check(x.css.getPropertyValue('pointer-events')==='none'&&x.f.value(x.chat).inert===true,'pointer and keyboard subtree disabled; Host hit testing not proven');}],
 ['U06',async()=>{const x=await setup();x.f.value(x.chat).throwInert=true;check(x.controller.set(true)===false,'mutation failure rejects conceal');check(x.css.getPropertyValue('opacity')==='0.85'&&x.css.getPropertyValue('pointer-events')==='auto'&&!x.f.value(x.chat).inert,'failure restores prior CSS/input state');check(x.h.bridge.inspect().owner!=='TERMINAL','UI failure does not revoke Owner');}],
 ['U07',async()=>{const x=await setup();x.controller.set(true);x.f.value(x.f.frame).child=null;x.h.bridge.synchronize();x.controller.validate();check(!x.controller.status().active&&x.css.getPropertyValue('opacity')==='0.85','identity loss restores UI');check(x.h.bridge.inspect().owner==='TERMINAL','actual guard remains enforced, no resurrection');}],
 ['U08',async()=>{const x=await setup();x.controller.set(true);check(x.h.injections.length===1&&x.h.requests.length===1&&x.h.connections===1,'no extra extraction/READ/Port');x.controller.dispose();check(x.listeners.size===0&&!x.controller.status().active,'dispose removes presentation listener');}],
 ['U09',async()=>{const r=createReader();check(r.virtual['src/production-content.js'].includes('uiOnlyHide?.ready()'),'DEV-only final-admission wiring');check(!fs.readFileSync(path.join(root,'src/production-content.js'),'utf8').includes('uiOnlyHide'),'normal Product untouched');check(!/\.click\(|(?:frame|root)\.remove\(|replaceChild|\.src\s*=|location\s*=/.test(fs.readFileSync(path.join(dir,'hide.cjs'),'utf8')),'no native CLOSE/detach/navigation');}]
];for(const[name,fn]of tests){id=name;n=0;try{await fn();rows.push({id,status:'PASS'});}catch(e){rows.push({id,status:'FAIL',error:e.stack});}}
console.log(JSON.stringify({mode,cases:rows,witnesses,observations,counts:{tests:rows.length,passed:rows.filter(r=>r.status==='PASS').length,assertions:witnesses.length,unique:new Set(witnesses.map(w=>w.id)).size},limits:['CSS/inert and Native access use controlled DOM doubles, no Browser layout/hit test','actual renderer logic with controlled Animation; actual Moving not proven','new controller exercised directly with actual pipeline; virtual build wiring static-only']}));process.exitCode=rows.every(r=>r.status==='PASS')?0:1;
