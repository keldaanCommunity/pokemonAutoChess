# Verification

Read alongside **Verify and iterate** in `SKILL.md`. Viewer mechanics are in `sprite-viewer.md`.

## Code checks

- Run `npx @biomejs/biome check --write <changed files>` and `npm run typecheck`. The "configuration schema version does not match" notice is unrelated noise. `--write` reformats files: run `git diff --stat` afterwards to confirm only your own lines changed, and re-read a file before editing it again.
- Do not write automated tests for animation reworks unless asked. Use existing tests and focused checks for broadcasts, targeting, clipping, affected and unaffected cells, board edges and flip.
- When changing broadcasts or extracting shared timing, a focused in-memory strategy check can verify phase counts, timing, payloads and unchanged damage or resource gains:
  - delayed target-centered attack: movement, current occupants, allies, cells outside the area;
  - resource steals: normal transfer, no available PP, item-blocked loss, independently blocked loss and gain, amount limits, cast cost, counters and crit-adjusted AP;
  - approved damage delay: no damage before firing, current line occupants, allies and off-line exclusions, copied ability keys, negative endpoints, empty hit list;
  - geometry refactor: endpoints and ordered affected cells against the original calculation, not just the rendered direction.
- If typecheck fails, determine whether diagnostics touch changed code; leave unrelated baseline errors and report their location.
- Report code checks separately from previews, and say whether the running server picked up server-side changes: the viewer only exercises the client.
- If a rebase or staged changes are involved, preserve the user's index and report any fix left unstaged or new file left untracked; a working-tree check does not validate the staged snapshot.

## Preview procedure

1. Reuse a live viewer page if one exists; otherwise confirm the app URL from the running task and open `/sprite-viewer`. If a shared page ID returns `Page not found`, open the confirmed URL again and use the new ID. Confirm the served bundle contains your change (see `sprite-viewer.md`), reload if the watcher replaced the script, wait for assets, and re-verify the selected Pokemon and mode after any reload.
2. If no client is running, inspect the startup task before starting anything and ask the user to start it when it touches shared services (`npm run dev` boots the lobby, cron jobs and the Mongo connection from `MONGO_URI`; `esbuild.js` deletes old hashed client files and rewrites the built index). Recheck the known viewer URL right before preparing an isolated preview. Prefer a running instance or an isolated client bundle in temporary storage served through a local read-only proxy to existing assets. Never kill an existing process to free a port; clean up only your own files and processes.
3. Select a Pokemon that has the ability, **Ability** mode, relevant orientations and a textured map such as `BarrenValley` as well as the plain background: the flat default hid washed-out colors and alpha steps that textured ground exposed. Make sure the caster and every target are inside the visible canvas before concluding an effect is missing; narrow viewports clip units.
4. Make `DebugScene.previewDuration` exceed the whole sequence (movement waits, staggered cues, fade, one cleanup frame). Schedule delayed follow-up hits in `DebugScene` with the server's timing and data. Any extra per-phase target list must also create deduplicated substitute sprites.
5. Seek and pause at each phase, confirm the elapsed readout, and capture: start, intermediate progress, impact or recovery, fade, and a frame after nominal completion with nothing left. For a sprite-backed layer, inspect emergence, full silhouette, frame transitions, fade and overlap. For outward-fanning particles, compare the start of the fade with the last visible frame. For repeated strikes, inspect first, intermediate and final arrivals and any persistent caster halo.
6. Judge at 100% zoom. The fit-board canvas is small (about 716 px wide for the whole board), so make detail crops with ffmpeg (`crop=...,scale=...:flags=neighbor`) from canvas screenshots, but base readability judgments on the unscaled frame. A first downpour with 14 drops of 3 px read as light rain at that scale; density and stroke width are usually the fix.
7. Data-driven effects: test the representative payload, a dense payload, the empty list and an absent field. For team cues, include the caster cell when the server includes it. Test center and edge casts and both flipped views.
8. Clear the ability group mid-cast and check that nothing reappears; do not seek or replay for this, since they start a new cast. Note it as not done if the scene is not reachable.
9. After a shared-helper extraction, preview every consumer.
10. Leave the viewer on the reworked Pokemon in **Ability** mode with a useful scenario applied and playback running. Delete temporary frames.

## Iterating against the reference

- Compare motion and phase order with video samples, allowing for approved gameplay and timing differences, and appearance with screenshots or full-size key frames at equivalent phases (not equal timestamps or zoom). Check the defining silhouette, material, effect-to-Pokemon proportions and layer order before adding detail.
- Inspect each repeated projectile in flight as well as at contact: a strong caster effect or bright impact must not hide an unrecognizable traveling object. When feedback reveals a missed feature, revisit the source frames before inventing a decorative layer.
- For textured or randomized impacts, inspect several casts plus contact and dissipation at normal zoom; compare the center with the target once the effect clears, in both flipped views. For layered target impacts, check one target and maximum density.
- Ground geometry uses the `0.50` ratio. Compare alternatives only when the user requests an exception, with a fixed setup. If timing differs from the previous version, compare the same absolute time and the same normalized progress; keep gameplay timing unchanged unless approved.
- Movement-synchronized animations need an actual battle or a simulated movement preview with the real `PokemonSprite` and movement manager; check missing targets, negative projected endpoints, simultaneous effects, completion and cleanup during playback.
- The viewer does not verify server events, authoritative targets, server movement or battle layering. When relevant, preview an actual battle with representative weather and maps, including flipped and edge casts, or an isolated Phaser preview using the real implementation, assets, transforms and weather. Report which checks ran and which did not; do not claim visual fidelity from typechecking or a single contact sheet.
