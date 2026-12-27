import Phaser, { type GameObjects } from "phaser"
import { CELL_WIDTH } from "../../../../../config"
import type { AbilityAnimation } from "../../../../../types/Animation"
import { transformEntityCoordinates } from "../../../pages/utils/utils"
import { DEPTH } from "../../depths"
import {
  addPokemonTintOverlay,
  addProceduralEffect,
  clamp01,
  drawSmokeCloud,
  findPokemonAt,
  GROUND_EFFECT_HEIGHT_RATIO,
  getImpactCells,
  getPokemonAnchors,
  isBoardCell,
  syncPokemonTintOverlay
} from "./helpers"

// Timeline in ms from the cast; damage and sleep are applied at the cast.
const CHARGE_END = 90
// Aerial path: rise above the caster, cross high, then drop onto the target.
const RISE_END = 180
const CROSS_END = 270
const CONTACT = 330
const ORB_RADIUS = [5, 15]
const ORB_FORWARD = 22
const ORB_HIGH = 40
const ARMS = 2
const ARM_SPIN = 0.025
const WAKE_STEPS = 6
const WAKE_STEP_MS = 6
const WAKE_LENGTH = 56
const CHARGE_SPARKS = 6
const CHARGE_SPARK_LIFETIME = 60
// Violet light columns bursting from the void at contact.
const COLUMNS = 6
const COLUMN_RISE = 70
const COLUMN_FADE = [140, 270]
// The void under the target.
const VOID_RADIUS = CELL_WIDTH * 0.65
const VOID_OPEN = 110
const VOID_HOLD = 480
const VOID_CLOSE = 260
// Decorative magenta ground wave; it does not mark the hit area.
const WAVE_RADIUS = [CELL_WIDTH * 0.6, CELL_WIDTH * 2.5]
const WAVE_DURATION = 380
const WAVE_LAG = 70
// One pit per victim, opened by its real distance to the target.
const PIT_RADIUS = CELL_WIDTH * 0.45
const PIT_STAGGER = 37
const PIT_MAX_STAGGER = 150
const PIT_OPEN = 100
const PIT_HOLD = 480
const PIT_CLOSE = 250
const DOT_RADIUS = 4
const PUFFS = 5
const PUFF_LIFETIME = 600
const PUFF_RISE = 34
// Successive short lightning strikes, each with its own zigzag.
const BOLTS = 4
const BOLT_WINDOW = [20, 380]
const BOLT_LIFETIME = [90, 130]
const TINT_RISE = 150
const TINT_ALPHA = 0.55

const VOID = 0x08020c
const SHADOW = 0x24102f
const MIST = 0x2a1038
const MIST_LIGHT = 0x5b286d
const VIOLET = 0x8a2be2
const MAGENTA = 0xff4fd8
const PINK = 0xffa8ec
const LILAC = 0xd9a6ff
const PALE = 0xffe0f8

const random = Phaser.Math.FloatBetween

type Point = { x: number; y: number }

/** Grows over `open`, holds, then shrinks to a dot over `close`. */
function holeScale(local: number, open: number, hold: number, close: number) {
  if (local < 0 || local > open + hold + close) return 0
  if (local < open) return 1 - (1 - local / open) ** 3
  if (local < open + hold) return 1
  const shrink = clamp01((local - open - hold) / close)
  return 1 - shrink * shrink
}

/**
 * Ground hole: violet haze, lilac and magenta rim, black core, and two magenta
 * swirl arcs turning along the rim.
 */
function drawHole(
  graphics: GameObjects.Graphics,
  center: Point,
  radius: number,
  swirl: number,
  alpha: number
) {
  const rx = Math.max(DOT_RADIUS, radius)
  const ry = rx * GROUND_EFFECT_HEIGHT_RATIO
  const rim = clamp01((rx - DOT_RADIUS) / 12)
  graphics.fillStyle(MIST_LIGHT, alpha * 0.6 * rim)
  graphics.fillEllipse(center.x, center.y, rx * 2.7, ry * 2.7)
  graphics.fillStyle(MIST, alpha * 0.85 * rim)
  graphics.fillEllipse(center.x, center.y, rx * 2.3, ry * 2.3)
  graphics.fillStyle(VOID, alpha)
  graphics.fillEllipse(center.x, center.y, rx * 2, ry * 2)
  if (rim <= 0) return
  graphics.lineStyle(3, VIOLET, alpha * rim)
  graphics.strokeEllipse(center.x, center.y, rx * 2 - 3, ry * 2 - 3)
  graphics.lineStyle(2, LILAC, alpha * 0.85 * rim)
  graphics.strokeEllipse(center.x, center.y, rx * 2, ry * 2)
  for (let arc = 0; arc < 2; arc++) {
    const start = swirl + arc * Math.PI
    const steps = 8
    let previous: Point | undefined
    for (let i = 0; i <= steps; i++) {
      const u = i / steps
      const a = start + u * 1.4
      const point = {
        x: center.x + Math.cos(a) * (rx + 4),
        y: center.y + Math.sin(a) * (ry + 2)
      }
      if (previous) {
        graphics.lineStyle(1 + 3 * Math.sin(Math.PI * u), PINK, alpha * rim)
        graphics.lineBetween(previous.x, previous.y, point.x, point.y)
      }
      previous = point
    }
  }
}

/** Dark orb: violet glow, magenta and pink rings, black core, two pale glints. */
function drawOrb(
  graphics: GameObjects.Graphics,
  x: number,
  y: number,
  radius: number,
  alpha: number
) {
  graphics.fillStyle(VIOLET, alpha * 0.3)
  graphics.fillCircle(x, y, radius * 1.6)
  graphics.fillStyle(MAGENTA, alpha)
  graphics.fillCircle(x, y, radius + 2)
  graphics.fillStyle(SHADOW, alpha)
  graphics.fillCircle(x, y, radius - 1)
  graphics.fillStyle(VOID, alpha)
  graphics.fillCircle(x, y, radius * 0.62)
  graphics.lineStyle(2, PINK, alpha)
  graphics.strokeCircle(x, y, radius + 1)
  graphics.fillStyle(PALE, alpha)
  graphics.fillCircle(x - radius * 0.3, y - radius * 0.15, 1.5)
  graphics.fillCircle(x + radius * 0.25, y + radius * 0.2, 1.5)
}

/** Violet spiral arm turning around the forming orb. */
function drawArm(
  graphics: GameObjects.Graphics,
  center: Point,
  innerRadius: number,
  angle: number,
  alpha: number
) {
  const steps = 9
  let previous: Point | undefined
  for (let i = 0; i <= steps; i++) {
    const u = i / steps
    const a = angle + u * 2.2
    const radius = innerRadius + 3 + u * 13
    const point = {
      x: center.x + Math.cos(a) * radius,
      y: center.y + Math.sin(a) * radius
    }
    if (previous) {
      const width = 4.5 * (1 - u) + 1.5
      graphics.lineStyle(width + 1.5, MIST, alpha)
      graphics.lineBetween(previous.x, previous.y, point.x, point.y)
      graphics.lineStyle(Math.max(1, width - 1.5), VIOLET, alpha)
      graphics.lineBetween(previous.x, previous.y, point.x, point.y)
    }
    previous = point
  }
}

export const darkVoidAnimation: AbilityAnimation = ({
  scene,
  positionX,
  positionY,
  targetX,
  targetY,
  pokemonsOnBoard,
  flip,
  data,
  delay = 0
}) => {
  if (!isBoardCell(targetX, targetY)) return
  const casterCell = transformEntityCoordinates(positionX, positionY, flip)
  const casterSprite = findPokemonAt(pokemonsOnBoard, positionX, positionY)
  const caster = getPokemonAnchors(casterSprite, {
    x: casterCell[0],
    y: casterCell[1]
  })
  const targetCell = transformEntityCoordinates(targetX, targetY, flip)
  const targetSprite = findPokemonAt(pokemonsOnBoard, targetX, targetY)
  const targetFallback = { x: targetCell[0], y: targetCell[1] }
  const landing = getPokemonAnchors(targetSprite, targetFallback)

  const facing = Math.sign(landing.x - caster.x) || (flip ? -1 : 1)
  const start = { x: caster.x + facing * ORB_FORWARD, y: caster.center }
  const apex = { x: caster.x + facing * 14, y: caster.top - ORB_HIGH }
  const armOffset = random(0, Math.PI * 2)
  const swirlOffset = random(0, Math.PI * 2)
  const chargeSparks = Array.from({ length: CHARGE_SPARKS }, (_, index) => {
    const angle = (index / CHARGE_SPARKS) * Math.PI * 2 + random(-0.35, 0.35)
    const length = random(22, 34)
    return {
      at: random(0, CHARGE_END - 20),
      points: Array.from({ length: 4 }, (_, step) => {
        const r = ORB_RADIUS[1] + (step / 3) * length
        const jitter = step === 0 ? 0 : random(-0.25, 0.25)
        return {
          x: Math.cos(angle + jitter) * r,
          y: Math.sin(angle + jitter) * r
        }
      })
    }
  })
  const columns = Array.from({ length: COLUMNS }, (_, index) => {
    const angle = (index / COLUMNS) * Math.PI * 2 + random(-0.3, 0.3)
    return {
      angle,
      x: Math.cos(angle) * VOID_RADIUS * 0.75,
      y: Math.sin(angle) * VOID_RADIUS * 0.75 * GROUND_EFFECT_HEIGHT_RATIO,
      height: random(60, 85),
      width: random(6, 10),
      delay: random(0, 50)
    }
  })

  // A replay without payload (Magic Bounce) hits the aimed cell only.
  const victimCells = Array.isArray(data?.targets)
    ? getImpactCells(data)
    : [{ x: targetX, y: targetY }]
  const victims = victimCells.map((cell) => {
    const world = transformEntityCoordinates(cell.x, cell.y, flip)
    const sprite = findPokemonAt(pokemonsOnBoard, cell.x, cell.y)
    const distance = Math.hypot(cell.x - targetX, cell.y - targetY)
    return {
      at: CONTACT + Math.min(PIT_MAX_STAGGER, distance * PIT_STAGGER),
      isTarget: cell.x === targetX && cell.y === targetY,
      sprite,
      fallback: { x: world[0], y: world[1] },
      overlay: addPokemonTintOverlay(scene, sprite, MIST),
      swirl: random(0, Math.PI * 2),
      puffs: Array.from({ length: PUFFS }, (_, index) => ({
        angle: (index / PUFFS) * Math.PI * 2 + random(-0.4, 0.4),
        delay: random(0, 160),
        size: random(9, 13),
        drift: random(-6, 6),
        phase: random(0, Math.PI * 2),
        light: random(0, 1) > 0.5
      })),
      bolts: Array.from({ length: BOLTS }, (_, index) => {
        const side = random(-0.7, 0.7) * PIT_RADIUS
        const height = random(40, 58)
        const lean = random(-8, 8)
        const firstSign = random(0, 1) > 0.5 ? 1 : -1
        // Sharp zigzag: large offsets that alternate side at every joint.
        const points = Array.from({ length: 5 }, (_, step) => ({
          x:
            side +
            (lean * step) / 4 +
            (step === 0 || step === 4
              ? 0
              : firstSign * (step % 2 ? 1 : -1) * random(5, 10)),
          y: -(step / 4) * height
        }))
        const fork = points[2]
        const forkSign = fork.x >= side ? 1 : -1
        return {
          delay:
            BOLT_WINDOW[0] +
            ((BOLT_WINDOW[1] - BOLT_WINDOW[0]) * (index + random(0, 0.8))) /
              BOLTS,
          lifetime: random(BOLT_LIFETIME[0], BOLT_LIFETIME[1]),
          points,
          branch: [
            fork,
            { x: fork.x + forkSign * random(8, 12), y: fork.y - random(4, 8) },
            {
              x: fork.x + forkSign * random(12, 18),
              y: fork.y - random(12, 18)
            }
          ]
        }
      })
    }
  })

  const voidEnd = CONTACT + VOID_OPEN + VOID_HOLD + VOID_CLOSE
  const lastVictim = victims.reduce(
    (last, victim) =>
      Math.max(
        last,
        victim.at + PIT_OPEN + PIT_HOLD + PIT_CLOSE,
        victim.at + 160 + PUFF_LIFETIME
      ),
    0
  )
  const duration = Math.max(voidEnd, lastVictim) + 20

  const [ground, back, front] = addProceduralEffect(scene, {
    depths: [
      DEPTH.ABILITY_GROUND_LEVEL,
      DEPTH.HIT_FX_BELOW_POKEMON,
      DEPTH.HIT_FX_ABOVE_POKEMON
    ],
    duration,
    delay,
    companions: victims.map((victim) => victim.overlay),
    onUpdate: (elapsed) => {
      drawWave(elapsed)
      drawVoid(elapsed)
      drawColumns(elapsed)
      for (const victim of victims) drawVictim(elapsed, victim)
      drawCharge(elapsed)
      drawTravel(elapsed)
    }
  })

  const orbRadius = (elapsed: number) => {
    const grow = clamp01(elapsed / CHARGE_END)
    return Phaser.Math.Linear(ORB_RADIUS[0], ORB_RADIUS[1], 1 - (1 - grow) ** 2)
  }

  const landingPoint = () => getPokemonAnchors(targetSprite, targetFallback)

  const drawCharge = (elapsed: number) => {
    if (elapsed >= CHARGE_END + 60) return
    const radius = orbRadius(elapsed)
    const armAlpha =
      clamp01(elapsed / 40) * (1 - clamp01((elapsed - CHARGE_END) / 60))
    const center = elapsed < CHARGE_END ? start : orbPosition(elapsed)
    for (let arm = 0; arm < ARMS; arm++) {
      drawArm(
        front,
        center,
        radius,
        armOffset + (arm / ARMS) * Math.PI * 2 + elapsed * ARM_SPIN,
        armAlpha
      )
    }
    if (elapsed < CHARGE_END) drawOrb(front, start.x, start.y, radius, 1)

    // Brief violet lightning cracking out of the forming orb.
    for (const spark of chargeSparks) {
      const local = elapsed - spark.at
      if (local < 0 || local > CHARGE_SPARK_LIFETIME) continue
      const alpha = 1 - (local / CHARGE_SPARK_LIFETIME) ** 2
      for (const [width, color] of [
        [4, MAGENTA],
        [2, PALE]
      ] as const) {
        front.lineStyle(width, color, alpha)
        for (let i = 1; i < spark.points.length; i++) {
          front.lineBetween(
            start.x + spark.points[i - 1].x,
            start.y + spark.points[i - 1].y,
            start.x + spark.points[i].x,
            start.y + spark.points[i].y
          )
        }
      }
    }
  }

  const orbPosition = (elapsed: number) => {
    if (elapsed <= CHARGE_END) return start
    if (elapsed < RISE_END) {
      const u = (elapsed - CHARGE_END) / (RISE_END - CHARGE_END)
      return {
        x: Phaser.Math.Linear(start.x, apex.x, u),
        y: Phaser.Math.Linear(start.y, apex.y, Math.sin((u * Math.PI) / 2))
      }
    }
    const end = landingPoint()
    if (elapsed < CROSS_END) {
      const u = (elapsed - RISE_END) / (CROSS_END - RISE_END)
      const eased = 0.5 - 0.5 * Math.cos(Math.PI * u)
      return {
        x: Phaser.Math.Linear(apex.x, end.x, eased),
        y: Phaser.Math.Linear(apex.y, end.top - ORB_HIGH, eased)
      }
    }
    // Straight drop onto the target's shadow.
    const u = clamp01((elapsed - CROSS_END) / (CONTACT - CROSS_END))
    return { x: end.x, y: Phaser.Math.Linear(end.top - ORB_HIGH, end.y, u * u) }
  }

  const drawTravel = (elapsed: number) => {
    if (elapsed < CHARGE_END || elapsed >= CONTACT) return
    const { x, y } = orbPosition(elapsed)
    // Tapered violet wake along the orb's recent path, capped in length.
    let previous = { x, y }
    let length = 0
    for (let i = 1; i <= WAKE_STEPS && length < WAKE_LENGTH; i++) {
      let point = orbPosition(Math.max(CHARGE_END, elapsed - i * WAKE_STEP_MS))
      const step = Math.hypot(point.x - previous.x, point.y - previous.y)
      if (length + step > WAKE_LENGTH && step > 0) {
        const keep = (WAKE_LENGTH - length) / step
        point = {
          x: previous.x + (point.x - previous.x) * keep,
          y: previous.y + (point.y - previous.y) * keep
        }
      }
      length += step
      const width = ORB_RADIUS[1] * 2 * (1 - i / (WAKE_STEPS + 1))
      front.lineStyle(width, MIST_LIGHT, 0.5)
      front.lineBetween(previous.x, previous.y, point.x, point.y)
      front.lineStyle(width * 0.45, VIOLET, 0.8)
      front.lineBetween(previous.x, previous.y, point.x, point.y)
      previous = point
    }
    // The orb flattens as it sinks into the ground.
    const sink = clamp01((elapsed - CROSS_END) / (CONTACT - CROSS_END))
    drawOrb(front, x, y, ORB_RADIUS[1] * (1 - 0.3 * sink * sink), 1)
  }

  const drawColumns = (elapsed: number) => {
    const center = landingPoint()
    for (const column of columns) {
      const local = elapsed - CONTACT - column.delay
      if (local < 0 || local > COLUMN_FADE[1]) continue
      const rise = 1 - (1 - clamp01(local / COLUMN_RISE)) ** 3
      const fade =
        1 -
        clamp01((local - COLUMN_FADE[0]) / (COLUMN_FADE[1] - COLUMN_FADE[0]))
      const layer = Math.sin(column.angle) < 0 ? back : front
      const baseX = center.x + column.x
      const baseY = center.y + column.y
      const topY = baseY - column.height * rise
      // Thins out rather than fading, so it never turns into a smear.
      const width = column.width * (0.4 + 0.6 * fade)
      const ray = (w: number, color: number, alpha: number) => {
        layer.fillStyle(color, alpha)
        layer.fillPoints(
          [
            new Phaser.Math.Vector2(baseX - w / 2, baseY),
            new Phaser.Math.Vector2(baseX - w * 0.15, topY),
            new Phaser.Math.Vector2(baseX + w * 0.15, topY),
            new Phaser.Math.Vector2(baseX + w / 2, baseY)
          ],
          true
        )
      }
      ray(width, VIOLET, 0.7 * fade)
      ray(width * 0.4, MAGENTA, fade)
    }
  }

  const drawWave = (elapsed: number) => {
    const center = landingPoint()
    for (let ring = 0; ring < 2; ring++) {
      const local = elapsed - CONTACT - ring * WAVE_LAG
      if (local < 0 || local > WAVE_DURATION) continue
      const p = local / WAVE_DURATION
      const rx = Phaser.Math.Linear(
        WAVE_RADIUS[0],
        WAVE_RADIUS[1] * (1 - ring * 0.15),
        1 - (1 - p) ** 3
      )
      const fade = (1 - p) ** 2
      ground.lineStyle(ring === 0 ? 4 : 2, ring === 0 ? MAGENTA : LILAC, fade)
      ground.strokeEllipse(
        center.x,
        center.y,
        rx * 2,
        rx * 2 * GROUND_EFFECT_HEIGHT_RATIO
      )
    }
  }

  const drawVoid = (elapsed: number) => {
    const scale = holeScale(elapsed - CONTACT, VOID_OPEN, VOID_HOLD, VOID_CLOSE)
    if (scale <= 0) return
    drawHole(
      ground,
      landingPoint(),
      VOID_RADIUS * scale,
      swirlOffset + elapsed * 0.006,
      1
    )
  }

  const drawVictim = (elapsed: number, victim: (typeof victims)[number]) => {
    const local = elapsed - victim.at
    const closeStart = PIT_OPEN + PIT_HOLD
    const tint =
      local < 0
        ? 0
        : clamp01(local / TINT_RISE) *
          (1 - clamp01((local - closeStart) / PIT_CLOSE))
    syncPokemonTintOverlay(
      victim.overlay,
      victim.sprite?.sprite,
      tint * TINT_ALPHA
    )
    if (local < 0) return

    const body = getPokemonAnchors(victim.sprite, victim.fallback)
    // The aimed target already stands in the main void.
    if (!victim.isTarget) {
      const scale = holeScale(local, PIT_OPEN, PIT_HOLD, PIT_CLOSE)
      if (scale > 0) {
        drawHole(
          ground,
          body,
          PIT_RADIUS * scale,
          victim.swirl + elapsed * 0.006,
          1
        )
      }
    }

    // Dark violet volutes rising from the rim; the back half behind the body.
    for (const puff of victim.puffs) {
      const t = (local - puff.delay) / PUFF_LIFETIME
      if (t < 0 || t > 1) continue
      const rimX = Math.cos(puff.angle) * PIT_RADIUS * 0.9
      const rimY =
        Math.sin(puff.angle) * PIT_RADIUS * 0.9 * GROUND_EFFECT_HEIGHT_RATIO
      const rise = 1 - (1 - t) ** 2
      const alpha = clamp01(t / 0.15) * (1 - clamp01((t - 0.55) / 0.45))
      drawSmokeCloud(
        Math.sin(puff.angle) < 0 ? back : front,
        body.x + rimX + puff.drift * rise,
        body.y + rimY - PUFF_RISE * rise,
        puff.size * (0.7 + 0.5 * t),
        puff.size * (0.6 + 0.4 * t),
        puff.light ? MIST_LIGHT : MIST,
        alpha * 0.9,
        puff.phase + t * 2
      )
    }

    // Short lightning strikes crackling out of the pit.
    for (const bolt of victim.bolts) {
      const t = local - bolt.delay
      if (t < 0 || t > bolt.lifetime) continue
      // Appears at once, holds, then cuts out quickly.
      const alpha =
        1 - clamp01((t - bolt.lifetime * 0.6) / (bolt.lifetime * 0.4))
      for (const [width, color, a] of [
        [4, MAGENTA, alpha * 0.55],
        [2, PALE, alpha]
      ] as const) {
        front.lineStyle(width, color, a)
        for (const path of [bolt.points, bolt.branch]) {
          for (let i = 1; i < path.length; i++) {
            front.lineBetween(
              body.x + path[i - 1].x,
              body.y + path[i - 1].y,
              body.x + path[i].x,
              body.y + path[i].y
            )
          }
        }
      }
    }
  }
}
