# Live re-entry after a non-watch route

From this directory run `node return.test.cjs path/to/content.js new-content.js`
with Node 22+ and the external CQ-30 dist/content.js. The composer checks the input
digest. Tests check the output, syntax, URL classification, actual navigation and
return predicates, and Live to Replay mode detection. Keep the other CQ-30 files,
changing only the manifest name to LiveFlow D-SECURE-V1 CQ-31 (Live re-entry).

The old Live owner must have retired. A continuous navigation chain through one
observed non-watch route back to that same target can wait before its first DATA.
Use the existing page update hint or the existing single deferred wake. A media
cue alone cannot prove page readiness. No new attempts or authority. Unavailable
observations cannot create a non-watch navigation. A stale extraction even after
the wake still fails closed. Native cause and timing remain unverified.

results.json contains anonymized private fixture summaries. Totals are DATA,
MAIN, READ, animation starts and admissions. Sequence tuples are checkpoint,
virtual ms, DATA, READ, starts and old nodes. A normal, B ad, C non-watch return,
D/F return after media wait and ad with current data, E stale until page update,
G different Live, H A-B-A, I missing URL, J document replacement, P persistent
mismatch, Route wrong route, Late unresolved read, Throw unavailable getter,
Cue early media signal, L missing update. D and F share a control condition.
In E both versions spent two DATA including startup. Only the corrected case
accepted a second read and started a second animation. The old owner cannot
serve as a current page witness after retirement. Target checks remain intact.
CQ31 rows are bounded observation codes. PASS in this stage denotes emission
of a classification. Use the existing SOURCE_ESTABLISH verdict for admission.
