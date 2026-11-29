# D9R Renderer integrated build

The reviewed runtime is `eb2851c701aad093b25b26b833fe3c06843fa6ab`. This checkpoint changes the isolated writer, qualification entry, and emitted-bundle tests. The runtime and Product source remain unchanged.

Run from the repository root with Node and the verified P2–D9R+ artifacts present. The writer requires an unused output directory.

```text
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --emit-d9r-renderer
```

The local artifact is `build/d-secure-v1-live-d9r-renderer-20261129/`. Its 13 output hashes and aggregate are in [the build evidence](d9r-renderer-build-evidence.json). The writer checks both approved bundle hashes, verifies actual Worker byte equality against D9R+, writes exclusively, and reads every output back. The manifest differs from D9R+ only in display name. All 130 prior output files matched their recorded hashes before and after qualification.

The existing Harness executed unchanged Content and Worker bytes read from disk. Direct Live, natural cross-Realm settlement, A→B, and A→TOP→B animated text with the Native iframe absent. After resize and an ad wait, two delayed native rejections were required before B could start. Unobservable settlement and a throwing Promise species subscription retained the first fixed `SETTLEMENT_UNOBSERVABLE` fault and blocked successor DATA. Existing Recovery, exhaustion, queue-head, wrong-target, pending Full-L1, durable-slot and READ UNKNOWN scenarios also passed. The package excludes fixture-only recovery authority.

The controlled cross-Realm defect produced `NATIVE_OR_CLEANUP_UNKNOWN`. Prior Host Step2 produced `RENDERER_UNKNOWN` and its exact first fault remains unknown. Promise receiver branding in the fixture does not establish Browser-native provenance. This artifact has no Host Moving result. Independent review and fresh `BROWSER_READY` are the next gates.
