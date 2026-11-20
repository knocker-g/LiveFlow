import fs from 'node:fs';import path from 'node:path';import {fileURLToPath}from'node:url';
import {createReader as baseReader}from'../g15-gate-a-host-proof/dev-composition/reader.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
function replaceOnce(text,a,b){if(text.split(a).length!==2)throw Error('DIAGNOSTIC_SOURCE_DRIFT');return text.replace(a,b);}
export function createReader({dropNative=false,throwObserver=false}={}){
 const reader=baseReader(),native=fs.readFileSync(path.join(root,'src/native-facts.js'),'utf8'),owner=fs.readFileSync(path.join(root,'src/acquisition-owner.js'),'utf8');
 const nativeReasons=[...new Set(['NONE','MEDIA_NOT_ELIGIBLE','NATIVE_ACCESS_FAILED','UNKNOWN_REASON',
  ...[...native.matchAll(/(?:fail|denied)\('([^']+)'/g)].map(m=>m[1]),
  ...['WATCH','PLAYER','VIDEO','FRAME'].flatMap(s=>[s+'_MISSING',s+'_AMBIGUOUS'])])].sort();
 const ownerReasons=[...new Set(['NONE','UNKNOWN_REASON',...[...owner.matchAll(/terminal\('([^']+)'/g)].map(m=>m[1])])].sort();
 const policy={nativeReasons,ownerReasons,outcomes:['NONE','KNOWN','WAIT','UNKNOWN','TERMINAL','LIVE_ZERO_V_STRUCTURAL_UNVERIFIED','STRUCTURALLY_ASSOCIATED_TARGET_UNVERIFIED']};
 reader.virtual['src/h1g-policy.js']='module.exports=Object.freeze('+JSON.stringify(policy)+');';
 reader.virtual['src/h1g-diagnostic.js']=fs.readFileSync(new URL('diagnostic.cjs',import.meta.url),'utf8');
 if(throwObserver)reader.virtual['src/h1g-diagnostic.js']="module.exports={native(){throw Error('DIAGNOSTIC_FAILURE')},owner(){throw Error('DIAGNOSTIC_FAILURE')},invalid(){throw Error('DIAGNOSTIC_FAILURE')}};";
 reader.virtual['src/h1g-receiver.js']=fs.readFileSync(new URL('receiver.cjs',import.meta.url),'utf8');
 let text="const __h1g=require('./h1g-diagnostic.js');\n"+native;
 const result="return Object.freeze({ outcome: terminal ? 'TERMINAL' : 'UNKNOWN', reason: terminal || reason, facts: Object.freeze(facts) });";
 text=replaceOnce(text,result,"const sample=Object.freeze({ outcome: terminal ? 'TERMINAL' : 'UNKNOWN', reason: terminal || reason, facts: Object.freeze(facts) });try { __h1g.native(sample); } catch {} return sample;");
 text=replaceOnce(text,'nativeSamples.set(sample, adapter);','nativeSamples.set(sample, adapter); try { __h1g.native(sample); } catch {}');
 if(dropNative)text=native; // RED control only: decisions unchanged, observation missing.
 reader.virtual['src/native-facts.js']=text;
 text="const __h1g=require('./h1g-diagnostic.js');\n"+owner;
 text=replaceOnce(text,"phase = 'TERMINAL'; reason = code;","phase = 'TERMINAL'; reason = code; try { __h1g.owner(code); } catch {}");
 text=replaceOnce(text,'parentRevocationNotified = true;','parentRevocationNotified = true; try { __h1g.invalid(); } catch {}');
 reader.virtual['src/acquisition-owner.js']=text;
 reader.virtual['src/worker-entry.js']="try { require('./h1g-receiver.js').install(globalThis.chrome); } catch {}\n"+reader.virtual['src/worker-entry.js'];
 return {...reader,policy,read:name=>reader.virtual[name]??fs.readFileSync(path.join(root,name),'utf8')};
}
