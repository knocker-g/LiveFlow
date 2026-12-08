# D10-R4 H2-CORR offline qualification

The fixed GEN2-R-I baseline is `ebe48596fda9b405fc5f2e441fb0186133898644`. Its artifact aggregate is `d28057a484d0d716041ec51a94196528baf967df346557616ea189bb44e303ca`. The checkpoint `checkpoint/d10-r4-r-gen2-r-i-host-20261208` resolves to the same commit on the remote. All six earlier checkpoint references retained their pinned SHAs.

## Trace contract

`LF_D1_CORR` messages contain the actor, fixed event and outcome, sanitized metadata, local sequence and `CROSS_CONTEXT_UNKNOWN`. Object and string aliases are allocated in memory in each reporter. They have no meaning across actors, reloads or Worker instances. The log includes a Worker incarnation boundary from the existing generated value, an explicit revocation event from the Worker and paired Content route/connection events. Content Navigation links new and prior observed states. H1 records retain the originating Owner's Navigation and DATA operation, including when Full-L1 and local transport complete at different points.

A gate records its result after the original predicate runs. When an earlier gate denies or waits, every predicate skipped by short circuit is **NOT_EVALUATED**. A missing row can also reflect the bounded sink, so absence alone cannot identify a specific failure. The Worker distinguishes courier-validated clean absence from the other MAIN outcomes, and separately records the existing settlement acknowledgment. The absence callback creates a B witness only on its original qualified path. No missing-data classification establishes hydration or a target's currentness.

Examples from the offline traces, in actor-local order:

- Direct B initial denial on the original Port. Worker: `TYPED_ABSENCE` → acknowledged DATA settlement → `B_WITNESS_CREATED` → C `B_WITNESS PASS`. Content: B `B_CANDIDATE_AFTER_RESULT PASS` → C `POST_OWNER_ASSOCIATION PASS` → new Owner admission.
- B R3 child clean denial. Worker: `PREDECESSOR_TARGET_LAG` → `TYPED_ABSENCE` → acknowledged DATA settlement → `B_NON_INITIAL_OPERATION DENIED` for the same child. Content: C `B_POST_CANDIDATE DENIED`. A subsequent witness logged for C's own ordinary initial operation does not prove a B witness.
- Disconnect then reconnect. Content: old Port `PORT_DISCONNECTED_CAUSE_UNKNOWN` → new Port `PORT_RECONNECTED` → `CONNECTION_CURRENT DENIED` for C. Worker replacement additionally starts a new reporter; its sequence and alias numbering begin anew. Content cannot infer replacement from disconnect.
- Withheld route after disconnect leaves the new connection unconfirmed. No C DATA starts.

Each reporter emits at most 192 correlation lines and allocates at most 768 aliases. A 1,000-distinct-event test verified saturation and preservation of the instrumented predicate value. No raw Target, URL, operation ID, continuation, token, comment or payload is included in correlation output. The sink is guarded and no log state is persisted. There is no shared correlation value, so equality of local alias numbers has no cross-context interpretation.

## Focused results

| Fixture | MAIN | CLAIM | BEGIN | Fetch | Admission | Animation | Publication | C child |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| direct | 4 | 2 | 2 | 2 | 2 | 2 | 0 | yes |
| lagClean | 4 | 1 | 1 | 1 | 1 | 1 | 0 | no |
| lagGeneric | 4 | 1 | 1 | 1 | 1 | 1 | 0 | no |
| lagUnknown | 3 | 1 | 1 | 1 | 1 | 1 | 0 | no |
| disconnect | 2 | 1 | 1 | 1 | 1 | 1 | 0 | no |
| reconnect | 3 | 1 | 1 | 1 | 1 | 1 | 0 | no |
| replacement | 3 | 1 | 1 | 1 | 1 | 1 | 0 | no |

For each of the seven cases, the fixed disk baseline and candidate matched the full private Port message sequence, durable rows and effects under normal logging, missing correlation sink and throwing correlation sink. The fixture compared local MAIN invocation, DOM lookup and property-descriptor probe counts, Timer calls, observer registrations, admission, accounting and animation. The Worker-replacement control reinstalled the actual composed Worker bundle against the same fixture DB and bound future Ports to the replacement listener. The positive path and the interrupted cases remained distinguishable.

The existing GEN2 fixture passed 37 cases and its ledger checks, including Full-L1, cancellation, ACK loss, Slot/cadence, active UNKNOWN and R-A2-R/R-A3 interactions. Focused R3, UI-A2-R, AUTH1-A and CD3-P controls also passed. These are offline synthetic controls. Host CP3 cause and disconnect cause remain UNKNOWN. A lifecycle transition unobserved by an actor cannot be reconstructed from the output.

## Build and preservation

The qualifier requires equality with the fixed disk baseline before adding the opt-in. Content changed only `d1-console`, `dev-b-authority`, `dev-d-client` and `dev-d-reconcile`. Worker changed only `d1-console`, `dev-b-authority` and the budget-spent observation in `persistent-store`. Graphs remained at 42 and 8 modules, and the endpoint set was unchanged. Manifest differences are restricted to display name. The remaining ten files are byte-identical. The Artifact contains no fixture code. Policy, READ authority, DATA behavior and timeouts are unchanged.

Run the following in the isolated checkout on Node v24.12.0. Set the environment variable to the directory that contains the prior `build` tree. Replace the last option with `--verify-existing-d10-r4-h2-corr` for read-only verification, or `--d10-r4-h2-corr` for test-only execution.

```powershell
$env:LIVEFLOW_PRIOR_ARTIFACT_ROOT = '<prior artifact root>'
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2 --emit-d10-r4-h2-corr
```

Emitter and read-only verifier matched all 13 files. The prior 28 Artifacts / 364 files matched before and after, per file and in aggregate `81fe92b7097f1362fb6d2fce0fd6134487231ca73624f3af73041e03f838a4d7`. Original HEAD, index, tracked diff and Git-visible untracked fingerprint matched. Generated bundles remain local.

- Artifact `build/d-secure-v1-d10-r4-h2-corr-20261208/`
- Aggregate `1885f4037878dc4d9e2885458c7b84d7503fb55e406171658e60608f02168e2c`, SHA256 of the compact JSON object from sorted relative paths to per-file hashes.

| File | SHA256 |
| --- | --- |
| `_locales/en/messages.json` | `adfe0aee70b18b9686dbc1fa2326c86616816204c7e7d172c54530f7b16ea5d3` |
| `_locales/ja/messages.json` | `ff149027911375b618b75cf3c9756932455b5f8b7848ee828e4826ae743bab85` |
| `dist/content.js` | `f251fdd3d53c3cbdda20257e00a9bd4723c427770708fd56a30895cd379f5ec7` |
| `dist/worker.js` | `3246b128ba482f0e9f4525894f3e27203c9935bd170c9270d02e68da69ccbb90` |
| `icons/icon128.png` | `db5396a52537cea39e9bf30a104b9f32823c0a8b27a43c909cb5713d81782269` |
| `icons/icon16.png` | `f485b9ff27d48b5586c01e554c0ef87857c26199779b66113b2eb334e87e2da7` |
| `icons/icon32.png` | `3e290a9a5545065533cdfb307f38a023f2a4de3388387fa2ba97ed1c69029b66` |
| `icons/icon48.png` | `903c7b461029cb8e1147fc1c5d94a5f251c78c884c5b5e139928ace91160ceb3` |
| `manifest.json` | `6d83684984503509cfeab6cc83120860f5aac0539075e1bad250381178cc31e7` |
| `popup/popup.css` | `ca7ae82d504250be4be03f8cadea5b62414bef1f91a51564fd09cea513384955` |
| `popup/popup.html` | `11661130529ae7db52a868f98ffdb6bbf9166087f3ffc9631b99c5c554e53786` |
| `popup/popup.js` | `bc621a102baffd06ce6e710bca223b8eebd20d30cb1c9afdb1e734f0414f51e9` |
| `src/settings-core.js` | `f91ecf53575ece372053b249a9400968d43c58203774819b34f789d7a9117a48` |
