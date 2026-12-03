# Replay cadence correction qualification

Baseline `289e8cf2ab10b2df8613d156781e3dbed0a413fa`. D10-B2-R is an isolated opt-in over CD3-P2. The fixture qualifier composes and verifies pinned baseline profiles and runs only the cadence and affected accounting cases. It emits no extension artifact.

## Contract

The Content Owner attaches the exact previous settled READ to a newly consumed Replay ticket only after the existing Replay Control Plane authorizes that request. Sequential eligibility requires an observed coverage-aware delay shorter than the response cadence. REANCHOR uses the existing qualified intent and authority. The predecessor must come from a finalized accepted response or acknowledged initial alignment proof on the same owner and Port. A no-emission or unknown outcome supplies no predecessor witness. The current ticket and binding are checked again when supplying the witness to accounting.

The Worker accepts the witness only from the original admitted Replay connection and exact preceding invoked, settled operation. In the existing atomic CLAIM transaction, it joins DATA READY, the matching immutable terminal receipt and GLOBAL schedule, the current Worker incarnation, a free active slot and an unspent new operation. That transaction marks both the protected window's single early use and the new operation's SPENT reservation. There is no exemption for a foreign schedule or active slot.

When the original deadline is still pending at early settlement, the schedule keeps its originating identity and spent marker. The later absolute deadline wins, including when the successor advertises zero or a short interval. An ordinary schedule can start after the prior window expires. Terminal receipts keep their own raw times and delays. No-emission closure releases the slot without refunding the exception. Worker replacement applies the existing conservative clock rule and cannot reuse the old exception. DB version, budget and wake mechanism remain unchanged.

## Results

All times are deterministic fixture milliseconds.

| Case | Fixed CD3-P2 | D10-B2-R |
| --- | --- | --- |
| Long cadence, depleted runway | CLAIM NO_DEBIT at 1,000, fetch at 9,000 | CLAIM and fetch at 1,000, response triggers a new animation start at 1,000 |
| Short cadence | Sequential fetch at 1,000 | Same |
| Future coverage | Deferred at 1,000 and 9,000 | Same |
| Coverage Hole | REANCHOR fetch at 9,000 | One REANCHOR at 1,000, pending future item preserved, delay-zero settle preserves 9,000 deadline, following Sequential fetch at 9,000 |

Nine targeted safety scenarios passed. Replay and Live peers are denied before the deadline, a foreign/stale schedule cannot be bypassed, a duplicate CLAIM remains SPENT, and slot contention progresses on the existing wake after release. With initial cadence due at 9,000, a shorter successor leaves 9,000 in place and a longer successor moves it to 13,000 while preserving the early-used marker and the predecessor receipt. An excluded fetch leaves the exception used. Genuine UNKNOWN keeps its active row. Replacement restores no early execution. The initial alignment case used the acknowledged discard and rendered only after the qualified REANCHOR.

The CD3-P2 pause fixture reran 9 positive and 5 negative cases. The CD3-AB-R affected fixture ran 19 accounting and lifecycle cases, including the historical terminal-Pause control on pinned P1. These cover immutable READBACK, ACK order, confirmed no-fetch closure, synchronous invocation failure, genuine UNKNOWN and successor continuity.

## Remaining continuity limit

The bounded exception improves the first acquisition in a protected window. With repeated empty responses, acquisition waits after one early use and resumes at the deadline. The next ordinary window can support a new single exception. With a successful early response, coverage can still deplete again at 2,500 while the original deadline remains 9,000. The legitimate next fetch waits until 9,000 and its response starts fresh animation. This is a finite gap reproduced under normal fixture inputs, so sustained continuity is **PARTIAL** under the approved limit. No extra exception or interval was introduced. The fixture observes animation starts. Visible playback and real WAAPI were outside this execution.

## Reproduction and preservation

Set `LIVEFLOW_PRIOR_ARTIFACT_ROOT` to the workspace containing the 16 prior artifacts and run from the review worktree:

```powershell
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r
```

The qualifier verified the previous profile pins and all 208 prior outputs. No Chromium, Host operation, full suite or artifact emission was performed. Product and LOCK were unchanged.

| Bundle | Modules | SHA256 |
| --- | --- | --- |
| Content | 42 | `b16e64043e300ca985843f38e97993005cf8fcd13768d00aabd34d7f3863e36c` |
| Worker | 8 | `e0794236bc830cb6106c374614b73656500a45fd8863bf8f0c29df8d6e35cca0` |
