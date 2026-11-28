'use strict';
const facts=require('./native-facts.js'),{classifyChatFramePath}=require('./chat-frame-role-core.js');
const candidates=new WeakMap(),tickets=new WeakMap(),qualifiedDocuments=new WeakSet(),successorDocuments=new WeakSet(),denials=new WeakMap();
function targetFromURL(raw){try{const u=new URL(raw);if(u.protocol!=='https:'||!['www.youtube.com','youtube.com'].includes(u.hostname)||u.port||u.username||u.password)return null;
 if(u.pathname==='/watch'){const v=u.searchParams.getAll('v');return v.length===1&&v[0]?v[0]:null;}const m=/^\/live\/([^/]+)$/.exec(u.pathname);return m?decodeURIComponent(m[1]):null;}catch{return null;}}
function qualify({coordinator,receipt,realm,route,operationId}){
 const full=coordinator?.recognize(receipt),a=full?.identity,document=realm.document;
 if(full?.kind!=='DEV_FULL_LOCAL_L1'||coordinator.inspect().state!=='CLOSED'||a?.document!==document||qualifiedDocuments.has(document)||
   !['tabId','frameId','documentId'].every(k=>route[k]===a.route[k])||!/^[a-f0-9]{32}$/.test(operationId))return null;
 const native=facts.captureNativeAccess(realm),targetId=targetFromURL(native.url(document));
 if(!targetId||targetId===a.binding.targetId)return null;
 const adapter=facts.createNativeFactsAdapter({document,route,targetId,mode:null,discoverMode:true,native,readDocument:()=>realm.document,readRoute:()=>route,classifyChatFramePath});
 const sample=adapter?.readFacts();
 if(!facts.inspectNativeAdmission(adapter,sample,'STRICT_V','STRICT_V')){denials.set(document,sample?.childAssociationEvidence?.state?.includes('UNVERIFIED')?'NATIVE_TARGET_NOT_EXPLICIT':sample?.reason||'NATIVE_ADMISSION_DENIED');return null;}
 if(sample.facts.adActive?.value!==false||sample.facts.ready?.value!==true||sample.facts.visible?.value!==true){denials.set(document,'MEDIA_NOT_READY');return null;}
 const keys=['watch','player','video','frame','childDocument','targetId','mode'];
 if(keys.some(k=>sample.facts[k]?.state!=='KNOWN'))return null;
 const values=Object.freeze(Object.fromEntries(keys.map(k=>[k,sample.facts[k].value]))),c=Object.freeze({});
 candidates.set(c,{a,coordinator,receipt,realm,document,route:Object.freeze({...route}),operationId,adapter,values,association:sample.childAssociationEvidence.state,used:false});qualifiedDocuments.add(document);return c;
}
function current(c){const v=candidates.get(c);if(!v||v.realm.document!==v.document||v.coordinator.recognize(v.receipt)?.identity!==v.a)return false;
 const s=v.adapter.readFacts();return !!facts.inspectNativeAdmission(v.adapter,s,'STRICT_V','STRICT_V')&&s.childAssociationEvidence.state===v.association&&s.facts.adActive?.value===false&&s.facts.ready?.value===true&&s.facts.visible?.value===true&&Object.keys(v.values).every(k=>s.facts[k]?.value===v.values[k]);}
function inspect(c){const v=candidates.get(c);return v&&current(c)?Object.freeze({document:v.document,route:v.route,targetId:v.values.targetId,mode:v.values.mode,operationId:v.operationId,adapter:v.adapter,association:v.association,originalTarget:v.a.binding.targetId}):null;}
function mint(c,ack){const v=candidates.get(c);if(!v||v.used)return null;v.used=true;if(!current(c)||ack?.status!=='COMMITTED'||ack.operationId!==v.operationId||ack.targetId!==v.values.targetId||ack.mode!==v.values.mode||
 !['tabId','frameId','documentId'].every(k=>ack.route?.[k]===v.route[k])||typeof ack.ticket!=='string'||!/^[a-f0-9]{32}$/.test(ack.ticket))return null;
 const t=Object.freeze({});tickets.set(t,{v,c,used:false});return t;}
function consume(t,config){const x=tickets.get(t);if(!x||x.used)return false;x.used=true;if(successorDocuments.has(config.document)||x.v.document!==config.document||config.nativeFacts?.adapter!==x.v.adapter||
 !['tabId','frameId','documentId'].every(k=>config.route?.[k]===x.v.route[k])||!current(x.c))return false;
 successorDocuments.add(config.document);return true;
}
module.exports=Object.freeze({qualify,current,inspect,mint,consume,targetFromURL,lastDenial:document=>denials.get(document)||'NONE'});
