#!/usr/bin/env node

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const port = Number(process.argv[2] || 9335);
const outputDirectory = process.argv[3] || join(tmpdir(), 'liveflow-kno95-comparison');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForPage() {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
        try {
            const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
            const page = targets.find((target) => target.type === 'page' && target.webSocketDebuggerUrl);
            if (page) return page;
        } catch {
            // Headed Edge may briefly refuse CDP while starting.
        }
        await sleep(200);
    }
    throw new Error('No headed Edge page became available');
}

function createClient(webSocketUrl) {
    const socket = new WebSocket(webSocketUrl);
    let nextId = 1;
    const pending = new Map();
    const opened = new Promise((resolve, reject) => {
        socket.addEventListener('open', resolve, { once: true });
        socket.addEventListener('error', reject, { once: true });
    });
    socket.addEventListener('message', ({ data }) => {
        const message = JSON.parse(data);
        if (!message.id) return;
        const waiter = pending.get(message.id);
        if (!waiter) return;
        pending.delete(message.id);
        if (message.error) waiter.reject(new Error(message.error.message));
        else waiter.resolve(message.result);
    });
    return {
        async send(method, params = {}) {
            await opened;
            const id = nextId++;
            const result = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
            socket.send(JSON.stringify({ id, method, params }));
            return result;
        },
        close() { socket.close(); }
    };
}

const candidates = [
    { id: 'current', label: 'CURRENT ROLES', normalStroke: 0.45, memberStroke: 0.45, specialStroke: 0.35, paintOrder: 'normal' },
    { id: 'candidate-e', label: 'CANDIDATE E', normalStroke: 1.1, memberStroke: 1.1, specialStroke: 1.1, paintOrder: 'stroke fill' },
    { id: 'candidate-f', label: 'CANDIDATE F', normalStroke: 1.1, memberStroke: 0.9, specialStroke: 0.8, paintOrder: 'stroke fill' }
];

function panel(candidate, tone, rate) {
    return `<section class="panel ${tone}" data-candidate="${candidate.id}" data-rate="${rate}" style="--normal-stroke:${candidate.normalStroke}px;--member-stroke:${candidate.memberStroke}px;--special-stroke:${candidate.specialStroke}px;--paint-order:${candidate.paintOrder}">
        <div class="hud">${candidate.label} • ${tone.toUpperCase()} • ${rate}.0x</div>
        <div class="normal short">NORMAL short: 読みやすさと接続部を確認 👀</div>
        <div class="normal long">NORMAL long: このコメントは一行全文表示の代表例です。文字内部と輪郭のつながりを同条件で比較します。</div>
        <div class="member">MEMBER reference: 現行style維持</div>
        <div class="special"><div class="special-header"><span class="author">SPECIAL reference</span><span class="amount">¥1,000</span></div><div class="special-body">現行2-line card style維持</div></div>
    </section>`;
}

const panels = candidates.flatMap((candidate) => [panel(candidate, 'dark', 1), panel(candidate, 'bright', 2)]).join('');
const html = `<!doctype html><meta charset="utf-8"><title>LiveFlow KNO-95 Typography Comparison</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#111;color:#eee;font-family:Segoe UI,sans-serif;overflow:hidden}
.title{height:58px;padding:8px 16px;background:#181818;font-size:17px}.sub{font-size:11px;color:#aaa}
.grid{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:repeat(3,1fr);gap:8px;padding:8px;height:calc(100vh - 58px)}
.panel{position:relative;overflow:hidden;border:1px solid #555;border-radius:7px;min-height:0;--rate:1}.panel[data-rate="2"]{--rate:2}
.dark{background:linear-gradient(135deg,#05070d 0 43%,#253a63 43% 69%,#080a0d 69%)}
.bright{background:linear-gradient(135deg,#fffef0 0 43%,#8de8ff 43% 69%,#fff 69%)}
.hud{position:absolute;left:8px;top:6px;z-index:5;padding:2px 6px;border-radius:4px;background:#000c;color:#fff;font:600 12px/17px Segoe UI,sans-serif}
.normal{position:absolute;left:0;display:inline-flex;align-items:center;max-width:none;white-space:nowrap;font-family:sans-serif;font-size:28px;line-height:32px;font-weight:600;color:#fff;-webkit-text-stroke:var(--normal-stroke) #202020;paint-order:var(--paint-order);text-shadow:none;will-change:transform;pointer-events:none}
.short{top:43px;animation:travel-short calc(8s / var(--rate)) linear infinite}.long{top:82px;animation:travel-long calc(12s / var(--rate)) linear infinite}
@keyframes travel-short{from{transform:translateX(690px)}to{transform:translateX(-560px)}}
@keyframes travel-long{from{transform:translateX(690px)}to{transform:translateX(-1340px)}}
.member{position:absolute;left:12px;top:121px;white-space:nowrap;color:#66e08a;-webkit-text-stroke:var(--member-stroke) #12381d;paint-order:var(--paint-order);text-shadow:none;font:600 28px/32px sans-serif}
.special{position:absolute;left:18px;top:166px;box-sizing:border-box;display:flex;flex-direction:column;align-items:stretch;gap:2px;width:max-content;min-width:180px;min-height:68px;height:auto;padding:4px 8px;overflow:visible;border-radius:8px;background:rgba(24,24,24,.8);color:#fff;-webkit-text-stroke:var(--special-stroke) rgba(0,0,0,.85);paint-order:var(--paint-order);font:600 28px/32px sans-serif}
.special-header,.special-body{display:flex;min-width:0;align-items:center;gap:5px;white-space:nowrap}.author,.amount{font-weight:700}.amount{padding:1px 4px;border-radius:4px;background:#d43;color:#fff}
</style>
<div class="title"><b>LiveFlow Phase 5A — role-integrated outline comparison</b><div class="sub">Same text, geometry and timing. Current=centered role strokes • E=1.1px stroke-then-fill for all • F=role-adjusted 1.1/0.9/0.8px stroke-then-fill.</div></div>
<div class="grid">${panels}</div>`;

await mkdir(outputDirectory, { recursive: true });
const page = await waitForPage();
const client = createClient(page.webSocketDebuggerUrl);
await client.send('Page.enable');
await client.send('Runtime.enable');
await client.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 940, deviceScaleFactor: 1, mobile: false });
const frameTree = await client.send('Page.getFrameTree');
await client.send('Page.setDocumentContent', { frameId: frameTree.frameTree.frame.id, html });
await client.send('Page.bringToFront');
await sleep(500);

async function capture(name) {
    const screenshot = await client.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const path = join(outputDirectory, name);
    await writeFile(path, Buffer.from(screenshot.data, 'base64'));
    return path;
}

async function sample() {
    const result = await client.send('Runtime.evaluate', {
        expression: `[...document.querySelectorAll('.panel')].map(panel=>{const normal=panel.querySelector('.normal.short');const member=panel.querySelector('.member');const special=panel.querySelector('.special');const normalStyle=getComputedStyle(normal);const memberStyle=getComputedStyle(member);const specialStyle=getComputedStyle(special);return {candidate:panel.dataset.candidate,rate:Number(panel.dataset.rate),x:normal.getBoundingClientRect().x,normal:{font:normalStyle.font,stroke:normalStyle.webkitTextStroke,paintOrder:normalStyle.paintOrder},member:{font:memberStyle.font,stroke:memberStyle.webkitTextStroke,paintOrder:memberStyle.paintOrder},special:{font:specialStyle.font,stroke:specialStyle.webkitTextStroke,paintOrder:specialStyle.paintOrder},textShadow:normalStyle.textShadow,whiteSpace:normalStyle.whiteSpace}})`,
        returnByValue: true
    });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'Evidence sampling failed');
    return result.result.value;
}

const first = await sample();
const firstScreenshot = await capture('typography-comparison-t0.png');
await sleep(1000);
const second = await sample();
const secondScreenshot = await capture('typography-comparison-t1.png');
const evidence = {
    values: candidates,
    screenshots: [firstScreenshot, secondScreenshot],
    first,
    second,
    displacement: first.map((entry, index) => ({ candidate: entry.candidate, rate: entry.rate, pixels: entry.x - second[index].x }))
};
await writeFile(join(outputDirectory, 'evidence.json'), JSON.stringify(evidence, null, 2));
console.log(JSON.stringify(evidence, null, 2));
client.close();
