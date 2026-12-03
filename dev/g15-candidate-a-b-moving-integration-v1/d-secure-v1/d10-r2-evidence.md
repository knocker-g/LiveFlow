# D10-R2 A2/D1/E1 qualification

Baseline `2fb31ecd3ea2aacb517e1d9938bb7a52c8796fd4`. Runtime changes are selected by the in-memory `--d10-r2` profile over R1. All focused cases used composed Content and Worker, the existing private Port and ledger fixtures, deterministic native media/event and timer fixtures, and synthetic responses. Moving means observed fixture animation starts. Host and Chromium were outside this run.

## A2 Bootstrap

On pinned R1, an ineligible Sequential alias was dispatched as a Bootstrap alignment REANCHOR. On R2, Bootstrap invokes the same candidate-first validator before the alignment decision. The audit remains unaccepted until ordinary response acceptance. A fresh valid candidate produced one alignment REANCHOR and Moving. Consumed, alias, ambiguous, oversized, and absent candidates produced zero alignment fetches. Aligned Bootstrap continued normal Sequential for every candidate class. Stale Ticket and unconfirmed settlement both prevented new acquisition.

## D1 Live retirement

Prior RED came from `S3_LIVE_LATE_VALID` in D10-R. After a verified different watch target in the same Document, the exact old Ticket's original Port and confirmed invocation witness allow completion of that READ only. The first verified change starts a non-sliding 15-second retirement deadline. Normal Live READ has no added timeout. The stream still requires bounded actual EOF, strict UTF-8 and JSON, the existing Live validator and cadence, and confirmed settlement. Typed discard is acknowledged by the existing Collector. The original READ_ROOT, BODY_PARSE, AUDIT_FINALIZER, and transport finish before Full-L1 allows successor DATA. Old parser publication, continuation adoption, and animation remain zero.

- Archive, Live, header/body split, and completion 1 ms before the deadline all reached successor DATA / READ / animation 1/1/1.
- Lost SETTLE ACK used one exact original-Port terminal readback. The same physical request and durable SETTLE were used throughout.
- Definitive NO_DEBIT, RESERVED, and confirmed BEGIN without fetch closed with zero old fetches and allowed the successor. The NO_DEBIT control used a synthetic extended protected schedule to obtain a real Worker NO_DEBIT result.
- Exact expiry, duplicate cue and ABA, late completion, outstanding cancel, partial body, invalid Live shape, invalid UTF-8, invalid cadence, Port loss, Worker replacement, unknown BEGIN ACK, and unconfirmed SETTLE all held successor DATA at zero. Genuine fetch rejection was also retained by the D10-R regression.
- A local settlement receipt describes local completion. It carries no claim about remote physical completion.

## E1 Independent native Seek episodes

Both the pinned R1 and R2 composed bundles passed. Two separate start/completion pairs advanced the native Seek epoch from 1 to 2. The existing timer stayed queued across the distinct event tasks and the consumed count stayed at the Bootstrap count. The timer issued one REANCHOR and consumed the one pending authority for epoch 2. Its response produced Moving at the latest position. No E1 runtime change was required. The already-consumed Seek and valid empty response remain E2 and E3 respectively.

## Regression and pins

R1's six corrected cases, Pause/Resume, direct Archive, normal Sequential, Seek accounting, B1-R Live and Replay recovery, live and Replay DATA hold, same-ID transition, SPA/TOP/ABA, R2 cadence, and genuine UNKNOWN denial passed. Checked normal paths had zero first faults. Checked requests retained fixed endpoints, POST and credentials omit, and zero public MAIN publication. Manifest, permission and remote image paths had no source delta.

| Profile | Content SHA256 (42 modules) | Worker SHA256 (8 modules) |
| --- | --- | --- |
| R1 | `a95f40ed655f2d2bb5b9c76881b2ded5a88e6ccaaff96646648131463cab878d` | `0323ca2b5ff98d4b69e0777da05cf680f1a01a49df15154f8a85326722e7925c` |
| R2 | `7940a5f119da83c7c2694e75c7da6b455579d2382d9eaeb9f58b0f91cad8603a` | `59d66bdf172f3b4597272f4865aec20bc490419dec3d83c26a4f5822dcbc137c` |

The module graph matched R1. Earlier pins verified. All 17 prior artifacts and 221 outputs matched per-file and aggregate hashes before and after. No artifact was generated.

```powershell
$env:LIVEFLOW_PRIOR_ARTIFACT_ROOT='C:/Users/obser/Workspace/LiveFlow'
node 'dev/g15-candidate-a-b-moving-integration-v1/d-secure-v1/d9r-qualify.mjs' --recovery --renderer --identity --proof-lifecycle --source-lifecycle --b1 --b1r --d10-a1 --d10-a1-r --d10-b0 --d10-b1-ab --d10-b1-cd1 --d10-b1-cd2 --d10-b1-cd3-ab --d10-b1-cd3-ab-r --d10-b1-cd3-p --d10-b1-cd3-p2 --d10-b2-cadence --d10-b2-r --d10-b2-r2 --d10-c --d10-r-discriminate --d10-r1 --d10-r2
```
