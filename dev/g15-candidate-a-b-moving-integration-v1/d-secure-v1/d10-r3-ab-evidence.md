# D10-R3 A/B isolated qualification

Baseline `609b005acf1c888c42041bcc4fc802918714a167`. Runtime baseline is the pinned final R2 composition from `8d419f553553519bf359ffe3fd5a03303f503710`. R3 is in-memory and contains A only. No Host, Chromium, integrated artifact, Product or LOCK change.

## A — exact predecessor recovery

The H2 previous-Archive fixture on fixed R2 reproduced a settled Archive A followed by B whose extraction still described A. Counted totals were DATA/MAIN/READ/animation 2/2/1/1, with zero successor READ or animation. Review of the exact composed path located the Live-only predecessor gates in reconcile and Worker qualification, plus the Live-only extraction comparison and child check.

The R3 overlay expands those gates to a known Live or Replay mode. The initial result must match the exact previous record's target and mode. That record must be the same Port's last admitted and explicitly revoked record, and its target must differ from the new request. The Content predecessor relationship, verified Document/route, Full-L1 and transport exit are inherited. The existing lag disposition passes no old context or continuation. Existing B1-R verifies the same parent, exact distinct child, post-result cue, Media READY, and 2,000 ms minimum non-sliding delay. The recovery result still has to qualify for the current Target and fresh admission.

| Case | DATA / MAIN / READ / animations |
| --- | --- |
| Archive to Archive with exact predecessor lag | 3 / 3 / 2 / 2 |
| Archive to Live with exact predecessor lag | 3 / 3 / 2 / 2 |
| Live to Archive with exact predecessor lag | 3 / 3 / 2 / 2 |
| Live to Live with exact predecessor lag | 3 / 3 / 2 / 2 |
| Archive to Archive direct current result | 2 / 2 / 2 / 2 |

The four recovery counts include the original source. Each successor used at most two DATA and two MAIN extractions. No extra MAIN or READ occurred on a repeated child or a third attempt on the same parent. An exact route change while extraction was pending allowed a separate navigation attempt and kept stale admission, READ and animation at zero.

Reused targeted controls rejected predecessor-mode mismatch, unadmitted and non-revoked predecessors, foreign parent/Port/Document, cancelled recovery, wrong or unrelated target, absent READY proof, stale navigation, Worker replacement and generic recovery to Replay. Ordinary SPA/ABA and the independent D10-C same-ID transition passed. The existing R2 targeted smoke also passed direct Live/Archive, Live predecessor recovery, Replay Media WAIT, Bootstrap Seek controls, late valid Live settlement and genuine UNKNOWN retention.

## B — observed drain ordering, RED did not reproduce

The fixed R2 Replay fixture used real producer/consumer calls, a moving Archive, old pending FUTURE occurrences, two independently completed Seeks, and valid cross-window REANCHOR responses with before-start and current messages. A geometry-change control used the existing resize and cleanup path. Witnesses were installed only in the in-memory fixture. They observed producer state, actual call path and object identity without changing a return value, failing a guard or inserting a scheduling gap.

The fixture reached `origins.deliver → onBatch → createRuntime → drain` twice in each run. In both cases `ownerPort.isProofDelivering()` was false and `hooks.content.isProofDelivering()` was true. The existing `production-content.js` bridge guard returned before the registry drain. The Content predicate includes `processing` in `youtube-chat.js` for the full registered Product callback. The fixture did not reach `retirement.consume` on that callback stack, so it did not reproduce RETIREMENT_REENTRANT or the observed Host failure. A future review needs evidence of the Host path that escapes the Content guard or of a different exact rejection boundary.

Six distinct Temporal proofs were accepted exactly once in each run: four old TEMPORAL_REPLACED and two FILTERED. Two old proofs were consumed before the first REANCHOR response. Later proof consumption happened outside delivery with state FINAL_DELIVERED. Observed Temporal rejections, duplicate consumption and first faults were zero. Initial, first Seek and second Seek produced one animation start each. The fixture animation signal does not prove real Host WAAPI or a repaired Host case. There is no B correction or B GREEN.

## Scope, pins and reproduction

Canonical tracked sources and LOCK are unchanged. Only the Content reconcile and Worker authority modules differ from R2 in R3 composition. The links and 42/8 module graph match. Runtime authority changes are limited to A's exact predecessor eligibility. Durable accounting and READ protocol are unchanged. No new traffic path or budget and no UNKNOWN release. The H2 reference and R2 both matched their established Content/Worker pins and files. All 19 prior artifacts and 247 files matched before and after.

| R3-A bundle | Modules | SHA256 |
| --- | ---: | --- |
| Content | 42 | `610003bc933851c65a31e3fc7f17cdb90d6e22a5b3a00e364f52170c065f3d48` |
| Worker | 8 | `fd51a8684b3d3bfb8e2e013ec233975afb1890dc2e76cd070c7c01386c0faa1c` |

```powershell
$env:LIVEFLOW_PRIOR_ARTIFACT_ROOT='C:/Users/obser/Workspace/LiveFlow'
node 'dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs' --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2 --d10-r3-ab
```
