'use strict';

const MAX_TOKEN_LENGTH = 256;
const MAX_URL_LENGTH = 308;
const invalidTokenCharacter = /[^A-Za-z0-9_-]/;

const profiles = {
    AVATAR: {
        origin: 'https://yt4.ggpht.com/',
        paths: [
            ['', '=s32-c-k-c0x00ffffff-no-rj', 'MATCH_AVATAR_SINGLE_S32'],
            ['ytc/', '=s32-c-k-c0x00ffffff-no-rj', 'MATCH_AVATAR_YTC_S32'],
            ['ytc/', '=s64-c-k-c0x00ffffff-no-rj', 'MATCH_AVATAR_YTC_S64']
        ]
    },
    CUSTOM_EMOJI: {
        origin: 'https://yt3.ggpht.com/',
        paths: [
            ['', '=w24-h24-c-k-nd', 'MATCH_CUSTOM_EMOJI_W24_H24'],
            ['', '=w48-h48-c-k-nd', 'MATCH_CUSTOM_EMOJI_W48_H48']
        ]
    }
};

// This checks the input's exact spelling and only returns a lexical class.
// Source admission, currentness and egress permission belong to the caller.
function classifyImageUrl(kind, value) {
    if (typeof kind !== 'string' || !Object.hasOwn(profiles, kind)) return 'DENY_KIND';
    if (typeof value !== 'string' || !value.length) return 'DENY_INPUT';
    if (value.length > MAX_URL_LENGTH) return 'DENY_URL_LENGTH';

    const { origin, paths } = profiles[kind];
    if (!value.startsWith(origin)) return 'DENY_ORIGIN';

    const pathname = value.slice(origin.length);
    for (const [prefix, suffix, classification] of paths) {
        if (!pathname.startsWith(prefix) || !pathname.endsWith(suffix)) continue;
        const token = pathname.slice(prefix.length, -suffix.length);
        if (token.length >= 1 && token.length <= MAX_TOKEN_LENGTH &&
            !invalidTokenCharacter.test(token)) return classification;
    }
    return 'DENY_PATH';
}

module.exports = Object.freeze({ classifyImageUrl });
