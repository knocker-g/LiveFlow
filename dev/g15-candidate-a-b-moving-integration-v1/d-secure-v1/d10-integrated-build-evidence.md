# D10 integrated Host verification artifact

| Field | Result |
| --- | --- |
| Runtime baseline | `95cf29d0ada246752d8605f26815f97b23c3fdce` |
| Output | `build/d-secure-v1-d10-integrated-20261203/` |
| Display name | LiveFlow D-SECURE-V1 D10 (Integrated Host verification) |
| Aggregate SHA256 | `737796fc8c4c4700f94ca113c69faa7581654d7823275999c1f47ab9d094dcc4` |
| Source profiles | D10-C Content 42 modules and Worker 8 modules |
| Runtime, Product and LOCK | Unchanged |
| Previous artifacts | 16 artifacts and all 208 output hashes match before and after |
| Comparison B1-R | `f61890bc259194715c8ef31854b42c117b2987b7139024778225a47e19d7e3b3` |

Only `dist/content.js`, `dist/worker.js`, and the `name` in `manifest.json` differ from B1-R. The other ten files match byte-for-byte. Content and Worker match their D10-C pins. The graph matches the composed profile. The checked manifest preserves both permissions and registration worlds. The fixed endpoint set is unchanged. All fixture requests were POST with credentials omit, the public MAIN publication count was zero, and the three image-off guards remained present. The emitter rejected known fixture markers.

The file map below is sorted by relative path. The aggregate is the SHA256 of that map serialized as compact JSON.

| Relative path | SHA256 |
| --- | --- |
| `_locales/en/messages.json` | `adfe0aee70b18b9686dbc1fa2326c86616816204c7e7d172c54530f7b16ea5d3` |
| `_locales/ja/messages.json` | `ff149027911375b618b75cf3c9756932455b5f8b7848ee828e4826ae743bab85` |
| `dist/content.js` | `4ccb8c92993d12cde6879c0407703e2a86f66e08ca56228404b2646544434881` |
| `dist/worker.js` | `de9d513c97cb8b045efffaec10a2a6a7e5d2de72e26736fc9e841560f776ca41` |
| `icons/icon128.png` | `db5396a52537cea39e9bf30a104b9f32823c0a8b27a43c909cb5713d81782269` |
| `icons/icon16.png` | `f485b9ff27d48b5586c01e554c0ef87857c26199779b66113b2eb334e87e2da7` |
| `icons/icon32.png` | `3e290a9a5545065533cdfb307f38a023f2a4de3388387fa2ba97ed1c69029b66` |
| `icons/icon48.png` | `903c7b461029cb8e1147fc1c5d94a5f251c78c884c5b5e139928ace91160ceb3` |
| `manifest.json` | `808f470237b4206c61728f6ad9d45f04d7c08e1dcdaf4b378fec0946ee827121` |
| `popup/popup.css` | `ca7ae82d504250be4be03f8cadea5b62414bef1f91a51564fd09cea513384955` |
| `popup/popup.html` | `11661130529ae7db52a868f98ffdb6bbf9166087f3ffc9631b99c5c554e53786` |
| `popup/popup.js` | `bc621a102baffd06ce6e710bca223b8eebd20d30cb1c9afdb1e734f0414f51e9` |
| `src/settings-core.js` | `f91ecf53575ece372053b249a9400968d43c58203774819b34f789d7a9117a48` |

## Disk qualification

- The emitter re-read all 13 files and compared them byte-for-byte to the pinned output. It checked the output again after Smoke. A separate writer probe verified the existing-output path without changing file modification times, and the writer refused a second emission to the same directory.
- The emitted Live path and same-target Replay transition passed with two DATA extractions, two READs and two animation starts. Full-L1 completed before the transition extraction.
- The emitted Archive fixture fetched at 0, 1,000, 2,500 and 3,500 ms. It exercised two subsequent legitimate episodes and observed five animation starts.
- Ordinary SPA and ABA passed. The existing TOP fixture observed two DATA, two READs and two animation starts.
- Existing isolated Chromium case `target-d10-c` consumed the disk-readback verification input. Live and Replay showed WAAPI progression without a Native Chat iframe. The old active node detached and the successor used a distinct renderer. FIRST_FAULT was zero. This uses synthetic responses and instrumented Content. The instrumentation is absent from the disk artifact.

This is a Host verification candidate. YouTube Host operation was not performed. The existing D10-C and R2 continuity limitations remain open.

## Reproduce or resume

Run from the review worktree. Set `LIVEFLOW_PRIOR_ARTIFACT_ROOT` to the workspace holding the prior artifacts and `LIVEFLOW_ISOLATED_CHROMIUM` to the isolated Chromium executable.

```powershell
node dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --emit-d10-integrated
```

For read-only resume use `--verify-existing-d10-integrated` in place of `--emit-d10-integrated`. The regular `--d10-c` profile does not emit an artifact. No generated files belong in the review commit.
