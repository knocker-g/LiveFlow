# D10-B1-CD2 Replay local settlement

Baseline `3c387a26793e01050422060b90073aaf7b53c94c`. The isolated opt-in composes seven Content module changes. The Worker, persistent store and schema, request budgets, and Full-L1 predicates are unchanged.

## Runtime boundary

- The exact private accounting binding records dispatch only after confirmed BEGIN and invocation of the existing guarded fetch. The witness is local to the original Ticket. There is no fallback dispatch.
- A recognized ordinary Seek, Ad, Hidden, or same-document route change invalidates old commit rights immediately. The original READ can still undergo the existing bounded E1 reader, strict UTF-8 and JSON handling, actual EOF, Replay response and cadence validation, and exact COMMITTED SETTLE on its original private Port. No parser normalization, authority construction, or publication occurs for intentionally discarded responses.
- A paused dispatched Sequential flight retains the existing READING control-plane state. A valid same-timeline response can enter existing pending storage with its fresh unused Sequential authority. The paused path does not authorize that authority, claim, begin, fetch, or promote due items. Resume uses the existing checks and wakes.
- An interrupted read uses the original dispatch-start 15-second deadline, including after headers and while awaiting a SETTLE acknowledgement. No timer reset or extra deadline is used. Expiry aborts the active reader even after terminal. Uninterrupted Sequential reads retain the prior header timeout behavior, verified with a delayed-body control.
- REPLAY_SETTLED_DISCARDED uses the existing private single-use audit proof, Collector ACK and AUDIT_FINALIZER. It accounts for the completed transport without inventing a parser trace, accepted response, occurrence, or projection. Full-L1 still requires the existing remaining obligations.

## Results

The CD1 baseline classified valid post-dispatch responses after Pause, Seek, Ad and SPA as UNKNOWN. The updated B0 assertions distinguish complete ordinary interruptions from genuine UNKNOWN.

| Boundary | Result |
| --- | --- |
| Pause after actual dispatch | Confirmed SETTLE while paused, no new dispatch, consumption or presentation. Same timeline resumed Moving. |
| Seek, Ad, Hidden after actual dispatch | Old response discarded, stale animation and commit zero. Existing SEEK, AD_EXIT or FOREGROUND REANCHOR restored new timeline Moving. |
| SPA before headers, after headers, and Seek followed by SPA while body was open | Old response settled on the revoked generation through the original operation and Port. No old publication. Full-L1 preceded successor DATA, READ and text animation. |
| Cross-tab | Same-worker peer received NO_DEBIT before the old READ settled, then completed CLAIM, BEGIN and SETTLE after the verified completion and cadence. |
| Partial body and lifetime | The old reader stayed open at 14,999 ms from dispatch, cancelled at 15,000 ms, and successor DATA remained zero. Missing SETTLE acknowledgement timed out without retirement proof. |
| Invalid UTF-8/JSON, size limit, stream error, ambiguous SETTLE, disconnect and replacement Worker | No valid retirement proof, stale animation, replay or successor DATA. The replacement Worker denied old-port cleanup. A deliberately withheld settlement reply was treated as ambiguous locally, even when the fixture Worker transaction had committed. |
| Missing actual-dispatch witness, foreign Ticket, duplicate or missing disposition proof | All four composed negative probes denied the successor. |
| Isolated Chromium | The existing fixture held a dispatched Sequential response through Pause. Only SETTLE ran while paused, with zero starts. After Resume the new real WAAPI animation progressed in time and transform. DATA 1, READ 2, FIRST_FAULT 0. |

CD2 passed the updated 25-case B0 matrix, 13 focused settlement controls, four CD2 invalid-proof controls, 11 CD1 pause controls and five AB proof negatives. The unchanged CD1 profile separately passed its 24-case matrix, 11 pause controls and five AB negatives. Tests used synthetic responses only. Real WAAPI was checked for the representative Pause case. Other Moving observations were composed fixture starts.

Treating an ordinary interruption as permission to abort every outstanding effect had forced successful responses into UNKNOWN without preventing a new harm. CD2 preserves the original dispatch and commit fences while leaving BEGIN-only, RESERVED collision and genuinely unknown communication outside the recovery path. A same-target ownership replacement without a separately recognized ordinary interruption remains fail-closed.

## Reproduction and preservation

```powershell
$env:LIVEFLOW_PRIOR_ARTIFACT_ROOT = '<original LiveFlow workspace>'
$env:LIVEFLOW_ISOLATED_CHROMIUM = '<optional isolated Chromium executable>'
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2
```

- Content 42 modules, SHA256 `34cc150cba95d46ee0879d7d98de42fe0e95d3db6c6643e7af2bfb510cbae3e9`. Diff: acquisition-owner, dev-b-authority, dev-d-accounting, dev-d-client, dev-d-reconcile, occurrence-provenance, ten-stage-collector.
- Worker 8 modules, SHA256 `32aab87acba447597b51a7f26c21a5089d4b6e6890a27c935c84c921cafad399`.
- Existing CD1, AB, A1-R and Live B1-R bundle pins match. The original HEAD, index, tracked difference, and 749 untracked paths match the preserved snapshot. The 16 existing artifacts and 208 output hashes were verified before and after. No artifact, YouTube Host execution, Product, or LOCK change.
