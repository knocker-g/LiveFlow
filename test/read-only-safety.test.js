const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const names = [...fs.readdirSync(path.join(root, 'src')).map(name => 'src/' + name), 'popup/popup.js'].filter(name => name.endsWith('.js'));
const sources = new Map(names.map(name => [name, read(name)])), all = [...sources.values()].join('\n');
const holding = pattern => names.filter(name => pattern.test(sources.get(name)));
const { createTransport } = require('../src/read-transport.js');
const { createBodyGuard, READ_REQUEST_POLICY } = require('../src/request-body-guard.js');
const { inspectSender } = require('../src/read-authority-worker.js');

const READS = ['/youtubei/v1/live_chat/get_live_chat?prettyPrint=false', '/youtubei/v1/live_chat/get_live_chat_replay?prettyPrint=false'];
const request = (more = {}) => ({ method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: '{}', ...more });

const { sendChatRead } = require('../src/content-controller.js');
test('chat reads use the exact current YouTube origin regardless of document base and pin fetch policy', async () => {
    for (const origin of ['https://www.youtube.com', 'https://youtube.com']) for (const path of READS) {
        const events = [];
        const signal = new AbortController().signal;
        const realm = { location: { origin }, document: { baseURI: 'https://example.invalid/' },
            fetch(url, init) {
                events.push('fetch');
                assert.equal(url, origin + path);
                assert.deepEqual(init, request({ signal, mode: 'same-origin', redirect: 'error', referrerPolicy: 'no-referrer' }));
                return Promise.reject(new TypeError('network error'));
            } };
        await assert.rejects(sendChatRead(realm, path, request({ signal, redirect: 'follow', mode: 'cors',
            referrerPolicy: 'origin' }), () => events.push('enter')), /network error/);
        assert.deepEqual(events, ['enter', 'fetch']);
    }
});

test('invalid chat targets or settings never reach invocation', () => {
    const origin = 'https://www.youtube.com';
    let effects = 0;
    const effect = () => effects++;
    for (const [site, path, init] of [
        ...['null', undefined, 'https://youtube.com.example.org', 'http://youtube.com', origin + ':444']
            .map(site => [site, READS[0], request()]),
        [origin, READS[0] + '&extra=1', request()], [origin, origin + READS[1], request()],
        [origin, READS[0], request({ credentials: 'include' })], [origin, READS[1], request({ method: 'GET' })]
    ]) {
        assert.throws(() => sendChatRead({ location: { origin: site }, fetch: effect }, path, init, effect),
            /FIXED_READ_ONLY/);
    }
    assert.equal(effects, 0);
});

test('the reader of the chat has no way to the network but the checked one', () => {
    const source = sources.get('src/content-controller.js');
    assert.equal(source.match(/\bfetch\s*\(/g).length, 1);
    assert.match(source, /function sendChatRead\([^)]*\)\{[^}]*\.\.\.init[^}]*\}[^}]*return realm\.fetch\(target,options\);\s*\}/);
    assert.match(source, /send\(url,init,enter\)\{if\(!eligible\(\)\)throw Error\('D_SOURCE_EFFECT_DENIED'\);return sendChatRead\(realm,url,init,enter\);\}/);
});

test('the only YouTube addresses in the product are the two chat reads', () => {
    const found = new Set(all.match(/\/youtubei\/[^'"`\s]+/g));
    assert.deepEqual([...found].sort(), READS);
    assert.doesNotMatch(all, /send_message|liveChat\/messages|moderate|get_transcript|\/feedback|\/log_event|google-analytics/i);
});

test('no sign-in data: no cookie, hash, Authorization header or account API', () => {
    assert.doesNotMatch(all, /document\.cookie|chrome\.cookies|SAPISID|chrome\.identity|oauth(?!2 && )|launchWebAuthFlow|['"]Authorization['"]|\bBearer\b|X-Goog/i);
    assert.doesNotMatch(all, /credentials:\s*['"](?:include|same-origin)/);
    assert.doesNotMatch(all, /navigator\.userAgent|User-Agent|declarativeNetRequest|webRequest/i);
});

test('requests leave from three known places only', () => {
    assert.deepEqual(holding(/\bfetch\s*\(/), ['src/content-controller.js', 'src/image-pipeline.js', 'src/read-transport.js']);
    assert.doesNotMatch(all, /XMLHttpRequest|sendBeacon|WebSocket|EventSource|importScripts|new Image\(/);
});

test('one injection into the page: a fixed function, one frame, no text from anywhere', () => {
    assert.deepEqual(holding(/world:\s*'MAIN'/), ['src/bootstrap-coordinator.js']);
    assert.doesNotMatch(all, /insertCSS|userScripts|\beval\s*\(|new Function\b|innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
    const extractor = sources.get('src/bootstrap-extractor.js');
    assert.doesNotMatch(extractor, /\bfetch\b|postMessage|addEventListener|localStorage|chrome\./);
    // Two getters of the page may run, each at one place: the data of the watch page and window.ytcfg.
    assert.deepEqual(extractor.match(/\.get\.call\([^)]*\)/g), ['.get.call(value)', '.get.call(window)']);
    assert.match(extractor, /getOwnPropertyDescriptor\(window, 'ytcfg'\)/);
});

test('the page cannot talk to the product: no window message in either direction', () => {
    assert.doesNotMatch(all, /window\.postMessage|realm\.postMessage|addEventListener\(\s*['"]message['"]|onMessageExternal|onConnectExternal|CustomEvent\(/);
});

test('the Worker takes ports of its own page part on YouTube, top frame, only', () => {
    const id = 'a'.repeat(32), good = { id, tab: { id: 3 }, frameId: 0, documentId: '01234567-89ab-cdef-0123-456789abcdef', url: 'https://www.youtube.com/watch?v=x', origin: 'https://www.youtube.com', documentLifecycle: 'active' };
    assert.ok(inspectSender(good, id));
    for (const bad of [{ id: 'b'.repeat(32) }, { frameId: 1 }, { tab: undefined }, { url: 'https://example.com/' }, { url: 'https://www.youtube.com.example.com/' }, { url: 'http://www.youtube.com/watch' }, { documentId: undefined }])
        assert.equal(inspectSender({ ...good, ...bad }, id), null, JSON.stringify(bad));
    assert.equal(inspectSender(undefined, id), null);
});

test('the transport sends the two reads without credentials, one at a time, and nothing else', async () => {
    for (const [url, init] of [['/youtubei/v1/live_chat/send_message', request()], ['https://example.com/', request()], [READS[0] + '&x=1', request()], [READS[0], request({ method: 'GET' })],
        [READS[0], request({ credentials: 'include' })], [READS[0], request({ body: {} })], [READS[0], undefined]]) {
        let sent = 0;
        const transport = createTransport({ fetch: async () => { sent++; } });
        await assert.rejects(transport.send('A', url, init));
        assert.equal(sent, 0);
        assert.equal(transport.status().unknown, true);
    }
    let answer, sent = 0;
    const transport = createTransport({ fetch: () => { sent++; return new Promise(resolve => { answer = resolve; }); } });
    const first = transport.send('A', READS[0], request());
    await assert.rejects(transport.send('A', READS[1], request()));
    assert.equal(sent, 1);
    answer({ status: 200, json: async () => ({ ok: 1 }) });
    const response = await first;
    assert.deepEqual(await response.json(), { ok: 1 });
    assert.throws(() => response.json());
    assert.equal(transport.status().max, 1);
});

test('a read asks for chat only: the body has a fixed shape and fixed limits', () => {
    const { validateAndEncodeChatRequest: encode } = createBodyGuard(), base = { kind: 'LIVE', context: { client: { clientName: 'WEB' } }, continuation: 'c', policy: READ_REQUEST_POLICY };
    assert.deepEqual(JSON.parse(encode(base).encodedBody), { context: { client: { clientName: 'WEB' } }, continuation: 'c' });
    for (const bad of [{ kind: 'SEND' }, { context: { client: { clientName: 'WEB' }, user: {} } }, { context: { client: { secret: 'x' } } }, { context: { client: {} } }, { continuation: '' },
        { continuation: 'x'.repeat(READ_REQUEST_POLICY.continuation + 1) }, { playerOffsetMs: 1 }, { kind: 'REANCHOR', playerOffsetMs: -1 }])
        assert.equal(encode({ ...base, ...bad }).ok, false, JSON.stringify(bad).slice(0, 80));
});

test('nothing is repeated by an interval, nothing keeps the Worker alive, nothing reloads by itself', () => {
    assert.doesNotMatch(all, /chrome\.alarms|keepAlive\s*[(:]/i);
    // The open popup looks again every two seconds. No page part and no Worker does.
    assert.deepEqual(holding(/setInterval\s*\(/), ['popup/popup.js']);
    assert.deepEqual(holding(/location\.reload\s*\(/), ['src/content-controller.js']);
    assert.equal(all.match(/location\.reload\s*\(/g).length, 1);
});

test('the console gets fixed words from one place', () => {
    assert.deepEqual(holding(/console\.\w+\s*\(/), ['src/status-log.js']);
    assert.doesNotMatch(all, /LF_D1|\bCQ-?\d|KNO-\d/);
});
