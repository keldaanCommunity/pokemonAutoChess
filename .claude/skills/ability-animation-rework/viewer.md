# Driving the sprite viewer

How to open, set up, seek and capture the viewer at `http://localhost:9000/sprite-viewer`, and how to record a [real battle](#real-battle). What to check is in [verification.md](verification.md); setups for particular effects are in [viewer-scenarios.md](viewer-scenarios.md).

## Browser access

- Claude Code drives Chrome through the Playwright MCP tool `mcp__playwright__browser_run_code_unsafe` with `async (page) => { ... }`. In VS Code Copilot sessions, the same snippets run through `runPlaywrightCode` on the shared page; if a call returns a `deferredResultId`, call it again with the same `pageId` and no code.
- The MCP's tools load only at session start. If it is not connected, take stills with [record-ability.mjs](#stills-and-videos); for anything else (mid-cast clear, live values), run the same snippets headless from a Node script in the scratchpad that requires `playwright` from the npx cache (`%LOCALAPPDATA%\npm-cache\_npx\*\node_modules\playwright`) and calls `chromium.launch({ channel: 'chrome', headless: true })`. Say in the report that the user's own tab was not touched.
- Never call `page.setViewportSize` in the MCP browser: the user shares that window, and the emulated size leaves a grey band beside the page that survives refreshes. Capture at the window's size and read crop coordinates from the canvas `boundingBox()`.
- If `#preview-ready` never appears after a reload, check `page.url()`: the tab can fall back to `about:blank`; `goto` the viewer again.
- `net::ERR_ABORTED` on `goto` usually means the dev server is down. Probe with `Invoke-WebRequest http://localhost:9000/sprite-viewer -UseBasicParsing` and ask the user to run `npm run dev` or `docker compose watch`; never start it yourself (it boots shared services, see [verification.md](verification.md#preview-procedure)).
- The run-code sandbox has no `require` (no `fs`), and its `filename` parameter refuses files outside the repo: pass scripts inline through `code`; `screenshot({ path })` creates missing folders.

## Served bundle

- Before previewing, confirm the served script contains an edit of every changed file: a recreated container keeps only those saved since (save the others again). The dev build writes it unminified to `app/public/dist/client/index-<hash>.js` (one line-heavy 20 MB file; `curl` the index to confirm the hash). Read it with `node -e` and `includes`/`indexOf` rather than `grep -o` with wide context, which fails on it. Esbuild suffixes colliding top-level names (`GOLD` becomes `GOLD2`, `target` becomes `target3`) and writes enum members as `["HEAVY_SLAM" /* HEAVY_SLAM */]`, so search a string or a constant with a regex allowing a digit suffix (`/HARDENED_RADIUS\d* = 2/`); a miss on `Ability.X`, a bare name or a comment (stripped from the bundle) proves nothing. If the watcher replaced the script meanwhile, re-list the folder; poll a few seconds after saving before calling it stale.
- The `app` container of `docker-compose.yaml` also answers on port 9000: it receives saved files, translations and changelog included, only while `docker compose watch` runs, and never the assets or the rest of `public/dist`. The bundle does not hold the texts: before saying one is up to date, read the served `/locales/en/translation.json`.
- Still stale after 30 s: do not wait for the user. Run `node .claude/skills/ability-animation-rework/scripts/serve-preview.mjs` in a background command of its own (a `wait` in the same shell would never return) and use `http://127.0.0.1:9124`: it bundles the working tree in memory, rebuilds on save, and takes assets and tilemaps from the running server (`--assets <url>`). Stop it at the end, and tell the user what to start to see the change themselves.
- An open page keeps its old script through `#preview-replay`: reload it after each rebuild and set the controls again.

## Setup

- Load a whole scenario in one `goto` instead of setting the controls: `/sprite-viewer?preview=` + `encodeURIComponent(JSON.stringify(scenario))`, with every field of `PreviewScenario` (`preview-scenario.ts`) that has no `?`: `{ pokemon, orientation: "7", animation: "Ability", shiny: false, caster, targetMode: "none", customTarget, flip: false, map: "BarrenValley", weather: "NEUTRAL", data }`, plus `speed`, `status` or `dash` when needed. Reload that link after each rebuild; only `#preview-loop` is not restored. The controls below change one page.
- Select the Pokemon by option value, its `Pkm` key: `page.selectOption('select >> nth=0', 'DELPHOX')`. Labels are translated and not unique. List values with `locator('option').evaluateAll(o => o.map(x => x.value + '|' + x.textContent))`.
- Then `#sprite-viewer-anim-type` → `Ability`, `#preview-map` → a dungeon id such as `BarrenValley`, and `#preview-flip` (read `isChecked()` before toggling with `press('Space')`).
- `#sprite-viewer-orientation` sets the caster's facing (`Orientation` `"0"`–`"7"`). The viewer never turns the caster toward the target: set the facing yourself when the effect depends on it.
- Positions are `<select>`s: `#preview-caster-x/-y`, `#preview-target-mode` (`Custom`, `Auto`, `None`), `#preview-target-x/-y`. Set positions before applying a preset, and reapply it after moving units. Presets: `#preview-preset-target`, `-adjacent` (centered on the target), `-enemies` (centered on the caster), `-allies`, `-none`. Presets do not change the aim point. `#preview-speed` overrides the caster's speed (0–300): check speed-scaled timings at 300.
- The default target is adjacent to the caster, which hides travel: for traveling effects use caster `(2, 1)` and a **Custom** target such as `(4, 3)` or `(5, 4)`.
- Custom payload: open **Ability data (JSON)** only if `#preview-payload` is hidden (clicking an open panel closes it), fill `#preview-payload`, press `#preview-apply`, and confirm in `#preview-applied-data`.
- Wait for `#preview-ready[data-ready="true"]` before seeking or replaying. Without `?preview=` in the URL, a reload resets everything. `#preview-share` then `#preview-share-url` gives the link of the current setup.
- Press buttons with `locator.press('Enter')` when clicks miss.

## Seeking and capturing

- Seek with `#preview-seek-ms`: `fill('750')` then `press('Enter')`. It pauses at the nearest 60 Hz frame. Check the input's `max` first, wait about 400 ms, and read `#preview-elapsed` to confirm the time. Use `#preview-step` for one-frame moves.
- Capture `page.locator('#preview-stage canvas').screenshot({ path })` into a new scratchpad subfolder per run, one file per phase, in a single call. Tile tight crops at native scale with ffmpeg (`crop=W:H:X:Y`, `xstack` or `hstack`, `drawtext` with `fontfile='C\:/Windows/Fonts/arialbd.ttf'` for timestamps) and `Read` one sheet per iteration: image tokens grow with pixels, and a 2x enlargement costs four times as much. Pick only the key instants (each contact, one mid-fade, one after completion), and enlarge (`scale=...:flags=neighbor`) only a single diagnostic crop.
- **Fit board** is on by default; confirm `#preview-zoom-level` reads 100%. Even at 100%, a small window shrinks the canvas below its 864×912 backing and element screenshots come out resampled: for pixel-grid checks, set the canvas's inline `width`/`height` to `864px`/`912px` (`maxWidth`/`maxHeight` `none`) around the captures, then clear them. Zoom with `#preview-zoom-in/-out` only to diagnose, and make sure a zoomed stage still shows the whole effect.
- Effects using browser timers outside the Phaser clock may not match the elapsed time.
- `#preview-elapsed` runs about one 60 Hz frame ahead of a cast tween's clock: a contact at 90 ms first shows at 117 ms. To check which caster frame shows, read `pokemonSprite.sprite.anims.currentFrame` through the `DebugSceneContainer` fiber ref ([viewer-scenarios.md](viewer-scenarios.md#movement)) rather than judging crops of a moving sprite.
- When done, resume with `getByRole('button', { name: 'Resume', exact: true }).press('Enter')` while **Ability** is still selected, check `#preview-loop` (off after a reload, and the preview then stops at its end), then press `#preview-replay`, so the page is left playing on the reworked Pokemon. Delete the capture folder by its absolute path.
- Console noise `WebGL: INVALID_VALUE: texImage2D: bad image data` and a single 404 are pre-existing.

## Stills and videos

[scripts/record-ability.mjs](scripts/record-ability.mjs) records one cast per Pokemon, one after the other on the same map, cropped to the units: a 60 fps mp4 to present an ability (needs ffmpeg), or with `--times` a single png of labeled stills to check it. It needs a server and runs its own headless Chrome, so the user's tab is not touched.

```sh
node .claude/skills/ability-animation-rework/scripts/record-ability.mjs --pokemon "SOBBLE,DRIZZILE,INTELEON" --caster "1,3" --target "6,3" --targets "3,3;4,3;5,3;6,3" --out ".claude/reports/snipe-shot.mp4"
```

- **Stills**: `--times "83,167,183,300,317,1067" --out sheet.png`, in ms after the cast. Around a contact or a handoff between two phases, take consecutive frames (17 ms apart): an empty, doubled or late frame shows nowhere else.
- Quote every list: PowerShell splits on `,` and `;`.
- **Keep it at 100% zoom**: never enlarge the file.
- Presentation video: one file per scene (enemies all around, a crowd) with `--size 864x720`, joined with ffmpeg `concat` and `-c copy`.
- For any other setup (payload fields such as `allies`, `dash`, status, speed, weather, flip), configure the viewer and pass its share link: `--link "<#preview-share-url>"`. The other options override it, so one link can record a whole family with `--pokemon`.
- Other options: `--host` (default `http://localhost:9000`), `--orientation` (default `2`, right), `--map` (default `BarrenValley`), `--lead` before each cast and `--seconds` in all, lead included (default 0.6 and 2.1: at least lead + effect + 0.5), `--size 664x216` when an effect leaves the automatic crop, `--force` to replace a file.
- Check it before delivering: tile a few frames of each cast, its end included. A cast with no effect on the units usually means the wrong payload field.
- It advances the game loop itself, one 60 Hz frame at a time, so it shows exact timings, but says nothing about performance.

## Real battle

[scripts/record-battle.mjs](scripts/record-battle.mjs) makes two chosen boards fight in the real game and records it in about a minute: a video of the board, a sheet of stills per cast of the first Pokemon's ability (`battle-1.png`, ...) and a json of every ability event and unit state. It needs Docker, the images of `docker compose build` and ffmpeg. The game runs in a copy of its own, built from the working tree on ports 19000 and 19099 and removed at the end: the user's containers are not touched.

```sh
node .claude/skills/ability-animation-rework/scripts/record-battle.mjs --team "TERRAKION@3,3+MAX_ELIXIR+AQUA_EGG;VIRIZION@5,3" --enemies "GRAVELER@4,3;MACHOKE@5,2" --out ".claude/reports/battle.mp4"
```

- A Pokemon is `PKM@x,y+ITEM+ITEM` (`Pkm` and `Item` keys), on its own side: x 0–7, y 1–3, where 3 is the front row of both sides.
- Options: `--times` of the stills in ms after each cast (default `100,300,600`), `--ability` to watch another one, `--seconds` of fight (default 30), `--view enemies` for the other player's screen, `--stage` (default 4, a duel), `--force`.
- Side, map and weather are random: the report gives the map and whether the view is flipped (`--view enemies` shows the other one). Many regions tint the Pokemon but not the effects: to judge or present colors, run again until the tint is near white.
- Steer the fight with the boards: a caster with `AQUA_EGG+MAX_ELIXIR` behind two sturdy allies, against six sturdy enemies, casts 3 or 4 times in 20 s; `MAX_ELIXIR` refills the PP one second after the first cast (a recast during the effect), ranged enemies in the back row make a melee caster walk, several casters overlap their effects.
- The report lists each cast with its payload and the units it damaged. It runs in real time (run nothing heavy meanwhile) and gives the frame rate and the longest gaps, to be trimmed out of a video; a fight frozen by the computer going to sleep is refused: run it again.
- `"User not found" is not valid JSON` at sign-up is pre-existing.
