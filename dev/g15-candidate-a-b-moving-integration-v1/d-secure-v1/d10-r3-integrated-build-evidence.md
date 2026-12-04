# D10-R3 integrated build qualification

Build baseline `7464761fa962a7ff7a3b496ceafa889fa28ee1be`. The fixed composition is D10-R2 plus R3-A exact predecessor recovery, R3-B2-A nonterminal removal attribution, and R3-B2-B deferred provenance drain. The existing normal diagnostics are retained. H2, H2-B and fixture-only hooks are absent from the artifact. Content 42 / Worker 8 retain the R2 module inventory and link graph. The R3-A Content recomposes to its approved SHA256 `610003bc933851c65a31e3fc7f17cdb90d6e22a5b3a00e364f52170c065f3d48`. The R3-B2 integration matches the approved Content and Worker pins below. Worker is byte-identical to R3-A.

## Artifact and R2 comparison

`build/d-secure-v1-d10-r3-integrated-20261204/` contains exactly 13 files. Against fixed R2, `dist/content.js`, `dist/worker.js`, and the Manifest display name changed. The other 10 files match R2 byte-for-byte. Permissions, host permissions, the isolated registered world and fixed endpoints match R2. Requests in the focused fixture retain POST and credentials omit. Remote image assignment remains disabled.

Aggregate SHA256 `a1ce8f76f3c6dd0fa29d2d5e70be2b6e45d46aeef1ebb97a784c96f7a7e7e813`. The aggregate hashes the compact JSON mapping of sorted relative paths to SHA256 digests.

| File | SHA256 |
| --- | --- |
| `_locales/en/messages.json` | `adfe0aee70b18b9686dbc1fa2326c86616816204c7e7d172c54530f7b16ea5d3` |
| `_locales/ja/messages.json` | `ff149027911375b618b75cf3c9756932455b5f8b7848ee828e4826ae743bab85` |
| `dist/content.js` | `94a4fb16605a52753883d09b29cd12e1a6db1050fd37768c31bf6bf95ef1f65a` |
| `dist/worker.js` | `fd51a8684b3d3bfb8e2e013ec233975afb1890dc2e76cd070c7c01386c0faa1c` |
| `icons/icon128.png` | `db5396a52537cea39e9bf30a104b9f32823c0a8b27a43c909cb5713d81782269` |
| `icons/icon16.png` | `f485b9ff27d48b5586c01e554c0ef87857c26199779b66113b2eb334e87e2da7` |
| `icons/icon32.png` | `3e290a9a5545065533cdfb307f38a023f2a4de3388387fa2ba97ed1c69029b66` |
| `icons/icon48.png` | `903c7b461029cb8e1147fc1c5d94a5f251c78c884c5b5e139928ace91160ceb3` |
| `manifest.json` | `c29f9e1e7eac5139d04890778748ae0966a75c5c9bad272875eb3ca4a19e2e96` |
| `popup/popup.css` | `ca7ae82d504250be4be03f8cadea5b62414bef1f91a51564fd09cea513384955` |
| `popup/popup.html` | `11661130529ae7db52a868f98ffdb6bbf9166087f3ffc9631b99c5c554e53786` |
| `popup/popup.js` | `bc621a102baffd06ce6e710bca223b8eebd20d30cb1c9afdb1e734f0414f51e9` |
| `src/settings-core.js` | `f91ecf53575ece372053b249a9400968d43c58203774819b34f789d7a9117a48` |

Exact emitted Manifest.

```json
{
  "manifest_version": 3,
  "name": "LiveFlow D-SECURE-V1 D10-R3 (Integrated Host verification)",
  "version": "0.1.0",
  "description": "__MSG_extensionDescription__",
  "default_locale": "ja",
  "permissions": [
    "storage",
    "scripting"
  ],
  "icons": {
    "16": "icons/icon16.png",
    "32": "icons/icon32.png",
    "48": "icons/icon48.png",
    "128": "icons/icon128.png"
  },
  "action": {
    "default_popup": "popup/popup.html",
    "default_icon": {
      "16": "icons/icon16.png",
      "32": "icons/icon32.png"
    }
  },
  "content_scripts": [
    {
      "matches": [
        "https://www.youtube.com/*",
        "https://youtube.com/*"
      ],
      "js": [
        "dist/content.js"
      ],
      "world": "ISOLATED",
      "run_at": "document_idle"
    }
  ],
  "host_permissions": [
    "https://www.youtube.com/*",
    "https://youtube.com/*"
  ],
  "background": {
    "service_worker": "dist/worker.js"
  }
}
```

## Focused disk results

| Scenario | Observed result |
| --- | --- |
| Archive A → Archive B predecessor recovery | First B extraction used the exact retired A. The existing one-shot recovery admitted B. Total DATA / MAIN / READ / animation starts 3 / 3 / 2 / 2. B used two DATA/MAIN attempts and admitted only the matching result. |
| Pause before Seek | The actual composed Scheduler removed 23 queued items and detached the old animation. Both forward Seeks and the backward Seek used the registered path and started a current-timeline animation. Six READs progressed, no stale publication, seven temporal proofs consumed and three terminal EMPTY_VERIFIED results. |
| Full-L1 and genuine UNKNOWN | Successor DATA followed actual Full-L1 on recovered SPA. Genuine UNKNOWN retained EMISSION_UNKNOWN and Full-L1 HOLD with no successor DATA or stale animation. Existing negative matrix evidence was reused. |

## Isolated Chromium and actual WAAPI

The existing local synthetic Chromium harness ran one combined Archive SPA and three-Seek scenario. It read the emitted bytes before applying the existing fixture's instrumentation with the R3 observations. The output directory contains the uninstrumented artifact. Chrome used a temporary headless profile and a local file. The fixture CSP denies connections and the harness blocks external resolution and requests.

- Archive A and recovered B each produced a connected native Animation with advancing currentTime and a changing computed transform. B recovery required the existing two-second lower bound and a single valid source cue. The first mismatched result produced zero B admission, READ or animation.
- Real Scheduler pending stock was 23 before the initial pause. The old active node detached and pending stock cleared. Forward Seek to 15 s, second forward Seek to 27 s and backward Seek to 5 s each produced a new advancing WAAPI animation. The next Sequential READ then produced another moving comment.
- The session performed 3 MAIN extractions, 2 B operation IDs, 2 admissions and 7 Replay READs. The 3 REANCHOR offsets were exactly 15000, 27000 and 5000 ms. BEGIN operation identifiers were distinct and bound to the then-current admitted generation. Registered batches 6, Legacy 0, stale batches 0, stale animations 0, public MAIN 0, Collector/Registry/Renderer first faults 0.
- Instrumented Content SHA256 `12ffb56306eb791b838ea5342052e32f08e46eae5c878a7436e41a9f94e1ae3b`. The run independently checked the uninstrumented Content and Worker disk pins before observation.
- An exploratory fixture variant omitted pause before subsequent Seeks and failed the previous-node detach assertion. The passing scenario follows the Host-observed pause-before-seeking order at each Seek. The no-pause path and YouTube Host Moving remain outside this qualification. Synthetic future entries stay within the current read window so automatic Coverage Hole recovery does not confound the explicit Seek assertions.

## Reproduction and preservation

From the review checkout on Node v24.12.0, set `LIVEFLOW_PRIOR_ARTIFACT_ROOT` to the original workspace, and `LIVEFLOW_ISOLATED_CHROMIUM` to the installed Chrome executable. Use the local Chromium-capable execution context. The ordinary sandbox's CDP session did not complete after emission. The full combined qualification passed using the already-created artifact and the read-only path with local CDP available.

```powershell
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2 --emit-d10-r3-integrated
```

Substitute `--verify-existing-d10-r3-integrated` for a read-only run. It verifies the exact bytes, file set and aggregate, with optional Chromium when the executable variable is supplied. Exclusive emission refuses an existing output. The actual read-only qualification and final disk reread matched every emitted byte. All 20 earlier Artifacts / 260 outputs matched individual and aggregate pins before and after, giving 21 / 273 including R3. Original HEAD, index, dirty patch and 749 untracked names and bytes matched the baseline snapshot. Build output is ignored by Git. No Runtime or canonical Product source, LOCK, permissions, accounting or authority change. No Host operation or full-suite run.
