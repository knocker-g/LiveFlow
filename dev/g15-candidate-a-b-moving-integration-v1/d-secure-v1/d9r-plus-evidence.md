# D9R+ bounded source recovery

Isolated runtime checkpoint based on `ebae9c7c7594e4cc12e20df2fc06c211367e0926`. The runtime is selected by the D9R+ reader. Qualification ran in memory with deterministic DOM, private Port and strict-IDB fixtures. Browser operation, artifact generation, Product changes and LOCK changes were outside this run.

## Admission and accounting

- The first DATA operation binds the Source generation. Content keeps the exact Document, Watch, Player, media, target and navigation identity. A later event only schedules reevaluation. The Worker binds both DATA operations to the browser sender route and checks the reserved target. A same-Document or same-target ABA that leaves no observed navigation or object replacement remains indistinguishable.
- The Worker records eligibility only from the four fixed-extractor failures accepted by D9R. A direct MAIN `SOURCE_NOT_READY` reply is rejected. The Worker commits the original outcome before Content can offer one distinct additional DATA. The same transaction marks the parent as followed and spends the child. Bad target, invalid data and transport UNKNOWN cannot provide a recovery parent. Recovery cannot chain.
- First and additional DATA share one durable local extraction slot in the existing strict IndexedDB transaction store. The approved DEV minimum is 100 ms from confirmed local script completion. A new Worker observes a fresh 100 ms interval for a previously confirmed close. An unconfirmed reservation is retained across restart. Disconnect and timeout provide no release proof. An execution that later actually completes may settle from its original Worker, even if the Content Port closed. The existing READ ledger and response-derived cadence are separate.
- A typed no-debit reply keeps the same operation eligible without spending it. The Worker wakes the oldest queued Port using `D_BUDGET_WAKE` tagged DATA. The Content coalesces duplicate events, cancels stale waits, and accepts a later source event as fallback for a lost wake for the same known-unspent operation. This creates no periodic polling. A lost result for a possibly consumed operation does not become no debit.
- Only schema-valid DATA matching the target and Live mode is offered for the existing private Source admission. An offer requires exact Content acceptance and `D_SOURCE_ADMITTED` before READ CLAIM/BEGIN. Even a privileged test Port cannot turn wrong-target OK DATA into a READ offer. Existing Full-L1, Zero-Scope, renderer and READ UNKNOWN guards remain in place.
- Existing IDB v1 records are preserved. Legacy DATA cannot authorize recovery or a new D9R+ READ. An eligible parent retains its private target until followed. Successful/denied rows, recovery rows and consumed parents retain spent metadata without target. No spent pruning, TTL refund, lifetime cap or safe compaction was added.
- LF_D1 records fixed reason codes only. No raw source, target, operation ID, context or continuation is logged.

## Qualification

Run from this directory with Node.

```text
node d9r-plus-test.cjs --red
node d9r-plus-test.cjs
node d9r-test.cjs --recovery
node d9-final-test.cjs --recovery
node zero-scope-test.cjs
node d9r-qualify.mjs --recovery
```

Add `--checkpoint-only` to the qualifier when the local D9 artifact is absent. This still checks P2–D8 and runs the same in-memory compiled smoke. The workspace qualification verified all 117 P2–D9 files.

| Check | Result |
| --- | --- |
| D9R RED | 11 expected failures, 7 controls passed |
| D9R+ GREEN | 24/24 |
| Targeted regression | D9R 18/18 against the D9R+ reader, D9 admission 4/4, Zero-Scope 4/4, Renderer 7/7 |
| Compiled Direct Live + SPA B recovery | DATA 3 / READ 2 / 2 actual text animations. Direct A used DATA 1 / READ 1. |
| Compiled initial Live recovery | DATA 2 / READ 1 / 1 actual text animation |
| Compiled continued Source wait | DATA 2 / READ 0 / 0 animations |
| Content in-memory SHA-256 | `01658ae6c20a50372d71153321d1e08a85fdb142a79b4deb7a69685418d8348d` |
| Worker in-memory SHA-256 | `201e2f1eab03ba37f259a19a3875bb8a9a02ddefc30ae76ae751e8548a6ff25a` |

Content 42 / Worker 8 modules. The import graph, manifest, endpoint set, B2, E1, E2, credentials, Original path and renderer match the qualified boundaries. No fixture oracle is included. Observed FIFO tests cover competing tabs, an in-progress extraction, cadence and release. Sustained Host fairness, 100 ms suitability and storage growth remain open. A stuck UNKNOWN DATA reservation deliberately prevents new extraction. D9's precise Host Full-L1 stop and Host Moving remain unverified. Review the fixed checkpoint before generating the integrated artifact.
