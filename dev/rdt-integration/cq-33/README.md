# Live interruption handling (isolated evaluation)

From this folder use Node 22+ with an external CQ-32 dist/content.js.

    node window.test.cjs path/to/content.js new-content.js

The composer is the pinned source delta. The test checks both digests, syntax
and the extracted owner window. Copy CQ-32 to a fresh directory, replace
dist/content.js with that output, and change only the manifest name to
LiveFlow D-SECURE-V1 CQ-33. Keep images disabled. No private inputs included.

An active Live read and permission to paint have separate lifetimes. Keep
replacement admission strict. After activation, valid same-source seeks
do not revoke the channel. Interrupted batches still settle and advance
the cursor but are excluded from presentation. A committed reservation
interrupted before BEGIN waits on the existing wake path without a new claim.
An unresolved reservation may block other callers until resolved.
The 900 s bound is per observed normal pause. Only genuine playback
clears it. No alternate cadence or extra replacement.

results.json contains anonymous totals from private offline fixtures.
R = replaced Live channel, O = original. RWaitLow uses a 40 s response
delay, a virtual Worker clock held 100 ms short of eligibility at resume,
153 s of pause, peer loss at +34325 ms, then a seek with low media readiness
from +60 to +72 ms after resume. Both versions use the same virtual clocks.
Baseline: NO_DEBIT, currentness rejected, no BEGIN, read failure and incomplete
audit. Candidate: accepted 3 total with 2 synthetic animation starts. The first
crossing batch was discarded. This reproduces a possible event order only.
Commit cases inject a seek between reservation resolution and BEGIN.
Case fields include read and animation counts, minimum invocation interval
in ms and held [reads, starts, pending] snapshots. P durations in seconds.
N283 now drops the response spanning pause (4 instead of 5 starts).
CQ27 Live snapshots append window, pause ms (-1 outside pause), paused reads,
suppressed comments, resume pending and operation phase. Native movement
and the actual original claim outcome remain unverified.
