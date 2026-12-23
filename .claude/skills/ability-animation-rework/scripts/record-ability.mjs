// Records an ability in the sprite viewer as a 60 fps mp4 at 100% zoom, one cast per Pokemon.
// Usage and options: see "Recording a video" in ../viewer.md. Needs `npm run dev` and ffmpeg.
import { execSync, spawn } from "node:child_process"
import { existsSync, readdirSync } from "node:fs"
import { createRequire } from "node:module"
import { homedir } from "node:os"
import { join } from "node:path"
import { parseArgs } from "node:util"

const FPS = 60
/** px kept around the caster and its targets, for effects wider than their cells. */
const MARGIN = { x: 184, y: 216 }

const { values: options } = parseArgs({
  options: {
    out: { type: "string" },
    link: { type: "string" },
    pokemon: { type: "string" },
    caster: { type: "string" },
    target: { type: "string" },
    targets: { type: "string" },
    orientation: { type: "string" },
    map: { type: "string" },
    size: { type: "string" },
    lead: { type: "string", default: "0.6" },
    seconds: { type: "string", default: "2.1" },
    host: { type: "string", default: "http://localhost:9000" },
    force: { type: "boolean", default: false }
  }
})

function fail(message) {
  console.error(message)
  process.exit(1)
}

/** "6,3" -> { x: 6, y: 3 } */
function parseCell(text) {
  const [x, y] = text.split(",").map(Number)
  if (!Number.isInteger(x) || !Number.isInteger(y)) fail(`Bad cell: ${text}`)
  return { x, y }
}

function parseSeconds(name) {
  const value = Number(options[name])
  if (!(value >= 0)) fail(`Bad --${name}: ${options[name]}`)
  return Math.round(value * FPS)
}

/** Playwright is not a dependency of the game: use a global install, the MCP's copy or npx's cache. */
function loadPlaywright() {
  const globalRoot = execSync("npm root -g", { encoding: "utf8" }).trim()
  const npxCaches = [
    join(process.env.LOCALAPPDATA ?? homedir(), "npm-cache", "_npx"),
    join(homedir(), ".npm", "_npx")
  ].filter(existsSync)
  const candidates = [
    join(globalRoot, "playwright"),
    join(globalRoot, "@playwright", "mcp", "node_modules", "playwright"),
    ...npxCaches.flatMap((cache) =>
      readdirSync(cache).map((dir) =>
        join(cache, dir, "node_modules", "playwright")
      )
    )
  ]
  const found = candidates.find(existsSync)
  if (!found) fail("Playwright not found: run `npm i -g playwright`.")
  return createRequire(import.meta.url)(found)
}

function buildScenario() {
  const encoded =
    options.link && new URL(options.link).searchParams.get("preview")
  if (options.link && !encoded) fail("--link has no ?preview= in it.")
  const scenario = encoded
    ? JSON.parse(encoded)
    : {
        orientation: "2",
        shiny: false,
        caster: { x: 1, y: 3 },
        targetMode: "custom",
        customTarget: { x: 6, y: 3 },
        flip: false,
        map: "BarrenValley",
        weather: "NEUTRAL",
        data: {}
      }
  if (options.caster) scenario.caster = parseCell(options.caster)
  if (options.target) {
    scenario.targetMode = "custom"
    scenario.customTarget = parseCell(options.target)
  }
  if (options.targets) {
    const targets = options.targets.split(";").map(parseCell)
    scenario.data = { ...scenario.data, targets }
  }
  if (options.orientation) scenario.orientation = options.orientation
  if (options.map) scenario.map = options.map
  return { ...scenario, animation: "Ability" }
}

/** Runs in the page: finds the scene, then takes over the game loop and its clocks. */
function takeOverScene() {
  const stage = document.querySelector("#preview-stage")
  const key = Object.keys(stage).find((k) => k.startsWith("__reactFiber"))
  let scene
  let fiber = stage[key]
  for (let depth = 0; fiber && !scene && depth < 60; depth++) {
    const refs = [fiber.ref?.current]
    let hook = fiber.memoizedState
    for (let i = 0; hook && typeof hook === "object" && i < 60; i++) {
      refs.push(hook.memoizedState?.current)
      hook = hook.next
    }
    for (const ref of refs) {
      for (const holder of [ref, ref?.gameScene, ref?.scene]) {
        scene ??= holder?.pokemonSprite?.scene
      }
    }
    fiber = fiber.return
  }
  if (!scene) throw new Error("DebugScene not found from #preview-stage")
  if (scene.cameras.main.zoom !== 1) throw new Error("The zoom is not 100%")

  // Tweens read Date.now(): the clocks must advance with the frames, not with the real time.
  scene.game.loop.stop()
  const startDate = Date.now()
  const startTime = performance.now()
  let elapsed = 0
  Date.now = () => startDate + elapsed
  performance.now = () => startTime + elapsed
  window.recorder = {
    scene,
    preview: scene.abilityPreview,
    step(frameDuration) {
      elapsed += frameDuration
      scene.game.step(startTime + elapsed, frameDuration)
    }
  }
}

/** Runs in the page: shows one Pokemon, casts after `lead` frames and returns `length` frames. */
async function recordCast({
  pokemon,
  scenario,
  lead,
  length,
  size,
  margin,
  fps
}) {
  const { scene, preview, step } = window.recorder
  const frameDuration = 1000 / fps
  const { orientation, status = "", shiny, speed, atk } = scenario
  scene.loopPreview = false
  let ready = false
  const onReady = () => {
    ready = true
  }
  scene.updateSprite(
    pokemon,
    orientation,
    "Ability",
    status,
    shiny,
    preview,
    onReady,
    speed,
    atk
  )
  // Sprites load in real time; a few more frames let every unit reach its idle.
  let settle = 20
  for (let i = 0; i < 2000 && settle > 0; i++) {
    step(frameDuration)
    await new Promise((resolve) => setTimeout(resolve, 5))
    if (ready) settle--
  }
  if (!ready) throw new Error(`${pokemon} did not load`)
  // An unknown name silently gives a default Pokemon.
  if (scene.pokemonSprite.pokemon.name !== pokemon) {
    throw new Error(`Unknown Pokemon: ${pokemon}`)
  }

  const units = [scene.pokemonSprite, scene.target, ...scene.previewTargets]
  const xs = units.filter(Boolean).map((unit) => unit.x)
  const ys = units.filter(Boolean).map((unit) => unit.y)
  const { canvas } = scene.game
  const camera = scene.cameras.main
  // Even sizes: yuv420p requires them.
  const fit = (span, max) => Math.min(max, Math.ceil(span / 2) * 2)
  const [minX, maxX] = [Math.min(...xs), Math.max(...xs)]
  const [minY, maxY] = [Math.min(...ys), Math.max(...ys)]
  const width = fit(size?.[0] ?? maxX - minX + margin.x, canvas.width)
  const height = fit(size?.[1] ?? maxY - minY + margin.y, canvas.height)
  const place = (center, span, max) =>
    Math.round(Math.min(Math.max(center - span / 2, 0), max - span))
  const left = place((minX + maxX) / 2 - camera.scrollX, width, canvas.width)
  const top = place(
    (minY + maxY) / 2 - camera.scrollY - 8,
    height,
    canvas.height
  )

  const crop = document.createElement("canvas")
  crop.width = width
  crop.height = height
  const context = crop.getContext("2d")
  const frames = []
  for (let i = 0; i < length; i++) {
    if (i === lead) scene.replayAbility()
    step(frameDuration)
    // Read right after the step: WebGL clears its buffer once this task ends.
    context.drawImage(canvas, -left, -top)
    frames.push(crop.toDataURL("image/png").split(",")[1])
  }
  const { stars, skill } = scene.pokemonSprite.pokemon
  return { frames, width, height, stars, skill }
}

if (!options.out) fail("Missing --out <file.mp4>")
if (existsSync(options.out) && !options.force) {
  fail(`${options.out} exists: pass --force to replace it.`)
}
const scenario = buildScenario()
const family = options.pokemon?.split(",") ?? [scenario.pokemon]
if (!family[0]) fail("Missing --pokemon SOBBLE,DRIZZILE,INTELEON (Pkm keys)")
scenario.pokemon = family[0]
const lead = parseSeconds("lead")
const length = parseSeconds("seconds")
const size = options.size?.split("x").map(Number)

const { chromium } = loadPlaywright()
const browser = await chromium.launch({ channel: "chrome", headless: true })
try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 1100 }
  })
  const url = new URL("/sprite-viewer", options.host)
  url.searchParams.set("preview", JSON.stringify(scenario))
  await page.goto(url.href)
  await page.waitForSelector('#preview-ready[data-ready="true"]', {
    state: "attached"
  })
  await page.evaluate(takeOverScene)

  const casts = []
  for (const pokemon of family) {
    const cast = await page.evaluate(recordCast, {
      pokemon,
      scenario,
      lead,
      length,
      size,
      margin: MARGIN,
      fps: FPS
    })
    const { stars, skill, width, height } = cast
    console.log(`${pokemon}: ${skill}, ${stars} star, ${width}x${height}`)
    casts.push(cast)
  }

  const ffmpeg = spawn(
    "ffmpeg",
    // biome-ignore format: one option per line hides the command
    ["-v", "error", "-y", "-f", "image2pipe", "-c:v", "png", "-framerate", String(FPS), "-i", "-",
      "-c:v", "libx264", "-preset", "slow", "-crf", "12", "-pix_fmt", "yuv420p", "-movflags", "+faststart", options.out],
    { stdio: ["pipe", "inherit", "inherit"] }
  )
  const done = new Promise((resolve, reject) => {
    ffmpeg.on("error", reject)
    ffmpeg.on("close", (code) =>
      code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}`))
    )
  })
  for (const { frames } of casts) {
    for (const frame of frames) ffmpeg.stdin.write(Buffer.from(frame, "base64"))
  }
  ffmpeg.stdin.end()
  await done
  console.log(
    `${options.out}: ${((family.length * length) / FPS).toFixed(2)} s`
  )
} finally {
  await browser.close()
}
