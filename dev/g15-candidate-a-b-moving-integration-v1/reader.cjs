'use strict';
const fs=require('node:fs'),path=require('node:path');
const l1=require('../g15-candidate-a-l1-closure-v1/virtual-source.cjs');
const root=path.resolve(__dirname,'../..');
function once(s,a,b){if(s.split(a).length!==2)throw Error('SOURCE_ANCHOR:'+a.slice(0,50));return s.replace(a,b);}
function owner(raw){let s=l1.owner(raw);const begin=s.indexOf('function createLiveAcquisitionOwner({'),body=s.indexOf('    let initial, operationId;',begin),headerEnd=s.indexOf(') {',begin)+3;
 if(begin<0||body<0||headerEnd<begin)throw Error('OWNER_FACTORY_SOURCE');
 const header=s.slice(begin,headerEnd),guard=s.slice(headerEnd,body),forward='{ document, route, readFacts, clock, timers, transport, core, control, entropy, AbortController: Controller, onBatch, nativeFacts, readPendingCount, pendingScopePort, provenance, terminalNotice, replayAssociationPolicy, liveAssociationPolicy, diagnostic, gateA }';
 const wrappers=header+guard+'    return constructAcquisitionEpoch('+forward+');\n}\n'+
 'function createDevSuccessorOwner(config, ticket) {\n    if (require(\'./dev-b-authority.js\').consume(ticket, config) !== true) return null;\n    return constructAcquisitionEpoch({...config,replayAssociationPolicy:\'STRICT_V\',liveAssociationPolicy:\'STRICT_V\'});\n}\n';
 s=s.slice(0,begin)+wrappers+header.replace('createLiveAcquisitionOwner','constructAcquisitionEpoch')+'\n'+s.slice(body);
 return once(s,'Object.freeze({ createLiveAcquisitionOwner });','Object.freeze({ createLiveAcquisitionOwner, createDevSuccessorOwner });');
}
function content(raw){let s=l1.content(raw);
 s=once(s,"const { createLiveAcquisitionOwner } = require('./acquisition-owner.js');","const { createLiveAcquisitionOwner, createDevSuccessorOwner } = require('./acquisition-owner.js');\nconst devAuthority = require('./dev-b-authority.js');\nconst { createFullL1 } = require('./dev-full-l1.js');");
 s=once(s,'function createProductionBridge({ api, realm, diagnostic = null, gateA = null }) {','function createProductionBridge({ api, realm, diagnostic = null, gateA = null, successor = null, dev = null }) {\n    let self, devClosure = null;');
 s=once(s,'            owner = createLiveAcquisitionOwner({',"            const factory = successor ? config => createDevSuccessorOwner(config, successor.localTicket) : createLiveAcquisitionOwner;\n            owner = factory({");
 s=once(s,'transport: (url, init) => realm.fetch(url, init), core, control,','transport: (url, init) => dev ? dev.transport(successor ? \'B\' : \'A\', url, init) : realm.fetch(url, init), core, control,');
 s=once(s,'                    productLease = lease;','                    productLease = lease;\n                    devClosure?.bindLease(lease);');
 s=once(s,'            lastGeometry = geometryValues(sample);',"            lastGeometry = geometryValues(sample);\n            if (dev && !successor) {\n                if (hooks.renderer.devDocument() !== hooks.document) throw Error('RENDERER_DOCUMENT_MISMATCH');\n                devClosure = createFullL1({ owner, ownerPort, scopeView:view, scopeBinding:ownerPort.readLifetime().binding, document:hooks.document, route, renderer:hooks.renderer, rendererEpoch, closeBridge:()=>{dev.disposeA(); self.retire();}, rendererState:hooks.renderer.devState(), queue:()=>registry.pendingRuntime.queue.snapshot() });\n                dev.bindA(self, devClosure, ownerPort, route);\n            }");
 s=once(s,'        if (retired || failed || !hooks) return;\n        if (owner)',"        if (retired || failed || !hooks) return;\n        if (successor) {\n            if (connecting) { synchronize(); return; }\n            const info=devAuthority.inspect(successor.candidate); if (!info) { failed=true; return; }\n            connecting=true; route=info.route; target=info.targetId; nativeAdapter=info.adapter;\n            port=Object.freeze({ disconnect() { try { api.runtime.sendMessage({channel:'LF_CANDIDATE_A_B_V1',kind:'REVOKE_B',operationId:info.operationId,ticket:successor.ack.ticket},()=>{}); } catch (_) {} },\n                postMessage(request) {\n                    if (request.kind!=='EXTRACT_V2') throw Error('S1_FIXED_OPERATION_ONLY');\n                    api.runtime.sendMessage({channel:'LF_CANDIDATE_A_B_V1',kind:'EXTRACT_B',operationId:info.operationId,ticket:successor.ack.ticket,ownerOperation:request.operationId,targetId:info.targetId,mode:info.mode}, answer=>{\n                        if(retired||failed||!devAuthority.current(successor.candidate)) { bootstrap?.lost(); return; }\n                        if(answer?.status!=='DELIVERED') { bootstrap?.lost(); return; }\n                        const accepted=bootstrap.receive(answer.envelope); if(accepted)hooks.setReadIndicatorState('active'); drain();\n                    });\n                } });\n            dispatch(); return;\n        }\n        if (owner)");
 s=once(s,'    return Object.freeze({ privateEntry, rendererObserver, createRuntime, start, synchronize, mediaChanged, geometryChanged,','    return self = Object.freeze({ privateEntry, rendererObserver, createRuntime, start, synchronize, mediaChanged, geometryChanged,\n        devIsSuccessor:!!successor, devMeta:()=>({owner,ownerPort,view,route,target,devClosure,renderer:hooks.renderer}),');
 return s;
}
function youtube(raw){let s=once(raw,'return Object.freeze({ cleanupOverlay, cleanupPresentation, attachOverlay, applyOverlaySurfaceRect,','return Object.freeze({ devDocument:()=>document, devState:()=>inputState, cleanupOverlay, cleanupPresentation, attachOverlay, applyOverlaySurfaceRect,');
 for(const line of['avatar.src = normalized.authorPhoto;','sticker.src = normalized.sticker.url;','image.src = run.url;'])s=once(s,line,'if (!dependencies.devDenyImages) '+line);
 s=once(s,'        epochIdentity: privateBridge?.rendererEpoch,','        epochIdentity: privateBridge?.rendererEpoch,\n        devDenyImages: privateBridge?.devIsSuccessor === true,');
 const start=s.indexOf('    function startContent(cutover = null) {'),end=s.lastIndexOf('    startContent();');let shell=s.slice(start,end);
 const helper=`
    let devLive=true; const devListeners=[],devObservers=[],devTimers=new Set(),devStorage=[];
    const devLife=cutover?.devLife;
    function devGuard(f){return function(...args){if(devLive)return f.apply(this,args);};}
    function devListen(target,type,fn,options){if(!target)return;const f=devLife?devGuard(fn):fn;target.addEventListener(type,f,options);if(devLife)devListeners.push(()=>target.removeEventListener(type,f,options));}
    function devTimeout(fn,ms){if(!devLife)return window.setTimeout(fn,ms);let id;id=window.setTimeout(devGuard(()=>{devTimers.delete(id);fn();}),ms);devTimers.add(id);return id;}
    function devClear(id){devTimers.delete(id);window.clearTimeout(id);}
    function devQueue(fn){window.queueMicrotask(devLife?devGuard(fn):fn);}
    function devObserver(Ctor){if(!devLife||!Ctor)return Ctor;return class{constructor(fn){const x=new Ctor(devGuard(fn));devObservers.push(x);return x;}};}
    const MutationObserver=devObserver(window.MutationObserver),ResizeObserver=devObserver(window.ResizeObserver);
    function devSubscribe(fn){const source=globalThis.chrome?.storage?.onChanged;if(!source)return;const f=devLife?devGuard(fn):fn;source.addListener(f);if(devLife)devStorage.push(()=>source.removeListener(f));}
    function devDispose(){if(!devLive)return true;devLive=false;for(const f of devListeners)f();for(const o of devObservers)o.disconnect();for(const t of devTimers)window.clearTimeout(t);devTimers.clear();for(const f of devStorage)f();clearNativeChatOpenAttempt();disconnectNativeChatObserver();disconnectSubtitleGeometryObservers();playbackContextObserver?.disconnect();cleanupManagementBar();return true;}
`;
 shell=shell.replaceAll('window.addEventListener(', 'devListen(window,').replaceAll('document.addEventListener(', 'devListen(document,').replaceAll('window.visualViewport?.addEventListener(', 'devListen(window.visualViewport,');
 shell=shell.replaceAll('window.setTimeout(', 'devTimeout(').replaceAll('window.clearTimeout(', 'devClear(').replaceAll('window.queueMicrotask(', 'devQueue(');
 shell=once(shell,"globalThis.chrome?.storage?.onChanged?.addListener((changes, areaName) => {","devSubscribe((changes, areaName) => {");
 for(const marker of['function applyPersistentSettings(settings, { initializeDisplay = false } = {}) {','function applyDisplayAction(action) {','function detectPage() {','function handleNavigation() {'])shell=once(shell,marker,marker+'\n        if (devLife && !devLive) return;');
 shell=once(shell,'    function handleNavigationStart() {','    function handleNavigationStart() {\n        if (devLife && !privateBridge?.devIsSuccessor) { devLife.navigation(); privateBridge?.synchronize(); return; }');
 shell=once(shell,'    initializePersistentSettings().then(() => {','    devLife?.capture(Object.freeze({dispose:devDispose,status:()=>Object.freeze({disposed:!devLive,listeners:devListeners.length,observers:devObservers.length})}));\n    initializePersistentSettings().then(() => {\n        if (devLife && !devLive) return;');
 shell=once(shell,'    function startContent(cutover = null) {','    function startContent(cutover = null) {'+helper);
 return s.slice(0,start)+shell+s.slice(end);
}
function createReader({causal=true}={}){const virtual={};const readDisk=p=>fs.readFileSync(path.join(root,p),'utf8').replaceAll('\r\n','\n');
 virtual['src/acquisition-owner.js']=owner(readDisk('src/acquisition-owner.js'));
 virtual['src/production-content.js']=content(readDisk('src/production-content.js'));
 virtual['src/youtube-chat.js']=youtube(readDisk('src/youtube-chat.js'));
 for(const[name,file]of Object.entries({'src/dev-b-authority.js':'authority.cjs','src/dev-b-worker.js':'worker.cjs','src/dev-b-client.js':'client.cjs','src/dev-b-transport.js':'transport.cjs'}))virtual[name]=fs.readFileSync(path.join(__dirname,file),'utf8');
 virtual['src/dev-global-spent.js']=fs.readFileSync(path.join(root,'dev/g15-candidate-a-l1-closure-v1/global-spent.cjs'),'utf8');
 virtual['src/dev-full-l1.js']=fs.readFileSync(path.join(root,'dev/g15-candidate-a-l1-closure-v1/coordinator.cjs'),'utf8');
 virtual['src/worker-entry.js']="'use strict';\nconst api=globalThis.chrome;const candidate=require('./dev-b-worker.js').installCandidateWorker(api);require('./production-worker.js').installWorker(api,null,candidate.gate);";
 virtual['src/production-content.js']=once(virtual['src/production-content.js'],'function startProduction(realm = globalThis, diagnostic = null) {','function startProduction(realm = globalThis, diagnostic = null, devEnabled = false) {');
 virtual['src/production-content.js']=once(virtual['src/production-content.js'],"require('./youtube-chat.js').startContent({ createBridge: () => createProductionBridge({ api,realm,diagnostic }) });", "if (devEnabled) require('./dev-b-client.js').createClient({api,realm,startContent:require('./youtube-chat.js').startContent,createBridge:createProductionBridge}).original(); else require('./youtube-chat.js').startContent({ createBridge: () => createProductionBridge({api,realm,diagnostic}) });");
 virtual['src/production-entry.js']="'use strict';\nconst api=globalThis.chrome;try{api.storage.local.get('LF_CANDIDATE_A_DEV_ENABLED',v=>{require('./production-content.js').startProduction(globalThis,null,v?.LF_CANDIDATE_A_DEV_ENABLED===true);});}catch{require('./production-content.js').startProduction();}";
 const result={virtual,read:p=>virtual[p]??fs.readFileSync(path.join(root,p),'utf8')};
 return causal?require('./causal-source.cjs').extend(result):result;
}
module.exports=Object.freeze({createReader,owner,content,youtube});
