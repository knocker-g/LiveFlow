# Replay retirement before BEGIN

Status PASS (isolated). Baseline `04fe5e5bc4b9fd01e683323f6b2eb3de8331f6cc`. `--d10-a1-r` opts in on top of D10-A1. Neither the older D10-A1 nor the Live B1-R bundle changed.

## Proof boundary

- The Replay Owner registers its exact private ticket, Owner binding and DATA generation with the accounting operation before CLAIM. Accounting owns its waiting row and awaits each actual CLAIM result. The row remains busy across the await, so a later wake cannot replace or duplicate an outstanding CLAIM.
- Once retired, a definitive NO_DEBIT can close the waiting row with no settlement. A committed reservation requires an existing NO_EMISSION transaction with a definite COMMITTED reply. The row is removed before handing off evidence. The confirmed event still requires the same live private Port, the revoked Owner, the exact registered operation, no accepted origin, and no parser observation. BEGIN and transport can only be reached through the successful reservation path, beyond the pre-BEGIN proof branch.
- The Owner finalizes the private `PRE_BEGIN_NO_EMISSION_PROVEN` receipt in its original READ stack. The audit uses `RETIREMENT_ONLY` coverage, with no parser snapshot, occurrence, or accepted response. The existing AUDIT_FINALIZER stays outstanding until the Collector consumes the recognized receipt through retirement.consume and acknowledges that same proof. A missing notification cannot close it. Reused or foreign evidence fails closed.
- Collector counts the notification toward actual proof coverage. Accepted parser projections, response and occurrence arithmetic, and all independent retirement obligations retain their original logic. A first READ canceled while RESERVED retired under the existing Never-issued contract with zero accepted responses; no zero-response ledger was synthesized.
- A pending or invoked BEGIN, lost or ambiguous acknowledgement, broken NO_EMISSION, stale private Port or a partial response does not qualify. Full-L1, Scope, Renderer, Worker, IDB store/schema, and request budgets are unchanged.

## Verification

- RED reused the D10-A1 NO_DEBIT reproduction. The new successor assertion gives 1 DATA where 2 are required, with AUDIT_RECEIPT_UNKNOWN and SCOPE_PENDING.
- Focused GREEN 17/17. Coverage includes terminal NO_DEBIT, a delayed CLAIM resolving NO_DEBIT or COMMITTED, committed NO_EMISSION on the latter, the zero-response Never-issued case, wrong ticket/owner/operation, duplicate and missing notification, late wake and reply, revoked Port and restarted Worker, unknown/throwing settlement, pending BEGIN, dispatched late response, partial body, and outstanding Native cleanup.
- Composed smoke 22/22 and Archive Sequential 1/1. Local Chromium 3/3 with existing observation instrumentation on actual composed bytes. Stable Archive stayed qualified. In the race scenario, A moved and finished naturally, the next READ reached WAIT_ACCOUNTING, and navigation retired A with zero extra dispatch. B acquired DATA only after Full-L1, then moved with real WAAPI. The test observed exactly two total READs (one for A, one for B), successor DATA / READ / animation = 1 / 1 / 1 and FIRST_FAULT 0. Live B1-R reproduced one bounded recovery with DATA / MAIN / READ / animation = 2 / 2 / 1 / 1.
- Graph 42 / 8. Content delta vs D10-A1: `acquisition-owner.js`, `dev-b-authority.js`, `dev-d-accounting.js`, `dev-d-client.js`, `occurrence-provenance.js`, `ten-stage-collector.js`. Worker byte-identical to D10-A1. Old B1-R Content and Worker match the pinned emitted artifact byte-for-byte.
- Prior 16 artifacts / 208 outputs match pinned individual and aggregate hashes. Original HEAD, index, effective dirty status, dirty file bytes, and untracked inventory/contents match the previous checkpoint. New Artifact, Host, YouTube traffic, Product and LOCK changes are absent.

Content SHA256 `9b2a8b0aea3eda680ff1b024e4367d2200211cebd5f5edbba69218849893a77b`.

Worker SHA256 `32aab87acba447597b51a7f26c21a5089d4b6e6890a27c935c84c921cafad399`.

## Reproduction

Node 24.12.0. Set `LIVEFLOW_PRIOR_ARTIFACT_ROOT` to the retained artifact root. To run the Chromium qualification, set `LIVEFLOW_ISOLATED_CHROMIUM` to the existing local executable. Browser fixtures use synthetic responses and local debugging transport. Use `LIVEFLOW_D10R_RED=1` with the single terminal NO_DEBIT test to disable the correction.

```powershell
$phase = 'dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1'
node --test --test-name-pattern='D10-A1-R' "$phase/d10-a1-test.cjs"
node "$phase/d9r-qualify.mjs" --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r
```
