import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {passiveObservationExpression} from '../tools/hybrid-diagnostic-adapter.mjs';
import {recorderCommandPage} from '../tools/passive-recorder-scenario.mjs';

test('current compiled Recorder uses original private factory seam and no public bridge',async()=>{
 const {currentPackages}=await import('./fixtures/current-dev.mjs');
 for(const p of currentPackages()){
  const source=fs.readFileSync(p.directory+'/dist/content.js','utf8');
  assert.doesNotThrow(()=>new vm.Script(source));
  assert.ok(p.content['src/current-dev-observation.js']);
  assert.equal(p.content['src/page-state-main.js'],undefined);
  assert.doesNotMatch(source,/installRecorderBridge\(|LIVEFLOW_DEV_OWNED_RECORDER|function createOwnedRecorder/);
  assert.match(source,/wrapRenderer\(createRenderer\)/);
 }
});

test('passive serialization includes private shared mapper and actual read helpers',()=>{
    const expected={prefix:'c'.repeat(12),sourceSHA:'a'.repeat(40),commonBuildID:'b'.repeat(64)};
    const expression=passiveObservationExpression({expected,before:{documentKey:'1'},operationId:'op',capability:'a'.repeat(32),durationMs:1});
    assert.doesNotThrow(()=>new vm.Script(expression));
    assert.match(expression,/function mapQualifiedDiagnostics/);assert.match(expression,/function mapPassiveDiagnostics/);
});
test('diagnostic request listener is released when posting fails',async()=>{
    const listeners=new Set(),timers=new Set();
    const c=vm.createContext({window:{addEventListener:(_,fn)=>listeners.add(fn),removeEventListener:(_,fn)=>listeners.delete(fn),postMessage(){throw Error();}},
        location:{origin:'fixture'},performance:{timeOrigin:1},setTimeout:fn=>{timers.add(fn);return fn;},clearTimeout:fn=>timers.delete(fn)});
    const r=await vm.runInContext('('+recorderCommandPage+')({documentKey:"1"})',c);
    assert.equal(r.state,'CLEANUP_UNKNOWN');assert.equal(listeners.size,0);assert.equal(timers.size,0);
});
test('dev-only lifecycle modules contain no Product/network/playback/Seek calls',()=>{
    for(const f of ['tools/density-comparison/owned-recorder.mjs','tools/density-comparison/recorder-bridge.mjs','tools/passive-recorder-scenario.mjs']){
        const s=fs.readFileSync(f,'utf8');assert.doesNotMatch(s,/\b(fetch|XMLHttpRequest|startReadLoop|cleanupOverlay|authorizeReplayAuthority|dispatchReplay|queueReplayReanchor)\s*\(/);
        assert.doesNotMatch(s,/\.currentTime\s*=|\.play\(|\.pause\(|slider\.click/);
    }
});
