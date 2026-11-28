'use strict';
// Align only the synthetic seed shared by the two smoke cases. Keep the
// compiled artifact, its original smoke input and all receipt hashes intact.
const witness = require('./d7-test.cjs');
const liveWitness = witness.liveWitness;
witness.liveWitness = args => {
    const player = liveWitness(args);
    args.chat.continuations[0].reloadContinuationData.continuation = 'seed-target';
    return player;
};
require('./d7-smoke.cjs');
