# LiveFlow isolated D8 SPA readiness

The D8 Content identifies an observed target transition and waits for page-data and navigation-finish hints for that route before the first DATA request. The initial direct Watch keeps its existing startup path.
A real route observation scopes the hints, and a newer route supersedes pending hints and DATA results. Duplicate hints cannot reopen an attempt. Existing media, target, private authority and owner retirement checks still apply.

Both hints can be delivered before MAIN hydration. In that counterexample the attempted DATA stays spent, READ is denied, and no automatic recovery occurs. Correcting that case requires distinct authorization and a source-backed readiness witness.

## Reproduce offline

Use Node.js v24.12.0 and a disposable copy. Preserve the tracked D8 build receipt outside that copy before executing the builder, which creates its output and receipt exclusively.

1. Run node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d8-test.cjs --red to reproduce premature DATA in D7, then node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d8-test.cjs for D8.
2. Run node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d8-build.mjs and compare the generated evidence inputs, graph and outputs with the saved receipt.
3. Run node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d8-smoke.cjs to run the generated bundles against the same navigation fixture.

D8 artifact SHA256: 7c7e267653ffba92fe971a3be1fe49286e6fbc9bfa9f174eacac62b8d102c5e3

D7 artifact files are pinned inputs for qualification. D8 output is excluded from the review branch.

## Host handoff

With separate BROWSER_READY, use the fixed D8 build and keep DevTools closed for the normal run. Record direct Live A moving text, naturally navigate to Live B, then record the moving text on B without forcing a reload. Record visible text separately from Bar.
If direct A never starts or B remains blank, report the failed leg. A separate authorized observation can inspect existing failure reasons. No retry, spent release, UNKNOWN recovery or direct hydration repair was added.
