'use strict';
// DEV bundle-private only. Never imported by the Production graph.
const PROFILE='ISOLATED_SOURCE_OBSERVATION_V2';
function createRecorder({limit=256,receive,now=()=>null}={}) {
    const rows=[],coverage=Object.create(null),proofs=new WeakMap(),used=new WeakSet();
    const refs=new WeakMap(),documents=new WeakMap(),owners=new WeakSet(),runtimes=new WeakMap(),items=new WeakMap();let next=0,unknown=false,delivering=false,running=true,recordingGap=false;
    if(!Number.isInteger(limit)||limit<1||limit>256){unknown=true;limit=256;}
    const pending=[],native=new Set();
    const keys=['OWNER','NATIVE','PERMIT','ADMISSION','TICKET','CAPABILITY','DISPATCH','AUDIT','RUNTIME','CONTENT','ITEM','EVALUATION','CANDIDATE','COMMIT','TERMINAL','CLEANUP'];
    for(const key of keys)coverage[key]='MISSING';
    const fault=()=>{unknown=true;};
    function id(ref) {if(!ref||typeof ref!=='object'){fault();return null;}if(!refs.has(ref)){if(next>=4096){fault();return null;}refs.set(ref,++next);}return refs.get(ref);}
    function publish(kind,identities,outcome=null) {
        if(!keys.includes(kind)||delivering){fault();return;}
        const values=identities.map(id);if(values.some(v=>v===null))return;
        coverage[kind]='OBSERVED';if(!running){recordingGap=true;return;}
        if(rows.length>=limit){fault();return;}
        let at;try{at=now();}catch{fault();return;}
        if(at!==null&&!Number.isFinite(at)){fault();return;}
        if(![null,'FINISHED','REJECTED','KNOWN','WAIT','UNKNOWN','TERMINAL'].includes(outcome)){fault();return;}
        const row=Object.freeze({kind,at,outcome,identities:Object.freeze(values)}),proof=Object.freeze({});
        proofs.set(proof,row);delivering=true;
        try{receive?.(proof,row);rows.push(row);}catch{fault();}finally{delivering=false;}
    }
    function owner(owner,document,binding) {
        const tickets=new WeakSet(),dispatched=new WeakSet();let permit=false,admitted=false;
        if(binding?.document!==document||documents.has(document)){fault();return null;}
        documents.set(document,owner);
        owners.add(owner);
        publish('OWNER',[owner,document,binding]);
        return Object.freeze({
            native(sample){
                if(sample?.facts?.document?.value!==document||!['KNOWN','WAIT','UNKNOWN','TERMINAL'].includes(sample.outcome)){fault();return;}
                if(['UNKNOWN','TERMINAL'].includes(sample.outcome))fault();
                publish('NATIVE',[owner,document],sample.outcome);
            },
            permit(){if(permit){fault();return;}permit=true;publish('PERMIT',[owner,document]);},
            admission(){if(!permit||admitted){fault();return;}admitted=true;publish('ADMISSION',[owner,document,binding]);},
            ticket(ticket,authorityBinding){if(!admitted||tickets.has(ticket)){fault();return;}tickets.add(ticket);publish('TICKET',[owner,document,ticket,authorityBinding]);},
            dispatch(ticket){if(!tickets.has(ticket)||dispatched.has(ticket)){fault();return;}dispatched.add(ticket);publish('DISPATCH',[owner,document,ticket]);},
            capability(snapshot,authorityBinding){if(!snapshot||!Object.isFrozen(snapshot)){fault();return;}publish('CAPABILITY',[owner,document,authorityBinding,snapshot]);}
        });
    }
    function wait(source,proof,kind,identity,original) {
        if(pending.length>=256){fault();return;}
        pending.push({source,proof,kind,identity,original});
    }
    function flush() {
        if(delivering){fault();return;}
        for(let i=0;i<pending.length;){const p=pending[i];let record;
            try{record=p.source(p.proof);}catch{fault();pending.splice(i,1);continue;}
            if(record?.state==='PENDING'){i++;continue;}
            pending.splice(i,1);
            if(record?.state!=='FINAL_DELIVERED'||used.has(p.proof)){fault();continue;}
            if(p.original&&record.identity!==p.original){fault();continue;}
            const identities=typeof p.identity==='function'?p.identity(record):p.identity;
            if(!identities){fault();continue;}
            if(p.kind==='COMMIT'){
                if(record.kind!=='RENDER_COMMIT'){fault();continue;}
                if(native.size>=256){fault();continue;}
                native.add(identities[2]);
            }
            if(p.kind==='TERMINAL'){
                if(record.kind!=='RENDER_TERMINAL'||record.cleanup!==true||!record.settlement||!native.has(identities[2])){fault();continue;}
                native.delete(identities[2]);
            }
            used.add(p.proof);publish(p.kind,identities,p.kind==='TERMINAL'?record.settlement:null);
        }
    }
    function wrapRenderer(create) {
        return dependencies=>{
            const original=dependencies.observer;let renderer;
            if(original&&['onCommit','onTerminal','onFault'].some(k=>typeof original[k]!=='function')){
                fault();return create(dependencies);
            }
            const observe=(method,kind,args)=>{
                const result=original?.[method]?.(...args);
                const identity=args[0],proof=args.at(-1);
                if(identity&&proof)wait(p=>renderer.recognizeProof(p),proof,kind,[identity.scope,identity.pendingOwner,identity.attempt],identity);
                else fault();return result;
            };
            // Only existing original registered attempts are recognized; no replacement lease.
            const runtimeReceiver=dependencies.runtimeObserver;
            renderer=create({...dependencies,runtimeObserver:runtimeReceiver?proof=>{
                const result=runtimeReceiver(proof);
                const event=renderer.recognizeRuntimeProof(proof);
                if(event?.runtime)wait(p=>renderer.recognizeRuntimeProof(p),proof,'CLEANUP',[event.runtime]);else fault();
                return result;
            }:undefined,observer:original?{
                onCommit:(...a)=>observe('onCommit','COMMIT',a),
                onTerminal:(...a)=>observe('onTerminal','TERMINAL',a),
                onFault:(...a)=>{fault();return original.onFault?.(...a);}
            }:undefined});
            return Object.freeze({...renderer,
                getCandidateProof(...args){const result=renderer.getCandidateProof(...args);if(result)publish('CANDIDATE',[args[0],result]);return result;},
                cleanupOverlay(...args){const result=renderer.cleanupOverlay(...args);flush();return result;}
            });
        };
    }
    return Object.freeze({owner,wrapRenderer,fault,flush,
        runtime(identity,source,recognize,owner){
            if(typeof recognize!=='function'||recognize(source)!==identity||!owners.has(owner)||runtimes.has(source)){fault();return;}
            runtimes.set(source,{identity,owner,released:false});publish('RUNTIME',[owner,identity]);
        },
        release(identity,source,owner,seal){
            const r=runtimes.get(source);flush();
            const evidence=source?.recognizeSealProof?.(seal);
            if(!r||r.identity!==identity||r.owner!==owner||r.released||evidence?.state!=='FINAL_DELIVERED'||evidence.source!==identity){fault();return false;}
            r.released=true;return true;
        },
        content(source,event,proof,identity,occurrence){
            if(!occurrence?.origin||!owners.has(occurrence.origin.owner)){fault();return;}
            if(event.item){if(items.has(event.item)){fault();return;}items.set(event.item,{source,proof,identity,occurrence});}
            wait(p=>source.recognizeProof(p),proof,'CONTENT',record=>record.identity===identity&&record.event===event?
                [occurrence.origin.owner,occurrence.origin.document,occurrence.origin.ticket,event.occurrence,identity.scope,identity.pendingOwner]:null);
        },
        scheduler(kind,proof,owner,identity,source){
            const r=runtimes.get(source);
            if(!r||r.owner!==owner||r.identity!==identity||r.released){fault();return;}
            const recognize=kind==='item'?p=>source.recognizeProof(p):p=>source.recognizeEvaluationProof(p);
            wait(recognize,proof,kind==='item'?'ITEM':'EVALUATION',record=>{
                const item=record.event?.item||record.item,association=items.get(item);
                if(!association||association.source.recognizeProof(association.proof)?.state!=='FINAL_DELIVERED')return null;
                return [owner,identity,item,association.identity.scope,association.identity.pendingOwner];
            });
        },
        audit(source,event,proof){wait(source,proof,'AUDIT',record=>record.event===event?
            [event.owner,event.document,event.ticket,event.authorityBinding]:null);},
        cleanup(source,identity,proof){wait(source,proof,'CLEANUP',[identity]);},
        accept(proof){const row=proofs.get(proof);if(!row||used.has(proof)){fault();return null;}used.add(proof);return row;},
        start(){if(delivering){fault();return false;}running=true;return true;},
        stop(){if(delivering){fault();return false;}running=false;return true;},
        snapshot(){flush();return Object.freeze({version:2,profile:PROFILE,state:unknown?'UNKNOWN':'OBSERVING',
            coverage:Object.freeze({...coverage}),unresolved:pending.length+native.size,
            coverageState:unknown||recordingGap||pending.length||native.size||keys.some(k=>coverage[k]!=='OBSERVED')?'INCOMPLETE':'OBSERVED',
            rows:Object.freeze([...rows])});}
    });
}
const current=createRecorder();
module.exports=Object.freeze({PROFILE,createRecorder,current});
