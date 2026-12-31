// Plays a real battle between two chosen boards and records it: a video, stills of each cast of the watched
// ability and a log of the fight. Usage and options: see "Real battle" in ../viewer.md. Needs Docker, the images
// of `docker compose build`, Chrome and ffmpeg.
//
// The game runs in its own Compose project (own name, ports, database and accounts), built from the working tree
// and deleted at the end: the containers of docker-compose.yaml are never touched.
import { execFileSync, spawnSync } from "node:child_process"
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"
import { loadPlaywright } from "./playwright.mjs"

const ROOT = resolve(fileURLToPath(import.meta.url), "../../../../..")
const PROJECT = "pac-battle-check"
const PORT = 19000
const AUTH_PORT = 19099
const URL_ROOT = `http://localhost:${PORT}`
/** Values of GamePhaseState. */
const PICK = 0
const FIGHT = 1

const { values: options } = parseArgs({
  options: {
    team: { type: "string" },
    enemies: { type: "string" },
    out: { type: "string" },
    times: { type: "string", default: "100,300,600" },
    ability: { type: "string" },
    view: { type: "string", default: "team" },
    stage: { type: "string", default: "4" },
    seconds: { type: "string", default: "30" },
    force: { type: "boolean", default: false }
  }
})

function fail(message) {
  console.error(message)
  process.exit(1)
}

/** The server accepts any name: the keys of the English names tell the real ones. */
const { pkm: knownPokemon, item: knownItems } = JSON.parse(
  readFileSync(
    join(ROOT, "app/public/dist/client/locales/en/translation.json"),
    "utf8"
  )
)

/** "TERRAKION@3,3+AQUA_EGG;GEODUDE@2,3" -> the board sent by the team planner's overwrite. */
function parseBoard(name) {
  if (!options[name]) fail(`Missing --${name} "TERRAKION@3,3+AQUA_EGG;..."`)
  return options[name].split(";").map((text) => {
    const match = /^(\w+)@([0-7]),([1-3])((?:\+\w+)*)$/.exec(text.trim())
    if (!match) fail(`Bad --${name}: ${text} (x from 0 to 7, y from 1 to 3)`)
    const [, pokemon, x, y, itemList] = match
    const items = itemList.split("+").filter(Boolean)
    if (!(pokemon in knownPokemon)) fail(`Unknown Pokemon: ${pokemon}`)
    const unknown = items.filter((item) => !(item in knownItems))
    if (unknown.length > 0) fail(`Unknown item: ${unknown.join(", ")}`)
    return {
      name: pokemon,
      x: Number(x),
      y: Number(y),
      items,
      emotion: "Normal",
      shiny: false
    }
  })
}

const boards = { team: parseBoard("team"), enemies: parseBoard("enemies") }
if (!options.out?.endsWith(".mp4")) fail("Missing --out <file.mp4>")
if (!["team", "enemies"].includes(options.view)) {
  fail("--view is team or enemies")
}
const times = options.times.split(",").map(Number)
if (times.some(Number.isNaN)) fail(`Bad --times: ${options.times}`)
const stage = Number(options.stage)
const seconds = Number(options.seconds)
if (!(stage > 0 && seconds > 0)) fail("Bad --stage or --seconds")
const base = options.out.slice(0, -".mp4".length)
if (existsSync(options.out) && !options.force) {
  fail(`${options.out} exists: pass --force to replace it.`)
}

const { chromium } = loadPlaywright()
const folder = mkdtempSync(join(tmpdir(), "pac-battle-"))
const compose = (...args) =>
  execFileSync("docker", ["compose", "-p", PROJECT, ...args], {
    cwd: folder,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  })

const started = Date.now()
const log = (text) =>
  console.log(
    `[${((Date.now() - started) / 1000).toFixed(0).padStart(3)} s] ${text}`
  )

/** The sources of the working tree; the image keeps its own assets, node_modules and built files. */
function getMounts() {
  const list = (path, skipped) =>
    readdirSync(join(ROOT, path))
      .filter((name) => !skipped.includes(name))
      .map((name) => `${path}/${name}`)
  return [
    ...list("app", ["public", "views"]),
    ...list("app/public/src", ["assets"]),
    "app/public/dist/client/locales",
    "app/public/dist/client/changelog"
  ].map((path) => ({
    type: "bind",
    source: join(ROOT, path),
    target: `/usr/src/app/${path}`,
    read_only: true
  }))
}

function writeComposeFile() {
  const ping = "quit(db.adminCommand({ ping: 1 }).ok === 1 ? 0 : 1)"
  const services = {
    mongo: {
      image: "mongo:8.2.6-noble",
      pull_policy: "missing",
      healthcheck: {
        test: ["CMD", "mongosh", "--quiet", "--eval", ping],
        interval: "2s",
        timeout: "5s",
        retries: 60
      }
    },
    firebase: {
      image: "pokemonautochess-firebase:latest",
      pull_policy: "never",
      ports: [`127.0.0.1:${AUTH_PORT}:9099`]
    },
    app: {
      image: "pokemonautochess-app:latest",
      pull_policy: "never",
      depends_on: { mongo: { condition: "service_healthy" } },
      ports: [`127.0.0.1:${PORT}:9000`],
      environment: {
        MODE: "dev",
        MONGO_URI: "mongodb://mongo:27017/dev",
        FIREBASE_API_KEY: "local-demo-api-key",
        FIREBASE_AUTH_DOMAIN: "localhost",
        FIREBASE_PROJECT_ID: "demo-pokemon-auto-chess",
        FIREBASE_APP_ID: "local-demo-app",
        FIREBASE_AUTH_EMULATOR_HOST: "firebase:9099",
        FIREBASE_AUTH_EMULATOR_URL: `http://127.0.0.1:${AUTH_PORT}`
      },
      volumes: getMounts()
    }
  }
  // Compose reads JSON as YAML.
  writeFileSync(join(folder, "compose.yaml"), JSON.stringify({ services }))
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitFor(what, check, timeout = 120_000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    const result = await check()
    if (result) return result
    await sleep(250)
  }
  throw new Error(`Timed out: ${what}`)
}

/** The page once the bundle is built, not the one left in the image. */
const isServed = async () => {
  const get = (path) =>
    fetch(URL_ROOT + path).then((r) => (r.ok ? r.text() : ""))
  try {
    const script = /index-[^"']+\.js/.exec(await get("/"))?.[0]
    return Boolean(script) && (await get(`/${script}`)).length > 1e6
  } catch {
    return false
  }
}

/** Clicks in the page itself: no overlay or animation can catch the click. */
const click = (page, selector, text = "") =>
  waitFor(
    `"${text || selector}" on ${page.url()}`,
    () =>
      page.evaluate(
        ([selector, text]) => {
          const element = [...document.querySelectorAll(selector)].find(
            (e) => e.offsetParent && !e.disabled && e.textContent.includes(text)
          )
          element?.click()
          return Boolean(element)
        },
        [selector, text]
      ),
    15_000
  )

/** A new account in its own browser context, up to the lobby. */
async function openPlayer(browser, name) {
  const context = await browser.newContext({
    viewport: { width: 1600, height: 900 },
    locale: "en-US"
  })
  const page = await context.newPage()
  page.on("pageerror", ({ message, stack = "" }) => {
    const calls = stack.match(/(?<=^\s+at )[^(]+(?= \()/gm)?.slice(0, 4) ?? []
    log(`${name}: ${message} ${calls.join(" < ")}`)
  })
  // The container of the game is private to its module.
  await page.route(/\/index-[^/]+\.js$/, async (route) => {
    const response = await route.fetch()
    const source = await response.text()
    const pattern = /(gameContainer\d*) = (new \w+\()/
    if (!pattern.test(source))
      throw new Error("No game container in the bundle")
    const body = source.replace(pattern, "$1 = window.gameContainer = $2")
    await route.fulfill({ response, body })
  })
  await page.goto(URL_ROOT)
  await click(page, "button", "Sign in with email")
  await click(page, "button", "Sign Up")
  await page.fill('input[name="displayName"]', name)
  await page.fill('input[name="email"]', `${name}@example.com`)
  await page.fill('input[name="password"]', "password123")
  await click(page, 'form button[type="submit"]')
  await click(page, "#play-panel .actions button.green", "Join Lobby")
  await page.waitForURL("**/lobby")
  return page
}

/** One player opens a public custom room, which starts with two players, and the other one joins it. */
async function startGame(owner, guest) {
  await click(owner, "button.play-button")
  await click(owner, ".room-selection-menu li.my-box:last-child")
  await owner.waitForURL("**/preparation")
  await click(owner, "button", "Make room public")
  await click(owner, "button.ready-button.orange")
  await click(guest, ".room-item button.green", "Join")
  await guest.waitForURL("**/preparation")
  await click(guest, "button.ready-button.orange")
  await click(owner, "button.green", "Start Game")
}

const getState = (page) =>
  page.evaluate(() => {
    const state = window.gameContainer?.room?.state
    return state && { stage: state.stageLevel, phase: state.phase }
  })

/** The first town phase sends the maps to load: leaving it too early breaks the map and every later phase change. */
const areMapsLoaded = (page) =>
  page.evaluate(() => {
    const scene = window.gameContainer?.gameScene
    if (!scene) return false
    const { tilemaps, textures } = scene
    const maps = [...tilemaps]
    return (
      maps.length > 0 &&
      maps.every(([map, { tilesets }]) =>
        tilesets.every(({ name }) => textures.exists(`${map}/${name}`))
      )
    )
  })

const send = (page, type, message) =>
  page.evaluate(
    ([type, message]) => window.gameContainer.room.send(type, message),
    [type, message]
  )

/** Makes sure that the server placed the board that was asked. */
async function checkBoard(page, board) {
  const placed = await page.evaluate(() => {
    const { room, uid } = window.gameContainer
    return [...room.state.players.get(uid).board.values()].map((pokemon) => ({
      name: pokemon.name,
      x: pokemon.positionX,
      y: pokemon.positionY,
      skill: pokemon.skill
    }))
  })
  return board.map(({ name, x, y }) => {
    const found = placed.find((p) => p.name === name && p.x === x && p.y === y)
    if (!found) throw new Error(`${name} is not on the board at ${x},${y}`)
    return found
  })
}

/** Runs in the page: records the board and the fight until stopRecording(). */
function startRecording({ times, ability, watched }) {
  const { gameContainer } = window
  const scene = gameContainer.gameScene
  const camera = scene.cameras.main
  if (camera.zoom !== 1) throw new Error("The zoom is not 100%")
  const { canvas } = scene.game
  // The cells of the board, and the height of a Pokemon above and below them.
  const [left, top, width, height] = [576, 60, 864, 720]
  const crop = document.createElement("canvas")
  crop.width = width
  crop.height = height
  const context = crop.getContext("2d")
  // A still shows the two cells around the caster, as far as most abilities reach.
  const [stillWidth, stillHeight] = [480, 440]

  const start = performance.now()
  const clock = () => performance.now() - start
  const events = []
  const units = {}
  const stills = []
  const frames = []
  const pending = []

  const showAbility = gameContainer.handleDisplayAbility.bind(gameContainer)
  gameContainer.handleDisplayAbility = (message) => {
    const { id, ...event } = message
    if (id === gameContainer.simulation?.id) {
      const time = clock()
      events.push({ time, ...event })
      if (event.skill === ability) {
        const cast = events.length - 1
        const { positionX, positionY } = event
        const y = scene.battle.flip
          ? 184 + 96 * positionY
          : 664 - 96 * positionY
        const corner = [
          672 + 96 * positionX - left - stillWidth / 2,
          y - top - stillHeight / 2
        ]
        for (const after of times) pending.push({ cast, after, time, corner })
      }
    }
    showAbility(message)
  }

  const sample = () => {
    const { simulation } = gameContainer
    if (!simulation) return
    for (const team of [simulation.blueTeam, simulation.redTeam]) {
      team?.forEach((unit) => {
        const { name, positionX: x, positionY: y } = unit
        const { hp, shield, pp, action, targetX, targetY } = unit
        const state = { x, y, hp, shield, pp, action, targetX, targetY }
        units[unit.id] ??= { name, team: unit.team, states: [] }
        const { states } = units[unit.id]
        const key = JSON.stringify(state)
        if (states.at(-1)?.key === key) return
        states.push({ time: clock(), key, ...state })
      })
    }
  }
  gameContainer.room.onStateChange(sample)

  const onRender = () => {
    const now = clock()
    frames.push(now)
    // Read in the render event: WebGL clears its buffer once this task ends.
    context.drawImage(canvas, -left, -top)
    for (let i = pending.length - 1; i >= 0; i--) {
      const { cast, after, time, corner } = pending[i]
      if (now - time < after) continue
      pending.splice(i, 1)
      const still = { cast, after: Math.round(now - time) }
      stills.push(still)
      createImageBitmap(crop, ...corner, stillWidth, stillHeight).then(
        (bitmap) => {
          still.bitmap = bitmap
        }
      )
    }
  }
  scene.game.events.on("postrender", onRender)

  const recorder = new MediaRecorder(crop.captureStream(60), {
    mimeType: "video/webm;codecs=vp8",
    videoBitsPerSecond: 40_000_000
  })
  const chunks = []
  recorder.ondataavailable = ({ data }) => chunks.push(data)
  recorder.start(1000)

  const toBase64 = (blob) =>
    new Promise((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result.split(",")[1])
      reader.readAsDataURL(blob)
    })

  window.stopRecording = async () => {
    scene.game.events.off("postrender", onRender)
    await new Promise((resolve) => {
      recorder.onstop = resolve
      recorder.stop()
    })
    const sheets = []
    const casts = new Set(stills.map((still) => still.cast))
    for (const cast of [...casts].sort((a, b) => a - b)) {
      const shown = stills
        .filter((still) => still.cast === cast && still.bitmap)
        .sort((a, b) => a.after - b.after)
      const columns = Math.min(shown.length, 4)
      const sheet = document.createElement("canvas")
      sheet.width = columns * stillWidth
      sheet.height = Math.ceil(shown.length / columns) * stillHeight
      const context = sheet.getContext("2d")
      context.font = "bold 16px Arial"
      context.lineWidth = 4
      for (const [i, { bitmap, after }] of shown.entries()) {
        const x = (i % columns) * stillWidth
        const y = Math.floor(i / columns) * stillHeight
        context.drawImage(bitmap, x, y)
        context.strokeText(`${after} ms`, x + 6, y + 20)
        context.fillStyle = "white"
        context.fillText(`${after} ms`, x + 6, y + 20)
      }
      const blob = await new Promise((resolve) => sheet.toBlob(resolve))
      sheets.push({ cast, png: await toBase64(blob) })
    }
    for (const { states } of Object.values(units)) {
      for (const state of states) delete state.key
    }
    const flip = scene.battle.flip
    const map = scene.mapName
    return {
      video: await toBase64(new Blob(chunks)),
      sheets,
      log: { watched, ability, flip, map, frames, events, units }
    }
  }
}

/** Some regions tint the Pokemon, not the effects. */
function describeTint(map) {
  const regions = readFileSync(join(ROOT, "app/config/maps/regions.ts"), "utf8")
  const region = regions
    .split(`\n  [DungeonPMDO.${map}]: {`)[1]
    ?.split("\n  }")[0]
  const tint = region?.match(/tint: 0x(\w{6})/)?.[1]
  return tint ? `Pokemon tinted #${tint}` : "no tint"
}

function report({ events, units, frames, flip, map, ability }, sheets) {
  const gaps = frames
    .slice(1)
    .map((time, i) => ({ time, length: time - frames[i] }))
    .sort((a, b) => b.length - a.length)
    .slice(0, 5)
    .map(({ time, length }) => {
      return `${length.toFixed(0)} ms at ${(time / 1000).toFixed(1)} s`
    })
  const span = (frames.at(-1) - frames[0]) / 1000
  log(
    `${((frames.length - 1) / span).toFixed(0)} images/s, longest gaps ${gaps.join(", ")}, ${flip ? "flipped" : "normal"} view, map ${map} (${describeTint(map)})`
  )
  if (!events.some((event) => event.skill === ability)) {
    log(`No cast of ${ability}: give a longer --seconds or a tougher team`)
  }
  const at = (states, time) =>
    states.findLast((state) => state.time <= time) ?? states[0]
  for (const [i, event] of events.entries()) {
    if (event.skill !== ability) continue
    const { time, positionX, positionY, targetX, targetY, data } = event
    const sheet = sheets.find(({ cast }) => cast === i)?.file ?? ""
    console.log(
      `${(time / 1000).toFixed(2)} s ${ability} (${positionX},${positionY}) -> (${targetX},${targetY}) ${JSON.stringify(data ?? {})} ${sheet}`
    )
    for (const { name, team, states } of Object.values(units)) {
      const [before, after] = [time - 60, time + 160].map((t) => at(states, t))
      if (before.hp === after.hp && before.shield === after.shield) continue
      console.log(
        `    ${team === 0 ? "blue" : "red"} ${name} (${after.x},${after.y}) hp ${before.hp} -> ${after.hp}`
      )
    }
  }
}

let browser
let cleaned = false
async function cleanUp() {
  if (cleaned) return
  cleaned = true
  await browser?.close().catch(() => {})
  try {
    compose("down", "-v", "--timeout", "2")
  } catch (error) {
    console.error(`Could not stop ${PROJECT}: ${error.stderr ?? error}`)
  }
  rmSync(folder, { recursive: true, force: true })
  log("isolated game removed")
}
process.on("SIGINT", () => cleanUp().then(() => process.exit(130)))
// An error in a page's route handler rejects outside of the try below.
process.on("unhandledRejection", (error) => {
  console.error(error)
  cleanUp().then(() => process.exit(1))
})

try {
  writeComposeFile()
  // What an interrupted run may have left.
  compose("down", "-v", "--timeout", "2")
  compose("up", "-d")
  browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--mute-audio"]
  })
  await waitFor("the isolated game", isServed, 180_000)
  log(`isolated game ready on ${URL_ROOT}`)

  const [team, enemies] = await Promise.all([
    openPlayer(browser, "Team"),
    openPlayer(browser, "Enemies")
  ])
  await startGame(team, enemies)
  await waitFor("the game to load", () =>
    Promise.all([team, enemies].map(getState)).then((all) => all.every(Boolean))
  )
  log("game started")

  await waitFor("the maps", async () => {
    const loaded = await Promise.all([team, enemies].map(areMapsLoaded))
    return loaded.every(Boolean)
  })
  await waitFor(`the picking phase of stage ${stage}`, async () => {
    const state = await getState(team)
    if (state.stage > stage) throw new Error(`Stage ${stage} was skipped`)
    if (state.stage === stage && state.phase === PICK) return true
    await send(team, "DEV", { action: "skipStage" })
    // A slow computer shows the new phase late: a second skip would jump over the stage.
    await waitFor("the phase change", async () => {
      const next = await getState(team)
      return next.stage !== state.stage || next.phase !== state.phase
    })
  })
  await send(team, "OVERWRITE_BOARD", boards.team)
  await send(enemies, "OVERWRITE_BOARD", boards.enemies)
  // Time for the sprites of both boards to load.
  await sleep(3000)

  const page = options.view === "team" ? team : enemies
  await checkBoard(enemies, boards.enemies)
  const [{ skill }] = await checkBoard(team, boards.team)
  const ability = options.ability ?? skill
  log(`stage ${stage}, watching ${ability}`)

  await send(team, "DEV", { action: "skipStage" })
  await waitFor("the fight", async () => (await getState(team)).phase === FIGHT)
  await page.evaluate(startRecording, {
    times,
    ability,
    watched: boards.team[0].name
  })
  const end = Date.now() + seconds * 1000
  while (Date.now() < end && (await getState(page)).phase === FIGHT) {
    await sleep(200)
  }
  const result = await page.evaluate(() => window.stopRecording())
  const { frames } = result.log
  if (frames.some((time, i) => i > 0 && time - frames[i - 1] > 2000)) {
    throw new Error("The fight froze (did the computer sleep?): run it again")
  }

  const webm = join(folder, "battle.webm")
  writeFileSync(webm, Buffer.from(result.video, "base64"))
  // biome-ignore format: one option per line hides the command
  const { status } = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", webm, "-r", "60", "-c:v", "libx264",
    "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", options.out], { stdio: "inherit" })
  if (status !== 0) throw new Error("ffmpeg failed")
  const sheets = result.sheets.map(({ cast, png }, i) => {
    const file = `${base}-${i + 1}.png`
    writeFileSync(file, Buffer.from(png, "base64"))
    return { cast, file }
  })
  writeFileSync(`${base}.json`, JSON.stringify(result.log))
  log(`${options.out}, ${sheets.length} sheets of stills, ${base}.json`)
  report(result.log, sheets)
} catch (error) {
  console.error(error.stderr ?? error)
  for (const page of browser?.contexts().flatMap((c) => c.pages()) ?? []) {
    console.error(`  on ${page.url()}`)
  }
  try {
    console.error(compose("logs", "app", "--tail", "15"))
  } catch {}
  process.exitCode = 1
} finally {
  await cleanUp()
}
