# Replay cadence discrimination

Baseline `93d6a8d3c10a318b32547f8110fcf0fbeac9814d`. The four cases use the byte-pinned CD3-P2 Content and Worker, the existing B0 scene and virtual clock, and the actual private Port, durable accounting and Renderer paths of the composed bundle. Clock values below are fixture milliseconds from Bootstrap settlement.

| Case | Owner and accounting observations | Fetch and presentation |
| --- | --- | --- |
| A. Long cadence and depleted runway | Bootstrap advertises 9,000 ms. At 999 ms the current window has no pending items and no second CLAIM. At 1,000 ms the Owner consumes the Sequential authority and starts the second attempt. CLAIM returns NO_DEBIT with the shared slot free and GLOBAL.schedule still at 0 + 9,000 ms. | No second BEGIN, fetch or new animation start through 8,999 ms. At 9,000 ms the same attempt obtains COMMITTED and fetches. Its response takes animation starts from 2 to 3. |
| B. Short cadence | Bootstrap advertises 1,000 ms. No second CLAIM at 999 ms. At 1,000 ms the Sequential CLAIM commits immediately. | Fetch at 1,000 ms. The response takes animation starts from 2 to 3. |
| C. Future coverage | Bootstrap advertises 9,000 ms and supplies an accepted future item at media time 60 s. With no Seek token advertised, the Owner remains READ_AHEAD_DEFERRED and has no second authority consumption or CLAIM at 1,000 and 9,000 ms. | The future item starts an animation when due. The next Sequential fetch is observed at the 60,000 ms sample. |
| D. Coverage Hole | The same future item plus a genuine Seek continuation qualifies the existing Coverage Hole path once. The REANCHOR authority is consumed and the episode marked spent. At 8,999 ms its CLAIM has returned NO_DEBIT under the preceding Bootstrap schedule. | One REANCHOR fetch at 9,000 ms. Its settlement writes delay 0. The existing future item stays pending, a new animation starts, and the next observed fetch at 10,000 ms is Sequential. |

Every case uses one DATA extraction. Authority use is observed through the real Owner consumption and attempt counters and exact CLAIM/result pairing. The fixture forms the hole using a genuine far-future item and the existing scheduler and eligibility rules. It does not inject an Authority, override a capability, or change accounting.

## Finding

The first blocking boundary in A is the shared CLAIM cadence gate in `src/persistent-store.js` in the composed Worker. There is no contention from another operation at that boundary. The Content Owner schedules from `getReplayCoverageAwareReadDelayMs` (`src/acquisition-owner.js`, line 1092 at baseline), while the Content accounting adapter settles ordinary READs using the response advisory timeout. The fixture demonstrates an 8,000 ms gap between the Owner's authorized early Sequential attempt and the permitted fetch. D confirms the separate REANCHOR path still waits for the preceding schedule. The zero delay is written on settlement of the REANCHOR itself. No cadence policy change is included.

Moving evidence is from the deterministic Renderer animation starts. It verifies the acquisition gap and new animation starts after a response. Visible uninterrupted playback and real WAAPI are outside this fixture's observation scope.

## Reproduction

Run from the review worktree with Node.js and set `LIVEFLOW_PRIOR_ARTIFACT_ROOT` to the workspace containing the prior artifacts.

```powershell
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence
```

Content SHA256 `14df9be23ccacd3914e8122f1d35f1e7fb3ad42c8fc18f3e7a79a128f79b9d7d`. Worker SHA256 `a5f524b8e48276a6ea651b7a7061ea7bda9600b52103d3cd88ecd608a0d8d9f6`.

The run verified the existing profile pins and hashes for 16 prior artifacts and all 208 outputs. It executed four fixture cases and generated no artifact.
