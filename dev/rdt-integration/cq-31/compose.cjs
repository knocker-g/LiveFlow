'use strict';
const assert=require('node:assert/strict'),sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
function apply(s){
 assert.equal(sha(s),'e78ca17fcf7f849194d4543bcb341a6bef7d0eab387ab843791e634082dd8ac7');
 function edit(a,b){assert.equal(s.split(a).length,2,a);s=s.replace(a,()=>b)}
 // Undefined cannot mint a non-watch transition. Keep valid non-watch routes null.
 edit("function targetFromURL(raw){try{const u=new URL(raw);","function targetFromURL(raw){try{if(typeof raw!=='string')return undefined;const u=new URL(raw);");
 edit("u.port||u.username||u.password)return null;if(u.pathname", "u.port||u.username||u.password)return undefined;if(u.pathname");
 edit("v.length===1&&v[0]?v[0]:null;}const m=", "v.length===1&&v[0]?v[0]:undefined;}const m=");
 edit("return m?decodeURIComponent(m[1]):null;}catch{return null;}", "return m?decodeURIComponent(m[1]):u.pathname==='/live/'?undefined:null;}catch{return undefined;}");
 edit("if(!targetId){note?.('NONWATCH');", "if(targetId===undefined){note?.('NAVIGATION_OBSERVATION_FAILED');return {state:'UNKNOWN',reason:'NAVIGATION_OBSERVATION_FAILED'};}\n   if(!targetId){note?.('NONWATCH');");
 edit(" // Timing only: one unstarted Watch",` function returningLive(nav){
  const gap=nav?.priorObserved;
  return !!active&&retired===active&&activeBinding?.mode==='live'&&
   gap?.target===null&&gap.priorObserved===activeNavigation&&nav.previousWatch===activeNavigation&&
   attempt?.navigation===activeNavigation&&nav.pending&&nav.target===activeBinding.targetId&&
   navigation.observed()===nav;
 }
 // Timing only: one unstarted Watch`);
 edit("||afterWaitingWatch(nav))&&(nav.navigationFinished","||afterWaitingWatch(nav)||returningLive(nav))&&(nav.navigationFinished");
 edit("const afterWait=afterWaitingWatch(navigationState);",`const returning=returningLive(navigationState);
  const afterWait=afterWaitingWatch(navigationState);
  // Media readiness alone does not attest page hydration. Defer only the first opportunity.
  if(returning&&!navigationState.pageDataUpdated&&deferOnce(navigationState)){
   traceNav('WAIT_RETURN',routeScope);
   return {state:'WAIT_SOURCE'};
  }`);
 edit("if(stage==='CQ28'){",`if(stage==='CQ31'){
                if(!navLeft||!scope||!navCodes.has(reason))return;
                let seen=scopes.get(scope);
                if(!seen)scopes.set(scope,seen=new Set());
                const key='CQ31/'+reason;
                if(seen.has(key))return;
                seen.add(key);navLeft--;
                realm.console?.log?.('LF_D1',actor,'CQ31','PASS',reason,ordinals.get(scope)??'UNKNOWN','CROSS_CONTEXT_UNKNOWN');
                return;
            }
            if(stage==='CQ28'){`);
 edit("const totals=new WeakMap();",`let navLeft=128;
    const navCodes=new Set(('NAV_SAME NAV_DIFFERENT NAV_NONWATCH NAV_UNAVAILABLE NAV_FIRST NAV_RETURN NAV_STABLE NAV_NEW RETIRE_NAV RETIRE_SOURCE FINISH PAGE_UPDATE MEDIA_CUE WAIT_RETURN WAIT_EXISTING RESERVE_PAGE RESERVE_MEDIA RESERVE_DEFERRED RESERVE_DIRECT EXTRACT_CURRENT EXTRACT_OTHER EXTRACT_PREVIOUS EXTRACT_NOT_PREVIOUS NAVIGATION_PENDING NAVIGATION_TARGET_MISMATCH TARGET_UNCHANGED BOOTSTRAP_TARGET_MISMATCH PAGE_STATE_STALE').split(' '));
    const totals=new WeakMap();`);
 edit("function observeWithSnapshot(){", "function traceNav(code,scope){report('CQ31','PASS',code,scope);}\n function observeWithSnapshot(){");
 edit("if(deferred&&deferred.nav!==navigationState)clearDeferred();",`if(deferred&&deferred.nav!==navigationState)clearDeferred();
   traceNav(!navigationState?'NAV_UNAVAILABLE':navigationState.target===null?'NAV_NONWATCH':
    !activeBinding?'NAV_FIRST':activeBinding.targetId===navigationState.target?'NAV_SAME':'NAV_DIFFERENT',routeScope);
   if(navigationState){
    traceNav(navigationState===activeNavigation?'NAV_STABLE':navigationState.priorObserved?.target===null?'NAV_RETURN':'NAV_NEW',routeScope);
    if(navigationState.navigationFinished)traceNav('FINISH',routeScope);
    if(navigationState.pageDataUpdated)traceNav('PAGE_UPDATE',routeScope);
    if(firstMediaCue?.nav===navigationState&&observed.value?.video&&firstMediaCue.target.deref()===observed.value.video)traceNav('MEDIA_CUE',routeScope);
   }`);
 edit("if(active){coordinator=retirement(active);", "if(active){if(retired!==active)traceNav(activeNavigation!==navigationState?'RETIRE_NAV':'RETIRE_SOURCE',routeScope);coordinator=retirement(active);");
 edit("report('GENERATION','WAIT_EXPECTED',afterWait?", "traceNav('WAIT_EXISTING',routeScope);report('GENERATION','WAIT_EXPECTED',afterWait?");
 edit("report('SOURCE_ESTABLISH','STARTED','ATTEMPT_RESERVED',identity);",`report('SOURCE_ESTABLISH','STARTED','ATTEMPT_RESERVED',identity);
   traceNav(navigationState.pageDataUpdated?'RESERVE_PAGE':returning?'RESERVE_DEFERRED':navigationState.mediaWait?'RESERVE_MEDIA':'RESERVE_DIRECT',identity);`);
 edit("if(!established.ok){report('SOURCE_ESTABLISH'",`traceNav(result?.targetId===latest.value.targetId?'EXTRACT_CURRENT':'EXTRACT_OTHER',identity);
   if(activeBinding)traceNav(result?.targetId===activeBinding.targetId?'EXTRACT_PREVIOUS':'EXTRACT_NOT_PREVIOUS',identity);
   if(!established.ok){traceNav(established.reason,identity);report('SOURCE_ESTABLISH'`);
 return s;
}
module.exports={apply,sha};
