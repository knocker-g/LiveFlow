import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReader as b2Reader, hash } from './dev-b2-source.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
export const PIN = '583918ec251dbb503032e38c2c1fbfb63edbe876016600cba71256ba9a040e12';
export function replacements() {
    const entry = `        let d1Receipt = null;
        try {
            if (d1State && (d1State.phase === 'A' || d1State.phase === 'B')) {
                if (d1State[d1State.phase]) d1State.invalid = 'EXTRA_ATTEMPT';
                else {
                    d1Receipt = { route: null, target: null, routeGate: 'NOT_OBSERVED', reject: 0,
                        registration: 'UNKNOWN', reason: 'UNFINISHED', writeStarted: false,
                        setupThrow: false, postReturned: false };
                    d1State[d1State.phase] = d1Receipt;
                }
            } else if (d1State) {
                if (!d1State.used) d1State.before = true;
                else d1State.invalid = 'OUTSIDE_PHASE';
            }
        } catch (_) { /* Independent diagnostic failure. */ }`;
    return [
        ["const installedAPIs = new WeakSet();", "const installedAPIs = new WeakSet();\nlet d1State = null;\ntry { d1State = require('./dev-d1-journal.js').internal().state; } catch (_) {}"],
        ['        let used = false, closed = false;', '        let used = false, closed = false;\n' + entry],
        ['            const targetId = targetFromURL(sender.url);',
            "            const targetId = targetFromURL(sender.url);\n            try { if (d1Receipt) { d1Receipt.route = route; d1Receipt.target = targetId; } } catch (_) {}"],
        ["                port.disconnect(); diagnostic?.record('W_SENDER_REJECT');",
            "                try { if (d1Receipt) { d1Receipt.routeGate = 'REJECTED'; d1Receipt.reject = rejection; } } catch (_) {}\n                port.disconnect(); diagnostic?.record('W_SENDER_REJECT');"],
        ['            const original = Object.freeze(checked.value.route);',
            "            try { if (d1Receipt) d1Receipt.routeGate = 'ACCEPTED'; } catch (_) {}\n            const original = Object.freeze(checked.value.route);"],
        ["            port.postMessage({ kind: 'ROUTE', route: original, targetId });",
            "            try { require('./dev-d1-worker.js').register(route, d1Receipt); } catch (_) {}\n            port.postMessage({ kind: 'ROUTE', route: original, targetId });\n            try { if (d1Receipt) d1Receipt.postReturned = true; } catch (_) {}"],
        ["        } catch (_) {\n            try { port.disconnect(); } catch (_) { /* No retry or reflection. */ }",
            "        } catch (_) {\n            try { if (d1Receipt) { d1Receipt.setupThrow = true; if (d1Receipt.routeGate === 'NOT_OBSERVED') d1Receipt.reason = 'SETUP_THROW_BEFORE_VERDICT'; } } catch (_) {}\n            try { port.disconnect(); } catch (_) { /* No retry or reflection. */ }"]
    ];
}
export function createReader(read = name => fs.readFileSync(path.join(root, name), 'utf8')) {
    const b2 = b2Reader(read), original = read('src/production-worker.js');
    if (hash(original) !== PIN) throw Error('D1_SOURCE_PIN');
    let worker = original;
    const edits = replacements();
    for (const [before, after] of edits) {
        if (worker.split(before).length !== 2) throw Error('D1_ANCHOR');
        worker = worker.replace(before, after);
    }
    let reversed = worker;
    for (const [before, after] of [...edits].reverse()) {
        if (reversed.split(after).length !== 2) throw Error('D1_REVERSE_ANCHOR');
        reversed = reversed.replace(after, before);
    }
    if (reversed !== original) throw Error('D1_REVERSE');
    const originalEntry = read('src/worker-entry.js');
    const entry = originalEntry.replace("require('./production-worker.js').installWorker(globalThis.chrome);",
        "try { require('./dev-d1-worker.js').install(globalThis.chrome); } catch (_) {}\nrequire('./production-worker.js').installWorker(globalThis.chrome);");
    if (entry === originalEntry) throw Error('D1_ENTRY_ANCHOR');
    const virtual = { ...b2.virtual, 'src/production-worker.js': worker, 'src/worker-entry.js': entry };
    return { original, worker, entry, virtual, read: name => virtual[name] ?? read(name) };
}
