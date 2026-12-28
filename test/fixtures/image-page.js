'use strict';
// A synthetic page for the image modules: clock, network, images and the steps of the renderer. The page asks the real budget module of
// the Worker, on a model of storage.local, of the extension lock and of the ports.
const a=require('node:assert/strict'),{png,jpeg}=require('./images.js');
const {installImageBudget}=require('../../src/image-budget.js');
const PORT='liveflow-image-budget-v1',SETTINGS='liveflowSettingsV1';
// The extension: one storage.local and one lock, shared by every page and Worker made from it. A new Worker keeps the storage.
// The Worker lives on the clock and the timers of the page that made it.
function extension({clock,later,cancel,skew=()=>0}){
 const local=new Map(),x={local,fail:'',locks:{chain:Promise.resolve(),request(n,o,f){const r=this.chain.then(()=>f());this.chain=r.catch(()=>{});return r}},workers:0,connects:0,writes:0};
 x.area={async get(k){await 0;if(x.fail==='get')throw Error('x');const o={};for(const key of [].concat(k))if(local.has(key))o[key]=structuredClone(local.get(key));return o},
  async set(o){await 0;if(x.fail==='set')throw Error('x');if(x.fail==='lost')return;x.writes++;for(const [k,v] of Object.entries(o))local.set(k,structuredClone(v))}};
 x.ports=new Set();
 // An end of the Worker closes its ports; its timers and memory are gone.
 x.worker=()=>{for(const p of [...x.ports])p.disconnect();x.ports.clear();x.workers++;const life={};x.life=life;let on=null;
  x.budget=installImageBudget({runtime:{id:'x',onConnect:{addListener:f=>{on=f}}},storage:{local:x.area}},{inspectSender:(s,id)=>s?.id===id&&s.frameId===0&&/^https:\/\/www\.youtube\.com\//.test(s.url)?{tabId:s.tab?.id??1}:null,locks:x.locks,date:()=>1e12+clock()+skew(),tick:clock,later:(f,ms)=>later(()=>{if(x.life===life)f()},ms),cancel});
  x.connect=p=>{x.ports.add(p);x.connects++;on(p)};return x};
 x.worker();
 return x}
const tuning=require('../../src/phase5-tuning.js'),overlay=require('../../src/overlay-core.js'),core=require('../../src/chat-read-core.js'),{getImageCandidate}=require('../../src/image-candidate.js'),{createImagePipeline}=require('../../src/image-pipeline.js');
const E='CUSTOM_EMOJI',A='AVATAR',em=n=>`https://yt3.ggpht.com/SYNTHETIC_${n}=w24-h24-c-k-nd`,av=(n,ytc=true)=>`https://yt4.ggpht.com/${ytc?'ytc/':''}SYNTHETIC_${n}=s32-c-k-c0x00ffffff-no-rj`;
const tick=()=>new Promise(setImmediate),settle=async(n=8)=>{for(let i=0;i<n;i++)await tick()};
const emojiFile=png(24,24),color=jpeg;
// parts: a number is a member emoji, a string is text.
function parse(parts,{author,type='text',custom=true,id='m'}={}){
 const m=core.ChatMessage.fromRenderer({id,authorName:{simpleText:'n'},authorPhoto:{thumbnails:author?[{url:author}]:[]},message:{runs:parts.map(p=>typeof p==='string'?{text:p}:{emoji:{isCustomEmoji:custom,shortcuts:[`:e${p}:`],image:{thumbnails:[{url:em(p)}]}}})}},'text');
 m.messageType=type;return m;
}
function page(o={}){
 let now=0,n=0;const w={requests:[],blobs:new Map(),revoked:[],types:[],status:[],timers:new Map(),listeners:[],on:{},grow:0,route:true,target:'A',scope:{},settings:{showAvatars:true,emojiImages:true},speed:.16,style:{},
  file:url=>url.includes('yt3')?emojiFile:color,mime:f=>f[0]===0xff?'image/jpeg':'image/png',decode:async()=>{},...o};
 const rect=(left,top,width,height)=>({left,top,width,height,right:left+width,bottom:top+height});
 class Node{constructor(tag){this.tag=tag;this.style={};this.attrs={};this.childNodes=[];this.parentNode=null;
   if(tag==='img')this.decode=async()=>{await w.decode(this);a(w.blobs.has(this.src)&&!w.revoked.includes(this.src),'a released image was decoded');const f=w.blobs.get(this.src);
    [this.naturalWidth,this.naturalHeight]=f[0]===0xff?[32,32]:[f.readUInt32BE(16),f.readUInt32BE(20)];if(w.natural)this.naturalWidth=w.natural}}
  setAttribute(k,v){this.attrs[k]=String(v)}getAttribute(k){return this.attrs[k]??null}
  get isConnected(){return this===doc.root||!!this.parentNode?.isConnected}contains(x){return x===this||this.childNodes.some(c=>c.contains(x))}
  insertBefore(x,b){x.remove();this.childNodes.splice(b?this.childNodes.indexOf(b):this.childNodes.length,0,x);x.parentNode=this}appendChild(x){this.insertBefore(x,null)}
  // For the nodes of the real renderer (`built`).
  get classList(){const n=this;return {add(...c){n.className=[...new Set([...(n.className??'').split(' ').filter(Boolean),...c])].join(' ')},contains:c=>(n.className??'').split(' ').includes(c)}}get dataset(){return this.data_??={}}
  cloneNode(deep){a.equal(deep,false);const c=new Node(this.tag);c.style={...this.style};c.attrs={...this.attrs};if(this.decoding)c.decoding=this.decoding;w.cloned=(w.cloned??0)+1;return c}
  replaceWith(x){const p=this.parentNode;p.insertBefore(x,this);this.remove()}
  remove(){const p=this.parentNode;if(p){p.childNodes.splice(p.childNodes.indexOf(this),1);this.parentNode=null}}
  getBoundingClientRect(){if(this===doc.root)return rect(0,0,1280,720);
   if(this.tag==='img'){let d=this;while(d&&d.born===undefined)d=d.parentNode;return rect(1300-(now-(d?.born??now))*w.speed,4,w.shown??28,w.shown??28)}
   if(w.moving&&this.born!==undefined)return rect(w.moving-(now-this.born)*w.speed,0,100+(this.all('img').length?w.grow:0),32);
   return rect(0,0,(100+(this.all('img').length?w.grow:0))*(w.scale??1),32*(w.scale??1))}
  all(t){return this.childNodes.flatMap(c=>[...(c.tag===t?[c]:[]),...c.all(t)])}
  get text(){return this.tag==='#text'?this.data:this.childNodes.map(c=>c.text).join('')}}
 const doc={hidden:false,createElement:t=>new Node(t),createTextNode:s=>Object.assign(new Node('#text'),{data:String(s)}),addEventListener:(k,f)=>{w.on[k]=f},removeEventListener:k=>{delete w.on[k]}};doc.root=new Node('root');
 const ext=w.ext??=extension({clock:()=>now,later:(f,ms)=>realm.setTimeout(f,ms),cancel:i=>realm.clearTimeout(i),skew:w.skew}),changes=new Set();w.claimPorts=0;
 const portPair=()=>{const A={on:[],off:[]},B={on:[],off:[]};const end=(me,other)=>{if(me.closed)return;me.closed=other.closed=true;Promise.resolve().then(()=>other.off.forEach(f=>f()))};
  const port=(me,other)=>({name:PORT,sender:{id:'x',frameId:0,url:w.senderUrl??'https://www.youtube.com/watch',tab:{id:w.tab??1}},onMessage:{addListener:f=>me.on.push(f)},onDisconnect:{addListener:f=>me.off.push(f)},
   postMessage(m){if(me.closed)throw Error('closed');const v=JSON.parse(JSON.stringify(m));Promise.resolve(me===B&&w.holdReply||undefined).then(()=>{if(!other.closed&&!w.mute)other.on.forEach(f=>f(v))})},disconnect:()=>end(me,other)});
  return [port(A,B),port(B,A)]};
 const api={runtime:{id:'x',getURL:p=>'chrome-extension://x/'+p,onMessage:{addListener:f=>w.listeners.push(f),removeListener(){w.listeners.length=0}},
   connect(o){if(o?.name!==PORT)throw Error('unexpected port');w.claimPorts++;if(w.noWorker)throw Error('none');
    // `direct`: every ask is granted in the same step, without the budget. For the checks of the engine alone.
    if(w.direct){let on=null,n=0;return {onMessage:{addListener:f=>{on=f}},onDisconnect:{addListener(){}},disconnect(){},postMessage(m){(w.told??=[]).push(m);if(m.kind==='ASK')on({kind:'GRANT',id:m.id,lease:++n,at:1e12+now,until:1e12+now+300,hour:0,bytes:0})}}}const [page,worker]=portPair();if(!w.dropClaim)ext.connect(worker);return page}},
  storage:{local:{get:async k=>{if(w.unreadable)throw Error('x');const o={};if(w.stored!==undefined)o[SETTINGS]=w.stored;return o},set:async()=>{throw Error('the page writes nothing')}},onChanged:{addListener:f=>changes.add(f),removeListener:f=>changes.delete(f)}}};
 w.icons=on=>{w.settings={...w.settings,showAvatars:on};w.stored={...w.stored,showAvatars:on};for(const f of [...changes])f({[SETTINGS]:{newValue:w.stored}},'local')};w.changeListeners=()=>changes.size;
 class U{static createObjectURL(b){const u='blob:'+(w.blobs.size+1);if(w.noUrl)throw Error('private');w.blobs.set(u,b.file);w.types.push(b.type);return u}static revokeObjectURL(u){a(!w.revoked.includes(u),'released twice');w.revoked.push(u)}}
 const realm={document:doc,crypto:globalThis.crypto,Date:{now:()=>1e12+now+(w.skew?.()??0)},performance:{now:()=>now+.4},AbortController,Blob:class extends Blob{constructor(p,o){super(p,o);this.file=Buffer.from(p[0])}},URL:U,getComputedStyle:()=>({display:'inline',visibility:'visible',opacity:'1',...w.style}),
  setTimeout:(f,d)=>{w.timers.set(++n,{f,at:now+d});return n},clearTimeout:i=>w.timers.delete(i),
  fetch(url,init){w.requests.push({url,init,at:now});const file=w.file(url),r={url,type:'cors',status:200,ok:true,redirected:false,headers:{get:()=>w.mime(file)},body:new ReadableStream({start(c){c.enqueue(new Uint8Array(file));c.close()}}),...w.response};
   return w.latency?new Promise((ok,no)=>{const id=realm.setTimeout(()=>ok(r),w.latency);init.signal.addEventListener('abort',()=>{realm.clearTimeout(id);no(Error('private'))})}):w.hold?w.hold.then(()=>r):w.fail?Promise.reject(Error('private')):Promise.resolve(r)}};
 const images=createImagePipeline({realm,document:doc,api,status:code=>w.status.push(code),target:()=>w.target});
 // The real renderer, for the structure of a comment. It draws on nothing here.
 let made=null;const renderer=()=>made??=require('../../src/youtube-chat.js').createRenderer({state:{overlayRoot:null,overlaySurface:null,laneStates:[],activeDanmaku:new Map(),rendererGeneration:0,runtimeSettings:w.settings,currentChatMode:w.mode??'live'},document:doc,window:{LiveFlowPhase5Tuning:tuning},performance:realm.performance,overlayCore:overlay,schedulerFoundations:{},geometryCore:{},phase5Tuning:tuning.CURRENT,PHASE3_UNTUNED_RUNTIME:{},images});
 Object.assign(w,{doc,realm,images,now:()=>now,urls:()=>w.requests.map(r=>r.url),shown:()=>doc.root.all('img').length,
  send:m=>{let out;for(const f of w.listeners)f(m,{id:'x',url:'chrome-extension://x/popup/popup.html'},v=>{out=v});return out},
  move(ms){const end=now+ms;for(;;){const next=[...w.timers].filter(([,t])=>t.at<=end).sort((x,y)=>x[1].at-y[1].at||x[0]-y[0])[0];if(!next)break;w.timers.delete(next[0]);now=Math.max(now,next[1].at);next[1].f()}now=end},
  // In small steps: an answer that is on its way arrives before the clock goes on.
  async go(ms){const end=now+ms;for(;;){const next=[...w.timers].filter(([,t])=>t.at<=end).sort((x,y)=>x[1].at-y[1].at||x[0]-y[0])[0];const near=Math.min(end,now+100);if((next?.[1].at??Infinity)>near){if(near===end)break;now=near;await settle(3);continue}w.timers.delete(next[0]);now=Math.max(now,next[1].at);next[1].f();await settle(2)}now=end;await settle()},
  // The head of Pending, as the renderer hands it over: read only when the check runs.
  ahead(list,settings=w.settings){w.aheadReads=(w.aheadReads??0);images.ahead(()=>{w.aheadReads++;return list.map(m=>({message:m,normalized:overlay.normalizeDanmakuMessage(m),settings}))},()=>w.playing!==false)},
  // The same steps as the renderer: measure, draw with the same plan, offer, confirm.
  launch(message,{confirm=true,current=true,measured=true,size=true,built=false}={}){
   const normalized=overlay.normalizeDanmakuMessage(message),first=measured?images.plan(message,normalized,w.settings,true):null,again=overlay.normalizeDanmakuMessage(message),plan=images.plan(message,again,w.settings,false);if(first)a.equal(plan,first);
   let node,compact=0;const slots=[];if(built){node=renderer().createDanmakuNode(again,w.settings,slots,plan);node.born=now;doc.root.appendChild(node)}else{
   node=new Node('div');const span=new Node('span');node.born=now;if(plan.avatar){const avatar=new Node('span');node.appendChild(avatar);slots.push({avatar})}node.appendChild(span);doc.root.appendChild(node);
   for(const run of overlay.getRenderableMessageRuns(again,w.settings)){const t=new Node('#text');t.data=run.type==='text'?run.text:run.alt;
    if(run.type==='image'&&plan.framed(run)){const places=again.emojiPlaces===true,box=new Node('span'),hold=places?null:new Node('span'),small=places||plan.compact(run);if(small){if(hold)hold.style.visibility='hidden';box.setAttribute('role','img');box.setAttribute('aria-label',t.data)}if(hold){hold.appendChild(t);box.appendChild(hold)}span.appendChild(box);slots.push({run,box,hold,compact:small,places});if(small)compact++}else{span.appendChild(t);if(run.type==='image')slots.push({run})}}}
   const x={node,compact,avatar:plan.avatar,text:node.text,scope:w.scope,record:{},association:{pendingOwner:{}},image:null,live:current};
   images.offer(node,again,slots,plan);
   // As the renderer reads a comment: in the lengths of the player, whatever it is scaled to at that moment.
   const read=()=>{const r=node.getBoundingClientRect(),k=w.scale??1;return {width:r.width/k,height:r.height/k}};if(size)images.measured(node,read(),read);
   images.launched(x,()=>({current:x.live,active:node.isConnected,launchConfirmed:confirm,settings:w.settings}));
   x.end=()=>{x.live=false;x.image?.release();node.remove()};x.images=()=>node.all('img').length;
   // What a reader sees: text, and the number of the image in place of its text.
   const see=n=>n.style.visibility==='hidden'?'':n.attrs?.['aria-hidden']==='true'&&/linear-gradient/.test(n.style.cssText??'')?'\u22A0':n.tag==='img'?`[${n.src.slice(5)}]`:n.tag==='#text'?n.data:n.textContent!==undefined&&!n.childNodes.length?n.textContent:n.childNodes.map(see).join('');x.read=()=>see(node);
   return x}});
 return w;
}
module.exports={overlay,core,getImageCandidate,E,A,em,av,settle,emojiFile,color,parse,page,extension};
