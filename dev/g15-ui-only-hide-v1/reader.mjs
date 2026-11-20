import fs from'node:fs';import path from'node:path';import{fileURLToPath}from'node:url';import{createReader as base}from'../g15-h1-g-native-reason/reader.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
function once(s,a,b){if(s.split(a).length!==2)throw Error('UI_SOURCE_DRIFT');return s.replace(a,b);}
export function createReader(){const r=base();r.virtual['src/ui-only-hide-dev.js']=fs.readFileSync(new URL('hide.cjs',import.meta.url),'utf8');
 let s=r.virtual['src/production-content.js'];
 s=once(s,'let parentWitness = null,','let uiOnlyHide = null;\n    let parentWitness = null,');
 s=once(s,"diagnostic?.record('C_OWNER_CREATED');",`diagnostic?.record('C_OWNER_CREATED');
            try { uiOnlyHide = require('./ui-only-hide-dev.js').create({realm,api,document:hooks.document,
                watch:sample.facts.watch.value,player:sample.facts.player.value,frame:sample.facts.frame.value,child:sample.facts.childDocument.value,tabId:route.tabId,
                isCurrent:()=>!retired&&owner?.status().phase!=='TERMINAL'&&owner?.status().bootstrap==='ACCEPTED'&&
                    Boolean(factsCore.inspectNativeAdmission(nativeAdapter,nativeAdapter.readFacts(),replayAssociationPolicy,liveAssociationPolicy))}); } catch {}`);
 s=once(s,"if (accepted && !parentInvalid) parentCall('finalSuccess', true);","if (accepted && !parentInvalid) parentCall('finalSuccess', true);\n                    try { if (accepted) uiOnlyHide?.ready(); } catch {}");
 s=once(s,'owner.synchronize();','owner.synchronize();\n            try { uiOnlyHide?.validate(); } catch {}');
 s=once(s,'retired = true;','retired = true;\n            try { uiOnlyHide?.dispose(); } catch {}');
 r.virtual['src/production-content.js']=s;return{...r,read:name=>r.virtual[name]??fs.readFileSync(path.join(root,name),'utf8')};
}
