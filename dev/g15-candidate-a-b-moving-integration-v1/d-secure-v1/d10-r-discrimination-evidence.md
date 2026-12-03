# D10-R Seek and SPA discrimination

Baseline `df5e388a192c5d5b26a52d0b15212eceea50cd2c`. The Node fixture used the actual D10-C composed runtime, deterministic DOM and media, a private Port, and synthetic responses. All 30 targeted observations met their assertions, including expected blocked outcomes. Moving denotes a new fixture animation start. The first failing condition on YouTube Host remains unconfirmed.

| Case | Classification | First boundary | DATA / MAIN / READ / animations |
| --- | --- | --- | --- |
| spa/initial | PASS | NONE | 2 / 2 / 2 / 2 |
| spa/lag | SOURCE_DEFECT_REPRODUCED | WORKER_RECOVERY_REPLAY_NOT_QUALIFIED | 3 / 3 / 1 / - |
| spa/waitLive | PASS | NONE | 2 / 2 / 2 / 2 |
| spa/waitReplay | SOURCE_DEFECT_REPRODUCED | REPLAY_MEDIA_WAIT_NOT_HELD | 2 / 2 / 1 / - |
| spa/lateValid | CONTINUITY_LIMIT | LOCAL_TRANSPORT_UNKNOWN_FULL_L1 | 1 / 1 / 2 / - |
| spa/unknown | GENUINE_UNKNOWN | LOCAL_TRANSPORT_UNKNOWN_FULL_L1 | 1 / 1 / 2 / - |
| spa/archiveToLive | PASS | NONE | 2 / 2 / 2 / 2 |
| seekTokens/fresh | PASS | REPLACEMENT_USED | - / - / 4 / 3 |
| seekTokens/consumed | SOURCE_DEFECT_REPRODUCED | AUTHORITY_REPLACEMENT_DROPS_OLD | - / - / 2 / 2 |
| seekTokens/alias | SOURCE_DEFECT_REPRODUCED | ALIAS_REPLACES_AUTHORITY | - / - / 4 / 3 |
| seekTokens/ambiguous | SOURCE_DEFECT_REPRODUCED | FIRST_SEEK_ENTRY_REPLACES_AUTHORITY | - / - / 4 / 3 |
| seekTokens/oversized | SOURCE_DEFECT_REPRODUCED | BODY_GUARD_CONTINUATION | - / - / 2 / 2 |
| seekTokens/absent | PASS | OLD_AUTHORITY_PRESERVED | - / - / 4 / 3 |
| seekTokens/same | PASS | SAME_TOKEN_USED_ONCE | - / - / 4 / 3 |
| seekSequence/single | PASS | REANCHOR_SUCCEEDED | - / - / 2 / 2 |
| seekSequence/fresh | PASS | FRESH_AUTHORITY_RECOVERY | - / - / 4 / 3 |
| seekSequence/noFresh | CONTINUITY_LIMIT | REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE | - / - / 2 / 2 |
| seekSequence/unconsumed | PASS | LATEST_SEEK_BEFORE_CONSUMPTION | - / - / 2 / 2 |
| seekSequence/preFetch | CONTINUITY_LIMIT | REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE | - / - / 1 / 1 |
| seekSequence/inFlight | CONTINUITY_LIMIT | REPLAY_RECOVERY_AUTHORITY_UNAVAILABLE | - / - / 2 / 1 |
| seekAlignment/aligned | PASS | REANCHOR_SUCCEEDED | - / - / 2 / 2 |
| seekAlignment/before | EXPECTED_POLICY_DENIAL | REPLAY_ALIGNMENT_INVALID | - / - / 2 / 1 |
| seekAlignment/empty | CONTINUITY_LIMIT | REPLAY_ALIGNMENT_INVALID | - / - / 2 / 1 |
| seekAlignment/invalid | EXPECTED_POLICY_DENIAL | REPLAY_RESPONSE_INVALID | - / - / 2 / 1 |
| accounting/noDebit | PASS | FINITE_NO_DEBIT | - / - / 4 / 2 |
| accounting/reserved | PASS | NO_EMISSION_PROVEN | - / - / 3 / 2 |
| accounting/begin | PASS | NO_EMISSION_PROVEN | - / - / 3 / 2 |
| accounting/validBody | PASS | DISCARDED_SETTLEMENT_COMMITTED | - / - / 4 / 2 |
| accounting/unknown | GENUINE_UNKNOWN | SHARED_ACTIVE_RESERVATION | - / - / 2 / 1 |

- Initial Live-to-Replay and settled Archive-to-Live each completed Full-L1 before successor DATA. B1-R recovery used its exact parent source ID and a distinct operation ID. The Worker requires the two IDs to be equal for Replay qualification. Recovery finished SPENT/DENIED with zero successor READs. Replay DATA during Media WAIT had reached SPENT/READY, but the Content hold path accepted only Live. Returning to READY left that attempt spent. The Live control held the response and resumed.
- Ordinary Seek replacement invalidated the previous authority before validating the replacement. An already consumed candidate left no authority. Sequential alias and ambiguous multiple candidates replaced prior authority and reached fetch in the fixture. Oversized continuation reached BODY_GUARD and failed before fetch. Absent and same unused candidates retained the prior authority.
- Two completed Seeks with fresh authority each issued one REANCHOR. Coalesced cues before consumption issued one. The fixture does not establish ordering between two fully completed DOM seeks with an already queued but unconsumed CP intent. Confirmed BEGIN without fetch closed as NO_EMISSION_PROVEN. The dispatched interruption published zero stale animations.
- NO_DEBIT cleared at the protected 9,000 ms boundary. Delayed RESERVED and BEGIN closed as NO_EMISSION_PROVEN. Complete discarded body settlement was LOCAL_SETTLED_REMOTE_UNKNOWN. Genuine transport rejection retained the active reservation with zero further dispatch. In Live-to-Replay SPA, supplying a valid response after the Live abort still produced UNKNOWN, and successor DATA stayed zero.
- Target-aligned REANCHOR produced Moving. All-before and invalid shape gave expected denials. A valid empty response reached the alignment terminal with no timestamped actions. The reused R2 cadence control recorded 4 fetches, 2 episodes, and 5 animation starts.

## Review candidates

- Reuse CD3-P paused Seek candidate-first checks for ordinary replacement. Preserve the existing unused authority until the candidate passes provenance, one-use, alias, ambiguity, and size checks.
- Review the exact B1-R parent/child binding for Replay qualification without widening extraction or authority. Evaluate the existing held-DATA lifecycle for exact Replay attempts during Media WAIT, including retention and currentness.
- Review CD2 settlement for the late-valid Live case. Keep genuine UNKNOWN held. Review missing fresh Seek authority and empty alignment separately.

## Reproduction and preservation

Node v24.12.0. Run from the review worktree with the original artifact root for comparison.

```powershell
$env:LIVEFLOW_PRIOR_ARTIFACT_ROOT='C:/Users/obser/Workspace/LiveFlow'
node 'dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs' --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate
```

- Content 42 modules, SHA256 `4ccb8c92993d12cde6879c0407703e2a86f66e08ca56228404b2646544434881`.
- Worker 8 modules, SHA256 `de9d513c97cb8b045efffaec10a2a6a7e5d2de72e26736fc9e841560f776ca41`.
- 17 prior artifacts and 221 files matched per-file and aggregate hashes before and after. D10 aggregate SHA256 `737796fc8c4c4700f94ca113c69faa7581654d7823275999c1f47ab9d094dcc4`.
- Runtime, Product, LOCK, and packaged bundles remained unchanged. Chromium, YouTube, artifact generation, and full-suite execution were outside this run.
