// Explicit environment for former enqueue-body fixtures; processing is the actual factory.
const { createContentHandoff } = require('../../src/youtube-chat.js');
const overlay = require('../../src/overlay-core.js');
function schedule(state, messages, owner, video) {
    state.rendererGeneration = state.scheduledGeneration;
    state.runtimeSettings = state.launchSettingsSnapshot;
    state.phase3RuntimeVideo = video;
    const handoff = createContentHandoff({ state,
        // These fixtures test publication/owner binding, not media qualification.
        overlayCore: { ...overlay, isMainContentPlaybackEligible: () => true },
        performance: state.performance, phase5Tuning: state.phase5Tuning,
        isEffectiveDisplayActive: () => true,
        getCurrentMainMedia: () => ({ player: {}, video }), ensurePhase3Runtime: () => state.phase3Runtime,
        ensureSubtitleGeometryObservers() {}, ensurePlaybackContextObserver() {}, observeLivePresentationBatch() {},
        publishReplaySchedulerDiagnostic: () => state.publishReplaySchedulerDiagnostic()
    });
    return handoff.scheduleDanmakuBatch(messages, owner);
}
module.exports = { schedule };
