'use strict';
const {createReader: base} = require('./d7-reader.cjs');

// Kept in the isolated reconciler module. URL observations use the same
// captured DOM interface as authority.observe. Events are scheduling hints.
function createNavigationReadiness(authority, realm) {
    let current;
    function sample(target, hint) {
        if (target === undefined) return null;
        if (!current || current.target !== target) {
            current = {target, pending: !!current, pageDataUpdated: false, navigationFinished: false};
        }
        if (current.pending && target !== null) {
            if (hint === 'yt-page-data-updated') current.pageDataUpdated = true;
            if (hint === 'yt-navigate-finish') current.navigationFinished = true;
        }
        return current;
    }
    function hint(type) {
        const snapshot = {};
        authority.observe(realm, undefined, snapshot);
        sample(snapshot.target, type);
    }
    hint();
    return {sample, hint};
}

function createReader(options = {}) {
    const reader = base(options);
    if (options.diagnostics !== true) return reader;
    function edit(id, pairs) {
        let source = reader.read(id).replaceAll('\r\n','\n');
        for (const [before,after] of pairs) {
            if (source.split(before).length !== 2) throw Error('D8 anchor: ' + before);
            source = source.replace(before, () => after);
        }
        reader.virtual[id]=source;
    }
    edit('src/dev-d-reconcile.js', [
        ['function createReconciler({authority,realm,dataChannel,retirement,readSettled,report=()=>{}}){',
            createNavigationReadiness.toString() + '\n' +
            'function createReconciler({authority,realm,dataChannel,retirement,readSettled,navigation,report=()=>{}}){'],
        ['let active=null,pending=null,attempt=null,', 'let active=null,activeNavigation=null,pending=null,attempt=null,'],
        ['  if(active&&authority.current(active)){',
            '  const navigationState=navigation.sample(lastSnapshot.target);\n' +
            '  if(active&&activeNavigation===navigationState&&authority.current(active)){'],
        ['  if(pending)return pending;',
            `  // Both hints are scoped to an observed route. They make a single
  // DATA attempt eligible for verification without vouching for MAIN data.
  if (!navigationState || (navigationState.pending &&
      (!navigationState.navigationFinished || !core.canReevaluatePageLifecycle({
          navigationPending: navigationState.pending,
          pageDataUpdatedSeen: navigationState.pageDataUpdated,
          navigationFinished: navigationState.navigationFinished
      })))) return {state:'WAIT_SOURCE'};
  if(pending)return pending;`],
        ["   if(latest.state!=='READY'||!", "   if(navigation.sample(lastSnapshot.target)!==navigationState||latest.state!=='READY'||!"],
        ['navigationPending:!!active,pageDataUpdated:true,',
            'navigationPending:navigationState.pending,pageDataUpdated:navigationState.pageDataUpdated,'],
        ['active=c;return {state:', 'active=c;activeNavigation=navigationState;navigationState.pending=false;return {state:'],
        ['module.exports={createReconciler};', 'module.exports={createReconciler,createNavigationReadiness};']
    ]);
    edit('src/dev-d-client.js', [
        ['const {createReconciler}=require', 'const {createReconciler,createNavigationReadiness}=require'],
        [' const records=new WeakMap(),listeners=[];', ' const navigation=createNavigationReadiness(authority,realm);\n const records=new WeakMap(),listeners=[];'],
        ['dataChannel:channel,report,retirement:', 'dataChannel:channel,navigation,report,retirement:'],
        ['function listen(target,type){target.addEventListener(type,wake,true);listeners.push(()=>target.removeEventListener(type,wake,true));}',
            'function listen(target,type,callback=wake){target.addEventListener(type,callback,true);listeners.push(()=>target.removeEventListener(type,callback,true));}'],
        ["for(const event of ['yt-navigate-start','yt-navigate-finish','yt-page-data-updated','visibilitychange'])listen(realm,event);",
            "for(const event of ['yt-navigate-start','yt-navigate-finish','yt-page-data-updated'])listen(realm,event,()=>{navigation.hint(event);wake();});\n listen(realm,'visibilitychange');"]
    ]);
    return reader;
}

module.exports = {createReader};
