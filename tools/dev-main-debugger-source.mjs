import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

// Build-host only. Never imported by a Product entry or injected into MAIN.
const root = fileURLToPath(new URL('../', import.meta.url));
const extractor = 'src/bootstrap-extractor.js';
const expected = '665f5ef5c7afd15a2fe309439c89c2a9544f6c1643d76b47b481e5524d39f9fa';
const anchor = "const stop = code => { throw code; };";
const replacement = "const stop = code => { if (code === 'INVALID_SOURCE') { debugger; } throw code; };";
const hash = value => crypto.createHash('sha256').update(value).digest('hex');

export function createMainDebuggerReader(readSource = name => fs.readFileSync(path.join(root, name), 'utf8')) {
    const original = readSource(extractor);
    if (typeof original !== 'string' || hash(original) !== expected || original.split(anchor).length !== 2)
        throw Error('Unqualified DEV MAIN debugger source');
    // Snapshot the qualified source: no second extractor read or fallback.
    const transformed = original.replace(anchor, replacement);
    return Object.freeze({
        read: name => name === extractor ? transformed : readSource(name),
        provenance: Object.freeze({ version: 1, stop: 'INVALID_SOURCE', observerAffected: true,
            originalExtractorSHA256: expected, transformedExtractorSHA256: hash(transformed) })
    });
}
