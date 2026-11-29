# Isolated Renderer Identity build

Runtime baseline `452e804184ab2f80fb639f603d4efcb345779834`. Only the build entry, artifact writer, smoke verification and evidence changed. The four Identity checks passed, and the 87 previously recorded affected regressions were reused.

## Reproduce locally

Use the pinned source and the prior artifacts listed in the [hash manifest](d9r-identity-build-evidence.json). The writer requires a fresh output path and verifies all 143 prior files against their recorded hashes.

```sh
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --emit-d9r-identity
```

The 13-file artifact is written to `build/d-secure-v1-live-d9r-identity-20261129/`. Its aggregate SHA256 is `126d0935ed6155f541bc3d1b4acfff080d5c060ca4c83173f88c5b0f9a29669a`. The Content and Worker have 42 and 8 modules, respectively. The Worker bytes match the prior Renderer artifact. The manifest differs from that artifact only in the display name.

## Emitted bundle results

| Path | DATA | READ | Text animation | Geometry vetoes |
| --- | ---: | ---: | ---: | ---: |
| A → B | 2 | 3 | 5 | 2 |
| Recovery, A → TOP → B | 3 | 3 | 5 | 1 |

The first batch contained one Item, which rendered after the repeated vetoes. The next READ returned a multi-message batch with overlapping animations. The fixture settled those animations before navigating. Retirement completed and B rendered without a Native iframe. No first-fault event was logged on either normal path. The existing component fixture inspected the Registry, Collector and Renderer fault state directly and exercised genuine invalid upstream proofs and the I1 registration guard.

The independent source review covers the exact rejected Attempt, final delivery, Collector consumption, lack of native animation, and exclusion of committed or confirmed Attempts. The emitted harness does not isolate wrong Attempt, duplicate rejection, unfinished or unconsumed receipts, or committed or confirmed release negatives without introducing a fixture proof. Those boundaries remain dynamically UNKNOWN. Existing emitted smokes passed for cross-Realm settlement, delayed cancellation rejection, subscription failure, Source Recovery, durable DATA budget, queue liveness, wrong-target rejection, unfinished Full-L1 and READ UNKNOWN no-replay.

Host Moving and the first upstream fault and I1–I7 site from the previous Host failure remain unverified. The next step is independent artifact review and a fresh BROWSER_READY for the existing Host procedure.
