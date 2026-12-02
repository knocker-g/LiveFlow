# Replay Pause continuity qualification

Baseline `7bc65d96222409b1e6b81da0aa0dc8db67edc43f`. The isolated CD3-P profile requires CD3-AB-R. It changes the composed Content acquisition owner and reuses the existing request body limit. The Worker bundle stays byte-identical.

## Paused Sequential response

The acquisition owner retains the Seek token after the normal validated Sequential response is accepted. It checks committed settlement, the original ticket and owner binding, the current Port, and same-timeline Pause eligibility again before creating the existing REANCHOR authority. A missing, ambiguous, oversized, consumed, duplicate, or Sequential-alias token leaves any existing valid authority in place. Timeline invalidation prevents retention, including when interruption occurs during response body processing.

The authority is available for the existing Seek, Ad Exit, and Foreground paths. The focused fixture asserts zero new authorization, CLAIM, BEGIN, dispatch, temporal promotion, and animation during Pause. The first normal recovery consumes the retained authority once. A paused SPA successor receives its own Bootstrap and cannot use the old token.

## Confirmed no-emission Pause collisions

| Existing path | Evidence | Continuity |
| --- | --- | --- |
| RESERVED collision | Confirmed NO_EMISSION, spent operation, shared slot released, no additional dispatch, READ_ROOT and AUDIT_FINALIZER closed | Old Owner terminal. Resume stays stopped. |
| Confirmed BEGIN without fetch | CLOSED/SPENT, zero old fetches, shared slot released, READ_ROOT and AUDIT_FINALIZER closed. A separate legitimate tab can progress. | Old Owner terminal. Resume stays stopped. |

The current terminal path stops the Replay Control Plane and invalidates the grant and Seek authority. An unused REANCHOR authority by itself supplies no recovery intent. Coverage Hole requires actual coverage evidence and a valid episode. Existing Seek and Ad recovery require a live Owner with unused authority and a genuine transition.

A later design can evaluate nonterminal retention **before** the irreversible terminal transition, limited to an exact no-emission proof and completed local accounting, audit, and transport obligations. Reuse an existing intent only when independently eligible. Recovery solely from Pause without a valid existing intent needs separate contract approval. The spent operation remains spent. Genuine UNKNOWN remains fail-closed.

## Verification

- RED on the CD3-AB-R baseline with one Sequential emission and no successor Moving for the existing Pause→Seek discriminator.
- GREEN on 21 composed focused cases. Negatives include a foreign settlement Owner, unsettled or invalid response, Port replacement, and timeline invalidation during body processing.
- 76 affected fixture cases passed across lifecycle, interruption, pause, and accounting. Earlier-profile byte pins passed.
- Isolated Chromium confirmed real WAAPI Seek recovery. The first two READs were Bootstrap and Sequential. The third was the single REANCHOR using the held token. The fourth was normal Sequential progression. One DATA extraction, zero Pause animation starts, and zero FIRST_FAULT were observed.
- The browser fixture drops the original SETTLE ACK and READ budget wakes during Pause. It restores standard budget wake delivery before initiating the Seek so the new REANCHOR uses normal cadence.
- 16 previous artifacts, 208 output files verified. The qualifier writes no extension artifact.

Reproduce the in-memory qualification from the repository root with Node.js 24.12.0:

```powershell
$env:LIVEFLOW_PRIOR_ARTIFACT_ROOT = '<workspace containing the 16 prior artifacts>'
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p
```

Set `LIVEFLOW_ISOLATED_CHROMIUM` to the Chromium executable to include the local WAAPI case. The harness instruments the hash-verified in-memory Content bundle and uses synthetic responses.

| In-memory bundle | Modules | SHA256 |
| --- | --- | --- |
| Content | 42 | `f0b21980c94fe27b7372b7b3b4439cb43b6aaf516944c777959d348aa17f50fe` |
| Worker | 8 | `a5f524b8e48276a6ea651b7a7061ea7bda9600b52103d3cd88ecd608a0d8d9f6` |
