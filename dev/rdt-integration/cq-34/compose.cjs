'use strict';
const assert=require('node:assert/strict'),sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
function apply(s){
 assert.equal(sha(s),'980087582bc5caf0e3f7b2c420316ee5932e7f0f775e7b67d8363066085276f4');
 function edit(a,b){assert.equal(s.split(a).length,2,a);s=s.replace(a,()=>b)}
 edit("if(now===null||now-pausedAt>=900000){holdState='LIMIT';return false;}","if(now===null){holdState='WAIT';return false;}");
 edit('function normalLivePause(f){\n return f?.paused===true&&f.visible===true&&',`// Parking only. Neither READ eligibility nor R7 activation uses this predicate.
function parkableLivePause(f){
 return f?.paused===true&&(f.visible===true||f.visible===false)&&`);
 edit('      normalLivePause,','      parkableLivePause,');
 edit('privateLive.normalLivePause(f)','privateLive.parkableLivePause(f)');
 edit("if(checkPause)return observed.state==='READY'&&normalLivePause(f)", "if(checkPause)return observed.state==='READY'&&parkableLivePause(f)");
 return s;
}
module.exports={apply,sha};
