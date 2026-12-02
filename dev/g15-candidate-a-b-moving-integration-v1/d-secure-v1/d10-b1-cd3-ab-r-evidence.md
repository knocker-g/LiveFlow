# D10-B1-CD3-AB-R independent terminal readback

Baseline `40ce874585f2443ff4538c52453edcf5e2522b87`. The isolated R profile changes only the compiled dev-b-authority module in Content and Worker relative to CD3-AB.

## Runtime change

The original Content SETTLE send triggers at most one same-operation READBACK while the original Permit, Port and deadline remain valid. The readback uses the same retained bounded EOF, response validation, and cadence evidence. It does not listen to READ budget wakes. Original ACK and valid readonly receipt compete for single completion. Completing either cancels and removes the losing private request callback. Duplicate and late packets cannot commit the old response again.

The Worker records the exact retained SETTLE promise before yielding. READBACK awaits that promise only for the original admitted Replay operation and checks COMMITTED, the live original Port and tracked operation again before using the existing readonly terminalReceipt. The per-row cadence receipt remains the authority for the returned delay even after another tab changes GLOBAL.schedule. No extra DB writes or SETTLE execution, new deadline, timer, request authority, or network acquisition.

## Evidence

| Case | Observation |
| --- | --- |
| RED old CD3-AB with READ wakes dropped | Original SETTLE durably committed with 20 s cadence, READBACK count zero and no resumed animation by the original 15 s deadline. |
| Same 20 s cadence on R, Worker SETTLE still pending | One READBACK sent immediately. No reply while the original row stayed DISPATCHING. After commit, the exact receipt arrived and a same-timeline animation started on Resume before the cadence elapsed. |
| Both response orders | Each exact valid first result finished the original READ_ROOT before the held losing/duplicate reply was injected. No extra dispatch, acceptance or animation. |
| Peer schedule and SPA | Receipt remained valid after same-Worker peer settlement rewrote GLOBAL.schedule. The SPA case completed Full-L1 first, then issued successor DATA and READ, and started successor text animation. |
| Negative settlement/proof | Undelivered or aborted SETTLE, missing terminal row evidence, absent validated response, wrong Port or operation, Worker replacement, expiry with the transaction pending or valid reply withheld, duplicate proof and stale messages gave no new admission or stale presentation. |
| Confirmed no-fetch and invocation | EXCLUDED_FETCH before BEGIN commit was denied. After confirmed BEGIN the original eligible exclusion closed the row, kept SPENT and released the shared slot with zero old fetch. Invocation marker preceded fetch. Marker send failure, synchronous fetch throw, lost BEGIN and genuine UNKNOWN retained fail-closed behavior. |
| Isolated Chromium | Suppressed original SETTLE ACK and all READ budget wakes. Local synthetic Replay response, real IndexedDB and WAAPI. Pause operations SETTLE then READBACK, zero paused animation starts, DATA 1, total READ 2, FIRST_FAULT 0. Fresh Resume animation progressed in native time and transform. |

20 focused assertions passed. Affected regression reused 25 B0 lifecycle cases, 12 CD2 settlement controls, four CD2 proof negatives, 10 CD1 controls and five AB proof negatives. The old CD2 delayed-wake assertion is represented by the explicit paired RED/GREEN above. No YouTube Host run. Genuine UNKNOWN, ambiguous BEGIN and resuming the same old Owner after a proven no-fetch Pause remain separate continuity boundaries.

## Reproduction and preservation

```powershell
$env:LIVEFLOW_PRIOR_ARTIFACT_ROOT = '<original LiveFlow workspace>'
$env:LIVEFLOW_ISOLATED_CHROMIUM = '<optional isolated Chromium executable>'
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r
```

- Content 42 modules, SHA256 `6affe9e78ddd1b7275cf40bae09e2b21d569b8ab636828a2fb919342e4ea46d8`.
- Worker 8 modules, SHA256 `a5f524b8e48276a6ea651b7a7061ea7bda9600b52103d3cd88ecd608a0d8d9f6`.
- CD3-AB, CD2, CD1, AB, A1-R and Live B1-R bundle pins and all 16 artifacts / 208 output hashes matched. The original HEAD, index, tracked difference and 749 untracked paths matched. No Product, LOCK, schema version, budget, new artifact, PR or merge.
