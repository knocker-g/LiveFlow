# Bounded role retention evidence

> **Changed since.** The text below is the evidence of the first rule. Now a full picture takes only ordinary NORMAL comments; neither SPECIAL nor
> the streamer and the moderators are given up for it. An overflow of the queue takes ordinary NORMAL first, then SPECIAL, then the streamer and the
> moderators, each from the oldest on. The stale expiry is the same for all, and emptying the queue still gives up everything in order.
> `test/role-launch-order.test.js` holds the present rules, with the launch order: the stream side first, at most three in a row while others can start,
> and at most ten looks at each opportunity.

## Boundary and minimal change

`scheduleDanmakuBatch` passes the normalized comment as `payload.message` to Scheduler enqueue. The accepted author-role contract supplies lower-case owner/moderator/member/guest; raw badge interpretation is unchanged.

`scheduler-state-machine.js` prunes stale items, computes pressure/density, and evaluates safe candidates before relief. When selection is absent, `scheduler-runtime.js` permits one relief only at MAX_READABLE with observed physical collision saturation. The first bad boundary was `pending-selection.js` / `relieveSaturation`: it chose the oldest NORMAL regardless of normalized role.

Relief now selects the first ordinary NORMAL (including Member, Guest, missing/unknown role), then the first remaining NORMAL (Owner/Moderator). Within each tier, existing queue order is preserved. SPECIAL remains more protected than all NORMAL: the existing SPECIAL-only saturation policy still retains it until normal temporal expiry or independent emergency safety. No new SPECIAL drop path is introduced.

Only the relief candidate search changed. Safe launch selection, bounded temporal cohort, modular scan order, lane/collision proof, Source Activity, pacing/density thresholds, stale expiry, and emergency oldest-first hard-count removal are unchanged. Owner/Moderator remain NORMAL; no role priority or dedicated lane is added. Protection is bounded: after ordinary NORMAL is exhausted, protected NORMAL can also be relieved.

## Deterministic evidence

- Before Production change, two new guards fail: the queue drops Owner/Moderator before Member/Guest/Unknown; the runtime drops Owner before a newer Member at physical saturation.
- Queue guard after fix: Member -> Guest -> Unknown -> Owner -> Moderator drop order, with SPECIAL retained; same-tier queue ordering preserved.
- Runtime mixed fixture: at MAX_READABLE physical saturation, Member and Guest are relieved first. Once geometry becomes safe, SPECIAL and both protected NORMAL comments launch through the existing selector. Five inputs = three launches + two explicit capacity drops + zero retained; lostUnaccounted=0.
- Role-bearing safe fixture has exactly the same launch order as an otherwise identical guest fixture. This compares actual existing modular scan behavior rather than assuming global FIFO launch.
- All four roles retain the same stale boundary: age 1000 retained, age 1001 explicitly stale-pruned. Owner/Moderator catch-up launches=0. Four inputs = four explicit stale drops; lostUnaccounted=0.
- Independent emergency hard count drops an oldest Owner before a newer Guest. Existing SPECIAL emergency/stale guards remain valid.
- Existing Source Activity/density, one-opportunity, NORMAL progress, SPECIAL preference/protection, READ-only and Safety guards pass. This is deterministic policy evidence; no new real-browser/density visual claim is made.

## Later change: launch order

The parity of the launch order described above was the state before role preference. Now, among the safe candidates of the bounded temporal cohort and without a SPECIAL one, only the first two of the existing scan are compared: an Owner or Moderator in second place passes an ordinary NORMAL in first place. After such a confirmed launch, the next confirmed NORMAL launch uses the existing order; a SPECIAL launch in between, a refused launch or an old token changes nothing. Member, Guest and unknown roles are equal. Scan range, cohort, retention, drops, pacing, density and collision are unchanged, and display is not guaranteed: with a long queue the scan seldom holds two candidates of one cohort, so the preference then has little effect. Guard: `test/role-launch-order.test.js`.

## Later change: colors of Super Chats

SPECIAL still goes before NORMAL. Among the safe candidates of the bounded temporal cohort, only the first two SPECIAL ones of the existing scan are compared. If both are Super Chats whose body and header colors are one of seven known pairs, and the pair of the second goes first in the fixed list of `src/pending-selection.js`, the second one passes the first. The colors are compared as exact opaque ARGB integers. No amount, currency or tier is derived. Unknown, missing or equal colors and Super Stickers keep the existing order. After such a confirmed launch, the next confirmed SPECIAL launch uses the existing order; NORMAL launches, refused launches and old tokens change nothing, and the turn of the roles is separate. The pairs come from public observation, so an unknown pair is an ordinary case. Guard: `test/paid-color-order.test.js`, with made-up answers only.

Role normalization and styling are separate responsibilities. No next issue was started.
