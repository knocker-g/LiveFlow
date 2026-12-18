# Detached rendering surface and bounded Live telemetry

Node 24: run node surface.test.cjs <external CQ-26 C dist directory>. Use require('./compose.cjs').apply(contentText) for the in-memory candidate. The test checks the selected production predicate and output hash. The external bundles and internal integration fixtures are not included.

A connected overlay root can lose its child surface. Use the existing cleanup and next-opportunity creation path when either connection or direct parent ownership fails. Synthetic surface removal: five accepted reads, one animation before vs four after. A missed opportunity is dropped. No acquisition policy change. The original viewing failure remains unconfirmed.

LF_D1 CQ27 LIVE fields after the context marker: owner attempts, accepted, ended without acceptance, ms since acceptance, read timer, flight, unused cursor, waiter, media, phase, accepted comments, pending, scheduler, surface, handoffs and native animation starts. Counts are local. Samples are event driven with a 60 s routine interval, up to 32 routine-inclusive snapshots before reserving the remaining 16 for transitions, 48 per owner total, 256 rows per logger including OVERLAY_INVALID. A silent event loop can leave no final snapshot.
