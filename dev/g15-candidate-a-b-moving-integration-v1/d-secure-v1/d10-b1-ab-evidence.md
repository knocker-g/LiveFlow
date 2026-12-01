# D10-B1-AB Replay audit correction

Baseline `66014a285611987baf6556cab979a7ac38a21814` on the existing review branch. The opt-in applies to the isolated D10-A1-R Content composition. The changes add no Worker, IDB, request budget, endpoint, authority, timer, or Full-L1 predicate.

## What changed

- Initial alignment marks an audit disposition only after the private accounting transport confirms COMMITTED local SETTLE for the exact registered Bootstrap operation and Port. The Owner records the existing ALIGN_ONCE decision before old Sequential construction or publication. The parser trace must be COMPLETE with its exact normalized count and no unknown tail. The Collector counts those outputs separately as excluded and leaves accepted-response, occurrence, outer-action and projection accounting unchanged.
- Seek, Ad and Hidden use the existing private pre-BEGIN binding. An actual control-plane transition with pending CLEAR marks the exact invalidated flight. The existing reservation loop fences the cancelled row, waits for any outstanding CLAIM, and requires definitive NO_DEBIT or confirmed NO_EMISSION before finalizing. Unknown results and duplicate late messages cannot provide a valid proof. Existing terminal pre-BEGIN and post-BEGIN semantics remain in force.
- Both paths reuse the existing one-use Owner receipt, provenance consumption, Collector acknowledgement, and the AUDIT_FINALIZER producer. A failed or missing required alignment proof faults READ exit. Scope-less retirement must not bypass missing proof evidence.

## Results

The B0 matrix with the new assertions failed at alignmentOutside on the original bytes because AUDIT_RECEIPT_UNKNOWN was present. On the corrected bytes the matrix ran all 20 B0 representatives plus Hidden overlap, delayed NO_DEBIT, delayed reservation with confirmed NO_EMISSION, and ambiguous NO_EMISSION. All 24 scenario assertions passed. The standalone unchanged B0 profile passed its 20 assertions. Ten targeted D10-A1-R terminal, race, invalid-proof, and post-BEGIN assertions also passed.

| Path | Dispatch and audit | Later retirement and successor |
| --- | --- | --- |
| Alignment outside or unknown | Bootstrap → one REANCHOR → Sequential. Old publish zero. Before retirement, three audits for two accepted responses and one exclusion. | Both cases reached Full-L1 before successor DATA. The successor issued a READ and started text animation. |
| Seek, Ad, Hidden during NO_DEBIT | The invalidated flight never reached BEGIN. Exactly one existing recovery REANCHOR, then Sequential. Before retirement, four audits for three accepted responses and one pre-BEGIN cancellation. | All three reached Full-L1 before successor DATA, then READ and text animation. |
| Delayed CLAIM: NO_DEBIT or COMMITTED | While unresolved: one old total BEGIN and one old total dispatch, with no cancellation audit prematurely finalized. Definitive result, stale/duplicate reply and wake tested. COMMITTED required NO_EMISSION and a durable NO_EMISSION_PROVEN row. | Both reached Full-L1 before successor DATA and started successor text animation. |
| Unknown NO_EMISSION | No certification, no new BEGIN or dispatch. | No successor DATA. |
| Foreign Ticket, count mismatch, incomplete trace, duplicate or missing proof | Five probe failures against the composed Content. Old publish zero. | Each denied retirement or withheld acknowledgement, with no successor DATA or READ. |

Security outcomes and continuity were evaluated separately. Evidence of known no-emission or complete intentionally excluded parsing can resolve the accounting gap without suppressing a diagnostic or accepting an unknown effect. Two Pause continuity failures remain outside the correction. Post-BEGIN UNKNOWN and missing REANCHOR authority still deny. This exercise does not identify a safe successor policy for genuinely unresolved emissions.

The existing isolated Chromium setup ran one representative initial-alignment scenario with a local synthetic response and its existing in-memory Content probes. Real WAAPI time and transform progressed, old animation starts were zero, the first reads were Bootstrap → REANCHOR → Sequential, DATA extraction count was one, and FIRST_FAULT was zero. Other Moving observations were composed fixture animation starts. YouTube Host was not run.

## Reproduction and preservation

```powershell
$env:LIVEFLOW_PRIOR_ARTIFACT_ROOT = '<original LiveFlow workspace>'
$env:LIVEFLOW_ISOLATED_CHROMIUM = '<optional isolated Chromium executable>'
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab
```

- Content 42 modules, SHA256 `31a65408578adf95c1bb76b1a512a860001b2dc51014bdff2e0dfb86bdfc9415`. Changed modules: acquisition-owner, dev-d-accounting, occurrence-provenance, ten-stage-collector.
- Worker 8 modules, byte-identical to D10-A1-R, SHA256 `32aab87acba447597b51a7f26c21a5089d4b6e6890a27c935c84c921cafad399`.
- D10-A1-R Content and Worker pins matched. Live B1-R compiled bytes matched its existing artifact. All 16 artifacts and 208 output hashes matched before and after. No new artifact.
