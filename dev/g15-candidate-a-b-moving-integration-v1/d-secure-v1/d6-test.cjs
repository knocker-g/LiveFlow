'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const {inject} = require('./d5-test.cjs');

const file = path.join(__dirname, 'host-shell-fixture.cjs');
function shell(reader) {
    const fixture = new Module(file, module);
    fixture.filename = file;
    fixture.paths = module.paths;
    const load = Module.createRequire(file);
    fixture.require = id => id === './reader.cjs' ? load(reader) : load(id);
    fixture._compile(fs.readFileSync(file, 'utf8'), file);
    return fixture.exports.shell;
}

async function run(reader, mutate, readExpected = false, diagnostics = true) {
    const events = [];
    const t = await shell(reader)({b2:true, measure:true, diagnostics,
        consoleFor: () => Object.fromEntries(['info','warn','error','log'].map(level =>
            [level, (...args) => { if (args[0] === 'LF_D1') events.push(args); }])),
        configure({h}) { inject(h, mutate); }
    });
    assert.equal(t.h.requests.length, readExpected ? 1 : 0);
    if (readExpected) {
        await t.h.answer(0,t.h.livePayload('PRIVATE_RESPONSE'));
        await t.flush();
    }
    assert.equal(t.h.injections.length, 1);
    assert.equal(t.publications.length, 0);
    assert.doesNotMatch(JSON.stringify(events), /PRIVATE|https:|documentId/);
    return {events, effects: JSON.stringify({
        injections: t.h.injections.length, rows: t.accountingRows(),
        requests: t.h.requests.map(r => [r.url,r.init.method,r.init.credentials,r.init.body]),
        measurement: t.client.measurementReceipt(),
        animations: t.captures[0]?.devMeta().renderer.devState().activeDanmaku.size ?? 0
    })};
}

const d5 = './d5-reader.cjs';
const d6 = process.argv.includes('--red') ? d5 : './d6-reader.cjs';
const missing = ({chat}) => { delete chat.isReplay; };
const required = (x, ...reasons) => {
    for (const reason of reasons) assert.ok(x.events.some(e => e[1] === 'WORKER' &&
        e[2] === 'MODE_EVIDENCE' && e[4] === reason), reason);
};
const cases = [
    ['same Watch snapshot and explicit Boolean states', fields => {
        missing(fields);
        fields.watch.playerResponse = {
            videoDetails:{videoId:'target', isLive:true, isUpcoming:false, isPostLiveDvr:null, isLiveContent:1},
            microformat:{playerMicroformatRenderer:{liveBroadcastDetails:{isLiveNow:false}}}
        };
    }, ['WATCH_DATA_PLAYER_RESPONSE_OBJECT','WATCH_DATA_PLAYER_RESPONSE_TARGET_MATCH',
        'WATCH_DATA_PLAYER_RESPONSE_IS_LIVE_TRUE','WATCH_DATA_PLAYER_RESPONSE_IS_UPCOMING_FALSE',
        'WATCH_DATA_PLAYER_RESPONSE_IS_POST_LIVE_DVR_NULL','WATCH_DATA_PLAYER_RESPONSE_IS_LIVE_CONTENT_NUMBER',
        'WATCH_DATA_PLAYER_RESPONSE_IS_LIVE_NOW_FALSE','CHAT_IS_REPLAY_ABSENT','WATCH_REFERENCE_SAME']],
    ['missing paths and independent candidates', fields => {
        missing(fields);
        fields.root.playerData = {playerResponse:{videoDetails:{videoId:'PRIVATE_OTHER'}}};
        fields.root.__data = {playerResponse: []};
        fields.watch.playerData = 'PRIVATE_STRING';
    }, ['ROOT_PLAYER_RESPONSE_ABSENT','ROOT_PLAYER_DATA_RESPONSE_TARGET_MISMATCH',
        'ROOT_INTERNAL_PLAYER_RESPONSE_ARRAY','WATCH_DATA_PLAYER_DATA_STRING']],
    ['accessors are classified without invocation', fields => {
        missing(fields);
        Object.defineProperty(fields.root,'playerResponse',{get() { throw Error('PRIVATE_GETTER'); }});
        fields.root.playerData = {videoDetails:{}};
        Object.defineProperty(fields.root.playerData.videoDetails,'isLive',{get() { throw Error('PRIVATE_GETTER'); }});
    }, ['ROOT_PLAYER_RESPONSE_ACCESSOR','ROOT_PLAYER_DATA_IS_LIVE_ACCESSOR','ROOT_PLAYER_DATA_TARGET_ABSENT']],
    ['bounded descriptor trap and root replacement', fields => {
        missing(fields);
        fields.root.playerResponse = new Proxy({}, {getOwnPropertyDescriptor() {throw Error('PRIVATE_TRAP');}});
        const original = fields.world.document.querySelector;
        let calls = 0;
        fields.world.document.querySelector = () => ++calls === 1 ? original() : null;
    }, ['ROOT_PLAYER_RESPONSE_TARGET_TRAP','WATCH_REFERENCE_CHANGED']],
    ['own snapshot replacement on same root', fields => {
        missing(fields);
        fields.root.playerResponse = new Proxy({}, {getOwnPropertyDescriptor() {
            fields.root.data = {};
            return undefined;
        }});
    }, ['WATCH_REFERENCE_SAME','WATCH_DATA_REFERENCE_CHANGED']]
];

(async () => {
    let failed = 0;
    for (const [name, mutate, reasons] of cases) {
        try {
            const baseline = await run(d5, mutate);
            const observed = await run(d6, mutate);
            assert.equal(observed.effects, baseline.effects);
            assert.equal(observed.effects, (await run(d6, mutate, false, false)).effects);
            assert.ok(observed.events.some(e => e[2] === 'BOOTSTRAP' && e[4] === 'INVALID_SOURCE'));
            required(observed, ...reasons);
            console.log(name + ' PASS');
        } catch (error) { failed++; console.log('FAIL ' + name + ': ' + error.message); }
    }
    for (const [mode, expected] of [[false,true],[true,false],['PRIVATE_BAD_MODE',false]]) {
        const mutate = fields => {
            fields.chat.isReplay = mode;
            Object.defineProperty(fields.root,'playerResponse',{get(){throw Error('PRIVATE_GETTER');}});
        };
        const observed = await run(d6, mutate, expected);
        assert.equal(observed.effects, (await run(d5, mutate, expected)).effects);
        assert.ok(observed.events.every(e => e[2] !== 'MODE_EVIDENCE'));
        console.log('explicit mode control PASS');
    }
    console.log(JSON.stringify({cases:cases.length+3, failed}));
    process.exitCode = failed ? 1 : 0;
})().catch(error => { console.error(error.message); process.exitCode = 1; });
