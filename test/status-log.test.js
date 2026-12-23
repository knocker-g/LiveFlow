const test = require('node:test');
const assert = require('node:assert/strict');
const { create } = require('../src/status-log.js');

test('only listed words are written, each once in a row, and never more than forty lines', () => {
    const lines = [], log = create({ console: { info: (...parts) => lines.push(parts) } });
    for (const word of ['https://www.youtube.com/watch?v=x', 'a comment', 'CURRENTNESS_INVALID', 'CANCELLED', undefined, {}, 'toString']) { log.stopped(word); log.images(word); }
    assert.deepEqual(lines, []);
    log.stopped('REPLAY_TIMEOUT'); log.stopped('REPLAY_TIMEOUT'); log.images('FULL');
    assert.deepEqual(lines, [['[LiveFlow]', 'STOPPED', 'REPLAY_TIMEOUT'], ['[LiveFlow]', 'IMAGES', 'FULL']]);
    for (let i = 0; i < 200; i++) log.images(i % 2 ? 'FULL' : 'RESTING');
    assert.equal(lines.length, 40);
    assert.ok(lines.every(line => line.length === 3 && line.every(part => typeof part === 'string')));
});
test('a console that fails or is missing changes nothing', () => {
    create({ console: { info() { throw Error('x'); } } }).stopped('REPLAY_TIMEOUT');
    create({}).stopped('REPLAY_TIMEOUT');
    create(undefined).images('FULL');
});
