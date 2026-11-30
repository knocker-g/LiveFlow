# Isolated Source Lifecycle verification build

The reviewed runtime is pinned at `506d3a3f73ef40a376148c4aebdaca2b9c1d7dae`. This checkpoint changes packaging and smoke verification. The artifact is local at `build/d-secure-v1-live-d9r-source-lifecycle-20261130/`. The aggregate SHA256 is `8660be193e58c94b36ad1db3b38e1e7860837d425b92777be6e1f6ced726308a`.

Reproduce with Node v24.12.0 from a clean checkout of this checkpoint. Run the command in the JSON evidence. When building from an isolated checkout, set `LIVEFLOW_PRIOR_ARTIFACT_ROOT` to the workspace that contains the twelve prior artifacts. The destination must be absent. The writer verifies all prior output hashes, both bundle pins, the previous Worker bytes, and the manifest before qualification. The smoke reads both emitted bundles from disk, and verifies the artifact and prior outputs again after the tests.

The smoke used deterministic fixtures and completed 22/22 scenarios with zero first-fault reports on positive paths. The output manifest changes the display name only. Network dispatch in the fixture is restricted to the existing endpoints, with POST and omitted credentials. The Worker is byte-identical to the Identity artifact. The runtime stays on the approved limited R1 hold and R2-A recovery contracts.

Host Moving remains unverified. Review this checkpoint and obtain a fresh BROWSER_READY before loading the artifact.
