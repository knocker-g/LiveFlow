const test = require('node:test');
const assert = require('node:assert/strict');
const { FIELDS, MAIN_ERRORS, LIMITS, utf8Bytes, validateMainResult, validateEnvelope } = require('../src/bootstrap-contract.js');

function main(client = { clientName: 'WEB' }, continuation = 'opaque') {
    return { status: 'OK', source: 'C1', targetId: 'target', mode: 'replay', continuation, context: { client } };
}
function envelope(result = main()) {
    return { version: 1, operationId: 'a'.repeat(32),
        route: { tabId: 1, frameId: 0, documentId: '01234567-89ab-cdef-0123-456789abcdef' }, result };
}
const bytes = value => Buffer.byteLength(JSON.stringify(value));
function sizedContext(size) {
    const client = {};
    for (const key of FIELDS.slice(0, 7)) client[key] = '\u0000'.repeat(500);
    // Safe raw fields, exact JSON byte size adjusted using escaped controls + ASCII.
    const remaining = size - bytes({ client }) - ',"platform":""'.length;
    client.platform = '\u0000'.repeat(Math.floor(remaining / 6)) + 'a'.repeat(remaining % 6);
    assert.equal(bytes({ client }), size);
    return client;
}

test('H5-01 exact 18 keys, canonical order, minimal context, both modes', () => {
    const client = Object.fromEntries(FIELDS.map(key => [key,
        ['clientName', 'utcOffsetMinutes', 'screenDensityFloat', 'screenHeightPoints', 'screenPixelDensity', 'screenWidthPoints'].includes(key) ? 0 : 'x']));
    for (const mode of ['live', 'replay']) {
        const input = main(Object.fromEntries(Object.entries(client).reverse())); input.mode = mode;
        const r = validateMainResult(input);
        assert.equal(r.valid, true); assert.deepEqual(Object.keys(r.value.context.client), FIELDS);
    }
    assert.equal(validateMainResult(main({ hl: 'en' })).valid, true);
});
test('H5-02/03 precise numeric, Boolean and optional wire rules', () => {
    for (const key of FIELDS) for (const value of [true, false, null, undefined, '', {}, [], () => 1, 1n, Symbol('x'), NaN, Infinity]) {
        assert.equal(validateMainResult(main({ [key]: value })).valid, false, key);
    }
    for (const key of ['clientName', 'utcOffsetMinutes']) {
        for (const value of [-Number.MAX_SAFE_INTEGER, 0, Number.MAX_SAFE_INTEGER]) assert.equal(validateMainResult(main({ [key]: value })).valid, true);
        for (const value of [0.5, Number.MAX_SAFE_INTEGER + 1]) assert.equal(validateMainResult(main({ [key]: value })).valid, false);
    }
    for (const key of ['screenHeightPoints', 'screenWidthPoints']) {
        assert.equal(validateMainResult(main({ [key]: -1 })).valid, false);
        assert.equal(validateMainResult(main({ [key]: 0.5 })).valid, false);
        assert.equal(validateMainResult(main({ [key]: 0 })).valid, true);
    }
    for (const key of ['screenDensityFloat', 'screenPixelDensity']) {
        assert.equal(validateMainResult(main({ [key]: -0 })).valid, true);
        assert.equal(validateMainResult(main({ [key]: 0.5 })).valid, true);
        assert.equal(validateMainResult(main({ [key]: -0.5 })).valid, false);
    }
});
test('C14/C15 H5-04/05/07 raw UTF8 equality and one over', () => {
    for (const [key, cap] of [['hl', LIMITS.ordinary], ['visitorData', LIMITS.visitorData]]) {
        assert.equal(validateMainResult(main({ [key]: 'x'.repeat(cap) })).valid, true);
        assert.equal(validateMainResult(main({ [key]: 'x'.repeat(cap + 1) })).code, 'FIELD_LIMIT');
        assert.equal(validateMainResult(main({ [key]: '\u0800'.repeat(Math.floor(cap / 3) + 1) })).code, 'FIELD_LIMIT');
    }
    for (const key of ['continuation', 'targetId']) {
        const input = main(); input[key] = 'x'.repeat(LIMITS[key]);
        assert.equal(validateMainResult(input).valid, true);
        input[key] += 'x'; assert.equal(validateMainResult(input).code, 'FIELD_LIMIT');
    }
});
test('C14/C15 H5-06 independent canonical Context boundary', () => {
    assert.equal(validateMainResult(main(sizedContext(24576))).valid, true);
    assert.equal(validateMainResult(main(sizedContext(24577))).code, 'CONTEXT_LIMIT');
});
test('C14/C15 H5-08 complete envelope budget includes route and escaping once', () => {
    const input = envelope(main({ hl: 'en' }, ''));
    const remaining = 65536 - bytes(input);
    input.result.continuation = '\u0000'.repeat(Math.floor(remaining / 6)) + 'a'.repeat(remaining % 6);
    assert.equal(bytes(input), 65536);
    assert.ok(utf8Bytes(input.result.continuation) < 32768);
    assert.equal(validateEnvelope(input).valid, true);
    input.result.continuation += 'a';
    assert.equal(bytes(input), 65537); assert.equal(validateEnvelope(input).code, 'DTO_LIMIT');
    input.padding = ''; assert.equal(validateEnvelope(input).code, 'INVALID_RESULT');
});
test('H5-09 exact Unicode and JSON accounting, no repair', () => {
    for (const value of ['ASCII', '\u0800', '😀', '\u0000\n"\\', 'e\u0301']) assert.equal(utf8Bytes(value), Buffer.byteLength(value));
    for (const value of ['\ud800', '\udc00', 'a\ud800z', '\ud800\ud800']) {
        assert.equal(utf8Bytes(value), null);
        assert.equal(validateMainResult(main({ hl: value })).code, 'INVALID_STRING');
        assert.equal(validateMainResult(main({ hl: 'en' }, value)).code, 'INVALID_STRING');
    }
});
test('fixed error schemas, strict private routing shape, no reflected raw values', () => {
    for (const code of MAIN_ERRORS) {
        assert.equal(validateMainResult({ status: 'ERROR', code }).valid, true);
        assert.equal(validateEnvelope(envelope({ status: 'ERROR', stage: 'MAIN', code })).valid, true);
    }
    for (const [key, value] of [['operationId', 'A'.repeat(32)], ['version', 2]]) {
        const e = envelope(); e[key] = value; assert.equal(validateEnvelope(e).valid, false);
    }
    for (const [key, value] of [['tabId', -1], ['frameId', 1], ['documentId', 'fabricated']]) {
        const e = envelope(); e.route[key] = value; assert.equal(validateEnvelope(e).valid, false);
    }
    for (const extra of ['operationId', 'route', 'message', 'stack']) {
        const input = main(); input[extra] = 'secret'; assert.equal(validateMainResult(input).valid, false);
    }
    let calls = 0;
    const input = main(); Object.defineProperty(input, 'context', { get() { calls++; throw 'private'; } });
    assert.deepEqual(validateMainResult(input), { valid: false, code: 'INVALID_RESULT' }); assert.equal(calls, 0);
    assert.deepEqual(validateMainResult(new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('private'); } })), { valid: false, code: 'INVALID_RESULT' });
});

test('private validation never coerces schema tags or serializes source hooks', () => {
    let calls = 0;
    const poison = { toString() { calls++; throw 'raw'; }, toJSON() { calls++; throw 'raw'; } };
    assert.equal(validateEnvelope(envelope({ status: 'ERROR', stage: poison, code: 'ABSENT_CONTEXT' })).valid, false);
    const input = main();
    Object.defineProperty(input.context.client, 'toJSON', { value: poison.toJSON });
    assert.equal(validateMainResult(input).valid, false);
    assert.equal(calls, 0);
    for (const [stage, codes] of Object.entries({
        COORDINATOR: ['PERMIT_DENIED', 'DOCUMENT_UNAVAILABLE', 'INJECTION_FAILED', 'RESULT_INVALID', 'RESULT_ROUTE_MISMATCH'],
        OWNER: ['INVALID_RESULT', 'FIELD_TYPE_INVALID', 'INVALID_STRING', 'FIELD_LIMIT', 'CONTEXT_LIMIT', 'DTO_LIMIT', 'CURRENTNESS_INVALID', 'DEADLINE_EXPIRED', 'DELIVERY_LOST']
    })) for (const code of codes) {
        const e = envelope({ status: 'ERROR', stage, code });
        assert.equal(validateEnvelope(e).valid, true); assert.ok(bytes(e) < 65536);
    }
    assert.equal(validateEnvelope(envelope({ status: 'ERROR', stage: 'COORDINATOR', code: 'DEADLINE_EXPIRED' })).valid, false);
});
