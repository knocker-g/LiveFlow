// Explicit source/VM tests only. No builder, bundle assembly or output writes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { createMainDebuggerReader } from '../tools/dev-main-debugger-source.mjs';
const require = createRequire(import.meta.url);
const root = new URL('../', import.meta.url);
const read = n => fs.readFileSync(new URL(n, root), 'utf8');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const original = read('src/bootstrap-extractor.js');
const anchor = "const stop = code => { throw code; };";
const replacement = "const stop = code => { if (code === 'INVALID_SOURCE') { debugger; } throw code; };";
const selection = createMainDebuggerReader(read);
function loadExtractor(source) {
    const module = { exports: {} };
    vm.runInNewContext(source, { module });
    return module.exports;
}
function graph(entry, reader) {
    const nodes = new Map();
    function visit(n) {
        if (nodes.has(n)) return;
        const source = reader(n); nodes.set(n, source);
        new vm.Script(source, { filename: n });
        for (const m of source.matchAll(/\brequire\s*\(\s*['"]([^'"\n]+)['"]\s*\)/g))
            visit(path.posix.join(path.posix.dirname(n), m[1]));
    }
    visit(entry); return nodes;
}
test('raw fingerprint, one anchor, exact single transformation and provenance', () => {
    assert.equal(sha(original), '665f5ef5c7afd15a2fe309439c89c2a9544f6c1643d76b47b481e5524d39f9fa');
    assert.equal(original.split(anchor).length, 2);
    assert.equal(selection.read('src/bootstrap-extractor.js'), original.replace(anchor, replacement));
    assert.equal(selection.read('src/bootstrap-extractor.js').replace(replacement, anchor), original);
    assert.equal(selection.provenance.transformedExtractorSHA256, 'd91c445e5b431fdd0b001a7b68f9e66b3b634defff52eb7f89832ff655b94016');
    assert.equal(selection.provenance.observerAffected, true);
});
test('unknown hash, missing/duplicate anchor and nonstring input reject without fallback', () => {
    for (const source of [original+' ', original.replace(anchor,''), original+anchor, null, Buffer.from(original)]) {
        let reads = 0;
        assert.throws(() => createMainDebuggerReader(() => { reads++; return source; }), /Unqualified DEV MAIN/);
        assert.equal(reads, 1);
    }
});
test('qualified extractor snapshot reused; all other sources delegated byte-exactly', () => {
    const calls=[];
    const s=createMainDebuggerReader(n=>{calls.push(n);return read(n);});
    for(let i=0;i<2;i++)assert.equal(s.read('src/bootstrap-extractor.js'),selection.read('src/bootstrap-extractor.js'));
    assert.deepEqual(calls,['src/bootstrap-extractor.js']);
    assert.equal(s.read('src/bootstrap-coordinator.js'),read('src/bootstrap-coordinator.js'));
    assert.deepEqual(calls,['src/bootstrap-extractor.js','src/bootstrap-coordinator.js']);
});
test('public Worker/Content unchanged; only extractor differs in DEV Worker graph', () => {
    const publicWorker=graph('src/worker-entry.js',read), content=graph('src/production-entry.js',read);
    const dev=graph('src/dev-worker-entry.js',selection.read), baseline=graph('src/dev-worker-entry.js',read);
    assert.equal(dev.size,baseline.size);
    assert.deepEqual([...dev.keys()],[...baseline.keys()]);
    assert.deepEqual([...dev.keys()].filter(n=>dev.get(n)!==baseline.get(n)),['src/bootstrap-extractor.js']);
    assert.equal(publicWorker.get('src/bootstrap-extractor.js'),original);
    for(const source of [...publicWorker.values(),...content.values()])assert.equal(/\bdebugger\s*;/.test(source),false);
    for(const n of content.keys())assert.equal(selection.read(n),read(n));
    assert.equal(content.has('src/bootstrap-extractor.js'),false);
    assert.equal(read('tools/build-production.mjs').includes('dev-main-debugger'),false);
    assert.equal(read('tools/build-startup-diagnostic.mjs').includes('dev-main-debugger'),false);
});
test('actual DEV builder qualifies reader/graph before first output writer', () => {
    // Run actual function with injected read-only dependencies; never import/call a writer.
    let source=read('tools/build-worker-diagnostic.mjs');
    const start=source.indexOf('export function buildWorkerDiagnostic(output)');
    const end=source.indexOf('\nif (process.argv[1]');
    assert.ok(start>=0&&end>start);
    source=source.slice(start,end).replace('export function','function');
    const events=[], stop={};
    const make=reader=>vm.runInNewContext(`(${source})`,{
        createMainDebuggerReader:reader,
        bundle(entry,reader){events.push('graph');graph(entry,reader);return {sources:{}};},
        buildDiagnostic(){events.push('writer-boundary');throw stop;}
    });
    assert.throws(()=>make(()=>createMainDebuggerReader(()=>original+' '))('NEVER_WRITTEN'),/Unqualified/);
    assert.deepEqual(events,[]);
    assert.throws(()=>make(()=>{events.push('qualify');return selection;})('NEVER_WRITTEN'),e=>e===stop);
    assert.deepEqual(events,['qualify','graph','writer-boundary']);
});
test('actual selected function exactly matches qualified G14-P sixteen-fixture candidate', () => {
    const selected=loadExtractor(selection.read('src/bootstrap-extractor.js'));
    const expected=require('../src/bootstrap-extractor.js').toString().replace(anchor,replacement);
    assert.equal(selected.toString(),expected);
    assert.equal(selected.toString().slice(selected.toString().indexOf('    } catch (code)')),
        require('../src/bootstrap-extractor.js').toString().slice(require('../src/bootstrap-extractor.js').toString().indexOf('    } catch (code)')));
});
test('actual Courier injects selected function once, original target/permit/response/envelope',async()=>{
    const selected=loadExtractor(selection.read('src/bootstrap-extractor.js'));
    const courierModule={exports:{}};
    vm.runInNewContext(read('src/bootstrap-coordinator.js'),{module:courierModule,
        require:n=>n==='./bootstrap-extractor.js'?selected:require('../src/bootstrap-contract.js')});
    const documentId='01234567-89ab-cdef-0123-456789abcdef';
    let permit=0,execute=0,posts=0,delivered;
    const channel={sender:{id:'a'.repeat(32),tab:{id:7},frameId:0,documentId},
        onDisconnect:{addListener(){},removeListener(){}},postMessage(v){posts++;delivered=v;}};
    const c=courierModule.exports.createBootstrapCourier({extensionId:'a'.repeat(32),channel,operationId:'1'.repeat(32),
        consumePermit(){permit++;return true;},scripting:{executeScript(options){execute++;
            assert.equal(options.func,selected);assert.equal(options.world,'MAIN');
            assert.equal(options.target.tabId,7);assert.equal(options.target.documentIds.length,1);
            assert.equal(options.target.documentIds[0],documentId);assert.equal('args' in options,false);
            const result=vm.runInNewContext(`(${options.func.toString()})()`,{document:{querySelector:()=>null}});
            return Promise.resolve([{frameId:0,documentId,result}]);}}});
    assert.equal((await c.dispatch()).status,'DELIVERED');assert.equal((await c.dispatch()).status,'IGNORED');
    assert.equal(permit,1);assert.equal(execute,1);assert.equal(posts,1);
    assert.equal(require('../src/bootstrap-contract.js').validateEnvelope(delivered).valid,true);
    assert.equal(delivered.result.stage,'MAIN');assert.equal(delivered.result.code,'INVALID_SOURCE');
    assert.deepEqual(Object.keys(delivered.result),['status','stage','code']);
});
