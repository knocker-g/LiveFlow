# D10-R2 integrated Host build evidence

Runtime baseline `8d419f553553519bf359ffe3fd5a03303f503710`. The final D10-R2 compose supplied both bundles. Content has 42 modules and Worker has 8, with the same graph and links as the approved composition. The packaging checkpoint changes the build and fixture entry points only.

- Local output `build/d-secure-v1-d10-r2-integrated-20261203/`.
- Aggregate SHA256 `fb9181bff0297647eb6ad715ac5abe278d3cddd0a2ad5db2bf6afd01212dc6dd`, computed over the compact sorted path-to-SHA256 JSON.
- Compared with prior D10 aggregate `737796fc8c4c4700f94ca113c69faa7581654d7823275999c1f47ab9d094dcc4`. The two bundles and manifest name changed. The other ten files matched byte-for-byte.
- Exact readback matched before and after qualification. Manifest permissions, host permissions and the registered ISOLATED world matched D10. The request paths were the existing fixed Live and Replay endpoints with POST and credentials omit. Public MAIN publication was zero. The three remote image guards remained present. No fixture instrumentation was present in emitted files.

| File | SHA256 |
| --- | --- |
| `_locales/en/messages.json` | `adfe0aee70b18b9686dbc1fa2326c86616816204c7e7d172c54530f7b16ea5d3` |
| `_locales/ja/messages.json` | `ff149027911375b618b75cf3c9756932455b5f8b7848ee828e4826ae743bab85` |
| `dist/content.js` | `7940a5f119da83c7c2694e75c7da6b455579d2382d9eaeb9f58b0f91cad8603a` |
| `dist/worker.js` | `59d66bdf172f3b4597272f4865aec20bc490419dec3d83c26a4f5822dcbc137c` |
| `icons/icon128.png` | `db5396a52537cea39e9bf30a104b9f32823c0a8b27a43c909cb5713d81782269` |
| `icons/icon16.png` | `f485b9ff27d48b5586c01e554c0ef87857c26199779b66113b2eb334e87e2da7` |
| `icons/icon32.png` | `3e290a9a5545065533cdfb307f38a023f2a4de3388387fa2ba97ed1c69029b66` |
| `icons/icon48.png` | `903c7b461029cb8e1147fc1c5d94a5f251c78c884c5b5e139928ace91160ceb3` |
| `manifest.json` | `9d2635f301f58f504c77f867150d42e14f398b399d340591cca9bbb6509bfba7` |
| `popup/popup.css` | `ca7ae82d504250be4be03f8cadea5b62414bef1f91a51564fd09cea513384955` |
| `popup/popup.html` | `11661130529ae7db52a868f98ffdb6bbf9166087f3ffc9631b99c5c554e53786` |
| `popup/popup.js` | `bc621a102baffd06ce6e710bca223b8eebd20d30cb1c9afdb1e734f0414f51e9` |
| `src/settings-core.js` | `f91ecf53575ece372053b249a9400968d43c58203774819b34f789d7a9117a48` |

## Targeted disk smoke

| Case | Observed result |
| --- | --- |
| Live | One DATA, one READ, one animation start |
| Archive | One DATA, normal Replay READ and Sequential progression, animation started |
| Exact recovered Replay | Full-L1 before successor DATA. Total DATA / MAIN / READ / animation 3 / 3 / 2 / 2. No third successor DATA |
| Replay Media WAIT | No successor admission or effects in WAIT. READY admitted once. Total DATA / MAIN / READ / animation 2 / 2 / 2 / 2 |
| A2 valid Bootstrap Seek | One REANCHOR and animation |
| A2 invalid Sequential alias | Zero REANCHOR and zero animation |
| D1 late valid Live settlement | Full-L1 before successor DATA. Successor DATA / READ / animation 1 / 1 / 1. Stale publication zero |
| D1 genuine UNKNOWN | Active reservation held. Successor DATA, retry, and stale animation zero |

Positive first faults were zero. The existing Pause, R2 cadence, same-ID, TOP and ABA qualification evidence was reused. Final R2 full-fixture and full-suite runs were outside this packaging check.

## Isolated Chromium

One completed local headless Chromium 158.0.8127.89 session read the fixed disk bundles as input. Existing harness instrumentation was applied in memory to synthetic responses and real WAAPI. Live-to-Archive held successor DATA while the old READ was open. Full-L1 preceded successor DATA. Both Archive successor and Archive Seek advanced WAAPI currentTime and changed the rendered transform. The old node detached, first faults and stale animations were zero, and the session observed two MAIN extractions and one REANCHOR. The instrumented Content digest was `9f295b730619760964e65ef15418a9b9280119834da3039179fa4fd68a83c13b`. No YouTube Host run occurred.

The first Chromium attempt stopped at the local DevTools connection. A read-only qualification with host subprocess permission completed on the same artifact. Packaging used exclusive writes and rejected an existing destination.

## Reproduction and preservation

Run from the review worktree using the artifact root and a local Chromium executable. For an existing output replace the last flag with `--verify-existing-d10-r2-integrated`.

```powershell
$env:LIVEFLOW_PRIOR_ARTIFACT_ROOT='C:/Users/obser/Workspace/LiveFlow'
$env:LIVEFLOW_ISOLATED_CHROMIUM='C:/Program Files/Google/Chrome/Application/chrome.exe'
node 'dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs' --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --emit-d10-r2-integrated
```

All 17 prior artifacts and 221 outputs matched their per-file and aggregate digests before and after. With R2 there are 18 artifacts and 234 outputs. The original HEAD, index, tracked changes and untracked count were preserved. Only build, fixture, and evidence files are eligible for the review checkpoint.

Remaining continuity limits are Seek after REANCHOR consumption (E2), valid-empty alignment response (E3), and existing genuine UNKNOWN holds. Host Moving remains for independent review and the subsequent Host qualification.
