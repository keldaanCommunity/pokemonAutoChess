---
name: auto-atttack-rework
description: Rework the auto-attack projectile for a named Pokemon using the repository's established workflow.
---

# Auto-attack rework

Use the Pokemon name supplied after `/auto-atttack-rework` as the target of the rework. If no Pokemon name is supplied, ask the user which Pokemon they mean before starting.

Use this skill when adding or reworking an auto-attack projectile for a named Pokemon or evolution family. Keep the work limited to auto-attacks; ability animations and gameplay changes are out of scope unless the user asks for them.

## Identify the family and research its visual identity

1. Resolve the requested Pokemon to its internal `Pkm` value. Find every member of its evolution family, including relevant forms and variants, using the canonical Pokemon/evolution data in `app/types/enum/Pokemon.ts` and `app/models/precomputed/`. Cross-check the results against `PokemonAnimations`; do not infer family membership from names alone.
2. Report which Pokemon will share the projectile. By default, one family uses one `AttackSprite` and one projectile animation for coherence. Do not add species-specific differences unless the user requests or approves them.
3. Research the family on [Bulbapedia](https://bulbapedia.bulbagarden.net/). Read the species pages for the family members and follow relevant move references when they help explain the attack. Extract shared and evolving traits that can inform the projectile's silhouette, material, palette, motion, and launch cue. Treat the pages as factual inspiration: do not copy their illustrations or assets.
4. Separate what the game actually uses for auto-attacks from a Pokemon's lore or ability moves. Do not change skills, damage, targets, or timing to match a reference.

## Propose and get approval before implementing

Present a concise first proposal that names:

- The family members covered and the shared visual identity.
- The reference traits that inspired the design.
- The projectile silhouette, colors/material, launch cue, travel motion or trail, impact, and fade.
- How the effect remains readable at normal game scale and avoids obscuring the Pokemon, target, or combat information.

Then use `ask_user` to ask whether this is the right direction or what should change. Include the proposal in the question itself. **Wait for the user's approval before editing code.** If the user rejects or changes the direction, revise the proposal and ask again when the new direction is still ambiguous.

## Follow the auto-attack architecture

1. Check `git status --short` before editing. Inspect focused diffs for any existing changes to the integration files or projectile renderers, and extend that work rather than overwriting or reverting it. Then inspect `app/types/Animation.ts`, `app/public/src/game/components/pokemon-animations.ts`, `app/public/src/game/components/pokemon-sprite.ts`, `app/public/src/game/scenes/debug-scene.ts`, and `app/public/src/game/components/auto-attack-projectiles/`. Search current callers and validations for `AttackSprite` and `AttackSpriteScale`.
2. Define a family-level ranged `AttackSprite` whose value ends in `/range`. Assign it to every member in `PokemonAnimations`; add the corresponding scale entry. Keep Pokemon-specific selection in animation configuration, not as species-name branches in `PokemonSprite`.
3. Implement custom geometry in a renderer under `app/public/src/game/components/auto-attack-projectiles/` and register it in that folder's `index.ts` by `AttackSprite`. Keep the generic projectile travel, ownership, and callback lifecycle in the shared auto-attack path. Preserve the existing sprite-sheet fallback for other `AttackSprite` values.
   `AttackSpriteScale` is used by the sprite-sheet path; custom `Graphics` renderers are not automatically scaled by that map. Size custom geometry in its renderer and confirm its apparent size in the viewer.
4. Start ranged projectiles at `PokemonSprite.getBodyWorldCenter()`, which includes the current animation frame's body offset. Use those world coordinates directly; do not transform them as board coordinates again. Keep the target transform and board flip correct. Use the same origin in the sprite-viewer preview.
5. Preserve server-authoritative damage and the existing launch delay, projectile travel duration, hit timing, and completion callback. Do not delay or otherwise change gameplay to make the visual fit.
6. Keep the effect brief and inexpensive. Use a small, bounded number of Phaser drawing operations and no per-frame geometry rebuild unless the approved design requires it. Do not add unrequested sound, lighting, or ability effects.

## Inventory and compare ranged auto-attack sizes

When asked to list or compare the project's auto-attack projectiles:

1. Enumerate the distinct `AttackSprite` values ending in `/range` that are actually assigned in `PokemonAnimations`. Associate each value with its configured Pokemon; count unique Pokemon, not textual matches or attack events. Include the default ranged assignment only if one exists.
2. Separate atlas-backed sprites from custom projectiles registered in `auto-attack-projectiles/index.ts`. Custom renderers are drawn in world-space graphics and are not sized by `AttackSpriteScale`; estimate their bounds from the renderer geometry and any animation scale tweens.
3. For atlas-backed sprites, inspect every source frame, not only `000.png`. Report both the source frame dimensions and the maximum nontransparent pixel bounds across frames. Compute approximate rendered bounds by multiplying those visible bounds by the scale used by the runtime path. Check for per-sprite overrides in `PokemonSprite` before using the shared `AttackSpriteScale` entry.
4. State the measurement and any size-class thresholds explicitly. Keep raw frame dimensions, visible artwork bounds, and scaled in-game bounds distinct; transparent padding can make a large canvas appear small. Group sprites by rendered bounds, not by scale alone.
5. Account for intentional aliases and runtime transformations. For example, a Pokemon may reuse another sprite's atlas frames with tint and a different scale; report the reused asset and effective runtime appearance rather than inventing a missing atlas entry.
6. For atlas-backed `/range` projectiles, keep the maximum visible frame bounds within 30×30 px using a uniform scale (preserve aspect ratio). Apply the cap across every frame and respect runtime aliases or scale overrides; procedural renderers are excluded unless explicitly brought into scope.

## Rework sprite-sheet assets

- Inspect the animation's frames as a sequence and compare palette references at native scale before editing. For a palette-only change, preserve each frame's dimensions, alpha channel, and silhouette; verify these invariants after editing.
- Source attack sheets live under `app/public/src/assets/attacks{tps}/`. The assetpack indexer recognizes three-digit PNG frame names (`000.png`, `001.png`, ...); name frames accordingly so animation generation and the atlas agree.
- After changing source frames or atlas animation metadata, run `npm run assetpack`. Verify the generated atlas has the expected frame count, fps/repeat settings, and packed frame keys; a successful build alone does not establish that every intended frame was indexed.
- Use a contact sheet to compare palette and frame continuity, then inspect the projectile at normal scale in the sprite viewer. Distinguish a synthetic viewer check from a real battle preview.

## Visual acceptance criteria

- **Attack direction is clear:** the projectile visibly starts at the attacking Pokemon's body center, including its body offset, and clearly reaches the target.
- **Impact timing is clear:** visual contact agrees with the existing damage timing; it must not appear to hit before or after damage.
- **Readable at game scale:** silhouette and color remain distinct at normal zoom without hiding Pokemon, targets, or board information.
- **Thematic:** the material and shape evoke the attack type and, where useful, the Pokemon family's identity.
- **Family coherence:** members share the same family-level projectile by default; variation should not undermine that shared identity.
- **Brief and lightweight:** auto-attacks are frequent, so the projectile and impact should not linger, clutter the board, or compete with abilities.

## Iterate from visual feedback

When refining an existing projectile, treat the user's visual feedback as a concrete acceptance criterion and preserve the parts they already approved. Inspect the current renderer and preview before replacing its design; make the smallest geometry or motion change that addresses the critique.

- Prefer one clear outer silhouette for connected material. Multiple overlapping shapes can fill the same area, but outlining every overlapping lobe or tuft creates crossing black borders that can read as a knot. Use a continuous outline around the combined form and reserve separate outlines for shapes that are intentionally detached.
- For a plume or trail, check that it reads as the intended material at normal game scale. If it disappears into the projectile or looks like a thin spike, adjust its length, thickness, attachment, or contrast; do not rely on zoom alone.
- After the first preview, iterate if the requested quality is not yet visible. Compare the actual rendered silhouette at normal zoom first, then zoom in to inspect outline continuity, layering, and motion. Do not claim visual success based only on source code or a zoomed-in preview.
- Keep movement legible but restrained. A small, smooth sway can make a connected trail feel alive; avoid flickering, detached pieces, or high-frequency motion that makes the silhouette look tangled.

## Verify in the shared sprite-viewer

1. Build or refresh the client when needed, then use the shared browser page for `http://localhost:9000/sprite-viewer`. Use `runPlaywrightCode` to interact with the real controls; wait for `#preview-ready[data-ready="true"]` before replaying or seeking. Do not claim a visual check if the viewer or current bundle is unavailable.
2. Select **Attack**, click **Replay attack**, and preview every family member. Check launch, mid-flight, contact, and fade. Seek using each member's own attack delay and target-dependent travel time (from `getAttackTimings` and its inputs); do not assume one elapsed timestamp represents the same phase for the whole family. For very near targets, travel is brief, so use a farther target as needed to inspect mid-flight.
3. If playback advances past the phase before a screenshot can be captured, use the viewer's **Jump to (ms)** field and **Go** button to pause at a deterministic timestamp; verify the elapsed-time status before capturing. Prefer controls by their exact accessible name (for example, **Zoom in**) where short labels such as `+` also occur in other controls.
4. Check at normal zoom for readability, then zoom in for shape and layering. Check both orientations/board flips and near/far targets. Keep Pokemon, animation, zoom, and target setup consistent when comparing corresponding phases; align by phase rather than forcing identical timestamps when their attack delays differ.
5. Use `screenshotPage` to capture the shared preview and inspect the actual rendered frame. If something is unclear, interact with the viewer and capture another phase rather than judging from code alone.
6. Open **Share preview**, verify its link preserves the Pokemon and Attack scenario, and reload that link once to confirm it restores the setup. Do not overwrite the user's clipboard unless asked.
7. Remember that the viewer verifies the visual path, not authoritative battle damage. Keep gameplay timing unchanged and report the scope of what was actually verified.

## Run focused checks and report

- Run `npm run typecheck`, targeted Biome lint on changed TypeScript files, `npm run check-attack-sprite-range`, and `npm run build-client` when client code changes.
- Add or run focused tests only for behavior introduced by the change; do not claim a screenshot, comparison, or test that was not actually performed.
- Summarize the family members, approved direction, `AttackSprite` mapping, visual checks (including the shared preview), and commands run. Mention any remaining limitation, such as a viewer or screenshot that could not be verified.
