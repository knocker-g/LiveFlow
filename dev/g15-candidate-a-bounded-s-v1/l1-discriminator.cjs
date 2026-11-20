'use strict';
// Actual Original pipeline discriminator. No successor issuer or modeled full-exit receipt.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),Module=require('node:module'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const relative=p=>path.relative(root,p).replaceAll('\\','/');
function inventory(dir=root,out=[]){for(const e of fs.readdirSync(dir,{withFileTypes:true})){
 const p=path.join(dir,e.name),rel=relative(p);if(rel==='.git'||rel==='dev/g15-candidate-a-bounded-s-v1')continue;
 const s=fs.lstatSync(p);if(s.isSymbolicLink())out.push({path:rel,type:'LINK',target:fs.readlinkSync(p)});
 else if(s.isDirectory())inventory(p,out);else if(s.isFile())out.push({path:rel,type:'FILE',sha256:sha(fs.readFileSync(p))});
}return out;}
const headRef=fs.readFileSync(path.join(root,'.git/HEAD'),'utf8').trim();
const head=fs.readFileSync(path.join(root,'.git',headRef.slice(5)),'utf8').trim();
const index=sha(fs.readFileSync(path.join(root,'.git/index')));
assert.equal(head,'be5567c05e88b84a61800bc32cd2d16acf226765');assert.equal(index,'d678670c146640603e48d2c2a26770e6ae2f28c5df1c9ed1770850854fba4fc5');
const before=inventory();
const witnesses=[],observations=[];let owner;
function check(id,condition){witnesses.push({id,passed:!!condition});assert.ok(condition,id);}
function compile(filename,text,override){const m=new Module(filename,module);m.filename=filename;m.paths=Module._nodeModulePaths(path.dirname(filename));const ordinary=m.require.bind(m);m.require=id=>override?.(id,ordinary)??ordinary(id);m._compile(text,filename);return m.exports;}
async function main(){
 const contentFile=path.join(root,'src/production-content.js'),actual=require('../../src/acquisition-owner');
 const content=compile(contentFile,fs.readFileSync(contentFile,'utf8'),(id,ordinary)=>id==='./acquisition-owner.js'?{createLiveAcquisitionOwner(config){owner=actual.createLiveAcquisitionOwner(config);return owner;}}:ordinary(id));
 const fixtureFile=path.join(root,'test/fixtures/production-integration.js');
 const fixture=compile(fixtureFile,fs.readFileSync(fixtureFile,'utf8').replace('const clientPort = {','const clientPort = { disconnect:()=>workerPort.disconnect(),'),(id,ordinary)=>id==='../../src/production-content'?content:ordinary(id)).fixture;
 const h=fixture(JSON.parse(fs.readFileSync(path.join(root,'manifest.json'))),{mode:'live'});h.f.options.mode='live';await h.start();
 check('L01_original_read',h.requests.length===1&&h.connections===1&&h.injections.length===1);
 let resolveBody;const body=new Promise(r=>resolveBody=r);h.requests[0].resolve({status:200,json:()=>body});await h.flush();
 check('L02_body_outstanding',owner.localReadExit.status().counts.BODY_PARSE===1);
 h.bridge.retire();await h.flush();
 check('L03_terminal_irreversible',owner.status().phase==='TERMINAL');
 check('L04_abort_not_exit',owner.localReadExit.takeReceipt()===null);
 observations.push({point:'body_pending_after_retire',read:owner.localReadExit.status(),bridge:h.bridge.inspect()});
 resolveBody(h.livePayload('late-A'));await h.flush();
 check('L05_no_late_accept',owner.status().accepted===0);
 check('L06_local_quiescent',owner.localReadExit.status().state==='QUIESCENT');
 const receipt=owner.localReadExit.takeReceipt();check('L07_local_receipt',!!receipt);
 check('L08_narrow_receipt',owner.localReadExit.status().kind==='LOCAL_READ_EXIT_ONLY');
 observations.push({point:'after_body_and_source_finalizers',read:owner.localReadExit.status(),bridge:h.bridge.inspect(),rendererAnimations:h.r.animations.length});
 check('L09_no_second_effect',h.requests.length===1&&h.connections===1&&h.injections.length===1);
 // A diagnostic CLOSED result is not an acquisition/full-product capability.
 const lifetimeSource=fs.readFileSync(path.join(root,'src/private-lifetime.js'),'utf8');
 check('L10_diagnostic_not_authority',lifetimeSource.includes('Dormant diagnostic lifetime only. Never authorizes or cancels Product work.'));
 if(process.argv.includes('--red-local-as-full'))check('RED_local_receipt_is_full',owner.localReadExit.status().kind==='FULL_LOCAL_L1_EXIT');
}
main().catch(e=>{observations.push({error:e.stack});process.exitCode=1;}).finally(()=>{
 const after=inventory(),preserved=JSON.stringify(before)===JSON.stringify(after)&&sha(fs.readFileSync(path.join(root,'.git/index')))===index&&fs.readFileSync(path.join(root,'.git',headRef.slice(5)),'utf8').trim()===head;
 if(!preserved)process.exitCode=1;
 console.log(JSON.stringify({head,index,mode:process.argv.includes('--red-local-as-full')?'deliberate-red':'green',witnesses,observations,preservation:{records:before.length,unchanged:preserved},limits:['Native/browser identity and transport are existing fixture doubles','actual Owner/Content/Worker/renderer modules; no B authority created','local READ completion is not full L1 certification']}));
});
