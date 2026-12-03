'use strict';

function applyWorker(edit) {
    edit('dev-b-authority', [
        [`  const lag=sourceId===operationId&&typeof previous==='string'&&previous!==targetId&&
   answer?.status==='OK'&&answer.mode==='live'&&answer.targetId===previous;`, `  const lag=sourceId===operationId&&previous!==null&&previous.targetId!==targetId&&
   answer?.status==='OK'&&answer.mode===previous.mode&&answer.targetId===previous.targetId;`],
        [`   const exactPredecessor=()=>!closed&&previous&&previous===lastAdmitted&&previous.admitted&&previous.mode==='live'&&
    previous.explicitlyRevoked&&previous.revoked?previous.targetId:null;`, `   const exactPredecessor=()=>!closed&&previous&&previous===lastAdmitted&&previous.admitted&&
    ['live','replay'].includes(previous.mode)&&previous.explicitlyRevoked&&previous.revoked?previous:null;`],
        ["proof.predecessor===lastAdmitted&&lastAdmitted?.mode==='live'&&lastAdmitted.admitted&&",
         "proof.predecessor===lastAdmitted&&['live','replay'].includes(lastAdmitted?.mode)&&lastAdmitted.admitted&&"]
    ]);
}

function applyContent(edit) {
    edit('dev-d-reconcile', [
        ["activeBinding?.connection===connection&&activeBinding.mode==='live'&&activeBinding.targetId!==identity.targetId",
         "activeBinding?.connection===connection&&['live','replay'].includes(activeBinding.mode)&&activeBinding.targetId!==identity.targetId"]
    ]);
}

module.exports={applyWorker,applyContent};
