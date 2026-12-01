# Private Archive Replay association

Status PARTIAL. Stable, settled Archive passed isolated runtime and browser qualification. A pre-BEGIN retirement case remains blocked by the existing Full-L1 proof contract.

Source baseline `0cfedcd7ddae3edd44ddbba5772b64a6ef2ba9b1`. `--d10-a1` is an explicit opt-in layered over the B1-R Content and Worker readers. The profile rejects all artifact emission flags. No Product, LOCK, store, manifest, extractor, scheduler or renderer source changes.

## Association and control-plane gates

| Fence | Existing source boundary and D10-A1 integration |
| --- | --- |
| F0 | `dev-b-authority.observe`, `dev-d-reconcile.step` and `admit` bind the owned Watch/Player/Video, exact route/Port, current navigation object and matching single-use DATA receipt. A successor still requires the previous Full-L1 receipt and locally settled transport. |
| F1 | `openBootstrap` reserves one operation. `consumePermit` checks the bound route, current media and BOOTSTRAP capability. |
| F2 | `takeModeCorroboration` and `receive` recheck the owner window and validate the immutable operation, target and mode. The private adapter delivers the already acquired DATA. |
| F3 | `createReplayCore` builds the existing policy context from exact Owner and epoch. `associationCurrent` requires the private validator for a D Replay Owner. The validator binds privately issued facts to that same Owner. |
| F4 | Existing `authorizeAuthorityRequest` and `claimAuthorityRequestGrant` revalidate the policy context and path and retain one-use semantics. |
| F5 | `executeReplay.currentFlight`, `dev-d-client` Replay media validity and mode-bound `dev-d-accounting.transport` gate dispatch. Worker CLAIM / BEGIN match the exact admitted Mode. The existing 15-second timeout now starts at the Replay fetch boundary in this profile, after shared accounting wait. |
| F6 | `currentFlight` observes Replay lifecycle before validation and commitment. The bounded reader and currentness checks prevent stale decoded data from publishing or settling as successful. Obsolete local body cleanup needs no new authorization. |
| F7 | `flush` and `publishBatch` use the existing Replay temporal selection, origin proofs, scope and lease. |
| F8 | `isProductPresentationCurrent`, owner port `isCurrent` and `projectionCurrent` validate current private facts and the existing projection capability before presentation. |
| F9 | `terminal`, `replay.stop`, parser finalization and existing Full-L1 retire the old Owner. Worker permits accounting cleanup for a previously admitted old generation and denies new CLAIM/BEGIN. |

The fixed extractor is unchanged. Its explicit `isReplay === true` is the only Replay classification path in the absence of native corroboration. The Worker adds a private READY marker only after committed matching initial Replay DATA. B1-R lag recovery stays Live-only and a Replay result cannot qualify from a DATA recovery operation. Mode and owner authorization are neither reconstructed from isolated page observations nor rehydrated from an IDB READY row.

The seven capability inputs are separate. Bootstrap uses the matching private seed and existing request builder. Sequential uses the existing continuation extractor and progress verifier. Reanchor requires evidence of an extracted seek token and valid timing, with the existing policy retaining authority/token checks. Target and content ownership derive from exact private association and current owned top refs. Timing requires captured native values, finite positive duration and rate, and the existing seek-offset validator. Replay messages require the existing Replay schema validator and parser. A required unavailable capability fails the existing path gate before further effect.

## Qualification

- Baseline RED 1/1, zero Replay dispatch. Focused GREEN 27/27 including mounted CLOSED (child getter unavailable), unmounted, missing or invalid mode, incorrect target/route/receipt/mode, unknown timing, missing validator, UNKNOWN/UNSUPPORTED required capability, wrong endpoint in both directions, invalidated stored grant, stale async response, observed ABA, duplicate receipt and ticket, and Port replacement/fresh Worker with durable READY.
- Composed smoke 22/22 and Archive bootstrap/Temporal/Sequential check 1/1. Composed Archive recorded DATA 1, READ 2 and a due text animation.
- Isolated Chromium used actual composed bytes, existing observer instrumentation and synthetic responses. A moved with real WAAPI and finished naturally. Full-L1 closed before B DATA. B DATA / READ / animation = 1 / 1 / 1 with FIRST_FAULT 0. In the same D10 profile the Live B1-R comparator moved after one recovery with DATA / MAIN / READ / animation = 2 / 2 / 1 / 1. No Host, new artifact, or external network.
- Content delta vs shipped B1-R: `src/acquisition-owner.js`, `src/dev-b-authority.js`, `src/dev-d-accounting.js`, `src/dev-d-client.js`, `src/dev-d-reconcile.js`, `src/native-facts.js`. Worker delta: `src/dev-b-authority.js`. Graph 42 / 8 unchanged.
- In-memory Content SHA256 `74796487776b3b089836e3e219ecfa5866c09ce768b8651ab3da65f59051b576`. Worker SHA256 `32aab87acba447597b51a7f26c21a5089d4b6e6890a27c935c84c921cafad399`.
- Old B1-R code compared byte-for-byte with the emitted baseline. Aggregate `f61890bc259194715c8ef31854b42c117b2987b7139024778225a47e19d7e3b3`. All 16 prior artifacts / 208 files match pinned per-file and aggregate hashes. Original worktree status, HEAD, index, dirty tracked data and untracked inventory match the previous checkpoint.

## Remaining retirement hold

With no future runway, the Replay Owner can claim its next control-plane grant while shared accounting still returns NO_DEBIT. If navigation retires the Owner while that call is waiting, the parser was never observed. The existing `finishParserAudit` reports UNKNOWN, the Collector faults, and Full-L1 withholds successor DATA. Reproduced in isolated Chromium and retained as a focused regression. There is zero additional READ or successor DATA on this path. The successful settled-owner case has no outstanding READ at navigation. An independent review must determine whether to authorize a narrowly proven no-BEGIN retirement disposition. The present implementation leaves UNKNOWN denial and Full-L1 intact.

## Reproduction

From the review repository root, use Node 24.12.0. Set `LIVEFLOW_PRIOR_ARTIFACT_ROOT` to the existing artifact inventory, and `LIVEFLOW_ISOLATED_CHROMIUM` to the local Chromium executable for WAAPI qualification.

```powershell
$phase = 'dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1'
node --test "$phase/d10-a1-test.cjs"
node "$phase/d9r-qualify.mjs" --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1
```
