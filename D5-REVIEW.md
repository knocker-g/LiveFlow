# LiveFlow isolated D5 review checkpoint

Review/WIP snapshot of isolated diagnostics. No Host or Product qualification.

- D5 artifact SHA256: 61a10aa11a7000eb40fbf2512e036c4e1742c68d6956887b942379e02df55581
- Exact build input, output and module graph manifest: dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d5-build-evidence.json
- Focused RED/GREEN, related regression and compiled smoke receipt: dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d5-resolution-evidence.json
- 119 exact build inputs, including 52 byte-verified prerequisite outputs from P2 through D4.
- Fixtures use synthetic values. Raw host traces, browser data, unrelated workspace files and the D5 output are excluded.

## Reproduction

Use Node.js v24.12.0 in a disposable copy. Save the tracked D5 build receipt outside that copy first. The builder uses exclusive creation for its receipt and output.

1. Run node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d5-build.mjs from the copy root.
2. Compare the generated inputs, graphs, files and artifactSha256 with the saved receipt.
3. For test reproduction run node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d5-test.cjs --red, node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d5-test.cjs and node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d5-smoke.cjs. The RED run is expected to fail.

Generated artifacts are for offline review. Host acceptance and mode-source recovery are separate.
