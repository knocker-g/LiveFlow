# D9 final integration review

The isolated runtime now separates a schema-valid DATA offer, an already-existing private Owner's successful bootstrap admission, and READ bookkeeping. The Content-side confirmation requires the exact candidate, original Port receipt, same mounted Owner and current source. The Worker matches the exact offer on that Port before allowing CLAIM or BEGIN. Retirement revokes acquisition on the old offer while preserving bookkeeping for admitted operations already in progress. This relies on the packaged isolated extension and browser Port binding. The Worker does not independently attest MAIN truth or ABA freshness.

If the Port closes after candidate admission but before the shell starts, the reconciler discards only the unclaimed candidate. The attempt and durable DATA row remain spent. No Owner or local exit receipt exists in that path. A new valid source can use a separately qualified operation.

## Candidate recovery and budget

- Only a validated SOURCE_NOT_READY from the fixed MAIN path qualifies for the prototype candidate. A fresh same-route and same-source observation schedules one separate opportunity. The extra extraction itself supplies the new evidence. It may still fail and READ then stays at zero. No further probe follows it.
- DATA_TARGET_MISMATCH stays ineligible. An observed route transition plus mismatched returned target cannot distinguish ordinary old DATA from misleading or unrelated DATA. Any future candidate needs a validated prior-source association and a reviewed additional disclosure/rate envelope. Malformed results, invalid mode, route violations, exceptions and unknown transport stay ineligible.
- The fixture combines first and recovery DATA in the same durable Worker slot. It compares 0 ms additional cadence and 100 ms monotonic cadence. Restart preserves an unfinished slot and remeasures applicable cadence from an observed completed slot. Neither number is approved for execution.
- Concurrency-only admits rapid sequential work. Cadence reduces bursts but can delay legitimate SPA generations and does not provide fairness itself. The fixture shows a normal generation can follow a recovery and continue through many transitions. It does not establish starvation freedom under constant contention. Review a work-conserving queue that coalesces by exact source, with bounded priority for normal generations and a turn for a waiting eligible recovery. Establish acceptable latency and shared capacity from measurement before activation.
- Do not evict spent IDs solely by age or to free capacity. A compaction candidate requires an irreversible, durable retired namespace fence that rejects every operation covered by it on every Port and Worker. Retain individual records until this invariant is proved. No compaction or fixed lifetime cap is implemented.

The recovery oracle, extra admission and combined budget are fixture-only. The runtime maintains the original durable DATA/READ ledger and keeps the added Owner admission gate per Port. The combined policy is not a durable authority migration for the runtime.

## Offline reproduction

From the checkpoint root using Node.js v24.12.0, run these entrypoints under the D-SECURE directory:

```text
node d9-final-test.cjs --red
node d9-final-test.cjs
node d9-budget-test.cjs
node d9-recovery-moving-test.cjs --combined
node d9-recovery-moving-test.cjs --combined --still-waiting
node d9-final-qualify.mjs
```

The RED control intentionally fails. For the compiler qualification, keep the pinned P2–D8 build paths in the checkout and execute the entry from the repository root with its directory prefix. The qualifier compiles in memory and checks links, module deltas, manifest, endpoints, prereq hashes and absence of test recovery code. It does not create or install an artifact.
