# Current Live presentation after seeking

Requires the external CQ-29 dist/content.js. From this directory run
`node continuity.test.cjs path/to/content.js new-content.js` with Node 22+.
The source edits in compose.cjs are pinned to the reviewed input. The test checks the
output digest and syntax, Live media waiting, the renderer entry point and the
same-target Live to Replay classification. Keep all other files from CQ-29 and set
only the manifest name to LiveFlow D-SECURE-V1 CQ-30 (Live continuity).
Worker SHA256 c30a82e7d5f70c80399894bb1127a7128bc2c5e2afc46013513d38b923091fdb.

Live and live-mode Premiere display current comments even behind the edge. Seeking
clears the old display and pauses local work until playback is ready. Observing
the same hold twice still clears the surface. A held response can settle normally
but expires for presentation. Bootstrap uses its original permit and deadline.
The new behavior intentionally permits a mismatch with DVR video. Archive timing
is unchanged. No native qualification is claimed.

Private synthetic controls are summarized in results.json. Baseline pairs are
[reads, animation starts]. The current-only tests include three repeated seeks
(lifeN291 with a media gap and lifeNDvr without one), an in-flight response,
ten navigations including revisits and 105 normal reads. The startup case n295
uses an intro ad followed by seeking during pending admission. One enrollment
and two ordinary reads succeeded after readiness. Expiry and invalid source
did not start reads. Missing response kept the shared slot occupied. Identical
means equality with the previous saved result. Controls require private fixtures.
