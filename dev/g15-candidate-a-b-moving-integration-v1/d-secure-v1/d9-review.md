# D9 source lifecycle review

D8 Host Live A moved and B did not. The last stop remains unknown. Offline reproduction distinguishes waiting for L1, waiting for local transport, and waiting for source or navigation. It does not identify which held the Host run.

## Existing-contract implementation

The isolated reader composes D9 over the fixed D8 checkpoint. It retains separate lifetimes for the installation, observed route and source, DATA operation, and READ operation.

One route-scoped navigation hint or an observed WAIT-to-READY media transition can wake the existing first DATA attempt. A hint does not prove hydration. Exact DATA target, Document, route, operation and current owned references still govern admission. An initial Watch has no navigation hint prerequisite. An attempt stays spent after a negative result.

The Worker carries the existing validated error envelope to Content. Only missing Watch root or missing Watch data produces the typed source wait. Invalid mode, target mismatch on an otherwise current route, malformed results and disallowed routes remain denial. Changed observed route or references fence delayed results. Missing, disconnected and unobservable transport stays unknown. The successful transfer is provisional until the reconciler finishes currentness and admission. For READ bookkeeping, the Worker also checks that this port sent an accepted DATA result for the exact generation. A bare spent row cannot qualify a READ through that port. Durable requalification is outside this runtime slice.

The isolated source graph already wires local READ activity completion, renderer terminal/fault and budget wake to the coalesced client wake. Full-L1 proof and local transport settlement remain separate checks. The focused reproduction reaches B after ordinary A settlement and holds B with A pending. It did not reproduce a lost normal completion notification. No completion or remote settlement predicate changed.

A disconnected private channel is evicted from the exact Document cache. A later existing wake can open one replacement connection. The client pins the original browser route, rejects a different route and retains the reconciler attempt history. Old messages and pending operations are discarded or classified unknown. Existing accounting binds to its original port. After settled A, new B uses its own private receipt and the existing shared accounting. Continuing an already admitted generation across reconnect requires a separate durable requalification contract. Worker restart cannot prove completion or release an unknown READ.

## Recovery proposal and unresolved proof

The isolated DOM observer has no MAIN hydration witness. A new preflight would require another MAIN execution, a separate budget, and safeguards against stale results before the actual DATA operation. The proposed alternative uses the existing fixed extraction, a typed initial result and a separately qualified fresh operation.

The current implementation has no independent production witness that the same MAIN source, target and mode progressed after the first attempt. Neither elapsed time nor repeat events qualify. A validated target mismatch is eligible for design review only when the bound source independently progresses. A malformed result, route failure, invalid mode, unexpected exception or unknown transport is ineligible. Before enabling the proposal, identify a bounded current-source progress signal and prove ordinary same-target ABA fencing. If a bounded probe is needed to produce that signal, count it against the same budget.

The recovery fixture uses an explicit independent hydration/currentness oracle. An atomic transaction pins the old spent ID, exact route, source scope and distinct new operation. It separates DATA consumption, qualified source receipt and READ bookkeeping. Its budget uses one installation-wide recovery extraction in flight and one fresh outcome per eligible predecessor, with no recovery chain. A second port or tab shares the same data store. Restart cannot clear an active or unknown slot. A known local completion releases the extraction slot and binds the cadence to the Worker monotonic clock. Reopening a store re-observes any required cadence. Normal first-generation requests are not subject to the prototype recovery counter.

The two comparison settings are zero additional cadence and a 100 ms monotonic interval, both fixture parameters. Concurrency alone serializes overlap but admits a burst of fast distinct operations. A cadence bounds that burst but can delay legitimate changes. Before activation, measure the combined first-and-recovery DATA workload, define shared allocation/fairness and crash reconciliation, and prove storage retention or compaction that cannot resurrect a spent ID. No numerical production policy is selected.

The integrated recovery fixture proves that two DATA operations can lead to one READ and existing text animation after the independent synthetic hydration change. The old failed row remains spent and cannot claim READ. This is a feasibility test. The oracle, recovery store extensions and extra admission are absent from the D9 runtime reader.

## Reproduction

Use Node.js v24.12.0 and run from the checkpoint root.

1. Run `node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9-test.cjs --red` for the expected D8 failures.
2. Run the same command without `--red` for D9.
3. Run `node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9-budget-test.cjs`.
4. Run `node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9-recovery-moving-test.cjs`.

No artifact or Browser run is part of this checkpoint.
