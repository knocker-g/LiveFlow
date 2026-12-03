# Isolated same-target Live to Replay transition

Baseline `27ebf6a6726dcb4caf646a9f7766f7f23931261d`. The opt-in D10-C profile leaves the R2 and earlier profile bytes pinned. It adds no new extractor, durable schema, endpoint, permission, polling or host artifact.

## Admission and retirement

1. The private authority samples the captured native ended getter on the admitted Live Owner's owned video. The original connection, Document, Watch, player, video and target must still match. The observation alone does not elect a transition.
2. A subsequent existing `yt-page-data-updated` cue elects the opportunity. The reconciler fences old effects, explicitly revokes admission, and requires the real Full-L1 receipt and local transport quiescence. It waits for Media READY before sending DATA. Identity or lifecycle ambiguity invalidates the opportunity.
3. The original Worker Port verifies its exact previously admitted and explicitly revoked Live record and the same target. It elects a single fresh initial operation. A confirmed no-debit wait can continue with that operation and the existing budget wake. Shared DATA accounting and SPENT are unchanged.
4. The fixed extractor must return explicit Replay on the same target. The ordinary D courier supplies no Native mode fallback. Any Live, invalid, unknown or mismatched result fails closed. The Content side revalidates readiness and identity after the asynchronous result and passes it into the existing D_PRIVATE_REPLAY admission. The new Owner and presentation generation are independent of the retired ones.

## Qualification

| Check | Result |
| --- | --- |
| Fixed R2 RED | Same-ID ended and updated sequence left DATA at one and produced no Replay. |
| D10-C GREEN | One initial Live and one same-ID Replay DATA. Live/Replay READs one each. Fresh operation on the same Port, old revoke and Full-L1 observed before confirmation, persistent DATA SPENT/READY, animation starts two. |
| Source and result controls | Fifteen fixture cases cover cue order, false end, ad/seek/hidden, live/missing/invalid/wrong target results, stale cue, duplicate election, Port loss/Worker replacement, old READ ambiguity and SPA during DATA. An elected invalid extraction is still SPENT and cannot offer an Owner. |
| Budget control | Leaving Media WAIT alone did not spend DATA. An additional cue did not reissue a waiting request. Only the existing budget wake advanced the same Operation. |
| Regression | Ordinary SPA, TOP and ABA, Live request progression, Archive R A–D and R2 multi-episode results passed on the composed profile. B1-R and earlier profile bytes and all 16 prior artifacts / 208 outputs were checked. |
| Isolated Chromium | The local non-YouTube fixture contained no Native Chat iframe. Real WAAPI advanced on Live and Replay. An active old animation was retired and detached before a distinct Replay renderer moved. Two DATA extracts, two READs, one transition Operation, and FIRST_FAULT zero. The harness uses synthetic browser facts and responses with instrumented Content. |

## Remaining boundaries

An already dispatched Live READ still requires the existing qualified local exit. In both late-response and transport-failure controls, its reservation remained EMISSION_UNKNOWN, new transition DATA stayed at zero, and no stale animation started. This is a continuity limit at Full-L1/local transport, rather than permission to release UNKNOWN. The end signal is only a candidate trigger. The fixture establishes neither Premiere-specific end identification nor live YouTube's update order or silent transitions.

## Reproduction

Set `LIVEFLOW_PRIOR_ARTIFACT_ROOT` to the workspace holding the 16 artifacts. Set `LIVEFLOW_ISOLATED_CHROMIUM` to the isolated executable to include the local WAAPI case.

```powershell
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c
```

| Bundle | Modules | SHA256 |
| --- | --- | --- |
| Content | 42 | `4ccb8c92993d12cde6879c0407703e2a86f66e08ca56228404b2646544434881` |
| Worker | 8 | `de9d513c97cb8b045efffaec10a2a6a7e5d2de72e26736fc9e841560f776ca41` |
