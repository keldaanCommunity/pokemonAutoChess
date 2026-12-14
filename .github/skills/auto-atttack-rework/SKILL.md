---
name: auto-atttack-rework
description: Design, implement and verify a Pokemon family's ranged auto-attack (launch, projectile, impact) as pixel art on the game's grid, using the homing projectile pipeline. Use when adding or reworking an auto-attack visual, or when debugging auto-attack projectiles and hits in battle.
argument-hint: "[Pokemon or family] [visual direction]"
---

# Auto-attack rework

Use the Pokemon named after the command; if none is given, ask which one. Scope is the auto-attack visual only: no ability, damage, targeting or timing change unless the user asks.

## What makes a good auto-attack

Auto-attacks are the most repeated effect on the board: up to ~20 projectiles in flight late game. They must stay small, brief and quiet; abilities are the stars.

- **Three beats, one material.** Launch, travel and impact share one palette and read as the same energy. The impact is the most important beat: it is born exactly where and when the projectile dies, and the projectile disappears on that same frame (a projectile left visible one more frame reads as a second hit).
- **Same pixel grid as the Pokemon.** Pokemon are drawn at `ART_SCALE = 2` (one art pixel = 2 screen pixels). Draw effects as pixel art at art resolution and display them at ×2. Never draw auto-attacks with `Graphics` shapes: sub-pixel lines and smooth circles produce pixels twice as fine as the sprites around them, and a translucent halo in normal blend turns muddy grey on the board.
- **Never rotate pixel art.** Any angle other than a multiple of 90° breaks the grid into jagged diamonds. Make the projectile head symmetric and show direction with a trail dropped along the path (Mareep: 3×3 crackles alternating ±4 px sideways every 28 ms, which zigzags along any curve).
- **Readable in 2–3 frames at 100% zoom.** Silhouette plus 3–4 colors with a dark outer shade for contrast on light maps. Size guide: head about 7×7 art px, impact about 13×13 art px, launch about 7×7 art px.
- **White means "hit".** Reserve pure white for the target's hit flash and the impact core. Keep the flash light (`HIT_FLASH_ALPHA` 0.3, 50 ms): the impact art carries the hit, the flash only confirms it. A launch cue uses the type color at its center (no white), stays small, and plays at the launch point, just inside the edge of the caster's visible pixels: a white or centered burst reads as the caster being hit.
- **The hit sprite must match the type.** A projectile always draws its own impact; the Pokemon's `hitSprite` only shows on its melee hits and on its non-projectile damage (abilities). Every `HitSprite` is the impact of its type's pixel art, so pick the type that matches the attack.
- **Palette from the game first.** Sample the type's existing attack and ability sprites before drawing (dump frames to raw RGBA with ffmpeg, count opaque colors per folder): WATER uses the exact 4-color ramp shared by WATER/range, hit, melee and Liquidation (`#ffffff`, `#8cdeff`, `#189ce7`, `#0063b5`), so the new effects match the atlas melee animation that stays. Then preview the grids on a dark and a light background before wiring them.
- **Each type moves its own way.** Types that share a hue must differ in motion and shape: electric zaps (a ball of electricity whose two arcs turn a quarter per frame, with a short lightning bolt crackling behind it: random piece variants, random flicker phase, gaps and forks, so it never reads as a chain; three bolts strike the impact), light glows (the former electric auto attack, kept because players read its glowing orb as light: a pulsing orb, a trail of glints alternating sideways every 28 ms, a starburst impact), water falls (drops drip down as they fade), fire rises (flame tongues and embers always go up, whatever the flight direction), grass spins (the leaf turns through hand-drawn orientations, its flecks zigzag down), psychic pulses (a ring swells around the orb, its trail opens into ripples), flying swirls (one spiral turned a quarter per frame: a 90 degree grid rotation is exact, so it is the one rotation allowed; its trail curls apart), bug buzzes (a bee whose wings beat between two frames, a zigzag pollen trail, mandibles snapping on impact), ghost phases (the ghost and every effect fade in and out through a checker dither), rock falls heavy (the boulder tumbles by quarter turns, its dust settles, its fragments drop in arcs), fairy twinkles (stars flash on and off, a glint sweeps the heart; no yellow, which reads as electric), ice freezes (frost forms in place and holds before shattering; the impact encases then shatters in straight lines, no gravity), poison bubbles (acid bubbles swell and pop on the sludge, in the trail and on the splat), flora blooms (the flower turns over by squashing the grid's width, buds open and drop their petals; its pinks are fairy's, so shape and motion carry the difference), dragon orbits (a tilted ring turns around the orb, back half drawn behind it, and widens on impact), sound keeps the beat (the note bounces in rhythm, notes fly up off the target; one hue family, the sound synergy icon's pink, like every type: no multicolor even when the old sprite was), dark devours light (specks of light spiral into a void orb, and darkness closes in on the impact glint and swallows it; slate greys from the old DARK/hit, no purple, which ghost and poison use), steel grinds (a gear ticks round half a tooth per frame, two hand-drawn phases with the same footprint; the impact clangs into a cross-slash and straight shards; Steel Wing blue-greys, mostly light where dark is mostly black), fighting hits in combos (a ki ball squashes and stretches; the impact lands two small hits either side then a big strike star; the fighting icon reds with a peach core, no yellow or orange, which fire uses, and no blue aura, which water, ice and dragon use), normal stays plain (a cream pellet flying straight with a dotted trail; a four-pointed star impact that is also the default hit of every Pokemon without a hitSprite, replacing the four random NORMAL/hit sprites; creams and tans of those sprites), ground quakes (hit only: a flat dust ring spreads under the target while clods fly up, where rock falls from above; ground icon browns), wild claws (hit only: three parallel claw marks slash one after another, then darken and drip; wild icon crimson and wine with a pink highlight, where fighting is an orange-leaning red). A palette variant of a type (DRAGON_GREEN for Zygarde) reuses the same frames with its own palette and key, never a tint. Preview green effects on a green background too: grass maps swallow mid greens, so keep a dark outline and light trail colors. Pick a motion for each new type that no other type uses.
- **Type first, family second.** Build a per-type base (launch, flight, impact) and give a family only light flavor on top (palette accent, detail). One file per family with bespoke drawing does not scale.

## Pipeline (read before editing)

Files live in `app/public/src/game/components/auto-attack-projectiles/` unless noted.

- `pixel-art-grid.ts` (no Phaser, testable): `PixelArt` is `{ key, palette, frames, frameDuration }`. Each frame is an array of equal-length strings, one character per pixel; `.` is transparent and every other character must be in the palette. `validatePixelArt` lists malformed grids; `pixel-art-grid.test.ts` runs it on every art module listed in its `arts` array: add each new type's module there.
- `pixel-art.ts`: `ensurePixelArt` rasterizes once into a canvas texture and registers the animation; `playPixelEffect` plays a one-shot effect at a world point in `abilitiesVfxGroup`. Finished effect sprites go back to a per-scene pool (64 max) instead of being destroyed, because trails spawn one every 28 ms per projectile; it returns nothing, so never keep a reference to an effect sprite.
- `<type>.ts` (for example `electric.ts`): the type's art (spark, trail, launch, impact) sharing one palette.
- `hit-arts.ts`: `pixelHitArts` maps a `HitSprite` to pixel art (`ELECTRIC_HIT` → `ELECTRIC_IMPACT`); `displayHit` plays it instead of the atlas frames, so melee hits of the type match its projectile impact. `displayHit` places hits without randomness: a melee hit sits on the body center moved `MELEE_HIT_ATTACKER_BIAS` px toward its attacker, a ranged hit exactly where the projectile landed.
- `pixel-projectile.ts`: `createPixelProjectileRenderer({ head, trail, launch, impact, trailInterval, trailJitter })` builds a type's renderer. A trail is either `trail` pieces dropped every `trailInterval` ms, `trailJitter` px to alternate sides, or a `bolt` (`BoltTrailArt`): pieces laid end to end from the launch point as the head moves, on the exact grid axis (horizontal, vertical, both diagonals) nearest the direction from the bolt's end toward the head, each spanning `step` art px per moving axis so they chain without rotating. Each piece is a random variant started on a random frame, one is left out now and then (`gapChance`) and a fork may branch from its center (`forkChance`): identical pieces at a fixed rhythm read as a chain. Keep pieces short-lived (about 75 ms) so only 2–3 trail the head, like the other types' trails; ELECTRIC uses it. `index.ts` registers one per `AutoAttackProjectile` (`app/types/Animation.ts`, one value per type plus the `DRAGON_GREEN` palette variant), shared by every Pokemon of the type. Family-specific projectiles (the former `MAREEP_RANGE`, `MARILL_RANGE`, `SQUIRTLE_RANGE`) were folded into their type; add a family variant only when it needs real flavor. A renderer receives a `Container` that the flight positions on the curve and rotates along its tangent. It adds its sprites, counter-rotates them (`setRotation(-container.rotation)`), and listens to three events: `launch` (start animations, play the launch cue), `arrive` (the projectile reached the target and is already hidden: stop the trail and loops) and `impact` (the damage was confirmed: play the impact). A dodged attack emits `arrive` but never `impact`, so nothing may depend on `impact` to clean up. Remove any `scene.events` listener on `arrive` and on the container's `DESTROY`. Do not touch child sprites in a `DESTROY` handler: Phaser destroys them first.
- `index.ts`: `projectileRenderers` is an exhaustive `Record<AutoAttackProjectile, ProjectileRenderer>`: a new enum value does not compile until it has a renderer, and every renderer draws its own impact (no generic hit is ever added to a projectile). `trajectory.ts` also holds `getAutoAttackLaunchPoint`: from the body center toward the target's body center, it stops at 0.85 of the exit of the caster's visible box (`PokemonSprite.getVisibleWorldRect`, built from the trimmed atlas frame and mirrored when flipped), clamped to 8–40 px and to a third of the distance; 14 px without a box.
- `pokemon-animations.ts`: a ranged Pokemon sets `projectile: AutoAttackProjectile.<TYPE>`; a melee Pokemon sets nothing. `PokemonSprite.projectile` holds it (updated by `battle-manager` and `board-manager` when the Pokemon changes form) and `PokemonSprite.ranged` is `projectile !== undefined`. `npm run check-auto-attack-range` checks that every Pokemon with range > 1 has a projectile and no range-1 Pokemon has one.
- Melee auto attacks play no attack sprite: the attacker lunges (`playMeleeLunge`, `melee-lunge.ts`) and the hit is the attacker's `hitSprite`, drawn by `displayDamage` through `displayHit`.
- `trajectory.ts`: `HomingProjectileFlight` ends the curve on the target's current body center (`getBodyWorldCenter`) every frame. That handles targets that move during the flight and body offsets (flying Pokemon), keeps the last known point if the target disappears, and locks the arc side at launch so it never flips. `writeAutoAttackProjectileCurve` updates the curve in place.
- `pokemon-sprite.ts` `attackAnimation`:
  - **Lifecycle:** flights run on counter tweens created by `addProjectileFlightTween`, which binds them to the projectile. A counter tween has no target, so neither `killTweensOf(projectile)` nor Phaser's destroyed-target check reaches it: unbound, it keeps calling back on destroyed objects after `BattleManager.clear()` and the exceptions freeze the game.
  - **Caster capture:** capture `scene` and the projectile at launch, and never use `this` after the shot: the caster may die mid-flight.
  - **Arrival:** the projectile hides and emits `arrive`, then `resolveProjectileArrival` waits for its damage. When the damage came (usually a little before the arrival) or comes within `PROJECTILE_DAMAGE_GRACE` (150 ms), it emits `impact` (the renderer draws its impact where the projectile landed) and `showProjectileImpact` flashes the target. Without damage (dodge, protect, dead target) it draws nothing.
- `battle-manager.ts`: on `attackCount`, the target sprite is `pokemonSprites.get(pokemon.targetEntityId)`, with the target cell only as a fallback. The server sets the id together with `targetX/Y`, and the projectile keeps the sprite reference even if the target moves. The projectile calls `target.registerIncomingProjectile(attackerId, attackerIndex, arrivesAt)` at launch.
- Damage matching: the server's `POKEMON_DAMAGE` carries `targetId`, `attackerId` and `autoAttack: true` (auto-attack damage only, set through `handleDamage`'s `isAutoAttack` and `handleSpecialDamage`'s last parameter). `game-container.handleDisplayDamage` calls `battle.claimProjectileDamage` before the `showDamageNumbers` check, so projectiles resolve even with numbers hidden; `displayDamage` then skips the generic hit when the projectile owns the damage. `claimDamageForProjectile` matches by attacker id (species index for old replays without ids), takes the earliest unresolved projectile up to 400 ms early or 150 ms late, and joins the physical, special and true damage of one attack (same tick) to one projectile. Ability damage never matches.
- `debug-scene.ts` (sprite viewer) reimplements the flight in `updateAttackEffect` and the damage tick in `displayDamageTick`. Mirror every battle-path change there, including hiding the projectile and emitting `arrive` then `impact`. The viewer has no server damage: every shot hits, so test dodges in a real battle.
- `getBodyWorldCenter(out)` with a reused point allocates nothing (shared matrices); pass `out` in any per-frame code.
- Performance: a `Graphics` object replays its commands every frame; generated textures and sprites are cheap. A trail spawns ~12 sprites per shot; pool them before generalizing to many shooters.

## Workflow

1. **Understand.**
   - Resolve the name to its `Pkm` key and the full family (`app/types/enum/Pokemon.ts`, `app/models/precomputed/`), cross-checked against `PokemonAnimations`. One family shares one `projectile` by default.
   - Read each member's attack animation (`attack` in `PokemonAnimations`, delays in `app/types/delays.json`).
   - Capture the current attack frame by frame in the viewer before judging it.
   - Bulbapedia species pages can inspire silhouette and palette; never copy art.
2. **Propose and wait for approval.**
   - The proposal names the family, the type base reused or created, and each beat (art size in art pixels, palette, frame count and duration).
   - It says where the launch cue sits and what the impact is.
   - Put the proposal in the question itself.
3. **Implement.**
   - Draw the grids in ASCII first: easy to diff, and every pixel is explicit. Count columns: every row of every frame must have the same width.
   - Keep the impact under ~200 ms.
   - Preserve server timing: never delay damage for a visual.
4. **Verify in the viewer** (driving details in `.github/skills/ability-animation-rework/viewer.md`).
   - Use caster `(3,3)` and a Custom target 2 cells away, plus one vertical shot from behind.
   - Seek with **Jump to (ms)** every 17 ms across launch, flight and impact, then build ffmpeg contact sheets.
   - Judge readability on 100% frames.
   - Zoom ×6–8 with `flags=neighbor` to check that every effect pixel is a 2×2 block aligned with the sprites and that nothing rotated.
   - Check a melee Pokemon too when touching the shared path: it must lunge and show its hit, with no projectile.
5. **Ask for a real battle check.** The viewer cannot show:
   - moving targets;
   - several shooters on one target;
   - casters or targets dying mid-flight;
   - end-of-fight cleanup;
   - damage messages arriving before or after the arrival.

   Ask the user to play a fight with several ranged attackers to the end and to send console errors and a video.
6. **Analyze battle videos by measurement.**
   - Tile frames with ffmpeg to find the moment, then dump the region as raw RGB (`-f rawvideo -pix_fmt rgb24`).
   - Count connected clusters of the projectile's colors per frame with a small Python script. That separates one projectile from two, and a projectile lingering after impact from a second hit.
   - Identify the shooter before blaming a renderer: a FIRE fireball and an ELECTRIC spark look alike at a glance.
7. **Iterate** on what the user names; keep approved beats.

## Atlas sprites

Auto attacks no longer use atlas frames: projectiles and their impacts are pixel art, melee attacks play no sprite. `attacks{tps}` keeps only what other effects play: `BUG/hit` (Savage Spin Out broadcasts `BUG_HIT`), `FAIRY/hit` (the fairy synergy broadcasts `FAIRY_HIT`), `WILD/hit` (Food Fight plays it tinted) and the `*/cell` sprites. Their scales are in `HitSpriteScale`; pixel art is drawn at `ART_SCALE`. Frames that only an ability plays live in `abilities{tps}/<ABILITY>` (the former `FAIRY/melee` is `LOVELY_KISS`, also used by Charm; `FIGHTING/melee` is `DYNAMIC_PUNCH`; `PSYCHIC/range` is `HYPNOSIS`).

When a sprite loses its last user, delete its folder and its animation entry in `app/public/src/assets/atlas.json` (`npx tsx gen/check-atlas-sprites.ts` lists stale entries), then run `npm run assetpack` and check the generated frame count and keys. Before deleting, grep for the `HitSprite` value and the frame key outside auto attacks.

To inventory the distribution of auto-attack visuals, count the `projectile` and `hitSprite` values in `PokemonAnimations` against `app/models/precomputed/pokemons-data.csv` (types, `Attack Range`, `Category`; leave `SPECIAL` out for the shop pool). A Pokemon without `hitSprite` gets `NORMAL_HIT`.

## Checks and report

- `npm run typecheck`, `./node_modules/.bin/biome check --write <files>`, `npx tsx --test app/public/src/game/components/auto-attack-projectiles/*.test.ts`, and `npm run check-auto-attack-range` when `projectile` assignments change.
- Add focused tests for new trajectory or matching logic.
- Report code checks, viewer checks and battle checks separately, and say what was not verified, especially anything only a real battle can show.
