# D10-R3-H2-B diagnostic qualification

Baseline e3fecdc5c9c93b3fabc43264a23375193b823ad5. The isolated build composes fixed D10-R2 plus H2 and the new Content overlay. It contains no R3-A or R3-B correction. The reverse-patch check reconstructs all six edited virtual sources from the H2-B form, with the reader's canonical line endings. Module IDs and dependency links match H2. The other Content modules, the entire Worker bundle and Worker module hashes match H2. R3-A Content and Worker pins independently recompose to the previously approved bytes. Its existing registered-control evidence is reused.

## Branch map and vocabulary

The fixed reason vocabulary and generated anchors are in `d10-r3-h2b-overlay.cjs`. Canonical source references below identify the original branches before virtual composition.

| LF_D1 stage | Branch and observed value |
| --- | --- |
| H2B_SCOPE_FIRST_FAULT | src/private-pending-scope.js `observe` classifies observer mismatch, invalid count and observer exception. `open` classifies rejected open, capacity and invalid binding. `retire` classifies operation capacity. `remove` classifies coverage failure and removal exception. The report follows the first false-to-true fault assignment. |
| H2B_SCOPE_REMOVAL | The original `remove` status/proof and `requestTerminal` deferred return distinguish VERIFIED, EMPTY_VERIFIED, INCOMPLETE, FAILED and DEFERRED. No runtime coverage reread or emitted count. |
| H2B_LEASE | `lease` and `resolveLease` use the existing record, terminal, currentness and fault gates. `productLease` separately reports its own available/unavailable result. No additional lease call. |
| H2B_PROVENANCE_FIRST_FAULT and H2B_CAPACITY | src/occurrence-provenance.js `fault` emits the first existing fault through a fixed allowlist plus UNKNOWN_FAULT. `accept` reports already exhausted, origin limit or occurrence limit in the original order. |
| H2B_TEMPORAL | src/acquisition-owner.js `flush` reports missing trace or throw. Provenance `temporal` classifies the single existing src/chat-read-core.js snapshot and the existing record lookup. |
| H2B_ASSOCIATION | Owner `publishBatch` records reentrant/exhausted skips. Provenance `associate` classifies the actual lease-resolution result, document and occurrence shape, and the first failing slot or association acceptance. |
| H2B_HANDOFF and H2B_REGISTRATION_REJECTION | src/youtube-chat.js private `onBatch` records input handle presence, the result of the single `registerBatch` call if made, and the taken path. `registerBatch` logs existing rejected registration, missing identity, binding, origin and exception branches. |
| H2B_RETIREMENT_REJECTION and H2B_RETIREMENT | Provenance `consume` and its existing `blocked` gate classify the first actual temporal rejection predicate or proof consumption. The downstream src/ten-stage-collector.js `drain` report RETIREMENT_TEMPORAL is retained. A Collector-side preflight rejection can occur before consume and is still reported by the existing Collector diagnostic. |

The existing LF_D1 sink deduplicates stage/status/reason on the existing private Owner scope. Each Scope and Provenance first fault is separately latched by the preexisting sticky state. Startup observations are retained across Seek. A repeated identical classification on the same Owner is intentionally coalesced. The ordinal correlates Content observations only. All new output fields are fixed tokens except the existing local ordinal. No identities, raw count, stack, exception text, playback position, URL, credentials, continuation, or message payload is emitted. A throwing sink is exercised in the conditional rejection case.

## Focused qualification

The existing B1 fixture scenarios are exercised with fixed H2 and the disk-readback H2-B bundles. Existing test-side instrumentation observes the real proof consumer and introduces deliberate handle omission only at the receiver boundary in the conditional control. R3-A registered behavior comes from its prior evidence and current pin verification.

| Control | READ / fixture animation starts | Result |
| --- | --- | --- |
| Registered | 4 / 3 | Registered path, valid mapping and leases, consumed temporal proof, first faults zero |
| Backlog | 4 / 3 | VERIFIED physical removal, registered path, first faults zero |
| Deferred native settlement | 4 / 1 | Cancel, deferred cross-Realm settlement and detach observed, registered path, first faults zero |
| Natural occurrence capacity | 2 / 2 | OCCURRENCE_LIMIT, REGISTRY_OVERFLOW, SKIPPED_EXHAUSTED, HANDLE_ABSENT, LEGACY_PATH. No RETIREMENT_TEMPORAL |
| Conditional missing handle | 2 / 2 | Producer association succeeds. Deliberate receiver omission selects Legacy. The FINAL_DELIVERED temporal receipt reaches consume through createRuntime/drain, then PROVENANCE_DELIVERING, RETIREMENT_REENTRANT and RETIREMENT_TEMPORAL are observed in order |
| Conditional with throwing logger | 2 / 2 | Effects and terminal observations match the same conditional control |

H2 and H2-B matched ordered Port packet kinds, action and key sets, DATA and MAIN counts, simulated READ dispatch, accepted response and authority counters, durable accounting classification, Scope status, temporal consumption, animation counts and Owner/local READ outcome. Fixed endpoints, POST with credentials omit, disabled remote image assignment and public MAIN publication count zero were checked. Manifest differs only in display name. The conditional mechanism is deliberately stimulated, and the first Host Legacy predicate remains unknown. No Chromium, Host, or full suite was used. Fixture-only stack inspection never ships in the diagnostic build.

## Reproduce on Node v24.12.0

Run from the review checkout. Set LIVEFLOW_PRIOR_ARTIFACT_ROOT to the workspace containing the existing Artifact directories. Use the final flag `--verify-existing-d10-r2-h2b` for read-only requalification of the same Artifact. The emit flag creates the output exclusively and refuses an existing destination.

```powershell
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r2-h2 --emit-d10-r2-h2b
```

## Artifact

build/d-secure-v1-d10-r2-h2b-diagnostics-20261204, 13 files, Content 42 / Worker 8. Aggregate SHA256 5286d48568b073e1be9fad3e7047a7d009cd543ece13ab4acddd2418e5d79b9f. The aggregate is the SHA256 of the compact JSON map of sorted relative paths to hashes. Emitted bytes match the in-memory pins and read-only verification. The 11 unchanged files, including Worker, match the previous H2 bytes. The existing 19 Artifact maps (247 outputs) matched their per-file and aggregate pins before and after emission. Original HEAD, index, dirty patch, tracked file bytes and 749 untracked entries matched their before snapshots.

| File | SHA256 |
| --- | --- |
| `_locales/en/messages.json` | `adfe0aee70b18b9686dbc1fa2326c86616816204c7e7d172c54530f7b16ea5d3` |
| `_locales/ja/messages.json` | `ff149027911375b618b75cf3c9756932455b5f8b7848ee828e4826ae743bab85` |
| `dist/content.js` | `a61a6b4609822be515fa66702a149a713e2d2dee271f9ecff1cff82e6218eb7a` |
| `dist/worker.js` | `73d3b6e4e6c4deced789b0400653bfc746e8e6629b4813f7bdfc0a950c84d0ab` |
| `icons/icon128.png` | `db5396a52537cea39e9bf30a104b9f32823c0a8b27a43c909cb5713d81782269` |
| `icons/icon16.png` | `f485b9ff27d48b5586c01e554c0ef87857c26199779b66113b2eb334e87e2da7` |
| `icons/icon32.png` | `3e290a9a5545065533cdfb307f38a023f2a4de3388387fa2ba97ed1c69029b66` |
| `icons/icon48.png` | `903c7b461029cb8e1147fc1c5d94a5f251c78c884c5b5e139928ace91160ceb3` |
| `manifest.json` | `72d4da4c3d8592f18871a861a63eba81eb56510e0518bd598fe92fcae144d8f4` |
| `popup/popup.css` | `ca7ae82d504250be4be03f8cadea5b62414bef1f91a51564fd09cea513384955` |
| `popup/popup.html` | `11661130529ae7db52a868f98ffdb6bbf9166087f3ffc9631b99c5c554e53786` |
| `popup/popup.js` | `bc621a102baffd06ce6e710bca223b8eebd20d30cb1c9afdb1e734f0414f51e9` |
| `src/settings-core.js` | `f91ecf53575ece372053b249a9400968d43c58203774819b34f789d7a9117a48` |
