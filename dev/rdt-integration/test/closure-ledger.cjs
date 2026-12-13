'use strict';

const assert = require('node:assert/strict');
const vm = require('node:vm');
const {compose, moduleLocation} = require('./compose.cjs');
const {fixtureIDB} = require('../../g15-candidate-a-b-moving-integration-v1/d-secure-v1/accounting-idb-fixture.cjs');

if (process.argv.length !== 3) throw Error('Usage: node closure-ledger.cjs <fixed-D21-directory>');
const {bundles} = compose(process.argv[2]);
const {start, end} = moduleLocation(bundles.worker, 'persistent-store');
const loaded = {exports: {}};
vm.runInThisContext('(function(module,exports,require){' + bundles.worker.slice(start, end) + '\n})')
    (loaded, loaded.exports, require);

const {createPersistentStore} = loaded.exports;
const id = n => n.toString(16).padStart(32, '0');
const route = {tabId: 1, frameId: 0, documentId: 'd'.repeat(32)};
const current = () => true;
const worker = 'synthetic-worker';
const verifier = 'A'.repeat(122) + '==';
const first = id(1);
const data = (n, options = {}) => ({route, operationId:id(n),sourceId:id(n),targetId:'synthetic-video',current,...options});

function setup() {
    const db = fixtureIDB();
    const open = db.open;
    db.open = function (...args) {
        assert.equal(args[1], 5);
        const request = open.apply(this, args);
        let success, upgrade;
        Object.defineProperties(request, {
            onsuccess: {set(fn) { success = fn; }, get() { return () => {
                request.result.version = 5;
                success?.();
            }; }},
            onupgradeneeded: {set(fn) { upgrade = fn; }, get() { return event => {
                request.transaction = {mode: 'versionchange'};
                upgrade?.(event);
            }; }}
        });
        return request;
    };
    let time = 0;
    const store = createPersistentStore({indexedDB: db, now: () => time, incarnation: worker});
    const tick = ms => { time += ms; };
    const finish = (n,result='READY') => store.finishData({route,operationId:id(n),result,completedAt:time});
    const enroll = n => store.enrollTransport({
        route, generation:id(n), policy:'REPLAY_R6', binding:id(n+100), verifier,
        closureVerifier:verifier, current
    });
    const bound = (n, epoch=1, binding=id(n+100)) =>
        store.bound(route,id(n),{policy:'REPLAY_R6',epoch,id:binding,incarnation:worker});
    const row = (generation,operation) => db.rows.get(JSON.stringify([route.tabId,route.frameId,route.documentId,generation,operation]));
    const proof = async generation => ({...await store.readClosureEnrollment(route,generation),current});
    return {store,db,tick,finish,enroll,bound,row,proof};
}

async function seed() {
    const t = setup();
    assert.equal(await t.store.data(data(1)), 'COMMITTED');
    assert.equal(await t.finish(1), 'COMMITTED');
    assert.equal(await t.enroll(1), 'COMMITTED');
    return t;
}

async function terminal(bound,key) {
    assert.equal(await bound.claim({key,current}), 'COMMITTED');
    assert.equal(await bound.beforeDispatch({key,current}), 'COMMITTED');
    assert.equal(await bound.settle({key,delay:0,retainTerminal:true}), 'COMMITTED');
}

async function sourceNotReady() {
    const t = await seed();
    await terminal(t.bound(1), first + ':READ:1');
    assert.equal(await t.store.sealAuthenticatedClosure(route,first,await t.proof(first)), 'COMMITTED');
    t.tick(1000);
    assert.equal(await t.store.data(data(2,{cleanFrom:first})), 'COMMITTED');
    assert.equal(await t.finish(2,'SOURCE_NOT_READY'), 'COMMITTED');
    t.tick(1000);
    const child = data(3,{sourceId:id(2)});
    assert.equal(await t.store.data(child), 'UNKNOWN_DENY');
    assert.equal(await t.store.data({...child,cleanFrom:first,targetId:'other-synthetic-video'}), 'RECOVERY_EXHAUSTED');
    assert.equal(await t.store.data({...child,cleanFrom:first}), 'COMMITTED');
    assert.equal(t.row(id(2),'DATA').state, 'SPENT');
    assert.equal(t.row(id(2),'DATA').followed, true);
    assert.equal(await t.store.cleanChildCurrent({...child,cleanFrom:first,state:'RESERVED'}), 'COMMITTED');
    assert.equal(await t.finish(3), 'COMMITTED');
    assert.equal(await t.store.cleanChildCurrent({...child,cleanFrom:first,state:'READY'}), 'COMMITTED');
    assert.equal(await t.store.data({...child,operationId:id(4),cleanFrom:first}), 'RECOVERY_EXHAUSTED');
    assert.equal(await t.enroll(3), 'COMMITTED');
    assert.equal(await t.store.sealAuthenticatedClosure(route,id(3),await t.proof(id(3))), 'COMMITTED');
    t.tick(1000);
    assert.equal(await t.store.data(data(4,{cleanFrom:id(3)})), 'COMMITTED');
}

async function replacement(unresolved) {
    const t = await seed();
    const original = first + ':READ:1';
    await terminal(t.bound(1),original);
    const nextBinding = id(201);
    assert.equal(await t.store.replaceTransport({
        route,generation:first,expectedEpoch:1,expectedBinding:id(101),binding:nextBinding,
        lastOperation:original,current
    }), 'COMMITTED');
    const authorization = await t.proof(first);
    assert.equal(authorization.epoch,2);
    assert.equal(authorization.binding,nextBinding);
    assert.equal(await t.store.sealAuthenticatedClosure(route,first,{...authorization,epoch:1,binding:id(101)}),'UNKNOWN_DENY');
    if (unresolved) {
        const next = t.bound(1,2,nextBinding);
        const key = first + ':READ:2';
        assert.equal(await next.claim({key,current}),'COMMITTED');
        assert.equal(await next.beforeDispatch({key,current}),'COMMITTED');
        assert.equal(await t.store.sealAuthenticatedClosure(route,first,authorization),'UNKNOWN_DENY');
        assert.equal(await next.settle({key,delay:0,retainTerminal:true}),'COMMITTED');
        assert.equal(t.row(first,key).transportEpoch,2);
    }
    assert.equal(await t.store.sealAuthenticatedClosure(route,first,authorization),'COMMITTED');
    assert.equal(t.row(first,original).transportEpoch,1);
    assert.equal(t.row(first,original).transportBinding,id(101));
    assert.equal(await t.store.sealAuthenticatedClosure(route,first,authorization),'UNKNOWN_DENY');
    t.tick(1000);
    assert.equal(await t.store.data(data(2,{cleanFrom:first})),'COMMITTED');
}

(async () => {
    await sourceNotReady();
    await replacement(false);
    await replacement(true);
    console.log('PASS: clean child and later closure, epoch 2 with zero reads, mixed historical reads, unresolved and stale proofs denied');
})().catch(error => { console.error(error); process.exitCode = 1; });