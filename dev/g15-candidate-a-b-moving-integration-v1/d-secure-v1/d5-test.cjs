'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const vm = require('node:vm');

function inject(h, mutate) {
    h.api.scripting.executeScript = async request => {
        h.injections.push(request);
        assert.equal(request.world, 'MAIN');
        assert.equal(request.args, undefined);
        const chat = {isReplay: false, continuations: [{reloadContinuationData: {continuation: 'PRIVATE_SEED'}}]};
        const watch = {
            currentVideoEndpoint: {watchEndpoint: {videoId: 'target'}},
            contents: {twoColumnWatchNextResults: {conversationBar: {liveChatRenderer: chat}}}
        };
        const root = {data: watch, isConnected: true};
        const world = {document: {querySelector: () => root}, window: {INNERTUBE_CONTEXT: {hl: 'en'}}};
        root.ownerDocument = world.document;
        mutate({chat, watch, root, world});
        const result = vm.runInNewContext('(' + request.func.toString() + ')()', world);
        return [{frameId: 0, documentId: h.workerPort.sender.documentId, result}];
    };
}
module.exports = {inject};

if (require.main === module) {
    const file = path.join(__dirname, 'host-shell-fixture.cjs');
    const fixture = new Module(file, module);
    fixture.filename = file;
    fixture.paths = module.paths;
    const originalRequire = Module.createRequire(file);
    fixture.require = id => id === './reader.cjs'
        ? require(process.argv.includes('--red') ? './d4-reader.cjs' : './d5-reader.cjs')
        : originalRequire(id);
    fixture._compile(fs.readFileSync(file, 'utf8'), file);

    async function run(configure, diagnostics = true) {
        const events = [];
        const t = await fixture.exports.shell({b2:true, measure:true, diagnostics,
            consoleFor: () => Object.fromEntries(['info','warn','error','log'].map(level =>
                [level, (...args) => { if (args[0] === 'LF_D1') events.push(args); }])),
            configure({h}) { configure(h); }
        });
        assert.equal(t.h.requests.length, 0);
        t.emit('yt-page-data-updated');
        await t.flush();
        assert.equal(t.h.requests.length, 0);
        assert.equal(t.captures.length, 0);
        assert.doesNotMatch(JSON.stringify(events), /PRIVATE|https:|documentId/);
        return {events, accounting: JSON.stringify(t.accountingRows()), injections: t.h.injections.length};
    }
    const saw = (events, actor, stage, reason) => assert.ok(events.some(e => e[1] === actor && e[2] === stage && e[4] === reason),
        actor + ' ' + stage + ' ' + reason);
    (async () => {
        const cases = [
            ['IS_WATCH_ROOT_ABSENT', ({world}) => { world.document.querySelector = () => null; }],
            ['IS_WATCH_DATA_MISSING', ({root}) => { delete root.data; }],
            ['IS_VIDEO_ID_MISSING', ({watch}) => { delete watch.currentVideoEndpoint.watchEndpoint.videoId; }],
            ['IS_CHAT_RENDERER_MISSING', ({watch}) => { delete watch.contents.twoColumnWatchNextResults.conversationBar.liveChatRenderer; }],
            ['IS_LOOKUP_NON_OBJECT', ({watch}) => { watch.contents = null; }],
            ['IS_MODE_MISSING', ({chat}) => { delete chat.isReplay; }],
            ['IS_RELOAD_SEED_MISSING', ({chat}) => { delete chat.continuations[0].reloadContinuationData; }],
            ['IS_YTCFG_DATA_NOT_OBJECT', ({world}) => { world.window = {ytcfg:{data_:null}}; }],
            ['IS_WATCH_ROOT_CHANGED', ({root,world}) => {
                let first = true;
                world.document.querySelector = () => { const result = first ? root : {}; first = false; return result; };
            }]
        ];
        let failed = 0, controls = 0;
        for (const [reason, mutate] of cases) {
            try {
                const on = await run(h => inject(h, mutate)), off = await run(h => inject(h, mutate), false);
                assert.equal(on.injections, 1);
                assert.equal(on.injections, off.injections);
                assert.equal(on.accounting, off.accounting);
                assert.equal(off.events.length, 0);
                saw(on.events, 'WORKER', 'BOOTSTRAP', 'INVALID_SOURCE');
                saw(on.events, 'CONTENT', 'D_RESULT', 'RESULT_NULL');
                saw(on.events, 'WORKER', 'MAIN_EXTRACT', reason);
                console.log(reason + ' PASS');
            } catch (error) { failed++; console.log('FAIL ' + error.message); }
        }
        const outcomes = [
            ['EXTRACT_RESULT_ABSENT', result => { result[0].result = null; return result; }],
            ['RESULT_SCHEMA_INVALID', result => { result[0].result = {status:'ERROR', code:'PRIVATE_SCHEMA_VALUE'}; return result; }],
            ['RESULT_ROUTE_MISMATCH', result => { result[0].documentId = 'PRIVATE_WRONG_DOCUMENT'; return result; }],
            ['INJECTION_FAILED', () => { throw Error('PRIVATE_EXCEPTION'); }]
        ];
        for (const [reason, verdict] of outcomes) {
            try {
                const t = await run(h => {
                    const original = h.api.scripting.executeScript;
                    h.api.scripting.executeScript = async request => verdict(await original(request));
                });
                saw(t.events, 'WORKER', 'MAIN_EXTRACT', reason);
                saw(t.events, 'CONTENT', 'D_RESULT', 'RESULT_NULL');
                controls++;
                console.log(reason + ' PASS');
            } catch (error) { failed++; console.log('FAIL ' + error.message); }
        }
        for (const [actor, stage, reason, mutate] of [
            ['WORKER', 'MAIN_EXTRACT', 'INVALID_MODE', ({chat}) => { chat.isReplay = 'PRIVATE_BAD_MODE'; }],
            ['CONTENT', 'SOURCE_ESTABLISH', 'DATA_TARGET_MISMATCH',
                ({watch}) => { watch.currentVideoEndpoint.watchEndpoint.videoId = 'BBBBBBBBBBB'; }]
        ]) {
            try {
                const t = await run(h => inject(h, mutate));
                saw(t.events, actor, stage, reason);
                controls++;
                console.log(reason + ' PASS');
            } catch (error) { failed++; console.log('FAIL ' + error.message); }
        }
        console.log(JSON.stringify({cases:cases.length + outcomes.length + 2, failed, controls}));
        process.exitCode = failed ? 1 : 0;
    })().catch(error => { console.error(error); process.exitCode = 1; });
}
