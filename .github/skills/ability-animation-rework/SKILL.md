---
name: ability-animation-rework
description: Design, implement, and visually validate Pokemon ability animation reworks using the game's Phaser rendering system. Use when creating or improving an ability's visual effects, including sprite-based or procedural animations.
argument-hint: "[ability] [visual direction or reference]"
---

# Ability animation rework

The workflow has five steps: understand, propose, implement, verify, iterate. This file holds the rules that apply to every rework. Read the reference that matches the step you are on:

| Reference | Read when |
| --- | --- |
| [reference-analysis.md](reference-analysis.md) | Locating and analyzing the user's videos, gifs and screenshots. |
| [targeting.md](targeting.md) | Tracing the server strategy, broadcasts, affected cells, team effects, lines, multi-shot and resource changes. |
| [helpers.md](helpers.md) | Choosing or extracting shared helpers, and organizing files. |
| [feedback.md](feedback.md) | Writing the proposal and interpreting later feedback. |
| [visual-effects.md](visual-effects.md) | Materials, silhouettes, projectiles, water, smoke, terrain, healing, role-specific resizing. |
| [rendering.md](rendering.md) | Anchors, depth, battlefield context, masks, sprite layers, lifecycle and performance. |
| [verification.md](verification.md) | Code checks, preview procedure, iterating against the reference. |
| [sprite-viewer.md](sprite-viewer.md) | Driving the sprite viewer with Playwright. |

## 1. Understand the effect

1. **References.** Find and analyze the user's material ([reference-analysis.md](reference-analysis.md)). Compare all variants with same-rate overviews, then sample one representative clip densely. Form a phase-by-phase breakdown (caster, travel or sweep, contact, dissipation) with silhouette, material, size relative to the Pokemon, layer order and motion. Video gives motion and timing; frames give shape and material.
2. **Gameplay.** Resolve the name to its `Ability` key (check the locale: French **Détrempage** is `SOAK`), list the Pokemon that actually use it, and read the strategy and its broadcast ([targeting.md](targeting.md)). Note what the server does beyond the main-series move: `SOAK` also restores 10 PP to every ally, caster included, which no reference shows. Determine the actually affected cells and whether damage is immediate. Also find every other event that plays the same animation: a passive that replays it (`WATER_SPRING` with `MUD_BUBBLE`) may need a lighter variant.
3. **Current rendering.** Find the registry entry in `abilities-animations.ts` and its implementation. Inspect the current sprite's frames; it may be unrelated to the move. Search for other users of the sprite, texture or helper so the rework does not change them. Check battlefield context (maps, weather, status overlays, shadows, HUD; see [rendering.md](rendering.md)).
4. **Shared logic.** Check [helpers.md](helpers.md) and `animations/helpers.ts` for the operations you need (cell lists, Pokemon lookup, shadow and body anchors, procedural lifecycle, tint overlays, puffs, ground ratio, beams) before writing local code, and note duplicated code in other animations that should become a helper.
5. Ground-plane halos, ripples, waves and dome footprints use `GROUND_EFFECT_HEIGHT_RATIO` (0.50).

## 2. Propose before implementing

- Ask for approval with the actual visual sequence in the question itself (the user may see only the dialog): phases with timing, colors, layers, area and targeting, plus any broadcast change. Start lean: no decorative layer the reference or the request doesn't show. Put independent decisions in separate questions (main sequence, a cue for a game-specific mechanic, what to do with a now-unused asset) and recommend one option in each.
- A heal or buff ability needs a visible recovery cue in the first proposal, drawn from the ability's own material.
- Wait for approval before editing. Never delay damage, heals or other gameplay to fit a visual without explicit approval; with immediate gameplay, the visual starts at cast time.
- For later feedback, apply explicit narrow adjustments directly and ask when the affected layer or scope is ambiguous. See [feedback.md](feedback.md) for revision patterns.

## 3. Implement

- One file per ability in `animations/<ability-name>.ts`, exported from `animations/index.ts` and mapped in `abilities-animations.ts` (wiring only). See [helpers.md](helpers.md#code-organization) for shared configuration and preview durations.
- Server changes stay minimal and preserve gameplay order and values. When the visual needs authoritative cells (victims, affected allies), suppress the default event with `super.process(..., true)` and broadcast once with `data`, the original target cell and crit-adjusted AP. Report only the units actually affected ([targeting.md](targeting.md)).
- Board positions come from `transformEntityCoordinates` with `flip`. Find Pokemon with `findPokemonAt`, and get their ground and body points with `getPokemonGroundPoint` or `getPokemonAnchors`, always passing the transformed cell as fallback. Choose depths deliberately ([rendering.md](rendering.md)).
- Draw procedural layers through `addProceduralEffect` with precomputed randomness. It registers a single owner in `scene.abilitiesVfxGroup`, which stops the tween and destroys the other layers and `companions` (including tint overlays attached to Pokemon containers). Use `clamp01` for 0–1 fades and phase progress.
- Extract a helper when the same logic exists in another animation, switch the existing callers, and preview them.
- Preserve unrelated mappings, assets, sounds and gameplay unless asked.
- Add one line under `# Changes to Pokemon & Abilities` in the upcoming patch notes (the highest `patch-X.Y.md` in `app/public/dist/client/changelog`), using the English ability name and the line of the first Pokemon that uses it: `- New visual animation for Hex (Litwick line)`. If the rework also changed gameplay or the broadcast in a way players notice, describe that in the same line. Skip it if the ability already has an entry in that file.

## 4. Verify

- Run `npx @biomejs/biome check --write <changed files>`, check with `git diff --stat` that only your lines changed, and run `npm run typecheck`. No new automated tests unless requested.
- Preview in the sprite viewer ([verification.md](verification.md), [sprite-viewer.md](sprite-viewer.md)): confirm the served bundle has the change, select the Pokemon by `Pkm` value, use a textured map (`BarrenValley`) at 100%, and capture each phase plus a frame after completion. Test the representative, dense and empty payloads, the flipped board, and every consumer of an extracted helper.
- Report code checks, viewer checks and real battle checks separately, and list what was not verified (actual battle, server reload, mid-cast clearing, simultaneous casts).

## 5. Iterate

- Compare each phase with the reference at equivalent progress, not just with the previous version. After the first preview, name the weak points you saw (a pour reading as light rain, an obscured target, competing layers) and fix them within the approved direction or propose ranked fixes.
- Change only what feedback names; keep approved phases, colors, timing and targeting ([feedback.md](feedback.md)).
- Leave the viewer on the reworked Pokemon in **Ability** mode with a useful scenario playing, and delete temporary frames.
