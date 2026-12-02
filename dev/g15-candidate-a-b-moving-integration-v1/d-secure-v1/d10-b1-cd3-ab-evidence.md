# D10-B1-CD3-AB accounting recovery

Baseline `d2cfb5458ae79e5cbe58248ce5b880ed96885a7c`. The opt-in builds additional private accounting paths on CD2. Product, schema version, Full-L1 checks and request budgets are unchanged.

## Terminal readback

Eligible SETTLE uses the actual bounded EOF and existing Replay response validation. The original private accounting message asks to retain the Worker-calculated immutable cadence receipt. The durable SETTLE transaction stores its original Worker incarnation, timestamp and delay on the exact CLOSED/SPENT operation while recording normal shared cadence. The readonly transaction checks the original admitted Replay Port and its tracked operation, original invocation/SETTLE and Worker incarnation. Legacy rows without a terminal receipt deny. The Content path retains its original validated evidence and checks the returned fixed scalar delay before awarding one ACK through the original settlement and Audit path.

The attempt is triggered at most once by the existing READ budget wake while the original wait and deadline are valid. Original ACK and readback race to one promise completion with cancelled callbacks on the losing path. It performs no SETTLE replay, cadence write, fetch, DATA or Owner resurrection.

**Continuity limit.** The existing cadence wake can fall at or beyond the original deadline, or fail to arrive. The focused late-wake case safely held. Guaranteed recovery in that case needs a separately approved bounded local reconciliation trigger, while retaining exact local evidence through the existing retirement boundary. This packet adds no new deadline or timer. Status is PARTIAL for this remaining liveness gap.

## Confirmed BEGIN with excluded fetch

The same original Ticket gate either becomes INVOKED immediately before the fetch call or becomes irreversibly EXCLUDED on an eligible ordinary interruption. A synchronous fetch exception remains a possible emission. An ordered marker on the original private Port lets the Worker refuse a subsequent exclusion after invocation, even with the correct operation. Exclusion follows confirmed BEGIN and checks exact Port, route, generation, operation, Worker incarnation, active SPENT row and unknown status. The atomic close records NO_EMISSION_PROVEN, clears the matching active slot and leaves cadence and SPENT unchanged. Known RESERVED cleanup continues to use existing NO_EMISSION. Lost/ambiguous BEGIN and replaced or disconnected Ports do not qualify.

A typed POST_BEGIN_NO_FETCH_PROVEN disposition reuses the single-use Audit proof, Collector ACK and existing READ_ROOT/AUDIT_FINALIZER lifetime. It never adds a parser COMPLETE, accepted response or occurrence. Full-L1 still gates successor DATA. A Pause race can terminate the old Owner while another tab progresses; resuming that old Owner would require a separately scoped authority/intent change.

## Qualification

| Check | Observed |
| --- | --- |
| CD3-0 discrimination on the previous bytes | 18 cases. Confirmed BEGIN without a fetch still pinned the old slot. Committed SETTLE with a lost ACK permitted another tab but blocked the old successor. |
| CD3-AB focused | 14 cases passed, including SPA successor Moving after exact readback and after no-fetch close, same-Owner readback Resume, peer SETTLE changing the global schedule, and delayed/duplicate original ACK. |
| Rejections | Uncommitted SETTLE, legacy receipt absent, late wake, different Port or Worker incarnation, missing local response proof, ambiguous BEGIN, actual invocation, synchronous fetch throw, duplicate cleanup and duplicate Audit proof. Unresolved active rows remained held. A verified no-fetch closure may already have released the slot before a duplicate Audit proof is rejected; in that case successor DATA remained zero. |
| Regressions | 25 B0 lifecycle cases, 13 CD2 controls, 4 CD2 proof negatives, 10 unaffected CD1 controls and 5 AB proof negatives. The changed confirmed-BEGIN case is covered in the new set. |
| Isolated Chromium | Local synthetic transport, actual IndexedDB and WAAPI. Held original SETTLE ACK. Pause operations SETTLE then READBACK, zero paused animation starts, two total READs, one DATA, zero FIRST_FAULT. The resumed animation advanced in native time and transform. |

## Reproduction and preservation

```powershell
$env:LIVEFLOW_PRIOR_ARTIFACT_ROOT = '<original LiveFlow workspace>'
$env:LIVEFLOW_ISOLATED_CHROMIUM = '<optional isolated Chromium executable>'
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab
```

- Content 42 modules, SHA256 `a99a1a3136ee67e99f41090bec6e194f03902f6a2c050e323f0bb782b7f1f5e7`. Diff: acquisition-owner, dev-b-authority, dev-d-accounting, dev-d-client, occurrence-provenance, ten-stage-collector.
- Worker 8 modules, SHA256 `b0e931db4241571b63ce03f52c7c2c638dcc9fd3c8415934966deb5798e18dd2`. Diff: dev-b-authority and persistent-store.
- Previous CD2, CD1, AB, A1-R and Live B1-R bundle pins and 16 artifacts / 208 outputs were preserved. Original HEAD, index, tracked difference and 749 untracked paths matched the preserved snapshot. Zero artifact generation, Product/LOCK or Host change.
