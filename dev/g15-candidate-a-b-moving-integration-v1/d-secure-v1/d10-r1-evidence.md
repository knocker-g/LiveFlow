# D10-R1 A/B/C qualification

Baseline `74a6adedeebb0a236c22fb1dbb3428ae67910b68`. The isolated `--d10-r1` profile composes over D10-C. Qualification used Node v24.12.0, the existing private Port and durable-accounting fixtures, a deterministic clock, and synthetic responses. Fixture animation starts were asserted. Browser and YouTube Host qualification remain pending independent review.

| Scope | Prior RED | Corrected result |
| --- | --- | --- |
| A: used candidate, Sequential alias, ambiguous entries, oversized continuation | Existing D10-R evidence showed loss or replacement of the prior authority before candidate validation. | Each retained the exact prior unused authority, performed one valid REANCHOR, and reached three total fixture animation starts. Each invalid candidate performed zero fetches. |
| B: B1-R recovered Replay | Worker denied Replay qualification for the exact distinct child operation. | The exact committed predecessor-lag recovery produced READY and a private Replay result after Live Full-L1. DATA/MAIN/READ/animation totals 3/3/2/2, including the retired Live source. Successor totals 2/2/1/1. No third successor DATA. |
| C: Replay result during Media WAIT | READY result dropped and the attempt stayed spent. | The exact unused Replay result stayed in the existing 300-second non-sliding hold. Zero successor admission, READ, and animation in WAIT. READY admitted once and started Replay Moving. Successor DATA/MAIN/READ/animation 1/1/1/1. |

A reuses CD3-P candidate validation for accepted ordinary and paused private Replay responses. Bootstrap alignment retains its original order. Controls covered fresh, absent, same unused, no eligible previous authority, stale ticket, uncommitted settlement, and foreign accounting Port.

B captures the exact per-Port lag proof at reservation and qualifies only the committed child, with the previous admitted and explicitly revoked Live owner still bound. Cancelled, foreign parent, foreign Port, non-revoked predecessor, wrong target, generic recovery, exhausted parent, Worker replacement, and missing READY proof did not authorize successor READ. Early extraction before the 2,000 ms boundary remained zero. B1-R Live recovery still moved at 3/3/2/2.

C reuses the existing receipt, attempt, navigation, identity, Port, retirement, and timing checks. Expiry, target change, ABA, value replacement, Port loss, invalid timing, and missing READY proof started no successor READ. Duplicate delivery gave one admission and one animation start at READY. Existing Live hold still admitted once.

The 30 D10-R cases ran against the composed correction with typed expected denials retained. Targeted additions covered both accounting Ports, exact reservation and receipt boundaries, and affected Pause/Resume. Reused regression passed same-ID Live-to-Replay, ordinary SPA/ABA, TOP, 20 Pause cases, ordinary Seek accounting, and R2 cadence (4 fetches, 2 episodes, 5 animation starts). Checked normal paths had zero first faults. The checked requests retained fixed endpoints, POST, credentials omit, and zero public MAIN publication. Manifest permissions and the disabled remote image path had no source delta.

Remaining continuity limits are Live late-valid settlement during SPA, missing fresh Seek authority, interrupted in-flight REANCHOR, and a valid empty alignment response. Genuine UNKNOWN still keeps the reservation and prevents additional dispatch. D/E were outside the profile.

## Pins and reproduction

| Bundle | Modules | SHA256 |
| --- | ---: | --- |
| D10-C Content | 42 | `4ccb8c92993d12cde6879c0407703e2a86f66e08ca56228404b2646544434881` |
| D10-C Worker | 8 | `de9d513c97cb8b045efffaec10a2a6a7e5d2de72e26736fc9e841560f776ca41` |
| D10-R1 Content | 42 | `a95f40ed655f2d2bb5b9c76881b2ded5a88e6ccaaff96646648131463cab878d` |
| D10-R1 Worker | 8 | `0323ca2b5ff98d4b69e0777da05cf680f1a01a49df15154f8a85326722e7925c` |

Module graphs matched. D10-R1 Content changes are confined to acquisition-owner, dev-b-authority, and dev-d-reconcile. The Worker changes only dev-b-authority. Earlier profile pins passed. All 17 prior artifacts and 221 outputs matched before and after by per-file and aggregate SHA256. No artifact was emitted.

```powershell
$env:LIVEFLOW_PRIOR_ARTIFACT_ROOT='C:/Users/obser/Workspace/LiveFlow'
node 'dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs' --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1
```
