# D10-R3-B2 isolation qualification

Baseline `ee9db59be10ff9708ccf9ca1797fe9f3454cd964`. Runtime parent is fixed R2 plus approved R3-A. H2-B is the diagnostic RED reference, with its original Content and Worker pins checked against disk. There is no Artifact emission.

## B2-A. Attribute nonterminal presentation removal

The composed Archive fixture uses the existing Owner, Renderer, Scheduler, Registry and Scope. Initial playback populated active animation, scheduler pending and future occurrences. Before seeking, a real fixture media `pause` event went through `handleReplayMediaContextChange` → `cleanupOverlay` → `cleanupPresentation` → `withPresentationCleanup` → `productMutationFence.leave` → `drainPresentationClears` → `runtime.removePendingOwner` → Scheduler notification → Scope observer. The Scheduler removed 23 items in that call.

RED reports `REMOVAL_OBSERVER_MISMATCH` before the first Seek, because the central observer recognizes the terminal `applying` context and the presentation clear has no terminal operation. The subsequent actual Seek produces no diagnostic handle, follows Legacy and raises `INVALID_ASSOCIATION`, Collector and Registry faults, and `IDENTITY_INVALID`. This fixture still records one animation start for that Seek. The Host second-Seek stall and the Host-specific nested Temporal rejection are separate observations.

The B2-A overlay edits only the virtual `src/private-pending-scope.js`. The synchronous presentation attribution reuses the actual `record.presentationClear` operation. It requires exact operation, running and attempted state, existing owner-binding comparison, `FAIL_CLOSED`, valid positive counts, and the existing runtime concurrency rules. The original terminal `applying` handling takes precedence and is unchanged. Success requires event count/physical result agreement, actual queue stock/order, unchanged launch credit, and runtime coverage. A missing observation leaves the nonterminal proof incomplete. The original physical result and exception govern Product behavior. The new proof is kept on the presentation operation and is never used for terminal removalReady, terminal proof, scope certification or authorization.

GREEN removes the same 23 items and detaches the original actual fixture animation. Collector, Registry and Renderer first faults are zero. Registered consumption of the current timeline succeeds after two forward Seeks and a backward Seek, with an animation start each time, six READs, one DATA/admission, and zero stale publication. Seven temporal proofs were accepted. The three later terminal operations prove `EMPTY_VERIFIED` from actual zero remaining stock. The nonterminal geometry clear also verifies with zero faults.

Boundary controls use the actual composed Scope and Scheduler. Wrong owner, unassociated notification, invalid/duplicate event and inconsistent physical result are sticky diagnostic faults. Physical failure/throw remains FAILED with one attempt and no retry. Actual terminal supersession wins before any presentation physical attempt, and terminal nonempty removal remains VERIFIED. Presentation queued during product mutation reaches physical removal only after exiting the mutation.

## B2-B. Defer the whole diagnostic drain during actual provenance delivery

The existing conditional B1 fixture omits a valid handle only at the receiver boundary. Before B2-B, Legacy enters `createRuntime` and bridge drain while provenance delivery is active. The last FINAL_DELIVERED temporal proof is rejected at the existing retirement guard, and the later audit is not consumed.

The correction adds a private Owner-port provenance-delivery predicate to the virtual Acquisition Owner. The virtual production bridge checks it immediately before entering the diagnostic drain, reusing the already-deduplicated `requestDrain` and its tracked microtask. No queue entry is consumed, released or finalized in that blocked drain, and the original retirement guard is unchanged. The actual later `DEFERRED_DRAIN` consumes the filtered temporal proof once after delivery exits. All three temporal receipts and both actually finalized parser audits are consumed once. The drain activity returns to zero. The harness still reports `CONTENT_PROOF_MISSING` and the existing fail-closed downstream diagnostics for the deliberate missing handle. That invalid path does not qualify for Moving or Full-L1.

## Integrated qualification

Selected composed regressions pass for direct Live and Archive, B1-R Live recovery, recovered Live-to-Archive, Archive-to-Live, Archive-to-Archive, Pause/Resume, Ad/Hidden recovery, and D10-C same-ID mode transition. Native UNKNOWN denies successor DATA, and genuine transport UNKNOWN retains EMISSION_UNKNOWN/Full-L1 HOLD with zero stale animation. Successful successor cases require real Full-L1 before successor DATA. Scheduler, Registry, Collector, Worker, acquisition authority, accounting and cadence modules are byte-identical to the R3-A parent. There are no permission, endpoint, READ/DATA budget, or public MAIN additions.

- A-only Content diff: private-pending-scope. It remains independently composable.
- Integrated Content diff: acquisition-owner, private-pending-scope, production-content. Dependency links and module inventory match the parent.
- Content 42 modules SHA256: `94a4fb16605a52753883d09b29cd12e1a6db1050fd37768c31bf6bf95ef1f65a`.
- Worker 8 modules SHA256: `fd51a8684b3d3bfb8e2e013ec233975afb1890dc2e76cd070c7c01386c0faa1c`.
- R3-A pins match the approved Content and Worker bytes. The 20 prior Artifacts / 260 files match individual and aggregate pins before and after.
- Original HEAD, index, tracked patch and untracked inventory/bytes checked. Build output, canonical source and LOCK untouched.

Node v24.12.0, from the isolated review checkout, with `LIVEFLOW_PRIOR_ARTIFACT_ROOT` set to the original workspace:

```powershell
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2
```

Fixture animation starts validate the simulated presentation path. Host Moving and the Host timing of a second Seek await independent review and subsequent integrated Build/Host qualification. There was no Chromium or Host use, or full-suite run.
