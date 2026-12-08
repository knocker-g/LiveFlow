# D10-R4-R-AUTH1-A readiness order qualification

Result PASS_OFFLINE on Node v24.12.0. Fixed R-A3 commit `aa89822cc86d1144cb73057a8e142c3862342317` and disk aggregate `40f4978783ecd77f3990b0cf1b0455c034a5300ea86f1b727b1d04d290ff01f5`. KNO-232 approval `93c44779-df25-4fec-82f0-e6aaa9d54366`, KNO-240 approval `898b8ce5-0699-4a87-b8d1-ec8ffeb6a3f0`, independent review `f1228b3b-9f0f-4292-b8df-1656e125e156`.

The original local discriminator `.tmp/d10-r-auth1-discriminator.cjs` matched SHA256 `36f685c1e6d0589ea2abb94254a5a46b97c5499d98753b2a43b413e5304b53ef`. Its fixed-disk RED and denial controls were rerun before implementing the candidate. The review fixture reproduces RED on pinned disk and GREEN on actual composed R-AUTH1-A. D0, B0, R3, and the existing disk adapter provide the witness and runtime fixtures. Predicate instrumentation records existing evaluations without re-reading media facts.

## Scope and results

The isolated Reader forwards a private known-WAIT boolean from already-captured native readyState and ended. Only integer readyState 0 or 1 with ended exactly false can supply that fact. The private Replay Owner preserves SUSPENDED/AD before AD_EXIT_READY under original currentness and visible, non-ad, non-seeking conditions. READY resumes through the original control transition, binding, Capability, unused Authority and accounting gates. Strict loss of references remains terminal. Worker is byte-identical to R-A3. Composed changes are limited to Content acquisition-owner and dev-b-authority.

- RED retained unused Authority at AD_ENTER. At AD_EXIT, transient invalid Timing caused candidate-present INSPECT to return POLICY_DENIED before readiness was checked. The Owner terminalized. GREEN retained the same Owner and existing Seek Authority. WAIT had no new INSPECT, DATA, MAIN, CLAIM, BEGIN, fetch or animation. READY produced exactly one AD_EXIT recovery with that unused Authority.
- Repeated WAIT, ad re-entry, Pause/Resume and two ad episodes passed. The second episode used a fresh Authority from an intervening valid response. Seek and Hidden took precedence. Navigation, Port disconnect and Watch/Player/Video loss terminalized the old Owner. Later notifications produced no old effects.
- READY with invalid Timing, unknown readiness with invalid Timing, and foreign binding at INSPECT denied. Ended media used the original path and produced no new fetch. Consumed or absent Seek Authority stayed unavailable.
- A peer CLAIM occupied the shared slot. The Owner's pre-BEGIN operation received actual NO_DEBIT and never reached BEGIN. Known dispatched settlement discarded the stale response and allowed regular recovery. Genuine UNKNOWN retained its accounting state, without new BEGIN/fetch or successor DATA.
- R3 exact predecessor recovery completed Full-L1 before successor DATA. The successor used its own fresh Authority after its ad. Duplicate continuation, stale publication and public publication were zero in selected scenes. The separate incumbent cross-generation Continuation risk remains open.
- The changed profile passed selected R-A3 discovery, UI-A2-R Bar/Display, Live/Replay, R3, CD3-P paused Seek retention and affected Full-L1 tests.

| Case | DATA / MAIN / CLAIM / BEGIN / fetch / animation |
| --- | --- |
| R-A3 RED | 1 / 1 / 1 / 1 / 1 / 1 |
| normal | 1 / 1 / 3 / 3 / 3 / 2 |
| readyWait | 1 / 1 / 3 / 3 / 3 / 2 |
| wait | 1 / 1 / 3 / 3 / 3 / 2 |
| capability | 1 / 1 / 1 / 1 / 1 / 1 |
| missing | 1 / 1 / 1 / 1 / 1 / 1 |
| consumed | 1 / 1 / 3 / 3 / 3 / 2 |
| dispatched | 1 / 1 / 4 / 4 / 4 / 2 |
| unknown | 1 / 1 / 4 / 2 / 2 / 1 |
| ended | 1 / 1 / 1 / 1 / 1 / 1 |
| unknownReady | 1 / 1 / 1 / 1 / 1 / 1 |
| repeated | 1 / 1 / 5 / 5 / 5 / 4 |
| successor | 3 / 3 / 4 / 4 / 4 / 3 |
| actualNoDebit | 2 / 2 / 5 / 3 / 3 / 2 |

Counts include the peer in the NO_DEBIT case and legitimate subsequent Sequential activity in the positive paths. Host cause and real browser timing remain unknown. Genuine Authority depletion and Media Currentness GAP remain separate open work.

## Artifact

`build/d-secure-v1-d10-r4-r-auth1-a-20261208/`, 13 files, Content 42 modules, Worker 8. Only Content and manifest display name differ from R-A3. Exact readback and read-only verification matched the emitted file map. Module graph, endpoints and permissions match. All 26 prior artifacts and 338 files retained the inventory aggregate `b7ff2dcff2a5124652d5f671aa767e8f4db49077ef1252ed820529021c0fb482`. Original HEAD, index, tracked patch and Git-visible untracked fingerprints matched. Five fixed checkpoints matched.

Aggregate SHA256 `5bed4bdada149a20db3d5ec61b502982837f32f4b412b47a7f9835e52ad00e47`. The input is compact JSON mapping sorted relative paths to file SHA256.

| Relative path | SHA256 |
| --- | --- |
| `_locales/en/messages.json` | `adfe0aee70b18b9686dbc1fa2326c86616816204c7e7d172c54530f7b16ea5d3` |
| `_locales/ja/messages.json` | `ff149027911375b618b75cf3c9756932455b5f8b7848ee828e4826ae743bab85` |
| `dist/content.js` | `9caff7e326c471a9c7af3ca58a4d3f3f683dad431d6b45c87d5364d60624e9d0` |
| `dist/worker.js` | `d358955c4c1c1fd94d5d7a067297eeaac825f59a1c43510e15de5b5e7ec07114` |
| `icons/icon128.png` | `db5396a52537cea39e9bf30a104b9f32823c0a8b27a43c909cb5713d81782269` |
| `icons/icon16.png` | `f485b9ff27d48b5586c01e554c0ef87857c26199779b66113b2eb334e87e2da7` |
| `icons/icon32.png` | `3e290a9a5545065533cdfb307f38a023f2a4de3388387fa2ba97ed1c69029b66` |
| `icons/icon48.png` | `903c7b461029cb8e1147fc1c5d94a5f251c78c884c5b5e139928ace91160ceb3` |
| `manifest.json` | `865b193449746a3ecb0b354307b0c6c693073ab9047040f6215c2dd242b7dbc2` |
| `popup/popup.css` | `ca7ae82d504250be4be03f8cadea5b62414bef1f91a51564fd09cea513384955` |
| `popup/popup.html` | `11661130529ae7db52a868f98ffdb6bbf9166087f3ffc9631b99c5c554e53786` |
| `popup/popup.js` | `bc621a102baffd06ce6e710bca223b8eebd20d30cb1c9afdb1e734f0414f51e9` |
| `src/settings-core.js` | `f91ecf53575ece372053b249a9400968d43c58203774819b34f789d7a9117a48` |

## Reproduce

Use the isolated review checkout with the pinned artifact directory. Emission requires a fresh destination.

```powershell
$env:LIVEFLOW_PRIOR_ARTIFACT_ROOT = 'C:/Users/obser/Workspace/LiveFlow'
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2 --d10-r4-r-auth1-a
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2 --emit-d10-r4-r-auth1-a
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2 --verify-existing-d10-r4-r-auth1-a
```
