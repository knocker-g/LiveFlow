# D10-R3-B1 Legacy handoff discrimination

Baseline `1c440d5d773cfaa871bb1dbee5903bed2010f7c1`. Fixture-only study on fixed final R2 with an R3-A registered control. Hosts, Chromium and artifact emission were outside this run. The 19 prior artifacts and 247 outputs matched before and after. Fixed R2/H2 pins and the R3-A Content `610003bc933851c65a31e3fc7f17cdb90d6e22a5b3a00e364f52170c065f3d48` and Worker `fd51a8684b3d3bfb8e2e013ec233975afb1890dc2e76cd070c7c01386c0faa1c` pins matched. No R3-A qualification rerun.

## Observed cases

| Case | Entry and first boundary | Effect |
| --- | --- | --- |
| Registered R2 and R3-A control | Valid origin, mapped slots, diagnostic and Product leases, handle, and accepted registration. The Content processing guard returned before registry drain during createRuntime. | 3 animation starts and 2 completed Seeks. No first faults. |
| Active animation, pending backlog and future messages | Physical removal returned APPLIED for 23 selected items. One observer event covered all 23. Coverage stayed true and proof was VERIFIED. Scope collectorFault stayed false. | Registered path. Two Seek recoveries and 3 animation starts. |
| Backlog with deferred native cleanup | The original cancel was invoked and one cross-realm native-like completion promise remained outstanding. Pending removal was VERIFIED for 23 items, then for 1. The fixture delivered the cancellation completion and observed the old node detached. | Registered path, no first fault. One old animation start remained at the sampled endpoint. |
| Actual occurrence capacity control | A valid response with 1,025 normalized occurrences entered accept with zero retained origins and records and a fresh Ticket. The existing 1,024-occurrence condition set REGISTRY_OVERFLOW. Temporal metadata became unavailable. publishBatch skipped association because the registry was exhausted. No handle reached the original receiver, and registration was not attempted. | Legacy handoff occurred with a current Scope and Product lease. Diagnostic lease conditions were also still valid. First downstream faults were SOURCE_FAULT_audit, COLLECTOR_SOURCE_FAULT and IDENTITY_INVALID. No Temporal consumption reached the reentrancy guard in this Legacy branch. |
| Conditional missing-handle control | Producer created a valid handle, valid Origin/Ticket, and associated slots. The fixture skipped only the handle at the receiver selection. No registration attempt. | Real processLegacySuccess and createRuntime passed the Content drain guard. The queued Temporal receipt was FINAL_DELIVERED, belonged to a live unassociated occurrence, matched the exact proof, and had never been consumed. The actual blocked predicate rejected with RETIREMENT_REENTRANT because delivering=true. busy, notifyingTemporal and notifyingTransition were false. Collector surfaced RETIREMENT_TEMPORAL, followed by COLLECTOR_SOURCE_FAULT and IDENTITY_INVALID. |

The conditional control left the retirement guard and proof unchanged. Its first lost-handle decision was deliberate. It does not identify the Host's initial loss of handle or registration failure. The capacity control is an actual source-driven path to Legacy and did not reproduce the Host's downstream rejection sequence. None of the controls observed a first Scope collectorFault or a naturally rejected registration.

## Source boundaries and decision

- `src/private-pending-scope.js` removal records outcome, selected count, observed events/count, runtime coverage and proof. Diagnostic lease and Product lease have separate predicates. Current controls did not enter the scope-fault discriminator. An earlier scope fault remains a distinct Host hypothesis.
- `src/occurrence-provenance.js` `accept` shares separate origin/occurrence bounds. The occurrence limit was crossed in the capacity control. The 64-origin bound was not crossed. Normal observed acceptance used the current unique Ticket. The existing temporal mapping and association matched slots in the registered control.
- `src/acquisition-owner.js` `publishBatch` skips association on exhaustion. `src/youtube-chat.js` receiver enters the registered path only when both a handle and registration success are present. The Legacy path leaves the Content processing guard false.
- `src/production-content.js` bridge drain leads to `runtime-source-registry.js` then `ten-stage-collector.js`. The conditional probe observed the original `occurrence-provenance.js` `blocked` rejection and the consequent false temporal consume. No raw stack, identity, tokens, offsets, or message data were recorded. Stack checks produced bounded booleans in the in-memory fixture.

No runtime fix is qualified. If the exact Host predicate is independently confirmed, evaluate deferring the existing whole diagnostic drain while actual provenance delivery is active, and consuming the queued proof after real exit through the existing requestDrain. The upstream condition may need a separate correction based on its exact producer. Preserve teardown, failed-proof handling and Product leases.

For the next H2 review, the minimum proposed fixed-enum probes are publication handle absent vs registration rejected and the first producer reason, first Scope fault with existing removal/coverage outcome, acceptance capacity or temporal/association failure, and temporal consume's first actual rejection at the existing branch with the local scope. This extension was not implemented. The Host-equivalent RED and combined correction remain on hold.

## Reproduction

Node v24.12.0. Run from the review worktree. This selects the six B1 scenarios and verifies pins and artifacts without running R3-A's prior qualification matrix.

```powershell
$env:LIVEFLOW_PRIOR_ARTIFACT_ROOT='C:/Users/obser/Workspace/LiveFlow'
node 'dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs' --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b1
```
