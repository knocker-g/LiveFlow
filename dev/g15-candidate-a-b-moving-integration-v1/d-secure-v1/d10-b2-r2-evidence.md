# Replay cadence after genuine coverage recovery

Baseline `6df68c0db3c500a3fec20586eaa890c0e0afdc0d`. This isolated profile adds episode eligibility on top of D10-B2-R. The baseline R and earlier profile bytes are pinned. The qualification writes no extension artifact.

## Evidence and accounting

The next ticket still goes through the existing Replay Control Plane, due time, capability checks and authority consumption. The episode witness requires a fresh accepted response with a current-window item selected by the existing Temporal trace. The Owner observes forward media time, a known empty scheduler runway and exhausted pending coverage or an existing Coverage Hole. It uses the existing runway transition helper independently of BUFFER_PAUSED. An empty or future-only response cannot arm the witness. Seek, Ad and Hidden invalidate prior coverage evidence. The witness belongs to the prior accepted ticket and exact current successor, Port, binding and generation. A new episode can wake that exact existing NO_DEBIT waiter once. Unknown claims never receive this wake.

The Worker trusts the extension-private witness and checks the latest invoked and durably settled predecessor, the protected schedule's owner, the current incarnation, DATA READY, free active slot and unspent new operation. The reservation and high-water episode consume in the same transaction. The schedule anchor is distinct from the latest terminal receipt. Neither the reservation nor its eventual close refunds the episode. Terminal receipts keep their original fields.

The protected absolute deadline remains the later of the original and successor obligations. If an early successor extends it, further early continuations wait for the ordinary deadline. This also covers an early operation that stays in flight across the original deadline. The cutoff uses the existing protected obligation, with no new numeric interval. Worker replacement observes the existing conservative clock-domain wait.

## Fixture results

- Fixed R RED. Coverage depletes again at 2,500 ms, then the same Sequential operation fetches at 9,000 ms. The wait is 6,500 ms.
- R2 GREEN. Replay fetches at 0, 1,000, 2,500 and 3,500 ms, with intervals of 1,000, 1,500 and 1,000 ms. The two additional qualifying episodes use distinct IDs and the latest predecessor. Five fixture animation starts were observed.
- Peer Replay and Live claims first returned NO_DEBIT at 2,500 and 3,500 ms. Both became eligible at 9,000 ms when the shared slot was free. Their waits were 6,500 and 5,500 ms. These are real Worker CLAIM/BEGIN/SETTLE outcomes through the peer fixture. Peer transport was not simulated as a browser fetch.
- A longer early successor kept the deadline at 13,000 ms and the next eligible episode waited. An operation held across 9,000 ms kept the active slot and a later protected deadline of 12,000 ms. The waiting Replay peer acquired at 12,000 ms. These tests demonstrate finite protection and release. They do not establish a selection priority for simultaneous eligible peers.
- REANCHOR to Sequential has no immediate second exception. When genuine fresh coverage and forward depletion occurred, the existing waiting Sequential operation acquired with the latest settled REANCHOR witness. CD3-P2's no-emission closure supplied no witness and its REANCHOR still waited until the ordinary protected deadline.
- Empty, future-only, duplicate and stale witnesses, and Seek, Ad and Hidden resets did not re-arm early fetch. The two test-only scheduler observation substitutions (unknown and positive pending) denied early fetch. Ordinary delayed progression, active-slot contention, foreign schedule, Worker replacement, no-refund and genuine UNKNOWN controls passed.
- R A–D passed. CD3-P2 ran 9 positive and 5 negative cases. The affected CD3-AB-R accounting and READBACK fixture ran 19 cases including the historical Pause control on pinned P1.

The reproduced short-cadence multi-episode path recovers. Qualification remains **PARTIAL** for continuity after a longer protected deadline and after proven no-emission when a new witness is unavailable. No new authority, DATA, request budget or DB version was added. Chromium and Host were not run. Renderer evidence is from the deterministic fixture.

## Reproduction and preservation

Set `LIVEFLOW_PRIOR_ARTIFACT_ROOT` to the workspace that contains the prior artifacts and run from the review worktree:

```powershell
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2
```

All 16 existing artifacts and 208 output hashes passed. Product, LOCK and prior artifacts were preserved.

| Bundle | Modules | SHA256 |
| --- | --- | --- |
| Content | 42 | `a8f1fd41fb6c6ba6b40c46fc006e878d60beb42cdca2e5736f1d990291b3f57f` |
| Worker | 8 | `4656446dd4b8736699ad64ac62cf1b2b0cbe766a3a70742d23ec4faa64e10961` |
