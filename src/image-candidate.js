'use strict';

// Marks the exact parsed record whose original spelling passed the URL gate.
// A mark is not a permission. It holds only while the URL field is unchanged.
const marks = new WeakMap();
const authorPhotos = new WeakMap();
const field = kind => kind === 'AVATAR' ? 'authorPhoto' : 'url';

function markImageCandidate(record, kind) {
    marks.set(record, { kind, url: record[field(kind)] });
}

function getImageCandidate(record, kind) {
    const mark = record && typeof record === 'object' ? marks.get(record) : undefined;
    return mark?.kind === kind && record[field(kind)] === mark.url ? mark.url : null;
}

function transferImageCandidate(source, target, kind) {
    const url = getImageCandidate(source, kind);
    if (url !== null && target[field(kind)] === url) marks.set(target, { kind, url });
    return target;
}

// The acquisition steps copy a message but keep its own run list by reference.
// That list therefore identifies the parsed message that the author photo came with.
function markAuthorPhoto(message) {
    authorPhotos.set(message.messageRuns, message.authorPhoto);
}

function transferAuthorPhoto(message, target) {
    const url = message.messageRuns && typeof message.messageRuns === 'object' ? authorPhotos.get(message.messageRuns) : undefined;
    if (url !== undefined && message.authorPhoto === url && target.authorPhoto === url) marks.set(target, { kind: 'AVATAR', url });
    return target;
}

module.exports = Object.freeze({ markImageCandidate, getImageCandidate, transferImageCandidate, markAuthorPhoto, transferAuthorPhoto });
