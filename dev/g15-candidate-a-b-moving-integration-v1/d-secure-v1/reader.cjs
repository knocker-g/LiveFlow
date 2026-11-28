'use strict';
// Existing Candidate A virtual graph, with an explicit alternative DEV admission domain.
// Original factory/tombstones and all Product files on disk remain unchanged.
const fs=require('fs'),path=require('path'),{createReader:base}=require('../reader.cjs');
function once(s,a,b){if(s.split(a).length!==2)throw Error('D_SOURCE_ANCHOR:'+a.slice(0,50));return s.replace(a,b);}
function createReader({responsePolicy=null,b2=false,measure=b2,diagnostics=false}={}){const r=base({causal:false}),v=r.virtual;
 if(b2){
  if(responsePolicy!==null)throw Error('B2_RESPONSE_POLICY_OVERRIDE');
  responsePolicy={maxBytes:1048576,basis:'B2_TEMPORARY_ISOLATED'};
 }
 let owner=v['src/acquisition-owner.js'];
 owner=once(owner,"return constructAcquisitionEpoch({...config,replayAssociationPolicy:'STRICT_V',liveAssociationPolicy:'STRICT_V'});","return constructAcquisitionEpoch({...config,sourceProfile:'D_DEV',replayAssociationPolicy:'STRICT_V',liveAssociationPolicy:'STRICT_V'});");
 const begin=owner.indexOf('function constructAcquisitionEpoch('),end=owner.indexOf(') {',begin);
 if(begin<0||end<0)throw Error('D_CONSTRUCTOR');
 const brace=owner.lastIndexOf('}',end);owner=owner.slice(0,brace)+', sourceProfile = null, dReport = null '+owner.slice(brace);
 owner=once(owner,'function constructAcquisitionEpoch({','function constructAcquisitionEpoch({');
 // sourceProfile is set only after the opaque D ticket is irreversibly consumed.
 owner=once(owner,"revoked || !nativeFacts || phase === 'TERMINAL'","revoked || (!nativeFacts && sourceProfile!=='D_DEV') || phase === 'TERMINAL'")
  .replace('!nativeFacts || bootstrapChannel','(!nativeFacts && sourceProfile!==\'D_DEV\') || bootstrapChannel');
 owner=once(owner,"        if (!eligible(f)) { terminal('READ_INVALIDATED'); return false; }\n        return !revoked && phase !== 'TERMINAL';",
  "        if (!eligible(f)) { if(sourceProfile==='D_DEV'&&f&&(f.adActive||!f.ready)){clearTimer('read');phase='PAUSED';return false;} terminal('READ_INVALIDATED'); return false; }\n        return !revoked && phase !== 'TERMINAL';");
 owner=once(owner,"        if (f.adActive || f.seeking || !f.ready) { terminal('MEDIA_UNAVAILABLE'); return false; }",
  "        if(sourceProfile==='D_DEV'&&(f.adActive||!f.ready)){clearTimer('read');phase='PAUSED';return false;}\n        if (f.adActive || f.seeking || !f.ready) { terminal('MEDIA_UNAVAILABLE'); return false; }");
 owner=once(owner,'    let cursor = null, context = null, flight = null, nextTicket = 0, attempts = 0, accepted = 0;',
  '    let cursor = null, context = null, flight = null, nextTicket = 0, attempts = 0, accepted = 0;\n    let dReadyWaiter=null;\n    async function waitDReady(ticket){const f=facts();if(!f||revoked||phase===\'TERMINAL\'||flight!==ticket)return false;if(!f.adActive&&f.ready)return true;phase=\'PAUSED\';return new Promise(resolve=>{dReadyWaiter={ticket,resolve};});}');
 owner=once(owner,"        phase = 'TERMINAL'; reason = code;","        phase = 'TERMINAL'; reason = code;\n        if(dReadyWaiter){const w=dReadyWaiter;dReadyWaiter=null;w.resolve(false);}");
 owner=once(owner,'        if (replay) return replay.sync(f);',"        if(sourceProfile==='D_DEV'&&dReadyWaiter){if(!f.adActive&&f.ready){const w=dReadyWaiter;dReadyWaiter=null;phase='READING';w.resolve(true);}return false;}\n        if (replay) return replay.sync(f);");
 owner=once(owner,"            const response = await transport('/youtubei/v1/live_chat/get_live_chat?prettyPrint=false', request);",
  "            if(sourceProfile==='D_DEV'&&!await waitDReady(ticket))return;\n            const response = await transport('/youtubei/v1/live_chat/get_live_chat?prettyPrint=false', request);\n            if(sourceProfile==='D_DEV'&&!await waitDReady(ticket)){const discarded=readExit.producers.BODY_PARSE.begin(root);try{await response.json();}finally{if(discarded)readExit.producers.BODY_PARSE.complete(discarded);}return;}");
 owner=once(owner,'\n            const payload = await response.json();','\n            const payload = await response.json();\n            if(sourceProfile===\'D_DEV\'&&!await waitDReady(ticket))return;');
 if(b2)owner=once(owner,'const encoded = JSON.stringify(body);',
  "const encoded = sourceProfile==='D_DEV' ? body : JSON.stringify(body);");
 if(diagnostics===true){
  owner=once(owner,'            accepted++;\n','            accepted++;\n            if(sourceProfile===\'D_DEV\')dReport?.(\'RESPONSE_ACCEPT\',\'PASS\');\n');
  owner=once(owner,"        phase = 'TERMINAL'; reason = code;",`        phase = 'TERMINAL'; reason = code;
        if(sourceProfile==='D_DEV' && ['INVALID_RESPONSE','CURSOR_REPEATED','READ_INVALIDATED'].includes(code))
            dReport?.('RESPONSE_ACCEPT','DENIED_POLICY',code);
        if(sourceProfile==='D_DEV' && ['CURRENTNESS_INVALID','DEADLINE_EXPIRED','MEDIA_UNAVAILABLE','CURSOR_SPENT_HIDDEN','CURSOR_UNAVAILABLE','INVALID_REQUEST'].includes(code))
            dReport?.('OWNER_ADMISSION','DENIED_POLICY',code);
        if(sourceProfile==='D_DEV' && ['CLOCK_INVALID','TIMER_FAILED'].includes(code))
            dReport?.('OWNER_ADMISSION','ERROR_UNEXPECTED',code);`);
 }
 v['src/acquisition-owner.js']=owner;
 // A failed cancellation is an unsettled local body, not a full-exit receipt.
 v['src/acquisition-owner.js']=once(owner,"} catch { if (phase !== 'TERMINAL') terminal('READ_FAILED'); }","} catch (error) { if(sourceProfile==='D_DEV'&&error?.localBodySettled===false)readExit.fault(); if (phase !== 'TERMINAL') terminal('READ_FAILED'); }");
 v['src/acquisition-owner.js']=once(v['src/acquisition-owner.js'],"} catch { if (phase !== 'TERMINAL' && ticket.valid) terminal('REPLAY_READ_FAILED'); }","} catch (error) { if(error?.localBodySettled===false)readExit.fault(); if (phase !== 'TERMINAL' && ticket.valid) terminal('REPLAY_READ_FAILED'); }");
 v['src/dev-b-authority.js']=fs.readFileSync(path.join(__dirname,'authority.cjs'),'utf8')
  .replace("require('../../../src/native-facts.js')","require('./native-facts.js')")
  .replace("require('../../../src/bootstrap-coordinator.js')","require('./bootstrap-coordinator.js')")
  .replace("require('../../../src/bootstrap-contract.js')","require('./bootstrap-contract.js')");
 v['src/persistent-store.cjs']=fs.readFileSync(path.join(__dirname,'persistent-store.cjs'),'utf8');
 let s=v['src/production-content.js'];
 const check='factsCore.inspectNativeAdmission(nativeAdapter, sample, replayAssociationPolicy, liveAssociationPolicy)';
 if(s.split(check).length!==4)throw Error('D_SAMPLE_BOUNDARIES');
 s=s.replaceAll(check,'(successor ? devAuthority.recognizeSample(nativeAdapter,sample) : '+check+')');
 s=once(s,'route, nativeFacts: { adapter: nativeAdapter }, replayAssociationPolicy, liveAssociationPolicy,',
  'route, nativeFacts: successor?null:{ adapter: nativeAdapter }, readFacts: successor?()=>devAuthority.ownerFacts(successor.candidate,()=>sourceRuntime.status().pendingCount):undefined, replayAssociationPolicy, liveAssociationPolicy,');
 s=once(s,"targetId: target, lifecycle: 0, revision: 0,","targetId: target, lifecycle: successor?devAuthority.inspect(successor.candidate).epoch:0, revision: successor?devAuthority.inspect(successor.candidate).epoch:0,");
 s=once(s,"const fields = ['video','childDocument','mode','visible','ready','adActive','seeking','paused','rate'];","const fields = successor?['video','mode','visible','ready','adActive','seeking','paused','rate']:['video','childDocument','mode','visible','ready','adActive','seeking','paused','rate'];");
 s=once(s,'if (dev && !successor) {','if (dev) {');
 s=once(s,'                dev.bindA(self, devClosure, ownerPort, route);','                if(successor)devAuthority.bindOwner(successor.candidate,ownerPort.readLifetime().owner);\n                dev.bindA(self, devClosure, ownerPort, route);');
 const from=s.indexOf("                    api.runtime.sendMessage({channel:'LF_CANDIDATE_A_B_V1',kind:'EXTRACT_B',"),to=s.indexOf('\n                } });',from);
 if(from<0||to<0)throw Error('D_CACHED_DATA_DELIVERY');
 s=s.slice(0,from)+"                    const packet=devAuthority.envelope(successor.candidate,request.operationId);\n                    if(!packet){bootstrap.lost();return;}\n                    const accepted=bootstrap.receive(packet);if(accepted)hooks.setReadIndicatorState('active');drain();"+s.slice(to);
 s=once(s,"try { api.runtime.sendMessage({channel:'LF_CANDIDATE_A_B_V1',kind:'REVOKE_B',operationId:info.operationId,ticket:successor.ack.ticket},()=>{}); } catch (_) {}","devAuthority.retire(successor.candidate);");
 s=once(s,"if (devEnabled) require('./dev-b-client.js').createClient({api,realm,startContent:require('./youtube-chat.js').startContent,createBridge:createProductionBridge}).original(); else require('./youtube-chat.js').startContent({ createBridge: () => createProductionBridge({api,realm,diagnostic}) });","require('./youtube-chat.js').startContent({ createBridge: () => createProductionBridge({api,realm,diagnostic}) });");
 if(diagnostics===true){
  s=once(s,'owner = factory({','owner = factory({ dReport: successor?dev?.diagnose:null,');
  s=once(s,'if (!scopePort) { failed = true; return; }',
   "if (!scopePort) { if(successor)dev?.diagnose?.('OWNER_ADMISSION','DENIED_POLICY','SCOPE_CONSTRUCTION_DENIED'); failed = true; return; }");
  s=once(s,"if (!owner) { failed = true; diagnostic?.record('C_OWNER_NULL'); return; }",
   "if (!owner) { if(successor)dev?.diagnose?.('OWNER_ADMISSION','DENIED_POLICY','OWNER_CONSTRUCTION_DENIED'); failed = true; diagnostic?.record('C_OWNER_NULL'); return; }");
  s=once(s,"} catch (_) { failed = true; fault(); diagnostic?.record('C_CONSTRUCT_THROW'); }",
   "} catch (_) { if(successor)dev?.diagnose?.('OWNER_ADMISSION','ERROR_UNEXPECTED','OWNER_CONSTRUCTION_EXCEPTION'); failed = true; fault(); diagnostic?.record('C_CONSTRUCT_THROW'); }");
  s=once(s,"if(!packet){bootstrap.lost();return;}","if(!packet){dev?.diagnose?.('OWNER_ADMISSION','DENIED_POLICY','DELIVERY_LOST');bootstrap.lost();return;}");
  s=once(s,"const accepted=bootstrap.receive(packet);if(accepted)","const accepted=bootstrap.receive(packet);dev?.diagnose?.('OWNER_ADMISSION',accepted?'PASS':'DENIED_POLICY',accepted?'NONE':'BOOTSTRAP_INVALID');if(accepted)");
  s=once(s,'hooks.onBatch(messages, scope, handle, association?.pendingOwner, lease);',`
                    try {
                        hooks.onBatch(messages, scope, handle, association?.pendingOwner, lease);
                        // This records the handoff call, before any visual Host proof.
                        if(successor)dev?.diagnose?.('RENDERER_HANDOFF','PASS');
                    } catch(error) {
                        if(successor)dev?.diagnose?.('RENDERER_HANDOFF','ERROR_UNEXPECTED','HANDOFF_EXCEPTION');
                        throw error;
                    }`);
 }
 v['src/production-content.js']=s;
 // Keep the real E2 assignment guards in the D graph; fixture origins are NOT a CDN policy.
 let y=v['src/youtube-chat.js'];
 for(const [node,url]of [['avatar','normalized.authorPhoto'],['sticker','normalized.sticker.url'],['image','run.url']])y=once(y,`if (!dependencies.devDenyImages) ${node}.src = ${url};`,`if(dependencies.devDenyImages){/* D_REMOTE_IMAGES_DISABLED */}else ${node}.src=${url};`);
 v['src/youtube-chat.js']=y;
 // DEV-only observation at the sole real Scope issuance boundary. Never derive
 // historical nonissuance from status().scopes, which may omit archived work.
 let scope=r.read('src/private-pending-scope.js');
 scope=once(scope,'    function open() {','    let devIssueAttempted=false,devIssuanceClosed=false,devBinding=null,devZero=null;\n    const devReceipts=new WeakMap();\n    function open() {\n        if(devIssuanceClosed)return null;\n        devIssueAttempted=true;');
 scope=once(scope,'            connected = true; return view;','            devBinding=binding; connected = true; return view;');
 scope=once(scope,'const view = Object.freeze({ open, retire, remove, terminal, status, lease, resolveLease,',`const view = Object.freeze({
        devSealNeverIssued(identity,life,read) {
            if(devZero)return devReceipts.get(devZero)?.identity===identity?devZero:null;
            if(!connected||!identity||identity.binding!==devBinding||identity.document!==original.document||
                life.owner!==identity.owner||life.binding!==devBinding||life.document!==original.document||
                life.phase!=='TERMINAL'||!life.terminalFinalized||life.inFlight||life.delivering||life.pendingFault||
                life.pendingDelivery||life.terminalizing||life.bootstrapPending||life.readTimerPending||life.deadlinePending||
                devIssueAttempted||scopes!==null||records.size||operations.size||current||applying||collectorFault||
                productDepth||draining||resuming||receiving||mutationUnknown||!runtime.mutationQuiescent()||
                read.state==='FAULTED'||read.executing||!read.counts||
                Object.entries(read.counts).some(([k,n])=>n!==(k==='SOURCE_CALLBACK'?1:0)))return null;
            devIssuanceClosed=true;
            devZero=Object.freeze({});devReceipts.set(devZero,Object.freeze({identity,kind:'NEVER_ISSUED_TERMINAL'}));
            return devZero;
        },
        devRecognizeZero:r=>devReceipts.get(r)||null,
        open, retire, remove, terminal, status, lease, resolveLease,`);
 v['src/private-pending-scope.js']=scope;
 let closure=v['src/dev-full-l1.js'];
 closure=once(closure,'const scope=scopeView.status(),items=queue();',`const scope=scopeView.status(),items=queue();
     const zero=!capturedLeases.size&&scopeView.devSealNeverIssued?.(identity,life,read);
     const zeroProof=zero&&scopeView.devRecognizeZero(zero);
     const neverIssued=zeroProof?.identity===identity&&zeroProof.kind==='NEVER_ISSUED_TERMINAL';`);
 closure=once(closure,'!Array.isArray(items)||!capturedLeases.size','!Array.isArray(items)||(!capturedLeases.size&&!neverIssued)');
 closure=once(closure,'if(items.length || scope.incomplete || !scope.scopes.length || scope.scopes.some','if(items.length || (!neverIssued&&(scope.incomplete || !scope.scopes.length)) || scope.scopes.some');
 v['src/dev-full-l1.js']=closure;
 // Explicit DEV roots: no historical Candidate client, worker, B_ONCE or flags.
 v['src/dev-d-client.js']=fs.readFileSync(path.join(__dirname,'native-client.cjs'),'utf8');
 v['src/response-body.cjs']=fs.readFileSync(path.join(__dirname,'response-body.cjs'),'utf8');
 v['src/dev-d-response-policy.js']='module.exports=Object.freeze('+JSON.stringify(responsePolicy)+');';
 v['src/dev-d-accounting.js']=fs.readFileSync(path.join(__dirname,'accounting.cjs'),'utf8')
  .replace("require('../../g15-g2-e1e2-isolated-guards/guards.cjs')","require('../dev/g15-g2-e1e2-isolated-guards/guards.cjs')")
  .replace("require('../../../src/chat-read-core.js')","require('./chat-read-core.js')")
  .replace("require('../transport.cjs')","require('./dev-b-transport.js')");
 v['src/dev-d-reconcile.js']=fs.readFileSync(path.join(__dirname,'reconcile.cjs'),'utf8').replace("require('../../../src/chat-read-core.js')","require('./chat-read-core.js')");
 v['src/worker-entry.js']="'use strict';\nrequire('./dev-b-authority.js').installPersistentDataWorker(globalThis.chrome,{indexedDB:globalThis.indexedDB,workerGlobal:globalThis});";
 v['src/production-entry.js']="'use strict';\nrequire('./settings-core.js');require('./overlay-core.js');require('./scheduler-foundations.js');require('./normal-overlap-policy.js');require('./geometry-adapter.js');require('./scheduler-runtime.js');require('./phase5-tuning.js');require('./opportunity-aware-density.js');\nrequire('./dev-d-client.js').startD({api:globalThis.chrome,realm:globalThis,startContent:require('./youtube-chat.js').startContent,createBridge:require('./production-content.js').createProductionBridge});";
 if(b2)v['src/production-entry.js']=once(v['src/production-entry.js'],'startD({api:',
  'startD({b2:true,measure:'+(measure===true)+',api:');
 if(diagnostics===true){
  v['src/d1-console.js']=fs.readFileSync(path.join(__dirname,'d1-console.cjs'),'utf8');
  const report="report:require('./d1-console.js').createD1Console(globalThis),";
  v['src/production-entry.js']=once(v['src/production-entry.js'],'startD({','startD({'+report);
  v['src/worker-entry.js']=once(v['src/worker-entry.js'],'{indexedDB:','{'+report+'indexedDB:');
 }
 let exit=r.read('src/epoch-exit-controller.js');
 exit=once(exit,"    let state = 'OPEN', depth = 0, sealed = false;","    let state = 'OPEN', depth = 0, sealed = false;\n    let completionListener=null;\n    function progress(){try{if(completionListener&&state!=='OPEN')queueMicrotask(()=>{try{completionListener?.();}catch{}});}catch{}}");
 exit=once(exit,"live.delete(token); counts[kind]--; settle(); return state !== 'FAULTED';","live.delete(token); counts[kind]--; settle(); progress(); return state !== 'FAULTED';");
 exit=once(exit,'    const consumer = Object.freeze({','    const consumer = Object.freeze({\n        subscribeCompletion(f){if(completionListener||typeof f!==\'function\')return false;completionListener=f;return true;},');
 v['src/epoch-exit-controller.js']=exit;
 delete v['src/dev-b-client.js'];delete v['src/dev-b-worker.js'];delete v['src/dev-global-spent.js'];
 return {...r,read:p=>v[p]??r.read(p)};
}
module.exports={createReader};
