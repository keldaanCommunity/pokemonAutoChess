# Pipeline

Files live in `app/public/src/game/components/auto-attack-projectiles/` unless noted. Read this before editing any of them.

## Pixel art

- `pixel-art-grid.ts` (no Phaser, testable): `PixelArt` is `{ key, palette, frames, frameDuration }`. A frame is an array of equal-length strings, one character per pixel; `.` is transparent and every other character must be in the palette. `validatePixelArt` lists malformed grids; `pixel-art-grid.test.ts` runs it on every module in its `arts` array: add each new type's module there.
- `pixel-art.ts`: `ensurePixelArt` rasterizes once into a canvas texture and registers the animation; `playPixelEffect` plays a one-shot effect at a world point in `abilitiesVfxGroup`. Finished effect sprites return to a per-scene pool (64 max) because trails spawn one every 28 ms per projectile; it returns nothing, so never keep a reference to an effect sprite.
- `<type>.ts` (for example `electric.ts`): the type's head, trail, launch and impact sharing one palette.
- `hit-arts.ts`: `pixelHitArts` maps a `HitSprite` to pixel art (`HitSprite.ELECTRIC` → `ELECTRIC_IMPACT`; members are named like `AutoAttackProjectile`, no `_HIT` suffix). `displayHit` only plays pixel art, so a type's melee hits match its projectile impact. It places hits without randomness: a melee hit on the body center moved `MELEE_HIT_ATTACKER_BIAS` px toward the attacker, a ranged hit exactly where the projectile landed.

## Art scale

`art-scale.ts` (no Phaser, tested): an auto attack grows with its attacker's ATK, by whole scales only (a fractional scale draws art pixels unevenly).

- `getAutoAttackArtScale(atk, baseAtk)` (`PokemonSprite.getAutoAttackArtScale`, base ATK from `getPokemonData`) is `ART_SCALE` (2) below twice the base ATK, then one more per doubling (3 from ×2, 4 from ×4, 5 from ×8...), uncapped. It is relative to the base so the size shows how far ATK was raised, not how strong the species is.
- The scale is read once at launch and passed to `createAutoAttackProjectile`. The renderer applies it to head, launch, trail and impact, multiplies every px distance written for ×2 (`jitter`, helix `pitch` and `spacing`) by `scale / ART_SCALE`, and the bolt `step` by `scale`. Flight shapes (`wobble`, `telekinesis`, arc) do not scale.
- `displayHit` takes it for melee auto-attack hits (attacker found by `attackerId`); ability hits stay at ×2.
- `alignPixelCenter` puts an effect's edge on a whole px when an odd span centers it on a half px.
- Draw art for ×2; preview a few tiers with the viewer's ATK field (`#preview-atk`).

## Renderers and flights

`pixel-projectile.ts`: `createPixelProjectileRenderer({ head, trail, launch, impact, trailInterval, trailJitter })` builds a type's renderer.

- **Head:** one symmetric art, or one art per exact grid axis (`BoltAxes<PixelArt>`) switched from the flight direction. None for a beam.
- **Origin** (`origin`): the part that fires (Genesect's helmet cannon, Xerneas's antlers) per sprite direction, in sprite px from the frame's body offset. Without it a shot leaves the body toward the target, level with it, so a part above the body needs one. Read it off the atlas frame shown at the shot, 20 ms before the `delays.json` hit tick, so often the frame before the hit pose (`durations.json`; confirm with `pokemonSprite.sprite.frame.name` in the viewer), in all 8 directions, because the attack pose shifts the body and a height share or the box exit misses a small part; the centroid of the part's own colors makes a good anchor. `PokemonSprite.followAutoAttackOrigin` maps it through the sprite transform with the direction of the shown frame (`bodyReferenceDirection`), not toward the target. A beam's charge follows it every frame; a head leaves from it at the shot (`HomingProjectileFlight.setStart` in the flight tween's `onStart`, mirrored in the viewer's launch), since a start read at attack start misses a part that moves. A `charge` loops on it from attack start, following the pose: until the shot for a head, until the beam fires for a beam. If the caster lunges just after the shot (Xurkitree), aim at where the part lands, measured from the body of the frame shown at the shot; otherwise the shot floats behind it. Check each direction with `#sprite-viewer-orientation`.
- **Beam** (`beam: { art }`, `pixel-beam.ts`): no head; the projectile flies unseen and the beam leaves from the charge's last position. On `arrive` the beam is painted at once on a canvas texture at art resolution (a straight pixel line at any angle; octant pieces zigzag) and `launch` flashes at its start. `art` is a cross-section: rows across, columns repeating along. A line within `SNAP_DEVIATION` px of an axis or diagonal is drawn on it: a lone step in a long beam reads as a kink.
- **Dropped trail:** `trail` pieces every `trailInterval` ms, `trailJitter` px to alternate sides. An array of arts is dropped in turn from a random start (SOUND). A two-cell shot flies about 0.5 px/ms: pieces every 28 ms land some 14 px apart and 3 px pieces read as scattered dots; one per frame (16 ms) reads as a stream (XERNEAS_RAINBOW).
- **Helix trail:** `helix: { pitch, spacing, back }` lays pieces every `spacing` px flown, interpolated along each frame's move so the strand stays whole at any speed, on a sine of the distance flown; `back` pieces go on the back half of each turn, drawn below (DRAGON).
- **Bolt trail** (`BoltTrailArt`): pieces laid end to end from the launch point, on the exact grid axis nearest the direction from the bolt's end toward the head, each spanning `step` art px per moving axis so they chain without rotating. Each piece is a random variant on a random frame; `gapChance` leaves one out, `forkChance` branches from its center. Keep pieces short-lived (about 75 ms) so only 2–3 trail the head. ELECTRIC uses gaps, forks and random phases; ARTIFICIAL uses it plain; GROUND uses it as a lingering trench (about 360 ms, no random phase, which would open holes) plus a dropped dust `trail`: a type may have both.
- **Flight options** in a type's art:
  - default: an arc with a random aim offset;
  - `straight: true`: `HomingProjectileFlight` drops the arc, battle and viewer drop the aim offset (`autoAttackProjectileFliesStraight`);
  - `wobble: { amplitude, wavelength, minPeriod }` (`getAutoAttackProjectileWobble`, `ProjectileWobble`): straight, no offset, a sideways sine weave whose first side is random; at most one wave per `minPeriod` ms so a short flight does not jitter;
  - `telekinesis: { lift, power, hold }` (`ProjectileTelekinesis`): no arc or offset; rises `lift` px over the first `hold` share, then follows the straight line to the target with ease-in progress `p ** power`;
  - `underground: true`: straight from shadow to shadow (`PokemonSprite.getGroundWorldPoint`, the visible shadow's center, not a fixed offset), projectile and trail at `HIT_FX_BELOW_POKEMON`, impact above.
- `PokemonSprite.planAutoAttackFlight` builds the launch point and flight for battle and viewer, and takes the flight duration (used by `wobble`).

## Renderer contract

A renderer receives a `Container` that the flight positions on the curve and rotates along its tangent. It adds its sprites, counter-rotates them (`setRotation(-container.rotation)`), and listens to:

- `launch`: start animations, play the launch cue;
- `arrive`: the projectile reached the target and is already hidden; stop the trail and loops;
- `impact`: the damage was confirmed; play the impact where the projectile landed.

A dodged attack emits `arrive` but never `impact`, so cleanup never depends on `impact`. Remove any `scene.events` listener on `arrive` and on the container's `DESTROY`. Never touch child sprites in a `DESTROY` handler: Phaser destroys them first.

## Registry and assignments

- `index.ts`: `projectileArts` is an exhaustive `Record<AutoAttackProjectile, PixelProjectileArt>` (`app/types/Animation.ts`, one value per type plus family variants: `DRAGON_GREEN`, `GENESECT_LASER`, `XERNEAS_RAINBOW`, `XURKITREE_SPARK`). Name a new variant after its family (`GENESECT_LASER`), not after its type and color. A new value does not compile until it has its art, and every art has its own impact (never a generic hit).
- `pokemon-animations.ts`: a ranged Pokemon sets `projectile: AutoAttackProjectile.<TYPE>`; a melee Pokemon sets nothing. `PokemonSprite.projectile` holds it (updated by `battle-manager` and `board-manager` on form change); `PokemonSprite.ranged` is `projectile !== undefined`. `npm run check-auto-attack-range` checks that every Pokemon with range > 1 has a projectile and none with range 1 does.
- Melee auto attacks play no attack sprite: the attacker lunges (`playMeleeLunge`, `melee-lunge.ts`) and `displayDamage` draws its `hitSprite` through `displayHit`. A Pokemon without `hitSprite` gets `HitSprite.NORMAL`.

## Trajectory

- `trajectory.ts`: `HomingProjectileFlight` ends the curve on the target's current body center (`getBodyWorldCenter`) every frame: it follows moving targets and body offsets (flying Pokemon), keeps the last known point if the target disappears, and locks the arc side at launch. `writeAutoAttackProjectileCurve` updates the curve in place.
- `getAutoAttackLaunchPoint`: from the body center toward the target's body center, it stops at 0.85 of the exit of the caster's visible box (`PokemonSprite.getVisibleWorldRect`, from the trimmed atlas frame, mirrored when flipped), clamped to 8–40 px and to a third of the distance; 14 px without a box.
- `getBodyWorldCenter(out)` with a reused point allocates nothing; pass `out` in per-frame code.
- Performance: a `Graphics` object replays its commands every frame; generated textures and pooled sprites are cheap.

## Atlas sprites

Auto attacks use no atlas frames; the `attacks` atlas is gone. Its last sprites moved to `abilities{tps}`: `BUG_HIT` (Savage Spin Out), `FAIRY_SPLASH` (fairy synergy), `FOOD_FIGHT_HIT` (Food Fight, tinted), `MINIGAME_CLICK` (minigame marker), `LOVELY_KISS` (former `FAIRY/melee`, also Charm), `DYNAMIC_PUNCH` (former `FIGHTING/melee`), `HYPNOSIS` (former `PSYCHIC/range`).

When a sprite loses its last user, grep its frame key outside auto attacks, delete its folder and its entry in `app/public/src/assets/atlas.json` (`npx tsx gen/check-atlas-sprites.ts` lists stale entries), run `npm run assetpack` and check the generated frame count and keys.

To inventory auto-attack visuals, count `projectile` and `hitSprite` in `PokemonAnimations` against `app/models/precomputed/pokemons-data.csv` (types, `Attack Range`, `Category`; leave `SPECIAL` out for the shop pool).
