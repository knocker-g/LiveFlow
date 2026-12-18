# Offline Live timing experiment

Run with Node 24 in this directory.

    node cadence.test.cjs
    node cadence.test.cjs <external-content.js> <external-worker.js>

The optional inputs are the exact prior isolated in-memory CQ-18 A compositions identified in pins.json. The composer checks both input and output digests and parses the JavaScript without running the extension. Use LF for these source files. Private inputs and integration fixtures are excluded. Standalone checkout supports only the timing and shape tests.

Only an otherwise qualified fresh single Reload missing its own timing property can use the last explicit delay of the same owner, floored at 1000 ms. An accepted derived response clears that history. Worker verification follows the coverage predecessor in the same transaction, rejects derived predecessors and checks the terminal interval before writing a derivedTiming flag on that READ. No new store. No display retirement rule changes.

Private synthetic comparisons, 300 s background with worker restart and nine navigations

|Case|READ|Animation|Minimum BEGIN gap (ms)|SPA success|
|---|---:|---:|---:|---:|
|Explicit|13|13|1000|9/9|
|First missing|13|13|1500|9/9|
|Second missing|13|13|1000|9/9|

All three recorded 11 DATA attempts, 10 MAIN and 24 CLAIM messages including waits. Two consecutive omissions still stop. A separate simulated tab can claim after the full shared delay following restart, unless the slot remains occupied. No browser qualification. A previous delay can be shorter than the current server expectation. This experiment has no production approval.
