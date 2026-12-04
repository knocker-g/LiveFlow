# D10-R4-H1 targeted retirement diagnostics

Baseline `ad219afcb4a1d93ee7663a4e0a74fdc68e7ea410`. H1 is a Content-only diagnostic overlay on fixed R3. The qualifier checked the R3 Artifact and both source pins. Reverse patching restored the four changed virtual modules to the normalized R3 source. Other Content hashes, the entire Worker and both module link graphs matched. Content 42 / Worker 8. H2/H2-B probes and fixture hooks are absent from the output.

## Diagnostic boundaries

The existing LF_D1 reporter emits fixed stage/status/reason, Owner-local ordinal and CROSS_CONTEXT_UNKNOWN. The admitted identity supplies the same scope through the private Owner binding and reconciler. A one-bit latch preserves the first evaluated failure. Existing reporter dedup coalesces repeated stage/status/reason combinations for that Owner. Subsequent terminal, retirement and spent-attempt outcomes have separate stages.

| Virtual module | Existing decision that supplies the diagnostic |
| --- | --- |
| dev-b-authority | Native candidate count distinguishes Watch / Player / Video ZERO from MULTIPLE. Existing observer failure codes include OWNERSHIP_INVALID and MINIPLAYER. Exact Document / Watch / Player / Video / Target comparisons retain their original order. Private Replay association classifies revoked, receipt mismatch, original Port closed, channel mismatch, and Navigation denial. |
| dev-d-reconcile | The existing Navigation and mode-transition predicates report at their evaluated branches. Coordinator call, evaluated Full-L1 outcome, local transport exit, completion, and existing attempt denial are correlated. The denial attaches to an Owner only for the same original attempt. |
| acquisition-owner | Original readFacts catch and invalid-result branch distinguish READ_FACTS_THROW and OWNER_FACTS_INVALID. A fixed allowlist reports the first terminal reason independently. |
| d1-console | Only a fixed Content vocabulary is added. Worker reporter unchanged. |

Existing queries, getters, scope checks and authority predicates are reused at their original decision points. Reverse patch inspection and equal paired native readiness getter counts support that no sampling was repeated. Output excludes raw identities, IDs, URLs, timestamps, offsets, continuations, payloads, stack and exception text. No polling, timer, extra traffic, authority or storage protocol.

## Paired qualification

15 paired cases replayed the existing D0 and mode-transition fixtures using bytes read back from disk. Both profiles used identical fixture-only batch observations and virtual native settlement controls. DATA/MAIN/READ counts, consumed authority, Port order and message shape, native readiness getter counts, accounting rows, terminal and Full-L1 outcome, animation starts and stale publication matched. Watch ZERO exercised the real readFacts exception path. A logger throwing on H1 preserved the same Owner outcome and effects. The standalone D0 discriminator also passed after sharing its fixture cases.

- Normal readiness WAIT, short/long/repeated ads and long Pause produced no first failure. Valid dispatched-ad settlement recovered.
- Watch, Player and Video ZERO, Player MULTIPLE, Video reference replacement and original Port loss each logged a distinct first reason. Same-ordinal progression was FIRST_FAILURE → OWNER_FACTS → OWNER_TERMINAL → RETIREMENT_START → FULL_L1_PASS → LOCAL_TRANSPORT_EXIT → RETIREMENT_COMPLETE → ATTEMPT_DENIAL. Pending stages appeared where observed.
- Navigation mismatch and approved mode transition preserved normal old Owner retirement and legitimate new admission, without old-attempt denial.
- Dispatched READ timeout logged REPLAY_TIMEOUT and then READ_ACCOUNTING_UNKNOWN. RETIREMENT_COMPLETE was absent. Genuine UNKNOWN denial was preserved.
- Reference and association branches outside the representative controls, including separate receipt and channel mismatch, were traced statically. The first actual Host failure remains unknown.

Fixed endpoints and POST / credentials omit checked in paired requests. Remote image assignment disabled. Public MAIN publication and stale publication both 0. No Chromium, Host, full suite, or behavioral correction.

## Artifact

`build/d-secure-v1-d10-r4-h1-diagnostics-20261204/`, exactly 13 files. Only Content and manifest name differ from R3. The other 11 files including Worker match byte-for-byte. No manifest permission, host permission, ISOLATED world or endpoint changes. Read-only verify-existing matched all bytes and the emission hash map. All 21 prior artifacts / 273 files matched their individual and aggregate pins. Including H1, 22 artifacts / 286 files. Original HEAD, index, dirty patch and 749 untracked entries were preserved. The new artifact stays local.

Aggregate SHA256 `91b3a83e71531ab27cbbd79eaec24648e1208ec85533af65702253e3fb66f838`, computed from compact JSON mapping sorted relative paths to file digests.

| File | SHA256 |
| --- | --- |
| `_locales/en/messages.json` | `adfe0aee70b18b9686dbc1fa2326c86616816204c7e7d172c54530f7b16ea5d3` |
| `_locales/ja/messages.json` | `ff149027911375b618b75cf3c9756932455b5f8b7848ee828e4826ae743bab85` |
| `dist/content.js` | `5e7870d7293c35e688d7b2898294792416479facea4b97075970b416ccc0f911` |
| `dist/worker.js` | `fd51a8684b3d3bfb8e2e013ec233975afb1890dc2e76cd070c7c01386c0faa1c` |
| `icons/icon128.png` | `db5396a52537cea39e9bf30a104b9f32823c0a8b27a43c909cb5713d81782269` |
| `icons/icon16.png` | `f485b9ff27d48b5586c01e554c0ef87857c26199779b66113b2eb334e87e2da7` |
| `icons/icon32.png` | `3e290a9a5545065533cdfb307f38a023f2a4de3388387fa2ba97ed1c69029b66` |
| `icons/icon48.png` | `903c7b461029cb8e1147fc1c5d94a5f251c78c884c5b5e139928ace91160ceb3` |
| `manifest.json` | `e748c795139d5858bbda5679623edf1aba7c6adf10642e17ca3a034ae0271a96` |
| `popup/popup.css` | `ca7ae82d504250be4be03f8cadea5b62414bef1f91a51564fd09cea513384955` |
| `popup/popup.html` | `11661130529ae7db52a868f98ffdb6bbf9166087f3ffc9631b99c5c554e53786` |
| `popup/popup.js` | `bc621a102baffd06ce6e710bca223b8eebd20d30cb1c9afdb1e734f0414f51e9` |
| `src/settings-core.js` | `f91ecf53575ece372053b249a9400968d43c58203774819b34f789d7a9117a48` |

## Reproduction

Run from the isolated review checkout on Node v24.12.0 with LIVEFLOW_PRIOR_ARTIFACT_ROOT pointing to the artifact workspace. Leave Chromium unset.

```powershell
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2 --emit-d10-r4-h1
```

Use `--verify-existing-d10-r4-h1` for read-only artifact verification, or `--d10-r4-h1` for in-memory paired qualification. Independent diagnostic Build review is next. Host observation requires separate approval and BROWSER_READY.
