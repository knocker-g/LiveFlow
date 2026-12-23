'use strict';
// A few fixed words for support, never more. A word that is not listed here is not written: no address, video, name, comment, message or token.
// It decides nothing, keeps no history and sends nothing. ENDED tells why one reader of the chat ended; the next one may already go on.
const ENDED = new Set(('REPLAY_TIMEOUT REPLAY_READ_FAILED REPLAY_POLICY_DENIED REPLAY_ALIGNMENT_INVALID REPLAY_ALIGNMENT_HOLD ' +
    'REPLAY_TRANSITION_INVALID REPLAY_FOREGROUND_INVALID REPLAY_FOREGROUND_SEEK REPLAY_SEEK_BEFORE_ADMISSION REPLAY_TEMPORAL_INVALID ' +
    'REPLAY_MEDIA_INVALID REPLAY_AUTHORITY_INVALID REPLAY_GRANT_INVALID REPLAY_RESPONSE_INVALID REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE ' +
    'REPLAY_COVERAGE_RESPONSE_INVALID REPLAY_NO_FRESH_CHAIN REPLAY_CADENCE_INVALID REPLAY_PAUSED_IN_FLIGHT REPLAY_PAUSE_CLOSURE_INVALID ' +
    'HTTP_ERROR HTTP_BUSY HTTP_DENIED READ_CUT REPLAY_READ_CUT CLOCK_INVALID TIMER_FAILED INVALID_REQUEST INVALID_RESPONSE READ_FAILED DEADLINE_EXPIRED BOOTSTRAP_INVALID DELIVERY_LOST ' +
    'CURSOR_UNAVAILABLE CURSOR_SPENT_HIDDEN CURSOR_REPEATED MEDIA_UNAVAILABLE CONNECTION_LOST START_DENIED ASSEMBLY_EXCEPTION').split(' '));
const IMAGES = new Set(['FULL', 'RESTING', 'BLOCKED', 'UNAVAILABLE']);
const LINES = 40;
function create(realm) {
    const console = realm?.console, written = new Map();
    let lines = 0;
    function write(topic, words, code) {
        if (!words.has(code) || written.get(topic) === code || lines >= LINES) return;
        written.set(topic, code); lines++;
        try { console.info('[LiveFlow]', topic, code); } catch { /* Optional. */ }
    }
    return Object.freeze({ stopped: code => write('ENDED', ENDED, code), images: code => write('IMAGES', IMAGES, code) });
}
module.exports = Object.freeze({ create });
