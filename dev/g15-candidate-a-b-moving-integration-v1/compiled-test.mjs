import fs from'node:fs';import path from'node:path';import vm from'node:vm';import assert from'node:assert/strict';import{createRequire}from'node:module';
import{bundle}from'../../tools/build-production.mjs';
const require=createRequire(import.meta.url),{createReader}=require('./reader.cjs'),{storage}=require('./test.cjs'),root=path.resolve('.');
const witnesses=[];function check(v,label){witnesses.push({id:(off?'OFF':'ON')+'C'+(witnesses.length+1),label,passed:!!v});assert.ok(v,label);}
let target='target';
const off=process.argv.includes('--off'),closed=process.argv.find(x=>x.startsWith('--closed='))?.split('=')[1],causal=!process.argv.includes('--no-causal');let saved=!off;
const fixtureFile=path.join(root,'test/fixtures/production-integration.js'),Module=require('node:module'),m=new Module(fixtureFile);m.filename=fixtureFile;m.paths=Module._nodeModulePaths(path.dirname(fixtureFile));
m._compile(fs.readFileSync(fixtureFile,'utf8').replace('const clientPort = {','const clientPort = { disconnect:()=>workerPort.disconnect(),').replace("videoId:'target'","videoId:options.readTarget?options.readTarget():'target'").replace("continuation:'initial'","continuation:options.readTarget?'seed-'+options.readTarget():'initial'"),fixtureFile);
const h=m.exports.fixture(JSON.parse(fs.readFileSync('manifest.json')),{install:false,mode:'live',readTarget:()=>target,animationMode:process.argv.includes('--renderer-fail')?'thenable':undefined}),listeners=new Map(),storageListeners=new Set(),messageListeners=[],installs=[];
const add=(type,fn)=>{const set=listeners.get(type)||new Set();set.add(fn);listeners.set(type,set);};const remove=(type,fn)=>listeners.get(type)?.delete(fn);
const doc=h.f.document,watch=h.f.watch;doc.querySelector=s=>s==='ytd-watch-flexy'?watch:null;doc.getElementById=()=>null;doc.addEventListener=add;doc.removeEventListener=remove;
doc.createElement=h.r.dependencies.document.createElement;doc.createTextNode=h.r.dependencies.document.createTextNode;doc.head=doc.createElement('head');doc.documentElement=doc.createElement('html');
const chat=doc.createElement('ytd-live-chat-frame');chat.hidden=false;chat.hasAttribute=k=>k==='collapsed'&&chat.hidden;chat.getAttribute=()=>null;chat.matches=s=>s.includes('live-chat-frame');chat.querySelector=()=>null;chat.getBoundingClientRect=()=>({width:300,height:500});
watch.querySelector=s=>/movie_player|html5-video-player/.test(s)?h.r.player:s.includes('live-chat-frame#chat')?chat:null;watch.contains=n=>n===chat;watch.getAttribute=()=>null;h.r.player.closest=()=>null;
const query=h.r.player.querySelector.bind(h.r.player);h.r.player.querySelector=s=>s.startsWith('video')?h.r.video:query(s);h.r.video.currentTime=0;
let random=6;h.api.runtime.getURL=p=>'chrome-extension://'+'a'.repeat(32)+'/'+p;h.api.runtime.onMessage={addListener:f=>messageListeners.push(f)};h.api.runtime.onInstalled={addListener:f=>installs.push(f)};
h.api.storage={local:{get(_k,cb){cb({LF_CANDIDATE_A_DEV_ENABLED:saved});},set(v,cb){saved=v.LF_CANDIDATE_A_DEV_ENABLED===true;cb?.();}},onChanged:{addListener:f=>storageListeners.add(f),removeListener:f=>storageListeners.delete(f)}};
h.api.runtime.sendMessage=(value,reply)=>{for(const fn of messageListeners)fn(value,h.workerPort.sender,reply);};
// Pair the controlled Animation API's Node-native finished Promise with the
// same native Promise intrinsic; do not weaken renderer's thenable rejection.
const db=storage(),realm={...h.realm,Promise,URL,TextEncoder,document:doc,location:new URL(doc.URL),crypto:{getRandomValues:b=>{b.fill(++random);return b;}},indexedDB:db.api,
 console:{log(){},warn(){},error(){}},addEventListener:add,removeEventListener:remove,MutationObserver:class{constructor(f){this.callback=f;observers.push(this);}observe(t,o){this.target=t;this.options=o;}disconnect(){this.disconnected=true;}},getComputedStyle:h.r.dependencies.window.getComputedStyle,postMessage(){throw Error('PUBLIC_BRIDGE_FORBIDDEN');}};realm.window=realm;
const observers=[],context=vm.createContext(realm),reader=createReader({causal});
if(process.argv.includes('--capture-throws'))reader.virtual['src/dev-causal.js']+="const original=module.exports;module.exports=Object.freeze({...original,...Object.fromEntries(['link','emit','display','native','l1'].map(k=>[k,()=>{throw Error('diagnostic-only');}]))});";
if(process.argv.includes('--red-capture'))reader.virtual['src/dev-causal.js']="module.exports=require('./h1g-diagnostic.js').createCapture({});module.exports=Object.freeze({...module.exports,native(){}});";
vm.runInContext(bundle('src/worker-entry.js',reader.read).code,context,{timeout:1000});for(const f of installs)f({reason:'install'});await h.flush();
vm.runInContext(bundle('src/production-entry.js',reader.read).code,context,{timeout:1000});await h.flush();h.fire();await h.flush();
let failed=null;
try{
 if(process.argv.includes('--trigger-unit')){
  const module={exports:{}};vm.runInNewContext(reader.read('src/h1g-diagnostic.js'),{module,require:()=>({nativeReasons:['PREROLL'],ownerReasons:[]})});const make=module.exports.createCapture;
  const c=make(),d={},o={},key={};c.display(d,false,key);c.display(d,true,key);c.display(d,false,key);check(!c.snapshot(d).trigger,'startup CLOSED and early OPEN->CLOSED cannot spend capture');
  c.emit(key,d,'NATIVE','UNKNOWN','PREROLL',68,true);check(c.snapshot(d).firstFailure.reason==='PREROLL','available preroll/media fact preserved as scalar');
  c.display(d,true,key);c.link(key,o,d);c.emit(o,d,'OWNER','ACTIVE');c.emit(o,d,'BATCH','ACCEPTED');check(c.snapshot(d).arming.state==='UNARMED','launch required after ACTIVE and accepted batch');c.emit(o,d,'SCHEDULER','LAUNCH_COMMITTED');check(c.snapshot(d).arming.state==='ARMED','same private identity links existing OPEN to qualified milestones');c.display(d,false,key);const bundle=c.snapshot(d);check(bundle.trigger?.owner===1&&bundle.post[0].state==='CLOSED_TRIGGER','later valid CLOSED captures same-owner trigger');c.display(d,true,key);c.display(d,false,key);check(c.snapshot(d).trigger.sequence===bundle.trigger.sequence,'one-shot capture never rearmed');
  for(const missing of ['OWNER','BATCH','SCHEDULER']){const x=make(),dx={},ox={};x.link(ox,ox,dx);x.display(dx,true,ox);for(const [k,v]of [['OWNER','ACTIVE'],['BATCH','ACCEPTED'],['SCHEDULER','LAUNCH_COMMITTED']])if(k!==missing)x.emit(ox,dx,k,v);x.display(dx,false,ox);check(!x.snapshot(dx).trigger,'missing '+missing+' cannot arm');}
  const x=make(),dx={},a={},b={};x.link(a,a,dx);x.link(b,b,dx);x.display(dx,true,a);x.emit(a,dx,'OWNER','ACTIVE');x.emit(a,dx,'BATCH','ACCEPTED');x.emit(b,dx,'SCHEDULER','LAUNCH_COMMITTED');x.display(dx,false,a);check(!x.snapshot(dx).trigger,'different Owner cannot donate launch qualification');
  const y=make(),dy={},oy={};y.link(oy,oy,dy);y.display(dy,true,oy);for(const [k,v]of [['OWNER','ACTIVE'],['BATCH','ACCEPTED'],['SCHEDULER','LAUNCH_COMMITTED']])y.emit(oy,dy,k,v);y.emit(oy,dy,'OWNER','TERMINAL');y.display(dy,false,oy);check(!y.snapshot(dy).trigger,'terminal Owner cannot arm CLOSED');
 }
 if(process.argv.includes('--capture-unit')){
  const module={exports:{}};vm.runInNewContext(reader.read('src/h1g-diagnostic.js'),{module,require:()=>({nativeReasons:[],ownerReasons:[]})});const make=module.exports.createCapture;
  const d={},o={},c=make({source:'fixture'});c.link(o,o,d);c.display(d,true,o);c.emit(o,d,'OWNER','ACTIVE');c.emit(o,d,'BATCH','ACCEPTED');c.emit(o,d,'SCHEDULER','LAUNCH_COMMITTED');
  for(let i=0;i<80;i++)c.emit(o,d,'READ',i%2?'WAIT':'DISPATCH');
  c.display(d,false,o);for(let i=0;i<80;i++)c.emit(o,d,'NATIVE',i%2?'KNOWN':'UNKNOWN','NONE',0,i%2===0);
  const b=c.snapshot(d);check(b.pre.length===32&&b.post.length===32&&b.preHistoryDropped>0,'bounded 32 pre and 32 post with dropped history');check(b.postTail==='NOT_OBSERVED'&&b.completion==='CAPTURE_ONLY_NOT_L1','capture stopping never asserts lifecycle completion');check(b.firstFailure&&Object.isFrozen(b.post[0]),'immutable first failure retained');
  const u=make(),du={};u.emit({},du,'READ','DISPATCH');u.emit({},du,'READ','DISPATCH');check(u.snapshot(du).missing.includes('CORRELATION')&&u.snapshot(du).deduplicated===1,'unknown correlation and duplicate suppression explicit');
  const api={runtime:{id:'private',getURL:p=>'extension/'+p,onMessage:{addListener:f=>api.fn=f}}};u.installOriginal(api,du,false);let replies=0;api.fn({kind:'LF_CANDIDATE_A_CONTENT_STATS'},{id:'page',url:'extension/candidate-a.html'},()=>replies++);check(replies===0,'hostile sender cannot read private bundle');api.fn({kind:'LF_CANDIDATE_A_CONTENT_STATS'},{id:'private',url:'extension/candidate-a.html'},()=>replies++);check(replies===1,'exact private extension page can read bundle');
  const unknown=u.snapshot(du);check(!JSON.stringify(unknown).includes('continuation')&&!JSON.stringify(unknown).includes('visitorData'),'scalar schema excludes acquisition secrets');
  const x=make(),dx={},ox={};x.link(ox,ox,dx);for(let i=0;i<4100;i++)x.emit(ox,dx,'READ',i%2?'WAIT':'DISPATCH');check(x.snapshot(dx).overflow&&x.snapshot(dx).sequence===4096,'sequence overflow finite and explicit');
 }
 check(h.requests.length===1&&h.connections===1,'compiled normal Original A READ');const initial=h.livePayload();if(process.argv.includes('--empty-batch'))initial.continuationContents.liveChatContinuation.actions=[];await h.answer(0,initial);h.fire();await h.flush();
 check(process.argv.includes('--empty-batch')?h.r.animations.length===0:h.r.animations.length>0,'actual renderer presence agrees with response messages');
 if(process.argv.includes('--late-enable')){h.api.storage.local.set({LF_CANDIDATE_A_DEV_ENABLED:true});}
 if(closed){
 const before=h.requests.length;chat.hidden=true;
 if(closed==='replaced')h.f.value(h.f.frame).child=new h.f.realm.Document({url:'https://www.youtube.com/live_chat?v=target'});
 if(closed==='missing')h.f.value(h.f.frame).child=null;
 for(const o of [...observers])if(!o.disconnected&&o.target===watch)o.callback([{type:'attributes',target:chat}]);await h.flush();
 const values=[];for(const fn of messageListeners)fn({kind:'LF_CANDIDATE_A_CONTENT_STATS'},{id:h.api.runtime.id,url:h.api.runtime.getURL('candidate-a.html')},v=>values.push(v));
 check(values.length===1,'exactly one authenticated status reply for Original/Candidate');
 const capture=values[0].causal;
 if(process.argv.includes('--empty-batch'))check(capture.eventCounts.RESPONSE>0&&!capture.eventCounts.ANIMATION,'accepted READ without rendered message remains distinguishable');
 if(process.argv.includes('--renderer-fail'))check(capture.eventCounts.BATCH>0&&capture.firstFailure?.kind==='CLEANUP','batch handoff and actual renderer failure distinguished');check(process.argv.includes('--empty-batch')?!capture.trigger:capture?.trigger?.kind==='NATIVE_CHAT_OPEN_TO_CLOSED','only qualified Moving visibility transition drives trigger');
 if(closed==='same'&&!process.argv.includes('--renderer-fail'))check(!capture.firstFailure,'same child CSS concealment creates no Native/Owner failure');
 else if(closed!=='same')check(capture.pre.concat(capture.post).some(e=>e.kind==='NATIVE'&&e.reason===(closed==='replaced'?'CHILD_REPLACED':'CHILD_INACCESSIBLE')),'actual Native reason captured');
 if(closed!=='same')check(capture.pre.concat(capture.post).some(e=>e.kind==='OWNER'&&e.state==='TERMINAL'),'Owner terminal follows required fact loss');
 check(h.requests.length===before&&h.connections===1&&h.injections.length===1,'capture/status adds no acquisition effects');
 const twice=[];for(const fn of messageListeners)fn({kind:'LF_CANDIDATE_A_CONTENT_STATS'},{id:h.api.runtime.id,url:h.api.runtime.getURL('candidate-a.html')},v=>twice.push(v));check(JSON.stringify(twice[0].causal)===JSON.stringify(capture),'reading bundle is passive and repeatable');
 }else{
 const oldHandlers=[...(listeners.get('yt-navigate-start')||[])],oldStorage=[...storageListeners];h.f.value(doc).url='https://www.youtube.com/';realm.location=new URL(doc.URL);
 for(const fn of [...(listeners.get('yt-navigate-start')||[])])fn({type:'yt-navigate-start'});await h.flush();
 await h.tick(50);await h.tick(100);await h.tick(150);check(h.requests.length===1,'TOP has no new acquisition');
 target='BBBBBBBBBBB';h.f.value(doc).url='https://www.youtube.com/watch?v='+target;realm.location=new URL(doc.URL);
 h.f.value(h.f.frame).child=new h.f.realm.Document({url:'https://www.youtube.com/live_chat?v='+target});
 for(const fn of [...(listeners.get('yt-navigate-finish')||[])])fn({type:'yt-navigate-finish'});await h.flush();h.fire();await h.flush();
 if(off){check(h.requests.length===1&&h.connections===1&&h.injections.length===1,'default OFF has no B or Original reissue');}
 else{
 check(h.requests.length===2,'compiled manager reaches B fixed READ');check(JSON.parse(h.requests[1].init.body).continuation==='seed-BBBBBBBBBBB','compiled B seed');
 const p=h.livePayload('B-next');p.continuationContents.liveChatContinuation.actions[0].addChatItemAction.item.liveChatTextMessageRenderer.message.runs[0].text='B-only';await h.answer(1,p);h.fire();await h.flush();
 const root=h.r.player.children.find(n=>n.id==='liveflow-overlay-root');function text(n){return[n.textContent||'',...n.children.flatMap(text)];}
 check(root&&text(root).includes('B-only'),'compiled B-only renderer text');const count=h.requests.length,kept=root;
 for(const f of oldHandlers)f({type:'yt-navigate-start'});for(const f of oldStorage)f({liveflowSettingsV1:{newValue:{version:1,displayEnabled:false}}},'local');await h.flush();check(h.requests.length===count&&kept.isConnected,'captured old shell/storage handlers cannot destroy B');
 check(h.connections===1&&h.injections.length===2,'compiled no Original reissue and one B extraction');check(db.row().state==='SPENT','real engine path spent before B');
 }
 }
}catch(e){failed=e.stack;}
const stats=[];for(const kind of['LF_CANDIDATE_A_CONTENT_STATS','LF_CANDIDATE_A_WORKER_STATS'])for(const fn of messageListeners)fn({kind},{id:h.api.runtime.id,url:h.api.runtime.getURL('candidate-a.html')},v=>stats.push(v));
console.log(JSON.stringify({witnesses,passed:witnesses.filter(w=>w.passed).length,assertions:witnesses.length,failure:failed,effectFingerprint:require('node:crypto').createHash('sha256').update(JSON.stringify(h.requests.map(r=>({url:r.url,init:r.init})))).digest('hex'),requests:h.requests.length,connections:h.connections,injections:h.injections.length,stats,limits:['compiled Source manager/Worker/Owner/Content/renderer; controlled native DOM, IDB events, HTTP and Animation','not Browser or pixel Moving']}));process.exitCode=failed?1:0;
