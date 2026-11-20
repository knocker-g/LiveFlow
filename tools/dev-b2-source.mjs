import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
export const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const pins = Object.freeze({
    'src/production-content.js': 'd7ed52b527d240329def737c6342d59bc208a857cb3d15463c62203bdf8a4681',
    'src/production-worker.js': '583918ec251dbb503032e38c2c1fbfb63edbe876016600cba71256ba9a040e12',
    'src/acquisition-owner.js': 'e8d82e73ae876d6983c8a5f1166b536fa144a10b4e0b936785b3d8c1907e2a9d',
    // Remaining pins loaded from the frozen AP receipt and checked before transform.
});
const emit = code => `try { require('./dev-b2-witness.js').emit('${code}'); } catch (_) {}`;
export const edits = Object.freeze({
    'src/worker-entry.js': [["require('./production-worker.js').installWorker(globalThis.chrome);",
        "try { require('./dev-b2-worker.js').install(globalThis.chrome); } catch (_) {}\nrequire('./production-worker.js').installWorker(globalThis.chrome);"]],
    'src/production-worker.js': [["            port.postMessage({ kind: 'ROUTE', route: original, targetId });",
        "            try { require('./dev-b2-worker.js').register(original); } catch (_) {}\n            port.postMessage({ kind: 'ROUTE', route: original, targetId });"]],
    'src/production-content.js': [
        ["            if (!factsCore.inspectNativeAdmission(nativeAdapter, sample, replayAssociationPolicy, liveAssociationPolicy)) { diagnostic?.record('C_ADMISSION_DENIED'); return; }",
         "            const b2Admission = factsCore.inspectNativeAdmission(nativeAdapter, sample, replayAssociationPolicy, liveAssociationPolicy);\n            if (!b2Admission) { " + emit('NATIVE_DENIED') + " diagnostic?.record('C_ADMISSION_DENIED'); return; }\n            try { require('./dev-b2-witness.js').emit(b2Admission.readiness === 'READY' ? 'NATIVE_READY' : b2Admission.readiness === 'WAIT' ? 'NATIVE_WAIT' : 'NATIVE_UNKNOWN'); } catch (_) {}"],
        ["transport: (url, init) => realm.fetch(url, init), core, control,",
         "transport: (url, init) => { " + emit('READ_TRANSPORT_ENTERED') + " return realm.fetch(url, init); }, core, control,"],
        ["                    view = scopePort.connect(binding,value);",
         "                    view = scopePort.connect(binding,value);\n                    try { require('./dev-b2-witness.js').emit(view ? 'SCOPE_CONNECTED' : 'SCOPE_DENIED'); } catch (_) {}"],
        ["            if (!owner) { failed = true; diagnostic?.record('C_OWNER_NULL'); return; }",
         "            if (!owner) { " + emit('OWNER_DENIED') + " failed = true; diagnostic?.record('C_OWNER_NULL'); return; }\n            " + emit('OWNER_RETURNED')],
        ["                    route = Object.freeze({ ...message.route }); target = message.targetId; dispatch();",
         "                    route = Object.freeze({ ...message.route }); target = message.targetId; " + emit('ROUTE_ACCEPTED') + " dispatch();"],
        ["                    const accepted = bootstrap.receive(message);",
         "                    const accepted = bootstrap.receive(message);\n                    try { require('./dev-b2-witness.js').emit(accepted ? 'BOOTSTRAP_ACCEPTED' : 'BOOTSTRAP_NOT_ACCEPTED'); } catch (_) {}"],
        ["                onBatch(messages, scope, handle, lease) {",
         "                onBatch(messages, scope, handle, lease) {\n                    " + emit('BATCH_ENTERED')],
        ["                    hooks.onBatch(messages, scope, handle, association?.pendingOwner, lease);",
         "                    hooks.onBatch(messages, scope, handle, association?.pendingOwner, lease);\n                    " + emit('BATCH_RETURNED')]
    ],
    'src/acquisition-owner.js': [
        ["            const occurrences = captureOrigin(ticket, binding, messages);", "            " + emit('RESPONSE_ACCEPTED') + "\n            const occurrences = captureOrigin(ticket, binding, messages);"],
        ["                accepted++; ticket.accepted = true;", "                accepted++; ticket.accepted = true;\n                " + emit('RESPONSE_ACCEPTED')]
    ],
    'src/scheduler-state-machine.js': [["            notify({ type: 'LAUNCH_COMMITTED', state, pendingCount: queueDepth() });",
        "            notify({ type: 'LAUNCH_COMMITTED', state, pendingCount: queueDepth() });\n            " + emit('LAUNCH_COMMITTED')]]
});
function one(source, anchor, replacement) {
    if (source.split(anchor).length !== 2) throw Error('B2_ANCHOR_MISMATCH');
    return source.replace(anchor, replacement);
}
export function createReader(read = name => fs.readFileSync(path.join(root, name), 'utf8')) {
    const receipt = JSON.parse(fs.readFileSync(path.join(root, '.playwright-mcp/g14-ap-20261108-evidence.json')));
    const qualified = new Map(receipt.inputClosure.inputs.map(i => [i.file, i.sha256]));
    for (const [name, sha] of Object.entries(pins)) if (qualified.get(name) !== sha) throw Error('B2_RECEIPT_PIN_MISMATCH');
    const originals = {}, virtual = {};
    // Entire transformation qualifies before returning a reader or writing output.
    for (const [name, replacements] of Object.entries(edits)) {
        const source = read(name);
        if (hash(source) !== qualified.get(name)) throw Error('B2_SOURCE_MISMATCH');
        originals[name] = source;
        let generated = source;
        for (const [anchor, replacement] of replacements) generated = one(generated, anchor, replacement);
        let reversed = generated;
        for (const [anchor, replacement] of [...replacements].reverse()) reversed = one(reversed, replacement, anchor);
        if (reversed !== source) throw Error('B2_REVERSE_MISMATCH');
        virtual[name] = generated;
    }
    return Object.freeze({ originals, virtual, read: name => virtual[name] ?? read(name) });
}
