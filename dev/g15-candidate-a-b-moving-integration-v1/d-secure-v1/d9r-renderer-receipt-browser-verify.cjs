'use strict';

const assert = require('node:assert/strict');
const {spawn, spawnSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {setTimeout: delay} = require('node:timers/promises');

async function fixture() {
    const verify = (condition, label) => { if (!condition) throw new Error(label); };
    const task = () => new Promise(resolve => setTimeout(resolve, 0));
    const host = document.createElement('div');
    host.style.cssText = 'width:640px;height:360px;position:relative';
    document.body.appendChild(host);
    const node = host.appendChild(document.createElement('span'));
    node.textContent = 'fixture';
    const animation = node.animate([{opacity: 1}, {opacity: 0}], {duration: 200});
    const settled = animation.finished.then(() => 'FINISHED');
    animation.finish();
    verify(await settled === 'FINISHED', 'native-finish');
    node.remove();
    verify(!node.isConnected, 'dom-cleanup');

    const canceledNode = host.appendChild(document.createElement('span'));
    const canceled = canceledNode.animate([{opacity: 1}, {opacity: 0}], {duration: 200});
    const rejected = canceled.finished.then(() => 'UNEXPECTED', error => error.name);
    canceled.cancel();
    verify(await rejected === 'AbortError', 'native-cancel');
    canceledNode.remove();

    function run(mode) {
        const state = {
            activeDanmaku: new Map(), laneStates: [], rendererGeneration: 1,
            runtimeSettings: {}, overlayRoot: null, overlaySurface: null
        };
        const observer = {onCommit() {}, onTerminal() {}, onFault() {}};
        const renderer = fixtureRenderer({
            document, window, performance, state, devNativeSettlement: true,
            observer: mode === 'observer-fault' ? {...observer, onFault: null} : observer,
            recognizeAttempt: () => true,
            isEffectiveDisplayActive: () => mode === 'capacity',
            getCurrentMainMedia: () => ({player: host, video: host}),
            overlayCore: {
                isRendererTargetCurrent: () => true,
                isMainContentPlaybackEligible: () => true,
                normalizeDanmakuMessage: value => value,
                calculateVideoSurfaceRect: (player, video) => ({left: 0, top: 0, width: player.width, height: video.height}),
                calculateLaneCount: () => 1,
                DANMAKU_MAX_ACTIVE_COMMENTS: 1
            },
            phase5Tuning: {lineHeight: 20, laneGap: 4},
            ensureSubtitleGeometryObservers() {}, disconnectSubtitleGeometryObservers() {},
            logInfo() {}
        });
        const attempt = {};
        const lease = renderer.registerAttempt({}, {}, attempt);
        if (mode === 'capacity') {
            // Simulate one occupied lane. Do not use the seeded row as a
            // Product ownership or lifecycle proof.
            renderer.attachOverlay(host);
            renderer.applyOverlaySurfaceRect({left: 0, top: 0, width: 640, height: 360});
            state.activeDanmaku.set({}, {});
            state.laneStates[0] = {endTimeMs: performance.now() + 5000};
        }
        const before = host.getAnimations({subtree: true}).length;
        const result = renderer.renderDanmaku({text: 'fixture'}, 1, host, null, {}, lease);
        const receipt = renderer.recognizeProof(renderer.proofForAttempt(attempt));
        const status = renderer.observationStatus();
        verify(receipt.kind === 'RENDER_RESULT' && receipt.created === false, 'unexpected-receipt');
        verify(host.getAnimations({subtree: true}).length === before, 'new-native-effect');
        verify(renderer.recognizeProof(Object.freeze({})) === null, 'foreign-receipt');
        state.overlayRoot?.remove();
        if (receipt.state === 'UNKNOWN') {
            const logs = [];
            const absent = () => null;
            const collector = fixtureCollector({
                ownerPort: {
                    recognizeAuditProof: absent, recognizeTemporalTransitionProof: absent,
                    isProofDelivering: () => false,
                    observationStatus: () => ({state: 'OBSERVING', unauditedOrigins: 0}),
                    proofCoverage: () => ({audit: 0, transition: 0, temporal: 0})
                },
                retirement: {recognizeTemporalProof: absent},
                devReport: (stage, _verdict, reason) => logs.push([stage, reason])
            });
            verify(collector.bindSource('renderer', {
                recognize: renderer.recognizeProof, isDelivering: renderer.isProofDelivering,
                status: renderer.observationStatus, coverage: renderer.proofCoverage
            }), 'renderer-source-bind');
            collector.observe('renderer', renderer.proofForAttempt(attempt));
            // Controlled drain label, without claiming the product scheduler ran.
            collector.snapshot(undefined, 'TIMER_AFTER');
            verify(JSON.stringify(logs.slice(0, 4)) === JSON.stringify([
                ['COLLECTOR_REJECTION', 'RENDERER_RECEIPT_UNKNOWN'],
                ['COLLECTOR_DRAIN_ENTRY', 'TIMER_AFTER'],
                ['COLLECTOR_SOURCE_PHASE', 'BOUND_PHASE_UNKNOWN'],
                ['COLLECTOR_FIRST_FAULT', 'PROOF_UNFINALIZED_OR_FOREIGN']
            ]), 'collector-trace-' + JSON.stringify(logs));
        }
        return [result.status, receipt.state, status.state, status.unresolved];
    }
    await task();
    const controls = [run('drop'), run('observer-fault'), run('capacity')];
    verify(JSON.stringify(controls) === JSON.stringify([
        ['drop', 'FINAL_DELIVERED', 'OBSERVING', 0],
        ['drop', 'UNKNOWN', 'UNKNOWN', 0],
        ['wait', 'UNKNOWN', 'OBSERVING', 0]
    ]), 'receipt-controls-' + JSON.stringify(controls));
    document.body.dataset.result = 'PASS';
    document.body.dataset.receipts = JSON.stringify(controls);
}

async function readLiveDom(chromium, args, profile, url) {
    const browser = spawn(chromium, [...args, '--remote-debugging-port=0', url],
        {stdio: 'ignore', windowsHide: true});
    let socket, error;
    browser.on('error', reason => { error = reason; });
    const deadline = Date.now() + 26000;
    try {
        const portFile = path.join(profile, 'DevToolsActivePort');
        while (!fs.existsSync(portFile)) {
            if (error) throw error;
            assert.ok(browser.exitCode === null && Date.now() < deadline, 'Isolated Chromium CDP startup');
            await delay(25);
        }
        const port = Number(fs.readFileSync(portFile, 'utf8').split('\n')[0]);
        assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
        const origin = 'http://127.0.0.1:' + port;
        const pages = await fetch(origin + '/json/list').then(response => response.json());
        const page = pages.find(target => target.type === 'page' && target.url === url);
        assert.ok(page, 'Isolated Chromium local page');
        socket = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
            socket.addEventListener('open', resolve, {once: true});
            socket.addEventListener('error', reject, {once: true});
        });
        let id = 0;
        const send = (method, params) => new Promise(resolve => {
            const request = ++id;
            const handler = message => {
                const reply = JSON.parse(message.data);
                if (reply.id !== request) return;
                socket.removeEventListener('message', handler);
                resolve(reply.result);
            };
            socket.addEventListener('message', handler);
            socket.send(JSON.stringify({id: request, method, params}));
        });
        while (Date.now() < deadline) {
            const reply = await send('Runtime.evaluate', {expression: 'document.body?.dataset.result === "NOT_STARTED" ? null : ' +
                'JSON.stringify({result: document.body?.dataset.result, summary: document.body?.dataset.summary})',
                returnByValue: true});
            if (reply?.result?.value) {
                const verdict = JSON.parse(reply.result.value);
                if (verdict.result) {
                    assert.equal(verdict.result, 'PASS');
                    return JSON.parse(verdict.summary);
                }
            }
            await delay(150);
        }
        throw Error('Isolated Chromium fixture deadline');
    } finally {
        if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({id: 0, method: 'Browser.close'}));
        socket?.close();
        if (browser.exitCode === null) {
            await delay(250);
            if (browser.exitCode === null) browser.kill();
        }
    }
}

async function runChromium({chromium, source, scenario, before = "", virtualMilliseconds = 4000, realTime = false}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'liveflow-receipt-'));
    try {
        const html = path.join(dir, 'fixture.html');
        const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'";
        const base64 = Buffer.from(source).toString('base64');
        const init = before + ';const script = document.createElement("script"); script.textContent = new TextDecoder().decode(' +
            'Uint8Array.from(atob("' + base64 + '"), char => char.charCodeAt(0))); document.body.appendChild(script);';
        const test = '(' + scenario +
            ')().catch(error => { document.body.dataset.result = error.message; });';
        fs.writeFileSync(html, '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' +
            policy + '"><body data-result="NOT_STARTED"><script>window.addEventListener("error", event => {' +
            'document.body.dataset.result = event.message;});' + init + test + '</script>');
        const profile = path.join(dir, 'profile');
        const url = pathToFileURL(html).href;
        const args = [
            '--headless=new', '--no-first-run', '--no-default-browser-check',
            '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions',
            '--host-resolver-rules=MAP * ~NOTFOUND', '--proxy-server=http://127.0.0.1:9',
            '--proxy-bypass-list=<-loopback>', '--user-data-dir=' + profile
        ];
        if (realTime) return await readLiveDom(chromium, args, profile, url);
        const result = spawnSync(chromium, [...args, '--virtual-time-budget=' + virtualMilliseconds, '--dump-dom', url],
            {encoding: 'utf8', timeout: 20000, maxBuffer: 6 * 1024 * 1024, windowsHide: true});
        if (result.error) throw result.error;
        assert.equal(result.status, 0, 'Isolated Chromium exit');
        const verdict = result.stdout.match(/<body[^>]*\bdata-result="([^"]+)"/)?.[1];
        assert.equal(verdict, 'PASS', 'Chromium fixture verdict (DOM bytes ' + result.stdout.length + ')');
        return JSON.parse(result.stdout.match(/<body[^>]*\bdata-summary="([^"]+)"/)?.[1].replaceAll('&quot;', '"') || 'null');
    } finally {
        // No recursive delete of a browser profile by this verifier.
        const html = path.join(dir, 'fixture.html');
        if (fs.existsSync(html)) fs.unlinkSync(html);
    }
}

module.exports = {runChromium};

async function main() {
    const [chromium, bundlePath] = process.argv.slice(2);
    assert.ok(chromium && bundlePath, 'Pass a Chromium executable and the pinned emitted Content bundle');
    const bundle = fs.readFileSync(bundlePath, 'utf8');
    assert.equal(createHash('sha256').update(bundle).digest('hex'),
        '458cfe06dac9c8386e530031ceb7278ee42cab8c0860226778f4f0f346b12504');
    const entry = 'load("src/production-entry.js");';
    assert.equal(bundle.split(entry).length, 2);
    assert.ok(bundle.trimEnd().endsWith(entry + '\n})();'));
    const fixtureBundle = bundle.replace(entry,
        'globalThis.fixtureRenderer = load("src/youtube-chat.js").createRenderer;' +
        'globalThis.fixtureCollector = load("src/ten-stage-collector.js").createTenStageCollector;');
    await runChromium({chromium, source: fixtureBundle, scenario: fixture});
    console.log(JSON.stringify({
        chromiumFixture: 'PASS', nativeFinish: 'PASS', nativeCancel: 'PASS', foreignReceipt: 'DENIED',
        cleanDrop: 'FINAL_DELIVERED', faultedDrop: 'UNKNOWN', capacityWait: 'UNKNOWN',
        collectorUnknownTrace: 'MATCH_IN_CONTROLLED_DRAIN', newNativeEffectsForReceiptControls: 0
    }));
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
