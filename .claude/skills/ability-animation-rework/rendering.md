# Rendering and lifecycle

Where effects sit on the battlefield and how they are owned and cleaned up.

## Battlefield context and depth

- Check map colors, weather (`weather-manager.ts`), status overlays, shadows and HUD. Snow can hide or mimic ice particles, rain can swallow a water pour, and a translucent line under a weather tint can vanish in battle while visible in the viewer. Tell ability particles from weather by motion, shape, color or timing.
- Depths come from `app/public/src/game/depths.ts`: `ABILITY_GROUND_LEVEL` for ground halos and ripples, `HIT_FX_BELOW_POKEMON`/`ABILITY_BELOW_POKEMON` behind units, `HIT_FX_ABOVE_POKEMON` for foreground effects below `POKEMON_HP_BAR`. Higher `ABILITY` depths cover health bars: avoid them. A falling column reads as volume with about a third of its particles behind the target.
- "Centered on the Pokemon" is ambiguous: ground footprints and contacts center on the visible shadow (`getPokemonGroundPoint`, `getShadowLocalCenter` in a container), body orbits sit around the body (`getPokemonAnchors` gives top and center). Never reuse a body offset for a ground effect. The shadow moves with the body's animation: a ground effect that can start while a strike sprite holds the caster off its cell (a recast, a follow-up event) starts from the caster's `x/y` plus a fixed offset instead (`sacred-sword-cavern.ts`). A transformed cell center is neither the shadow point nor body height: a ray at body height takes its offset from the same reference at both ends (`casterCell.y - caster.center`, applied to every transformed cell). If "aura" or "halo" could mean a ground ring or a body envelope, ask.
- When the user names an in-project effect as a reference, match that layer's anchor, attachment, depth, shape, palette, timing and cleanup, not only its color.
- Directional effects derive orientation from transformed caster and target positions, and board-axis offsets from transformed neighboring cells, never from a guessed vertical sign.
- An effect starting at a Pokemon-local point (mouth, hand, cannon) uses a per-facing local offset in source pixels, transformed through the sprite's world transform (displayed facing under `flip`), with a safe fallback. Take it from the ability animation's frames: a flash the sprite already draws there gives it exactly (threshold its white pixels per direction). The body moves between frames (recoil, hop): measure each frame's shift against the reference frame by silhouette cross-correlation and store it per direction and frame, plus one for other animations, whose source box differs (`steam-eruption.ts`). A head that moves apart from the body (rearing) needs the point itself per frame and facing. When locating it by color, check that no other part shares the color (Drampa's eyes match its tongue), fall back to the eyes plus an offset when the mouth is shut or turned away, and check overlays for every facing (`dragon-pulse.ts`). An emitter that points along the aim in every facing (a single arm cannon) can instead sit at the body center plus the transformed aim times an elliptical reach scaled by body height, re-read each frame so it follows recoil (`fleur-cannon.ts`).

## Sprite layers

- `PokemonSprite` is a container (shadow, then image), so no scene depth can place an effect between them, and the shadow stays above every ground layer: in a bright disc it reads as an eye or a mouth, so cover it with a few low foreground shapes. To sit above the shadow and below the Pokemon, insert the effect before the image in the container found with `findPokemonAt`; without a matching sprite, fall back to the cell, never to an unrelated unit. Align to the shadow's trimmed frame center through its world transform (`pummeling-payback.ts`), recomputed when frames change. Container children follow movement on their own.
- A ground halo that jumps when the shadow's frame changes can use a fixed local anchor sampled from one representative frame; keep real shadow movement. A world-space layer following a moving sprite may lag the movement manager by one frame: sync after movement and unregister the listener on cleanup.
- A marker on a moving target is either a container child or a group-owned world-space effect; pick by layering and cleanup, and leave no orphan when the target is destroyed.
- Recolor a Pokemon with `addPokemonTintOverlay` and `syncPokemonTintOverlay` every frame, multiplied by the source alpha if it can fade; the owning effect destroys it (pass it in `companions`). A coat that covers the body progressively is the same overlay cropped after each sync (`overlay.setCrop(0, top, frame.realWidth, frame.realHeight - top)`, `mud-bubble.ts`). Each overlay inserts just above the image (or just below with `below`), so create first the one that must end up farthest from it.

## Lifecycle and timing

- Every effect is owned by one object registered in `scene.abilitiesVfxGroup`, which destroys its companions; no delayed callback may recreate anything after cleanup.
- `addProceduralEffect` creates the layers, runs one counter tween with the cast `delay`, stops on owner destruction and destroys `companions` ([helpers.md](helpers.md)). Precompute randomness before the call.
  - Objects at the same depth draw in creation order: create a sprite that must sit above a layer (a fist, jaws) after the call and push it to `companions`.
  - A layer created by the helper can be moved into a Pokemon container (`close-combat.ts`), with a world-space fallback.
  - Static drawings need `clear: false`.
- Sprite frames inside a longer cast are set from that cast's clock, not a second playback that drifts.
- A phase driven by a separate server event can start a frame or two late: hold the previous phase's object about 90 ms past its end (squashed or fading), and start the new phase from the pose it left, so the handoff never shows an empty frame or a jump. The old object goes out on the new phase's first update, not at its call; the new one draws it from the next frame, or both show at once.
- Keep a hand-written lifecycle only when the owner is a container, sprite or mask or the cast chains tweens: one counter per clock, tween stopped and companions destroyed from the owner's `DESTROY` listener. Phaser emits `DESTROY` before `active` turns false, so guard reentrant cleanup; never let two objects registered in the group destroy each other. `Tween.stop()` already guards removed tweens and `isDelayed()` does not exist here.
- To delay a whole `scene.tweens.chain`, set `delay` on the chain config, not on its first tween.
- If a size change is requested, verify the rendered size throughout the tween: an update callback can overwrite an initial scale.

## Clipping and masks

- "Cropped" is a symptom: compare the phase on plain and textured maps, check viewport, masks, depth, neighbors and polygon closure, and change only the mechanism the checks implicate.
- In WebGL `setMask` is ignored: use `enableFilters()` and `filters.external.addMask(maskShape, false, scene.cameras.main)`; `GeometryMask` is for Canvas. Feather a beam's exit over a short strip at the board edge (both axes at a corner) instead of blurring the whole beam. Keep mask graphics in the cleanup lifecycle and verify clipping visually.

## Performance

- Distinguish update cost from render cost: a `Graphics` shape drawn once still replays its commands every frame. Count travel particles plus the maximum per-target additions. For many identical static shapes, a generated texture with sprites is cheaper; keep changing geometry procedural. Claim no FPS or frame time from a single run, which can vary fourfold on one machine: profile simultaneous casts, or alternate the old and new versions in one script (esbuild with Phaser and the helpers stubbed), and report the medians.
