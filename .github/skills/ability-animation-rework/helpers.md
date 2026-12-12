# Shared helpers and code organization

Helpers live in `app/public/src/game/components/animations/helpers.ts`; read a helper and its callers before using it, since the summaries below do not list every edge case.

## Catalog

| Need | Helper | Contract notes |
| --- | --- | --- |
| Validate a cell | `isBoardCell(x, y)`, `isBoardCellObject(cell)` | One cell only; integer, on the board. |
| Cell list from the payload | `getImpactCells(data, key = "targets")` | Validates, deduplicates, keeps payload order, caps at one board. Pass `"allies"` for a team list that **includes** the caster (`SOAK`). Unsuitable for ordered multi-shot lists with repeats. |
| Ally list excluding the caster | `getSurgeAllies(data, casterX, casterY)` | Reads `data.allies`, drops the caster cell, caps at 48. |
| Pokemon on a cell | `findPokemonAt(pokemonsOnBoard, x, y)` | Active sprite at that board cell, or `undefined`. Use it for the caster, the target and each payload cell instead of an inline `find`. |
| Ground point under a Pokemon | `getPokemonGroundPoint(pokemon, fallback)` | World center of the visible shadow, or `fallback` (the transformed cell) when the sprite, its shadow or its frame is missing. For container space or a raw shadow, use `getShadowLocalCenter(shadow)` / `getShadowWorldCenter(shadow)`. |
| Ground and body anchors together | `getPokemonAnchors(pokemon, fallback, fallbackHeight = 50)` | `{ x, y, top, center }`: shadow ground point plus body top/center; without a sprite the body spans `fallbackHeight` above the ground. |
| Body top/center only | `getSpriteVerticalAnchors(sprite)` | World `x`, `top`, `center` of the trimmed frame; `undefined` if inactive. |
| Procedural effect lifecycle | `addProceduralEffect(scene, { depths, duration, delay?, clear?, companions?, onUpdate, onComplete? })` | Creates one `Graphics` per depth (in that order) and returns them as a tuple. One counter tween clears every layer each frame (`clear: false` keeps static drawings) and calls `onUpdate(elapsed, progress)`. The first layer is the owner: only it joins `abilitiesVfxGroup`. Its destruction, on completion or a group clear, stops the tween and destroys the other layers and the `companions`. Companions are read at destroy time, so the caller may push sprites, overlays or graphics created later. See [rendering.md](rendering.md#lifecycle-and-timing). |
| Clamp to [0, 1] | `clamp01(value)` | For alphas, fades and phase progress: `clamp01((elapsed - START) / DURATION)`. Do not redefine a local `clamp`; use `Phaser.Math.Clamp` for other bounds. |
| Recolor a Pokemon temporarily | `addPokemonTintOverlay(scene, pokemonSprite, tint, below?)` + `syncPokemonTintOverlay(overlay, source, alpha)` | FILL-tinted copy inserted just above the image in its container (just below with `below`, for rims); skips the loading placeholder. Sync every frame (texture, frame, transform, flip, visibility). The caller owns cleanup: destroy it from the owning effect, don't register both in the clearing group. Used by `SOAK` (soaked blue), `IRON_HEAD` (metal), `FUSION_BOLT` (glow). |
| Pixel-art puff, smoke or spray | `drawSmokeCloud(g, x, y, rx, ry, color, alpha, phase)` | Pixel-stepped outline with internal shading; caller owns placement, drift and timing. A pale foam color makes water spray (`SOAK`). |
| Ground perspective | `GROUND_EFFECT_HEIGHT_RATIO` (0.5) | For every ground halo, ripple, wave and dome footprint. |
| Caster ground halo | `addCasterHalo(args, x, y, duration, colors?)` | Attached under the caster image, follows the shadow. |
| Water bubble, snowflake, star, ice shard, coin, petal | `drawWaterBubble`, `drawSnowflake`, `drawFourPointStar`, `drawIceShard`, `drawGoldCoin`, `drawFlowerPetal` | Shape primitives; color and alpha come from the caller where parameterized. |
| Curves and color | `getQuadraticBezierPoint`, `interpolateColor` | Prefer Phaser's `Math.Interpolation`, `Linear`, `FloatBetween` for the rest. |
| Beams | `getBoardBeamLine`, `getBeamImpactArrival`, `drawBeamImpactArcs`, `drawBoardEdgeMask`, `getBoardBounds` | A beam extended to the board edge is not interchangeable with one ending at its target. |
| Registered sprite | `addAbilitySprite(scene, key, ap, [x, y], options)` | Needs a registered animation; static atlas frames need `scene.add.image`. Registers itself in the clearing group. |
| Legacy makers | `onCaster/onTarget(ScaleN)`, `projectile`, `parabolicProjectile`, `skyfall`, `pathAnimation`, `followDashMovement`, `displayHit` | Generic one-sprite animations; a rework usually replaces the mapping with a dedicated file. |

`randomBetween` from utils returns integers; use `Phaser.Math.FloatBetween` for fractional ranges.

## Reuse rules

1. Before adding a utility, list the operations the effect needs (validation, payload selection, coordinate transforms, bounds, shadow placement, beam geometry, impact timing, interpolation, drawing primitives) and search `helpers.ts`, related animation files, project utilities and the installed Phaser API by behavior as well as name. Do not force every helper in: reuse only those whose input, output and behavior match.
2. Compare a candidate's inputs and output, coordinate space and `flip`, invalid and missing targets, clipping and offsets, ordering, duplicates, limits, timing, style and cleanup. Read its implementation for hidden behavior (`onUpdate`, redraws, child objects, own tweens): user constraints apply to behavior hidden inside a helper too. If nothing matches, keep a small local implementation or ask before changing shared behavior.
3. If equivalent logic already exists locally in other animations, extract the smallest reusable operation and switch the existing callers too, preserving their behavior (the tint-overlay helpers came from duplicated blocks in `iron-head.ts` and `fusion-bolt.ts`). Report any small behavior difference the extraction introduces. Leave ability-specific targeting, palette, count, placement, motion and timing local. For a user-requested extraction with one caller, move only the deterministic, local-origin drawing. Keep ability-specific atlas frame lists with their animation until another ability needs them. Do not merge visually different motifs that share a name. Document a shared helper's non-obvious contract. Avoid configurable frameworks, speculative helpers and unrelated mass refactors.
4. Generalizing a helper with an optional parameter whose default keeps current behavior (`getImpactCells(data, key = "targets")`) is preferable to a near-duplicate.
5. A shared material change differs from an ability-local adjustment: before changing a shared drawing helper's appearance, identify its consumers and confirm the new style should apply to all of them. Keep placement, size, density, palette and timing in callers. Preview every affected ability after an approved shared change.
6. After an extraction, compare old and new results for every caller (orientation, bounds, order, timing) and preview the unchanged consumers too (for the tint overlay: Registeel's `IRON_HEAD` and Zekrom's `FUSION_BOLT`).
7. To reuse a project sprite, inspect its frames at native scale (tile them with ffmpeg), check the atlas key, frame names, bounds and every other caller, and never edit shared frames (`ULTRA_THRUSTERS` also plays `MYSTICAL_FIRE`). Ability animations play at `FPS_EFFECTS` (20 fps, 50 ms per frame) for the `frames` count in `atlas.json`. Inside a longer sequence, create the sprite hidden as a companion of the procedural effect and `setFrame` it from the cast clock, so it follows delays, seeking and clearing. Set origin, scale (`1 + ap / 200` like `addAbilitySprite`), depth and alpha explicitly.
8. When two abilities share a visual, map both registry keys to one function; verify each ability's cast event independently. When a reference move shares only a motif, extract just its drawing primitive (`PAYDAY` reuses `MAKE_IT_RAIN`'s coin, not its rain).

## Code organization

- One file per reworked ability: `animations/<ability-name>.ts`, exported from `animations/index.ts` and mapped in the `AbilitiesAnimations` registry of `abilities-animations.ts`. Keep that registry file to wiring only; no custom animation bodies there.
- Server/client timing values live in a shared configuration module such as `app/config/game/abilities.ts`. Check its runtime import graph first: esbuild follows transitive imports, and a shared folder or tree-shaking is no isolation boundary. Shared configuration must not depend on server logic, database clients, Node-only APIs or secrets (`import type` is fine). `AbilityConfigs` is already in the client but drags other tables along. If uncertain, inspect an isolated browser build's metafile with `write: false`, without running the project's side-effectful build script.
- Export a `*_DURATION` constant when the sprite viewer's `DebugScene.previewDuration` needs more than its 2000 ms default.
