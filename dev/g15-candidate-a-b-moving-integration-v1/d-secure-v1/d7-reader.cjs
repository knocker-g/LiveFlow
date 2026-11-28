'use strict';
const {createReader: base} = require('./d5-reader.cjs');

// Serialized inside the isolated fixed MAIN extractor. Keep this function
// self-contained and limit it to the one Host-observed Player DATA path.
function sampleLivePlayer(root, watch, target) {
    function own(receiver, key) {
        const property = Object.getOwnPropertyDescriptor(receiver, key);
        if (property && !Object.prototype.hasOwnProperty.call(property, 'value')) throw 'IS_MODE_MISSING';
        return property;
    }
    function child(receiver, key) {
        const value = own(receiver, key)?.value;
        if (value === null || typeof value !== 'object' || Array.isArray(value)) throw 'IS_MODE_MISSING';
        return value;
    }
    function optional(receiver, key, expected) {
        const property = own(receiver, key);
        if (property && property.value !== expected) throw 'IS_MODE_MISSING';
        return !!property;
    }

    const internal = child(root, '__data');
    const player = child(internal, 'playerData');
    const details = child(player, 'videoDetails');
    const microformat = child(player, 'microformat');
    const format = child(microformat, 'playerMicroformatRenderer');
    const broadcast = child(format, 'liveBroadcastDetails');
    if (own(details, 'videoId')?.value !== target ||
        own(details, 'isLive')?.value !== true ||
        own(broadcast, 'isLiveNow')?.value !== true) throw 'IS_MODE_MISSING';
    const upcoming = optional(details, 'isUpcoming', false);
    const dvr = optional(details, 'isPostLiveDvr', false);
    const liveContent = optional(details, 'isLiveContent', true);

    // The existing root.data lookup can use the one permitted inherited
    // getter. Compare an own descriptor when available, without calling that
    // getter a second time or treating an unavailable reference as verified.
    const data = own(root, 'data');
    if (data && data.value !== watch) throw 'IS_WATCH_ROOT_CHANGED';
    return [internal, player, details, microformat, format, broadcast, upcoming, dvr, liveContent, !!data];
}

function createReader(options = {}) {
    const reader = base(options);
    const id = 'src/bootstrap-extractor.js';
    let source = reader.read(id).replaceAll('\r\n', '\n');
    function edit(before, after) {
        if (source.split(before).length !== 2) throw Error('D7 extractor anchor: ' + before);
        source = source.replace(before, () => after);
    }
    // Base D5 diagnostics are enabled by the D7 builder. Keeping the same
    // correction in a diagnostics-off fixture uses that reader's normal code.
    const rejection = options.diagnostics === true ? 'IS_MODE_MISSING' : 'INVALID_SOURCE';
    const changed = options.diagnostics === true ? 'IS_WATCH_ROOT_CHANGED' : 'INVALID_SOURCE';
    const targetRead = source.split('\n').find(line => line.startsWith('        const endpoint = required(required(watch,'));
    const idRead = source.split('\n').find(line => line.startsWith('        const targetId = text(required(endpoint,'));
    if (!targetRead || !idRead) throw Error('D7 Watch target anchors missing');
    const helper = sampleLivePlayer.toString().replaceAll('IS_MODE_MISSING', rejection)
        .replaceAll('IS_WATCH_ROOT_CHANGED', changed);
    edit('    try {\n        const currentDocument = document;',
        '    ' + helper + '\n    try {\n        const currentDocument = document;');
    edit("if (!mode.present && nativeMode !== 'live' && nativeMode !== 'replay') stop('" + rejection + "');",
        `let livePlayer;
        if (!mode.present && nativeMode !== 'live' && nativeMode !== 'replay') {
            if (nativeMode !== undefined) stop('${rejection}');
            livePlayer = sampleLivePlayer(root, watch, targetId);
        }`);
    edit('        const chosen = selectContext();',
        `        const chosen = selectContext();
        if (livePlayer) {
    ${targetRead.replace('const endpoint', 'const currentEndpoint')}
    ${idRead.replace('const targetId', 'const currentTarget').replace('required(endpoint,', 'required(currentEndpoint,')}
            if (currentTarget !== targetId) stop('${changed}');
            const current = sampleLivePlayer(root, watch, targetId);
            for (let i = 0; i < livePlayer.length; i++) {
                if (livePlayer[i] !== current[i]) stop('${changed}');
            }
        }`);
    reader.virtual[id] = source;
    return reader;
}

module.exports = {createReader};
