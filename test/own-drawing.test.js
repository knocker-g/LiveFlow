const test = require('node:test');
const assert = require('node:assert/strict');
const { open, message } = require('./fixtures/watch-page.js');

const list = (target, added = [], removed = []) => ({ type: 'childList', target, addedNodes: added, removedNodes: removed });
const attribute = target => ({ type: 'attributes', target, attributeName: 'style' });
async function page() {
    const w = await open(); w.feed([message('running')]); await w.pass(2000);
    const observer = w.observers.find(x => x.kind === 'class' && x.targets.some(([node, options]) => node === w.player && options.subtree)), all = w.player.querySelectorAll;
    let reads = 0, n = 0;
    w.player.querySelectorAll = function (selector) { if (selector.startsWith('.ytp-caption-segment')) reads++; return all.call(this, selector); };
    // Are the captions read again at the next look at the queue, which comes long before the regular one of every 500 ms?
    const readAfter = async changes => {
        await w.pass(5000); w.feed([message('m' + n++)]); await w.pass(20);
        const before = reads; observer.run(changes); w.feed([message('m' + n++)]); await w.pass(300);
        return reads > before;
    };
    const comment = w.surface.childNodes[0], foreign = tag => { const node = w.document.createElement('span'); node.className = tag; return node; };
    return { w, observer, comment, foreign, readAfter, root: w.surface.parentNode };
}

test('the comments that the extension draws do not have the captions read again', async () => {
    const { w, comment, readAfter } = await page();
    assert.equal(await readAfter([attribute(w.player)]), true, 'the check itself');
    assert.equal(await readAfter([list(w.surface, [comment])]), false);
    assert.equal(await readAfter([list(w.surface, [], [comment])]), false);
    assert.equal(await readAfter([attribute(w.surface), attribute(comment), list(comment.childNodes[0], [comment.childNodes[0].childNodes[0]])]), false);
});

test('a comment that is already gone is still the own one', async () => {
    const { comment, readAfter } = await page();
    comment.remove();
    assert.equal(await readAfter([attribute(comment), attribute(comment.childNodes[0])]), false);
});

test('any change by the page has the captions read again, also among own ones', async () => {
    const { w, comment, foreign, readAfter, root } = await page(), own = [list(w.surface, [comment]), attribute(comment)];
    const caption = foreign('ytp-caption-segment'), box = foreign('ytp-caption-window-container'); box.appendChild(caption); w.player.appendChild(box);
    for (const change of [list(w.player, [box]), list(box, [caption]), attribute(caption), attribute(w.player), list(w.player, [], [root])]) {
        assert.equal(await readAfter([change]), true);
        assert.equal(await readAfter([...own, change]), true);
        assert.equal(await readAfter([change, ...own]), true);
    }
});

test('an element of someone else in the layer of the comments counts as a change by the page', async () => {
    const { w, comment, foreign, readAfter, root } = await page(), caption = foreign('ytp-caption-segment');
    for (const place of [w.surface, root]) {
        place.appendChild(caption);
        for (const change of [list(place, [caption]), list(place, [comment, caption]), list(place, [], [caption]), attribute(caption)]) assert.equal(await readAfter([change]), true);
    }
});

test('no changes, and no layer, are no own drawing', async () => {
    const { w, comment } = await page(), { renderer } = w.hooks();
    assert.equal(renderer.isOwnDrawing([attribute(comment)]), true);
    for (const nothing of [[], null, undefined]) assert.equal(renderer.isOwnDrawing(nothing), false);
    renderer.cleanupOverlay();
    assert.equal(renderer.isOwnDrawing([attribute(comment)]), false);
});
