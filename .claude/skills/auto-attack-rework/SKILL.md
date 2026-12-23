---
name: auto-attack-rework
description: Design, implement and verify a type's or family's auto-attack visuals (ranged launch, projectile and impact, and melee hit sprites) as pixel art on the game's grid, using the homing projectile pipeline. Use when adding or reworking an auto-attack visual, or when debugging auto-attack projectiles and hits in battle.
argument-hint: "[type, Pokemon or family] [visual direction]"
---

# Auto-attack rework

Use the type or Pokemon named after the command; if none is given, ask. Scope is the auto-attack visual only: no ability, damage, targeting or timing change unless the user asks. Every type already has a base, so most sessions rework one. This file holds the rules for every session. Read a reference file only when its row applies:

| Read | When |
| --- | --- |
| [type-catalog.md](type-catalog.md) | Always before proposing: the motion, shape and palette each type owns, and rejected ideas. |
| [family-variants.md](family-variants.md) | Adding or reworking one family's own shot, or reworking a type that has a variant. |
| [pipeline.md](pipeline.md) | Before editing: pixel art files, art scale, renderer options and contract, registry, trajectory, atlas cleanup. |
| [battle-path.md](battle-path.md) | Touching launch, arrival, damage matching or the viewer mirror; debugging a battle video. |
| `.claude/skills/ability-animation-rework/viewer.md` | Driving the sprite viewer with Playwright. |

## What makes a good auto-attack

Auto-attacks are the most repeated effect on the board, up to ~20 projectiles in flight late game. They stay small, brief and quiet; abilities are the stars.

- **Three beats, one material.** Launch, travel and impact share one palette and read as the same energy. The impact matters most: it is born exactly where and when the projectile dies, and the projectile disappears on that same frame (one extra visible frame reads as a second hit). Fade it in whole shapes (shards, zigzags): loose pixels get lost on the target.
- **Same pixel grid as the Pokemon.** Pokemon are drawn at `ART_SCALE = 2`. Draw effects as pixel art at art resolution, displayed at ×2. Never draw auto-attacks with `Graphics`: sub-pixel lines and smooth circles are twice as fine as the sprites, and a translucent halo in normal blend turns muddy grey.
- **Never rotate pixel art.** Any angle but a multiple of 90° breaks the grid into jagged diamonds. Make the head symmetric (or one art per grid axis) and show direction with a trail dropped along the path.
- **Readable in 2–3 frames at 100% zoom.** Silhouette plus 3–4 colors, with a dark outer shade on every frame, lit ones included: with a pale outline on one frame in two, the shape blinks out on light maps. Around thin pale spikes use a mid grey, since the sprites' black swallows them. Sizes, outline included: head 7–11 art px, impact 13–17, launch about 7, or just wider than the part it plays around.
- **White means "hit".** Reserve pure white for the target's hit flash and the impact core. Keep the flash light (`HIT_FLASH_ALPHA` 0.3, 50 ms): the impact art carries the hit. A launch cue uses the type color at its center, stays small, and plays just inside the edge of the caster's visible pixels: a white or centered burst reads as the caster being hit.
- **The hit sprite matches the type.** A projectile draws its own impact; the `hitSprite` shows on melee hits and non-projectile damage. Every `HitSprite` is its type's pixel-art impact.
- **Palette from the game first.** Sample the type's synergy icon and existing attack and ability sprites (dump frames to raw RGBA with ffmpeg, count opaque colors per folder); for a family, sample its `Normal` frames, since its atlas also holds the shiny ones. Then preview the grids on a dark and a light background before wiring them.
- **Each type moves its own way.** Types that share a hue differ in motion and shape; see [type-catalog.md](type-catalog.md).

## Workflow

1. **Understand.**
   - Resolve the name to its `Pkm` key and full family (`app/types/enum/Pokemon.ts`, `app/models/precomputed/`), cross-checked against `PokemonAnimations`. One family shares one `projectile`; reworking a type changes every Pokemon that uses it.
   - Read each member's attack animation (`attack` in `PokemonAnimations`, delays in `app/public/src/assets/pokemons/delays.json`).
   - Capture the current attack frame by frame in the viewer before judging it.
   - Bulbapedia species pages can inspire silhouette and palette; never copy art.
2. **Propose and wait for approval.** Put the proposal in the question itself: the type base reused or changed, each beat (size in art px, palette, frame count and duration, motion), where the launch cue sits (for a family variant, on the part that fires when the reference shows one, such as a cannon, a mouth or antlers: that needs an `origin`, since the default launch sits level with the target), what the impact and the melee `HitSprite` are, and which motion sets it apart from types of similar hue. Attach a mockup of the beats drawn at ×2 on a viewer capture. Ask independent choices (trajectory, charge) as separate questions, each with your recommendation and its reason; when two trajectories fit, show both on the same frames.
3. **Implement.**
   - Draw grids in ASCII first. Count columns: every row of every frame has the same width.
   - Keep the impact under ~200 ms. Never delay damage for a visual.
   - Add a new type's module to `pixel-art-grid.test.ts`'s `arts` array.
   - In the highest `patch-X.Y.md` of `app/public/dist/client/changelog`, add one line for a change players would notice, unless an existing line already covers it ("New ranged auto attack visuals for every synergy" covers a type rework in that patch).
4. **Verify in the viewer.**
   - Caster `(3,3)`, a Custom target 2 cells away, plus one vertical shot from behind; a few ATK tiers (`#preview-atk`).
   - Seek with **Jump to (ms)** every 17 ms across launch, flight and impact; build ffmpeg contact sheets. Judge readability on 100% frames.
   - Before reporting, hold each beat against the user's own words (a "white" ball reads white on every frame) and fix the weakest one yourself instead of waiting to be asked what could be better.
   - Zoom ×6–8 with `flags=neighbor`: every effect pixel is a 2×2 block (at ×2) aligned with the sprites, and nothing rotated.
   - Preview on a dark, a light and, for greens, a grass map.
   - When touching the shared path, check a melee Pokemon too: it lunges and shows its hit, with no projectile.
5. **Ask for a real battle check** whenever the battle path changed ([battle-path.md](battle-path.md#what-only-a-real-battle-shows)).
6. **Iterate** on what the user names; keep approved beats. When the user says a shape reads as something else, replace it and add the rejected idea to [type-catalog.md](type-catalog.md#rejected-do-not-re-propose), or to [family-variants.md](family-variants.md#rejected-do-not-re-propose) for a family.

## Checks and report

- `npm run typecheck`, `./node_modules/.bin/biome check --write <files>`, `npx tsx --test app/public/src/game/components/auto-attack-projectiles/*.test.ts`, and `npm run check-auto-attack-range` when `projectile` assignments change.
- Add no unit tests for display code (renderers, rasterizing, art geometry): verify it in the viewer.
- Report code checks, viewer checks and battle checks separately, and say what was not verified, especially what only a real battle shows.

## Keeping this skill efficient

When a session teaches something worth keeping, update the skill once the user's feedback has settled:

- **Edit the files in `.claude/skills/auto-attack-rework/`** (tracked in git).
- **Amend before adding.** Search the skill for the topic and rewrite the existing bullet rather than appending a near-duplicate. A type's line in the catalog is rewritten, not extended with history.
- **Write a rule, not a story.** An imperative, its reason if not obvious, at most one example. A rejected idea goes in one line under "Rejected, do not re-propose".
- **Put it where the routing table sends it.** `SKILL.md` only takes rules that apply to every session.
- **Delete what is obsolete**: rules now enforced by code or tests, renamed identifiers, removed files.
- **Stay within budget.** `SKILL.md` under 1,400 words, each reference under 1,800. Check with `wc -w .claude/skills/auto-attack-rework/*.md`.
