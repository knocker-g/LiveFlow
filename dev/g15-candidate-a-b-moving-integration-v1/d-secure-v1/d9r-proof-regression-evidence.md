# Proof regression closure

## Verdict

The two reported failures are **PREEXISTING_IDENTICAL**. The before and after snapshots fail the same assertion with identical receipt, receiver, terminal and local READ accounting traces. The isolated D receiver controls deny stale publication and successor DATA on insufficient Full-L1 evidence. The cursor-only correction retains its intended boundary.

Hold integrated Artifact generation. Separate from the parser-ticket failures, two tests with the isolated D runtime reproduced loss of Moving after a temporary SPA/media condition that recovered. No authority, retry, refund, Full-L1, Runtime, Worker, Product or LOCK change was made here.

## Exact baseline comparison

- Before: `78dadaea3fce0d0b3edec1438e4c9a3512e6be02`. After: `ab5b3ea1faa496bc4b28652dae56a62eb129f643`.
- The exact test is `test/parser-ticket-audit.test.js`. Neither review snapshot includes it. Its tracked local copy matches blob `4b600e82fdb14482c00b168c6614b6170d1f43f7` at local source-recovery HEAD `f1b3a0c8961a3fad8d999f1b2e3cae6b0526dba8`. That unchanged file was copied to the same path in two clean Git archives. There was no change to the existing worktrees for the comparison.
- Same Windows host and Node v24.12.0, command, fixture, test bytes, and inputs. Working directories were separate clean extracts of the requested snapshots.

```text
node --test "--test-name-pattern=^(live|replay): receiver failure/reentry cannot change Product result$" test/parser-ticket-audit.test.js
```

| File | Identical SHA256 |
| --- | --- |
| `test/parser-ticket-audit.test.js` | `34e4d887ce4da558cb2e8b2da49fa22bee6c775fd5b4f76cb7ea61892b2cd635` |
| `test/fixtures/acquisition-harness.js` | `dd4a528e18ae9bcfa7b347666fef74af630da5401f0aa3d42663610cfbad1703` |
| `test/acquisition-owner.test.js` | `1032aa83852f066d1345c7ef593e45d3f1a5200983a4d9c5895af412c2ae2358` |
| `test/acquisition-owner-replay.test.js` | `ce7b2ca5a71bfe850e7580b875def7774ec161d95100f54424f1a7f71538230a` |
| `src/acquisition-owner.js` | `6af43ddb532d8e2f2b441df0421168b744a2e1512304e890f57f8282ec92ca7a` |
| `src/chat-read-core.js` | `9c79b4112d9a4ae408778045c6dc2f5f3c982227c81f1038723369dbcf76ecba` |
| `src/occurrence-provenance.js` | `a962a22d316ee47e573fd83df01c687b0d0c8df7a07cf354436c8245631a3dd3` |
| `src/epoch-exit-controller.js` | `7ca869511862ee2a14b73a38c9f64ec6a5341f6700cf15485629c3faa375cd8f` |

On both revisions and for both modes, the exact test at line 88 fails the `assert.notEqual(..., 'TERMINAL')` at line 91 column 62. The previous accepted-count assertion and in-receiver `cancel() === false` assertion pass. The additive probe inspects the original audit callback in the same Fixture. Both modes invoke it once with exact PENDING receipt, Owner READY, accepted ticket, one READ_ROOT and one AUDIT_FINALIZER. `cancel()` returns false synchronously, leaving READY within the callback. The deferred terminal yields `TERMINAL / CANCELLED` after the observation exits. The combined throw and reentry leaves audit receipt FAILED, even though the accepted event and trace coverage are COMPLETE. Both modes have attempts 1, accepted 1, requests 1, no running flight, and local READ exit QUIESCENT with all five counts zero. All twelve probe rows, including read-only controls, matched across archives.

Throw alone stays READY with FAILED receipt. Reentry alone ends CANCELLED with UNKNOWN receipt. Both snapshots contain `INVALID_ASSOCIATION` even on the no-fault control because this original audit fixture lacks a presentation association. That baseline audit reason does not explain cancellation. The exact causal branch is `src/acquisition-owner.js:687–692` (immediate revocation and synchronous refusal) followed by `:166–180` (outer observation exit, deferred cancel). Lines 259–270 produce the receipt. Existing canon requires immediate revocation and genuine teardown; the first call's false return is not a promise of a live Owner. We did not update the old expectation or adopt a new contract.

## Isolated D relevance

The verification wraps the existing private audit receiver only in the test VM, preserving the initial proof enqueue and exercising the real Owner, Collector, Registry, Scope, Worker and renderer fixture. Tests retain the exact old batch identity from a real Content disposition. The callbacks observed one pending audit for an accepted READ. Results:

| Injected receiver condition | Owner and receipt after callback | Scope and navigation result |
| --- | --- | --- |
| Throw only | READY / FAILED. One animation starts before navigation. | On navigation, terminal Scope with INCOMPLETE pending proof, no Full-L1 receipt and no B DATA. |
| Synchronous cancel / synchronize | Callback returns false while still READY. Then TERMINAL/CANCELLED / UNKNOWN. No animation starts. | Scope terminal with VERIFIED pending removal. L1 remains SCOPE_PENDING, no receipt and no B DATA. |
| Both | Same cancel sequence with FAILED receipt. No animation starts. | Scope terminal with VERIFIED pending removal. L1 remains SCOPE_PENDING, no receipt and no B DATA. |

In every case A becomes terminal, the exact A batch is ineligible after navigation, there is no late A animation or public publication, the one READ remains SPENT/CLOSED with LOCAL_SETTLED_REMOTE_UNKNOWN, and local exit remains EXITING with one outstanding SOURCE_CALLBACK. DATA/READ ends at 1/1. This establishes fail-closed behavior for these injected faults. Successful B continuity under an unclosed Scope is not part of that contract. The prior normal D path passed 5/5 focused, 16/16 in-memory, and 80 responses/160 animations and is reused without rerun.

## Cursor-only boundary

- Valid D Live JSON with omitted actions produces `OMITTED`, COMPLETE and FINAL_DELIVERED. Exact accepted origin matches the original ticket, binding, owner and Document. Outer, visited, normalized, and occurrence counts are zero, with all four audit projection counts zero.
- Explicit empty array produces the same zero projection with no omission marker. Null remains incomplete/UNKNOWN despite accepted continuation. An object instead of an array produces READ_FAILED and an UNKNOWN audit with no accepted origin. An invalid continuation is rejected before parser observation and has no accepted origin or projection.
- Direct parser probes only: own undefined and inherited undefined are UNKNOWN with no omission marker. An inherited array follows existing traversal, recorded as one visit and no omission marker. Ordinary JSON cannot encode own undefined or inherited fields. These object-only probes do not imply Host reachability.
- Original Live omission stays UNKNOWN, and explicit empty validates. Replay omission is rejected without traversal; explicit empty validates. Neither uses the D omission marker.

## Additional SPA discriminators

- **R1 reproduced** in the D fixture with real Worker/Port and two EXTRACT_VALID events. A animates and completes retirement. B DATA is in flight when the same media becomes temporarily unready. Worker returns valid DATA while B is WAIT. The next READY event cannot recover admission: STALE_GENERATION followed by ATTEMPT_ALREADY_USED. Final DATA/READ/animations 2/1/1, both DATA operations SPENT, B READ0. The Virtual `dev-d-reconcile.js:101–104,125–127` marks the attempt finished before its post-await READY check. A later bounded design can consider retaining only an already obtained valid private result for the same exact Document/source/navigation, with currentness revalidation and no READ while WAIT. That hypothesis is not implemented or approved here.
- **R2 reproduced** by temporarily returning no player selector match and then restoring the very same player reference, without navigating. PLAYER_NOT_UNIQUE, Owner TERMINAL/CURRENTNESS_INVALID, then ATTEMPT_ALREADY_USED. Final DATA/READ/animations 1/1/1, with no further animation after restoration. Virtual `dev-b-authority.js:52` excludes UNKNOWN; `dev-d-reconcile.js:57–62,101–104` retires and denies the spent same-source attempt. Future analysis must distinguish temporary absence from replacement without effects during ambiguity or resurrecting a revoked Owner.
- **R3 static only**. Virtual `dev-d-client.js:24,71` coalesces a wake while work is pending; `dev-d-reconcile.js:125–127` compares the current navigation observation and source identity after await. This is a stale-result gate. Latest-source progress under A→B→C or fast ABA remains UNKNOWN and should be tested at Live integration.

## Reproduction and preservation

From the root of each clean snapshot, run the verification script with `--original` and compare stdout. The file can be invoked by absolute path from the checkout containing the checkpoint. Supply the pinned original test blob at its exact path in each snapshot. From the after snapshot, run it with no argument for D receiver controls, `--cursor` for cursor controls, and `--spa-r1` or `--spa-r2` for the reproduced SPA cases. The verification runs against the existing runtime reader and Fixtures and does not emit a bundle.

Prior P2 through D9R-Identity packages: all 156 files and twelve aggregate hashes matched. No full suite, Artifact generation or browser operation. Runtime in the checkpoint is byte-unchanged.
