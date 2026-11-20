const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),crypto=require('node:crypto');
const {load}=require('./fixtures/acquisition-harness');
const {createRenderer}=require('../src/youtube-chat');
const reference=require('./fixtures/final-visual-candidates');
let packages,helper,generator;
test.before(async()=>{helper=await import('./fixtures/current-dev.mjs');generator=await import('../tools/build-density-comparison.mjs');packages=helper.currentPackages();});
test('current B/D packages isolate identities/storage and retain exact compiled resource hashes',()=>{
 assert.notEqual(packages[0].extensionID,packages[1].extensionID);
 assert.equal(packages[0].commonBuildID,packages[1].commonBuildID);
 for(const p of packages){assert.equal(generator.verify(p.directory).packageDigest,p.packageDigest);
  const m=JSON.parse(fs.readFileSync(path.join(p.directory,'manifest.json')));
  assert.deepEqual(m.permissions,['storage','scripting']);assert.equal(m.content_scripts.length,1);
  assert.equal(m.content_scripts[0].world,'ISOLATED');assert.deepEqual(m.content_scripts[0].js,['dist/content.js']);
  assert.equal(p.content['src/page-state-main.js'],undefined);assert.ok(p.content['src/current-dev-observation.js']);
  assert.equal(Object.hasOwn(m,'web_accessible_resources'),false);
  const worker=fs.readFileSync(path.join(p.directory,'dist/worker.js'),'utf8');assert.ok(!worker.includes('ISOLATED_SOURCE_OBSERVATION_V2'));
 }
});
test('actual compiled B/D configuration is independent, exact and never executes C',()=>{
 for(const p of packages){const tuning=helper.currentModule(p,'src/phase5-tuning.js');
  const expected=p.candidate==='B'?reference.candidates[2].config:reference.candidateC.config;
  assert.deepEqual(JSON.parse(JSON.stringify(tuning.CURRENT)),expected);
  assert.deepEqual(p.config,expected);assert.notEqual(p.candidate,'C');
  assert.equal(Object.isFrozen(tuning.CURRENT),true);assert.equal(Object.isFrozen(tuning.CURRENT.laneBandFractions),true);
  const select=helper.currentModule(p,'src/opportunity-aware-density.js').select;
  const lanes=[1,1.5,2].map(n=>({lane:n,interleaved:n%1!==0,rectangle:{x:1000,y:n*32,width:300,height:32,velocity:175,exitX:0,surfaceRight:1000,semanticClass:'NORMAL',snapshotAt:10,occlusionHistoryKnown:true}}));
  const state={candidates:lanes,active:[{...lanes[2].rectangle,x:580,velocity:150}],density:'MAX_READABLE',config:tuning.CURRENT};
  const before=JSON.stringify(state),actual=select(state);
  const oracle=require('./fixtures/opportunity-aware-density').select(state);
  assert.deepEqual(JSON.parse(JSON.stringify(actual.candidates)),oracle.candidates);
  assert.equal(actual.candidates[0],p.candidate==='D'?lanes[1]:lanes[0]);
  assert.equal(JSON.stringify(state),before);
 }
 const b=helper.currentModule(packages[0],'src/phase5-tuning.js').CURRENT;
 assert.equal(b.normalOverlapPolicy,undefined);
 assert.ok(helper.currentModule(packages[1],'src/phase5-tuning.js').CURRENT.normalOverlapPolicy);
});
test('actual compiled Renderer factory uses candidate and final commit proof; geometry mutation rejects',()=>{
 const {fixture}=load('renderer-lifecycle-seam.test.js',['fixture']);
 for(const p of packages){const dev=helper.currentModule(p,'src/youtube-chat.js'),config=helper.currentModule(p,'src/phase5-tuning.js').CURRENT;
  const f=fixture({rendererFactory:dependencies=>dev.createRenderer({...dependencies,phase5Tuning:config})});
  const before=f.state.activeDanmaku.size,proof=f.proof();assert.ok(proof);
  const rejected={...proof,geometryRevision:999};assert.equal(f.render({launchProof:rejected}).status,'drop');
  assert.equal(f.state.activeDanmaku.size,before);assert.equal(f.animations.length,0);
  assert.equal(f.render({launchProof:proof}).status,'rendered');
  assert.equal(f.state.activeDanmaku.size,before+1);assert.equal(f.animations.length,1);
  assert.equal(f.events.filter(e=>e[0]==='commit').length,1);
  assert.ok(Object.isFrozen([...f.state.activeDanmaku.values()][0].trajectory));
 }
});
test('passive recorder bounded, redacted event data and honest missing ledger; no state mutation', () => {
    const text = fs.readFileSync(path.join(root, 'tools/density-comparison/recorder.js'), 'utf8');
    let at = 0, callback, cleared = 0;
    const frame = { at, surface: { left: 0, top: 0, right: 960, bottom: 320 }, boxes: [
        { x: 10, y: 0, width: 300, height: 32, semanticClass: 'NORMAL', observationID: 1 },
        { x: 100, y: 16, width: 300, height: 32, semanticClass: 'NORMAL', observationID: 2 }] };
    const factory = vm.runInNewContext(text + '; createComparisonRecorder');
    const recorder = factory({ candidate: 'D' }, () => ({ ...frame, at }), { now: () => at, setInterval: f => { callback = f; return 0; }, clearInterval: () => { cleared++; } });
    const before = JSON.stringify(frame);
    recorder.start(); recorder.event({ type: 'CAPACITY_DROPPED', count: 2, secret: 'excluded' });
    recorder.launch({ at: 0 });
    at = 100; callback(); at = 20000; callback();
    const result = recorder.result();
    assert.equal(result.summary.capacityDrop, 2); assert.equal(result.summary.launch, 1);
    assert.equal(result.summary.maxVerticalPx, 16); assert.equal(result.summary.sampledPairDurations['1/2'].sampledSpanMs, 100);
    assert.equal(result.summary.lostUnaccounted, null); assert.match(result.limitations.lostUnaccounted, /NOT_RUN/);
    assert.equal(JSON.stringify(frame), before); assert.ok(!JSON.stringify(result).includes('excluded'));
    assert.ok(cleared); assert.equal(result.finished, true);
    assert.ok(!/postMessage|fetch\(|chrome\.|storage|enqueue/.test(text));
});
