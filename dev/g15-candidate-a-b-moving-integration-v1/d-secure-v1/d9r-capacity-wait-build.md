# Capacity Wait emitted artifact qualification

Runtime baseline `5e80b050b7ee718eca7025fff9c2a2d1509d5d61`. The package is local at `build/d-secure-v1-live-d9r-capacity-wait-20261130/`. Its aggregate SHA256 is `a626ee797884b04d4ea032fb089632c61f6f1374c414701e4efd655d6ffe0625`. The JSON evidence lists all 13 output hashes and the exact reproduction commands.

## Reproduce

Use Node 24.12.0 with a clean checkout. The qualifier emits into an absent destination. If the workspace and checkout are separate, set `LIVEFLOW_PRIOR_ARTIFACT_ROOT` to the workspace containing the thirteen prior bundles. Node reads back the emitted Content and Worker, then runs the existing 22 scenarios. Their results exactly match the recorded Source Lifecycle outcomes. The two `PREEXISTING_IDENTICAL` classifications and the prior integrated RED evidence were reused.

Run the four Chromium case modes in the JSON against the same output path. The fixture uses a new temporary profile, local HTML and loopback DevTools, with restrictive CSP and synthetic Browser route, Port and READ inputs. It reads the new Content and Worker from disk and checks both hashes. The Content harness aligns the Watch location check with the synthetic Document URL and observes Renderer state/return, the private Result handoff, and Registry item events. Negative cases inject faults at the existing lane reservation, commit receiver, or WAAPI boundary. No runtime module or capacity behavior is substituted. The evidence separates the artifact hashes from the instrumented Content hash. Worker code is evaluated as emitted.

## Results

Node 22/22. Chromium used 40 real, Renderer-owned WAAPI animations at saturation. The waiting Item and Attempt were matched exactly, no observation record or effect was created, no launch was confirmed, and credit stayed 40. The Collector consumed the existing defer/FINAL_DELIVERED receipt. The same Item launched once under a distinct Attempt after capacity released. Two existing animations fulfilled their native finished promises before navigation. The former renderer and Pending queue were empty after retirement. No new effects from the old renderer were observed. B extraction occurred after Full-L1 and produced one DATA, two synthetic READ requests and two actual animations. Rendered transform changed over time.

The normal case observed 83 diagnostic events and zero FIRST_FAULT. The separate control sent 240 ordinary events and then a synthetic FIRST_FAULT. It stayed outside the retained 240 rows, was counted and detected, and failed the same fault-free gate used on the positive case. All three Chromium fault controls recorded a FIRST_FAULT and ended with zero B DATA, READ and animation.

Permissions and fixed endpoints are preserved. The manifest differs from Source Lifecycle only in name. The emitted Content differs from that artifact by the previously reviewed capacity return alone. No observation hooks entered either output. Worker matches the previous real output byte for byte. No YouTube traffic or user-browser operation occurred. Archived bundles and original working tree were preserved. Host SPA and its causal attribution remain unverified.
