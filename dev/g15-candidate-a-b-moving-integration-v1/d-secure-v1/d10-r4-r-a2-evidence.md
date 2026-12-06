# D10-R4-R-A2 isolated source discovery

Baseline `1a9124b3ddf05fe3db1ac7f6cb95c8f17313a96c`. Result `PASS_OFFLINE` for the isolated profile on Node v24.12.0. The scoped approval covers a continuously observed direct Watch-to-Watch transition before the first Owner admission in the document. The existing cross-generation Continuation issue remains an open release gate.

The Reconciler tracks the immediately previous observed Navigation, including TOP, and binds the attempt to the original private connection. An observed continuity loss, disconnect, or first Owner admission closes discovery eligibility for the document. The preceding Watch must have reached a same-connection attempt. A post-settlement Source cue only schedules existing reevaluation. The parent retains denial of Admission and READ.

The fixed private Courier's observed `IS_CONVERSATION_BAR_MISSING` and validated MAIN error are combined with definitive local settlement. The new `SOURCE_DISCOVERY_ABSENCE` result carries no source payload and is separate from R3 predecessor lag. Snapshot currentness and captured Target attribution remain unknown. The original Store transaction atomically sets parent `followed` and reserves a distinct SPENT child, keeping the 100 ms cadence and shared slot. No grandchildren are eligible. Both Worker qualification and offer require the exact private child. Replay then uses the existing receipt, currentness, capability, admission, and READ gates.

## Focused qualification

Counts below are whole-fixture DATA / MAIN / READ / animation. The starting no-chat Watch contributes one DATA and one MAIN.

| Fixture | Outcome |
| --- | --- |
| Prior and current snapshot absence at B, UI-A2-R | 2 / 2 / 0 / 0 each |
| Prior and current snapshot absence at B, R-A2 | 3 / 3 / 1 / 1 each, zero admission or READ from the parent |
| Permanent absence and late hydration | 3 / 3 / 0 / 0 each, additional cues leave the counts unchanged |
| Hydration without a later cue | 2 / 2 / 0 / 0 |
| Concurrent children on one private Port | One child extraction, one consumed parent |
| Cross-tab | Peer waits with the child occupying the shared slot, then progresses through its ordinary budget wake. Total 4 / 4 / 0 / 0 |
| Repeated observed SPA with permanent absence | 7 / 7 / 0 / 0 over initial Watch and three transitions, 7 DATA rows with 3 followed parents |
| R3 Archive-to-Archive exact predecessor recovery | 3 / 3 / 2 / 2 |
| Additional regressions | UI-A2-R bar, cold OFF and OFF/ON, direct Live and Replay, ordinary SPA, Full-L1 gates, existing accounting and READ UNKNOWN controls |

The 27 named cases plus the repeated SPA and incumbent-owner fixtures exercise the actual composed private path. Negative controls cover null, accessor, exception, malformed and transport-unknown responses, unknown parent settlement, wrong Target, missing Replay receipt, invalid Replay timing, TOP, observed ABA, observed continuity loss, foreign Port and Document, reconnect, Worker replacement, stale child, and old in-flight READ. The first-owner restriction blocks discovery after an incumbent Owner. The fixture counted zero public publication events.

An observed navigation cancellation during a successfully committed DATA reservation can leave the slot fail-closed before extraction. Existing definite settlement and genuine UNKNOWN rules are preserved. Untested limits include sustained multi-tab fairness, cumulative row retention, unobserved ABA, silent or late hydration, and real server behavior. Fixture progress is synthetic and is insufficient to infer Host continuity.

## Artifact

`build/d-secure-v1-d10-r4-r-a2-20261206/` contains 13 files. Content has 42 modules and Worker has 8. Module graphs and fixed endpoints match UI-A2-R. Only `dist/content.js`, `dist/worker.js`, and `manifest.json` (display name) differ from UI-A2-R. The original checkout's HEAD, index, tracked patch and Git-visible untracked fingerprint matched before and after the build. All 23 prior Artifacts and 299 files retained the same SHA256 map aggregate `4a6f1a0f089b226cd00e62e2773c82479648437579016383a10d55d8ce0db7ff`.

Aggregate SHA256 `67abba3a9aa38023bc1e893e8f53ccfee9de6130edcdb2194e61d6f80c5d8559`. The input is compact JSON mapping sorted relative paths to the following SHA256 values. Exact disk readback passed. Read-only verification returned the same map and aggregate.

| Relative path | SHA256 |
| --- | --- |
| `_locales/en/messages.json` | `adfe0aee70b18b9686dbc1fa2326c86616816204c7e7d172c54530f7b16ea5d3` |
| `_locales/ja/messages.json` | `ff149027911375b618b75cf3c9756932455b5f8b7848ee828e4826ae743bab85` |
| `dist/content.js` | `c97d374292bd842c02bf6c558086f5360f8ce193c6bb0caf3d9eb92dce2fc5e4` |
| `dist/worker.js` | `1bd3e156ab28288753168cfba8da6acd78793e7a7107861662fa20d117f515bc` |
| `icons/icon128.png` | `db5396a52537cea39e9bf30a104b9f32823c0a8b27a43c909cb5713d81782269` |
| `icons/icon16.png` | `f485b9ff27d48b5586c01e554c0ef87857c26199779b66113b2eb334e87e2da7` |
| `icons/icon32.png` | `3e290a9a5545065533cdfb307f38a023f2a4de3388387fa2ba97ed1c69029b66` |
| `icons/icon48.png` | `903c7b461029cb8e1147fc1c5d94a5f251c78c884c5b5e139928ace91160ceb3` |
| `manifest.json` | `3c047675ee0fd26a1605340e14b406abaa99d4dd0df69ac34b49e668c1dc34d2` |
| `popup/popup.css` | `ca7ae82d504250be4be03f8cadea5b62414bef1f91a51564fd09cea513384955` |
| `popup/popup.html` | `11661130529ae7db52a868f98ffdb6bbf9166087f3ffc9631b99c5c554e53786` |
| `popup/popup.js` | `bc621a102baffd06ce6e710bca223b8eebd20d30cb1c9afdb1e734f0414f51e9` |
| `src/settings-core.js` | `f91ecf53575ece372053b249a9400968d43c58203774819b34f789d7a9117a48` |

## Reproduce

From the isolated review checkout, point the environment variable to the original workspace that contains the pinned prior Artifacts. Use the first command only with a fresh destination. The second performs read-only verification.

```powershell
$env:LIVEFLOW_PRIOR_ARTIFACT_ROOT = 'C:/Users/obser/Workspace/LiveFlow'
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2 --emit-d10-r4-r-a2
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2 --verify-existing-d10-r4-r-a2
```
