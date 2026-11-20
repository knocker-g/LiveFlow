import fs from 'node:fs';
const observer=fs.readFileSync(new URL('./current-observation.js',import.meta.url),'utf8');
export function once(source,before,after) {
    if(source.split(before).length!==2)throw Error('Current DEV source boundary missing/ambiguous: '+before.slice(0,70));
    return source.replace(before,after);
}
export function currentRead(config,read=name=>fs.readFileSync(name,'utf8')) {
    return name=>{
        if(name==='src/current-dev-observation.js')return observer;
        let source=read(name).replaceAll('\r\n','\n');
        if(name==='src/acquisition-owner.js') {
            source=once(source,'    admittedDocuments.add(document);','    admittedDocuments.add(document);\n    let devSource=null;');
            source=once(source,'                const sample = adapter.readFacts();','                const sample = adapter.readFacts();\n                devSource?.native(sample);');
            source=once(source,'    const originOwner = Object.freeze({});',"    const originOwner = Object.freeze({});\n    devSource=require('./current-dev-observation.js').current.owner(originOwner,document,binding);");
            source=once(source,'    function beginParserAudit(ticket, authorityBinding) {','    function beginParserAudit(ticket, authorityBinding) {\n        devSource?.ticket(ticket,authorityBinding);');
            source=once(source,'    function requestSignal(ticket, signal) {','    function requestSignal(ticket, signal) {\n        devSource?.dispatch(ticket);');
            source=once(source,"                permit = 'CONSUMED'; t0 = now; bootstrap = 'PENDING';","                permit = 'CONSUMED'; t0 = now; bootstrap = 'PENDING';\n                devSource?.permit();");
            source=once(source,"                bootstrap = 'ACCEPTED'; phase = 'READY'; context = result.context;","                bootstrap = 'ACCEPTED'; phase = 'READY'; context = result.context;\n                devSource?.admission();");
            source=once(source,'            return control.canUseCapabilityPath(path, snapshot, b).allowed;','            devSource?.capability(snapshot,b);\n            return control.canUseCapabilityPath(path, snapshot, b).allowed;');
            source=once(source,"            if (receipt.state === 'PENDING') receipt.state = complete && outcome === 'ACCEPTED' &&\n                origins.status().state === 'OBSERVING' && origin === origins.acceptedOrigin(ticket)\n                ? 'FINAL_DELIVERED' : 'UNKNOWN';", "            if (receipt.state === 'PENDING') receipt.state = complete && outcome === 'ACCEPTED' &&\n                origins.status().state === 'OBSERVING' && origin === origins.acceptedOrigin(ticket)\n                ? 'FINAL_DELIVERED' : 'UNKNOWN';\n            require('./current-dev-observation.js').current.audit(recognizeAuditProof,event,proof);");
        }
        if(name==='src/youtube-chat.js') {
            // Factory composition only: no injection into monolithic renderer lexical bodies.
            source=once(source,'    const renderer = createRenderer({',"    const renderer = require('./current-dev-observation.js').current.wrapRenderer(createRenderer)({");
            source+=`\nmodule.exports=Object.freeze({...module.exports,createRenderer:require('./current-dev-observation.js').current.wrapRenderer(module.exports.createRenderer)});\n`;
        }
        if(name==='src/runtime-source-registry.js')source=once(source,
            '        return Object.freeze({ runtime: source.runtime, tracked: true, identity });',
            "        require('./current-dev-observation.js').current.runtime(identity,source,scheduler.recognizePrivateRuntimeSource,owner);\n        return Object.freeze({ runtime: source.runtime, tracked: true, identity });");
        if(name==='src/runtime-source-registry.js') {
            source=once(source,"        queued.add(proof); events.push({ kind, proof, record });",
                "        queued.add(proof); events.push({ kind, proof, record });\n        if(record&&['item','evaluation'].includes(kind))require('./current-dev-observation.js').current.scheduler(kind,proof,owner,record.identity,record.source);");
            source=once(source,"        r.phase = 'RELEASED'; retained.delete(identity); released++; return true;",
                "        require('./current-dev-observation.js').current.release(r.identity,r.source,r.owner,r.seal);\n        r.phase = 'RELEASED'; retained.delete(identity); released++; return true;");
        }
        if(name==='src/production-content.js')source=once(source,
            '            if (event.item) originalItems.set(event.item, { source: ownerPort.recognizeOccurrence(event.occurrence), proof: value, identity });',
            "            if (event.item) originalItems.set(event.item, { source: ownerPort.recognizeOccurrence(event.occurrence), proof: value, identity });\n            require('./current-dev-observation.js').current.content(hooks.content,event,value,identity,ownerPort.recognizeOccurrence(event.occurrence));");
        if(name==='src/phase5-tuning.js')source+=`\nconst devFreeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(devFreeze);Object.freeze(value);}return value;};\nmodule.exports=Object.freeze({...module.exports,CURRENT:devFreeze(${JSON.stringify(config)})});\nif(typeof window!=='undefined')window.LiveFlowPhase5Tuning=module.exports;\n`;
        return source;
    };
}
