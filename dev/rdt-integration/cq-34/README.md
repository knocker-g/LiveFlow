# Live pause continuity (isolated evaluation)

Run with Node 22+ from this folder against the external CQ-33 content bundle.

    node pause.test.cjs path/to/dist/content.js new-content.js

The pinned composer contains the source delta. Tests extract and compare
the actual Live window and exercise the parking predicate. Use a fresh
copy of CQ-33, replace dist/content.js with this output and set only the
manifest name to LiveFlow D-SECURE-V1 CQ-34. Keep images disabled.

Visible established Live pauses no longer expire solely because of age.
Only positive ordinary pause facts permit parking on original peer loss.
The hidden state never qualifies paused playback for reads or replacement
startup. Returning to the foreground while still paused keeps a closed
channel parked. A connected visible paused owner can read normally.

results.json contains anonymous observations from the private offline harness.
red tuples are final reads, synthetic starts and original owner phase.
Control totals include the initial read. minMs measures invocation spacing.
r7 counts starts. held is the cumulative read count at interruption end.
Keep retains the port. First hides before pausing. PlayFirst resumes while
hidden. At899 and At901 hide after that many seconds of visible pause.
N337 hides at +900827 ms, disconnects at +939305 and resumes at +1000000.
The synthetic sequence cannot explain native visibility or peer loss.
Regression tuples are reads and synthetic starts. No native qualification.

Independent limitations observed in the targeted controls:
* A second disconnect after replacement stops this owner.
* After replacement, same-target Live end lacks original channel identity
  for Replay transition. The original-channel comparison proceeds.
* A hidden pause after claim commitment but before BEGIN closes the
  reservation with confirmed no emission. Incomplete audit still blocks
  same-document SPA. Another synthetic tab on the same database proceeds
  after cadence. Genuine unknown occupancy continues to block it.
These controls report actual outcomes, not continuity passes. No attempt,
authorization, accounting or Replay changes are included.
