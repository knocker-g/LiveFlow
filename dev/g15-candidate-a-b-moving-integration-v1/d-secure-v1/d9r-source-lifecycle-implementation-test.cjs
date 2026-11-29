'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {createShell, ports} = require('./d9-test.cjs');
const {start, answer} = require('./d9r-identity-test.cjs');
const B = 'BBBBBBBBBBB', C = 'CCCCCCCCCCC';
const red = process.argv.includes('--red');

async function fixture(shell) {
    let pairs;
    const t = await start(options => shell({...options, configure(env) {
        pairs = ports(env.h);
        options.configure(env);
    }}));
    return {...t, pairs};
}

const effects = t => [t.h.injections.length, t.h.requests.length, t.animations.length];
const starts = t => t.pairs.flatMap(p => p.sent.filter(x => x.kind === 'D_ACCOUNT' && ['CLAIM','BEGIN'].includes(x.action)));
const saw = (t, reason) => t.logs.some(row => row[4] === reason);
const playerSelector = '#movie_player, .html5-video-player';
function hideSource(t, watch = false) {
    const queries = t.h.f.value(watch ? t.h.f.document : t.h.f.watch).queries;
    const selector = watch ? 'ytd-watch-flexy' : playerSelector;
    const original = queries[selector];
    assert.equal(original.length, 1);
    queries[selector] = [];
    t.emit('canplay');
    return () => {queries[selector] = original;t.emit('canplay');};
}

async function qualifiedDuringWait(shell, ad = false) {
    const t = await fixture(shell);
    await answer(t, 0);
    t.animations[0].resolve();
    await t.flush();
    let release;
    const execute = t.h.api.scripting.executeScript;
    t.h.api.scripting.executeScript = async args => {
        const result = await execute(args);
        return new Promise(resolve => { release = () => resolve(result); });
    };
    await t.go(B, 200);
    assert.equal(typeof release, 'function');
    const player = t.h.f.value(t.h.r.player), media = t.h.f.value(t.h.r.video);
    if (ad) player.classes.add('ad-showing'); else media.readyState = 1;
    t.emit('canplay');
    await t.flush();
    release();
    t.h.api.scripting.executeScript = execute;
    await t.flush();
    assert.deepEqual(effects(t), [2, 1, 1]);
    assert.equal(starts(t).length, 2);
    const pair = t.pairs.at(-1);
    const packet = pair.replies.filter(row => row.kind === 'D_RESULT').at(-1);
    assert.equal(packet?.result.status, 'OK');
    assert.ok(!pair.sent.some(row => row.kind === 'D_SOURCE_ADMITTED' && row.targetId === B));
    assert.ok(saw(t, 'RETIREMENT_COMPLETED'));
    return {t, pair, packet, async ready(at) {
        player.classes.delete('ad-showing');
        media.readyState = 4;
        t.emit('canplay');
        await t.advance(at);
    }};
}

async function r1Positive(shell, ad = false, readyAt = 1500) {
    const {t, ready} = await qualifiedDuringWait(shell, ad);
    await ready(readyAt);
    assert.equal(t.h.requests.length, 2, 'READY must admit the original B DATA');
    await answer(t, 1);
    assert.deepEqual(effects(t), [2, 2, 2]);
    assert.ok(saw(t, 'DATA_HELD_ADMITTED'));
    return effects(t);
}

async function r2Positive(shell, watch = false, inspect = true) {
    const t = await fixture(shell);
    await answer(t, 0);
    const {owner, ownerPort} = inspect ? t.captures[0].devMeta() : {};
    const identity = ownerPort?.readLifetime().owner;
    const restore = hideSource(t, watch);
    await t.advance(1100);
    if (inspect) {
        assert.equal(owner.status().phase, 'PAUSED');
        assert.equal(owner.status().cursor, 'UNUSED');
    }
    assert.ok(saw(t, 'OBSERVATION_SUSPENDED'));
    assert.deepEqual(effects(t), [1, 1, 1]);
    assert.equal(starts(t).length, 2);
    t.animations[0].resolve();
    await t.flush();
    restore();
    await t.advance(1500);
    if (inspect) assert.equal(ownerPort.readLifetime().owner, identity);
    assert.equal(t.h.requests.length, 2);
    assert.equal(JSON.parse(t.h.requests[1].init.body).continuation, 'fixture-follow-0');
    await answer(t, 1);
    assert.deepEqual(effects(t), [1, 2, 2]);
    assert.ok(saw(t, 'OBSERVATION_RESUMED'));
    assert.equal(t.pairs.flatMap(pair => pair.sent.filter(row => row.kind === 'D_SOURCE_ADMITTED')).length, 1);
    return effects(t);
}

if (require.main === module) {
    const shell = createShell(red ? require('./d9r-proof-lifecycle-reader.cjs') : require('./d9r-source-lifecycle-reader.cjs'));
    test('R1: valid B DATA during Media WAIT is used once after READY', async () => r1Positive(shell));
    test('R2-A: same Player restores the never-revoked Owner with unused cursor', async () => r2Positive(shell));
    if (!red) {
        test('R1: first qualified Source waits without a predecessor or new operation', async () => {
            let release;
            const t = await start(options => shell({...options, configure(env) {
                options.configure(env);
                const execute=env.h.api.scripting.executeScript;
                env.h.api.scripting.executeScript=async args=>{
                    const result=await execute(args);
                    return new Promise(resolve=>{release=()=>resolve(result);});
                };
            }}));
            assert.equal(typeof release,'function');
            const media=t.h.f.value(t.h.r.video);
            media.readyState=1;
            t.emit('canplay');
            release();
            await t.flush();
            assert.deepEqual(effects(t),[1,0,0]);
            assert.ok(saw(t,'DATA_HELD_MEDIA_WAIT'));
            media.readyState=4;
            t.emit('canplay');
            await t.advance(1000);
            await answer(t,0);
            assert.deepEqual(effects(t),[1,1,1]);
        });
        test('R2-A: same Watch restores the never-revoked Owner', async () => r2Positive(shell, true));
        test('R2-A: queued existing Item cannot start animation until exact Source recovery', async () => {
            const t = await fixture(shell);
            await answer(t, 0, 2);
            assert.deepEqual(effects(t), [1, 1, 1]);
            const restore = hideSource(t);
            t.animations[0].resolve();
            await t.advance(600);
            assert.deepEqual(effects(t), [1, 1, 1]);
            restore();
            await t.advance(850);
            assert.deepEqual(effects(t), [1, 1, 2]);
            assert.ok(!t.logs.some(row => row[2].endsWith('_FIRST_FAULT')));
        });
        test('R2-A: late response with consumed cursor cannot publish or start again', async () => {
            const t = await fixture(shell);
            await answer(t, 0);
            t.animations[0].resolve();
            await t.advance(1000);
            const a = t.captures[0].devMeta();
            const restore = hideSource(t);
            await t.flush();
            await answer(t, 1);
            restore();
            await t.advance(2000);
            assert.equal(a.owner.status().phase, 'TERMINAL');
            assert.equal(a.owner.status().accepted, 1);
            assert.deepEqual(effects(t), [1, 2, 1]);
            assert.equal(starts(t).length, 4);
            const reads = t.accountingRows().filter(row=>row.kind==='READ'&&row.state==='SPENT');
            assert.equal(reads.length, 2);
            assert.equal(reads[1].classification, 'EMISSION_UNKNOWN');
            assert.equal(reads[1].stage, 'UNKNOWN');
        });
        test('R2-A: gap during response body parsing cannot commit a cursor or batch', async () => {
            const t = await fixture(shell);
            await answer(t, 0);
            t.animations[0].resolve();
            await t.advance(1000);
            const {owner} = t.captures[0].devMeta();
            let cancelled = false;
            t.h.requests[1].resolve({status:200, body:new ReadableStream({cancel(){cancelled=true;}})});
            await t.flush();
            assert.equal(owner.localReadExit.status().counts.BODY_PARSE, 1);
            const restore = hideSource(t);
            await t.flush();
            restore();
            await t.advance(2000);
            assert.equal(cancelled,true);
            assert.equal(owner.status().phase,'TERMINAL');
            assert.equal(owner.status().accepted,1);
            assert.deepEqual(effects(t),[1,2,1]);
            assert.equal(t.accountingRows().filter(row=>row.kind==='READ').at(-1).stage,'UNKNOWN');
        });
        test('R2-A: coalesced invalid observation during the gap prevents same-ref resume', async () => {
            const t = await fixture(shell);
            await answer(t, 0);
            t.animations[0].resolve();
            await t.flush();
            const {owner} = t.captures[0].devMeta(), restore = hideSource(t);
            await t.flush();
            assert.equal(owner.status().phase,'PAUSED');
            t.h.f.value(t.h.f.watch).queries[playerSelector]=[t.h.r.player,t.h.r.player];
            t.emit('canplay');
            restore();
            await t.advance(1500);
            assert.equal(owner.status().phase,'TERMINAL');
            assert.deepEqual(effects(t),[1,1,1]);
        });
        for (const action of ['CLAIM','BEGIN']) {
            test('R2-A: gap across committed ' + action + ' acknowledgement permits no dispatch', async () => {
                const t = await fixture(shell);
                await answer(t, 0);
                t.animations[0].resolve();
                await t.flush();
                const pair = t.pairs.at(-1), send = pair.worker.postMessage;
                let held;
                pair.worker.postMessage = packet => {
                    const request = pair.sent.find(row=>row.kind==='D_ACCOUNT'&&row.requestId===packet.requestId);
                    if(packet.kind==='D_ACCOUNT_RESULT'&&request?.action===action&&!held){held=packet;return;}
                    send(packet);
                };
                await t.advance(1000);
                assert.equal(held?.status, 'COMMITTED');
                const restore = hideSource(t);
                await t.flush();
                pair.worker.postMessage = send;
                pair.late(held);
                await t.flush();
                restore();
                await t.advance(2000);
                assert.deepEqual(effects(t), [1, 1, 1]);
                assert.equal(starts(t).length, action==='CLAIM'?3:4);
                assert.equal(t.accountingRows().filter(row=>row.kind==='READ').at(-1).classification,
                    action==='CLAIM'?'NO_EMISSION_PROVEN':'EMISSION_UNKNOWN');
            });
        }
        for (const kind of ['multiple','ownership','port','navigation']) {
            test('R2-A: an observed ' + kind + ' takes irreversible retirement path', async () => {
                const t = await fixture(shell);
                await answer(t, 0);
                t.animations[0].resolve();
                await t.flush();
                const a = t.captures[0].devMeta(), restore = hideSource(t);
                await t.flush();
                assert.equal(a.owner.status().phase, 'PAUSED');
                const queries = t.h.f.value(t.h.f.watch).queries;
                if (kind === 'port') t.pairs.at(-1).client.disconnect();
                if (kind === 'multiple') queries[playerSelector] = [t.h.r.player,t.h.r.player];
                if (kind === 'ownership') queries[playerSelector] = [{}];
                if (kind === 'navigation') await t.go(B, 300);
                else {t.emit('canplay');await t.flush();}
                assert.equal(a.owner.status().phase, 'TERMINAL');
                restore();
                await t.advance(1500);
                assert.equal(a.owner.status().phase, 'TERMINAL');
                if (kind !== 'navigation') assert.deepEqual(effects(t), [1, 1, 1]);
                else {await answer(t, 1);assert.deepEqual(effects(t), [2, 2, 2]);}
            });
        }
        test('R1: ad WAIT and expiry minus 1 ms', async () => r1Positive(shell, true, 300199));
        test('R1: exact expiry, including a duplicate result, denies B without retry', async () => {
            const {t, pair, packet, ready} = await qualifiedDuringWait(shell);
            await t.advance(299200);
            pair.late(packet);
            await t.flush();
            await t.advance(300200);
            await ready(300201);
            assert.deepEqual(effects(t), [2, 1, 1]);
            assert.ok(saw(t, 'DATA_HELD_EXPIRED'));
        });
        for (const invalidation of ['clock-backward','clock-invalid','port','unobservable','multiple','replaced-player','pagehide']) {
            test('R1: irreversible discard on ' + invalidation, async () => {
                const {t, pair, ready} = await qualifiedDuringWait(shell);
                const queries = t.h.f.value(t.h.f.watch).queries, saved = queries[playerSelector];
                if (invalidation === 'port') pair.client.disconnect();
                if (invalidation === 'pagehide') t.emit('pagehide');
                if (invalidation === 'unobservable') queries[playerSelector] = [];
                if (invalidation === 'multiple') queries[playerSelector] = [saved[0], saved[0]];
                if (invalidation === 'replaced-player') queries[playerSelector] = [{}];
                if (invalidation === 'clock-backward') t.h.advanceClock(199);
                if (invalidation === 'clock-invalid') t.h.advanceClock(NaN);
                t.emit('canplay');
                await t.flush();
                queries[playerSelector] = saved;
                await ready(1500);
                assert.deepEqual(effects(t), [2, 1, 1]);
                assert.ok(saw(t, 'DATA_HELD_EXPIRED') || saw(t, 'DATA_HELD_INVALIDATED'));
            });
        }
        test('R1: a held B result cannot qualify C', async () => {
            const {t, ready} = await qualifiedDuringWait(shell);
            await t.go(C, 400);
            await ready(1500);
            await answer(t, 1);
            assert.deepEqual(effects(t), [3, 2, 2]);
            assert.deepEqual(t.captures.map(bridge => bridge.devMeta().target), ['target', C]);
            assert.ok(saw(t, 'DATA_HELD_INVALIDATED'));
        });
        test('R1: a coalesced same-ref absence invalidates the held result', async () => {
            const {t,ready} = await qualifiedDuringWait(shell);
            const restore = hideSource(t);
            restore();
            await ready(1500);
            assert.deepEqual(effects(t),[2,1,1]);
            assert.ok(saw(t,'DATA_HELD_INVALIDATED'));
        });
    }
}

module.exports = {r1Positive,r2Positive};
