# Replay Pause recovery after proven no emission

Baseline `6274df53de3b2ce17d07772a6fee06af988f63bb`. The isolated CD3-P2 profile requires CD3-P. Only the composed Content acquisition owner and Content accounting adapter differ. Worker, durable schema, shared slot, cadence and request budget are unchanged.

## Recovery boundary

- Pause is sampled on the original Sequential ticket. A committed reservation or confirmed BEGIN with the existing fetch fence can close that ticket without terminating the Owner. A delayed CLAIM that returns NO_DEBIT follows the existing CD1 path.
- The original operation closes through existing NO_EMISSION or EXCLUDED_FETCH accounting. The operation stays SPENT. Recovery stays fenced until the exact local proof is finalized, consumed and ACKed by the Collector, and the old READ_ROOT, body work and AUDIT_FINALIZER have finished. The audit describes the excluded READ with zero accepted response or parser projection.
- While paused or awaiting proof, there is no new authorization, CLAIM, BEGIN, dispatch, Temporal promotion or animation. Earlier pending messages stay queued through ordinary Pause. The existing REANCHOR transition replaces that pending timeline before new publication.
- On playing media, the Owner checks the current Port, association, media and existing capability. It uses its existing unused REANCHOR authority for one PAUSE_NO_EMISSION intent. Seek, Ad Exit and Foreground take priority through the normal lifecycle, and SPA uses existing retirement and Full-L1. The old operation is never reclaimed.
- Missing or invalid proof, lost Port, replacement Worker and ambiguous BEGIN produce no recovery. Missing or already-consumed REANCHOR authority leaves the continuity limitation in place. The existing accounting rules retain an ambiguous active reservation. There is no timed release or retry.

## Qualification

| Check | Result |
| --- | --- |
| Baseline RED | Both collisions proved no emission and then failed to resume Moving. |
| Focused GREEN | Nine cases passed, including both collisions, early Resume before each closing proof, repeated Pause, Seek, Ad, Hidden and SPA. |
| New negative gates | Eight passed. Missing, foreign and duplicate proof, missing and consumed authority, Port loss, Worker replacement and ambiguous BEGIN all produced zero additional fetch. |
| Scoped regression | CD3-P1 retained behavior in 21 cases. 76 lifecycle, audit, accounting and settlement fixture expectations passed, including the two historical collision expectations checked against the pinned P1 profile. The actual-fetch and synchronous-exception controls kept the invocation fence. |
| Isolated Chromium | Delayed confirmed BEGIN closed through EXCLUDED_FETCH. Old fetch, Pause animation starts and FIRST_FAULT were zero. Real WAAPI progressed after the single REANCHOR. One DATA extraction and three normal-path READs overall (Bootstrap, REANCHOR, next Sequential). |
| Preservation | Eight earlier profile pins, 16 prior artifacts and 208 outputs verified. Original worktree HEAD, index, tracked guard hash and untracked count matched. |

The Chromium run uses the existing instrumented harness with synthetic responses. No extension artifact or YouTube Host run was performed.

Reproduce in the repository with Node.js 24.12.0. Set `LIVEFLOW_PRIOR_ARTIFACT_ROOT` to the workspace containing the 16 prior artifacts. Set `LIVEFLOW_ISOLATED_CHROMIUM` to the Chromium executable for the local WAAPI case.

```powershell
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2
```

| In-memory bundle | Modules | SHA256 |
| --- | --- | --- |
| Content | 42 | `14df9be23ccacd3914e8122f1d35f1e7fb3ad42c8fc18f3e7a79a128f79b9d7d` |
| Worker | 8 | `a5f524b8e48276a6ea651b7a7061ea7bda9600b52103d3cd88ecd608a0d8d9f6` |
