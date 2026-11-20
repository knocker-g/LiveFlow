'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const {createProductionBridge}=require('../src/production-content');
const {createRecorder}=require('../src/dev-startup-diagnostic');
const manifest=JSON.parse(fs.readFileSync('build/replay-z-production-20261029-final/manifest.json'));
function setup(options={}) {
 let hooks,active,starts=0;const output=[];const diagnostic=createRecorder({log:x=>output.push(x)});
 const file=path.resolve('test/fixtures/production-integration.js'),m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));const req=m.require.bind(m);
 m.require=n=>n==='../../src/production-content'?{createProductionBridge(config){const b=createProductionBridge(config);return {...b,bind(value){hooks=value;b.bind(value);}};}}:req(n);
 m._compile(fs.readFileSync(file,'utf8'),file);const f=m.exports.fixture(manifest,{mode:'live',...options});
 const realm=f.realm;realm.document=f.f.document;const listeners=new Map();
 realm.addEventListener=(n,fn)=>{if(!listeners.has(n))listeners.set(n,new Set());listeners.get(n).add(fn);};
 realm.removeEventListener=(n,fn)=>listeners.get(n)?.delete(fn);
 const emit=(n)=>{for(const fn of [...(listeners.get(n)||[])])fn({targetId:'forged',document:{}});};
 const source=path.resolve('src/production-content.js'),s=new Module(source,module);s.filename=source;s.paths=Module._nodeModulePaths(path.dirname(source));const original=s.require.bind(s);
 // Only UI installation is a seam. Actual original Bridge, Worker, Native,
 // Owner, MAIN and Port receive/complete/flush execute without replacement.
 s.require=n=>n==='./youtube-chat.js'?{startContent({createBridge}){starts++;active=createBridge();active.bind(hooks);active.start();options.reenter?.(emit);}}:original(n);
 s._compile(fs.readFileSync(source,'utf8'),source);
 function url(raw){f.f.value(f.f.document).url=raw;f.workerPort.sender.url=raw;}
 url(options.direct?'https://www.youtube.com/watch?v=target':'https://www.youtube.com/');
 return {f,realm,emit,url,output,listeners,install:()=>s.exports.startProduction(realm,diagnostic),get starts(){return starts;},get active(){return active;},async settle(){await f.flush();f.fire();await f.flush();},close(){active?.retire();}};
}
test('TOP installs dormant listeners only, forged hints carry no authority',async()=>{const h=setup();assert.equal(h.install(),false);h.emit('yt-page-data-updated');await h.settle();assert.equal(h.starts,0);assert.equal(h.f.connections,0);assert.equal(h.f.injections.length,0);assert.equal(h.f.requests.length,0);});
for(const route of ['/watch?v=target','/live/target'])test('first same-Document '+route+' uses canonical Port/Owner/READ once',async()=>{const h=setup({reenter:emit=>emit('yt-navigate-finish')});h.install();h.url('https://www.youtube.com'+route);h.emit('yt-navigate-finish');h.emit('yt-page-data-updated');await h.settle();assert.equal(h.starts,1);assert.equal(h.f.connections,1);assert.equal(h.f.injections.length,1);assert.equal(h.f.requests.length,1);assert.ok(h.output.some(x=>x.endsWith(':C_BOOTSTRAP_ACCEPTED_RETURN')));assert.equal(h.active.inspect().owner,'READING');assert.equal(h.install(),false);h.close();});
test('direct fresh Watch retains immediate original startup',async()=>{const h=setup({direct:true});assert.equal(h.install(),true);await h.settle();assert.equal(h.starts,1);assert.equal(h.f.requests.length,1);h.close();});
for(const route of ['/watch','/watch?v=x&v=x','/live/','/watch?v='])test('malformed Watch disposes dormant admission '+route,async()=>{const h=setup();h.install();h.url('https://www.youtube.com'+route);h.emit('yt-navigate-finish');h.url('https://www.youtube.com/watch?v=target');h.emit('yt-navigate-finish');await h.settle();assert.equal(h.starts,0);assert.equal(h.f.connections,0);});
test('pagehide and replaced Document permanently dispose dormant state',async()=>{for(const kind of ['pagehide','document']){const h=setup();h.install();if(kind==='pagehide')h.emit('pagehide');else h.realm.document=new h.realm.Document({url:'https://www.youtube.com/watch?v=target'});h.url('https://www.youtube.com/watch?v=target');h.emit('yt-navigate-finish');h.realm.document=h.f.f.document;h.emit('yt-page-data-updated');await h.settle();assert.equal(h.starts,0);assert.equal(h.f.connections,0);}});
test('native URL getter ignores own URL expando wake claim',async()=>{const h=setup();h.install();Object.defineProperty(h.f.f.document,'URL',{value:'https://www.youtube.com/watch?v=target'});h.emit('yt-navigate-finish');await h.settle();assert.equal(h.starts,0);assert.equal(h.f.connections,0);});
test('Native NOT_READY waits under original operation, later readiness grants no duplicate',async()=>{const h=setup();h.f.f.value(h.f.r.video).readyState=1;h.install();h.url('https://www.youtube.com/watch?v=target');h.emit('yt-navigate-finish');await h.settle();assert.equal(h.f.injections.length,0);assert.equal(h.f.requests.length,0);h.f.f.value(h.f.r.video).readyState=4;h.active.synchronize();await h.settle();assert.equal(h.starts,1);assert.equal(h.f.connections,1);assert.equal(h.f.injections.length,1);assert.equal(h.f.requests.length,1);h.close();});
test('wrong browser route cannot authorize first Watch acquisition',async()=>{const h=setup({sender:{documentId:'invalid'}});h.install();h.url('https://www.youtube.com/watch?v=target');h.emit('yt-navigate-finish');await h.settle();assert.equal(h.f.injections.length,0);assert.equal(h.f.requests.length,0);h.close();});
test('Watch replacement and terminal Owner never create a successor',async()=>{const h=setup();h.install();h.url('https://www.youtube.com/watch?v=target');h.emit('yt-navigate-finish');await h.settle();h.url('https://www.youtube.com/watch?v=other');h.active.synchronize();assert.equal(h.active.inspect().owner,'TERMINAL');h.emit('yt-navigate-finish');h.url('https://www.youtube.com/watch?v=target');h.emit('yt-page-data-updated');await h.settle();assert.equal(h.starts,1);assert.equal(h.f.connections,1);assert.equal(h.f.injections.length,1);assert.equal(h.f.requests.length,1);h.close();});
