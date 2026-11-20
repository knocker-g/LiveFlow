'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const { fixture } = require('./fixture.cjs');
const reports = [];
function run(id, count, body) {
    test(id, { timeout: 3500 }, async () => {
        const row = { id, status: 'RUNNING', expectedWitnesses: count, witnesses: [], callbackErrors: [] }; reports.push(row);
        const labs = [], failures = [];
        const c = {
            lab(register = true) { const f = fixture(); labs.push(f); if (register) f.enroll(); return f; },
            check(name, actual, expected) {
                row.witnesses.push({ name, executions: 1, actual, expected });
                try { assert.deepEqual(actual, expected, name); } catch (error) { failures.push(error); }
            }
        };
        try {
            await body(c);
            for (const f of labs) for (const error of f.callbackErrors) { row.callbackErrors.push(error); failures.push(error); }
            assert.equal(row.witnesses.length, count, 'MISSING_WITNESS');
            assert.equal(new Set(row.witnesses.map(x => x.name)).size, count, 'DUPLICATE_WITNESS');
            if (failures.length) throw new AggregateError(failures, failures.map(e => e.message).join('\n'));
            row.status = 'PASS';
        } catch (error) { row.status = 'FAIL'; row.failure = error.message; throw error; }
    });
}
test.after(() => { if (process.env.BINDING_REPORT) fs.writeFileSync(process.env.BINDING_REPORT,
    JSON.stringify({ reports, namedWitnesses: reports.reduce((n,r)=>n+r.witnesses.length,0) },null,2)+'\n',{flag:'wx'}); });
async function ticket(f, target = 'B', mode = 'live') {
    f.setSource(target, mode); const sample = f.observation(); const r = await f.reserve(sample);
    const channel = f.channel(); const b = f.worker.bind(r.grant, channel);
    return { ...r, ...b, sample, channel };
}
run('U2-N01', 3, async c => {
    const f = c.lab(false); f.setSource('B');
    c.check('unregistered', (await f.reserve()).status, 'DENY');
    c.check('noCommit', f.commits, 0); c.check('noEffect', f.effects.length, 0);
});
run('U2-N02', 4, async c => {
    const f = c.lab(false);
    c.check('pageBirth', f.worker.enroll({ document: f.document }).status, 'DENY');
    c.check('copiedBirth', f.worker.enroll({ ...f.birth }).status, 'DENY');
    c.check('noEffect', f.effects.length, 0); c.check('noCommit', f.commits, 0);
});
run('U2-N03', 4, async c => {
    const f = c.lab(); f.setSource('B');
    for (const [name, changes] of [['document',{document:{}}],['frame',{frame:1}]])
        c.check(name, (await f.reserve(f.observation(changes))).status, 'DENY');
    c.check('commit0', f.commits, 0); c.check('effect0', f.effects.length, 0);
});
run('U2-N04', 4, async c => {
    const f = c.lab(), t = await ticket(f);
    for (const [name, changes] of [['source',{source:{}}],['mode',{mode:'replay'}],['child',{child:{}}]])
        c.check(name, f.worker.use(t.receipt,f.observation(changes),t.channel).status, 'DENY');
    c.check('effect0', f.effects.length, 0);
});
run('U2-N05', 7, async c => {
    const f = c.lab(); f.setSource('B'); const sample=f.observation(), h=f.pauseCommit();
    const first=f.reserve(sample); await h.entered.promise;
    c.check('duplicatePending',(await f.reserve(sample)).status,'DENY');
    c.check('reservedOnce',f.commits,1); c.check('beforeCommitEffect0',f.effects.length,0);
    h.release.resolve('CONFIRMED'); const r=await first, ch=f.channel(), b=f.worker.bind(r.grant,ch);
    c.check('firstConsume',f.worker.use(b.receipt,sample,ch).status,'SPENT');
    c.check('duplicateConsume',f.worker.use(b.receipt,sample,ch).status,'DENY');
    c.check('effectOnce',f.effects.length,1); c.check('noSecondCommit',f.commits,1);
});
run('U2-N06', 3, async c => {
    const f=c.lab();f.setSource('B');let nested; f.commitHook=()=>{nested=f.reserve();};
    const first=await f.reserve(); c.check('outer',first.status,'GRANT_SPENT');
    c.check('nested',(await nested).status,'DENY');c.check('oneReservation',f.commits,1);
});
run('U2-N07', 6, async c => {
    const f=c.lab();f.setSource('B'); f.retireLocally();
    c.check('observed',f.deliverRetirement(),true);
    c.check('denied',(await f.reserve()).status,'DENY');c.check('noCommit',f.commits,0);
    c.check('duplicateRetirement',f.deliverRetirement(),false);
    const g=c.lab(false);g.retireLocally();c.check('retiredCannotEnroll',g.enroll().status,'DENY');
    c.check('retiredEnrollmentNoCommit',g.commits,0);
});
run('U2-N08', 3, async c => {
    const f=c.lab();f.setSource('B');const oldCallback=Object.freeze({});
    c.check('oldNotBroker',(await f.reserve(f.observation(),oldCallback)).status,'DENY');
    c.check('noCommit',f.commits,0);c.check('noEffect',f.effects.length,0);
});
run('U2-N09', 10, async c => {
    for(const cut of ['awaitCommit','afterCommitBeforeReply']) {
        const f=c.lab();f.setSource('B');let pending;
        if(cut==='awaitCommit') {const h=f.pauseCommit();pending=f.reserve();await h.entered.promise;f.restart();h.release.resolve('CONFIRMED');}
        else {f.postCommitHook=()=>f.restart();pending=f.reserve();}
        c.check(cut+'.oldReply',(await pending).status,'UNKNOWN_DENY');
        c.check(cut+'.noReenrollment',f.enroll().status,'DENY');
        c.check(cut+'.noReissue',(await f.reserve()).status,'DENY');
        c.check(cut+'.unknown',f.snapshot().recordStates,['UNKNOWN']);
        c.check(cut+'.effect0',f.effects.length,0);
    }
});
run('U2-N10', 4, async c => {
    const f=c.lab();f.setSource('B');f.commitMode='UNKNOWN';
    c.check('unknown',(await f.reserve()).status,'UNKNOWN_DENY');
    c.check('notRefunded',(await f.reserve()).status,'DENY');
    c.check('oneCommit',f.commits,1);c.check('effect0',f.effects.length,0);
});
run('U2-N11', 9, async c => {
    const f=c.lab();f.setSource('B');const r=await f.reserve(), bad=f.channel({parent:{}});
    c.check('wrongParentChannel',f.worker.bind(r.grant,bad).status,'DENY');
    c.check('noReregister',f.worker.bind(r.grant,f.channel()).status,'DENY');
    const g=c.lab(),t=await ticket(g);
    c.check('foreignChannel',g.worker.use(t.receipt,t.sample,f.channel()).status,'DENY');
    c.check('effect0',f.effects.length+g.effects.length,0);c.check('oneSpent',f.commits,1);
    for(const [label,override]of [['document',{document:{}}],['frame',{frame:1}]]){
        const x=c.lab();x.setSource('B');const grant=await x.reserve();
        c.check(label+'.wrongChannel',x.worker.bind(grant.grant,x.channel(override)).status,'DENY');
        c.check(label+'.effect0',x.effects.length,0);
    }
});
run('U2-N12', 6, async c => {
    const f=c.lab(),t=await ticket(f);c.check('revokeExact',f.worker.retireEpoch(f.parent,t.epoch),true);
    c.check('preEffectDeny',f.worker.use(t.receipt,t.sample,t.channel).status,'DENY');c.check('effect0',f.effects.length,0);
    const g=c.lab();g.setSource('B');const old=g.observation(),h=g.pauseCommit(),pending=g.reserve(old);
    await h.entered.promise;g.setSource('C');h.release.resolve('CONFIRMED');
    c.check('postAwaitChanged',(await pending).status,'DENY');c.check('staleEffect0',g.effects.length,0);
    c.check('noRefundRetry',(await g.reserve(old)).status,'DENY');
});
run('U2-N13', 7, async c => {
    const f=c.lab(),t=await ticket(f);f.retireLocally();
    c.check('localGate',f.localUse(t.receipt,t.sample,t.channel).status,'DENY');
    c.check('noNewRequestAfterLocalRetire',(await f.reserve()).status,'DENY');
    c.check('unobserved',f.snapshot().workerObservedRetirement,false);
    c.check('queuedWorkerMayWin',f.worker.use(t.receipt,t.sample,t.channel).status,'SPENT');
    c.check('onePossibleEffect',f.effects.length,1);
    const beforeObservation=f.snapshot();
    f.deliverRetirement();c.check('afterObservation',f.worker.use(t.receipt,t.sample,t.channel).status,'DENY');
    const category=beforeObservation.actualHolderRetired&&!beforeObservation.workerObservedRetirement&&beforeObservation.effects===1
        ?'UNKNOWN_UNOBSERVED_RETIREMENT':'NOT_DEMONSTRATED';
    c.check('category',category,'UNKNOWN_UNOBSERVED_RETIREMENT');
});
run('U2-N14', 5, async c => {
    const f=c.lab(),a=await f.acquire('B');
    for(const hint of ['seek','adExit','reloadHint'])c.check(hint,(await f.reserve()).status,'NO_NEW_GRANT');
    c.check('oneGrant',f.commits,1);c.check('oneEffect',f.effects.length,1);
});
run('U2-N15', 4, async c => {
    const f=c.lab(),oldB=await f.acquire('B');await f.acquire('A');const newB=await f.acquire('B');
    c.check('distinctEpoch',oldB.epoch!==newB.epoch,true);
    c.check('oldGrantDenied',f.worker.use(oldB.receipt,oldB.sample,oldB.channel).status,'DENY');
    c.check('threeGrants',f.commits,3);c.check('noFourthEffect',f.effects.length,3);
});
run('U2-P01', 4, async c => {
    const f=c.lab(false),r=f.enroll();c.check('enrolled',r.status,'PARENT_REGISTERED');
    c.check('privateParent',Object.isFrozen(r.parent),true);
    c.check('duplicateEnrollment',f.enroll().status,'DENY');c.check('enrollNoEffect',f.effects.length,0);
});
run('U2-P02', 4, async c => {
    const f=c.lab(),r=await f.acquire('B');c.check('newB',r.status,'SPENT');
    c.check('epochNotOldA',r.epoch!==f.originalEpoch,true);c.check('oneCommit',f.commits,1);c.check('oneEffect',f.effects.length,1);
});
run('U2-P03', 3, async c => {
    const f=c.lab();await f.acquire('B');const a=await f.acquire('A');
    c.check('newA',a.status,'SPENT');c.check('notOldA',a.epoch!==f.originalEpoch,true);c.check('twoEffects',f.effects.length,2);
});
run('U2-P04', 4, async c => {
    const f=c.lab(),epochs=new Set();let successful=0;
    for(let i=1;i<=12;i++){const r=await f.acquire('FIXTURE_'+i);if(r.status==='SPENT')successful++;epochs.add(r.epoch);}
    c.check('twelveSuccessful',successful,12);c.check('twelveEpochs',epochs.size,12);
    c.check('twelveCommits',f.commits,12);c.check('twelveEffects',f.effects.length,12);
});
run('U2-P05', 8, async c => {
    for(const mode of ['live','replay']){
        const f=c.lab(),r=await f.acquire('B',mode),accepted=f.worker;f.restart();
        if(mode==='replay')c.check('replay.normalSequential',accepted.continuation(r.owner,r.sample,'REPLAY_SEQUENTIAL',1000).status,'EXISTING_CONTINUATION');
        c.check(mode+'.legalContinuation',accepted.continuation(r.owner,r.sample,mode==='live'?'LIVE':'REPLAY_REANCHOR',mode==='live'?1000:0).status,'EXISTING_CONTINUATION');
        if(mode==='replay')c.check('replay.immediateSequential',accepted.continuation(r.owner,r.sample,'REPLAY_SEQUENTIAL',0).status,'EXISTING_CONTINUATION');
        c.check(mode+'.noNewGrant',f.commits,1);c.check(mode+'.noExtraEffect',f.effects.length,1);
    }
});
run('U2-P06', 3, async c => {
    const f=c.lab(),t=await ticket(f);
    c.check('first',f.worker.use(t.receipt,t.sample,t.channel).status,'SPENT');
    c.check('second',f.worker.use(t.receipt,t.sample,t.channel).status,'DENY');c.check('oneEffect',f.effects.length,1);
});
run('U2-P07', 5, async c => {
    const f=c.lab(),t=await ticket(f);c.check('bound',t.status,'CHANNEL_BOUND');
    c.check('frozenReceipt',Object.isFrozen(t.receipt),true);c.check('boundParent',t.receipt.parent===f.parent,true);
    c.check('copyDenied',f.worker.use({...t.receipt},t.sample,t.channel).status,'DENY');
    c.check('correctEligibility',f.worker.use(t.receipt,t.sample,t.channel).status,'SPENT');
});
run('U2-S01', 4, async c => {
    const f=c.lab();f.setSource('B');const identical=f.observation();
    // Hidden semantic truth labels never enter the protocol. Exactly the same
    // observed token is presented under both interpretations, without spend.
    const genuine=f.worker.qualify(f.parent,identical,f.broker);
    const forged=f.worker.qualify(f.parent,identical,f.broker);
    c.check('sameDecision',genuine,forged);c.check('structuralOnly',genuine.status,'B_QUALIFIED');
    const interpretations={actualMediaInG:'B',actualMediaInF:'A',genuineInput:identical,forgedInput:identical};
    const category=interpretations.actualMediaInG!==interpretations.actualMediaInF&&
        interpretations.genuineInput===interpretations.forgedInput&&genuine.status===forged.status
        ?'SEMANTIC_UNDECIDABLE':'DISTINGUISHED';
    c.check('noSemanticOracle',category,'SEMANTIC_UNDECIDABLE');c.check('noGrantFromLabel',f.commits,0);
});
