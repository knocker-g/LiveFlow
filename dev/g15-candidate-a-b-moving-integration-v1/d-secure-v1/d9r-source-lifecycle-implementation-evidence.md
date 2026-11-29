# Isolated Source Lifecycle implementation

Baseline `594f81e0b2a0119cd9bedebf6dcfa5d6c68bd2b1`. The approval covers R1 and R2-A in isolated DEV. This revision changes only the virtual Content reader and focused verification. Worker, Product, LOCK, persistent DATA budget and the Full-L1 predicates remain unchanged. No disk artifact or browser operation.

## R1

The private Content message handler captures its monotonic receipt time after schema/operation/route validation. The original Worker calls durable DATA settlement before reply and offers only a qualified exact-target Live result. The held-result path checks that same target and mode plus the existing private receipt's exact operation, browser route, and still-open original channel. It also checks the exact navigation object and Watch/Player/Video/Document, established prior Full-L1 plus local READ settlement where a predecessor exists, and requires a pre-admission attempt. It never issues DATA again for that attempt.

That attempt holds one private result, without changing the worker offer or admission protocol. Existing wake and observation paths check its lifetime and exact identity. The disposal-only one-shot releases it after 300000 ms from Content receipt. Nonfinite time or retreat behind the last observed time rejects. Duplicate result handling cannot reissue the receipt or alter its timestamp. Document/route/navigation/source invalidation, loss or replacement of Port, missing/ambiguous refs, disposal and expiry clear the slot. No charge or eligibility is refunded. On exact READY, the slot is cleared and the existing admission runs once. Owner bootstrap's 5000 ms policy is unchanged. The isolated deadline does not verify server continuation freshness.

RED 2/1/1 changed to 2/2/2 (DATA/READ/animation). B CLAIM, BEGIN, READ and animation are zero during proven WAIT. Tested first source, mid-ad, 1 ms before limit, exact expiry, duplicate receipt, both clock faults, Port loss, missing/multiple refs, wrong owner, pagehide, coalesced absence and moving from held B to independent C. Existing bundle wrong-target and unfinished Full-L1 controls passed.

## R2-A

The exact original channel and reconciler navigation object must still match. Native snapshot qualifies only supported zero Watch or zero Player within the existing owned Watch. Zero observation never marks current. Multiple, invalid ownership, route/source/navigation/Port change or accepted revocation keeps the terminal path. Coalesced observed ambiguity during a gap is latched before the next wake; returning refs cannot clear it. A conservatively paused Owner retains its existing authority only when no READ flight spans the gap and it has a proven UNUSED cursor. Resume occurs in the Owner's existing synchronize path, only at READY after real refs, binding, current facts and unused cursor are rechecked.

- Reconciler cannot begin DATA during the narrow gap. Client observes before accounting wake and Owner work. Independent fences in the Owner facts/commit/registered batch paths, accounting before CLAIM and BEGIN, and actual transport dispatch stop new external and presentation effects.
- The scheduler checks the same effect fence at arm, timer, resume and selection before a new launch attempt. Existing items are retained; existing Renderer lease/currentness checks still guard preparation and native start. Native settlement and cleanup continue independently.
- A gap with a consumed cursor or existing flight does not qualify for resume. Affected replies cannot commit new cursor, batch or native work. When a stale response returns, Content attempts actual body cancellation and preserves conservative spent accounting. A delayed committed CLAIM ACK produces NO_EMISSION_PROVEN if BEGIN did not occur. A committed BEGIN crossing the gap remains EMISSION_UNKNOWN. Body-parse and already-emitted stale cases retain UNKNOWN accounting and have no renewal or replay. Unresolved old body/receipt effects still block successor qualification. R2-B and recovery from only consumed cursor remain outside this implementation.

RED Owner TERMINAL 1/1/1 changed to same Owner PAUSED with UNUSED cursor, then 1/2/2. Held old queue Item does not animate in the gap; it resumes after exact revalidation. Target, Port, ownership, multiplicity and coalesced invalid observation revoke without resurrection. The tested actual stale raw return and body-read cancellation produce no successor effects. Browser-only observation gaps, entirely unobserved ABA and server-side freshness remain unqualified.

## Verification

Run from a checkout containing this checkpoint. For in-memory read-only verification, if the 12 prior packages are stored in the original workspace, point `LIVEFLOW_PRIOR_ARTIFACT_ROOT` at that workspace. The flag does not change or generate disk artifacts.

```powershell
$dev = 'dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1'
node "$dev/d9r-source-lifecycle-implementation-test.cjs" --red
node "$dev/d9r-source-lifecycle-implementation-test.cjs"
node "$dev/d9r-source-lifecycle-verify.cjs" --source-lifecycle
node "$dev/d9r-proof-lifecycle-test.cjs" --source-lifecycle
node "$dev/d9r-qualify.mjs" --recovery --renderer --identity --proof-lifecycle --source-lifecycle
```

The two RED assertions fail against the previous reader as expected. Focused GREEN 25/25. Affected R3 6/6 and Proof Lifecycle 5/5, including 80 READ responses/160 retired animations with zero normal first faults and no residual occurrences. Actual in-memory Bundle: 22/22 scenarios, including R1 2/2/2, R2-A 1/2/2, rapid C and ABA 3/2/2, latest during retirement 2/2/2, and active same-source ad WAIT 1/2/2. Direct/TOP SPA, cursor only, Geometry veto, cross-Realm and delayed native settlement, full-L1 negative cases, bounded DATA recovery and cadenced queue controls passed. Existing endpoint graph and manifest match. All 156 earlier files matched their 12 recorded per-output hash maps and aggregates.

- Content 42 modules, SHA256 `458cfe06dac9c8386e530031ceb7278ee42cab8c0860226778f4f0f346b12504`.
- Worker 8 modules, SHA256 `e2cb69c0b700ffba204c4da2ed56136270f0e0c37e1d1fd082345622f75d3156`, byte-identical to D9R-Identity.

In-memory qualification is complete for the approved subset. Independent review and separate artifact authorization remain required before Host qualification. No claim is made for all crossed-gap in-flight cases.
