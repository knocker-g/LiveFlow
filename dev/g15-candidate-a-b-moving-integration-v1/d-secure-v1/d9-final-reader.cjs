'use strict';
const {createReader:base}=require('./d9-reader.cjs');

function confirmAdmission(channel,candidate,ownerPort) {
    const value=candidates.get(candidate), lifetime=ownerPort?.readLifetime();
    const origin=dataReceipts.get(value?.result);
    if (!value || value.confirmed || !value.claimed || !value.owner ||
        lifetime?.owner!==value.owner || lifetime.document!==value.document || lifetime.phase!=='READY' ||
        origin?.channel!==channel || !current(candidate)) return false;
    const control=channelControls.get(channel);
    if (!control?.post({kind:'D_SOURCE_ADMITTED',generation:value.operationId,
        targetId:value.targetId,mode:value.result.mode})) return false;
    value.confirmed=true;
    control.eligible.set(value.operationId,()=>current(candidate));
    return true;
}
function revokeAdmission(candidate) {
    const value=candidates.get(candidate);
    if (!value?.confirmed) return;
    value.confirmed=false;
    const control=channelControls.get(dataReceipts.get(value.result)?.channel);
    control?.eligible.delete(value.operationId);
    control?.post({kind:'D_SOURCE_REVOKED',generation:value.operationId});
}
function abandonUnclaimed(candidate) {
    const value=candidates.get(candidate);
    if (!value || value.claimed || value.owner || value.confirmed) return false;
    value.live=false;
    return true;
}

function createReader(options={}) {
    const reader=base(options);
    if(options.diagnostics!==true)return reader;
    function edit(id,pairs) {
        const name='src/'+id+'.js';
        let source=reader.read(name).replaceAll('\r\n','\n');
        for(const [before,after] of pairs){
            if(source.split(before).length!==2)throw Error('D9 final anchor '+id+': '+before);
            source=source.replace(before,()=>after);
        }
        reader.virtual[name]=source;
    }
    edit('dev-b-authority',[
        ['function retire(c){const v=candidates.get(c);if(v)v.live=false;}',
         'const channelControls=new WeakMap();\n'+[confirmAdmission,revokeAdmission,abandonUnclaimed].map(f=>f.toString()).join('\n')+
         '\nfunction retire(c){const v=candidates.get(c);if(v){v.live=false;revokeAdmission(c);}}'],
        ['observeTarget,admit,current,','observeTarget,admit,confirmAdmission,revokeAdmission,abandonUnclaimed,current,'],
        ['let closed=false,pending=false;const spent=new Map();','let closed=false,pending=false,offered=null;const spent=new Map();'],
        ["   if(request?.kind==='D_ACCOUNT'){",`   if(request?.kind==='D_SOURCE_ADMITTED'||request?.kind==='D_SOURCE_REVOKED'){
    if(closed||!/^[a-f0-9]{32}$/.test(request.generation))return;
    const record=spent.get(request.generation);
    if(request.kind==='D_SOURCE_REVOKED'){
     if(Reflect.ownKeys(request).length!==2||!record)return;
     record.revoked=true;
     if(offered===request.generation)offered=null;
    }else if(Reflect.ownKeys(request).length===4&&offered===request.generation&&record&&!record.revoked&&
      request.targetId===record.targetId&&request.mode==='live'&&request.mode===record.mode){
     record.admitted=true;
    }
    return;
   }
   if(request?.kind==='D_ACCOUNT'){`],
        ["     if(bound && spent.get(request.generation)===true){const methods=",`     const generation=spent.get(request.generation);
     // Finish bookkeeping for a genuinely admitted past generation, but
     // only the currently admitted, unrevoked offer can acquire or begin.
     const starts=request.action==='CLAIM'||request.action==='BEGIN';
     if(bound&&generation?.admitted&&(!starts||!generation.revoked&&offered===request.generation)){const methods=`],
        ['spent.set(operationId,false);pending=true;','if(offered)spent.get(offered).revoked=true;offered=null;spent.set(operationId,null);pending=true;'],
        ["if(result?.status==='OK'&&!closed)spent.set(operationId,true);",
         "if(result?.status==='OK'&&!closed){spent.set(operationId,{targetId:result.targetId,mode:result.mode,admitted:false,revoked:false});offered=operationId;}"],
        ['let route=null,closed=false,accountSequence=0;',
         'const eligible=new Map();let route=null,closed=false,accountSequence=0,channel;'],
        ["function account(generation,action,operation,delay){if(closed||!route)",
         "function account(generation,action,operation,delay){if(closed||!route||((action==='CLAIM'||action==='BEGIN')&&eligible.get(generation)?.()!==true))"],
        ['closed=true;if(contentChannels.get(document)', 'closed=true;eligible.clear();if(contentChannels.get(document)'],
        ['resolve(Object.freeze({route,get closed()', 'channel=Object.freeze({route,get closed()'],
        ['}}));return;\n   }\n   if(packet?.kind', `}});
    channelControls.set(channel,{eligible,post(packet){if(closed)return false;try{port.postMessage(packet);return true;}catch{return false;}}});
    resolve(channel);return;
   }
   if(packet?.kind`],
        ['dataReceipts.set(result,{operationId:packet.operationId,route});',
         'dataReceipts.set(result,{operationId:packet.operationId,route,channel});']
    ]);
    edit('dev-d-reconcile',[
        ['coordinator.begin();receipt=coordinator.receipt();','authority.revokeAdmission(active);coordinator.begin();receipt=coordinator.receipt();'],
        [' return Object.freeze({step,route});',` function abandon(candidate) {
    if(active!==candidate || !authority.abandonUnclaimed(candidate))return false;
    active=null;activeNavigation=null;
    // Keep attempt intact. Losing the Port never recreates spent DATA.
    return true;
 }
 return Object.freeze({step,route,abandon});`]
    ]);
    edit('dev-d-client',[
        ['  if(!channel||channel.closed)return;\n  const candidate=next.candidate,info=authority.inspect(candidate);if(!info)return;',
         `  if(!channel||channel.closed){
    if(reconciler.abandon(next.candidate))report('OWNER_ADMISSION','UNKNOWN','UNMOUNTED_PORT_CLOSED',next.d4Scope);
    return;
  }
  const candidate=next.candidate,info=authority.inspect(candidate);
  if(!info){reconciler.abandon(candidate);return;}`],
        ['  const key=info.operationId,record={candidate,accounting,key,bridge:null,coordinator:null,shell:null};',
         '  const key=info.operationId,ownerChannel=channel,record={candidate,accounting,key,bridge:null,coordinator:null,shell:null,ownerPort:null};'],
        ['const dev={diagnose,transport:(_kind,...a)=>transport(...a),disposeA:',
         'const dev={diagnose,transport:(_kind,...a)=>transport(...a),confirmAdmission:()=>authority.confirmAdmission(ownerChannel,candidate,record.ownerPort),disposeA:'],
        ['record.bridge=bridge;record.coordinator=coordinator;records.set(candidate,record);',
         'record.bridge=bridge;record.coordinator=coordinator;record.ownerPort=ownerPort;records.set(candidate,record);']
    ]);
    edit('production-content',[
        ["const accepted=bootstrap.receive(packet);dev?.diagnose?.('OWNER_ADMISSION',accepted?'PASS':'DENIED_POLICY',accepted?'NONE':'BOOTSTRAP_INVALID');",
         `const accepted=bootstrap.receive(packet);
                    if(accepted&&dev?.confirmAdmission?.()!==true){
                        dev?.diagnose?.('OWNER_ADMISSION','DENIED_POLICY','SOURCE_ADMISSION_NOT_CONFIRMED');
                        owner.cancel();return;
                    }
                    dev?.diagnose?.('OWNER_ADMISSION',accepted?'PASS':'DENIED_POLICY',accepted?'NONE':'BOOTSTRAP_INVALID');`]
    ]);
    edit('d1-console', [[' ENTRY_SETUP_FAILED ', ' UNMOUNTED_PORT_CLOSED SOURCE_ADMISSION_NOT_CONFIRMED ENTRY_SETUP_FAILED ']]);
    return reader;
}
module.exports={createReader};
