# Proposals and revisions

Read alongside **Propose before implementing** in `SKILL.md`.

## Writing the proposal

- Start lean. Decorative extras (ground light discs, upward flares, a caster charge orb) were each removed on review of one rework: add a layer only when the reference or requested direction shows it, and put gameplay-relevant cues (the swept area, a contact cue on each real victim) first.
- Describe the applicable phases separately (anticipation, travel, impact, fade) with style, colors, relative timing, area and targeting, plus any broadcast change. For healing or other non-damaging effects, describe the recovery or status cue instead of inventing an impact. A heal or buff ability needs its recovery cue in the first proposal: a sequence that is all flavor and never shows the heal will come back as feedback. Use references as visual direction, not as gameplay or duration; avoid literal props or motifs the reference doesn't support.
- If proposing to reuse an existing sprite, name it and compare its silhouette, palette and proportions with the reference; approval of a generic description does not approve asset reuse.
- Put independent decisions in separate questions of the same form: the main sequence, a game-specific mechanic's cue (`SOAK`'s ally PP restore: local sprinkle vs droplets launched from the target vs none), and housekeeping such as what to do with a now-unused sprite. Recommend one option for each.
- Status-like cues that recolor the target can conflict with the game's meaning (Soak does not change the type here): offer the cue with and without such a change when it might mislead.

## Timing and gameplay

- Delaying damage to match a charge phase changes gameplay. Obtain explicit approval before introducing a `DelayedCommand`, and state whether the aim is locked at launch and whether affected enemies are selected at launch or firing time. With immediate damage, start the damaging visual at cast time and run anticipation layers concurrently. If a requested sequence delays an impact, heal or cleanse cue after the immediate gameplay effect, explain the mismatch; if a lead-in or caster movement must precede the visual, ask whether to accept that delay or overlap the phases. Never delay gameplay silently.

## Interpreting feedback

- For later feedback, implement an explicitly requested narrow adjustment directly; ask again when scope or visual behavior is ambiguous.
- When feedback could describe several layers ("less wavy" could mean the caster halo, the ribbons or the ally arrival cue), ask which layers to change. For each revision, identify what changes and which layers stay. Treat separate uses of one motif independently: removing ice shards from a projectile does not remove them from its impact. "Strengthen the whole sequence" applies to all phases; naming one layer (even a projectile or bomb sprite) preserves the approved explosion, smoke, other phases, colors, timing and targeting.
- Keep phase- and role-specific particle pools distinct (caster-burst sweets versus target-orbit sweets) so removing one cue cannot remove another use of the motif. If every distinct particle type should appear on orbits, deduplicate source entries, distribute all unique types among lanes and verify each moves along its lane at more than one point.
- After additive revisions, reassess the combined silhouette instead of adding another layer. If targets look overloaded, inventory overlapping effects and propose removal or sequencing with one primary contact cue and supporting dissipation. Get approval before removing approved layers unless the user asked for their replacement (smoke and rock fragments can replace an overly geometric starburst without touching caster or travel).
- An impact that looks branch-like usually comes from sharp radial rays: if they are not reference-defining, reduce or remove them before adding curved strokes. Prefer a smooth contact shape with existing moving droplets for dissipation.
- For more impact in opposing directions, inspect each layer's footprint before mirroring; mirroring a tall core at full size can stretch the explosion. Recheck width-to-height at normal scale and reshape existing layers before adding geometry.
- For a color-only revision, preserve geometry, placement, timing and layer order. If the user points to an existing colored shape ("yellow like the inner blue circle"), recolor that shape rather than adding geometry to carry the color.
- For narrow sprite tint adjustments, inspect the rendered atlas sprite at normal scale beside the companion colors; the tint value alone does not predict the result. Iterate on the requested property before touching opacity, blend mode or other layers.
- After the first preview, list the weak points you observed (obscured Pokemon, competing layers, unreadable motion, a pour that reads as light rain) and either fix them as part of meeting the approved direction or propose ranked fixes; never silently restyle approved choices.
