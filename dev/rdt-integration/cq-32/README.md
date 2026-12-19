# Pause during Live playback

From this directory run `node pause.test.cjs path/to/content.js new-content.js`
with Node 22+ and the external CQ-31 dist/content.js. The composer verifies
the input digest. Tests check output digest, syntax, the extracted pause predicate
and Live quiescence gate. Copy the other CQ-31 files and set only the manifest
name to LiveFlow D-SECURE-V1 CQ-32.

LIVE_PAUSE requires a visible, ready, paused, non-ad, non-seeking and non-ended
main video with usable position and rate. Verify the same pause again at original
peer loss. Use the existing one-shot fence, park, replacement and cleanup.
The existing positive acknowledgment and current-source checks remain mandatory.
No acquisition while paused. No extra replacement after activation.

results.json contains aggregate synthetic controls from private fixtures.
Warm reproduced the pause after 100 accepted reads. The original peer closed
38,974 ms into the pause and foreground playback resumed at 133,765 ms.
The baseline stalled at 100 reads and animation starts. The candidate reached
102 of each. N319 is the shorter warm-up variant. Counts are totals.
Held pairs count additional reads and starts during the interruption.
Short retained its port. After closed outside the authorized pause.
Second lost the replacement. Flight retained an unresolved shared slot.
Spa counts the new target too. EndReplay verifies old-owner retirement only.
Regression pairs count reads and starts. Premiere uses the same Live path.
No browser or service was used for these tests. Native movement is unverified.
