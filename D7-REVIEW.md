# LiveFlow isolated D7 Live mode correction

D7 qualifies missing renderer mode only from the matching Watch Player DATA path and two positive live Booleans, with contradictory states denied. Explicit renderer mode retains its prior path.
The correction is isolated to the Worker bundle fixed MAIN extractor. Content bytes are identical to D5/D6. Player DATA is page-observed. The existing private Content admission, transport and accounting are unchanged.

## Reproduce offline

Use Node.js v24.12.0 and a disposable copy. Preserve the tracked D7 build receipt outside that copy before executing the builder, which creates its output and receipt exclusively.

1. Run node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d7-test.cjs --red to reproduce the D6 failure, then node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d7-test.cjs for D7.
2. Run node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d7-build.mjs and compare the generated evidence inputs, graph and outputs with the saved receipt.
3. Run node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d7-verify.cjs for compiled smoke. The verifier supplies one shared synthetic seed for the parity comparison.

D7 artifact SHA256: 2be17dc8b83f6782068c7aec583c4dd343bb8e35b7cc32ccedaad938edd596ed

The D6 artifact files are pinned inputs for qualification. D7 output is excluded from the review branch.

## Host handoff

With separate BROWSER_READY, verify the D7 artifact and observe one ordinary Live Watch with DevTools closed. Record first actual moving text independently of Bar. Existing D5 rejection diagnostics remain available for an authorized failure investigation.
READY media does not establish source hydration. No forced reload, retry, DATA refund, or UNKNOWN successor rule was added. Same-root and descriptor checks within one attempt do not establish cross-ABA freshness. Replay/Premiere acquisition, long-run continuity and Product acceptance remain open.
