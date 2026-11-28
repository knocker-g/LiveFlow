# LiveFlow isolated D6 mode-evidence checkpoint

D6 samples candidate paths only when the existing MAIN extractor rejects missing isReplay. The Worker reports fixed LF_D1 MODE_EVIDENCE codes and retains the same refusal.

Candidate paths are hypotheses. ROOT names refer to properties of the selected Watch element. WATCH_DATA names refer to the data object already captured by D5. ABSENT means no own descriptor along the fixed path. ACCESSOR and TRAP stop that path. Existing Player metadata is page-observed.

WATCH_REFERENCE_SAME checks Document, root identity and connection within the extraction attempt. WATCH_DATA_REFERENCE_SAME compares the captured object to an own root.data value descriptor. Neither observation establishes freshness across SPA or a return to the same target.

## Reproduce offline

Use Node.js v24.12.0 and a disposable copy. Keep the tracked D6 build receipt outside the copy before running the build, to allow exclusive file creation.

1. Run node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d6-test.cjs. The same command with --red selects the underlying D5 fallback and should fail diagnostic checks.
2. Run node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d6-build.mjs from the copy root.
3. Compare the generated receipt and run node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d6-smoke.cjs.

D6 artifact SHA256: ca356fd0a89bd070c9ed0614b0c309699afef5a971503c505150e56a04eb2dc9

The 13 D5 artifact files are included byte-for-byte solely because D6 checks those exact inputs. D6 generated output is excluded.

## Host handoff

Browser execution remains separate. In the test profile, identify the exact D6 artifact before a normal Live Watch observation. In a separately authorized observer-affected session, capture only Worker LF_D1 MODE_EVIDENCE and IS_MODE_MISSING codes from the naturally occurring attempt. Note the navigation leg separately. If a second leg is warranted, compare an ordinary SPA move and return without forced reload or triggering new probes. Repeated target identifiers and matching references do not establish cross-attempt freshness. If a leg uses explicit isReplay there is no mode-evidence sample on that leg.

Keep the current rejection and READ accounting. The diagnostic cannot qualify a mode, enable a new operation, or qualify Moving.
