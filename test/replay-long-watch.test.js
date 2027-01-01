'use strict';
// A replay that is watched for long: a read knows the one before it while it waits for its turn, and that one knows no other any more.
const test = require('node:test');
const assert = require('node:assert/strict');
const { replay, service } = require('./fixtures/replay-world.js');

test('the reads of a long watch do not keep each other, back to the first', async () => {
    const s = await replay({ position: 0, reply: service(Array.from({ length: 400 }, (_, i) => [i, 'c' + i]), { stretch: 5 }) });
    await s.play(95);
    assert.notEqual(s.status().phase, 'TERMINAL'); assert.ok(s.audits.length >= 9, 'reads ' + s.audits.length);
    const before = ticket => ticket.cadencePrevious ? 1 + before(ticket.cadencePrevious.ticket) : 0;
    const kept = s.audits.map(event => before(event.ticket));
    assert.ok(Math.max(...kept) <= 1, 'kept ' + kept);
});
