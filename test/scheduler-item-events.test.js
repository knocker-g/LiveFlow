const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Module = require('node:module');
const path = require('node:path');
const pending = require('../src/pending-selection');
const machine = require('../src/scheduler-state-machine');
const runtimeCore = require('../src/scheduler-runtime');
const geometry = require('../src/geometry-adapter');
const scopeCore = require('../src/diagnostic-scope-core');
const tuning = require('../src/phase5-tuning');
const { createPrivatePendingScope } = require('../src/private-pending-scope');
const { load } = require('./fixtures/acquisition-harness');

function harness({ observed = true, unknown = false, proof = 'safe', launch = () => true,
    onItem, onEvaluation, config = {}, runtimeModule = runtimeCore, missingReceiver = false } = {}) {
    const timers = new Map(), events = [], generic = [], evaluations = [], originals = new WeakMap();
    let now = 1000, id = 0, generation = 0, privateRuntime, runtime, current;
    const document = {}, route = { tabId: 7, frameId: 0, documentId: '12345678-1234-1234-1234-123456789abc' };
    const port = createPrivatePendingScope({ document, route, targetId: 'target', lifecycle: 0, revision: 0,
        pending, scopeCore, createRuntime(options) {
            if (observed) {
                privateRuntime = runtimeModule.createPrivateSchedulerRuntime(options,
                    (item, outcome) => { evaluations.push({ item, outcome }); onEvaluation?.(item, outcome); },
                    missingReceiver ? undefined : event => { events.push(event); onItem?.(event); });
                runtime = privateRuntime.runtime;
            } else runtime = runtimeModule.createSchedulerRuntime(options);
            return runtime;
        }, runtimeOptions: { clock: () => now, generation: () => generation,
            scheduleOneShot(fn, delay) { timers.set(++id, { fn, delay }); return id; },
            cancelOneShot(key) { timers.delete(key); },
            geometryAdapter: geometry.createSubtitleGeometryAdapter({ authority: geometry.createGeometryAuthority({ epsilon: 1 }),
                readGeometry: () => ({ state: unknown ? 'UNKNOWN' : 'KNOWN_EMPTY', exclusionRegions: [], capabilityAvailable: true }) }),
            candidateProof(item) {
                if (typeof proof === 'function') return proof(item);
                if (proof === 'structural') return { unrepresentableSpecial: true };
                if (proof === 'blocked') return { blockedReason: 'NO_USABLE_LANE' };
                return { candidates: [{ rectangle: { x: 100, y: 0, width: 50, height: 20, velocity: 100 }, lane: 0, laneSpan: 1 }], activeComments: [] };
            }, launch, observe: e => generic.push(e),
            config: { maxPendingAge: 1000, maxPendingCount: 150, pendingPressureCapacity: 150,
                scanDepth: 5, cohortMaximumItems: 5, cohortMaximumSpan: 800,
                pacing: { userBaseInterval: 400, minimumInterval: 100, maximumRescueFraction: .75 },
                density: { attackThresholds: [.5,.7,.9], releaseThresholds: [.2,.3,.4], minimumAttackResidence: 1, releaseDwell: 3 },
                collisionAllowances: tuning.CURRENT.collisionAllowances, ...config } } });
    assert.ok(port); const view = port.connect({ document, targetId: 'target', lifecycle: 0, revision: 0 }, route);
    current = view.open(); assert.ok(current);
    function enqueue(id, scope = current, extra = {}) {
        const before = runtime.queue.snapshot();
        assert.equal(port.presentation.enqueue(scope, { id }, { id, enqueuedAt: now,
            rendererType: 'liveChatTextMessageRenderer', footprint: {}, ...extra }), true);
        const added = runtime.queue.snapshot().filter(item => !before.includes(item));
        if (added.length === 1) originals.set(added[0], { scope, pendingOwner: added[0].pendingOwner });
        return added[0];
    }
    return { runtime, view, port, events, generic, evaluations, originals, timers, enqueue,
        get scope() { return current; }, setNow(value) { now = value; },
        setGeneration(value) { generation = value; },
        tick() { const job = timers.entries().next().value; if (job) { timers.delete(job[0]); return job[1].fn(); } },
        status: () => privateRuntime?.observationStatus(),
        nextScope() { const old = current, operation = view.retire(old); current = view.open(); return { old, current, operation }; } };
}
const removed = h => h.events.filter(e => e.type === 'ITEM_REMOVED');
const summary = h => ({ generic: h.generic, ids: h.runtime.queue.snapshot().map(i => i.id),
    credit: h.runtime.queue.successfulLaunchSequence(), status: h.runtime.status(), delays: [...h.timers.values()].map(t => t.delay) });

test('two genuine M3a scopes: selective actual removals retain original item and owner', () => {
    const h = harness(), a = h.scope, a1 = h.enqueue('a1'), a2 = h.enqueue('a2');
    const { current: b, operation } = h.nextScope(), b1 = h.enqueue('b1');
    assert.equal(h.view.remove(operation).count, 2);
    assert.deepEqual(removed(h).map(e=>e.item), [a1,a2]);
    for (const e of removed(h)) {
        assert.equal(h.originals.get(e.item).scope, a); assert.notEqual(h.originals.get(e.item).scope, b);
        assert.equal(e.item.pendingOwner, h.originals.get(e.item).pendingOwner);
        assert.equal(e.source, 'PENDING_OWNER'); assert.equal(e.operation, 'RUNTIME_OWNER_REMOVAL');
    }
    assert.deepEqual(h.runtime.queue.snapshot(), [b1]);
    assert.equal(h.view.remove(operation).count, 0, 'duplicate operation is not a new positive removal');
    assert.equal(removed(h).length, 2); assert.equal(h.status().state, 'OBSERVING');
});

for (const kind of ['stale','structural','capacity','clear']) test(`actual ${kind} removal has exact source item`, () => {
    const h = harness({ unknown: kind === 'stale', proof: kind === 'structural' ? 'structural' : 'blocked',
        config: kind === 'capacity' ? { maxPendingCount: 1 } : {} });
    const a = h.enqueue('a');
    if (kind === 'stale') { h.setNow(2001); h.tick(); }
    if (kind === 'structural') h.tick();
    if (kind === 'capacity') h.enqueue('b');
    if (kind === 'clear') h.runtime.clear();
    const e = removed(h)[0]; assert.equal(e.item, a);
    assert.equal(e.source, { stale:'PRUNE_STALE',structural:'STRUCTURAL',capacity:'HARD_COUNT',clear:'HARD_COUNT' }[kind]);
    if (kind === 'clear') assert.equal(e.operation, 'RUNTIME_CLEAR');
    if (kind === 'capacity') assert.equal(e.operation, 'RUNTIME_CAPACITY');
    if (kind === 'structural') assert.equal(e.reason, 'UNREPRESENTABLE_SPECIAL');
    assert.equal(h.runtime.queue.successfulLaunchSequence(), 0);
});

test('A30/B1 pre-proof GEOMETRY_UNKNOWN remains retained with exact C1S identities', () => {
    const h = harness({ unknown: true }); for (let i=0;i<30;i++) h.enqueue('a'+i);
    h.nextScope(); h.enqueue('b'); const before = h.runtime.queue.snapshot(); h.tick();
    assert.equal(h.evaluations.length,5); assert.ok(h.evaluations.every(e=>e.outcome==='GEOMETRY_UNKNOWN'));
    assert.deepEqual(h.runtime.queue.snapshot(),before); assert.equal(h.events.length,0);
});

test('actual selection/request/queue removal/launch confirmation share original selection token', () => {
    const h = harness(), item = h.enqueue('one'); h.tick();
    assert.deepEqual(h.events.map(e=>e.type),['SELECTED','LAUNCH_REQUESTED','ITEM_REMOVED','LAUNCH_CONFIRMED']);
    const token = h.events[0].attempt;
    for (const e of h.events) { assert.equal(e.item,item); assert.equal(e.attempt,token); }
    assert.equal(token.item,item); assert.equal(removed(h)[0].source,'CONFIRMED_LAUNCH');
    assert.equal(h.runtime.queue.successfulLaunchSequence(),1); assert.equal(h.status().state,'OBSERVING');
});

test('rejected launch is a retained request, not a terminal drop', () => {
    const h = harness({ launch:()=>false }), item=h.enqueue('kept'); h.tick();
    assert.deepEqual(h.events.map(e=>e.type),['SELECTED','LAUNCH_REQUESTED','LAUNCH_REJECTED']);
    assert.deepEqual(h.runtime.queue.snapshot(),[item]); assert.equal(removed(h).length,0);
    assert.equal(h.runtime.queue.successfulLaunchSequence(),0); assert.equal(h.status().state,'OBSERVING');
});

test('render-then-failed confirmation is incomplete, never confirmed twice', async () => {
    const renderer = load('renderer-lifecycle-seam.test.js',['fixture','settle']);
    const r = renderer.fixture(); let h;
    h = harness({ launch() {
        const binding = r.lease(h.scope, h.runtime.queue.snapshot()[0].pendingOwner);
        assert.equal(r.render({ binding }).status,'rendered');
        h.runtime.queue.enforceHardCount(0); // actual mutation makes the original confirmation fail
        return true;
    } });
    const item=h.enqueue('one'); h.tick();
    assert.equal(r.state.replayDiagnosticDisplayed,1); assert.equal(r.events.filter(e=>e[0]==='commit').length,1);
    assert.equal(h.events.at(-1).type,'LAUNCH_CONFIRMATION_REJECTED');
    assert.equal(h.events.some(e=>e.type==='LAUNCH_CONFIRMED'),false);
    assert.equal(removed(h)[0].item,item); assert.equal(removed(h)[0].source,'HARD_COUNT');
    assert.equal(h.runtime.queue.successfulLaunchSequence(),0); assert.ok(h.status().faults.includes('LAUNCH_INCOMPLETE'));
    r.renderer.cleanupOverlay(); assert.equal(r.events.some(e=>e[0]==='terminal'),false);
    await renderer.settle(); assert.equal(r.events.filter(e=>e[0]==='terminal').length,1);
    assert.equal(h.events.some(e=>/SETTLEMENT|NATIVE_TERMINAL/.test(e.type)),false);
});

test('original launch exception and actual removal prefix survive receiver failure', () => {
    const marker={}; let h;
    h=harness({ launch() { h.runtime.queue.enforceHardCount(0); throw marker; }, onItem(){throw Error('receiver');} });
    const item=h.enqueue('one'); assert.throws(()=>h.tick(),e=>e===marker);
    assert.equal(removed(h)[0].item,item); assert.equal(h.events.at(-1).type,'LAUNCH_THROWN');
    assert.deepEqual(h.runtime.queue.snapshot(),[]); assert.equal(h.runtime.queue.successfulLaunchSequence(),0);
    assert.ok(h.status().faults.includes('ITEM_OBSERVER_THROWN')); assert.ok(h.status().faults.includes('SOURCE_THROWN'));
});

test('zero not-found removal, duplicate confirmation and late timer do not invent positive events', () => {
    const h=harness(), item=h.enqueue('one'); const timer=[...h.timers.values()][0];
    h.tick(); const token=h.events[0].attempt, count=h.events.length;
    assert.equal(h.runtime.queue.confirmSuccessfulLaunch(token),false); timer.fn();
    assert.equal(h.runtime.removePendingOwner(item.pendingOwner).count,0); assert.equal(h.events.length,count);
});

test('same item reference reused after terminal removal latches duplicate identity fault', () => {
    const h=harness(), item=h.enqueue('one'); h.runtime.clear();
    h.runtime.queue.enqueue(item); h.runtime.clear();
    assert.equal(removed(h).length,1); assert.ok(h.status().faults.includes('DUPLICATE_ITEM_REMOVAL'));
    assert.deepEqual(h.runtime.queue.snapshot(),[]);
});

test('item observer return values and throws preserve public events, queue, credit and timer order', () => {
    for(const kind of ['return','throw']) {
        const a=harness({observed:false}),b=harness({onItem(){if(kind==='throw')throw Error('observer');return false;}});
        for(const h of [a,b]) { h.enqueue('a'); h.enqueue('b'); h.tick(); h.runtime.clear(); }
        assert.deepEqual(summary(b),summary(a));
        if(kind==='throw')assert.ok(b.status().faults.includes('ITEM_OBSERVER_THROWN'));
    }
});

test('observer reentry is blocked through runtime, raw queue and scheduled callback', () => {
    let h, timer;let rejected=0;
    h=harness({onItem(e){
        for(const fn of [()=>h.runtime.clear(),()=>h.runtime.queue.enqueue(e.item),
            ()=>h.runtime.queue.enforceHardCount(0),()=>h.runtime.removePendingOwner(e.item.pendingOwner),()=>timer()]) {
            assert.throws(fn,/PRIVATE_OBSERVER_REENTRANCY/); rejected++;
        }
        assert.ok(Array.isArray(h.runtime.queue.snapshot()));
    }});
    h.enqueue('one');timer=[...h.timers.values()][0].fn;h.tick();assert.equal(rejected,20);assert.equal(h.runtime.queue.successfulLaunchSequence(),1);
    assert.ok(h.status().faults.includes('OBSERVER_REENTRANT'));
});

for(const opts of [{unknown:true},{proof:'structural'},{proof:'blocked'},{launch:()=>false},{}])
test('legacy/private exact public behavior '+JSON.stringify(opts),()=>{
    const a=harness({observed:false,...opts}),b=harness(opts);
    for(const h of [a,b]){for(let i=0;i<31;i++)h.enqueue('n'+i,h.scope,{rendererType:i===1?'liveChatPaidMessageRenderer':'liveChatTextMessageRenderer'});h.tick();}
    assert.deepEqual(summary(b),summary(a));assert.ok(b.evaluations.length<=10);
    assert.equal(new Set(b.evaluations.map(e=>e.item)).size,b.evaluations.length);
});

test('CommonJS-only private constructors are not public option callbacks or browser globals',()=>{
    const context={window:{},URL};vm.createContext(context);
    for(const name of ['scheduler-foundations','pending-selection','scheduler-state-machine'])
        vm.runInContext(fs.readFileSync(require.resolve('../src/'+name),'utf8'),context);
    assert.equal(context.window.LiveFlowPendingSelection.createPrivatePendingQueue,undefined);
    assert.equal(context.window.LiveFlowSchedulerStateMachine.createPrivateScheduler,undefined);
    const q=context.window.LiveFlowPendingSelection.createPendingQueue({deliverItem(){throw Error('public injection');}});
    assert.equal(context.window.LiveFlowPendingSelection.createPendingQueue.length,0);
    q.enforceHardCount(0);assert.deepEqual(Object.keys(context.window.LiveFlowPendingSelection),Object.keys(pending).filter(k=>k!=='createPrivatePendingQueue'));
});

test('physical saturation exposes the actual NORMAL relief item without changing SPECIAL retention',()=>{
    const h=harness({config:{density:{attackThresholds:[0,0,0],releaseThresholds:[.2,.3,.4],minimumAttackResidence:1,releaseDwell:3}},
        proof:()=>({candidates:[{rectangle:{x:100,y:0,width:50,height:20,velocity:200},lane:0,laneSpan:1}],
            activeComments:[{x:80,y:0,width:50,height:20,velocity:100}]})});
    const special=h.enqueue('special',h.scope,{rendererType:'liveChatPaidMessageRenderer'}),normal=h.enqueue('old'),newer=h.enqueue('new');
    h.tick();h.tick();h.tick();
    const e=removed(h).find(e=>e.source==='SATURATION');assert.equal(e.item,normal);assert.equal(e.operation,'RUNTIME_SATURATION');
    assert.deepEqual(h.runtime.queue.snapshot(),[special,newer]);
});

test('prune exception preserves the original getter read order and actual removed prefix',()=>{
    const marker={};
    function run(observed){
        const h=harness({observed}),reads=[],first=h.enqueue('first');
        const bad={semanticClass:'NORMAL',get enqueuedAt(){reads.push('age');if(reads.length>1)throw marker;return 1000;}};
        assert.equal(h.runtime.queue.enqueue(bad),true);
        assert.throws(()=>h.runtime.queue.pruneStale(2001,1000),e=>e===marker);
        assert.deepEqual(h.runtime.queue.snapshot(),[bad]);
        if(observed){assert.deepEqual(removed(h).map(e=>e.item),[first]);assert.ok(h.status().faults.includes('SOURCE_THROWN'));}
        return reads;
    }
    assert.deepEqual(run(true),run(false));
});

test('structural verdict before predicate exception is not an actual removal',()=>{
    const marker={};let calls=0;
    const h=harness({proof(){if(++calls===1)return {unrepresentableSpecial:true};throw marker;}});
    h.enqueue('a');h.enqueue('b');const before=h.runtime.queue.snapshot();
    assert.throws(()=>h.tick(),e=>e===marker);assert.deepEqual(h.runtime.queue.snapshot(),before);
    assert.equal(removed(h).length,0);assert.ok(h.status().faults.includes('SOURCE_THROWN'));
});

test('missing item receiver and safe-integer overflow never suppress actual rendering or queue changes',()=>{
    const filename=require.resolve('../src/scheduler-runtime');
    const source=fs.readFileSync(filename,'utf8');
    // Force only the diagnostic counter's starting boundary in an isolated
    // module fixture; execute all actual Product methods unchanged.
    const isolated=new Module(filename,module);isolated.filename=filename;
    isolated.paths=Module._nodeModulePaths(path.dirname(filename));
    assert.equal(source.split('let itemAttempts = 0,').length,2);
    isolated._compile(source.replace('let itemAttempts = 0,','let itemAttempts = Number.MAX_SAFE_INTEGER,'),filename);
    const h=harness({runtimeModule:isolated.exports}),item=h.enqueue('one');h.tick();
    assert.equal(h.events.length,0);assert.equal(h.runtime.queue.successfulLaunchSequence(),1);
    assert.deepEqual(h.runtime.queue.snapshot(),[]);assert.ok(h.status().faults.includes('COUNTER_OVERFLOW'));
    assert.equal(item.id,'one');
    const missing=harness({missingReceiver:true});missing.enqueue('one');missing.tick();
    assert.equal(missing.events.length,0);assert.equal(missing.runtime.queue.successfulLaunchSequence(),1);
    assert.ok(missing.status().faults.includes('INVALID_ITEM_OBSERVER'));
});

test('confirmation exception after actual partial splice retains original exception and UNKNOWN evidence',()=>{
    const marker={};
    function run(observed){
        const h=harness({observed}),item=h.enqueue('one');
        const original=Array.prototype.splice;
        Array.prototype.splice=function(...args){
            const targeted=this.length===1&&this[0]===item&&args[0]===0&&args[1]===1;
            const result=Reflect.apply(original,this,args);if(targeted)throw marker;return result;
        };
        try {assert.throws(()=>h.tick(),e=>e===marker);}finally{Array.prototype.splice=original;}
        if(observed){assert.equal(h.events.at(-1).type,'LAUNCH_CONFIRMATION_THROWN');
            assert.equal(removed(h).length,0,'no proven successful removal result');
            assert.ok(h.status().faults.includes('SOURCE_THROWN'));}
        assert.equal(h.runtime.queue.successfulLaunchSequence(),0);
        return summary(h);
    }
    assert.deepEqual(run(true),run(false));
});

test('actual generation invalidation retains selected item without launch request or credit',()=>{
    let h;
    h=harness({proof(){h.setGeneration(1);return {candidates:[{rectangle:{x:100,y:0,width:50,height:20,velocity:100},lane:0,laneSpan:1}],activeComments:[]};}});
    const item=h.enqueue('one');h.tick();
    assert.deepEqual(h.events.map(e=>e.type),['SELECTED','SELECTION_INVALIDATED']);
    assert.equal(h.events[1].reason,'GENERATION');assert.equal(h.events[1].item,item);
    assert.deepEqual(h.runtime.queue.snapshot(),[item]);assert.equal(h.runtime.queue.successfulLaunchSequence(),0);
});

test('public Runtime options cannot install the private event seam',()=>{
    let calls=0;
    const module={createSchedulerRuntime(options){return runtimeCore.createSchedulerRuntime({...options,
        onItemEvent(){calls++;},items:{deliverItem(){calls++;}}},()=>calls++);}};
    const h=harness({observed:false,runtimeModule:module});h.enqueue('one');h.tick();
    assert.equal(h.runtime.queue.successfulLaunchSequence(),1);assert.equal(calls,0);
});

test('old genuine Scope launch and late native settlement never transfer to new Scope',async()=>{
    const {fixture,settle}=load('renderer-lifecycle-seam.test.js',['fixture','settle']);
    const r=fixture();let h;
    h=harness({launch(){
        const event=h.events.at(-1);assert.equal(event.type,'LAUNCH_REQUESTED');
        const original=h.originals.get(event.item);
        assert.equal(r.render({binding:r.lease(original.scope,original.pendingOwner)}).status,'rendered');return true;
    }});
    const a=h.scope,item=h.enqueue('a');const {current:b}=h.nextScope();h.enqueue('b');h.tick();
    const confirmed=h.events.find(e=>e.type==='LAUNCH_CONFIRMED');
    assert.equal(confirmed.item,item);assert.equal(h.originals.get(confirmed.item).scope,a);
    assert.notEqual(a,b);assert.equal(r.events[0][1].scope,a);
    h.runtime.clear();assert.equal(r.state.activeDanmaku.size,1,'pending clear preserves actual active animation');
    const originalRendererIdentity=r.events[0][1];
    const count=h.events.length;r.animations[0].resolve();await settle();
    const terminal=r.events.find(e=>e[0]==='terminal');assert.equal(terminal[1].scope,a);
    assert.equal(terminal[1],originalRendererIdentity);
    assert.equal(terminal[1].attempt,originalRendererIdentity.attempt);
    assert.equal(terminal[1].token,originalRendererIdentity.token);
    assert.equal(terminal[1].pendingOwner,h.originals.get(item).pendingOwner);
    assert.equal(h.events.length,count,'native settlement is not a Scheduler removal notification');
    assert.equal(h.view.status().scopes.some(s=>s.state==='CLOSED'),false);
});
