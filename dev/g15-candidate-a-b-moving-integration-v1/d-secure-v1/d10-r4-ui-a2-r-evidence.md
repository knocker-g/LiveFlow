# D10-R4 UI-A2-R isolated verification

Fixed H1 input `d126db619b64894b7639c5642bd198776d4af5ce`. This profile alone changes the management UI and chooses KNO-15's allowed initial-OFF prewarm. R3, H1, Original fallback, existing DATA/READ authorization and replay receipt algorithms, Worker, endpoints and permissions retain their prior contracts. The document controller owns one Bar, one tab-local Display state and one storage listener. Existing Content shells have revocable UI bindings. Display changes use the existing reducer and Presentation cleanup. The private accounting handoff remains necessary while OFF to record the existing suppressed disposition. It does not enqueue an animation or publish publicly.

Direct child-list attribution uses the existing D observer. The writer drains pre-existing records, then compares the single synchronous record to the exact parent and added/removed node of the successful write. Mixed, pre-existing, unknown and external records retain the normal wake. Idempotent updates and the persistent label text node avoid observed writes for rendering-only changes. Site-owned secondary notifications remain ordinary external notifications.

## Focused qualification

- Node v24.12.0. The candidate fixture uses the existing D8 adapter, D5 fixed MAIN fixture, D10-A1 shell, R3 cross-target fixture and Replay D10-B0 ad/seek controls. Its DOM VM fixture supplies observer records from the controller's actual insert/remove calls. No record identity oracle is used for candidate matching.
- Authored-only records matched the no-UI control at MAIN/READ/admission/CLAIM/BEGIN 1/0/0/0/0 with two actual owned DOM writes. External, mixed, unknown and secondary notifications reached the existing bounded recovery at 2/1/1/1/1. Five repeated secondary notifications stayed at MAIN 2. UI content used no exposed MAIN publication.
- Pending Port and unready Media paths kept the idle Bar with MAIN/READ 0/0. Explicit Source failure kept the idle Bar with MAIN/READ 1/0. Media ZERO preserved placement. Ambiguous placement detached the Bar and ignored its detached button. Exact recovery reused the same node. Pagehide removed the Bar and listener subscription.
- Cold Replay ON and OFF each reached MAIN/READ/admission/CLAIM/BEGIN 1/1/1/1/1. Cold Live OFF matched those acquisition counts. Replay ON started one animation. Both OFF paths started none, even after the suppressed batch, and switching ON did not replay or acquire. Each explicit preference change performed one default write. Early clicks were ignored until settings loaded; browser storage changes refreshed the Settings snapshot without replacing local Display.
- A→B→TOP→A while OFF retained one Bar instance, one click listener, one storage subscription and actual sequential generation admission. The old UI callback could neither change the new indicator/Display nor detach the Bar. Totals MAIN/READ/admission/animation 3/3/3/0. Direct Replay Moving and the Live/Replay predecessor SPA Moving paths passed. Each SPA used DATA/MAIN/READ/animation 3/3/2/2. Replay AD/Seek results matched H1; the actual UNKNOWN case matched H1 with no successor progress.
- D9R targeted accounting controls passed 8 cases, comprising shared queue liveness (5), cross-tab/one-use/cadence, Worker restart/active retention, and wrong-target admission (3). This reuses existing durable budget controls. It does not simulate real multi-tab browser timing.

## Build

Only `dist/content.js` and the manifest display name differ from H1. Content has 42 modules; only `dev-d-client`, `production-entry`, `production-content` and `youtube-chat` changed. Worker has 8 modules and is byte-identical to H1. Existing pinned graph and endpoint equality, name-only change, exclusive writer, disk readback and read-only verification passed. Existing 22 artifacts / 286 files and original HEAD/index/tracked/untracked SHA256 matched the earlier snapshot.

Run from isolated review checkout with `LIVEFLOW_PRIOR_ARTIFACT_ROOT` set to the original workspace. Use `--emit-d10-r4-ui-a2-r` once for generation, `--verify-existing-d10-r4-ui-a2-r` for subsequent read-only checks, or `--d10-r4-ui-a2-r` for in-memory qualification.

```powershell
node "dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs" --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab --d10-r3-b2 --d10-r4-ui-a2-r
```

Artifact `build/d-secure-v1-d10-r4-ui-a2-r-20261206/`, 13 files. Aggregate `d5fea4ed83b1f681ba486edf29202d2ab29f00f02f25c14ecc6375b528610bc5` hashes the compact JSON mapping of sorted relative paths to SHA256 digests.

| Relative path | SHA256 |
| --- | --- |
| `_locales/en/messages.json` | `adfe0aee70b18b9686dbc1fa2326c86616816204c7e7d172c54530f7b16ea5d3` |
| `_locales/ja/messages.json` | `ff149027911375b618b75cf3c9756932455b5f8b7848ee828e4826ae743bab85` |
| `dist/content.js` | `6577adeca12a47e6a74353e11a218d00c12523687cb71fa152ca55fc8429152f` |
| `dist/worker.js` | `fd51a8684b3d3bfb8e2e013ec233975afb1890dc2e76cd070c7c01386c0faa1c` |
| `icons/icon128.png` | `db5396a52537cea39e9bf30a104b9f32823c0a8b27a43c909cb5713d81782269` |
| `icons/icon16.png` | `f485b9ff27d48b5586c01e554c0ef87857c26199779b66113b2eb334e87e2da7` |
| `icons/icon32.png` | `3e290a9a5545065533cdfb307f38a023f2a4de3388387fa2ba97ed1c69029b66` |
| `icons/icon48.png` | `903c7b461029cb8e1147fc1c5d94a5f251c78c884c5b5e139928ace91160ceb3` |
| `manifest.json` | `b6719884a8554178229fddfc9de1a85fde94453fc0148696151ca581c4578e94` |
| `popup/popup.css` | `ca7ae82d504250be4be03f8cadea5b62414bef1f91a51564fd09cea513384955` |
| `popup/popup.html` | `11661130529ae7db52a868f98ffdb6bbf9166087f3ffc9631b99c5c554e53786` |
| `popup/popup.js` | `bc621a102baffd06ce6e710bca223b8eebd20d30cb1c9afdb1e734f0414f51e9` |
| `src/settings-core.js` | `f91ecf53575ece372053b249a9400968d43c58203774819b34f789d7a9117a48` |

Host timing, physical placement changes, site-side mutation frequency, and broader replay/source continuity remain unqualified. The packet does not change the parked Replay GAP or ordinary Watch→Archive Source failure.
