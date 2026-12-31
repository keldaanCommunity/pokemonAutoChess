# Verification

What to check after implementing. How to drive the viewer is in [viewer.md](viewer.md).

## Code checks

- Run `./node_modules/.bin/biome check --write <changed files>` and `./node_modules/.bin/tsc --noEmit`, not `npx` (it can stall on a registry check). The "configuration schema version does not match" notice is noise. `--write` reformats: run `git diff --stat` to confirm only your lines changed and re-read a file before editing it again.
- If typecheck fails, separate diagnostics in changed code from baseline errors and report the latter's location.
- No new automated tests for animation reworks unless asked. When the strategy file changes, run the full suite (`npm test`, or its command split in three parallel `--test-shard=i/3` runs, about 30 s; a hand-made file list must exclude `node_modules`) and, from a scratchpad script, cast the version of `git show HEAD:<file>` (imports rewritten relative to the scratchpad) and the new one in the same `createTestBattle` under `seededRandom`: same unit states, one event, the expected payload. When broadcasts or shared timing change, a focused in-memory strategy check can confirm phase counts, payloads and unchanged damage or resource gains: moving targets and current occupants for delayed area attacks; transfer, blocked loss or gain and caps for resource steals; no early damage and copied ability keys for approved delays; endpoints and ordered cells against the original for geometry refactors.
- If the index has staged changes or a rebase is involved, preserve it and report anything left unstaged or untracked.

## Tooling on this machine

- `python` has Pillow: use it to crop atlas frames, count opaque colors and tile sheets, and keep `ffmpeg`/`ffprobe` for video. Scripted multi-replacement edits work with `open(..., newline='')` to keep LF; assert each old text occurs once, and keep a long script in a scratchpad file, so a failed assertion costs a one-line fix. Chain the capture to its success (`set -e`) and delete the old sheet first, or you judge the previous version.
- A long ffmpeg filter graph goes in a file read with `-/filter_complex <file>`; this ffmpeg rejects `-filter_complex_script`.
- Keep `app/public/dist` out of searches (Grep tool with a `!**/dist/**` glob); its bundles turn a recursive grep into minutes of output.
- Put generated files in a new scratchpad subfolder per run and delete it by its literal absolute path, in a command of its own: the safety check refuses a relative glob (`rm -rf cap/*`) or a path starting with a shell variable, along with everything chained to it.

## In a cloud session

- `npm ci`, `tsc`, `biome` and the tests need `PATH=/opt/node24/bin:$PATH`; the recording scripts need `/opt/node22/bin`, the only one with Playwright.
- Nobody else runs a server there, so start it yourself. Docker works but its daemon is not running and stops between turns: check `docker info` and port 9000 before each batch, then `setsid dockerd` and `docker compose up -d --no-build`. `docker compose build` fails where `deb.debian.org` is blocked: build the `pokemonautochess-app` image from a scratchpad Dockerfile that copies the installed `node_modules` and `app/`.
- Rendering is in software: the viewer's recordings stay exact, but a real battle gives 1 to 5 images/s, enough for layering and overlaps, not for motion. Stop the compose `app` container meanwhile, and say so in the report.
- A reference site refused by the network policy can be added to the environment, with the user's approval.

## Preview procedure

1. Use the running client, or [serve-preview.mjs](viewer.md#served-bundle) when its bundle is old. If none answers, ask the user to start it (except [in a cloud session](#in-a-cloud-session)): `npm run dev` boots the lobby, cron jobs and the Mongo connection from `MONGO_URI`, and `esbuild.js` rewrites the built index. Never kill an existing process to free a port; an isolated preview must only touch temporary files.
2. Confirm the served bundle contains the change, then select a Pokemon that has the ability, **Ability** mode, a textured map (`BarrenValley`) and, when colors matter, the plain background too. Make sure caster and targets are inside the canvas.
3. Make `DebugScene.previewDuration` cover the whole sequence (export a `*_DURATION` past the 2000 ms default) and reproduce delayed follow-up events with the server's timing and data.
4. Seek and capture each phase: start, mid-progress, contact or recovery, fade, and one frame after completion with nothing left. For sprite-backed layers, also check emergence, full silhouette and frame transitions.
5. Judge at 100% zoom. Name each layer that does not read at that size and fix it before showing the user (see the minimum sizes in [visual-basics.md](visual-basics.md#readability)).
6. Test the representative, dense and empty payloads, a count of one (draw a lone splinter or mote larger, or it goes unseen), an absent field and the default preset's payload (what the user sees first); center and edge casts; both flipped views; and a horizontal and a diagonal aim for directional effects. For team cues, include the caster cell when the server does. For an effect that outlasts the cast, play a [recast during it](viewer-scenarios.md#recasts-and-follow-up-events).
7. Clear the ability group mid-cast and confirm nothing reappears. In one `page.evaluate`, reach the scene ([viewer-scenarios.md](viewer-scenarios.md#movement)), click `#preview-replay`, wait until `abilitiesVfxGroup.getLength()` is above 0 mid-cast, call `clear(true, true)`, then count the scene's `Graphics` and the caster container's children right away and 250 ms later. The mid-cast count must differ from the idle one: a stopped preview passes silently. Report it as not done if the scene is unreachable.
8. After extracting or changing a shared helper, check its consumers ([helpers.md](helpers.md#reuse-rules), rules 5 and 6).
9. Leave the viewer playing the reworked Pokemon's fullest scenario and delete temporary frames.

## Iterating against the reference

- Compare motion and phase order with video samples and appearance with full-size key frames, at equivalent phase progress rather than equal timestamps. Check silhouette, material, proportions and layer order before adding detail.
- Inspect projectiles in flight as well as at contact: a strong caster effect or bright impact must not mask an unrecognizable traveling object. When feedback reveals a missed feature, revisit the source frames before inventing a layer.
- For randomized impacts, inspect several casts and compare the impact center with the target once the effect has cleared, in both flips.
- If timing changed from the previous version, compare equal absolute time and equal normalized progress.

## Reporting

- The viewer does not exercise server events, authoritative targets, server movement or battle layering: once the look is settled, record a [real battle](viewer.md#real-battle) with simultaneous casts, a caster that moves and, when the server or the timing changed, each event it sends.
- Report code checks, viewer checks and real battle checks separately, and say which cases were not verified, mid-cast clearing included.
