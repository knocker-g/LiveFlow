'use strict';

const assert = require('node:assert/strict');
const {fixtureIDB} = require('../../g15-candidate-a-b-moving-integration-v1/d-secure-v1/accounting-idb-fixture.cjs');

const {createPersistentStore} = require('./worker/persistent-store.js');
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
        assert.equal(args[1], 6);
        const request = open.apply(this, args);
        let success, upgrade;
        Object.defineProperties(request, {
            onsuccess: {set(fn) { success = fn; }, get() { return () => {
                request.result.version = 6;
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
        route, generation:id(n), policy:'LIVE_READ', binding:id(n+100), verifier,
        handoffVerifier:null, closureVerifier:verifier, current
    });
    const bound = (n, epoch=1, binding=id(n+100)) =>
        store.bound(route,id(n),{policy:'LIVE_READ',epoch,id:binding,incarnation:worker});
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


async function check(uncertain) {
    const t = await seed();
    const bound = t.bound(1);
    const key = first + ':READ:1';
    assert.equal(await bound.claim({key,current}), 'COMMITTED');
    assert.equal(await bound.beforeDispatch({key,current}), 'COMMITTED');
    if (uncertain) await bound.unknown(key);
    else assert.equal(await bound.settle({key,delay:1000,normalLiveProof:current}), 'COMMITTED');
    const slot = () => t.db.rows.get('@global').active;
    const previous = slot();
    assert.equal(previous !== null, uncertain);
    t.tick(30000);
    assert.equal(await t.store.data(data(2,{targetId:'other-synthetic-video'})), 'COMMITTED');
    assert.equal(await t.finish(2), 'COMMITTED');
    assert.equal(await t.enroll(2), uncertain ? 'UNKNOWN_DENY' : 'COMMITTED');
    assert.equal(slot(),previous);
}
(async () => {
    await check(false);
    await check(true);
    console.log('Same-document registration controls passed');
})().catch(error => {console.error(error);process.exitCode=1;});
