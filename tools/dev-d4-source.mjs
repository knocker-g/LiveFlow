import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReader as d1Reader } from './dev-d1-source.mjs';
import { hash } from './dev-b2-source.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
export const PINS = Object.freeze({
    'src/production-worker.js': '583918ec251dbb503032e38c2c1fbfb63edbe876016600cba71256ba9a040e12',
    'tools/dev-d1-source.mjs': 'f28a29af22e1e49b8eddba4a14e2d8966cb4945f1566f27982aa25a520366283',
    'src/dev-d1-journal.js': '8ba2e34ef21a2208ddd31acd609c1e2b9044196cc5c69713c4c840d012e2182c'
});
export const CODES = Object.freeze(['UNKNOWN', 'URL_CONSTRUCTION_THROW', 'AUTHORITY_REJECT',
    'WATCH_QUERY_REJECT', 'PATH_REJECT', 'LIVE_DECODE_THROW', 'OTHER_PARSER_THROW',
    'WATCH_TARGET_RETURNED', 'LIVE_TARGET_RETURNED']);
function once(source, before, after) {
    if (source.split(before).length !== 2) throw Error('D4_ANCHOR');
    return source.replace(before, after);
}
// No global last-result, raw-input retention, diagnostic callback, or Product hook.
// The private slot is created by this invocation's original onConnect callback.
export function createReader(read = name => fs.readFileSync(path.join(root, name), 'utf8')) {
    for (const [name, pin] of Object.entries(PINS)) if (hash(read(name)) !== pin) throw Error('D4_SOURCE_PIN');
    const base = d1Reader(read), edits = [];
    let worker = base.worker;
    const edit = (before, after) => { worker = once(worker, before, after); edits.push([before, after]); };
    edit('function targetFromURL(raw) {', `function targetFromURL(raw, d4Slot) {
    let d4Stage = 'URL_CONSTRUCTION_THROW';
    const d4Return = (code, value) => {
        try { if (d4Slot) d4Slot.code = code; } catch (_) { /* Diagnostic failure only. */ }
        return value;
    };`);
    edit('        const url = new URL(raw);', "        const url = new URL(raw);\n        d4Stage = 'OTHER_PARSER_THROW';");
    edit("url.port || url.username || url.password) return null;",
        "url.port || url.username || url.password) return d4Return('AUTHORITY_REJECT', null);");
    edit("return values.length === 1 && values[0] ? values[0] : null;",
        "return values.length === 1 && values[0] ? d4Return('WATCH_TARGET_RETURNED', values[0]) : d4Return('WATCH_QUERY_REJECT', null);");
    edit("const match = /^\\/live\\/([^/]+)$/.exec(url.pathname); return match ? decodeURIComponent(match[1]) : null;",
        `const match = /^\\/live\\/([^/]+)$/.exec(url.pathname);
        if (!match) return d4Return('PATH_REJECT', null);
        const d4Segment = match[1];
        d4Stage = 'LIVE_DECODE_THROW';
        return d4Return('LIVE_TARGET_RETURNED', decodeURIComponent(d4Segment));`);
    edit('    } catch (_) { return null; }\n}\nfunction installWorker',
        '    } catch (_) { return d4Return(d4Stage, null); }\n}\nfunction installWorker');
    edit('            const targetId = targetFromURL(sender.url);', `            const d4Slot = { code: 'UNKNOWN' };
            const targetId = targetFromURL(sender.url, d4Slot);
            try { if (d1Receipt) d1Receipt.parserClass = d4Slot.code; } catch (_) {}`);
    let reversed = worker;
    for (const [before, after] of [...edits].reverse()) reversed = once(reversed, after, before);
    if (reversed !== base.worker) throw Error('D4_REVERSE');
    // Preserve every D1 phase/binding/invalid rule. Only add a fixed readout field.
    const journal = once(read('src/dev-d1-journal.js'), '    function phase(r) {', `    function parserClass(r) {
        try {
            const d = Object.getOwnPropertyDescriptor(r, 'parserClass');
            return d && Object.hasOwn(d, 'value') && ${JSON.stringify(CODES)}.includes(d.value) ? d.value : 'UNKNOWN';
        } catch (_) { return 'UNKNOWN'; }
    }
    function phase(r) {`);
    const projected = once(journal, "return { routeGate: ['ACCEPTED', 'REJECTED'].includes(r.routeGate)",
        "return { parserClass: parserClass(r), routeGate: ['ACCEPTED', 'REJECTED'].includes(r.routeGate)");
    const virtual = { ...base.virtual, 'src/production-worker.js': worker, 'src/dev-d1-journal.js': projected };
    return { original: base.original, base, worker, journal: projected, edits, virtual,
        read: name => virtual[name] ?? read(name) };
}
