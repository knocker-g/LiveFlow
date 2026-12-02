# D10-B1-CD1 Replay pause during accounting wait

Baseline `6a10355ca72718cfd0c1c0ff9747abe1d1389753`. The isolated opt-in changes the composed Content acquisition-owner and dev-d-accounting modules. The Worker, persistent-store schema, request budget, and Full-L1 predicates stay unchanged.

## Correction

A paused private SEQUENTIAL ticket can retain its exact local accounting row while CLAIM is pending or definitively NO_DEBIT. The Owner keeps the Control Plane flight in READING and blocks presentation and Temporal due promotion while paused. The existing private Port and binding predicates, current media facts and dispatch fence must succeed again before the existing operation can CLAIM or BEGIN. A settled NO_DEBIT wait retains no durable slot. No authority is issued, restored, or consumed again.

Seek, Ad and Hidden continue through the existing invalidate-flight path. SPA and closed Port use existing retirement/currentness checks. A confirmed RESERVED collision closes through NO_EMISSION and terminates the old Owner. BEGIN already invoked stays outside the no-emission proof and retains existing UNKNOWN handling.

## Qualification

| Boundary | Observed result |
| --- | --- |
| RED | B0 pauseWait reported TERMINAL / REPLAY_PAUSED_IN_FLIGHT where the new fixture requires PAUSED. |
| Confirmed NO_DEBIT pause | A 120-second virtual pause, repeated pause notifications, and budget wakes yielded zero new CLAIM, BEGIN, READ, animation starts or due promotions. Pending count remained unchanged. |
| Cross-tab | A second routed tab on the same composed Worker and fixture IDB completed DATA, CLAIM, BEGIN and SETTLE while the first tab was paused. The peer used a synthetic accounting transaction. |
| Resume | Duplicate playing notifications caused one CLAIM and one BEGIN with the original operation ID. Grant count and DATA count stayed fixed. The fresh Sequential response started a new text animation. Audit proof count matched accepted responses. No Audit UNKNOWN or Collector first fault. |
| Delayed CLAIM | NO_DEBIT received while paused held and resumed the same flight. Duplicate stale responses and wake caused no dispatch. UNKNOWN still terminated. |
| Precedence | Seek, Ad and Hidden retired the paused Sequential flight and used the existing REANCHOR to move. SPA admitted the successor after existing retirement. Disconnect and Worker replacement denied stale BEGIN and resulted in zero old publication. |
| RESERVED race | The delayed COMMITTED CLAIM went through confirmed NO_EMISSION. No new dispatch, reclaim or Moving on the old owner. |
| BEGIN race | BEGIN invoked before Pause remained UNKNOWN, with no extra dispatch, retry or Moving. |
| Later Full-L1 | After successful Pause/Resume the old Owner reached RETIREMENT_COMPLETED before successor DATA. The successor READ started a new text animation. |
| Isolated Chromium | One local fixture with the existing probes and synthetic media getters used real WAAPI. Pause had zero operations, READs and animation starts. Resume used the same operation and the fresh animation advanced in native time and transform. Total DATA 1, READ 2, FIRST_FAULT 0. |

CD1 passed 11 focused controls plus the reused 24-case composed matrix with the updated pauseWait expectation and five AB proof negatives. The unchanged AB profile separately passed its 24-case matrix and five proof negatives. Chromium ran one representative pre-BEGIN Pause case; the other animation observations came from the composed Node fixture. No YouTube Host run, new artifact, Product or LOCK edit.

The pre-BEGIN NO_DEBIT terminalization was unnecessary for safety. A waiting ticket held no slot and could resume under the same validated association. RESERVED collisions and post-BEGIN Pause still interrupt continuity and remain separate work. No conclusion on safely settling a dispatched response during Pause is implied.

## Reproduction and preservation

```powershell
$env:LIVEFLOW_PRIOR_ARTIFACT_ROOT = '<original LiveFlow workspace>'
$env:LIVEFLOW_ISOLATED_CHROMIUM = '<optional isolated Chromium executable>'
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1
```

- Content 42 modules: `4e2cba2ebbfd5ce83ed9f755ce5bbfdd161389511760eacffab742bc7f5fcb80`.
- Worker 8 modules: `32aab87acba447597b51a7f26c21a5089d4b6e6890a27c935c84c921cafad399`.
- Old D10-B1-AB, D10-A1-R and Live B1-R hashes matched. All 16 prior artifacts and 208 output hashes matched before and after. The original HEAD, index, tracked difference and all 749 untracked paths matched their preserved snapshot.
