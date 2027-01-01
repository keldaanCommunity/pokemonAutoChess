---
name: ability-animation-rework
description: Design, implement, and visually validate Pokemon ability animation reworks using the game's Phaser rendering system. Use when creating or improving an ability's visual effects, including sprite-based or procedural animations.
argument-hint: "[ability] [visual direction or reference]"
---

# Ability animation rework

Five steps: understand, propose, implement, verify, iterate. This file holds the rules for every rework. Read a reference file only when its row applies:

| Read | When |
| --- | --- |
| [reference-analysis.md](reference-analysis.md) | Analyzing the user's videos, gifs and screenshots. |
| [targeting.md](targeting.md) | Tracing the strategy and broadcast; per-victim, line, area, team or resource payloads. |
| [helpers.md](helpers.md) | Picking a shared helper, reusing a sprite, extracting code, file organization. |
| [feedback.md](feedback.md) | Writing the proposal, timing versus damage, reading feedback. |
| [visual-basics.md](visual-basics.md) | Always before drawing: readable sizes, palettes, ground ratio, resizing, Phaser pitfalls. |
| [effects-travel-impact.md](effects-travel-impact.md) | Projectiles, strikes, held weapons, contact bursts. |
| [effects-area.md](effects-area.md) | Beams, sweeps, spreading fronts, terrain, falling water, smoke. |
| [effects-caster.md](effects-caster.md) | Caster cues, rings and halos, buffs and heals. |
| [rendering.md](rendering.md) | Anchors, depth, masks, layers inside Pokemon containers, lifecycle, performance. |
| [verification.md](verification.md) | Code checks, local tooling, cloud sessions, what to preview, reporting. |
| [viewer.md](viewer.md) | Driving the sprite viewer, an outdated server bundle, stills or a video of an ability, a real battle. |
| [viewer-scenarios.md](viewer-scenarios.md) | Viewer setups for beams, payloads, forms, orientation, movement, recasts. |

## 1. Understand the effect

1. **References** ([reference-analysis.md](reference-analysis.md)). Compare all variants at the same sampling rate, then sample one clip densely. Break it into phases (caster, travel or sweep, contact, dissipation) with silhouette, material, size relative to the Pokemon, layer order and motion.
2. **Gameplay** ([targeting.md](targeting.md)). Resolve the name to its `Ability` key through the locale, list the Pokemon that use it, read the strategy and broadcast, find the affected cells and whether damage is immediate, note what the server adds to the main-series move, and find every other event that replays the animation.
3. **Current rendering.** Find the registry entry in `abilities-animations.ts` and tile the current sprite's frames: it may be unrelated to the move, or the part the user wants to keep. Find every other user of that sprite or helper. Tile each caster's ability sprite frames and note their timing ([feedback.md](feedback.md#timing-and-gameplay)): strikes or effects the sprite draws itself set the contact times and replace a procedural caster cue, a hop leaves the caster airborne at the default contact time, and a `Swing` carries it off its cell ([effects-caster.md](effects-caster.md#caster-cues)). Check battlefield context ([rendering.md](rendering.md#battlefield-context-and-depth)).
4. **Shared logic.** Look up the operations you need in [helpers.md](helpers.md) before writing local code, and note duplicates worth extracting.

## 2. Propose before implementing

- Ask for approval with the actual sequence in the question itself (the user may see only the dialog): phases with timing, colors, layers, area, targeting and any broadcast change. Start lean. Put independent decisions in separate questions and recommend one option each ([feedback.md](feedback.md)).
- With immediate gameplay, the visual starts at the cast and its contact lands about 300 ms later. Never delay damage, heals or status for a visual without explicit approval.
- A heal or buff shows its recovery in the first proposal, drawn from the ability's own material.
- Wait for approval before editing.

## 3. Implement

- One file per ability, `animations/<ability-name>.ts`, exported from `animations/index.ts` and mapped in `abilities-animations.ts` (wiring only).
- Server changes stay minimal. When the visual needs authoritative cells, suppress the default event with `super.process(..., true)` and broadcast once with `data`, the original target cell and crit-adjusted AP.
- Positions come from `transformEntityCoordinates` with `flip`; Pokemon from `findPokemonAt`; ground and body points from `getPokemonAnchors` with the transformed cell as fallback. Contacts land on the target's shadow center.
- Draw through `addProceduralEffect` with precomputed randomness; sprites and tint overlays go in its `companions`. Use `clamp01` for fades and phase progress. Choose depths from `depths.ts` deliberately.
- Preserve unrelated mappings, assets, sounds and gameplay.
- Add one line under `# Animations` in the highest `patch-X.Y.md` of `app/public/dist/client/changelog` (`- New visual animation for Hex (Litwick line)`), unless the ability already has one. Add to it only what changes for the player (who is hit, when, what a cue tells), never a description of the visual. An approved gameplay change gets its own line, under `# Bugfix` when it makes the code match the description.

## 4. Verify

- `./node_modules/.bin/biome check --write <files>`, `git diff --stat`, `./node_modules/.bin/tsc --noEmit` ([verification.md](verification.md)). No new automated tests unless asked.
- Preview in the viewer ([viewer.md](viewer.md)): served bundle confirmed, `BarrenValley`, 100% zoom, the caster facing its target (`#sprite-viewer-orientation`; a Custom target does not turn it), each phase plus a frame after completion, representative, dense and empty payloads, both flips. When the caster's sprite strikes, its strike frame and the procedural contact appear in the same 60 Hz frame, at default speed and at `#preview-speed` 300.
- Then record a [real battle](viewer.md#real-battle): simultaneous casts, a moving caster, a tall enemy, a recast during a long effect.
- Before showing the user anything, list what you would answer to "what could be better?" and fix it: a layer you could not see at 100%, a shape that keeps the same outline for 100 ms, a unit hidden at its contact (check the smallest one), two phases overlapping when the caster targets itself. Tone down whatever floods the board, at the densest payload and at the busiest instant ([effects-area.md](effects-area.md#spreading-fronts)): too much for the ability's rarity is a defect to fix, not a weak point to report.
- Report code checks, viewer checks and battle checks separately, with what was not verified.

## 5. Iterate

- Compare each phase with the reference at equivalent progress. After the first preview, name the weak points you saw in that report, as defects with a fix rather than values the user may tune, and fix them within the approved direction or propose ranked fixes.
- Change only what feedback names; keep approved phases, colors, timing and targeting. Feedback on the contact still re-checks its sync with the caster's strike frame.
- Leave the viewer playing the reworked Pokemon in **Ability** mode on its fullest scenario (the widest spread a chaining or multi-target cast can reach), and delete temporary frames.

## Keeping this skill efficient

When a session teaches something worth keeping, update the skill once the user's feedback on the rework has settled (an example pointing to a layer later reverted goes stale), following these rules:

- **Edit the files in `.claude/skills/ability-animation-rework/`** (tracked in git).
- **Amend before adding.** Search the skill for the topic first and rewrite the existing bullet rather than appending a near-duplicate.
- **Write a rule, not a story.** An imperative, the reason if it is not obvious, and at most one ability in parentheses as an example. No "X was approved then removed" narratives, no session history.
- **Put it where the routing table sends that topic.** `SKILL.md` only takes rules that apply to every rework. If no file fits, add a section to the closest one and its row in the table.
- **Keep only what recurs.** A one-off user preference, a machine hiccup or a fact about one ability that no other rework needs goes to memory or nowhere.
- **Delete what is obsolete**: rules now enforced by a helper, workarounds for fixed bugs, examples whose file was renamed.
- **Scripts count too.** Write a throwaway one in the scratchpad. Add it to `scripts/` only once a second session needed it, as an option of an existing script when possible, and remove one that recent reworks no longer use.
- **Stay within budget.** `SKILL.md` under 1,400 words, each reference under 1,800 words. Check with `wc -w .claude/skills/ability-animation-rework/*.md`. Over budget, merge or prune first; split by topic only if every rule is still needed, and update the table.
