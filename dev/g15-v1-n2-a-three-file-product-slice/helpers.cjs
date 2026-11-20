'use strict';
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const {load}=require('../../test/fixtures/acquisition-harness');
const {createRenderer}=require('../../src/youtube-chat');
const rendererFixture=load('renderer-lifecycle-seam.test.js',['fixture','settle']);
const manifest=JSON.parse(fs.readFileSync('manifest.json','utf8'));
const flush=()=>new Promise(resolve=>setImmediate(resolve));

// Same unmodified source compilation + dependency interception convention as Step1.
// It replaces only the private audit RECEIVER dependency, not Product function text.
function integration(options={}, auditHook=null) {
  let owner,port;
  const sourceFile=path.resolve('src/production-content.js'),source=new Module(sourceFile,module);
  source.filename=sourceFile;source.paths=Module._nodeModulePaths(path.dirname(sourceFile));
  const ordinary=source.require.bind(source),actual=require('../../src/acquisition-owner');
  source.require=id=>id==='./acquisition-owner.js'?{createLiveAcquisitionOwner(config){
    const connect=config.provenance.connect,receive=config.provenance.onParserAudit;
    const provenance={...config.provenance,connect(p){port=p;return connect(p);},
      onParserAudit(...args){auditHook?.({get owner(){return owner;},get port(){return port;}});return receive(...args);}};
    owner=actual.createLiveAcquisitionOwner({...config,provenance});return owner;
  }}:ordinary(id);
  source._compile(fs.readFileSync(sourceFile,'utf8'),sourceFile);
  const fixtureFile=path.resolve('test/fixtures/production-integration.js'),fixture=new Module(fixtureFile,module);
  fixture.filename=fixtureFile;fixture.paths=Module._nodeModulePaths(path.dirname(fixtureFile));
  const usual=fixture.require.bind(fixture);
  fixture.require=id=>id==='../../src/production-content'?source.exports:usual(id);
  fixture._compile(fs.readFileSync(fixtureFile,'utf8'),fixtureFile);
  const h=fixture.exports.fixture(manifest,{mode:'live',...options});
  // Complete the preexisting fake Port's missing native method. This records a
  // local request only; peer delivery remains unobserved in this N1 oracle.
  h.clientPort.disconnect = () => {};
  return {h,get owner(){return owner;},get port(){return port;}};
}
function capsule(sharedDocument,animationMode='never') {
  const epoch=Object.freeze({}),lease=Object.freeze({});let current=true,association;
  const f=rendererFixture.fixture({observed:false,animationMode,rendererFactory(d){
    const document=sharedDocument||d.document;
    association=Object.freeze({document,scope:Object.freeze({}),pendingOwner:Object.freeze({})});
    return createRenderer({...d,document,epochIdentity:epoch,
      resolveProductLease:v=>v===lease?association:null,
      isProductCurrent:v=>current&&v===lease,
      ownsRendererLease:(e,v,a)=>e===epoch&&v===lease&&a===association,
      withPresentationCleanup(v,cleanup){if(v!==lease)return {status:'NOT_APPLIED_UNKNOWN'};cleanup();return {status:'APPLIED'};}});
  }});
  return {...f,epoch,lease,get document(){return association.document;},
    revoke(){current=false;},prepare(){return f.renderer.prepareDanmaku(f.message,f.state.rendererGeneration,f.video,f.proof(),f.state.runtimeSettings,null,lease);},
    cleanup(){return f.renderer.cleanupPresentation(lease);}};
}
module.exports={load,integration,capsule,flush,settle:rendererFixture.settle};
