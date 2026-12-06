# D10-R4-R-A2 cancellation settlement

Result `PASS_OFFLINE` on Node v24.12.0. Fixed R-A2 baseline `553d1735a0aae545e34e741c6bf833a62b5b21c9`. The RED input is the pinned R-A2 Artifact with aggregate `67abba3a9aa38023bc1e893e8f53ccfee9de6130edcdb2194e61d6f80c5d8559`.

## Source and proof

- The original private Worker operation recognizes exact cancellation after its durable reserve acknowledgement returns COMMITTED. That outcome denies the permit to the one-use Courier. Its existing dispatch then returns before the Worker can settle. The executeScript wrapper marks any invocation before calling the API, including synchronous exceptions, and closes dispatch before settlement.
- Existing `finishData` checks the exact route, operation, active key, Worker incarnation, and original SPENT/RESERVED row in one transaction. It uses the observed clock after the Courier returns as the terminal time. The result is DENIED, SPENT remains, and a child's parent stays followed. Existing budget wake and the full 100 ms cadence apply.
- The validated exact Conversation Bar missing code is recorded by the private Courier after route and result schema checks. A separate diagnostic call reports the existing code. The Worker still checks the validated original denial envelope before using the private signal. No additional MAIN observation, getter evaluation, Source data, or public envelope field is required.
- The Content bundle and first-owner fence are byte-identical to R-A2. The Worker module changes are confined to the private bootstrap coordinator and DATA authority. Existing module graphs, endpoints, manifest permissions, READ authorization, and Full-L1 are unchanged.

## Focused qualification

| Case | Result |
| --- | --- |
| Parent cancel after durable reserve, before extraction | R-A2 held RESERVED and the shared slot. R-A2-R settled DENIED with MAIN, READ, admission and animation all zero for the canceled operation. |
| Child cancel in the same window | Same RED/GREEN. Parent followed stayed consumed in both. |
| Peer Tab and cadence | While RED remained held the peer waited. After GREEN settlement the peer saw cadence wait, performed no MAIN by +99 ms, and progressed through the ordinary budget wake by +101 ms. |
| Duplicate, delayed and foreign cancellation | Duplicate exact cancel settled once. Delayed cancel during the peer's active reservation left it untouched. Foreign Port and wrong operation did not suppress the original permitted extraction. |
| Genuine UNKNOWN controls | Lost reserve ACK and failed terminal settlement retained RESERVED and the shared slot. Extraction transport UNKNOWN and normal post-invocation handling retained the existing R-A2 behavior. Selected existing Store checks for incarnation fencing, strict shared budget, and ACK loss passed 3/3. |
| Logger present, disabled, throwing | Identical DATA/MAIN/READ/animation and accounting for clean absence (3/3/1/1) and null Conversation Bar (2/2/0/0). Throwing sink invocation was observed. |
| Fully retired former Owner | Initial Archive admitted and animated. Full-L1 preceded successor DATA. The subsequent normal Watch to missing Archive transition did not regain discovery, even after repeated cues. |
| R-A2 regressions | 27 composed fixture cases plus repeated SPA, incumbent Owner, and affected UI-A2-R controls. Prior and current snapshot recovery each 3/3/1/1. Permanent absence, no third attempt, private lifecycle, R3 exact predecessor recovery, UI Bar/Display, READ accounting and Full-L1 passed. |

Fixture timing and IndexedDB are deterministic doubles. Browser and live server behavior, long-run fairness and retention, unobserved ABA, and late or silent hydration remain outside this qualification. Genuine UNKNOWN still retains the existing fail-closed behavior. Incumbent cross-generation Continuation reappearance remains an open release gate.

## Artifact

`build/d-secure-v1-d10-r4-r-a2-r-20261206/` contains 13 files. Content has 42 modules, Worker 8. Compared with fixed R-A2, only Worker and the manifest display name changed. Exact readback and read-only verification returned the same file map and aggregate. Prior 24 Artifacts and 312 files retained the same aggregate `ad857540f21e4a208db9adbee5a54269259216c6f0e64c129a79ea8f7562e10b`. Original HEAD, index, tracked patch, and Git-visible untracked fingerprints matched.

Aggregate SHA256 `8657496df8d33e9d67ddf8c05b66d1f3768b211c8352d794fb9ff387609d16a2`. The input is compact JSON mapping sorted relative paths to the following SHA256 values.

| Relative path | SHA256 |
| --- | --- |
| `_locales/en/messages.json` | `adfe0aee70b18b9686dbc1fa2326c86616816204c7e7d172c54530f7b16ea5d3` |
| `_locales/ja/messages.json` | `ff149027911375b618b75cf3c9756932455b5f8b7848ee828e4826ae743bab85` |
| `dist/content.js` | `c97d374292bd842c02bf6c558086f5360f8ce193c6bb0caf3d9eb92dce2fc5e4` |
| `dist/worker.js` | `d358955c4c1c1fd94d5d7a067297eeaac825f59a1c43510e15de5b5e7ec07114` |
| `icons/icon128.png` | `db5396a52537cea39e9bf30a104b9f32823c0a8b27a43c909cb5713d81782269` |
| `icons/icon16.png` | `f485b9ff27d48b5586c01e554c0ef87857c26199779b66113b2eb334e87e2da7` |
| `icons/icon32.png` | `3e290a9a5545065533cdfb307f38a023f2a4de3388387fa2ba97ed1c69029b66` |
| `icons/icon48.png` | `903c7b461029cb8e1147fc1c5d94a5f251c78c884c5b5e139928ace91160ceb3` |
| `manifest.json` | `792e405036d8c647eb218af7ca92a0db5ec57b67ca84c089c1920779d7a52179` |
| `popup/popup.css` | `ca7ae82d504250be4be03f8cadea5b62414bef1f91a51564fd09cea513384955` |
| `popup/popup.html` | `11661130529ae7db52a868f98ffdb6bbf9166087f3ffc9631b99c5c554e53786` |
| `popup/popup.js` | `bc621a102baffd06ce6e710bca223b8eebd20d30cb1c9afdb1e734f0414f51e9` |
| `src/settings-core.js` | `f91ecf53575ece372053b249a9400968d43c58203774819b34f789d7a9117a48` |

## Reproduce

Use the isolated review checkout and point to the original workspace with pinned prior Artifacts. The emit command requires a new destination. The final command is read-only.

```powershell
$env:LIVEFLOW_PRIOR_ARTIFACT_ROOT = 'C:/Users/obser/Workspace/LiveFlow'
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2 --d10-r4-r-a2-r
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2 --emit-d10-r4-r-a2-r
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2 --verify-existing-d10-r4-r-a2-r
```
