# D9R Renderer identity correction

Baseline `8c22aff2429690ee93f01396064c51f9e94a759c`. Host direct Live and the first Source Recovery were observed to move. The later SPA stopped before B DATA after Renderer `IDENTITY_INVALID` and before-final-cleanup retirement refusal. The exact Host I1–I7 site and its upstream first fault remain unknown.

## Reproduced functional defect

The fixture changes measured width between a normal candidate probe and the first render. The actual Renderer returns drop before creating a native token. The scheduler retains the Item and later selects it under a fresh queue token. Baseline `src/runtime-source-registry.js:139–155` retained the prior attempt even after finalized no-render and rejection proofs. The next valid attempt produced `ATTEMPT_IDENTITY`. Registry suppression then prevented subsequent attempt bindings, and actual later rendering reported `IDENTITY_INVALID`. The fixture also observed the Registry's derived renderer-source fault and the Collector's item/evaluation source faults.

The isolated Registry releases exactly the rejected diagnostic attempt after both its exact finalized, Collector-consumed `LAUNCH_REJECTED` and no-native `RENDER_RESULT` (drop or defer). This follows the existing authoritative reconciliation in `src/occurrence-provenance.js:187–196`. The Item stays owned by the original Runtime and retains its queue status. A missing proof, committed/confirmed attempt, or existing Registry fault does not take the release path. A wrong-attempt or duplicate rejection remains a fault.

## Source and diagnostic trace

- `src/youtube-chat.js:1006–1049,1108–1198` supplies exact Content dispositions. During the synchronous receiver call, its proof is pending. It becomes final when delivery returns. `src/production-content.js:92–180,344–354` binds from that finalized Content proof and checks the exact Item payload before Renderer registration. The observed fixture timer ran after Content finalization. No pending proof is newly accepted.
- `src/scheduler-state-machine.js:157–205`, `src/scheduler-runtime.js:386–459` and `src/pending-selection.js:171–192` bind each selection to its newly issued exact token. A normal veto leaves the Item pending. No incorrect Item correlation was observed in the synchronous request/prepare path, so production of the request and lease is preserved.
- `src/runtime-source-registry.js:16–21,155–182` suppresses notifications after a sticky fault. `src/ten-stage-collector.js:144–203,235–290` remains the sole Collector consumption path and retains existing authoritative reconciliation and private lifetime rules. Its counters, limits and retirement predicates remain unchanged.
- The isolated reporter records first fixed faults at Content, Scheduler, Registry and Collector, distinguishes missing/pending/unknown Content proofs, exact request or binding loss, suppressed notification, and lease failure, and identifies Renderer registration or lease sites I1–I7. Raw exceptions and identities are excluded. Existing fault state, recognition and authority are preserved.

## Reproduction

Run from this directory with Node.

```text
node d9r-identity-test.cjs --red
node d9r-identity-test.cjs
node d9r-qualify.mjs --recovery --renderer --identity
```

Use `--checkpoint-only` for in-memory qualification when the local D9-through-Renderer artifacts are absent. Workspace qualification verified the 143 prior output files.

| Check | Result |
| --- | --- |
| RED | One normal functional failure, with Registry `ATTEMPT_IDENTITY` and later Renderer `IDENTITY_INVALID`. One independent diagnostic failure, the missing I1 label. |
| GREEN | 4/4. Real geometry veto, same-Item reevaluation, multiple messages and READs, overlapping animations, direct and Recovery SPA, rejection diagnostics and genuine sticky upstream faults. |
| Normal-path faults | Renderer, Registry and Collector all zero on A after repeated attempts and on B after admission. |
| Affected regressions | Renderer lifecycle, Scheduler item events and provenance retirement 87/87. |
| Compiled direct SPA and Recovery TOP | DATA/READ/animations 2/3/5 and 3/3/5 respectively. Existing cross-Realm SPA, queue and Recovery smoke also passed. |
| Content/Worker modules | 42/8. Worker byte-identical SHA-256 `e2cb69c0b700ffba204c4da2ed56136270f0e0c37e1d1fd082345622f75d3156`. |
| Content SHA-256 | `70cb5d1af3f7dad1d31b98bc2f079c59b816507c95205a84233c51760c351d4b`. |

No Product, LOCK, Worker, Recovery, shared DATA budget, queue, or cross-Realm Promise correction was changed. Compile and smoke ran in memory. Host provenance, actual player replacement, and whether the exact Host sequence followed the reproduced Registry path remain unqualified.
