'use strict';

const { classifyImageUrl } = require('./image-url-gate.js');

const limits = Object.freeze({
    interval: 2000,
    window: 60000,
    starts: 30,
    bodyBytes: 65536,
    width: 128,
    height: 128,
    pixels: 16384,
    deadline: 1000,
    resources: 4,
    retainedBytes: 262144
});
// What one Document may ask of the network. A window is [ms, requests]: every span of that length, both ends included.
const network = Object.freeze({ flying: 1, interval: limits.interval, windows: Object.freeze([Object.freeze([limits.window - 1, limits.starts])]),
    total: Infinity, bytes: Infinity });

const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
const never = new Promise(() => {});
const offlineRequest = Symbol('offlineImageRequest');

// The position is the bit in the chunk record. OTHER stands for every chunk without a name here.
const chunkNames = ['IHDR', 'IDAT', 'IEND', 'sBIT', 'sRGB', 'gAMA', 'cHRM', 'pHYs', 'iCCP', 'tEXt', 'zTXt', 'iTXt',
    'bKGD', 'tIME', 'PLTE', 'tRNS', 'acTL', 'fcTL', 'fdAT', 'eXIf', 'cICP', 'sPLT', 'OTHER'];
const standardChromaticity = [31270, 32900, 64000, 33000, 30000, 60000, 15000, 6000];
const pngIntegerLimit = 0x7fffffff;

// Each rule returns the first failed condition of one accepted ancillary chunk, or an empty string.
const ancillary = {
    sBIT(data, at, length, channels) {
        if (length !== channels) return 'PNG_LENGTH_sBIT';
        for (let i = 0; i < length; i++) if (data.getUint8(at + i) < 1 || data.getUint8(at + i) > 8) return 'PNG_VALUE_sBIT';
        return '';
    },
    sRGB(data, at, length) {
        return length !== 1 ? 'PNG_LENGTH_sRGB' : data.getUint8(at) > 3 ? 'PNG_VALUE_sRGB' : '';
    },
    gAMA(data, at, length) {
        if (length !== 4) return 'PNG_LENGTH_gAMA';
        const value = data.getUint32(at);
        return value === 0 || value > pngIntegerLimit ? 'PNG_VALUE_gAMA' : '';
    },
    cHRM(data, at, length) {
        if (length !== 32) return 'PNG_LENGTH_cHRM';
        // Four x and y pairs, times 100000. Only real colours are accepted: y > 0 and x + y <= 1.
        for (let i = 0; i < 32; i += 8) {
            const x = data.getUint32(at + i), y = data.getUint32(at + i + 4);
            if (y === 0 || x + y > 100000) return 'PNG_VALUE_cHRM';
        }
        return '';
    },
    pHYs(data, at, length) {
        if (length !== 9) return 'PNG_LENGTH_pHYs';
        const x = data.getUint32(at), y = data.getUint32(at + 4);
        if (x === 0 || y === 0 || x > pngIntegerLimit || y > pngIntegerLimit || data.getUint8(at + 8) > 1) return 'PNG_VALUE_pHYs';
        // Pixels that are not square could change the shown size.
        return x === y ? '' : 'PNG_ASPECT_pHYs';
    }
};

// One walk decides and describes. It stops at the first boundary that cannot be trusted.
// `detail` is the first failed condition. Only PNG_ACCEPTED may be decoded.
// `palette` admits 8-bit palette files, for member emoji only. Their indexes are left to the decoder of the browser.
function inspectPng(bytes, palette = false) {
    const out = { type: 'PNG', detail: '', width: 0, height: 0, color: 0, depth: 0, chunks: 0, refused: 0, complete: false };
    const fail = code => { out.detail ||= code; };
    if (bytes.length < 33 || !pngSignature.every((value, i) => bytes[i] === value)) { fail('PNG_HEADER'); return out; }
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (data.getUint32(8) !== 13 || data.getUint32(12) !== 0x49484452) { fail('PNG_HEADER'); return out; } // IHDR
    out.width = data.getUint32(16);
    out.height = data.getUint32(20);
    out.depth = bytes[24];
    out.color = bytes[25];
    out.chunks = 1;
    if (!out.width || !out.height || out.width > limits.width || out.height > limits.height ||
        out.width * out.height > limits.pixels) fail('PNG_DIMENSIONS');
    if (out.depth !== 8 || (out.color !== 2 && out.color !== 6 && !(palette && out.color === 3))) fail('PNG_COLOR');
    if (bytes[26] !== 0 || bytes[27] !== 0) fail('PNG_HEADER');
    if (bytes[28] !== 0) fail('PNG_INTERLACED');

    const positions = {};
    let dataState = 'BEFORE', hasData = false, offset = 33;
    while (offset + 12 <= bytes.length) {
        const length = data.getUint32(offset);
        if (length > bytes.length - offset - 12) break;
        const name = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
        const known = chunkNames.indexOf(name), bit = known < 0 || name === 'OTHER' ? chunkNames.length - 1 : known;
        const seen = (out.chunks >>> bit) & 1;
        out.chunks |= 1 << bit;
        const sum = () => data.getUint32(offset + 8 + length) === crc32(bytes, offset + 4, offset + 8 + length);
        if (name === 'IDAT') {
            if (out.color === 3 && !out.palette) fail('PNG_NO_PLTE');
            if (dataState === 'AFTER') fail('PNG_DATA_SPLIT');
            dataState = 'IN';
            if (length > 0) hasData = true;
        } else {
            if (dataState === 'IN') dataState = 'AFTER';
            if (name === 'IEND') {
                offset += length + 12;
                if (length !== 0) fail('PNG_END');
                if (!hasData) fail('PNG_NO_DATA');
                if (offset !== bytes.length) fail('PNG_TRAILING');
                else out.complete = true;
                break;
            }
            if (palette && out.color === 3 && name === 'PLTE') {
                // One palette before the data: 1 to 256 colours of three bytes.
                if (seen) fail('PNG_DUPLICATE_PLTE');
                if (dataState !== 'BEFORE') fail('PNG_ORDER_PLTE');
                if (length === 0 || length % 3 !== 0 || length > 768) fail('PNG_LENGTH_PLTE');
                if (!sum()) fail('PNG_CRC_PLTE');
                out.palette = length / 3;
            } else if (palette && out.color === 3 && name === 'tRNS') {
                // At most one alpha for each colour, after the palette and before the data.
                if (seen) fail('PNG_DUPLICATE_tRNS');
                if (dataState !== 'BEFORE' || !out.palette) fail('PNG_ORDER_tRNS');
                if (length === 0 || length > (out.palette || 0)) fail('PNG_LENGTH_tRNS');
                if (!sum()) fail('PNG_CRC_tRNS');
            } else if (Object.hasOwn(ancillary, name)) {
                if (out.color === 3 && out.palette && ['sBIT', 'sRGB', 'gAMA', 'cHRM'].includes(name)) fail('PNG_ORDER_' + name);
                if (seen) fail('PNG_DUPLICATE_' + name);
                if (dataState !== 'BEFORE') fail('PNG_ORDER_' + name);
                fail(ancillary[name](data, offset + 8, length, out.color === 6 ? 4 : 3));
                positions[name] ??= offset + 8;
            } else {
                out.refused |= 1 << bit;
                fail('PNG_CHUNK_' + chunkNames[bit]);
            }
        }
        offset += length + 12;
    }
    if (!out.complete) fail('PNG_TRUNCATED');
    // sRGB names the colour space. Other values next to it must say the same.
    if (!out.detail && positions.sRGB !== undefined &&
        (positions.gAMA !== undefined && data.getUint32(positions.gAMA) !== 45455 ||
         positions.cHRM !== undefined && standardChromaticity.some((value, i) => data.getUint32(positions.cHRM + i * 4) !== value))) {
        fail('PNG_COLOR_CONFLICT');
    }
    out.detail ||= 'PNG_ACCEPTED';
    return out;
}

// Two compressed notes, text and a colour profile, may be left out of a still emoji file. They are never expanded.
// The rest keeps every byte and its order, and the result must pass the walk above from the start.
const removable = ['zTXt', 'iCCP'];
const removableBits = removable.reduce((bits, name) => bits | 1 << chunkNames.indexOf(name), 0);
let crcTable = null;
function crc32(bytes, from, to) {
    crcTable ??= Uint32Array.from({ length: 256 }, (_, n) => {
        for (let k = 0; k < 8; k++) n = n & 1 ? n >>> 1 ^ 0xedb88320 : n >>> 1;
        return n;
    });
    let crc = 0xffffffff;
    for (let i = from; i < to; i++) crc = crcTable[(crc ^ bytes[i]) & 255] ^ crc >>> 8;
    return (crc ^ 0xffffffff) >>> 0;
}
// `body` is the walk of these same bytes. Null means that the file has another problem or nothing to leave out.
function rebuildPng(bytes, body) {
    if (body.type !== 'PNG' || !body.complete || !body.refused || body.refused & ~removableBits) return null;
    const out = { detail: '', bytes: null, body: null, removed: 0, dropped: 0 };
    const fail = code => { out.detail ||= code; };
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), kept = [[0, 8]];
    const seen = name => body.chunks >>> chunkNames.indexOf(name) & 1;
    let dataState = 'BEFORE', profiles = 0;
    for (let at = 8; at < bytes.length;) {
        const length = data.getUint32(at), end = at + length + 12, name = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
        if (data.getUint32(end - 4) !== crc32(bytes, at + 4, end - 4)) fail('PNG_REBUILD_CRC');
        if (name === 'IDAT') {
            if (dataState === 'AFTER') fail('PNG_REBUILD_SPLIT');
            dataState = 'IN';
        } else if (dataState === 'IN') dataState = 'AFTER';
        if (removable.includes(name)) {
            // A name of 1 to 79 bytes, its end, method 0 and at least one byte of data.
            const mark = bytes.subarray(at + 8, at + 8 + Math.min(length, 80)).indexOf(0);
            if (mark < 1 || length < mark + 3 || bytes[at + 9 + mark] !== 0) fail('PNG_REBUILD_FORM');
            if (name === 'iCCP' && (++profiles > 1 || dataState !== 'BEFORE')) fail('PNG_REBUILD_ORDER');
            out.removed++;
            out.dropped += end - at;
        } else if (kept.at(-1)[1] === at) kept.at(-1)[1] = end;
        else kept.push([at, end]);
        at = end;
    }
    if (seen('iCCP') && seen('sRGB')) fail('PNG_REBUILD_COLOR');
    if (out.detail) return out;
    const copy = new Uint8Array(bytes.length - out.dropped);
    let size = 0;
    for (const [from, to] of kept) { copy.set(bytes.subarray(from, to), size); size += to - from; }
    const again = inspectPng(copy, true);
    if (again.detail !== 'PNG_ACCEPTED') { fail('PNG_REBUILD_REFUSED'); out.body = again; return out; }
    out.detail = 'PNG_REBUILT_' + removable.filter(seen).join('_');
    out.bytes = copy;
    out.body = again;
    return out;
}


// The position is the bit in the segment record of a JPEG file.
const jpegSegments = ['JFIF', 'EXIF', 'ICC', 'ADOBE', 'DQT', 'DHT', 'DRI', 'SOF0', 'SOF2', 'SOS', 'EOI', 'COM', 'APP', 'SOF', 'OTHER'];
const jpegScanLimit = 64;

// Structure only: the browser decodes. Every accepted file has one 8 bit frame of a known size, tables and scans that
// refer to each other, upright orientation and nothing after its end. `detail` is the first failed condition.
function inspectJpeg(bytes) {
    const out = { type: 'JPEG', detail: '', width: 0, height: 0, color: 0, depth: 0, chunks: 0, refused: 0, complete: false };
    const fail = code => { out.detail ||= code; };
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const text = (at, value) => at + value.length <= bytes.length && [...value].every((c, i) => bytes[at + i] === c.charCodeAt(0));
    const quantization = new Set(), huffman = new Set(), scanned = new Set();
    let frame = null, scans = 0, restart = false, profile = '', transform = -1, offset = 2;

    // Only the orientation matters here. Any other value would turn the picture.
    function exif(at, end) {
        const little = text(at, 'II'), u16 = p => data.getUint16(p, little), u32 = p => data.getUint32(p, little);
        if (end - at < 14 || !little && !text(at, 'MM') || u16(at + 2) !== 42) return 'JPEG_EXIF';
        const table = at + u32(at + 4);
        if (table < at + 8 || table + 2 > end || table + 2 + u16(table) * 12 > end) return 'JPEG_EXIF';
        for (let p = table + 2, n = u16(table); n > 0; n--, p += 12) {
            if (u16(p) === 0x0112 && (u16(p + 2) !== 3 || u32(p + 4) !== 1 || u16(p + 8) !== 1)) return 'JPEG_ORIENTATION';
        }
        return '';
    }
    function tables(marker, at, end) {
        while (at < end) {
            const high = bytes[at] >> 4, low = bytes[at] & 15;
            let size;
            if (marker === 0xdb) {
                if (high > 1 || low > 3) return false;
                size = 65 + 64 * high;
                quantization.add(low);
            } else {
                if (high > 1 || low > 3 || at + 17 > end) return false;
                size = 17 + bytes.subarray(at + 1, at + 17).reduce((sum, n) => sum + n, 0);
                if (size > 17 + 256) return false;
                huffman.add(bytes[at]);
            }
            at += size;
        }
        return at === end;
    }
    function readFrame(at, length, progressive) {
        if (frame) return 'JPEG_FRAME';
        if (length < 8 || length !== 8 + 3 * bytes[at + 5]) return 'JPEG_LENGTH';
        out.depth = bytes[at];
        out.height = data.getUint16(at + 1);
        out.width = data.getUint16(at + 3);
        out.color = bytes[at + 5];
        frame = { progressive, parts: new Map() };
        if (out.depth !== 8) return 'JPEG_PRECISION';
        if (out.color !== 1 && out.color !== 3) return 'JPEG_COMPONENTS';
        for (let i = 0, p = at + 6; i < out.color; i++, p += 3) {
            const across = bytes[p + 1] >> 4, down = bytes[p + 1] & 15;
            if (frame.parts.has(bytes[p]) || across < 1 || across > 2 || down < 1 || down > 2 || bytes[p + 2] > 3) return 'JPEG_COMPONENTS';
            frame.parts.set(bytes[p], { blocks: across * down, table: bytes[p + 2] });
        }
        return !out.width || !out.height || out.width > limits.width || out.height > limits.height ||
            out.width * out.height > limits.pixels ? 'JPEG_DIMENSIONS' : '';
    }
    function readScan(at, length) {
        const count = bytes[at], tail = at + 1 + count * 2;
        if (length < 8 || length !== 6 + 2 * count) return 'JPEG_LENGTH';
        if (!frame || ++scans > jpegScanLimit || count < 1 || count > frame.parts.size) return 'JPEG_SCAN';
        const from = bytes[tail], to = bytes[tail + 1], high = bytes[tail + 2] >> 4, low = bytes[tail + 2] & 15;
        if (frame.progressive ? from > to || to > 63 || (from === 0) !== (to === 0) || from > 0 && count > 1 || low > 13 || high !== 0 && high !== low + 1
            : from !== 0 || to !== 63 || high || low) return 'JPEG_SCAN';
        const used = new Set();
        let blocks = 0;
        for (let i = 0; i < count; i++) {
            const id = bytes[at + 1 + i * 2], choice = bytes[at + 2 + i * 2], part = frame.parts.get(id);
            if (!part || used.has(id) || !frame.progressive && scanned.has(id)) return 'JPEG_SCAN';
            if ((choice >> 4) > (frame.progressive ? 3 : 1) || (choice & 15) > (frame.progressive ? 3 : 1) || !quantization.has(part.table) ||
                from === 0 && high === 0 && !huffman.has(choice >> 4) || to > 0 && !huffman.has(0x10 | choice & 15)) return 'JPEG_TABLE';
            used.add(id);
            blocks += part.blocks;
        }
        if (count > 1 && blocks > 10) return 'JPEG_SCAN';
        for (const id of used) if (from === 0) scanned.add(id);
        return '';
    }

    while (offset + 2 <= bytes.length) {
        const marker = bytes[offset + 1];
        // Fill bytes, stand-alone markers and stray data outside a scan are ambiguous here.
        if (bytes[offset] !== 0xff || marker < 0xc0 || marker === 0xff || marker >= 0xd0 && marker <= 0xd8) { fail('JPEG_MARKER'); break; }
        if (marker === 0xd9) {
            out.chunks |= 1 << jpegSegments.indexOf('EOI');
            if (offset + 2 !== bytes.length) fail('JPEG_TRAILING');
            else out.complete = true;
            if (!frame || scanned.size !== frame.parts.size) fail('JPEG_NO_DATA');
            break;
        }
        if (offset + 4 > bytes.length) break;
        const length = data.getUint16(offset + 2), at = offset + 4, end = offset + 2 + length;
        if (length < 2) { fail('JPEG_LENGTH'); break; }
        if (end > bytes.length) break;
        let name = 'OTHER', problem = '';
        if (marker === 0xe0 && text(at, 'JFIF\0')) {
            name = 'JFIF';
            if (length !== 16 || bytes[at + 5] !== 1 || bytes[at + 7] > 2 || bytes[at + 12] || bytes[at + 13]) problem = 'JPEG_JFIF';
        } else if (marker === 0xe1 && text(at, 'Exif\0\0')) {
            name = 'EXIF';
            problem = exif(at + 6, end);
        } else if (marker === 0xe2 && text(at, 'ICC_PROFILE\0')) {
            name = 'ICC';
            profile = text(at + 30, 'RGB ') ? 'RGB' : text(at + 30, 'GRAY') ? 'GRAY' : 'OTHER';
            if (end - at < 14 + 132 || bytes[at + 12] !== 1 || bytes[at + 13] !== 1 || data.getUint32(at + 14) !== end - at - 14 ||
                !text(at + 50, 'acsp')) problem = 'JPEG_ICC';
        } else if (marker === 0xee && text(at, 'Adobe') && length === 14) {
            name = 'ADOBE';
            transform = bytes[at + 11];
        } else if (marker === 0xdb || marker === 0xc4) {
            name = marker === 0xdb ? 'DQT' : 'DHT';
            if (at === end || !tables(marker, at, end)) problem = 'JPEG_TABLE';
        } else if (marker === 0xdd) {
            name = 'DRI';
            if (length !== 4) problem = 'JPEG_LENGTH';
            else restart = data.getUint16(at) > 0;
        } else if (marker === 0xc0 || marker === 0xc2) {
            name = marker === 0xc0 ? 'SOF0' : 'SOF2';
            problem = readFrame(at, length, marker === 0xc2);
        } else if (marker === 0xda) {
            name = 'SOS';
            problem = readScan(at, length);
        } else if (marker === 0xfe) name = 'COM';
        else if (marker >= 0xe0 && marker <= 0xef) name = 'APP';
        else if (marker < 0xd0 && marker !== 0xc8 && marker !== 0xcc) name = 'SOF';
        const bit = 1 << jpegSegments.indexOf(name);
        if (['JFIF', 'EXIF', 'ICC', 'ADOBE'].includes(name)) {
            if (out.chunks & bit) fail('JPEG_DUPLICATE');
            if (frame) fail('JPEG_ORDER');
        }
        out.chunks |= bit;
        if (['COM', 'APP', 'SOF', 'OTHER'].includes(name)) {
            out.refused |= bit;
            fail('JPEG_SEGMENT_' + name);
        }
        if (problem) fail(problem);
        offset = end;
        if (name !== 'SOS') continue;
        const begin = offset;
        for (; offset + 2 <= bytes.length; offset++) {
            if (bytes[offset] !== 0xff) continue;
            const next = bytes[offset + 1];
            if (next >= 0xd0 && next <= 0xd7) { if (!restart) fail('JPEG_RESTART'); } else if (next !== 0) break;
            offset++;
        }
        if (offset === begin) fail('JPEG_NO_DATA');
    }
    if (!out.complete) fail('JPEG_TRUNCATED');
    if (profile && profile !== (out.color === 1 ? 'GRAY' : 'RGB')) fail('JPEG_ICC');
    // Three parts are read as YCbCr. Another stated meaning is refused.
    if (transform >= 0 && transform !== 1 && !(out.color === 1 && transform === 0)) fail('JPEG_ADOBE');
    out.detail ||= 'JPEG_ACCEPTED';
    return out;
}

// JPEG was only seen for user icons. An emoji needs transparency and stays PNG.
const acceptedTypes = { AVATAR: ['PNG', 'JPEG'], CUSTOM_EMOJI: ['PNG'] };

const rasterTypes = { 'image/png': 'PNG', 'image/jpeg': 'JPEG', 'image/webp': 'WEBP', 'image/gif': 'GIF', 'image/svg+xml': 'SVG' };

// The first failed condition, or an empty string.
function responseProblem(response, url) {
    try {
        if (response.type !== 'cors') return 'RESPONSE_TYPE';
        if (response.ok !== true || response.status !== 200) return 'RESPONSE_STATUS';
        if (response.redirected !== false) return 'RESPONSE_REDIRECTED';
        if (response.url !== url) return 'RESPONSE_URL';
        return ['PNG', 'JPEG'].includes(declaredType(response)) ? '' : 'RESPONSE_MIME';
    } catch {
        return 'RESPONSE_UNREADABLE';
    }
}

function declaredType(response) {
    try {
        const type = response.headers.get('content-type');
        return typeof type !== 'string' ? 'MISSING' : Object.hasOwn(rasterTypes, type) ? rasterTypes[type] : 'OTHER';
    } catch {
        return 'MISSING';
    }
}

// Names the colour form of a PNG header, so that a refused one can be told apart.
const pngColors = { 0: ['GRAY', [1, 2, 4, 8, 16]], 2: ['RGB', [8, 16]], 3: ['PALETTE', [1, 2, 4, 8]], 4: ['GRAY_ALPHA', [8, 16]], 6: ['RGBA', [8, 16]] };
function colorForm({ type, color, depth, chunks }) {
    if (type !== 'PNG') return 'NONE';
    const [name, depths] = pngColors[color] ?? ['', []];
    return !depths.includes(depth) ? 'COLOR_INVALID' : `COLOR_${name}_${depth}` + (chunks >>> chunkNames.indexOf('tRNS') & 1 ? '_TRNS' : '');
}
const colorForms = ['COLOR_INVALID', ...Object.values(pngColors).flatMap(([name, depths]) => depths.flatMap(depth => [`COLOR_${name}_${depth}`, `COLOR_${name}_${depth}_TRNS`]))];

// Names the real format. Formats other than PNG and JPEG are never decoded.
function describeBody(bytes, palette = false) {
    const at = (offset, ...values) => values.every((value, i) => bytes[offset + i] === value);
    const other = type => ({ type, detail: 'FORMAT_' + type, width: 0, height: 0, color: 0, depth: 0, chunks: 0, refused: 0, complete: false });
    if (at(0, 0xff, 0xd8, 0xff)) return inspectJpeg(bytes);
    if (at(0, 0x47, 0x49, 0x46, 0x38)) return other('GIF');
    if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return other('WEBP');
    return at(0, ...pngSignature) ? inspectPng(bytes, palette) : other('OTHER');
}

async function readBody(response, url, attempt) {
    const problem = responseProblem(response, url);
    // A known raster type outside the profile is read under the same limits to be classified. It is never decoded.
    const allowed = !problem || problem === 'RESPONSE_MIME' && ['WEBP', 'GIF'].includes(declaredType(response));
    const failure = code => { attempt.fail(code); return { code }; };
    let body;
    try { body = response?.body; } catch { failure('NO_STREAM'); await never; }
    if (!body) return failure(allowed ? 'NO_STREAM' : problem);

    let reader;
    try {
        reader = body.getReader();
    } catch {
        // No reader was acquired. Treat a failed unlocked cancellation as unknown.
        const outcome = failure(allowed ? 'NO_STREAM' : problem);
        try { await body.cancel(); } catch { await never; }
        return outcome;
    }
    // Track reader terminal independently of local read and cancel promises.
    if (!reader || typeof reader.cancel !== 'function' || typeof reader.releaseLock !== 'function') {
        failure('NO_STREAM');
        try { await reader?.cancel?.(); } catch { /* Malformed reader has no settlement proof. */ }
        await never;
    }
    let closed;
    try { closed = reader.closed; } catch { /* Treat terminal as unobservable. */ }
    const terminal = closed && typeof closed.then === 'function'
        ? Promise.resolve(closed).then(() => true, () => true) : never;
    let buffer;
    let cancellation;
    let eof = false;
    let size = 0;
    function cancelRead() {
        buffer = undefined;
        cancellation ??= Promise.resolve().then(() => reader.cancel()).then(() => true, () => false);
    }
    attempt.cancelRead = cancelRead;

    try {
        if (!allowed) return failure(problem);
        if (!attempt.valid) return { code: 'STALE' };
        buffer = new Uint8Array(limits.bodyBytes);
        while (attempt.check()) {
            const result = await reader.read();
            if (!attempt.check()) return { code: 'STALE' };
            if (result?.done === true) {
                eof = true;
                attempt.complete = true;
                return size ? { bytes: buffer.slice(0, size), problem, declared: declaredType(response) } : { code: 'EMPTY_BODY' };
            }
            if (result?.done !== false || !(result.value instanceof Uint8Array) || result.value.byteLength === 0) {
                return failure('BODY_CHUNK');
            }
            attempt.delivered += result.value.byteLength;
            if (result.value.byteLength > limits.bodyBytes - size) return failure('BODY_LIMIT');
            buffer.set(result.value, size);
            size += result.value.byteLength;
        }
        return { code: 'STALE' };
    } catch {
        return failure('BODY_READ');
    } finally {
        buffer = undefined;
        if (!eof || cancellation) {
            if (!cancellation) cancelRead();
            if (!(await cancellation) && !eof) await terminal;
        }
        attempt.cancelRead = null;
        // A failed lock release cannot be treated as reusable local capacity.
        try { reader.releaseLock(); } catch { await never; }
    }
}

// `retention` is one pool for both kinds, or one for each kind. `net` may replace the network limits. Every other limit is fixed.
// Instantiate once per exact Document. The isolated runner injects only fake
// adapters and the original P3-B private lookup. No adapter is auto-discovered.
// inspect must be supplied by the existing private owner/presentation boundary.
function createImageHelper(document, dependencies) {
    const { getImageCandidate, inspect, transport, now, setDeadline, clearDeadline,
        makeAbortController, createObjectURL, revokeObjectURL, decode, attach, diagnose, observe, spend, freed, retention = limits, net = network } = dependencies;
    const starts = [];
    const longest = Math.max(...net.windows.map(([span]) => span));
    const started = Symbol('imageAttemptStarted');
    let previousTime = -1;
    // Open attempts. Each holds its place and its whole byte reservation until its end is proven.
    const flights = new Set();
    const shared = { resources: 0, bytes: 0, flying: 0, limit: retention };
    const pools = retention.AVATAR ? { AVATAR: { ...shared, limit: retention.AVATAR }, CUSTOM_EMOJI: { ...shared, limit: retention.CUSTOM_EMOJI } }
        : { AVATAR: shared, CUSTOM_EMOJI: shared };
    const pooled = name => [...new Set(Object.values(pools))].reduce((sum, pool) => sum + pool[name], 0);
    // `charged` is what counts against the limit. Without a proven end it is the whole reservation.
    const used = { total: 0, charged: 0, delivered: 0, peakFlying: 0, peaks: net.windows.map(() => 0) };

    function time() {
        let value;
        try { value = now(); } catch { return undefined; }
        if (!Number.isSafeInteger(value) || value < 0 || value < previousTime ||
            value > Number.MAX_SAFE_INTEGER - limits.deadline) return undefined;
        previousTime = value;
        return value;
    }
    function note(code) {
        try { diagnose?.(code); } catch { /* Image diagnostics are optional. */ }
    }
    // Fixed words and bounded numbers only.
    function see(record, step, detail, a = 0, b = 0) {
        try { observe?.(record, step, detail, a, b); } catch { /* Image diagnostics are optional. */ }
    }
    function admission(record, kind) {
        if (!record || (kind !== 'AVATAR' && kind !== 'CUSTOM_EMOJI')) return null;
        try {
            const checked = inspect(record, kind);
            if (!checked || checked.document !== document || checked.record !== record || !checked.route ||
                checked.kind !== kind || checked.accepted !== true || checked.current !== true ||
                checked.active !== true || checked.launchConfirmed !== true ||
                checked.settingsAllowed !== true || checked.endpointQualified !== true) return null;
            const url = getImageCandidate(checked.source, kind);
            if (!classifyImageUrl(kind, url).startsWith('MATCH_')) return null;
            return { route: checked.route, source: checked.source, url };
        } catch {
            return null;
        }
    }
    function reject(code) {
        note(code);
        return Object.freeze({ done: Promise.resolve(code), invalidate() {}, present() { return false; } });
    }
    // The first reason that prevents a request now. It reserves and spends nothing.
    function refusal(record, kind) {
        if (!admission(record, kind)) return 'ADMISSION';
        if (Object.hasOwn(record, started)) return 'SPENT';
        return capacity(kind).code;
    }
    const within = (at, span) => { let n = 0; for (let i = starts.length - 1; i >= 0 && at - starts[i] <= span; i--) n++; return n; };
    // The limits alone, for any image of this kind. `wait` is the time until a full window has room again.
    function capacity(kind) {
        const no = (code, wait = 0) => ({ code, wait });
        if (used.total >= net.total || used.charged + flights.size * limits.bodyBytes + limits.bodyBytes > net.bytes) return no('BUDGET');
        if (flights.size >= net.flying) return no('BUSY');
        const at = time();
        if (at === undefined) return no('CLOCK');
        while (starts.length && at - starts[0] > longest) starts.shift();
        let wait = starts.length ? net.interval - (at - starts.at(-1)) : 0;
        for (const [span, count] of net.windows) if (starts.length >= count && at - starts.at(-count) <= span) wait = Math.max(wait, starts.at(-count) + span + 1 - at);
        if (wait > 0) return no('RATE', wait);
        const pool = pools[kind];
        return no(pool.resources + pool.flying >= pool.limit.resources ||
            pool.bytes + (pool.flying + 1) * limits.bodyBytes > pool.limit.retainedBytes ? 'RETENTION' : '');
    }
    function start(record, kind) {
        const refused = refusal(record, kind);
        if (refused) return reject(refused);
        const bound = admission(record, kind), startAt = previousTime;
        if (!bound) return reject('ADMISSION');
        let controller;
        try { controller = makeAbortController(); } catch { return reject('CONTROL'); }
        const attempt = { valid: true, cancelRead: null, fail: invalidate, check: currentBeforeDeadline, delivered: 0, complete: false, sent: false };
        const pool = pools[kind];
        let settle;
        const done = new Promise(resolve => { settle = resolve; });
        let complete = false;
        let timer;
        let resource = null;
        let resourceReady = false;
        let presented = false;
        let released = false, overdue;
        // The place of this request is free once. A request that was ended but whose end can not be proven (a body or a decode that
        // never answers) frees its place a deadline later. It keeps the charge of a whole file.
        function release() {
            if (released) return;
            released = true;
            if (overdue !== undefined) { try { clearDeadline(overdue); } catch { /* It does nothing any more. */ } }
            flights.delete(attempt);
            pool.flying--;
            used.delivered += attempt.delivered;
            if (attempt.sent) used.charged += attempt.complete ? attempt.delivered : Math.max(limits.bodyBytes, attempt.delivered);
            try { freed?.(); } catch { /* The place is free in any case. */ }
        }
        flights.add(attempt);
        pool.flying++;
        used.peakFlying = Math.max(used.peakFlying, flights.size);

        function matchesCurrent() {
            const current = admission(record, kind);
            return current?.route === bound.route && current.source === bound.source && current.url === bound.url;
        }
        function completeOnce(code) {
            if (complete) return;
            complete = true;
            settle(code);
            note(code);
        }
        function dispose() {
            if (!resource) return;
            const { url, size } = resource;
            resource = null;
            if (url !== null) {
                // Retain the charge if the underlying release throws.
                try { revokeObjectURL(url); } catch { note('RELEASE_UNKNOWN'); see(record, 'RELEASED', 'RELEASE_UNKNOWN', pooled('resources')); return; }
            }
            pool.resources--;
            pool.bytes -= size;
            if (url !== null) see(record, 'RELEASED', 'RELEASE_OK', pooled('resources'));
        }
        function invalidate(code = 'STALE') {
            if (!attempt.valid) return;
            attempt.valid = false;
            try { controller.abort(); } catch { /* No local settlement is inferred. */ }
            attempt.cancelRead?.();
            dispose();
            completeOnce(code);
            if (!released && overdue === undefined) { try { overdue = setDeadline(() => { note('OVERDUE'); release(); }, limits.deadline); } catch { /* The end itself still frees it. */ } }
        }
        function currentBeforeDeadline() {
            if (!attempt.valid) return false;
            const stamp = time();
            if (stamp === undefined || stamp >= startAt + limits.deadline) {
                invalidate(stamp === undefined ? 'CLOCK' : 'DEADLINE');
                return false;
            }
            if (!matchesCurrent()) {
                invalidate();
                return false;
            }
            return true;
        }
        function present() {
            if (!attempt.valid || !resourceReady || presented) return false;
            if (!matchesCurrent()) {
                invalidate();
                return false;
            }
            presented = true;
            try {
                if (attach(record, resource.url) === true) return attempt.valid;
            } catch { /* Keep image-only fallback. */ }
            invalidate('ATTACH_FAILED');
            note('ATTACH_FAILED');
            return false;
        }

        // The URL goes, the checked data and its charge stay. False means that nothing changed.
        function park() {
            if (!attempt.valid || !resourceReady || !resource || resource.url === null) return false;
            const { url } = resource;
            resource.url = null;
            // An unclear release ends this image. Its charge stays.
            try { revokeObjectURL(url); } catch { resource = null; note('RELEASE_UNKNOWN'); see(record, 'RELEASED', 'RELEASE_UNKNOWN', pooled('resources')); invalidate(); return false; }
            see(record, 'RELEASED', 'RELEASE_PARKED', pooled('resources'));
            return true;
        }
        // A new URL for the parked data. It asks nothing of the network and grants nothing.
        function renew(make) {
            if (!attempt.valid || !resourceReady || !resource || resource.url !== null) return null;
            let url;
            try { url = make(); } catch { /* Keep null. */ }
            if (typeof url !== 'string' || !url.startsWith('blob:')) return null;
            resource.url = url;
            return url;
        }

        async function acquire() {
            try {
                timer = setDeadline(() => invalidate('DEADLINE'), limits.deadline);
                if (!currentBeforeDeadline()) return;
                const dispatchAt = time();
                if (dispatchAt === undefined || dispatchAt >= startAt + limits.deadline) {
                    invalidate(dispatchAt === undefined ? 'CLOCK' : 'DEADLINE');
                    return;
                }
                // Runs in the same step as start. Nothing can come between this and the request.
                if (spend && spend(record, kind) !== true) { invalidate('LIMIT'); return; }
                Object.defineProperty(record, started, { value: true });
                starts.push(dispatchAt);
                attempt.sent = true;
                used.total++;
                net.windows.forEach(([span], i) => { used.peaks[i] = Math.max(used.peaks[i], within(dispatchAt, span)); });
                see(record, 'FETCH_STARTED', 'NONE');
                let response;
                try {
                    // The opaque first argument is not a Fetch RequestInfo.
                    response = await transport(offlineRequest, { method: 'GET', mode: 'cors',
                        credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
                        signal: controller.signal }, bound.url);
                } catch {
                    invalidate('FETCH_FAILED');
                    return;
                }
                let status = 0;
                try { status = Number.isSafeInteger(response.status) ? response.status : 0; } catch { /* Keep zero. */ }
                see(record, 'RESPONSE_RECEIVED', responseProblem(response, bound.url) || 'RESPONSE_OK', status, (time() ?? startAt) - startAt);
                see(record, 'FORMAT', 'DECLARED_' + declaredType(response));
                // A late response is still locally disposed by readBody.
                currentBeforeDeadline();
                const result = await readBody(response, bound.url, attempt);
                if (!currentBeforeDeadline()) return;
                if (!result.bytes) {
                    invalidate(result.code);
                    return;
                }
                let body = describeBody(result.bytes, kind === 'CUSTOM_EMOJI');
                // The declared type, the real type and the kind must agree.
                if (body.detail.endsWith('_ACCEPTED') && !acceptedTypes[kind].includes(body.type)) body.detail = 'JPEG_KIND';
                else if (body.detail.endsWith('_ACCEPTED') && body.type !== result.declared) body.detail = 'FORMAT_MISMATCH';
                see(record, 'BYTES', 'NONE', result.bytes.length);
                see(record, 'FORMAT', body.detail);
                if (body.chunks) {
                    see(record, 'COLOR', colorForm(body), body.color, body.depth);
                    see(record, 'CHUNKS', (body.type === 'JPEG' ? 'SEGMENTS_' : 'CHUNKS_') + (body.complete ? 'COMPLETE' : 'PARTIAL'), body.chunks, body.refused);
                }
                // Seen only in emoji files. From here on only the checked copy is used, or nothing.
                const rebuilt = kind === 'CUSTOM_EMOJI' && !result.problem && result.declared === 'PNG' ? rebuildPng(result.bytes, body) : null;
                if (rebuilt) {
                    see(record, 'REBUILD', rebuilt.detail, rebuilt.removed, rebuilt.dropped);
                    result.bytes = rebuilt.bytes;
                    if (rebuilt.body) { body = rebuilt.body; see(record, 'FORMAT', body.detail); }
                    if (!result.bytes) { invalidate('FORMAT'); return; }
                }
                see(record, 'DIMENSIONS', body.width ? 'NONE' : 'UNKNOWN', Math.min(body.width, 1e7), Math.min(body.height, 1e7));
                if (result.problem || !body.detail.endsWith('_ACCEPTED')) {
                    invalidate('FORMAT');
                    return;
                }
                if (pool.resources >= pool.limit.resources || result.bytes.length > pool.limit.retainedBytes - pool.bytes) {
                    invalidate('RETENTION');
                    return;
                }
                const size = result.bytes.length;
                resource = { url: null, size };
                pool.resources++;
                pool.bytes += size;
                const localUrl = createObjectURL(result.bytes, body.type, record);
                result.bytes = null;
                if (typeof localUrl !== 'string' || !localUrl.startsWith('blob:')) {
                    invalidate('OBJECT_URL');
                    return;
                }
                // A synchronous adapter invalidation might have already released the reserve.
                if (!resource) {
                    try { revokeObjectURL(localUrl); } catch {
                        pool.resources++; pool.bytes += size; note('RELEASE_UNKNOWN');
                    }
                    return;
                }
                resource.url = localUrl;
                if (!currentBeforeDeadline()) return;
                let decoded;
                try { decoded = await decode(localUrl, controller.signal, body, record); } catch { decoded = false; }
                if (!currentBeforeDeadline()) return;
                see(record, 'DECODE', decoded === true ? 'DECODE_OK' : 'DECODE_FAILED', 0, (time() ?? startAt) - startAt);
                if (decoded !== true) {
                    invalidate('DECODE');
                    return;
                }
                resourceReady = true;
                completeOnce('READY');
            } catch {
                invalidate('CONTROL');
            } finally {
                if (timer !== undefined) {
                    try { clearDeadline(timer); } catch { /* No periodic task is scheduled. */ }
                }
                release();
            }
        }

        void acquire();
        return Object.freeze({ done, invalidate: () => invalidate(), present, park, renew });
    }

    return Object.freeze({ start, refusal, capacity, state: () => Object.freeze({ occupied: flights.size > 0,
        retained: pooled('resources'), retainedBytes: pooled('bytes'), trackedStarts: starts.length }),
    usage: () => Object.freeze({ ...used, peaks: [...used.peaks], flying: flights.size, reserved: flights.size * limits.bodyBytes,
        kept: Object.fromEntries(Object.entries(pools).map(([kind, pool]) => [kind, { images: pool.resources, bytes: pool.bytes }])) }) });
}

module.exports = {createImageHelper, chunkNames, limits};
