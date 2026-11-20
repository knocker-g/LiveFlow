'use strict';
// Source preparation only. No extension build and no Product execution.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const directory = __dirname;
const sha = text => crypto.createHash('sha256').update(text).digest('hex');
const specs = [
    ['acquisition-owner.js', '24af63ec555e8d7f59217670e00339e90c4ccfe7bb091a75ea2f5e7de6ed0140', [
        ["readPendingCount, pendingScopePort, provenance,", "readPendingCount, pendingScopePort, provenance, terminalNotice = null,"],
        ["    let observingSource = false, revoked = false;", `    let observingSource = false, revoked = false;
    let revocationNotified = false;
    function notifyRevocation() {
        if (!terminalNotice || revocationNotified) return;
        revocationNotified = true;
        const activity = readExit.producers.SOURCE_CALLBACK.begin(readRoot || terminalActivity || drainActivity || callbackActivity);
        if (!activity) readExit.fault();
        try { if (terminalNotice.revoke(originOwner) !== true) readExit.fault(); }
        catch { readExit.fault(); }
        finally { if (activity) readExit.producers.SOURCE_CALLBACK.complete(activity); }
    }`],
        ["        context = null; spent.clear();", "        context = null; spent.clear();\n        notifyRevocation();"],
        ["    if (binding.mode === 'replay') replay = createReplayCore();", `    if (terminalNotice && terminalNotice.bind(originOwner, document, route) !== true) {
        terminal('CURRENTNESS_INVALID'); return null;
    }
    if (binding.mode === 'replay') replay = createReplayCore();`],
        ["        if (observingSource) { origins.fault('REENTRANT_OBSERVATION'); return false; }\n        return terminal('CANCELLED');", "        if (observingSource) { notifyRevocation(); origins.fault('REENTRANT_OBSERVATION'); return false; }\n        return terminal('CANCELLED');"]
    ]],
    ['production-content.js', '3a3911938140c2d03e311ef54c21fe9719f254253493e7fa3b5030067f4a9365', [
        ["const core = require('./chat-read-core.js');", "const core = require('./chat-read-core.js');\nconst { createOwnerTerminalLink } = require('./owner-terminal-link.cjs');"],
        ["            owner = createLiveAcquisitionOwner({ diagnostic,", "            const terminalLink = createOwnerTerminalLink({ document: hooks.document, route, port });\n            owner = createLiveAcquisitionOwner({ terminalNotice: terminalLink.producer, diagnostic,"]
    ]]
];
const mappings = [];
for (const [file, expected, edits] of specs) {
    const buffer = fs.readFileSync(path.resolve('src', file));
    if (sha(buffer) !== expected) throw Error('SOURCE_BASELINE_MISMATCH');
    const original = buffer.toString('utf8'); let candidate = original;
    for (const [before, after] of edits) {
        if (candidate.split(before).length !== 2) throw Error('NONUNIQUE_SOURCE_EDIT');
        candidate = candidate.replace(before, after);
    }
    let reverse = candidate;
    for (const [before, after] of [...edits].reverse()) {
        if (reverse.split(after).length !== 2) throw Error('NONUNIQUE_REVERSE_EDIT');
        reverse = reverse.replace(after, before);
    }
    if (reverse !== original) throw Error('UNACCOUNTED_SOURCE_DIFFERENTIAL');
    fs.writeFileSync(path.join(directory, file), candidate, { flag: 'wx' });
    mappings.push({ source: 'src/' + file, sourceSHA256: expected, candidate: file,
        candidateSHA256: sha(candidate), exactReverseToOriginal: true, edits });
}
fs.writeFileSync(path.join(directory, 'source-mapping.json'), JSON.stringify(mappings, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(mappings.map(({ source, sourceSHA256, candidateSHA256, exactReverseToOriginal }) =>
    ({ source, sourceSHA256, candidateSHA256, exactReverseToOriginal }))));
