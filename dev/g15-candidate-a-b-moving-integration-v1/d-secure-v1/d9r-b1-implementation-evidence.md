# Bounded predecessor hydration recovery

Baseline `427466c3fa1590024e68bbe68bff002588f5a402`. Implementation checkpoint `2cee077a4a92bcaed2f1ca5f3b2d90bf9f5da7f0` was pushed before qualification. The artifact writer was not invoked.

The opt-in cumulative reader captures the admitted binding before retirement. The Worker requires the exact last admitted and explicitly revoked record on the same private Port. The initial mismatched extraction stays SPENT and returns only `PREDECESSOR_TARGET_LAG`, without its payload. A later Source opportunity can use one distinct operation through the existing durable slot, 100 ms cadence and parent `followed` debit shared with `SOURCE_NOT_READY`. Normal admission still requires a current matching Target and DATA READY after Full-L1. Missing, third-Target, stale and uncertain evidence still denies. A Source without a later suitable opportunity can remain blank. A recovery that fires before hydration can exhaust its single follow-up.

## Offline qualification

- RED reused `target-late` from `d9r-data-target-mismatch-evidence.md`: old runtime stayed SPENT/DENIED after hydration and had no successor Owner, READ or animation. The focused Node case also fails as expected with `LIVEFLOW_B1_BASELINE=1` because the predecessor binding is absent.
- GREEN 16/16 with Node 24.12.0. The existing Worker/Port and IDB fixtures cover exact admission/revoke, missing/foreign predecessor, earlier and duplicate hints, budget-only wake, media WAIT, rapid navigation/ABA, replaced Port or Document, competing DATA, exhausted recovery and Worker loss or unknown settlement.
- In-memory regression 22/22. Coverage includes the normal Source Recovery path, queue liveness, Full-L1 denial, UNKNOWN READ, existing renderer settlement and identity handling, cursor-only audit and R1/R2-A/R3 behavior.
- Isolated Chromium uses loopback and synthetic network inputs with real DOM, WAAPI, timers and IDB. Both direct SPA and TOP SPA move the predecessor, settle it naturally and move the successor after exactly one explicit `yt-page-data-updated` event following MAIN hydration. Per successor: two DATA operations, two MAIN extractions, one Owner, one READ and one text animation. Before the event: one SPENT mismatch, zero successor Owners, READs and animations. The matching-first control moves with one extraction. The third-Target control remains SPENT/DENIED after hydration, with zero Owners, READs and animations. The existing browser harness instruments Content for observation. Host Moving remains unverified.

| In-memory bundle | Modules | SHA256 before fixture instrumentation |
| --- | ---: | --- |
| Content | 42 | `e757d0c0ec79a047fd92e482e3e7b95775293bb05e85d2f9a94f080933fa9ff7` |
| Worker | 8 | `8c20ca3d452bf32103e13692b2fb56d0d0fd5eaf10d026dc45d224c1a52624e9` |

## Reproduction

Run from the review repository root. Use the existing `LIVEFLOW_PRIOR_ARTIFACT_ROOT` variable to point to the original artifact inventory when working in an isolated checkout.

```powershell
$phase = 'dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1'
node --test "$phase/d9r-b1-test.cjs"
node "$phase/d9r-qualify.mjs" --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1

# Point LIVEFLOW_ISOLATED_CHROMIUM to the existing Chromium executable.
foreach ($scenario in @('target-b1', 'target-b1-top', 'target-first', 'target-third')) {
    $env:LIVEFLOW_B1_CHROMIUM_CASE = $scenario
    node "$phase/d9r-qualify.mjs" --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1
    if ($LASTEXITCODE -ne 0) { throw "Offline fixture failed: $scenario" }
}
```

The 14 previous artifact aggregates and all 182 constituent file hashes match their pinned evidence. The original worktree HEAD, index digest, unstaged guard diff path and untracked count remained stable. Product source, LOCK, and existing installed extensions were untouched. No YouTube communication.
