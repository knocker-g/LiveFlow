# D10-R4-R-A3 Recovery Readiness qualification

Result: PASS_OFFLINE. Baseline `3c7502835e1b368814ac669e63f237469a4c1c49`, pinned R-A2-R disk aggregate `8657496df8d33e9d67ddf8c05b66d1f3768b211c8352d794fb9ff387609d16a2`. GitHub checkpoint `checkpoint/d10-r4-r-a2-r-host-20261206` points to that baseline. R3, H1 and UI-A2-R checkpoints retain their original SHA values.

## Implementation and boundaries

The isolated Content Reconciler applies the existing B1-R 2,000 ms one-shot to R-A discovery after the settled parent outcome. The existing source-opportunity serial independently requires a post-parent cue. The existing timer invokes wake without creating a source opportunity. The same recovery wait checks navigation, exact DOM/media references, Port and clock. Revoking discovery clears that attempt's wait. The worker, accounting transactions, existing R3 eligibility, and READ authorization are byte-preserved on their respective paths.

A clean absence on the child can still reach Content as a null result. That envelope carries neither the known denial nor proof of its completed settlement. Reclassifying null at Content could misclassify genuine UNKNOWN. DEFER pending an exact private result contract. No raw fields, additional extraction, retry, or new authority were added.

## Qualification

The deterministic clock started the parent at 300 ms. The first cue arrived at 600 ms; hydration was changed silently at 1,300 ms. These are fixture times. Host hydration time, captured Target attribution, and whether timing caused Host CP2 remain unknown.

| Check | Result |
| --- | --- |
| Fixed R-A2-R disk RED, prior/current snapshot | Early cue consumed the child before hydration. Later cue reached RECOVERY_EXHAUSTED. Both 3 DATA / 3 MAIN / 0 READ / 0 animation. |
| R-A3 GREEN, prior/current snapshot | No child at 2,299 ms. At 2,300 ms the timer wake used the earlier cue. Both 3 / 3 / 1 / 1. Repeat early cues left the deadline unchanged. |
| Timer before cue, no cue | Timer-only 2 / 2 / 0 / 0. A subsequent cue produced 3 / 3 / 1 / 1. |
| Permanent absence and post-child hydration | Both 3 / 3 / 0 / 0. Repeated cues and callbacks produced no third attempt for the successor. |
| Cancellation and lifecycle | Direct SPA, TOP, observed ABA, loss of observation or Port, stale timer, reverse/nonfinite clocks, early callback and timer registration failure denied the original child. Replacement Worker denied use of the previous parent's private proof. Fully retired prior Owner did not regain discovery. |
| Accounting | No reservation or shared Slot occupancy by the waiting child. Peer DATA progressed before the deadline. Atomic one-use and SPENT/followed retained. Parent/child cancellation after committed reservation closed DENIED with zero MAIN, using the existing 100 ms cadence. Lost reserve ACK preserved RESERVED and Slot held. |
| Regression | 27 reused focused R-A2 cases plus R3 predecessor recovery, repeated SPA, prior Owner and UI-A2-R controls. Eleven selected B1-R and shared accounting tests passed. Full-L1 and the existing READ gates were preserved. |

The fixtures use synthetic source and fake clocks/IndexedDB. Host moving, actual hydration timing, sustained cross-tab fairness, and unobserved ABA remain unqualified. Cross-generation Continuation reappearance and normal-video-to-Archive continuity after a former Owner were already open release gates. If R-A3 subsequently fails on Host, reassess the Source producer and extractor reference path.

## Artifact

`build/d-secure-v1-d10-r4-r-a3-20261206/` contains 13 files. Content has 42 modules, Worker 8. Only Content and the manifest display name differ from R-A2-R. Module graph, endpoint set, and permissions match. Exact disk readback and read-only verification matched the source. All 25 prior artifacts and 325 files retained the sorted file-hash-map aggregate `0f39178228eeb4478a1fee510f797a1d30345ffc7a97444c3778881b93f34083`. Original HEAD, index, tracked diff and Git-visible untracked fingerprints matched.

Aggregate SHA256 `40f4978783ecd77f3990b0cf1b0455c034a5300ea86f1b727b1d04d290ff01f5`. It is the SHA256 of compact JSON mapping sorted relative paths to file SHA256.

| Relative path | SHA256 |
| --- | --- |
| `_locales/en/messages.json` | `adfe0aee70b18b9686dbc1fa2326c86616816204c7e7d172c54530f7b16ea5d3` |
| `_locales/ja/messages.json` | `ff149027911375b618b75cf3c9756932455b5f8b7848ee828e4826ae743bab85` |
| `dist/content.js` | `2b3cbfa28a06c0e773741e99fc17d3e467bdffbd7449884b2d974ccc25713be6` |
| `dist/worker.js` | `d358955c4c1c1fd94d5d7a067297eeaac825f59a1c43510e15de5b5e7ec07114` |
| `icons/icon128.png` | `db5396a52537cea39e9bf30a104b9f32823c0a8b27a43c909cb5713d81782269` |
| `icons/icon16.png` | `f485b9ff27d48b5586c01e554c0ef87857c26199779b66113b2eb334e87e2da7` |
| `icons/icon32.png` | `3e290a9a5545065533cdfb307f38a023f2a4de3388387fa2ba97ed1c69029b66` |
| `icons/icon48.png` | `903c7b461029cb8e1147fc1c5d94a5f251c78c884c5b5e139928ace91160ceb3` |
| `manifest.json` | `7d41ed7184c80dc8244e66188a793bc43709d4e1334ee26b02117949e90425c9` |
| `popup/popup.css` | `ca7ae82d504250be4be03f8cadea5b62414bef1f91a51564fd09cea513384955` |
| `popup/popup.html` | `11661130529ae7db52a868f98ffdb6bbf9166087f3ffc9631b99c5c554e53786` |
| `popup/popup.js` | `bc621a102baffd06ce6e710bca223b8eebd20d30cb1c9afdb1e734f0414f51e9` |
| `src/settings-core.js` | `f91ecf53575ece372053b249a9400968d43c58203774819b34f789d7a9117a48` |

## Reproduce

Run from the isolated review checkout with the pinned prior artifacts in the original workspace. Emission requires an empty destination path. Verify-existing is read-only.

```powershell
$env:LIVEFLOW_PRIOR_ARTIFACT_ROOT = 'C:/Users/obser/Workspace/LiveFlow'
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2 --d10-r4-r-a3-red
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2 --d10-r4-r-a3
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2 --emit-d10-r4-r-a3
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2 --verify-existing-d10-r4-r-a3
```
