# D10-R4-R-GEN2-R-I qualification

PASS_OFFLINE on Node v24.12.0. Fixed baseline `7a0a667dc458a56f0e5250893e21dba66a973607`. Fixed R-AUTH1-A disk aggregate `5bed4bdada149a20db3d5ec61b502982837f32f4b412b47a7f9835e52ad00e47`. KNO-232 implementation approval `47f391b9-54e9-45e0-9e95-1a484eed3f59` and A/B/C design approval `e02c9d64-17da-43e4-b73b-d2c1dbfbfe80`. The six fixed checkpoint references were verified.

## Boundaries

- The isolated Content Reconciler consults the actual retirement coordinator and exact Full-L1 receipt, then the existing separate transport gate. It binds the still-current navigation to exact A/B/C, the original connection and the original C parent. The private Port carries only a scoped DATA association. Worker trusts that Content-only producer for retirement and navigation evidence and independently checks its own admission, explicit revocation, request, Port and outcome facts.
- An acknowledged B clean absence is captured inside the original Worker, using the existing validated Courier result and settlement. B keeps its ordinary denial and cannot create a child. An abandoned or ACK-lost operation cannot be recovered from a terminal row. C only becomes eligible after its own validated clean absence and terminal settlement. The existing 2,000 ms one-shot and fresh post-parent source cue independently gate the child. No Slot is occupied while waiting.
- The same existing DATA transaction validates exact A SPENT/READY and source identity and sets its monotonic debit, C followed, child SPENT and active Slot. Legacy rows without the debit remain eligible under all other checks. A itself may be an admitted child. A committed debit is preserved across denial, cancellation and lost ACK. No extra store, ledger row for the marker, or READ grant is introduced.
- The Worker checks child eligibility before reservation, inside the transaction, before invoking the fixed MAIN, at result qualification, and before offering it. The original Content rejects stale result/Admission even if a Worker offer was already in flight. Reuse of the old READ Authority is prohibited by the existing Admission and READ gates. The approved same-Document race can execute one previously qualified fixed MAIN before Worker observes cancellation. There is no claim of atomic cross-context currentness or detection of an unobserved ABA.

## Tests

The RED fixed disk ran the original A→B→C negative with C hydration. It produced 3 / 1 / 1 / 1 / 0 MAIN / fetch / Admission / animation / public publication. GREEN snapshot variants each produced 4 / 2 / 2 / 2 / 0, including the original A baseline. Prepared C used the normal route without a child. The second successful chain debited the previously admitted child as the new retired A. A concurrent alternative child and a second independently eligible parent against the same A could not obtain a second durable debit. The store-level serial transaction check verified that known cadence wait leaves all rows untouched and ordinary DATA still proceeds after debit.

| Fixture | MAIN / fetch / Admission / animation / public publication | Child ledger |
| --- | --- | --- |
| positive | 4 / 2 / 2 / 2 / 0 | READY |
| staleB | 4 / 2 / 2 / 2 / 0 | READY |
| staleC | 4 / 2 / 2 / 2 / 0 | READY |
| readyC | 3 / 2 / 2 / 2 / 0 | – |
| second | 7 / 3 / 3 / 3 / 0 | – |
| null | 3 / 1 / 1 / 1 / 0 | – |
| accessor | 3 / 1 / 1 / 1 / 0 | – |
| exception | 3 / 1 / 1 / 1 / 0 | – |
| malformed | 3 / 1 / 1 / 1 / 0 | – |
| bSettle | 2 / 1 / 1 / 1 / 0 | – |
| bAck | 3 / 1 / 1 / 1 / 0 | – |
| cSettle | 3 / 1 / 1 / 1 / 0 | – |
| cAck | 3 / 1 / 1 / 1 / 0 | – |
| unretired | 1 / 1 / 1 / 0 / 0 | – |
| wrongAssociation | 3 / 1 / 1 / 1 / 0 | – |
| top | 3 / 1 / 1 / 1 / 0 | – |
| topBefore | 3 / 1 / 1 / 1 / 0 | – |
| aba | 3 / 1 / 1 / 1 / 0 | – |
| missingA | 3 / 1 / 1 / 1 / 0 | – |
| malformedA | 3 / 1 / 1 / 1 / 0 | – |
| foreignA | 3 / 1 / 1 / 1 / 0 | – |
| cancelBefore | 3 / 1 / 1 / 1 / 0 | – |
| cancelReserved | 3 / 1 / 1 / 1 / 0 | DENIED |
| abortReserve | 3 / 1 / 1 / 1 / 0 | – |
| lostReserve | 3 / 1 / 1 / 1 / 0 | RESERVED |
| mainHeld | 4 / 1 / 1 / 1 / 0 | DENIED |
| inTransit | 4 / 1 / 1 / 1 / 0 | READY |
| dispatchRace | 4 / 1 / 1 / 1 / 0 | READY |
| concurrent | 4 / 2 / 2 / 2 / 0 | READY |
| peer | 5 / 2 / 2 / 2 / 0 | READY |
| noCue | 3 / 1 / 1 / 1 / 0 | – |
| foreign | 4 / 2 / 2 / 2 / 0 | READY |
| reconnect | 3 / 1 / 1 / 1 / 0 | – |
| restart | 3 / 1 / 1 / 1 / 0 | – |
| knownWait | 5 / 2 / 2 / 2 / 0 | READY |
| unknownMain | 4 / 1 / 1 / 1 / 0 | RESERVED |
| transportFence | 1 / 1 / 1 / 1 / 0 | – |

The known-cancellation-before-MAIN control kept the debit and released the Slot by exact DENIED settlement. The in-flight MAIN control suppressed the offer after known invalidation. The stale-offer and delayed-cancellation race controls each allowed at most one MAIN and produced no extra READ, Admission, animation or publication. Failed whole-reservation transaction left A, C and the child untouched. Lost reserve ACK and genuine MAIN transport loss kept the child RESERVED and Slot held. Real peer controls covered both waiting behind a child and a child waiting on a peer with the same operation, without establishing long-term fairness.

Regression used the existing R-A3 first-owner and wait test, R-A2-R parent/child cancellation, exact R3 predecessor, Mode Transition positive, R-AUTH1-A ad readiness and affected Full-L1/READ accounting, UI-A2-R Bar/Display, CD3-P Pause and normal Live/Replay. No browser or Host verification.

## Artifact

`build/d-secure-v1-d10-r4-r-gen2-r-i-20261208/` contains 13 files. The module graph 42/8, fixed endpoints and permissions match baseline. Changed paths are Content, Worker and manifest display name. Content modules are dev-b-authority and dev-d-reconcile. Worker modules are dev-b-authority and persistent-store. The changed Worker storage path is the DATA reservation transaction. Existing READ START/CLAIM/BEGIN/settle, Replay Control Plane and executor modules retain their prior contracts. Exact readback and read-only verify-existing matched.

All 27 prior Artifacts and 351 files retain the inventory aggregate `7c97bdce433929c04d4059c79616e530eae040d5579b7dae618acd10a591e899`. Original HEAD, index, tracked patch and Git-visible untracked fingerprints matched. Artifact aggregate `d28057a484d0d716041ec51a94196528baf967df346557616ea189bb44e303ca` is SHA256 of compact JSON mapping sorted relative paths to the hashes below.

| Relative path | SHA256 |
| --- | --- |
| `_locales/en/messages.json` | `adfe0aee70b18b9686dbc1fa2326c86616816204c7e7d172c54530f7b16ea5d3` |
| `_locales/ja/messages.json` | `ff149027911375b618b75cf3c9756932455b5f8b7848ee828e4826ae743bab85` |
| `dist/content.js` | `40d7c9871119a529482013640a2e484d8714a14349ad0458fc4947da5f8e47eb` |
| `dist/worker.js` | `64dfed20afc426242471f29488345ee37b8480c321a4627fadf1d7c5e20181b0` |
| `icons/icon128.png` | `db5396a52537cea39e9bf30a104b9f32823c0a8b27a43c909cb5713d81782269` |
| `icons/icon16.png` | `f485b9ff27d48b5586c01e554c0ef87857c26199779b66113b2eb334e87e2da7` |
| `icons/icon32.png` | `3e290a9a5545065533cdfb307f38a023f2a4de3388387fa2ba97ed1c69029b66` |
| `icons/icon48.png` | `903c7b461029cb8e1147fc1c5d94a5f251c78c884c5b5e139928ace91160ceb3` |
| `manifest.json` | `3a489ab4bd17d3fc9bafc0ba73c6c8e4bbafe82d576444eba34ff8600a8f3c02` |
| `popup/popup.css` | `ca7ae82d504250be4be03f8cadea5b62414bef1f91a51564fd09cea513384955` |
| `popup/popup.html` | `11661130529ae7db52a868f98ffdb6bbf9166087f3ffc9631b99c5c554e53786` |
| `popup/popup.js` | `bc621a102baffd06ce6e710bca223b8eebd20d30cb1c9afdb1e734f0414f51e9` |
| `src/settings-core.js` | `f91ecf53575ece372053b249a9400968d43c58203774819b34f789d7a9117a48` |

## Reproduce

Use the isolated review checkout and original artifact root. Emission requires a fresh directory. Verify-existing is read-only.

```powershell
$env:LIVEFLOW_PRIOR_ARTIFACT_ROOT = 'C:/Users/obser/Workspace/LiveFlow'
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2 --d10-r4-r-gen2-r-i
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2 --emit-d10-r4-r-gen2-r-i
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2 --verify-existing-d10-r4-r-gen2-r-i
```

Host behavior, long-run shared fairness and cumulative row growth remain unqualified. Successful C recovery is bounded to one child per exact retired A, and a failed child can exhaust that opportunity. The incumbent generation risk, Replay GAP and genuine Authority depletion stay open.
