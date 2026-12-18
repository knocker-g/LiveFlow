'use strict';

// Fixture-only. No state outside an owner. The previous value must come from
// a validated, committed explicit response, never from a derived interval.
function reloadDelay(eligible, previous) {
    if (!eligible || !Number.isSafeInteger(previous) || previous < 0 || previous > 2147483647) return null;
    return Math.max(1000, previous);
}
module.exports = {reloadDelay};
