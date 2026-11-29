# D9R+ integrated isolated build

The reviewed runtime is `777c8e42325608d56b0d937bd07ac29c7664e1e7`. Its source and the prior artifacts remain unchanged. Only packaging and emitted-bundle verification changed in this checkpoint.

Run from the repository root with Node, with the hash-pinned P2–D9 artifacts present and the D9R+ output path unused.

```text
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --emit-d9r-plus
```

The qualifier checks the reviewed dependency graph and bundle SHA-256 before the writer creates `build/d-secure-v1-live-d9r-plus-20261129/`. The writer refuses an existing destination. It uses the approved prior package file list and changes only the manifest display name. It reads every file back and passes the exact disk bytes to the existing DOM/Worker/Port harness. The [build evidence](d9r-plus-build-evidence.json) contains the sorted SHA-256 manifest, aggregate and smoke counts. The build directory is retained locally.

Direct Live rendered one animation after one DATA and one READ. Initial recovery used two DATA and one READ. SPA B recovery brought the totals to three DATA, two READ and two animations. The exhausted case stayed at two DATA and zero READ after further hints. The Native iframe was absent. Both silent-head and lost-wake scenarios advanced the responding Port to text animation. Wrong-target DATA failed to admit READ, pending Full-L1 blocked new DATA, and READ UNKNOWN remained spent without refund or resend. The silent-head case also checked that the shared slot denied overlap and that a 99 ms wait did not satisfy cadence.

Content and Worker hashes matched independent review. Manifest permissions and host permissions, endpoints and credential behavior were preserved. The dependency graph excludes fixture-only recovery authority and diagnostics carry no raw payload. The in-memory qualification and emitted smoke ran offline. The precise D9 Host Full-L1 stop remains unknown.

Handoff requires independent review of the fixed commit and artifact hash, followed by fresh `BROWSER_READY`. Use the exact local artifact for KNO-240 Host acceptance.
