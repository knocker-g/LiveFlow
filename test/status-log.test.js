const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { create, startWord } = require('../src/status-log.js');

test('only listed words are written, each once in a row, and never more than forty lines', () => {
    const lines = [], log = create({ console: { info: (...parts) => lines.push(parts) } });
    for (const word of ['https://www.youtube.com/watch?v=x', 'a comment', 'CURRENTNESS_INVALID', 'CANCELLED', undefined, {}, 'toString']) { log.stopped(word); log.images(word); }
    assert.deepEqual(lines, []);
    log.stopped('REPLAY_TIMEOUT'); log.stopped('REPLAY_TIMEOUT'); log.images('FULL');
    assert.deepEqual(lines, [['[LiveFlow]', 'ENDED', 'REPLAY_TIMEOUT'], ['[LiveFlow]', 'IMAGES', 'FULL']]);
    for (let i = 0; i < 200; i++) log.images(i % 2 ? 'FULL' : 'RESTING');
    assert.equal(lines.length, 40);
    assert.ok(lines.every(line => line.length === 3 && line.every(part => typeof part === 'string')));
});
test('a console that fails or is missing changes nothing', () => {
    create({ console: { info() { throw Error('x'); } } }).stopped('REPLAY_TIMEOUT');
    create({}).stopped('REPLAY_TIMEOUT');
    create(undefined).images('FULL');
});
test('a start that fails is told by a listed word alone', () => {
    const lines = [], log = create({ console: { info: (...parts) => lines.push(parts) } });
    for (const word of ['https://www.youtube.com/watch?v=x', 'HTTP_ERROR', 'constructor', null, {}, ['LEDGER_DENIED']]) { assert.equal(startWord(word), false); log.start(word); }
    log.start('IS_MODE_MISSING'); log.start('IS_MODE_MISSING'); log.start('LEDGER_DENIED');
    assert.deepEqual(lines, [['[LiveFlow]', 'START', 'IS_MODE_MISSING'], ['[LiveFlow]', 'START', 'LEDGER_DENIED']]);
});
test('what a waiting broadcast says is told once until it changes', () => {
    const lines = [], log = create({ console: { info: (...parts) => lines.push(parts.slice(1).join(' ')) } });
    for (const word of ['IS_MODE_UPCOMING', 'IS_MODE_UPCOMING', 'IS_MODE_LIVE_ONLY', 'IS_MODE_ENDED', 'a title', null]) log.waits(word);
    assert.deepEqual(lines, ['WAIT IS_MODE_UPCOMING', 'WAIT IS_MODE_LIVE_ONLY']);
});
test('every word the page function, the coordinator and the Worker can end with is listed', () => {
    const read = name => fs.readFileSync(path.join(__dirname, '../src', name), 'utf8');
    const words = new Set(read('bootstrap-coordinator.js').match(/"(?:IS_)?[A-Z]+(?:_[A-Z]+)+"/g).map(x => x.slice(1, -1)));
    for (const [, x] of read('bootstrap-extractor.js').matchAll(/(?:stop|throw|rejectAtSite)[ (]'([A-Z_]+)'/g)) words.add(x);
    for (const [, x] of read('bootstrap-coordinator.js').matchAll(/error\('([A-Z_]+)'\)/g)) if (x !== 'PERMIT_DENIED') words.add(x);
    for (const line of read('read-authority-worker.js').split('\n').filter(x => x.includes('because('))) for (const [, x] of line.matchAll(/because\('([A-Z_]+)'\)|\?'([A-Z_]{8,})'|:'([A-Z_]{8,})'/g)) if (x) words.add(x);
    assert.ok(words.size > 90);
    assert.deepEqual([...words].filter(x => !startWord(x)), []);
});
