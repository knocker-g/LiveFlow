// HUMAN ONLY, after separate runtime approval. Change ONLY the fixed command.
// ARM_A -> SEAL_A_START_B -> FINISH. Never reissue ARM_A after a lost context.
void (async () => {
    try {
        const m = globalThis.chrome?.runtime?.getManifest();
        if (typeof document !== 'undefined' || globalThis.location?.protocol !== 'chrome-extension:' ||
            globalThis.location?.pathname !== '/dist/worker.js' ||
            globalThis.location.hostname !== globalThis.chrome.runtime.id ||
            m?.name !== 'LiveFlow D1 ISOLATED DEV — OBSERVER_AFFECTED' ||
            typeof globalThis.LF_DEV_D1_V1?.control !== 'function') {
            console.log('{"version":"D1_V1","status":"CONTEXT_REJECTED"}'); return;
        }
        console.log(await globalThis.LF_DEV_D1_V1.control('ARM_A'));
    } catch (_) { console.log('{"version":"D1_V1","status":"RUN_LOST"}'); }
})();
