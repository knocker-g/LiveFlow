# D9R Renderer lifecycle correction

Baseline `befa8e5c14717dd46af5499af6e6e391491c77d9`. KNO-240 records successful direct Host Live A and a separate SPA stop at `RETIREMENT DENIED_POLICY RENDERER_UNKNOWN` before B DATA. The original first Host fault and Worker restart status remain unknown. The functional counterexample below produces `NATIVE_OR_CLEANUP_UNKNOWN` at the local retirement check. It establishes a distinct defect in the same lifecycle, with no attribution to the Host's exact first fault.

## Reproduced defect and correction

In `src/youtube-chat.js:862–882`, the Product-side settlement path equates native Promise validity with identity of `finished.then` and the current Realm's `Promise.prototype.then`. A genuine Promise from a second VM Realm fulfills, but this comparison marks Product native state UNKNOWN. The observation side invokes the intrinsic and still observes the settlement. Cleanup removes the node and lane. The retained Product record prevents the observer record and Full-L1 proof from closing.

The D-only virtual Renderer invokes the captured Promise intrinsic against `finished`, which checks the Promise receiver across Realms. Product native settlement and visual cleanup still precede terminal observation. The new path emits a fixed fault and denies the launch if the subscription fails. A getter throw still propagates. The existing Original branch, observer contract, cap of 40, lane ownership, Scope and Full-L1 predicates are preserved. A successful cancel call supplies no settlement evidence.

## Fault and lifecycle audit

- `src/youtube-chat.js:168–379` records sticky Renderer faults. The first-fault recorder covers `fault()`, proof-count overflow, failed fault receiver, and the direct proof-reentrancy insertions in commit, terminal, render and cleanup. Invalid identity and resource ownership checks, registration overflow, unavailable settlement, cleanup failures, and callback receiver failures retain their existing behavior. Later derived faults cannot replace the first report.
- `src/youtube-chat.js:744–829,862–898` separates active stock from observed records. Early lane or currentness rejection can occur after record creation, but uncommitted normal returns remove that observation. Terminal records are removed only after settlement and cleanup. The existing capacity check still distinguishes true stock or retained-obligation saturation from cumulative renders.
- `src/production-content.js:92–139,318–385`, `src/private-pending-scope.js:226–256`, and `src/scheduler-runtime.js:35–46,226–242` retain synchronous proof delivery, deferred drain, Scope cleanup and the mutation fence. Existing reentry and stale-attempt tests passed. No deferred processing rule changed.
- The Full-L1 coordinator uses the existing observation status and reports which of the before/after final-cleanup Renderer checks denied retirement. This adds side-effect-free fixed-code reporting. Pending native Promises remain distinct from UNKNOWN. The pre-cleanup denial was exercised. The final-cleanup label is wired at its existing predicate.

## Qualification

Run from this directory with Node.

```text
node d9r-renderer-test.cjs --red
node d9r-renderer-test.cjs
node d9r-test.cjs --renderer
node d9r-qualify.mjs --recovery --renderer
```

Use `--checkpoint-only` for the in-memory qualifier when D9 and D9R+ local artifacts are absent. In the workspace all 130 P2–D9R+ outputs matched their stored SHA-256.

| Check | Result |
| --- | --- |
| Functional RED | 2 expected failures, retained observation after genuine fulfillment and missing Full-L1/B after media WAIT→READY |
| Diagnostic RED | 1 expected failure, missing first unobservable-settlement reason |
| Focused GREEN | 6/6, including 41 actual successive text animations with no retained records, A→B, A→TOP→B, two delayed native rejections after resize/ad, sticky denial, and no receipt from unobservable settlement |
| Regressions | Renderer transaction/lifecycle 44/44, D9R against corrected reader 18/18, prior Full-L1 isolated suite 9/9 |
| In-memory compiled smoke | Cross-Realm A→TOP→B DATA 2 / READ 2 / two text animations, iframe absent. Existing initial/SPA recovery, exhaustion and lost queue wake smoke also passed. |
| Content SHA-256 | `e600c000f51db531c18639fbf4faafaa8d15bb3a2856797d5563c134670b1b5a` |
| Worker SHA-256 | `e2cb69c0b700ffba204c4da2ed56136270f0e0c37e1d1fd082345622f75d3156`, byte-identical to the integrated artifact |

The renderer correction changes Content only. DATA authority, budgets, queue, B2/E1/E2, endpoint and manifest stay fixed. Actual player-element replacement timing and Browser-native Promise provenance remain unqualified. No artifact was generated and no Browser ran. Review the fixed SHA before any packaging or Host handoff.
