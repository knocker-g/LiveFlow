import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Uses the existing generated D bytes; never imports or executes the generator.
const directory = 'build/media-play-source-c880919-20261017-v2/build/density-comparison-media-play-c880919-20261017/D';
const generated = fs.readFileSync(directory + '/src/youtube-chat.js', 'utf8').replaceAll('\r\n', '\n');
const recorderSource = fs.readFileSync('tools/density-comparison/recorder.js', 'utf8').replaceAll('\r\n', '\n');
assert.ok(generated.includes(recorderSource), 'fixture executes actual packaged Recorder source');

function fixture() {
    let at = 0, detached = false, next = 0, clears = 0;
    const timers = new Map();
    const read = () => {
        if (detached) throw new Error('FIXTURE_READ_UNAVAILABLE');
        return {at, surface: {left: 0, top: 0, right: 100, bottom: 100}, boxes: []};
    };
    const host = {
        setInterval(fn) { timers.set(++next, fn); return next; },
        clearInterval(id) { clears++; timers.delete(id); }, now: () => at
    };
    const context = vm.createContext({read, host});
    vm.runInContext(recorderSource + '\nrecorder = createComparisonRecorder({candidate:"D"}, read, host);', context);
    return {recorder: context.recorder, timers, clears: () => clears,
        clock(value) { at = value; }, detach() { detached = true; },
        tick() { for (const fn of [...timers.values()]) fn(); }};
}

test('existing native Recorder remains active at packet10s, stops only on sampled20s', () => {
    const f = fixture(); f.recorder.start();
    f.clock(10000); f.tick();
    assert.equal(f.recorder.result().finished, false);
    assert.equal(f.timers.size, 1);
    f.clock(20000); f.tick();
    assert.equal(f.recorder.result().finished, true);
    assert.equal(f.timers.size, 0);
});

test('elapsed deadline alone is not stop confirmation', () => {
    const f = fixture(); f.recorder.start(); f.clock(30000);
    assert.equal(f.recorder.result().finished, false);
    assert.equal(f.timers.size, 1);
});

test('detach/read failure stops only when a subsequent callback actually executes', () => {
    const f = fixture(); f.recorder.start(); f.detach(); f.clock(10000);
    assert.equal(f.recorder.result().finished, false);
    assert.equal(f.timers.size, 1);
    f.tick();
    assert.equal(f.recorder.result().finished, true);
    assert.equal(f.timers.size, 0);
});

test('direct closure-owned stop is idempotent but is not an external cleanup handle', () => {
    const f = fixture(); f.recorder.start(); f.recorder.stop(); f.recorder.stop();
    assert.equal(f.clears(), 1);
    assert.equal(f.recorder.result().finished, true);
    assert.equal(f.timers.size, 0);
    assert.equal((generated.match(/comparisonRecorder\.stop\(\)/g) || []).length, 2,
        'packaged external routes remain Export click and Product cleanupOverlay');
    assert.ok(!/window\.[A-Za-z0-9_$]+\s*=\s*comparisonRecorder/.test(generated));
});

test('failure before timer allocation creates no leaked timer', () => {
    const f = fixture(); f.detach();
    assert.throws(() => f.recorder.start(), /FIXTURE_READ_UNAVAILABLE/);
    assert.equal(f.timers.size, 0);
    assert.equal(f.recorder.result(), null);
});
