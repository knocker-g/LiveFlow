# F1-I isolated qualification

PASS_OFFLINE. Fixed GEN2-R-I `ebe48596fda9b405fc5f2e441fb0186133898644` and H2-CORR `52c411cd4c97018cf2534abcf315e4a52de513bc` were checked. Approval `471c8eaf-f7d9-4d51-925c-52030251a02d` and independent review `fe71bfd2-7620-4ede-9b75-8888fea7afeb` were confirmed in Linear.

| Path | DATA | MAIN | READ | Animation | C child | A debit |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Disk GEN2-R-I RED | 4 | 4 | 1 | 1 | 0 | 0 |
| Exact B terminal GREEN | 5 | 5 | 2 | 2 | 1 | 1 |
| Ready C | 4 | 4 | 2 | 2 | 0 | 0 |

The F1-only Worker witness binds the acknowledged B root and committed R3 child with typed clean DENIED settlement. The pending C offer retains both B cancellation IDs until the Worker accepts the exact unrevoked offer once and sends the private ACK. Content waits with an unclaimed candidate and rechecks the ACK's exact binding, deadline, current Navigation/connection and READY before publishing an Owner. It retains synchronous confirmation after acceptance and sends no second admission request. Existing revocation handles connected invalidation and unobserved acceptance. The absolute deadline is the existing DATA receipt timestamp plus 300,000 ms. No retry, extension or debit refund is introduced.

The composed candidate passed 38 focused cases. The exact A Full-L1 and local transport markers preceded the C offer. The positive path had no B Admission/READ or public publication. The ACK at deadline or later did not latch. A matching ACK latched just before deadline could not enable Admission once the local continuation ran late. Navigation revoked early. Temporary Media WAIT revoked C with zero C final Admission, eligibility, READ or animation, then the independent D admitted and moved. Original B/A cancellations, ACK and settlement loss, C reserve/MAIN/offer boundaries, local startup failure, Port change, TOP/ABA, replayed or malformed ACK, and spent debit were exercised. The peer obtained shared DATA and READ accounting while the ACK was held. GEN2 37 cases and ledger checks, UI-A2-R, AUTH1-A and the Live/R3 comparison passed.

A dedicated reader composes Worker `src/dev-b-authority.js` and Content `src/dev-b-authority.js`, `src/dev-d-client.js`, `src/dev-d-reconcile.js` and `src/production-content.js`. Graphs and endpoints match GEN2-R-I. The fixed READ POST/credentials omit check passed. Manifest permissions and durable store are unchanged. Test markers are verified absent from the emitted bytes. The fixture instruments a copy of the composed bundles. F1-D 32, D1 16 and F1-A 24 design results are reused.

The 13-file local Artifact `build/d-secure-v1-d10-r4-r-gen2-f1-i-20261208/` passed independent verify-existing readback. The prior 29 Artifacts / 377 files, Checkpoint and original worktree were preserved. Runtime did not use H2-CORR probes. The sanitized local review package is `.tmp/d10-r4-r-gen2-f1-i/`.

| File | SHA256 |
| --- | --- |
| `_locales/en/messages.json` | `adfe0aee70b18b9686dbc1fa2326c86616816204c7e7d172c54530f7b16ea5d3` |
| `_locales/ja/messages.json` | `ff149027911375b618b75cf3c9756932455b5f8b7848ee828e4826ae743bab85` |
| `dist/content.js` | `4de5a56eadb277a3a24e727b7be4e99b8b5017c84f9c35712d9739b435793c30` |
| `dist/worker.js` | `13b9eacfe7a123c8aaf9054337f3619a4bf5ddda1bf28edca59cb04b62eb5973` |
| `icons/icon128.png` | `db5396a52537cea39e9bf30a104b9f32823c0a8b27a43c909cb5713d81782269` |
| `icons/icon16.png` | `f485b9ff27d48b5586c01e554c0ef87857c26199779b66113b2eb334e87e2da7` |
| `icons/icon32.png` | `3e290a9a5545065533cdfb307f38a023f2a4de3388387fa2ba97ed1c69029b66` |
| `icons/icon48.png` | `903c7b461029cb8e1147fc1c5d94a5f251c78c884c5b5e139928ace91160ceb3` |
| `manifest.json` | `bdb2587351bf1f25ef2e818c6ce56083b6a03228cde8cfc2489f443c9baa6715` |
| `popup/popup.css` | `ca7ae82d504250be4be03f8cadea5b62414bef1f91a51564fd09cea513384955` |
| `popup/popup.html` | `11661130529ae7db52a868f98ffdb6bbf9166087f3ffc9631b99c5c554e53786` |
| `popup/popup.js` | `bc621a102baffd06ce6e710bca223b8eebd20d30cb1c9afdb1e734f0414f51e9` |
| `src/settings-core.js` | `f91ecf53575ece372053b249a9400968d43c58203774819b34f789d7a9117a48` |

Aggregate SHA256 `45509a0e60814260986a6d89c99960ca30b1e4735b30b097ef0dfd87a1e4c1fa`.

From the isolated checkout, use the existing qualification command with this opt-in:

```powershell
$env:LIVEFLOW_PRIOR_ARTIFACT_ROOT='<workspace>'
node 'dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs' --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2 --d10-r4-r-gen2-f1-i
```

Use `--emit-d10-r4-r-gen2-f1-i` for a fresh exclusive emission or `--verify-existing-d10-r4-r-gen2-f1-i` for read-only verification. Host behavior and F2 remain unqualified. Temporary Media WAIT is intentionally fail-closed.
