'use strict';
function reloadReason(body, consumed) {
    const chat=body?.continuationContents?.liveChatContinuation;
    if (!chat || (Object.hasOwn(chat,'actions') && !Array.isArray(chat.actions))) return 'RELOAD_ACTIONS_INVALID';
    const list=chat.continuations;
    if (!Array.isArray(list)||list.length!==1) return 'RELOAD_COUNT';
    const outer=list[0], data=outer?.reloadContinuationData;
    const plain=x=>x!==null && typeof x==='object' && !Array.isArray(x);
    const allowed=(x,key)=>plain(x)&&Object.hasOwn(x,key)&&Object.keys(x).every(k=>k===key||
        (k==='clickTrackingParams'&&typeof x[k]==='string'));
    if (!allowed(outer,'reloadContinuationData')) return 'RELOAD_OUTER';
    if (!allowed(data,'continuation')) return 'RELOAD_INNER';
    if (typeof data.continuation!=='string'||!data.continuation.trim()) return 'RELOAD_INVALID';
    if (consumed.has(data.continuation)) return 'RELOAD_SPENT';
    return null;
}
module.exports={reloadReason};
