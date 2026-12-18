# Live presentation after a transient pause

Use Node 24 and the external pinned CQ-27 dist/content.js. Run node edge.test.cjs <path-to-content.js>. The composer applies exact edits in memory. The test verifies the output hash and extracts the production predicates. The private extension and integration fixtures are excluded.

Keep existing exact edge coverage. For a short uncovered tail require both final ranges to contain playback, a tail no longer than the existing presentation cohort span (800 ms), and a playback lag no longer than the existing maximum pending age (8000 ms). These are conservative local display limits, not measured service latency or permission for DVR acquisition. Invalid ranges and larger mismatches stay suppressed. No backlog replay.

Synthetic pause and 28 ms media gap with a 1 ms or 500 ms tail: seven accepted batches, one animation before vs seven after. Native cause unconfirmed.
LF_D1 CQ28 emits admission outcome, edge class, cumulative enqueued and non-enqueued comment counts on classification changes (24 per scope, 64 per logger). CQ27 retains its fields and appends both counts (-1 before a sample).
