'use strict';

// The sign of a member emoji whose picture is not there: a frame with a slash, drawn by CSS in the colour of the text, no glyph, no font
// and no image. It lies over its place and changes no size.
function createMissingSign(document) {
    const sign = document.createElement('span');
    sign.setAttribute?.('aria-hidden', 'true');
    sign.style.cssText = 'position:absolute;left:50%;top:50%;width:.72em;height:.6em;box-sizing:border-box;transform:translate(-50%,-50%);' +
        'border:.09em solid currentColor;border-radius:.12em;opacity:.5;pointer-events:none;' +
        'background:linear-gradient(to top right,transparent calc(50% - .05em),currentColor calc(50% - .05em),currentColor calc(50% + .05em),transparent calc(50% + .05em));';
    return sign;
}

module.exports = Object.freeze({ createMissingSign });
