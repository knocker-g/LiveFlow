# D9R source and retirement qualification

Baseline review commit `5705b0e6f211d0dfac97ecd8cc2ce513d06cfdf8`. Product source and published extension outputs remain unchanged. D9R compiles and runs in memory. Host and artifact generation remain pending.

## Source readiness

- The D9 Host records establish a generic initial lookup rejection, successful Live Moving after reload, and a separate SPA stop at `WAIT_L1`. The actual initial receiver and SPA internal L1 reason remain unknown.
- `src/bootstrap-extractor.js:13–33` distinguishes lookup descriptor outcomes, and lines 110–126 contain the fixed Watch and chat receivers. D5 collapsed non-object receivers into `IS_LOOKUP_NON_OBJECT`. D9R uses the existing lookups, reports the exact fixed receiver for null, undefined, invalid type, forbidden accessor, bounded prototype exhaustion and extraction exception, and retains the existing missing-field reasons. It does not enumerate additional properties. Tagged failures prevent thrown page strings from being mistaken for a new classified lookup result.
- Only absent Watch root, absent Watch DATA, and the exact Watch DATA receiver being null or undefined qualify as `SOURCE_NOT_READY`. Other invalid intermediate inputs, mode, target, Context and continuation failures remain denied. The consumed DATA is retained. Runtime repeated event hints cannot run a new DATA operation. The D7 qualified positive path retains one DATA, one READ, and one text animation in compiled smoke.

## Retirement and response lifecycle

- `reconcile.cjs:23` collapsed a null receipt into `WAIT_L1`. D9R gets the state, reason and receipt from one existing coordinator inspection. Expected waits retain `WAIT_L1` with an additional scoped reason. Sticky `UNKNOWN_DENY` is distinguished from a wait and cannot admit B.
- `src/acquisition-owner.js:331–365,471–545` retains READ ownership through body handling, parser audit and final completion. `src/epoch-exit-controller.js:11–40` owns the seal, activity count and single closure boundary. No activity release rules were changed. Normal exact-Owner delayed durable settlement closed and woke B without another page notification. Rejecting body cancellation left `READ_ACCOUNTING_UNKNOWN` and blocked B. Locally settled cancellation or late successful headers after A terminal could close local L1 while the durable READ remained `EMISSION_UNKNOWN`. B could qualify DATA but could not dispatch a READ.
- `coordinator.cjs:34–73` (under `dev/g15-candidate-a-l1-closure-v1/`) requires Owner, renderer and Scope proofs. `src/youtube-chat.js:205–278` preserves native-finished and cleanup ordering. Two active text animations held L1 through the first native rejection. The last native rejection closed A during an ad, and B waited for media readiness. An unsuccessful native cancellation remained a deduplicated retirement denial. Exact issued and zero-Scope contracts are unchanged.
- The existing `native-client.cjs:37–41` completion and renderer notifications woke the tested schedules. No additional wake, polling or timeout was introduced. The actual Host SPA stall, and timing cases outside the fixtures, remain unproven.

## Fixture-only recovery proposal

The candidate allows one additional, distinct DATA operation only after a verified `SOURCE_NOT_READY` on the same current Source, Document and route. Events only prompt reevaluation. The new DATA must independently pass existing target, mode, continuation, Context and currentness checks before any READ. Prior spent state remains, further recovery is denied, and target mismatch, policy denial, unexpected failure and transport UNKNOWN are ineligible. The current fixture supplies a synthetic witness, so it does not prove a production readiness witness.

Initial and extra DATA share one transactionally controlled Worker slot across tabs and ports in the fixture. A monotonic next-eligible boundary survives reconstructed Worker instances. Fixture cases at 0 and 100 ms both preserve one-use, admission fairness for sequential ordinary generations, and spend on restart. They do not establish a Host cadence or fairness under sustained load. Runtime enablement requires a separate approval for the extra operation, observable fairness and cadence, restart treatment for unresolved reservations, and a retention horizon for generation and spent state. Compaction must preserve a durable rejection boundary for old operations. There is no lifetime cap, TTL refund, or proposed automatic handling of wrong-target DATA.

## Reproduction

Run from this directory.

```text
node d9r-test.cjs --red
node d9r-test.cjs
node d9-recovery-moving-test.cjs --combined --d9r
node d9-recovery-moving-test.cjs --combined --d9r --still-waiting
node d9-budget-test.cjs
node d9-final-test.cjs
node zero-scope-test.cjs
node d9r-qualify.mjs
```

Use `d9r-qualify.mjs --checkpoint-only` when the locally generated D9 output directory is absent. This still verifies P2–D8 and runs the D9R in-memory compiled smoke.

| Check | Result |
| --- | --- |
| D9 RED | 14 expected failures, 4 controls pass. The assertions expose loss of specific reason codes. |
| D9R GREEN | 18/18, including Direct Live, SPA overlap with READ and renderer settlement, and activity accounting controls. |
| Existing affected controls | D9 admission 4/4, Zero-Scope 4/4 with 18 assertions, renderer lifecycle 7/7. |
| Combined recovery fixture | DATA 2 / READ 1 / text animation. Persistent waiting DATA 2 / READ 0. |
| Combined budget comparison | Four 0/100 ms fixture checks. No numeric runtime setting. |
| Bundle graph | Content 42 and Worker 8 modules, same import graph as D9. |
| Content in-memory bundle SHA-256 | `d965cd6bb10ff31e6b6679329a7ffc4687a1a47d2973afc503ef1b59a7d828e9` |
| Worker in-memory bundle SHA-256 | `9c481d6ca8087cce541d8ac39b4a8b04263db640433b3ae82ed890eabb346150` |
| Preserved P2–D9 | 117 file hashes matched. |

The bundle diff is limited to the fixed Worker extractor and coordinator, both reporters, and the Content retirement coordinator and reconciler. Manifest permissions, endpoints, credentials, B2, private authority, READ transport and accounting modules are unchanged. No recovery oracle enters the runtime graph. The next gate is independent review of the fixed commit. Packaging and Host qualification follow only after their approvals.
