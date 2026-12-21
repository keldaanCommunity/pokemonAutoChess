import Phaser, { type GameObjects } from "phaser"
import { CELL_WIDTH } from "../../../../../config"
import type {
  AbilityAnimation,
  AbilityAnimationArgs
} from "../../../../../types/Animation"
import { Ability } from "../../../../../types/enum/Ability"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  createFlamePool,
  drawSmokeCloud,
  FIRE_SPARK_FRAME,
  FLAME_ORIGIN_Y,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getBoardBounds,
  getImpactCells,
  getLifeFrame,
  getPokemonAnchors,
  interpolateColor,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

// Server timeline: takeoff event at the cast, fall event at 500 ms, impact
// event with damage at 1000 ms. Each event plays its own phase.
const TAKEOFF_DURATION = 420
const FALL_DURATION = 500
const IMPACT_DURATION = 620
// Viewer preview (no phase): the three phases chained on one clock.
const PREVIEW_FALL_START = 300

// Takeoff
const TAKEOFF_TINT_PEAK = 80
const TAKEOFF_TINT_HOLD = 300
const DUST_LIFE = 380
const COLUMN_START = 40
const COLUMN_END = 300
const COLUMN_HEIGHT = 320

// Fall
// The dive leans toward the takeoff column: vertical within one column,
// steeper the farther Solgaleo took off, capped so it never looks flat.
const FALL_LEAN_PER_PX = 0.45
const FALL_MAX_OFFSET_X = 200
const FALL_HEIGHT = 520
const METEOR_SCALE = 0.7
const METEOR_ORIGIN_Y = 142 / 192 // center of the sprite's white core
const METEOR_FRAME_MS = 33
const METEOR_FRAMES = 6
// The meteor stays squashed on the ground a little past the landing, so the
// impact event, which may arrive a frame or two late, never leaves a gap.
const LANDING_HOLD = 90
const TRAIL_LENGTH = 300
const TRAIL_HALF_WIDTH = 66
const TRAIL_SAMPLES = 14

// Impact
const FLASH_GROW = 90
const FLASH_END = 200
const WAVE_START = 20
const WAVE_DURATION = 240
const WAVE_FLAMES = 28
const WAVE_RADIUS = 1.5 * CELL_WIDTH
const CRACK_START = 50
const CRACK_GROW = 170
const CRACK_COOL_START = 220
const CRACK_COOL = 200
const CRACK_RETRACT_START = 330
const CRACK_RETRACT = 140
const EMBERS = 12
const CONTACT_BASE = 30
const CONTACT_PER_CELL = 40
const SPARK_DURATION = 140
const BURST_DURATION = 240
const GERBE_LIFETIME = 220
const TINT_RISE = 60
const TINT_END = 280

// Palette sampled from the SUNSTEEL_STRIKE sprite.
const DARK = 0x461400
const DEEP_RED = 0xd70e00
const RED = 0xff1e00
const ORANGE = 0xff6e00
const AMBER = 0xffa840
const GOLD = 0xffd25a
const PALE = 0xffff8e
const WHITE = 0xfffffe
const SOLAR_GLOW = 0xfff6c8
const BURN_TINT = 0xff6e00
const DUST_LIGHT = 0xf4ecd8
const DUST_DARK = 0xc9b48e
const ROCK = 0x3a2a1a

const random = Phaser.Math.FloatBetween

type Point = { x: number; y: number }
type Companions = { destroy(): unknown }[]

const snap = (value: number) => Math.round(value / 2) * 2

/** Filled quad between two points, `width` px wide: a straight pixel-art streak. */
function fillStreak(
  graphics: GameObjects.Graphics,
  from: Point,
  to: Point,
  width: number,
  color: number,
  alpha = 1
) {
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  if (length < 1 || width <= 0) return
  const nx = (-(to.y - from.y) / length) * (width / 2)
  const ny = ((to.x - from.x) / length) * (width / 2)
  graphics.fillStyle(color, alpha)
  graphics.fillPoints(
    [
      new Phaser.Math.Vector2(snap(from.x + nx), snap(from.y + ny)),
      new Phaser.Math.Vector2(snap(to.x + nx), snap(to.y + ny)),
      new Phaser.Math.Vector2(snap(to.x - nx), snap(to.y - ny)),
      new Phaser.Math.Vector2(snap(from.x - nx), snap(from.y - ny))
    ],
    true
  )
}

function createSparkImage(
  scene: AbilityAnimationArgs["scene"],
  companions: Companions
) {
  if (!scene.textures.get("abilities").has(FIRE_SPARK_FRAME)) return undefined
  const image = scene.add
    .image(0, 0, "abilities", FIRE_SPARK_FRAME)
    .setOrigin(0.5, FLAME_ORIGIN_Y)
    .setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
    .setVisible(false)
  companions.push(image)
  return image
}

/** Solgaleo flares white-gold and leaps, kicking up dust and a light column. */
function playTakeoff(
  args: AbilityAnimationArgs,
  origin: { x: number; y: number },
  landing: { x: number; y: number },
  delay: number
) {
  const { scene, pokemonsOnBoard, flip } = args
  const [cellX, cellY] = transformEntityCoordinates(origin.x, origin.y, flip)
  // The server moves the caster to the landing cell in the same tick.
  const caster =
    findPokemonAt(pokemonsOnBoard, origin.x, origin.y) ??
    findPokemonAt(pokemonsOnBoard, landing.x, landing.y)
  const ground = getPokemonAnchors(caster, { x: cellX, y: cellY })
  const base = { x: ground.x, y: ground.y }

  const companions: Companions = []
  const tint = addPokemonTintOverlay(scene, caster, SOLAR_GLOW)
  if (tint) companions.push(tint)

  const puffs = Array.from({ length: 7 }, (_, index) => {
    const angle = (index / 7) * Math.PI * 2 + random(-0.25, 0.25)
    return {
      angle,
      reach: random(26, 40),
      radius: random(10, 14),
      start: random(0, 50),
      phase: random(0, Math.PI * 2),
      front: Math.sin(angle) > 0
    }
  })
  const rocks = Array.from({ length: 5 }, (_, index) => ({
    vx: (index % 2 === 0 ? -1 : 1) * random(30, 70),
    rise: random(50, 80),
    size: index < 2 ? 8 : 6,
    start: random(0, 40)
  }))

  const [front, back] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON, DEPTH.HIT_FX_BELOW_POKEMON],
    duration: TAKEOFF_DURATION,
    delay,
    companions,
    onUpdate: (elapsed) => {
      syncPokemonTintOverlay(
        tint,
        caster?.sprite,
        0.75 *
          clamp01(elapsed / TAKEOFF_TINT_PEAK) *
          clamp01(
            (TAKEOFF_DURATION - elapsed) /
              (TAKEOFF_DURATION - TAKEOFF_TINT_HOLD)
          )
      )

      // Light column: full height at once, then thins out from the sides.
      const column = (elapsed - COLUMN_START) / (COLUMN_END - COLUMN_START)
      if (column >= 0 && column < 1) {
        const width = 16 * (1 - Phaser.Math.Easing.Quadratic.In(column))
        const top = base.y - COLUMN_HEIGHT * (0.6 + 0.4 * clamp01(column * 4))
        back.fillStyle(GOLD, 1)
        back.fillRect(
          snap(base.x - width / 2),
          snap(top),
          snap(width),
          snap(base.y - top)
        )
        back.fillStyle(WHITE, 1)
        back.fillRect(
          snap(base.x - width / 4),
          snap(top + 8),
          snap(width / 2),
          snap(base.y - top - 8)
        )
      }

      for (const puff of puffs) {
        const age = (elapsed - puff.start) / DUST_LIFE
        if (age < 0 || age >= 1) continue
        const spread = Phaser.Math.Easing.Cubic.Out(age)
        // Shrinks out rather than fading, so it never turns into a stain.
        const radius = puff.radius * Math.sin(Math.PI * (0.2 + 0.8 * age))
        drawSmokeCloud(
          puff.front ? front : back,
          base.x + Math.cos(puff.angle) * puff.reach * spread,
          base.y +
            Math.sin(puff.angle) *
              puff.reach *
              spread *
              GROUND_EFFECT_HEIGHT_RATIO -
            6 * age,
          radius,
          radius * 0.8,
          interpolateColor(DUST_LIGHT, DUST_DARK, age),
          0.95,
          puff.phase + age * 2
        )
      }

      for (const rock of rocks) {
        const age = (elapsed - rock.start) / 360
        if (age < 0 || age >= 1) continue
        const x = base.x + rock.vx * age
        const y = base.y - 4 * rock.rise * age * (1 - age) - 4
        front.fillStyle(ROCK, 1)
        front.fillRect(
          snap(x - rock.size / 2),
          snap(y - rock.size / 2),
          rock.size,
          rock.size
        )
      }
    }
  })
}

/** The SUNSTEEL_STRIKE fireball dives diagonally from the takeoff side onto the landing cell. */
function playFall(
  args: AbilityAnimationArgs,
  origin: { x: number; y: number },
  landing: { x: number; y: number },
  delay: number
) {
  const { scene, flip, ap } = args
  const [originX] = transformEntityCoordinates(origin.x, origin.y, flip)
  const [landX, landY] = transformEntityCoordinates(landing.x, landing.y, flip)
  const offsetX = Phaser.Math.Clamp(
    (originX - landX) * FALL_LEAN_PER_PX,
    -FALL_MAX_OFFSET_X,
    FALL_MAX_OFFSET_X
  )
  const start = { x: landX + offsetX, y: landY - FALL_HEIGHT }
  const dx = landX - start.x
  const dy = landY - start.y
  const length = Math.hypot(dx, dy)
  const dir = { x: dx / length, y: dy / length }
  const normal = { x: -dir.y, y: dir.x }
  const scale = Math.min(1.1, METEOR_SCALE * (1 + ap / 200))

  const wobble = Array.from({ length: TRAIL_SAMPLES + 1 }, () => ({
    a: random(0, Math.PI * 2),
    b: random(0, Math.PI * 2)
  }))
  const speedLines = Array.from({ length: 6 }, (_, index) => ({
    offset: (index % 2 === 0 ? -1 : 1) * random(36, 70) * scale,
    lag: random(20, 80),
    length: random(50, 100),
    color: index % 3 === 0 ? PALE : GOLD
  }))

  const companions: Companions = []
  const hasMeteor = scene.textures
    .get("abilities")
    .has(`${Ability.SUNSTEEL_STRIKE}/000.png`)

  const [trail, ground] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON, DEPTH.ABILITY_GROUND_LEVEL],
    duration: FALL_DURATION + LANDING_HOLD,
    delay,
    companions,
    onUpdate: (elapsed) => {
      const u = clamp01(elapsed / FALL_DURATION)
      const landed = clamp01((elapsed - FALL_DURATION) / LANDING_HOLD)
      const traveled = length * Phaser.Math.Easing.Quadratic.In(u)
      const head = {
        x: start.x + dir.x * traveled,
        y: start.y + dir.y * traveled
      }

      // Shadow growing under the impact point.
      ground.fillStyle(DARK, 0.35 * u * (1 - landed))
      const shadow = (16 + 68 * u) * scale
      ground.fillEllipse(
        landX,
        landY,
        shadow,
        shadow * GROUND_EFFECT_HEIGHT_RATIO
      )

      // Comet trail: tapered layers, red edge to pale core, wobbling; it
      // slides into the ground after the landing.
      const tail = Math.min(TRAIL_LENGTH * scale, traveled + 60) * (1 - landed)
      const layers = [
        { color: DEEP_RED, width: 1 },
        { color: ORANGE, width: 0.72 },
        { color: GOLD, width: 0.45 },
        { color: PALE, width: 0.2 }
      ]
      for (const layer of layers) {
        const left: Phaser.Math.Vector2[] = []
        const right: Phaser.Math.Vector2[] = []
        for (let i = 0; i <= TRAIL_SAMPLES; i++) {
          const t = i / TRAIL_SAMPLES
          const along = t * tail
          const half =
            TRAIL_HALF_WIDTH *
            scale *
            layer.width *
            (1 - t) ** 0.6 *
            (1 + 0.12 * Math.sin(elapsed / 40 + wobble[i].a))
          const sway = 3 * Math.sin(elapsed / 55 + wobble[i].b) * t
          const cx = head.x - dir.x * along + normal.x * sway
          const cy = head.y - dir.y * along + normal.y * sway
          left.push(
            new Phaser.Math.Vector2(
              snap(cx + normal.x * half),
              snap(cy + normal.y * half)
            )
          )
          right.push(
            new Phaser.Math.Vector2(
              snap(cx - normal.x * half),
              snap(cy - normal.y * half)
            )
          )
        }
        trail.fillStyle(layer.color, 1)
        trail.fillPoints([...left, ...right.reverse()], true)
      }

      // Speed lines racing alongside the meteor.
      for (const line of speedLines) {
        const back = line.lag + line.length
        if (traveled < back || landed > 0) continue
        const from = {
          x: head.x - dir.x * back + normal.x * line.offset,
          y: head.y - dir.y * back + normal.y * line.offset
        }
        const to = {
          x: head.x - dir.x * line.lag + normal.x * line.offset,
          y: head.y - dir.y * line.lag + normal.y * line.offset
        }
        fillStreak(trail, from, to, 3, line.color)
      }

      meteor
        ?.setPosition(snap(head.x), snap(head.y))
        .setFrame(
          `${Ability.SUNSTEEL_STRIKE}/${String(
            Math.floor(elapsed / METEOR_FRAME_MS) % METEOR_FRAMES
          ).padStart(3, "0")}.png`
        )
        .setScale(scale * (1 + 0.25 * landed), scale * (1 - 0.6 * landed))
        .setAlpha(1 - landed * landed)
    }
  })
  // Created after the trail so it covers it at the same depth.
  const meteor = hasMeteor
    ? scene.add
        .image(
          start.x,
          start.y,
          "abilities",
          `${Ability.SUNSTEEL_STRIKE}/000.png`
        )
        .setOrigin(0.5, METEOR_ORIGIN_Y)
        .setScale(scale)
        .setRotation(Math.atan2(dir.y, dir.x) - Math.PI / 2)
        .setDepth(DEPTH.HIT_FX_ABOVE_POKEMON)
    : undefined
  if (meteor) companions.push(meteor)
}

/** Flash, fire wave, burning victims and lava cracks over the 3×3 cells. */
function playImpact(
  args: AbilityAnimationArgs,
  landing: { x: number; y: number },
  delay: number
) {
  const { scene, pokemonsOnBoard, flip, data } = args
  const [landX, landY] = transformEntityCoordinates(landing.x, landing.y, flip)
  const center = { x: landX, y: landY }
  const bounds = getBoardBounds(flip)
  const companions: Companions = []

  const victims = getImpactCells(data).map((cell) => {
    const [x, y] = transformEntityCoordinates(cell.x, cell.y, flip)
    const sprite = findPokemonAt(pokemonsOnBoard, cell.x, cell.y)
    const tint = addPokemonTintOverlay(scene, sprite, BURN_TINT)
    if (tint) companions.push(tint)
    return {
      sprite,
      tint,
      fallback: { x, y },
      contact:
        CONTACT_BASE +
        Math.hypot(cell.x - landing.x, cell.y - landing.y) * CONTACT_PER_CELL,
      spark: createSparkImage(scene, companions),
      burst: Array.from({ length: 5 }, (_, index) => ({
        angle: (index / 5) * Math.PI * 2 + random(-0.3, 0.3),
        reach: random(14, 20),
        start: random(0, 30),
        rise: random(2, 5),
        flipX: Math.random() < 0.5
      })),
      gerbe: Array.from({ length: 2 }, (_, index) => ({
        start: random(20, 100),
        offsetX: (index === 0 ? -1 : 1) * random(10, 16),
        rise: random(0.4, 0.8),
        flipX: index === 0
      }))
    }
  })

  const wave = Array.from({ length: WAVE_FLAMES }, (_, index) => ({
    angle: (index / WAVE_FLAMES) * Math.PI * 2 + random(-0.08, 0.08),
    reach: random(0.92, 1.04),
    lag: random(0, 0.15),
    flipX: Math.random() < 0.5
  }))

  // One jagged crack toward each neighboring cell on the board.
  const cracks: {
    points: Point[]
    length: number
    // Distance along the parent crack where a branch starts, and its width.
    offset: number
    parentLength: number
    width: number
  }[] = []
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (
        (dx === 0 && dy === 0) ||
        !isBoardCell(landing.x + dx, landing.y + dy)
      ) {
        continue
      }
      const [nx, ny] = transformEntityCoordinates(
        landing.x + dx,
        landing.y + dy,
        flip
      )
      const end = {
        x: landX + (nx - landX) * random(0.75, 0.9),
        y: landY + (ny - landY) * random(0.75, 0.9)
      }
      const len = Math.hypot(end.x - landX, end.y - landY)
      const px = -(end.y - landY) / len
      const py = (end.x - landX) / len
      const points: Point[] = [{ x: landX, y: landY }]
      for (let joint = 1; joint <= 3; joint++) {
        const t = joint / 4 + random(-0.05, 0.05)
        const offset = (joint % 2 === 0 ? 1 : -1) * random(4, 9)
        points.push({
          x: landX + (end.x - landX) * t + px * offset,
          y: landY + (end.y - landY) * t + py * offset
        })
      }
      points.push(end)
      const length = getPathLength(points)
      cracks.push({ points, length, offset: 0, parentLength: length, width: 1 })
      // A short branch forking off the middle joint.
      const fork = points[2]
      const side = Math.random() < 0.5 ? -1 : 1
      const angle =
        Math.atan2(end.y - landY, end.x - landX) + side * random(0.6, 0.9)
      const reach = random(18, 28)
      const branch = [
        fork,
        {
          x: fork.x + Math.cos(angle) * reach,
          y: fork.y + Math.sin(angle) * reach
        }
      ]
      cracks.push({
        points: branch,
        length: reach,
        offset: getPathLength(points.slice(0, 3)),
        parentLength: length,
        width: 0.7
      })
    }
  }
  const embers = Array.from({ length: EMBERS }, () => {
    const crack = cracks[Math.floor(random(0, cracks.length - 0.001))]
    return {
      crack,
      at: random(0.2, 0.9),
      start: random(CRACK_START + 60, 380),
      rise: random(24, 40),
      drift: random(-8, 8)
    }
  })

  const frontFlames = createFlamePool(
    scene,
    DEPTH.HIT_FX_ABOVE_POKEMON,
    victims.length * 7,
    companions
  )
  const [front, ground] = addProceduralEffect(scene, {
    depths: [DEPTH.HIT_FX_ABOVE_POKEMON, DEPTH.ABILITY_GROUND_LEVEL],
    duration: IMPACT_DURATION,
    delay,
    companions,
    onUpdate: (elapsed) => {
      frontFlames.begin()
      backFlames.begin()
      drawCracks(elapsed)
      drawWave(elapsed)
      drawFlash(elapsed)
      for (const victim of victims) drawContact(elapsed, victim)
      frontFlames.end()
      backFlames.end()
    }
  })
  const backFlames = createFlamePool(
    scene,
    DEPTH.HIT_FX_BELOW_POKEMON,
    WAVE_FLAMES + victims.length * 5,
    companions
  )

  const drawFlash = (elapsed: number) => {
    if (elapsed >= FLASH_END) return
    const grow = Phaser.Math.Easing.Quadratic.Out(clamp01(elapsed / FLASH_GROW))
    const shrink = clamp01((elapsed - FLASH_GROW) / (FLASH_END - FLASH_GROW))
    const radius =
      (14 + 34 * grow) * (1 - Phaser.Math.Easing.Quadratic.In(shrink))
    if (radius < 2) return
    const y = center.y - 12
    front.fillStyle(GOLD, 1)
    front.fillEllipse(center.x, y, radius * 2, radius * 1.5)
    front.fillStyle(WHITE, 1)
    front.fillEllipse(center.x, y, radius * 1.3, radius)
  }

  const drawWave = (elapsed: number) => {
    const progress = clamp01((elapsed - WAVE_START) / WAVE_DURATION)
    if (elapsed < WAVE_START || progress >= 1) return
    const radius =
      WAVE_RADIUS * (0.15 + 0.85 * Phaser.Math.Easing.Quadratic.Out(progress))
    for (const flame of wave) {
      if (progress < flame.lag) continue
      const x = center.x + Math.cos(flame.angle) * radius * flame.reach
      const y =
        center.y +
        Math.sin(flame.angle) *
          radius *
          flame.reach *
          GROUND_EFFECT_HEIGHT_RATIO
      if (!bounds.contains(x, y)) continue
      const age = clamp01((progress - flame.lag) / (1 - flame.lag))
      backFlames.draw(x, y, getLifeFrame(age), 1.5, flame.flipX)
    }
  }

  const drawCracks = (elapsed: number) => {
    if (elapsed < CRACK_START) return
    const grow = Phaser.Math.Easing.Quadratic.Out(
      clamp01((elapsed - CRACK_START) / CRACK_GROW)
    )
    const retract = clamp01((elapsed - CRACK_RETRACT_START) / CRACK_RETRACT)
    const cool = clamp01((elapsed - CRACK_COOL_START) / CRACK_COOL)
    // Cooling: the pale core goes out first, then the glow darkens to red.
    const glow =
      cool < 0.5
        ? interpolateColor(ORANGE, RED, cool * 2)
        : interpolateColor(RED, DEEP_RED, (cool - 0.5) * 2)
    const core = interpolateColor(PALE, AMBER, clamp01(cool * 2.5))
    const passes = [
      { color: DARK, size: 10 },
      { color: glow, size: 6 },
      ...(cool < 0.5 ? [{ color: core, size: 4 }] : [])
    ]
    for (const pass of passes) {
      ground.fillStyle(pass.color, 1)
      for (const crack of cracks) {
        // Grows from the impact point, then retracts from the tips.
        const reached = crack.parentLength * grow * (1 - retract) - crack.offset
        const visible = Math.min(crack.length, reached)
        if (visible <= 0) continue
        forEachPathSample(crack.points, visible, (x, y, along) => {
          // Tapers toward the tip.
          const size = Math.max(
            2,
            snap(pass.size * crack.width * (1 - (0.5 * along) / crack.length))
          )
          ground.fillRect(snap(x) - size / 2, snap(y) - size / 2, size, size)
        })
      }
    }

    for (const ember of embers) {
      const age = (elapsed - ember.start) / 240
      if (age < 0 || age >= 1) continue
      const point = getPathPoint(
        ember.crack.points,
        ember.crack.length * ember.at
      )
      front.fillStyle(interpolateColor(PALE, RED, age), 1)
      front.fillRect(
        snap(point.x + ember.drift * age) - 2,
        snap(point.y - ember.rise * Phaser.Math.Easing.Quadratic.Out(age)) - 2,
        4,
        4
      )
    }
  }

  const drawContact = (elapsed: number, victim: (typeof victims)[number]) => {
    const age = elapsed - victim.contact
    syncPokemonTintOverlay(
      victim.tint,
      victim.sprite?.sprite,
      0.5 *
        clamp01(age / TINT_RISE) *
        clamp01((TINT_END - age) / (TINT_END - TINT_RISE))
    )
    const target = getPokemonAnchors(victim.sprite, victim.fallback)
    const spark = victim.spark
    if (spark?.active) {
      const visible = age >= 0 && age < SPARK_DURATION
      spark.setVisible(visible)
      if (visible) {
        spark
          .setPosition(snap(target.x), snap(target.y))
          .setScale(
            1.5 + 0.75 * Phaser.Math.Easing.Quadratic.Out(age / SPARK_DURATION)
          )
          .setAlpha(clamp01((SPARK_DURATION - age) / 40))
      }
    }
    if (age < 0) return

    for (const flame of victim.burst) {
      const flameAge = (age - flame.start) / (BURST_DURATION - flame.start)
      if (flameAge < 0 || flameAge >= 1) continue
      const spread = Phaser.Math.Easing.Cubic.Out(flameAge)
      ;(Math.sin(flame.angle) > 0 ? frontFlames : backFlames).draw(
        target.x + Math.cos(flame.angle) * flame.reach * spread,
        target.y +
          Math.sin(flame.angle) * flame.reach * 0.5 * spread -
          flame.rise * flameAge,
        getLifeFrame(flameAge),
        1.5,
        flame.flipX
      )
    }

    for (const flame of victim.gerbe) {
      const flameAge = (age - flame.start) / GERBE_LIFETIME
      if (flameAge < 0 || flameAge >= 1) continue
      frontFlames.draw(
        target.x + flame.offsetX,
        Phaser.Math.Linear(
          target.y,
          target.center,
          flame.rise * Phaser.Math.Easing.Quadratic.Out(flameAge)
        ),
        getLifeFrame(flameAge),
        1.5,
        flame.flipX
      )
    }
  }
}

function getPathLength(points: Point[]) {
  let length = 0
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(
      points[i].x - points[i - 1].x,
      points[i].y - points[i - 1].y
    )
  }
  return length
}

function getPathPoint(points: Point[], distance: number): Point {
  let remaining = distance
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const segment = Math.hypot(b.x - a.x, b.y - a.y)
    if (remaining <= segment) {
      const t = segment > 0 ? remaining / segment : 0
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
    }
    remaining -= segment
  }
  return points[points.length - 1]
}

/** Calls `draw` every 2 px along the path, up to `distance` from its start. */
function forEachPathSample(
  points: Point[],
  distance: number,
  draw: (x: number, y: number, along: number) => void
) {
  for (let along = 0; along <= distance; along += 2) {
    const point = getPathPoint(points, along)
    draw(point.x, point.y, along)
  }
}

export const sunsteelStrikeAnimation: AbilityAnimation = (args) => {
  const { positionX, positionY, targetX, targetY, data } = args
  const delay = args.delay ?? 0
  const origin = { x: positionX, y: positionY }
  const landing = { x: targetX, y: targetY }
  if (!isBoardCell(landing.x, landing.y)) return
  const phase = data?.phase

  if (phase === "impact") {
    playImpact(args, landing, delay)
    return
  }
  if (phase === "fall") {
    playFall(args, origin, landing, delay)
    return
  }
  if (phase === "takeoff") {
    if (isBoardCell(origin.x, origin.y))
      playTakeoff(args, origin, landing, delay)
    return
  }
  // Viewer preview: the three phases on one clock.
  if (isBoardCell(origin.x, origin.y)) playTakeoff(args, origin, landing, delay)
  playFall(args, origin, landing, delay + PREVIEW_FALL_START)
  playImpact(args, landing, delay + PREVIEW_FALL_START + FALL_DURATION)
}
