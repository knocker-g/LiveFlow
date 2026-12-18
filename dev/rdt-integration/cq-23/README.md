# Isolated startup timing candidate

Run Node 24 from this directory with an external, unchanged CQ-22 A dist directory.

    node gate.test.cjs <dist-directory>

compose.cjs applies the four Content module deltas in memory and checks exact inputs. gate.test.cjs checks output pins and executes the extracted timing predicates. The Worker stays byte-identical. Private inputs, extension bundles and internal integration fixtures are excluded.

On the first home to Watch transition, defer the first DATA attempt until both route signals or one followed by a matching video canplay/playing cue. These signals confer no authority. The normal checks, original attempt limit and MAIN validation still apply. TOP_WAIT_SOURCE and TOP_VERIFY_SOURCE identify that gate. The existing Worker MAIN_EXTRACT row distinguishes missing conversation data from malformed continuations. Content alone sees the aggregate refusal. A lone signal without a later media cue can leave startup waiting. Hydration after all cues can still miss the one opportunity.

An already pending Live bootstrap can retain its admission callback across a visible non-seeking ad while the original five-second window remains valid. BOOT_AD_WAIT identifies the hold. Never use ad playback position to resume. No new READ during the hold, deadline renewal, attempt reset or permission change.

Offline checks used a delayed source and a short ad overlap at enrollment. Both reproduced a lost startup on the pinned input and a new animation with the candidate. The actual native refusal leaf and intro timing remain unconfirmed. Live acquisition through ads and native playback are not qualified.
