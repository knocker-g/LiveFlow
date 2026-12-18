# Live presentation continuity

Requires the pinned external CQ-28 dist/content.js. From this directory run
`node gate.test.cjs path/to/content.js new-content.js` with Node 22 to verify the input,
apply the isolated source edits, check syntax and gate behavior and write a fresh bundle.
Keep the other CQ-28 files, changing only the manifest name to
`LiveFlow D-SECURE-V1 CQ-29 (Live continuity)`.
Worker SHA256 c30a82e7d5f70c80399894bb1127a7128bc2c5e2afc46013513d38b923091fdb.

Pause preserves the previous seek hold. Only seeking creates one. Playback and visibility
checks still apply. A live response held for presentation during an interruption expires
for display only. There is no network retry. The live view can lag current comments.
Seeking events of ambiguous origin retain the conservative DVR check.

Private synthetic fixture summaries (total animation starts before / after)

- 39 ms pause with media loss, 4 reads, 1 / 4
- 18.7 s pause, 5 reads, 1 / 5
- 300 s hidden with transient pause, 34 reads, 1 / 4
- Ad during response, 3 reads, 3 / 2 (held batch discarded)
- Seek then pause, 4 reads, 2 / 2 after return to the edge
- Ten navigations, 21 reads, 21 / 21

Transport traces and settlement matched. Replay long ad and stale navigation matched
the baseline. Native rendering and Premiere remain unverified.
