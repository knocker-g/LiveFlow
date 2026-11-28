# D9R+ DATA queue liveness correction

Baseline `80246f2225e08c2736ea459fee406d5657b11825`. The previous Worker notified only the first waiter and kept the head exclusive after notification. A silent or disconnected-from-its-wake head could therefore hold up a responsive Port while the durable DATA slot was idle.

## Selected correction

Each known no-debit waiter receives one non-exclusive hint per wait at the existing budget opportunity. The Worker coalesces the budget check and keeps a single one-shot timer. A silent waiter is not notified again until it submits the same still-unspent operation and receives a new no-debit result. Canceled or disconnected entries are discarded. The hint carries no execution receipt and does not reserve or free a durable slot. All actual requests compete in the existing strict transaction, which still enforces the shared slot, predecessor binding and the 100 ms cadence.

This uses the existing DATA wake without a second timing policy. Transferring a turn after a deadline would preserve strict queue priority but introduce a separate timer and a new deadline policy. Wake hints are sent in insertion order, while the transaction admits responding Ports based on actual arrival. The correction removes exclusive head blocking. It does not establish starvation freedom under sustained Host contention.

## Verification

- `node d9r-queue-test.cjs` against baseline reader bytes: 3 expected failures, 2 controls. B was notified while connected. C received no wake in the silent, lost-wake, or recovery contention cases.
- `node d9r-queue-test.cjs` against the corrected reader: 5/5. C moved with a silent, lost-wake, canceling or disconnecting B. The late B response met the occupied durable slot, waited out the original cadence, and reused its unspent ID once. No duplicate DATA extraction or B READ.
- `node d9r-plus-test.cjs`: 24/24, including stale cancellation during cadence, reconnect and durable restart/UNKNOWN. `node d9r-test.cjs --recovery`: 18/18. `node d9-final-test.cjs --recovery`: 4/4.
- `node d9r-qualify.mjs --recovery`: in-memory compiled bundles passed Direct Live, initial recovery, exhaustion, SPA B recovery and lost-wake queue contention. The latter had DATA 3 / READ 1 / one C text animation, including the initial failed C DATA and A's completed DATA. No diagnostic artifact was written.
- The baseline RED is reproducible by running the new test and fixture with the D9R+ reader from the exact baseline SHA. The test and fixture can be copied into a disposable baseline checkout without changing the baseline reader.

Content SHA-256 `e5b2825a20c51eeb9417cfb4308666cda869cc23081b13c6918430ac54988949`. Worker SHA-256 `e2cb69c0b700ffba204c4da2ed56136270f0e0c37e1d1fd082345622f75d3156`. Both bundles keep the prior import graph and manifest. P2–D9 all 117 artifact files matched. Only the isolated queue and its placement before the DATA transaction changed in runtime source.

Browser execution, native scheduler/Port behavior under sustained contention, and the prior D9 Host Full-L1 reason remain unverified. Independent review precedes generation of the single integrated artifact.
