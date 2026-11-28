# D9 runtime-only artifact

The fixed runtime comes from review commit `f0968bdf5c7ed80e5d8114c1e4bf89156a6bc9c9`. Packaging reuses the reviewed in-memory qualifier, including its 177 hashed inputs and the exact output bytes. The runtime reader and qualifier on disk are unchanged.

## Reproduction

Use Node.js v24.12.0 in a disposable checkout with the recorded P2–D8 artifacts at their original paths. Run from the checkout root.

```text
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9-runtime-build.mjs
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9-runtime-smoke.cjs
```

The writer exclusively creates `build/d-secure-v1-live-d9-final-20261128/` and refuses an existing destination before compiling. The smoke loads both emitted bundles without changes into the existing deterministic DOM, Port and IndexedDB fixtures. Its pre-mount disconnect is injected through an existing diagnostic event from the Content bundle. It does not run a browser and does not execute the separate recovery fixture.

The aggregate SHA256 is `ae08667ada98a06bbc0fcb00dba929befc89ae503bdcd2edc5f5b8e936a80e00`. See `d9-runtime-evidence.json` for the emitted file hashes, expected module graph and per-case counts. The generated D9 directory remains local and is excluded from the review branch.

## Host handoff

Independent review and a fresh BROWSER_READY are required before Host execution. The first evidence should be actual moving text with DevTools closed on a direct Live Watch and after one ordinary Live A-to-B SPA transition without a forced reload. Record Bar separately. Use the existing LF_D1 diagnostics only during a separately authorized observer-affected session if needed.

Additional DATA recovery and its candidate budget are disabled. D9 Host Moving, ordinary browser reconnect, ABA freshness, and Product qualification remain open.
