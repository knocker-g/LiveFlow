# D10-B0 Replay lifecycle discrimination

Baseline: `eddc27849e7ede7ea261ec183ad2effd0f5fd055`. Node 24.12.0. The test mode drives the existing D10-A1-R Content and Worker bundles in memory through the D10 Archive fixture, private Port and fixture IndexedDB. The observer captures the existing read-only Owner status and restores the native freeze method. Synthetic responses and fixture clocks introduce no real READs. No runtime sources or artifacts changed.

## Representative cases

| Area | Case | Finding | First failing boundary or observed effect |
| --- | --- | --- | --- |
| Initial alignment | Nonzero start, aligned coverage | PASS | Bootstrap and Sequential each start one text animation in the composed fixture. |
| Initial alignment | Coverage outside | CONTINUITY_FAILURE | Intentional Bootstrap non-acceptance leaves Parser Audit UNKNOWN and Collector reports PROOF_UNFINALIZED_OR_FOREIGN. No old animation. One REANCHOR starts current animation and resumes Sequential. |
| Initial alignment | Coverage UNKNOWN | CONTINUITY_FAILURE | Same first failure and recovery as outside coverage. |
| Initial alignment | No REANCHOR authority | EXPECTED_POLICY_DENIAL | REPLAY_ALIGNMENT_HOLD. No supplemental READ or animation. Audit UNKNOWN also occurs. |
| Pause | Idle | PASS | SUSPENDED, no dispatch while paused. Resume dispatches Sequential with a fresh authority and starts new animation. |
| Pause | Definitive NO_DEBIT | CONTINUITY_FAILURE | Owner terminal REPLAY_PAUSED_IN_FLIGHT with BEGIN_NOT_REACHED. Resume neither dispatches nor starts a new animation. |
| Pause | Sequential already dispatched | CONTINUITY_FAILURE | Owner terminal REPLAY_PAUSED_IN_FLIGHT first. POST_BEGIN_UNKNOWN subsequently blocks further dispatch, as required. |
| Seek | Idle with authority | PASS | Old pending is cleared. One SEEK REANCHOR starts current animation and resumes Sequential. |
| Seek | Definitive NO_DEBIT | CONTINUITY_FAILURE | BEGIN_NOT_REACHED, then AUDIT_RECEIPT_UNKNOWN in a nonterminal interruption. One valid REANCHOR starts current animation. |
| Seek | Sequential already dispatched | EXPECTED_POLICY_DENIAL | Late response is not accepted. Sticky POST_BEGIN_UNKNOWN holds the replacement READ before BEGIN. |
| Seek | No REANCHOR authority | EXPECTED_POLICY_DENIAL | REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE, pending cleared, no supplemental READ. |
| Ad | Idle | PASS | No dispatch during Ad. One AD_EXIT REANCHOR starts current animation and resumes Sequential. |
| Ad | Definitive NO_DEBIT | CONTINUITY_FAILURE | Same nonterminal pre-BEGIN audit failure as Seek. No old dispatch. One legitimate AD_EXIT REANCHOR starts current animation. |
| Ad | Sequential already dispatched | EXPECTED_POLICY_DENIAL | Late response is not accepted. Sticky POST_BEGIN_UNKNOWN holds the replacement READ before BEGIN. |
| Visibility | Idle Background to Foreground | PASS | No dispatch while hidden. Old pending cleared. One FOREGROUND REANCHOR, current animation and Sequential. |
| Rate | 1× to 2× | PASS | Future pending stays pending until media is due. Two text animation starts from one READ. |
| Coverage hole | Progress | PASS | One COVERAGE_HOLE REANCHOR, future pending preserved, new animation and Sequential. |
| Coverage hole | No progress, same episode | PASS | No second REANCHOR, no early animation, pending retained and Sequential continues. |
| Post-BEGIN SPA | Late fetch result | EXPECTED_POLICY_DENIAL | Old Owner CURRENTNESS_INVALID then settled UNKNOWN with no accepted response, animation, replay or successor DATA. |
| Post-BEGIN SPA | Body read in progress | EXPECTED_POLICY_DENIAL | Same denial after body abort. The fixture settles a partial body and sees no stale commit or successor DATA. |

The intentional Bootstrap discard and the nonterminal BEGIN_NOT_REACHED interruption are different proof gaps. D10-A1-R's terminal pre-BEGIN proof does not cover either. Collector fault persisted in the traces even where same-owner Moving resumed. A later clean Full-L1 retirement of those owners was not established in these cases. Pause terminalization is a separate first failure at the Owner, including a definitive NO_DEBIT case where there is no ambiguity about whether BEGIN ran. The tests do not establish a blanket Association/currentness defect or a browser-wide root cause. The known post-BEGIN UNKNOWN holds remain required.

## Browser and preservation

The existing isolated Chromium harness uses a local file, synthetic media timing getters, real DOM and WAAPI, and blocks external connections. Its pre-existing Content probes instrument the pinned input in memory. One focused case verified moving transforms and advancing native animation time at nonzero position, before and after a rate change. A future message stayed hidden until due. DATA/READ/animation counts were 1/1/2, with zero FIRST_FAULT. The other animation counts in the table are composed fixture starts. Host qualification is outside this run.

The matrix reuses the D10 private archive Fixture and the KNO-79/98 conditions for idle recovery and Coverage Hole. Hidden × accounting overlap and duplicate unsupported-recovery combinations were not expanded because the representative Ad/Seek interruptions and explicit authority controls discriminate those accounting and grant boundaries. Hidden overlap itself remains unqualified. No full suite ran.

- D10-A1-R Content, 42 modules: `9b2a8b0aea3eda680ff1b024e4367d2200211cebd5f5edbba69218849893a77b`
- D10-A1-R Worker, 8 modules: `32aab87acba447597b51a7f26c21a5089d4b6e6890a27c935c84c921cafad399`
- Live B1-R pinned bundles byte-identical. All 16 artifacts and 208 output hashes verified before and after qualification.

## Reproduction

From the isolated review checkout, point the artifact root to the original checkout. Set the optional Chromium path to include the local WAAPI check.

```powershell
$env:LIVEFLOW_PRIOR_ARTIFACT_ROOT = '<original LiveFlow workspace>'
$env:LIVEFLOW_ISOLATED_CHROMIUM = '<isolated Chromium executable>'
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0
```

20 scenario assertions passed. Runtime behavior classified as 8 PASS, 6 EXPECTED_POLICY_DENIAL and 6 CONTINUITY_FAILURE. One local Chromium scenario passed separately.
