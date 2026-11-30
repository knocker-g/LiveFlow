# DATA target mismatch discriminator

Baseline `4efd6dbcfd22cb7c77e6c4fca7709998d985a8e2`. Capacity Wait artifact aggregate `a626ee797884b04d4ea032fb089632c61f6f1374c414701e4efd655d6ffe0625`. References below use line numbers from its pinned Content (C) and Worker (W) bundles and the cumulative isolated composition.

Host A recovered from SOURCE_NOT_READY and moved to natural finish. The supplied log shows Full-L1 RETIREMENT_COMPLETED, followed by successor extraction and DATA_TARGET_MISMATCH. No Collector/Renderer FIRST_FAULT is reported in that log. The Content failure identifies a mismatch against its fresh local target. The actual MAIN target's relationship to the predecessor and the precise browser update ordering remain unknown. Worker and Content local sequences alone cannot correlate operation identity across runtimes. Physical Host IDB contents were not observed.

## Exact value and lifetime trace

| Value | Producer, binding and comparison |
| --- | --- |
| Requested Target | C3740–3781 parses exact HTTPS Watch/live URL through captured Document URL getter. Queries unique Watch/Player/Video, checks connected same-Document ownership and media readiness. C4508–4512 captures the observation object with navigation identity and reserves a source/operation ID. C4040 sends that captured target in the private D_DATA. |
| Worker verified route | W's inspectSender validates extension ID, HTTPS origin, frame zero and valid tab/frame/document. This does not authorize the requested video. W800–829 carries the submitted target and source/operation identity separately; W269–271 injects the fixed extractor into only the exact tab/document; W225–238 checks single result and browser frame/document. |
| DATA operation target | W679–693 reserves DATA under the exact route, operation, source and requested target; this is durable SPENT before extraction. Worker qualifies only `answer?.status==='OK' && answer.targetId===targetId && answer.mode==='live'`. W829–834 sends a validated envelope even on mismatch, with no offered generation for an unqualified answer. |
| Extracted MAIN target | W445–455 uses the selected Watch element's bounded `data.currentVideoEndpoint.watchEndpoint.videoId`; W460–479 takes explicit boolean isReplay or (where absent) the fallback live corroboration. W408–443 binds fallback Player DATA to the same extracted target and requires live fields. W480–487 rechecks exact Document/root then returns. Mode corroboration is within that snapshot; an internally consistent old snapshot can pass. EXTRACT_VALID at W275–278 proves the fixed extractor result was structurally valid on the route. |
| Current target on receipt | C4033–4065 binds private result to open Port, pending operation, exact route, and receipt time. RESULT_VALID is schema/route validation. C4538–4545 re-observes and checks navigation object identity and exact Document/Watch/Player/Video/target before reaching establishment. C4565–4567 compares `result.targetId !== latest.value.targetId`, with usable seed/context and live mode. C3784–3789 repeats exact result/route and fresh target checks before admitting. |
| Navigation and references | C4368–4385 replaces the navigation object when the observed target changes. Hints set flags used for opportunity, never hydration proof. C4488–4495 opens the one-shot on accepted navigation/media conditions. C4508 replaces the attempt on navigation or exact reference change. MAIN Watch data or Player DATA replacement alone does not change the DOM reference identity. |
| Retirement and recovery | C4467–4478 requires old exact Full-L1 plus local transport readiness before new DATA. C4539–4552 marks a completed attempt finished; only initial typed WAIT_SOURCE enters ELIGIBLE. Matching same-identity Media WAIT retention at C4420–4422 cannot retain mismatch. Post-mismatch hints reach C4515–4518. |
| Durable exclusion | W691–696 classifies completed mismatch DENIED; W1180–1193 keeps SPENT, strips target from ineligible outcome, keeps followed false and closes only the known local extraction slot. W1158–1169 rejects replay and requires a retained matching SOURCE_NOT_READY parent for recovery. W772–795 requires an admitted unrevoked offer for READ start; W1215–1216 also requires DATA READY durably. A spent mismatch is never offered. |

At Content `DATA_TARGET_MISMATCH`, the same attempt's requested/current equality follows from C4538–4545. This differs from a verified B response received after a move to C, which fails currentness earlier. A future Host observation may classify equalities only. It must not export targets, Watch IDs, operation IDs, context or payload.

## Reproduction

Use existing `d9r-capacity-integration-verify.cjs` with the pinned Capacity Wait output and one of `target-late`, `target-first`, or `target-third`. Node 24.12.0 and Chromium 158.0.8127.38 were used. The temporary Chromium profile runs local HTML, real DOM/WAAPI/Timer/IDB and the same pinned Worker and instrumented Content. Only the environment inputs and observation harness differ. No install, Artifact emit, host browsing or YouTube request. Watch, Player and Video DOM instances are retained across SPA. The extractor reads the real fixture Watch property through the fixed routine. For these three cases `isReplay` is absent and the existing coherent Live Player DATA path is used. Durability is read from the real fixture IDB with a readonly transaction, retaining scalar status only.

| Case | Result |
| --- | --- |
| B URL and ready media before MAIN A→B | A moved and completed naturally. After Full-L1: requested=current, extracted=predecessor, extracted≠requested/current, same route and DOM references. One successor DATA, structurally valid reply, mismatch. Durable SPENT/DENIED, followed=false and no retained target or READ row. Updating MAIN to B and sending legitimate reevaluation hints left the same state and ATTEMPT_ALREADY_USED. B request/DATA/admission/READ/animation = 1/1/0/0/0. |
| MAIN B before Media READY | Waited with no DATA until READY, then all three targets equal on the same references. B request/DATA/admission/READ/animation = 1/1/1/1/1. Durable SPENT/READY, one READ row, observed B movement. |
| Coherent third Target | Same mismatch/denial as late predecessor data, extracted≠predecessor. Following hydration does not change durable state. B request/DATA/admission/READ/animation = 1/1/0/0/0. |

The Chromium positives and negatives used identical emitted bundle input hashes and the same instrumented Content hash `95000dc87f1e8c886be659d860ca839ce091434b7a34b7b8d78d92a4e600d950`. FIRST_FAULT was zero in the three cases. Three existing targeted Node tests also passed, covering delayed B after latest C or return to A, and DATA in flight on a disconnected/replaced Port.

## Discriminator matrix

| Case | Result and evidence level |
| --- | --- |
| Content B / MAIN A | Chromium reproduced exact requested=current and extracted=predecessor. Host MAIN predecessor equality remains UNKNOWN. |
| Content A / MAIN B | Symmetric mismatch when the A attempt is still current. If A is already admitted and current, step returns ACTIVE and does not open DATA merely because MAIN updates. Source trace only. |
| Request B / result B / current C | Stale before establishment even though Worker can settle B DATA READY. Existing targeted Node test passes, no B admission. |
| Same-Document ABA | A→B→A with both transitions observed creates distinct navigation identities; delayed B rejected in Node. Coalesced unseen ABA and freshness of a semantically identical target cannot be inferred from these facts. |
| Watch DOM replacement | Ref mismatch during pending DATA is stale; MAIN root replacement during its synchronous extraction fails the same-root checks. Replaced Watch data alone on the same node is not a navigation witness. Source trace, Host UNKNOWN. |
| Player/Video DOM replacement | Pending DATA invalidated by exact ref check; a later request is evaluated as a new observed identity within current gates. Swapping page-owned Player DATA alone need not change the DOM. Source trace, Host UNKNOWN. |
| MAIN-only target delay / Media READY first | Both isolate to the tested mismatch and terminal same-attempt behavior. |
| MAIN target update first | Chromium matching control. Media WAIT holds the opportunity until the observed READY transition. |
| Third target | Chromium denies, even with coherent live mode and valid schema, including after later correct hydration. |
| Port exchange | Port close produces TRANSPORT_UNKNOWN for pending DATA; receipt is bound to exact channel. Reconnect verifies pinned route. Existing Node case confirmed no old DATA reattachment. |
| Unknown result | Null/disconnect yields TRANSPORT_UNKNOWN and no recovery. Invalid envelope/route yields POLICY_DENIED; durable reservation may remain unresolved if extraction completion cannot be established. Source trace, Host UNKNOWN. |
| Observation unavailable | Before reservation UNKNOWN/WAIT prevents DATA. Loss at receipt denies currentness; only exact matching validated result can use the current R1 Media WAIT hold. Source trace, Host UNKNOWN. |
| Duplicate result | First packet removes pending entry. Subsequent packet is RESULT_ORPHAN, does not mint another receipt or authorize READ. Duplicate DATA operation remains spent. Source trace, Host UNKNOWN. |

## Reuse-first decision

| Option | SPA continuity and budget | Trust, scope and change |
| --- | --- | --- |
| A: gate before DATA | Prefer a route-scoped, independently usable readiness discriminator and leave one initial DATA and one MAIN extraction unchanged. A delay/hint alone cannot distinguish delayed MAIN hydration on reused DOM. | First seek an existing private pre-dispatch witness. None is established in the audited D path. Adding a new MAIN preflight requires source/design approval and a bounded shared budget even if it makes no remote request. |
| B: bounded Recovery | Could use a distinct one-time follow-up under existing durable slot/cadence and no recovery chain. Would increase one affected source from one DATA to at most two under a new eligibility contract. | The existing four SOURCE_NOT_READY codes only describe missing root or missing/null/undefined data. Mismatch is durably DENIED, not eligible. A coherent predecessor-shaped answer can also be forged by a hostile page, so equality plus a hint does not qualify B. Neither historic mismatch nor UNKNOWN may be replayed. |
| C: combine | Use A where it avoids an early spend and B only for separately approved transient recovery. Do not stack probes and retries. Any additional MAIN observation would count against the approved shared budget. | Greatest change and review scope. Reuse navigation, exact route/Port/operation receipt, durable guarded slot, and existing recovery; require exact source/nav binding and independently measured risk. No case here justifies enabling C. |
| D: current | One mismatched DATA, READ zero, same-attempt continuity fails after hydration. | Current secure default retaining spent and fail-closed behavior. |

Choose the A investigation first, with D enforced until an existing non-consuming signal can be shown to track the current MAIN target through same-reference SPA. A new MAIN preflight or new mismatch Recovery needs explicit approval and a measured budget. If all available witnesses are page-controlled, the friendly timing signature and a hostile predecessor-like replay cannot be reliably distinguished. A valid private receipt proves the fixed operation/route; it does not authenticate arbitrary page-owned values. No additional DATA, MAIN polling or READ authority is proposed for activation now. Archive/Premiere can share exact source/receipt checks in design, but the reproduced runtime admits Live only.

All 14 preserved artifacts and 182 output files matched their recorded hashes. Runtime, Product, LOCK and original worktree were unchanged.
